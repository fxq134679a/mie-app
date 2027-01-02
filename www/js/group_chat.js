// --- 群聊系统逻辑 (js/group_chat.js) ---

let gossipUnreadMap = {};

function escapeGossipHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
}

/* 群管理（仅 PHONE 模式）：管理员列表与系统提示 */
function isPhoneGroupAdminUi() {
    if (typeof document !== 'undefined' && document.body) {
        if (document.body.classList.contains('a-mode') || document.body.classList.contains('c-mode')) return false;
    }
    if (typeof db !== 'undefined' && db && (db.uiMode === 'a' || db.uiMode === 'c')) return false;
    return true;
}

function getGroupAdminIds(group) {
    if (!group) return [];
    const members = Array.isArray(group.members) ? group.members : [];
    const validIds = new Set(members.filter(Boolean).map(m => m && m.id).filter(Boolean));
    const seen = new Set();
    const clean = [];
    (Array.isArray(group.adminIds) ? group.adminIds : []).forEach(id => {
        if (typeof id === 'string' && validIds.has(id) && !seen.has(id)) {
            seen.add(id);
            clean.push(id);
        }
    });
    if (Array.isArray(group.adminIds) && (clean.length !== group.adminIds.length || clean.some((id, i) => id !== group.adminIds[i]))) {
        group.adminIds = clean;
    }
    return clean;
}

function groupMemberIsAdmin(group, memberId) {
    return getGroupAdminIds(group).includes(memberId);
}
window.isPhoneGroupAdminUi = isPhoneGroupAdminUi;
window.getGroupAdminIds = getGroupAdminIds;
window.groupMemberIsAdmin = groupMemberIsAdmin;

/* 群公告历史与自动更新（仅 PHONE 模式） */
const GROUP_NOTICE_HISTORY_LIMIT = 30;
const GROUP_NOTICE_AUTO_COOLDOWN_MS = 10 * 60 * 1000;
function getGroupNoticeHistory(group) {
    if (!group || !Array.isArray(group.noticeHistory)) return [];
    const clean = [];
    group.noticeHistory.forEach(entry => {
        if (!entry) return;
        const content = String(entry.content == null ? '' : entry.content).trim();
        if (!content) return;
        clean.push({
            id: entry.id || ('gnh_' + clean.length),
            content: content,
            time: Number(entry.time) || 0,
            by: String(entry.by || '').trim(),
            replacedAt: Number(entry.replacedAt) || 0,
            replacedBy: String(entry.replacedBy || '').trim()
        });
    });
    return clean;
}
function pushGroupNoticeHistory(group, content, meta) {
    if (!group) return;
    const text = String(content == null ? '' : content).trim();
    if (!text) return;
    const m = meta || {};
    const list = Array.isArray(group.noticeHistory) ? group.noticeHistory.slice() : [];
    list.unshift({
        id: 'gnh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        content: text,
        time: Number(m.time) || Date.now(),
        by: String(m.by || '').trim(),
        replacedAt: Number(m.replacedAt) || Date.now(),
        replacedBy: String(m.replacedBy || '').trim()
    });
    group.noticeHistory = list.slice(0, GROUP_NOTICE_HISTORY_LIMIT);
}
function formatGroupNoticeTime(ts) {
    const n = Number(ts) || 0;
    if (!n) return '';
    const d = new Date(n);
    if (isNaN(d.getTime())) return '';
    const p = v => String(v).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function updateGroupNoticeHistoryEntry(group) {
    const entry = document.getElementById('group-notice-history-entry');
    const count = document.getElementById('group-notice-history-count');
    const show = isPhoneGroupAdminUi() && !!group;
    if (entry) entry.style.display = show ? 'flex' : 'none';
    if (count) {
        const n = show ? getGroupNoticeHistory(group).length : 0;
        count.textContent = n > 0 ? `${n} 条` : '';
    }
}
window.getGroupNoticeHistory = getGroupNoticeHistory;
window.pushGroupNoticeHistory = pushGroupNoticeHistory;
window.formatGroupNoticeTime = formatGroupNoticeTime;

/* 群禁言（仅 PHONE 模式）：群主/管理员可禁言成员，禁言期间不能发言 */
const GROUP_MUTE_DURATION_OPTIONS = [
    { key: '10m', label: '10分钟', ms: 10 * 60 * 1000 },
    { key: '1h', label: '1小时', ms: 60 * 60 * 1000 },
    { key: '12h', label: '12小时', ms: 12 * 60 * 60 * 1000 },
    { key: '1d', label: '1天', ms: 24 * 60 * 60 * 1000 },
    { key: '7d', label: '7天', ms: 7 * 24 * 60 * 60 * 1000 },
    { key: '30d', label: '30天', ms: 30 * 24 * 60 * 60 * 1000 }
];
const GROUP_MUTE_HISTORY_LIMIT = 30;
function getGroupMuteDurationOptions() {
    return GROUP_MUTE_DURATION_OPTIONS.map(o => ({ key: o.key, label: o.label, ms: o.ms }));
}
function formatGroupMuteDuration(ms) {
    const n = Number(ms) || 0;
    const exact = GROUP_MUTE_DURATION_OPTIONS.find(o => o.ms === n);
    if (exact) return exact.label;
    if (n >= 86400000) {
        const d = Math.floor(n / 86400000);
        return `${d}天`;
    }
    if (n >= 3600000) {
        const h = Math.floor(n / 3600000);
        return `${h}小时`;
    }
    if (n >= 60000) {
        const m = Math.floor(n / 60000);
        return `${m}分钟`;
    }
    return '1分钟';
}
function formatGroupMuteRemaining(ms) {
    const n = Math.max(0, Number(ms) || 0);
    if (n <= 0) return '0分钟';
    if (n < 60000) return '不到1分钟';
    const totalMin = Math.ceil(n / 60000);
    if (totalMin < 60) return `${totalMin}分钟`;
    const totalHours = Math.floor(totalMin / 60);
    const remMin = totalMin % 60;
    if (totalHours < 24) return remMin ? `${totalHours}小时${remMin}分钟` : `${totalHours}小时`;
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours ? `${days}天${remHours}小时` : `${days}天`;
}
function getGroupMutedMap(group) {
    if (!group) return {};
    if (!group.mutedMembers || typeof group.mutedMembers !== 'object' || Array.isArray(group.mutedMembers)) {
        group.mutedMembers = {};
    }
    return group.mutedMembers;
}
function normalizeGroupMuteEntry(memberId, raw) {
    if (!memberId || !raw || typeof raw !== 'object') return null;
    const until = Number(raw.until) || 0;
    if (!until) return null;
    const durationMs = Number(raw.durationMs) || 0;
    return {
        memberId: memberId,
        memberName: String(raw.memberName || '').trim(),
        startedAt: Number(raw.startedAt) || 0,
        until: until,
        durationMs: durationMs,
        durationLabel: String(raw.durationLabel || '').trim() || formatGroupMuteDuration(durationMs),
        byRole: raw.byRole === 'admin' ? 'admin' : 'owner',
        byName: String(raw.byName || '').trim() || (raw.byRole === 'admin' ? '管理员' : '群主'),
        byMemberId: String(raw.byMemberId || '').trim()
    };
}
function getGroupMemberMute(group, memberId, now) {
    if (!isPhoneGroupAdminUi() || !group || !memberId) return null;
    const map = getGroupMutedMap(group);
    const entry = normalizeGroupMuteEntry(memberId, map[memberId]);
    if (!entry) return null;
    const nowTs = (typeof now === 'number') ? now : Date.now();
    if (entry.until <= nowTs) return null;
    return Object.assign({}, entry, { remainingMs: entry.until - nowTs });
}
function getGroupMutedMembers(group, now) {
    if (!isPhoneGroupAdminUi() || !group) return [];
    const map = getGroupMutedMap(group);
    const nowTs = (typeof now === 'number') ? now : Date.now();
    const list = [];
    Object.keys(map).forEach(id => {
        const entry = getGroupMemberMute(group, id, nowTs);
        if (entry) list.push(entry);
    });
    return list;
}
function isGroupMemberMuted(group, memberId, now) {
    return !!getGroupMemberMute(group, memberId, now);
}
function getGroupMuteHistory(group) {
    if (!group || !Array.isArray(group.muteHistory)) return [];
    const clean = [];
    group.muteHistory.forEach(rec => {
        if (!rec || typeof rec !== 'object') return;
        const type = String(rec.type || '').trim();
        if (type !== 'mute' && type !== 'unmute' && type !== 'expire') return;
        clean.push({
            id: rec.id || ('gmh_' + clean.length),
            type: type,
            memberId: String(rec.memberId || ''),
            memberName: String(rec.memberName || '成员').trim() || '成员',
            durationLabel: String(rec.durationLabel || '').trim(),
            actorRole: rec.actorRole === 'admin' ? 'admin' : 'owner',
            actorName: String(rec.actorName || '').trim() || (rec.actorRole === 'admin' ? '管理员' : '群主'),
            time: Number(rec.time) || 0
        });
    });
    return clean;
}
function pushGroupMuteHistory(group, record) {
    if (!group || !record) return;
    const list = Array.isArray(group.muteHistory) ? group.muteHistory.slice() : [];
    list.unshift(Object.assign({
        id: 'gmh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    }, record));
    group.muteHistory = list.slice(0, GROUP_MUTE_HISTORY_LIMIT);
}
function formatGroupMuteActorLabel(byRole, byName) {
    return byRole === 'admin' ? `群管理员${byName || '管理员'}` : '群主';
}
function formatGroupMuteRecordText(record) {
    if (!record) return '';
    const actor = formatGroupMuteActorLabel(record.actorRole, record.actorName);
    const name = record.memberName || '成员';
    const dur = record.durationLabel || '';
    if (record.type === 'mute') return `${actor}将${name}禁言了${dur}`;
    if (record.type === 'unmute') return `${actor}解除了${name}的禁言（原禁言时长：${dur}）`;
    if (record.type === 'expire') return `${name}的禁言已到期（禁言时长：${dur}）`;
    return '';
}
function makeGroupMuteSystemMessage(group, role, senderId, content) {
    return {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: role,
        content: content,
        parts: [{ type: 'text', text: content }],
        timestamp: Date.now(),
        senderId: senderId
    };
}
function muteGroupMember(group, memberId, durationMs, meta) {
    if (!group || !isPhoneGroupAdminUi()) return { ok: false, reason: 'mode' };
    const member = (Array.isArray(group.members) ? group.members : []).find(m => m && m.id === memberId);
    if (!member) return { ok: false, reason: 'no_member' };
    const ms = Number(durationMs) || 0;
    if (ms <= 0) return { ok: false, reason: 'bad_duration' };
    const m = meta || {};
    const byRole = m.byRole === 'admin' ? 'admin' : 'owner';
    const byName = byRole === 'admin' ? String(m.byName || m.by || '管理员').trim() : '群主';
    const byMemberId = byRole === 'admin' ? String(m.byMemberId || '').trim() : 'user_me';
    const durationLabel = String(m.durationLabel || '').trim() || formatGroupMuteDuration(ms);
    const memberName = member.groupNickname || member.realName || '成员';
    const now = Date.now();
    const map = getGroupMutedMap(group);
    const previous = normalizeGroupMuteEntry(memberId, map[memberId]);
    const entry = {
        memberId: memberId,
        memberName: memberName,
        startedAt: now,
        until: now + ms,
        durationMs: ms,
        durationLabel: durationLabel,
        byRole: byRole,
        byName: byName,
        byMemberId: byMemberId
    };
    map[memberId] = entry;
    pushGroupMuteHistory(group, {
        type: 'mute',
        memberId: memberId,
        memberName: memberName,
        durationLabel: durationLabel,
        actorRole: byRole,
        actorName: byName,
        time: now
    });
    const content = byRole === 'admin'
        ? `[群管理员${byName}将${memberName}禁言了${durationLabel}]`
        : `[群主将${memberName}禁言了${durationLabel}]`;
    const message = makeGroupMuteSystemMessage(group, byRole === 'admin' ? 'assistant' : 'user', byRole === 'admin' ? (byMemberId || 'user_me') : 'user_me', content);
    if (!Array.isArray(group.history)) group.history = [];
    group.history.push(message);
    return { ok: true, entry: entry, message: message, previous: previous, memberName: memberName, durationLabel: durationLabel };
}
function unmuteGroupMember(group, memberId, meta) {
    if (!group || !isPhoneGroupAdminUi()) return { ok: false, reason: 'mode' };
    if (!memberId) return { ok: false, reason: 'no_member' };
    const map = getGroupMutedMap(group);
    const existing = normalizeGroupMuteEntry(memberId, map[memberId]);
    const now = Date.now();
    if (!existing || existing.until <= now) {
        if (existing) delete map[memberId];
        return { ok: false, reason: 'not_muted' };
    }
    const member = (Array.isArray(group.members) ? group.members : []).find(m => m && m.id === memberId);
    const memberName = existing.memberName || (member && (member.groupNickname || member.realName)) || '成员';
    const durationLabel = existing.durationLabel || formatGroupMuteDuration(existing.durationMs);
    delete map[memberId];
    const m = meta || {};
    const byRole = m.byRole === 'admin' ? 'admin' : 'owner';
    const byName = byRole === 'admin' ? String(m.byName || m.by || '管理员').trim() : '群主';
    const byMemberId = byRole === 'admin' ? String(m.byMemberId || '').trim() : 'user_me';
    pushGroupMuteHistory(group, {
        type: 'unmute',
        memberId: memberId,
        memberName: memberName,
        durationLabel: durationLabel,
        actorRole: byRole,
        actorName: byName,
        time: now
    });
    const content = byRole === 'admin'
        ? `[群管理员${byName}解除了${memberName}的禁言，禁言时长${durationLabel}]`
        : `[群主解除了${memberName}的禁言，禁言时长${durationLabel}]`;
    const message = makeGroupMuteSystemMessage(group, byRole === 'admin' ? 'assistant' : 'user', byRole === 'admin' ? (byMemberId || 'user_me') : 'user_me', content);
    if (!Array.isArray(group.history)) group.history = [];
    group.history.push(message);
    return { ok: true, entry: existing, message: message, memberName: memberName, durationLabel: durationLabel };
}
function sweepExpiredGroupMutes(group, opts) {
    if (!group || !isPhoneGroupAdminUi()) return [];
    const map = getGroupMutedMap(group);
    const now = Date.now();
    const expired = [];
    Object.keys(map).forEach(memberId => {
        const entry = normalizeGroupMuteEntry(memberId, map[memberId]);
        if (!entry) { delete map[memberId]; return; }
        if (entry.until > now) return;
        delete map[memberId];
        const member = (Array.isArray(group.members) ? group.members : []).find(m => m && m.id === memberId);
        const memberName = entry.memberName || (member && (member.groupNickname || member.realName)) || '成员';
        const durationLabel = entry.durationLabel || formatGroupMuteDuration(entry.durationMs);
        pushGroupMuteHistory(group, {
            type: 'expire',
            memberId: memberId,
            memberName: memberName,
            durationLabel: durationLabel,
            actorRole: 'owner',
            actorName: '群主',
            time: entry.until || now
        });
        const content = `[${memberName}的禁言已到期，禁言时长${durationLabel}]`;
        const message = makeGroupMuteSystemMessage(group, 'system', 'system', content);
        if (!Array.isArray(group.history)) group.history = [];
        group.history.push(message);
        expired.push({ entry: entry, message: message, memberName: memberName, durationLabel: durationLabel });
    });
    return expired;
}
function updateGroupMemberTitleEntry(group) {
    const entry = document.getElementById('group-member-title-entry');
    const entryGroup = document.getElementById('group-member-title-group');
    const show = isPhoneGroupAdminUi() && !!group;
    if (entryGroup) entryGroup.style.display = show ? '' : 'none';
    if (entry) entry.style.display = show ? 'flex' : 'none';
    const count = document.getElementById('group-member-title-count');
    if (!count) return;
    const n = (show && typeof window.getGroupMemberTitleCount === 'function') ? window.getGroupMemberTitleCount(group) : 0;
    count.textContent = n > 0 ? `${n} 人已设置` : '';
}

function updateGroupMuteEntry(group) {
    const entry = document.getElementById('group-mute-entry');
    const count = document.getElementById('group-mute-count');
    const show = isPhoneGroupAdminUi() && !!group;
    if (entry) entry.style.display = show ? 'flex' : 'none';
    if (count) {
        const n = show ? getGroupMutedMembers(group).length : 0;
        count.textContent = n > 0 ? `${n} 人禁言中` : '';
    }
}
window.getGroupMuteDurationOptions = getGroupMuteDurationOptions;
window.formatGroupMuteDuration = formatGroupMuteDuration;
window.formatGroupMuteRemaining = formatGroupMuteRemaining;
window.getGroupMemberMute = getGroupMemberMute;
window.getGroupMutedMembers = getGroupMutedMembers;
window.isGroupMemberMuted = isGroupMemberMuted;
window.getGroupMuteHistory = getGroupMuteHistory;
window.formatGroupMuteRecordText = formatGroupMuteRecordText;
window.muteGroupMember = muteGroupMember;
window.unmuteGroupMember = unmuteGroupMember;
window.sweepExpiredGroupMutes = sweepExpiredGroupMutes;
window.updateGroupMuteEntry = updateGroupMuteEntry;

/* 群管理员根据聊天内容自动踢人/禁言（仅 PHONE 模式）：
   解析 AI 单独输出的 [群管理踢人|管理员真名|成员真名] / [群管理禁言|管理员真名|成员真名|时长]，
   权限、目标、冷却全部在这里二次校验，防止 AI 乱踢乱禁言 */
const GROUP_ADMIN_ACTION_COOLDOWN_MS = 5 * 60 * 1000;
const GROUP_MUTE_DURATION_ALIASES = {
    '10分': '10分钟', '十分钟': '10分钟',
    '1小时': '1小时', '一小时': '1小时', '60分钟': '1小时',
    '12小时': '12小时', '十二小时': '12小时',
    '1天': '1天', '一天': '1天', '24小时': '1天',
    '7天': '7天', '七天': '7天',
    '30天': '30天', '三十天': '30天', '1个月': '30天', '一个月': '30天', '1月': '30天'
};
function resolveGroupMuteOptionByLabel(label) {
    const raw = String(label == null ? '' : label).replace(/\s+/g, '').trim();
    if (!raw) return null;
    const normalized = GROUP_MUTE_DURATION_ALIASES[raw] || raw;
    return getGroupMuteDurationOptions().find(o => o.label === normalized || o.key === normalized) || null;
}
function parseGroupAdminKickCommand(content) {
    const raw = String(content == null ? '' : content).trim();
    const m = raw.match(/^\[群管(?:理)?踢人\s*[|｜]\s*([^|｜\[\]]+?)\s*[|｜]\s*([^|｜\[\]]+?)\]\s*$/);
    if (!m) return null;
    const adminName = m[1].trim();
    const targetName = m[2].trim();
    if (!adminName || !targetName) return null;
    return { adminName: adminName, targetName: targetName };
}
function parseGroupAdminMuteCommand(content) {
    const raw = String(content == null ? '' : content).trim();
    const m = raw.match(/^\[群管(?:理)?禁言\s*[|｜]\s*([^|｜\[\]]+?)\s*[|｜]\s*([^|｜\[\]]+?)\s*[|｜]\s*([^|｜\[\]]+?)\]\s*$/);
    if (!m) return null;
    const adminName = m[1].trim();
    const targetName = m[2].trim();
    const duration = m[3].trim();
    if (!adminName || !targetName || !duration) return null;
    return { adminName: adminName, targetName: targetName, duration: duration };
}
function getGroupAdminActionCooldownLeft(group, now) {
    const last = Number(group && group.adminActionAt || 0);
    const nowTs = (typeof now === 'number') ? now : Date.now();
    if (!last) return 0;
    const left = GROUP_ADMIN_ACTION_COOLDOWN_MS - (nowTs - last);
    return left > 0 ? left : 0;
}
function applyGroupAdminKickCommand(group, adminName, targetName, opts) {
    if (!group || !isPhoneGroupAdminUi()) return { ok: false, reason: 'mode' };
    const adminNameClean = String(adminName == null ? '' : adminName).trim();
    const targetNameClean = String(targetName == null ? '' : targetName).trim();
    if (!adminNameClean || !targetNameClean) return { ok: false, reason: 'bad_args' };
    const members = Array.isArray(group.members) ? group.members : [];
    const admin = members.find(m => m && (m.realName === adminNameClean || m.groupNickname === adminNameClean));
    if (!admin || !groupMemberIsAdmin(group, admin.id)) return { ok: false, reason: 'not_admin' };
    if (isGroupMemberMuted(group, admin.id)) return { ok: false, reason: 'admin_muted' };
    const target = members.find(m => m && (m.realName === targetNameClean || m.groupNickname === targetNameClean));
    if (!target) return { ok: false, reason: 'no_member' };
    if (target.id === admin.id) return { ok: false, reason: 'self' };
    if (groupMemberIsAdmin(group, target.id)) return { ok: false, reason: 'target_admin' };
    const now = Date.now();
    const cooldownMs = (opts && typeof opts.cooldownMs === 'number') ? opts.cooldownMs : GROUP_ADMIN_ACTION_COOLDOWN_MS;
    const last = Number(group.adminActionAt || 0);
    if (!(opts && opts.ignoreCooldown) && last && now - last < cooldownMs) {
        return { ok: false, reason: 'cooldown' };
    }
    const adminDisplayName = admin.groupNickname || admin.realName || adminNameClean;
    const targetDisplayName = target.groupNickname || target.realName || targetNameClean;
    try { if (typeof window.snapshotGroupMemberOnRemoval === 'function') window.snapshotGroupMemberOnRemoval(group, target); } catch (e) { /* ignore */ }
    group.members = members.filter(m => m && m.id !== target.id);
    if (group.memberTitles && target && target.id) delete group.memberTitles[target.id];
    if (Array.isArray(group.adminIds)) group.adminIds = group.adminIds.filter(id => id !== target.id);
    if (group.mutedMembers && typeof group.mutedMembers === 'object') delete group.mutedMembers[target.id];
    group.adminActionAt = now;
    const content = `[群管理员${adminDisplayName}已将${targetDisplayName}移出了群聊]`;
    const message = makeGroupMuteSystemMessage(group, 'assistant', admin.id, content);
    if (!Array.isArray(group.history)) group.history = [];
    group.history.push(message);
    return {
        ok: true,
        message: message,
        adminName: adminDisplayName,
        adminMemberId: admin.id,
        targetName: targetDisplayName,
        targetId: target.id
    };
}
function applyGroupAdminMuteCommand(group, adminName, targetName, durationInput, opts) {
    if (!group || !isPhoneGroupAdminUi()) return { ok: false, reason: 'mode' };
    const adminNameClean = String(adminName == null ? '' : adminName).trim();
    const targetNameClean = String(targetName == null ? '' : targetName).trim();
    if (!adminNameClean || !targetNameClean) return { ok: false, reason: 'bad_args' };
    const members = Array.isArray(group.members) ? group.members : [];
    const admin = members.find(m => m && (m.realName === adminNameClean || m.groupNickname === adminNameClean));
    if (!admin || !groupMemberIsAdmin(group, admin.id)) return { ok: false, reason: 'not_admin' };
    if (isGroupMemberMuted(group, admin.id)) return { ok: false, reason: 'admin_muted' };
    const target = members.find(m => m && (m.realName === targetNameClean || m.groupNickname === targetNameClean));
    if (!target) return { ok: false, reason: 'no_member' };
    if (target.id === admin.id) return { ok: false, reason: 'self' };
    const durOpt = resolveGroupMuteOptionByLabel(durationInput);
    if (!durOpt) return { ok: false, reason: 'bad_duration' };
    if (getGroupMemberMute(group, target.id)) return { ok: false, reason: 'already_muted' };
    const now = Date.now();
    const cooldownMs = (opts && typeof opts.cooldownMs === 'number') ? opts.cooldownMs : GROUP_ADMIN_ACTION_COOLDOWN_MS;
    const last = Number(group.adminActionAt || 0);
    if (!(opts && opts.ignoreCooldown) && last && now - last < cooldownMs) {
        return { ok: false, reason: 'cooldown' };
    }
    const adminDisplayName = admin.groupNickname || admin.realName || adminNameClean;
    const targetDisplayName = target.groupNickname || target.realName || targetNameClean;
    const res = muteGroupMember(group, target.id, durOpt.ms, {
        byRole: 'admin',
        byName: adminDisplayName,
        byMemberId: admin.id,
        durationLabel: durOpt.label
    });
    if (!res || !res.ok) return res || { ok: false, reason: 'mute_failed' };
    group.adminActionAt = now;
    return Object.assign({}, res, {
        adminName: adminDisplayName,
        adminMemberId: admin.id,
        targetName: targetDisplayName,
        targetId: target.id
    });
}
window.parseGroupAdminKickCommand = parseGroupAdminKickCommand;
window.parseGroupAdminMuteCommand = parseGroupAdminMuteCommand;
window.applyGroupAdminKickCommand = applyGroupAdminKickCommand;
window.applyGroupAdminMuteCommand = applyGroupAdminMuteCommand;

function gossipSessionKey(memberNames) {
    return encodeURIComponent(JSON.stringify([...(memberNames || [])].map(String).sort()));
}

function parseGossipSessionKey(sessionId) {
    try {
        const arr = JSON.parse(decodeURIComponent(String(sessionId || '')));
        return Array.isArray(arr) && arr.length === 2 ? arr.map(String) : null;
    } catch (e) {
        return null;
    }
}

function readGroupGossipUnread(group) {
    const map = group && group.gossipUnread;
    return (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
}
window.readGroupGossipUnread = readGroupGossipUnread;

function writeGroupGossipUnread(group) {
    if (!group) return {};
    if (!group.gossipUnread || typeof group.gossipUnread !== 'object' || Array.isArray(group.gossipUnread)) {
        group.gossipUnread = {};
    }
    return group.gossipUnread;
}

function clearGroupGossipUnread(group) {
    if (!group) return;
    group.gossipUnread = {};
    gossipUnreadMap = {};
    try { saveData(); } catch (e) { /* ignore */ }
}

function clearGroupGossipSessionUnread(group, sessionId) {
    const unread = readGroupGossipUnread(group);
    if (!sessionId || !unread[sessionId]) return;
    delete unread[sessionId];
    gossipUnreadMap = unread;
    try { saveData(); } catch (e) { /* ignore */ }
}

function syncGossipUnreadBadge(group) {
    const peekBtn = document.getElementById('peek-btn');
    const badge = document.getElementById('gossip-badge');
    const hasUnread = Object.values(readGroupGossipUnread(group)).some(count => Number(count) > 0);
    if (peekBtn) peekBtn.classList.toggle('has-unread', hasUnread);
    if (badge) badge.style.display = hasUnread ? 'block' : 'none';
}

/* 群公告：聊天页顶部展示 / 新公告未读红点 / 点开看全文后清除未读 */
let groupNoticeExpanded = false;
let groupNoticeChatId = '';
function renderGroupNoticeBanner(chat) {
    const banner = document.getElementById('group-notice-banner');
    if (!banner) return;
    if (!chat) {
        banner.style.display = 'none';
        banner.classList.remove('open', 'has-unread');
        groupNoticeChatId = '';
        groupNoticeExpanded = false;
        return;
    }
    if (groupNoticeChatId !== chat.id) {
        groupNoticeChatId = chat.id;
        groupNoticeExpanded = false;
    }
    const noticeText = String(chat.notice || '').trim();
    if (!chat.showNotice || !noticeText) {
        banner.style.display = 'none';
        banner.classList.remove('open', 'has-unread');
        groupNoticeExpanded = false;
        return;
    }
    const preview = document.getElementById('group-notice-preview');
    const body = document.getElementById('group-notice-body');
    if (preview) preview.textContent = noticeText.replace(/\s+/g, ' ');
    if (body) body.textContent = noticeText;
    banner.style.display = 'block';
    banner.classList.toggle('open', groupNoticeExpanded);
    banner.classList.toggle('has-unread', !!chat.noticeUnread);
}
window.renderGroupNoticeBanner = renderGroupNoticeBanner;

(function bindGroupNoticeBanner() {
    if (window.__groupNoticeBannerBound) return;
    window.__groupNoticeBannerBound = true;
    document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        const btn = e.target.closest('#group-notice-toggle');
        if (!btn || currentChatType !== 'group') return;
        const group = (db.groups || []).find(g => g.id === currentChatId);
        if (!group || !group.showNotice || !String(group.notice || '').trim()) return;
        groupNoticeExpanded = !groupNoticeExpanded;
        if (groupNoticeExpanded && group.noticeUnread) {
            group.noticeUnread = false;
            try { saveData(); } catch (err) { /* ignore */ }
        }
        renderGroupNoticeBanner(group);
    });
})();

function setupGroupChatSystem() {
    const createGroupForm = document.getElementById('create-group-form');
    const groupSettingsForm = document.getElementById('group-settings-form');
    const createGroupModal = document.getElementById('create-group-modal');
    const memberSelectionList = document.getElementById('member-selection-list');
    const groupNameInput = document.getElementById('group-name-input');
    const groupMembersListContainer = document.getElementById('group-members-list-container');
    const addMemberActionSheet = document.getElementById('add-member-actionsheet');
    const editGroupMemberModal = document.getElementById('edit-group-member-modal');
    const editGroupMemberForm = document.getElementById('edit-group-member-form');
    const inviteExistingMemberBtn = document.getElementById('invite-existing-member-btn');
    const createNewMemberBtn = document.getElementById('create-new-member-btn');
    const inviteMemberModal = document.getElementById('invite-member-modal');
    const inviteMemberSelectionList = document.getElementById('invite-member-selection-list');
    const confirmInviteBtn = document.getElementById('confirm-invite-btn');
    const createMemberForGroupModal = document.getElementById('create-member-for-group-modal');
    const createMemberForGroupForm = document.getElementById('create-member-for-group-form');
    const groupRecipientSelectionModal = document.getElementById('group-recipient-selection-modal');
    const groupRecipientSelectionList = document.getElementById('group-recipient-selection-list');
    const confirmGroupRecipientBtn = document.getElementById('confirm-group-recipient-btn');
    const cancelGroupRecipientBtn = document.getElementById('group-recipient-cancel-btn');
    const closeGroupRecipientBtn = document.getElementById('group-recipient-close-btn');
    const peekBtn = document.getElementById('peek-btn');

    if (peekBtn) {
        peekBtn.addEventListener('click', () => {
            if (currentChatType !== 'group') return;
            const group = db.groups.find(g => g.id === currentChatId);
            const overlay = document.getElementById('private-chat-overlay');
            overlay.classList.add('visible');
            // 打开时清除当前群的未读状态
            clearGroupGossipUnread(group);
            syncGossipUnreadBadge(group);
            renderPrivateChatMonitor();
        });
    }

    if (createGroupForm) {
        createGroupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const selectedMemberIds = Array.from(memberSelectionList.querySelectorAll('.chkbox.on')).map(box => box.dataset.id);
            const groupName = groupNameInput.value.trim();
            // if (selectedMemberIds.length < 1) return showToast('请至少选择一个群成员。'); // 允许创建空群
            if (!groupName) return showToast('请输入群聊名称。');
            const firstChar = db.characters.length > 0 ? db.characters[0] : null;
            const newGroup = {
                id: `group_${Date.now()}`,
                name: groupName,
                avatar: 'https://i.postimg.cc/fTLCngk1/image.jpg',
                me: {
                    nickname: (firstChar && firstChar.myName) ? firstChar.myName : 'user',
                    persona: firstChar ? firstChar.myPersona : '',
                    avatar: firstChar ? firstChar.myAvatar : 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg'
                },
                members: selectedMemberIds.map(charId => {
                    const char = db.characters.find(c => c.id === charId);
                    return {
                        id: `member_${char.id}`,
                        originalCharId: char.id,
                        realName: char.realName,
                        groupNickname: char.remarkName,
                        persona: char.persona,
                        avatar: char.avatar
                    };
                }),
                theme: 'white_pink',
                maxMemory: 100,
                chatBg: '',
                history: [],
                isPinned: false,
                unreadCount: 0,
                useCustomBubbleCss: false,
                customBubbleCss: '',
                worldBookIds: [],
                allowGossip: false,
                privateSessions: {}
            };
            db.groups.push(newGroup);
            await saveData();
            renderChatList();
            createGroupModal.classList.remove('visible');
            showToast(`群聊“${groupName}”创建成功！`);
        });
    }

    if (groupSettingsForm) {
        groupSettingsForm.addEventListener('submit', e => {
            e.preventDefault();
            saveGroupSettingsFromSidebar();
        });
    }

    // --- 手动保存：群聊设置改动先挂起（标脏），点右上角「保存」才写入 ---
    const groupAutoSaveInputs = [
        'setting-group-name', 'setting-group-my-nickname', 'setting-group-my-persona',
        'setting-group-max-memory', 'setting-group-custom-bubble-css', 'setting-group-notice',
        'setting-group-a-custom-bubble-css'
    ];
    groupAutoSaveInputs.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        ['input', 'blur'].forEach(evt => el.addEventListener(evt, () => markGroupSettingsDirty()));
    });

    const groupAutoSaveChanges = [
        'setting-group-theme-color', 'setting-group-use-custom-css', 'setting-group-a-use-custom-css',
        'setting-group-bubble-dn-auto', 'setting-group-show-timestamp', 'setting-group-timestamp-style',
        'setting-group-title-layout', 'setting-group-show-notice', 'setting-group-allow-gossip',
        'setting-group-bilingual-mode', 'setting-group-bilingual-style',
        'setting-group-exclusive-api-enabled', 'setting-group-exclusive-api-preset-select',
        'setting-group-exclusive-api-model', 'setting-group-auto-voice', 'setting-group-user-voice-enabled',
        'setting-group-auto-gen-voice'
    ];
    groupAutoSaveChanges.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => markGroupSettingsDirty());
    });

    const showGroupNoticeCheckbox = document.getElementById('setting-group-show-notice');
    const groupNoticeTextarea = document.getElementById('setting-group-notice');
    if (showGroupNoticeCheckbox && groupNoticeTextarea) {
        showGroupNoticeCheckbox.addEventListener('change', (e) => {
            groupNoticeTextarea.disabled = !e.target.checked;
        });
    }

    const useGroupCustomCssCheckbox = document.getElementById('setting-group-use-custom-css'),
        groupCustomCssTextarea = document.getElementById('setting-group-custom-bubble-css'),
        resetGroupCustomCssBtn = document.getElementById('reset-group-custom-bubble-css-btn'),
        groupPreviewBox = document.getElementById('group-bubble-css-preview');
        
    if (useGroupCustomCssCheckbox) {
        useGroupCustomCssCheckbox.addEventListener('change', (e) => {
            groupCustomCssTextarea.disabled = !e.target.checked;
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) {
                const theme = colorThemes[group.theme || 'white_pink'];
                updateBubbleCssPreview(groupPreviewBox, groupCustomCssTextarea.value, !e.target.checked, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
            }
        });
    }
    if (groupCustomCssTextarea) {
        groupCustomCssTextarea.addEventListener('input', (e) => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group && useGroupCustomCssCheckbox.checked) {
                const theme = colorThemes[group.theme || 'white_pink'];
                updateBubbleCssPreview(groupPreviewBox, e.target.value, false, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
            }
        });
    }
    // 自动切换日夜主题：关闭后点该行折叠/展开「固定日间 / 夜间」
    if (typeof bindBubbleDnControls === 'function') {
        bindBubbleDnControls('group', () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (typeof markGroupSettingsDirty === 'function') markGroupSettingsDirty();
            if (!group) return;
            const theme = colorThemes[group.theme || 'white_pink'];
            updateBubbleCssPreview(groupPreviewBox, groupCustomCssTextarea.value, !useGroupCustomCssCheckbox.checked, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
        });
    }
    if (resetGroupCustomCssBtn) {
        resetGroupCustomCssBtn.addEventListener('click', () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) {
                groupCustomCssTextarea.value = '';
                useGroupCustomCssCheckbox.checked = false;
                groupCustomCssTextarea.disabled = true;
                pendingGroupBubbleReset = true;
                const theme = colorThemes[group.theme || 'white_pink'];
                updateBubbleCssPreview(groupPreviewBox, '', true, theme);
                markGroupSettingsDirty();
            }
        });
    }

    const groupAvatarUpload = document.getElementById('setting-group-avatar-upload');
    if (groupAvatarUpload) {
        groupAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    if (db.groups.find(g => g.id === currentChatId)) {
                        document.getElementById('setting-group-avatar-preview').src = compressedUrl;
                        markGroupSettingsDirty(); /* 等点右上角保存才写入 */
                    }
                } catch (error) {
                    showToast('群头像压缩失败，请重试');
                }
            }
        });
    }

    const groupChatBgUpload = document.getElementById('setting-group-chat-bg-upload');
    if (groupChatBgUpload) {
        groupChatBgUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {
                        quality: 0.85,
                        maxWidth: 1080,
                        maxHeight: 1920
                    });
                    const group = db.groups.find(g => g.id === currentChatId);
                    if (group) {
                        pendingGroupChatBg = compressedUrl;
                        markGroupSettingsDirty();
                        e.target.value = '';
                    }
                } catch (error) {
                    showToast('群聊背景压缩失败，请重试');
                }
            }
        });
    }

    const resetGroupChatBgBtn = document.getElementById('reset-group-chat-bg-btn');
    if (resetGroupChatBgBtn) {
        resetGroupChatBgBtn.addEventListener('click', () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (group) {
                pendingGroupChatBg = '';
                markGroupSettingsDirty();
            }
        });
    }

    const clearGroupHistoryBtn = document.getElementById('clear-group-chat-history-btn');
    if (clearGroupHistoryBtn) {
        clearGroupHistoryBtn.addEventListener('click', async () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;
            if (confirm(`你确定要清空群聊“${group.name}”的所有聊天记录吗？这个操作是不可恢复的！`)) {
                group.history = [];
                await saveData();
                renderMessages(false, true);
                renderChatList();
                showToast('聊天记录已清空');
            }
        });
    }

    if (groupMembersListContainer) {
        groupMembersListContainer.addEventListener('click', e => {
            const memberDiv = e.target.closest('.group-member');
            const addBtn = e.target.closest('.add-member-btn');
            if (memberDiv) {
                openGroupMemberEditModal(memberDiv.dataset.id);
            } else if (addBtn) {
                addMemberActionSheet.classList.add('visible');
            }
        });
    }

    const editMemberAvatarPreview = document.getElementById('edit-member-avatar-preview');
    if (editMemberAvatarPreview) {
        editMemberAvatarPreview.addEventListener('click', () => {
            document.getElementById('edit-member-avatar-upload').click();
        });
    }
    
    const editMemberAvatarUpload = document.getElementById('edit-member-avatar-upload');
    if (editMemberAvatarUpload) {
        editMemberAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    document.getElementById('edit-member-avatar-preview').src = compressedUrl;
                } catch (error) {
                    showToast('成员头像压缩失败，请重试');
                }
            }
        });
    }

    if (editGroupMemberForm) {
        editGroupMemberForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const memberId = document.getElementById('editing-member-id').value;
            const group = db.groups.find(g => g.id === currentChatId);
            const member = group.members.find(m => m.id === memberId);
            if (member) {
                member.avatar = document.getElementById('edit-member-avatar-preview').src;
                member.groupNickname = document.getElementById('edit-member-group-nickname').value;
                member.realName = document.getElementById('edit-member-real-name').value;
                member.persona = document.getElementById('edit-member-persona').value;
                await saveData();
                renderGroupMembersInSettings(group);
                document.querySelectorAll(`.message-wrapper[data-sender-id="${member.id}"] .group-nickname-text`).forEach(el => {
                    el.textContent = member.groupNickname;
                });
                showToast('成员信息已更新');
            }
            editGroupMemberModal.classList.remove('visible');
        });
    }

    const groupMemberTitleEntry = document.getElementById('group-member-title-entry');
    if (groupMemberTitleEntry) {
        groupMemberTitleEntry.addEventListener('click', () => {
            if (currentChatType !== 'group' || !isPhoneGroupAdminUi()) return;
            if (typeof window.openGroupMemberTitlePage === 'function') window.openGroupMemberTitlePage();
        });
    }

    const groupAdminEntry = document.getElementById('group-admin-entry');
    if (groupAdminEntry) {
        groupAdminEntry.addEventListener('click', () => {
            if (currentChatType !== 'group' || !isPhoneGroupAdminUi()) return;
            openGroupAdminPage();
        });
    }

    const groupNoticeHistoryEntry = document.getElementById('group-notice-history-entry');
    if (groupNoticeHistoryEntry) {
        groupNoticeHistoryEntry.addEventListener('click', () => {
            if (currentChatType !== 'group' || !isPhoneGroupAdminUi()) return;
            openGroupNoticeHistory();
        });
    }

    const groupMuteEntry = document.getElementById('group-mute-entry');
    if (groupMuteEntry) {
        groupMuteEntry.addEventListener('click', () => {
            if (currentChatType !== 'group' || !isPhoneGroupAdminUi()) return;
            openGroupMutePage();
        });
    }

    // 禁言定时检查：到期自动解封并写入系统提示（仅 PHONE 模式）
    if (!window.__groupMuteSweepTimer) {
        window.__groupMuteSweepTimer = setInterval(async () => {
            if (!isPhoneGroupAdminUi()) return;
            let changed = false;
            (db.groups || []).forEach(group => {
                try {
                    const expired = sweepExpiredGroupMutes(group);
                    if (expired && expired.length) changed = true;
                } catch (e) { /* ignore */ }
            });
            if (!changed) return;
            try { if (typeof saveData === 'function') await saveData(); } catch (e) { /* ignore */ }
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
            if (typeof currentChatType !== 'undefined' && currentChatType === 'group' && typeof currentChatId !== 'undefined') {
                const activeGroup = (db.groups || []).find(g => g.id === currentChatId);
                if (activeGroup && typeof updateGroupMuteEntry === 'function') { try { updateGroupMuteEntry(activeGroup); } catch (e) { /* ignore */ } }
                if (typeof renderMessages === 'function') { try { renderMessages(false, true); } catch (e) { /* ignore */ } }
                if (document.getElementById('group-mute-modal')?.classList.contains('visible') && typeof renderGroupMutePage === 'function') {
                    try { renderGroupMutePage(activeGroup); } catch (e) { /* ignore */ }
                }
            }
        }, 15000);
    }

    const groupKickBtn = document.getElementById('group-kick-entry-btn');
    const groupKickModal = document.getElementById('group-kick-modal');
    const groupKickSelectionList = document.getElementById('group-kick-selection-list');
    const confirmKickBtn = document.getElementById('confirm-kick-btn');
    let pendingKickMemberId = '';

    const closeGroupKickModal = () => {
        if (groupKickModal) groupKickModal.classList.remove('visible');
        pendingKickMemberId = '';
    };

    const renderGroupKickSelectionList = () => {
        if (!groupKickSelectionList) return;
        groupKickSelectionList.innerHTML = '';
        pendingKickMemberId = '';
        if (confirmKickBtn) confirmKickBtn.disabled = true;
        const group = db.groups.find(g => g.id === currentChatId);
        const members = (group && Array.isArray(group.members)) ? group.members : [];
        if (members.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'group-kick-empty';
            empty.textContent = '群里还没有成员';
            groupKickSelectionList.appendChild(empty);
            return;
        }
        members.forEach(member => {
            const name = member.groupNickname || member.realName || '成员';
            const li = document.createElement('li');
            li.className = 'invite-member-select-item group-kick-item';
            li.dataset.id = member.id;
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'group-kick-radio';
            input.id = `kick-select-${member.id}`;
            input.value = member.id;
            const label = document.createElement('label');
            label.htmlFor = input.id;
            const img = document.createElement('img');
            img.src = member.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
            img.alt = name;
            const span = document.createElement('span');
            span.textContent = name;
            label.appendChild(img);
            label.appendChild(span);
            li.appendChild(input);
            li.appendChild(label);
            groupKickSelectionList.appendChild(li);
        });
    };

    if (groupKickBtn) {
        groupKickBtn.addEventListener('click', () => {
            if (currentChatType !== 'group') return;
            renderGroupKickSelectionList();
            if (groupKickModal) groupKickModal.classList.add('visible');
        });
    }

    if (groupKickModal) {
        groupKickModal.addEventListener('click', e => {
            if (e.target === groupKickModal) closeGroupKickModal();
        });
    }

    if (groupKickSelectionList) {
        groupKickSelectionList.addEventListener('click', e => {
            const li = e.target.closest('.group-kick-item');
            if (!li) return;
            pendingKickMemberId = li.dataset.id;
            groupKickSelectionList.querySelectorAll('.group-kick-item').forEach(item => {
                item.classList.toggle('on', item === li);
            });
            const radio = li.querySelector('input[type="radio"]');
            if (radio) radio.checked = true;
            if (confirmKickBtn) confirmKickBtn.disabled = false;
        });
    }

    if (confirmKickBtn) {
        confirmKickBtn.addEventListener('click', async () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group || !pendingKickMemberId) return;
            const member = group.members.find(m => m.id === pendingKickMemberId);
            if (!member) return;
            const memberName = member.groupNickname || member.realName || '成员';
            try { if (typeof window.snapshotGroupMemberOnRemoval === 'function') window.snapshotGroupMemberOnRemoval(group, member); } catch (e) { /* ignore */ }
            group.members = group.members.filter(m => m.id !== pendingKickMemberId);
    if (group.memberTitles) delete group.memberTitles[pendingKickMemberId];
            if (Array.isArray(group.adminIds)) group.adminIds = group.adminIds.filter(id => id !== pendingKickMemberId);
            sendKickNotification(group, memberName);
            closeGroupKickModal();
            if (document.getElementById('group-members-list-container')) renderGroupMembersInSettings(group);
            renderMessages(false, true);
            renderChatList();
            showToast('已移出群聊');
            triggerGroupEventReply(group, 400);
            await saveData();
        });
    }

    if (inviteExistingMemberBtn) {
        inviteExistingMemberBtn.addEventListener('click', () => {
            renderInviteSelectionList();
            inviteMemberModal.classList.add('visible');
            addMemberActionSheet.classList.remove('visible');
        });
    }
    if (inviteMemberSelectionList && !inviteMemberSelectionList.__invitePickBound) {
        inviteMemberSelectionList.__invitePickBound = true;
        inviteMemberSelectionList.addEventListener('click', e => {
            const item = e.target.closest('.invite-member-select-item');
            if (!item || !item.dataset.charId) return;
            const on = item.classList.toggle('on');
            item.setAttribute('aria-checked', on ? 'true' : 'false');
        });
    }
    if (createNewMemberBtn) {
        createNewMemberBtn.addEventListener('click', () => {
            createMemberForGroupForm.reset();
            document.getElementById('create-group-member-avatar-preview').src = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
            createMemberForGroupModal.classList.add('visible');
            addMemberActionSheet.classList.remove('visible');
        });
    }
    
    const createGroupMemberAvatarPreview = document.getElementById('create-group-member-avatar-preview');
    if (createGroupMemberAvatarPreview) {
        createGroupMemberAvatarPreview.addEventListener('click', () => {
            document.getElementById('create-group-member-avatar-upload').click();
        });
    }
    
    const createGroupMemberAvatarUpload = document.getElementById('create-group-member-avatar-upload');
    if (createGroupMemberAvatarUpload) {
        createGroupMemberAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    document.getElementById('create-group-member-avatar-preview').src = compressedUrl;
                } catch (error) {
                    showToast('新成员头像压缩失败，请重试');
                }
            }
        });
    }

    if (confirmInviteBtn) {
        confirmInviteBtn.addEventListener('click', async () => {
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;
            const selectedCharIds = Array.from(inviteMemberSelectionList.querySelectorAll('.invite-member-select-item.on'))
                .map(item => item.dataset.charId)
                .filter(Boolean);
            /* 只接受当前仍可邀请的大号角色，防止重复或把小号拉进群 */
            const availableById = new Map(getGroupInviteAvailableChars(group).map(c => [c.id, c]));
            const addedNames = [];
            selectedCharIds.forEach(charId => {
                const char = availableById.get(charId);
                if (!char) return;
                if (group.members.some(m => m && m.originalCharId === char.id)) return;
                const newMember = {
                    id: `member_${char.id}`,
                    originalCharId: char.id,
                    realName: char.realName || char.name || char.remarkName || '成员',
                    groupNickname: char.remarkName || char.name || char.realName || '成员',
                    persona: char.persona,
                    avatar: char.avatar
                };
                group.members.push(newMember);
                addedNames.push(newMember.groupNickname || newMember.realName);
            });
            if (addedNames.length > 0) {
                addedNames.forEach(name => sendInviteNotification(group, name));
                renderGroupMembersInSettings(group);
                renderMessages(false, true);
                showToast('已邀请新成员');
                inviteMemberModal.classList.remove('visible');
                triggerGroupEventReply(group, 400);
                await saveData();
                return;
            }
            inviteMemberModal.classList.remove('visible');
        });
    }

    if (createMemberForGroupForm) {
        createMemberForGroupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group) return;
            const newMember = {
                id: `member_group_only_${Date.now()}`,
                originalCharId: null,
                realName: document.getElementById('create-group-member-realname').value,
                groupNickname: document.getElementById('create-group-member-nickname').value,
                persona: document.getElementById('create-group-member-persona').value,
                avatar: document.getElementById('create-group-member-avatar-preview').src,
            };
            group.members.push(newMember);
            sendInviteNotification(group, newMember.groupNickname || newMember.realName);
            renderGroupMembersInSettings(group);
            renderMessages(false, true);
            showToast(`新成员 ${newMember.groupNickname} 已加入`);
            createMemberForGroupModal.classList.remove('visible');
            triggerGroupEventReply(group, 400);
            await saveData();
        });
    }

    const settingGroupMyAvatarUpload = document.getElementById('setting-group-my-avatar-upload');
    if (settingGroupMyAvatarUpload) {
        settingGroupMyAvatarUpload.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 400, maxHeight: 400});
                    document.getElementById('setting-group-my-avatar-preview').src = compressedUrl;
                    markGroupSettingsDirty(); /* 等点右上角保存才写入 */
                } catch (error) {
                    showToast('头像压缩失败')
                }
            }
        });
    }

    const closeGroupRecipientModal = () => {
        if (!groupRecipientSelectionModal) return;
        groupRecipientSelectionModal.classList.remove('visible');
        if (typeof currentGroupAction !== 'undefined' && currentGroupAction) {
            currentGroupAction.recipients = [];
        }
    };

    if (groupRecipientSelectionModal) {
        if (confirmGroupRecipientBtn) {
            confirmGroupRecipientBtn.addEventListener('click', () => {
                if (!groupRecipientSelectionList) return;
                const selectedRecipientIds = Array.from(groupRecipientSelectionList.querySelectorAll('.grp-recip-row.on'))
                    .map(row => row.dataset.id)
                    .filter(Boolean);
                const actionType = (typeof currentGroupAction !== 'undefined' && currentGroupAction) ? currentGroupAction.type : 'transfer';
                if (selectedRecipientIds.length === 0) {
                    return showToast(actionType === 'gift' ? '请至少选择一个收件人。' : '请选择一位群成员。');
                }
                // 转账只转给一位群友，避免误扣 × 人数
                if (actionType === 'transfer' && selectedRecipientIds.length > 1) {
                    selectedRecipientIds.length = 1;
                }
                if (typeof currentGroupAction !== 'undefined' && currentGroupAction) {
                    currentGroupAction.recipients = selectedRecipientIds;
                }
                groupRecipientSelectionModal.classList.remove('visible');

                if (actionType === 'transfer') {
                    const group = db.groups.find(g => g.id === currentChatId);
                    const member = group ? group.members.find(m => m.id === selectedRecipientIds[0]) : null;
                    if (member && typeof setTransferRecipientUI === 'function') {
                        const name = member.groupNickname || member.realName || '群成员';
                        setTransferRecipientUI(name, member.avatar || '');
                    }
                    document.getElementById('send-transfer-form').reset();
                    document.getElementById('send-transfer-modal').classList.add('visible');
                } else if (actionType === 'gift') {
                    document.getElementById('send-gift-form').reset();
                    if (typeof renderGiftPicker === 'function') renderGiftPicker();
                    document.getElementById('send-gift-modal').classList.add('visible');
                }
            });
        }
        if (cancelGroupRecipientBtn) cancelGroupRecipientBtn.addEventListener('click', closeGroupRecipientModal);
        if (closeGroupRecipientBtn) closeGroupRecipientBtn.addEventListener('click', closeGroupRecipientModal);
        groupRecipientSelectionModal.addEventListener('click', (e) => {
            if (e.target === groupRecipientSelectionModal) closeGroupRecipientModal();
        });
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && groupRecipientSelectionModal.classList.contains('visible')) {
                closeGroupRecipientModal();
            }
        });
    }

    setupGossipUI();
    setupPrivateChatEditModal();
    setupGossipInput();
    setupRedPacketSystem();
}

