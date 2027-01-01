/* 记忆核心 · 步骤一（数据骨架 + 原文碎片）
 * 目标：把「记忆」从一层（总结）扩成四层的骨架，全部挂在角色/群聊对象上，不动任何 UI 样式。
 *   memoryMeta = {
 *     v, mode,          // 记忆方式：traditional / summary / vector（本步只存值，不生效）
 *     fragments: [],    // 原文碎片：只存对 chat.history 的引用，不复制正文（省空间、不跟删记录打架）
 *     facts: [],        // 永久记忆（事实层）：步骤四再用
 *     self: {}          // 眼中的你 / 自我印记（自我层）：步骤四再用
 *   }
 * 碎片 = 一条总结对应的那段原文：{ id, jid, start, end, startMsgId, endMsgId, count, sig, pinned, muted }
 *   start/end 是 1-based 且含端点，和 journal.range 同一套坐标（slice(start-1, end)）。
 *   正文永远按需从 chat.history 惰性读，所以删聊天记录后碎片会自然失效（不报错）。
 */
(function () {
    'use strict';

    const META_V = 1;
    const MAX_FRAGS_PER_CHAT = 4000;   // 安全阀：单角色最多切这么多段

    function allChats() {
        const out = [];
        if (typeof db !== 'undefined' && db) {
            (db.characters || []).forEach(c => out.push(c));
            (db.groups || []).forEach(g => out.push(g));
        }
        return out;
    }

    function historyOf(chat) {
        return (chat && Array.isArray(chat.history)) ? chat.history : [];
    }

    /* 碎片的检索键：有归属总结用总结 id，补织出来的用 auto:<碎片 id> */
    function keyOfFrag(f) {
        if (!f) return '';
        return f.jid || (f.id ? 'auto:' + f.id : '');
    }

    /* 建立/修正四层骨架（不重置已有内容，升级安全） */
    function ensure(chat) {
        if (!chat) return null;
        let m = chat.memoryMeta;
        if (!m || typeof m !== 'object') {
            m = chat.memoryMeta = {};
        }
        m.v = META_V;
        if (typeof m.mode !== 'string' || !m.mode) m.mode = 'traditional';
        if (!Array.isArray(m.fragments)) m.fragments = [];
        if (!Array.isArray(m.facts)) m.facts = [];
        if (!m.self || typeof m.self !== 'object') m.self = {};
        if (!Array.isArray(m.selfHistory)) m.selfHistory = [];
        if (!Array.isArray(m.ext)) m.ext = [];                       // 跨来源记忆：通话 / 朋友圈
        if (!m.mood || typeof m.mood !== 'object') m.mood = { text: '', at: 0 };
        if (!m.moodCfg || typeof m.moodCfg !== 'object') m.moodCfg = { every: 1, count: 0, at: 0 };   // 每 N 次总结顺带刷一次「此刻的心情」
        if (!m.autoSum || typeof m.autoSum !== 'object') m.autoSum = { on: false, kind: 'count', every: 20, lastAt: 0 };   // 自动总结：按条数 / 按天 / 每 12 小时
        if (!m.autoSelf || typeof m.autoSelf !== 'object') m.autoSelf = { on: false, every: 12 };
        if (!m.capacity || typeof m.capacity !== 'object') m.capacity = { max: 0, topK: 6 };   // 0 = 不限
        if (!m.dream || typeof m.dream !== 'object') m.dream = { on: false, every: 10, lastAt: 0, log: [] };
        if (!Array.isArray(m.dream.log)) m.dream.log = [];
        if (!Array.isArray(m.dream.notes)) m.dream.notes = [];   // 梦境日志：TA 离开时想过些什么
        if (!Array.isArray(m.followups)) m.followups = [];     // 挂念：TA 还惦记着、但还没答案的事
        if (!Array.isArray(m.bygones)) m.bygones = [];         // 从前：聊天之前/之外一起经历过的事
        if (!Array.isArray(m.timeline)) m.timeline = [];       // 时间线：谁·何时·发生了什么
        if (!Array.isArray(m.promises)) m.promises = [];       // 约定：答应过、还没兑现的事
        if (!m.createdAt) m.createdAt = Date.now();
        return m;
    }

    /* ================= 挂念（Follow-Ups）=================
       一条挂念：{ id, text, status, mentions, disputed, pinned, jid, source, createdAt, updatedAt }
         status: active 待提 / mentioned 提过 / resting 已问过 / resolved 已解决
         disputed: 标了「不准确」的不再注入（但留着，别丢用户数据）
       注入时只带 active / mentioned 的，角色可以自然提起，不要硬塞。 */
    const FU_STATUS = { active: '待提', mentioned: '提过', resting: '已问过', resolved: '已解决' };

    function fuId() { return 'fu_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6); }
    function normText(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

    function addFollowup(chat, text, opt) {
        const m = ensure(chat);
        const t = normText(text).slice(0, 120);
        if (!m || !t) return null;
        const o = opt || {};
        const dup = m.followups.find(x => x && !x.resolved && !x.disputed && normText(x.text) === t);
        if (dup) return dup;
        const row = {
            id: fuId(),
            text: t,
            status: 'active',
            mentions: 0,
            disputed: false,
            pinned: false,
            jid: o.jid || '',
            source: o.source || 'manual',
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        m.followups.unshift(row);
        if (m.followups.length > 200) m.followups = m.followups.slice(0, 200);
        m.updatedAt = Date.now();
        return row;
    }

    function setFollowup(chat, id, patch) {
        const m = ensure(chat);
        const f = m && m.followups.find(x => x && x.id === id);
        if (!f || !patch) return null;
        if (patch.text != null) f.text = normText(patch.text).slice(0, 120) || f.text;
        if (patch.status != null && FU_STATUS[patch.status]) {
            f.status = patch.status;
            f.resolved = (patch.status === 'resolved');   // 布尔和状态保持一致，老代码/筛选都认
        }
        if (patch.disputed != null) f.disputed = !!patch.disputed;
        if (patch.pinned != null) f.pinned = !!patch.pinned;
        if (patch.mention) { f.mentions = (Number(f.mentions) || 0) + 1; if (f.status === 'active') f.status = 'mentioned'; }
        f.updatedAt = Date.now();
        m.updatedAt = Date.now();
        return f;
    }

    function removeFollowup(chat, id) {
        const m = ensure(chat);
        if (!m) return false;
        const before = m.followups.length;
        m.followups = m.followups.filter(x => !x || x.id !== id);
        m.updatedAt = Date.now();
        return m.followups.length !== before;
    }

    /* 注入用：只挑还活着的（未解决、没标不准确），置顶的在前，再按新到旧 */
    function followupsForPrompt(chat, max) {
        const m = ensure(chat);
        if (!m) return [];
        const live = m.followups.filter(x => x && !x.resolved && x.status !== 'resolved' && !x.disputed && normText(x.text));
        live.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0));
        return live.slice(0, max || 4);
    }

    function followupsBlock(chat, max) {
        const list = followupsForPrompt(chat, max || 4);
        if (!list.length) return '';
        const lines = list.map(f => '- ' + f.text + (f.mentions >= 2 ? ('（已经提过 ' + f.mentions + ' 次）') : ''));
        return '【TA 心里还惦记着的事（可以自然提起，别硬塞）】\n' + lines.join('\n');
    }

    /* 被想起一次：同一天只记一次，避免每发一条消息就涨一次（跟「被提起 N 天」一个意思） */
    function noteFollowupMentioned(chat, ids) {
        const m = ensure(chat);
        if (!m || !Array.isArray(ids) || !ids.length) return 0;
        const today = new Date().toDateString();
        let n = 0;
        m.followups.forEach(f => {
            if (!f || ids.indexOf(f.id) < 0) return;
            if (f.resolved || f.status === 'resolved' || f.disputed) return;
            if (f.lastMentionDay === today) return;
            f.lastMentionDay = today;
            f.mentions = (Number(f.mentions) || 0) + 1;
            if (f.status === 'active') f.status = 'mentioned';
            f.updatedAt = Date.now();
            n++;
        });
        if (n) m.updatedAt = Date.now();
        return n;
    }

    /* ================= 从前（Bygones）=================
       一条从前：{ id, text, when, ts, createdAt }
         when 是给人看的时间（“三年前的夏天”“2021-05”都行），ts 只用来排序（可空）。 */
    function bgId() { return 'bg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6); }

    function addBygone(chat, text, opt) {
        const m = ensure(chat);
        const t = normText(text).slice(0, 200);
        if (!m || !t) return null;
        const o = opt || {};
        const row = {
            id: bgId(),
            text: t,
            when: normText(o.when).slice(0, 24),
            ts: Number(o.ts) || 0,
            createdAt: Date.now()
        };
        m.bygones.push(row);
        if (m.bygones.length > 200) m.bygones = m.bygones.slice(-200);
        m.updatedAt = Date.now();
        return row;
    }

    function setBygone(chat, id, patch) {
        const m = ensure(chat);
        const b = m && m.bygones.find(x => x && x.id === id);
        if (!b || !patch) return null;
        if (patch.text != null) b.text = normText(patch.text).slice(0, 200) || b.text;
        if (patch.when != null) b.when = normText(patch.when).slice(0, 24);
        if (patch.ts != null) b.ts = Number(patch.ts) || 0;
        m.updatedAt = Date.now();
        return b;
    }

    function removeBygone(chat, id) {
        const m = ensure(chat);
        if (!m) return false;
        const before = m.bygones.length;
        m.bygones = m.bygones.filter(x => !x || x.id !== id);
        m.updatedAt = Date.now();
        return m.bygones.length !== before;
    }

    function bygonesOf(chat) {
        const m = ensure(chat);
        if (!m) return [];
        return m.bygones.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0) || (a.createdAt || 0) - (b.createdAt || 0));
    }

    function bygonesBlock(chat, max) {
        const list = bygonesOf(chat).slice(0, max || 6);
        if (!list.length) return '';
        const lines = list.map(b => '- ' + (b.when ? ('[' + b.when + '] ') : '') + b.text);
        return '【你们从前一起经历过的事（聊天之前就有的，别当成没发生过）】\n' + lines.join('\n');
    }

    /* ================= 时间线 & 约定 =================
       时间线：{ id, when, who, what, jid, source, ts, createdAt }
         when 是人看的时间（“5月1日”“上周六”“2025-05-01”都行），ts 只用于排序（解析不出就 0）
         who  谁（我 / TA / 一起）
       约定：{ id, text, who, due, dueAt, status, jid, source, createdAt, updatedAt, doneAt }
         status: pending 待兑现 / done 已兑现 / dropped 算了（没兑现也不提了）
         due 是约定时间文案，dueAt 能解析成时间戳就填，用来判断“过期了” */
    function tlId() { return 'tl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6); }
    function prId() { return 'pr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6); }
    function parseWhenTs(s) {
        const t = String(s == null ? '' : s).trim();
        if (!t) return 0;
        let n = Date.parse(t);
        if (Number.isFinite(n)) return n;
        /* 中文时间：5月1日 / 2025年5月1日 / 5月1号 */
        const md = t.match(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
        if (md) {
            const y = md[1] ? Number(md[1]) : new Date().getFullYear();
            return new Date(y, Number(md[2]) - 1, Number(md[3])).getTime();
        }
        const ym = t.match(/(\d{4})\s*[-年]\s*(\d{1,2})\s*月?/);
        if (ym) return new Date(Number(ym[1]), Number(ym[2]) - 1, 1).getTime();
        return 0;
    }

    function addTimeline(chat, entry) {
        const m = ensure(chat);
        if (!m) return null;
        const e = (typeof entry === 'string') ? { what: entry } : (entry || {});
        const what = normText(e.what).slice(0, 160);
        if (!what) return null;
        const when = normText(e.when).slice(0, 32);
        const who = normText(e.who).slice(0, 16);
        const dup = m.timeline.find(x => x && normText(x.what) === what && normText(x.when) === when);
        if (dup) return dup;
        const row = {
            id: tlId(),
            when: when,
            who: who,
            what: what,
            ts: Number(e.ts) || parseWhenTs(when),
            jid: e.jid || '',
            source: e.source || 'manual',
            createdAt: Date.now()
        };
        m.timeline.push(row);
        if (m.timeline.length > 300) m.timeline = m.timeline.slice(-300);
        m.updatedAt = Date.now();
        return row;
    }

    function removeTimeline(chat, id) {
        const m = ensure(chat);
        if (!m) return false;
        const before = m.timeline.length;
        m.timeline = m.timeline.filter(x => !x || x.id !== id);
        m.updatedAt = Date.now();
        return m.timeline.length !== before;
    }

    /* 有明确时间的按时间排，没时间的按加入顺序排，并跟有时间的错开不了多少 */
    function timelineOf(chat) {
        const m = ensure(chat);
        if (!m) return [];
        return m.timeline.slice().sort((a, b) => {
            const av = a.ts || Number.MAX_SAFE_INTEGER, bv = b.ts || Number.MAX_SAFE_INTEGER;
            return av - bv || (a.createdAt || 0) - (b.createdAt || 0);
        });
    }

    function timelineBlock(chat, max) {
        const list = timelineOf(chat).slice(-(max || 6));
        if (!list.length) return '';
        const lines = list.map(x => '- ' + (x.when ? ('[' + x.when + '] ') : '') + (x.who ? (x.who + '：') : '') + x.what);
        return '【发生过的事（时间线，别弄混先后）】\n' + lines.join('\n');
    }

    function addPromise(chat, text, opt) {
        const m = ensure(chat);
        const t = normText(text).slice(0, 120);
        if (!m || !t) return null;
        const o = opt || {};
        const dup = m.promises.find(x => x && x.status === 'pending' && normText(x.text) === t);
        if (dup) return dup;
        const due = normText(o.due).slice(0, 32);
        const row = {
            id: prId(),
            text: t,
            who: normText(o.who).slice(0, 16),
            due: due,
            dueAt: Number(o.dueAt) || parseWhenTs(due),
            status: 'pending',
            jid: o.jid || '',
            source: o.source || 'manual',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            doneAt: 0
        };
        m.promises.unshift(row);
        if (m.promises.length > 200) m.promises = m.promises.slice(0, 200);
        m.updatedAt = Date.now();
        return row;
    }

    function setPromise(chat, id, patch) {
        const m = ensure(chat);
        const p = m && m.promises.find(x => x && x.id === id);
        if (!p || !patch) return null;
        if (patch.text != null) p.text = normText(patch.text).slice(0, 120) || p.text;
        if (patch.who != null) p.who = normText(patch.who).slice(0, 16);
        if (patch.due != null) { p.due = normText(patch.due).slice(0, 32); p.dueAt = Number(patch.dueAt) || parseWhenTs(p.due); }
        if (patch.status != null && ['pending', 'done', 'dropped'].includes(patch.status)) {
            p.status = patch.status;
            p.doneAt = (patch.status === 'done') ? Date.now() : 0;
        }
        p.updatedAt = Date.now();
        m.updatedAt = Date.now();
        return p;
    }

    function removePromise(chat, id) {
        const m = ensure(chat);
        if (!m) return false;
        const before = m.promises.length;
        m.promises = m.promises.filter(x => !x || x.id !== id);
        m.updatedAt = Date.now();
        return m.promises.length !== before;
    }

    function promisesOf(chat) {
        const m = ensure(chat);
        if (!m) return [];
        const rank = { pending: 0, done: 1, dropped: 2 };
        return m.promises.slice().sort((a, b) =>
            (rank[a.status] == null ? 3 : rank[a.status]) - (rank[b.status] == null ? 3 : rank[b.status]) ||
            ((a.dueAt || 0) - (b.dueAt || 0)) || ((b.createdAt || 0) - (a.createdAt || 0)));
    }

    function pendingPromises(chat, max) {
        const list = promisesOf(chat).filter(p => p && p.status === 'pending' && normText(p.text));
        return max ? list.slice(0, max) : list;
    }

    function promiseOverdue(p, now) {
        return !!(p && p.status === 'pending' && p.dueAt > 0 && (now || Date.now()) > p.dueAt);
    }

    function promisesBlock(chat, max) {
        const list = pendingPromises(chat, max || 4);
        if (!list.length) return '';
        const now = Date.now();
        const lines = list.map(p => {
            const head = (p.who ? (p.who + '：') : '') + p.text;
            const due = p.due ? ('（说好：' + p.due + (promiseOverdue(p, now) ? ' · 已经过了' : '') + '）') : '';
            return '- ' + head + due;
        });
        return '【还没兑现的约定（别忘了，可以自然提起）】\n' + lines.join('\n');
    }

    /* 把总结 <meta> 里带出来的 threads / timeline / promises 一次收进来
       meta 是 jdParseMetaBlock 的返回：threads string[]、timeline [{when,who,what}]、promises [{text,who,due}] */
    function ingestMeta(chat, meta, jid) {
        const out = { follow: 0, timeline: 0, promises: 0 };
        if (!chat || !meta) return out;
        try {
            const threads = Array.isArray(meta.threads) ? meta.threads : [];
            threads.forEach(t => {
                const r = addFollowup(chat, typeof t === 'string' ? t : (t && (t.text || t.thread)), { source: 'journal', jid: jid });
                if (r) out.follow++;
            });
            const tls = Array.isArray(meta.timeline) ? meta.timeline : [];
            tls.forEach(x => {
                const r = addTimeline(chat, {
                    when: x && x.when, who: x && x.who, what: x && (x.what || x.text || x.event),
                    jid: jid, source: 'journal'
                });
                if (r) out.timeline++;
            });
            const prs = Array.isArray(meta.promises) ? meta.promises : [];
            prs.forEach(x => {
                const r = addPromise(chat, (x && (x.text || x.what)) || (typeof x === 'string' ? x : ''), {
                    who: x && x.who, due: x && (x.due || x.when), jid: jid, source: 'journal'
                });
                if (r) out.promises++;
            });
        } catch (e) { }
        return out;
    }

    function sigOfJournal(j) {
        const r = (j && j.range) || {};
        return [r.start || 0, r.end || 0, j.startMessageId || '', j.endMessageId || ''].join('|');
    }

    /* 一条总结 → 一段原文碎片；手动总结（range 0-0）或历史已清空则返回 null */
    function fragOfJournal(chat, j) {
        if (!j || !j.id || !j.range) return null;
        const h = historyOf(chat);
        if (!h.length) return null;
        const s = Number(j.range.start) || 0;
        const e = Number(j.range.end) || 0;
        if (s < 1 || e < 1 || e < s) return null;
        const st = Math.min(s, h.length);
        const en = Math.min(e, h.length);
        if (en < st) return null;
        return {
            id: 'frag_' + j.id,
            jid: j.id,
            start: st,
            end: en,
            startMsgId: (h[st - 1] && h[st - 1].id) || null,
            endMsgId: (h[en - 1] && h[en - 1].id) || null,
            count: en - st + 1,
            sig: sigOfJournal(j),
            createdAt: Date.now(),
            updatedAt: 0,
            pinned: false,
            muted: false
        };
    }

    /* 闲聊里的显示型系统消息不该进记忆 */
    function plainOf(m) {
        if (!m) return '';
        let c = m.content;
        if ((c == null || c === '') && Array.isArray(m.parts)) {
            c = m.parts.map(p => (p && (p.text || p.content)) || '').join('');
        }
        c = String(c == null ? '' : c);
        if (!c) return '';
        c = c.replace(/\[system-display:[\s\S]*?\]/g, ' ')
             .replace(/\[system:[^\]]*\]/g, ' ')
             .replace(/\[(?:已失效|系统)[^\]]*\]/g, ' ');
        return c.replace(/[ \t]+\n/g, '\n').trim();
    }

    /* 惰性取正文：返回结构化对话轮次 */
    function turnsOf(chat, frag) {
        const h = historyOf(chat);
        const out = [];
        if (!frag) return out;
        for (let i = frag.start - 1; i < frag.end && i < h.length; i++) {
            const m = h[i];
            if (!m) continue;
            if (m.role === 'system') continue;
            if (m.isContextDisabled) continue;
            const t = plainOf(m);
            if (!t) continue;
            out.push({
                i: i + 1,
                id: m.id || null,
                role: m.role === 'user' ? 'user' : 'assistant',
                name: m.senderName || m.sender || m.name || '',
                text: t,
                ts: m.timestamp || 0
            });
        }
        return out;
    }

    /* 惰性取正文：拍平成一段文本（步骤二的检索、步骤三的向量都用它）
       碎片被「修补」过（override）就用修补后的文本，聊天原文一个字不动 */
    function textOf(chat, frag) {
        if (frag && typeof frag.override === 'string' && frag.override.trim()) return frag.override.trim();
        return turnsOf(chat, frag).map(t => (t.role === 'user' ? '我' : (t.name || 'TA')) + '：' + t.text).join('\n');
    }

    /* ================= 分层总结：大总结（阶段回顾） =================
       普通总结：level 缺省 0
       大总结：level >= 1，childIds 记着由哪几篇合成，period 记覆盖的时间段
       子总结挂上 parentId 后还是独立数据（能看、能搜、能删），只是不再和父级重复占位
    */
    function journalsOf(chat) {
        return (chat && Array.isArray(chat.memoryJournals)) ? chat.memoryJournals : [];
    }
    function journalLevel(j) {
        const n = Number(j && j.level);
        return (n > 0) ? Math.floor(n) : 0;
    }
    function isBigJournal(j) { return journalLevel(j) >= 1; }
    function childrenOf(chat, jid) {
        const list = journalsOf(chat);
        const big = list.find(x => x && x.id === jid);
        const ids = (big && Array.isArray(big.childIds)) ? big.childIds : list.filter(x => x && x.parentId === jid).map(x => x.id);
        return list.filter(x => x && ids.indexOf(x.id) >= 0);
    }
    function parentOf(chat, jid) {
        return journalsOf(chat).find(x => x && isBigJournal(x) && Array.isArray(x.childIds) && x.childIds.indexOf(jid) >= 0) || null;
    }
    /* 还没被任何大总结收编的普通总结 */
    function orphansOf(chat) {
        return journalsOf(chat).filter(j => j && j.id && !isBigJournal(j) && !parentOf(chat, j.id));
    }
    /* 大总结和小总结的父子关系只挂一头（childIds ↔ parentId），两边一起写，免得对不上 */
    function linkBigJournal(chat, bigId, ids) {
        const list = journalsOf(chat);
        const big = list.find(x => x && x.id === bigId);
        if (!big) return null;
        big.childIds = (ids || []).slice();
        big.level = Math.max(1, journalLevel(big));
        list.forEach(j => {
            if (!j || j.id === bigId) return;
            if (big.childIds.indexOf(j.id) >= 0) j.parentId = bigId;
            else if (j.parentId === bigId) delete j.parentId;
        });
        return big;
    }
    /* 拆开：父级删掉，子级放回独立；大总结本身仍在（除非传 drop） */
    function unlinkBigJournal(chat, bigId, drop) {
        const list = journalsOf(chat);
        const big = list.find(x => x && x.id === bigId);
        if (!big) return null;
        const kids = (big.childIds || []).slice();
        list.forEach(j => { if (j && kids.indexOf(j.id) >= 0 && j.parentId === bigId) delete j.parentId; });
        big.childIds = [];
        if (drop) {
            const i = list.indexOf(big);
            if (i >= 0) list.splice(i, 1);
        } else {
            big.level = Math.max(1, journalLevel(big));
        }
        return big;
    }
    /* 建一篇大总结：range/period 由子总结自动算，标题正文由调用方（AI）给 */
    function makeBigJournal(chat, data) {
        const o = data || {};
        const ids = Array.isArray(o.childIds) ? o.childIds.slice() : [];
        const kids = childrenOf(chat, o.id || '__none__').concat(journalsOf(chat).filter(j => ids.indexOf(j.id) >= 0));
        const ranges = kids.map(j => j.range).filter(r => r && Number(r.end) > 0);
        let start = o.start || 0, end = o.end || 0;
        if (!start && ranges.length) start = Math.min.apply(null, ranges.map(r => Number(r.start) || 0));
        if (!end && ranges.length) end = Math.max.apply(null, ranges.map(r => Number(r.end) || 0));
        if (!Array.isArray(chat.memoryJournals)) chat.memoryJournals = [];
        const j = {
            id: o.id || ('journal_big_' + Date.now().toString(36)),
            title: String(o.title || '阶段回顾').trim() || '阶段回顾',
            content: String(o.content || '').trim(),
            range: { start: start, end: end },
            createdAt: Date.now(),
            chatId: o.chatId || null,
            chatType: o.chatType || null,
            isFavorited: false,
            level: Math.max(1, Number(o.level) || 1),
            childIds: ids,
            period: o.period || null,
            kind: o.kind || 'custom'
        };
        if (o.imp != null) j.imp = Number(o.imp) || 0;
        if (o.emo) j.emo = o.emo;
        if (Array.isArray(o.topics) && o.topics.length) j.topics = o.topics;
        if (Array.isArray(o.kw) && o.kw.length) j.kw = o.kw;
        if (o.meta && typeof o.meta === 'object') {
            const mt = Object.assign({}, o.meta);
            delete mt.threads;
            Object.assign(j, mt);
        }
        chat.memoryJournals.push(j);
        if (ids.length) linkBigJournal(chat, j.id, ids);
        return j;
    }
    /* 时间段：本月 / 本季 / 今年 / 最近 30 天 */
    function periodRangeOf(kind, now) {
        const t = now ? new Date(now) : new Date();
        const y = t.getFullYear(), mo = t.getMonth();
        if (kind === 'month') return { from: new Date(y, mo, 1).getTime(), to: Date.now() };
        if (kind === 'quarter') return { from: new Date(y, Math.floor(mo / 3) * 3, 1).getTime(), to: Date.now() };
        if (kind === 'year') return { from: new Date(y, 0, 1).getTime(), to: Date.now() };
        if (kind === 'days30') return { from: Date.now() - 30 * 86400000, to: Date.now() };
        return { from: 0, to: Date.now() };
    }
    /* 这个时期里、还没被合成过的普通总结（按时间正序） */
    function periodCandidates(chat, opt) {
        const o = opt || {};
        const rg = (o.from || o.to) ? { from: Number(o.from) || 0, to: Number(o.to) || Date.now() } : periodRangeOf(o.kind || 'month', o.now);
        return orphansOf(chat)
            .filter(j => {
                const at = Number(j.createdAt) || 0;
                return at >= rg.from && at <= rg.to;
            })
            .sort((a, b) => ((a.range && a.range.start) || 0) - ((b.range && b.range.start) || 0) || (a.createdAt || 0) - (b.createdAt || 0));
    }
    function bigJournalsOf(chat) {
        return journalsOf(chat).filter(j => j && isBigJournal(j)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    function bigSummaryStat(chat) {
        const big = bigJournalsOf(chat);
        const kids = journalsOf(chat).filter(j => j && j.parentId).length;
        return { big: big.length, kids: kids, orphans: orphansOf(chat).length };
    }

    /* ================= 周 / 月回顾：按周期自检一次 =================
       设置挂在 memoryMeta.review：{ on, kind:'week'|'month', minCount, lastAt, log[] }
       「够不够」只看这段时间里还没归并的总结有没有攒到 minCount 篇，够就合。
    */
    function reviewCfg(chat) {
        const m = ensure(chat);
        const r = (m && m.review) || {};
        return {
            on: !!r.on,
            kind: (r.kind === 'week') ? 'week' : 'month',
            minCount: Math.max(2, Math.min(20, parseInt(r.minCount, 10) || 3)),
            lastAt: Number(r.lastAt) || 0,
            log: Array.isArray(r.log) ? r.log : []
        };
    }
    function setReviewCfg(chat, patch) {
        const m = ensure(chat);
        const cur = reviewCfg(chat);
        const next = Object.assign({}, cur, patch || {});
        m.review = {
            on: !!next.on,
            kind: (next.kind === 'week') ? 'week' : 'month',
            minCount: Math.max(2, Math.min(20, parseInt(next.minCount, 10) || 3)),
            lastAt: Number(next.lastAt) || 0,
            log: Array.isArray(next.log) ? next.log.slice(0, 20) : []
        };
        m.updatedAt = Date.now();
        return m.review;
    }
    function reviewSpanOf(kind) { return (kind === 'week') ? 7 * 86400000 : 30 * 86400000; }
    /* 到点了没：距上次回顾满一个周期（没回顾过就算到了），且这段时间攒够 minCount 篇 */
    function reviewDue(chat, now) {
        const c = reviewCfg(chat);
        const t = now || Date.now();
        const span = reviewSpanOf(c.kind);
        const from = c.lastAt ? Math.max(c.lastAt, t - span) : (t - span);
        const cands = periodCandidates(chat, { from: from, to: t });
        const waitMs = (c.lastAt && (t - c.lastAt) < span) ? (c.lastAt + span - t) : 0;
        const cycleOk = !c.lastAt || waitMs <= 0;
        return {
            due: cycleOk && cands.length >= c.minCount,
            cycleOk: cycleOk,
            kind: c.kind, need: c.minCount, have: cands.length,
            cands: cands, waitMs: waitMs, from: from, to: t
        };
    }
    function noteReviewRun(chat, info) {
        const c = reviewCfg(chat);
        const log = [{ at: Date.now() }].concat(c.log).slice(0, 20);
        if (info && typeof info === 'object') Object.assign(log[0], info);
        c.log = log;
        c.lastAt = Date.now();
        return setReviewCfg(chat, { log: log, lastAt: c.lastAt });
    }

    /* ================= 总结的「标记」：重要度 / 情绪 / 主题 / 关键词 =================
       全都挂在总结对象上（chat.memoryJournals[i]），不新增表、老数据不受影响：
         imp      1-5 星；0 或没有 = 还没标
         emo      情绪，一个短词
         topics[] 主题（大方向，能被搜索命中）
         kw[]     关键词（细节词，能被搜索命中）
         impManual 手点过星星就不再被自动覆盖
    */
    function journalMetaOf(j) {
        const o = (j && typeof j === 'object') ? j : {};
        const imp = Math.max(0, Math.min(5, Number(o.imp) || 0));
        const listOf = v => (Array.isArray(v) ? v : (typeof v === 'string' ? v.split(/[,，、\n]/) : []))
            .map(s => String(s == null ? '' : s).trim()).filter(Boolean).slice(0, 12);
        return {
            imp: imp,
            emo: String(o.emo || '').trim().slice(0, 12),
            topics: listOf(o.topics),
            kw: listOf(o.kw)
        };
    }

    function setJournalMeta(chat, jid, patch) {
        const list = (chat && Array.isArray(chat.memoryJournals)) ? chat.memoryJournals : [];
        const j = list.find(x => x && x.id === jid);
        if (!j || !patch || typeof patch !== 'object') return null;
        if (patch.imp != null) {
            const n = Math.max(0, Math.min(5, Number(patch.imp) || 0));
            j.imp = n;
            j.impManual = n > 0;
        }
        if (patch.emo != null) j.emo = String(patch.emo || '').trim().slice(0, 12);
        if (patch.topics != null) {
            j.topics = (Array.isArray(patch.topics) ? patch.topics : String(patch.topics || '').split(/[,，、\n]/))
                .map(s => String(s || '').trim()).filter(Boolean).slice(0, 12);
        }
        if (patch.kw != null) {
            j.kw = (Array.isArray(patch.kw) ? patch.kw : String(patch.kw || '').split(/[,，、\n]/))
                .map(s => String(s || '').trim()).filter(Boolean).slice(0, 12);
        }
        j.metaUpdatedAt = Date.now();
        return j;
    }

    /* 星星 / 情绪 / 主题在提示词里的短标记：让 AI 知道这段对角色有多重要 */
    function journalMetaTag(j) {
        const m = journalMetaOf(j);
        const bits = [];
        if (m.imp > 0) bits.push('★'.repeat(m.imp));
        if (m.emo) bits.push('情绪：' + m.emo);
        return bits.length ? ('（' + bits.join(' · ') + '）') : '';
    }

    /* 同步一个角色/群聊：补碎片、改范围、清孤儿 */
    function syncChat(chat, opt) {
        const m = ensure(chat);
        if (!m) return { added: 0, updated: 0, removed: 0, changed: false };
        const journals = Array.isArray(chat.memoryJournals) ? chat.memoryJournals : [];
        const byJid = new Map();
        m.fragments.forEach(f => { if (f && f.jid) byJid.set(f.jid, f); });

        let added = 0, updated = 0;
        const keep = [];
        journals.forEach(j => {
            if (isBigJournal(j)) return;      // 阶段回顾是「总结的总结」，不再切一段原文碎片（子总结已经切过了）
            const want = fragOfJournal(chat, j);
            if (!want) return;
            const cur = byJid.get(j.id);
            if (!cur) {
                keep.push(want);
                added++;
            } else if (cur.sig !== want.sig || cur.start !== want.start || cur.end !== want.end) {
                cur.start = want.start;
                cur.end = want.end;
                cur.startMsgId = want.startMsgId;
                cur.endMsgId = want.endMsgId;
                cur.count = want.count;
                cur.sig = want.sig;
                cur.updatedAt = Date.now();
                keep.push(cur);
                updated++;
            } else {
                keep.push(cur);
            }
        });

        // 补织出来的「无归属」碎片（auto）不跟某篇总结绑定，单独保留
        (m.fragments || []).forEach(f => {
            if (f && f.auto) {
                const start = Math.min(f.start, historyOf(chat).length);
                if (start >= 1) {
                    f.start = start;
                    if (f.end > historyOf(chat).length) f.end = historyOf(chat).length;
                    keep.push(f);
                }
            }
        });

        const keepIds = new Set(keep.map(f => f.id));
        const removed = m.fragments.filter(f => f && !keepIds.has(f.id)).length;

        keep.sort((a, b) => a.start - b.start);
        if (keep.length > MAX_FRAGS_PER_CHAT) keep.splice(0, keep.length - MAX_FRAGS_PER_CHAT);

        const changed = added > 0 || updated > 0 || removed > 0 || keep.length !== m.fragments.length;
        if (changed) {
            m.fragments = keep;
            m.updatedAt = Date.now();
        }
        if (opt && opt.force) m.updatedAt = Date.now();
        // 顺手把通话 / 朋友圈这类别的界面里的记忆也收进来（同一份记忆库）
        try { ingestSources(chat); } catch (e) { }
        return { added, updated, removed, changed };
    }

    /* ---------------- 跨来源记忆（通话 / 朋友圈） ----------------
     ext = [{ id:'ext_call_<id>'|'ext_moment_<id>', src:'call'|'moment', ref, title, text, ts, sig, muted, pinned }]
     这些不是聊天正文，自己带文本，检索时跟碎片同一套打分。
     线下的「此时此刻」本来就把剧情总结写进了 memoryJournals（没有 range），
     所以那边不用再复制一份，检索层会直接认「没有碎片的总结」。 */
    function dateStrOf(ts) {
        if (!ts) return '';
        try {
            const d = new Date(ts);
            return (d.getMonth() + 1) + '月' + d.getDate() + '日';
        } catch (e) { return ''; }
    }

    function ingestSources(chat) {
        const m = ensure(chat);
        if (!Array.isArray(m.ext)) m.ext = [];
        const byId = new Map(m.ext.map(x => [x.id, x]));
        let added = 0, updated = 0;

        const put = (id, src, ref, title, text, ts) => {
            const t = String(text || '').trim();
            if (!t) return;
            const body = t.slice(0, 4000);
            const sig = hashText(title + '\n' + body);
            const cur = byId.get(id);
            if (!cur) {
                m.ext.push({ id: id, src: src, ref: ref, title: title, text: body, ts: ts || 0, sig: sig, createdAt: Date.now(), muted: false, pinned: false });
                added++;
            } else if (cur.deleted) {
                // 用户手动删过的，不再复活
                return;
            } else if (cur.sig !== sig) {
                cur.title = title; cur.text = body; cur.ts = ts || cur.ts; cur.sig = sig; cur.updatedAt = Date.now();
                updated++;
            }
        };

        // 1. 通话记录：有总结用总结，没有就用转写
        (chat.callHistory || []).forEach(rec => {
            if (!rec || !rec.id) return;
            const label = (rec.type === 'video' ? '视频通话' : '语音通话');
            const mins = Math.max(1, Math.round((rec.duration || 0) / 60));
            const title = label + ' · ' + (dateStrOf(rec.startTime) || '') + ' · ' + mins + ' 分钟';
            let text = String(rec.summary || '').trim();
            if (!text) {
                text = (rec.context || []).filter(x => x && x.content)
                    .map(x => (x.role === 'user' ? '我' : (chat.remarkName || chat.name || 'TA')) + '：' + x.content).join('\n');
            }
            put('ext_call_' + rec.id, 'call', rec.id, title, text, rec.startTime);
        });

        // 2. 朋友圈：这个角色发的动态 + 下面的评论
        try {
            const moments = (typeof db !== 'undefined' && db && Array.isArray(db.communityMoments)) ? db.communityMoments : [];
            moments.forEach(mo => {
                if (!mo || !mo.id) return;
                if (mo.authorType !== 'char' || String(mo.authorId) !== String(chat.id)) return;
                const parts = [String(mo.content || '')];
                (mo.comments || []).forEach(cm => {
                    if (cm && cm.content) parts.push('— ' + (cm.author || '') + '：' + cm.content);
                });
                put('ext_moment_' + mo.id, 'moment', mo.id, '朋友圈 · ' + (dateStrOf(mo.timestamp) || ''), parts.join('\n'), mo.timestamp);
            });
        } catch (e) { }

        // 清理：来源已经删掉的 ext 一并清掉
        const alive = new Set();
        (chat.callHistory || []).forEach(r => { if (r && r.id) alive.add('ext_call_' + r.id); });
        try {
            const moments = (typeof db !== 'undefined' && db && Array.isArray(db.communityMoments)) ? db.communityMoments : [];
            moments.forEach(mo => {
                if (mo && mo.id && mo.authorType === 'char' && String(mo.authorId) === String(chat.id)) alive.add('ext_moment_' + mo.id);
            });
        } catch (e) { }
        const before = m.ext.length;
        m.ext = m.ext.filter(x => x && alive.has(x.id));
        const removed = before - m.ext.length;

        if (added || updated || removed) m.updatedAt = Date.now();
        return { added: added, updated: updated, removed: removed };
    }

    /* 全量同步（启动时跑一次，只处理差异） */
    function syncAll() {
        const sum = { chats: 0, journals: 0, fragments: 0, added: 0, updated: 0, removed: 0, changed: false };
        allChats().forEach(chat => {
            const r = syncChat(chat);
            const m = chat.memoryMeta;
            sum.chats++;
            sum.journals += Array.isArray(chat.memoryJournals) ? chat.memoryJournals.length : 0;
            sum.fragments += m ? m.fragments.length : 0;
            sum.added += r.added;
            sum.updated += r.updated;
            sum.removed += r.removed;
            if (r.changed) sum.changed = true;
        });
        return sum;
    }

    let booted = false;
    function boot() {
        if (booted) return { changed: false, skipped: true };
        booted = true;
        return syncAll();
    }

    function stats(chat) {
        const m = ensure(chat);
        const h = historyOf(chat);
        const journals = Array.isArray(chat.memoryJournals) ? chat.memoryJournals : [];
        const frags = (m && m.fragments) || [];
        const liveFrags = frags.filter(f => !f.forgotten);
        const covered = liveFrags.reduce((n, f) => n + Math.max(0, Math.min(f.end, h.length) - Math.max(f.start, 1) + 1), 0);
        const ext = (m && m.ext) || [];
        return {
            mode: (m && m.mode) || 'traditional',
            journals: journals.length,
            summarizedJournals: frags.filter(f => !f.auto).length,
            fragments: frags.length,
            autoFragments: frags.filter(f => f.auto).length,
            facts: (m && m.facts.length) || 0,
            ext: ext.length,
            extCalls: ext.filter(x => x.src === 'call').length,
            extMoments: ext.filter(x => x.src === 'moment').length,
            forgotten: frags.filter(f => f.forgotten).length + ext.filter(x => x.forgotten && !x.deleted).length,
            tmomentJournals: journals.filter(j => j.tmScene).length,
            messages: h.length,
            coveredMessages: covered,
            coverage: h.length ? Math.round(covered / h.length * 100) : 0
        };
    }

    /* 关键词检索（底座：碎片 + 没有碎片的总结（线下/手写）+ 通话/朋友圈）
       返回统一形状：{ jid, journal, frag, ext, score, snippet, text } */
    function search(chat, q, opt) {
        const m = ensure(chat);
        const kw = String(q == null ? '' : q).trim();
        if (!kw) return [];
        const terms = kw.split(/[\s,，、]+/).filter(Boolean);
        const journals = Array.isArray(chat.memoryJournals) ? chat.memoryJournals : [];
        const jmap = new Map(journals.map(j => [j.id, j]));
        const out = [];

        const scoreOf = (title, body, text) => {
            let score = 0;
            terms.forEach(t => {
                if (title && title.indexOf(t) >= 0) score += 8;
                if (body && body.indexOf(t) >= 0) score += 3;
                const hit = text.split(t).length - 1;
                score += Math.min(hit, 6);
            });
            return score;
        };
        /* 主题 / 关键词也参与命中：聊到「香水」能捞回标了「香水」的那条总结 */
        const scoreMeta = (jm) => {
            if (!jm) return 0;
            let s = 0;
            terms.forEach(t => {
                if (jm.topics.some(x => x.indexOf(t) >= 0 || t.indexOf(x) >= 0)) s += 6;
                if (jm.kw.some(x => x.indexOf(t) >= 0 || t.indexOf(x) >= 0)) s += 6;
            });
            return s;
        };

        // 1) 原文碎片
        const fragJids = new Set();
        ((m && m.fragments) || []).forEach(f => {
            if (f.forgotten) return;                       // 已淡忘的不再参与检索
            if (f.jid) fragJids.add(f.jid);                // 先登记：标了失效的也不要退回「总结全文」再被搜到
            if (f.muted && !(opt && opt.includeMuted)) return;
            const j = jmap.get(f.jid);
            const title = (j && (j.title || '')) || '';
            const body = (j && (j.content || '')) || '';
            const text = textOf(chat, f);
            if (!text) return;
            const score = scoreOf(title, body, text) + scoreMeta(j ? journalMetaOf(j) : null);
            if (score <= 0) return;
            out.push({ jid: keyOfFrag(f), journal: j || null, frag: f, ext: null, score: score, snippet: snippetOf(text, terms), text: text });
        });

        // 2) 没有碎片的总结：线下「此时此刻」和手写总结都落在这里
        journals.forEach(j => {
            if (!j || !j.id || j.excluded || fragJids.has(j.id)) return;
            if (j.isContextDisabled) return;
            const title = String(j.title || '');
            const body = String(j.content || '');
            const text = (title + '\n' + body).trim();
            if (!text) return;
            const score = scoreOf(title, body, text) + scoreMeta(journalMetaOf(j));
            if (score <= 0) return;
            out.push({ jid: j.id, journal: j, frag: null, ext: null, score: score, snippet: snippetOf(text, terms), text: text });
        });

        // 3) 通话 / 朋友圈
        ((m && m.ext) || []).forEach(x => {
            if (!x || x.muted || x.deleted || x.forgotten) return;
            const title = String(x.title || '');
            const body = String(x.text || '');
            const text = (title + '\n' + body).trim();
            if (!text) return;
            const score = scoreOf(title, body, text);
            if (score <= 0) return;
            out.push({ jid: x.id, journal: null, frag: null, ext: x, score: score, snippet: snippetOf(text, terms), text: text });
        });

        out.sort((a, b) => b.score - a.score || ((b.frag ? b.frag.start : 0) - (a.frag ? a.frag.start : 0)));
        return out;
    }

    function snippetOf(text, terms) {
        if (!text) return '';
        let at = -1;
        for (const t of terms) {
            const i = text.indexOf(t);
            if (i >= 0 && (at < 0 || i < at)) at = i;
        }
        if (at < 0) at = 0;
        const s = Math.max(0, at - 30);
        return (s > 0 ? '…' : '') + text.slice(s, s + 90).replace(/\s+/g, ' ') + (text.length > s + 90 ? '…' : '');
    }

    /* 取片段正文时以命中词为中心开窗，别每次都给开头那几句 */
    function clipAround(text, terms, perChars) {
        const full = String(text || '');
        if (full.length <= perChars) return full;
        let at = -1;
        for (let i = 0; i < terms.length; i++) {
            const p = full.indexOf(terms[i]);
            if (p >= 0 && (at < 0 || p < at)) at = p;
        }
        if (at < 0) return full.slice(0, perChars) + '…';
        const lead = Math.floor(perChars * 0.35);
        let s = Math.max(0, at - lead);
        const e = Math.min(full.length, s + perChars);
        return (s > 0 ? '…' : '') + full.slice(s, e) + (e < full.length ? '…' : '');
    }

    /* 给提示词用的检索：按分数取前几条，长度可控；收藏级总结由上层全文注入，这里跳过 */
    function retrieve(chat, query, opts) {
        const o = opts || {};
        const maxHits = o.maxHits || capacityOf(chat).topK || 6;
        const perChars = o.perChars || 240;
        const budget = o.budget || 1200;
        const kw = String(query == null ? '' : query).trim();
        if (!kw) return [];
        const terms = kw.split(/[\s,，、]+/).filter(Boolean);
        const hits = search(chat, kw, o);
        const m = ensure(chat);
        const byJid = new Map();
        const jById = new Map(((chat && chat.memoryJournals) || []).map(j => [j.id, j]));
        const fragById = new Map(((m && m.fragments) || []).map(f => [keyOfFrag(f), f]));
        const extById = new Map(((m && m.ext) || []).map(x => [x.id, x]));
        hits.forEach(h => byJid.set(h.jid, h));

        const resolve = jid => {
            if (byJid.has(jid)) return byJid.get(jid);
            const j = jById.get(jid);
            if (j) return { jid: jid, journal: j, frag: null, ext: null, text: ((j.title || '') + '\n' + (j.content || '')).trim() };
            const f = fragById.get(jid);
            if (f) return { jid: jid, journal: f.jid ? (jById.get(f.jid) || null) : null, frag: f, ext: null, text: textOf(chat, f) };
            const x = extById.get(jid);
            if (x) return { jid: jid, journal: null, frag: null, ext: x, text: ((x.title || '') + '\n' + (x.text || '')).trim() };
            return null;
        };

        // 关键词分 + 语义分融合（语义来自 warmRecall 的缓存；没配 Embedding 就只有关键词）
        const cand = new Map();
        const kwMax = hits.length ? (hits[0].score || 1) : 1;
        hits.forEach(h => {
            if (!h || !h.jid) return;
            const e = cand.get(h.jid) || { kw: 0, sem: 0 };
            e.kw = Math.max(e.kw, (h.score || 0) / kwMax);
            cand.set(h.jid, e);
        });
        const sem = cachedRecall(chat, kw);
        /* 召回明细：把这次检索的过程记下来，诊断页能看到「谁进了、谁为什么没进」 */
        const trace = (o.trace === false) ? null : {
            at: Date.now(), query: kw, mode: (m && m.mode) || 'traditional',
            maxHits: maxHits, budget: budget,
            kwHits: hits.length, semHits: (sem && sem.length) || 0,
            candidates: [], injected: [], skipped: [], block: null
        };
        if (sem && sem.length) {
            sem.forEach(h => {
                if (!h || !h.jid) return;
                const e = cand.get(h.jid) || { kw: 0, sem: 0 };
                e.sem = Math.max(e.sem, Math.max(0, Math.min(1, h.score)));
                cand.set(h.jid, e);
            });
        }
        if (trace) {
            /* 失效 / 淡忘的碎片在 search 那一步就被滤掉了，这里补记一笔「为什么没它」 */
            const pushSkip = (jid, title, reason) => {
                if (trace.skipped.some(x => x.jid === jid)) return;
                trace.skipped.push({ jid: jid, title: title, reason: reason });
            };
            (m.fragments || []).forEach(f => {
                if (!f || (!f.muted && !f.forgotten)) return;
                const ft = textOf(chat, f) || '';
                if (!terms.some(t => ft.indexOf(t) >= 0)) return;
                const j = jById.get(f.jid);
                pushSkip(keyOfFrag(f), (j && j.title) || ('第 ' + f.start + '-' + f.end + ' 条原话'), f.forgotten ? '已淡忘（超出容量）' : '已标失效');
            });
            (m.ext || []).forEach(x => {
                if (!x || (!x.muted && !x.deleted && !x.forgotten)) return;
                const xt = ((x.title || '') + '\n' + (x.text || ''));
                if (!terms.some(t => xt.indexOf(t) >= 0)) return;
                pushSkip(x.id, x.title || '其他来源', x.forgotten ? '已淡忘（超出容量）' : '已标失效/已删');
            });
        }
        const labelOf = (it) => {
            const j = it && it.journal, f = it && it.frag, x = it && it.ext;
            return (j && (j.title || '')) || (x && x.title) || (f ? ('第 ' + f.start + '-' + f.end + ' 条原话') : '记忆');
        };
        const rows = [];
        cand.forEach((v, jid) => {
            const it = resolve(jid);
            if (!it) return;
            const j = it.journal;
            const f = it.frag;
            const x = it.ext;
            if (f && f.muted) { if (trace) trace.skipped.push({ jid: jid, title: labelOf(it), reason: '已标失效' }); return; }            // 标了「失效」的碎片不进提示词
            if (x && (x.muted || x.deleted)) { if (trace) trace.skipped.push({ jid: jid, title: labelOf(it), reason: '已标失效/已删' }); return; }
            if (j && j.isFavorited) { if (trace) trace.skipped.push({ jid: jid, title: labelOf(it), reason: '已收藏（走全文注入）' }); return; }      // 收藏的会全文注入，不重复占位
            let score = (sem && sem.length) ? (v.kw * 0.4 + v.sem * 0.6) : v.kw;
            if (f && f.pinned) score += 0.15;    // 标了「别忘」的优先
            if (x && x.pinned) score += 0.15;
            if (f && f.sal === 'up') score += 0.10;      // 手动标「重要」
            if (f && f.sal === 'down') score -= 0.10;    // 手动标「次要」
            if (j) {
                const mt = journalMetaOf(j);
                if (mt.imp >= 4) score += 0.05 * (mt.imp - 3);   // 4★ +0.05，5★ +0.10
                else if (mt.imp === 1) score -= 0.04;            // 1★ 往后放
                if (isBigJournal(j)) score += 0.06;              // 阶段回顾：一段时期的总纲，值得先看
            }
            rows.push({ jid: jid, it: it, score: score, start: f ? f.start : 0 });
        });
        /* 父子去重：大总结已经在候选里时，它的子总结往后让一让，别同一段说两遍 */
        const bigInRows = new Set();
        rows.forEach(r => { if (r.it && r.it.journal && isBigJournal(r.it.journal)) bigInRows.add(r.it.journal.id); });
        if (bigInRows.size) {
            rows.forEach(r => {
                const j = r.it && r.it.journal;
                if (j && j.parentId && bigInRows.has(j.parentId)) r.score -= 0.15;
            });
        }
        rows.sort((a, b) => b.score - a.score || b.start - a.start);
        if (trace) rows.forEach(r => trace.candidates.push({
            jid: r.jid, title: labelOf(r.it), score: Math.round((r.score || 0) * 1000) / 1000, start: r.start || 0, injected: false
        }));

        const out = [];
        const seen = new Set();
        let used = 0;
        for (let i = 0; i < rows.length; i++) {
            const h = rows[i];
            if (seen.has(h.jid)) { if (trace) trace.skipped.push({ jid: h.jid, title: labelOf(h.it), score: Math.round((h.score || 0) * 1000) / 1000, reason: '重复条目' }); continue; }
            if (out.length >= maxHits) {
                if (trace) trace.skipped.push({ jid: h.jid, title: labelOf(h.it), score: Math.round((h.score || 0) * 1000) / 1000, reason: '超过「每次带 ' + maxHits + ' 条」' });
                continue;
            }
            const full = h.it.text;
            if (!full) { if (trace) trace.skipped.push({ jid: h.jid, title: labelOf(h.it), score: Math.round((h.score || 0) * 1000) / 1000, reason: '没有原文' }); continue; }
            const body = clipAround(full, terms, perChars);
            const cost = body.length + 30;
            if (used + cost > budget && out.length) {
                if (trace) trace.skipped.push({ jid: h.jid, title: labelOf(h.it), score: Math.round((h.score || 0) * 1000) / 1000, reason: '超出预算（' + used + '/' + budget + ' 字）' });
                continue;
            }
            used += cost;
            seen.add(h.jid);
            const f = h.it.frag, j = h.it.journal, x = h.it.ext;
            const title = labelOf(h.it);
            if (trace) {
                trace.injected.push({ jid: h.jid, title: title, score: Math.round((h.score || 0) * 1000) / 1000, chars: body.length });
                const cd = trace.candidates.find(c => c.jid === h.jid);
                if (cd) cd.injected = true;
            }
            out.push({
                jid: h.jid,
                title: title,
                start: f ? f.start : 0,
                end: f ? f.end : 0,
                source: x ? x.src : (j && !f ? (j.tmScene ? 'tmoment' : 'journal') : 'chat'),
                text: body,
                score: h.score,
                tag: (j && isBigJournal(j)) ? ('（阶段回顾' + (journalMetaOf(j).imp ? ' · ' + '★'.repeat(journalMetaOf(j).imp) : '') + '）') : (j ? journalMetaTag(j) : ''),
                imp: j ? journalMetaOf(j).imp : 0
            });
        }
        if (trace) { trace.usedChars = used; m.lastRecall = trace; }
        return out;
    }

    /* 最近一句用户发言，当检索用的 query */
    function lastUserText(chat, maxLen) {
        const h = historyOf(chat);
        for (let i = h.length - 1; i >= 0 && i >= h.length - 40; i--) {
            const m = h[i];
            if (!m || m.role !== 'user') continue;
            const t = plainOf(m);
            if (!t) continue;
            return maxLen ? t.slice(0, maxLen) : t;
        }
        return '';
    }

    /* ================= 向量记忆（步骤三） =================
   配置来自 db.embeddingApi（设置 · API 里的独立一行，跟聊天 API 完全分开）：
     { enabled, url, key, model, dim, rerankUrl, rerankKey, rerankModel }
   向量存本地：memoryMeta.vec = { model, n, items: { 'j:<id>'|'f:<id>': { k, r, h, p:{q,s,n} } } }
     q = int8 量化后的 base64，s = 缩放系数 → 一个 1536 维向量约 2KB，比原始 JSON 小很多。
   三档模式：
     traditional 不向量化（现状）
     summary     只把总结卡嵌向量（聊天原文不入库）
     vector      总结卡 + 原文碎片都嵌（能按意思把当时的原话捞回来） */

    const recallCache = new Map();   // chatKey → { q, at, hits }  只在内存里，不落盘

    function chatKeyOf(chat) {
        if (!chat) return '';
        return String(chat.id || chat.name || '') + '|' + (Array.isArray(chat.memberIds) ? 'g' : 'c');
    }

    function embCfg() {
        try {
            const s = (typeof db !== 'undefined' && db) ? db.embeddingApi : null;
            if (!s || s.enabled === false) return null;
            const url = String(s.url || '').trim();
            const model = String(s.model || '').trim();
            if (!url || !model) return null;
            return { url: url, key: String(s.key || '').trim(), model: model };
        } catch (e) { return null; }
    }

    function rerankCfg() {
        try {
            const s = (typeof db !== 'undefined' && db) ? db.embeddingApi : null;
            if (!s || s.enabled === false) return null;
            const url = String(s.rerankUrl || '').trim();
            const model = String(s.rerankModel || '').trim();
            if (!url || !model) return null;
            return { url: url, key: String(s.rerankKey || s.key || '').trim(), model: model };
        } catch (e) { return null; }
    }

    function endpointOf(url, suffix) {
        let base = String(url || '').trim().replace(/\/+$/, '');
        if (new RegExp('/' + suffix + '$', 'i').test(base)) return base;
        return base + '/' + suffix;
    }

    async function embedTexts(texts, cfg) {
        const c = cfg || embCfg();
        if (!c) throw new Error('未配置 Embedding API');
        const input = (Array.isArray(texts) ? texts : [texts]).map(t => String(t == null ? '' : t).slice(0, 4000) || ' ');
        const res = await fetch(endpointOf(c.url, 'embeddings'), {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, c.key ? { Authorization: 'Bearer ' + c.key } : {}),
            body: JSON.stringify({ model: c.model, input: input })
        });
        if (!res.ok) {
            let detail = '';
            try { detail = (await res.text()).slice(0, 160); } catch (e) { }
            throw new Error('Embedding 请求失败 HTTP ' + res.status + (detail ? '：' + detail : ''));
        }
        const json = await res.json();
        const arr = (json && json.data) || [];
        if (!Array.isArray(arr) || !arr.length) throw new Error('Embedding 返回为空');
        const out = arr.slice().sort((a, b) => (a.index || 0) - (b.index || 0))
            .map(x => (x && (x.embedding || (x.embedding && x.embedding.vector))) || []);
        return out;
    }

    function packVec(vec) {
        const n = vec.length;
        let max = 0;
        for (let i = 0; i < n; i++) { const a = Math.abs(vec[i]); if (a > max) max = a; }
        const scale = max > 0 ? max / 127 : 1;
        const bytes = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
            const v = Math.round(vec[i] / scale) + 128;
            bytes[i] = v < 0 ? 0 : (v > 255 ? 255 : v);
        }
        let s = '';
        const CH = 0x8000;
        for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
        return { q: btoa(s), s: scale, n: n };
    }

    function unpackVec(p) {
        if (!p || !p.q) return null;
        const bin = atob(p.q);
        const out = new Float32Array(p.n || bin.length);
        for (let i = 0; i < out.length; i++) out[i] = (bin.charCodeAt(i) - 128) * (p.s || 1);
        return out;
    }

    function cosOf(a, b) {
        if (!a || !b || a.length !== b.length) return 0;
        let dot = 0, na = 0, nb = 0;
        for (let i = 0; i < a.length; i++) {
            dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i];
        }
        if (!na || !nb) return 0;
        return dot / (Math.sqrt(na) * Math.sqrt(nb));
    }

    function hashText(s) {
        let h = 5381;
        const str = String(s || '');
        for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
        return String(h >>> 0) + ':' + str.length;
    }

    function vecStore(chat, model) {
        const m = ensure(chat);
        if (!m.vec || typeof m.vec !== 'object') m.vec = { model: model, n: 0, items: {} };
        if (!m.vec.items || typeof m.vec.items !== 'object') m.vec.items = {};
        if (model && m.vec.model !== model) {           // 换了嵌入模型：旧向量作废
            m.vec = { model: model, n: 0, items: {} };
        }
        return m.vec;
    }

    /* 状态：配没配、向量化到哪一步 */
    function vectorStatus(chat) {
        const cfg = embCfg();
        const m = ensure(chat);
        const mode = (m && m.mode) || 'traditional';
        const journals = Array.isArray(chat && chat.memoryJournals) ? chat.memoryJournals : [];
        const frags = ((m && m.fragments) || []).filter(f => f && !f.forgotten);
        const wantJournals = mode !== 'traditional';
        const wantFrags = mode === 'vector';
        const ext = ((m && m.ext) || []).filter(x => x && !x.deleted && !x.forgotten);
        const total = (wantJournals ? journals.length : 0) + (wantFrags ? (frags.length + ext.length) : 0);
        const items = (m && m.vec && m.vec.items) || {};
        let done = 0;
        if (wantJournals) journals.forEach(j => { const it = items['j:' + j.id]; if (it) done++; });
        if (wantFrags) frags.forEach(f => { const it = items['f:' + f.id]; if (it) done++; });
        if (wantFrags) ext.forEach(x => { const it = items['x:' + x.id]; if (it) done++; });
        return {
            configured: !!cfg,
            model: cfg ? cfg.model : ((m && m.vec && m.vec.model) || ''),
            mode: mode,
            total: total,
            done: done,
            pending: Math.max(0, total - done)
        };
    }

    /* 把这些角色/群聊的记忆批量嵌成向量（可增量：没变的跳过） */
    async function vectorizeChat(chat, opts) {
        const o = opts || {};
        const cfg = embCfg();
        if (!cfg) throw new Error('请先在「设置 · API」里配好 Embedding API');
        const m = ensure(chat);
        const mode = o.mode || m.mode || 'traditional';
        if (mode === 'traditional') return { total: 0, done: 0, items: (m.vec && m.vec.n) || 0, skipped: true };
        const store = vecStore(chat, cfg.model);

        const pending = [];
        const journals = Array.isArray(chat.memoryJournals) ? chat.memoryJournals : [];
        journals.forEach(j => {
            if (!j || !j.id) return;
            const text = (String(j.title || '') + '\n' + String(j.content || '')).trim();
            if (!text) return;
            const key = 'j:' + j.id;
            const h = hashText(text);
            if (!o.force && store.items[key] && store.items[key].h === h) return;
            pending.push({ key: key, k: 'j', ref: j.id, h: h, text: text });
        });
        if (mode === 'vector') {
            (m.fragments || []).forEach(f => {
                if (!f || !f.jid || f.forgotten) return;
                const text = textOf(chat, f);
                if (!text) return;
                const key = 'f:' + f.id;
                const h = hashText(text);
                if (!o.force && store.items[key] && store.items[key].h === h) return;
                pending.push({ key: key, k: 'f', ref: f.id, jid: keyOfFrag(f), h: h, text: text.slice(0, 1500) });
            });
            // 通话 / 朋友圈这类外部来源也一起嵌，跨界面才是同一份记忆
            (m.ext || []).forEach(x => {
                if (!x || !x.id || x.deleted || x.muted || x.forgotten) return;
                const text = ((x.title || '') + '\n' + (x.text || '')).trim();
                if (!text) return;
                const key = 'x:' + x.id;
                const h = hashText(text);
                if (!o.force && store.items[key] && store.items[key].h === h) return;
                pending.push({ key: key, k: 'x', ref: x.id, jid: x.id, h: h, text: text.slice(0, 1500) });
            });
        }

        let done = 0;
        const BATCH = o.batch || 8;
        for (let i = 0; i < pending.length; i += BATCH) {
            const slice = pending.slice(i, i + BATCH);
            const vecs = await embedTexts(slice.map(b => b.text), cfg);
            slice.forEach((b, idx) => {
                const v = vecs[idx];
                if (!v || !v.length) return;
                store.items[b.key] = { k: b.k, r: b.ref, jid: b.jid || null, h: b.h, p: packVec(v) };
                done++;
            });
            if (o.onProgress) { try { o.onProgress(done, pending.length); } catch (e) { } }
            await new Promise(r => setTimeout(r, 0));
        }

        // 清理已被删掉的总结/碎片留下的向量
        const alive = new Set();
        journals.forEach(j => { if (j && j.id) alive.add('j:' + j.id); });
        (m.fragments || []).forEach(f => { if (f && f.id) alive.add('f:' + f.id); });
        (m.ext || []).forEach(x => { if (x && x.id) alive.add('x:' + x.id); });
        Object.keys(store.items).forEach(k => { if (!alive.has(k)) delete store.items[k]; });
        store.n = Object.keys(store.items).length;
        store.updatedAt = Date.now();
        m.updatedAt = Date.now();
        return { total: pending.length, done: done, items: store.n };
    }

    /* 语义检索：把 query 嵌了跟本地向量算余弦 */
    async function semanticSearch(chat, query, opts) {
        const o = opts || {};
        const cfg = embCfg();
        if (!cfg) return [];
        const m = ensure(chat);
        const store = m.vec;
        if (!store || !store.items || store.model !== cfg.model) return [];
        const q = String(query || '').trim();
        if (!q) return [];
        const mode = o.mode || m.mode || 'traditional';
        if (mode === 'traditional') return [];
        let qv;
        try {
            const r = await embedTexts([q.slice(0, 500)], cfg);
            qv = r[0];
        } catch (e) { return []; }
        if (!qv || !qv.length) return [];
        const allowFrag = mode === 'vector';
        const out = [];
        Object.keys(store.items).forEach(key => {
            const it = store.items[key];
            if (!it || !it.p) return;
            if (it.k === 'f' && !allowFrag) return;
            if (it.k === 'x' && !allowFrag) return;
            const v = unpackVec(it.p);
            if (!v || v.length !== qv.length) return;
            const score = cosOf(qv, v);
            if (score <= 0.15) return;
            // 同一篇总结既有总结卡向量又有原文碎片向量：取更高的那个
            const jid = (it.k === 'f' || it.k === 'x') ? (it.jid || it.r || '') : it.r;
            if (!jid) return;
            const prev = out.find(x => x.jid === jid);
            if (prev) { if (score > prev.score) { prev.score = score; prev.kind = it.k; } return; }
            out.push({ jid: jid, score: score, kind: it.k });
        });
        out.sort((a, b) => b.score - a.score);
        return out.slice(0, o.topK || 10);
    }

    /* 可选的重排序：兼容 Jina / Cohere / SiliconFlow 这类 {model,query,documents} 形状 */
    async function rerankHits(query, hits, chat, cfg) {
        if (!hits.length) return hits;
        const jmap = new Map(((chat && chat.memoryJournals) || []).map(j => [j.id, j]));
        const frags = new Map(((ensure(chat) || {}).fragments || []).map(f => [f.jid, f]));
        const docs = hits.map(h => {
            const j = jmap.get(h.jid);
            const f = frags.get(h.jid);
            return (String((j && j.title) || '') + '\n' + String((j && j.content) || '')).slice(0, 800) ||
                (f ? textOf(chat, f).slice(0, 800) : '');
        });
        const res = await fetch(endpointOf(cfg.url, 'rerank'), {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, cfg.key ? { Authorization: 'Bearer ' + cfg.key } : {}),
            body: JSON.stringify({ model: cfg.model, query: query, documents: docs, top_n: hits.length })
        });
        if (!res.ok) return hits;
        const json = await res.json();
        const arr = (json && (json.results || json.data)) || [];
        if (!Array.isArray(arr) || !arr.length) return hits;
        const scored = arr.map(x => ({
            hit: hits[x.index],
            score: (typeof x.relevance_score === 'number') ? x.relevance_score : (x.score || 0)
        })).filter(x => x.hit);
        scored.sort((a, b) => b.score - a.score);
        return scored.map(x => Object.assign({}, x.hit, { score: x.score }));
    }

    /* 发送前预热：把这句用户话嵌好、排好序，拼提示词时直接读缓存（不阻塞发送） */
    async function warmRecall(chat, query) {
        try {
            const cfg = embCfg();
            if (!cfg || !chat) return null;
            const mode = getMode(chat);
            if (mode === 'traditional') return null;
            const q = String(query || '').trim();
            if (!q) return null;
            let hits = await semanticSearch(chat, q, { topK: 12, mode: mode });
            const rc = rerankCfg();
            if (rc && hits.length > 1) {
                try { hits = await rerankHits(q, hits, chat, rc); } catch (e) { /* 重排序失败就用向量结果 */ }
            }
            recallCache.set(chatKeyOf(chat), { q: q, at: Date.now(), hits: hits });
            return hits;
        } catch (e) { return null; }
    }

    function cachedRecall(chat, query) {
        const e = recallCache.get(chatKeyOf(chat));
        if (!e) return null;
        if (e.q !== String(query || '').trim()) return null;
        if (Date.now() - e.at > 120000) return null;
        return e.hits || [];
    }

    function clearVec(chat) {
        const m = ensure(chat);
        m.vec = { model: '', n: 0, items: {} };
        recallCache.delete(chatKeyOf(chat));
        m.updatedAt = Date.now();
    }

    /* ---------------- 事实层（永久记忆） ----------------
       每条事实：{ id, text, conf, pinned, invalid, source, createdAt,
                  cat, guessed, confirmed, fromDream, forgotten, forgottenReason, forgottenAt }
         cat: you 关于你 / between 你们之间 / people 身边的人 / self TA 自己 / past 往事
         guessed 是「TA 自己的推断，还没被后来的聊天印证」，点一下确认就变成正经事实；
         一直没被印证的猜测会自动淡去（默认 30 天），淡去的不再注入，但数据留着。 */
    const FACT_CATS = { you: '关于你', between: '你们之间', people: '身边的人', self: 'TA 自己', past: '往事' };
    const FACT_CAT_KEYS = ['you', 'between', 'people', 'self', 'past'];
    const FACT_GUESS_TTL = 30 * 86400000;

    function normFact(s) {
        return String(s || '').replace(/[\s，。,.、；;：:！!？?"'“”‘’（）()\[\]]/g, '').toLowerCase();
    }

    function factCatOf(f) {
        return (f && FACT_CATS[f.cat]) ? f.cat : 'you';
    }

    function addFact(chat, text, opts) {
        const m = ensure(chat);
        const t = String(text || '').trim();
        if (!t) return null;
        const key = normFact(t);
        const dup = (m.facts || []).find(f => f && !f.forgotten && normFact(f.text) === key);
        if (dup) return dup;
        const o = opts || {};
        const f = {
            id: 'fact_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            text: t.slice(0, 200),
            conf: (typeof o.conf === 'number') ? o.conf : 0.8,
            pinned: !!o.pinned,
            invalid: false,
            source: o.source || 'manual',
            createdAt: Date.now(),
            cat: FACT_CATS[o.cat] ? o.cat : 'you',
            guessed: !!o.guessed,
            confirmed: !!o.confirmed,
            fromDream: !!o.fromDream,
            forgotten: false
        };
        m.facts.push(f);
        m.updatedAt = Date.now();
        return f;
    }

    function removeFact(chat, id) {
        const m = ensure(chat);
        const before = m.facts.length;
        m.facts = m.facts.filter(f => f && f.id !== id);
        m.updatedAt = Date.now();
        return before !== m.facts.length;
    }

    function setFactFlag(chat, id, key, val) {
        const m = ensure(chat);
        const f = (m.facts || []).find(x => x && x.id === id);
        if (!f) return null;
        if (key === 'pinned') f.pinned = !!val;
        else if (key === 'invalid') f.invalid = !!val;
        else if (key === 'conf') f.conf = Math.max(0, Math.min(1, Number(val) || 0));
        else if (key === 'cat') { if (FACT_CATS[val]) f.cat = val; }
        else if (key === 'forgotten') {
            f.forgotten = !!val;
            f.forgottenAt = f.forgotten ? Date.now() : 0;
        }
        m.updatedAt = Date.now();
        return f;
    }

    /* 换罐子：点一下轮换到下一个罐子（不想点开菜单） */
    function cycleFactCat(chat, id) {
        const m = ensure(chat);
        const f = (m.facts || []).find(x => x && x.id === id);
        if (!f) return null;
        const i = FACT_CAT_KEYS.indexOf(factCatOf(f));
        f.cat = FACT_CAT_KEYS[(i + 1) % FACT_CAT_KEYS.length];
        m.updatedAt = Date.now();
        return f;
    }

    /* 猜测被认可：转正，可信度垫到 0.85，之前淡去的也放回来 */
    function confirmFact(chat, id) {
        const m = ensure(chat);
        const f = (m.facts || []).find(x => x && x.id === id);
        if (!f) return null;
        f.guessed = false;
        f.confirmed = true;
        f.conf = Math.max(Number(f.conf) || 0.7, 0.85);
        f.forgotten = false;
        f.forgottenAt = 0;
        f.confirmedAt = Date.now();
        m.updatedAt = Date.now();
        return f;
    }

    /* 放回淡去的事实：记下放回时间，刚放回的不会被立刻又扫走 */
    function restoreFact(chat, id) {
        const m = ensure(chat);
        const f = (m.facts || []).find(x => x && x.id === id);
        if (!f) return null;
        f.forgotten = false;
        f.forgottenAt = 0;
        f.forgottenReason = '';
        f.restoredAt = Date.now();
        m.updatedAt = Date.now();
        return f;
    }

    /* 淡去：没被确认的猜测放久了自动退场（只标不删）。返回这次淡去了几条 */
    function sweepFacts(chat, opt) {
        const m = ensure(chat);
        const o = opt || {};
        const ttl = Number(o.ttl) || FACT_GUESS_TTL;
        const now = Date.now();
        let n = 0;
        (m.facts || []).forEach(f => {
            if (!f || f.forgotten || f.invalid) return;
            if (!f.guessed || f.confirmed) return;
            if (f.restoredAt && now - f.restoredAt < ttl) return;   // 用户刚放回来的，给够时间
            if (now - (f.createdAt || now) < ttl) return;
            f.forgotten = true;
            f.forgottenReason = 'guess';
            f.forgottenAt = now;
            n++;
        });
        if (n) m.updatedAt = now;
        return n;
    }

    function factsFaded(chat) {
        const m = ensure(chat);
        return (m.facts || []).filter(f => f && f.forgotten && !f.invalid);
    }

    function factsCatStat(chat) {
        const m = ensure(chat);
        const out = { all: 0, you: 0, between: 0, people: 0, self: 0, past: 0, faded: 0 };
        (m.facts || []).forEach(f => {
            if (!f || f.invalid) return;
            if (f.forgotten) { out.faded++; return; }
            out.all++;
            out[factCatOf(f)]++;
        });
        return out;
    }

    /* 注入用：置顶优先、可信度高的在前；失效和淡去的不要 */
    function factsForPrompt(chat, opts) {
        const m = ensure(chat);
        const o = opts || {};
        try { sweepFacts(chat); } catch (e) { }        // 该退场的猜测先退场，别一直带着
        const list = (m.facts || []).filter(f => f && f.text && !f.invalid && !f.forgotten && (f.conf === undefined || f.conf >= (o.minConf || 0.3)));
        list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.conf || 0) - (a.conf || 0) || (b.createdAt || 0) - (a.createdAt || 0));
        return list.slice(0, o.max || 12);
    }

    function editFact(chat, id, text) {
        const m = ensure(chat);
        const f = (m.facts || []).find(x => x && x.id === id);
        if (!f) return null;
        const t = String(text || '').trim();
        if (!t) return null;
        f.text = t.slice(0, 200);
        m.updatedAt = Date.now();
        return f;
    }

    /* ---------------- 自我层 ---------------- */
    function setSelf(chat, patch) {
        const m = ensure(chat);
        if (!m.self || typeof m.self !== 'object') m.self = { v: 1 };
        ['you', 'me', 'growth'].forEach(k => {
            if (patch && patch[k] !== undefined) m.self[k] = String(patch[k] || '').slice(0, 600);
        });
        ['v', 'createdAt', 'factCount', 'journalCount'].forEach(k => {
            if (patch && patch[k] !== undefined) m.self[k] = patch[k];
        });
        if (!m.self.v) m.self.v = 1;
        m.self.updatedAt = Date.now();
        m.updatedAt = Date.now();
        return m.self;
    }

    /* 重建：旧版进历史（最多留 10 版），版本号 +1 */
    function rebuildSelf(chat, data, meta) {
        const m = ensure(chat);
        const cur = (m.self && typeof m.self === 'object') ? m.self : {};
        if (cur.you || cur.me || cur.growth) {
            if (!Array.isArray(m.selfHistory)) m.selfHistory = [];
            m.selfHistory.unshift({
                v: cur.v || 1,
                you: cur.you || '',
                me: cur.me || '',
                growth: cur.growth || '',
                updatedAt: cur.updatedAt || Date.now(),
                factCount: cur.factCount || 0,
                journalCount: cur.journalCount || 0
            });
            m.selfHistory = m.selfHistory.slice(0, 10);
        }
        const next = Object.assign({
            you: (data && data.you) || '',
            me: (data && data.me) || '',
            growth: (data && data.growth) || '',
            v: (cur.v || 0) + 1,
            createdAt: Date.now(),
            factCount: (meta && meta.factCount) || 0,
            journalCount: (meta && meta.journalCount) || 0
        });
        return setSelf(chat, next);
    }

    /* 回到历史某一版：把当前版推进历史，内容换成旧版 */
    function restoreSelf(chat, v) {
        const m = ensure(chat);
        const hist = Array.isArray(m.selfHistory) ? m.selfHistory : [];
        const idx = hist.findIndex(h => h && h.v === v);
        if (idx < 0) return null;
        const old = hist[idx];
        const cur = m.self || {};
        hist.splice(idx, 1);
        hist.unshift({
            v: cur.v || 1, you: cur.you || '', me: cur.me || '', growth: cur.growth || '',
            updatedAt: cur.updatedAt || Date.now(), factCount: cur.factCount || 0, journalCount: cur.journalCount || 0
        });
        m.selfHistory = hist.slice(0, 10);
        return setSelf(chat, {
            you: old.you, me: old.me, growth: old.growth,
            v: (cur.v || 1) + 1, createdAt: Date.now(),
            factCount: old.factCount || 0, journalCount: old.journalCount || 0
        });
    }

    function clearSelf(chat) {
        const m = ensure(chat);
        m.self = { v: (m.self && m.self.v) || 1, you: '', me: '', growth: '', updatedAt: 0 };
        m.updatedAt = Date.now();
        return m.self;
    }

    function selfBlock(chat) {
        const m = ensure(chat);
        const s = (m && m.self) || {};
        const parts = [];
        if (s.you) parts.push('【你眼里的 TA】' + s.you);
        if (s.me) parts.push('【你自己（角色）的变化】' + s.me);
        if (s.growth) parts.push('【你们关系的进展】' + s.growth);
        const mood = (m && m.mood) || null;
        if (mood && mood.text) parts.push('【此刻的心情】' + mood.text);
        return parts.join('\n');
    }

    /* 此刻的心情：跟长期理解分开存，每次总结可以顺带刷一下 */
    function setMood(chat, text) {
        const m = ensure(chat);
        m.mood = { text: String(text || '').slice(0, 200), at: Date.now() };
        m.updatedAt = Date.now();
        return m.mood;
    }

    /* 每 N 次总结顺带更新一次「此刻的心情」：总结里的 <meta> 带 mood 就直接写进来，不多调 API */
    function moodCfg(chat) {
        const m = ensure(chat);
        const c = m.moodCfg || {};
        return { every: Math.max(1, Math.min(20, parseInt(c.every, 10) || 1)), count: Math.max(0, parseInt(c.count, 10) || 0), at: c.at || 0 };
    }
    function setMoodCfg(chat, patch) {
        const m = ensure(chat);
        const cur = moodCfg(chat);
        if (patch && patch.every !== undefined) cur.every = Math.max(1, Math.min(20, parseInt(patch.every, 10) || 1));
        if (patch && patch.reset) cur.count = 0;
        m.moodCfg = cur;
        m.updatedAt = Date.now();
        return cur;
    }
    function noteSummaryMood(chat, text) {
        const m = ensure(chat);
        const c = moodCfg(chat);
        c.count = (c.count || 0) + 1;
        let applied = false;
        if (c.count >= c.every) {
            const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 80);
            if (t) { m.mood = { text: t, at: Date.now(), from: 'journal' }; applied = true; }
            c.count = 0;
            c.at = Date.now();
        }
        m.moodCfg = c;
        m.updatedAt = Date.now();
        return { applied: applied, left: Math.max(0, c.every - c.count), cfg: c };
    }

    /* 自动总结：按条数 / 按轮（用户发言轮次）/ 按天 / 每 12 小时，给「还没被任何一篇总结覆盖」的新消息自动写总结 */
    function autoSumCfg(chat) {
        const m = ensure(chat);
        const c = m.autoSum || {};
        const kind = ['count', 'round', 'day', 'h12'].includes(c.kind) ? c.kind : 'count';
        const minEvery = kind === 'round' ? 1 : 2;
        return { on: !!c.on, kind: kind, every: Math.max(minEvery, Math.min(200, parseInt(c.every, 10) || 20)), lastAt: c.lastAt || 0 };
    }
    function setAutoSumCfg(chat, patch) {
        const m = ensure(chat);
        const cur = autoSumCfg(chat);
        if (patch) {
            if (patch.on !== undefined) {
                const next = !!patch.on;
                if (next && !cur.on) cur.lastAt = Date.now();   // 刚打开：从现在开始计时
                cur.on = next;
            }
            if (patch.kind !== undefined) cur.kind = ['count', 'round', 'day', 'h12'].includes(patch.kind) ? patch.kind : 'count';
            if (patch.every !== undefined || patch.kind !== undefined) {
                const minEvery = cur.kind === 'round' ? 1 : 2;
                const rawEvery = (patch.every !== undefined) ? patch.every : cur.every;
                cur.every = Math.max(minEvery, Math.min(200, parseInt(rawEvery, 10) || 20));
            }
            if (patch.lastAt !== undefined) cur.lastAt = patch.lastAt;
        }
        m.autoSum = cur;
        m.updatedAt = Date.now();
        return cur;
    }
    function autoSumDue(chat, total) {
        const c = autoSumCfg(chat);
        const hist = (chat && chat.history) || [];
        total = (total === undefined) ? hist.length : total;
        let covered = 0;
        ((chat && chat.memoryJournals) || []).forEach(j => {
            const r = j && j.range;
            if (r && r.end > covered) covered = Math.min(total, r.end);
        });
        const pending = Math.max(0, total - covered);
        const start = Math.min(total + 1, covered + 1);
        // 按轮：待总结区间里用户发言的条数（每条用户发言算一轮）
        let rounds = 0;
        for (let i = covered; i < Math.min(total, hist.length); i++) {
            const msg = hist[i];
            if (msg && msg.role === 'user' && !msg.isStatusUpdate && !msg.isThinking) rounds++;
        }
        const now = Date.now();
        let due = false, waitMs = 0;
        if (c.on) {
            if (c.kind === 'count') {
                due = pending >= c.every;
            } else if (c.kind === 'round') {
                due = pending >= 2 && rounds >= c.every;
            } else {
                const span = (c.kind === 'h12' ? 12 : 24) * 3600 * 1000;
                const since = c.lastAt ? (now - c.lastAt) : span;
                waitMs = Math.max(0, span - since);
                due = pending >= 2 && since >= span;
            }
        }
        return { due: due, on: c.on, kind: c.kind, every: c.every, pending: pending, have: pending, rounds: rounds, need: c.every, start: start, end: total, waitMs: waitMs, lastAt: c.lastAt };
    }

    /* 跨角色检索（记忆宫殿）：把每个角色的命中摊平，带上是哪个角色 */
    function searchAll(q, opts) {
        const o = opts || {};
        const out = [];
        allChats().forEach(chat => {
            if (!chat) return;
            const name = chat.remarkName || chat.realName || chat.name || '未命名';
            search(chat, q, o).forEach(h => {
                out.push({
                    chat: chat,
                    charId: chat.id,
                    charName: name,
                    kind: h.ext ? h.ext.src : (h.frag ? 'chat' : (h.journal && h.journal.tmScene ? 'tmoment' : 'journal')),
                    title: (h.journal && h.journal.title) || (h.ext && h.ext.title) || (h.frag ? ('第 ' + h.frag.start + '-' + h.frag.end + ' 条') : '记忆'),
                    jid: h.jid,
                    score: h.score,
                    snippet: h.snippet,
                    ts: (h.journal && (h.journal.createdAt || h.journal.ts || h.journal.updatedAt)) || (h.ext && h.ext.ts) || 0
                });
            });
        });
        out.sort((a, b) => b.score - a.score || (b.ts || 0) - (a.ts || 0));
        const limit = o.limit || 60;
        return out.slice(0, limit);
    }

    /* ---------------- 容量与遗忘 ----------------
       每个角色有个记忆条数上限（0 = 不限）。超了就按「重要度」淡忘最不重要的那几个：
       置顶的最不该忘、覆盖消息越多越重要、越新越重要、补织的略让位、已经标失效的先忘。
       淡忘不是删除，只是不再参与检索，面板里能一键恢复。 */
    function capacityOf(chat) {
        const m = ensure(chat);
        const c = m.capacity || {};
        return {
            max: Math.max(0, parseInt(c.max, 10) || 0),
            topK: Math.min(20, Math.max(1, parseInt(c.topK, 10) || 6))
        };
    }

    function setCapacity(chat, patch) {
        const m = ensure(chat);
        const cur = capacityOf(chat);
        m.capacity = {
            max: (patch && patch.max !== undefined) ? Math.max(0, parseInt(patch.max, 10) || 0) : cur.max,
            topK: (patch && patch.topK !== undefined) ? Math.min(20, Math.max(1, parseInt(patch.topK, 10) || 6)) : cur.topK
        };
        m.updatedAt = Date.now();
        return m.capacity;
    }

    function importanceOf(chat, it, now) {
        const t = now || Date.now();
        let s = 0;
        if (it.pinned) s += 1000;
        const days = Math.max(0, (t - (it.createdAt || it.ts || 0)) / 86400000);
        s += Math.max(0, 200 - days * 2);
        if (it.count) s += Math.min(300, it.count * 3);
        if (it.auto) s -= 60;
        if (it.src === 'call') s += 40;
        if (it.muted) s -= 600;
        return s;
    }

    /* 现在一共多少条记忆（碎片 + 其他来源） */
    function memoryItems(chat) {
        const m = ensure(chat);
        const out = [];
        (m.fragments || []).forEach(f => out.push({ kind: 'frag', it: f }));
        (m.ext || []).forEach(x => { if (!x.deleted) out.push({ kind: 'ext', it: x }); });
        return out;
    }

    /* 执行淡忘：每次都按当前上限重算一遍（所以把上限调高再整理，被淡忘的会回来） */
    function applyForget(chat, opts) {
        const o = opts || {};
        const m = ensure(chat);
        const cap = capacityOf(chat);
        const items = memoryItems(chat);
        const wasForgotten = items.filter(x => x.it.forgotten).length;

        // 先全部恢复，再按重要度重新取前 max 条
        items.forEach(x => { x.it.forgotten = false; delete x.it.forgottenAt; });

        if (!cap.max || items.length <= cap.max) {
            if (wasForgotten) m.updatedAt = Date.now();
            return { forgotten: 0, restored: wasForgotten, total: items.length, max: cap.max, alive: items.length };
        }
        const now = Date.now();
        const scored = items.map(x => ({ kind: x.kind, it: x.it, score: importanceOf(chat, x.it, now) }));
        scored.sort((a, b) => b.score - a.score);
        let forgot = 0;
        scored.forEach((x, idx) => {
            if (idx < cap.max) return;
            x.it.forgotten = true;
            x.it.forgottenAt = now;
            forgot++;
            // 淡忘的同时把它的向量也清掉，省空间
            if (m.vec && m.vec.items) {
                const key = x.kind === 'frag' ? ('f:' + x.it.id) : ('x:' + x.it.id);
                if (m.vec.items[key]) { delete m.vec.items[key]; }
            }
        });
        if (m.vec) m.vec.n = Object.keys(m.vec.items || {}).length;
        m.forgottenAt = now;
        m.updatedAt = now;
        return { forgotten: forgot, restored: wasForgotten, total: items.length, max: cap.max, alive: items.length - forgot };
    }

    function restoreForgotten(chat) {
        const m = ensure(chat);
        let n = 0;
        memoryItems(chat).forEach(x => {
            if (x.it.forgotten) { x.it.forgotten = false; delete x.it.forgottenAt; n++; }
        });
        if (n) m.updatedAt = Date.now();
        return n;
    }

    /* 只把上限调低不会立刻淡忘，要点「立即整理」才动，避免误删 */
    function capacityStat(chat) {
        const items = memoryItems(chat);
        const cap = capacityOf(chat);
        return {
            max: cap.max,
            topK: cap.topK,
            total: items.length,
            alive: items.filter(x => !x.it.forgotten).length,
            forgotten: items.filter(x => !!x.it.forgotten).length
        };
    }

    /* ---------------- 补织历史：把没总结过的区间也切成碎片 ---------------- */
    function backfill(chat, opts) {
        const o = opts || {};
        const h = historyOf(chat);
        const m = ensure(chat);
        if (!h.length) return { added: 0, total: m.fragments.length };
        if (o.clear) m.fragments = (m.fragments || []).filter(f => !f.auto);

        const covered = new Uint8Array(h.length + 1);
        ((chat && chat.memoryJournals) || []).forEach(j => {
            const r = (j && j.range) || {};
            const s = Math.max(1, Number(r.start) || 0);
            const e = Math.min(h.length, Number(r.end) || 0);
            for (let i = s; i <= e; i++) covered[i] = 1;
        });

        const size = Math.max(4, parseInt(o.chunk, 10) || 12);
        const exist = new Set((m.fragments || []).filter(f => f.auto).map(f => f.start + '-' + f.end));
        let added = 0;
        let i = 1;
        while (i <= h.length) {
            if (covered[i]) { i++; continue; }
            const s = i;
            while (i <= h.length && !covered[i]) i++;
            const e = i - 1;
            for (let a = s; a <= e; a += size) {
                const b = Math.min(e, a + size - 1);
                const stamp = a + '-' + b;
                if (exist.has(stamp)) continue;
                const tmp = { start: a, end: b };
                const text = turnsOf(chat, tmp).map(t => t.text).join('');
                if (!text) continue;
                m.fragments.push({
                    id: 'frag_auto_' + a + '_' + b,
                    jid: null, auto: true,
                    start: a, end: b, count: b - a + 1,
                    sig: 'auto', createdAt: Date.now(), updatedAt: 0,
                    pinned: false, muted: false
                });
                exist.add(stamp);
                added++;
            }
        }
        m.fragments.sort((x, y) => x.start - y.start);
        if (added) m.updatedAt = Date.now();
        return { added: added, total: m.fragments.length };
    }

    /* ---------------- 诊断 ---------------- */
    function diagnose(chat) {
        const issues = [];
        const m = ensure(chat);
        const st = stats(chat);
        const cfg = embCfg();
        const vs = vectorStatus(chat);
        if (st.journals > 0 && st.fragments === 0) {
            issues.push({ level: 'warn', text: '有 ' + st.journals + ' 篇总结但一段原文碎片都没有：可能都是手写总结，或这些区间的聊天记录已被清空。' });
        }
        if (st.mode !== 'traditional' && !cfg) {
            issues.push({ level: 'warn', text: '已经是「' + (st.mode === 'summary' ? '总结向量' : '向量记忆') + '」，但还没配 Embedding API，语义检索不会生效。' });
        }
        if (cfg && vs.pending > 0) {
            issues.push({ level: 'info', text: '还有 ' + vs.pending + ' 条记忆没算向量，点「立即向量化」补齐。' });
        }
        if (m.vec && m.vec.model && cfg && m.vec.model !== cfg.model) {
            issues.push({ level: 'warn', text: '向量模型换过了（旧 ' + m.vec.model + ' → 新 ' + cfg.model + '），旧向量已作废，需要重新向量化。' });
        }
        if (st.messages > 60 && st.coverage < 70) {
            issues.push({ level: 'info', text: '原文覆盖率只有 ' + st.coverage + '%：很多聊天还没被总结，可以「补织历史」把它们也变成可检索的碎片。' });
        }
        if ((m.facts || []).length === 0) {
            issues.push({ level: 'info', text: '还没有长期事实：建议在「长期事实」里手动加，或从最近的总结里提炼一次。' });
        }
        if (!m.self || !(m.self.you || m.self.me || m.self.growth)) {
            issues.push({ level: 'info', text: '还没有自我认知：可以在「自我认知」里生成一次，让角色记得自己怎么看这段关系。' });
        }
        const auto = (m.fragments || []).filter(f => f.auto).length;
        if (auto) issues.push({ level: 'info', text: '已补织 ' + auto + ' 段（不属于任何总结的聊天区间）。' });
        const ext = (m.ext || []);
        if (ext.length) {
            const c = ext.filter(x => x.src === 'call').length;
            const mo = ext.filter(x => x.src === 'moment').length;
            issues.push({ level: 'info', text: '已收进其他界面的记忆：通话 ' + c + ' 条、朋友圈 ' + mo + ' 条（和聊天共用同一套检索）。' });
        }
        if (st.tmomentJournals) issues.push({ level: 'info', text: '线下「此时此刻」已经写进来 ' + st.tmomentJournals + ' 条记忆。' });
        const cap = capacityStat(chat);
        if (cap.max && cap.total > cap.max) {
            issues.push({ level: 'warn', text: '记忆条数 ' + cap.total + ' 条，已超过设定上限 ' + cap.max + ' 条，点「按容量整理」会淡忘最不重要的那些。' });
        }
        if (cap.forgotten) {
            issues.push({ level: 'info', text: '有 ' + cap.forgotten + ' 条因为超出容量被淡忘（不再参与回忆，但没删），可以一键恢复。' });
        }
        return { stats: st, vector: vs, issues: issues, capacity: cap };
    }

    /* 记忆方式的读写 */
    function getMode(chat) {
        const m = ensure(chat);
        return (m && m.mode) || 'traditional';
    }
    function setMode(chat, mode) {
        const m = ensure(chat);
        m.mode = ['traditional', 'summary', 'vector'].includes(mode) ? mode : 'traditional';
        m.updatedAt = Date.now();
        return m.mode;
    }

    window.MemoryCore = {
        version: META_V,
        ensure, syncChat, syncAll, boot, stats, search, turnsOf, textOf, getMode, setMode,
        retrieve, lastUserText,
        /* 步骤三：向量 */
        embCfg, rerankCfg, embedTexts, vectorizeChat, semanticSearch, vectorStatus, clearVec,
        warmRecall, cachedRecall, packVec, unpackVec,
        /* 步骤四：事实 / 自我 / 补织 / 诊断 */
        addFact, removeFact, setFactFlag, factsForPrompt,
        FACT_CATS, FACT_CAT_KEYS, factCatOf, cycleFactCat, confirmFact, restoreFact, sweepFacts, factsFaded, factsCatStat,
        setSelf, selfBlock, backfill, diagnose, keyOfFrag,
        editFact, rebuildSelf, restoreSelf, clearSelf,
        ingestSources, searchAll, setMood, moodCfg, setMoodCfg, noteSummaryMood,
        autoSumCfg, setAutoSumCfg, autoSumDue,
        capacityOf, setCapacity, applyForget, restoreForgotten, capacityStat,
        journalMetaOf, setJournalMeta, journalMetaTag,
        /* 分层：大总结 / 子总结 */
        journalsOf, journalLevel, isBigJournal, childrenOf, parentOf, orphansOf,
        linkBigJournal, unlinkBigJournal, makeBigJournal, periodRangeOf, periodCandidates,
        bigJournalsOf, bigSummaryStat,
        reviewCfg, setReviewCfg, reviewDue, reviewSpanOf, noteReviewRun,
        followupsForPrompt, followupsBlock, addFollowup, setFollowup, removeFollowup, noteFollowupMentioned, FU_STATUS,
        bygonesOf, bygonesBlock, addBygone, setBygone, removeBygone,
        /* 时间线 + 约定 */
        addTimeline, removeTimeline, timelineOf, timelineBlock,
        addPromise, setPromise, removePromise, promisesOf, pendingPromises, promiseOverdue, promisesBlock, ingestMeta,
        allChats
    };
})();