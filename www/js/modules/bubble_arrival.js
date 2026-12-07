/* =========================================================
   气泡进场动画（整列同推）+ 上翻历史时的「下方未读」角标
   按角色开启：角色设置 → 专属 → 外观与互动设置
     bubbleArrivalMode: 'classic'（默认淡入，原有）| 'shared'（整列同推）
     unseenBelowEnabled: 是否在翻历史时统计并显示新到的条数
   思路移植自 BubbleArrival（PolyForm Noncommercial，仅参考规格，未用其代码）：
   新气泡和被它顶上去的旧行共用同一条曲线、同一个时长，间距全程不变，不会撞。
   ========================================================= */

const BA_EASE = 'cubic-bezier(0.3, 0.3, 0.4, 1)';
const BA_DUR = 320;
const BA_SLIDE_FRACTION = 0.25;   // 横向起点 = 气泡宽度的 1/4
const BA_FADE_FROM = 0.35;        // 首帧透明度
const BA_FADE_END = 0.6;          // 前 60% 进度内淡满
const UNSEEN_THRESHOLD = 300;     // 离最新超过这个距离算「在看历史」

const BubbleArrival = {
    isEnabled(chat) {
        return !!chat && chat.bubbleArrivalMode === 'shared';
    },

    reducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    },

    /* 改数据之前：量下每个可见行的屏幕纵坐标。
       getBoundingClientRect 会把正在跑的动画算进去，所以中途又来一条时，
       量到的是「眼睛现在看到的位置」，接着原时间轴走就不会跳。 */
    capture(area) {
        const box = area.getBoundingClientRect();
        const before = new Map();
        for (const el of area.children) {
            const r = el.getBoundingClientRect();
            if (r.bottom < box.top - 4 || r.top > box.bottom + 4) continue;
            before.set(el, r.top);
        }
        return before;
    },

    /* 贴着最新那条落位，且不能走平滑滚动——平滑滚动会和这里的位移动画叠成两段路 */
    pinToBottom(area) {
        const prev = area.style.scrollBehavior;
        area.style.scrollBehavior = 'auto';
        area.scrollTop = area.scrollHeight;
        area.style.scrollBehavior = prev;
    },

    /* 排好之后：所有可见行从量到的旧位置一起滑到新位置 */
    run(area, before, entering, sideOf) {
        if (this.reducedMotion()) return;

        let push = 0;
        for (const [el, was] of before) {
            const delta = was - el.getBoundingClientRect().top;
            if (Math.abs(delta) > 0.5) { push = delta; break; }
        }
        // 列表还没滚起来时旧行本来就不动，push 该是 0；只有压根没旧行可量才按新行高度估
        if (!push && !before.size && entering.length) {
            push = entering.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0) + 12;
        }

        const box = area.getBoundingClientRect();
        for (const el of area.children) {
            const was = before.get(el);
            const isNew = entering.indexOf(el) !== -1;
            if (was == null && !isNew) continue;   // 历史里的行照原样，不动
            if (el.getBoundingClientRect().bottom < box.top - 4) continue;

            const dy = was == null ? push : was - el.getBoundingClientRect().top;
            const dx = isNew ? this._slideX(el, sideOf(el)) : 0;
            if (Math.abs(dy) < 0.5 && Math.abs(dx) < 0.5) continue;

            for (const a of el.getAnimations()) {
                if (a.effect && a.effect.getKeyframes().some(k => 'transform' in k)) a.cancel();
            }
            el.animate(
                [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
                { duration: BA_DUR, easing: BA_EASE }
            );
            if (isNew) {
                el.animate(
                    [
                        { opacity: BA_FADE_FROM, offset: 0 },
                        { opacity: 1, offset: BA_FADE_END },
                        { opacity: 1, offset: 1 }
                    ],
                    { duration: BA_DUR, easing: BA_EASE }
                );
            }
        }
    },

    _slideX(el, side) {
        if (!side) return 0;
        const bubble = el.querySelector('.message-bubble');
        const width = bubble ? bubble.getBoundingClientRect().width : el.getBoundingClientRect().width * 0.6;
        return (side === 'trailing' ? 1 : -1) * width * BA_SLIDE_FRACTION;
    },

    sideOf(el) {
        if (el.classList.contains('sent')) return 'trailing';
        if (el.classList.contains('received')) return 'leading';
        return null;   // 时间分隔、系统消息：只跟着推，不斜不淡
    }
};