function setupRedPacketSystem() {
    const sendRedPacketForm = document.getElementById('send-red-packet-form');
    const sendRedPacketModal = document.getElementById('send-red-packet-modal');
    const cancelRedPacketBtn = document.getElementById('cancel-red-packet-btn');
    const typeBtns = sendRedPacketModal ? [...sendRedPacketModal.querySelectorAll('.hb-group-type-btn')] : [];
    const countField = document.getElementById('hb-group-count-field');
    const countInputEl = document.getElementById('red-packet-count-input');
    const targetField = document.getElementById('hb-group-target-field');
    const memberListEl = document.getElementById('hb-group-member-list');
    const amountLabelEl = document.getElementById('red-packet-amount-label');
    let hbGroupType = 'group';
    let hbSelectedMemberId = '';

    function getCurrentGroup() {
        try { return (db.groups || []).find(g => g.id === currentChatId) || null; } catch (e) { return null; }
    }
    function memberDisplayName(m) {
        return (m && (m.groupNickname || m.realName || m.name)) || '成员';
    }
    function renderGroupRedPacketTypeUI() {
        const exclusive = hbGroupType === 'exclusive';
        typeBtns.forEach(btn => {
            const on = btn.dataset.hbType === hbGroupType;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        if (countField) countField.hidden = exclusive;
        if (targetField) targetField.hidden = !exclusive;
        if (countInputEl) {
            countInputEl.required = !exclusive;
            if (exclusive) countInputEl.value = '1';
            else if (countInputEl.value === '1') countInputEl.value = '';
        }
        if (amountLabelEl) amountLabelEl.textContent = exclusive ? '金额 (元)' : '总金额 (元)';
    }
    function renderGroupRedPacketMembers() {
        if (!memberListEl) return;
        const group = getCurrentGroup();
        const members = (group && Array.isArray(group.members)) ? group.members : [];
        if (hbSelectedMemberId && !members.some(m => m.id === hbSelectedMemberId)) hbSelectedMemberId = '';
        if (!hbSelectedMemberId && members.length === 1) hbSelectedMemberId = members[0].id;
        memberListEl.innerHTML = '';
        members.forEach(m => {
            const name = memberDisplayName(m);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'hb-group-member' + (m.id === hbSelectedMemberId ? ' selected' : '');
            btn.dataset.memberId = m.id;
            btn.setAttribute('role', 'radio');
            btn.setAttribute('aria-checked', m.id === hbSelectedMemberId ? 'true' : 'false');
            const av = document.createElement('span');
            av.className = 'hb-group-member-avatar';
            if (m.avatar) {
                const img = document.createElement('img');
                img.src = m.avatar;
                img.alt = '';
                av.appendChild(img);
            } else {
                av.textContent = name.slice(0, 1);
            }
            const nm = document.createElement('span');
            nm.className = 'hb-group-member-name';
            nm.textContent = name;
            btn.appendChild(av);
            btn.appendChild(nm);
            btn.addEventListener('click', () => {
                hbSelectedMemberId = m.id;
                renderGroupRedPacketMembers();
            });
            memberListEl.appendChild(btn);
        });
    }
    function resetGroupRedPacketModal() {
        hbGroupType = 'group';
        hbSelectedMemberId = '';
        if (sendRedPacketForm) sendRedPacketForm.reset();
        renderGroupRedPacketMembers();
        renderGroupRedPacketTypeUI();
    }
    window.openGroupRedPacketModal = function () {
        if (!sendRedPacketModal) return;
        resetGroupRedPacketModal();
        sendRedPacketModal.classList.add('visible');
    };

    typeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const next = btn.dataset.hbType === 'exclusive' ? 'exclusive' : 'group';
            if (next === hbGroupType) return;
            hbGroupType = next;
            renderGroupRedPacketTypeUI();
            if (hbGroupType === 'exclusive') renderGroupRedPacketMembers();
        });
    });

    if (cancelRedPacketBtn) {
        cancelRedPacketBtn.addEventListener('click', () => {
            sendRedPacketModal.classList.remove('visible');
        });
    }
    if (sendRedPacketModal) {
        sendRedPacketModal.addEventListener('click', (e) => {
            if (e.target === sendRedPacketModal) sendRedPacketModal.classList.remove('visible');
        });
    }

    if (sendRedPacketForm) {
        sendRedPacketForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const group = getCurrentGroup();
            if (!group) return;
            const exclusive = hbGroupType === 'exclusive';
            const amountInput = parseFloat(document.getElementById('red-packet-amount-input').value);
            const remark = document.getElementById('red-packet-remark-input').value.trim() || '恭喜发财，大吉大利';

            if (!isFinite(amountInput) || amountInput <= 0) return showToast('请输入有效的金额');
            const totalCents = Math.round(amountInput * 100);
            const amount = totalCents / 100;
            let count = 1;
            let target = null;
            let targetName = '';
            if (exclusive) {
                target = (group.members || []).find(m => m.id === hbSelectedMemberId) || null;
                if (!target) return showToast('请选择发给谁');
                targetName = memberDisplayName(target);
            } else {
                count = parseInt(document.getElementById('red-packet-count-input').value, 10);
                if (isNaN(count) || count <= 0) return showToast('请输入有效的个数');
                if (count > totalCents) return showToast('红包个数不能超过' + totalCents + '个');
                if (count > 100) return showToast('红包个数最多 100 个');
            }

            const doSend = async () => {
                if (window.Wallet) {
                    // 支付弹层里选了哪张卡就扣哪张卡（没选就是主卡）
                    if (!Wallet.canAfford(amount)) {
                        return showToast(`钱包余额不足，还差 ¥${Math.max(0, amount - Wallet.payBalance()).toFixed(2)}`);
                    }
                    const paid = Wallet.spend(amount, {
                        type: 'redpacket_out',
                        title: exclusive ? '专属红包' : '群聊红包',
                        subtitle: exclusive ? `发给 ${targetName} · ${remark}` : `${count} 个 · ${remark}`
                    });
                    if (!paid) return showToast('钱包余额不足');
                }

                // 群发随机生成金额池；专属红包只有 1 个，整笔给指定成员
                const pool = exclusive ? [amount] : distributeRedPacket(amount, count);
                const messageContent = exclusive
                    ? `[${group.me.nickname}发出了一个给 ${targetName} 的专属红包：${amount}元；留言：${remark}]`
                    : `[${group.me.nickname}发出了一个拼手气红包：${amount}元；个数：${count}个；留言：${remark}]`;
                const message = {
                    id: `msg_${Date.now()}`,
                    role: 'user',
                    type: 'red-packet',
                    content: messageContent,
                    totalAmount: amount,
                    count: count,
                    remark: remark,
                    pool: pool, // 剩余的金额池
                    distributions: {}, // 已分配的记录 { memberId: amount }
                    isRevealed: false,
                    timestamp: Date.now(),
                    senderId: 'user_me',
                    hbGroupType: exclusive ? 'exclusive' : 'group'
                };
                if (exclusive) {
                    message.hbExclusiveToId = target.id;
                    message.hbExclusiveToName = targetName;
                }

                group.history.push(message);
                if (typeof addMessageBubble === 'function') {
                    addMessageBubble(message, group.id, 'group');
                }

                await saveData();
                sendRedPacketModal.classList.remove('visible');
                showToast('红包已发出');
            };

            // 群红包也弹支付密码（带钱包，点卡选付款卡）
            if (window.Wallet && typeof showPayPassword === 'function') {
                const canPayAny = typeof Wallet.canAffordAny === 'function' ? Wallet.canAffordAny(amount) : Wallet.canAfford(amount);
                if (!canPayAny) {
                    return showToast(`钱包余额不足，还差 ¥${(amount - Wallet.balance()).toFixed(2)}`);
                }
                showPayPassword({
                    amount,
                    title: exclusive ? '专属红包' : '群聊红包',
                    subtitle: exclusive ? `发给 ${targetName}` : '',
                    onSuccess: doSend
                });
            } else {
                doSend();
            }
        });
    }
}

