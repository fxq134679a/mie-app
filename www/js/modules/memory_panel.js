/* 记忆维护面板（步骤四）
 * 入口：总结页右下角「+」菜单里的「记忆维护」
 * 四个页签：长期事实 / 自我认知 / 档案室 / 诊断
 * 全部是往现有界面里加东西，样式沿用 App 的白底卡片 + 胶囊。
 * AI 提炼复用总结生成那套 API（resolveAuxiliaryApiConfig('journal') → fetchAiResponse）。
 */
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const toast = m => { if (typeof showToast === 'function') showToast(m); else console.log('[mem]', m); };
    const core = () => window.MemoryCore;

    let activeTab = 'facts';
    let panelEl = null;
    let editingFactId = null;      // 正在编辑的事实
    let factMulti = false;         // 事实多选模式
    let factSel = new Set();       // 选中的事实 id
    let selfViewV = null;          // 自我认知：正在回看的历史版本号（null=当前）
    let editingFragId = null;      // 正在修补的碎片
    let fragEditText = '';         // 修补草稿（只为排版用，真正的值从 textarea 读）
    let editingBygoneId = null;    // 正在改的「从前」条目
    let factCat = 'all';           // 事实：当前看的罐子
    let factQuery = '';            // 事实：搜索词（只做 DOM 过滤，不重渲染，打字不丢焦点）
    let factSort = 'new';          // 事实：最新在前 / 最早在前
    let reviewKind = 'month';      // 回顾：本阶段看的时间段
    let reviewSel = new Set();     // 回顾：勾选待合成的小总结
    let reviewOpenId = '';         // 回顾：展开了哪篇阶段回顾
    let reviewBusy = false;        // 回顾：正在合成，防重复触发

    function currentChat() {
        try {
            if (typeof currentChatType !== 'undefined' && currentChatType === 'group') {
                return (db.groups || []).find(g => g.id === currentChatId) || null;
            }
            return (db.characters || []).find(c => c.id === currentChatId) || null;
        } catch (e) { return null; }
    }

    function save() {
        try { if (typeof saveData === 'function') return saveData(); } catch (e) { }
        return Promise.resolve();
    }

    /* ---------------- 面板骨架 ---------------- */
    function ensurePanel() {
        if (panelEl) return panelEl;
        const el = document.createElement('div');
        el.id = 'mem-panel';
        el.className = 'modal-overlay mem-panel-overlay';
        el.innerHTML = `
<div class="modal-window mem-panel-window">
    <div class="mem-panel-head">
        <div class="mem-panel-title">记忆维护</div>
        <button type="button" class="mem-panel-close" data-act="close" aria-label="关闭">&#10005;</button>
    </div>
    <div class="mem-panel-tabs">
        <button type="button" data-tab="facts" class="is-on">长期事实</button>
        <button type="button" data-tab="self">自我认知</button>
        <button type="button" data-tab="archive">档案室</button>
        <button type="button" data-tab="follow">挂念</button>
        <button type="button" data-tab="bygone">从前</button>
        <button type="button" data-tab="review">回顾</button>
        <button type="button" data-tab="timeline">时间线</button>
        <button type="button" data-tab="dream">做梦</button>
        <button type="button" data-tab="diag">诊断</button>
    </div>
    <div class="mem-panel-body" id="mem-panel-body"></div>
</div>`;
        document.body.appendChild(el);
        el.addEventListener('click', e => {
            if (e.target === el) close();
            const tab = e.target.closest('[data-tab]');
            if (tab) { activeTab = tab.dataset.tab; render(); return; }
            const btn = e.target.closest('[data-act]');
            if (btn) handleAction(btn.dataset.act, btn);
        });
        panelEl = el;
        return el;
    }

    function open(tab) {
        ensurePanel();
        if (tab) activeTab = tab;
        panelEl.classList.add('visible');
        render();
    }
    function close() { if (panelEl) panelEl.classList.remove('visible'); }

    /* ---------------- 渲染 ---------------- */
    function render() {
        const chat = currentChat();
        const body = $('mem-panel-body');
        if (!body) return;
        panelEl.querySelectorAll('.mem-panel-tabs button').forEach(b => b.classList.toggle('is-on', b.dataset.tab === activeTab));
        if (!chat) { body.innerHTML = '<div class="mem-empty">先打开一个角色的总结页</div>'; return; }
        if (!core()) { body.innerHTML = '<div class="mem-empty">记忆模块还没加载好</div>'; return; }
        if (activeTab === 'facts') body.innerHTML = renderFacts(chat);
        else if (activeTab === 'self') body.innerHTML = renderSelf(chat);
        else if (activeTab === 'archive') body.innerHTML = renderArchive(chat);
        else if (activeTab === 'follow') body.innerHTML = renderFollow(chat);
        else if (activeTab === 'bygone') body.innerHTML = renderBygone(chat);
        else if (activeTab === 'review') body.innerHTML = renderReview(chat);
        else if (activeTab === 'timeline') body.innerHTML = renderTimeline(chat);
        else if (activeTab === 'dream') body.innerHTML = renderDream(chat);
        else body.innerHTML = renderDiag(chat);
        if (editingFactId) {
            const inp = $('mem-fact-edit');
            if (inp) { inp.focus(); try { inp.select(); } catch (e) { } }
        }
        bindValueInputs(body);
    }

    /* 下拉框 / 数字框：靠 change 才保存（click 只管按钮，键盘改值不会触发 click） */
    function bindValueInputs(body) {
        if (!body) return;
        body.querySelectorAll('select[data-act], input[type="number"][data-act]').forEach(el => {
            if (el.__memBound) return;
            el.__memBound = true;
            el.addEventListener('change', () => { handleAction(el.dataset.act, el); });
        });
        /* 事实搜索：只切行的 display，不重渲染，打字不会丢焦点 */
        const qEl = body.querySelector('#mem-fact-q');
        if (qEl && !qEl.__memBound) {
            qEl.__memBound = true;
            const apply = () => {
                factQuery = qEl.value.trim();
                const kw = factQuery.toLowerCase();
                let shown = 0;
                body.querySelectorAll('.mem-item[data-search]').forEach(el => {
                    const hit = !kw || (el.dataset.search || '').toLowerCase().indexOf(kw) >= 0;
                    el.style.display = hit ? '' : 'none';
                    if (hit) shown++;
                });
                const none = body.querySelector('#mem-fact-noq');
                if (none) none.style.display = (kw && !shown) ? '' : 'none';
            };
            qEl.addEventListener('input', apply);
            if (factQuery) apply();
        }
    }

    function renderFacts(chat) {
        const m = core().ensure(chat);
        try { core().sweepFacts(chat); } catch (e) { }        // 没被印证的猜测到点就淡去
        const CATS = core().FACT_CATS || {};
        const catKeys = core().FACT_CAT_KEYS || [];
        const stat = core().factsCatStat ? core().factsCatStat(chat) : { all: 0, faded: 0 };
        const all = (m.facts || []).filter(f => f && !f.forgotten);
        let list = all.slice();
        if (factCat !== 'all') list = list.filter(f => (core().factCatOf ? core().factCatOf(f) : 'you') === factCat);
        list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
            (factSort === 'old' ? ((a.createdAt || 0) - (b.createdAt || 0)) : ((b.createdAt || 0) - (a.createdAt || 0))));

        const chips = [`<button type="button" class="mem-chip ${factCat === 'all' ? 'is-on' : ''}" data-act="fact-cat" data-cat="all">全部 ${stat.all}</button>`]
            .concat(catKeys.map(k => `<button type="button" class="mem-chip ${factCat === k ? 'is-on' : ''}" data-act="fact-cat" data-cat="${k}">${CATS[k]} ${stat[k] || 0}</button>`))
            .join('');

        let html = `<div class="mem-note">这里写「以后不该忘、也不该记错」的硬事实（喜好、禁忌、约定、纪念日、称呼）。点罐子标签能换分类；标了「猜测」的还没被印证，点一下就能确认。</div>
        <div class="mem-chips">${chips}</div>
        <div class="mem-add"><input id="mem-fact-input" type="text" maxlength="80" placeholder="比如：她怕黑，晚上要留小夜灯"><button type="button" data-act="fact-add">添加</button></div>
        <div class="mem-add"><input id="mem-fact-q" data-act="fact-search" type="text" maxlength="40" placeholder="搜事实关键字…" value="${esc(factQuery)}"><button type="button" data-act="fact-sort">${factSort === 'old' ? '最早在前' : '最新在前'}</button></div>
        <div class="mem-row-actions"><button type="button" data-act="fact-distill">从最近总结提炼</button>
            <button type="button" data-act="fact-tidy">AI 整理事实</button>
            <button type="button" data-act="fact-multi">${factMulti ? '退出多选' : '多选'}</button>
            ${factMulti ? `<button type="button" class="danger" data-act="fact-del-selected">删除所选（${factSel.size}）</button>` : ''}
            </div>
        <div class="mem-row-actions"><label class="mem-switch"><input type="checkbox" id="mem-auto-distill" data-act="auto-toggle" ${m.autoDistill ? 'checked' : ''}><span></span>生成总结后自动提炼</label></div>
        <div class="mem-list">`;
        if (!list.length) html += `<div class="mem-empty">这个罐子里还是空的</div>`;
        let shown = 0;
        list.forEach(f => {
            if (f.id === editingFactId) {
                html += `<div class="mem-item is-editing">
                    <input class="mem-edit-input" id="mem-fact-edit" type="text" maxlength="80" value="${esc(f.text)}">
                    <div class="mem-item-btns">
                        <button type="button" data-act="fact-edit-save" data-id="${f.id}">保存</button>
                        <button type="button" data-act="fact-edit-cancel">取消</button>
                    </div>
                </div>`;
                return;
            }
            shown++;
            const cat = core().factCatOf ? core().factCatOf(f) : 'you';
            const guess = !!f.guessed && !f.confirmed;
            const srcTxt = f.fromDream ? 'TA 自己想到的'
                : (f.source === 'manual' ? '手写' : (f.source === '整理' ? 'AI 整理' : (f.source === '做梦' ? '做梦' : '提炼')));
            html += `<div class="mem-item ${(f.invalid || guess) ? 'is-dim' : ''}" data-search="${esc((f.text || '') + ' ' + (CATS[cat] || '') + ' ' + srcTxt)}">
                ${factMulti ? `<label class="mem-check"><input type="checkbox" data-act="fact-check" data-id="${f.id}" ${factSel.has(f.id) ? 'checked' : ''}></label>` : ''}
                <div class="mem-item-main">
                    <div class="mem-item-text">${f.pinned ? '<span class="mem-tag pin">置顶</span>' : ''}${f.invalid ? '<span class="mem-tag off">失效</span>' : ''}<button type="button" class="mem-tag cat" data-act="fact-cat-cycle" data-id="${f.id}" title="点一下换个罐子放">${CATS[cat] || '关于你'}</button>${esc(f.text)}</div>
                    <div class="mem-item-sub">可信度 ${Math.round((f.conf || 0) * 100)}% · ${esc(srcTxt)}${guess ? ' · 还没被印证' : ''}</div>
                </div>
                <div class="mem-item-btns">
                    ${guess ? `<button type="button" data-act="fact-confirm" data-id="${f.id}">这是真的</button>` : ''}
                    <button type="button" data-act="fact-edit" data-id="${f.id}">编辑</button>
                    <button type="button" data-act="fact-pin" data-id="${f.id}">${f.pinned ? '取消置顶' : '置顶'}</button>
                    <button type="button" data-act="fact-invalid" data-id="${f.id}">${f.invalid ? '恢复' : '标失效'}</button>
                    <button type="button" class="danger" data-act="fact-del" data-id="${f.id}">删</button>
                </div>
            </div>`;
        });
        html += `<div class="mem-empty" id="mem-fact-noq" style="display:none">没有符合的事实</div>`;
        html += `</div>`;

        // 淡去区：没被确认的猜测放久了退场，数据还在，能放回也能彻底删
        const faded = core().factsFaded ? core().factsFaded(chat) : [];
        if (faded.length) {
            html += `<div class="mem-note-sub" style="margin-top:14px;">已淡去（${faded.length}）— 一直没被印证的猜测会退到这里，不再进提示词</div><div class="mem-list">`;
            faded.forEach(f => {
                html += `<div class="mem-item is-dim">
                    <div class="mem-item-main">
                        <div class="mem-item-text"><span class="mem-tag low">猜的没印证</span>${esc(f.text)}</div>
                        <div class="mem-item-sub">可信度 ${Math.round((f.conf || 0) * 100)}%${f.forgottenAt ? (' · ' + fmtTime(f.forgottenAt) + ' 淡去') : ''}</div>
                    </div>
                    <div class="mem-item-btns">
                        <button type="button" data-act="fact-faded-restore" data-id="${f.id}">放回</button>
                        <button type="button" data-act="fact-confirm" data-id="${f.id}">确认属实</button>
                        <button type="button" class="danger" data-act="fact-faded-del" data-id="${f.id}">彻底删</button>
                    </div>
                </div>`;
            });
            html += `</div>`;
        }
        return html;
    }

    function fmtTime(ts) {
        if (!ts) return '';
        try { return new Date(ts).toLocaleString(); } catch (e) { return ''; }
    }

    function renderSelf(chat) {
        const m = core().ensure(chat);
        const s = (m.self && typeof m.self === 'object') ? m.self : {};
        const hist = Array.isArray(m.selfHistory) ? m.selfHistory : [];
        const viewing = (selfViewV != null) ? hist.find(h => h && h.v === selfViewV) : null;
        const src = viewing || s;
        const curV = s.v || 1;
        const verChips = [`<button type="button" class="mem-ver-chip ${selfViewV == null ? 'is-on' : ''}" data-act="self-view" data-id="">v${curV} 当前</button>`]
            .concat(hist.map(h => `<button type="button" class="mem-ver-chip ${selfViewV === h.v ? 'is-on' : ''}" data-act="self-view" data-id="${h.v}">v${h.v}</button>`))
            .join('');
        const meta = `v${src.v || 1}` + (src.createdAt || src.updatedAt ? (' · 生成于 ' + fmtTime(src.createdAt || src.updatedAt)) : '')
            + ((src.factCount || src.journalCount) ? (` · 参考 ${src.factCount || 0} 条事实 / ${src.journalCount || 0} 篇总结`) : '');
        const mood = m.mood || { text: '', at: 0 };
        const moodC = core().moodCfg(chat);
        const auto = m.autoSelf || { on: false, every: 12 };
        const since = Math.max(0, (chat.memoryJournals || []).length - (s.journalCount || 0));
        return `<div class="mem-note">这一层是角色的「软变化」：TA 怎么看你、TA 自己变了什么、你们走到哪了。生成时只作语气参考，不改人设。</div>
        <div class="mem-note-sub">${meta}</div>
        <div class="mem-vers">${verChips}${hist.length ? '<span class="mem-vers-tip">点旧版可以回看</span>' : ''}</div>
        <div class="mem-field"><label>此刻的心情（两句，跟长期理解分开存）</label><textarea id="mem-mood" rows="2" maxlength="200" ${viewing ? 'readonly' : ''} placeholder="今天有点累，但一想到她说要来，又觉得还行。">${esc(mood.text || '')}</textarea></div>
        <div class="mem-row-actions">
            <span class="mem-switch">每 <input class="mem-num-input" id="mem-mood-every" data-act="mood-every" type="number" min="1" max="20" value="${moodC.every}" ${viewing ? 'disabled' : ''}> 次总结顺带刷新此刻的心情</span>
        </div>
        <div class="mem-note-sub">每次生成总结时会顺手带上 TA 的心情，不额外调 API${moodC.count ? (' · 已攒 ' + moodC.count + ' 次，再 ' + Math.max(0, moodC.every - moodC.count) + ' 次刷新') : ''}${mood.at ? (' · 心情上次更新：' + fmtTime(mood.at)) : ''}</div>
        <div class="mem-field"><label>你眼里的 TA</label><textarea id="mem-self-you" rows="4" maxlength="600" ${viewing ? 'readonly' : ''} placeholder="她不爱麻烦别人，但会记住我随口提过的事。">${esc(src.you || '')}</textarea></div>
        <div class="mem-field"><label>你自己（角色）的变化</label><textarea id="mem-self-me" rows="3" maxlength="600" ${viewing ? 'readonly' : ''} placeholder="以前不耐烦，现在会先听我说完。">${esc(src.me || '')}</textarea></div>
        <div class="mem-field"><label>你们关系的进展</label><textarea id="mem-self-growth" rows="3" maxlength="600" ${viewing ? 'readonly' : ''} placeholder="从客气到会互相说晚安。">${esc(src.growth || '')}</textarea></div>
        <div class="mem-row-actions">
            ${viewing
                ? `<button type="button" data-act="self-restore" data-id="${viewing.v}">恢复这一版</button><button type="button" data-act="self-view" data-id="">返回当前版</button>`
                : `<button type="button" data-act="self-save">保存</button>
                   <button type="button" data-act="self-distill">重建（用 TA 的口吻重写）</button>
                   <button type="button" class="danger" data-act="self-clear">删除</button>`}
        </div>
        ${viewing ? '' : `<div class="mem-row-actions">
            <label class="mem-switch"><input type="checkbox" id="mem-auto-self" data-act="auto-self-toggle" ${auto.on ? 'checked' : ''}><span></span>累积够记忆后自动更新</label>
            <span class="mem-switch">每 <input class="mem-num-input" id="mem-auto-self-every" data-act="auto-self-every" type="number" min="3" max="50" value="${auto.every || 12}"> 篇</span>
        </div>
        <div class="mem-note-sub">已积累 ${since} 篇新总结${auto.on ? ('，满 ' + (auto.every || 12) + ' 篇会自动重建一次（会多调一次 API）') : ''}</div>`}
        <div class="mem-note-sub">${s.updatedAt ? ('上次更新：' + fmtTime(s.updatedAt)) : '还没生成过'}</div>`;
    }

    function renderArchive(chat) {
        const m = core().ensure(chat);
        const frags = (m.fragments || []).slice().sort((a, b) => b.start - a.start);
        const jmap = new Map(((chat.memoryJournals) || []).map(j => [j.id, j]));
        const auto = frags.filter(f => f.auto).length;
        const ext = (m.ext || []).filter(x => !x.deleted && !x.autoHidden);
        const SRC_LABEL = { call: '通话', moment: '朋友圈' };
        let html = `<div class="mem-note">一段碎片 = 一段聊天原文。补织会把「还没总结过的聊天」也切进来，让那些话也能被想起来。</div>
        <div class="mem-row-actions">
            <button type="button" data-act="backfill">补织历史</button>
            <button type="button" data-act="backfill-clear">清除补织</button>
            <button type="button" data-act="frag-del-muted">删掉失效碎片</button>
        </div>
        <div class="mem-note-sub">共 ${frags.length} 段（其中补织 ${auto} 段）</div>
        <div class="mem-list">`;
        if (!frags.length) html += `<div class="mem-empty">还没有原文碎片</div>`;
        frags.slice(0, 200).forEach(f => {
            const j = f.jid ? jmap.get(f.jid) : null;
            const title = j ? (j.title || '未命名总结') : '补织片段';
            if (editingFragId === f.id) {
                const cur = (typeof f.override === 'string' && f.override.trim())
                    ? f.override
                    : (core().textOf(chat, f) || '');
                html += `<div class="mem-item is-editing">
                    <div class="mem-item-main">
                        <div class="mem-item-sub">修补这段原文（只改这段记忆，聊天记录不动）</div>
                        <textarea class="mem-frag-edit" id="mem-frag-edit" rows="5" maxlength="4000">${esc(cur)}</textarea>
                    </div>
                    <div class="mem-item-btns">
                        <button type="button" data-act="frag-edit-save" data-id="${f.id}">保存</button>
                        <button type="button" data-act="frag-edit-cancel">取消</button>
                    </div>
                </div>`;
                return;
            }
            const preview = (typeof f.override === 'string' && f.override.trim())
                ? f.override.trim().replace(/\s+/g, ' ').slice(0, 40)
                : '';
            html += `<div class="mem-item ${(f.muted || f.forgotten) ? 'is-dim' : ''}">
                <div class="mem-item-main">
                    <div class="mem-item-text">${f.pinned ? '<span class="mem-tag pin">别忘</span>' : ''}${f.override ? '<span class="mem-tag edit">已修补</span>' : ''}${f.sal === 'up' ? '<span class="mem-tag up">重要</span>' : ''}${f.sal === 'down' ? '<span class="mem-tag low">次要</span>' : ''}${f.forgotten ? '<span class="mem-tag off">淡忘</span>' : ''}${f.muted ? '<span class="mem-tag off">失效</span>' : ''}${esc(title)}</div>
                    <div class="mem-item-sub">第 ${f.start}-${f.end} 条 · ${f.count} 条消息${preview ? (' · ' + esc(preview) + (preview.length >= 40 ? '…' : '')) : ''}</div>
                </div>
                <div class="mem-item-btns">
                    <button type="button" data-act="frag-edit" data-id="${f.id}">修</button>
                    <button type="button" data-act="frag-pin" data-id="${f.id}">${f.pinned ? '取消' : '别忘'}</button>
                    <button type="button" data-act="frag-sal" data-sal="up" data-id="${f.id}">${f.sal === 'up' ? '取消重要' : '重要'}</button>
                    <button type="button" data-act="frag-sal" data-sal="down" data-id="${f.id}">${f.sal === 'down' ? '取消次要' : '次要'}</button>
                    <button type="button" data-act="frag-mute" data-id="${f.id}">${f.muted ? '恢复' : '失效'}</button>
                    ${f.override ? `<button type="button" data-act="frag-reset" data-id="${f.id}">还原</button>` : ''}
                    <button type="button" class="danger" data-act="frag-del" data-id="${f.id}">删</button>
                </div>
            </div>`;
        });
        html += `</div>`;

        // 其他界面收进来的记忆（通话 / 朋友圈），跟碎片一样能翻、能标记、能删
        if (ext.length) {
            html += `<div class="mem-note-sub" style="margin-top:14px;">其他来源的记忆（${ext.length} 条，跟聊天共用同一套检索）</div><div class="mem-list">`;
            ext.slice(0, 100).forEach(x => {
                const txt = String(x.text || '').replace(/\s+/g, ' ').slice(0, 46);
                html += `<div class="mem-item ${x.muted ? 'is-dim' : ''}">
                    <div class="mem-item-main">
                        <div class="mem-item-text">${x.pinned ? '<span class="mem-tag pin">别忘</span>' : ''}${x.muted ? '<span class="mem-tag off">失效</span>' : ''}${esc(x.title || SRC_LABEL[x.src] || '记忆')}</div>
                        <div class="mem-item-sub">${esc(SRC_LABEL[x.src] || '')} · ${esc(txt)}${String(x.text || '').length > 46 ? '…' : ''}</div>
                    </div>
                    <div class="mem-item-btns">
                        <button type="button" data-act="ext-pin" data-id="${x.id}">${x.pinned ? '取消' : '别忘'}</button>
                        <button type="button" data-act="ext-mute" data-id="${x.id}">${x.muted ? '恢复' : '失效'}</button>
                        <button type="button" class="danger" data-act="ext-del" data-id="${x.id}">删</button>
                    </div>
                </div>`;
            });
            html += `</div>`;
        }
        return html;
    }

    /* ---------------- 挂念：TA 还惦记着、但还没答案的事 ---------------- */
    function renderFollow(chat) {
        const m = core().ensure(chat);
        const list = (m.followups || []).slice().sort((a, b) => {
            const done = x => ((x.resolved || x.status === 'resolved') ? 2 : 0) + (x.disputed ? 1 : 0);
            return done(a) - done(b) || (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0);
        });
        const live = list.filter(x => x && !x.resolved && x.status !== 'resolved' && !x.disputed).length;
        const S = core().FU_STATUS || {};
        let html = `<div class="mem-note">这里放「TA 还惦记着、但一直没答案」的事：没兑现的约定、没说完的话、想问没问出口的。角色聊天时会自然带出来，不会硬塞。</div>
        <div class="mem-add"><input id="mem-fu-input" type="text" maxlength="120" placeholder="比如：答应过带她去看海，一直没去成"><button type="button" data-act="fu-add">添加</button></div>
        <div class="mem-note-sub">共 ${list.length} 条，还挂着 ${live} 条${list.length ? '（已解决 / 标不准确的不再注入）' : ''}</div>
        <div class="mem-list">`;
        if (!list.length) html += `<div class="mem-empty">还没有挂念</div>`;
        list.forEach(f => {
            const done = !!f.resolved || f.status === 'resolved', bad = !!f.disputed;
            const sub = [
                S[f.status] || '待提',
                (Number(f.mentions) || 0) ? ('被想起 ' + f.mentions + ' 次') : '',
                f.source === 'journal' ? '来自总结' : (f.source === 'dream' ? '来自做梦' : '手动加的')
            ].filter(Boolean).join(' · ');
            html += `<div class="mem-item ${(done || bad) ? 'is-dim' : ''}">
                <div class="mem-item-main">
                    <div class="mem-item-text">${f.pinned ? '<span class="mem-tag pin">置顶</span>' : ''}${done ? '<span class="mem-tag off">已解决</span>' : ''}${bad ? '<span class="mem-tag off">不准确</span>' : ''}${esc(f.text)}</div>
                    <div class="mem-item-sub">${esc(sub)}</div>
                </div>
                <div class="mem-item-btns">
                    <button type="button" data-act="fu-mention" data-id="${f.id}">提过 +1</button>
                    <button type="button" data-act="fu-resting" data-id="${f.id}">${f.status === 'resting' ? '重新待提' : '已问过'}</button>
                    <button type="button" data-act="fu-resolve" data-id="${f.id}">${done ? '恢复挂念' : '已解决'}</button>
                    <button type="button" data-act="fu-dispute" data-id="${f.id}">${bad ? '取消标记' : '不准确'}</button>
                    <button type="button" data-act="fu-pin" data-id="${f.id}">${f.pinned ? '取消置顶' : '置顶'}</button>
                    <button type="button" class="danger" data-act="fu-del" data-id="${f.id}">删</button>
                </div>
            </div>`;
        });
        html += `</div>`;
        return html;
    }

    /* ---------------- 从前：聊天之前/之外一起经历过的事 ---------------- */
    function renderBygone(chat) {
        const m = core().ensure(chat);
        const list = core().bygonesOf(chat);
        let html = `<div class="mem-note">这里写「你们在聊天之前就一起经历过的事」，或者聊天之外的经历。按故事里的时间排，角色聊天时会当成真的发生过。</div>
        <div class="mem-add"><input id="mem-bg-when" type="text" maxlength="24" style="flex:0 0 92px" placeholder="时间"><input id="mem-bg-input" type="text" maxlength="200" placeholder="比如：三年前的夏天，在旧书店第一次见面"><button type="button" data-act="bg-add">添加</button></div>
        <div class="mem-note-sub">共 ${list.length} 条${list.length ? '，按时间从早到晚注入' : ''}</div>
        <div class="mem-list">`;
        if (!list.length) html += `<div class="mem-empty">还没有从前的事</div>`;
        list.forEach(b => {
            if (editingBygoneId === b.id) {
                html += `<div class="mem-item is-editing">
                    <div class="mem-item-main">
                        <input class="mem-edit-input" id="mem-bg-edit-when" type="text" maxlength="24" value="${esc(b.when || '')}" placeholder="时间（可空）" style="margin-bottom:6px">
                        <input class="mem-edit-input" id="mem-bg-edit" type="text" maxlength="200" value="${esc(b.text || '')}">
                    </div>
                    <div class="mem-item-btns">
                        <button type="button" data-act="bg-edit-save" data-id="${b.id}">保存</button>
                        <button type="button" data-act="bg-edit-cancel">取消</button>
                    </div>
                </div>`;
                return;
            }
            html += `<div class="mem-item">
                <div class="mem-item-main">
                    <div class="mem-item-text">${b.when ? `<span class="mem-tag when">${esc(b.when)}</span>` : ''}${esc(b.text)}</div>
                </div>
                <div class="mem-item-btns">
                    <button type="button" data-act="bg-edit" data-id="${b.id}">改</button>
                    <button type="button" class="danger" data-act="bg-del" data-id="${b.id}">删</button>
                </div>
            </div>`;
        });
        html += `</div>`;
        return html;
    }

    function renderReview(chat) {
        const core0 = core();
        const kinds = [['month', '本月'], ['quarter', '本季度'], ['year', '今年'], ['all', '全部未归并']];
        const cand = core0.periodCandidates(chat, { kind: reviewKind });
        const selN = reviewSel.size;
        const stat = core0.bigSummaryStat(chat);
        const chips = kinds.map(([k, label]) =>
            `<button type="button" class="mem-chip ${reviewKind === k ? 'is-on' : ''}" data-act="review-kind" data-kind="${k}">${label}</button>`).join('');
        const dayOf = ts => { try { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate(); } catch (e) { return ''; } };
        const rc = core0.reviewCfg(chat);
        const due = core0.reviewDue(chat);
        const lastLog = rc.log.slice(0, 3);

        const ac = core0.autoSumCfg(chat);
        const ad = core0.autoSumDue(chat);
        const acState = ac.on
            ? (ad.due ? '到点了，下次检查就自动写' : (ac.kind === 'count' ? ('还差 ' + Math.max(0, ac.every - ad.pending) + ' 条') : (ad.waitMs > 0 ? ('还有 ' + Math.ceil(ad.waitMs / 3600000) + ' 小时到点') : '时间到了，等新消息')))
            : '自动总结关着';
        let html = `<div class="mem-note-sub">自动总结：新消息攒够就自动写一篇总结（走「生成总结」同一套；只在打开这个角色的页面时检查）</div>
        <div class="mem-row-actions">
            <label class="mem-switch"><input type="checkbox" id="mem-autosum-on" data-act="autosum-on" ${ac.on ? 'checked' : ''}><span></span>自动总结</label>
            <select class="mem-num-input" data-act="autosum-kind" style="flex:0 0 96px">
                <option value="count" ${ac.kind === 'count' ? 'selected' : ''}>按条数</option>
                <option value="day" ${ac.kind === 'day' ? 'selected' : ''}>每天</option>
                <option value="h12" ${ac.kind === 'h12' ? 'selected' : ''}>每 12 小时</option>
            </select>
            ${ac.kind === 'count' ? `<span class="mem-switch">满 <input class="mem-num-input" id="mem-autosum-every" data-act="autosum-every" type="number" min="2" max="200" value="${ac.every}"> 条新消息</span>` : '<span class="mem-note-sub">新消息至少 2 条才写</span>'}
        </div>
        <div class="mem-note-sub">已总结到第 ${Math.max(0, ad.start - 1)} 条，${ad.pending ? ('还有 ' + ad.pending + ' 条新消息没总结') : '没有新消息'} · ${acState}</div>
        <div class="mem-note">把同一段时期的好几篇小总结压成一篇「阶段回顾」，看的时候不用翻一堆；被收进去的小总结还在，只是提示词里不再重复说两遍。</div>
        <div class="mem-row-actions">
            <label class="mem-switch"><input type="checkbox" id="mem-review-on" data-act="review-auto" ${rc.on ? 'checked' : ''}><span></span>自动回顾</label>
            <select class="mem-num-input" data-act="review-span" style="flex:0 0 88px">
                <option value="week" ${rc.kind === 'week' ? 'selected' : ''}>每周</option>
                <option value="month" ${rc.kind === 'month' ? 'selected' : ''}>每月</option>
            </select>
            <span class="mem-switch">攒够 <input class="mem-num-input" id="mem-review-min" data-act="review-min" type="number" min="2" max="20" value="${rc.minCount}"> 篇就合</span>
        </div>
        <div class="mem-note-sub">${rc.kind === 'week' ? '近 7 天' : '近 30 天'}攒了 ${due.have} 篇${due.due ? '（够了）' : ''} · ${rc.lastAt ? ('上次回顾：' + fmtTime(rc.lastAt)) : '还没回顾过'}${due.waitMs > 0 ? (' · 还有 ' + Math.ceil(due.waitMs / 86400000) + ' 天到下次') : ''}${rc.on ? '' : ' · 自动回顾关着'}</div>
        <div class="mem-row-actions"><button type="button" data-act="review-now" ${due.have < 2 ? 'disabled' : ''}>现在${rc.kind === 'week' ? '做一次周回顾' : '做一次月回顾'}（${due.have} 篇）</button></div>
        ${lastLog.length ? `<div class="mem-note-sub">${lastLog.map(x => esc((x.ok ? '✓ ' : '✗ ') + (x.name || '') + (x.info ? ' · ' + x.info : '') + ' · ' + fmtTime(x.at))).join('<br>')}</div>` : ''}
        <div class="mem-chips">${chips}</div>
        <div class="mem-note-sub">这段时期有 ${cand.length} 篇还没归并的总结${cand.length ? '，勾上就能合' : ''}</div>
        <div class="mem-list">`;
        if (!cand.length) html += `<div class="mem-empty">这段时间没有可合成的总结</div>`;
        cand.forEach(j => {
            const tag = core0.journalMetaTag(j);
            const on = reviewSel.has(j.id);
            html += `<div class="mem-item has-check">
                <button type="button" class="mem-pick ${on ? 'is-on' : ''}" data-act="review-pick" data-id="${j.id}" aria-label="选择">${on ? '✓' : ''}</button>
                <div class="mem-item-main">
                    <div class="mem-item-text">${esc(j.title || '无题')}${esc(tag)}</div>
                    <div class="mem-item-sub">${dayOf(j.createdAt)} · ${(j.content || '').slice(0, 40).replace(/\s+/g, ' ')}…</div>
                </div>
            </div>`;
        });
        html += `</div>
        <div class="mem-row-actions"><button type="button" data-act="review-all">全选这些</button>
            <button type="button" class="primary" data-act="review-make" ${selN < 2 ? 'disabled' : ''}>${selN >= 2 ? ('合成阶段回顾（' + selN + ' 篇）') : '至少选 2 篇'}</button>
        </div>`;

        const bigs = core0.bigJournalsOf(chat);
        html += `<div class="mem-note-sub" style="margin-top:14px;">已有的阶段回顾（${bigs.length}）— 已收进去 ${stat.kids} 篇小总结</div><div class="mem-list">`;
        if (!bigs.length) html += `<div class="mem-empty">还没有阶段回顾</div>`;
        bigs.forEach(j => {
            const kids = core0.childrenOf(chat, j.id);
            const open = reviewOpenId === j.id;
            html += `<div class="mem-item ${open ? '' : ''}">
                <div class="mem-item-main">
                    <div class="mem-item-text"><span class="mem-tag high">阶段回顾</span>${esc(j.title || '无题')}</div>
                    <div class="mem-item-sub">由 ${kids.length} 篇合成 · ${dayOf(j.createdAt)}${(j.period && j.period.label) ? (' · ' + esc(j.period.label)) : ''}</div>
                    ${open ? `<div class="mem-item-sub" style="white-space:pre-wrap;color:#555;margin-top:6px;">${esc(j.content || '（没有正文）')}</div>` : ''}
                </div>
                <div class="mem-item-btns">
                    <button type="button" data-act="review-open" data-id="${j.id}">${open ? '收起' : '查看'}</button>
                    <button type="button" data-act="review-split" data-id="${j.id}">拆开</button>
                    <button type="button" class="danger" data-act="review-del" data-id="${j.id}">删</button>
                </div>
            </div>`;
        });
        html += `</div>`;
        return html;
    }

    function renderTimeline(chat) {
        const core0 = core();
        const prs = core0.promisesOf(chat);
        const pend = prs.filter(p => p.status === 'pending');
        const done = prs.filter(p => p.status !== 'pending');
        const tl = core0.timelineOf(chat);
        const now = Date.now();
        const dayOf = ts => { try { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate(); } catch (e) { return ''; } };

        let html = `<div class="mem-note">约定 = 明确答应过、还没兑现的事；还没兑现的会提醒角色别忘了。时间线 = 谁·何时·发生了什么，按时间排，帮角色别弄混先后。</div>
        <div class="mem-note-sub">还没兑现的约定（${pend.length}）</div>
        <div class="mem-add"><input id="mem-pr-text" type="text" maxlength="120" placeholder="答应过什么，比如：周末一起去看海"><input id="mem-pr-due" type="text" maxlength="24" style="flex:0 0 82px" placeholder="说好的时间"><button type="button" data-act="pr-add">添加</button></div>
        <div class="mem-list">`;
        if (!pend.length) html += `<div class="mem-empty">没有待兑现的约定</div>`;
        pend.forEach(p => {
            const over = core0.promiseOverdue(p, now);
            html += `<div class="mem-item">
                <div class="mem-item-main">
                    <div class="mem-item-text">${p.who ? `<span class="mem-tag edit">${esc(p.who)}</span>` : ''}${over ? '<span class="mem-tag off">已过期</span>' : ''}${esc(p.text)}</div>
                    <div class="mem-item-sub">${p.due ? ('说好：' + esc(p.due)) : '没说时间'} · ${dayOf(p.createdAt)}</div>
                </div>
                <div class="mem-item-btns">
                    <button type="button" data-act="pr-done" data-id="${p.id}">兑现了</button>
                    <button type="button" data-act="pr-drop" data-id="${p.id}">算了</button>
                    <button type="button" class="danger" data-act="pr-del" data-id="${p.id}">删</button>
                </div>
            </div>`;
        });
        html += `</div>`;
        if (done.length) {
            html += `<div class="mem-note-sub" style="margin-top:6px;">已兑现 / 已算了（${done.length}）</div><div class="mem-list">`;
            done.forEach(p => {
                html += `<div class="mem-item is-dim">
                    <div class="mem-item-main">
                        <div class="mem-item-text"><span class="mem-tag ${p.status === 'done' ? 'up' : 'low'}">${p.status === 'done' ? '已兑现' : '算了'}</span>${esc(p.text)}</div>
                        <div class="mem-item-sub">${p.due ? ('原定：' + esc(p.due)) : ''}</div>
                    </div>
                    <div class="mem-item-btns">
                        <button type="button" data-act="pr-reopen" data-id="${p.id}">恢复</button>
                        <button type="button" class="danger" data-act="pr-del" data-id="${p.id}">删</button>
                    </div>
                </div>`;
            });
            html += `</div>`;
        }
        html += `<div class="mem-note-sub" style="margin-top:14px;">时间线（${tl.length}）— 发生过的事，按时间从早到晚</div>
        <div class="mem-add"><input id="mem-tl-when" type="text" maxlength="24" style="flex:0 0 80px" placeholder="时间"><input id="mem-tl-who" type="text" maxlength="16" style="flex:0 0 52px" placeholder="谁"><input id="mem-tl-what" type="text" maxlength="120" placeholder="发生了什么"><button type="button" data-act="tl-add">添加</button></div>
        <div class="mem-list">`;
        if (!tl.length) html += `<div class="mem-empty">还没有时间线</div>`;
        tl.forEach(x => {
            html += `<div class="mem-item">
                <div class="mem-item-main">
                    <div class="mem-item-text">${x.when ? `<span class="mem-tag when">${esc(x.when)}</span>` : ''}${x.who ? `<span class="mem-tag cat">${esc(x.who)}</span>` : ''}${esc(x.what)}</div>
                    <div class="mem-item-sub">${x.source === 'journal' ? '总结里抽出来的' : '手写'}</div>
                </div>
                <div class="mem-item-btns">
                    <button type="button" class="danger" data-act="tl-del" data-id="${x.id}">删</button>
                </div>
            </div>`;
        });
        html += `</div>`;
        return html;
    }

    function renderDiag(chat) {
        const m = core().ensure(chat);
        const d = core().diagnose(chat);
        const st = d.stats;
        const vs = d.vector;
        const cap = d.capacity || core().capacityStat(chat);
        const capOpts = [0, 80, 150, 300, 600];
        if (capOpts.indexOf(cap.max) < 0) capOpts.push(cap.max);   // 导入/旧数据里的自定义值也要能显示出来
        capOpts.sort((a, b) => a - b);
        let html = `<div class="mem-grid">
            <div><b>${st.journals}</b><span>篇总结</span></div>
            <div><b>${st.fragments}</b><span>段原文</span></div>
            <div><b>${st.coverage}%</b><span>原文覆盖</span></div>
            <div><b>${st.facts}</b><span>条事实</span></div>
            <div><b>${vs.done}/${vs.total}</b><span>已向量化</span></div>
            <div><b>${st.mode === 'vector' ? '向量' : (st.mode === 'summary' ? '总结向量' : '传统')}</b><span>记忆方式</span></div>
        </div>
        <div class="mem-note-sub">来源：聊天原话 ${st.fragments} 段 · 线下剧情 ${st.tmomentJournals || 0} 条 · 通话 ${st.extCalls || 0} 条 · 朋友圈 ${st.extMoments || 0} 条</div>
        <div class="mem-note-sub">挂念 ${(m.followups || []).filter(f => !f.resolved && f.status !== 'resolved' && !f.disputed).length} 条还挂着 · 从前 ${(m.bygones || []).length} 条 · 约定 ${(m.promises || []).filter(p => p.status === 'pending').length} 条待兑现 · 时间线 ${(m.timeline || []).length} 条 · 阶段回顾 ${core().bigJournalsOf(chat).length} 篇（收了 ${core().bigSummaryStat(chat).kids} 篇小总结）</div>

        <div class="mem-note-sub" style="margin-top:12px;">容量与召回</div>
        <div class="mem-row-actions">
            <span class="mem-switch">上限
                <select class="mem-select" id="mem-cap-max" data-act="cap-set">
                    ${capOpts.map(v => `<option value="${v}" ${cap.max === v ? 'selected' : ''}>${v ? (v + ' 条') : '不限'}</option>`).join('')}
                </select>
            </span>
            <span class="mem-switch">每次带 <input class="mem-num-input" id="mem-cap-topk" data-act="cap-set" type="number" min="1" max="20" value="${cap.topK || 6}"> 条</span>
        </div>
        <div class="mem-row-actions">
            <button type="button" data-act="cap-apply">按容量整理</button>
            <button type="button" data-act="cap-restore">恢复淡忘</button>
        </div>
        <div class="mem-note-sub">现在 ${cap.total} 条记忆，参与回忆 ${cap.alive} 条${cap.forgotten ? ('，已淡忘 ' + cap.forgotten + ' 条') : ''}</div>

        <div class="mem-row-actions">
            <button type="button" data-act="vec-run">立即向量化</button>
            <button type="button" data-act="mem-export">导出记忆</button>
            <button type="button" data-act="mem-import">导入记忆</button>
        </div>
        <div class="mem-list">`;
        if (!d.issues.length) html += `<div class="mem-empty">没发现问题，挺健康</div>`;
        d.issues.forEach(it => {
            html += `<div class="mem-issue ${it.level}">${esc(it.text)}</div>`;
        });
        html += `</div>`;
        html += renderRecallTrace(chat, m);
        return html;
    }

    /* 召回明细：上一次聊天/检索时「检索词是什么、谁进了候选、各自多少分、谁被跳过、最后注入了哪些」 */
    function renderRecallTrace(chat, m) {
        const lr = m && m.lastRecall;
        if (!lr) return `<div class="mem-note-sub" style="margin-top:14px;">上次召回明细</div><div class="mem-empty">还没有记录：带检索词聊一句或让角色回一条后再来看</div>`;
        const modeTxt = lr.mode === 'vector' ? '向量' : (lr.mode === 'summary' ? '总结向量' : '传统关键词');
        const blk = lr.block;
        const cands = Array.isArray(lr.candidates) ? lr.candidates : [];
        const skipped = Array.isArray(lr.skipped) ? lr.skipped : [];
        let html = `<div class="mem-note-sub" style="margin-top:14px;">上次召回明细</div>
        <div class="mem-note-sub">${fmtTime(lr.at)} · 检索词「${esc(lr.query)}」 · ${modeTxt}</div>
        <div class="mem-note-sub">关键词命中 ${lr.kwHits || 0} 条 · 语义命中 ${lr.semHits || 0} 条 · 候选 ${cands.length} 条 · 实际注入 ${(lr.injected || []).length} 条（${lr.usedChars || 0}/${lr.budget} 字，每次最多 ${lr.maxHits} 条）</div>`;
        if (blk) html += `<div class="mem-note-sub">这一轮整块记忆 ${blk.chars} 字：相关原文 ${blk.relevant} 条 · 收藏全文 ${blk.fav} 篇 · 提要 ${blk.brief} 篇${blk.hasHead ? ' · 含事实/自我/从前/挂念/约定段' : ''}</div>`;
        html += `<div class="mem-list">`;
        if (!cands.length && !skipped.length) html += `<div class="mem-empty">这次没有候选命中</div>`;
        cands.forEach(c => {
            html += `<div class="mem-item">
                <div class="mem-item-main">
                    <div class="mem-item-text">${c.injected ? '<span class="mem-tag up">已注入</span>' : '<span class="mem-tag low">没注入</span>'}${esc((c.title || '无题').slice(0, 30))}</div>
                    <div class="mem-item-sub">分数 ${(c.score == null ? 0 : c.score)}${c.start ? (' · 第 ' + c.start + ' 条起') : ''}</div>
                </div>
            </div>`;
        });
        skipped.forEach(s => {
            html += `<div class="mem-item is-dim">
                <div class="mem-item-main">
                    <div class="mem-item-text"><span class="mem-tag off">跳过</span>${esc((s.title || '无题').slice(0, 30))}</div>
                    <div class="mem-item-sub">${esc(s.reason || '')}${s.score != null ? (' · 分数 ' + s.score) : ''}</div>
                </div>
            </div>`;
        });
        html += `</div>`;
        return html;
    }
    async function handleAction(act, btn) {
        const chat = currentChat();
        if (!chat || !core()) return;
        const id = btn.dataset.id || '';

        if (act === 'close') return close();
        if (act === 'review-kind') {
            reviewKind = btn.dataset.kind || 'month';
            reviewSel.clear();
            render();
            return;
        }
        if (act === 'review-pick') {
            if (reviewSel.has(id)) reviewSel.delete(id); else reviewSel.add(id);
            const on = reviewSel.has(id);
            btn.classList.toggle('is-on', on);
            btn.textContent = on ? '✓' : '';
            const mk = document.querySelector('#mem-panel [data-act="review-make"]');
            if (mk) {
                mk.disabled = reviewSel.size < 2;
                mk.textContent = reviewSel.size >= 2 ? ('合成阶段回顾（' + reviewSel.size + ' 篇）') : '至少选 2 篇';
            }
            return;
        }
        if (act === 'review-all') {
            const cand = core().periodCandidates(chat, { kind: reviewKind });
            const allOn = cand.length && cand.every(j => reviewSel.has(j.id));
            reviewSel.clear();
            if (!allOn) cand.forEach(j => reviewSel.add(j.id));
            render();
            return;
        }
        if (act === 'review-open') {
            reviewOpenId = (reviewOpenId === id) ? '' : id;
            render();
            return;
        }
        if (act === 'review-make') {
            const cand = core().periodCandidates(chat, { kind: reviewKind });
            const ids = cand.filter(j => reviewSel.has(j.id)).map(j => j.id);
            if (ids.length < 2) return toast('至少选 2 篇');
            if (typeof window.generateBigJournal !== 'function') return toast('合成功能没加载好');
            btn.disabled = true;
            const before = reviewSel.size;
            const res = await window.generateBigJournal(chat, ids, { kind: reviewKind });
            btn.disabled = false;
            if (res && res.ok) {
                reviewSel.clear();
                reviewOpenId = res.journal ? res.journal.id : '';
                render();
                toast('已合成《' + ((res.journal && res.journal.title) || '阶段回顾') + '》，收了 ' + before + ' 篇');
            } else {
                toast('没合成成功：' + ((res && res.err) || '未知原因'));
            }
            return;
        }
        if (act === 'review-split') {
            core().unlinkBigJournal(chat, id, false);
            await save(); render(); toast('已拆开，小总结回到列表（这篇阶段回顾还在）');
            return;
        }
        if (act === 'review-del') {
            if (!confirm('删掉这篇阶段回顾？里面的小总结会放回列表，不会跟着删。')) return;
            core().unlinkBigJournal(chat, id, true);
            if (reviewOpenId === id) reviewOpenId = '';
            await save(); render();
            return;
        }
        if (act === 'review-auto') {
            core().setReviewCfg(chat, { on: !!btn.checked });
            await save(); render();
            return;
        }
        if (act === 'review-span') {
            core().setReviewCfg(chat, { kind: btn.value === 'week' ? 'week' : 'month' });
            await save(); render();
            return;
        }
        if (act === 'review-min') {
            core().setReviewCfg(chat, { minCount: parseInt(btn.value, 10) || 3 });
            await save(); render();
            return;
        }
        if (act === 'review-now') {
            btn.disabled = true;
            const res = await runReviewNow(chat);
            btn.disabled = false;
            if (res && res.ok) {
                reviewSel.clear();
                reviewOpenId = res.journal ? res.journal.id : '';
                render();
                toast('已合成本次回顾');
            } else {
                render();
                toast((res && res.err) || '这次没合成功');
            }
            return;
        }
        if (act === 'pr-add') {
            const tEl = $('mem-pr-text'), dEl = $('mem-pr-due');
            const v = tEl ? tEl.value.trim() : '';
            if (!v) return toast('先写答应过什么');
            core().addPromise(chat, v, { due: dEl ? dEl.value.trim() : '', source: 'manual' });
            await save(); render(); toast('已记下约定');
            return;
        }
        if (act === 'pr-done' || act === 'pr-drop' || act === 'pr-reopen') {
            core().setPromise(chat, id, { status: act === 'pr-done' ? 'done' : (act === 'pr-drop' ? 'dropped' : 'pending') });
            await save(); render();
            if (act === 'pr-done') toast('已兑现');
            return;
        }
        if (act === 'pr-del') {
            core().removePromise(chat, id);
            await save(); render();
            return;
        }
        if (act === 'tl-add') {
            const wEl = $('mem-tl-when'), whoEl = $('mem-tl-who'), tEl = $('mem-tl-what');
            const what = tEl ? tEl.value.trim() : '';
            if (!what) return toast('先写发生了什么');
            core().addTimeline(chat, { when: wEl ? wEl.value.trim() : '', who: whoEl ? whoEl.value.trim() : '', what: what, source: 'manual' });
            await save(); render(); toast('已加进时间线');
            return;
        }
        if (act === 'tl-del') {
            core().removeTimeline(chat, id);
            await save(); render();
            return;
        }
        if (act === 'fact-add') {
            const input = $('mem-fact-input');
            const v = input ? input.value.trim() : '';
            if (!v) return toast('先写一句事实');
            core().addFact(chat, v, { source: 'manual', conf: 0.9, cat: (factCat === 'all' ? 'you' : factCat) });
            await save(); render(); toast('已加入长期事实');
            return;
        }
        if (act === 'fact-cat') {
            factCat = btn.dataset.cat || 'all';
            render();
            return;
        }
        if (act === 'fact-sort') {
            factSort = (factSort === 'new') ? 'old' : 'new';
            render();
            return;
        }
        if (act === 'fact-cat-cycle') {
            core().cycleFactCat(chat, id);
            await save(); render();
            return;
        }
        if (act === 'fact-confirm') {
            core().confirmFact(chat, id);
            await save(); render(); toast('已确认这条事实');
            return;
        }
        if (act === 'fact-faded-restore') {
            if (core().restoreFact) core().restoreFact(chat, id);
            else core().setFactFlag(chat, id, 'forgotten', false);
            await save(); render(); toast('已放回记住的事实');
            return;
        }
        if (act === 'fact-faded-del') {
            if (!confirm('彻底删掉这条？删了就找不回来了。')) return;
            core().removeFact(chat, id);
            await save(); render();
            return;
        }
        if (act === 'fact-pin' || act === 'fact-invalid') {
            const m = core().ensure(chat);
            const f = (m.facts || []).find(x => x.id === id);
            if (!f) return;
            core().setFactFlag(chat, id, act === 'fact-pin' ? 'pinned' : 'invalid', act === 'fact-pin' ? !f.pinned : !f.invalid);
            await save(); render();
            return;
        }
        if (act === 'fact-del') {
            if (!confirm('删掉这条事实？')) return;
            core().removeFact(chat, id);
            factSel.delete(id);
            await save(); render();
            return;
        }
        if (act === 'fact-edit') {
            editingFactId = id;
            render();
            return;
        }
        if (act === 'fact-edit-cancel') {
            editingFactId = null;
            render();
            return;
        }
        if (act === 'fact-edit-save') {
            const inp = $('mem-fact-edit');
            const v = inp ? inp.value.trim() : '';
            if (!v) return toast('内容不能为空');
            core().editFact(chat, id, v);
            editingFactId = null;
            await save(); render(); toast('已保存');
            return;
        }
        if (act === 'fact-multi') {
            factMulti = !factMulti;
            if (!factMulti) factSel.clear();
            render();
            return;
        }
        if (act === 'fact-check') {
            if (factSel.has(id)) factSel.delete(id); else factSel.add(id);
            render();
            return;
        }
        if (act === 'fact-del-selected') {
            if (!factSel.size) return toast('先勾选要删的事实');
            if (!confirm('删掉选中的 ' + factSel.size + ' 条事实？')) return;
            const n = factSel.size;
            factSel.forEach(fid => core().removeFact(chat, fid));
            factSel.clear();
            await save(); render(); toast('已删除 ' + n + ' 条');
            return;
        }
        if (act === 'fact-tidy') return tidyFacts(chat);
        if (act === 'fact-distill') return distillFacts(chat, null, {});
        if (act === 'self-save') {
            core().setSelf(chat, {
                you: ($('mem-self-you') || {}).value || '',
                me: ($('mem-self-me') || {}).value || '',
                growth: ($('mem-self-growth') || {}).value || ''
            });
            const moodEl = $('mem-mood');
            if (moodEl) core().setMood(chat, moodEl.value);
            await save(); render(); toast('自我认知已保存');
            return;
        }
        if (act === 'auto-self-toggle' || act === 'auto-self-every') {
            const m = core().ensure(chat);
            if (!m.autoSelf) m.autoSelf = { on: false, every: 12 };
            const onEl = $('mem-auto-self');
            const everyEl = $('mem-auto-self-every');
            if (onEl) m.autoSelf.on = !!onEl.checked;
            if (everyEl) m.autoSelf.every = Math.max(3, Math.min(50, parseInt(everyEl.value, 10) || 12));
            m.updatedAt = Date.now();
            await save(); render();
            return;
        }
        if (act === 'mood-every') {
            core().setMoodCfg(chat, { every: parseInt(btn.value, 10) || 1 });
            await save(); render();
            return;
        }
        if (act === 'autosum-on') {
            core().setAutoSumCfg(chat, { on: !!btn.checked });
            await save(); render();
            return;
        }
        if (act === 'autosum-kind') {
            core().setAutoSumCfg(chat, { kind: btn.value });
            await save(); render();
            return;
        }
        if (act === 'autosum-every') {
            core().setAutoSumCfg(chat, { every: parseInt(btn.value, 10) || 20 });
            await save(); render();
            return;
        }
        if (act === 'self-distill') return distillSelf(chat);
        if (act === 'self-clear') {
            if (!confirm('删掉当前这一版长期理解？（历史版本仍保留）')) return;
            core().clearSelf(chat);
            selfViewV = null;
            await save(); render(); toast('已删除');
            return;
        }
        if (act === 'self-view') {
            selfViewV = id ? Number(id) : null;
            render();
            return;
        }
        if (act === 'self-restore') {
            if (!confirm('恢复这一版？当前这版会存进历史，不算丢失。')) return;
            const r = core().restoreSelf(chat, Number(id));
            selfViewV = null;
            await save(); render(); toast(r ? ('已恢复到 v' + r.v + '（内容为旧版）') : '没找到这一版');
            return;
        }
        if (act === 'ext-pin' || act === 'ext-mute' || act === 'ext-del') {
            const m = core().ensure(chat);
            const x = (m.ext || []).find(v => v.id === id);
            if (!x) return;
            if (act === 'ext-pin') x.pinned = !x.pinned;
            else if (act === 'ext-mute') x.muted = !x.muted;
            else x.deleted = true;
            m.updatedAt = Date.now();
            if (x.id && m.vec && m.vec.items && m.vec.items['x:' + x.id] && (x.deleted || x.muted)) delete m.vec.items['x:' + x.id];
            await save(); render();
            return;
        }
        if (act === 'frag-pin' || act === 'frag-mute') {
            const m = core().ensure(chat);
            const f = (m.fragments || []).find(x => x.id === id);
            if (!f) return;
            if (act === 'frag-pin') f.pinned = !f.pinned; else f.muted = !f.muted;
            m.updatedAt = Date.now();
            await save(); render();
            return;
        }
        /* 修补：改的是碎片自己的文本，聊天原文不动；检索和注入都用修补后的版本 */
        if (act === 'frag-edit') {
            editingFragId = id;
            fragEditText = '';
            render();
            return;
        }
        if (act === 'frag-edit-cancel') {
            editingFragId = null; fragEditText = '';
            render();
            return;
        }
        if (act === 'frag-edit-save') {
            const ta = $('mem-frag-edit');
            const v = ta ? String(ta.value || '').trim() : '';
            if (!v) return toast('内容不能为空');
            const m = core().ensure(chat);
            const f = (m.fragments || []).find(x => x.id === id);
            if (!f) return;
            f.override = v.slice(0, 4000);
            f.overrideAt = Date.now();
            editingFragId = null; fragEditText = '';
            m.updatedAt = Date.now();
            await save(); render(); toast('碎片已修补');
            maybeVectorize(chat);
            return;
        }
        if (act === 'frag-reset') {
            if (!confirm('还原成聊天原文？修补的内容会丢掉。')) return;
            const m = core().ensure(chat);
            const f = (m.fragments || []).find(x => x.id === id);
            if (!f) return;
            delete f.override; delete f.overrideAt;
            m.updatedAt = Date.now();
            await save(); render(); toast('已还原原文');
            maybeVectorize(chat);
            return;
        }
        /* 重要 / 次要：手动调这段原话的分量（跟「别忘」分开） */
        if (act === 'frag-sal') {
            const m = core().ensure(chat);
            const f = (m.fragments || []).find(x => x.id === id);
            if (!f) return;
            const want = btn.dataset.sal || '';
            f.sal = (f.sal === want) ? '' : want;
            m.updatedAt = Date.now();
            await save(); render();
            return;
        }
        if (act === 'frag-del') {
            if (!confirm('删掉这段原文碎片？')) return;
            const m = core().ensure(chat);
            m.fragments = (m.fragments || []).filter(x => x.id !== id);
            if (m.vec && m.vec.items) {
                Object.keys(m.vec.items).forEach(k => { if (m.vec.items[k] && m.vec.items[k].ref === id) delete m.vec.items[k]; });
                m.vec.n = Object.keys(m.vec.items).length;
            }
            await save(); render();
            return;
        }
        if (act === 'frag-del-muted') {
            const m = core().ensure(chat);
            const n = (m.fragments || []).filter(f => f.muted).length;
            if (!n) return toast('没有失效碎片');
            if (!confirm('删掉 ' + n + ' 段已标失效的碎片？')) return;
            m.fragments = (m.fragments || []).filter(f => !f.muted);
            await save(); render(); toast('已删除 ' + n + ' 段');
            return;
        }
        if (act === 'backfill') {
            const r = core().backfill(chat, {});
            await save(); render();
            toast(r.added ? ('补织完成 · 新增 ' + r.added + ' 段') : '没有需要补织的区间');
            maybeVectorize(chat);
            return;
        }
        if (act === 'backfill-clear') {
            if (!confirm('清除所有补织出来的碎片？（原有总结切出来的碎片不受影响）')) return;
            core().backfill(chat, { clear: true });
            await save(); render(); toast('已清除补织碎片');
            return;
        }
        /* ---------------- 挂念 / 从前 ---------------- */
        if (act === 'fu-add') {
            const input = $('mem-fu-input');
            const v = input ? input.value.trim() : '';
            if (!v) return toast('先写一句 TA 还惦记着的事');
            core().addFollowup(chat, v, { source: 'manual' });
            await save(); render(); toast('已加入挂念');
            return;
        }
        if (act === 'fu-mention') {
            core().setFollowup(chat, id, { mention: true });
            await save(); render();
            return;
        }
        if (act === 'fu-resting') {
            const m = core().ensure(chat);
            const f = (m.followups || []).find(x => x.id === id);
            if (!f) return;
            core().setFollowup(chat, id, { status: f.status === 'resting' ? 'active' : 'resting' });
            await save(); render();
            return;
        }
        if (act === 'fu-resolve') {
            const m = core().ensure(chat);
            const f = (m.followups || []).find(x => x.id === id);
            if (!f) return;
            core().setFollowup(chat, id, { status: f.resolved ? 'active' : 'resolved' });
            await save(); render();
            return;
        }
        if (act === 'fu-dispute') {
            const m = core().ensure(chat);
            const f = (m.followups || []).find(x => x.id === id);
            if (!f) return;
            core().setFollowup(chat, id, { disputed: !f.disputed });
            await save(); render();
            return;
        }
        if (act === 'fu-pin') {
            const m = core().ensure(chat);
            const f = (m.followups || []).find(x => x.id === id);
            if (!f) return;
            core().setFollowup(chat, id, { pinned: !f.pinned });
            await save(); render();
            return;
        }
        if (act === 'fu-del') {
            if (!confirm('删掉这条挂念？')) return;
            core().removeFollowup(chat, id);
            await save(); render();
            return;
        }
        if (act === 'bg-add') {
            const textEl = $('mem-bg-input'), whenEl = $('mem-bg-when');
            const v = textEl ? textEl.value.trim() : '';
            if (!v) return toast('先写一件从前的事');
            core().addBygone(chat, v, { when: whenEl ? whenEl.value : '' });
            await save(); render(); toast('已加入从前');
            return;
        }
        if (act === 'bg-edit') { editingBygoneId = id; render(); return; }
        if (act === 'bg-edit-cancel') { editingBygoneId = null; render(); return; }
        if (act === 'bg-edit-save') {
            const t = $('mem-bg-edit'), w = $('mem-bg-edit-when');
            const v = t ? t.value.trim() : '';
            if (!v) return toast('内容不能为空');
            core().setBygone(chat, id, { text: v, when: w ? w.value : '' });
            editingBygoneId = null;
            await save(); render(); toast('已保存');
            return;
        }
        if (act === 'bg-del') {
            if (!confirm('删掉这条从前的记忆？')) return;
            core().removeBygone(chat, id);
            await save(); render();
            return;
        }
        if (act === 'mem-export') return exportMemory(chat);
        if (act === 'mem-import') return importMemory(chat);
        if (act === 'cap-set') {
            const maxEl = $('mem-cap-max');
            const tkEl = $('mem-cap-topk');
            core().setCapacity(chat, {
                max: maxEl ? parseInt(maxEl.value, 10) : undefined,
                topK: tkEl ? parseInt(tkEl.value, 10) : undefined
            });
            await save(); render();
            return;
        }
        if (act === 'cap-apply') {
            const r = core().applyForget(chat);
            await save(); render();
            if (!r.max) return toast('现在是不限容量，不用整理');
            toast(r.forgotten ? ('淡忘了 ' + r.forgotten + ' 条，还剩 ' + r.alive + ' 条') : ('没超上限，' + r.total + '/' + r.max));
            return;
        }
        if (act === 'cap-restore') {
            const n = core().restoreForgotten(chat);
            await save(); render();
            toast(n ? ('已恢复 ' + n + ' 条') : '没有需要恢复的');
            return;
        }
        if (act === 'dream-run') return runDream(chat, {});
        if (act === 'dream-toggle') {
            const onEl = $('mem-dream-on');
            const everyEl = $('mem-dream-every');
            const m = core().ensure(chat);
            if (!m.dream) m.dream = { on: false, every: 10, lastAt: 0, log: [] };
            if (onEl) m.dream.on = !!onEl.checked;
            if (everyEl) m.dream.every = Math.max(3, Math.min(50, parseInt(everyEl.value, 10) || 10));
            m.dream.baseJournalCount = (chat.memoryJournals || []).length;
            m.updatedAt = Date.now();
            await save(); render();
            return;
        }
        if (act === 'vec-run') {
            const st = core().vectorStatus(chat);
            if (st.mode === 'traditional') return toast('先在总结设置里选带向量的记忆方式');
            if (!st.configured) return toast('先去「设置 · API」配好 Embedding API');
            btn.disabled = true;
            try {
                const r = await core().vectorizeChat(chat, {});
                await save(); toast('向量化完成 · ' + r.done + '/' + r.total);
            } catch (e) { toast('向量化失败：' + (e.message || e)); }
            btn.disabled = false;
            render();
            return;
        }
    }

    async function maybeVectorize(chat) {
        try {
            if (!core().embCfg || !core().embCfg()) return;
            if (core().getMode(chat) === 'traditional') return;
            await core().vectorizeChat(chat, {});
            await save();
        } catch (e) { }
    }

    /* ---------------- 导入 / 导出 ---------------- */
    function safeName(s) {
        return String(s || 'memory').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30);
    }

    function exportMemory(chat) {
        try {
            const name = chat.remarkName || chat.realName || chat.name || '未命名';
            const payload = {
                app: 'mie.memory',
                v: 1,
                exportedAt: new Date().toISOString(),
                char: { id: chat.id, name: name },
                memoryMeta: core().ensure(chat),
                journals: chat.memoryJournals || []
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = '记忆_' + safeName(name) + '_' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { } }, 4000);
            toast('已导出记忆文件');
        } catch (e) { toast('导出失败：' + (e.message || e)); }
    }

    function importMemory(chat) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', async () => {
            const file = input.files && input.files[0];
            if (!file) { input.remove(); return; }
            try {
                const text = await file.text();
                const data = JSON.parse(text);
                if (!data || !data.memoryMeta || typeof data.memoryMeta !== 'object') throw new Error('不是记忆文件');
                const mm = data.memoryMeta;
                const nf = (mm.facts || []).length, ns = (mm.fragments || []).length, ne = (mm.ext || []).length;
                const nfu = (mm.followups || []).length, nbg = (mm.bygones || []).length;
                const nj = (data.journals || []).length;
                if (!confirm('导入「' + ((data.char && data.char.name) || '未知角色') + '」的记忆？\n' +
                    '事实 ' + nf + ' 条 / 碎片 ' + ns + ' 段 / 其他来源 ' + ne + ' 条 / 总结 ' + nj + ' 篇\n' +
                    '挂念 ' + nfu + ' 条 / 从前 ' + nbg + ' 条\n' +
                    '会覆盖当前这个角色的记忆设置、事实、自我认知、碎片；总结会按 id 合并，不重复。')) {
                    input.remove(); return;
                }
                chat.memoryMeta = mm;
                if (!Array.isArray(chat.memoryJournals)) chat.memoryJournals = [];
                const byId = new Map(chat.memoryJournals.map(j => [j.id, j]));
                (data.journals || []).forEach(j => { if (j && j.id && !byId.has(j.id)) chat.memoryJournals.push(j); });
                core().ensure(chat);
                core().syncChat(chat);
                await save();
                render();
                toast('记忆已导入');
            } catch (e) {
                toast('导入失败：' + (e.message || e));
            }
            input.remove();
        });
        input.click();
    }

    /* ---------------- AI 提炼 ---------------- */
    async function askAI(sys, user) {
        if (typeof resolveAuxiliaryApiConfig !== 'function' || typeof buildChatApiRequest !== 'function' || typeof fetchAiResponse !== 'function') {
            throw new Error('当前版本没有可用的总结 API');
        }
        const cfg = resolveAuxiliaryApiConfig('journal');
        if (!cfg || !cfg.url || !cfg.key || !cfg.model) throw new Error('请先在「设置 · API」里配好 API');
        const req = buildChatApiRequest(cfg, [{ role: 'system', content: sys }, { role: 'user', content: user }], { temperature: 0.3 });
        const raw = await fetchAiResponse(cfg, req.requestBody, req.headers, req.endpoint);
        return String(raw || '');
    }

    function pickJSON(text, opener, closer) {
        const s = String(text || '').replace(/```(?:json)?/gi, '');
        const a = s.indexOf(opener);
        const b = s.lastIndexOf(closer);
        if (a < 0 || b <= a) return null;
        try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
    }

    function journalContext(chat, onlyJournals) {
        const list = onlyJournals && onlyJournals.length ? onlyJournals : (chat.memoryJournals || []);
        return list.slice(-6).map(j => '《' + (j.title || '无题') + '》\n' + String(j.content || '').slice(0, 800)).join('\n\n');
    }

    async function distillFacts(chat, journals, opts) {
        const o = opts || {};
        const ctx = journalContext(chat, journals);
        if (!ctx) return o.silent ? null : toast('还没有总结，先攒几篇再提炼');
        const name = chat.remarkName || chat.realName || chat.name || 'TA';
        const sys = '你是长期记忆整理器。只提取「以后还会用到、并且明确发生过」的硬事实：喜好、禁忌、约定、称呼、纪念日、重要关系、明确承诺。不要写情绪形容、不要重复。';
        const user = `角色：${name}\n\n以下是聊天总结：\n${ctx}\n\n请提炼最多 8 条事实，并顺手写一句这个角色此刻的心情。` +
            `\n输出 JSON 对象：{"facts":[{"text":"一句不超过 20 字的事实","conf":0.0到1.0 的把握,"cat":"you|between|people|self|past","guess":false}],"mood":"第一人称，两句话，30~60 字"}` +
            `\ncat 是这条归到哪个罐子：you=关于对方（喜好/禁忌/习惯/称呼）、between=你们之间（约定/纪念日/共同经历）、people=对方身边的人、self=你自己（这个角色的处境和偏好）、past=往事。` +
            `\nguess：只有「材料里没明说、只是你推断出来的」才填 true；明确发生过的填 false。` +
            `\n只输出 JSON，不要任何解释。`;
        try {
            if (!o.silent) toast('正在提炼事实…');
            const raw = await askAI(sys, user);
            const obj = pickJSON(raw, '{', '}');
            const arr = (obj && Array.isArray(obj.facts)) ? obj.facts : (Array.isArray(pickJSON(raw, '[', ']')) ? pickJSON(raw, '[', ']') : []);
            let n = 0;
            arr.forEach(it => {
                const t = (typeof it === 'string' ? it : (it && it.text)) || '';
                if (!String(t).trim()) return;
                const before = (core().ensure(chat).facts || []).length;
                core().addFact(chat, String(t).trim(), {
                    conf: (it && typeof it.conf === 'number') ? it.conf : 0.7,
                    source: o.fromDream ? '做梦' : '摘要提炼',
                    cat: (it && core().FACT_CATS && core().FACT_CATS[it.cat]) ? it.cat : 'you',
                    guessed: !!(it && it.guess),
                    fromDream: !!o.fromDream
                });
                if ((core().ensure(chat).facts || []).length > before) n++;
            });
            if (obj && obj.mood) core().setMood(chat, obj.mood);
            await save();
            if (!o.silent) { render(); toast(n ? ('提炼完成 · ' + n + ' 条') : '这次没提炼出新事实'); }
            return n;
        } catch (e) {
            if (!o.silent) toast('提炼失败：' + (e.message || e));
            return null;
        }
    }

    async function distillSelf(chat, opts) {
        const o = opts || {};
        const m = core().ensure(chat);
        const facts = core().factsForPrompt(chat, { max: 12 }).map(f => '- ' + f.text).join('\n');
        const ctx = journalContext(chat).slice(0, 3000);
        if (!ctx && !facts) return o.silent ? null : toast('先攒几篇总结或几条事实');
        const name = chat.remarkName || chat.realName || chat.name || 'TA';
        const me = chat.myName || '我';
        const sys = `你就是${name}。现在要用你自己的口吻，写下你心里关于${me}的长期理解。只依据给的材料，不编造具体事件；不要写成分析报告或人物小传，要像心里话、像自言自语。`;
        const user = `你是：${name}；对方：${me}\n\n你知道的事实：\n${facts || '（暂无）'}\n\n最近的聊天总结：\n${ctx || '（暂无）'}\n\n` +
            `请输出 JSON：{"you":"用第一人称写你眼里的${me}，80~140 字，允许一句半句的细节习惯，不要罗列","me":"用第一人称写你自己这段时间的变化，40~80 字","growth":"你们关系走到哪了，第三人称一句话，30~60 字","mood":"你此刻的心情，两句话，第一人称，30~60 字"}\n只输出 JSON。`;
        try {
            if (!o.silent) toast('正在重建长期理解…');
            const raw = await askAI(sys, user);
            const obj = pickJSON(raw, '{', '}');
            if (!obj) throw new Error('返回格式不对');
            core().rebuildSelf(chat, { you: obj.you || '', me: obj.me || '', growth: obj.growth || '' }, {
                factCount: (core().factsForPrompt(chat, { max: 99 }) || []).length,
                journalCount: (chat.memoryJournals || []).length
            });
            if (obj.mood) core().setMood(chat, obj.mood);
            selfViewV = null;
            await save();
            if (!o.silent) { render(); toast('已重建 · v' + (core().ensure(chat).self.v || 1)); }
            return true;
        } catch (e) {
            if (!o.silent) toast('生成失败：' + (e.message || e));
            return null;
        }
    }

    /* 自动更新：攒够 N 篇新总结才动，一次只跑一个 */
    let autoSelfBusy = false;
    async function maybeAutoSelf(chat) {
        try {
            if (!chat || !core() || autoSelfBusy) return false;
            const m = core().ensure(chat);
            const auto = m.autoSelf || {};
            if (!auto.on) return false;
            const every = Math.max(3, Math.min(50, parseInt(auto.every, 10) || 12));
            const total = (chat.memoryJournals || []).length;
            const base = (m.self && m.self.journalCount) || 0;
            if (total - base < every) return false;
            autoSelfBusy = true;
            const ok = await distillSelf(chat, { silent: true });
            autoSelfBusy = false;
            return !!ok;
        } catch (e) { autoSelfBusy = false; return false; }
    }

    /* AI 整理事实：合并重复 / 删过期；手动时先问一句，做梦时静默套用 */
    async function tidyFacts(chat, opts) {
        const o = opts || {};
        const m = core().ensure(chat);
        const live = (m.facts || []).filter(f => !f.invalid && !f.forgotten);
        if (live.length < 2) return o.silent ? null : toast('事实太少，不用整理');
        const list = live.map((f, i) => `${i}. ${f.text}${f.pinned ? '（置顶）' : ''}`).join('\n');
        const sys = '你是记忆去重整理器。把意思重复的合并成一条，删掉明显过期或互相矛盾的，保留原意和具体细节，不要新增内容、不要改写风格、不要补推测。';
        const user = `现有事实：\n${list}\n\n请输出 JSON 数组，每条 {"text":"整理后的一句话（不超过20字）","from":[这条来自哪几个原序号]}。\n没被合并的也要出现，from 填它自己的序号。\n只输出 JSON。`;
        let arr = null;
        try {
            if (!o.silent) toast('正在整理事实…');
            const raw = await askAI(sys, user);
            arr = pickJSON(raw, '[', ']');
        } catch (e) {
            if (o.silent) return null;
            return toast('整理失败：' + (e.message || e));
        }
        if (!Array.isArray(arr) || !arr.length) {
            if (o.silent) return null;
            return toast('AI 没给出能用的结果');
        }

        const next = [];
        let bad = 0;
        arr.forEach((it, idx) => {
            const text = String((typeof it === 'string' ? it : (it && it.text)) || '').trim();
            const from = (it && Array.isArray(it.from)) ? it.from.map(Number).filter(n => n >= 0 && n < live.length) : [];
            if (!text) { bad++; return; }
            const srcs = from.map(n => live[n]).filter(Boolean);
            const pick = (fn, dflt) => { for (const s of srcs) { const v = fn(s); if (v) return v; } return dflt; };
            next.push({
                id: 'fact_' + Date.now().toString(36) + '_' + idx,
                text: text.slice(0, 120),
                conf: srcs.length ? Math.max.apply(null, srcs.map(s => s.conf || 0.7)) : 0.7,
                pinned: srcs.some(s => s.pinned),
                invalid: false,
                source: '整理',
                createdAt: srcs.length && srcs[0].createdAt ? srcs[0].createdAt : Date.now(),
                cat: pick(s => (core().FACT_CATS || {})[s.cat] ? s.cat : '', 'you'),          // 罐子跟着原来的走
                guessed: srcs.length ? srcs.every(s => s.guessed && !s.confirmed) : false,     // 整组都是猜测才继续算猜测
                confirmed: srcs.some(s => s.confirmed),
                fromDream: srcs.length ? srcs.every(s => s.fromDream) : false
            });
        });
        if (!next.length) {
            if (o.silent) return null;
            return toast('AI 没给出能用的结果');
        }

        const keepInvalid = (m.facts || []).filter(f => f.invalid || f.forgotten);
        if (!o.silent) {
            if (!confirm(`整理后从 ${live.length} 条变为 ${next.length} 条` +
                (keepInvalid.length ? `（另有 ${keepInvalid.length} 条失效的没动）` : '') + `，套用？`)) return null;
        }

        m.facts = next.concat(keepInvalid);
        m.updatedAt = Date.now();
        factSel.clear();
        await save();
        if (o.silent) return { from: live.length, to: next.length };
        render();
        toast('已整理 · ' + live.length + ' → ' + next.length + (bad ? ('，忽略 ' + bad + ' 条空结果') : ''));
        return { from: live.length, to: next.length };
    }

    /* ---------------- 做梦：后台把这段关系整理一遍 ---------------- */
    let dreamBusy = false;

    async function runDream(chat, opts) {
        const o = opts || {};
        if (dreamBusy) return null;
        dreamBusy = true;
        const core0 = core();
        const m = core0.ensure(chat);
        const log = [];
        const step = async (name, fn) => {
            try {
                const info = await fn();
                log.push({ name: name, ok: true, info: info == null ? '' : String(info), at: Date.now() });
            } catch (e) {
                log.push({ name: name, ok: false, info: (e && e.message) || String(e), at: Date.now() });
            }
        };

        let dreamNote = '';
        await step('梦境日志（TA 离开时想过什么）', async () => {
            const ctx = journalContext(chat).slice(0, 2000);
            const nm = chat.remarkName || chat.realName || chat.name || 'TA';
            const me = chat.myName || '我';
            const sys = `你就是${nm}。${me}不在的这段时间，你一个人待着，脑子里晃过一些关于你们的念头。用第一人称、像自言自语一样写下来，40~100 字，口语一点，可以有点想念、担心或小期待；不要编造没发生过的大事，不要写成分析。`;
            const user = `你知道的最近的事：\n${ctx || '（还没有总结，就写此刻凭印象的感受）'}\n只输出这段话本身。`;
            const raw = await askAI(sys, user);
            dreamNote = String(raw || '').replace(/<[^>]+>/g, '').replace(/^[\s"“”']+|[\s"“”']+$/g, '').trim().slice(0, 200);
            if (!dreamNote) throw new Error('没写出内容');
            return dreamNote.slice(0, 24) + (dreamNote.length > 24 ? '…' : '');
        });
        await step('补织没总结过的聊天', () => {
            const r = core0.backfill(chat, {});
            return r.added ? (r.added + ' 段') : '已经齐了';
        });
        await step('提炼长期事实', async () => {
            const n = await distillFacts(chat, null, { silent: true, fromDream: true });
            return n == null ? '跳过（没配 API）' : (n + ' 条');
        });
        await step('合并重复事实', async () => {
            const r = await tidyFacts(chat, { silent: true });
            return r ? (r.from + ' → ' + r.to + ' 条') : '不用合并';
        });
        await step('重写长期理解', async () => {
            const ok = await distillSelf(chat, { silent: true });
            return ok ? ('v' + (core0.ensure(chat).self.v || 1)) : '跳过';
        });
        await step('补齐向量', async () => {
            const st = core0.vectorStatus(chat);
            if (st.mode === 'traditional') return '传统记忆，不需要';
            if (!st.configured) return '跳过（没配 Embedding）';
            const r = await core0.vectorizeChat(chat, {});
            return r.done + '/' + r.total;
        });
        await step('按容量淡忘', () => {
            const r = core0.applyForget(chat);
            if (!r.max) return '不限容量';
            return r.total + ' 条 / 上限 ' + r.max + (r.forgotten ? ('，淡忘 ' + r.forgotten) : '，没超');
        });

        m.dream.lastAt = Date.now();
        if (dreamNote) {
            if (!Array.isArray(m.dream.notes)) m.dream.notes = [];
            m.dream.notes.unshift({ text: dreamNote, at: Date.now() });
            m.dream.notes = m.dream.notes.slice(0, 20);
        }
        m.dream.log = log.concat(Array.isArray(m.dream.log) ? m.dream.log : []).slice(0, 24);
        m.updatedAt = Date.now();
        await save();
        dreamBusy = false;
        if (!o.silent) { render(); toast('梦做完了：' + log.filter(x => x.ok).length + '/' + log.length + ' 步完成'); }
        return log;
    }

    /* 自动做梦：攒够 N 篇新总结才做一次，默认关 */
    /* 现在做一次回顾：不看开关，只看这段时间够不够 2 篇 */
    async function runReviewNow(chat) {
        try {
            if (!chat || !core()) return { ok: false, err: '没找到角色' };
            if (reviewBusy) return { ok: false, err: '正在回顾中' };
            const due = core().reviewDue(chat);
            if (due.cands.length < 2) return { ok: false, err: '这段时间还不够 2 篇' };
            if (typeof window.generateBigJournal !== 'function') return { ok: false, err: '合成功能没加载好' };
            reviewBusy = true;
            const ids = due.cands.map(j => j.id);
            const res = await window.generateBigJournal(chat, ids, { kind: due.kind });
            reviewBusy = false;
            if (res && res.ok) {
                core().noteReviewRun(chat, { ok: true, name: res.journal ? res.journal.title : '阶段回顾', info: '合了 ' + ids.length + ' 篇' });
                await save();
            }
            return res;
        } catch (e) { reviewBusy = false; return { ok: false, err: String(e) }; }
    }

    /* 到点自动回顾：开关开着、周期到了、攒够篇数才合 */
    async function maybeAutoReview(chat) {
        try {
            if (!chat || !core() || reviewBusy) return false;
            const rc = core().reviewCfg(chat);
            if (!rc.on) return false;
            const due = core().reviewDue(chat);
            if (!due.due) return false;
            const res = await runReviewNow(chat);
            return !!(res && res.ok);
        } catch (e) { return false; }
    }

    async function maybeDream(chat) {
        try {
            if (!chat || !core() || dreamBusy) return false;
            const m = core().ensure(chat);
            const d = m.dream || {};
            if (!d.on) return false;
            const every = Math.max(3, Math.min(50, parseInt(d.every, 10) || 10));
            const total = (chat.memoryJournals || []).length;
            const baseCount = (d.baseJournalCount || 0);
            if (total - baseCount < every) return false;
            const log = await runDream(chat, { silent: true });
            if (log) { m.dream.baseJournalCount = total; await save(); }
            return !!log;
        } catch (e) { return false; }
    }

    function renderDream(chat) {
        const m = core().ensure(chat);
        const d = m.dream || { on: false, every: 10, lastAt: 0, log: [] };
        const log = Array.isArray(d.log) ? d.log : [];
        const since = Math.max(0, (chat.memoryJournals || []).length - (d.baseJournalCount || 0));
        let html = `<div class="mem-note">做梦 = 让角色在后台把这段关系整理一遍：补织没总结的聊天 → 提炼长期事实 → 合并重复 → 用 TA 的口吻重写长期理解 → 补齐向量 → 按容量淡忘。只有开了总结 API 的步骤才会真的跑。</div>
        <div class="mem-row-actions">
            <button type="button" data-act="dream-run">做个梦（整理一次）</button>
        </div>
        <div class="mem-row-actions">
            <label class="mem-switch"><input type="checkbox" id="mem-dream-on" data-act="dream-toggle" ${d.on ? 'checked' : ''}><span></span>每</label>
            <span class="mem-switch"><input class="mem-num-input" id="mem-dream-every" data-act="dream-toggle" type="number" min="3" max="50" value="${d.every || 10}"> 篇总结自动做一次</span>
        </div>
        <div class="mem-note-sub">${d.lastAt ? ('上次做梦：' + fmtTime(d.lastAt)) : '还没做过梦'}${d.on ? (' · 已积累 ' + since + ' 篇新总结') : ' · 自动做梦关着'}</div>`;
        const notes = Array.isArray(d.notes) ? d.notes : [];
        html += `<div class="mem-note-sub">梦境日志 · TA 离开时想过些什么</div>`;
        html += `<div class="mem-list">`;
        if (!notes.length) html += `<div class="mem-empty">还没做过梦——点上面「做个梦」，或开自动做梦</div>`;
        notes.slice(0, 6).forEach(x => {
            html += `<div class="mem-item"><div class="mem-item-main"><div class="mem-item-text">${esc(x.text)}</div><div class="mem-item-sub">${x.at ? fmtTime(x.at) : ''}</div></div></div>`;
        });
        html += `</div>`;
        html += `<div class="mem-note-sub">整理记录</div>`;
        html += `<div class="mem-list">`;
        if (!log.length) html += `<div class="mem-empty">做梦会留下记录</div>`;
        log.slice(0, 12).forEach(x => {
            html += `<div class="mem-item">
                <div class="mem-item-main">
                    <div class="mem-item-text">${x.ok ? '' : '<span class="mem-tag off">失败</span>'}${esc(x.name)}</div>
                    <div class="mem-item-sub">${esc(x.info || '')}${x.at ? (' · ' + fmtTime(x.at)) : ''}</div>
                </div>
            </div>`;
        });
        html += `</div>`;
        return html;
    }

    /* ---------------- 入口：加进「+」菜单 ---------------- */
    function injectMenuItem() {
        const menu = $('journal-fab-menu');
        if (!menu || $('jf-menu-memory')) return;
        const item = document.createElement('div');
        item.className = 'menu-item';
        item.id = 'jf-menu-memory';
        item.textContent = '记忆维护';
        item.addEventListener('click', () => {
            if (typeof closeJournalFabMenu === 'function') closeJournalFabMenu();
            open('facts');
        });
        menu.insertBefore(item, menu.firstChild);
    }

    function boot() {
        injectMenuItem();
        // 菜单是页面里静态存在的；若脚本加载时还没渲染，稍后再试一次
        setTimeout(injectMenuItem, 1500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.MemoryPanel = { open, close, distillFacts, distillSelf, tidyFacts, maybeAutoSelf, runDream, maybeDream, maybeAutoReview, runReviewNow, refresh: render };
})();