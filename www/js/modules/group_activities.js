/* 群投票 / 群接龙（js/modules/group_activities.js）
   卡片存进群聊历史消息（type: group-poll / group-solitaire），
   用户点卡片即可投票/接龙，AI 成员通过提示词里的标记参与投票和接龙。 */
(function () {
    'use strict';

    let pollModal = null;
    let openSolitaireMid = null;
    let pollOptionSeq = 0;
    let modalVvBound = false;
    let modalVvRaf = 0;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function currentGroup() {
        try {
            if (typeof currentChatType !== 'undefined' && currentChatType !== 'group') return null;
            return (db.groups || []).find(function (g) { return g.id === currentChatId; }) || null;
        } catch (e) { return null; }
    }

    function findGroupByMsg(mid) {
        const groups = (typeof db !== 'undefined' && db.groups) ? db.groups : [];
        for (let i = 0; i < groups.length; i++) {
            const g = groups[i];
            if ((g.history || []).some(function (m) { return m && m.id === mid; })) return g;
        }
        return null;
    }

    function findMsg(mid) {
        const group = findGroupByMsg(mid);
        if (!group) return { group: null, msg: null };
        return { group: group, msg: (group.history || []).find(function (m) { return m && m.id === mid; }) || null };
    }

    function memberOf(group, name) {
        name = String(name || '').trim();
        if (!group || !name) return null;
        return (group.members || []).find(function (m) {
            return (m.groupNickname && m.groupNickname === name)
                || (m.realName && m.realName === name)
                || m.id === name;
        }) || null;
    }

    function memberName(group, m) {
        return m ? (m.groupNickname || m.realName || '成员') : '成员';
    }

    function voterName(group, voterId) {
        if (voterId === 'user_me') return (group.me && group.me.nickname) || '我';
        const m = (group.members || []).find(function (x) { return x.id === voterId; });
        return m ? memberName(group, m) : String(voterId || '');
    }

    function saveSoon() {
        try {
            if (typeof saveData === 'function') {
                const p = saveData();
                if (p && p.catch) p.catch(function () {});
            }
        } catch (e) { /* ignore */ }
    }

    function triggerGroupReply(group) {
        if (!group) return;
        setTimeout(function () {
            try {
                if (typeof getAiReply === 'function' && (typeof isGenerating === 'undefined' || !isGenerating)) {
                    getAiReply(group.id, 'group', false);
                }
            } catch (e) { /* ignore */ }
        }, 420);
    }

    // ==================== 卡片渲染 ====================
    function pollInner(msg, group) {
        const p = msg.poll || {};
        const options = Array.isArray(p.options) ? p.options : [];
        const votes = p.votes || {};
        const myVotes = votes['user_me'] || [];
        const tallies = options.map(function (o) { return { opt: o, count: 0, names: [] }; });
        const voterIds = Object.keys(votes).filter(function (uid) { return Array.isArray(votes[uid]) && votes[uid].length; });
        voterIds.forEach(function (uid) {
            const nm = voterName(group, uid);
            (votes[uid] || []).forEach(function (oid) {
                const t = tallies.find(function (x) { return x.opt.id === oid; });
                if (t) {
                    t.count++;
                    if (nm && t.names.indexOf(nm) < 0) t.names.push(nm);
                }
            });
        });
        const totalVoters = voterIds.length;
        const voterAll = voterIds.map(function (uid) { return voterName(group, uid); }).filter(Boolean);
        const closed = !!p.closed;
        let html = '';
        html += '<div class="ga-head"><span class="ga-tag">群投票</span><span class="ga-sub">'
            + (p.multiple ? '可多选' : '单选') + (closed ? ' · 已结束' : '') + '</span></div>';
        html += '<div class="ga-title">' + esc(p.question || '群投票') + '</div>';
        html += '<div class="ga-options">';
        tallies.forEach(function (t) {
            const pct = totalVoters ? Math.round(t.count / totalVoters * 100) : 0;
            const barW = t.count > 0 ? Math.max(4, pct) : 0;
            const mine = myVotes.indexOf(t.opt.id) >= 0;
            html += '<button type="button" class="ga-opt' + (mine ? ' voted mine' : '') + '" data-ga-opt="' + esc(t.opt.id) + '"'
                + (closed ? ' disabled' : '') + '>'
                + '<span class="ga-opt-top"><span class="ga-opt-text">' + esc(t.opt.text) + '</span>'
                + '<span class="ga-opt-count">' + t.count + '票</span></span>'
                + '<span class="ga-bar"><span style="width:' + barW + '%"></span></span>'
                + '</button>';
        });
        html += '</div>';
        html += '<div class="ga-foot"><span class="ga-voters">' + (voterAll.length ? ('已投：' + esc(voterAll.join('、'))) : '还没有人投票') + '</span>';
        if (!closed) html += '<button type="button" class="ga-link gp-close">结束投票</button>';
        html += '</div>';
        return html;
    }

    function solitaireInner(msg, group) {
        const s = msg.solitaire || {};
        const entries = Array.isArray(s.entries) ? s.entries : [];
        const myEntry = entries.find(function (e) { return e && e.authorId === 'user_me'; });
        const open = openSolitaireMid === msg.id;
        let html = '';
        html += '<div class="ga-head"><span class="ga-tag">群接龙</span><span class="ga-sub">' + entries.length + '人已接</span></div>';
        html += '<div class="ga-title">' + esc(s.title || '群接龙') + '</div>';
        if (s.desc) html += '<div class="ga-desc">' + esc(s.desc) + '</div>';
        html += '<div class="ga-entries">';
        if (!entries.length) {
            html += '<div class="ga-empty">还没有人接龙</div>';
        } else {
            entries.forEach(function (e, i) {
                html += '<div class="ga-entry"><span class="ga-num">' + (i + 1) + '</span>'
                    + '<span class="ga-entry-name">' + esc(e.authorName || '成员') + '</span>'
                    + '<span class="ga-entry-text">' + esc(e.content || '') + '</span></div>';
            });
        }
        html += '</div>';
        html += '<div class="ga-sol-actions"><button type="button" class="ga-join-btn gs-open">'
            + (myEntry ? '修改接龙' : '我要接龙') + '</button></div>';
        html += '<div class="ga-join-form' + (open ? ' on' : '') + '">'
            + '<input type="text" class="gs-input" maxlength="100" placeholder="写一句接龙内容..." value="' + esc(myEntry ? myEntry.content : '') + '">'
            + '<button type="button" class="gs-submit">' + (myEntry ? '保存' : '接龙') + '</button></div>';
        return html;
    }

    function activityCardInner(msg, group) {
        if (!msg) return '';
        if (msg.type === 'group-poll' && msg.poll) return pollInner(msg, group);
        if (msg.type === 'group-solitaire' && msg.solitaire) return solitaireInner(msg, group);
        return '';
    }

    function activityCardHtml(msg, group) {
        if (!msg || !group) return '';
        const kind = msg.type === 'group-poll' ? 'ga-poll' : 'ga-sol';
        return '<div class="ga-card ' + kind + '" data-ga-mid="' + esc(msg.id) + '">'
            + activityCardInner(msg, group) + '</div>';
    }

    function updateActivityCard(mid) {
        const found = findMsg(mid);
        if (!found.msg || !found.group) return;
        const roots = document.querySelectorAll('.ga-card[data-ga-mid="' + String(mid).replace(/"/g, '\\"') + '"]');
        Array.prototype.forEach.call(roots, function (root) {
            root.className = 'ga-card ' + (found.msg.type === 'group-poll' ? 'ga-poll' : 'ga-sol');
            root.innerHTML = activityCardInner(found.msg, found.group);
        });
    }

    function updateAllActivityCards() {
        const roots = document.querySelectorAll('.ga-card[data-ga-mid]');
        Array.prototype.forEach.call(roots, function (root) {
            updateActivityCard(root.dataset.gaMid);
        });
    }

    // ==================== 用户交互 ====================
    function applyUserVote(mid, optId) {
        const found = findMsg(mid);
        const msg = found.msg;
        if (!msg || msg.type !== 'group-poll' || !msg.poll || msg.poll.closed) return;
        const poll = msg.poll;
        if (!poll.votes) poll.votes = {};
        const cur = Array.isArray(poll.votes['user_me']) ? poll.votes['user_me'].slice() : [];
        if (poll.multiple) {
            const idx = cur.indexOf(optId);
            if (idx >= 0) cur.splice(idx, 1);
            else {
                if (cur.length >= 2) {
                    if (typeof showToast === 'function') showToast('多选最多选 2 项');
                    return;
                }
                cur.push(optId);
            }
            if (cur.length) poll.votes['user_me'] = cur;
            else delete poll.votes['user_me'];
        } else {
            poll.votes['user_me'] = [optId];
        }
        saveSoon();
        updateActivityCard(mid);
    }

    function closePoll(mid) {
        const found = findMsg(mid);
        if (!found.msg || !found.msg.poll || found.msg.poll.closed) return;
        found.msg.poll.closed = true;
        found.msg.poll.closedAt = Date.now();
        saveSoon();
        updateActivityCard(mid);
    }

    function toggleSolitaireForm(mid) {
        const found = findMsg(mid);
        if (!found.msg || !found.msg.solitaire) return;
        openSolitaireMid = (openSolitaireMid === mid) ? null : mid;
        updateActivityCard(mid);
        if (openSolitaireMid === mid) {
            setTimeout(function () {
                const roots = document.querySelectorAll('.ga-card[data-ga-mid="' + String(mid).replace(/"/g, '\\"') + '"]');
                Array.prototype.forEach.call(roots, function (root) {
                    const inp = root.querySelector('.gs-input');
                    if (inp) { try { inp.focus(); } catch (e) {} }
                });
            }, 40);
        }
    }

    function submitSolitaire(mid) {
        const found = findMsg(mid);
        const group = found.group;
        const msg = found.msg;
        if (!msg || !msg.solitaire || !group) return;
        const roots = document.querySelectorAll('.ga-card[data-ga-mid="' + String(mid).replace(/"/g, '\\"') + '"]');
        let value = '';
        Array.prototype.forEach.call(roots, function (root) {
            const inp = root.querySelector('.gs-input');
            if (inp && !value) value = inp.value;
        });
        value = String(value || '').trim();
        if (!value) {
            if (typeof showToast === 'function') showToast('请输入接龙内容');
            return;
        }
        value = value.slice(0, 100);
        if (!msg.solitaire.entries) msg.solitaire.entries = [];
        const entries = msg.solitaire.entries;
        const myName = (group.me && group.me.nickname) || '我';
        const existing = entries.find(function (e) { return e && e.authorId === 'user_me'; });
        if (existing) {
            existing.content = value;
            existing.authorName = myName;
            existing.timestamp = Date.now();
        } else {
            entries.push({
                id: 'gse_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                authorId: 'user_me',
                authorName: myName,
                content: value,
                timestamp: Date.now()
            });
        }
        openSolitaireMid = null;
        saveSoon();
        updateActivityCard(mid);
        triggerGroupReply(group);
    }

    function bindEvents() {
        document.addEventListener('click', function (e) {
            if (!e.target || !e.target.closest) return;
            const card = e.target.closest('.ga-card');
            if (!card) return;
            const mid = card.dataset.gaMid;
            e.stopPropagation();
            const optBtn = e.target.closest('.ga-opt');
            if (optBtn) {
                if (optBtn.disabled) return;
                applyUserVote(mid, optBtn.dataset.gaOpt);
                return;
            }
            if (e.target.closest('.gp-close')) {
                closePoll(mid);
                return;
            }
            if (e.target.closest('.gs-open')) {
                toggleSolitaireForm(mid);
                return;
            }
            if (e.target.closest('.gs-submit')) {
                submitSolitaire(mid);
                return;
            }
        }, true);
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' || !e.target || !e.target.classList || !e.target.classList.contains('gs-input')) return;
            const card = e.target.closest('.ga-card');
            if (!card) return;
            e.preventDefault();
            e.stopPropagation();
            submitSolitaire(card.dataset.gaMid);
        }, true);
    }

    // ==================== AI 参与：投票 / 接龙标记 ====================
    function consumeAiMarkers(group, text) {
        if (!group || !text) return text;
        let cleaned = String(text);
        let touched = false;

        const pollRegex = /\[投票[:：]\s*([^|｜\]\n]{1,30}?)\s*[|｜]\s*([^|\]｜\n]{1,30}?)\s*\]/g;
        cleaned = cleaned.replace(pollRegex, function (m, name, choice) {
            const pollMsg = [...(group.history || [])].reverse().find(function (x) {
                return x && x.type === 'group-poll' && x.poll && !x.poll.closed;
            });
            if (!pollMsg) return '';
            const member = memberOf(group, name);
            if (!member) return '';
            const poll = pollMsg.poll;
            if (!poll.votes) poll.votes = {};
            const cur = Array.isArray(poll.votes[member.id]) ? poll.votes[member.id].slice() : [];
            if (!poll.multiple && cur.length) return '';
            if (poll.multiple && cur.length >= 2) return '';
            let opt = null;
            const c = String(choice || '').trim();
            if (/^\d+$/.test(c)) opt = (poll.options || [])[parseInt(c, 10) - 1] || null;
            if (!opt) {
                opt = (poll.options || []).find(function (o) { return o.text === c || o.id === c; }) || null;
            }
            if (opt && cur.indexOf(opt.id) < 0) {
                cur.push(opt.id);
                poll.votes[member.id] = cur;
                touched = true;
            }
            return '';
        });

        const solRegex = /\[接龙[:：]\s*([^|｜\]\n]{1,30}?)\s*[|｜]\s*([^\]\n]+?)\s*\]/g;
        cleaned = cleaned.replace(solRegex, function (m, name, val) {
            const solMsg = [...(group.history || [])].reverse().find(function (x) {
                return x && x.type === 'group-solitaire' && x.solitaire;
            });
            if (!solMsg) return '';
            const member = memberOf(group, name);
            if (!member) return '';
            const s = solMsg.solitaire;
            if (!Array.isArray(s.entries)) s.entries = [];
            const exists = s.entries.find(function (e) { return e && e.authorId === member.id; });
            const content = String(val || '').trim().slice(0, 100);
            if (!content) return '';
            if (exists) return '';
            s.entries.push({
                id: 'gse_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                authorId: member.id,
                authorName: memberName(group, member),
                content: content,
                timestamp: Date.now()
            });
            touched = true;
            return '';
        });

        if (cleaned !== text) {
            if (touched) {
                saveSoon();
                setTimeout(updateAllActivityCards, 80);
            }
            cleaned = cleaned.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        }
        return cleaned;
    }

    function buildPromptSection(group) {
        if (!group) return '';
        const hist = group.history || [];
        const polls = hist.filter(function (m) {
            return m && m.type === 'group-poll' && m.poll && !m.poll.closed;
        }).slice(-2);
        const sols = hist.filter(function (m) {
            return m && m.type === 'group-solitaire' && m.solitaire;
        }).slice(-2);
        if (!polls.length && !sols.length) return '';
        let out = '【群活动：群投票 / 群接龙】\n';
        polls.forEach(function (m) {
            const p = m.poll;
            const votes = p.votes || {};
            const counts = {};
            Object.keys(votes).forEach(function (uid) {
                (votes[uid] || []).forEach(function (oid) { counts[oid] = (counts[oid] || 0) + 1; });
            });
            const opts = (p.options || []).map(function (o, i) {
                return (i + 1) + '.' + o.text + '（' + (counts[o.id] || 0) + '票）';
            }).join('、');
            const voters = Object.keys(votes).filter(function (uid) { return (votes[uid] || []).length; })
                .map(function (uid) { return voterName(group, uid); });
            out += '- 群投票：「' + (p.question || '') + '」；选项：' + opts + '；' + (p.multiple ? '可多选（最多选 2 项）' : '单选')
                + '；已投票：' + (voters.length ? voters.join('、') : '暂无') + '。\n';
        });
        sols.forEach(function (m) {
            const s = m.solitaire;
            const entries = (s.entries || []).map(function (e, i) {
                return (i + 1) + '.' + (e.authorName || '成员') + '：' + e.content;
            }).join('；');
            out += '- 群接龙：「' + (s.title || '') + '」' + (s.desc ? ('（' + s.desc + '）') : '')
                + '；已接龙：' + (entries || '暂无') + '。\n';
        });
        if (polls.length) {
            out += '参与群投票：在回复里单独一行输出 `[投票：成员真名 | 选项序号]`（只能投上面群投票的选项，未投过的成员可以投，已投过不要重复），系统会记票并隐藏这行；正文里自然聊聊投票内容。\n';
        }
        if (sols.length) {
            out += '参与群接龙：在回复里单独一行输出 `[接龙：成员真名 | 接龙内容]`（已经接龙过的成员不要重复接龙，可以自然回应别人的接龙），系统会加入名单并隐藏这行。\n';
        }
        return out;
    }

    // ==================== 创建弹窗 ====================
    /* 手机软键盘会盖住 fixed 底部弹窗：用 visualViewport 把弹窗限制在真正可见的区域（键盘上方），
       并在输入框聚焦后把当前输入行滚进卡片可见范围 */
    function syncModalViewport() {
        if (!pollModal) return;
        const vv = window.visualViewport;
        const w = Math.max(1, Math.round((vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || 0));
        const h = Math.max(1, Math.round((vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || 0));
        const top = Math.max(0, Math.round((vv && vv.offsetTop) || 0));
        const left = Math.max(0, Math.round((vv && vv.offsetLeft) || 0));
        pollModal.style.setProperty('--ga-vv-w', w + 'px');
        pollModal.style.setProperty('--ga-vv-h', h + 'px');
        pollModal.style.setProperty('--ga-vv-top', top + 'px');
        pollModal.style.setProperty('--ga-vv-left', left + 'px');
    }

    function keepActiveFieldVisible() {
        if (!pollModal || !pollModal.classList.contains('visible')) return;
        const card = pollModal.querySelector('.ga-modal-card');
        const active = document.activeElement;
        if (!card || !active || active === card || !card.contains(active)) return;
        const cr = card.getBoundingClientRect();
        const ar = active.getBoundingClientRect();
        const pad = 14;
        if (ar.bottom > cr.bottom - pad) {
            card.scrollTop += ar.bottom - cr.bottom + pad;
        } else if (ar.top < cr.top + pad) {
            card.scrollTop -= (cr.top + pad - ar.top);
        }
    }

    function refreshModalViewport() {
        syncModalViewport();
        if (modalVvRaf) cancelAnimationFrame(modalVvRaf);
        modalVvRaf = requestAnimationFrame(function () {
            modalVvRaf = 0;
            syncModalViewport();
            keepActiveFieldVisible();
        });
    }

    function kickModalViewport() {
        refreshModalViewport();
        [60, 180, 360, 650].forEach(function (ms) {
            setTimeout(refreshModalViewport, ms);
        });
    }

    function bindModalViewport() {
        if (modalVvBound) return;
        modalVvBound = true;
        const vv = window.visualViewport;
        window.addEventListener('resize', refreshModalViewport);
        window.addEventListener('orientationchange', function () {
            setTimeout(refreshModalViewport, 260);
        });
        if (vv) {
            vv.addEventListener('resize', refreshModalViewport);
            vv.addEventListener('scroll', refreshModalViewport);
        }
        document.addEventListener('focusin', function (e) {
            if (!pollModal || !pollModal.classList.contains('visible') || !pollModal.contains(e.target)) return;
            setTimeout(refreshModalViewport, 30);
            setTimeout(refreshModalViewport, 180);
            setTimeout(refreshModalViewport, 420);
        });
        document.addEventListener('focusout', function (e) {
            if (!pollModal || !pollModal.contains(e.target)) return;
            setTimeout(refreshModalViewport, 120);
            setTimeout(refreshModalViewport, 360);
        });
    }

    function ensureModal() {
        if (pollModal && document.body.contains(pollModal)) return pollModal;
        pollModal = document.createElement('div');
        pollModal.id = 'ga-create-modal';
        pollModal.className = 'ga-modal';
        document.body.appendChild(pollModal);
        pollModal.addEventListener('click', function (e) {
            if (e.target === pollModal) closeModal();
        });
        bindModalViewport();
        return pollModal;
    }

    function closeModal() {
        if (pollModal) pollModal.classList.remove('visible');
    }

    function openPollCreator() {
        const group = currentGroup();
        if (!group) {
            if (typeof showToast === 'function') showToast('群投票仅限群聊使用');
            return;
        }
        const modal = ensureModal();
        modal.classList.add('ga-poll-sheet');
        modal.classList.remove('ga-sol-sheet');
        modal.innerHTML =
            '<div class="ga-modal-card ga-poll-glass" role="dialog" aria-modal="true">' +
                '<div class="ga-sheet-grab"></div>' +
                '<div class="ga-modal-title">发起群投票</div>' +
                '<div class="ga-field"><input type="text" id="ga-poll-q" maxlength="60" placeholder="投票问题"></div>' +
                '<div id="ga-poll-opts"></div>' +
                '<button type="button" class="ga-add-opt" id="ga-add-opt">+ 添加选项</button>' +
                '<label class="ga-switch-row"><span>允许多选</span><input type="checkbox" id="ga-poll-multi"></label>' +
                '<div class="ga-actions">' +
                    '<button type="button" class="ga-btn cancel" id="ga-cancel-btn">取消</button>' +
                    '<button type="button" class="ga-btn ok" id="ga-ok-btn">发起</button>' +
                '</div>' +
            '</div>';
        const optsBox = modal.querySelector('#ga-poll-opts');
        function refreshPlaceholders() {
            const rows = Array.prototype.slice.call(optsBox.querySelectorAll('.ga-opt-row'));
            rows.forEach(function (row, i) {
                const inp = row.querySelector('.ga-opt-input');
                if (inp) inp.placeholder = '选项 ' + (i + 1);
                const del = row.querySelector('.ga-opt-del');
                if (del) del.style.visibility = rows.length <= 2 ? 'hidden' : 'visible';
            });
        }
        function addOptionRow(val, focus) {
            if (optsBox.children.length >= 6) {
                if (typeof showToast === 'function') showToast('最多添加 6 个选项');
                return;
            }
            const row = document.createElement('div');
            row.className = 'ga-opt-row';
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.className = 'ga-opt-input';
            inp.maxLength = 30;
            inp.value = val || '';
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'ga-opt-del';
            del.textContent = '×';
            del.addEventListener('click', function () {
                if (optsBox.children.length <= 2) return;
                row.remove();
                refreshPlaceholders();
            });
            row.appendChild(inp);
            row.appendChild(del);
            optsBox.appendChild(row);
            refreshPlaceholders();
            if (focus) setTimeout(function () { try { inp.focus(); } catch (e) {} }, 30);
        }
        addOptionRow('', false);
        addOptionRow('', false);
        modal.querySelector('#ga-add-opt').addEventListener('click', function () { addOptionRow('', true); });
        modal.querySelector('#ga-cancel-btn').addEventListener('click', closeModal);
        modal.querySelector('#ga-ok-btn').addEventListener('click', async function () {
            const qEl = modal.querySelector('#ga-poll-q');
            const question = String(qEl.value || '').trim();
            if (!question) {
                if (typeof showToast === 'function') showToast('请输入投票问题');
                try { qEl.focus(); } catch (e) {}
                return;
            }
            const optionTexts = Array.prototype.slice.call(optsBox.querySelectorAll('.ga-opt-input'))
                .map(function (inp) { return String(inp.value || '').trim(); })
                .filter(Boolean);
            if (optionTexts.length < 2) {
                if (typeof showToast === 'function') showToast('至少填写 2 个选项');
                return;
            }
            if (new Set(optionTexts).size !== optionTexts.length) {
                if (typeof showToast === 'function') showToast('选项不能重复');
                return;
            }
            const multiple = !!modal.querySelector('#ga-poll-multi').checked;
            const poll = {
                id: 'gp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                question: question,
                options: optionTexts.map(function (text, i) { return { id: 'o' + i, text: text }; }),
                multiple: multiple,
                votes: {},
                closed: false,
                createdAt: Date.now()
            };
            const content = '[群主发起了群投票：' + question + '；选项：' + optionTexts.join(' / ') + ']';
            const message = {
                id: 'msg_' + Date.now(),
                role: 'user',
                type: 'group-poll',
                content: content,
                parts: [{ type: 'text', text: content }],
                poll: poll,
                timestamp: Date.now(),
                senderId: 'user_me'
            };
            if (!group.history) group.history = [];
            group.history.push(message);
            closeModal();
            if (typeof addMessageBubble === 'function') addMessageBubble(message, group.id, 'group');
            if (typeof showToast === 'function') showToast('群投票已发起');
            triggerGroupReply(group);
            try { await saveData(); } catch (e) { /* ignore */ }
            if (typeof renderChatList === 'function') renderChatList();
        });
        syncModalViewport();
        modal.classList.add('visible');
        kickModalViewport();
        setTimeout(function () {
            try { const q = modal.querySelector('#ga-poll-q'); if (q) q.focus(); } catch (e) {}
            kickModalViewport();
        }, 60);
    }

    function openSolitaireCreator() {
        const group = currentGroup();
        if (!group) {
            if (typeof showToast === 'function') showToast('群接龙仅限群聊使用');
            return;
        }
        const modal = ensureModal();
        modal.classList.remove('ga-poll-sheet');
        modal.classList.add('ga-sol-sheet');
        modal.innerHTML =
            '<div class="ga-modal-card ga-sol-glass" role="dialog" aria-modal="true">' +
                '<div class="ga-modal-title">发起群接龙</div>' +
                '<div class="ga-field"><input type="text" id="ga-sol-title" maxlength="40" placeholder="接龙主题"></div>' +
                '<div class="ga-field"><textarea id="ga-sol-desc" rows="2" maxlength="120" placeholder="补充说明（可选）"></textarea></div>' +
                '<div class="ga-actions">' +
                    '<button type="button" class="ga-btn cancel" id="ga-cancel-btn">取消</button>' +
                    '<button type="button" class="ga-btn ok" id="ga-ok-btn">发起</button>' +
                '</div>' +
            '</div>';
        modal.querySelector('#ga-cancel-btn').addEventListener('click', closeModal);
        modal.querySelector('#ga-ok-btn').addEventListener('click', async function () {
            const titleEl = modal.querySelector('#ga-sol-title');
            const title = String(titleEl.value || '').trim();
            if (!title) {
                if (typeof showToast === 'function') showToast('请输入接龙主题');
                try { titleEl.focus(); } catch (e) {}
                return;
            }
            const desc = String(modal.querySelector('#ga-sol-desc').value || '').trim();
            const solitaire = {
                id: 'gs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                title: title,
                desc: desc,
                entries: [],
                createdAt: Date.now()
            };
            const content = '[群主发起了群接龙：' + title + (desc ? ('（' + desc + '）') : '') + ']';
            const message = {
                id: 'msg_' + Date.now(),
                role: 'user',
                type: 'group-solitaire',
                content: content,
                parts: [{ type: 'text', text: content }],
                solitaire: solitaire,
                timestamp: Date.now(),
                senderId: 'user_me'
            };
            if (!group.history) group.history = [];
            group.history.push(message);
            closeModal();
            if (typeof addMessageBubble === 'function') addMessageBubble(message, group.id, 'group');
            if (typeof showToast === 'function') showToast('群接龙已发起');
            triggerGroupReply(group);
            try { await saveData(); } catch (e) { /* ignore */ }
            if (typeof renderChatList === 'function') renderChatList();
        });
        syncModalViewport();
        modal.classList.add('visible');
        kickModalViewport();
        setTimeout(function () {
            try { const t = modal.querySelector('#ga-sol-title'); if (t) t.focus(); } catch (e) {}
            kickModalViewport();
        }, 60);
    }

    bindEvents();

    window.GroupActivities = {
        openPollCreator: openPollCreator,
        openSolitaireCreator: openSolitaireCreator,
        activityCardHtml: activityCardHtml,
        consumeAiMarkers: consumeAiMarkers,
        buildPromptSection: buildPromptSection,
        updateAllActivityCards: updateAllActivityCards
    };
})();