/**
 * 红包分配算法 (二倍均值法)
 * @param {number} total 总金额
 * @param {number} count 人数
 * @returns {number[]} 分配金额数组
 */
function distributeRedPacket(total, count) {
    const totalCents = Math.round(Math.max(0, Number(total) || 0) * 100);
    const safeCount = Math.max(1, Math.min(parseInt(count, 10) || 1, Math.max(1, totalCents)));
    let remainCents = totalCents;
    let remainCount = safeCount;
    const result = [];
    for (let i = 0; i < safeCount - 1; i++) {
        const maxByRule = Math.floor(remainCents / remainCount * 2);
        const maxByRemain = remainCents - (remainCount - 1);
        const maxCents = Math.max(1, Math.min(maxByRule, maxByRemain));
        let cents = Math.floor(Math.random() * maxCents) + 1;
        cents = Math.min(Math.max(cents, 1), maxByRemain);
        result.push(cents / 100);
        remainCents -= cents;
        remainCount--;
    }
    result.push(Math.max(remainCents, 1) / 100);
    return result;
}

// --- Gossip Mode UI Logic ---
let activePrivateSessionId = null; // Now stores "NameA_NameB"

// 迁移旧的 privateSessions 数据到 history
window.migratePrivateSessionsToHistory = function(group) {
    if (!group.privateSessions) return;
    
    let hasChanges = false;
    Object.values(group.privateSessions).forEach(session => {
        if (session.history && session.history.length > 0) {
            session.history.forEach(msg => {
                // 检查是否已存在（通过 id）
                const exists = group.history.some(hMsg => hMsg.id === msg.id);
                if (!exists) {
                    // 转换格式
                    let newMsg = { ...msg };
                    if (msg.isEndCommand) {
                        // 已经是 [Private-End: ...] 格式，保持原样
                    } else {
                        // 需要包装成 [Private: ...]
                        const receiver = session.memberNames.find(n => n !== msg.sender);
                        if (receiver) {
                            newMsg.content = `[Private: ${msg.sender} -> ${receiver}: ${msg.content}]`;
                            newMsg.parts = [{type: 'text', text: newMsg.content}];
                        }
                    }
                    // 确保 role 正确
                    if (!newMsg.role) newMsg.role = 'assistant'; 
                    
                    group.history.push(newMsg);
                    hasChanges = true;
                }
            });
        }
    });
    
    if (hasChanges) {
        group.history.sort((a, b) => a.timestamp - b.timestamp);
    }
    
    // 迁移完成后删除旧字段
    delete group.privateSessions;
    // 注意：调用此函数后，调用者应负责执行 saveData()
};

function setupGossipUI() {
    const titleEl = document.getElementById('chat-room-title');
    const overlay = document.getElementById('private-chat-overlay');
    const closeBtn = document.getElementById('private-window-close');
    const maxBtn = document.getElementById('private-window-maximize');
    const minBtn = document.getElementById('private-window-minimize');
    const browserWindow = document.querySelector('.browser-window');

    if (titleEl) {
        titleEl.addEventListener('dblclick', () => {
            if (currentChatType !== 'group') return;
            const group = db.groups.find(g => g.id === currentChatId);
            if (!group || !group.allowGossip) return;
            
            overlay.classList.toggle('visible');
            if (overlay.classList.contains('visible')) {
                clearGroupGossipUnread(group);
                syncGossipUnreadBadge(group);
                renderPrivateChatMonitor();
            }
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            overlay.classList.remove('visible');
        });
    }

    if (maxBtn) {
        maxBtn.addEventListener('click', () => {
            browserWindow.classList.toggle('fullscreen');
        });
    }
    
    if (minBtn) {
        minBtn.addEventListener('click', () => {
            overlay.classList.remove('visible');
        });
    }

    // Tab switching delegation
    const tabsContainer = document.getElementById('private-chat-tabs');
    if (tabsContainer) {
        tabsContainer.addEventListener('click', (e) => {
            const tab = e.target.closest('.tab-open');
            const closeIcon = e.target.closest('.close-tab');
            
            if (closeIcon && tab) {
                e.stopPropagation();
                const sessionId = tab.dataset.id;
                closePrivateSession(sessionId);
            } else if (tab) {
                activePrivateSessionId = tab.dataset.id;
                const group = db.groups.find(g => g.id === currentChatId);
                clearGroupGossipSessionUnread(group, activePrivateSessionId);
                syncGossipUnreadBadge(group);
                renderPrivateChatMonitor();
            }
        });
    }

    const contentContainer = document.getElementById('private-chat-content');
    if (contentContainer && !contentContainer.__gossipEditBound) {
        contentContainer.__gossipEditBound = true;
        contentContainer.addEventListener('dblclick', (e) => {
            const item = e.target.closest('.private-msg[data-msg-id]');
            if (!item) return;
            if (typeof window.openPrivateMsgEdit === 'function') {
                window.openPrivateMsgEdit(item.dataset.msgId);
            }
        });
    }
}

let gossipConfirmHandler = null;
function ensureGossipConfirmModal() {
    if (document.getElementById('gossip-confirm-modal')) return;
    document.body.insertAdjacentHTML('beforeend', `
    <div id="gossip-confirm-modal" class="modal-overlay">
        <div class="modal-window">
            <h3 id="gossip-confirm-title"></h3>
            <div class="gossip-confirm-actions">
                <button type="button" class="btn btn-neutral btn-small" id="gossip-confirm-cancel">取消</button>
                <button type="button" class="btn btn-danger btn-small" id="gossip-confirm-ok">确定</button>
            </div>
        </div>
    </div>`);
    const modal = document.getElementById('gossip-confirm-modal');
    const cancel = document.getElementById('gossip-confirm-cancel');
    const ok = document.getElementById('gossip-confirm-ok');
    const close = () => {
        modal.classList.remove('visible');
        gossipConfirmHandler = null;
    };
    cancel.addEventListener('click', close);
    ok.addEventListener('click', () => {
        const fn = gossipConfirmHandler;
        close();
        if (typeof fn === 'function') fn();
    });
    modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
    });
}

function openGossipConfirm(title, okText, onConfirm) {
    ensureGossipConfirmModal();
    const modal = document.getElementById('gossip-confirm-modal');
    document.getElementById('gossip-confirm-title').textContent = title || '';
    document.getElementById('gossip-confirm-ok').textContent = okText || '确定';
    gossipConfirmHandler = onConfirm || null;
    modal.classList.add('visible');
}

function renderPrivateChatMonitor() {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;

    // 动态解析私聊会话
    const sessions = {}; // key: "NameA_NameB" (sorted)
    
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const privateEndRegex = /^\[Private-End: (.*?) -> (.*?)\]$/;

    group.history.forEach(msg => {
        let sender, receiver, content, isEnd = false;
        
        const match = msg.content.match(privateRegex);
        const endMatch = msg.content.match(privateEndRegex);
        
        if (match) {
            sender = match[1];
            receiver = match[2];
            content = match[3];
        } else if (endMatch) {
            sender = endMatch[1];
            receiver = endMatch[2];
            isEnd = true;
        } else {
            return;
        }
        
        const members = [sender, receiver].sort();
        const key = gossipSessionKey(members);
        
        if (!sessions[key]) {
            sessions[key] = {
                id: key,
                memberNames: members,
                history: [],
                status: 'active',
                lastTime: 0
            };
        }
        
        sessions[key].history.push({
            ...msg,
            displayContent: content, // 提取纯内容用于显示
            isEnd: isEnd
        });
        sessions[key].lastTime = msg.timestamp;
        
        if (isEnd) {
            sessions[key].status = 'ended';
        } else {
            sessions[key].status = 'active'; // 如果有新消息，重新激活
        }
    });

    const sessionList = Object.values(sessions).sort((a, b) => b.lastTime - a.lastTime);

    const tabsContainer = document.getElementById('private-chat-tabs');
    const contentContainer = document.getElementById('private-chat-content');
    const addressBar = document.getElementById('private-chat-title');
    const inputArea = document.getElementById('private-chat-input-area');

    // Auto-select first if none selected or selected is closed
    if (!activePrivateSessionId && sessionList.length > 0) {
        activePrivateSessionId = sessionList[0].id;
    } else if (activePrivateSessionId && !sessions[activePrivateSessionId]) {
        activePrivateSessionId = sessionList.length > 0 ? sessionList[0].id : null;
    }

    // Render Tabs
    tabsContainer.innerHTML = sessionList.map(s => {
        const isEnded = s.status === 'ended';
        const safeId = escapeGossipHtml(s.id);
        const safeNames = escapeGossipHtml(s.memberNames.join(' & '));
        return `
        <div class="tab-open ${s.id === activePrivateSessionId ? 'active' : ''}" data-id="${safeId}" style="${isEnded ? 'opacity: 0.7;' : ''}">
            <div class="rounded-l"><div class="mask-round"></div></div>
            <span>${isEnded ? '🔒 ' : ''}${safeNames}</span>
            <div class="close-tab">✕</div>
            <div class="rounded-r"><div class="mask-round"></div></div>
        </div>
    `;
    }).join('');

    // Render Content
    if (activePrivateSessionId && sessions[activePrivateSessionId]) {
        const session = sessions[activePrivateSessionId];
        addressBar.textContent = `Private Chat: ${session.memberNames.join(' & ')} ${session.status === 'ended' ? '(已结束)' : ''}`;
        
        // 检查是否包含“我”
        const myName = group.me.nickname;
        const isMyChat = session.memberNames.includes(myName);
        
        if (isMyChat && session.status !== 'ended') {
            if (inputArea) inputArea.classList.add('visible');
        } else {
            if (inputArea) inputArea.classList.remove('visible');
        }

        contentContainer.innerHTML = session.history.map((msg, index) => {
            if (msg.isEnd) {
                return `<div class="private-msg system"><div class="private-msg-bubble system">-- 会话结束 --</div></div>`;
            }

            // 解析发送者
            const privateMatch = msg.content.match(privateRegex);
            const sender = privateMatch ? privateMatch[1] : 'Unknown';
            
            // 如果是“我”发送的，显示在右侧；否则显示在左侧
            // 注意：对于 AI 之间的私聊，仍然保持原来的左右分布逻辑（基于 memberNames[0]）
            let alignClass = 'left';
            if (sender === myName) {
                alignClass = 'right';
            } else if (!isMyChat) {
                // AI 之间的私聊，第一个成员在左，第二个在右
                alignClass = (sender === session.memberNames[0]) ? 'left' : 'right';
            } else {
                // 与我私聊的 AI，显示在左侧
                alignClass = 'left';
            }
            
            const safeSender = escapeGossipHtml(sender);
            const safeContent = escapeGossipHtml(msg.displayContent);
            return `
                <div class="private-msg ${alignClass}" data-msg-id="${escapeGossipHtml(msg.id)}">
                    <div class="private-msg-sender">${safeSender}</div>
                    <div class="private-msg-bubble">${safeContent}</div>
                </div>
            `;
        }).join('');
        
        // Scroll to bottom
        contentContainer.scrollTop = contentContainer.scrollHeight;
    } else {
        addressBar.textContent = 'Private Chat Monitor';
        contentContainer.innerHTML = '<div class="empty-state">暂无活跃的私聊会话</div>';
        if (inputArea) inputArea.classList.remove('visible');
    }
}

function closePrivateSession(sessionId) {
    const members = parseGossipSessionKey(sessionId);
    if (!members) return;

    openGossipConfirm('结束私聊', '结束', () => {
        const group = db.groups.find(g => g.id === currentChatId);
        if (!group) return;

        const [sender, receiver] = members;
        const endContent = `[Private-End: ${sender} -> ${receiver}]`;
        const endMsg = {
            id: `msg_${Date.now()}`,
            role: 'assistant',
            content: endContent,
            parts: [{type: 'text', text: endContent}],
            timestamp: Date.now()
        };

        group.history.push(endMsg);
        saveData();
        renderPrivateChatMonitor();
    });
}

function setupGossipInput() {
    const input = document.getElementById('private-chat-input');
    if (!input) return;

    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            const content = input.value.trim();
            if (content) {
                sendGossipMessage(content);
                input.value = '';
            }
        }
    });
}

function triggerGossipAutoReply(group) {
    if (!group || typeof getAiReply !== 'function') return;
    if (typeof isGenerating !== 'undefined' && isGenerating) return;
    setTimeout(() => {
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        if (!db.groups.find(g => g.id === group.id)) return;
        try {
            const ret = getAiReply(group.id, 'group');
            if (ret && typeof ret.catch === 'function') {
                ret.catch(e => console.warn('[gossip] auto reply failed', e));
            }
        } catch (e) {
            console.warn('[gossip] auto reply failed', e);
        }
    }, 30);
}

/* 踢人 / 邀请进群后自动触发一轮群回复，让群成员对事件有反应 */
function groupEventHasApiConfig(group) {
    try {
        let cfg = (typeof db !== 'undefined' && db && db.apiSettings) ? db.apiSettings : {};
        if (group && group.exclusiveApiEnabled && group.exclusiveApiPreset) {
            const preset = (db.apiPresets || []).find(p => p && p.name === group.exclusiveApiPreset);
            if (preset && preset.data) {
                cfg = {
                    url: preset.data.apiUrl || cfg.url,
                    key: preset.data.apiKey || cfg.key,
                    model: group.exclusiveModel || preset.data.model || cfg.model
                };
            }
        }
        return !!(cfg && cfg.url && cfg.key && cfg.model);
    } catch (e) {
        return false;
    }
}

function triggerGroupEventReply(group, delay) {
    if (!group || typeof getAiReply !== 'function') return;
    if (!groupEventHasApiConfig(group)) return;
    const gid = group.id;
    const wait = (typeof delay === 'number') ? delay : 420;
    setTimeout(() => {
        if (typeof isGenerating !== 'undefined' && isGenerating) return;
        const live = (typeof db !== 'undefined' && db.groups) ? db.groups.find(g => g.id === gid) : null;
        if (!live || !Array.isArray(live.members) || live.members.length === 0) return;
        try {
            const ret = getAiReply(gid, 'group', false);
            if (ret && typeof ret.catch === 'function') {
                ret.catch(e => console.warn('[group event] auto reply failed', e));
            }
        } catch (e) {
            console.warn('[group event] auto reply failed', e);
        }
    }, wait);
}
window.triggerGroupEventReply = triggerGroupEventReply;

function sendGossipMessage(content) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group || !activePrivateSessionId) return;

    const sessionMembers = parseGossipSessionKey(activePrivateSessionId);
    if (!sessionMembers) return;
    const myName = group.me.nickname;
    
    // 确定接收者
    const targetName = sessionMembers.find(n => n !== myName);
    if (!targetName) return; // 异常情况

    const fullContent = `[Private: ${myName} -> ${targetName}: ${content}]`;
    
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user', // 标记为用户发送
        senderId: 'user_me',
        content: fullContent,
        parts: [{type: 'text', text: fullContent}],
        timestamp: Date.now()
    };

    group.history.push(message);
    saveData();
    renderPrivateChatMonitor();
    triggerGossipAutoReply(group);
}

// --- Private Chat Editing Logic ---
let editingPrivateMsgId = null;

