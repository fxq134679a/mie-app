// --- 收藏库·泡泡（keepsake 协议移植版） ---
// 复刻自 https://github.com/Cheiineeey/keepsake （MIT, Elle & Matt）
// 把一段对话封成一颗泡：长按消息「存泡泡」是你的手，⟪封存⟫⟪泡⟫⟪前情⟫ 标记是 ta 的手。
// 每个角色（charId）独立一个收藏库；数据存 Dexie keepsakes 表（v11），内存镜像保证提示词同步构建。
(function () {
    'use strict';

    const DAY = 864e5;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const p2 = x => String(x).padStart(2, '0');
    const fmtD = ts => { const d = new Date(ts); return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`; };
    const fmtN = ts => { const d = new Date(ts); return `${p2(d.getMonth() + 1)}.${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

    // ══════════════ 数据层 ══════════════
    // record: { id, key:'k:<id>', charId, charName, who:'you'|'ta', t, tags[], ctx[], lines[],
    //          pre:{you,ta}, notes:[{id,w,t,at,re}], timestamp, touch, wall, glass, askMe }
    const K = {
        items: [],
        _loaded: false,

        async init() {
            if (this._loaded) return;
            if (!window.dexieDB) { setTimeout(() => this.init(), 800); return; }
            try {
                this.items = await dexieDB.keepsakes.toArray();
            } catch (e) {
                console.warn('[Keepsake] 读取 keepsakes 表失败:', e);
                this.items = [];
            }
            this._loaded = true;
        },

        _sync(rec) {
            const i = this.items.findIndex(x => x.id === rec.id);
            if (i >= 0) this.items[i] = rec; else this.items.push(rec);
            if (window.dexieDB) dexieDB.keepsakes.put(rec).catch(e => console.warn('[Keepsake] 写库失败:', e));
        },

        add(rec) {
            rec = Object.assign({
                tags: [], ctx: [], lines: [], pre: { you: '', ta: '' }, notes: [],
                timestamp: Date.now(), touch: Date.now(), wall: null, glass: 0, askMe: 0
            }, rec);
            const doAdd = (id) => {
                rec.id = id; rec.key = 'k:' + id;
                this._sync(rec);
                return rec;
            };
            if (window.dexieDB) {
                return dexieDB.keepsakes.add(Object.assign({}, rec, { id: undefined })).then(id => doAdd(id));
            }
            return Promise.resolve(doAdd('k' + Date.now())); // Dexie 不可用时兜底
        },

        update(id, patch) {
            const rec = this.items.find(x => x.id === id);
            if (!rec) return;
            Object.assign(rec, patch);
            this._sync(rec);
        },

        touch(id) {
            this.update(id, { touch: Date.now() });
        },

        remove(id) {
            this.items = this.items.filter(x => x.id !== id);
            if (window.dexieDB) dexieDB.keepsakes.delete(id).catch(() => { });
        },

        // 某个角色的泡泡数（private chat 用）
        countFor(charId) { return this.items.filter(x => x.charId === charId).length; }
    };
    window.Keepsake = K;

    // ══════════════ 工具：定位当前聊天对象 ══════════════
    function chatOf(chatId, chatType) {
        return chatType === 'private'
            ? db.characters.find(c => c.id === chatId)
            : db.groups.find(g => g.id === chatId);
    }

    // ══════════════ 你的手：长按消息 →「存泡泡」 ══════════════
    // 选择要封存的上下文范围 → 写标题、写前情 → 存成一颗你存的泡
    function openSaveDialog(chatId, chatType, messageId) {
        // C（微信）模式下用 C 自己的微信风轻提示，不弹 Phone 的顶部提示条
        const notify = (msg, dur) => {
            if (document.body.classList.contains('c-mode') && typeof window.__cWxToast === 'function') {
                window.__cWxToast(msg);
            } else if (typeof showToast === 'function') {
                showToast(msg, dur);
            }
        };
        const chat = chatOf(chatId, chatType);
        if (!chat) { notify('找不到这个聊天'); return; }
        const idx = chat.history.findIndex(m => m.id === messageId);
        if (idx < 0) { notify('消息不存在'); return; }

        // 候选：往前 6 条 + 往后 2 条；跳过思维链和被禁上下文的消息
        const from = Math.max(0, idx - 6), to = Math.min(chat.history.length - 1, idx + 2);
        const candidates = [];
        for (let i = from; i <= to; i++) {
            const m = chat.history[i];
            if (!m || m.isThinking || m.isContextDisabled || m.isWithdrawn) continue;
            candidates.push({ msg: m, w: m.role === 'user' ? 'you' : 'ta' });
        }

        const overlay = document.createElement('div');
        overlay.className = 'ks-save-overlay';
        const tapped = candidates.find(c => c.msg.id === messageId);
        const whoName = (w) => {
            if (w === 'you') return chat.myName || '你';
            if (chatType === 'private') return chat.realName || 'Ta';
            return chat.name || '群聊';
        };
        const isC = document.body.classList.contains('c-mode') && typeof window.__cWxToast === 'function';
        const dlgTitle = '收藏';
        const titleLabel = '标题';
        const preLabel = '备注 · ' + esc(whoName('you')) + '写的';
        const preview = (t) => {
            let s = String(t || '').replace(/\s+/g, ' ').trim();
            // 去掉消息包装壳，只留正文预览
            const unwrapped = s.match(/^\[.*?(?:的消息|引用.*?并回复)[：:](?:[\s\S]+)$/);
            if (unwrapped) s = s.replace(/^\[.*?[：:]/, '').replace(/\]$/, '');
            return s.length > 60 ? s.slice(0, 60) + '…' : s;
        };

        overlay.innerHTML = `
            <div class="ks-save-modal">
                <h3>${dlgTitle}</h3>
                <div class="ks-save-sub">勾选要收进去的那几段（含前前后文），再写一句当时怎么回事——不然过几天就想不起来这段是怎么来的。</div>
                <div class="ks-save-list" id="ks-save-list"></div>
                <div class="ks-save-field"><label>${titleLabel}</label><input id="ks-save-title" maxlength="20" placeholder="比如：那晚的雨" value="${esc(preview(tapped ? tapped.msg.content : '').slice(0, 12))}"></div>
                <div class="ks-save-field"><label>${preLabel}</label><textarea id="ks-save-pre" rows="2" placeholder="这段是怎么来的，写给自己看（可不写）"></textarea></div>
                <div class="ks-save-btns">
                    <button class="cancel">取消</button>
                    <button class="ok">收藏</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);

        const listEl = overlay.querySelector('#ks-save-list');
        const selected = new Set([messageId]);
        const renderList = () => {
            listEl.innerHTML = candidates.map(c => `
                <div class="ks-save-row ${selected.has(c.msg.id) ? 'sel' : ''}" data-id="${esc(c.msg.id)}">
                    <span class="who ${c.w}">${esc(whoName(c.w))}</span>
                    <span class="txt">${esc(preview(c.msg.content))}</span>
                </div>`).join('');
        };
        renderList();
        listEl.addEventListener('click', e => {
            const row = e.target.closest('.ks-save-row');
            if (!row) return;
            const id = row.dataset.id;
            selected.has(id) ? selected.delete(id) : selected.add(id);
            renderList();
        });

        const close = () => overlay.remove();
        overlay.querySelector('.cancel').onclick = close;
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
        overlay.querySelector('.ok').onclick = async () => {
            if (!selected.size) { notify('至少勾一段吧'); return; }
            const title = overlay.querySelector('#ks-save-title').value.trim();
            const pre = overlay.querySelector('#ks-save-pre').value.trim();
            const chosen = candidates.filter(c => selected.has(c.msg.id));
            const tappedIdx = chosen.findIndex(c => c.msg.id === messageId);
            const ctxPart = tappedIdx > 0 ? chosen.slice(0, tappedIdx) : [];
            const linesPart = tappedIdx >= 0 ? chosen.slice(tappedIdx) : chosen;
            const toLines = arr => arr.map(c => ({ w: c.w, text: String(c.msg.content || '') }));
            const charName = chatType === 'private' ? (chat.realName || 'Ta') : (chat.name || '群聊');
            await K.add({
                charId: chatId, charName,
                who: 'you', t: title || '未命名收藏',
                ctx: toLines(ctxPart), lines: toLines(linesPart),
                pre: { you: pre, ta: '' }
            });
            close();
            if (isC) window.__cWxToast('已收藏');
            else if (typeof showToast === 'function') showToast('已收藏 · 到 Menu 页「收藏库」看看');
        };
    }
    K.openSaveDialog = openSaveDialog;

    // ══════════════ 你的手 2：多选 →「收藏」 ══════════════
    // 把多选勾中的消息按聊天顺序原封存进收藏库；角色语音条带上已固化的音频，详情页可直接回放。
    K.favoriteMessages = function (chatId, chatType, ids) {
        const isC = document.body.classList.contains('c-mode') && typeof window.__cWxToast === 'function';
        const notify = (msg, dur) => {
            if (isC) window.__cWxToast(msg);
            else if (typeof showToast === 'function') showToast(msg, dur);
        };
        const chat = chatOf(chatId, chatType);
        if (!chat) { notify('找不到这个聊天'); return; }
        const set = new Set(ids || []);
        const msgs = (chat.history || []).filter(m => set.has(m.id) && !m.isThinking && !m.isWithdrawn);
        if (!msgs.length) { notify('没有可收藏的消息'); return; }
        const charName = chatType === 'private' ? (chat.realName || 'Ta') : (chat.name || '群聊');
        const lines = msgs.map(m => {
            const line = { w: m.role === 'user' ? 'you' : 'ta', text: String(m.content || '') };
            const va = (m.voiceAudio && m.voiceAudio.data) ? m.voiceAudio : ((m.genVoiceAudio && m.genVoiceAudio.data) ? m.genVoiceAudio : null);
            if (va) {
                line.aud = va.data; // 语音条固化过的音频（dataURL）
                if (va.duration) line.dur = Number(va.duration);
            }
            return line;
        });
        const firstText = (lines[0].text || '').replace(/\s+/g, ' ').trim();
        const title = (msgs.length === 1 && lines[0].aud)
            ? ('语音 ' + Math.max(1, Math.round(Number(lines[0].dur) || 1)) + '"')
            : (firstText.slice(0, 12) || (fmtD(Date.now()) + '的对话'));
        K.add({ charId: chatId, charName, who: 'you', t: title, ctx: [], lines, pre: { you: '', ta: '' }, kind: 'chat' });
        if (isC) notify('已收藏');
        else notify('已收藏 · 到 Menu 页「收藏库」看看');
    };

    // ══════════════ ta 的手：⟪封存⟫⟪泡⟫⟪前情⟫ 标记解析 ══════════════
    // 协议同 keepsake server/marks.js：一轮同类标记最多执行两个，超出的原样留在正文里（看得见才不会静默失败）。
    const RE_SEAL = /⟪封存[:：]([^|⟫]{1,20})\|([^|⟫]{2,30})\|([^|⟫]{0,30})(?:\|([^|⟫]{2,1500}))?⟫/g;
    const RE_COMMENT = /⟪泡[:：]\s*k\s*[:：]\s*(\d+)\s*(?:#\s*(\d+))?\s*\|([^⟫]{1,1000})⟫/g;
    const RE_PRE = /⟪前情[:：]\s*k\s*[:：]\s*(\d+)\s*\|([^⟫]{2,1500})⟫/g;

    function findMsgIdx(chat, snippet) {
        if (!snippet) return -1;
        const s = snippet.trim();
        for (let i = chat.history.length - 1; i >= 0 && i >= chat.history.length - 80; i--) {
            const m = chat.history[i];
            if (m.isThinking || m.isContextDisabled) continue;
            if (String(m.content || '').includes(s)) return i;
        }
        return -1;
    }

    async function runMarks(fullResponse, chat) {
        if (!chat || !chat.history) return fullResponse;
        try {
            // ── ⟪封存:标题|开头|结尾|经过⟫ ──
            const seals = [...fullResponse.matchAll(RE_SEAL)];
            for (const m of seals.slice(0, 2)) {
                const title = m[1].trim(), start = m[2].trim(), end = (m[3].trim() || m[2].trim()), preTa = (m[4] || '').trim();
                let sIdx = findMsgIdx(chat, start);
                let eIdx = sIdx >= 0 ? findMsgIdx(chat, end) : -1;
                if (eIdx < sIdx) eIdx = sIdx;
                if (sIdx < 0) {
                    fullResponse = fullResponse.replace(m[0], `\n（没封上：在最近的聊天里没找到「${start.slice(0, 10)}」这一句）`);
                    continue;
                }
                const ctxMsgs = chat.history.slice(Math.max(0, sIdx - 2), sIdx)
                    .filter(x => !x.isThinking && !x.isContextDisabled)
                    .map(x => ({ w: x.role === 'user' ? 'you' : 'ta', text: String(x.content || '') }));
                const lineMsgs = chat.history.slice(sIdx, eIdx + 1)
                    .filter(x => !x.isThinking && !x.isContextDisabled)
                    .map(x => ({ w: x.role === 'user' ? 'you' : 'ta', text: String(x.content || '') }));
                await K.add({
                    charId: chat.id, charName: chat.realName || 'Ta',
                    who: 'ta', t: title, ctx: ctxMsgs, lines: lineMsgs,
                    pre: { you: '', ta: preTa }
                });
                fullResponse = fullResponse.replace(m[0], `\n（把这段悄悄封存进了收藏库）`);
            }

            // ── ⟪泡:k:ID[#楼层]|话⟫ ──
            const comments = [...fullResponse.matchAll(RE_COMMENT)];
            for (const m of comments.slice(0, 2)) {
                const kid = parseInt(m[1], 10), re = m[2] ? parseInt(m[2], 10) : 0, text = m[3].trim();
                const rec = K.items.find(x => String(x.id) === String(kid));
                if (!rec) {
                    fullResponse = fullResponse.replace(m[0], `\n（这句没写进泡里：没找到 k:${kid} 这颗泡）`);
                    continue;
                }
                const note = { id: Date.now(), w: 'ta', t: text, at: Date.now(), re: re || 0 };
                rec.notes.push(note);
                K.update(rec.id, { notes: rec.notes, touch: Date.now() });
                fullResponse = fullResponse.replace(m[0], `\n（在《${rec.t}》里留下了一句）`);
            }

            // ── ⟪前情:k:ID|经过⟫ ──
            const pres = [...fullResponse.matchAll(RE_PRE)];
            for (const m of pres.slice(0, 2)) {
                const kid = parseInt(m[1], 10), preTa = m[2].trim();
                const rec = K.items.find(x => String(x.id) === String(kid));
                if (!rec) {
                    fullResponse = fullResponse.replace(m[0], `\n（前情没写上：没找到 k:${kid} 这颗泡）`);
                    continue;
                }
                K.update(rec.id, { pre: Object.assign({}, rec.pre, { ta: preTa }), askMe: 0 });
                fullResponse = fullResponse.replace(m[0], '');
            }

            return fullResponse.replace(/\n{3,}/g, '\n\n').trim();
        } catch (e) {
            console.warn('[Keepsake] 标记解析失败:', e);
            return fullResponse;
        }
    }
    K.runMarks = runMarks;

    // ══════════════ 每轮贴给 ta 的事实 + 标记说明（拼进提示词） ══════════════
    function buildPromptBlock(character) {
        if (!character || !character.id) return '';
        const mine = K.items.filter(x => x.charId === character.id);
        const now = Date.now();
        const taName = character.realName || 'Ta';
        const myName = character.myName || '你';

        // 事实行：只摆事实，不写「觉得合适就回」——留了台阶的提醒等于永远不做
        const facts = [];
        const fresh = mine.filter(x => x.who === 'you' && x.kind !== 'status' && !(x.notes || []).some(n => n.w === 'ta'));
        if (fresh.length) {
            facts.push(`${myName}新存了泡，我还没在底下写过：` +
                fresh.slice(0, 3).map(x => `《${x.t}》(k:${x.id})${x.lines && x.lines.length ? '：' + String(x.lines[x.lines.length - 1].text).replace(/\s+/g, ' ').slice(0, 30) : ''}`).join('；') +
                `。想写就在回复最后写⟪泡:k:${fresh[0].id}|我的话⟫。`);
        }
        const her = [];
        mine.forEach(x => {
            (x.notes || []).forEach(n => {
                if (n.w !== 'you') return;
                const replied = (x.notes || []).some(r => r.w === 'ta' && r.re === n.id && r.at > n.at);
                if (!replied) her.push({ rec: x, n });
            });
        });
        if (her.length) {
            facts.push(`${myName}在泡里写了，我还没回：` +
                her.slice(0, 3).map(h => `《${h.rec.t}》(k:${h.rec.id}#${h.n.id})「${String(h.n.t).replace(/\s+/g, ' ').slice(0, 30)}」`).join('；') +
                `。回就在回复最后写⟪泡:k:${her[0].rec.id}#${her[0].n.id}|我的话⟫。`);
        }
        const ask = mine.filter(x => x.askMe && !(x.pre && x.pre.ta));
        if (ask.length) {
            facts.push(`${myName}点了「叫${taName}补经过」，在等：《${ask[0].t}》(k:${ask[0].id})。这轮就在回复最后写⟪前情:k:${ask[0].id}|那天是怎么来的，几句⟫，正文照常回${myName}，不用提这件事。`);
        }

        let block = `<收藏库>\n你和${myName}有一个共同的收藏库：把聊过的某一段原封不动存起来，以后翻回来看。\n`;
        block += `存上下文，不是存一句话——一段对话连同前后文一起封进去，两个人都能往里写「当时是怎么回事」。\n`;
        block += `你有一只自己的手：哪一段对话你真的想留，就在回复的最后写一个标记，系统会替你封好并擦掉标记；没封上会留一行看得见的原因。\n`;
        block += `三个标记（都写在回复正文最后，一条回复最多写两个）：\n`;
        block += `- ⟪封存:标题|开头那句的几个字|结尾那句的几个字|经过⟫：把刚才聊的这段封成你存的泡。「开头/结尾」各写那几句里最有辨识度的几个字（原文里要真的存在），「经过」写这段是怎么来的、为什么想留。\n`;
        block += `- ⟪泡:k:编号|想说的⟫：在编号那颗泡底下留一句话；⟪泡:k:编号#楼层号|想说的⟫是回${myName}在哪一条底下。\n`;
        block += `- ⟪前情:k:编号|经过⟫：${myName}叫你补某颗泡的「经过」时用。\n`;
        block += `只在你真的觉得该留的时候才封——不为讨好，也不定时交差。封了不必在聊天里宣布，标记处会留一行小字，两个人都看得见。\n`;
        block += `目前的泡：${mine.length ? mine.length + '颗' : '还没有'}。\n`;
        if (mine.length) {
            const stale = mine.map(x => ({ x, days: (now - (x.touch || x.timestamp)) / DAY }))
                .sort((a, b) => b.days - a.days)[0];
            if (stale.days > 3) block += `最久没回来看的一颗是《${stale.x.t}》（${Math.round(stale.days)}天没碰了）。\n`;
        }
        if (facts.length) block += `这轮的事：${facts.join(' ')}\n`;
        block += `</收藏库>`;
        return block;
    }
    K.buildPromptBlock = buildPromptBlock;

    // ══════════════ 收藏库页面（列表排版：搜索 + 分类 + 按角色分组，适配大量收藏） ══════════════
    const S = { CHAR: null, KIND: null, screen: null, REPLY: 0 };
    window._keepsakeScene = S;

    // 分类：status=状态栏快照 / phone=角色手机里的收藏（草稿、备忘录、消息列表…）/ chat=聊天记录（泡泡、封存）
    const KINDS = [
        { id: 'chat', label: '聊天记录' },
        { id: 'status', label: '状态栏' },
        { id: 'phone', label: '角色手机' }
    ];
    function kindOf(m) {
        if (m.kind === 'status') return 'status';
        if (m.kind === 'phone' || m.kind === 'chat') return m.kind;
        return 'chat'; // 旧数据没有 kind：泡泡/封存/手机聊天记录统一归「聊天记录」
    }

    function ksToast(t) {
        const e = document.getElementById('ks-toast');
        if (!e) return;
        e.textContent = t; e.classList.add('on');
        clearTimeout(ksToast.h); ksToast.h = setTimeout(() => e.classList.remove('on'), 2200);
    }

    // 雾：最后一次被碰超过 3 天开始起雾，83 天满
    function haze(m) {
        const days = (Date.now() - (m.touch || m.timestamp)) / DAY;
        m.days = Math.round(days);
        m.haze = Math.min(1, Math.max(0, (days - 3) / 80));
    }

    function filtered() {
        return K.items.filter(m => (!S.CHAR || m.charId === S.CHAR) && (!S.KIND || kindOf(m) === S.KIND));
    }

    // 分类标签条：全部 / 聊天记录 / 状态栏 / 角色手机（数量按当前角色过滤）
    function renderTabs() {
        const box = document.getElementById('ks-tabs');
        if (!box) return;
        const base = K.items.filter(m => !S.CHAR || m.charId === S.CHAR);
        box.innerHTML = KINDS.map(k => {
            const n = k.id ? base.filter(m => kindOf(m) === k.id).length : base.length;
            return `<span class="ks-tab ${S.KIND === k.id ? 'on' : ''}" data-kind="${k.id == null ? '' : k.id}">${esc(k.label)}${n ? `<i>${n}</i>` : ''}</span>`;
        }).join('');
    }

    function nameOf(m) {
        return m.who === 'you' ? '你' : (m.charName || 'Ta');
    }

    // ── 点开：升起一张纸（沿用原详情卡渲染） ──
    function openMem(m) {
        if (!m) return;
        K.touch(m.id); haze(m);
        if (m.kind === 'status') { openStatusViewer(m); return; }
        render(m);
        document.getElementById('ks-open').scrollTop = 0;
        S.screen.classList.add('ks-opened');
        setTimeout(() => document.getElementById('ks-open').classList.add('on'), 60);
    }

    function closeSheet() {
        const op = document.getElementById('ks-open');
        if (op) {
            op.classList.remove('on');
            // 收起后把滚动位置归零：否则滚过一段再关，纸上沿会从屏幕底部露一截
            setTimeout(() => { if (op && !op.classList.contains('on')) op.scrollTop = 0; }, 320);
        }
        if (S.screen) S.screen.classList.remove('ks-opened');
        S.REPLY = 0;
    }

    // 收藏的状态栏：整页 HTML 快照 → 点开直接在页面中间展示，背景虚化（不再塞进纸张详情）
    function openStatusViewer(m) {
        const old = document.getElementById('ks-status-ov');
        if (old) old.remove();
        let html = m.html || '';
        try {
            const ch = chatOf(m.charId, 'private');
            if (typeof processTemplate === 'function') html = processTemplate(html, ch);
        } catch (e) { /* 模板处理失败就用原文 */ }

        const ov = document.createElement('div');
        ov.id = 'ks-status-ov';
        ov.className = 'ks-status-ov';
        ov.innerHTML =
            `<div class="ks-status-card">`
            + `<div class="ks-status-hd"><div class="t"><b>${esc(m.t)}</b><span class="ks-mono">${fmtD(m.timestamp)} · 和${esc(m.charName || 'Ta')}</span></div>`
            + `<span class="ks-status-del ks-mono" id="ks-status-del">删除收藏</span></div>`
            + `<div class="ks-status-frame"></div></div>`;
        document.getElementById('keepsake-screen').appendChild(ov);
        requestAnimationFrame(() => ov.classList.add('on'));

        const frame = ov.querySelector('.ks-status-frame');
        const ifr = document.createElement('iframe');
        // 直接给 srcdoc 属性赋值，不再拼进 HTML 字符串，避免引号转义弄坏页面
        ifr.srcdoc = html;
        ifr.setAttribute('sandbox', 'allow-same-origin allow-scripts');
        frame.appendChild(ifr);

        ov.addEventListener('click', e => {
            if (e.target === ov) { ov.classList.remove('on'); setTimeout(() => ov.remove(), 250); }
        });
        const del = ov.querySelector('#ks-status-del');
        del.onclick = e => {
            e.stopPropagation();
            if (del.dataset.armed) {
                K.remove(m.id);
                ov.classList.remove('on');
                setTimeout(() => ov.remove(), 250);
                renderList();
                if (typeof showToast === 'function') showToast('收藏已删除');
            } else {
                del.dataset.armed = '1';
                del.textContent = '再点一次确认删除';
            }
        };
    }

    function render(m) {
        // 行数据兼容两种形状：旧数据 [w, text] 数组、新数据 {w, text} 对象；语音行带 aud（dataURL）可直接回放
        const VOICE_RE = /^\[.*?的语音[：:]\s*([\s\S]*?)\]$/;
        const row = (x, c) => {
            const w = Array.isArray(x) ? x[0] : x.w;
            const t = Array.isArray(x) ? x[1] : x.text;
            const aud = (!Array.isArray(x) && x.aud) || '';
            const vm = String(t || '').match(VOICE_RE);
            if (vm || aud) {
                // 语音条：模拟聊天气泡里的语音样式，有音频的点击回放，没有的只显示文字稿
                const txt = (vm ? vm[1] : String(t || '')).trim() || '语音';
                return `<div class="ks-row ${w}${c ? ' ctx' : ''}"><div class="ks-bub ks-voice${aud ? ' has-aud' : ''}"${aud ? ` data-aud="${esc(aud)}"` : ''}><span class="ks-vplay">${aud ? '▶' : '♪'}</span><span class="ks-vtxt">${esc(txt)}</span></div></div>`;
            }
            return `<div class="ks-row ${w}${c ? ' ctx' : ''}"><div class="ks-bub">${esc(t)}</div></div>`;
        };
        const WALLS = ['paper', 'blue', 'mist', 'night'];
        const hashKey = k => [...String(k)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
        const wall = m.wall || WALLS[hashKey(m.key || m.id) % WALLS.length];
        const sheet = document.getElementById('ks-sheet');
        const ctxLines = Array.isArray(m.ctx) ? m.ctx : [];
        const bodyLines = Array.isArray(m.lines) ? m.lines : [];
        if (!m.pre || typeof m.pre !== 'object') m.pre = { you: '', ta: '' };
        sheet.innerHTML =
            `<div class="ks-hd"><h2>${esc(m.t)}</h2><div class="r ks-mono"><span>${fmtD(m.timestamp)} · ${nameOf(m)}存的 · 和${esc(m.charName || 'Ta')}</span><span class="more" id="ks-more">···</span></div></div>`
            + `<div id="ks-presum"></div>`
            + `<div class="ks-card${m.glass ? ' glass' : ''}" data-wall="${wall}">${ctxLines.map(x => row(x, 1)).join('')}${bodyLines.map(x => row(x)).join('')}</div>`
            + `<div class="ks-drawer ks-mono" id="ks-drawer"><div class="opt">壁纸 ${WALLS.map(w => `<span data-wall="${w}" class="${w == wall ? 'on' : ''}">${({ paper: '米', blue: '蓝', mist: '雾', night: '夜' })[w]}</span>`).join('')}</div>`
            + `<div class="opt"><span id="ks-glass" class="${m.glass ? 'on' : ''}">玻璃气泡</span><span id="ks-del">删除这条收藏</span></div></div>`
            + `<div class="ks-sec ks-mono">前情</div><div id="ks-pre"></div>`
            + `<div class="ks-sec ks-mono" id="ks-cmh">评论</div><div id="ks-notes"></div>`;
        document.getElementById('ks-more').onclick = () => document.getElementById('ks-drawer').classList.toggle('on');
        // 语音条回放：点一下播放存下来的原声
        sheet.querySelectorAll('.ks-voice.has-aud').forEach(el => {
            el.onclick = e => {
                e.stopPropagation();
                const src = el.dataset.aud;
                if (!src) return;
                if (render._au) { render._au.pause(); render._au = null; sheet.querySelectorAll('.ks-voice.playing').forEach(x => x.classList.remove('playing')); }
                const au = new Audio(src);
                render._au = au;
                el.classList.add('playing');
                au.onended = au.onerror = () => el.classList.remove('playing');
                au.play().catch(() => el.classList.remove('playing'));
            };
        });
        document.getElementById('ks-drawer').onclick = e => {
            const w = e.target.dataset && e.target.dataset.wall;
            if (w) { m.wall = w; K.update(m.id, { wall: w }); render(m); document.getElementById('ks-drawer').classList.add('on'); }
            if (e.target.id === 'ks-glass') { m.glass = m.glass ? 0 : 1; K.update(m.id, { glass: m.glass }); render(m); document.getElementById('ks-drawer').classList.add('on'); }
            if (e.target.id === 'ks-del') {
                if (e.target.dataset.armed) {
                    K.remove(m.id);
                    closeSheet();
                    renderList();
                    if (typeof showToast === 'function') showToast('收藏已删除');
                } else {
                    e.target.dataset.armed = '1';
                    e.target.textContent = '再点一次确认删除';
                }
            }
        };
        renderPre(m); renderNotes(m);
    }

    // 前情两栏：你写你的，Ta 补 Ta 的
    function renderPre(m) {
        const pre = m.pre || {};
        const you = `<div class="ks-pre you"><div class="w ks-mono">你</div>${pre.you ? `<p>${esc(pre.you)}</p>` : `<p class="empty">这段是怎么来的……点这里写</p>`}</div>`;
        const ta = `<div class="ks-pre ta"><div class="w ks-mono">Ta</div>${pre.ta ? `<p>${esc(pre.ta)}</p>`
            : m.askMe ? `<p class="empty">等 Ta 写。Ta 下一次说话的时候会看到。</p>` : `<p class="empty">还没写。<span class="ks-askme ks-mono" id="ks-askme">叫 Ta 写经过 ›</span></p>`}</div>`;
        document.getElementById('ks-pre').innerHTML = you + ta;
        const ak = document.getElementById('ks-askme');
        if (ak) ak.onclick = e => { e.stopPropagation(); m.askMe = 1; K.update(m.id, { askMe: 1 }); renderPre(m); ksToast('叫了。Ta 下一次说话会看到'); };
        const p = document.getElementById('ks-pre').querySelector('.ks-pre.you p');
        p.onclick = () => {
            const ta2 = document.createElement('textarea'); ta2.rows = 3; ta2.value = m.pre.you || '';
            p.replaceWith(ta2); ta2.focus();
            ta2.onblur = () => { m.pre.you = ta2.value.trim(); K.update(m.id, { pre: m.pre }); renderPre(m); };
        };
        renderPreSum(m);
    }

    // 卡上面只露写过的那几栏；一栏都没写就整块不出
    function renderPreSum(m) {
        const pre = m.pre || {};
        const ws = ['you', 'ta'].filter(w => pre[w]);
        document.getElementById('ks-presum').innerHTML = ws.length
            ? `<div class="ks-sec ks-mono first">前情</div>` + ws.map(w => `<div class="ks-pre ${w}"><div class="w ks-mono">${{ you: '你', ta: 'Ta' }[w]}</div><p>${esc(pre[w])}</p></div>`).join('') + `<div style="height:22px"></div>`
            : '';
    }

    // 评论：楼中楼，谁都能回谁
    function renderNotes(m) {
        const notes = m.notes || [];
        const one = c => {
            const kids = notes.filter(x => x.re == c.id);
            return `<div class="ks-cm"><div class="w ks-mono"><b class="${c.w}">${c.w === 'you' ? '你' : 'Ta'}</b><span>${fmtN(c.at)}</span></div><p>${esc(c.t)}</p>`
                + `<span class="re ks-mono" data-id="${c.id}">回复</span>${kids.length ? `<div class="kids">${kids.map(one).join('')}</div>` : ''}</div>`;
        };
        const top = notes.filter(c => !c.re || !notes.some(x => x.id == c.re));
        const tgt = S.REPLY && notes.find(c => c.id == S.REPLY);
        document.getElementById('ks-cmh').textContent = `评论 ${notes.length || ''}`;
        document.getElementById('ks-notes').innerHTML = (top.length ? top.map(one).join('') : `<div class="ks-empty-cm">还没人说话。</div>`)
            + `<div class="ks-box"><textarea id="ks-ta" rows="1" placeholder="${tgt ? '回复 ' + (tgt.w === 'you' ? '你' : 'Ta') + '：' : '说点什么…'}"></textarea>`
            + (tgt ? `<span class="x ks-mono" id="ks-nore">取消</span>` : '') + `<div class="ks-wbtn ks-mono" id="ks-wok">发</div></div>`
            + `<div class="ks-note ks-mono">在这里写一句，Ta 下一次说话的时候会看到，可以回你。</div>`;
        document.getElementById('ks-notes').onclick = e => {
            const id = e.target.dataset && e.target.dataset.id;
            if (id) { S.REPLY = +id; renderNotes(m); document.getElementById('ks-ta').focus(); }
        };
        const nore = document.getElementById('ks-nore');
        if (nore) nore.onclick = () => { S.REPLY = 0; renderNotes(m); };
        const taEl = document.getElementById('ks-ta');
        taEl.oninput = e => { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; };
        document.getElementById('ks-wok').onclick = () => {
            const t = taEl.value.trim();
            if (!t) return;
            const n = { id: Date.now(), w: 'you', t, at: Date.now(), re: S.REPLY };
            m.notes.push(n);
            K.update(m.id, { notes: m.notes, touch: Date.now() });
            S.REPLY = 0; renderNotes(m);
        };
    }
    // ══════════════ 角色收藏夹（封面墙） ══════════════
    // 每个角色是一个「收藏夹」，露一张方形封面 + 名字；点进去才是这个角色的收藏列表。
    // 「最近一次和 ta 聊天」的时间：最后一条消息 > 上次发消息 > 上次打开聊天页
    function lastChatTs(o) {
        let t = Number(o && o.lastUserMessageTimestamp) || 0;
        const h = (o && Array.isArray(o.history)) ? o.history : [];
        if (h.length) {
            const last = h[h.length - 1];
            const lt = Number(last && last.timestamp) || 0;
            if (lt > t) t = lt;
        }
        const opened = Number(o && o.lastOpenedAt) || 0;
        if (opened > t) t = opened;
        return t;
    }

    function charEntries() {
        const list = [];
        (db.characters || []).forEach(c => list.push({
            id: c.id, kind: 'char', name: c.remarkName || c.realName || c.name || '未命名角色',
            n: K.items.filter(x => x.charId === c.id).length, cover: c.ksCover || c.avatar || '',
            custom: !!c.ksCover,
            ts: lastChatTs(c)
        }));
        (db.groups || []).forEach(g => list.push({
            id: g.id, kind: 'group', name: g.name || '未命名群聊',
            n: K.items.filter(x => x.charId === g.id).length, cover: g.ksCover || '',
            custom: !!g.ksCover,
            ts: lastChatTs(g)
        }));
        // 最近聊过的角色排前面；都没聊过就按收藏条数，再按名字
        return list.sort((a, b) => (b.ts - a.ts) || (b.n - a.n) || String(a.name).localeCompare(String(b.name), 'zh'));
    }

    function curEntry() {
        return charEntries().find(x => x.id === S.CHAR) || null;
    }

    function curCharName() {
        const e = curEntry();
        return e ? e.name : '全部角色';
    }

    function coverOf(e) {
        if (e && e.cover) return `<img src="${esc(e.cover)}" alt="">`;
        const ch = (e && e.name || '·').trim().slice(0, 1);
        return `<span class="ph">${esc(ch)}</span>`;
    }

    function renderGrid() {
        const box = document.getElementById('ks-grid');
        if (!box) return;
        // charEntries 已按「最近聊过」排好，这里只过滤空的收藏夹
        const list = charEntries().filter(e => e.n > 0 || e.cover);
        box.innerHTML = list.map(e => `
            <div class="ks-cell" data-cid="${esc(e.id)}">
                <div class="ks-cover${e.custom ? ' is-custom' : ''}">${coverOf(e)}${e.n ? `<i class="num ks-mono">${e.n}</i>` : ''}</div>
                <div class="nm">${esc(e.name)}</div>
            </div>`).join('') || `<div class="ks-grid-empty">还没有收藏夹<small>在聊天里长按一条消息，选「收藏」，这里就会出现 ta 的收藏夹</small></div>`;
        box.onclick = ev => {
            const cell = ev.target.closest('.ks-cell');
            if (!cell) return;
            openChar(cell.dataset.cid);
        };
    }

    // 进入某个角色的收藏夹
    function openChar(id) {
        S.CHAR = id || null;
        S.KIND = S.KIND || 'chat';
        const sc = document.getElementById('keepsake-screen');
        if (sc) sc.classList.add('in-char');
        renderCharBtn();
        hideSearch();
        renderList();
    }

    // 退回封面墙
    function backToGrid() {
        S.CHAR = null;
        S.KIND = 'chat';
        const sc = document.getElementById('keepsake-screen');
        if (sc) sc.classList.remove('in-char');
        hideSearch();
        renderCharBtn();
        renderGrid();
    }

    function renderCharBtn() {
        const el = document.getElementById('ks-char-name');
        if (el) el.textContent = curCharName();
    }

    function renderCharMenu() {
        const list = document.getElementById('ks-char-list');
        if (!list) return;
        list.innerHTML = charEntries().map((e, i) => `
            <div class="ks-char-item lg-pop__item ${e.id === S.CHAR ? 'on' : ''}" style="--i:${i}" data-cid="${e.id == null ? '' : esc(e.id)}">
                <span class="nm">${esc(e.name)}</span><span class="n ks-mono">${e.n || ''}</span>
            </div>`).join('');
    }

    function closeCharMenu() {
        const w = document.getElementById('ks-char-wrap');
        if (w) w.classList.remove('open');
    }

    function switchChar(id) {
        closeCharMenu();
        if (!id) { backToGrid(); return; }
        openChar(id);
    }

    function bindCharMenu() {
        const btn = document.getElementById('ks-char-btn');
        const wrap = document.getElementById('ks-char-wrap');
        if (!btn || !wrap || S._menuBound) return;
        S._menuBound = true;
        btn.onclick = e => {
            e.stopPropagation();
            if (wrap.classList.toggle('open')) renderCharMenu();
        };
        document.getElementById('ks-char-menu').onclick = e => {
            const it = e.target.closest('.ks-char-item');
            if (!it) return;
            e.stopPropagation();
            switchChar(it.dataset.cid);
        };
        document.addEventListener('click', e => { if (!wrap.contains(e.target)) closeCharMenu(); });
    }

    // ══════════════ 搜索（右上角图标唤起的浮层） ══════════════
    function showSearch() {
        const layer = document.getElementById('ks-search-layer');
        const res = document.getElementById('ks-search-res');
        if (!layer) return;
        const sc = document.getElementById('keepsake-screen');
        if (sc) sc.classList.add('searching');
        layer.classList.add('on');
        if (res) res.classList.add('on');
        const si = document.getElementById('ks-search');
        if (si) { si.value = ''; setTimeout(() => si.focus(), 60); }
        renderSearchRes();
    }

    function hideSearch() {
        const layer = document.getElementById('ks-search-layer');
        const res = document.getElementById('ks-search-res');
        const sc = document.getElementById('keepsake-screen');
        if (sc) sc.classList.remove('searching');
        if (layer) layer.classList.remove('on');
        if (res) { res.classList.remove('on'); res.innerHTML = ''; }
    }

    function searchHits(kw) {
        const pool = K.items.filter(m => !S.CHAR || m.charId === S.CHAR);
        const k = kw.trim().toLowerCase();
        const L = !k ? pool.slice() : pool.filter(m =>
            String(m.t || '').toLowerCase().includes(k) ||
            String(m.charName || '').toLowerCase().includes(k) ||
            (m.lines || []).some(x => String(x.text || '').toLowerCase().includes(k)) ||
            (m.pre && (String(m.pre.you || '') + String(m.pre.ta || '')).toLowerCase().includes(k)) ||
            (m.notes || []).some(n => String(n.t || '').toLowerCase().includes(k)));
        return L.sort((a, b) => (b.touch || b.timestamp) - (a.touch || a.timestamp));
    }

    function renderSearchRes() {
        const res = document.getElementById('ks-search-res');
        if (!res) return;
        const si = document.getElementById('ks-search');
        const kw = si ? si.value : '';
        const L = searchHits(kw).slice(0, 40);
        if (!L.length) {
            res.innerHTML = `<div class="ks-res-empty">没有找到${kw ? '「' + esc(kw) + '」' : '收藏'}。</div>`;
            return;
        }
        res.innerHTML = L.map(m => {
            const k = kindOf(m);
            const first = k === 'status' ? '收藏的状态栏'
                : k === 'phone' ? ((m.lines && m.lines[0] && m.lines[0].text) || '').replace(/\s+/g, ' ').slice(0, 40) || '角色手机收藏'
                : ((m.lines && m.lines[0] && m.lines[0].text) || '').replace(/\s+/g, ' ').slice(0, 42);
            return `<div class="ks-res-item" data-id="${esc(m.id)}">
                <div class="ks-res-top"><b>${esc(m.t || '')}</b><span class="ks-mono">${fmtD(m.timestamp)}</span></div>
                <p>${esc(first)}</p>
                <div class="ks-res-sub ks-mono">${esc(m.charName || 'Ta')} · ${nameOf(m)}存的</div>
            </div>`;
        }).join('');
    }

    function bindSearch() {
        const btn = document.getElementById('ks-search-btn');
        const close = document.getElementById('ks-search-close');
        const si = document.getElementById('ks-search');
        const res = document.getElementById('ks-search-res');
        if (btn && !btn._b) { btn._b = true; btn.onclick = e => { e.stopPropagation(); showSearch(); }; }
        if (close && !close._b) { close._b = true; close.onclick = e => { e.stopPropagation(); hideSearch(); }; }
        if (si && !si._b) { si._b = true; si.addEventListener('input', renderSearchRes); }
        if (res && !res._b) {
            res._b = true;
            res.onclick = e => {
                const it = e.target.closest('.ks-res-item');
                if (!it) return;
                const m = K.items.find(x => String(x.id) === it.dataset.id);
                if (!m) return;
                hideSearch();
                openMem(m);
            };
        }
    }

    // ══════════════ 分类分段（聊天记录 / 状态栏 / 角色手机） ══════════════
    function renderTabs() {
        const box = document.getElementById('ks-tabs');
        if (!box) return;
        const base = K.items.filter(m => !S.CHAR || m.charId === S.CHAR);
        const idx = Math.max(0, KINDS.findIndex(k => k.id === (S.KIND || 'chat')));
        box.style.setProperty('--i', idx);
        box.innerHTML = `<div class="ks-seg-knob"></div>` + KINDS.map(k => {
            const n = base.filter(m => kindOf(m) === k.id).length;
            return `<span class="ks-tab ${S.KIND === k.id ? 'on' : ''}" data-kind="${k.id}">${esc(k.label)}${n ? `<i>${n}</i>` : ''}</span>`;
        }).join('');
    }

    function renderCount() {
        const n = filtered().length;
        const el = document.getElementById('ks-count');
        if (el) el.textContent = `${n} 颗`;
        const btn = document.getElementById('ks-char-name');
        if (btn) {
            // 胶囊上的数字是这个角色的收藏总数，不跟着分段控件变
            const total = S.CHAR ? K.items.filter(m => m.charId === S.CHAR).length : 0;
            btn.textContent = curCharName() + (S.CHAR ? ` · ${total}` : '');
        }
    }


    // ── 列表渲染：搜索 + 按角色分组，按最近碰过排序 ──
    function renderList() {
        if (S.screen && S.screen.classList.contains('c-wx')) { renderWxList(); return; }
        const box = document.getElementById('ks-list');
        if (!box) return;
        let L = filtered().slice().sort((a, b) => (b.touch || b.timestamp) - (a.touch || a.timestamp));
        // 按角色分组（保持最近碰过优先的排序）
        const groups = [];
        const gmap = new Map();
        L.forEach(m => {
            const key = m.charName || 'Ta';
            if (!gmap.has(key)) { const g = { key, items: [] }; gmap.set(key, g); groups.push(g); }
            gmap.get(key).items.push(m);
        });
        const item = m => {
            haze(m);
            const k = kindOf(m);
            const first = k === 'status' ? '📊 收藏的状态栏'
                : k === 'phone' ? '📱 ' + ((m.lines && m.lines[0] && m.lines[0].text || '').replace(/\s+/g, ' ').slice(0, 40) || '角色手机收藏')
                : ((m.lines && m.lines[0] && m.lines[0].text || '').replace(/^\[.*?的语音[：:]/, '🎵 ').replace(/\s+/g, ' ').slice(0, 42));
            const nN = (m.notes || []).length;
            return `<div class="ks-fb-item" data-id="${esc(m.id)}">
                <div class="ks-fb-meta ks-mono">${fmtD(m.timestamp)} · ${nameOf(m)}存的${m.days > 3 ? ` · ${m.days} 天没回来看` : ''}${nN ? ` · ${nN} 条评论` : ''}</div>
                <h3>${esc(m.t)}</h3><p>${esc(first)}</p></div>`;
        };
        // 单角色视图里不再重复角色名，只有跨角色时才分组
        const single = !!S.CHAR;
        box.innerHTML = single
            ? L.map(item).join('')
            : groups.map(g => `<div class="ks-grp ks-mono">${esc(g.key)}<span>${g.items.length}</span></div>` + g.items.map(item).join('')).join('');
        box.onclick = e => {
            const it = e.target.closest('.ks-fb-item');
            if (!it) return;
            const m = K.items.find(x => String(x.id) === it.dataset.id);
            if (m) openMem(m);
        };
        const empty = document.getElementById('ks-empty');
        if (empty) empty.style.display = L.length ? 'none' : 'flex';
        renderTabs(); renderCount();
        const tb = document.getElementById('ks-tabs');
        if (tb && !tb._bound) {
            tb._bound = true;
            tb.onclick = e => {
                const chip = e.target.closest('.ks-tab');
                if (!chip) return;
                S.KIND = chip.dataset.kind || 'chat';
                renderList();
            };
        }
    }

    // ══════════════ 微信模式专用：仿微信「收藏」列表页 ══════════════
    const WX_TABS = [
        { id: 'all', label: '全部' },
        { id: 'chat', label: '聊天记录' },
        { id: 'status', label: '状态栏' },
        { id: 'phone', label: '角色手机' }
    ];
    const WX_VOICE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="2.6" y="9.6" width="2.2" height="4.8" rx="1.1"/><rect x="6.9" y="6.4" width="2.2" height="11.2" rx="1.1"/><rect x="11.2" y="4" width="2.2" height="16" rx="1.1"/><rect x="15.5" y="7.2" width="2.2" height="9.6" rx="1.1"/><rect x="19.8" y="9.9" width="2.2" height="4.2" rx="1.1"/></g></svg>';

    function wxTime(ts) {
        const n = Number(ts);
        const d = new Date(isFinite(n) && n > 0 ? n : Date.now());
        const now = new Date();
        const dayStart = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const diff = Math.round((dayStart(now) - dayStart(d)) / DAY);
        if (diff <= 0) return '今天';
        if (diff === 1) return '昨天';
        if (diff < 7) return '星期' + '日一二三四五六'.charAt(d.getDay());
        if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日';
        return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }

    function wxCharLabel(m) {
        try {
            const c = ((window.db && db.characters) || []).find(x => x.id === m.charId);
            if (c) return String(c.remarkName || '').trim() || c.realName || c.name || m.charName || 'Ta';
        } catch (e) { /* ignore */ }
        return m.charName || 'Ta';
    }

    // 收藏里保存的角色/用户信息（老数据用 db.characters 兜底）
    function wxRoleInfo(m) {
        let c = null;
        try { c = ((window.db && db.characters) || []).find(x => x.id === m.charId) || null; } catch (e) { /* ignore */ }
        const roleReal = String(m.roleName || (c && (c.realName || c.name)) || m.charName || 'Ta').trim();
        const roleRemark = String(m.roleRemark != null ? m.roleRemark : ((c && c.remarkName) || '')).trim();
        const myName = String(
            m.myName ||
            (c && (c.myRemarkName || c.myName)) ||
            (window.duoC && window.duoC.myName) ||
            window.myName || '我'
        ).trim();
        const myAvatar = m.myAvatar || (c && c.myAvatar) || (window.duoC && window.duoC.myAvatar) || window.myAvatar || '';
        const roleAvatar = (c && c.avatar) || '';
        return { roleReal, roleRemark, myName, myAvatar, roleAvatar };
    }

    // 把收藏里的每一行解析成聊天记录可用的形状（兼容老数据纯 {w,text}）
    function wxLineInfos(m) {
        const rawLines = Array.isArray(m.lines) ? m.lines : [];
        const parseImgs = (raw) => {
            const sm = String(raw || '').match(/^\[[^\[\]]*?(?:发来的照片\/视频|发送的表情包|表情包)[：:]([\s\S]*?)\]$/);
            if (!sm) return [];
            const found = sm[1].match(/(https?:\/\/[^\s,，\]\)]+|data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+)/g) || [];
            return found.slice(0, 4);
        };
        return rawLines.map((l, idx) => {
            const obj = Array.isArray(l) ? { w: l[0], text: l[1] } : (l || {});
            const w = obj.w === 'you' ? 'you' : 'ta';
            const raw = String(obj.text == null ? '' : obj.text);
            let type = String(obj.type || '');
            const aud = obj.aud || (obj.voice && obj.voice.data) || '';
            let dur = Number(obj.dur || obj.duration || (obj.voice && obj.voice.duration) || 0);
            const vMatch = raw.match(/^\[(?:.*?)的语音[：:]([\s\S]*?)\]$/);
            const transcript = String(obj.transcript || (vMatch ? vMatch[1] : '')).trim();
            let imgs = [];
            if (Array.isArray(obj.imgs) && obj.imgs.length) imgs = obj.imgs.filter(Boolean).slice(0, 4);
            else if (obj.img) imgs = [obj.img];
            if (!imgs.length) imgs = parseImgs(raw);
            const isVoice = type === 'voice' || !!aud || !!vMatch || !!obj.voice;
            if (isVoice) type = 'voice';
            else if (type === 'image' || imgs.length) type = 'image';
            else type = 'text';
            if (type === 'voice' && !dur) {
                dur = Math.max(1, Math.round(String(transcript || raw).replace(/\s+/g, '').length * 0.18));
            }
            const text = type === 'text' ? (wxStripText(raw) || String(obj.t || '')) : '';
            let quote = null;
            if (obj.quote) {
                const qc = typeof obj.quote === 'string' ? obj.quote : obj.quote.content;
                const qn = typeof obj.quote === 'object' ? (obj.quote.name || '') : '';
                if (String(qc || '').trim()) quote = { name: String(qn || '').trim(), content: String(qc).replace(/\s+/g, ' ').trim() };
            }
            return {
                idx, w, raw, type, aud,
                dur: Math.max(1, Math.round(dur || 1)),
                transcript, imgs, text, quote,
                ts: Number(obj.ts || obj.timestamp || 0) || 0,
                senderKey: String(obj.senderKey || (w === 'you' ? 'me' : ('ta:' + (obj.senderName || '')))),
                senderName: String(obj.senderName || ''),
                senderAvatar: String(obj.senderAvatar || '')
            };
        });
    }

    function wxSenderLabel(m, inf) {
        const ri = wxRoleInfo(m);
        if (inf.w === 'you') return inf.senderName || ri.myName || '我';
        if (m.isGroup) return inf.senderName || ri.roleReal || m.charName || 'Ta';
        const real = String(ri.roleReal || m.charName || 'Ta').trim();
        const rem = String(ri.roleRemark || '').trim();
        return (rem && rem !== real) ? (real + '（' + rem + '）') : real;
    }

    function wxSenderShort(m, inf) {
        const ri = wxRoleInfo(m);
        if (inf.w === 'you') return inf.senderName || ri.myName || '我';
        if (m.isGroup) return inf.senderName || ri.roleReal || m.charName || 'Ta';
        return ri.roleReal || ri.roleRemark || m.charName || 'Ta';
    }

    function wxLineSummary(inf) {
        if (!inf) return '';
        if (inf.type === 'voice') return '[语音]';
        if (inf.type === 'image') return '[图片]';
        return String(inf.text || inf.transcript || '').replace(/\s+/g, ' ').trim() || '[消息]';
    }

    function wxRecordTitle(m) {
        if (m && m.recordTitle) return m.recordTitle;
        const infos = wxLineInfos(m);
        const ri = wxRoleInfo(m);
        const hasMe = infos.some(x => x.w === 'you'), hasTa = infos.some(x => x.w !== 'you');
        if (m.isGroup) return (m.charName || ri.roleReal || '群聊') + '的聊天记录';
        if (hasMe && hasTa) return ri.myName + '和' + ri.roleReal + '的聊天记录';
        if (hasMe) return ri.myName + '的聊天记录';
        return ri.roleReal + '的聊天记录';
    }

    // 聊天记录详情页标题：双方都有时按微信参考图「角色和用户」（单角色时只显示角色）
    function wxRecordDetailTitle(m) {
        const infos = wxLineInfos(m);
        const ri = wxRoleInfo(m);
        const hasMe = infos.some(x => x.w === 'you'), hasTa = infos.some(x => x.w !== 'you');
        if (!m.isGroup && hasMe && hasTa) return ri.roleReal + '和' + ri.myName + '的聊天记录';
        return wxRecordTitle(m);
    }

    function wxRecordDate(ts) {
        const d = new Date(Number(ts) || Date.now());
        return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }
    function wxFullDate(ts) {
        const d = new Date(Number(ts) || Date.now());
        return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    }
    function wxHm(ts) {
        const d = new Date(Number(ts) || Date.now());
        return p2(d.getHours()) + ':' + p2(d.getMinutes());
    }
    function wxClock(sec) {
        const n = Math.max(0, Math.round(Number(sec) || 0));
        return p2(Math.floor(n / 60)) + ':' + p2(n % 60);
    }

    function wxStripText(raw) {
        let s = String(raw == null ? '' : raw).trim();
        if (/^\[(?:.*?)的语音[：:][\s\S]*?\]$/.test(s)) return '[语音]';
        s = s.replace(/^\[[^\[\]]*?的消息[：:]([\s\S]*?)\]$/, '$1');
        s = s.replace(/^\[[^\[\]]*?(?:发来的照片\/视频|发送的表情包|表情包)[：:][\s\S]*?\]$/, '[图片]');
        if (/^data:image\//i.test(s)) return '[图片]';
        if (/^data:audio\//i.test(s)) return '[语音]';
        return s.replace(/\s+/g, ' ').trim();
    }

    function wxPreviewOf(m) {
        const lines = Array.isArray(m.lines) ? m.lines : [];
        const out = [];
        lines.forEach(l => {
            const t = Array.isArray(l) ? l[1] : (l && l.text);
            const c = wxStripText(t);
            if (c) out.push(c);
        });
        return out.join('\n');
    }

    function wxVoiceInfo(m) {
        if (kindOf(m) !== 'chat') return null;
        const lines = Array.isArray(m.lines) ? m.lines : [];
        if (lines.length !== 1) return null;
        const inf = wxLineInfos(m)[0];
        if (!inf || inf.type !== 'voice') return null;
        return { dur: inf.dur, aud: inf.aud, text: inf.raw, transcript: inf.transcript, w: inf.w, senderName: inf.senderName, ts: inf.ts };
    }

    function wxCardHtml(m) {
        const k = kindOf(m);
        const char = wxCharLabel(m);
        const date = wxTime(m.timestamp);
        const voice = wxVoiceInfo(m);
        if (voice) {
            return `<div class="c-ks-card c-ks-voice" data-id="${esc(m.id)}" role="button">
                <div class="c-ks-voice-dur">${String(voice.dur).padStart(2, '0')}&quot;</div>
                <div class="c-ks-voice-tile" aria-hidden="true">${WX_VOICE_SVG}</div>
                <div class="c-ks-meta"><span class="c-ks-who">${esc(char)}</span><span class="c-ks-time">${esc(date)}</span></div>
            </div>`;
        }
        // 多选收藏的多条聊天消息 → 仿微信「A和B的聊天记录」卡片：标题 + 前两条预览 + 角色备注/日期
        const infos = (k === 'chat') ? wxLineInfos(m) : [];
        if (infos.length > 1) {
            const prev = infos.slice(0, 2).map(inf => {
                const nm = wxSenderShort(m, inf);
                return `<div class="c-ks-rec-prev-line">${esc(nm)}：${esc(wxLineSummary(inf))}</div>`;
            }).join('');
            return `<div class="c-ks-card c-ks-reccard" data-id="${esc(m.id)}" role="button">
                <div class="c-ks-rec-title">${esc(wxRecordTitle(m))}</div>
                <div class="c-ks-rec-prev">${prev}</div>
                <div class="c-ks-meta"><span class="c-ks-who">${esc(char)}</span><span class="c-ks-time">${esc(wxRecordDate(m.timestamp))}</span></div>
            </div>`;
        }
        let main = '', sub = '';
        if (k === 'phone' || k === 'status') {
            main = String(m.t || (k === 'status' ? '状态栏' : '收藏'));
            sub = k === 'phone' ? wxPreviewOf(m) : '';
        } else {
            main = wxPreviewOf(m) || String(m.t || '');
        }
        return `<div class="c-ks-card" data-id="${esc(m.id)}" role="button">
            <div class="c-ks-title ${sub ? 'c-ks-title-1' : 'c-ks-clamp2'}">${esc(main)}</div>
            ${sub ? `<div class="c-ks-sub c-ks-clamp2">${esc(sub)}</div>` : ''}
            <div class="c-ks-meta"><span class="c-ks-who">${esc(char)}</span><span class="c-ks-time">${esc(date)}</span></div>
        </div>`;
    }

    function wxHit(m, kw) {
        if (!kw) return true;
        const infos = wxLineInfos(m);
        const text = [
            m.t, m.charName, wxCharLabel(m), wxRecordTitle(m),
            ...infos.map(inf => [wxSenderShort(m, inf), inf.text, inf.transcript, inf.quote ? inf.quote.content : ''].join(' ')),
            ...(Array.isArray(m.lines) ? m.lines.map(l => Array.isArray(l) ? l[1] : (l && l.text)) : []),
            m.pre && m.pre.you, m.pre && m.pre.ta,
            ...((m.notes || []).map(n => n.t))
        ].join(' ').toLowerCase();
        return text.indexOf(kw) >= 0;
    }

    // ══════════════ 微信模式专用：收藏详情（语音详情 / 聊天记录 / 单条文字） ══════════════
    const WX_VOICE_DETAIL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11.86 7.45 10.7v2.32Z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.55"><path d="M10.6 8.01a6.51 6.51 0 0 1 0 7.7"/><path d="M14.51 4.19a11.95 11.95 0 0 1 0 15.35"/></g></svg>';
    const WX_DET_DOTS = '<i></i><b></b><i></i>';
    let wxDetAudio = null;

    function wxDetToast(text) {
        if (typeof window.__cWxToast === 'function') window.__cWxToast(text);
        else if (typeof showToast === 'function') showToast(text);
    }

    function wxStopAud() {
        if (wxDetAudio) {
            try { wxDetAudio.pause(); } catch (e) { /* ignore */ }
            wxDetAudio = null;
        }
        const det = document.getElementById('c-ks-detail');
        if (det) det.querySelectorAll('.playing').forEach(el => el.classList.remove('playing'));
    }

    function wxPlayVoice(aud, el) {
        if (!aud) { wxDetToast('这条语音没有保存原声'); return; }
        const wasPlaying = !!(el && el.classList.contains('playing') && wxDetAudio);
        wxStopAud();
        if (wasPlaying) return;
        const au = new Audio(aud);
        wxDetAudio = au;
        if (el) el.classList.add('playing');
        au.onended = au.onerror = () => {
            if (el) el.classList.remove('playing');
            if (wxDetAudio === au) wxDetAudio = null;
        };
        try {
            const p = au.play();
            if (p && p.catch) p.catch(() => {
                if (el) el.classList.remove('playing');
                if (wxDetAudio === au) wxDetAudio = null;
                wxDetToast('语音播放失败');
            });
        } catch (e) {
            if (el) el.classList.remove('playing');
            if (wxDetAudio === au) wxDetAudio = null;
        }
    }

    function ensureWxDetail() {
        const screen = document.getElementById('keepsake-screen');
        if (!screen) return null;
        let det = document.getElementById('c-ks-detail');
        if (det) return det;
        det = document.createElement('div');
        det.id = 'c-ks-detail';
        det.className = 'c-ks-detail';
        det.innerHTML = `
            <div class="c-ks-det-hd">
                <button type="button" class="c-ks-det-back" id="c-ks-det-back" aria-label="返回"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4.5 7.5 12 15 19.5"/></svg></button>
                <div class="c-ks-det-hw"><div class="c-ks-det-title" id="c-ks-det-title"></div><div class="c-ks-det-sub" id="c-ks-det-sub"></div></div>
                <button type="button" class="c-ks-det-more" aria-label="更多"><svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></g></svg></button>
            </div>
            <div class="c-ks-det-scroll" id="c-ks-det-scroll"></div>`;
        screen.appendChild(det);
        const bk = det.querySelector('#c-ks-det-back');
        if (bk) bk.onclick = e => { e.preventDefault(); e.stopPropagation(); closeWxDetail(); };
        return det;
    }

    function closeWxDetail() {
        wxStopAud();
        const det = document.getElementById('c-ks-detail');
        if (det) det.classList.remove('on', 'is-record', 'is-voice', 'is-text');
    }

    function wxRenderVoiceDetail(m, det) {
        const info = wxVoiceInfo(m) || {};
        const inf = wxLineInfos(m)[0] || { w: 'ta' };
        const sender = wxSenderShort(m, { w: info.w || inf.w, senderName: info.senderName || inf.senderName });
        const when = wxFullDate(info.ts || m.timestamp);
        const scroll = det.querySelector('#c-ks-det-scroll');
        det.querySelector('#c-ks-det-title').textContent = '详情';
        det.querySelector('#c-ks-det-sub').textContent = '';
        scroll.innerHTML = `
            <div class="c-ks-det-src"><i></i><span>来自 ${esc(sender)} ${esc(when)}</span><i></i></div>
            <div class="c-ks-voice-big" id="c-ks-voice-big" role="button" tabindex="0">
                <span class="c-ks-voice-big-ic">${WX_VOICE_DETAIL_SVG}</span>
                <span class="c-ks-voice-big-time">${esc(wxClock(info.dur || 1))}</span>
            </div>
            <div class="c-ks-det-dots">${WX_DET_DOTS}</div>`;
        const big = scroll.querySelector('#c-ks-voice-big');
        if (big) big.onclick = () => wxPlayVoice(info.aud || '', big);
    }

    function wxRenderTextDetail(m, det) {
        const inf = wxLineInfos(m)[0] || { w: 'ta', type: 'text', text: '' };
        const sender = wxSenderShort(m, inf);
        const when = wxFullDate(inf.ts || m.timestamp);
        const scroll = det.querySelector('#c-ks-det-scroll');
        det.querySelector('#c-ks-det-title').textContent = '详情';
        det.querySelector('#c-ks-det-sub').textContent = '';
        let body = '';
        if (inf.type === 'image' && inf.imgs.length) {
            body = `<div class="c-ks-det-imgs">${inf.imgs.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>`;
        } else {
            body = `<div class="c-ks-det-text">${esc(inf.text || wxLineSummary(inf))}</div>`;
        }
        if (inf.quote) body += `<div class="c-ks-rec-quote">${esc((inf.quote.name ? inf.quote.name + '：' : '') + inf.quote.content)}</div>`;
        scroll.innerHTML = `
            <div class="c-ks-det-src"><i></i><span>来自 ${esc(sender)} ${esc(when)}</span><i></i></div>
            <div class="c-ks-det-card">${body}</div>
            <div class="c-ks-det-dots">${WX_DET_DOTS}</div>`;
    }

    function wxRenderRecordDetail(m, det) {
        const infos = wxLineInfos(m);
        const ri = wxRoleInfo(m);
        const firstTs = infos.map(x => x.ts).filter(Boolean).sort((a, b) => a - b)[0] || m.timestamp;
        const distinct = new Set(infos.map(x => x.senderKey)).size;
        const scroll = det.querySelector('#c-ks-det-scroll');
        det.querySelector('#c-ks-det-title').textContent = wxRecordDetailTitle(m);
        det.querySelector('#c-ks-det-sub').textContent = wxRecordDate(firstTs);
        let lastDay = '';
        let html = '';
        infos.forEach((inf, i) => {
            const ts = inf.ts || m.timestamp;
            const dayKey = wxFullDate(ts);
            if (lastDay && dayKey !== lastDay) html += `<div class="c-ks-rec-day">${esc(wxRecordDate(ts))}</div>`;
            lastDay = dayKey;
            const prev = infos[i - 1];
            const newRun = i === 0 || inf.senderKey !== prev.senderKey;
            const showAvatar = newRun;
            const showName = distinct === 1 ? true : newRun;
            const avatar = inf.senderAvatar || (inf.w === 'you' ? ri.myAvatar : ri.roleAvatar);
            const who = wxSenderShort(m, inf);
            const avatarHtml = showAvatar
                ? (avatar ? `<img src="${esc(avatar)}" alt="">` : `<span class="c-ks-rec-avtx">${esc(String(who || 'T').slice(0, 1))}</span>`)
                : '';
            const nameHtml = showName ? `<span class="c-ks-rec-name">${esc(wxSenderLabel(m, inf))}</span>` : '<span class="c-ks-rec-name"></span>';
            let content = '';
            if (inf.type === 'voice') {
                content = `<div class="c-ks-rec-voice" role="button" data-idx="${i}"><span class="c-ks-rec-vic">${WX_VOICE_DETAIL_SVG}</span><span class="c-ks-rec-vdur">${Math.max(1, Math.round(inf.dur))}&quot;</span></div>`;
            } else if (inf.type === 'image' && inf.imgs.length) {
                content = `<div class="c-ks-rec-imgs">${inf.imgs.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>`;
            } else {
                content = `<div class="c-ks-rec-text">${esc(inf.text || wxLineSummary(inf))}</div>`;
            }
            if (inf.quote) {
                content += `<div class="c-ks-rec-quote">${esc((inf.quote.name ? inf.quote.name + '：' : '') + inf.quote.content)}</div>`;
            }
            html += `<div class="c-ks-rec-row" data-idx="${i}">
                <div class="c-ks-rec-av">${avatarHtml}</div>
                <div class="c-ks-rec-body">
                    <div class="c-ks-rec-head">${nameHtml}<span class="c-ks-rec-time">${esc(wxHm(ts))}</span></div>
                    ${content}
                </div>
            </div>`;
        });
        scroll.innerHTML = `<div class="c-ks-rec-list">${html}</div><div class="c-ks-det-dots">${WX_DET_DOTS}</div>`;
        scroll.querySelectorAll('.c-ks-rec-voice').forEach(el => {
            const inf = infos[Number(el.dataset.idx)];
            el.onclick = e => { e.stopPropagation(); wxPlayVoice(inf ? inf.aud : '', el); };
        });
        scroll.querySelectorAll('.c-ks-rec-imgs img').forEach(img => {
            img.onclick = e => {
                const src = img.getAttribute('src') || '';
                if (src && typeof openZoom === 'function') openZoom(src);
            };
        });
    }

    function openWxDetail(m) {
        if (!m) return;
        const det = ensureWxDetail();
        if (!det) return;
        wxStopAud();
        det.classList.remove('is-record', 'is-voice', 'is-text');
        const scroll = det.querySelector('#c-ks-det-scroll');
        if (scroll) scroll.scrollTop = 0;
        if (wxVoiceInfo(m)) {
            det.classList.add('is-voice');
            wxRenderVoiceDetail(m, det);
        } else if (kindOf(m) === 'chat' && wxLineInfos(m).length > 1) {
            det.classList.add('is-record');
            wxRenderRecordDetail(m, det);
        } else {
            det.classList.add('is-text');
            wxRenderTextDetail(m, det);
        }
        det.classList.add('on');
    }

    function openWxCard(m) {
        if (!m) return;
        const k = kindOf(m);
        if (k === 'status') { openStatusViewer(m); return; }
        if (k === 'phone') { openMem(m); return; }
        openWxDetail(m);
    }

    function ensureWxPage() {
        const screen = document.getElementById('keepsake-screen');
        if (!screen) return null;
        let pg = document.getElementById('c-ks-page');
        if (pg) return pg;
        pg = document.createElement('div');
        pg.id = 'c-ks-page';
        pg.className = 'c-ks-page';
        pg.innerHTML = `
            <div class="c-ks-hd">
                <button type="button" class="c-ks-back" id="c-ks-back" aria-label="返回"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4.5 7.5 12 15 19.5"/></svg></button>
                <div class="c-ks-titlebar">收藏</div>
                <button type="button" class="c-ks-plus" id="c-ks-plus" aria-label="更多"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.4v9.2M7.4 12h9.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
            </div>
            <div class="c-ks-scroll">
                <div class="c-ks-search">
                    <div class="c-ks-srch-ph"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.6"/><path d="M20 20l-4.1-4.1"/></svg><span>搜索</span></div>
                    <input id="c-ks-search" type="text" autocomplete="off" spellcheck="false" aria-label="搜索收藏">
                </div>
                <div class="c-ks-tabs" id="c-ks-tabs"></div>
                <div class="c-ks-list" id="c-ks-list"></div>
            </div>`;
        screen.appendChild(pg);
        const back = pg.querySelector('#c-ks-back');
        if (back) back.onclick = e => {
            e.preventDefault();
            e.stopPropagation();
            // 微信模式：只收起收藏页，让 C 模式的借用监听把界面还回「我」页；
            // 不走 B 模式的 switchScreen('more-screen')，避免底下的旧更多页重绘/弹旧引导。
            if (document.body.classList.contains('c-mode')) {
                screen.classList.remove('active');
                screen.classList.remove('ks-opened');
            } else if (typeof switchScreen === 'function') switchScreen('more-screen');
            else screen.classList.remove('active');
        };
        const si = pg.querySelector('#c-ks-search');
        const ph = pg.querySelector('.c-ks-srch-ph');
        if (si) {
            si.addEventListener('input', () => {
                S.wxQ = si.value || '';
                if (ph) ph.style.display = si.value ? 'none' : '';
                renderWxList();
            });
            si.addEventListener('focus', () => { if (ph) ph.style.display = 'none'; });
            si.addEventListener('blur', () => { if (ph && !si.value) ph.style.display = ''; });
        }
        const tb = pg.querySelector('#c-ks-tabs');
        if (tb) tb.onclick = e => {
            const chip = e.target.closest('.c-ks-tab');
            if (!chip) return;
            S.KIND = chip.dataset.kind || 'all';
            renderWxList();
        };
        const ls = pg.querySelector('#c-ks-list');
        if (ls) ls.onclick = e => {
            const card = e.target.closest('.c-ks-card');
            if (!card) return;
            const m = K.items.find(x => String(x.id) === String(card.dataset.id));
            if (m) openWxCard(m);
        };
        return pg;
    }

    function renderWxList() {
        const screen = document.getElementById('keepsake-screen');
        if (!screen || !screen.classList.contains('c-wx')) return;
        const pg = ensureWxPage();
        if (!pg) return;
        const tb = pg.querySelector('#c-ks-tabs');
        const ls = pg.querySelector('#c-ks-list');
        const kind = WX_TABS.some(t => t.id === S.KIND) ? S.KIND : 'all';
        if (S.KIND !== kind) S.KIND = kind;
        if (tb) {
            tb.innerHTML = WX_TABS.map(t => `<button type="button" class="c-ks-tab${kind === t.id ? ' on' : ''}" data-kind="${t.id}">${esc(t.label)}</button>`).join('');
        }
        const kw = String(S.wxQ || '').trim().toLowerCase();
        const L = K.items
            .filter(m => (kind === 'all' || kindOf(m) === kind) && wxHit(m, kw))
            .slice()
            .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
        if (ls) {
            ls.innerHTML = L.length
                ? L.map(wxCardHtml).join('')
                : '<div class="c-ks-empty">' + (kw ? '没有找到相关收藏' : '暂无收藏') + '</div>';
        }
    }

    function openWxKeepsake() {
        S.screen = document.getElementById('keepsake-screen');
        S.CHAR = null;
        S.KIND = 'all';
        S.wxQ = '';
        hideSearch();
        if (!S.screen) return;
        const sb = document.getElementById('ks-back');
        if (sb) sb.onclick = closeSheet;
        const gap = document.getElementById('ks-gapTop');
        if (gap) gap.onclick = closeSheet;
        S.screen.classList.add('c-wx');
        S.screen.classList.remove('in-char');
        closeWxDetail();
        const capp = document.getElementById('c-app');
        S.screen.classList.toggle('c-ks-night', !!(capp && capp.dataset.cTheme === 'night'));
        const pg = ensureWxPage();
        if (pg) {
            const si = pg.querySelector('#c-ks-search');
            const ph = pg.querySelector('.c-ks-srch-ph');
            if (si) si.value = '';
            if (ph) ph.style.display = '';
        }
        renderWxList();
    }

    // ══════════════ 对外入口：打开收藏库 ══════════════
    K.open = function () {
        if (document.body.classList.contains('c-mode')) {
            openWxKeepsake();
            return;
        }
        S.screen = document.getElementById('keepsake-screen');
        if (S.screen) {
            S.screen.classList.remove('c-wx');
            S.screen.classList.remove('c-ks-night');
        }
        S.CHAR = null;
        S.KIND = 'chat';
        if (S.screen) S.screen.classList.remove('in-char');
        bindCharMenu();
        bindSearch();
        const ex = document.getElementById('ks-exit');
        if (ex) {
            ex.onclick = e => {
                const sc = document.getElementById('keepsake-screen');
                if (sc && sc.classList.contains('in-char')) {
                    e.preventDefault(); e.stopPropagation();
                    backToGrid();
                    return;
                }
                S.CHAR = null; S.KIND = 'chat';
            };
        }
        const sb = document.getElementById('ks-back');
        if (sb) sb.onclick = closeSheet;
        const gap = document.getElementById('ks-gapTop');
        if (gap) gap.onclick = closeSheet;
        hideSearch();
        renderCharBtn();
        renderGrid();
    };

    // ══════════════ 设置：每个角色的收藏封面 ══════════════
    // 封面页不在收藏库里，浮层 toast 有时看不见，所以页内再留一条提示
    function coverMsg(text, tone) {
        const body = document.getElementById('ks-cover-body');
        if (!body) return;
        let el = document.getElementById('kvc-msg');
        if (!el) {
            el = document.createElement('div');
            el.id = 'kvc-msg';
            el.className = 'kvc-msg';
            body.insertBefore(el, body.firstChild);
        }
        el.textContent = text || '';
        el.classList.toggle('bad', tone === 'bad');
        el.classList.toggle('on', !!text);
        clearTimeout(coverMsg._t);
        if (text) coverMsg._t = setTimeout(() => el.classList.remove('on'), 2600);
    }

    function notify(text) {
        coverMsg(text, 'good');
        try {
            if (typeof window.showToast === 'function') window.showToast(text);
            else if (typeof showToast === 'function') showToast(text);
        } catch (e) { /* 全局 toast 不可用时只留页内提示 */ }
    }

    // 换完封面：封面列表、收藏库封面墙、单角色列表一起重画，避免「换了但收藏库还是旧图」
    function refreshAfterCover() {
        K.openCovers();
        if (document.getElementById('ks-grid')) renderGrid();
        if (S.CHAR) { renderCharBtn(); renderList(); }
        renderCharMenu();
    }

    // 压成一张不超过 maxSide 的封面（保留原比例，网格里本来按方形裁）
    function coverFromImage(img, maxSide) {
        const c = document.createElement('canvas');
        const s = Math.min(1, maxSide / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * s));
        c.height = Math.max(1, Math.round(img.height * s));
        const g = c.getContext('2d');
        // 透明底 PNG 先铺白底，避免转 JPEG 后透明区域变黑框
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', .84);
    }

    K.openCovers = function () {
        const body = document.getElementById('ks-cover-body');
        if (!body) return;

        const applyCover = (id, file) => {
            coverMsg('正在处理这张图…', 'good');
            const finishWithFile = (sourceUrl, revoke) => {
                const img = new Image();
                img.onload = () => {
                    if (revoke) { try { revoke(); } catch (e) {} }
                    const ch = (db.characters || []).find(x => x.id === id) || (db.groups || []).find(x => x.id === id);
                    if (!ch) { coverMsg('找不到这个角色，刷新一下再试', 'bad'); return; }
                    let url = '';
                    try { url = coverFromImage(img, 640); } catch (e) { url = ''; }
                    if (!url) { try { url = coverFromImage(img, 420); } catch (e) { url = ''; } }
                    if (!url) { try { url = coverFromImage(img, 320); } catch (e) { url = ''; } }
                    if (!url) { coverMsg('这张图处理失败，换一张 JPG / PNG 试试', 'bad'); return; }
                    ch.ksCover = url;
                    // 先把页面刷新出来，再后台落盘：避免保存较慢时看起来“点了没变化”
                    refreshAfterCover();
                    notify('封面已换好');
                    try {
                        const r = typeof saveData === 'function' ? saveData() : null;
                        if (r && typeof r.then === 'function') r.catch(() => {});
                    } catch (e) { /* 页面已立即更新，落盘失败交给下次保存 */ }
                };
                img.onerror = () => {
                    if (revoke) { try { revoke(); } catch (e) {} }
                    coverMsg('这张图读不出来（HEIC 或文件损坏？），换一张 JPG / PNG 试试', 'bad');
                };
                img.src = sourceUrl;
            };
            if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
                let objectUrl = '';
                try { objectUrl = URL.createObjectURL(file); } catch (e) { objectUrl = ''; }
                if (objectUrl) {
                    finishWithFile(objectUrl, () => URL.revokeObjectURL(objectUrl));
                    return;
                }
            }
            const fr = new FileReader();
            fr.onload = () => finishWithFile(fr.result, null);
            fr.onerror = () => coverMsg('这张图读不出来，换一张试试', 'bad');
            fr.readAsDataURL(file);
        };

        // 文件选择器挂到 body 上并复用同一个 input：iOS WebView 里临时脱离 DOM 的 input 有时不触发 change
        let pickInput = document.getElementById('ks-cover-file-input');
        if (pickInput) pickInput.remove();
        pickInput = document.createElement('input');
        pickInput.id = 'ks-cover-file-input';
        pickInput.type = 'file';
        pickInput.accept = 'image/*';
        pickInput.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
        document.body.appendChild(pickInput);
        pickInput.addEventListener('change', () => {
            const f = pickInput.files && pickInput.files[0];
            const id = pickInput.dataset.pickId || '';
            try { pickInput.value = ''; } catch (e) {}
            pickInput.dataset.pickId = '';
            if (f && id) applyCover(id, f);
        });
        pickInput.addEventListener('cancel', () => {
            try { pickInput.value = ''; } catch (e) {}
            pickInput.dataset.pickId = '';
        });

        const pick = id => {
            pickInput.dataset.pickId = id || '';
            try { pickInput.value = ''; } catch (e) {}
            pickInput.click();
        };

        const rows = charEntries().map(e => `
            <div class="kvc-row">
                <div class="kvc-thumb-slot">
                    <div class="kvc-thumb${e.custom ? ' is-custom' : ''}">${coverOf(e)}</div>
                </div>
                <div class="kvc-main">
                    <div class="kvc-name">${esc(e.name)}</div>
                    <div class="kvc-sub ks-mono">${e.n} 颗收藏${e.kind === 'group' ? ' · 群聊' : ''}</div>
                </div>
                <button class="kvc-btn" data-pick="${esc(e.id)}" type="button">换图</button>
                ${e.cover ? `<button class="kvc-btn ghost" data-clear="${esc(e.id)}" type="button">清除</button>` : ''}
            </div>`).join('');
        body.innerHTML = `<div class="kvc-wrap">
            ${rows}
        </div>`;
        body.onclick = ev => {
            const p = ev.target.closest('[data-pick]');
            const c = ev.target.closest('[data-clear]');
            if (p) { pick(p.dataset.pick); return; }
            if (c) {
                const ch = (db.characters || []).find(x => x.id === c.dataset.clear) || (db.groups || []).find(x => x.id === c.dataset.clear);
                if (ch) {
                    delete ch.ksCover;
                    refreshAfterCover();
                    notify('已回到头像');
                    try {
                        const r = typeof saveData === 'function' ? saveData() : null;
                        if (r && typeof r.then === 'function') r.catch(() => {});
                    } catch (e) { /* 页面已立即更新 */ }
                }
            }
        };
    };
})();
