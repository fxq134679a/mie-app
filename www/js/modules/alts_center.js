/* 好友申请（全屏）+ 小号设置
 * 好友申请：#alt-requests-screen（聊天列表右上角图标进入）
 * 小号设置：#alt-center-screen（我的档案 → 小号 → 右上角齿轮进入）
 */
(function () {
    const SRC_ITEMS = [
        { key: 'blocked', label: '被拉黑后开小号', hint: 'TA 被你拉黑后换个身份来加你' },
        { key: 'released', label: '被放出来后开小号', hint: '你刚把 TA 从黑名单里放出来' },
        { key: 'hostile', label: '关系恶劣时开小号', hint: '关系跌到敌对、决裂这类时' },
        { key: 'fight', label: '刚吵完架之后', hint: '最近聊得不愉快，TA 换个身份来试探' },
        { key: 'ghosted', label: '被冷落后开小号', hint: '你很久没回，TA 会换身份试探' },
        { key: 'longGap', label: '太久没联系了', hint: '两个人都安静了一周以上' },
        { key: 'anniversary', label: '认识满一个阶段', hint: '认识满 30 天，TA 想重新认识你' },
        { key: 'lateNight', label: '深夜情绪上头', hint: '凌晨那会儿，容易做点冲动的事' },
        { key: 'rumor', label: '听说了关于你的事', hint: '从别人嘴里听到点什么，来看看' },
        { key: 'curious', label: '纯好奇开小号', hint: '没别的原因，就是想看看你是谁' },
        { key: 'contentJudge', label: 'TA 自己看聊天决定来加你', hint: '不写死条件，TA 读你们最近的聊天自己判断' },
        { key: 'circleIntro', label: '角色的同事 / 家人来加', hint: 'TA 身边的人自己找上门' },
        { key: 'stranger', label: '论坛网友来加', hint: '论坛上认识的人来加你' }
    ];
    const VIA_SEARCH = '通过搜索添加';
    const VIA_PHONE = '通过手机号添加';
    const VIA_GROUP = '通过群聊添加';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function timeAgo(ts) {
        const d = Date.now() - (ts || 0);
        if (d < 60000) return '刚刚';
        if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
        if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
        return Math.floor(d / 86400000) + ' 天前';
    }
    function viaText(req) {
        if (req && req.via) return req.via;
        const pool = [VIA_SEARCH, VIA_PHONE, VIA_GROUP];
        const others = (window.MieAlts ? window.MieAlts.realChars() : []).filter(c => c.id !== (req && req.ownerId));
        if (others.length) pool.push('来自共同好友 ' + (others[Math.floor(Math.random() * others.length)].name || ''));
        const v = pool[Math.floor(Math.random() * pool.length)];
        if (req) req.via = v;
        return v;
    }

    function reqCardHTML(req) {
        const intro = req.intro || '可以认识一下吗？';
        const isBig = !!req.isBigAccount;
        const tag = isBig ? '<span class="alt-req-tag">本人</span>' : '';
        return `
        <div class="alt-req-card" data-req="${esc(req.id)}">
            <div class="alt-req-avwrap${isBig ? '' : ' editable'}" ${isBig ? '' : 'data-act="avatar" title="给 TA 换个头像"'}>
                <img class="alt-req-av" src="${esc(req.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg')}" alt="">
                ${isBig ? '' : '<span class="alt-req-avedit">换</span>'}
            </div>
            <div class="alt-req-main">
                <div class="alt-req-name">${esc(req.name)}${tag}</div>
                <div class="alt-req-msg">${esc(intro)}</div>
                <div class="alt-req-meta">${esc(viaText(req))} · ${timeAgo(req.createdAt)}</div>
            </div>
            <div class="alt-req-acts">
                <button type="button" class="alt-req-btn ok" data-act="accept">${isBig ? '解除拉黑' : '接受'}</button>
                <button type="button" class="alt-req-btn" data-act="ignore">忽略</button>
            </div>
        </div>`;
    }

    function ignoredRowHTML(req) {
        return `
        <div class="alt-ign-row" data-req="${esc(req.id)}">
            <img class="alt-ign-av" src="${esc(req.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg')}" alt="">
            <div class="alt-ign-main">
                <div class="alt-ign-name">${esc(req.name)}</div>
                <div class="alt-ign-meta">已忽略 · 仍占着 TA 的小号名额</div>
            </div>
            <button type="button" class="alt-req-btn" data-act="delreq">删除</button>
        </div>`;
    }

    function switchHTML(checked, dataAttr) {
        return `<label class="kkt-switch"><input type="checkbox" ${dataAttr} ${checked ? 'checked' : ''}><span class="kkt-slider"></span></label>`;
    }

    /* ===== 好友申请（全屏页） ===== */
    function renderRequests() {
        const body = document.getElementById('alt-requests-body');
        if (!body || !window.MieAlts) return;
        const A = window.MieAlts;
        const pend = A.pendingRequests();
        const ign = A.requests().filter(r => r.status === 'ignored');

        let html = '';
        if (pend.length) {
            html += pend.map(reqCardHTML).join('');
        } else {
            html += `<div class="alt-empty">暂时没有人加你。</div>`;
        }

        if (ign.length) {
            html += `<div class="alt-sec-title sub">已忽略 · ${ign.length}</div>` + ign.map(ignoredRowHTML).join('');
        }

        body.innerHTML = html;
    }

    function refreshBadge() {
        if (!window.MieAlts) return;
        const n = window.MieAlts.pendingRequests().length;
        /* WeChat 模式：通讯录「新的朋友」入口红点 */
        const cBadge = document.getElementById('c-newfriend-badge');
        if (cBadge) {
            cBadge.textContent = n > 99 ? '99+' : String(n);
            cBadge.style.display = n > 0 ? '' : 'none';
        }
        const badge = document.getElementById('alt-req-entry-badge');
        const btn = document.getElementById('alt-req-entry-btn');
        if (!badge) return;
        if (n > 0) {
            badge.textContent = n > 99 ? '99+' : String(n);
            badge.style.display = 'block';
            if (btn) btn.classList.add('has-req');
        } else {
            badge.style.display = 'none';
            if (btn) btn.classList.remove('has-req');
        }
    }

    /* ===== 小号设置页 ===== */
    function render() {
        const root = document.getElementById('alt-center-screen');
        if (!root) return;
        const body = root.querySelector('#alt-center-body');
        if (!body || !window.MieAlts) return;
        const A = window.MieAlts;
        const cfg = A.config();
        const st = A.stats();
        const onCount = SRC_ITEMS.filter(i => cfg.sources && cfg.sources[i.key]).length;

        let html = '';

        html += `<div class="kkt-group">
            <div class="kkt-item">
                <div>
                    <div class="kkt-item-label">允许角色主动来加我</div>
                    <div class="alt-hint">关掉之后，只有你自己建的小号才会出现</div>
                </div>
                ${switchHTML(cfg.enabled, 'data-cfg="enabled"')}
            </div>
        </div>`;

        html += `<div class="kkt-group alt-fold" data-fold="src">
            <div class="kkt-item alt-fold-head">
                <div class="kkt-item-label">什么情况下会开小号</div>
                <div class="kkt-item-control"><span id="alt-src-sum">${onCount} / ${SRC_ITEMS.length} 项开启</span><span class="alt-caret">›</span></div>
            </div>
            <div class="alt-fold-body" id="alt-fold-src" style="display:none;">
                ${SRC_ITEMS.map(it => `
                <div class="kkt-item">
                    <div>
                        <div class="kkt-item-label">${it.label}</div>
                        <div class="alt-hint">${it.hint}</div>
                    </div>
                    ${switchHTML(cfg.sources && cfg.sources[it.key], `data-src="${it.key}"`)}
                </div>`).join('')}
            </div>
        </div>`;

        html += `<div class="kkt-group">
            <div class="kkt-item">
                <div>
                    <div class="kkt-item-label">同一角色最多开几个小号</div>
                    <div class="alt-hint">每个角色单独计数，到上限就不会再来了</div>
                </div>
                <input type="number" class="alt-num" data-cfg="maxAttempts" min="1" max="20" value="${esc(cfg.maxAttempts)}">
            </div>
            <div class="kkt-item">
                <div>
                    <div class="kkt-item-label">潜伏几天后自己收场</div>
                    <div class="alt-hint">设 0 = 永不自曝。只影响之后新开的小号</div>
                </div>
                <input type="number" class="alt-num" data-cfg="selfRevealDays" min="0" max="365" value="${esc(cfg.selfRevealDays)}">
            </div>
        </div>`;

        html += `<div class="kkt-group">
            <div class="alt-stats">
                <div class="alt-stat"><b>${st.received}</b><i>收到过</i></div>
                <div class="alt-stat"><b>${st.hidden}</b><i>还没识破</i></div>
                <div class="alt-stat"><b>${st.unmasked}</b><i>已识破</i></div>
            </div>
        </div>`;

        html += `<div class="alt-foot-hint">小号是谁开的，不会写在脸上 —— 觉得不对劲时，去聊天里点「我怀疑你是…」。</div>`;

        body.innerHTML = html;
    }

    let avatarReqId = null;
    function ensureAvatarInput() {
        let inp = document.getElementById('alt-req-avatar-input');
        if (inp) return inp;
        inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.id = 'alt-req-avatar-input';
        inp.style.display = 'none';
        inp.addEventListener('change', () => {
            const file = inp.files && inp.files[0];
            const id = avatarReqId;
            inp.value = '';
            if (!file || !id) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = new Image();
                img.onload = () => {
                    /* 裁成方形并压到 256，免得头像把存档撑大 */
                    const size = 256;
                    const cv = document.createElement('canvas');
                    cv.width = size; cv.height = size;
                    const ctx = cv.getContext('2d');
                    const s = Math.min(img.width, img.height);
                    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
                    const dataUrl = cv.toDataURL('image/jpeg', 0.86);
                    const req = (window.MieAlts.requests() || []).find(r => r.id === id);
                    if (!req) return;
                    req.avatar = dataUrl;
                    if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                    renderRequests(); refreshBadge();
                    if (typeof showToast === 'function') showToast('头像换好了');
                };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });
        document.body.appendChild(inp);
        return inp;
    }

    function handleAct(btn) {
        const card = btn.closest('[data-req]');
        const id = card && card.dataset.req;
        if (!id) return;
        const act = btn.dataset.act;
        if (act === 'avatar') {
            avatarReqId = id;
            ensureAvatarInput().click();
            return;
        }
        if (act === 'accept') {
            const req = (window.MieAlts.requests() || []).find(r => r.id === id);
            /* 大号的验证消息：接受 = 直接解除拉黑，回到原来的聊天 */
            if (req && req.isBigAccount) {
                const back = window.MieAlts.acceptBigAccountPlea(id);
                renderRequests(); refreshBadge();
                if (back) {
                    if (typeof showToast === 'function') showToast(`已把「${back.remarkName || back.name}」放出黑名单`);
                    if (typeof switchScreen === 'function' && typeof openChatRoom === 'function') {
                        currentChatId = back.id;
                        currentChatType = 'private';
                        switchScreen('chat-room-screen');
                        openChatRoom(back.id, 'private');
                    }
                }
                return;
            }
            const alt = window.MieAlts.acceptAltRequest(id);
            renderRequests(); refreshBadge();
            if (typeof renderChatList === 'function') renderChatList();
            if (alt && typeof switchScreen === 'function' && typeof openChatRoom === 'function') {
                currentChatId = alt.id;
                currentChatType = 'private';
                switchScreen('chat-room-screen');
                openChatRoom(alt.id, 'private');
            }
        } else if (act === 'ignore') {
            window.MieAlts.ignoreAltRequest(id);
            renderRequests(); refreshBadge();
            if (typeof showToast === 'function') showToast('已忽略，仍占着名额');
        } else if (act === 'delreq') {
            window.MieAlts.deleteAltRequest(id);
            renderRequests(); refreshBadge();
            if (typeof showToast === 'function') showToast('已删除，名额还回去了');
        }
    }

    function init() {
        document.addEventListener('click', (e) => {
            /* 聊天列表右上角图标 */
            const entry = e.target.closest('#alt-req-entry-btn');
            if (entry) {
                if (typeof switchScreen === 'function') switchScreen('alt-requests-screen');
                renderRequests();
                return;
            }
            /* 申请操作 */
            const btn = e.target.closest('[data-act]');
            if (btn && btn.closest('#alt-requests-body')) { handleAct(btn); return; }

            /* 折叠 */
            const head = e.target.closest('.alt-fold-head');
            if (head) {
                const fold = head.closest('.alt-fold');
                const bodyEl = fold.querySelector('.alt-fold-body');
                const open = bodyEl.style.display !== 'none';
                bodyEl.style.display = open ? 'none' : 'block';
                fold.classList.toggle('is-open', !open);
                return;
            }
        }, true);

        document.addEventListener('change', (e) => {
            const root = document.getElementById('alt-center-screen');
            if (!root || !root.contains(e.target)) return;
            const t = e.target;
            if (t.dataset && t.dataset.cfg) {
                const patch = {};
                patch[t.dataset.cfg] = t.type === 'checkbox' ? t.checked : (Number(t.value) || 0);
                window.MieAlts.patchConfig(patch);
                render();
            } else if (t.dataset && t.dataset.src) {
                const src = {}; src[t.dataset.src] = t.checked;
                window.MieAlts.patchConfig({ sources: src });
                const sum = document.getElementById('alt-src-sum');
                if (sum) {
                    const cfg = window.MieAlts.config();
                    const on = SRC_ITEMS.filter(i => cfg.sources && cfg.sources[i.key]).length;
                    sum.textContent = on + ' / ' + SRC_ITEMS.length + ' 项开启';
                }
            }
        }, true);

        refreshBadge();
    }

    window.MieAltsCenter = { render, renderRequests, refreshBadge };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();