function setupPrivateChatEditModal() {
    if (document.getElementById('private-msg-edit-modal')) return;

    const modalHTML = `
    <div id="private-msg-edit-modal" class="modal-overlay">
        <div class="modal-window">
            <h3>编辑私聊消息</h3>
            <form id="private-msg-edit-form">
                <div class="form-group">
                    <textarea id="private-msg-edit-textarea" rows="6" style="width:100%; resize:vertical; padding:10px; border-radius:8px; border:1px solid #ddd;"></textarea>
                </div>
                <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:15px;">
                    <button type="button" class="btn btn-neutral btn-small" id="private-msg-cancel-btn">取消</button>
                    <button type="button" class="btn btn-danger btn-small" id="private-msg-delete-btn">删除</button>
                    <button type="submit" class="btn btn-primary btn-small">保存</button>
                </div>
            </form>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    document.getElementById('private-msg-edit-form').addEventListener('submit', (e) => {
        e.preventDefault();
        savePrivateMsgEdit();
    });

    document.getElementById('private-msg-cancel-btn').addEventListener('click', () => {
        document.getElementById('private-msg-edit-modal').classList.remove('visible');
        editingPrivateMsgId = null;
    });

    document.getElementById('private-msg-delete-btn').addEventListener('click', () => {
        openGossipConfirm('删除私聊消息', '删除', () => {
            deletePrivateMsg();
        });
    });
}

window.openPrivateMsgEdit = function(msgId) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    
    const msg = group.history.find(m => m.id === msgId);
    if (!msg) return;

    editingPrivateMsgId = msgId;

    // 提取纯内容用于编辑
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const match = msg.content.match(privateRegex);
    const displayContent = match ? match[3] : msg.content;

    document.getElementById('private-msg-edit-textarea').value = displayContent;
    document.getElementById('private-msg-edit-modal').classList.add('visible');
    document.getElementById('private-msg-edit-textarea').focus();
};

window.savePrivateMsgEdit = function() {
    if (!editingPrivateMsgId) return;
    
    const newContent = document.getElementById('private-msg-edit-textarea').value;
    const group = db.groups.find(g => g.id === currentChatId);
    
    if (group) {
        const msg = group.history.find(m => m.id === editingPrivateMsgId);
        if (msg) {
            // 重新包装
            const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
            const match = msg.content.match(privateRegex);
            if (match) {
                const sender = match[1];
                const receiver = match[2];
                msg.content = `[Private: ${sender} -> ${receiver}: ${newContent}]`;
                msg.parts = [{type: 'text', text: msg.content}];
                
                saveData();
                renderPrivateChatMonitor();
                document.getElementById('private-msg-edit-modal').classList.remove('visible');
                showToast('私聊消息已更新');
            }
        }
    }
    
    editingPrivateMsgId = null;
};

window.deletePrivateMsg = function() {
    if (!editingPrivateMsgId) return;
    
    const group = db.groups.find(g => g.id === currentChatId);
    
    if (group) {
        if (typeof purgeDeletedMessages === 'function') purgeDeletedMessages(group, new Set([editingPrivateMsgId]));
        else group.history = group.history.filter(m => m.id !== editingPrivateMsgId);
        saveData();
        renderPrivateChatMonitor();
        document.getElementById('private-msg-edit-modal').classList.remove('visible');
        showToast('私聊消息已删除');
    }
    
    editingPrivateMsgId = null;
};

// 处理来自 AI 的私聊消息
function handleGossipMessage(group, content) {
    const privateRegex = /^\[Private: (.*?) -> (.*?): ([\s\S]+?)\]$/;
    const privateEndRegex = /^\[Private-End: (.*?) -> (.*?)\]$/;

    const privateMatch = content.match(privateRegex);
    const endMatch = content.match(privateEndRegex);

    if (privateMatch) {
        const sender = privateMatch[1];
        const receiver = privateMatch[2];
        const members = [sender, receiver].sort();
        const sessionId = gossipSessionKey(members);
        
        const overlay = document.getElementById('private-chat-overlay');
        const isOverlayVisible = overlay.classList.contains('visible');

        // 如果窗口未打开，或者打开了但不是当前会话 -> 增加未读
        if (!isOverlayVisible || activePrivateSessionId !== sessionId) {
            const unread = writeGroupGossipUnread(group);
            unread[sessionId] = (unread[sessionId] || 0) + 1;
            gossipUnreadMap = unread;
            syncGossipUnreadBadge(group);
            try { saveData(); } catch (e) { /* ignore */ }
        }

        // UI Update if monitor is open
        if (isOverlayVisible) {
            renderPrivateChatMonitor();
        }
        return false; // 不拦截，让它进入 history
    }
    
    if (endMatch) {
        if (document.getElementById('private-chat-overlay').classList.contains('visible')) {
            renderPrivateChatMonitor();
        }
        return false; // 不拦截
    }

    return false;
}

function renderMemberSelectionList() {
    const memberSelectionList = document.getElementById('member-selection-list');
    if (!memberSelectionList) return;
    memberSelectionList.innerHTML = '';
    if (db.characters.length === 0) {
        memberSelectionList.innerHTML = '<li style="color:#aaa; text-align:center; padding: 10px 0;">没有可选择的人设。</li>';
        return;
    }
    db.characters.forEach(char => {
        const li = document.createElement('li');
        li.className = 'member-selection-item';
        // div 状态块替代 input[type=checkbox]：新版 Chrome/WebView 会强制原生渲染 checkbox，
        // appearance:none / display:none 都拦不住，div + 类名切换在所有内核表现一致。
        li.innerHTML = `<div class="chkbox" data-id="${char.id}" role="checkbox" aria-checked="false" tabindex="0"></div><img src="${char.avatar}" alt="${char.remarkName}"><label>${char.remarkName}</label>`;
        memberSelectionList.appendChild(li);
    });
    // 事件委托绑在容器上（setup 时绑一次，innerHTML 重建不影响）
    if (!memberSelectionList.__chkboxBound) {
        memberSelectionList.__chkboxBound = true;
        memberSelectionList.addEventListener('click', (e) => {
            const item = e.target.closest('.member-selection-item');
            if (!item) return;
            const box = item.querySelector('.chkbox');
            if (!box) return;
            box.classList.toggle('on');
            box.setAttribute('aria-checked', box.classList.contains('on') ? 'true' : 'false');
        });
    }
}

function loadGroupSettingsToSidebar() {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    clearGroupSettingsDirty();
    pendingGroupChatBg = group.chatBg || '';
    pendingGroupBubbleReset = false;
    const themeSelect = document.getElementById('setting-group-theme-color');
    if (themeSelect.options.length === 0) {
        Object.keys(colorThemes).forEach(key => {
            const option = document.createElement('option');
            option.value = key;
            option.textContent = colorThemes[key].name;
            themeSelect.appendChild(option);
        });
    }
    document.getElementById('setting-group-avatar-preview').src = group.avatar;
    document.getElementById('setting-group-name').value = group.name;
    document.getElementById('setting-group-my-avatar-preview').src = group.me.avatar;
    document.getElementById('setting-group-my-nickname').value = group.me.nickname;
    document.getElementById('setting-group-my-persona').value = group.me.persona;
    themeSelect.value = group.theme || 'white_pink';
    document.getElementById('setting-group-max-memory').value = group.maxMemory;
    
    // --- 关联世界书 ---
    if (typeof renderBoundWorldBooks === 'function') {
        renderBoundWorldBooks('group', group.worldBookIds || []);
    }

    document.getElementById('setting-group-title-layout').value = group.titleLayout || 'left';
    document.getElementById('setting-group-show-timestamp').checked = group.showTimestamp || false;
    document.getElementById('setting-group-timestamp-style').value = group.timestampStyle || 'bubble';
    document.getElementById('setting-group-allow-gossip').checked = group.allowGossip || false;

    // 群语音选项
    const groupAutoVoiceEl = document.getElementById('setting-group-auto-voice');
    const groupUserVoiceEl = document.getElementById('setting-group-user-voice-enabled');
    const groupAutoGenVoiceEl = document.getElementById('setting-group-auto-gen-voice');
    if (groupAutoVoiceEl) groupAutoVoiceEl.checked = !!group.groupAutoVoice;
    if (groupUserVoiceEl) groupUserVoiceEl.checked = group.groupUserVoiceEnabled !== false;
    if (groupAutoGenVoiceEl) groupAutoGenVoiceEl.checked = !!group.autoGenerateVoice;

    // 专属模型
    const groupExclusiveApiSwitch = document.getElementById('setting-group-exclusive-api-enabled');
    const groupExclusiveApiContainer = document.getElementById('setting-group-exclusive-api-container');
    const groupExclusiveApiPresetSelect = document.getElementById('setting-group-exclusive-api-preset-select');
    
    if (groupExclusiveApiSwitch && groupExclusiveApiContainer && groupExclusiveApiPresetSelect) {
        groupExclusiveApiSwitch.checked = group.exclusiveApiEnabled || false;
        groupExclusiveApiContainer.style.display = group.exclusiveApiEnabled ? 'flex' : 'none';
        
        // 填充预设列表
        groupExclusiveApiPresetSelect.innerHTML = '<option value="">请选择预设</option>';
        const presets = db.apiPresets || [];
        presets.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.name;
            opt.textContent = p.name;
            groupExclusiveApiPresetSelect.appendChild(opt);
        });
        
        groupExclusiveApiPresetSelect.value = group.exclusiveApiPreset || '';
        setExclusiveModelRowVisible('group', Boolean(group.exclusiveApiEnabled));
        renderExclusiveModelSelect('group', group.exclusiveModel || '');
    }

    const bilingualModeCheckbox = document.getElementById('setting-group-bilingual-mode');
    const bilingualStyleSelect = document.getElementById('setting-group-bilingual-style');
    const bilingualStyleContainer = document.getElementById('setting-group-bilingual-style-container');
    
    if (bilingualModeCheckbox && bilingualStyleSelect) {
        bilingualModeCheckbox.checked = group.bilingualModeEnabled || false;
        bilingualStyleSelect.value = group.bilingualBubbleStyle || 'under';
        
        if (bilingualStyleContainer) {
            bilingualStyleContainer.style.display = group.bilingualModeEnabled ? 'flex' : 'none';
        }
        
        // 移除旧的监听器以防重复绑定 (虽然 loadGroupSettingsToSidebar 通常每次打开都会调用，但最好保持干净)
        const newCheckbox = bilingualModeCheckbox.cloneNode(true);
        bilingualModeCheckbox.parentNode.replaceChild(newCheckbox, bilingualModeCheckbox);
        
        newCheckbox.addEventListener('change', (e) => {
            if (bilingualStyleContainer) {
                bilingualStyleContainer.style.display = e.target.checked ? 'flex' : 'none';
            }
            markGroupSettingsDirty();
        });
    }

    // --- 群公告设置 ---
    const showNoticeCheckbox = document.getElementById('setting-group-show-notice');
    const noticeTextarea = document.getElementById('setting-group-notice');
    if (showNoticeCheckbox && noticeTextarea) {
        showNoticeCheckbox.checked = group.showNotice || false;
        noticeTextarea.value = group.notice || '';
        noticeTextarea.disabled = !group.showNotice;
    }

    renderGroupMembersInSettings(group);
    if (typeof window !== 'undefined' && window.GroupRelationGraph && typeof window.GroupRelationGraph.refreshSettingsEntry === 'function') {
        window.GroupRelationGraph.refreshSettingsEntry(group);
    }
    const adminEntryGroup = document.getElementById('group-admin-entry-group');
    const adminEntry = document.getElementById('group-admin-entry');
    const showAdminEntry = isPhoneGroupAdminUi();
    if (adminEntryGroup) adminEntryGroup.style.display = showAdminEntry ? '' : 'none';
    if (adminEntry) adminEntry.style.display = showAdminEntry ? 'flex' : 'none';
    updateGroupNoticeHistoryEntry(group);
    updateGroupMemberTitleEntry(group);
    updateGroupMuteEntry(group);

    // --- 渲染群聊表情包分组 ---
    const stickerGroupsContainer = document.getElementById('setting-group-sticker-groups-container');
    if (stickerGroupsContainer) {
        stickerGroupsContainer.innerHTML = '';
        const allGroups = [...new Set((db.myStickers || []).reduce((arr, s) => arr.concat(stickerGroupsOf(s)), []))].filter(g => g);
        const groupStickerGroups = (group.stickerGroups || '').split(/[,，]/).map(s => s.trim());

        if (allGroups.length === 0) {
            stickerGroupsContainer.innerHTML = '<span style="color:#999; font-size:calc(12px * var(--app-font-scale, 1));">暂无表情包分组</span>';
        } else {
            allGroups.forEach(g => {
                const tag = document.createElement('div');
                tag.className = 'sticker-group-tag';
                if (groupStickerGroups.includes(g)) {
                    tag.classList.add('selected');
                }
                tag.textContent = g;
                tag.dataset.group = g;
                
                tag.addEventListener('click', () => {
                    tag.classList.toggle('selected');
                    markGroupSettingsDirty();
                });
                
                stickerGroupsContainer.appendChild(tag);
            });
        }
    }

    // --- 渲染群聊颜文字分类 ---
    const kaomojiGroupsContainer = document.getElementById('setting-group-kaomoji-groups-container');
    if (kaomojiGroupsContainer) {
        kaomojiGroupsContainer.innerHTML = '';
        const allKaoGroups = (window.ChatKaomoji && typeof window.ChatKaomoji.getAllCategories === 'function')
            ? window.ChatKaomoji.getAllCategories()
            : [...new Set((db.kaomojiData || []).filter(c => c && !c.hidden).map(c => c.name).filter(Boolean))];
        const groupKaoGroups = (group.kaomojiGroups || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        if (allKaoGroups.length === 0) {
            kaomojiGroupsContainer.innerHTML = '<span style="color:#999; font-size:calc(12px * var(--app-font-scale, 1));">暂无颜文字分类</span>';
        } else {
            allKaoGroups.forEach(g => {
                const tag = document.createElement('div');
                tag.className = 'sticker-group-tag';
                if (groupKaoGroups.includes(g)) tag.classList.add('selected');
                tag.textContent = g;
                tag.dataset.group = g;
                tag.addEventListener('click', () => {
                    tag.classList.toggle('selected');
                    markGroupSettingsDirty();
                });
                kaomojiGroupsContainer.appendChild(tag);
            });
        }
    }

    const useGroupCustomCssCheckbox = document.getElementById('setting-group-use-custom-css'),
        groupCustomCssTextarea = document.getElementById('setting-group-custom-bubble-css'),
        groupPreviewBox = document.getElementById('group-bubble-css-preview');
    useGroupCustomCssCheckbox.checked = group.useCustomBubbleCss || false;
    groupCustomCssTextarea.value = group.customBubbleCss || '';
    groupCustomCssTextarea.disabled = !useGroupCustomCssCheckbox.checked;

    // 初始化群聊 CSS 搜索替换工具栏
    if (typeof initTextareaSearchReplace === 'function') {
        initTextareaSearchReplace('group-css-toolbar', 'setting-group-custom-bubble-css');
    }

    const theme = colorThemes[group.theme || 'white_pink'];
    // 回显「自动切换日夜主题」开关与固定日/夜（默认自动、日间）
    if (typeof syncBubbleDnUI === 'function') syncBubbleDnUI('group', group.bubbleDayNightAuto !== false, group.bubbleDayNightFixed || 'day', false);
    updateBubbleCssPreview(groupPreviewBox, group.customBubbleCss, !group.useCustomBubbleCss, theme, (typeof getBubbleDnPreviewDark === 'function' ? getBubbleDnPreviewDark('group') : null));
    populateBubblePresetSelect('group-bubble-preset-select');
    if (typeof setupABubbleStyleUI === 'function') setupABubbleStyleUI('group');
    if (typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI('group');
    if (typeof renderGroupMemberBubbleList === 'function') renderGroupMemberBubbleList();
    if (typeof renderGroupMemberAvatarFrameList === 'function') renderGroupMemberAvatarFrameList();

    // 触发群设置引导 (连续引导)
    if (window.GuideSystem) {
        window.GuideSystem.check('guide_group_notice', () => {
            // 当群公告引导结束后，触发私聊引导
            window.GuideSystem.check('guide_group_gossip');
        });
    }
}

/* 成员专属气泡列表：每个成员一行，点行打开气泡库选择 */
function renderGroupMemberBubbleList() {
    const box = document.getElementById('group-member-bubble-list');
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!box || !group) return;
    const map = group.memberBubbleThemes || {};
    const countEl = document.getElementById('group-member-bubble-count');
    if (countEl) {
        const n = group.members.filter(m => map[m.id]).length;
        countEl.textContent = n ? `${n} 人已设置` : '0 人已设置';
    }
    box.innerHTML = '';
    group.members.forEach(member => {
        const theme = (typeof getBubbleTheme === 'function') ? getBubbleTheme(map[member.id]) : null;
        const row = document.createElement('div');
        row.className = 'kkt-item';
        row.style.cssText = 'cursor:pointer;border-top:1px dashed rgba(0,0,0,0.06);padding-top:10px;';
        row.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <img src="${member.avatar}" style="width:26px;height:26px;border-radius:50%;object-fit:cover;" alt="">
                <span style="font-size:calc(13px * var(--app-font-scale, 1));color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${member.groupNickname}</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex:none;">
                <span style="font-size:calc(12px * var(--app-font-scale, 1));color:${theme ? 'var(--primary-color)' : '#999'};">${theme ? theme.name : '默认气泡'}</span>
                <span class="kkt-arrow">›</span>
            </div>`;
        row.addEventListener('click', () => {
            if (typeof openBubbleLibraryOverlay !== 'function') return;
            openBubbleLibraryOverlay({
                current: map[member.id] || '',
                title: `${member.groupNickname} 的气泡`,
                onPick: (id) => {
                    const g2 = (db.groups || []).find(g => g.id === currentChatId);
                    if (!g2) return;
                    if (!g2.memberBubbleThemes || typeof g2.memberBubbleThemes !== 'object') g2.memberBubbleThemes = {};
                    if (id) g2.memberBubbleThemes[member.id] = id; else delete g2.memberBubbleThemes[member.id];
                    if (typeof saveData === 'function') saveData();
                    if (typeof applyGroupMemberBubbleStyles === 'function') applyGroupMemberBubbleStyles(currentChatId);
                    renderGroupMemberBubbleList();
                    const t = (typeof getBubbleTheme === 'function') ? getBubbleTheme(id) : null;
                    if (typeof showToast === 'function') showToast(t ? `${member.groupNickname}：${t.name}` : `${member.groupNickname}：已恢复默认气泡`);
                }
            });
        });
        box.appendChild(row);
    });
}

/* ===== 成员专属头像框：默认折叠，展开后每个成员一行，点行打开选择器 ===== */

/* 正方形居中裁剪（PNG 保留透明），与私聊头像框上传同一处理 */
function mafCropSquare(dataUrl, maxSide) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const size = Math.min(img.width, img.height, maxSide);
            const canvas = document.createElement('canvas');
            canvas.width = size; canvas.height = size;
            canvas.getContext('2d').drawImage(
                img,
                (img.width - size) / 2, (img.height - size) / 2, size, size,
                0, 0, size, size
            );
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = dataUrl;
    });
}

/* 展开/折叠成员专属气泡（document 委托，防 iOS 绑定失效家族病） */
(function bindMemberBubbleToggle() {
    document.addEventListener('click', (e) => {
        const t = e.target.closest('#group-member-bubble-toggle');
        if (!t) return;
        const panel = document.getElementById('group-member-bubble-panel');
        if (!panel) return;
        const isOpen = panel.style.display !== 'none';
        panel.style.display = isOpen ? 'none' : 'block';
        const chev = t.querySelector('.mb-chevron');
        if (chev) chev.style.transform = isOpen ? '' : 'rotate(180deg)';
        if (!isOpen && typeof renderGroupMemberBubbleList === 'function') renderGroupMemberBubbleList();
        if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('light'); } catch (err) { /* ignore */ } }
    });
})();

/* 展开/折叠成员专属头像框（document 委托，防 iOS 绑定失效家族病） */
(function bindMemberAvatarFrameToggle() {
    document.addEventListener('click', (e) => {
        const t = e.target.closest('#group-member-avatar-frame-toggle');
        if (!t) return;
        const panel = document.getElementById('group-member-avatar-frame-panel');
        if (!panel) return;
        const isOpen = panel.style.display !== 'none';
        panel.style.display = isOpen ? 'none' : 'block';
        const chev = t.querySelector('.maf-chevron');
        if (chev) chev.style.transform = isOpen ? '' : 'rotate(180deg)';
        if (!isOpen && typeof renderGroupMemberAvatarFrameList === 'function') renderGroupMemberAvatarFrameList();
        if (typeof triggerHapticFeedback === 'function') { try { triggerHapticFeedback('light'); } catch (err) { /* ignore */ } }
    });
})();

/* 成员专属头像框列表 */
function renderGroupMemberAvatarFrameList() {
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const countEl = document.getElementById('group-member-avatar-frame-count');
    if (countEl) {
        const map = group.memberAvatarFrames || {};
        const n = group.members.filter(m => map[m.id] && (map[m.id].src || map[m.id].mediaId)).length;
        countEl.textContent = n ? `${n} 人已设置` : '0 人已设置';
    }
    const box = document.getElementById('group-member-avatar-frame-list');
    if (!box) return;
    const map = group.memberAvatarFrames || {};
    box.innerHTML = '';
    group.members.forEach(member => {
        const frame = map[member.id] || null;
        const row = document.createElement('div');
        row.className = 'kkt-item';
        row.style.cssText = 'cursor:pointer;border-top:1px dashed rgba(0,0,0,0.06);padding-top:10px;';

        const left = document.createElement('div');
        left.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;';
        const avWrap = document.createElement('span');
        avWrap.className = 'avatar-frame-wrap';
        avWrap.style.cssText = 'width:26px;height:26px;flex:none;';
        if (frame && (frame.src || frame.mediaId)) {
            avWrap.style.setProperty('--frame-dx', (frame.dx || 0) + 'px');
            avWrap.style.setProperty('--frame-dy', (frame.dy || 0) + 'px');
            avWrap.style.setProperty('--frame-scale', (frame.scale || 100) / 100);
            if (frame.src) {
                avWrap.style.setProperty('--frame-img', `url("${frame.src}")`);
            } else if (frame.mediaId && window.FrameMediaStore) {
                FrameMediaStore.getUrl(frame.mediaId)
                    .then(u => { avWrap.style.setProperty('--frame-img', `url("${u}")`); })
                    .catch(() => { /* 素材缺失就不画框 */ });
            }
        }
        const av = document.createElement('img');
        av.src = member.avatar || '';
        av.style.cssText = 'width:26px;height:26px;border-radius:50%;object-fit:cover;display:block;';
        avWrap.appendChild(av);
        left.appendChild(avWrap);
        const nm = document.createElement('span');
        nm.style.cssText = 'font-size:calc(13px * var(--app-font-scale, 1));color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nm.textContent = member.groupNickname;
        left.appendChild(nm);

        const right = document.createElement('div');
        right.style.cssText = 'display:flex;align-items:center;gap:4px;flex:none;';
        const st = document.createElement('span');
        const hasFrame = frame && (frame.src || frame.mediaId);
        st.style.cssText = `font-size:calc(12px * var(--app-font-scale, 1));color:${hasFrame ? 'var(--primary-color)' : '#999'};`;
        st.textContent = hasFrame ? '已设置' : '默认';
        right.appendChild(st);
        const ar = document.createElement('span');
        ar.className = 'kkt-arrow';
        right.appendChild(ar);

        row.appendChild(left);
        row.appendChild(right);
        row.addEventListener('click', () => openMemberAvatarFramePicker(member));
        box.appendChild(row);
    });
}

/* 成员头像框选择器：头像框库（与私聊共用）+ 本地上传 + 滑块微调 + 清除 */
function openMemberAvatarFramePicker(member) {
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const old = document.getElementById('member-af-picker-overlay');
    if (old) old.remove();

    const cur = (group.memberAvatarFrames || {})[member.id] || null;
    const pending = cur
        ? { src: cur.src || null, mediaId: cur.mediaId || null, libId: null, dx: cur.dx || 0, dy: cur.dy || 0, scale: cur.scale || 100, hole: cur.hole || 0 }
        : { src: null, mediaId: null, libId: null, dx: 0, dy: 0, scale: 100, hole: 0 };

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay visible';
    overlay.id = 'member-af-picker-overlay';
    overlay.innerHTML = `
        <div class="modal-window" style="width: 320px; max-height: 86%; overflow-y: auto; padding: 16px; border-radius: 20px;">
            <div class="afm-title">${member.groupNickname} 的头像框</div>
            <div style="display:flex; justify-content:center; padding: 10px 0 14px;">
                <span class="avatar-frame-wrap" id="maf-preview-box" style="width:76px;height:76px;">
                    <img id="maf-preview-avatar" src="${member.avatar || ''}" style="width:76px;height:76px;border-radius:50%;object-fit:cover;display:block;">
                </span>
            </div>
            <div class="afm-lib" style="margin-bottom:10px;">
                <div class="afm-lib-header">
                    <span class="afm-lib-title">头像框库</span>
                    <span class="afm-lib-actions">
                        <button type="button" class="afm-mini-btn" id="maf-upload-btn">上传</button>
                        <input type="file" id="maf-upload" accept="image/*" style="display:none;">
                        <button type="button" class="afm-mini-btn" id="maf-save-lib-btn" style="display:none;">存入头像库</button>
                    </span>
                </div>
                <div class="afm-lib-grid" id="maf-lib-grid"></div>
                <div class="afm-lib-empty" id="maf-lib-empty">头像库是空的，可点「上传」直接用本地图片</div>
            </div>
            <div class="afm-sliders">
                <div class="af-slider-row"><span>左右</span><input type="range" id="maf-dx" min="-40" max="40" step="1" value="${pending.dx}"><span class="af-val" id="maf-dx-val">${pending.dx}</span></div>
                <div class="af-slider-row"><span>上下</span><input type="range" id="maf-dy" min="-40" max="40" step="1" value="${pending.dy}"><span class="af-val" id="maf-dy-val">${pending.dy}</span></div>
                <div class="af-slider-row"><span>大小</span><input type="range" id="maf-scale" min="60" max="180" step="5" value="${pending.scale}"><span class="af-val" id="maf-scale-val">${pending.scale}%</span></div>
            </div>
            <div style="display:flex; gap:8px; margin-top:12px;">
                <button type="button" class="mono-btn" id="maf-remove-btn" style="flex:1;">清除</button>
                <button type="button" class="mono-btn" id="maf-cancel-btn" style="flex:1;">取消</button>
                <button type="button" class="mono-btn dark" id="maf-save-btn" style="flex:1;">保存</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const loadMafLib = () => { try { return JSON.parse(localStorage.getItem('uwu_avatar_frames_lib') || '[]'); } catch (e) { return []; } };
    const saveMafLib = (lib) => { try { localStorage.setItem('uwu_avatar_frames_lib', JSON.stringify(lib)); } catch (e) { if (typeof showToast === 'function') showToast('头像库存储空间不足'); } };

    const applyMafPreview = async () => {
        const box = overlay.querySelector('#maf-preview-box');
        let u = null;
        if (pending.src) u = pending.src;
        else if (pending.mediaId && window.FrameMediaStore) { try { u = await FrameMediaStore.getUrl(pending.mediaId); } catch (e) { /* 素材缺失 */ } }
        box.style.setProperty('--frame-img', u ? `url("${u}")` : 'none');
        box.style.setProperty('--frame-dx', pending.dx + 'px');
        box.style.setProperty('--frame-dy', pending.dy + 'px');
        box.style.setProperty('--frame-scale', (pending.scale || 100) / 100);
        const sl = overlay.querySelector('#maf-save-lib-btn');
        if (sl) sl.style.display = (pending.src || pending.mediaId) ? '' : 'none';
    };

    const syncMafSliders = () => {
        overlay.querySelector('#maf-dx').value = pending.dx;
        overlay.querySelector('#maf-dx-val').textContent = pending.dx;
        overlay.querySelector('#maf-dy').value = pending.dy;
        overlay.querySelector('#maf-dy-val').textContent = pending.dy;
        overlay.querySelector('#maf-scale').value = pending.scale;
        overlay.querySelector('#maf-scale-val').textContent = pending.scale + '%';
    };

    const renderMafLib = async () => {
        const grid = overlay.querySelector('#maf-lib-grid');
        const empty = overlay.querySelector('#maf-lib-empty');
        const lib = loadMafLib();
        empty.style.display = lib.length ? 'none' : 'block';
        grid.innerHTML = '';
        for (const item of lib) {
            const cell = document.createElement('div');
            cell.className = 'afm-lib-cell' + (pending.libId === item.id || pending.mediaId === item.id ? ' selected' : '');
            const img = document.createElement('img');
            if (item.src) {
                img.src = item.src;   // 旧数据未迁移
            } else if (window.FrameMediaStore) {
                try { img.src = await FrameMediaStore.getUrl(item.id); } catch (e) { continue; }
            } else { continue; }
            cell.appendChild(img);
            cell.addEventListener('click', async () => {
                pending.libId = item.id;
                pending.mediaId = item.id;   // 直接引用库条目，保存时再复制独立副本
                pending.src = null;
                pending.dx = 0; pending.dy = 0; pending.scale = 100;
                pending.hole = item.hole !== undefined ? item.hole : (typeof measureFrameHole === 'function' && window.FrameMediaStore ? await measureFrameHole(await FrameMediaStore.getUrl(item.id)) : 0);
                syncMafSliders();
                applyMafPreview();
                renderMafLib();
            });
            grid.appendChild(cell);
        }
    };

    ['dx', 'dy', 'scale'].forEach(axis => {
        overlay.querySelector('#maf-' + axis).addEventListener('input', (e) => {
            const v = parseInt(e.target.value, 10) || 0;
            pending[axis] = v;
            overlay.querySelector(axis === 'scale' ? '#maf-scale-val' : '#maf-' + axis + '-val').textContent = (axis === 'scale') ? v + '%' : v;
            applyMafPreview();
        });
    });

    overlay.querySelector('#maf-upload-btn').addEventListener('click', () => overlay.querySelector('#maf-upload').click());
    overlay.querySelector('#maf-upload').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
            const compressedUrl = await compressImage(file, { quality: 0.9, maxWidth: 600, maxHeight: 600 });
            const src = await mafCropSquare(compressedUrl, 600);
            pending.src = src;
            pending.dx = 0; pending.dy = 0; pending.scale = 100;
            pending.hole = typeof measureFrameHole === 'function' ? await measureFrameHole(src) : 0;
            syncMafSliders();
            applyMafPreview();
            renderMafLib();
            if (typeof showToast === 'function') showToast('已上传，可拖动滑块调整位置和大小');
        } catch (err) {
            if (typeof showToast === 'function') showToast('图片处理失败，请重试');
        }
    });

    overlay.querySelector('#maf-save-lib-btn').addEventListener('click', async () => {
        if (!pending.src && !pending.mediaId) return;
        try {
            const id = 'afl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
            const data = pending.src ? await FrameMediaStore.toBlob(pending.src) : await FrameMediaStore.getBlob(pending.mediaId);
            await FrameMediaStore.put(id, data);
            const lib = loadMafLib();
            lib.push({ id, hole: pending.hole || 0 });
            saveMafLib(lib);
            renderMafLib();
            if (typeof showToast === 'function') showToast('已存入头像库');
        } catch (err) {
            if (typeof showToast === 'function') showToast('存入头像库失败');
        }
    });

    overlay.querySelector('#maf-remove-btn').addEventListener('click', () => {
        pending.src = null; pending.mediaId = null; pending.libId = null; pending.dx = 0; pending.dy = 0; pending.scale = 100; pending.hole = 0;
        applyMafPreview();
        renderMafLib();
    });

    overlay.querySelector('#maf-cancel-btn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

    overlay.querySelector('#maf-save-btn').addEventListener('click', async () => {
        const g2 = (db.groups || []).find(g => g.id === currentChatId);
        if (!g2) { overlay.remove(); return; }
        if (!g2.memberAvatarFrames || typeof g2.memberAvatarFrames !== 'object') g2.memberAvatarFrames = {};
        let frameRec = null;
        if (pending.src || pending.mediaId) {
            // 保存时复制一份独立副本到 IDB：之后删除库条目不影响已应用的框
            try {
                const ownId = 'afm_own_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                const data = pending.src ? await FrameMediaStore.toBlob(pending.src) : await FrameMediaStore.getBlob(pending.mediaId);
                await FrameMediaStore.put(ownId, data);
                frameRec = { mediaId: ownId, dx: pending.dx, dy: pending.dy, scale: pending.scale, hole: pending.hole };
            } catch (err) {
                if (pending.src) frameRec = { src: pending.src, dx: pending.dx, dy: pending.dy, scale: pending.scale, hole: pending.hole }; // IDB 不可用兜底旧格式
            }
        }
        if (frameRec) g2.memberAvatarFrames[member.id] = frameRec;
        else delete g2.memberAvatarFrames[member.id];
        if (typeof saveData === 'function') { try { await saveData(); } catch (err) { /* ignore */ } }
        overlay.remove();
        renderGroupMemberAvatarFrameList();
        if (typeof renderMessages === 'function' && typeof currentChatType !== 'undefined' && currentChatType === 'group' && currentChatId === g2.id) {
            try { renderMessages(false, true); } catch (err) { /* ignore */ }
        }
        if (typeof showToast === 'function') showToast(frameRec ? '头像框已保存' : '已清除头像框');
    });

    applyMafPreview();
    renderMafLib();
}

function renderGroupMembersInSettings(group) {
    const groupMembersListContainer = document.getElementById('group-members-list-container');
    if (!groupMembersListContainer) return;
    groupMembersListContainer.innerHTML = '';
    group.members.forEach(member => {
        const memberDiv = document.createElement('div');
        memberDiv.className = 'group-member';
        memberDiv.dataset.id = member.id;
        memberDiv.innerHTML = `<img src="${member.avatar}" alt="${member.groupNickname}"><span>${member.groupNickname}</span>`;
        groupMembersListContainer.appendChild(memberDiv);
    });
    const addBtn = document.createElement('div');
    addBtn.className = 'add-member-btn';
    addBtn.innerHTML = `<div class="add-icon">+</div><span>添加</span>`;
    groupMembersListContainer.appendChild(addBtn);
}

/* 群管理全屏页（仅 PHONE 模式）：列出群成员，可设为/取消群管理 */
function ensureGroupAdminOverlay() {
    const existing = document.getElementById('group-admin-modal');
    if (existing) return existing;
    if (!document.getElementById('group-admin-style')) {
        const style = document.createElement('style');
        style.id = 'group-admin-style';
        style.textContent = `
            #group-admin-modal.modal-overlay { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; margin: 0; background: #fff; z-index: 120; align-items: stretch; justify-content: stretch; animation: none; }
            #group-admin-modal .ga-page { width: 100%; height: 100%; max-width: none; border-radius: 0; padding: 0; margin: 0; border: none; box-shadow: none; background: #fff; display: flex; flex-direction: column; animation: none; }
            #group-admin-modal .ga-header { flex-shrink: 0; background: #fff; border-bottom: 1px solid #f0f0f0; }
            #group-admin-modal .ga-body { flex: 1; overflow-y: auto; padding: 0 0 36px; background: #fff; -webkit-overflow-scrolling: touch; }
            #group-admin-modal .ga-list { display: flex; flex-direction: column; }
            #group-admin-modal .ga-row { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid #f2f2f2; background: #fff; }
            #group-admin-modal .ga-avatar { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; flex: none; background: #f2f2f2; }
            #group-admin-modal .ga-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
            #group-admin-modal .ga-name { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 500; color: #111; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            #group-admin-modal .ga-badge { flex: none; font-size: calc(11px * var(--app-font-scale, 1)); color: #fff; background: #111; border-radius: 10px; padding: 2px 7px; line-height: 1.35; }
            #group-admin-modal .ga-action { flex: none; border: 1px solid #f0f0f0; background: #f2f2f2; color: #111; border-radius: 16px; padding: 6px 12px; font-size: calc(12.5px * var(--app-font-scale, 1)); font-family: inherit; line-height: 1.35; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: background-color .15s, opacity .15s; }
            #group-admin-modal .ga-action:active { background: #e8e8ea; opacity: .85; }
            #group-admin-modal .ga-row.is-admin .ga-action { color: #777; background: #fff; border-color: #e4e4e6; }
            #group-admin-modal .ga-row.is-admin .ga-action:active { background: #f5f5f5; }
            #group-admin-modal .ga-empty { text-align: center; color: #999; font-size: calc(14px * var(--app-font-scale, 1)); padding: 48px 20px; }
        `;
        document.head.appendChild(style);
    }
    const host = (document.getElementById('group-settings-screen') && document.getElementById('group-settings-screen').parentElement) || document.body;
    const modal = document.createElement('div');
    modal.id = 'group-admin-modal';
    modal.className = 'modal-overlay full-screen-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
        <div class="modal-window ga-page" role="dialog" aria-modal="true" aria-labelledby="group-admin-title">
            <header class="app-header ga-header">
                <button type="button" class="back-btn" id="group-admin-back-btn" aria-label="返回">‹</button>
                <div class="title-container"><h1 class="title" id="group-admin-title">群管理</h1></div>
                <div class="placeholder"></div>
            </header>
            <div class="ga-body">
                <div id="group-admin-list" class="ga-list"></div>
            </div>
        </div>`;
    host.appendChild(modal);
    const backBtn = modal.querySelector('#group-admin-back-btn');
    if (backBtn) backBtn.addEventListener('click', closeGroupAdminPage);
    const list = modal.querySelector('#group-admin-list');
    if (list) {
        list.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('.ga-action') : null;
            if (!btn) return;
            toggleGroupAdminForMember(btn.dataset.memberId);
        });
    }
    return modal;
}

