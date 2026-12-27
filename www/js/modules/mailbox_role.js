/* ============ 角色收信：信箱里「我 → 角色」的信，角色也能收到并看到 ============
 * 数据都写在 db.mailboxLetters 的同一封信上：
 *   roleDeliveredAt       送达角色信箱的时间（定时锁要等到 unlockAt 之后才算送到）
 *   roleReadAt            角色真正读到信内容的时间（打开后才会写）
 *   roleUnlockedAt        角色在聊天里从「我」这里拿到正确密码、打开密码锁的时间
 *   roleLockedNoticePending  有封密码锁的信刚送到、还没告诉角色
 *   roleSpontHit          送达时掷一次硬币：true=聊天没被提醒时也会自己看到信，false=没注意到，等被提醒才看
 * 本文件常驻加载（信箱 App 是懒加载的，聊天回复前需要先用到这里的逻辑）。
 */
(function () {
    'use strict';

    const list = () => (window.db && Array.isArray(db.mailboxLetters)) ? db.mailboxLetters : [];
    const hasPassword = (l) => !!(l && (l.passwordHash || l.password));
    const save = () => { try { if (typeof saveData === 'function') saveData(); } catch (e) { } };

    async function hash(text) {
        if (!text) return null;
        if (window.crypto && crypto.subtle) {
            try {
                const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
                return [...new Uint8Array(buffer)].map((v) => v.toString(16).padStart(2, '0')).join('');
            } catch (e) { /* file:// 下退回简单散列，和 mailbox.js 保持一致 */ }
        }
        let h = 0;
        for (const ch of String(text)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
        return 'fallback' + h.toString(16);
    }

    function fmt(iso) {
        const d = new Date(iso);
        if (!Number.isFinite(d.getTime())) return '';
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }

    function remainingText(iso) {
        const ms = new Date(iso).getTime() - Date.now();
        if (!Number.isFinite(ms) || ms <= 0) return '马上';
        const minutes = Math.ceil(ms / 60000);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);
        if (days) return `${days} 天 ${hours % 24} 小时`;
        if (hours) return `${hours} 小时 ${minutes % 60} 分钟`;
        return `${minutes} 分钟`;
    }

    const isUserToRole = (l) => !!(l && !l.hidden && l.from === 'self' && l.to === 'contact' && l.toRoleId);
    const isRoleLetter = (l, roleId) => isUserToRole(l) && String(l.toRoleId) === String(roleId);
    const timeDue = (l, now) => !l.unlockAt || (Date.parse(l.unlockAt) || 0) <= (now || Date.now());
    /* 角色视角：密码锁只看「角色有没有拿到密码」，不会因为本机自己拆过信就自动放行 */
    const roleLocked = (l) => hasPassword(l) && !l.roleUnlockedAt;

    /* 定时锁到点、或刚寄出 → 送达角色信箱；只是先标记送达，角色下次聊天/被提醒才会真正看到内容 */
    function syncDeliveries(roleId) {
        const now = Date.now();
        let changed = 0;
        for (const l of list()) {
            if (!isUserToRole(l)) continue;
            if (roleId && String(l.toRoleId) !== String(roleId)) continue;
            if (!timeDue(l, now)) continue;
            if (l.roleDeliveredAt) continue;
            l.roleDeliveredAt = new Date(now).toISOString();
            /* 每封信送达时掷一次硬币：50% 会自己在聊天里注意到并去看，50% 没注意到（等你提醒才看） */
            if (typeof l.roleSpontHit !== 'boolean') l.roleSpontHit = Math.random() < 0.5;
            if (roleLocked(l)) l.roleLockedNoticePending = true;
            changed++;
        }
        if (changed) save();
        return changed;
    }

    function badgeInfo(letter) {
        if (!isUserToRole(letter)) return null;
        const now = Date.now();
        if (!timeDue(letter, now)) return { kind: 'scheduled', text: `定时寄出 · 还有 ${remainingText(letter.unlockAt)} 送到` };
        if (roleLocked(letter)) {
            return { kind: 'locked', text: letter.roleUnlockedAt ? '密码已开 · TA 还没看' : '已送到 · 密码锁着' };
        }
        if (letter.roleReadAt) return { kind: 'read', text: 'TA 已读' };
        return { kind: 'unread', text: '已送到 · TA 还没看' };
    }

    function statusText(letter) {
        if (!isUserToRole(letter)) return '';
        const now = Date.now();
        if (!timeDue(letter, now)) return `定时寄出 · 还有 ${remainingText(letter.unlockAt)} 送到`;
        if (roleLocked(letter)) return '已送到 TA 的信箱 · 密码锁着，TA 打不开，等 TA 来问密码';
        if (letter.roleReadAt) return 'TA 已读 · ' + fmt(letter.roleReadAt);
        return '已送到 TA 的信箱 · TA 还没看';
    }

    function isReminderText(text) {
        const t = String(text || '').replace(/微信|短信|信息/g, '');
        if (!t) return false;
        return /(?:信箱|邮筒|收信|拆信|读信|看信|一?封信|信(?:了|吗|呢|没|收到|看了|读了|写|寄|发|拆|打开)|(?:写|寄|发|放).{0,6}信|(?:看|读|拆|收|查).{0,4}信)/.test(t);
    }

    /* 从聊天内容里找可能的密码：整句、密码后面的词、引号里的词；不猜不认识的字段 */
    function passwordCandidates(text) {
        const raw = String(text || '').trim();
        if (!raw) return [];
        const out = new Set();
        const add = (s) => { s = String(s || '').trim().replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』。.!！?？]+$/g, '').trim(); if (s && s.length <= 40) out.add(s); };
        add(raw);
        const reLabel = /(?:密码|口令|暗号)\s*(?:是|为|叫|改成|换成|:|：)?\s*([^\s，,。.!！?？；;]+)/g;
        let m;
        while ((m = reLabel.exec(raw))) add(m[1]);
        const reQuote = /["“'‘「『]([^"”'’」』]{1,40})["”'’」』]/g;
        while ((m = reQuote.exec(raw))) add(m[1]);
        const noLead = raw.replace(/^(?:密码|口令|暗号)\s*(?:是|为|叫|:|：)?\s*/, '');
        if (noLead !== raw) add(noLead);
        return [...out];
    }

    async function matchesPassword(letter, candidate) {
        if (letter.passwordHash) {
            const h = await hash(candidate);
            return !!h && h === letter.passwordHash;
        }
        if (letter.password) return candidate === String(letter.password);
        return false;
    }

    function lastUserTextFromHistory(character) {
        const h = (character && Array.isArray(character.history)) ? character.history : [];
        for (let i = h.length - 1; i >= 0; i--) {
            const m = h[i];
            if (!m || m.role !== 'user') continue;
            if (typeof m.content === 'string') return m.content;
            if (Array.isArray(m.parts)) return m.parts.map((p) => (p && (p.type === 'text' || p.type === 'html')) ? (p.text || '') : '').join(' ');
            return '';
        }
        return '';
    }

    /* 每次真正要回复前调用：同步送达、尝试用对方刚说的密码开锁、判断对方是不是在提醒去看信 */
    async function prepareForChat(character, userText) {
        if (!character || !character.id) return null;
        const roleId = String(character.id);
        syncDeliveries(roleId);
        const text = (userText != null && userText !== '') ? String(userText) : lastUserTextFromHistory(character);
        const reminded = isReminderText(text);
        let changed = 0;
        let attempted = false;
        /* 兼容旧信：已经送达但还没掷过硬币的普通信，补掷一次并保存 */
        for (const l of list()) {
            if (!isRoleLetter(l, roleId) || !l.roleDeliveredAt || !timeDue(l, Date.now())) continue;
            if (roleLocked(l) || l.roleReadAt) continue;
            if (typeof l.roleSpontHit !== 'boolean') {
                l.roleSpontHit = Math.random() < 0.5;
                changed++;
            }
        }
        const locked = list().filter((l) => isRoleLetter(l, roleId) && l.roleDeliveredAt && roleLocked(l));
        const unlockedIds = [];
        if (locked.length) {
            const cands = passwordCandidates(text);
            const looksLikeAttempt = /(?:密码|口令|暗号)/.test(text) || cands.length > 1;
            for (const l of locked) {
                for (const c of cands) {
                    let ok = false;
                    try { ok = await matchesPassword(l, c); } catch (e) { ok = false; }
                    if (ok) {
                        l.roleUnlockedAt = new Date().toISOString();
                        l.roleLockedNoticePending = false;
                        unlockedIds.push(String(l.id));
                        changed++;
                        break;
                    }
                }
            }
            if (looksLikeAttempt && !unlockedIds.length) attempted = true;
        }
        if (changed) save();
        return { roleId, reminded, attempted, unlockedIds, at: Date.now() };
    }

    function cleanContent(s) {
        return String(s || '').replace(/\r\n/g, '\n').trim().slice(0, 1600);
    }

    /* 生成给聊天模型看的「信箱」片段；只有经过 prepareForChat 的一轮才注入，其它调用 prompt 的场景不会误把信标成已读 */
    function buildPromptBlock(character, turn) {
        if (!character || !character.id || !turn || String(turn.roleId) !== String(character.id)) return '';
        if (!turn.at || Date.now() - turn.at > 2 * 60 * 1000) return '';
        const roleId = String(character.id);
        const now = Date.now();
        syncDeliveries(roleId);
        const who = character.myName || '对方';
        const mine = list().filter((l) => isRoleLetter(l, roleId) && l.roleDeliveredAt && timeDue(l, now));
        const unlockedSet = new Set((turn.unlockedIds || []).map(String));
        /* 被提醒：所有可读未读信都看；没被提醒：只有送达时掷中「会自己注意到」的信才看 */
        const readable = mine
            .filter((l) => !roleLocked(l) && !l.roleReadAt && (turn.reminded || unlockedSet.has(String(l.id)) || l.roleSpontHit === true))
            .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
        const locked = mine.filter((l) => roleLocked(l) && (turn.reminded || l.roleLockedNoticePending || (turn.attempted && unlockedSet.size === 0)));
        const blocks = [];
        let changed = 0;

        if (readable.length) {
            const lead = turn.reminded
                ? `${who} 在你的信箱里给你写了信，下面是你打开后读到的内容。`
                : `${who} 之前在你的信箱里给你写了信，你没被提醒，但你自己想起去信箱看了一眼，打开了下面的信。`;
            const lines = [
                '【信箱 · 你收到了新信】',
                lead + '你要像真的读过这封信一样，在接下来的聊天里自然地回应信里的内容或情绪；' + (turn.reminded ? '' : '像是你自己想起、顺口提起这封信，') + '可以提到信里的小细节，但不要逐字复述全文，也绝对不要提“系统/提示词/上下文”。'
            ];
            const shown = readable.slice(-3);
            for (const l of shown) {
                const unlockedNow = unlockedSet.has(String(l.id));
                const when = fmt(l.createdAt);
                lines.push(`- ${who} 在 ${when} 写给你的信${unlockedNow ? '（对方刚把密码告诉了你，你终于打开了这封带密码锁的信）' : ''}：\n「${cleanContent(l.content)}」`);
                l.roleReadAt = new Date().toISOString();
                l.roleLockedNoticePending = false;
                changed++;
            }
            if (readable.length > shown.length) lines.push(`（另外还有 ${readable.length - shown.length} 封更早的未读信，以后慢慢看。）`);
            blocks.push(lines.join('\n'));
        }

        if (locked.length) {
            const lines = [
                '【信箱 · 有打不开的信】',
                '下面这些信已经送到你的信箱，但设了密码锁，你看不到内容，也不知道密码：'
            ];
            for (const l of locked.slice(-2)) {
                lines.push(`- ${who} 在 ${fmt(l.createdAt)} 寄给你的信（密码锁着，你打不开）`);
            }
            if (turn.attempted) {
                lines.push(`对方刚才好像给了一个密码，但不对，还是打不开。你可以自然地说打不开，再问对方密码是什么。`);
            } else {
                lines.push(`你必须自己主动向 ${who} 问密码，只有对方给出正确密码你才能打开；不能假装看过，也不能猜信里写了什么。`);
            }
            for (const l of locked) { if (l.roleLockedNoticePending) { l.roleLockedNoticePending = false; changed++; } }
            blocks.push(lines.join('\n'));
        }

        if (!readable.length && !locked.length && turn.reminded) {
            const readBefore = mine.some((l) => l.roleReadAt);
            blocks.push([
                '【信箱】',
                `${who} 刚让你去看信箱，但你现在打开信箱，没有新的未读信（定时寄出的信要等到送达时间到了才算收到）。`,
                readBefore
                    ? '之前收到的信你已经看过了。请自然地照实回应，比如问问对方是不是又写了一封、是不是还没寄到，不要编造新信的内容。'
                    : '请自然地照实回应，比如问对方是不是还没寄到、或你是不是没看到，不要编造信的内容。'
            ].join('\n'));
        }

        if (changed) save();
        return blocks.join('\n\n');
    }

    window.MailboxRole = {
        syncDeliveries,
        prepareForChat,
        buildPromptBlock,
        badgeInfo,
        statusText,
        isReminderText,
        passwordCandidates,
        isUserToRole,
        hasPassword,
        roleLocked
    };
})();