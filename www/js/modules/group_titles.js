// 群头衔：QQ 风彩色小标签 + 群主给成员设置/撤下头衔（群主=用户本人）
(function () {
    'use strict';

    const GROUP_TITLE_MAX_LEN = 8;
    const GROUP_TITLE_STYLES = [
        { id: 'gold', name: '群主金', cls: 'qq-title-gold', lv: 0, sample: '群主' },
        { id: 'teal', name: '管理员青', cls: 'qq-title-teal', lv: 0, sample: '管理员' },
        { id: 'blue', name: '等级·蓝', cls: 'qq-title-blue', lv: 4, sample: '话痨' },
        { id: 'purple', name: '等级·紫粉', cls: 'qq-title-purple', lv: 2, sample: '潜水专家' },
        { id: 'pink', name: '珊瑚粉', cls: 'qq-title-pink', lv: 0, sample: '团宠' },
        { id: 'green', name: '薄荷绿', cls: 'qq-title-green', lv: 0, sample: '端水大师' }
    ];

    function gtEsc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function getGroupTitleStyles() {
        return GROUP_TITLE_STYLES.map(function (s) { return Object.assign({}, s); });
    }

    function getGroupTitleStyle(id) {
        return GROUP_TITLE_STYLES.find(function (s) { return s.id === id; }) || GROUP_TITLE_STYLES[0];
    }

    function normalizeGroupTitleText(text) {
        let clean = String(text == null ? '' : text).replace(/[\r\n\t]+/g, ' ').replace(/[\[\]【】]/g, '').trim();
        clean = Array.from(clean).slice(0, GROUP_TITLE_MAX_LEN).join('').trim();
        return clean;
    }

    function normalizeGroupTitleRecord(raw) {
        if (!raw) return null;
        if (typeof raw === 'string') {
            const t = normalizeGroupTitleText(raw);
            return t ? { text: t, style: GROUP_TITLE_STYLES[0].id } : null;
        }
        if (typeof raw !== 'object') return null;
        const t = normalizeGroupTitleText(raw.text);
        if (!t) return null;
        const st = getGroupTitleStyle(raw.style || raw.styleId || 'gold');
        return { text: t, style: st.id };
    }

    function getGroupMemberTitle(group, memberId, msg) {
        if (!group || memberId == null) return null;
        const map = (group.memberTitles && typeof group.memberTitles === 'object') ? group.memberTitles : null;
        if (!map) return null;
        let rec = normalizeGroupTitleRecord(map[memberId]);
        if (rec) return rec;
        if (msg && typeof window.findGroupMember === 'function') {
            try {
                const m = window.findGroupMember(group, memberId, msg);
                if (m && m.id && m.id !== memberId) {
                    rec = normalizeGroupTitleRecord(map[m.id]);
                    if (rec) return rec;
                }
            } catch (e) { /* ignore */ }
        }
        return null;
    }

    function buildGroupTitleBadgeHtml(text, styleId, opts) {
        const st = getGroupTitleStyle(styleId);
        let raw = normalizeGroupTitleText(text);
        if (!raw && opts && opts.fallbackSample) raw = st.sample;
        if (!raw) return '';
        let inner = '';
        if (st.lv) {
            inner += '<span class="qq-title-lv">LV' + st.lv + '</span><span class="qq-title-sep"></span>';
        }
        inner += '<span class="qq-title-text">' + gtEsc(raw) + '</span>';
        return '<span class="qq-title-tag ' + st.cls + '">' + inner + '</span>';
    }

    function getGroupTitleBadgeHtml(group, memberId, msg) {
        const rec = getGroupMemberTitle(group, memberId, msg);
        if (!rec) return '';
        return buildGroupTitleBadgeHtml(rec.text, rec.style);
    }

    function createGroupTitleBadgeElement(group, memberId, msg) {
        const rec = getGroupMemberTitle(group, memberId, msg);
        if (!rec) return null;
        const st = getGroupTitleStyle(rec.style);
        const tag = document.createElement('span');
        tag.className = 'qq-title-tag ' + st.cls;
        if (st.lv) {
            const lv = document.createElement('span');
            lv.className = 'qq-title-lv';
            lv.textContent = 'LV' + st.lv;
            tag.appendChild(lv);
            const sep = document.createElement('span');
            sep.className = 'qq-title-sep';
            tag.appendChild(sep);
        }
        const tx = document.createElement('span');
        tx.className = 'qq-title-text';
        tx.textContent = rec.text;
        tag.appendChild(tx);
        return tag;
    }

    function getGroupTitleMemberList(group) {
        const out = [];
        if (!group) return out;
        if (group.me) {
            out.push({
                id: 'user_me',
                name: (group.me.nickname || '我'),
                avatar: group.me.avatar || '',
                isMe: true
            });
        }
        (Array.isArray(group.members) ? group.members : []).forEach(function (m) {
            if (!m || !m.id) return;
            out.push({
                id: m.id,
                name: m.groupNickname || m.realName || '成员',
                avatar: m.avatar || '',
                isMe: false
            });
        });
        return out;
    }

    function getGroupTitleMember(group, memberId) {
        return getGroupTitleMemberList(group).find(function (x) { return x.id === memberId; }) || null;
    }

    function getGroupMemberTitleCount(group) {
        const list = getGroupTitleMemberList(group);
        let n = 0;
        list.forEach(function (info) {
            if (getGroupMemberTitle(group, info.id)) n++;
        });
        return n;
    }

    function makeGroupTitleSystemMessage(content) {
        return {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            role: 'user',
            senderId: 'user_me',
            content: content,
            parts: [{ type: 'text', text: content }],
            timestamp: Date.now(),
            isGroupTitleEvent: true
        };
    }

    function setGroupMemberTitle(group, memberId, text, styleId) {
        if (!group) return { ok: false, reason: 'no_group' };
        const target = getGroupTitleMember(group, memberId);
        if (!target) return { ok: false, reason: 'no_member' };
        const clean = normalizeGroupTitleText(text);
        if (!clean) return { ok: false, reason: 'empty' };
        const st = getGroupTitleStyle(styleId);
        if (!group.memberTitles || typeof group.memberTitles !== 'object') group.memberTitles = {};
        const prev = normalizeGroupTitleRecord(group.memberTitles[memberId]);
        if (prev && prev.text === clean && prev.style === st.id) {
            return { ok: true, changed: false, record: prev, target: target };
        }
        group.memberTitles[memberId] = { text: clean, style: st.id };
        if (!Array.isArray(group.history)) group.history = [];
        const content = '[群主给' + target.name + '设置了群头衔：' + clean + ']';
        const message = makeGroupTitleSystemMessage(content);
        group.history.push(message);
        return {
            ok: true,
            changed: true,
            record: { text: clean, style: st.id },
            message: message,
            target: target
        };
    }

    function revokeGroupMemberTitle(group, memberId) {
        if (!group) return { ok: false, reason: 'no_group' };
        const target = getGroupTitleMember(group, memberId);
        if (!target) return { ok: false, reason: 'no_member' };
        const prev = getGroupMemberTitle(group, memberId);
        if (!prev) return { ok: false, reason: 'none' };
        if (group.memberTitles && typeof group.memberTitles === 'object') delete group.memberTitles[memberId];
        if (!Array.isArray(group.history)) group.history = [];
        const content = '[群主撤下了' + target.name + '的群头衔]';
        const message = makeGroupTitleSystemMessage(content);
        group.history.push(message);
        return { ok: true, message: message, target: target, previous: prev };
    }

    function afterGroupTitleChanged(group) {
        try {
            if (typeof currentChatType !== 'undefined' && currentChatType === 'group'
                && typeof currentChatId !== 'undefined' && currentChatId === group.id
                && typeof renderMessages === 'function') {
                renderMessages(false, true);
            }
        } catch (e) { /* ignore */ }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { /* ignore */ }
        try { if (typeof updateGroupMemberTitleEntry === 'function') updateGroupMemberTitleEntry(group); } catch (e) { /* ignore */ }
        try {
            if (typeof saveData === 'function') {
                const p = saveData();
                if (p && typeof p.catch === 'function') p.catch(function () {});
            }
        } catch (e) { /* ignore */ }
    }

    // ==================== PHONE / 普通模式群设置里的「成员头衔」全屏页 ====================
    let gttState = { groupId: '', memberId: '', style: 'gold' };

    function ensureGroupTitleOverlay() {
        const existing = document.getElementById('group-title-modal');
        if (existing) return existing;
        if (!document.getElementById('group-title-style')) {
            const style = document.createElement('style');
            style.id = 'group-title-style';
            style.textContent = `
                #group-title-modal.modal-overlay { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; margin: 0; background: #fff; z-index: 130; align-items: stretch; justify-content: stretch; animation: none; }
                #group-title-modal .gtt-page { width: 100%; height: 100%; max-width: none; border-radius: 0; padding: 0; margin: 0; border: none; box-shadow: none; background: #fff; display: flex; flex-direction: column; animation: none; }
                #group-title-modal .gtt-header { flex-shrink: 0; background: #fff; border-bottom: 1px solid #f0f0f0; }
                #group-title-modal .gtt-body { flex: 1; overflow-y: auto; padding: 0 0 36px; background: #fff; -webkit-overflow-scrolling: touch; }
                #group-title-modal .gtt-list { display: flex; flex-direction: column; }
                #group-title-modal .gtt-row { width: 100%; border: none; background: #fff; display: flex; align-items: center; gap: 12px; padding: 13px 18px; border-bottom: 1px solid #f2f2f2; text-align: left; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
                #group-title-modal .gtt-row:active { background: #fafafa; }
                #group-title-modal .gtt-avatar { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; flex: none; background: #f2f2f2; }
                #group-title-modal .gtt-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
                #group-title-modal .gtt-name { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 500; color: #111; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                #group-title-modal .gtt-cur { display: flex; align-items: center; min-height: 18px; font-size: calc(12px * var(--app-font-scale, 1)); color: #aaa; line-height: 1.2; }
                #group-title-modal .gtt-arrow { flex: none; color: #ccc; font-size: 20px; line-height: 1; }
                #group-title-modal .gtt-editor { padding: 16px 18px 30px; }
                #group-title-modal .gtt-preview { background: #f7f7f8; border-radius: 14px; padding: 18px 16px; display: flex; align-items: center; gap: 10px; min-height: 70px; box-sizing: border-box; }
                #group-title-modal .gtt-preview-av { width: 38px; height: 38px; border-radius: 50%; object-fit: cover; flex: none; background: #e9e9ec; }
                #group-title-modal .gtt-preview-line { min-width: 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
                #group-title-modal .gtt-preview-name { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; color: #111; }
                #group-title-modal .gtt-preview .qq-title-tag,
                #group-title-modal .gtt-style .qq-title-tag { height: calc(21px * var(--app-font-scale, 1)); padding: 0 7px; border-radius: 4px; font-size: calc(12px * var(--app-font-scale, 1)); }
                #group-title-modal .gtt-preview .qq-title-lv,
                #group-title-modal .gtt-style .qq-title-lv { font-size: calc(9.5px * var(--app-font-scale, 1)); }
                #group-title-modal .gtt-preview .qq-title-sep,
                #group-title-modal .gtt-style .qq-title-sep { height: 10px; }
                #group-title-modal .gtt-label { font-size: calc(13px * var(--app-font-scale, 1)); color: #888; margin: 16px 0 9px 2px; }
                #group-title-modal .gtt-input { width: 100%; box-sizing: border-box; border: 1px solid #e5e5e7; background: #fff; border-radius: 10px; padding: 12px 14px; font-size: calc(15px * var(--app-font-scale, 1)); font-family: inherit; color: #111; outline: none; -webkit-appearance: none; }
                #group-title-modal .gtt-input:focus { border-color: #111; }
                #group-title-modal .gtt-input::placeholder { color: #b2b2b2; }
                #group-title-modal .gtt-styles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
                #group-title-modal .gtt-style { border: 1.5px solid #ececee; background: #fff; border-radius: 12px; padding: 12px 6px 9px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 66px; box-sizing: border-box; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
                #group-title-modal .gtt-style.on { border-color: #111; background: #fafafa; }
                #group-title-modal .gtt-style-badge { min-height: 22px; display: flex; align-items: center; justify-content: center; max-width: 100%; }
                #group-title-modal .gtt-style-name { font-size: calc(11.5px * var(--app-font-scale, 1)); color: #888; line-height: 1.2; }
                #group-title-modal .gtt-actions { margin-top: 20px; display: flex; flex-direction: column; gap: 10px; }
                #group-title-modal .gtt-save { width: 100%; height: 44px; border: none; border-radius: 12px; background: #111; color: #fff; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 600; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
                #group-title-modal .gtt-save:disabled { opacity: .35; }
                #group-title-modal .gtt-revoke { width: 100%; height: 42px; border: 1px solid #f0d5d5; border-radius: 12px; background: #fff; color: #e5484d; font-size: calc(14px * var(--app-font-scale, 1)); font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
                #group-title-modal .gtt-empty { text-align: center; color: #999; font-size: calc(14px * var(--app-font-scale, 1)); padding: 48px 20px; }
                #group-title-modal .gtt-confirm-mask { position: absolute; inset: 0; z-index: 10; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; }
                #group-title-modal .gtt-confirm-card { width: 260px; background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 34px rgba(0,0,0,.16); }
                #group-title-modal .gtt-confirm-title { padding: 22px 16px 20px; text-align: center; font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 600; color: #111; }
                #group-title-modal .gtt-confirm-btns { display: flex; border-top: 1px solid #f0f0f0; }
                #group-title-modal .gtt-confirm-btns button { flex: 1; height: 46px; border: none; background: #fff; font-family: inherit; font-size: calc(15px * var(--app-font-scale, 1)); cursor: pointer; -webkit-tap-highlight-color: transparent; }
                #group-title-modal .gtt-confirm-btns button + button { border-left: 1px solid #f0f0f0; }
                #group-title-modal .gtt-confirm-btns .danger { color: #e5484d; font-weight: 600; }
            `;
            document.head.appendChild(style);
        }
        const host = (document.getElementById('group-settings-screen') && document.getElementById('group-settings-screen').parentElement) || document.body;
        const modal = document.createElement('div');
        modal.id = 'group-title-modal';
        modal.className = 'modal-overlay full-screen-modal';
        modal.setAttribute('aria-hidden', 'true');
        modal.innerHTML = `
            <div class="modal-window gtt-page" role="dialog" aria-modal="true" aria-labelledby="group-title-title">
                <header class="app-header gtt-header">
                    <button type="button" class="back-btn" id="group-title-back-btn" aria-label="返回">‹</button>
                    <div class="title-container"><h1 class="title" id="group-title-title">成员头衔</h1></div>
                    <div class="placeholder"></div>
                </header>
                <div class="gtt-body" id="group-title-body"></div>
            </div>`;
        host.appendChild(modal);
        const back = modal.querySelector('#group-title-back-btn');
        if (back) back.addEventListener('click', onGroupTitleBack);
        return modal;
    }

    function currentGroupTitleGroup() {
        if (typeof db === 'undefined' || !db || !Array.isArray(db.groups)) return null;
        const id = gttState.groupId || ((typeof currentChatId !== 'undefined') ? currentChatId : '');
        return db.groups.find(function (g) { return g && g.id === id; }) || null;
    }

    function onGroupTitleBack() {
        const modal = document.getElementById('group-title-modal');
        if (!modal) return;
        if (modal.dataset.view === 'editor') {
            const group = currentGroupTitleGroup();
            if (group) renderGroupTitleList(group);
            else closeGroupTitlePage();
            return;
        }
        closeGroupTitlePage();
    }

    function closeGroupTitlePage() {
        const modal = document.getElementById('group-title-modal');
        if (!modal) return;
        modal.classList.remove('visible');
        modal.setAttribute('aria-hidden', 'true');
        modal.dataset.view = '';
        const group = currentGroupTitleGroup();
        if (group && typeof updateGroupMemberTitleEntry === 'function') updateGroupMemberTitleEntry(group);
    }

    function renderGroupTitleList(group) {
        if (!group) return;
        const modal = ensureGroupTitleOverlay();
        modal.dataset.view = 'list';
        modal.dataset.groupId = group.id;
        gttState.groupId = group.id;
        gttState.memberId = '';
        const titleEl = modal.querySelector('#group-title-title');
        if (titleEl) titleEl.textContent = '成员头衔';
        const body = modal.querySelector('#group-title-body');
        if (!body) return;
        const members = getGroupTitleMemberList(group);
        body.innerHTML = '<div class="gtt-list" id="group-title-list"></div>';
        const list = body.querySelector('#group-title-list');
        if (!members.length) {
            list.innerHTML = '<div class="gtt-empty">暂无群成员</div>';
            return;
        }
        members.forEach(function (info) {
            const rec = getGroupMemberTitle(group, info.id);
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'gtt-row';
            row.dataset.mid = info.id;
            const img = document.createElement('img');
            img.className = 'gtt-avatar';
            img.src = info.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
            img.alt = '';
            img.loading = 'lazy';
            const main = document.createElement('span');
            main.className = 'gtt-main';
            const nm = document.createElement('span');
            nm.className = 'gtt-name';
            nm.textContent = info.name;
            const cur = document.createElement('span');
            cur.className = 'gtt-cur';
            if (rec) cur.innerHTML = buildGroupTitleBadgeHtml(rec.text, rec.style);
            else cur.textContent = '未设置';
            main.appendChild(nm);
            main.appendChild(cur);
            const arrow = document.createElement('span');
            arrow.className = 'gtt-arrow';
            arrow.textContent = '›';
            row.appendChild(img);
            row.appendChild(main);
            row.appendChild(arrow);
            row.addEventListener('click', function () { openGroupTitleEditor(group, info.id); });
            list.appendChild(row);
        });
    }

    function openGroupTitleEditor(group, memberId) {
        const info = getGroupTitleMember(group, memberId);
        if (!group || !info) return;
        const modal = ensureGroupTitleOverlay();
        modal.dataset.view = 'editor';
        modal.dataset.groupId = group.id;
        modal.dataset.mid = memberId;
        gttState.groupId = group.id;
        gttState.memberId = memberId;
        const rec = getGroupMemberTitle(group, memberId);
        const selected = rec ? getGroupTitleStyle(rec.style) : GROUP_TITLE_STYLES[0];
        gttState.style = selected.id;
        const titleEl = modal.querySelector('#group-title-title');
        if (titleEl) titleEl.textContent = '设置头衔';
        const body = modal.querySelector('#group-title-body');
        if (!body) return;
        const initText = rec ? rec.text : '';
        const avatar = info.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        const styleCards = GROUP_TITLE_STYLES.map(function (st) {
            return '<button type="button" class="gtt-style' + (st.id === selected.id ? ' on' : '') + '" data-style="' + st.id + '">' +
                '<span class="gtt-style-badge" data-gtt-badge="' + st.id + '">' + buildGroupTitleBadgeHtml(initText || st.sample, st.id) + '</span>' +
                '<span class="gtt-style-name">' + gtEsc(st.name) + '</span></button>';
        }).join('');
        body.innerHTML =
            '<div class="gtt-editor">' +
                '<div class="gtt-preview">' +
                    '<img class="gtt-preview-av" src="' + gtEsc(avatar) + '" alt="">' +
                    '<div class="gtt-preview-line">' +
                        '<span id="gtt-preview-badge">' + buildGroupTitleBadgeHtml(initText || selected.sample, selected.id) + '</span>' +
                        '<span class="gtt-preview-name">' + gtEsc(info.name) + '</span>' +
                    '</div>' +
                '</div>' +
                '<div class="gtt-label">头衔文字</div>' +
                '<input id="gtt-input" class="gtt-input" type="text" maxlength="8" placeholder="输入头衔" value="' + gtEsc(initText) + '" autocomplete="off">' +
                '<div class="gtt-label">样式</div>' +
                '<div class="gtt-styles">' + styleCards + '</div>' +
                '<div class="gtt-actions">' +
                    '<button type="button" class="gtt-save" id="gtt-save">保存</button>' +
                    (rec ? '<button type="button" class="gtt-revoke" id="gtt-revoke">撤下头衔</button>' : '') +
                '</div>' +
            '</div>';
        const input = body.querySelector('#gtt-input');
        const previewBadge = body.querySelector('#gtt-preview-badge');
        const styleBtns = body.querySelectorAll('.gtt-style');
        const badgeSlots = body.querySelectorAll('[data-gtt-badge]');
        const updateBadges = function () {
            const typed = normalizeGroupTitleText(input ? input.value : '');
            badgeSlots.forEach(function (slot) {
                const sid = slot.dataset.gttBadge;
                const st = getGroupTitleStyle(sid);
                slot.innerHTML = buildGroupTitleBadgeHtml(typed || st.sample, sid);
            });
            if (previewBadge) {
                const cur = getGroupTitleStyle(gttState.style);
                previewBadge.innerHTML = buildGroupTitleBadgeHtml(typed || cur.sample, cur.id);
            }
            const saveBtn = body.querySelector('#gtt-save');
            if (saveBtn) saveBtn.disabled = !typed;
        };
        if (input) {
            input.addEventListener('input', updateBadges);
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
        }
        styleBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                gttState.style = btn.dataset.style || 'gold';
                styleBtns.forEach(function (b) { b.classList.toggle('on', b === btn); });
                updateBadges();
            });
        });
        const saveBtn = body.querySelector('#gtt-save');
        if (saveBtn) {
            saveBtn.addEventListener('click', function () {
                const typed = normalizeGroupTitleText(input ? input.value : '');
                if (!typed) {
                    if (typeof showToast === 'function') showToast('请输入头衔');
                    if (input) { try { input.focus(); } catch (e) {} }
                    return;
                }
                const res = setGroupMemberTitle(group, memberId, typed, gttState.style);
                if (!res || !res.ok) {
                    if (typeof showToast === 'function') showToast('保存失败');
                    return;
                }
                afterGroupTitleChanged(group);
                renderGroupTitleList(group);
            });
        }
        const revokeBtn = body.querySelector('#gtt-revoke');
        if (revokeBtn) {
            revokeBtn.addEventListener('click', function () {
                showGroupTitleRevokeConfirm(modal, function () {
                    const res = revokeGroupMemberTitle(group, memberId);
                    if (!res || !res.ok) {
                        if (typeof showToast === 'function') showToast('撤下失败');
                        return;
                    }
                    afterGroupTitleChanged(group);
                    renderGroupTitleList(group);
                });
            });
        }
        updateBadges();
    }

    function showGroupTitleRevokeConfirm(modal, onOk) {
        const old = modal.querySelector('.gtt-confirm-mask');
        if (old) old.remove();
        const mask = document.createElement('div');
        mask.className = 'gtt-confirm-mask';
        mask.innerHTML =
            '<div class="gtt-confirm-card" role="dialog" aria-modal="true">' +
                '<div class="gtt-confirm-title">撤下头衔</div>' +
                '<div class="gtt-confirm-btns">' +
                    '<button type="button" data-c="cancel">取消</button>' +
                    '<button type="button" data-c="ok" class="danger">撤下</button>' +
                '</div>' +
            '</div>';
        mask.addEventListener('click', function (e) { if (e.target === mask) mask.remove(); });
        mask.querySelector('[data-c="cancel"]').addEventListener('click', function () { mask.remove(); });
        mask.querySelector('[data-c="ok"]').addEventListener('click', function () {
            mask.remove();
            if (typeof onOk === 'function') onOk();
        });
        modal.appendChild(mask);
    }

    function openGroupMemberTitlePage() {
        if (typeof isPhoneGroupAdminUi === 'function' && !isPhoneGroupAdminUi()) return;
        if (typeof currentChatType !== 'undefined' && currentChatType !== 'group') return;
        if (typeof db === 'undefined' || !db || !Array.isArray(db.groups)) return;
        const group = db.groups.find(function (g) { return g && g.id === currentChatId; });
        if (!group) return;
        const modal = ensureGroupTitleOverlay();
        modal.dataset.groupId = group.id;
        gttState.groupId = group.id;
        renderGroupTitleList(group);
        modal.classList.add('visible');
        modal.setAttribute('aria-hidden', 'false');
        if (typeof updateGroupMemberTitleEntry === 'function') updateGroupMemberTitleEntry(group);
    }

    window.GROUP_TITLE_MAX_LEN = GROUP_TITLE_MAX_LEN;
    window.getGroupTitleStyles = getGroupTitleStyles;
    window.getGroupTitleStyle = getGroupTitleStyle;
    window.getGroupTitleMemberList = getGroupTitleMemberList;
    window.getGroupTitleMember = getGroupTitleMember;
    window.getGroupMemberTitle = getGroupMemberTitle;
    window.getGroupMemberTitleCount = getGroupMemberTitleCount;
    window.buildGroupTitleBadgeHtml = buildGroupTitleBadgeHtml;
    window.getGroupTitleBadgeHtml = getGroupTitleBadgeHtml;
    window.createGroupTitleBadgeElement = createGroupTitleBadgeElement;
    window.setGroupMemberTitle = setGroupMemberTitle;
    window.revokeGroupMemberTitle = revokeGroupMemberTitle;
    window.afterGroupTitleChanged = afterGroupTitleChanged;
    window.openGroupMemberTitlePage = openGroupMemberTitlePage;
    window.closeGroupTitlePage = closeGroupTitlePage;
    window.ensureGroupTitleOverlay = ensureGroupTitleOverlay;
})();