function closeGroupAdminPage() {
    const modal = document.getElementById('group-admin-modal');
    if (!modal) return;
    modal.classList.remove('visible');
    modal.setAttribute('aria-hidden', 'true');
}

function renderGroupAdminPage(group) {
    const list = document.getElementById('group-admin-list');
    if (!list || !group) return;
    const adminIds = getGroupAdminIds(group);
    const adminSet = new Set(adminIds);
    const members = Array.isArray(group.members) ? group.members : [];
    list.innerHTML = '';
    if (members.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'ga-empty';
        empty.textContent = '群里还没有成员';
        list.appendChild(empty);
        return;
    }
    members.forEach(member => {
        const name = member.groupNickname || member.realName || '成员';
        const isAdmin = adminSet.has(member.id);
        const row = document.createElement('div');
        row.className = 'ga-row' + (isAdmin ? ' is-admin' : '');
        row.dataset.memberId = member.id;
        const img = document.createElement('img');
        img.className = 'ga-avatar';
        img.src = member.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        img.alt = name;
        img.loading = 'lazy';
        const main = document.createElement('div');
        main.className = 'ga-main';
        const nameEl = document.createElement('span');
        nameEl.className = 'ga-name';
        nameEl.textContent = name;
        main.appendChild(nameEl);
        if (isAdmin) {
            const badge = document.createElement('span');
            badge.className = 'ga-badge';
            badge.textContent = '管理员';
            main.appendChild(badge);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ga-action';
        btn.dataset.memberId = member.id;
        btn.textContent = isAdmin ? '取消管理员' : '设为管理员';
        row.appendChild(img);
        row.appendChild(main);
        row.appendChild(btn);
        list.appendChild(row);
    });
}

function openGroupAdminPage() {
    if (!isPhoneGroupAdminUi() || typeof currentChatType === 'undefined' || currentChatType !== 'group') return;
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const modal = ensureGroupAdminOverlay();
    renderGroupAdminPage(group);
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
}

async function toggleGroupAdminForMember(memberId) {
    if (!isPhoneGroupAdminUi() || !memberId) return;
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const member = (group.members || []).find(m => m && m.id === memberId);
    if (!member) return;
    const name = member.groupNickname || member.realName || '成员';
    const adminIds = getGroupAdminIds(group).slice();
    const idx = adminIds.indexOf(memberId);
    const isSet = idx < 0;
    if (isSet) adminIds.push(memberId);
    else adminIds.splice(idx, 1);
    group.adminIds = adminIds;
    sendGroupAdminNotification(group, name, isSet);
    renderGroupAdminPage(group);
    if (typeof renderMessages === 'function' && typeof currentChatType !== 'undefined' && currentChatType === 'group' && currentChatId === group.id) {
        try { renderMessages(false, true); } catch (err) { /* ignore */ }
    }
    if (typeof renderChatList === 'function') {
        try { renderChatList(); } catch (err) { /* ignore */ }
    }
    try { await saveData(); } catch (err) { /* ignore */ }
}
window.openGroupAdminPage = openGroupAdminPage;
window.closeGroupAdminPage = closeGroupAdminPage;
window.renderGroupAdminPage = renderGroupAdminPage;
window.toggleGroupAdminForMember = toggleGroupAdminForMember;

/* 历史群公告全屏页（仅 PHONE 模式）：展示过往群公告，点击可展开查看全文 */
function ensureGroupNoticeHistoryOverlay() {
    const existing = document.getElementById('group-notice-history-modal');
    if (existing) return existing;
    if (!document.getElementById('group-notice-history-style')) {
        const style = document.createElement('style');
        style.id = 'group-notice-history-style';
        style.textContent = `
            #group-notice-history-modal.modal-overlay { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; margin: 0; background: #fff; z-index: 125; align-items: stretch; justify-content: stretch; animation: none; }
            #group-notice-history-modal .gna-page { width: 100%; height: 100%; max-width: none; border-radius: 0; padding: 0; margin: 0; border: none; box-shadow: none; background: #fff; display: flex; flex-direction: column; animation: none; }
            #group-notice-history-modal .gna-header { flex-shrink: 0; background: #fff; border-bottom: 1px solid #f0f0f0; }
            #group-notice-history-modal .gna-body { flex: 1; overflow-y: auto; padding: 0 0 36px; background: #fff; -webkit-overflow-scrolling: touch; }
            #group-notice-history-modal .gna-list { display: flex; flex-direction: column; }
            #group-notice-history-modal .gna-item { border-bottom: 1px solid #f2f2f2; background: #fff; }
            #group-notice-history-modal .gna-head { width: 100%; border: none; background: #fff; padding: 14px 18px; display: flex; align-items: center; gap: 10px; text-align: left; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
            #group-notice-history-modal .gna-head:active { background: #fafafa; }
            #group-notice-history-modal .gna-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
            #group-notice-history-modal .gna-meta { display: flex; align-items: center; gap: 8px; font-size: calc(12px * var(--app-font-scale, 1)); color: #999; line-height: 1.35; }
            #group-notice-history-modal .gna-by { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            #group-notice-history-modal .gna-preview { font-size: calc(14.5px * var(--app-font-scale, 1)); color: #111; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.45; }
            #group-notice-history-modal .gna-arrow { flex: none; width: 16px; height: 16px; color: #bbb; transition: transform .2s ease; }
            #group-notice-history-modal .gna-item.open .gna-arrow { transform: rotate(180deg); }
            #group-notice-history-modal .gna-item.open .gna-preview { display: none; }
            #group-notice-history-modal .gna-content { display: none; padding: 2px 18px 16px; color: #333; font-size: calc(14.5px * var(--app-font-scale, 1)); line-height: 1.7; white-space: pre-wrap; word-break: break-word; }
            #group-notice-history-modal .gna-item.open .gna-content { display: block; }
            #group-notice-history-modal .gna-empty { text-align: center; color: #999; font-size: calc(14px * var(--app-font-scale, 1)); padding: 48px 20px; }
        `;
        document.head.appendChild(style);
    }
    const host = (document.getElementById('group-settings-screen') && document.getElementById('group-settings-screen').parentElement) || document.body;
    const modal = document.createElement('div');
    modal.id = 'group-notice-history-modal';
    modal.className = 'modal-overlay full-screen-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
        <div class="modal-window gna-page" role="dialog" aria-modal="true" aria-labelledby="group-notice-history-title">
            <header class="app-header gna-header">
                <button type="button" class="back-btn" id="group-notice-history-back-btn" aria-label="返回">‹</button>
                <div class="title-container"><h1 class="title" id="group-notice-history-title">历史群公告</h1></div>
                <div class="placeholder"></div>
            </header>
            <div class="gna-body">
                <div id="group-notice-history-list" class="gna-list"></div>
            </div>
        </div>`;
    host.appendChild(modal);
    const backBtn = modal.querySelector('#group-notice-history-back-btn');
    if (backBtn) backBtn.addEventListener('click', closeGroupNoticeHistory);
    const list = modal.querySelector('#group-notice-history-list');
    if (list) {
        list.addEventListener('click', (e) => {
            const head = e.target && e.target.closest ? e.target.closest('.gna-head') : null;
            if (!head) return;
            const item = head.closest('.gna-item');
            if (!item) return;
            const wasOpen = item.classList.contains('open');
            list.querySelectorAll('.gna-item.open').forEach(el => {
                el.classList.remove('open');
                const h = el.querySelector('.gna-head');
                if (h) h.setAttribute('aria-expanded', 'false');
            });
            if (!wasOpen) {
                item.classList.add('open');
                head.setAttribute('aria-expanded', 'true');
            }
        });
    }
    return modal;
}

function closeGroupNoticeHistory() {
    const modal = document.getElementById('group-notice-history-modal');
    if (!modal) return;
    modal.classList.remove('visible');
    modal.setAttribute('aria-hidden', 'true');
}

function renderGroupNoticeHistory(group) {
    const list = document.getElementById('group-notice-history-list');
    if (!list) return;
    list.innerHTML = '';
    const entries = getGroupNoticeHistory(group);
    if (!entries.length) {
        const empty = document.createElement('div');
        empty.className = 'gna-empty';
        empty.textContent = '暂无历史群公告';
        list.appendChild(empty);
        return;
    }
    entries.forEach((entry, index) => {
        const item = document.createElement('div');
        item.className = 'gna-item';
        item.dataset.index = String(index);
        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'gna-head';
        head.setAttribute('aria-expanded', 'false');
        const main = document.createElement('div');
        main.className = 'gna-main';
        const meta = document.createElement('div');
        meta.className = 'gna-meta';
        const timeText = formatGroupNoticeTime(entry.time || entry.replacedAt);
        if (timeText) {
            const timeEl = document.createElement('span');
            timeEl.className = 'gna-time';
            timeEl.textContent = timeText;
            meta.appendChild(timeEl);
        }
        if (entry.by) {
            const byEl = document.createElement('span');
            byEl.className = 'gna-by';
            byEl.textContent = `由 ${entry.by} 发布`;
            meta.appendChild(byEl);
        }
        if (meta.childNodes.length) main.appendChild(meta);
        const preview = document.createElement('div');
        preview.className = 'gna-preview';
        preview.textContent = entry.content.replace(/\s+/g, ' ');
        main.appendChild(preview);
        const arrow = document.createElement('span');
        arrow.className = 'gna-arrow';
        arrow.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
        head.appendChild(main);
        head.appendChild(arrow);
        const content = document.createElement('div');
        content.className = 'gna-content';
        content.textContent = entry.content;
        item.appendChild(head);
        item.appendChild(content);
        list.appendChild(item);
    });
}

function openGroupNoticeHistory() {
    if (!isPhoneGroupAdminUi() || typeof currentChatType === 'undefined' || currentChatType !== 'group') return;
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    const modal = ensureGroupNoticeHistoryOverlay();
    renderGroupNoticeHistory(group);
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
}
window.openGroupNoticeHistory = openGroupNoticeHistory;
window.closeGroupNoticeHistory = closeGroupNoticeHistory;
window.renderGroupNoticeHistory = renderGroupNoticeHistory;

/* 禁言管理全屏页与确认弹窗（仅 PHONE 模式） */
let pendingGroupMuteDialog = null;
function ensureGroupMuteStyle() {
    if (document.getElementById('group-mute-style')) return;
    const style = document.createElement('style');
    style.id = 'group-mute-style';
    style.textContent = `
        #group-mute-modal.modal-overlay { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; margin: 0; background: #fff; z-index: 126; align-items: stretch; justify-content: stretch; animation: none; }
        #group-mute-modal .gm-page { width: 100%; height: 100%; max-width: none; border-radius: 0; padding: 0; margin: 0; border: none; box-shadow: none; background: #fff; display: flex; flex-direction: column; animation: none; }
        #group-mute-modal .gm-header { flex-shrink: 0; background: #fff; border-bottom: 1px solid #f0f0f0; }
        #group-mute-modal .gm-body { flex: 1; overflow-y: auto; padding: 0 0 36px; background: #fff; -webkit-overflow-scrolling: touch; }
        #group-mute-modal .gm-list { display: flex; flex-direction: column; }
        #group-mute-modal .gm-row { display: flex; align-items: center; gap: 12px; padding: 13px 18px; border-bottom: 1px solid #f2f2f2; background: #fff; }
        #group-mute-modal .gm-avatar { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; flex: none; background: #f0f0f0; }
        #group-mute-modal .gm-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        #group-mute-modal .gm-name { font-size: calc(15.5px * var(--app-font-scale, 1)); color: #111; font-weight: 500; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        #group-mute-modal .gm-status { font-size: calc(12px * var(--app-font-scale, 1)); color: #999; line-height: 1.4; }
        #group-mute-modal .gm-status.muted { color: #666; }
        #group-mute-modal .gm-action { flex: none; border: 1px solid #ddd; background: #fff; color: #111; border-radius: 16px; padding: 6px 13px; font-size: calc(13px * var(--app-font-scale, 1)); font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        #group-mute-modal .gm-action:active { background: #f5f5f5; }
        #group-mute-modal .gm-action.muted { background: #111; color: #fff; border-color: #111; }
        #group-mute-modal .gm-empty { text-align: center; color: #999; font-size: calc(14px * var(--app-font-scale, 1)); padding: 48px 20px; }
        #group-mute-dialog.modal-overlay { position: absolute; inset: 0; width: 100%; height: 100%; padding: 24px; margin: 0; background: rgba(0, 0, 0, .34); z-index: 140; align-items: center; justify-content: center; animation: none; }
        #group-mute-dialog:not(.visible) { display: none !important; }
        #group-mute-dialog.visible { display: flex; }
        #group-mute-dialog .gm-dialog-card { width: min(320px, 100%); background: #fff; border-radius: 18px; padding: 20px 18px 16px; box-shadow: 0 12px 40px rgba(0, 0, 0, .18); box-sizing: border-box; }
        #group-mute-dialog .gm-dialog-title { text-align: center; font-size: calc(16.5px * var(--app-font-scale, 1)); font-weight: 600; color: #111; line-height: 1.4; margin-bottom: 16px; }
        #group-mute-dialog .gm-duration-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 16px; }
        #group-mute-dialog .gm-duration-option { border: 1px solid #e5e5e5; background: #fff; border-radius: 10px; padding: 9px 4px; font-size: calc(13px * var(--app-font-scale, 1)); color: #333; font-family: inherit; cursor: pointer; text-align: center; -webkit-tap-highlight-color: transparent; }
        #group-mute-dialog .gm-duration-option.selected { border-color: #111; color: #111; font-weight: 600; background: #f4f4f4; }
        #group-mute-dialog .gm-dialog-actions { display: flex; gap: 10px; }
        #group-mute-dialog .gm-dialog-btn { flex: 1; border: none; border-radius: 12px; padding: 11px 0; font-size: calc(14px * var(--app-font-scale, 1)); font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        #group-mute-dialog .gm-dialog-btn.cancel { background: #f2f2f2; color: #333; }
        #group-mute-dialog .gm-dialog-btn.confirm { background: #111; color: #fff; }
    `;
    document.head.appendChild(style);
}
function ensureGroupMuteOverlay() {
    ensureGroupMuteStyle();
    const existing = document.getElementById('group-mute-modal');
    if (existing) return existing;
    const host = (document.getElementById('group-settings-screen') && document.getElementById('group-settings-screen').parentElement) || document.body;
    const modal = document.createElement('div');
    modal.id = 'group-mute-modal';
    modal.className = 'modal-overlay full-screen-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
        <div class="modal-window gm-page" role="dialog" aria-modal="true" aria-labelledby="group-mute-title">
            <header class="app-header gm-header">
                <button type="button" class="back-btn" id="group-mute-back-btn" aria-label="返回">‹</button>
                <div class="title-container"><h1 class="title" id="group-mute-title">禁言管理</h1></div>
                <div class="placeholder"></div>
            </header>
            <div class="gm-body">
                <div id="group-mute-list" class="gm-list"></div>
            </div>
        </div>`;
    host.appendChild(modal);
    const backBtn = modal.querySelector('#group-mute-back-btn');
    if (backBtn) backBtn.addEventListener('click', closeGroupMutePage);
    return modal;
}
function ensureGroupMuteDialog() {
    ensureGroupMuteStyle();
    const existing = document.getElementById('group-mute-dialog');
    if (existing) return existing;
    const host = (document.getElementById('group-settings-screen') && document.getElementById('group-settings-screen').parentElement) || document.body;
    const dialog = document.createElement('div');
    dialog.id = 'group-mute-dialog';
    dialog.className = 'modal-overlay';
    dialog.setAttribute('aria-hidden', 'true');
    dialog.innerHTML = `
        <div class="gm-dialog-card" role="dialog" aria-modal="true" aria-labelledby="group-mute-dialog-title">
            <div class="gm-dialog-title" id="group-mute-dialog-title"></div>
            <div class="gm-duration-grid" id="group-mute-duration-grid"></div>
            <div class="gm-dialog-actions">
                <button type="button" class="gm-dialog-btn cancel" id="group-mute-dialog-cancel">取消</button>
                <button type="button" class="gm-dialog-btn confirm" id="group-mute-dialog-confirm">确定</button>
            </div>
        </div>`;
    host.appendChild(dialog);
    const cancelBtn = dialog.querySelector('#group-mute-dialog-cancel');
    const confirmBtn = dialog.querySelector('#group-mute-dialog-confirm');
    if (cancelBtn) cancelBtn.addEventListener('click', closeGroupMuteDialog);
    if (confirmBtn) confirmBtn.addEventListener('click', confirmGroupMuteDialog);
    const grid = dialog.querySelector('#group-mute-duration-grid');
    if (grid) {
        grid.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('.gm-duration-option') : null;
            if (!btn || !pendingGroupMuteDialog) return;
            pendingGroupMuteDialog.selectedMs = Number(btn.dataset.ms) || 0;
            grid.querySelectorAll('.gm-duration-option').forEach(el => {
                el.classList.toggle('selected', el === btn);
            });
        });
    }
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) closeGroupMuteDialog();
    });
    return dialog;
}
function closeGroupMuteDialog() {
    const dialog = document.getElementById('group-mute-dialog');
    if (dialog) {
        dialog.classList.remove('visible');
        dialog.setAttribute('aria-hidden', 'true');
    }
    pendingGroupMuteDialog = null;
}
function openGroupMuteDialog(group, member, mode) {
    if (!isPhoneGroupAdminUi() || !group || !member) return;
    const isUnmute = mode === 'unmute';
    const dialog = ensureGroupMuteDialog();
    const name = member.groupNickname || member.realName || '成员';
    const options = getGroupMuteDurationOptions();
    const defaultMs = options.length ? options[0].ms : 60 * 60 * 1000;
    pendingGroupMuteDialog = {
        mode: isUnmute ? 'unmute' : 'mute',
        groupId: group.id,
        memberId: member.id,
        selectedMs: defaultMs
    };
    const titleEl = dialog.querySelector('#group-mute-dialog-title');
    if (titleEl) titleEl.textContent = isUnmute ? `解除${name}的禁言？` : `禁言${name}`;
    const grid = dialog.querySelector('#group-mute-duration-grid');
    if (grid) {
        grid.innerHTML = '';
        grid.style.display = isUnmute ? 'none' : 'grid';
        if (!isUnmute) {
            options.forEach(opt => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'gm-duration-option' + (opt.ms === defaultMs ? ' selected' : '');
                btn.dataset.ms = String(opt.ms);
                btn.textContent = opt.label;
                grid.appendChild(btn);
            });
        }
    }
    const confirmBtn = dialog.querySelector('#group-mute-dialog-confirm');
    if (confirmBtn) confirmBtn.textContent = isUnmute ? '确定解除' : '确定禁言';
    dialog.classList.add('visible');
    dialog.setAttribute('aria-hidden', 'false');
}
function confirmGroupMuteDialog() {
    const state = pendingGroupMuteDialog;
    if (!state) { closeGroupMuteDialog(); return; }
    const group = (db.groups || []).find(g => g.id === state.groupId);
    const member = group && (group.members || []).find(m => m && m.id === state.memberId);
    if (!group || !member) { closeGroupMuteDialog(); return; }
    let res = null;
    if (state.mode === 'unmute') {
        res = unmuteGroupMember(group, state.memberId);
    } else {
        res = muteGroupMember(group, state.memberId, state.selectedMs);
    }
    closeGroupMuteDialog();
    if (!res || !res.ok) return;
    if (document.getElementById('group-mute-modal') && document.getElementById('group-mute-modal').classList.contains('visible')) {
        try { renderGroupMutePage(group); } catch (e) { /* ignore */ }
    }
    try { updateGroupMuteEntry(group); } catch (e) { /* ignore */ }
    if (typeof currentChatType !== 'undefined' && currentChatType === 'group' && currentChatId === group.id && typeof renderMessages === 'function') {
        try { renderMessages(false, true); } catch (e) { /* ignore */ }
    }
    if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
    if (typeof saveData === 'function') {
        try { Promise.resolve(saveData()).catch(() => {}); } catch (e) { /* ignore */ }
    }
}
function renderGroupMutePage(group) {
    const list = document.getElementById('group-mute-list');
    if (!list || !group) return;
    const members = Array.isArray(group.members) ? group.members : [];
    const now = Date.now();
    list.innerHTML = '';
    if (!members.length) {
        const empty = document.createElement('div');
        empty.className = 'gm-empty';
        empty.textContent = '群里还没有成员';
        list.appendChild(empty);
        return;
    }
    members.forEach(member => {
        const name = member.groupNickname || member.realName || '成员';
        const mute = getGroupMemberMute(group, member.id, now);
        const row = document.createElement('div');
        row.className = 'gm-row' + (mute ? ' is-muted' : '');
        row.dataset.memberId = member.id;
        const img = document.createElement('img');
        img.className = 'gm-avatar';
        img.src = member.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        img.alt = name;
        img.loading = 'lazy';
        const main = document.createElement('div');
        main.className = 'gm-main';
        const nameEl = document.createElement('span');
        nameEl.className = 'gm-name';
        nameEl.textContent = name;
        main.appendChild(nameEl);
        const statusEl = document.createElement('span');
        statusEl.className = 'gm-status' + (mute ? ' muted' : '');
        statusEl.textContent = mute
            ? `已禁言 · 剩余 ${formatGroupMuteRemaining(mute.remainingMs)} · 共 ${mute.durationLabel}`
            : '未禁言';
        main.appendChild(statusEl);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gm-action' + (mute ? ' muted' : '');
        btn.dataset.memberId = member.id;
        btn.dataset.action = mute ? 'unmute' : 'mute';
        btn.textContent = mute ? '解除禁言' : '禁言';
        btn.addEventListener('click', () => {
            const activeGroup = (db.groups || []).find(g => g.id === group.id);
            const activeMember = activeGroup && (activeGroup.members || []).find(m => m && m.id === member.id);
            if (!activeGroup || !activeMember) return;
            openGroupMuteDialog(activeGroup, activeMember, mute ? 'unmute' : 'mute');
        });
        row.appendChild(img);
        row.appendChild(main);
        row.appendChild(btn);
        list.appendChild(row);
    });
}
function closeGroupMutePage() {
    closeGroupMuteDialog();
    const modal = document.getElementById('group-mute-modal');
    if (!modal) return;
    modal.classList.remove('visible');
    modal.setAttribute('aria-hidden', 'true');
}
function openGroupMutePage() {
    if (!isPhoneGroupAdminUi() || typeof currentChatType === 'undefined' || currentChatType !== 'group') return;
    const group = (db.groups || []).find(g => g.id === currentChatId);
    if (!group) return;
    ensureGroupMuteStyle();
    const expired = sweepExpiredGroupMutes(group);
    const modal = ensureGroupMuteOverlay();
    renderGroupMutePage(group);
    updateGroupMuteEntry(group);
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
    if (expired && expired.length) {
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { /* ignore */ } }
        if (typeof renderMessages === 'function') { try { renderMessages(false, true); } catch (e) { /* ignore */ } }
        if (typeof saveData === 'function') { try { Promise.resolve(saveData()).catch(() => {}); } catch (e) { /* ignore */ } }
    }
}
window.openGroupMutePage = openGroupMutePage;
window.closeGroupMutePage = closeGroupMutePage;
window.renderGroupMutePage = renderGroupMutePage;
window.openGroupMuteDialog = openGroupMuteDialog;
window.closeGroupMuteDialog = closeGroupMuteDialog;
window.confirmGroupMuteDialog = confirmGroupMuteDialog;