const UnseenBelow = {
    count: 0,
    firstEl: null,

    isEnabled(chat) {
        return !!(chat && chat.unseenBelowEnabled);
    },

    currentChat() {
        const pool = currentChatType === 'group' ? db.groups : db.characters;
        return pool && pool.find ? pool.find(c => c.id === currentChatId) : null;
    },

    distanceToLatest(area) {
        return area.scrollHeight - area.scrollTop - area.clientHeight;
    },

    isPinned(area) {
        return this.distanceToLatest(area) <= UNSEEN_THRESHOLD;
    },

    /* 进入某个聊天室时重新接线，避免留着上一个角色的计数 */
    attach(area) {
        this.area = area;
        this.reset();
        const btn = this._btn();
        if (btn && !btn.dataset.wired) {
            btn.dataset.wired = '1';
            btn.addEventListener('click', () => this.jumpToFirstUnseen());
        }
        if (area && !area.dataset.unseenWired) {
            area.dataset.unseenWired = '1';
            area.addEventListener('scroll', () => this.onScroll(), { passive: true });
        }
        this.onScroll();
    },

    onMessageAppended(el) {
        const area = this.area;
        if (!area || !this.isEnabled(this.currentChat())) return;
        if (this.isPinned(area)) return;   // 本来就贴着最新，正常跟随落底即可
        this.count++;
        if (!this.firstEl) this.firstEl = el;
        this._paint(true);
    },

    onScroll() {
        const area = this.area;
        if (!area) return;
        if (this.isPinned(area)) this.reset();
        else this._paint(false);
    },

    jumpToFirstUnseen() {
        const area = this.area;
        if (!area) return;
        const target = this.firstEl && this.firstEl.isConnected ? this.firstEl : null;
        if (target) {
            const box = area.getBoundingClientRect();
            const r = target.getBoundingClientRect();
            area.scrollTop += r.top - box.top - (box.height - r.height) / 2;
        } else {
            area.scrollTop = area.scrollHeight;
        }
        this.reset();
    },

    reset() {
        this.count = 0;
        this.firstEl = null;
        this._paint(false);
    },

    _btn() {
        const room = document.getElementById('chat-room-screen');
        return room && room.querySelector('#jump-latest-btn');
    },

    _paint(pop) {
        const area = this.area;
        const btn = this._btn();
        if (!btn || !area) return;
        const show = this.isEnabled(this.currentChat()) && !this.isPinned(area);
        btn.classList.toggle('visible', show);
        const badge = btn.querySelector('.unseen-count');
        if (!badge) return;
        if (!show || !this.count) {
            badge.classList.remove('visible');
            if (!this.count) badge.textContent = '';
            return;
        }
        const text = this.count > 99 ? '99+' : String(this.count);
        const changed = badge.textContent !== text;
        btn.setAttribute('aria-label', `回到最新，${this.count} 条新消息`);
        badge.textContent = text;
        badge.classList.add('visible');
        if (changed) {
            badge.animate(
                [{ transform: 'translateY(5px) scale(.6)', opacity: 0 },
                 { transform: 'translateY(0) scale(1)', opacity: 1 }],
                { duration: 320, easing: 'cubic-bezier(0.34, 1.32, 0.44, 1)' }
            );
        }
        if (pop && !changed) {
            btn.animate(
                [{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }],
                { duration: 260, easing: 'ease-out' }
            );
        }
    }
};

if (typeof window !== 'undefined') {
    window.BubbleArrival = BubbleArrival;
    window.UnseenBelow = UnseenBelow;
}
