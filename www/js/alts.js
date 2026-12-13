/* 小号与分身系统
 * 小号 = 挂在 db.characters 里的特殊角色（带 altOf 字段），聊天/拉黑/列表全部复用现有链路。
 * altSide: 'mine'  = 我用假身份去找 TA（列表显示本尊名字 + 「分身」标记，对面不知道我是谁）
 *          'theirs' = TA 开小号来接近我（列表显示假名，我要猜 TA 是谁）
 */
(function () {
    const FAKE_NAMES = ['晚风', '阿澈', '小满', '南屿', '拾一', '茶茶', '青山', '白鹭', '旧巷', '栀栀', '苏苏', '临川'];
    const TELLS = ['句尾总爱加「啧」', '从不提自己的工作', '一聊到感情就岔开话题', '打字总带省略号', '自称刚搬到这座城市', '头像从不出镜'];

    function ownerOf(alt) {
        if (!alt || !alt.altOf) return null;
        return (db.characters || []).find(c => c.id === alt.altOf) || null;
    }
    function isAltChar(c) { return !!(c && c.altOf); }
    function realChars() { return (db.characters || []).filter(c => !c.altOf); }
    function altCharsOf(ownerId) { return (db.characters || []).filter(c => c.altOf === ownerId); }
    function displayNameOf(c) { return (c && (c.remarkName || c.name)) || '未命名'; }

    function pickFakeName() {
        const used = new Set((db.characters || []).filter(c => c.altSide === 'theirs').map(c => c.name));
        const free = FAKE_NAMES.filter(n => !used.has(n));
        const pool = free.length ? free : FAKE_NAMES;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    /* 创建小号会话。opts: { side, myName(我找TA时的假身份), fakeName(TA的假身份), fakeAvatar, personaAppend, hint, tell } */
    function createAltSession(ownerId, opts = {}) {
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (!owner) return null;
        const side = opts.side === 'theirs' ? 'theirs' : 'mine';
        const now = Date.now();
        const ownerName = owner.remarkName || owner.name || owner.realName || '未命名';
        const fake = opts.fakeName || pickFakeName();
        const alt = {
            id: 'alt_' + now + '_' + Math.floor(Math.random() * 1000),
            altOf: owner.id,
            altSide: side,
            altCreatedAt: now,
            name: side === 'theirs' ? fake : ownerName,
            realName: side === 'theirs' ? fake : (owner.realName || ownerName),
            avatar: opts.fakeAvatar || '',
            persona: owner.persona || '',
            status: owner.status || '',
            history: [],
            isPinned: false,
            unreadCount: 0,
            myName: side === 'mine' ? (opts.myName || '新朋友') : (owner.myName || ''),
            myPersona: side === 'mine' ? (opts.myPersona || '') : (owner.myPersona || ''),
            altPersonaAppend: opts.personaAppend || '',
            altPersonaHint: opts.hint || '',
            altTellSign: opts.tell || TELLS[Math.floor(Math.random() * TELLS.length)],
            altReason: opts.reason || (side === 'theirs' ? 'blocked' : 'curious'),
            altExposed: false,
            altStickerEnabled: false
        };
        if (side === 'theirs' && alt.altPersonaAppend) {
            alt.persona = (alt.persona ? alt.persona + '\n' : '') + '[小号设定]' + alt.altPersonaAppend;
        }
        db.characters.push(alt);
        return alt;
    }

    /* TA 开小号来加我：落一条自我介绍，让会话不是空壳 */
    function giveAltIntro(alt) {
        if (!alt || !alt.history) alt.history = [];
        if (alt.history.length) return;
        const opener = alt.altPersonaHint
            ? `你好，我是${alt.name}。${alt.altPersonaHint}。可以认识一下吗？`
            : `你好，我是${alt.name}。好像在哪见过你，可以认识一下吗？`;
        alt.history.push({
            id: 'msg_' + Date.now(),
            role: 'assistant',
            content: opener,
            parts: [{ type: 'text', text: opener }],
            timestamp: Date.now()
        });
        alt.unreadCount = (Number(alt.unreadCount) || 0) + 1;
    }

    /* 被拉黑后 TA 自动开小号：拉黑满 30 分钟后每次刷新列表有概率触发，同一本尊最多 3 个小号 */
    function maybeAutoSpawn() {
        let spawned = false;
        for (const char of realChars()) {
            if (!char.blockedByMe || !char.altAutoAt) continue;
            if (Date.now() - char.altAutoAt < 30 * 60 * 1000) continue;
            if (altCharsOf(char.id).filter(c => c.altSide === 'theirs').length >= 3) continue;
            if (Math.random() > 0.6) continue;
            const alt = createAltSession(char.id, { side: 'theirs', reason: 'blocked' });
            if (alt) {
                giveAltIntro(alt);
                spawned = true;
            }
            char.altAutoAt = Date.now(); // 重置，下一轮再等 30 分钟
        }
        if (spawned) {
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
            if (typeof showToast === 'function') showToast('有人想认识你');
        }
        return spawned;
    }

    /* 识破：当面戳穿。返回是否成功标记 */
    function exposeAlt(altId, suspectCharId) {
        const alt = (db.characters || []).find(c => c.id === altId);
        if (!alt || alt.altSide !== 'theirs' || alt.altExposed) return false;
        const suspect = (db.characters || []).find(c => c.id === suspectCharId);
        if (!suspect) return false;
        alt.altExposed = true;
        alt.altExposedAt = Date.now();
        alt.altExposedDays = Math.max(0, Math.floor((Date.now() - (alt.altCreatedAt || Date.now())) / 86400000));
        alt.altGuessedId = suspect.id;
        return true;
    }

    /* ===== 界面部分 ===== */
    function ensureModal() {
        let m = document.getElementById('alt-pick-modal');
        if (m) return m;
        m = document.createElement('div');
        m.id = 'alt-pick-modal';
        m.className = 'modal-overlay';
        m.innerHTML = `
            <div class="modal-window">
                <h3 id="alt-pick-title">选择角色</h3>
                <div id="alt-pick-list" class="mp-select-list"></div>
                <div style="display:flex;gap:10px;margin-top:15px;">
                    <button class="btn btn-neutral" id="alt-pick-cancel" style="flex:1;">取消</button>
                </div>
            </div>`;
        document.body.appendChild(m);
        m.querySelector('#alt-pick-cancel').addEventListener('click', () => m.classList.remove('visible'));
        m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('visible'); });
        return m;
    }

    function pushUserMessage(chatId, text) {
        const c = (db.characters || []).find(x => x.id === chatId);
        if (!c) return;
        const myName = c.myName || '我';
        const content = `[${myName}的消息：${text}]`;
        const msg = { id: 'msg_' + Date.now(), role: 'user', content, parts: [{ type: 'text', text: content }], timestamp: Date.now() };
        c.history.push(msg);
        if (typeof currentChatId !== 'undefined' && currentChatId === chatId && typeof addMessageBubble === 'function') {
            addMessageBubble(msg, chatId, 'private');
        }
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') renderChatList();
    }

    /* 创建小号：选角色 → 我去找TA / 让TA来找我 */
    function openCreateModal(preselectId) {
        const m = ensureModal();
        m.querySelector('#alt-pick-title').textContent = '给谁开小号？';
        const list = m.querySelector('#alt-pick-list');
        list.innerHTML = '';
        for (const c of realChars()) {
            const row = document.createElement('div');
            row.className = 'mp-select-item alt-pick-row';
            row.innerHTML = `
                <img src="${c.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg'}" class="chat-avatar" alt="">
                <span class="alt-pick-name">${displayNameOf(c)}</span>
                <span class="alt-pick-actions">
                    <button type="button" class="btn btn-small btn-primary" data-side="mine">我去找好友</button>
                    <button type="button" class="btn btn-small" data-side="theirs">让好友来找我</button>
                </span>`;
            row.querySelectorAll('button[data-side]').forEach(btn => {
                btn.addEventListener('click', () => {
                    m.classList.remove('visible');
                    const side = btn.dataset.side;
                    if (side === 'mine') {
                        const fake = prompt('给这个小号起个网名', '新朋友');
                        if (fake === null) return;
                        const alt = createAltSession(c.id, { side: 'mine', myName: fake.trim() || '新朋友' });
                        finalizeCreate(alt);
                    } else {
                        const alt = createAltSession(c.id, { side: 'theirs', reason: 'curious' });
                        giveAltIntro(alt);
                        finalizeCreate(alt, true);
                    }
                });
            });
            list.appendChild(row);
            if (preselectId && c.id === preselectId) row.scrollIntoView();
        }
        m.classList.add('visible');
    }

    function openAltRoom(altId) {
        if (typeof currentChatId !== 'undefined' && typeof currentChatType !== 'undefined') {
            currentChatId = altId;
            currentChatType = 'private';
        }
        if (typeof switchScreen === 'function') switchScreen('chat-room-screen');
        if (typeof openChatRoom === 'function') openChatRoom(altId, 'private');
    }

    function finalizeCreate(alt, notify) {
        if (!alt) return;
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') renderChatList();
        window.MieAltsProfileRefresh && window.MieAltsProfileRefresh();
        if (notify && typeof showToast === 'function') showToast(`「${alt.name}」想认识你`);
    }

    /* 被拉黑横幅的快捷入口：直接以新身份开一条会话 */
    function quickMineFromBanner(ownerId) {
        const fake = prompt('给这个小号起个网名', '新朋友');
        if (fake === null) return;
        const alt = createAltSession(ownerId, { side: 'mine', myName: fake.trim() || '新朋友' });
        finalizeCreate(alt);
        if (alt) openAltRoom(alt.id);
    }

    /* 识破：选一个角色当面问 */
    function openSuspectModal(altId) {
        const m = ensureModal();
        m.querySelector('#alt-pick-title').textContent = '我怀疑你是……';
        const list = m.querySelector('#alt-pick-list');
        list.innerHTML = '';
        for (const c of realChars()) {
            const row = document.createElement('div');
            row.className = 'mp-select-item alt-pick-row';
            row.innerHTML = `
                <img src="${c.avatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg'}" class="chat-avatar" alt="">
                <span class="alt-pick-name">${displayNameOf(c)}</span>
                <span class="alt-pick-actions"><button type="button" class="btn btn-small btn-primary">当面问</button></span>`;
            row.querySelector('button').addEventListener('click', async () => {
                m.classList.remove('visible');
                if (!exposeAlt(altId, c.id)) return;
                const alt = (db.characters || []).find(x => x.id === altId);
                const q = `你是不是「${displayNameOf(c)}」？`;
                pushUserMessage(altId, q);
                if (typeof getAiReply === 'function') { try { await getAiReply(altId, 'private', false); } catch (e) { } }
                if (typeof showToast === 'function') showToast(alt && alt.altGuessedId === c.id ? '你猜对了' : '你猜错了');
                window.MieAltsProfileRefresh && window.MieAltsProfileRefresh();
            });
            list.appendChild(row);
        }
        m.classList.add('visible');
    }

    window.MieAltsUI = { openCreateModal, quickMineFromBanner, openSuspectModal };

    window.MieAlts = {
        isAltChar, realChars, altCharsOf, ownerOf, displayNameOf,
        createAltSession, giveAltIntro, maybeAutoSpawn, exposeAlt, pickFakeName
    };

})();