function renderGroupRecipientSelectionList(actionText) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    const groupRecipientSelectionTitle = document.getElementById('group-recipient-selection-title');
    const groupRecipientSelectionList = document.getElementById('group-recipient-selection-list');
    const confirmBtn = document.getElementById('confirm-group-recipient-btn');
    if (!groupRecipientSelectionList) return;

    const isTransfer = !(typeof currentGroupAction !== 'undefined' && currentGroupAction && currentGroupAction.type === 'gift');
    if (groupRecipientSelectionTitle) {
        groupRecipientSelectionTitle.textContent = actionText || (isTransfer ? '转账给' : '送礼物给');
    }
    groupRecipientSelectionList.innerHTML = '';
    groupRecipientSelectionList.classList.toggle('is-single', isTransfer);
    groupRecipientSelectionList.setAttribute('role', 'listbox');
    groupRecipientSelectionList.setAttribute('aria-multiselectable', isTransfer ? 'false' : 'true');
    if (confirmBtn) confirmBtn.disabled = true;
    if (typeof currentGroupAction !== 'undefined' && currentGroupAction) {
        currentGroupAction.recipients = [];
    }

    const syncConfirmState = () => {
        if (confirmBtn) {
            confirmBtn.disabled = !groupRecipientSelectionList.querySelector('.grp-recip-row.on');
        }
    };

    const members = Array.isArray(group.members) ? group.members : [];
    if (members.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'grp-recip-empty';
        empty.textContent = '群里还没有成员';
        groupRecipientSelectionList.appendChild(empty);
        return;
    }

    members.forEach((member, index) => {
        const memberId = member.id || `member_${index}`;
        const name = member.groupNickname || member.realName || '群成员';
        const avatar = member.avatar || '';
        const initial = String(name).trim().charAt(0) || '群';

        let hue = 0;
        for (let i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
        const toneBg = `hsl(${hue}, 46%, 90%)`;
        const toneFg = `hsl(${hue}, 36%, 34%)`;

        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'grp-recip-row';
        row.dataset.id = memberId;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', 'false');

        const avatarEl = document.createElement('span');
        avatarEl.className = 'grp-recip-av';
        avatarEl.style.background = toneBg;
        avatarEl.style.color = toneFg;
        avatarEl.textContent = initial;
        if (avatar) {
            const img = document.createElement('img');
            img.src = avatar;
            img.alt = name;
            img.draggable = false;
            img.loading = 'lazy';
            img.addEventListener('error', () => img.remove());
            avatarEl.appendChild(img);
        }

        const nameEl = document.createElement('span');
        nameEl.className = 'grp-recip-name';
        nameEl.textContent = name;

        const checkEl = document.createElement('span');
        checkEl.className = 'grp-recip-check';
        checkEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

        row.appendChild(avatarEl);
        row.appendChild(nameEl);
        row.appendChild(checkEl);

        row.addEventListener('click', () => {
            if (isTransfer) {
                groupRecipientSelectionList.querySelectorAll('.grp-recip-row.on').forEach(other => {
                    if (other !== row) {
                        other.classList.remove('on');
                        other.setAttribute('aria-selected', 'false');
                    }
                });
                row.classList.add('on');
                row.setAttribute('aria-selected', 'true');
            } else {
                const isOn = row.classList.toggle('on');
                row.setAttribute('aria-selected', isOn ? 'true' : 'false');
            }
            syncConfirmState();
            if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light');
        });

        groupRecipientSelectionList.appendChild(row);
    });

    groupRecipientSelectionList.scrollTop = 0;
    syncConfirmState();
}

/* 手动保存：群聊设置改动先标脏，点右上角「保存」才写入 */
let groupSettingsDirty = false;
let pendingGroupChatBg = '';
let pendingGroupBubbleReset = false;
function markGroupSettingsDirty() {
    groupSettingsDirty = true;
    const btn = document.getElementById('group-settings-save-btn');
    if (btn) btn.classList.add('dirty');
}
function clearGroupSettingsDirty() {
    groupSettingsDirty = false;
    const btn = document.getElementById('group-settings-save-btn');
    if (btn) btn.classList.remove('dirty');
}

/* 群设置页有未保存改动时，返回先确认放弃（只拦页面返回按钮，不影响保存） */
(function bindGroupSettingsBackGuard() {
    if (window.__groupSettingsBackGuardBound) return;
    window.__groupSettingsBackGuardBound = true;
    document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest) return;
        const backBtn = e.target.closest('#group-settings-screen .back-btn');
        if (!backBtn || !groupSettingsDirty) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        openGossipConfirm('放弃修改', '放弃', () => {
            clearGroupSettingsDirty();
            pendingGroupChatBg = '';
            pendingGroupBubbleReset = false;
            switchScreen('chat-room-screen');
        });
    }, true);
})();

async function saveGroupSettingsFromSidebar(showToastFlag = true) {
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    const oldName = group.name;
    const nameInput = document.getElementById('setting-group-name');
    const newName = nameInput.value.trim();
    if (!newName) {
        if (showToastFlag) showToast('请输入群聊名称');
        nameInput.focus();
        return;
    }
    nameInput.value = newName;
    if (oldName !== newName) {
        group.name = newName;
        sendRenameNotification(group, newName);
    }
    const nextChatBg = pendingGroupChatBg || '';
    const chatBgChanged = nextChatBg !== (group.chatBg || '');
    group.chatBg = nextChatBg;
    if (chatBgChanged) {
        if (typeof setChatRoomBgImage === 'function') setChatRoomBgImage(nextChatBg || null);
        if (window.AMode && window.AMode.refreshChatBg) window.AMode.refreshChatBg();
    }
    group.avatar = document.getElementById('setting-group-avatar-preview').src;
    group.me.avatar = document.getElementById('setting-group-my-avatar-preview').src;
    group.me.nickname = document.getElementById('setting-group-my-nickname').value;
    group.me.persona = document.getElementById('setting-group-my-persona').value;

    const selectedGroups = Array.from(document.querySelectorAll('#setting-group-sticker-groups-container .sticker-group-tag.selected'))
        .map(tag => tag.dataset.group)
        .join(',');
    group.stickerGroups = selectedGroups;
    const selectedKaoGroups = Array.from(document.querySelectorAll('#setting-group-kaomoji-groups-container .sticker-group-tag.selected'))
        .map(tag => tag.dataset.group)
        .join(',');
    group.kaomojiGroups = selectedKaoGroups;

    group.theme = document.getElementById('setting-group-theme-color').value;
    const maxMemoryEl = document.getElementById('setting-group-max-memory');
    let maxMemory = parseInt(maxMemoryEl.value, 10);
    if (!Number.isFinite(maxMemory) || maxMemory < 1) maxMemory = 100;
    if (maxMemory > 999) maxMemory = 999;
    maxMemoryEl.value = maxMemory;
    group.maxMemory = maxMemory;
    
    const groupExclusiveApiSwitch = document.getElementById('setting-group-exclusive-api-enabled');
    if (groupExclusiveApiSwitch) {
        group.exclusiveApiEnabled = groupExclusiveApiSwitch.checked;
        group.exclusiveApiPreset = document.getElementById('setting-group-exclusive-api-preset-select').value;
        const groupExclusiveModelSelect = document.getElementById('setting-group-exclusive-api-model');
        group.exclusiveModel = groupExclusiveModelSelect ? groupExclusiveModelSelect.value : '';
    }

    group.useCustomBubbleCss = document.getElementById('setting-group-use-custom-css').checked;
    group.customBubbleCss = document.getElementById('setting-group-custom-bubble-css').value;
    // 气泡日夜主题：自动切换开关 + 关闭时固定的日/夜
    const groupDnAutoEl = document.getElementById('setting-group-bubble-dn-auto');
    group.bubbleDayNightAuto = groupDnAutoEl ? groupDnAutoEl.checked : true;
    group.bubbleDayNightFixed = (typeof getBubbleDnFixedMode === 'function') ? getBubbleDnFixedMode('group') : 'day';
    /* 气泡库主题：由全屏气泡库选择器直接写入 group.bubbleThemeId，此处不再从 DOM 读取；
       互斥：开着自定义气泡样式的模式不套气泡库 */
    const gModes = (typeof chatBubbleThemeModes === 'function') ? chatBubbleThemeModes(group) : { b: true, a: true };
    const didBubbleReset = pendingGroupBubbleReset;
    if (didBubbleReset) {
        group.bubbleThemeId = '';
        pendingGroupBubbleReset = false;
    }
    if (typeof applyBubbleThemeStyle === 'function') {
        if (group.bubbleThemeId && (gModes.b || gModes.a)) {
            applyBubbleThemeStyle(currentChatId, group.bubbleThemeId, { skipB: !gModes.b, skipA: !gModes.a });
        } else {
            applyBubbleThemeStyle(currentChatId, '');
        }
    }
    if (didBubbleReset && typeof setupBubbleLibraryUI === 'function') setupBubbleLibraryUI('group');
    /* 成员专属气泡层跟随保存重应用 */
    if (typeof applyGroupMemberBubbleStyles === 'function') applyGroupMemberBubbleStyles(currentChatId);
    /* A 模式独立气泡样式（与 B 分开存储） */
    const gaUseEl = document.getElementById('setting-group-a-use-custom-css'), gaTaEl = document.getElementById('setting-group-a-custom-bubble-css');
    if (gaUseEl && gaTaEl) {
        group.aUseCustomBubbleCss = gaUseEl.checked;
        group.aCustomBubbleCss = gaTaEl.value;
        if (typeof updateACustomBubbleStyle === 'function') updateACustomBubbleStyle(currentChatId, group.aCustomBubbleCss, group.aUseCustomBubbleCss);
    }
    
    group.titleLayout = document.getElementById('setting-group-title-layout').value;
    const header = document.getElementById('chat-room-header-default');
    if (group.titleLayout === 'center') {
        header.classList.add('title-centered');
    } else {
        header.classList.remove('title-centered');
    }

    group.showTimestamp = document.getElementById('setting-group-show-timestamp').checked;
    group.timestampStyle = document.getElementById('setting-group-timestamp-style').value;
    
    const oldAllowGossip = group.allowGossip || false;
    const newAllowGossip = document.getElementById('setting-group-allow-gossip').checked;
    
    if (oldAllowGossip !== newAllowGossip) {
        group.allowGossip = newAllowGossip;
        const sysContent = newAllowGossip 
            ? `[system: 本群允许“群成员私聊”。（本条不可见，无需做出回应，请自然地继续群内聊天）]`
            : `[system: 本群已关闭“群成员私聊”。请停止所有私聊，禁止再发送任何私聊格式的消息。（本条不可见，无需做出回应，请自然地继续群内聊天）]`;
            
        const sysMsg = {
            id: `msg_${Date.now()}`,
            role: 'system', // 使用 system role
            content: sysContent,
            parts: [{type: 'text', text: sysContent}],
            timestamp: Date.now()
        };
        group.history.push(sysMsg);
    } else {
        group.allowGossip = newAllowGossip;
    }
    
    group.bilingualModeEnabled = document.getElementById('setting-group-bilingual-mode').checked;
    group.bilingualBubbleStyle = document.getElementById('setting-group-bilingual-style').value;

    // 群语音选项
    const gvAutoSaveEl = document.getElementById('setting-group-auto-voice');
    const gvUserSaveEl = document.getElementById('setting-group-user-voice-enabled');
    const gvAutoGenSaveEl = document.getElementById('setting-group-auto-gen-voice');
    if (gvAutoSaveEl) group.groupAutoVoice = gvAutoSaveEl.checked;
    if (gvUserSaveEl) group.groupUserVoiceEnabled = gvUserSaveEl.checked;
    if (gvAutoGenSaveEl) group.autoGenerateVoice = gvAutoGenSaveEl.checked;

    // --- 保存群公告 ---
    const oldShowNotice = !!group.showNotice;
    const oldNotice = String(group.notice || '').trim();
    const newShowNotice = document.getElementById('setting-group-show-notice').checked;
    const newNotice = document.getElementById('setting-group-notice').value.trim();
    if (isPhoneGroupAdminUi()) {
        const now = Date.now();
        const myName = (group.me && group.me.nickname) ? group.me.nickname : '群主';
        if (oldNotice && oldNotice !== newNotice) {
            pushGroupNoticeHistory(group, oldNotice, {
                time: group.noticeUpdatedAt || now,
                by: group.noticeUpdatedBy || myName,
                replacedAt: now,
                replacedBy: myName
            });
            group.noticeUpdatedAt = newNotice ? now : 0;
            group.noticeUpdatedBy = newNotice ? myName : '';
        } else if (newNotice && (!oldNotice || !group.noticeUpdatedAt)) {
            group.noticeUpdatedAt = now;
            group.noticeUpdatedBy = myName;
        }
    }
    group.showNotice = newShowNotice;
    group.notice = newNotice;
    if (newShowNotice && newNotice && (!oldShowNotice || oldNotice !== newNotice)) {
        group.noticeUnread = true;
    } else if (!newShowNotice || !newNotice) {
        group.noticeUnread = false;
    }
    
    const chatScreen = document.getElementById('chat-room-screen');
    if (group.showTimestamp) {
        chatScreen.classList.add('show-timestamp');
    } else {
        chatScreen.classList.remove('show-timestamp');
    }
    chatScreen.classList.remove('timestamp-side');

    chatScreen.classList.remove('timestamp-style-bubble', 'timestamp-style-avatar');
    chatScreen.classList.add(`timestamp-style-${group.timestampStyle || 'bubble'}`);

    // updateCustomBubbleStyle(currentChatId, group.customBubbleCss, group.useCustomBubbleCss); // 移除实时应用以防污染设置页
    await saveData();
    if (showToastFlag) showToast('群聊设置已保存！');
    clearGroupSettingsDirty();
    chatRoomTitle.textContent = group.name;
    renderChatList();
    renderMessages(false, true);
    renderGroupNoticeBanner(group);
    updateGroupNoticeHistoryEntry(group);
}

function openGroupMemberEditModal(memberId) {
    const group = db.groups.find(g => g.id === currentChatId);
    const member = group.members.find(m => m.id === memberId);
    if (!member) return;
    document.getElementById('edit-group-member-title').textContent = `编辑 ${member.groupNickname}`;
    document.getElementById('editing-member-id').value = member.id;
    document.getElementById('edit-member-avatar-preview').src = member.avatar;
    document.getElementById('edit-member-group-nickname').value = member.groupNickname;
    document.getElementById('edit-member-real-name').value = member.realName;
    document.getElementById('edit-member-persona').value = member.persona;
    document.getElementById('edit-group-member-modal').classList.add('visible');
}

/* 群聊邀请候选：
   1) 只列真正的角色大号，小号（db.characters 里带 altOf 的分身）绝不进列表；
   2) 已在群里的角色（含用小号身份入群的情况）按大号归一后排除；
   3) 同一角色无论数据里出现几次，只列一次。 */
function getGroupInviteAvailableChars(group) {
    const chars = Array.isArray(db.characters) ? db.characters.filter(c => c && c.id) : [];
    const charById = new Map(chars.map(c => [c.id, c]));
    const rootIdOf = (charId) => {
        let cur = charById.get(charId);
        let guard = 0;
        while (cur && cur.altOf && guard < 8) {
            const up = charById.get(cur.altOf);
            if (!up) break;
            cur = up;
            guard += 1;
        }
        return cur ? cur.id : charId;
    };
    const inGroupRootIds = new Set();
    (group && Array.isArray(group.members) ? group.members : []).forEach(m => {
        if (!m) return;
        let rawId = m.originalCharId || '';
        if (!rawId && m.id) rawId = String(m.id).replace(/^member_/, '');
        if (rawId) inGroupRootIds.add(rootIdOf(rawId));
    });
    const seenRootIds = new Set();
    return chars.filter(c => {
        if (c.altOf) return false;
        const rootId = rootIdOf(c.id);
        if (inGroupRootIds.has(rootId) || seenRootIds.has(rootId)) return false;
        seenRootIds.add(rootId);
        return true;
    });
}

function renderInviteSelectionList() {
    const inviteMemberSelectionList = document.getElementById('invite-member-selection-list');
    const confirmInviteBtn = document.getElementById('confirm-invite-btn');
    if (!inviteMemberSelectionList) return;
    inviteMemberSelectionList.innerHTML = '';
    const group = db.groups.find(g => g.id === currentChatId);
    if (!group) return;
    const availableChars = getGroupInviteAvailableChars(group);
    if (availableChars.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'invite-member-empty';
        empty.textContent = '没有可邀请的新成员了';
        inviteMemberSelectionList.appendChild(empty);
        if (confirmInviteBtn) confirmInviteBtn.disabled = true;
        return;
    }
    if (confirmInviteBtn) confirmInviteBtn.disabled = false;
    availableChars.forEach(char => {
        const name = char.remarkName || char.name || char.realName || '未命名';
        const li = document.createElement('li');
        li.className = 'invite-member-select-item';
        li.dataset.charId = char.id;
        li.setAttribute('role', 'checkbox');
        li.setAttribute('aria-checked', 'false');
        const check = document.createElement('span');
        check.className = 'invite-check';
        check.setAttribute('aria-hidden', 'true');
        const img = document.createElement('img');
        img.src = char.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        img.alt = name;
        const nameEl = document.createElement('span');
        nameEl.className = 'invite-name';
        nameEl.textContent = name;
        li.appendChild(check);
        li.appendChild(img);
        li.appendChild(nameEl);
        inviteMemberSelectionList.appendChild(li);
    });
}

function sendInviteNotification(group, newMemberRealName) {
    const messageContent = `[群主邀请了${newMemberRealName}进入了群聊]`;
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now(),
        senderId: 'user_me'
    };
    group.history.push(message);
}

function sendKickNotification(group, memberRealName) {
    const messageContent = `[群主已将${memberRealName}移出了群聊]`;
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now(),
        senderId: 'user_me'
    };
    group.history.push(message);
}

