/* 摸（js/modules/chat_pet.js）
   功能集「摸」→ 打开「摸」全屏页。
   一对一聊天里「摸」占「红包」那一格，「红包」挪到「玩具」后面；群聊保持原样。 */
(function () {
    'use strict';

    const BTN_ID = 'chat-pet-btn';
    const TOY_ID = 'chat-toy-btn';
    const RED_ID = 'red-packet-btn';
    const STORY_ID = 'time-skip-btn';

    // 只换措辞，不加任何说明文字
    const ACTIONS = [
        '伸手摸了摸{name}的头',
        '轻轻揉了揉{name}的头发',
        '用指背碰了碰{name}的脸颊',
        '把手覆在{name}的手背上'
    ];

    let lastPick = -1;

    const PET_BTN_HTML = `
        <div class="expansion-item" id="${BTN_ID}">
            <div class="expansion-item-icon">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M10.5 2.6a1.25 1.25 0 0 1 2.5 0V9h1V4.1a1.25 1.25 0 0 1 2.5 0v7.2c0 4.4-2.7 7.6-6.5 7.6-2.7 0-4.5-1.3-5.6-3.5l-2.7-5.2a1.5 1.5 0 0 1 2.5-1.6L7 12.2V5.3a1.25 1.25 0 0 1 2.5 0v4.6h1V2.6Z"/></svg>
            </div>
            <span class="expansion-item-name">摸</span>
        </div>`;

    function currentTarget() {
        let id = (typeof currentChatId !== 'undefined' && currentChatId) ? currentChatId : null;
        let type = (typeof currentChatType !== 'undefined' && currentChatType) ? currentChatType : 'private';
        if (!id) {
            // 少数入口只切了画面、没写全局会话 id，用聊天页上的 chat-active-<id> 兜底
            const scr = document.getElementById('chat-room-screen');
            const m = scr && (scr.className || '').match(/chat-active-([^\s]+)/);
            if (m) id = m[1];
        }
        return { id: id, type: type };
    }

    function getChat() {
        try {
            if (typeof db === 'undefined' || !db) return null;
            const t = currentTarget();
            if (!t.id) return null;
            const list = t.type === 'private' ? (db.characters || []) : (db.groups || []);
            return list.find(function (c) { return c.id === t.id; }) || null;
        } catch (e) { return null; }
    }

    function nameOf(chat) {
        if (!chat) return 'TA';
        return chat.remarkName || chat.realName || chat.name || 'TA';
    }

    function pick() {
        let i = Math.floor(Math.random() * ACTIONS.length);
        if (ACTIONS.length > 1 && i === lastPick) i = (i + 1) % ACTIONS.length;
        lastPick = i;
        return ACTIONS[i];
    }

    function pet() {
        const chat = getChat();
        if (!chat) { if (typeof showToast === 'function') showToast('请先进入一个聊天'); return false; }
        if (typeof isGenerating !== 'undefined' && isGenerating) {
            if (typeof showToast === 'function') showToast('角色正在回复，稍等一下');
            return false;
        }

        const t = currentTarget();
        const text = '（' + pick().replace(/\{name\}/g, nameOf(chat)) + '）';
        const message = {
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            role: 'user',
            content: text,
            timestamp: Date.now(),
            isPet: true
        };
        if (t.type === 'group') message.senderId = 'user_me';

        if (!Array.isArray(chat.history)) chat.history = [];
        chat.history.push(message);

        if (typeof addMessageBubble === 'function') addMessageBubble(message, t.id, t.type);
        if (typeof saveData === 'function') saveData();
        if (typeof renderChatList === 'function') renderChatList();
        if (typeof showPanel === 'function') showPanel('none');
        try { if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light'); } catch (e) {}

        if (typeof getAiReply === 'function') getAiReply(t.id, t.type);
        return true;
    }

    function isGroupChat() {
        try {
            if (typeof currentChatId === 'undefined' || !currentChatId) return false;
            if (typeof db !== 'undefined' && db && Array.isArray(db.groups) && db.groups.some(function (g) { return g.id === currentChatId; })) return true;
            return (typeof currentChatType !== 'undefined' && currentChatType === 'group');
        } catch (e) { return false; }
    }

    // 一对一：摸 ↔ 红包 换位；群聊：摸回到玩具后面、红包回到剧情前面
    // 注意：分页后按钮被搬进 .function-slide，容器要用 swiper-wrapper（没有才退回 expansion-grid）
    function arrangePetSlot() {
        const host = document.querySelector('#chat-expansion-panel .function-swiper-wrapper')
            || document.querySelector('#chat-expansion-panel .expansion-grid');
        const pet = document.getElementById(BTN_ID);
        if (!host || !pet) return false;
        const rp = document.getElementById(RED_ID);
        const toy = document.getElementById(TOY_ID);
        const story = document.getElementById(STORY_ID);
        const want = isGroupChat() ? 'group' : 'private';
        if (host.dataset.petSlot === want) return false;
        if (want === 'private' && rp) {
            if (!story) return false;
            // 红包挪到最后一格，摸补进红包原来那一格（剧情前面）
            if (host.lastElementChild !== rp || rp.parentNode !== host) host.appendChild(rp);
            if (pet.nextElementSibling !== story) story.insertAdjacentElement('beforebegin', pet);
        } else if (want === 'group' && rp && toy) {
            if (pet.previousElementSibling !== toy) toy.insertAdjacentElement('afterend', pet);
            if (story && rp.nextElementSibling !== story) story.insertAdjacentElement('beforebegin', rp);
        } else {
            return false;
        }
        host.dataset.petSlot = want;
        return true;
    }

    // 每次分页前先摆好位：换会话（私聊 ↔ 群聊）时 chat.js 会调 refresh，正好搭车
    function patchRefresh() {
        if (window.__petSlotPatched) return;
        const orig = window.refreshFunctionPanelSwiper;
        if (typeof orig !== 'function') return;
        window.__petSlotPatched = true;
        window.refreshFunctionPanelSwiper = function () {
            try { arrangePetSlot(); } catch (e) {}
            return orig.apply(this, arguments);
        };
    }

    function injectPetButton() {
        // 按钮本身可能被聊天页重绘替换掉，所以点击用事件委托（见下方），这里只管把按钮放进功能栏
        if (document.getElementById(BTN_ID)) { arrangePetSlot(); return true; }
        const toy = document.getElementById(TOY_ID);
        if (toy && toy.parentNode) {
            toy.insertAdjacentHTML('afterend', PET_BTN_HTML);
        } else {
            const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
            if (!grid) return false;
            grid.insertAdjacentHTML('beforeend', PET_BTN_HTML);
        }
        arrangePetSlot();
        if (document.querySelector('#chat-expansion-panel .function-swiper-container') && window.refreshFunctionPanelSwiper) {
            window.refreshFunctionPanelSwiper();
        }
        return true;
    }

    let delegated = false;
    function bindDelegated() {
        if (delegated) return;
        delegated = true;
        document.addEventListener('click', function (e) {
            const btn = e.target && e.target.closest ? e.target.closest('#' + BTN_ID) : null;
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof showPanel === 'function') showPanel('none');
            if (window.PetStage && typeof window.PetStage.open === 'function') window.PetStage.open();
            else pet();
        }, true);
    }

    function watchPanel() {
        bindDelegated();
        patchRefresh();
        injectPetButton();
        const mo = new MutationObserver(function () {
            patchRefresh();
            if (document.getElementById(BTN_ID)) { arrangePetSlot(); return; }
            if (document.getElementById(TOY_ID) || document.querySelector('#chat-expansion-panel .expansion-grid')) {
                injectPetButton();
            }
        });
        mo.observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', watchPanel);
    } else {
        watchPanel();
    }

    window.ChatPet = { pet: pet, inject: injectPetButton };
})();