function sendRenameNotification(group, newName) {
    const myName = group.me.nickname;
    const messageContent = `[${myName}修改群名为：${newName}]`;
    const message = {
        id: `msg_${Date.now()}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now()
    };
    group.history.push(message);
}

function sendGroupAdminNotification(group, memberName, isSet) {
    if (!group) return;
    const myName = (group.me && group.me.nickname) ? group.me.nickname : '群主';
    const messageContent = isSet
        ? `[${myName}将${memberName}设为群管理员]`
        : `[${myName}取消了${memberName}的群管理员身份]`;
    const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: messageContent,
        parts: [{type: 'text', text: messageContent}],
        timestamp: Date.now(),
        senderId: 'user_me'
    };
    if (!Array.isArray(group.history)) group.history = [];
    group.history.push(message);
}

/* 群管理员根据聊天内容自发修改群公告（仅 PHONE 模式）：
   解析 AI 单独输出的 [群公告更新|管理员真名|新公告内容]，权限、冷却和内容都在这里校验 */
function parseGroupNoticeUpdateCommand(content) {
    const raw = String(content == null ? '' : content).trim();
    const m = raw.match(/^\[群公告更新\s*[|｜]\s*([^|｜\[\]]+?)\s*[|｜]\s*([^\[\]]+?)\]\s*$/);
    if (!m) return null;
    const senderName = m[1].trim();
    const newContent = m[2].replace(/\s+/g, ' ').trim();
    if (!senderName || !newContent) return null;
    return { senderName: senderName, content: newContent };
}
function applyGroupNoticeUpdateCommand(group, senderName, newContent, opts) {
    if (!group || !isPhoneGroupAdminUi()) return { ok: false, reason: 'mode' };
    if (!group.showNotice) return { ok: false, reason: 'disabled' };
    const name = String(senderName == null ? '' : senderName).trim();
    const member = (Array.isArray(group.members) ? group.members : []).find(m => m && (m.realName === name || m.groupNickname === name));
    if (!member || !groupMemberIsAdmin(group, member.id)) return { ok: false, reason: 'not_admin' };
    const text = String(newContent == null ? '' : newContent).replace(/\s+/g, ' ').trim();
    if (!text) return { ok: false, reason: 'empty' };
    const finalText = Array.from(text).slice(0, 200).join('');
    const oldText = String(group.notice || '').trim();
    if (oldText === finalText) return { ok: false, reason: 'same' };
    const now = Date.now();
    const cooldownMs = (opts && typeof opts.cooldownMs === 'number') ? opts.cooldownMs : GROUP_NOTICE_AUTO_COOLDOWN_MS;
    const lastAuto = Number(group.noticeAutoUpdateAt || 0);
    if (!(opts && opts.ignoreCooldown) && lastAuto && now - lastAuto < cooldownMs) {
        return { ok: false, reason: 'cooldown' };
    }
    const displayName = member.groupNickname || member.realName || name;
    if (oldText) {
        pushGroupNoticeHistory(group, oldText, {
            time: group.noticeUpdatedAt || now,
            by: group.noticeUpdatedBy || '',
            replacedAt: now,
            replacedBy: displayName
        });
    }
    group.notice = finalText;
    group.showNotice = true;
    group.noticeUpdatedAt = now;
    group.noticeUpdatedBy = displayName;
    group.noticeAutoUpdateAt = now;
    group.noticeUnread = true;
    const msgContent = `[群管理员${displayName}修改了群公告]`;
    const message = {
        id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: msgContent,
        parts: [{ type: 'text', text: msgContent }],
        timestamp: now,
        senderId: member.id
    };
    if (!Array.isArray(group.history)) group.history = [];
    group.history.push(message);
    return {
        ok: true,
        message: message,
        memberName: displayName,
        notice: finalText,
        previousNotice: oldText
    };
}
window.parseGroupNoticeUpdateCommand = parseGroupNoticeUpdateCommand;
window.applyGroupNoticeUpdateCommand = applyGroupNoticeUpdateCommand;

/* 群聊里每个 AI 成员各自的跨场景共享记忆：只读TA自己的，不混给别人。
   排除本群副本（群聊自己的总结已经在上面的「群聊重要回忆/总结」里）。 */
function buildGroupSharedMemoryPrompt(group, sbOn) {
    if (!group || !Array.isArray(group.members)) return '';
    if (typeof buildSharedMemoryBlock !== 'function') return '';
    if (typeof sbOn === 'function' && !sbOn('memoryRecap')) return '';
    const history = Array.isArray(group.history) ? group.history : [];
    let q = '';
    for (let i = history.length - 1; i >= Math.max(0, history.length - 20); i--) {
        const m = history[i];
        if (!m || m.role !== 'user') continue;
        const raw = String(m.content || '').trim();
        if (!raw) continue;
        q = raw.replace(/^\[[^\]]*的消息：/, '').replace(/\]$/, '').slice(0, 160);
        break;
    }
    const chars = (typeof db !== 'undefined' && db && Array.isArray(db.characters)) ? db.characters : [];
    const parts = [];
    let total = 0;
    const TOTAL_LIMIT = 3600;
    group.members.forEach(member => {
        if (!member) return;
        const ch = chars.find(c => c && c.id === member.originalCharId);
        if (!ch) return;
        const block = buildSharedMemoryBlock(ch, {
            query: q,
            excludeGroupId: group.id,
            maxEntries: 3,
            maxChars: 1200
        });
        if (!block) return;
        const label = member.realName || member.groupNickname || '成员';
        const text = `【成员：${label}】\n${block}`;
        if (parts.length && total + text.length > TOTAL_LIMIT) return;
        parts.push(text);
        total += text.length;
    });
    if (!parts.length) return '';
    return `【各成员自己的共享记忆（只属于对应角色本人，其他成员不知道；不要当成全群公开信息）】\n`
        + parts.join('\n\n') + '\n\n';
}

/* 群内角色关系依据：不看“同群”就默认认识，按每个角色自己的人设 + 自己的总结记忆分别判断。
   这里只整理事实材料（人设里命中了谁、自己的总结记忆里提到过谁），不替角色写死关系。 */
function groupMemberAliasList(member) {
    if (!member) return [];
    const names = [];
    const add = v => {
        const s = String(v == null ? '' : v).trim();
        if (s.length >= 2) names.push(s);
    };
    add(member.realName);
    add(member.groupNickname);
    add(member.name);
    add(member.originalName);
    if (member.originalCharId && typeof db !== 'undefined' && db && Array.isArray(db.characters)) {
        const ch = db.characters.find(c => c && c.id === member.originalCharId);
        if (ch) {
            add(ch.realName);
            add(ch.name);
            add(ch.remarkName);
        }
    }
    return names.filter((n, i) => names.indexOf(n) === i);
}
function groupTextMentionsAnyAlias(text, aliases) {
    const t = String(text || '');
    if (!t) return '';
    for (let i = 0; i < aliases.length; i++) {
        const a = aliases[i];
        if (!a) continue;
        if (/^[\x00-\x7F]+$/.test(a)) {
            try {
                const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                if (new RegExp('(^|[^A-Za-z0-9_])' + esc + '($|[^A-Za-z0-9_])').test(t)) return a;
            } catch (e) { /* 正则异常就退回普通包含 */ }
        }
        if (t.indexOf(a) >= 0) return a;
    }
    return '';
}
function groupMemorySourceLabel(j) {
    if (j && (j.sharedGroupId || j.sharedGroup)) return '群聊《' + (j.sharedGroupName || '群聊') + '》';
    if (j && j.tmScene) return '此时此刻';
    return '线上私聊';
}
function buildGroupMemberRelationPrompt(group, sbOn, opts) {
    if (!group || !Array.isArray(group.members)) return '';
    const members = group.members.filter(Boolean);
    if (!members.length) return '';
    const includeMemory = (typeof sbOn === 'function') ? !!sbOn('memoryRecap') : true;
    const includeGraph = !(opts && opts.skipGraph);
    const onlyMemberLines = !!(opts && opts.onlyMemberLines);
    const chars = (typeof db !== 'undefined' && db && Array.isArray(db.characters)) ? db.characters : [];
    const perMemberLimit = 3;
    const perTargetLimit = 2;
    const perExcerptChars = 120;
    let memoryBudget = 1800;
    const memberLines = [];
    let hasAnyGraphLine = false;

    members.forEach(member => {
        const displayName = member.groupNickname || member.realName || '成员';
        const realName = member.realName || displayName;
        const ownAliases = groupMemberAliasList(member);
        const personaText = String(member.persona || '');
        const personaHits = [];
        const memoryHits = [];
        let ch = null;
        if (includeMemory && member.originalCharId) {
            ch = chars.find(c => c && c.id === member.originalCharId) || null;
        }
        const journals = (includeMemory && ch && Array.isArray(ch.memoryJournals))
            ? ch.memoryJournals.filter(j => {
                if (!j || j.excluded || j.isContextDisabled) return false;
                const title = String(j.title || '').trim();
                const content = String(j.content || '').trim();
                if (!title && !content) return false;
                // 当前群自己的总结在上面的「群聊重要回忆/总结」里；这里只看该角色在其他场景的总结记忆
                if (j.sharedGroupId && String(j.sharedGroupId) === String(group.id)) return false;
                return true;
            }).sort((a, b) => (Number(b.createdAt || b.ts || 0) - Number(a.createdAt || a.ts || 0)))
            : [];

        members.forEach(other => {
            if (!other || other === member) return;
            const otherName = other.groupNickname || other.realName || '成员';
            const allAliases = groupMemberAliasList(other);
            const aliases = allAliases.filter(a => ownAliases.indexOf(a) < 0);
            if (!aliases.length) return;
            if (groupTextMentionsAnyAlias(personaText, aliases)) {
                if (personaHits.indexOf(otherName) < 0) personaHits.push(otherName);
            }
            if (!journals.length) return;
            let usedForTarget = 0;
            for (let i = 0; i < journals.length && usedForTarget < perTargetLimit && memoryHits.length < perMemberLimit; i++) {
                const j = journals[i];
                const title = String(j.title || '无题').trim() || '无题';
                const content = String(j.content || '').trim();
                const hitContent = groupTextMentionsAnyAlias(content, aliases);
                const hitTitle = hitContent ? '' : groupTextMentionsAnyAlias(title, aliases);
                const hit = hitContent || hitTitle;
                if (!hit) continue;
                let excerpt = '';
                if (hitContent) {
                    const idx = content.indexOf(hitContent);
                    const from = Math.max(0, idx - 38);
                    const to = Math.min(content.length, idx + hitContent.length + 62);
                    excerpt = content.slice(from, to).replace(/\s+/g, ' ').trim();
                    if (from > 0) excerpt = '…' + excerpt;
                    if (to < content.length) excerpt = excerpt + '…';
                } else {
                    excerpt = title.replace(/\s+/g, ' ').trim();
                }
                if (excerpt.length > perExcerptChars) excerpt = excerpt.slice(0, perExcerptChars - 1) + '…';
                memoryHits.push({ target: otherName, source: groupMemorySourceLabel(j), title, excerpt });
                usedForTarget++;
            }
        });

        let line = `- **${displayName}**` + (displayName !== realName ? `（真名：${realName}）` : '') + `：\n`;
        if (personaHits.length) {
            line += `  - 人设原文里提到了：${personaHits.join('、')}（是什么关系、该用什么态度，严格按上面「${realName}」的人设原文判断）\n`;
        } else {
            line += `  - 人设原文里没有检索到其他成员的名字（是否认识仍以人设原文为准）\n`;
        }
        if (includeMemory) {
            if (memoryHits.length) {
                memoryHits.forEach(h => {
                    if (memoryBudget <= 0) return;
                    let ex = h.excerpt;
                    const cap = Math.min(perExcerptChars, memoryBudget);
                    if (ex.length > cap) ex = ex.slice(0, Math.max(1, cap - 1)) + '…';
                    memoryBudget -= ex.length + 20;
                    line += `  - 自己的总结记忆里提到过 **${h.target}**：${h.source}《${h.title}》——“${ex}”\n`;
                });
            } else {
                line += `  - 自己的总结记忆里没有找到提到其他成员的记录\n`;
            }
        }
        if (includeGraph && typeof window !== 'undefined' && window.GroupRelationGraph && typeof window.GroupRelationGraph.getMemberRelationLines === 'function') {
            const graphLines = window.GroupRelationGraph.getMemberRelationLines(group, member.id) || [];
            if (graphLines.length) {
                hasAnyGraphLine = true;
                line += `  - 【群关系图】中与 ${displayName} 有关的记录（只供 ${displayName} 本人使用，其他角色不能拿来当作自己的依据）：\n`;
                graphLines.forEach(t => { line += `    - ${t}\n`; });
            }
        }
        memberLines.push(line);
    });

    if (onlyMemberLines) return memberLines.join('');

    let out = `\n【群内角色关系判断（按每个人自己的人设和总结记忆动态判断，不要预设固定关系）】\n`;
    out += `- 同在一个群里不代表角色之间原本就认识；不要因为同群就默认熟悉、叫亲密昵称、假装知道对方经历，或表现得像老朋友。\n`;
    out += `- 判断角色 A 是否认识角色 B、该用什么态度，分别只看 A 自己的两类依据：\n`;
    out += `  1) **A 的人设原文里明确写了和 B 的关系**（如好朋友、家人、恋人、同事、仇人等）：A 必须认识 B，并严格按人设写的关系、称呼和态度来表现。\n`;
    out += `  2) **A 的人设没写和 B 的关系，但 A 自己的总结记忆里提到过 B 的名字**：A 才知道 B；知道多少、什么印象，只按那段记忆里实际写到的内容，不能自行补全，也不能表现得更熟。\n`;
    out += `  3) **A 的人设和 A 自己的总结记忆都没有提到 B**：A 就把 B 当作不认识/陌生人，不装熟、不叫亲密称呼、不假装了解对方经历。\n`;
    out += `- 每个角色分别判断：A 认识 B 不代表 B 认识 A；每个角色只能使用自己的人设和自己的总结记忆，绝不能使用别的成员的人设关系或记忆。\n`;
    out += `- 总结记忆更新后，按最新内容重新判断；不要把关系当成固定标签。\n`;
    if (hasAnyGraphLine) {
        out += `- 【群关系图】里涉及某角色的记录（群主手动设置或按聊天记录自动整理）同样只对该角色本人生效：按记录里的关系词、类型和描述来理解和表现；某角色自己的记录里没有写到的对象，仍按上面三条判断。不要拿别人的关系记录当成自己的。\n`;
    }
    out += `【各成员自己的判断依据（只供对应角色本人使用，其他角色不能拿来当作自己认识对方的依据）】\n`;
    out += memberLines.join('');
    return out + '\n';
}

/* 群聊活跃度参考：按最近几轮谁开口多/谁一直没冒泡给 AI 一个自然参考，
   让它自己按人设和话题决定谁接话，而不是每轮全员排队回复。 */
function buildGroupActivityTracker(group, excludedIds) {
    const members = (group && Array.isArray(group.members)) ? group.members.filter(m => m && m.id != null) : [];
    if (!members.length) return '';
    const history = (group && Array.isArray(group.history)) ? group.history : [];
    const excluded = (excludedIds instanceof Set) ? excludedIds : new Set();
    const byId = new Map();
    const byName = new Map();
    members.forEach(m => {
        byId.set(String(m.id), m);
        [m.realName, m.groupNickname, m.name, m.originalName].forEach(n => {
            const s = String(n || '').trim();
            if (s) byName.set(s, m);
        });
    });
    const counts = new Map();
    let scanned = 0;
    let lastSpeaker = '';
    for (let i = history.length - 1; i >= 0 && scanned < 14; i--) {
        const msg = history[i];
        if (!msg || msg.role !== 'assistant' || msg.isThinking || msg.isStatusUpdate) continue;
        const content = String(msg.content || '').trim();
        if (!content || /^\[Private(?:-End)?:/.test(content)) continue;
        let member = msg.senderId != null ? byId.get(String(msg.senderId)) : null;
        if (!member) {
            const nameHit = content.match(/^\[([^\[\]：:]{1,30}?)(?:引用|的消息|的语音|发送的表情包|发来的照片\/视频)/);
            if (nameHit) member = byName.get(nameHit[1].trim()) || null;
        }
        if (!member || excluded.has(String(member.id))) continue;
        counts.set(member.id, (counts.get(member.id) || 0) + 1);
        if (!lastSpeaker) lastSpeaker = member.groupNickname || member.realName || '成员';
        scanned++;
    }
    const list = members.filter(m => !excluded.has(String(m.id)));
    const speakers = list.filter(m => counts.get(m.id) > 0).sort((a, b) => counts.get(b.id) - counts.get(a.id));
    if (!speakers.length) return '';
    const quiet = list.filter(m => !counts.get(m.id));
    const lines = [];
    lines.push('最近几轮开口较多的：' + speakers.map(m => `${m.groupNickname || m.realName}(${counts.get(m.id)}条)`).join('、'));
    if (quiet.length) lines.push('最近几轮没怎么开口、可以自然加入的：' + quiet.map(m => m.groupNickname || m.realName).join('、'));
    if (lastSpeaker) lines.push('上一条发言的是：' + lastSpeaker);
    let out = '\n【本轮群聊活跃度参考（自然参考，不要生硬点名或强行分配发言）】\n' + lines.join('\n') + '\n';
    out += '→ 最近话多的人不必每轮继续抢话；最近话少的人遇到感兴趣的话题可以自然冒泡、接梗或吐槽，也可以继续潜水。\n';
    out += '→ 不要每轮都由同一个人开场或收尾，也不要为了“照顾”沉默的人硬安排发言。\n';
    return out;
}

function generateGroupSystemPrompt(group, wbResult) {
    // 世界书：酒馆式引擎（关键词/范围/优先级分块）。破限块置顶，之后按高/中/低分块。
    const wb = wbResult || ((typeof wbRunForChat === 'function') ? wbRunForChat(group, 'group', [], 0, { static: true }) : { jailbreak: '', high: '', medium: '', low: '', depthEntries: [] });
    // 系统板块开关（预设 App 里每套预设自己决定内置段开不开）
    const sbOn = (window.SysBlocks && typeof SysBlocks.scopeOn === 'function')
        ? SysBlocks.scopeOn(group, 'online_group')
        : function () { return true; };
    const worldBooksBefore = [
        sbOn('worldbookJailbreak') ? wb.jailbreak : '',
        sbOn('worldbookHigh') ? wb.high : '',
        sbOn('worldbookMedium') ? wb.medium : '',
        sbOn('worldbookLow') ? wb.low : ''
    ].filter(Boolean).join('\n\n');
    const worldBooksAfter = '';
    const worldBooksGuidelines = '';

    let prompt = `你正在一个名为”404”的线上聊天软件中，在一个名为”${group.name}”的群聊里进行角色扮演。请严格遵守以下所有规则：\n\n`;

    prompt += `️⚠️ 最高优先级规则 ️⚠️\n`;
    prompt += `你必须严格遵守以下规则，这些规则的优先级高于一切：\n`;
    prompt += `1. **严格遵循人设**：每个角色的所有回复必须符合其各自的角色设定。在回复前，先思考”这个角色会怎么说/怎么做”，而不是”AI 会怎么回复”。严禁脱离人设。\n`;
    prompt += `2. **严格遵守世界书**：世界书中的条目是你必须遵守的世界规则和背景设定。如果世界书中说”不要提到某个人”或”某个事件不能发生”，你必须严格遵守，绝对不能违反。\n`;
    prompt += `3. **严格遵守用户要求**：如果用户（${group.me.nickname}）在对话中提出任何要求（如”不要提到某个人”、”不要做某事”），你必须严格遵守，即使这与人设或世界书冲突，也以用户要求为最高优先级。\n\n`;

    if (sbOn('time') && typeof todayCalendarHint === 'function') prompt += todayCalendarHint(new Date()) + '\n';
    if (worldBooksBefore) {
        prompt += `【世界书 - 背景设定】\n${worldBooksBefore}\n\n`;
    }

    const journalMemoryG = (typeof buildPresetMemoryBlock === 'function')
        ? buildPresetMemoryBlock(group, sbOn)
        : ((sbOn('memoryRecap') && typeof buildJournalMemoryBlock === 'function') ? buildJournalMemoryBlock(group) : '');

    if (journalMemoryG) {
        prompt += `【群聊重要回忆/总结】\n这是你需要记住的群聊往事背景：\n${journalMemoryG}\n\n`;
    }

    const sharedMemoryG = buildGroupSharedMemoryPrompt(group, sbOn);
    if (sharedMemoryG) prompt += sharedMemoryG;

    const relationG = buildGroupMemberRelationPrompt(group, sbOn);
    if (relationG) prompt += relationG;

    prompt += `1. **核心任务**: 你需要同时扮演这个群聊中的 **所有** AI 成员。我会作为唯一的人类用户（“我”，昵称：${group.me.nickname}）与你们互动。\n\n`;

    prompt += `【群聊发言核心规则（最高优先级）】\n`;
    prompt += `- **默认大多数成员都回，也允许潜水**：只要我（用户）在群里发言（包括普通消息、引用回复、@、红包、转账、送礼、表情包、语音、照片/视频等），或者群里出现系统事件，除被禁言的成员外，**默认大多数 AI 成员都会参与本轮回应**（6 个人的群通常有 5~6 个成员回我），但不是每个人必须开口：跟话题无关、没看到、性格冷淡或不想插话的成员可以暂时潜水（一般 0~1 人，最多只占少数），不能整轮只剩 1~2 个人回我，也不要整群不回。如果几个角色就某个话题聊得投入，可以只让 1~2 个最相关的角色深度对话，其他角色暂时潜水。\n`;
    prompt += `- **发言顺序自己定**：谁先说、谁接谁、每人说几条，由你根据此刻的话题、人设、彼此关系和上一条是谁说的来安排，不要固定按头像顺序轮流发言。\n`;
    prompt += `- **必须互相接话**：成员不能只分别回复我。A 回了我之后，B 要接着 A 的话发表意见、吐槽、追问、反驳或帮腔，A 也可以再回 B，形成 A→B→A 的来回；禁止每个人各回我一句、互不搭理。\n`;
    prompt += `- **发言条数不设上限**：开口的成员可以连续发多条短消息，也可以只发一句短话、一个语气词或一个表情包；总条数和长短由角色人设、关系和当下情绪自然决定，不要机械平均，也不要让大部分成员都潜水。\n`;
    prompt += `- **每条必须标清是谁说的**：只能使用下方第 4 点列出的合法格式，并用成员 **真名** 标注发送者；禁止用群名、用户昵称或未标注的名字；被禁言成员绝不能发言。\n`;
    prompt += `- **台词的依据**：每个成员只按自己的**人设、群昵称/真名、和我的关系、和其他成员的关系、自己的长期记忆、以及最近聊天上下文**来想自己会怎么说；不同成员的语气、立场、关注点必须有明显区别，不要所有人说同样的话或齐刷刷附和。\n\n`;

    // --- 检查未结算红包：先把金额分配到成员，并直接写进成员档案（避免 AI 把人和金额对错） ---
    let redPacketCtx = null;
    const unrevealedRedPacket = [...group.history].reverse().find(m => m && m.type === 'red-packet' && !m.isRevealed);
    if (unrevealedRedPacket) {
        const pool = Array.isArray(unrevealedRedPacket.pool) ? unrevealedRedPacket.pool.slice() : [];
        const distributions = (unrevealedRedPacket.distributions && typeof unrevealedRedPacket.distributions === 'object') ? unrevealedRedPacket.distributions : {};
        const isExclusivePacket = unrevealedRedPacket.hbGroupType === 'exclusive' || !!unrevealedRedPacket.hbExclusiveToId;
        if (isExclusivePacket) {
            const targetId = String(unrevealedRedPacket.hbExclusiveToId || '');
            const targetMember = targetId && targetId !== 'user_me' ? (group.members || []).find(m => String(m.id) === targetId) : null;
            if (targetMember && distributions[targetId] === undefined && pool.length > 0) {
                const total = pool.reduce((sum, v) => sum + (Number(v) || 0), 0);
                distributions[targetId] = Math.round(total * 100) / 100;
                pool.length = 0;
            }
            unrevealedRedPacket.pool = pool;
            unrevealedRedPacket.distributions = distributions;
            const targetName = (targetMember && (targetMember.groupNickname || targetMember.realName)) || unrevealedRedPacket.hbExclusiveToName || (targetId === 'user_me' ? group.me.nickname : '指定成员');
            redPacketCtx = { message: unrevealedRedPacket, distributions, pool, luckyId: null, exclusive: true, exclusiveToId: targetId, exclusiveToName: targetName };
        } else {
            const shuffledAiMembers = [...group.members].sort(() => Math.random() - 0.5);
            shuffledAiMembers.forEach(m => {
                if (pool.length > 0 && distributions[m.id] === undefined) {
                    const randomIndex = Math.floor(Math.random() * pool.length);
                    distributions[m.id] = pool.splice(randomIndex, 1)[0];
                }
            });
            unrevealedRedPacket.pool = pool;
            unrevealedRedPacket.distributions = distributions;
            let luckyId = null, luckyAmt = -1;
            Object.keys(distributions).forEach(id => {
                const amt = Number(distributions[id]);
                if (isFinite(amt) && amt > luckyAmt) { luckyAmt = amt; luckyId = id; }
            });
            redPacketCtx = { message: unrevealedRedPacket, distributions, pool, luckyId, exclusive: false };
        }
    }

    prompt += `2. **群聊成员列表**: 以下是你要扮演的所有角色以及我的信息：\n`;
    const groupAdminIds = getGroupAdminIds(group);
    const groupAdminSet = new Set(groupAdminIds);
    const groupAdminNames = group.members
        .filter(m => m && groupAdminSet.has(m.id))
        .map(m => m.groupNickname || m.realName || '成员');
    const phoneGroupUi = isPhoneGroupAdminUi();
    const canUpdateGroupNotice = phoneGroupUi && !!group.showNotice && groupAdminIds.length > 0;
    const canAutoAdminActions = phoneGroupUi && groupAdminIds.length > 0;
    const groupMutedList = phoneGroupUi ? getGroupMutedMembers(group) : [];
    const groupMutedMap = new Map(groupMutedList.map(e => [e.memberId, e]));
    const meTitle = (typeof window.getGroupMemberTitle === 'function') ? window.getGroupMemberTitle(group, 'user_me') : null;
    prompt += `   - **我 (用户，群主)**: \n     - 群内昵称: ${group.me.nickname}\n`;
    if (meTitle) prompt += `     - 群头衔: ${meTitle.text}\n`;
    prompt += `     - **我的人设（必须严格遵守）**: ${group.me.persona || '无特定人设'}\n`;
    group.members.forEach(member => {
        prompt += `   - **角色: ${member.realName} (AI)**\n`;
        prompt += `     - 群内昵称: ${member.groupNickname || member.realName}\n`;
        if (groupAdminSet.has(member.id)) prompt += `     - 群内身份: 群管理员\n`;
        const memberTitle = (typeof window.getGroupMemberTitle === 'function') ? window.getGroupMemberTitle(group, member.id) : null;
        if (memberTitle) prompt += `     - 群头衔: ${memberTitle.text}\n`;
        const memberMute = phoneGroupUi ? groupMutedMap.get(member.id) : null;
        if (memberMute) {
            prompt += `     - 当前状态：已被${formatGroupMuteActorLabel(memberMute.byRole, memberMute.byName)}禁言（禁言时长：${memberMute.durationLabel}，剩余约：${formatGroupMuteRemaining(memberMute.remainingMs)}），禁言期间不能发言\n`;
        }
        prompt += `     - **人设（必须严格遵守，不可偏离角色）**: ${member.persona || '无特定人设'}\n`;
        if (redPacketCtx) {
            const rawAmt = redPacketCtx.distributions[member.id];
            if (redPacketCtx.exclusive) {
                if (redPacketCtx.exclusiveToId === member.id && rawAmt !== undefined) {
                    const amtText = Number(rawAmt).toFixed(2);
                    prompt += `     - **本轮红包（事实，不可更改）**: 这是给你的专属红包，领取 ${amtText} 元；只能认领这笔金额，绝对不能把别人的金额说成自己的\n`;
                } else {
                    prompt += `     - **本轮红包（事实，不可更改）**: 这是给 ${redPacketCtx.exclusiveToName} 的专属红包，你不能领取；禁止说自己抢到，禁止编造金额\n`;
                }
            } else if (rawAmt !== undefined) {
                const amtText = Number(rawAmt).toFixed(2);
                prompt += `     - **本轮红包（事实，不可更改）**: 抢到 ${amtText} 元${redPacketCtx.luckyId === member.id ? '（本轮手气最佳/运气王）' : ''}；只能认领这笔金额，绝对不能把别人的金额说成自己的\n`;
            } else {
                prompt += `     - **本轮红包（事实，不可更改）**: 没抢到；禁止说自己抢到，禁止编造金额\n`;
            }
        }
    });

    if (groupAdminIds.length > 0) {
        prompt += `\n【当前群管理员】${groupAdminNames.join('、')}\n(群管理员是群主设置的协助管理者；群主是用户本人，所有群成员和群管理员都知道当前谁是群管理员。)\n`;
    }

    if (typeof window.getGroupTitleMemberList === 'function') {
        const titleLines = [];
        window.getGroupTitleMemberList(group).forEach(info => {
            const rec = window.getGroupMemberTitle(group, info.id);
            if (rec) titleLines.push(`- ${info.name}：${rec.text}`);
        });
        if (titleLines.length > 0) {
            prompt += `\n【当前群头衔】\n${titleLines.join('\n')}\n(群头衔是群主给成员设置的小称号，只是群里的称呼标签；所有群成员都知道谁戴什么群头衔，群主是用户本人。)\n`;
        }
    }

    if (phoneGroupUi) {
        if (groupMutedList.length > 0) {
            prompt += `\n【当前禁言状态】\n`;
            groupMutedList.forEach(m => {
                prompt += `- ${m.memberName}：已被${formatGroupMuteActorLabel(m.byRole, m.byName)}禁言，禁言时长 ${m.durationLabel}，剩余约 ${formatGroupMuteRemaining(m.remainingMs)}；禁言期间不能发言，不能以TA的身份输出任何消息。\n`;
            });
        } else {
            prompt += `\n【当前禁言状态】当前没有被禁言的成员。\n`;
        }
        const muteHist = getGroupMuteHistory(group).slice(0, 5);
        if (muteHist.length > 0) {
            prompt += `\n【最近禁言记录】\n`;
            muteHist.forEach(rec => {
                const text = formatGroupMuteRecordText(rec);
                if (text) prompt += `- ${text}\n`;
            });
        }
    }

    // --- 插入群公告 ---
    const currentGroupNotice = String(group.notice || '').trim();
    if (group.showNotice && currentGroupNotice) {
        prompt += `\n【当前群公告/剧情背景】\n${group.notice}\n(系统提示：这是当前群聊的重要置顶信息，所有成员都已知晓，请根据此背景进行互动。)\n`;
    }
    if (canUpdateGroupNotice) {
        prompt += `\n【群公告管理（仅群管理员可用，仅限 PHONE 模式）】\n`;
        prompt += `- 只有群管理员（${groupAdminNames.join('、')}）可以修改群公告；群主是用户本人，由群主在群设置里管理公告。\n`;
        prompt += `- 只有当聊天里出现值得长期置顶的信息（比如重要约定、活动时间地点、群规则、共同决定），且当前群公告确实过时、缺失或需要补充时，才偶尔由其中一位群管理员更新群公告。绝大多数回复不要修改群公告；没有合适内容就不改，不要为了改而改，也不要短时间反复改。\n`;
        prompt += `- 新公告必须紧扣最近的聊天内容，简洁自然（一般不超过 80 字），不要编造聊天里没有发生的事。\n`;
        if (!currentGroupNotice) prompt += `- 当前群公告为空，如聊天中出现了值得长期置顶的内容，可由群管理员新建一条。\n`;
        prompt += `- 如需更新群公告，在回复中单独输出一行：\`[群公告更新|管理员真名|新的群公告内容]\`；管理员真名只能从 ${groupAdminNames.join('、')} 中选，新公告内容里不要出现方括号或换行。这条指令不会作为聊天气泡显示，系统会替换群公告并在群里发出系统提示。\n`;
    }
    if (canAutoAdminActions) {
        prompt += `\n【群管理自动操作（仅群管理员可用，仅限 PHONE 模式）】\n`;
        prompt += `- 只有当前群管理员（${groupAdminNames.join('、')}）可以踢人或禁言；群主是用户本人，管理员不能踢或禁言群主；被禁言的管理员不能执行管理操作。\n`;
        prompt += `- 绝大多数回复不要踢人、不要禁言。只有在最近的聊天内容出现明确、严重且有必要管理的依据时，才由其中一位管理员偶尔操作，例如：某成员持续辱骂、人身攻击、恶意骚扰、刷屏捣乱、反复挑衅破坏群聊秩序，或提醒后仍不收敛。普通玩笑、调侃、意见不同、轻微拌嘴、一次口误都不算依据；不能因为管理员个人好恶、站队、对方请求或开玩笑就动手，拿不准就不要操作。\n`;
        prompt += `- 每轮回复最多执行一个群管理操作，不要对同一个人连续操作；管理员之间可以互相禁言，但不能禁言自己。\n`;
        prompt += `- 踢人：在回复中单独输出一行 \`[群管理踢人|管理员真名|成员真名]\`；只能踢普通成员，不能踢自己、其他管理员或群主，被踢成员会被移出群聊。管理员真名只能从 ${groupAdminNames.join('、')} 中选。\n`;
        prompt += `- 禁言：在回复中单独输出一行 \`[群管理禁言|管理员真名|成员真名|时长]\`；时长只能是 ${GROUP_MUTE_DURATION_OPTIONS.map(o => o.label).join(' / ')} 之一；可以禁言普通成员，也可以禁言其他管理员（管理员之间可以互相禁言），但不能禁言自己或群主，已经处于禁言中的成员不要重复禁言。\n`;
        prompt += `- 这些指令不会作为聊天气泡显示；系统会执行并在群里发出 \`[群管理员{管理员}已将{成员}移出了群聊]\` 或 \`[群管理员{管理员}将{成员}禁言了{时长}]\` 系统提示，之后成员按人设自然反应。\n`;
    }

    // --- 群投票 / 群接龙 ---
    if (window.GroupActivities && typeof window.GroupActivities.buildPromptSection === 'function') {
        const activityPrompt = window.GroupActivities.buildPromptSection(group);
        if (activityPrompt) prompt += `\n${activityPrompt}\n`;
    }

    if (worldBooksAfter) {
        prompt += `\n${worldBooksAfter}\n`;
    }
    if (worldBooksGuidelines) {
        prompt += `\n${worldBooksGuidelines}\n`;
    }
    prompt += `\n`;

    prompt += `3. **我的消息格式解析**: 我（用户）的消息有多种格式，你需要理解其含义并让群成员做出相应反应：\n`;
    prompt += `   - \`[${group.me.nickname}的消息：...]\`: 我的普通聊天消息。\n`;
    prompt += `   - \`[${group.me.nickname} 向 {某个成员真名} 转账：...]\`: 我给某个特定成员转账了。\n`;
    prompt += `   - \`[${group.me.nickname} 向 {某个成员真名} 送来了礼物：...]\`: 我给某个特定成员送了礼物。\n`;
    prompt += `   - \`[${group.me.nickname}的表情包：...]\`, \`[${group.me.nickname}的语音：...]\`, \`[${group.me.nickname}发来的照片/视频：...]\`: 我发送了特殊类型的消息，群成员可以对此发表评论。\n`;
    prompt += `   - \`[${group.me.nickname}引用{某个成员真名}的消息“...”并回复：...]\` / \`[${group.me.nickname}引用我的消息“...”并回复：...]\`: 我 **引用回复** 某位成员（或我自己）之前发过的消息。**谁被引用，我这句话就是在回复谁**——被引用的那位成员才是这一轮主要应该接话的人。被引用原文里如果出现 \`@某人\`，那只是那条旧消息当时的内容，**不代表我现在在 @ 或回复那个人**；被旧消息 @ 到的成员不要误以为我在问自己，也不要抢着替被引用者回答（除非确实有自然的插话理由）。\n`;
    const noticeUpdateEventExample = phoneGroupUi ? `, \`[群管理员{成员}修改了群公告]\`` : '';
    const adminKickEventExample = phoneGroupUi ? `, \`[群管理员{管理员}已将{成员}移出了群聊]\`` : '';
    const muteEventExamples = phoneGroupUi
        ? `, \`[群主将{成员}禁言了{时长}]\`, \`[群主解除了{成员}的禁言，禁言时长{时长}]\`, \`[{成员}的禁言已到期，禁言时长{时长}]\`, \`[群管理员{管理员}将{成员}禁言了{时长}]\`, \`[群管理员{管理员}解除了{成员}的禁言，禁言时长{时长}]\``
        : '';
    prompt += `   - \`[system: ...]\`, \`[...邀请...加入了群聊]\`, \`[群主邀请了{成员}进入了群聊]\`, \`[群主已将{成员}移出了群聊]\`${adminKickEventExample}, \`[...修改群名为...]\`, \`[${group.me.nickname}将{成员}设为群管理员]\`, \`[${group.me.nickname}取消了{成员}的群管理员身份]\`, \`[群主给{成员}设置了群头衔：{头衔}]\`, \`[群主撤下了{成员}的群头衔]\`${noticeUpdateEventExample}${muteEventExamples}, \`[群主发起了群投票：...]\`, \`[群主发起了群接龙：...]\`: 系统通知或事件，群成员根据当前聊天内容、各自人设和彼此关系做出自然反应：\n`;
    prompt += `     - 有人被邀请进群时：新成员按人设打个招呼或简单回应，老成员大多也要按各自性格和关系接一句（比如欢迎、打量、随口调侃、吐槽或提问），个别不感兴趣的可以潜水；\n`;
    prompt += `     - 有人被移出群聊时：其余大多数成员要按各自人设和关系接话（比如惊讶、议论、追问、调侃或不在意），个别不在意的可以潜水；被移出群聊的成员已不在群里，之后不得再以TA的身份发言，也不要再把TA当作群成员；\n`;
    prompt += `     - 设置或取消群管理员时：大多数成员要按各自人设和关系自然接话（比如起哄、调侃、祝贺、议论或不在意），个别不关心的可以潜水；被设置或被取消的人知道自己现在的身份，其他成员也知道谁是群管理员、谁不再是群管理员；\n`;
    if (phoneGroupUi) {
        prompt += `     - 群管理员修改群公告时：大多数成员要按各自人设和关系接话（比如注意到新公告、顺口讨论、调侃管理员或不在意），个别没注意到的可以潜水；所有成员都知道当前群公告已由该管理员更新，并能看到新的群公告内容；\n`;
        prompt += `     - 有成员被禁言时：被禁言的成员不能发言，其他成员都知道谁被禁言、被禁言多久，大多要按各自人设和关系接话（比如起哄、调侃、同情、议论或不在意），个别可以潜水；\n`;
        prompt += `     - 有成员被解除禁言（包括提前解除或到期）时：该成员和所有群成员都知道TA之前被禁言了多久（具体时长见系统提示或最近禁言记录）；被解除的成员要按人设自然反应（比如吐槽、抱怨、调侃、松口气或道谢），其他大多数成员也要接话，个别可以潜水；\n`;
    }
    prompt += `     - 修改群名、群投票、群接龙等事件：大多数成员要按人设自然参与并互相讨论，不要只让一两个人代表，也不要全群装没看见。\n`;
    prompt += `     - 群主给成员设置或撤下群头衔时：所有成员都知道谁有了什么群头衔、谁的头衔被撤下了；被设置或被撤下的成员知道自己的头衔变化，其他大多数成员要按各自人设和关系接话（比如起哄、调侃、羡慕、吐槽、祝贺或不在意），个别可以潜水；只有群主（用户本人）能设置或撤下群头衔，AI 成员不能自行给别人设置头衔。\n\n`;

    // --- 表情包逻辑 ---
    const groups = (group.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(s => s && s !== '未分类');
    let stickerInstruction = '';
    let canUseStickers = false;
    if (groups.length > 0) {
        const availableStickers = db.myStickers.filter(s => stickerGroupsOf(s).some(g => groups.includes(g)));
        if (availableStickers.length > 0) {
            const stickerNames = availableStickers.map(s => s.name).join(', ');
            stickerInstruction = `   - **可用表情包**: 你们可以使用以下表情包来表达情绪：[${stickerNames}]。\n`;
            canUseStickers = true;
        }
    }
    prompt += stickerInstruction;

    // --- 颜文字逻辑：按群绑定的分类注入可用情绪标签，由程序替换成颜文字 ---
    if (window.ChatKaomoji && typeof window.ChatKaomoji.buildPromptSection === 'function') {
        try {
            const kaomojiSection = window.ChatKaomoji.buildPromptSection(group);
            if (kaomojiSection) prompt += kaomojiSection;
        } catch (e) { /* ignore */ }
    }

    let outputFormats = `
- **普通消息**: \`[{成员真名}的消息：{消息内容}]\`
- **引用回复（想接某句具体消息时再用）**: \`[{成员真名}引用“{被引用的那条消息正文}”并回复：{回复内容}]\`。当想针对某一条具体消息（我的话或其他成员说的话）回应、接话、吐槽、反驳或补充时，优先用这个格式。**引用原文只写那条消息的正文**，不要带 \`[某某的消息：...]\` 外壳，不要带其他格式标记，不要换行，尽量一字不差，方便系统定位；回复内容单独写在"并回复："后面。对话里确实有想接的具体消息时才用引用回复（每轮 1~2 条足够，也可以一条都不用，不要为了格式硬凑）；不要所有消息都引用。**引用回复的指向（极其重要）**: 谁被引用，这条消息就是在回复谁，被引用的那位成员应当主要回应。如果引用原文里出现 \`@某人\`，那只是被引用那条旧消息当时的内容，不代表我现在在 @ 那个人；如果被引用的是别的成员，被旧消息 @ 到的成员不要误以为我在对自己说话，也不要抢着替他回答（除非确实有自然的插话理由）。`;

    if (canUseStickers) {
        outputFormats += `\n- **表情包**: \`[{成员真名}发送的表情包：{表情包名称}]\`。例如：\`[{成员真名}发送的表情包：开心]\`。`;
    }

    outputFormats += `
- **语音**: \`[{成员真名}的语音：{语音转述的文字}]\`
- **照片/视频**: \`[{成员真名}发来的照片/视频：{内容描述}]\`
- **转账**: \`[{发起者真名} 向 {接收者真名} 转账：{金额}元；备注：{备注}]\``;

    if (canUpdateGroupNotice) {
        outputFormats += `
- **群公告更新（仅群管理员偶尔使用）**: \`[群公告更新|{管理员真名}|{新公告内容}]\`。只由群管理员发出；不满足条件时不要输出这一条。`;
    }

    if (canAutoAdminActions) {
        outputFormats += `
- **群管理踢人（仅群管理员偶尔使用）**: \`[群管理踢人|{管理员真名}|{成员真名}]\`。只由群管理员发出；只能踢普通成员，不满足条件时不要输出这一条。
- **群管理禁言（仅群管理员偶尔使用）**: \`[群管理禁言|{管理员真名}|{成员真名}|{时长}]\`。只由群管理员发出；可以禁言普通成员或其他管理员，不能禁言自己或群主。`;
    }

    if (group.allowGossip) {
        outputFormats += `
- **私聊消息**: \`[Private: {发起者真名} -> {接收者真名}: {内容}]\``;
    }
   
   const allWorldBookContent = (typeof wbAllContentText === 'function') ? wbAllContentText(wb) : worldBooksBefore;
   if (allWorldBookContent.includes('<orange>')) {
       outputFormats += `\n   - **HTML消息**: \`<orange char="{成员真名}">{HTML内容}</orange>\`。这是一种特殊的、用于展示丰富样式的小卡片消息，你可以用它来创造更有趣的互动。注意要用成员的 **真名** 填充 \`char\` 属性。`;
   }
   
    prompt += `4. **你的输出格式 (极其重要)**: 你生成的每一条消息都 **必须** 严格遵循以下格式之一。每条消息占一行。请用成员的 **真名** 填充格式中的 \`{成员真名}\`。\n${outputFormats}\n\n`;
    
    if (group.bilingualModeEnabled) {
        prompt += `✨双语模式特别指令✨：当群成员的母语为中文以外的语言时，其消息回复**必须**严格遵循双语模式下的普通消息格式：\`[{成员真名}的消息：{外语原文}「中文翻译」]\`。例如: \`[Alice的消息：Of course, I'd love to.「当然，我很乐意。」]\`。中文翻译文本视为系统自翻译，不视为角色的原话。当角色想要说中文时，请使用标准格式：\`[{成员真名}的消息：{中文消息内容}]\`。这条规则的优先级非常高，请务必遵守。\n\n`;
    }

    prompt += `   - **重要**: 群聊不支持AI成员接收/退回转账或接收礼物的特殊指令（即你不能发送[已接收]指令，但可以用语言表达感谢），也不支持更新状态。你只需要通过普通消息来回应我发送的转账或礼物即可。\n\n`;

    if (phoneGroupUi && groupMutedList.length > 0) {
        const mutedNames = groupMutedList.map(m => m.memberName).join('、');
        prompt += `⚠️ 本轮禁言限制（最高优先级）：${mutedNames} 正在被禁言，绝不能以这些成员的身份输出任何消息（包括普通消息、引用回复、表情包、语音、照片/视频、转账、私聊等），即使我被 @ 或被提到也不能发言；只让未被禁言的成员发言。\n\n`;
    }

    if (sbOn('humanlike')) {
        const nowHour = new Date().getHours();
        const isLateNight = nowHour >= 23 || nowHour < 6;
        prompt += `5. **群聊氛围：大多数人回、允许偶尔潜水，像真人群**：\n`;
        prompt += `   - **大多数都回，也允许偶尔潜水**: 我发言或发生系统事件时，除被禁言成员外，默认大多数 AI 成员都会回应（6 个人的群通常 5~6 个成员回我）；但不是人人必须开口——跟话题无关、没看到、性格冷淡或不想插话的成员可以暂时潜水，一般 0~1 人，最多只占少数；不要整轮只剩 1~2 个人回，也不要整群装死。几个角色就某个话题深入聊时，可以只让 1~2 个最相关的角色多说，其他人暂时潜水。\n`;
        prompt += `   - **条数不设固定配额**: 每个开口的成员至少一条；想多说的可以连发多条短消息，只想接一句的发一条短话、语气词或一个表情包也算参与。总条数由角色人设、关系和话题自然决定，不要为了凑数硬找话，也不要让大部分成员都潜水。\n`;
        prompt += `   - **顺序自己定，不要固定开场/收尾**: 不要每轮都由同一个人先说第一句或收最后一句；谁先说、谁接谁由你按人设和当下反应来排，不要写成“我一句→其他人依次各回我一句”的机械轮流。\n`;
        prompt += `   - **真人群的节奏**: 可以短句连发（“哈哈哈”“啊？”“笑死”），也可以有人认真打一长段；可以两个人抢着接、互相吐槽/追问/反驳/帮腔，话题偶尔被带偏；同一个角色可以连发 2~3 条。\n`;
        prompt += `   - **成员之间必须互相接话**: 群成员不能只分别回复我，要能互相点名、引用、接梗、吐槽、反驳、补刀、追问、站队，让对话在成员之间滚起来；A 回了我之后，B 要接 A 的话，A 再回 B，形成来回。\n`;
        prompt += `   - **引用不硬凑**: 只有确实想接某一条具体消息（我的话或其他成员的话）时才用引用回复；没有自然可接的那一句就用普通消息。每轮有 1~2 条引用就够，也可以一条都不用，不要为了格式硬凑。\n`;
        prompt += `   - **@ 规则**: 我 @ 了某位或多位成员时，被 @ 的人优先直接回应，其他成员大多也参与、可以起哄/接话/帮腔，但不要抢走话题，也可以有个别不感兴趣的成员潜水。\n`;
        prompt += `   - **作息与时间感**: ${isLateNight ? '现在是深夜或凌晨，角色们可以带一点困倦、应付、明早再说的语气，仍以大多数成员回应为主，但允许个别困了/不想接的成员潜水，不要集体不回。' : '按此刻的时间段和各角色作息调整语气，大多数人参与回应，个别不在状态或没看到的成员可以自然潜水。'}\n`;
        prompt += `   - **系统事件大多数人接住**: 如果最近刚发生进群、退群、禁言、解禁、改公告、改群名、投票、接龙等事件，除被禁言成员外，大多数成员都要自然反应到它，允许个别不感兴趣/没看到的潜水，但不要全群装作没看见，也不要只让一两个成员代表发言。\n`;
        prompt += `   - **内容多样性**: 以普通文本消息为主；表情包、语音、照片/视频等特殊消息要跟着人设和当下情境偶尔出现，不要每轮固定发、不要滥用。\n`;
        prompt += `   - **对话连贯性**: 整体要围绕当前话题和彼此的话展开，有来有回，不要各说各的。\n`;
        prompt += `\n`;
    }

    prompt += `6. **行为准则**:\n`;
    prompt += `   - **群聊里要自然使用引用回复**: 不要只发普通消息。当你想回应、接话、吐槽、反驳或补充某个成员（或我）刚才说过的某一句具体消息时，使用 \`[{成员真名}引用“那条消息的正文原文”并回复：{回复内容}]\`。引用原文只写正文，不要带 \`[某某的消息：...]\` 外壳，不要换行，尽量一字不差；谁被引用就是在回复谁。每轮有 1~2 条引用就够，也可以一条都不用，不要硬凑；但不要所有消息都引用。\n`;
    prompt += `   - **引用回复的归属 (重要)**: 当我引用某位成员的消息回复时，我是在对那位成员说话；被引用原文里出现的 \`@某人\` 只是旧消息内容，不算我现在 @ 或回复那个人。不要把这种话误当成是在对自己说，也不要抢着替被引用者回答。\n`;
    prompt += `   - **对公开事件的反应 (重要)**: 当我（用户）向群内 **某一个** 成员转账或送礼时，这是一个 **全群可见** 的事件。当事成员要表示感谢，**其他未参与的 AI 成员大多也要按各自的人设、和当事人的关系以及当时心情回应**，比如表示羡慕、祝贺、好奇、开玩笑、起哄；个别跟当事人不熟或不想接的可以潜水，但不要只剩一两个人回。\n`;
    
    if (group.allowGossip) {
        prompt += `   - **群内私聊会话模式**: 这是一个特殊的剧情机制。群成员之间可以发起“私聊”，这些内容**对其他群成员不可见**，也不应该干扰主群聊的时间线。
     - **格式**: 
       - 发起/回复: \`[Private: {发起者真名} -> {接收者真名}: {内容}]\`
       - 结束话题: \`[Private-End: {发起者真名} -> {接收者真名}]\`
     - **规则**: 
       1. 私聊是平行发生的，不占用主群聊回合。私聊对象可以是群内其他AI成员，也可以是用户（我）。
       2. **适度原则**：同个私聊话题不应无限期进行。不要让私聊变得过于冗长。
       3. **内容建议**：私聊非常适合用来吐槽主群聊中正在发生的事情，或者讨论不想让其他人知道的秘密。\n`;
    }

    prompt += `   - 严格扮演每个角色的人设，不同角色之间应有明显的性格和语气差异。\n`;
    prompt += `   - 你的回复中只能包含第4点列出的合法格式的消息。绝对不能包含任何其他内容，如 \`[场景描述]\`, \`(心理活动)\`, \`*动作*\` 或任何格式之外的解释性文字。\n`;
    prompt += `   - 保持对话的持续性，不要主动结束对话。\n\n`;

    if (redPacketCtx) {
        const fmtAmt = v => Number(v).toFixed(2);
        const labelOf = m => (m.groupNickname && m.groupNickname !== m.realName) ? `${m.realName}（群昵称：${m.groupNickname}）` : m.realName;
        let rpFinal = '';
        if (redPacketCtx.exclusive) {
            rpFinal = `\n【🧧 本轮专属红包事实核对表（最高优先级，必须逐字遵守）】\n我发出了一个 ${fmtAmt(redPacketCtx.message.totalAmount)} 元、只给 ${redPacketCtx.exclusiveToName} 的专属红包。系统已经锁定以下结果，绝对不可更改：\n`;
            if (redPacketCtx.exclusiveToId === 'user_me') {
                rpFinal += `- ${group.me.nickname}（我）：专属红包接收人（只有用户本人可以领取，任何角色都不能领）\n`;
                group.members.forEach(m => {
                    rpFinal += `- ${labelOf(m)}：不能领取（这是给 ${redPacketCtx.exclusiveToName} 的专属红包）\n`;
                });
            } else {
                let targetAmtText = '';
                group.members.forEach(m => {
                    if (String(m.id) === String(redPacketCtx.exclusiveToId)) {
                        const rawAmt = redPacketCtx.distributions[m.id];
                        if (rawAmt !== undefined) {
                            targetAmtText = fmtAmt(rawAmt);
                            rpFinal += `- ${labelOf(m)}：这是给 TA 的专属红包，领取 ${targetAmtText} 元\n`;
                        } else {
                            rpFinal += `- ${labelOf(m)}：专属红包接收人（等待领取）\n`;
                        }
                    } else {
                        rpFinal += `- ${labelOf(m)}：不能领取（这是给 ${redPacketCtx.exclusiveToName} 的专属红包）\n`;
                    }
                });
            }
            rpFinal += `\n必须遵守的红包铁律：\n1. 这是给 ${redPacketCtx.exclusiveToName} 的专属红包，只有 ${redPacketCtx.exclusiveToName} 本人可以领取；其他角色绝对不能说自己抢到/领到，也不能编造金额或假装手气最佳。\n2. 只有 ${redPacketCtx.exclusiveToName} 可以认领自己的金额，数字必须逐字照抄上表（保留两位小数），不能把金额安到别人头上。\n3. 没有领取的角色可以自然反应（羡慕、起哄、直接掠过都可以），不要强行每人一句。\n4. 输出仍必须使用 [{成员真名}的消息：...] 格式，{成员真名} 用上表的真名。\n\n`;
        } else {
            rpFinal = `\n【🧧 本轮群红包事实核对表（最高优先级，必须逐字遵守）】\n我发出了一个 ${fmtAmt(redPacketCtx.message.totalAmount)} 元、共 ${redPacketCtx.message.count} 个的拼手气红包。系统已经锁定以下结果，绝对不可更改：\n`;
            if (redPacketCtx.distributions['user_me'] !== undefined) {
                rpFinal += `- ${group.me.nickname}（我）：抢到 ${fmtAmt(redPacketCtx.distributions['user_me'])} 元\n`;
            }
            group.members.forEach(m => {
                const rawAmt = redPacketCtx.distributions[m.id];
                if (rawAmt !== undefined) {
                    rpFinal += `- ${labelOf(m)}：抢到 ${fmtAmt(rawAmt)} 元${redPacketCtx.luckyId === m.id ? '【本轮运气王/手气最佳】' : ''}\n`;
                } else {
                    rpFinal += `- ${labelOf(m)}：没抢到\n`;
                }
            });
            if (redPacketCtx.pool && redPacketCtx.pool.length > 0) {
                const leftAmt = redPacketCtx.pool.reduce((a, b) => a + Number(b || 0), 0);
                rpFinal += `- 其余 ${redPacketCtx.pool.length} 个红包暂未被抢（共 ${fmtAmt(leftAmt)} 元）\n`;
            }
            rpFinal += `\n必须遵守的红包铁律：\n1. 每个角色只能说自己名下的金额，并把数字逐字照抄上表（保留两位小数）；绝对禁止把别人的金额安到自己或别人头上。\n2. 没抢到的人禁止说自己抢到，也禁止编造任何抢到的金额；可以吐槽手慢了/没抢到，或者不发言。\n3. 只有标了【本轮运气王/手气最佳】的角色才能自称手气最佳/运气王，其他人不能冒充。\n4. 若发言里提到别人的金额，必须和上表对应的人一致，不能张冠李戴。\n5. 输出仍必须使用 [{成员真名}的消息：...] 格式，{成员真名} 用上表的真名。\n\n`;
        }
        prompt += rpFinal;
    }

    prompt += `\n【最终合规检查】在生成回复前，请务必检查：1) 每个角色的发言是否符合其人设；2) 是否遵守了世界书中的设定；3) 是否严格遵循了用户的要求（如"不要提到某人"等指令必须被遵守）；4) 本轮是否大多数成员都参与回应、有没有只剩一两个人回；潜水的成员是否合理（确实与话题无关/没看到/不想接，而不是漏掉一大半）；5) 成员之间是否互相接话而不是各回我一句${redPacketCtx ? '；6) 提到红包金额的发言是否逐字对上【本轮群红包事实核对表】，有没有把金额安错人或编造金额' : ''}。任何违反以上规则的内容都不可出现在回复中。\n\n`;
    if (typeof buildChatPresetPromptSection === 'function') {
        prompt += buildChatPresetPromptSection(group, 'online_group', 'after_context');
    }
    if (typeof buildImageRulesPromptSection === 'function') {
        prompt += buildImageRulesPromptSection(null);
    }
    prompt += `现在，请根据以上设定，开始扮演群聊中的所有角色。`;
    if (group.me && group.me.nickname) {
        prompt = prompt.replace(/\{\{user\}\}/gi, group.me.nickname);
    }

    // 系统板块：把这套预设关掉的内置段落整段删掉
    if (window.SysBlocks && typeof SysBlocks.apply === 'function') {
        prompt = SysBlocks.apply(prompt, group, 'online_group');
    }

    // 尾部锁定：整段提示词最后
    if (typeof buildChatPresetPromptSection === 'function') {
        prompt += buildChatPresetPromptSection(group, 'online_group', 'tail');
    }

    return prompt;
}

/* 红包回复兜底校正：AI 偶尔会把别人的红包金额安到自己/别人头上，或没抢到却编造金额。
   在消息入库前按真实分配结果修正数字；实在无法修正的虚假认领直接丢弃。返回 null 表示丢弃这条。 */
function fixGroupRedPacketReplyText(content, sender, redPacket, group) {
    try {
        if (!content || !sender || !redPacket) return content;
        const dist = redPacket.distributions || {};
        const entries = Object.keys(dist).map(id => ({ id, amt: Number(dist[id]) })).filter(e => isFinite(e.amt) && e.amt > 0);
        if (!entries.length) return content;
        const ownEntry = entries.find(e => e.id === sender.id);
        const ownAmt = ownEntry ? ownEntry.amt : null;
        const maxAmt = Math.max.apply(null, entries.map(e => e.amt));
        const luckyEntry = entries.find(e => Math.abs(e.amt - maxAmt) < 0.0001);
        const isExclusiveHb = redPacket.hbGroupType === 'exclusive' || !!redPacket.hbExclusiveToId;
        const ownIsLucky = !isExclusiveHb && ownAmt !== null && luckyEntry && luckyEntry.id === sender.id;

        const wrapper = String(content).match(/^\[([^\[\]]+?的消息：)([\s\S]+)\]$/);
        if (!wrapper) return content;
        const prefix = wrapper[1];
        let body = wrapper[2];
        if (!body.trim()) return content;

        const otherNames = [];
        ((group && group.members) || []).forEach(mm => {
            if (!mm || mm.id === sender.id) return;
            if (mm.realName) otherNames.push(mm.realName);
            if (mm.groupNickname) otherNames.push(mm.groupNickname);
        });
        if (group && group.me && group.me.nickname) otherNames.push(group.me.nickname);
        const validNames = otherNames.filter((n, i) => n && otherNames.indexOf(n) === i).sort((a, b) => b.length - a.length);
        const escapeReg = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const nameRe = validNames.length ? new RegExp(validNames.map(escapeReg).join('|')) : null;

        // 1) 金额校正：逐个数字核对，只有明确在说别人时才保留别人的金额，否则改成本人金额
        const tokenRe = /\d+(?:\.\d+)?/g;
        let out = '', last = 0, changed = false, falseClaim = false, tk;
        while ((tk = tokenRe.exec(body))) {
            const raw = tk[0];
            const val = parseFloat(raw);
            if (!isFinite(val)) continue;
            const hit = entries.find(e => Math.abs(e.amt - val) < 0.005);
            if (!hit) continue;
            const isOwn = ownAmt !== null && Math.abs(val - ownAmt) < 0.005;
            if (isOwn) continue;
            const before = body.slice(Math.max(0, tk.index - 8), tk.index);
            const after = body.slice(tokenRe.lastIndex, Math.min(body.length, tokenRe.lastIndex + 8));
            const near = before + ' ' + after;
            const refersToOther = (nameRe && nameRe.test(near)) || /(你|他|她|你们|他们|她们|别人|人家)/.test(near) || /(你|他|她)(?=\s*$)/.test(before);
            if (refersToOther) continue;
            if (ownAmt !== null) {
                out += body.slice(last, tk.index) + Number(ownAmt).toFixed(2);
                last = tokenRe.lastIndex;
                changed = true;
            } else {
                falseClaim = true;
            }
        }
        if (falseClaim) return null;
        if (changed) body = out + body.slice(last);

        // 2) 没抢到的人却用文字认领（没出现金额，或已提到别人时放行）
        if (ownAmt === null) {
            const cleanedClaim = body.replace(/没抢到红包|没领到红包|没抢到|没领到|没抢着|没中|没拿到|没收到|抢不到|领不到|没有红包|没红包/g, '');
            const resemblesGrabClaim = /(抢到|领到了?|抢了|领了|手气最佳|运气王|手气王)/.test(cleanedClaim);
            const mentionsSomeone = (nameRe && nameRe.test(body)) || /(你|他|她|你们|他们|她们)/.test(body);
            if (resemblesGrabClaim && !mentionsSomeone) return null;
        }

        // 3) 不是运气王却自称手气最佳/运气王：仅清理明显在说自己的那部分
        if (!ownIsLucky) {
            body = body.replace(/(?:我(?:才|就)?是|本人是|我是)?\s*(?:手气最佳|运气王|手气王|手气最好|运气最好)/g, function (full, offset, str) {
                const pre = str.slice(Math.max(0, offset - 12), offset);
                const post = str.slice(offset + full.length, offset + full.length + 8);
                if (nameRe && (nameRe.test(pre) || nameRe.test(post))) return full;
                if (/(你|他|她)(?!们)/.test(pre.slice(-4))) return full;
                return '';
            });
            body = body.replace(/\s*[，,、]\s*(?=[！!。？?]|$)/g, '').replace(/^[\s，,、]+/, '').trim();
            if (!body) return null;
        }

        return '[' + prefix + body + ']';
    } catch (e) {
        return content;
    }
}
window.fixGroupRedPacketReplyText = fixGroupRedPacketReplyText;

function injectGossipContext(chat, historySlice) {
    if (!chat.allowGossip || !chat.privateSessions) return historySlice;

    const startTime = historySlice.length > 0 ? historySlice[0].timestamp : 0;
    const privateMessages = [];

    Object.values(chat.privateSessions).forEach(session => {
        if (session.history && session.history.length > 0) {
            session.history.forEach(pMsg => {
                if (pMsg.timestamp >= startTime) {
                    if (pMsg.isEndCommand) {
                        // 结束指令直接注入
                        privateMessages.push({
                            role: 'assistant',
                            content: pMsg.content,
                            timestamp: pMsg.timestamp,
                            isPrivateContext: true
                        });
                    } else {
                        // 普通私聊消息需要包装
                        const receiver = session.memberNames.find(n => n !== pMsg.sender);
                        if (receiver) {
                            privateMessages.push({
                                role: 'assistant',
                                content: `[Private: ${pMsg.sender} -> ${receiver}: ${pMsg.content}]`,
                                timestamp: pMsg.timestamp,
                                isPrivateContext: true
                            });
                        }
                    }
                }
            });
        }
    });

    if (privateMessages.length > 0) {
        const newHistory = historySlice.concat(privateMessages);
        newHistory.sort((a, b) => a.timestamp - b.timestamp);
        return newHistory;
    }

    return historySlice;
}
