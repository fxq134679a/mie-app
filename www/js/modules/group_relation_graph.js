// 群关系图：自动按聊天记录更新关系 + 随时编辑两人关系/关系档案 + 对焦/整理/缩放/图例
// 关系数据存在 group.relationGraph：
// { auto: true, interval: 5, count: 0, edges: [{id, from, to, type, label, desc, source, updatedAt}], positions: {nodeId:{x,y}}, lastUpdatedAt, lastReadTs, lastError }
// 每条边只表示一个方向（from 对 to 的关系）；同一对的两个方向各自独立保存、各画一条线。
(function () {
    'use strict';

    const DEFAULT_INTERVAL = 5;
    const MAX_INTERVAL = 99;

    const REL_NEUTRAL = '#6e747b';
    const TYPE_LIST = [
        { id: 'normal', name: '一般', desc: '一般', color: REL_NEUTRAL, dash: '' },
        { id: 'strong', name: '强关系', desc: '强关系', color: '#555b62', dash: '' },
        { id: 'uncertain', name: '不确定', desc: '不确定', color: REL_NEUTRAL, dash: '4 4' },
        { id: 'hostile', name: '敌对', desc: '敌对', color: '#c75b5b', dash: '' },
        { id: 'love', name: '恋爱/暧昧', desc: '恋爱/暧昧', color: '#e07a9e', dash: '' },
        { id: 'friend', name: '朋友', desc: '朋友', color: REL_NEUTRAL, dash: '' },
        { id: 'family', name: '家人', desc: '家人', color: REL_NEUTRAL, dash: '' },
        { id: 'user', name: '与我的关系', desc: '与我的关系', color: REL_NEUTRAL, dash: '' }
    ];
    const TYPE_MAP = {};
    TYPE_LIST.forEach(function (t) { TYPE_MAP[t.id] = t; });

    const LINE_STYLES = [
        { id: 'plain', name: '简约' }
    ];
    const LINE_STYLE_MAP = {};
    LINE_STYLES.forEach(function (s) { LINE_STYLE_MAP[s.id] = s; });
    const DEFAULT_LINE_STYLE = 'plain';
    const SVG_NS = 'http://www.w3.org/2000/svg';

    const USER_ID = 'user_me';
    const DEFAULT_AVATAR = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
    const USER_AVATAR = 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
    const STRANGER_WORDS = ['陌生人', '陌生', '不认识', '不熟', '无', '暂无', 'none', 'null'];

    let modalEl = null;
    let openGroupId = '';
    let connectMode = false;
    let connectPurpose = '';
    let pendingConnectNode = '';
    let focusId = '';
    let legendOpen = false;
    let editorState = null;
    let view = { scale: 1, tx: 0, ty: 0 };
    let dragState = null;
    let pointers = new Map();
    let panState = null;
    let pinchState = null;
    let resizeRaf = 0;
    const updatingGroups = new Set();

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function getGroupById(groupId) {
        if (typeof db === 'undefined' || !db || !Array.isArray(db.groups)) return null;
        return db.groups.find(function (g) { return g && g.id === groupId; }) || null;
    }

    function currentGroup() {
        const gid = openGroupId || (typeof currentChatId !== 'undefined' ? currentChatId : '');
        return getGroupById(gid);
    }

    function getNodeList(group) {
        if (!group) return [];
        const out = [];
        const me = group.me || {};
        out.push({
            id: USER_ID,
            name: me.nickname || '我',
            avatar: me.avatar || USER_AVATAR,
            isMe: true
        });
        (Array.isArray(group.members) ? group.members : []).forEach(function (m) {
            if (!m || !m.id) return;
            out.push({
                id: m.id,
                name: m.groupNickname || m.realName || '成员',
                avatar: m.avatar || DEFAULT_AVATAR,
                isMe: false
            });
        });
        return out;
    }

    function getNodeName(group, id) {
        if (id === USER_ID) {
            const nick = (group && group.me && group.me.nickname) ? String(group.me.nickname) : '我';
            return nick && nick !== '我' ? ('我（' + nick + '）') : '我';
        }
        const m = (group && Array.isArray(group.members) ? group.members : []).find(function (x) { return x && x.id === id; });
        return m ? (m.groupNickname || m.realName || '成员') : '成员';
    }

    // 旧数据兼容：以前一条 mutual:true 的双向线拆成两条独立单向线（只拆一次）
    function splitLegacyMutualEdges(edges) {
        if (!Array.isArray(edges)) return [];
        let hasMutual = false;
        for (let i = 0; i < edges.length; i++) {
            if (edges[i] && edges[i].mutual) { hasMutual = true; break; }
        }
        if (!hasMutual) return edges;
        const existing = new Set();
        edges.forEach(function (e) { if (e && e.from && e.to) existing.add(e.from + '>' + e.to); });
        const out = [];
        edges.forEach(function (e) {
            if (!e || typeof e !== 'object') return;
            if (!e.mutual) {
                out.push(Object.assign({}, e, { mutual: false }));
                return;
            }
            out.push(Object.assign({}, e, { mutual: false }));
            const revKey = e.to + '>' + e.from;
            if (!existing.has(revKey) && e.from && e.to && e.from !== e.to) {
                let revId = String(e.id || ('rel_legacy_' + Date.now())) + '_rev';
                let n = 1;
                while (out.some(function (x) { return x && x.id === revId; })) revId = String(e.id || 'rel_legacy') + '_rev' + (n++);
                out.push(Object.assign({}, e, {
                    id: revId,
                    from: e.to,
                    to: e.from,
                    mutual: false
                }));
                existing.add(revKey);
            }
        });
        return out;
    }

    function ensureGraph(group) {
        if (!group) return null;
        if (!group.relationGraph || typeof group.relationGraph !== 'object' || Array.isArray(group.relationGraph)) {
            group.relationGraph = {};
        }
        const rg = group.relationGraph;
        if (rg.auto === undefined) rg.auto = true;
        let iv = parseInt(rg.interval, 10);
        if (!Number.isFinite(iv) || iv < 1) iv = DEFAULT_INTERVAL;
        if (iv > MAX_INTERVAL) iv = MAX_INTERVAL;
        rg.interval = iv;
        let c = parseInt(rg.count, 10);
        if (!Number.isFinite(c) || c < 0) c = 0;
        rg.count = c % iv;
        if (!Array.isArray(rg.edges)) rg.edges = [];
        rg.edges = splitLegacyMutualEdges(rg.edges);
        if (!rg.positions || typeof rg.positions !== 'object' || Array.isArray(rg.positions)) rg.positions = {};
        // v4：删掉手绘涂鸦风格，统一只保留干净简约的默认线条
        rg.lineStyle = 'plain';
        rg.lineStyleVersion = 4;
        if (!Number.isFinite(Number(rg.lastUpdatedAt))) rg.lastUpdatedAt = 0;
        if (!Number.isFinite(Number(rg.lastReadTs))) rg.lastReadTs = 0;
        rg.lastError = typeof rg.lastError === 'string' ? rg.lastError : '';
        return rg;
    }

    function pruneInvalidEdges(group) {
        const rg = ensureGraph(group);
        if (!rg) return;
        const valid = new Set(getNodeList(group).map(function (n) { return n.id; }));
        rg.edges = rg.edges.filter(function (e) {
            return e && e.id && valid.has(e.from) && valid.has(e.to) && e.from !== e.to;
        });
        Object.keys(rg.positions || {}).forEach(function (id) {
            if (!valid.has(id)) delete rg.positions[id];
        });
    }

    function getTypeMeta(id) {
        return TYPE_MAP[id] || TYPE_MAP.normal;
    }

    function getLineStyle(group) {
        const rg = ensureGraph(group);
        return (rg && LINE_STYLE_MAP[rg.lineStyle]) ? rg.lineStyle : DEFAULT_LINE_STYLE;
    }

    function edgeLabelText(edge) {
        const t = getTypeMeta(edge && edge.type);
        const label = edge && edge.label != null ? String(edge.label).trim() : '';
        return label || t.name;
    }

    function normalizeInterval(v) {
        let n = parseInt(v, 10);
        if (!Number.isFinite(n) || n < 1) n = DEFAULT_INTERVAL;
        if (n > MAX_INTERVAL) n = MAX_INTERVAL;
        return n;
    }

    // ---------- 提示词/数据纯函数 ----------

    function hasGraphRelations(group) {
        if (!group || !group.relationGraph || !Array.isArray(group.relationGraph.edges)) return false;
        return group.relationGraph.edges.length > 0;
    }

    // 某个角色自己名下的关系记录。只返回涉及 TA 的边；不把别人的关系泄露给 TA。
    function getMemberRelationLines(group, memberId) {
        const rg = group && group.relationGraph;
        if (!rg || !Array.isArray(rg.edges) || !rg.edges.length) return [];
        const nodes = new Set(getNodeList(group).map(function (n) { return n.id; }));
        if (!nodes.has(memberId)) return [];
        const lines = [];
        rg.edges.forEach(function (e) {
            if (!e || !nodes.has(e.from) || !nodes.has(e.to)) return;
            if (e.from !== memberId && e.to !== memberId) return;
            const otherId = e.from === memberId ? e.to : e.from;
            const otherName = getNodeName(group, otherId);
            const label = edgeLabelText(e);
            const tp = getTypeMeta(e.type);
            const desc = e.desc ? String(e.desc).trim() : '';
            const descPart = desc ? ('：' + desc) : '';
            if (e.from === memberId) {
                lines.push('对「' + otherName + '」的关系是「' + label + '」' + descPart + '（类型：' + tp.name + '，单向）');
            } else {
                lines.push('「' + otherName + '」对你的关系是「' + label + '」' + descPart + '（类型：' + tp.name + '，单向；这不代表你也同样看对方，你的态度仍按你自己的设定和判断）');
            }
        });
        return lines;
    }

    function buildRelationUpdatePrompt(group, chatText) {
        const nodes = getNodeList(group);
        const rg = ensureGraph(group);
        let lines = [];
        lines.push('你在整理群聊《' + String(group.name || '群聊') + '》的「群关系图」。只根据下面提供的现有关系依据、现有关系图和最近聊天记录，判断是否需要新增、修改或删除关系。不要凭想象编造。');
        lines.push('');
        lines.push('【群成员 ID】');
        nodes.forEach(function (n) {
            if (n.id === USER_ID) {
                lines.push('- ' + USER_ID + '：我（群主，群昵称：' + (n.name || '我') + '）');
            } else {
                const m = (group.members || []).find(function (x) { return x && x.id === n.id; }) || {};
                const real = m.realName || n.name;
                const gnick = m.groupNickname || n.name;
                lines.push('- ' + n.id + '：真名=' + real + '，群内昵称=' + gnick);
            }
        });
        lines.push('');
        lines.push('【关系类型 type】');
        TYPE_LIST.forEach(function (t) {
            lines.push('- ' + t.id + '：' + t.desc);
        });
        lines.push('');
        lines.push('【现有关系图】');
        if (!rg.edges.length) {
            lines.push('（暂无关系记录，所有成员之间默认互不认识/陌生人）');
        } else {
            rg.edges.forEach(function (e) {
                const src = e.source === 'manual' ? 'manual（手动设置，不能修改或删除）' : 'auto（自动整理，可以更新或删除）';
                lines.push('- id=' + e.id + ' | 来源=' + src + ' | ' + getNodeName(group, e.from) + ' → ' + getNodeName(group, e.to)
                    + ' | 类型=' + getTypeMeta(e.type).name + ' | 关系词=' + edgeLabelText(e)
                    + (e.desc ? ' | 描述=' + String(e.desc).replace(/\s+/g, ' ').trim() : ''));
            });
        }
        lines.push('');
        let basis = '';
        if (typeof buildGroupMemberRelationPrompt === 'function') {
            try {
                basis = buildGroupMemberRelationPrompt(group, null, { skipGraph: true, onlyMemberLines: true }) || '';
            } catch (err) { basis = ''; }
        }
        basis = String(basis).trim();
        if (basis) {
            if (basis.length > 4500) basis = basis.slice(0, 4500) + '…';
            lines.push('【人设原文与各自总结记忆里的已知依据（事实基线，不要与之冲突）】');
            lines.push(basis);
            lines.push('');
        }
        lines.push('【最近聊天记录】');
        lines.push(String(chatText || '（无）'));
        lines.push('');
        lines.push('【整理规则】');
        lines.push('1. 默认所有成员互不认识/陌生人；只有聊天里出现明确依据（自我介绍、表明身份、称呼、共同经历、亲密或敌对言行等）才建立或更新关系。仅仅同群聊天、互相接话不等于成为朋友。');
        lines.push('2. 只是聊过几句、还不太熟：可以用 type="normal"，关系词写「刚认识」「群友」等，不要硬写成朋友/恋人。');
        lines.push('3. 明确成为朋友/好朋友用 type="friend"；亲密或暧昧用 type="love"；家人用 type="family"；敌对/宿敌/严重冲突用 type="hostile"；关系特殊且强烈用 type="strong"；还不确定用 type="uncertain"。');
        lines.push('4. 涉及群主「我」（' + USER_ID + '）的关系同样可以设置：没有更具体的类型时用 type="user"（与我的关系），如果明确是恋人/暧昧、敌对、朋友、家人等就用对应的 love/hostile/friend/family，关系词写具体关系，例如「好友」「恋人」「师徒」「母子」等。');
        lines.push('5. 关系按单方向记录：每条记录只表示 from 对 to 这一方对另一方的关系。A 对 B 的关系不等于 B 对 A；如果双方关系不同，要分别输出两条方向相反的记录（A→B 一条、B→A 一条），不要使用 mutual。');
        lines.push('6. 关系词 label 必须写具体关系（2~10字，如「好友」「同桌」「师徒」「宿敌」「恋人」「刚认识」），不能只写「认识/不认识」。描述 desc 用一句话写当前关系或态度依据。');
        lines.push('7. 只输出需要变更的内容，不要重复列出没有变化的关系；没有变化就输出 {"upsert":[],"remove":[]}。');
        lines.push('8. 不要修改或删除来源为 manual 的手动关系；聊天与手动关系冲突时，以手动关系为准，不要动它。');
        lines.push('9. 输出严格 JSON，不要 Markdown、不要解释文字，格式：');
        lines.push('{"upsert":[{"from":"成员id","to":"成员id","type":"friend","label":"好友","desc":"一句话说明当前关系或态度"}],"remove":["要删除的auto关系id"]}');
        return lines.join('\n');
    }

    function collectChatForRelationUpdate(group) {
        const rg = ensureGraph(group);
        const hist = Array.isArray(group.history) ? group.history : [];
        const visible = [];
        hist.forEach(function (m) {
            if (!m) return;
            if (m.role !== 'user' && m.role !== 'assistant') return;
            if (m.isContextDisabled) return;
            if (m.type && m.type !== 'text') return;
            let text = '';
            if (m.parts && Array.isArray(m.parts) && m.parts.length) {
                text = m.parts.map(function (p) { return (p && p.type === 'text' && p.text) ? p.text : ''; }).join('').trim();
            }
            if (!text) text = String(m.content || '').trim();
            if (!text) return;
            if (/^\[system[:\s]/i.test(text)) return;
            visible.push({ m: m, text: text, ts: Number(m.timestamp) || 0 });
        });
        if (!visible.length) return { text: '', lastTs: Number(rg.lastReadTs) || 0 };
        const lastReadTs = Number(rg.lastReadTs) || 0;
        let start = 0;
        let lastTs = visible[visible.length - 1].ts;
        if (lastReadTs > 0) {
            let idx = -1;
            for (let i = 0; i < visible.length; i++) {
                if (visible[i].ts > lastReadTs) { idx = i; break; }
            }
            if (idx < 0) return { text: '', lastTs: lastReadTs };
            start = Math.max(0, idx - 4);
        } else {
            start = Math.max(0, visible.length - 70);
        }
        let slice = visible.slice(start);
        if (slice.length > 90) slice = slice.slice(slice.length - 90);
        let maxChars = 6500;
        let partsRev = [];
        let total = 0;
        for (let i = slice.length - 1; i >= 0; i--) {
            const it = slice[i];
            const who = it.m.role === 'user' ? '我' : '角色';
            let line = who + '：' + it.text.replace(/\s+/g, ' ').trim();
            if (line.length > 500) line = line.slice(0, 499) + '…';
            if (total + line.length + 1 > maxChars && partsRev.length) break;
            total += line.length + 2;
            partsRev.push(line);
        }
        partsRev.reverse();
        return { text: partsRev.join('\n'), lastTs: Math.max(lastTs, Date.now()) };
    }

    function parseRelationUpdateResponse(raw) {
        let text = String(raw == null ? '' : raw);
        text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').trim();
        text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        let obj = null;
        const s = text.indexOf('{');
        const e = text.lastIndexOf('}');
        if (s >= 0 && e > s) {
            try { obj = JSON.parse(text.slice(s, e + 1)); } catch (err) { obj = null; }
        }
        if (!obj || typeof obj !== 'object') return { upsert: [], remove: [] };
        const rawUpsert = Array.isArray(obj.upsert) ? obj.upsert : (Array.isArray(obj.edges) ? obj.edges : []);
        const rawRemove = Array.isArray(obj.remove) ? obj.remove : [];
        return {
            upsert: rawUpsert.filter(function (x) { return x && typeof x === 'object'; }),
            remove: rawRemove.filter(function (x) { return typeof x === 'string' && x.trim(); })
        };
    }

    function cleanLabel(v) {
        return Array.from(String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim()).slice(0, 16).join('').trim();
    }

    function cleanDesc(v) {
        return Array.from(String(v == null ? '' : v).replace(/\s+/g, ' ').trim()).slice(0, 120).join('').trim();
    }

    function isStrangerLabel(label) {
        const t = String(label || '').trim().toLowerCase();
        if (!t) return false;
        return STRANGER_WORDS.indexOf(t) >= 0;
    }

    function applyRelationUpdate(group, parsed) {
        const rg = ensureGraph(group);
        if (!rg) return { changed: 0, removed: 0 };
        const valid = new Set(getNodeList(group).map(function (n) { return n.id; }));
        let removed = 0;
        let changed = 0;
        const removeIds = new Set((parsed && parsed.remove) || []);
        if (removeIds.size) {
            const before = rg.edges.length;
            rg.edges = rg.edges.filter(function (e) {
                return !(e && removeIds.has(e.id) && e.source !== 'manual');
            });
            removed += before - rg.edges.length;
        }
        const upserts = (parsed && parsed.upsert) || [];
        upserts.forEach(function (it) {
            const from = String(it.from || '').trim();
            const to = String(it.to || '').trim();
            if (!valid.has(from) || !valid.has(to) || from === to) return;
            const involvesUser = (from === USER_ID || to === USER_ID);
            const type = TYPE_MAP[it.type] ? it.type : (involvesUser ? 'user' : 'normal');
            let label = cleanLabel(it.label);
            const desc = cleanDesc(it.desc);
            if (isStrangerLabel(label)) {
                const before = rg.edges.length;
                rg.edges = rg.edges.filter(function (e) {
                    if (!e || e.source === 'manual') return true;
                    return !(e.from === from && e.to === to);
                });
                if (before !== rg.edges.length) changed++;
                return;
            }
            if (!label) label = getTypeMeta(type).name;
            // 手动关系按方向保护：A→B 是手动，只保护 A→B；B→A 仍可由自动整理更新
            if (rg.edges.some(function (e) { return e && e.source === 'manual' && e.from === from && e.to === to; })) return;
            rg.edges = rg.edges.filter(function (e) {
                if (!e || e.source === 'manual') return true;
                if (e.id && removeIds.has(e.id)) return false;
                return !(e.from === from && e.to === to);
            });
            rg.edges.push({
                id: 'rel_auto_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                from: from,
                to: to,
                type: type,
                label: label,
                desc: desc,
                source: 'auto',
                updatedAt: Date.now()
            });
            changed++;
        });
        return { changed: changed, removed: removed };
    }

    function getGroupApiConfig(group) {
        let apiConfig = (typeof db !== 'undefined' && db && db.apiSettings) ? db.apiSettings : {};
        if (group && group.exclusiveApiEnabled && group.exclusiveApiPreset && Array.isArray(db.apiPresets)) {
            const preset = db.apiPresets.find(function (p) { return p && p.name === group.exclusiveApiPreset; });
            if (preset && preset.data) {
                apiConfig = Object.assign({}, apiConfig, {
                    url: preset.data.apiUrl || apiConfig.url,
                    key: preset.data.apiKey || apiConfig.key,
                    model: group.exclusiveModel || preset.data.model || apiConfig.model,
                    provider: preset.data.provider || apiConfig.provider,
                    temperatureEnabled: preset.data.temperatureEnabled !== undefined ? preset.data.temperatureEnabled : apiConfig.temperatureEnabled,
                    temperature: preset.data.temperature !== undefined ? preset.data.temperature : apiConfig.temperature
                });
            }
        }
        return Object.assign({}, apiConfig, { streamEnabled: false });
    }

    async function autoUpdateGroupRelations(groupId) {
        const group = getGroupById(groupId);
        if (!group) return { ok: false, error: 'group_not_found' };
        const rg = ensureGraph(group);
        if (!rg || rg.auto === false) return { ok: false, error: 'auto_off' };
        if (updatingGroups.has(groupId)) return { ok: false, error: 'busy' };
        if (getNodeList(group).length < 2) return { ok: false, error: 'no_member' };
        updatingGroups.add(groupId);
        refreshStatusIfOpen(group);
        try {
            const chatInfo = collectChatForRelationUpdate(group);
            if (!chatInfo.text) {
                rg.lastUpdatedAt = Date.now();
                rg.lastReadTs = chatInfo.lastTs || Date.now();
                rg.lastError = '';
                await saveGraph(group);
                return { ok: true, changed: 0, skipped: 'no_new_chat' };
            }
            const apiConfig = getGroupApiConfig(group);
            if (!apiConfig.url || !apiConfig.key || !apiConfig.model) {
                throw new Error('API 未设置');
            }
            const prompt = buildRelationUpdatePrompt(group, chatInfo.text);
            const req = buildChatApiRequest(apiConfig, [{ role: 'user', content: prompt }], { temperature: 0.25 });
            const raw = await fetchAiResponse(apiConfig, req.requestBody, req.headers, req.endpoint, false);
            const parsed = parseRelationUpdateResponse(raw);
            const result = applyRelationUpdate(group, parsed);
            rg.lastUpdatedAt = Date.now();
            rg.lastReadTs = chatInfo.lastTs || Date.now();
            rg.lastError = '';
            await saveGraph(group);
            refreshGraphIfOpen(group, true);
            return { ok: true, changed: result.changed, removed: result.removed };
        } catch (err) {
            rg.lastError = String((err && err.message) || err || '更新失败').slice(0, 80);
            try { await saveGraph(group); } catch (e2) { /* ignore */ }
            refreshStatusIfOpen(group);
            return { ok: false, error: rg.lastError };
        } finally {
            updatingGroups.delete(groupId);
            refreshStatusIfOpen(group);
        }
    }

    async function saveGraph(group) {
        try {
            if (typeof saveData === 'function') {
                const p = saveData();
                if (p && typeof p.then === 'function') await p;
            }
        } catch (e) { /* ignore */ }
    }

    // 点击一次触发角色回复的按钮：计数 +1；达到 N 的倍数时，等该次角色回复完成后再整理关系图
    function onGroupReplyTriggered(groupId, replyPromise) {
        const group = getGroupById(groupId);
        if (!group) return;
        const rg = ensureGraph(group);
        if (!rg || rg.auto === false) return;
        const interval = normalizeInterval(rg.interval);
        rg.interval = interval;
        let count = (parseInt(rg.count, 10) || 0) + 1;
        let due = false;
        if (count >= interval) {
            count = 0;
            due = true;
        }
        rg.count = count;
        saveGraph(group);
        refreshStatusIfOpen(group);
        refreshSettingsEntry(group);
        if (!due) return;
        const run = function () { autoUpdateGroupRelations(groupId); };
        if (replyPromise && typeof replyPromise.then === 'function') {
            Promise.resolve(replyPromise).then(run, run);
        } else {
            setTimeout(run, 900);
        }
    }

    // ---------- UI ----------

    function injectStyle() {
        if (document.getElementById('group-relation-graph-style')) return;
        const style = document.createElement('style');
        style.id = 'group-relation-graph-style';
        style.textContent = `
#group-relation-graph-modal.modal-overlay { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; margin: 0; background: #fff; z-index: 132; align-items: stretch; justify-content: stretch; animation: none; }
#group-relation-graph-modal .grg-page { width: 100%; height: 100%; max-width: none; border-radius: 0; padding: 0; margin: 0; border: none; box-shadow: none; background: #fff; display: flex; flex-direction: column; animation: none; overflow: hidden; }
#group-relation-graph-modal .grg-header { flex-shrink: 0; background: #fff; border-bottom: 1px solid #f0f0f0; }
#group-relation-graph-modal .grg-body { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #fff; position: relative; }
.grg-controls { flex-shrink: 0; padding: 10px 18px 10px; border-bottom: 1px solid #f2f2f3; display: flex; flex-direction: column; gap: 7px; background: #fff; }
.grg-ctrl-row { display: flex; align-items: center; gap: 8px; min-height: 32px; }
.grg-ctrl-main { justify-content: space-between; }
.grg-ctrl-label { font-size: calc(13px * var(--app-font-scale, 1)); color: #444; font-weight: 500; white-space: nowrap; }
.grg-stepper { display: inline-flex; align-items: center; background: #f4f4f6; border-radius: 9px; overflow: hidden; height: 30px; }
.grg-stepper button { width: 28px; height: 30px; border: none; background: transparent; color: #333; font-size: 17px; line-height: 1; cursor: pointer; font-family: inherit; padding: 0; }
.grg-stepper button:active { background: #e8e8ec; }
.grg-stepper input { width: 36px; height: 30px; border: none; background: transparent; text-align: center; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600; color: #111; font-family: inherit; outline: none; padding: 0; -moz-appearance: textfield; }
.grg-stepper input::-webkit-outer-spin-button, .grg-stepper input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.grg-count { margin-left: auto; font-size: calc(12px * var(--app-font-scale, 1)); color: #999; font-variant-numeric: tabular-nums; white-space: nowrap; }
.grg-ctrl-status { justify-content: space-between; min-height: 26px; }
.grg-status { font-size: calc(12px * var(--app-font-scale, 1)); color: #aaa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; min-width: 0; }
.grg-status.err { color: #e5484d; }
.grg-connect-btn { flex: none; border: none; background: #111; color: #fff; border-radius: 999px; padding: 6px 14px; font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-connect-btn.on { background: #fce7f3; color: #be185d; }
.grg-canvas-wrap { flex: 1; min-height: 300px; position: relative; overflow: hidden; background-color: #fcfcfd; background-image: radial-gradient(rgba(0,0,0,0.055) 1px, transparent 1px); background-size: 18px 18px; touch-action: none; user-select: none; -webkit-user-select: none; overscroll-behavior: contain; }
.grg-viewport { position: absolute; inset: 0; transform-origin: 0 0; will-change: transform; }
.grg-edges { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.grg-edge-hit { fill: none; stroke: transparent; stroke-width: 20; pointer-events: stroke; cursor: default; }
.grg-edge.editable .grg-edge-hit { cursor: pointer; }
.grg-edge-line { fill: none; pointer-events: none; transition: stroke-width .12s ease; }
.grg-edge.editable:hover .grg-edge-line { stroke-width: 3.6; }
.grg-edge-label { font-size: 11.5px; font-weight: 600; fill: #333; stroke: #fff; stroke-width: 4px; paint-order: stroke; stroke-linejoin: round; pointer-events: none; user-select: none; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; }
.grg-node { position: absolute; width: 78px; display: flex; flex-direction: column; align-items: center; gap: 13px; transform: translate(-50%, -23px); touch-action: none; cursor: grab; z-index: 2; pointer-events: auto; -webkit-tap-highlight-color: transparent; }
.grg-node-ring { width: 46px; height: 46px; border-radius: 50%; padding: 0; background: transparent; border: none; box-sizing: border-box; box-shadow: 0 1px 6px rgba(35,40,45,.12); display: flex; align-items: center; justify-content: center; overflow: hidden; transition: box-shadow .15s ease, border-color .15s ease, transform .15s ease; }
.grg-node.me .grg-node-ring { border: none; box-shadow: 0 1px 6px rgba(35,40,45,.12); }
.grg-node-ring img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block; pointer-events: none; -webkit-user-drag: none; }
.grg-node-name { font-size: calc(11px * var(--app-font-scale, 1)); line-height: 1.3; color: #333; font-weight: 500; max-width: 78px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: rgba(255,255,255,.88); padding: 1px 5px; border-radius: 6px; box-sizing: border-box; text-align: center; }
.grg-node.dragging { cursor: grabbing; }
.grg-node.dragging .grg-node-ring { transform: scale(1.06); box-shadow: 0 6px 18px rgba(0,0,0,.2); }
.grg-node.connect-selected .grg-node-ring { border-color: #ec4899; box-shadow: 0 0 0 4px rgba(236,72,153,.25), 0 3px 12px rgba(0,0,0,.16); }
.grg-connecting .grg-node { cursor: pointer; }
.grg-empty { position: absolute; left: 0; right: 0; bottom: 22px; text-align: center; font-size: calc(12px * var(--app-font-scale, 1)); color: #bbb; pointer-events: none; }
.grg-sheet-mask { position: absolute; inset: 0; z-index: 25; background: rgba(0,0,0,.35); display: flex; align-items: flex-end; justify-content: center; }
.grg-sheet { width: 100%; max-width: 480px; max-height: 90%; overflow-y: auto; background: #fff; border-radius: 20px 20px 0 0; padding: 16px 18px calc(16px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; box-shadow: 0 -10px 40px rgba(0,0,0,.16); animation: grgSheetUp .22s ease-out; }
@keyframes grgSheetUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
.grg-sheet-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.grg-sheet-title { font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 700; color: #111; }
.grg-sheet-close { width: 28px; height: 28px; border: none; background: #f4f4f6; border-radius: 50%; color: #666; font-size: 18px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; font-family: inherit; }
.grg-sheet-pair { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #f8f8fa; border-radius: 14px; margin-bottom: 4px; }
.grg-pair-person { display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1; }
.grg-pair-person.to { justify-content: flex-end; }
.grg-pair-av { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; flex: none; background: #e9e9ec; }
.grg-pair-name { font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 600; color: #222; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.grg-pair-arrow { flex: none; border: none; background: transparent; color: #8b5cf6; font-size: 17px; font-weight: 700; padding: 2px 5px; border-radius: 7px; cursor: pointer; font-family: inherit; }
.grg-pair-arrow[disabled] { cursor: default; }
.grg-field-label { font-size: calc(12px * var(--app-font-scale, 1)); color: #888; margin: 14px 0 7px 2px; }
.grg-type-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.grg-type-chip { display: flex; align-items: center; gap: 8px; border: 1.5px solid #ececee; background: #fff; border-radius: 11px; padding: 9px 10px; font-size: calc(12.5px * var(--app-font-scale, 1)); color: #444; cursor: pointer; font-family: inherit; text-align: left; -webkit-tap-highlight-color: transparent; }
.grg-type-chip.on { border-color: #111; background: #fafafa; color: #111; font-weight: 600; }
.grg-type-line { width: 25px; height: 0; border-top: 2.5px solid #999; flex: none; }
.grg-input, .grg-textarea { width: 100%; box-sizing: border-box; border: 1px solid #e5e5e7; background: #fff; border-radius: 10px; padding: 11px 12px; font-size: calc(14px * var(--app-font-scale, 1)); font-family: inherit; color: #111; outline: none; -webkit-appearance: none; }
.grg-textarea { resize: none; min-height: 70px; line-height: 1.45; display: block; }
.grg-input:focus, .grg-textarea:focus { border-color: #111; }
.grg-input::placeholder, .grg-textarea::placeholder { color: #b2b2b2; }
.grg-mutual-row { display: flex; align-items: center; justify-content: space-between; margin-top: 14px; padding: 0 2px; }
.grg-mutual-label { font-size: calc(13px * var(--app-font-scale, 1)); color: #333; }
.grg-sheet-actions { display: flex; gap: 10px; margin-top: 16px; }
.grg-btn { flex: 1; height: 44px; border-radius: 12px; border: none; font-family: inherit; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-btn-cancel { background: #f2f2f4; color: #555; }
.grg-btn-save { background: #111; color: #fff; }
.grg-btn-save:disabled { opacity: .35; }
.grg-delete { display: block; margin: 10px auto 0; border: none; background: transparent; color: #e5484d; font-size: calc(13px * var(--app-font-scale, 1)); font-family: inherit; cursor: pointer; padding: 6px 12px; }
.grg-confirm-mask { position: absolute; inset: 0; z-index: 35; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; }
.grg-confirm-card { width: 260px; background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 34px rgba(0,0,0,.16); }
.grg-confirm-title { padding: 22px 16px 20px; text-align: center; font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 600; color: #111; }
.grg-confirm-btns { display: flex; border-top: 1px solid #f0f0f0; }
.grg-confirm-btns button { flex: 1; height: 46px; border: none; background: #fff; font-family: inherit; font-size: calc(15px * var(--app-font-scale, 1)); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-confirm-btns button + button { border-left: 1px solid #f0f0f0; }
.grg-confirm-btns .danger { color: #e5484d; font-weight: 600; }
.grg-edge.editable .grg-edge-label { pointer-events: auto; cursor: pointer; }
.grg-overlay-ui { position: absolute; z-index: 6; }
.grg-map-controls { right: 12px; bottom: 14px; display: flex; flex-direction: column; gap: 6px; }
.grg-ctrl-icon { width: 38px; height: 38px; border-radius: 12px; border: 1px solid #e8e8ec; background: rgba(255,255,255,.96); color: #444; display: flex; align-items: center; justify-content: center; padding: 0; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.06); -webkit-tap-highlight-color: transparent; font-family: inherit; }
.grg-ctrl-icon svg { width: 18px; height: 18px; display: block; }
.grg-ctrl-icon:active { transform: scale(.94); background: #f6f6f8; }
.grg-ctrl-icon.is-on { border-color: #f9a8d4; background: #fdf2f8; color: #be185d; }
.grg-legend-toggle { top: 12px; right: 12px; width: 32px; height: 32px; border-radius: 11px; border: 1px solid #e8e8ec; background: rgba(255,255,255,.96); color: #666; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.06); padding: 0; -webkit-tap-highlight-color: transparent; }
.grg-legend-toggle svg { width: 16px; height: 16px; display: block; }
.grg-legend-toggle.on { border-color: #f9a8d4; background: #fdf2f8; color: #be185d; }
.grg-legend { top: 50px; right: 12px; background: #fff; border: 1px solid #ececef; border-radius: 14px; box-shadow: 0 8px 26px rgba(0,0,0,.13); padding: 10px 12px; display: flex; flex-direction: column; gap: 7px; max-width: calc(100% - 24px); box-sizing: border-box; }
.grg-legend-title { font-size: calc(11px * var(--app-font-scale, 1)); font-weight: 700; color: #999; padding-bottom: 6px; border-bottom: 1px solid #f2f2f4; }
.grg-legend-item { display: flex; align-items: center; gap: 8px; font-size: calc(11.5px * var(--app-font-scale, 1)); color: #333; white-space: nowrap; }
.grg-legend-line { width: 24px; height: 0; border-top: 2.5px solid #999; flex: none; }
.grg-legend-note { font-weight: 500; }
.grg-focus-bar { left: 10px; top: 10px; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; max-width: calc(100% - 62px); }
.grg-focus-label { display: inline-flex; align-items: center; height: 28px; padding: 0 10px; border-radius: 999px; background: rgba(255,255,255,.96); border: 1px solid #e8e8ec; color: #444; font-size: calc(11.5px * var(--app-font-scale, 1)); font-weight: 500; box-shadow: 0 2px 8px rgba(0,0,0,.05); white-space: nowrap; box-sizing: border-box; }
.grg-focus-btn { height: 28px; border-radius: 999px; border: none; padding: 0 11px; font-size: calc(11.5px * var(--app-font-scale, 1)); font-weight: 600; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; white-space: nowrap; }
.grg-focus-btn.primary { background: #111; color: #fff; }
.grg-focus-btn.exit { background: rgba(255,255,255,.96); color: #555; border: 1px solid #e4e4e8; }
.grg-hint { left: 12px; right: 62px; bottom: 14px; min-height: 36px; padding: 7px 11px; box-sizing: border-box; border-radius: 11px; background: rgba(255,255,255,.94); border: 1px solid #ececef; color: #8a8a90; font-size: calc(11px * var(--app-font-scale, 1)); line-height: 1.5; display: flex; align-items: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 2px 8px rgba(0,0,0,.04); pointer-events: none; }
.grg-hint span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.grg-hint.active { background: #fdf2f8; border-color: #fbcfe8; color: #be185d; font-weight: 600; }
.grg-picker-search { margin-bottom: 4px; }
.grg-picker-list { max-height: 48vh; overflow-y: auto; margin-top: 4px; }
.grg-picker-item { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 4px; border: none; border-bottom: 1px solid #f3f3f5; background: transparent; text-align: left; cursor: pointer; font-family: inherit; -webkit-tap-highlight-color: transparent; box-sizing: border-box; }
.grg-picker-item:last-child { border-bottom: none; }
.grg-picker-item.active { background: #fafafa; }
.grg-picker-av { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; flex: none; background: #eee; }
.grg-picker-name { flex: 1; min-width: 0; font-size: calc(13.5px * var(--app-font-scale, 1)); color: #222; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.grg-picker-tag { flex: none; font-size: calc(11.5px * var(--app-font-scale, 1)); color: #999; }
.grg-picker-empty { padding: 22px 0; text-align: center; font-size: calc(12.5px * var(--app-font-scale, 1)); color: #aaa; }
.grg-node.focus-root:not(.connect-selected) .grg-node-ring { border-color: #ec4899; box-shadow: 0 0 0 3px rgba(236,72,153,.18), 0 2px 9px rgba(0,0,0,.14); }
.grg-empty { bottom: 28px; }

/* 新版布局：顶部图标 + 画布只留关系图 + 设置面板 */
#group-relation-graph-modal .grg-header { position: relative; }
.grg-header-actions { display: flex; align-items: center; gap: 2px; margin-left: auto; position: relative; }
.grg-plus-wrap { position: relative; display: flex; align-items: center; }
.grg-add-menu { position: absolute; top: calc(100% + 2px); right: 0; z-index: 90; min-width: 132px; padding: 5px; border: 1px solid #ececef; border-radius: 14px; background: #fff; box-shadow: 0 10px 28px rgba(0,0,0,.14); display: flex; flex-direction: column; gap: 1px; }
.grg-add-menu[hidden] { display: none; }
.grg-add-menu-item { width: 100%; height: 42px; padding: 0 10px; border: none; border-radius: 10px; background: transparent; color: #222; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 500; font-family: inherit; display: flex; align-items: center; gap: 8px; text-align: left; white-space: nowrap; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-add-menu-item svg { width: 17px; height: 17px; flex: none; display: block; color: #666; }
.grg-add-menu-item:active { background: #f6f6f8; }
.grg-add-menu-sep { height: 1px; margin: 2px 6px; background: #f1f1f3; }
.grg-head-btn { width: 40px; height: 40px; border: none; background: transparent; border-radius: 50%; color: #222; display: flex; align-items: center; justify-content: center; cursor: pointer; -webkit-tap-highlight-color: transparent; padding: 0; transition: background .15s ease, color .15s ease; }
.grg-head-btn svg { width: 22px; height: 22px; display: block; pointer-events: none; }
.grg-head-btn:active { background: #f3f3f5; }
.grg-head-btn.on { background: #fdf2f8; color: #be185d; }
.grg-canvas-wrap { background-color: #fcfcfd; background-image: radial-gradient(rgba(0,0,0,0.042) 1px, transparent 1px); background-size: 20px 20px; }
.grg-edge { cursor: pointer; }
.grg-edge-hit { stroke-width: 24; cursor: pointer; }
.grg-edge-main { fill: none; pointer-events: none; transition: opacity .15s ease, filter .15s ease; }
.grg-edge:hover .grg-edge-main { filter: drop-shadow(0 1px 2px rgba(0,0,0,.14)); }
.grg-edge-label-group { pointer-events: auto; cursor: pointer; }
.grg-edge-label { fill: #333; stroke: none; paint-order: normal; pointer-events: none; user-select: none; -webkit-user-select: none; }
.grg-settings-sheet { padding-bottom: calc(18px + env(safe-area-inset-bottom, 0px)); }
.grg-set-row { display: flex; align-items: center; gap: 8px; min-height: 44px; }
.grg-set-row + .grg-set-row { margin-top: 2px; }
.grg-set-label { font-size: calc(13.5px * var(--app-font-scale, 1)); color: #333; font-weight: 500; white-space: nowrap; }
.grg-set-row .kkt-switch { margin-left: auto; }
.grg-set-row .grg-count { margin-left: auto; }
.grg-status { font-size: calc(12px * var(--app-font-scale, 1)); color: #999; min-height: 18px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.grg-status.err { color: #e5484d; }
.grg-set-sec { font-size: calc(12px * var(--app-font-scale, 1)); color: #999; font-weight: 600; margin: 16px 0 8px; letter-spacing: .02em; }
.grg-view-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 7px; }
.grg-view-btn { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 56px; padding: 6px 2px; border: 1px solid #ececef; border-radius: 12px; background: #fff; color: #444; font-size: calc(10.5px * var(--app-font-scale, 1)); font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-view-btn:active { background: #f6f6f8; }
.grg-view-btn svg { width: 19px; height: 19px; display: block; }
.grg-focus-exit-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; padding: 8px 10px; border-radius: 10px; background: #fdf2f8; color: #be185d; font-size: calc(12.5px * var(--app-font-scale, 1)); }
.grg-focus-exit-row button { border: none; background: #fff; color: #be185d; font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600; border-radius: 999px; padding: 5px 10px; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-legend-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px; }
.grg-legend-item { display: flex; align-items: center; gap: 8px; font-size: calc(12px * var(--app-font-scale, 1)); color: #444; white-space: nowrap; }
.grg-legend-line { width: 26px; height: 0; border-top: 2.5px solid #999; flex: none; }
.grg-picker-all { color: #be185d; font-weight: 600; }

/* v6 淡色极简参考风格：浅灰底、中性灰线、仅保留敌对红与恋爱粉 */
#group-relation-graph-modal.modal-overlay, #group-relation-graph-modal .grg-page, #group-relation-graph-modal .grg-body { background: #e4e4e1; }
#group-relation-graph-modal .grg-header { background: #e4e4e1; border-bottom-color: #d5d5d1; }
#group-relation-graph-modal .grg-header .title { color: #34373b; }
.grg-head-btn { color: #5a5f65; }
.grg-head-btn:active { background: #d9d9d5; }
.grg-head-btn.on { background: #d8d8d4; color: #34373b; }
.grg-canvas-wrap { background-color: #e4e4e1; background-image: none; }
.grg-node { width: 82px; gap: 9px; }
.grg-node-ring { border: none; background: transparent; padding: 0; box-shadow: 0 1px 6px rgba(35,40,45,.12); }
.grg-node.me .grg-node-ring { border: none; box-shadow: 0 1px 6px rgba(35,40,45,.12); }
.grg-node.me .grg-node-name::after { content: ' · 我'; color: #8e9399; font-weight: 400; }
.grg-node-name { font-size: calc(11.5px * var(--app-font-scale, 1)); color: #55595e; font-weight: 500; background: transparent; padding: 0; border-radius: 0; max-width: 82px; }
.grg-node.connect-selected .grg-node-ring { border-color: #8b9098; box-shadow: 0 0 0 3px rgba(139,144,152,.22), 0 3px 12px rgba(0,0,0,.10); }
.grg-node.focus-root:not(.connect-selected) .grg-node-ring { border-color: #8b9098; box-shadow: 0 0 0 3px rgba(139,144,152,.18), 0 2px 10px rgba(35,40,45,.11); }
.grg-node.dragging .grg-node-ring { box-shadow: 0 6px 18px rgba(0,0,0,.16); }
.grg-edge.editable:hover .grg-edge-line { stroke-width: 1.8; }
.grg-edge-label-group.grg-edge-label-plain { pointer-events: auto; }
.grg-edge-label-hit { fill: transparent; stroke: none; pointer-events: all; }
.grg-edge-label.grg-edge-label-text { font-weight: 500; fill: #60656b; stroke: #e4e4e1; stroke-width: 4.2px; paint-order: stroke; stroke-linejoin: round; }
.grg-sheet-mask { background: rgba(0,0,0,.26); }
.grg-sheet-pair { background: #f5f5f6; }
.grg-pair-arrow { color: #8b9098; }
.grg-dir-tabs { display: flex; gap: 8px; margin-bottom: 6px; }
.grg-dir-tab { flex: 1; min-width: 0; border: 1.5px solid #e7e7ea; background: #f7f7f8; border-radius: 12px; padding: 8px 6px; display: flex; flex-direction: column; align-items: center; gap: 3px; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.grg-dir-tab.on { border-color: #3a3d41; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.grg-dir-tab-main { display: flex; align-items: center; justify-content: center; gap: 3px; max-width: 100%; font-size: calc(12.5px * var(--app-font-scale, 1)); font-weight: 600; color: #33363a; }
.grg-dir-tab-main .grg-dir-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 58px; }
.grg-dir-tab-arrow { color: #9aa0a6; font-weight: 500; flex: none; }
.grg-dir-tab-sub { font-size: calc(11px * var(--app-font-scale, 1)); color: #8c9197; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 15px; }
.grg-dir-tab.on .grg-dir-tab-sub { color: #55595e; font-weight: 500; }
.grg-dir-fields[hidden] { display: none; }
.grg-type-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.grg-type-chip { padding: 8px 5px; font-size: calc(11.5px * var(--app-font-scale, 1)); justify-content: center; gap: 5px; border-radius: 10px; text-align: center; }
.grg-type-chip .grg-type-line { width: 15px; }
.grg-type-chip.on { border-color: #33363a; background: #fafafa; }
.grg-type-chip-none { font-size: calc(11px * var(--app-font-scale, 1)); color: #a0a4a9; }
.grg-type-chip[data-type=""] { color: #8a8f95; }
.grg-type-chip[data-type=""].on { color: #33363a; }
.grg-dir-fields .grg-field-label:first-child { margin-top: 12px; }
.grg-sheet { max-height: 92%; }
/* 关系图设置：全屏页面，顶部居中「设置」，下面按分组卡片排版 */
.grg-sheet-mask.grg-settings-mask { align-items: stretch; justify-content: stretch; background: #e4e4e1; }
.grg-sheet.grg-settings-sheet { width: 100%; max-width: none; height: 100%; max-height: none; border-radius: 0; background: #e4e4e1; padding: 0; box-shadow: none; animation: grgSettingsIn .2s ease-out; display: flex; flex-direction: column; overflow: hidden; }
@keyframes grgSettingsIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.grg-settings-sheet .grg-sheet-head { position: relative; flex: none; margin: 0; padding: calc(15px + env(safe-area-inset-top, 0px)) 18px 13px; min-height: 54px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; border-bottom: 1px solid #d5d5d1; }
.grg-settings-sheet .grg-sheet-title { font-size: calc(19px * var(--app-font-scale, 1)); font-weight: 600; color: #2f2f2d; letter-spacing: .04em; }
.grg-settings-sheet .grg-sheet-close { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); width: 32px; height: 32px; background: #d8d7d2; color: #5f5e5a; font-size: 19px; }
.grg-settings-body { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 18px calc(28px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; -webkit-overflow-scrolling: touch; }
.grg-settings-sheet .grg-set-sec { font-size: calc(12.5px * var(--app-font-scale, 1)); color: #7b7a75; font-weight: 600; margin: 18px 4px 8px; letter-spacing: .03em; }
.grg-set-card { background: #eae9e5; border: 1px solid #d5d4cf; border-radius: 18px; padding: 0 16px; }
.grg-settings-sheet .grg-set-row { min-height: 54px; gap: 8px; }
.grg-settings-sheet .grg-set-row + .grg-set-row { margin-top: 0; border-top: 1px solid #d9d8d3; }
.grg-settings-sheet .grg-set-label { font-size: calc(13.5px * var(--app-font-scale, 1)); color: #353532; font-weight: 500; }
.grg-settings-sheet .grg-set-row .kkt-switch { margin-left: auto; }
.grg-settings-sheet .grg-count { margin-left: auto; font-size: calc(12px * var(--app-font-scale, 1)); color: #8f8e88; }
.grg-settings-sheet #grg-interval-row { gap: 8px; }
.grg-settings-sheet #grg-interval-row .grg-set-label { flex: none; }
.grg-settings-sheet .grg-stepper { flex: none; height: 32px; border-radius: 999px; background: #d8d7d2; border: 1px solid #c9c8c3; box-sizing: border-box; }
.grg-settings-sheet .grg-stepper button { width: 31px; height: 30px; color: #474641; font-size: 17px; font-weight: 500; background: transparent; }
.grg-settings-sheet .grg-stepper button:active { background: #c6c5c0; }
.grg-settings-sheet .grg-stepper input { width: 38px; height: 30px; color: #33322f; font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600; }
.grg-settings-sheet .grg-status { border-top: 1px solid #d9d8d3; padding: 10px 0 11px; margin: 0; color: #8a8984; }
.grg-settings-sheet .grg-status.err { color: #c75b5b; }
.grg-legend-card { padding: 15px 16px; }
.grg-settings-sheet .grg-legend-grid { gap: 12px 16px; }
.grg-settings-sheet .grg-legend-item { font-size: calc(12.5px * var(--app-font-scale, 1)); color: #4f4e4a; gap: 9px; }
.grg-settings-sheet .grg-legend-line { width: 28px; }
.grg-settings-sheet input:checked + .kkt-slider { background-color: #1a1a1c; }
/* 关系图右上角浮动圆形胶囊按钮，从上到下竖排，底色压暗一点不刺眼 */
.grg-page-controls { position: absolute; top: 14px; right: 12px; z-index: 7; display: flex; flex-direction: column; gap: 9px; pointer-events: auto; }
.grg-page-ctrl { width: 42px; height: 42px; padding: 0; border-radius: 999px; border: 1px solid rgba(160,158,150,.48); background: rgba(219,218,212,.94); color: #4a4a46; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 2px 7px rgba(35,40,45,.08); -webkit-tap-highlight-color: transparent; font-family: inherit; touch-action: manipulation; transition: transform .12s ease, background .15s ease, color .15s ease; }
.grg-page-ctrl svg { width: 19px; height: 19px; display: block; pointer-events: none; }
.grg-page-ctrl:active { transform: scale(.93); background: #cbc9c3; }
.grg-page-ctrl.is-on { background: #1a1a1c; border-color: #1a1a1c; color: #fff; box-shadow: 0 3px 11px rgba(20,22,24,.22); }
.grg-textarea { min-height: 56px; }
.grg-focus-exit-row { background: #f0f0f2; color: #55595e; }
.grg-focus-exit-row button { color: #55595e; }
.grg-picker-all { color: #55595e; }
`;
        document.head.appendChild(style);
    }

    function closeAddMenu() {
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        const menu = modal.querySelector('#grg-add-menu');
        const btn = modal.querySelector('#grg-connect-btn');
        if (menu) menu.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function startConnectMode(purpose) {
        const g = getGroupById(openGroupId);
        if (!g) return;
        closeAddMenu();
        closeEditorSheet();
        const gg = getGroupById(openGroupId);
        if (!gg) return;
        connectMode = true;
        connectPurpose = purpose === 'add' ? 'add' : 'edit';
        pendingConnectNode = '';
        focusId = '';
        view = { scale: 1, tx: 0, ty: 0 };
        updateControls(gg);
        renderGraph(gg);
    }

    function ensureOverlay() {
        injectStyle();
        if (modalEl && document.body.contains(modalEl)) return modalEl;
        const host = (document.getElementById('group-settings-screen') && document.getElementById('group-settings-screen').parentElement) || document.body;
        const el = document.createElement('div');
        el.id = 'group-relation-graph-modal';
        el.className = 'modal-overlay full-screen-modal';
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = `
            <div class="modal-window grg-page" role="dialog" aria-modal="true" aria-labelledby="grg-title">
                <header class="app-header grg-header">
                    <button type="button" class="back-btn" id="grg-back-btn" aria-label="返回">‹</button>
                    <div class="title-container"><h1 class="title" id="grg-title">Relationship</h1></div>
                    <div class="grg-header-actions">
                        <div class="grg-plus-wrap">
                            <button type="button" class="grg-head-btn" id="grg-connect-btn" aria-label="添加或编辑关系" title="添加或编辑关系" aria-haspopup="menu" aria-expanded="false">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>
                            </button>
                            <div class="grg-add-menu" id="grg-add-menu" role="menu" hidden>
                                <button type="button" class="grg-add-menu-item" id="grg-menu-add" role="menuitem" data-act="add">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="12" r="2.5"/><circle cx="17" cy="12" r="2.5"/><path d="M9.5 12h5"/></svg>
                                    <span>添加关系</span>
                                </button>
                                <div class="grg-add-menu-sep"></div>
                                <button type="button" class="grg-add-menu-item" id="grg-menu-edit" role="menuitem" data-act="edit">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4.2-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z"/><path d="M13.7 7.5l2.8 2.8"/></svg>
                                    <span>编辑关系</span>
                                </button>
                            </div>
                        </div>
                        <button type="button" class="grg-head-btn" id="grg-settings-btn" aria-label="关系图设置" title="关系图设置">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
                        </button>
                    </div>
                </header>
                <div class="grg-body" id="grg-body"></div>
            </div>`;
        host.appendChild(el);
        const back = el.querySelector('#grg-back-btn');
        if (back) back.addEventListener('click', closeGraphPage);
        const connectBtn = el.querySelector('#grg-connect-btn');
        const addMenu = el.querySelector('#grg-add-menu');
        if (connectBtn && addMenu) connectBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            const willOpen = addMenu.hidden;
            addMenu.hidden = !willOpen;
            connectBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        });
        if (addMenu) addMenu.addEventListener('click', function (ev) {
            const item = ev.target && ev.target.closest ? ev.target.closest('.grg-add-menu-item') : null;
            if (!item) return;
            ev.stopPropagation();
            startConnectMode(item.dataset.act === 'add' ? 'add' : 'edit');
        });
        el.addEventListener('pointerdown', function (ev) {
            if (addMenu && !addMenu.hidden && !(ev.target && ev.target.closest && ev.target.closest('.grg-plus-wrap'))) closeAddMenu();
        });
        const settingsBtn = el.querySelector('#grg-settings-btn');
        if (settingsBtn) settingsBtn.addEventListener('click', function () {
            const g = getGroupById(openGroupId);
            if (!g) return;
            closeAddMenu();
            if (connectMode) {
                connectMode = false;
                connectPurpose = '';
                pendingConnectNode = '';
            }
            openSettingsSheet(g);
        });
        modalEl = el;
        return el;
    }

    function formatTime(ts) {
        const d = new Date(Number(ts) || 0);
        if (!Number.isFinite(d.getTime())) return '';
        const now = new Date();
        const pad2 = function (n) { return String(n).padStart(2, '0'); };
        const hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
        if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return hm;
        return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + hm;
    }

    function openGraphPage(groupId) {
        const group = getGroupById(groupId);
        if (!group) return;
        const rg = ensureGraph(group);
        pruneInvalidEdges(group);
        openGroupId = group.id;
        connectMode = false;
        connectPurpose = '';
        pendingConnectNode = '';
        focusId = '';
        legendOpen = false;
        editorState = null;
        closeAddMenu();
        view = { scale: 1, tx: 0, ty: 0 };
        pointers = new Map();
        panState = null;
        pinchState = null;
        dragState = null;
        const modal = ensureOverlay();
        renderGraphPage(group);
        modal.classList.add('visible');
        modal.setAttribute('aria-hidden', 'false');
        if (modal.parentElement && typeof modal.parentElement.scrollTop === 'number') modal.parentElement.scrollTop = 0;
        if (typeof rg !== 'undefined') refreshSettingsEntry(group);
        requestAnimationFrame(function () {
            if (openGroupId !== group.id) return;
            renderGraph(group);
        });
        attachResizeObserver();
    }

    function closeGraphPage() {
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (modal) {
            modal.classList.remove('visible');
            modal.setAttribute('aria-hidden', 'true');
        }
        closeEditorSheet();
        const group = getGroupById(openGroupId);
        openGroupId = '';
        connectMode = false;
        connectPurpose = '';
        pendingConnectNode = '';
        focusId = '';
        legendOpen = false;
        closeAddMenu();
        if (group) refreshSettingsEntry(group);
        detachResizeObserver();
    }

    let resizeObs = null;
    let lastCanvasSize = { w: 0, h: 0 };
    function attachResizeObserver() {
        detachResizeObserver();
        const wrap = document.getElementById('grg-canvas-wrap');
        if (!wrap) return;
        if (typeof ResizeObserver === 'function') {
            lastCanvasSize = { w: wrap.clientWidth, h: wrap.clientHeight };
            resizeObs = new ResizeObserver(function () {
                const group = getGroupById(openGroupId);
                if (!group) return;
                const w = wrap.clientWidth, h = wrap.clientHeight;
                if (w === lastCanvasSize.w && h === lastCanvasSize.h) return;
                lastCanvasSize = { w: w, h: h };
                renderGraph(group);
            });
            resizeObs.observe(wrap);
        } else {
            resizeRaf = requestAnimationFrame(function () {
                const group = getGroupById(openGroupId);
                if (group) renderGraph(group);
            });
        }
    }

    function detachResizeObserver() {
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        if (resizeRaf) { try { cancelAnimationFrame(resizeRaf); } catch (e) {} resizeRaf = 0; }
    }

    function runViewAction(act) {
        const g = getGroupById(openGroupId);
        if (!g) return;
        if (act === 'focus') {
            closeEditorSheet();
            openFocusPicker(g);
            return;
        }
        closeEditorSheet();
        const gg = getGroupById(openGroupId);
        if (!gg) return;
        if (act === 'arrange') arrangeGraph(gg);
        else if (act === 'zoomin') zoomBy(1.2);
        else if (act === 'zoomout') zoomBy(1 / 1.2);
        else if (act === 'reset') resetView();
    }

    function renderGraphPage(group) {
        const body = document.getElementById('grg-body');
        if (!body) return;
        body.innerHTML = `
            <div class="grg-canvas-wrap" id="grg-canvas-wrap">
                <div class="grg-viewport" id="grg-viewport">
                    <svg class="grg-edges" id="grg-edges" xmlns="http://www.w3.org/2000/svg"></svg>
                    <div class="grg-nodes" id="grg-nodes"></div>
                </div>
                <div class="grg-empty" id="grg-empty">暂无关系</div>
                <div class="grg-page-controls" id="grg-page-controls" role="toolbar" aria-label="关系图操作">
                    <button type="button" class="grg-page-ctrl" data-act="zoomin" aria-label="放大" title="放大">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    </button>
                    <button type="button" class="grg-page-ctrl" data-act="zoomout" aria-label="缩小" title="缩小">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    </button>
                    <button type="button" class="grg-page-ctrl" data-act="reset" aria-label="复位视图" title="复位视图">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9c-2.6 0-5 1.1-6.7 2.7L3 8"/><path d="M3 3v5h5"/></svg>
                    </button>
                    <button type="button" class="grg-page-ctrl" data-act="arrange" aria-label="自动整理排版" title="自动整理排版">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/></svg>
                    </button>
                    <button type="button" class="grg-page-ctrl" data-act="focus" aria-label="对焦某个人" title="对焦某个人" aria-pressed="false">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
                    </button>
                </div>
            </div>`;
        const wrap = body.querySelector('#grg-canvas-wrap');
        bindCanvasEvents(wrap);
        const controls = body.querySelector('#grg-page-controls');
        if (controls) {
            controls.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
            controls.addEventListener('click', function (ev) {
                const btn = ev.target && ev.target.closest ? ev.target.closest('.grg-page-ctrl') : null;
                if (!btn) return;
                ev.stopPropagation();
                runViewAction(btn.dataset.act);
            });
        }
        updateControls(group);
    }

    function updateControls(group) {
        if (!group) return;
        syncHeader(group);
        syncSettingsSheet(group);
        syncPageControls();
        updateStatusText(group);
    }

    function syncPageControls() {
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        const btn = modal.querySelector('#grg-page-controls .grg-page-ctrl[data-act="focus"]');
        if (!btn) return;
        const on = !!focusId;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    function syncHeader(group) {
        if (!group) return;
        const titleEl = document.getElementById('grg-title');
        if (titleEl) {
            if (connectMode) titleEl.textContent = pendingConnectNode ? '再选择一个人' : (connectPurpose === 'add' ? '添加关系' : '选择两个人');
            else if (focusId) titleEl.textContent = '对焦视图';
            else titleEl.textContent = 'Relationship';
        }
        const connectBtn = document.getElementById('grg-connect-btn');
        if (connectBtn) {
            connectBtn.classList.toggle('on', !!connectMode);
            connectBtn.setAttribute('aria-pressed', connectMode ? 'true' : 'false');
            connectBtn.setAttribute('aria-label', '添加或编辑关系');
            connectBtn.title = '添加或编辑关系';
        }
    }

    function syncSettingsSheet(group) {
        if (!group) return;
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        const mask = modal.querySelector('#grg-settings-mask');
        if (!mask) return;
        const rg = ensureGraph(group);
        const auto = rg.auto !== false;
        const autoEl = mask.querySelector('#grg-auto');
        if (autoEl && autoEl.checked !== auto) autoEl.checked = auto;
        const intervalRow = mask.querySelector('#grg-interval-row');
        if (intervalRow) intervalRow.style.display = auto ? '' : 'none';
        const intervalEl = mask.querySelector('#grg-interval');
        if (intervalEl && document.activeElement !== intervalEl) intervalEl.value = rg.interval;
        const countEl = mask.querySelector('#grg-count');
        if (countEl) countEl.textContent = auto ? ((Number(rg.count) || 0) + '/' + normalizeInterval(rg.interval)) : '';
        mask.querySelectorAll('.grg-style-card').forEach(function (card) {
            const on = card.dataset.style === getLineStyle(group);
            card.classList.toggle('on', on);
            card.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const exitRow = mask.querySelector('#grg-focus-exit-row');
        if (exitRow) {
            const fNode = focusId ? getNodeList(group).find(function (n) { return n.id === focusId; }) : null;
            if (fNode) {
                exitRow.style.display = '';
                const label = exitRow.querySelector('.grg-focus-exit-label');
                if (label) label.textContent = '对焦：' + fNode.name;
            } else {
                exitRow.style.display = 'none';
            }
        }
    }

    function updateStatusText(group) {
        if (!group) return;
        const rg = ensureGraph(group);
        const body = document.getElementById('grg-body');
        if (!body) return;
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        const statusEl = modal ? modal.querySelector('#grg-status') : null;
        if (statusEl) {
            const auto = rg.auto !== false;
            if (updatingGroups.has(group.id)) {
                statusEl.textContent = '正在更新…';
                statusEl.classList.remove('err');
            } else if (rg.lastError) {
                statusEl.textContent = '更新失败：' + rg.lastError;
                statusEl.classList.add('err');
            } else if (rg.lastUpdatedAt) {
                statusEl.textContent = '上次更新：' + formatTime(rg.lastUpdatedAt);
                statusEl.classList.remove('err');
            } else {
                statusEl.textContent = auto ? '尚未更新' : '手动模式';
                statusEl.classList.remove('err');
            }
        }
        const wrap = body.querySelector('#grg-canvas-wrap');
        if (wrap) wrap.classList.toggle('grg-connecting', !!connectMode);
    }

    function removeSheetMasks() {
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        modal.querySelectorAll('.grg-sheet-mask').forEach(function (m) { if (m && m.parentNode) m.remove(); });
    }

    function openSettingsSheet(group) {
        if (!group) return;
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        closeEditorSheet();
        const rg = ensureGraph(group);
        const legendHtml = TYPE_LIST.map(function (t) {
            return '<div class="grg-legend-item"><span class="grg-legend-line" style="border-top-color:' + t.color + ';border-top-style:' + (t.dash ? 'dashed' : 'solid') + ';"></span><span>' + esc(t.name) + '</span></div>';
        }).join('');
        const mask = document.createElement('div');
        mask.className = 'grg-sheet-mask grg-settings-mask';
        mask.id = 'grg-settings-mask';
        mask.innerHTML = `
            <div class="grg-sheet grg-settings-sheet" role="dialog" aria-modal="true" aria-label="设置">
                <div class="grg-sheet-head">
                    <div class="grg-sheet-title">设置</div>
                    <button type="button" class="grg-sheet-close" id="grg-settings-close" aria-label="关闭">×</button>
                </div>
                <div class="grg-settings-body">
                    <div class="grg-set-sec">自动更新</div>
                    <div class="grg-set-card">
                        <div class="grg-set-row">
                            <span class="grg-set-label">自动更新关系</span>
                            <label class="kkt-switch">
                                <input type="checkbox" id="grg-auto">
                                <span class="kkt-slider"></span>
                            </label>
                        </div>
                        <div class="grg-set-row" id="grg-interval-row">
                            <span class="grg-set-label">每触发回复</span>
                            <div class="grg-stepper">
                                <button type="button" id="grg-dec" aria-label="减少">−</button>
                                <input type="number" id="grg-interval" min="1" max="99" inputmode="numeric">
                                <button type="button" id="grg-inc" aria-label="增加">＋</button>
                            </div>
                            <span class="grg-set-label">次更新</span>
                            <span class="grg-count" id="grg-count"></span>
                        </div>
                        <div class="grg-status" id="grg-status"></div>
                    </div>
                    <div class="grg-set-sec">线索类型</div>
                    <div class="grg-set-card grg-legend-card">
                        <div class="grg-legend-grid" id="grg-legend-list">${legendHtml}</div>
                    </div>
                </div>
            </div>`;
        modal.appendChild(mask);
        const close = function () {
            closeEditorSheet();
            const g = getGroupById(openGroupId);
            if (g) updateControls(g);
        };
        const autoEl = mask.querySelector('#grg-auto');
        autoEl.checked = rg.auto !== false;
        autoEl.addEventListener('change', function () {
            const g = getGroupById(openGroupId);
            if (!g) return;
            const r = ensureGraph(g);
            r.auto = !!autoEl.checked;
            if (!r.auto) { connectMode = false; connectPurpose = ''; pendingConnectNode = ''; }
            saveGraph(g);
            updateControls(g);
            renderGraph(g);
            refreshSettingsEntry(g);
        });
        const intervalEl = mask.querySelector('#grg-interval');
        const applyInterval = function () {
            const g = getGroupById(openGroupId);
            if (!g) return;
            const r = ensureGraph(g);
            r.interval = normalizeInterval(intervalEl.value);
            r.count = (parseInt(r.count, 10) || 0) % r.interval;
            intervalEl.value = r.interval;
            saveGraph(g);
            updateControls(g);
            refreshSettingsEntry(g);
        };
        intervalEl.addEventListener('change', applyInterval);
        intervalEl.addEventListener('blur', applyInterval);
        mask.querySelector('#grg-dec').addEventListener('click', function () {
            const g = getGroupById(openGroupId);
            if (!g) return;
            const r = ensureGraph(g);
            intervalEl.value = Math.max(1, (parseInt(intervalEl.value, 10) || r.interval) - 1);
            applyInterval();
        });
        mask.querySelector('#grg-inc').addEventListener('click', function () {
            const g = getGroupById(openGroupId);
            if (!g) return;
            const r = ensureGraph(g);
            intervalEl.value = Math.min(MAX_INTERVAL, (parseInt(intervalEl.value, 10) || r.interval) + 1);
            applyInterval();
        });
        mask.querySelector('#grg-settings-close').addEventListener('click', close);
        mask.addEventListener('pointerdown', function (ev) { if (ev.target === mask) close(); });
        updateControls(group);
    }

    function refreshStatusIfOpen(group) {
        if (!group || !modalEl || !modalEl.classList.contains('visible') || openGroupId !== group.id) return;
        updateControls(group);
    }

    function refreshGraphIfOpen(group, rerender) {
        if (!group || !modalEl || !modalEl.classList.contains('visible') || openGroupId !== group.id) return;
        updateControls(group);
        if (rerender) renderGraph(group);
    }

    function refreshSettingsEntry(group) {
        const el = document.getElementById('group-relation-graph-summary');
        if (!el || !group) return;
        const rg = ensureGraph(group);
        el.textContent = rg.auto === false ? '手动编辑' : ('自动更新 · 每' + normalizeInterval(rg.interval) + '次');
    }

    // ---------- 节点布局/绘制 ----------

    function defaultPositions(group) {
        const nodes = getNodeList(group);
        const pos = {};
        pos[USER_ID] = { x: 0.5, y: 0.5 };
        const members = nodes.filter(function (n) { return n.id !== USER_ID; });
        const n = members.length;
        if (n === 1) {
            pos[members[0].id] = { x: 0.5, y: 0.22 };
        } else if (n > 1) {
            const rx = n <= 3 ? 0.31 : 0.36;
            const ry = n <= 3 ? 0.31 : 0.34;
            const start = -Math.PI / 2;
            members.forEach(function (m, i) {
                const ang = start + (Math.PI * 2 * i / n);
                pos[m.id] = { x: 0.5 + Math.cos(ang) * rx, y: 0.5 + Math.sin(ang) * ry };
            });
        }
        return pos;
    }

    function buildFocusLayout(group, fid) {
        if (!group || !fid) return null;
        const nodes = getNodeList(group);
        const focusNode = nodes.find(function (n) { return n.id === fid; });
        if (!focusNode) return null;
        const rg = ensureGraph(group);
        const validIds = new Set(nodes.map(function (n) { return n.id; }));
        const neighbors = [];
        rg.edges.forEach(function (e) {
            if (!e || !validIds.has(e.from) || !validIds.has(e.to) || e.from === e.to) return;
            let other = '';
            if (e.from === fid) other = e.to;
            else if (e.to === fid) other = e.from;
            if (other && other !== fid && neighbors.indexOf(other) < 0) neighbors.push(other);
        });
        const others = nodes.filter(function (n) { return n.id !== fid && neighbors.indexOf(n.id) >= 0; });
        const pos = {};
        pos[fid] = { x: 0.5, y: 0.5 };
        const k = others.length;
        const rx = k <= 2 ? 0.3 : (k <= 4 ? 0.34 : 0.38);
        const ry = k <= 2 ? 0.3 : (k <= 4 ? 0.33 : 0.36);
        others.forEach(function (n, i) {
            const ang = -Math.PI / 2 + (Math.PI * 2 * i / k);
            pos[n.id] = { x: 0.5 + Math.cos(ang) * rx, y: 0.5 + Math.sin(ang) * ry };
        });
        return { nodes: [focusNode].concat(others), pos: pos, neighborCount: k };
    }

    function setFocusNode(group, nodeId) {
        if (!group) return;
        const nodes = getNodeList(group);
        if (!nodes.some(function (n) { return n.id === nodeId; })) return;
        focusId = nodeId;
        connectMode = false;
        connectPurpose = '';
        pendingConnectNode = '';
        view = { scale: 1, tx: 0, ty: 0 };
        closeEditorSheet();
        updateControls(group);
        renderGraph(group);
    }

    function exitFocus(group) {
        if (!group) return;
        focusId = '';
        connectMode = false;
        connectPurpose = '';
        pendingConnectNode = '';
        view = { scale: 1, tx: 0, ty: 0 };
        updateControls(group);
        renderGraph(group);
    }

    function arrangeGraph(group) {
        if (!group) return;
        const rg = ensureGraph(group);
        if (!focusId) {
            rg.positions = {};
            saveGraph(group);
        }
        resetView();
        updateControls(group);
        renderGraph(group);
    }

    function zoomBy(factor) {
        const wrap = document.getElementById('grg-canvas-wrap');
        if (!wrap) return;
        const rect = wrap.getBoundingClientRect();
        const mx = rect.width / 2, my = rect.height / 2;
        const oldScale = view.scale;
        const newScale = Math.max(0.55, Math.min(2.6, oldScale * factor));
        const worldX = (mx - view.tx) / oldScale;
        const worldY = (my - view.ty) / oldScale;
        view.scale = newScale;
        view.tx = mx - worldX * newScale;
        view.ty = my - worldY * newScale;
        applyView();
    }

    function resetView() {
        view = { scale: 1, tx: 0, ty: 0 };
        applyView();
    }

    function openFocusPicker(group) {
        if (!group) return;
        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        closeEditorSheet();
        const nodes = getNodeList(group);
        const rg = ensureGraph(group);
        const neigh = {};
        nodes.forEach(function (n) { neigh[n.id] = new Set(); });
        rg.edges.forEach(function (e) {
            if (!e || e.from === e.to || !neigh[e.from] || !neigh[e.to]) return;
            neigh[e.from].add(e.to);
            neigh[e.to].add(e.from);
        });
        const sorted = nodes.slice().sort(function (a, b) { return neigh[b.id].size - neigh[a.id].size; });
        const mask = document.createElement('div');
        mask.className = 'grg-sheet-mask';
        mask.innerHTML = `
            <div class="grg-sheet" role="dialog" aria-modal="true" aria-label="对焦某个人">
                <div class="grg-sheet-head">
                    <div class="grg-sheet-title">对焦某个人</div>
                    <button type="button" class="grg-sheet-close" id="grg-picker-close" aria-label="关闭">×</button>
                </div>
                <input class="grg-input grg-picker-search" id="grg-picker-search" type="text" placeholder="搜索角色" autocomplete="off">
                <div class="grg-picker-list" id="grg-picker-list"></div>
            </div>`;
        modal.appendChild(mask);
        const listEl = mask.querySelector('#grg-picker-list');
        const searchEl = mask.querySelector('#grg-picker-search');
        const renderList = function (q) {
            if (!listEl) return;
            const kw = String(q || '').trim().toLowerCase();
            const arr = sorted.filter(function (n) { return !kw || String(n.name || '').toLowerCase().indexOf(kw) >= 0; });
            const allRow = focusId ? '<button type="button" class="grg-picker-item grg-picker-all" data-act="all">全部显示</button>' : '';
            if (!arr.length) {
                listEl.innerHTML = allRow + '<div class="grg-picker-empty">没有找到</div>';
                return;
            }
            listEl.innerHTML = allRow + arr.map(function (n) {
                const cnt = neigh[n.id] ? neigh[n.id].size : 0;
                const tag = cnt > 0 ? (cnt + ' 条关系') : '没有连线';
                return '<button type="button" class="grg-picker-item' + (n.id === focusId ? ' active' : '') + '" data-node-id="' + esc(n.id) + '">'
                    + '<img class="grg-picker-av" src="' + esc(n.avatar || DEFAULT_AVATAR) + '" alt="">'
                    + '<span class="grg-picker-name">' + esc(n.name || '成员') + '</span>'
                    + '<span class="grg-picker-tag">' + tag + '</span></button>';
            }).join('');
        };
        renderList('');
        const closePicker = function () { if (mask.parentNode) mask.remove(); };
        mask.querySelector('#grg-picker-close').addEventListener('click', closePicker);
        mask.addEventListener('pointerdown', function (ev) { if (ev.target === mask) closePicker(); });
        if (searchEl) searchEl.addEventListener('input', function () { renderList(searchEl.value); });
        if (listEl) listEl.addEventListener('click', function (ev) {
            const item = ev.target && ev.target.closest ? ev.target.closest('.grg-picker-item') : null;
            if (!item) return;
            if (item.dataset.act === 'all') {
                closePicker();
                if (group && focusId) exitFocus(group);
                return;
            }
            const id = item.dataset.nodeId || '';
            closePicker();
            setFocusNode(group, id);
        });
    }

    function openEdgeEditor(group, edgeId) {
        if (!group) return;
        const rg = ensureGraph(group);
        const edge = rg.edges.find(function (e) { return e && e.id === edgeId; });
        if (!edge) return;
        connectMode = false;
        connectPurpose = '';
        pendingConnectNode = '';
        updateControls(group);
        renderGraph(group);
        openEditorSheet(null, { edgeId: edge.id });
    }

    function getNodePosition(group, id, nodes) {
        const rg = ensureGraph(group);
        const def = defaultPositions(group);
        const saved = rg.positions && rg.positions[id];
        if (saved && Number.isFinite(Number(saved.x)) && Number.isFinite(Number(saved.y))) {
            return { x: Number(saved.x), y: Number(saved.y) };
        }
        return def[id] || { x: 0.5, y: 0.5 };
    }

    function applyView() {
        const vp = document.getElementById('grg-viewport');
        if (!vp) return;
        vp.style.transform = 'translate(' + view.tx + 'px,' + view.ty + 'px) scale(' + view.scale + ')';
    }

    // ---------- 线条样式渲染 ----------

    function edgeHash(e) {
        const s = String(e.id || '') + '|' + String(e.from || '') + '|' + String(e.to || '') + '|' + String(e.label || e.type || '');
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return Math.abs(h >>> 0);
    }

    function hexToRgba(hex, alpha) {
        let h = String(hex || '#888888').replace('#', '');
        if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        const n = parseInt(h, 16);
        if (!Number.isFinite(n)) return 'rgba(136,136,136,' + alpha + ')';
        const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    function edgeLabelWidth(text, fontSize) {
        const s = String(text || '');
        let w = 0;
        for (let i = 0; i < s.length; i++) {
            w += s.charCodeAt(i) > 255 ? fontSize * 1.02 : fontSize * 0.58;
        }
        return Math.max(16, Math.ceil(w));
    }

    function rnd01(seed, i) {
        const v = Math.sin((seed + 1) * (i + 7) * 12.9898) * 43758.5453;
        return v - Math.floor(v);
    }

    function makeQuadShape(p0, p1, bow, trim) {
        const dx = p1.x - p0.x, dy = p1.y - p0.y;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = -dy / len, ny = dx / len;
        if (!bow || Math.abs(bow) < 0.01) {
            const ux = dx / len, uy = dy / len;
            const sx = p0.x + ux * trim, sy = p0.y + uy * trim;
            const ex = p1.x - ux * trim, ey = p1.y - uy * trim;
            return {
                d: 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' L ' + ex.toFixed(1) + ' ' + ey.toFixed(1),
                sx: sx, sy: sy, ex: ex, ey: ey, straight: true,
                midX: (p0.x + p1.x) / 2, midY: (p0.y + p1.y) / 2, bow: 0
            };
        }
        const cx = (p0.x + p1.x) / 2 + nx * bow;
        const cy = (p0.y + p1.y) / 2 + ny * bow;
        const u1x = cx - p0.x, u1y = cy - p0.y, l1 = Math.sqrt(u1x * u1x + u1y * u1y) || 1;
        const u2x = p1.x - cx, u2y = p1.y - cy, l2 = Math.sqrt(u2x * u2x + u2y * u2y) || 1;
        const sx = p0.x + (u1x / l1) * trim, sy = p0.y + (u1y / l1) * trim;
        const ex = p1.x - (u2x / l2) * trim, ey = p1.y - (u2y / l2) * trim;
        const midX = 0.25 * p0.x + 0.5 * cx + 0.25 * p1.x;
        const midY = 0.25 * p0.y + 0.5 * cy + 0.25 * p1.y;
        return {
            d: 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1),
            sx: sx, sy: sy, ex: ex, ey: ey, straight: false, cx: cx, cy: cy,
            midX: midX, midY: midY, bow: bow
        };
    }

    function shapePointAt(shape, t) {
        if (shape.straight) {
            return {
                x: shape.sx + (shape.ex - shape.sx) * t,
                y: shape.sy + (shape.ey - shape.sy) * t,
                angle: Math.atan2(shape.ey - shape.sy, shape.ex - shape.sx)
            };
        }
        const u = 1 - t;
        const x = u * u * shape.sx + 2 * u * t * shape.cx + t * t * shape.ex;
        const y = u * u * shape.sy + 2 * u * t * shape.cy + t * t * shape.ey;
        const tx = 2 * u * (shape.cx - shape.sx) + 2 * t * (shape.ex - shape.cx);
        const ty = 2 * u * (shape.cy - shape.sy) + 2 * t * (shape.ey - shape.cy);
        return { x: x, y: y, angle: Math.atan2(ty, tx) };
    }

    function sketchWander(table, t) {
        const n = table.length - 1;
        const x = Math.max(0, Math.min(1, t)) * n;
        const i = Math.min(n - 1, Math.floor(x));
        const f = x - i;
        const u = (1 - Math.cos(f * Math.PI)) * 0.5;
        return table[i] * (1 - u) + table[i + 1] * u;
    }

    function makeSketchShape(p0, p1, bow, trim, seed) {
        const base = makeQuadShape(p0, p1, bow, trim);
        const dx = base.ex - base.sx, dy = base.ey - base.sy;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const count = Math.max(14, Math.min(26, Math.round(len / 14)));
        // 涂鸦铅笔：不规则随机游走 + 逐点手抖，避免变成规则的波浪线
        const broad = [0];
        for (let k = 1; k < 6; k++) broad.push(rnd01(seed, 101 + k * 17) * 2 - 1);
        broad.push(0);
        const medium = [0];
        for (let k = 1; k < 12; k++) medium.push(rnd01(seed, 211 + k * 11) * 2 - 1);
        medium.push(0);
        const amp = Math.min(6.8, Math.max(2.8, len / 40));
        const pts = [];
        for (let i = 0; i <= count; i++) {
            const t = i / count;
            let px, py;
            if (base.straight) {
                px = base.sx + dx * t;
                py = base.sy + dy * t;
            } else {
                const u = 1 - t;
                px = u * u * base.sx + 2 * u * t * base.cx + t * t * base.ex;
                py = u * u * base.sy + 2 * u * t * base.cy + t * t * base.ey;
            }
            if (i > 0 && i < count) {
                const env = Math.pow(Math.sin(Math.PI * t), 0.8);
                const slow = sketchWander(broad, t) * 0.72;
                const middle = sketchWander(medium, t) * 0.34;
                const jitter = (rnd01(seed, i + 37) * 2 - 1) * 0.36;
                const off = amp * env * (slow + middle + jitter);
                px += nx * off;
                py += ny * off;
                // 沿线条方向也轻轻一拽，让笔触显得松、像随手画的
                const along = (rnd01(seed, i + 61) * 2 - 1) * 0.65 * env;
                px += (dx / len) * along;
                py += (dy / len) * along;
            }
            pts.push({ x: px, y: py });
        }
        // 分段控制柄加一点随机歪斜，保留铅笔线不太圆滑的钝感
        let d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
        for (let i = 0; i < pts.length - 1; i++) {
            const pPrev = pts[i - 1] || pts[i];
            const pCur = pts[i];
            const pNext = pts[i + 1];
            const pAfter = pts[i + 2] || pNext;
            const k1 = 0.15 + rnd01(seed, 307 + i * 5) * 0.06;
            const k2 = 0.15 + rnd01(seed, 311 + i * 7) * 0.06;
            const c1x = pCur.x + (pNext.x - pPrev.x) * k1;
            const c1y = pCur.y + (pNext.y - pPrev.y) * k1;
            const c2x = pNext.x - (pAfter.x - pCur.x) * k2;
            const c2y = pNext.y - (pAfter.y - pCur.y) * k2;
            d += ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ' ' + pNext.x.toFixed(1) + ' ' + pNext.y.toFixed(1);
        }
        const mid = pts[Math.round((pts.length - 1) / 2)];
        return {
            d: d, sx: pts[0].x, sy: pts[0].y, ex: pts[pts.length - 1].x, ey: pts[pts.length - 1].y,
            midX: mid.x, midY: mid.y, straight: base.straight, points: pts
        };
    }

    function styleDash(styleId, typeId) {
        if (typeId === 'uncertain') {
            // 手绘断线：长短不一的笔触间隔，避免机械的等距虚线
            return '7 4 12 3 5 5 10 4';
        }
        return '';
    }

    function buildStyleMarkers(defs, styleId) {
        TYPE_LIST.forEach(function (t) {
            const marker = document.createElementNS(SVG_NS, 'marker');
            marker.setAttribute('id', 'grg-arrow-' + t.id);
            marker.setAttribute('viewBox', '0 0 12 12');
            marker.setAttribute('orient', 'auto');
            marker.setAttribute('markerUnits', 'userSpaceOnUse');
            marker.setAttribute('refX', '8.8');
            marker.setAttribute('refY', '6');
            marker.setAttribute('markerWidth', '10');
            marker.setAttribute('markerHeight', '10');
            // 干净简约的线条箭头
            const main = document.createElementNS(SVG_NS, 'path');
            main.setAttribute('d', 'M2.1 2.2 L9.3 6 L2.1 9.8');
            main.setAttribute('fill', 'none');
            main.setAttribute('stroke', t.color);
            main.setAttribute('stroke-width', '1.6');
            main.setAttribute('stroke-linecap', 'round');
            main.setAttribute('stroke-linejoin', 'round');
            marker.appendChild(main);
            defs.appendChild(marker);
        });
    }

    function appendChevron(parent, x, y, angle, color, size) {
        const p = document.createElementNS(SVG_NS, 'path');
        const s = size || 4.8;
        p.setAttribute('class', 'grg-edge-main');
        p.setAttribute('d', 'M ' + (-s * 0.55).toFixed(1) + ' ' + (-s).toFixed(1) + ' L 0 0 L ' + (-s * 0.55).toFixed(1) + ' ' + s.toFixed(1));
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke', color);
        p.setAttribute('stroke-width', '1.8');
        p.setAttribute('stroke-linecap', 'round');
        p.setAttribute('stroke-linejoin', 'round');
        p.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + (angle * 180 / Math.PI).toFixed(1) + ')');
        parent.appendChild(p);
    }

    function appendSketchArrow(parent, shape, color, seed) {
        const pts = shape.points || [];
        const tip = pts[pts.length - 1] || { x: shape.ex, y: shape.ey };
        const back = pts[Math.max(0, pts.length - 3)] || { x: shape.sx, y: shape.sy };
        const ang = Math.atan2(tip.y - back.y, tip.x - back.x);
        const legPath = function (sideSign, lenScale, salt) {
            const spread = 0.42 + rnd01(seed, salt) * 0.17;
            const len = (10.4 + rnd01(seed, salt + 1) * 3.4) * lenScale;
            const a = ang + Math.PI + sideSign * spread;
            const ex = tip.x + Math.cos(a) * len;
            const ey = tip.y + Math.sin(a) * len;
            const mx = (tip.x + ex) / 2, my = (tip.y + ey) / 2;
            const bend = (rnd01(seed, salt + 2) * 2 - 1) * 1.2 + sideSign * 0.6;
            const cxp = mx + Math.cos(ang + Math.PI / 2) * bend;
            const cyp = my + Math.sin(ang + Math.PI / 2) * bend;
            return 'M ' + tip.x.toFixed(1) + ' ' + tip.y.toFixed(1) + ' Q ' + cxp.toFixed(1) + ' ' + cyp.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1);
        };
        const main = document.createElementNS(SVG_NS, 'path');
        main.setAttribute('class', 'grg-edge-sketch-arrow');
        main.setAttribute('d', legPath(-1, 1, 401) + ' ' + legPath(1, 1, 411));
        main.setAttribute('fill', 'none');
        main.setAttribute('stroke', color);
        main.setAttribute('stroke-width', '1.85');
        main.setAttribute('stroke-linecap', 'round');
        main.setAttribute('stroke-linejoin', 'round');
        main.setAttribute('opacity', '0.94');
        parent.appendChild(main);
        const ghost = document.createElementNS(SVG_NS, 'path');
        ghost.setAttribute('class', 'grg-edge-sketch-arrow-ghost');
        ghost.setAttribute('d', legPath(-1, 0.74, 431) + ' ' + legPath(1, 0.8, 441));
        ghost.setAttribute('fill', 'none');
        ghost.setAttribute('stroke', color);
        ghost.setAttribute('stroke-width', '0.95');
        ghost.setAttribute('stroke-linecap', 'round');
        ghost.setAttribute('stroke-linejoin', 'round');
        ghost.setAttribute('opacity', '0.34');
        parent.appendChild(ghost);
    }

    function appendEndpointDot(parent, x, y, color) {
        const outer = document.createElementNS(SVG_NS, 'circle');
        outer.setAttribute('class', 'grg-edge-main');
        outer.setAttribute('cx', x.toFixed(1));
        outer.setAttribute('cy', y.toFixed(1));
        outer.setAttribute('r', '4');
        outer.setAttribute('fill', '#ffffff');
        outer.setAttribute('stroke', hexToRgba(color, '0.42'));
        outer.setAttribute('stroke-width', '1');
        parent.appendChild(outer);
        const inner = document.createElementNS(SVG_NS, 'circle');
        inner.setAttribute('class', 'grg-edge-main');
        inner.setAttribute('cx', x.toFixed(1));
        inner.setAttribute('cy', y.toFixed(1));
        inner.setAttribute('r', '2.1');
        inner.setAttribute('fill', color);
        parent.appendChild(inner);
    }

    function appendEdgeLabel(parent, styleId, e, tp, x, y, seed) {
        const g = document.createElementNS(SVG_NS, 'g');
        const textStr = edgeLabelText(e);
        const fs = 12;
        const tw = edgeLabelWidth(textStr, fs);
        // 干净简约：无底框、无下划线，只用同背景色描边清掉穿过文字的那一段线
        g.setAttribute('class', 'grg-edge-label-group grg-edge-label-plain');
        g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
        const hit = document.createElementNS(SVG_NS, 'rect');
        hit.setAttribute('class', 'grg-edge-label-hit');
        hit.setAttribute('x', (-(tw + 16) / 2).toFixed(1));
        hit.setAttribute('y', '-11');
        hit.setAttribute('width', (tw + 16).toFixed(1));
        hit.setAttribute('height', '22');
        hit.setAttribute('rx', '4');
        hit.setAttribute('fill', 'transparent');
        g.appendChild(hit);
        const text = document.createElementNS(SVG_NS, 'text');
        text.setAttribute('class', 'grg-edge-label grg-edge-label-text');
        text.setAttribute('x', '0');
        text.setAttribute('y', '0');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'central');
        text.setAttribute('font-size', fs);
        text.setAttribute('font-weight', '500');
        text.setAttribute('font-family', '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif');
        text.setAttribute('fill', '#60656b');
        text.textContent = textStr;
        g.appendChild(text);
        return g;

    }

    function appendStyledEdge(group, edgesEl, e, p0, p1, validEdges, styleId) {
        const tp = getTypeMeta(e.type);
        const seed = edgeHash(e);
        const opposite = validEdges.some(function (o) {
            return o && o.id !== e.id && o.from === e.to && o.to === e.from;
        });
        const side = (seed % 2 === 0) ? 1 : -1;
        const bow = opposite ? 42 : side * (11 + (seed % 6));
        const shape = makeQuadShape(p0, p1, bow, 29);
        const g = document.createElementNS(SVG_NS, 'g');
        g.setAttribute('class', 'grg-edge editable grg-style-plain');
        g.setAttribute('data-id', e.id);
        const hit = document.createElementNS(SVG_NS, 'path');
        hit.setAttribute('class', 'grg-edge-hit');
        hit.setAttribute('d', shape.d);
        g.appendChild(hit);
        const strong = e.type === 'strong';
        const love = e.type === 'love';
        const hostile = e.type === 'hostile';
        const line = document.createElementNS(SVG_NS, 'path');
        line.setAttribute('class', 'grg-edge-stroke grg-edge-main grg-edge-line');
        line.setAttribute('d', shape.d);
        line.setAttribute('fill', 'none');
        line.setAttribute('stroke', tp.color);
        line.setAttribute('stroke-width', strong ? '2.1' : (love || hostile ? '1.9' : '1.7'));
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('stroke-linejoin', 'round');
        line.setAttribute('opacity', '0.95');
        if (tp.dash) line.setAttribute('stroke-dasharray', tp.dash);
        line.setAttribute('marker-end', 'url(#grg-arrow-' + tp.id + ')');
        g.appendChild(line);
        const label = appendEdgeLabel(g, styleId, e, tp, shape.midX, shape.midY, seed);
        g.appendChild(label);
        const onEdgeClick = function (ev) {
            ev.stopPropagation();
            openEdgeEditor(group, e.id);
        };
        hit.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
        label.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
        hit.addEventListener('click', onEdgeClick);
        label.addEventListener('click', onEdgeClick);
        edgesEl.appendChild(g);
        return g;
    }

    function renderEdgesSvg(group, edgesEl, wrap, nodes, pos, rg) {
        const W = wrap.clientWidth || 360;
        const H = wrap.clientHeight || 420;
        const styleId = getLineStyle(group);
        edgesEl.innerHTML = '';
        edgesEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        const defs = document.createElementNS(SVG_NS, 'defs');
        buildStyleMarkers(defs, styleId);
        edgesEl.appendChild(defs);
        const px = function (id) {
            const p = pos[id] || { x: 0.5, y: 0.5 };
            return { x: p.x * W, y: p.y * H };
        };
        const visibleSet = new Set(nodes.map(function (n) { return n.id; }));
        const validEdges = rg.edges.filter(function (e) { return e && visibleSet.has(e.from) && visibleSet.has(e.to) && e.from !== e.to; });
        validEdges.forEach(function (e) {
            appendStyledEdge(group, edgesEl, e, px(e.from), px(e.to), validEdges, styleId);
        });
        return validEdges;
    }


    function renderGraph(group) {
        const wrap = document.getElementById('grg-canvas-wrap');
        const edgesEl = document.getElementById('grg-edges');
        const nodesEl = document.getElementById('grg-nodes');
        if (!group || !wrap || !edgesEl || !nodesEl) return;
        const W = wrap.clientWidth || 360;
        const H = wrap.clientHeight || 420;
        const allNodes = getNodeList(group);
        const rg = ensureGraph(group);
        const wrapForState = wrap;
        const focusInfo = focusId ? buildFocusLayout(group, focusId) : null;
        if (focusId && !focusInfo) focusId = '';
        const nodes = focusInfo ? focusInfo.nodes : allNodes;
        const pos = {};
        if (focusInfo) {
            nodes.forEach(function (n) { pos[n.id] = focusInfo.pos[n.id] || { x: 0.5, y: 0.5 }; });
        } else {
            allNodes.forEach(function (n) { pos[n.id] = getNodePosition(group, n.id, allNodes); });
        }
        const px = function (id) {
            const p = pos[id] || { x: 0.5, y: 0.5 };
            return { x: p.x * W, y: p.y * H };
        };
        const nodeIndex = {};
        nodes.forEach(function (n, i) { nodeIndex[n.id] = i; });
        const visibleSet = new Set(nodes.map(function (n) { return n.id; }));

        const validEdges = renderEdgesSvg(group, edgesEl, wrap, nodes, pos, rg);

        // nodes
        nodesEl.innerHTML = '';
        nodes.forEach(function (n) {
            const p = px(n.id);
            const el = document.createElement('div');
            el.className = 'grg-node' + (n.isMe ? ' me' : '') + (pendingConnectNode === n.id ? ' connect-selected' : '') + (focusId && n.id === focusId ? ' focus-root' : '');
            el.dataset.nodeId = n.id;
            el.style.left = p.x.toFixed(1) + 'px';
            el.style.top = p.y.toFixed(1) + 'px';
            const ring = document.createElement('span');
            ring.className = 'grg-node-ring';
            const img = document.createElement('img');
            img.src = n.avatar || DEFAULT_AVATAR;
            img.alt = '';
            img.draggable = false;
            ring.appendChild(img);
            const name = document.createElement('span');
            name.className = 'grg-node-name';
            name.textContent = n.name;
            el.appendChild(ring);
            el.appendChild(name);
            el.addEventListener('pointerdown', function (ev) { onNodePointerDown(ev, group, n.id); });
            nodesEl.appendChild(el);
        });

        const empty = document.getElementById('grg-empty');
        if (empty) empty.style.display = validEdges.length ? 'none' : '';
        wrapForState.classList.toggle('grg-focusing', !!focusId);
        applyView();
        updateStatusText(group);
        syncHeader(group);
    }

    function clientToWorld(clientX, clientY) {
        const wrap = document.getElementById('grg-canvas-wrap');
        if (!wrap) return { x: 0, y: 0 };
        const rect = wrap.getBoundingClientRect();
        const sx = clientX - rect.left;
        const sy = clientY - rect.top;
        return { sx: sx, sy: sy, x: (sx - view.tx) / view.scale, y: (sy - view.ty) / view.scale };
    }

    function onNodePointerDown(ev, group, nodeId) {
        if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;
        ev.stopPropagation();
        const rg = ensureGraph(group);
        const startPos = getNodePosition(group, nodeId);
        dragState = {
            groupId: group.id,
            nodeId: nodeId,
            pointerId: ev.pointerId,
            startX: ev.clientX,
            startY: ev.clientY,
            startNormX: startPos.x,
            startNormY: startPos.y,
            moved: false,
            nodeEl: ev.currentTarget
        };
        const el = ev.currentTarget;
        try { el.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        el.addEventListener('pointermove', onNodePointerMove);
        el.addEventListener('pointerup', onNodePointerUp);
        el.addEventListener('pointercancel', onNodePointerUp);
    }

    function onNodePointerMove(ev) {
        if (!dragState || dragState.pointerId !== ev.pointerId) return;
        const dx = ev.clientX - dragState.startX;
        const dy = ev.clientY - dragState.startY;
        if (!dragState.moved && Math.sqrt(dx * dx + dy * dy) < 5) return;
        const group = getGroupById(dragState.groupId);
        const rg = group ? ensureGraph(group) : null;
        if (!group || !rg) return;
        if (focusId || connectMode) return;
        dragState.moved = true;
        const wrap = document.getElementById('grg-canvas-wrap');
        if (!wrap) return;
        const rect = wrap.getBoundingClientRect();
        let nx = dragState.startNormX + dx / (view.scale * (rect.width || 360));
        let ny = dragState.startNormY + dy / (view.scale * (rect.height || 420));
        nx = Math.max(0.08, Math.min(0.92, nx));
        ny = Math.max(0.08, Math.min(0.9, ny));
        rg.positions[dragState.nodeId] = { x: nx, y: ny };
        if (dragState.nodeEl) {
            dragState.nodeEl.classList.add('dragging');
            dragState.nodeEl.style.left = (nx * (rect.width || 360)).toFixed(1) + 'px';
            dragState.nodeEl.style.top = (ny * (rect.height || 420)).toFixed(1) + 'px';
        }
        renderGraphEdgesOnly(group);
    }

    function renderGraphEdgesOnly(group) {
        // 拖动节点时重画 SVG 边，节点 DOM 保持不动以保留 pointer capture
        const wrap = document.getElementById('grg-canvas-wrap');
        const edgesEl = document.getElementById('grg-edges');
        if (!group || !wrap || !edgesEl) return;
        const nodes = getNodeList(group);
        const rg = ensureGraph(group);
        const pos = {};
        nodes.forEach(function (n) { pos[n.id] = getNodePosition(group, n.id); });
        renderEdgesSvg(group, edgesEl, wrap, nodes, pos, rg);
    }

    function onNodePointerUp(ev) {
        if (!dragState || dragState.pointerId !== ev.pointerId) return;
        const ds = dragState;
        dragState = null;
        const el = ev.currentTarget;
        el.removeEventListener('pointermove', onNodePointerMove);
        el.removeEventListener('pointerup', onNodePointerUp);
        el.removeEventListener('pointercancel', onNodePointerUp);
        try { el.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        if (el) el.classList.remove('dragging');
        const group = getGroupById(ds.groupId);
        if (!group) return;
        if (ds.moved) {
            renderGraph(group);
            saveGraph(group);
            return;
        }
        handleConnectNodeClick(group, ds.nodeId);
    }

    function handleConnectNodeClick(group, nodeId) {
        if (!group) return;
        if (!connectMode) {
            connectMode = true;
            connectPurpose = 'edit';
            pendingConnectNode = nodeId;
            updateControls(group);
            renderGraph(group);
            return;
        }
        if (!pendingConnectNode) {
            pendingConnectNode = nodeId;
            updateControls(group);
            renderGraph(group);
            return;
        }
        if (pendingConnectNode === nodeId) {
            pendingConnectNode = '';
            updateControls(group);
            renderGraph(group);
            return;
        }
        const from = pendingConnectNode;
        const to = nodeId;
        pendingConnectNode = '';
        connectMode = false;
        connectPurpose = '';
        const existing = ensureGraph(group).edges.find(function (e) {
            return e && ((e.from === from && e.to === to) || (e.from === to && e.to === from));
        });
        updateControls(group);
        renderGraph(group);
        if (existing) openEditorSheet(null, { edgeId: existing.id, from: from, to: to });
        else openEditorSheet(null, { from: from, to: to });
    }

    // ---------- 画布平移/缩放 ----------

    function bindCanvasEvents(wrap) {
        wrap.addEventListener('pointerdown', onCanvasPointerDown);
        wrap.addEventListener('pointermove', onCanvasPointerMove);
        wrap.addEventListener('pointerup', onCanvasPointerUp);
        wrap.addEventListener('pointercancel', onCanvasPointerUp);
        wrap.addEventListener('wheel', onCanvasWheel, { passive: false });
    }

    function onCanvasPointerDown(ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.grg-node,.grg-edge,.grg-overlay-ui,.grg-sheet-mask,.grg-confirm-mask')) return;
        const wrap = ev.currentTarget;
        if (connectMode || pendingConnectNode) {
            connectMode = false;
            connectPurpose = '';
            pendingConnectNode = '';
            const g = getGroupById(openGroupId);
            if (g) {
                updateControls(g);
                renderGraph(g);
            }
        }
        pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        try { wrap.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        if (pointers.size === 1) {
            panState = { pointerId: ev.pointerId, startX: ev.clientX, startY: ev.clientY, startTx: view.tx, startTy: view.ty };
            pinchState = null;
        } else if (pointers.size === 2) {
            const pts = Array.from(pointers.values());
            const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
            pinchState = {
                dist: Math.sqrt(dx * dx + dy * dy) || 1,
                startScale: view.scale,
                startTx: view.tx,
                startTy: view.ty,
                startMidX: (pts[0].x + pts[1].x) / 2,
                startMidY: (pts[0].y + pts[1].y) / 2
            };
            panState = null;
        }
    }

    function onCanvasPointerMove(ev) {
        if (!pointers.has(ev.pointerId)) return;
        pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (pointers.size === 1 && panState && panState.pointerId === ev.pointerId) {
            view.tx = panState.startTx + (ev.clientX - panState.startX);
            view.ty = panState.startTy + (ev.clientY - panState.startY);
            applyView();
        } else if (pointers.size >= 2 && pinchState) {
            const pts = Array.from(pointers.values());
            const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            let newScale = pinchState.startScale * (dist / pinchState.dist);
            newScale = Math.max(0.55, Math.min(2.6, newScale));
            const midX = (pts[0].x + pts[1].x) / 2;
            const midY = (pts[0].y + pts[1].y) / 2;
            const wrap = ev.currentTarget;
            const rect = wrap.getBoundingClientRect();
            const startMidX = pinchState.startMidX - rect.left;
            const startMidY = pinchState.startMidY - rect.top;
            const curMidX = midX - rect.left;
            const curMidY = midY - rect.top;
            const worldX = (startMidX - pinchState.startTx) / pinchState.startScale;
            const worldY = (startMidY - pinchState.startTy) / pinchState.startScale;
            view.scale = newScale;
            view.tx = curMidX - worldX * newScale;
            view.ty = curMidY - worldY * newScale;
            applyView();
        }
    }

    function onCanvasPointerUp(ev) {
        if (pointers.has(ev.pointerId)) pointers.delete(ev.pointerId);
        try { ev.currentTarget.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        if (pointers.size === 0) { panState = null; pinchState = null; }
        else if (pointers.size === 1) {
            const only = Array.from(pointers.entries())[0];
            panState = { pointerId: only[0], startX: only[1].x, startY: only[1].y, startTx: view.tx, startTy: view.ty };
            pinchState = null;
        }
    }

    function onCanvasWheel(ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.grg-sheet-mask,.grg-confirm-mask,.grg-overlay-ui')) return;
        ev.preventDefault();
        const wrap = ev.currentTarget;
        const rect = wrap.getBoundingClientRect();
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        const oldScale = view.scale;
        const factor = ev.deltaY < 0 ? 1.1 : 0.9;
        const newScale = Math.max(0.55, Math.min(2.6, oldScale * factor));
        const worldX = (mx - view.tx) / oldScale;
        const worldY = (my - view.ty) / oldScale;
        view.scale = newScale;
        view.tx = mx - worldX * newScale;
        view.ty = my - worldY * newScale;
        applyView();
    }

    // ---------- 关系档案编辑弹层 ----------

    function closeEditorSheet() {
        removeSheetMasks();
        editorState = null;
    }

    function openEditorSheet(existingEdge, draft) {
        const group = getGroupById(openGroupId);
        if (!group) return;
        const rg = ensureGraph(group);
        let edge = existingEdge;
        if (!edge && draft && draft.edgeId) {
            edge = rg.edges.find(function (e) { return e && e.id === draft.edgeId; }) || null;
        }
        let pairFrom, pairTo;
        if (edge) {
            // 从节点点进来时保留用户点选顺序，从连线点进来时按连线方向
            pairFrom = (draft && draft.from) ? draft.from : edge.from;
            pairTo = (draft && draft.to) ? draft.to : edge.to;
        } else {
            pairFrom = draft && draft.from ? draft.from : USER_ID;
            pairTo = draft && draft.to ? draft.to : ((group.members && group.members[0] && group.members[0].id) || '');
        }
        if (!pairFrom || !pairTo || pairFrom === pairTo) return;
        const findDirEdge = function (f, t) {
            return rg.edges.find(function (e) { return e && e.from === f && e.to === t; }) || null;
        };
        const edgeA = findDirEdge(pairFrom, pairTo);
        const edgeB = findDirEdge(pairTo, pairFrom);
        const mkDir = function (f, t, e) {
            return {
                from: f,
                to: t,
                edgeId: e ? e.id : '',
                type: e ? getTypeMeta(e.type).id : '',
                label: e ? (e.label || '') : '',
                desc: e ? (e.desc || '') : '',
                origType: e ? getTypeMeta(e.type).id : '',
                origLabel: e ? (e.label || '') : '',
                origDesc: e ? (e.desc || '') : ''
            };
        };
        const dirs = [mkDir(pairFrom, pairTo, edgeA), mkDir(pairTo, pairFrom, edgeB)];
        let active = 0;
        if (edge) {
            if (edgeA && edgeA.id === edge.id) active = 0;
            else if (edgeB && edgeB.id === edge.id) active = 1;
        } else if (!dirs[0].type && dirs[1].type) {
            active = 1;
        }
        editorState = { dirs: dirs, active: active };

        const modal = modalEl || document.getElementById('group-relation-graph-modal');
        if (!modal) return;
        removeSheetMasks();
        const nodes = getNodeList(group);
        const nodeById = {};
        nodes.forEach(function (n) { nodeById[n.id] = n; });
        const dirSummary = function (d) {
            if (!d || !d.type) return '无关系';
            const lb = cleanLabel(d.label);
            return lb || getTypeMeta(d.type).name;
        };
        const tabsHtml = dirs.map(function (d, idx) {
            const a = nodeById[d.from] || { name: '成员' };
            const b = nodeById[d.to] || { name: '成员' };
            return '<button type="button" class="grg-dir-tab' + (idx === active ? ' on' : '') + '" data-dir="' + idx + '">'
                + '<span class="grg-dir-tab-main"><span class="grg-dir-name">' + esc(a.name) + '</span>'
                + '<span class="grg-dir-tab-arrow">→</span>'
                + '<span class="grg-dir-name">' + esc(b.name) + '</span></span>'
                + '<span class="grg-dir-tab-sub" data-sub="' + idx + '">' + esc(dirSummary(d)) + '</span></button>';
        }).join('');
        const activeDir = dirs[active];
        const typeChips = '<button type="button" class="grg-type-chip' + (!activeDir.type ? ' on' : '') + '" data-type="">'
            + '<span class="grg-type-chip-none">无关系</span></button>'
            + TYPE_LIST.map(function (t) {
                const on = t.id === activeDir.type ? ' on' : '';
                return '<button type="button" class="grg-type-chip' + on + '" data-type="' + t.id + '">'
                    + '<span class="grg-type-line" style="border-top-color:' + t.color + ';border-top-style:' + (t.dash ? 'dashed' : 'solid') + ';"></span>'
                    + '<span>' + esc(t.name) + '</span></button>';
            }).join('');
        const mask = document.createElement('div');
        mask.className = 'grg-sheet-mask';
        mask.innerHTML = `
            <div class="grg-sheet" role="dialog" aria-modal="true" aria-label="关系档案">
                <div class="grg-sheet-head">
                    <div class="grg-sheet-title">关系档案</div>
                    <button type="button" class="grg-sheet-close" id="grg-sheet-close" aria-label="关闭">×</button>
                </div>
                <div class="grg-dir-tabs" id="grg-dir-tabs">${tabsHtml}</div>
                <div class="grg-dir-panel">
                    <div class="grg-field-label">关系类型</div>
                    <div class="grg-type-grid" id="grg-type-grid">${typeChips}</div>
                    <div class="grg-dir-fields" id="grg-dir-fields"${activeDir.type ? '' : ' hidden'}>
                        <div class="grg-field-label">关系词</div>
                        <input class="grg-input" id="grg-edge-label-input" type="text" maxlength="16" placeholder="例：青梅竹马、师徒、宿敌" value="${esc(activeDir.label)}" autocomplete="off">
                        <div class="grg-field-label">描述</div>
                        <textarea class="grg-textarea" id="grg-edge-desc-input" rows="2" placeholder="补充说明">${esc(activeDir.desc)}</textarea>
                    </div>
                </div>
                <div class="grg-sheet-actions">
                    <button type="button" class="grg-btn grg-btn-cancel" id="grg-sheet-cancel">取消</button>
                    <button type="button" class="grg-btn grg-btn-save" id="grg-sheet-save">保存</button>
                </div>
                <button type="button" class="grg-delete" id="grg-edge-delete"${activeDir.edgeId ? '' : ' hidden'}>删除这条关系</button>
            </div>`;
        modal.appendChild(mask);

        const tabsEl = mask.querySelector('#grg-dir-tabs');
        const typeGrid = mask.querySelector('#grg-type-grid');
        const fieldsEl = mask.querySelector('#grg-dir-fields');
        const labelInput = mask.querySelector('#grg-edge-label-input');
        const descInput = mask.querySelector('#grg-edge-desc-input');
        const delBtn = mask.querySelector('#grg-edge-delete');

        const captureActive = function () {
            if (!editorState) return;
            const d = editorState.dirs[editorState.active];
            if (!d) return;
            d.label = labelInput.value;
            d.desc = descInput.value;
        };
        const updateTabs = function () {
            if (!editorState) return;
            tabsEl.querySelectorAll('.grg-dir-tab').forEach(function (tab, i) {
                tab.classList.toggle('on', i === editorState.active);
                const sub = tab.querySelector('.grg-dir-tab-sub');
                if (sub) sub.textContent = dirSummary(editorState.dirs[i]);
            });
        };
        const syncActiveDir = function () {
            if (!editorState) return;
            const d = editorState.dirs[editorState.active];
            typeGrid.querySelectorAll('.grg-type-chip').forEach(function (b) {
                const bt = b.dataset.type || '';
                b.classList.toggle('on', bt === (d.type || ''));
            });
            labelInput.value = d.label || '';
            descInput.value = d.desc || '';
            fieldsEl.hidden = !d.type;
            delBtn.hidden = !d.edgeId;
            updateTabs();
        };

        labelInput.addEventListener('input', function () {
            if (!editorState) return;
            editorState.dirs[editorState.active].label = labelInput.value;
            updateTabs();
        });
        descInput.addEventListener('input', function () {
            if (!editorState) return;
            editorState.dirs[editorState.active].desc = descInput.value;
            updateTabs();
        });
        typeGrid.addEventListener('click', function (ev) {
            const btn = ev.target.closest && ev.target.closest('.grg-type-chip');
            if (!btn || !editorState) return;
            captureActive();
            editorState.dirs[editorState.active].type = btn.dataset.type || '';
            syncActiveDir();
        });
        tabsEl.addEventListener('click', function (ev) {
            const tab = ev.target.closest && ev.target.closest('.grg-dir-tab');
            if (!tab || !editorState) return;
            const idx = parseInt(tab.dataset.dir, 10);
            if (!Number.isFinite(idx) || idx === editorState.active) return;
            captureActive();
            editorState.active = idx;
            syncActiveDir();
        });
        mask.querySelector('#grg-sheet-close').addEventListener('click', closeEditorSheet);
        mask.querySelector('#grg-sheet-cancel').addEventListener('click', closeEditorSheet);
        mask.addEventListener('pointerdown', function (ev) { if (ev.target === mask) closeEditorSheet(); });
        mask.querySelector('#grg-sheet-save').addEventListener('click', function () {
            if (!editorState) return;
            captureActive();
            const dirs = editorState.dirs;
            for (let i = 0; i < dirs.length; i++) {
                const d = dirs[i];
                if (d.type && isStrangerLabel(cleanLabel(d.label))) {
                    if (typeof showToast === 'function') showToast('请填写具体关系词');
                    return;
                }
            }
            dirs.forEach(function (d) {
                const type = TYPE_MAP[d.type] ? d.type : '';
                const labelClean = cleanLabel(d.label);
                const descClean = cleanDesc(d.desc);
                if (!type) {
                    if (d.edgeId) deleteEdge(group, d.edgeId);
                    return;
                }
                const labelVal = labelClean || getTypeMeta(type).name;
                const unchanged = !!d.edgeId && d.origType === type && cleanLabel(d.origLabel) === labelVal && cleanDesc(d.origDesc) === descClean;
                if (unchanged) return;
                saveManualEdge(group, {
                    id: d.edgeId || '',
                    from: d.from,
                    to: d.to,
                    type: type,
                    label: labelVal,
                    desc: descClean
                });
            });
            closeEditorSheet();
            renderGraph(group);
            refreshSettingsEntry(group);
        });
        if (delBtn) delBtn.addEventListener('click', function () {
            if (!editorState) return;
            const d = editorState.dirs[editorState.active];
            if (!d || !d.edgeId) return;
            const targetId = d.edgeId;
            showDeleteConfirm(mask, function () {
                deleteEdge(group, targetId);
                closeEditorSheet();
                renderGraph(group);
                refreshSettingsEntry(group);
            });
        });
        syncActiveDir();
    }

    function saveManualEdge(group, data) {
        if (!group) return null;
        const rg = ensureGraph(group);
        const nodes = new Set(getNodeList(group).map(function (n) { return n.id; }));
        if (!data || !nodes.has(data.from) || !nodes.has(data.to) || data.from === data.to) return null;
        const type = TYPE_MAP[data.type] ? data.type : 'normal';
        let label = cleanLabel(data.label);
        if (!label) label = getTypeMeta(type).name;
        const desc = cleanDesc(data.desc);
        let existing = data.id ? rg.edges.find(function (e) { return e && e.id === data.id; }) : null;
        if (existing) {
            existing.from = data.from;
            existing.to = data.to;
            existing.type = type;
            existing.label = label;
            existing.desc = desc;
            existing.source = 'manual';
            existing.updatedAt = Date.now();
            delete existing.mutual;
        } else {
            existing = {
                id: 'rel_manual_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                from: data.from,
                to: data.to,
                type: type,
                label: label,
                desc: desc,
                source: 'manual',
                updatedAt: Date.now()
            };
            rg.edges.push(existing);
        }
        // 只清理同一方向的重复线；反方向的关系独立保留
        const selfId = existing.id;
        const sameFrom = existing.from;
        const sameTo = existing.to;
        rg.edges = rg.edges.filter(function (e) {
            if (!e || e.id === selfId) return true;
            return !(e.from === sameFrom && e.to === sameTo);
        });
        saveGraph(group);
        return existing;
    }

    function deleteEdge(group, edgeId) {
        const rg = ensureGraph(group);
        const before = rg.edges.length;
        rg.edges = rg.edges.filter(function (e) { return !(e && e.id === edgeId); });
        if (rg.edges.length !== before) {
            saveGraph(group);
            refreshGraphIfOpen(group, true);
            return true;
        }
        return false;
    }

    function showDeleteConfirm(parent, onOk) {
        const old = parent.querySelector('.grg-confirm-mask');
        if (old) old.remove();
        const mask = document.createElement('div');
        mask.className = 'grg-confirm-mask';
        mask.innerHTML = '<div class="grg-confirm-card"><div class="grg-confirm-title">删除关系？</div>'
            + '<div class="grg-confirm-btns"><button type="button" data-act="cancel">取消</button><button type="button" class="danger" data-act="ok">删除</button></div></div>';
        parent.appendChild(mask);
        mask.addEventListener('click', function (ev) {
            const b = ev.target.closest && ev.target.closest('button[data-act]');
            if (!b) return;
            ev.stopPropagation();
            if (b.dataset.act === 'ok') {
                mask.remove();
                onOk();
            } else {
                mask.remove();
            }
        });
    }

    // ---------- 事件绑定 ----------

    document.addEventListener('click', function (ev) {
        if (!ev.target || !ev.target.closest) return;
        const entry = ev.target.closest('#group-relation-graph-entry');
        if (entry) {
            ev.preventDefault();
            const gid = (typeof currentChatId !== 'undefined') ? currentChatId : '';
            const group = getGroupById(gid) || currentGroup();
            if (group) openGraphPage(group.id);
        }
    });

    window.GroupRelationGraph = {
        TYPE_LIST: TYPE_LIST,
        USER_ID: USER_ID,
        ensureGraph: ensureGraph,
        hasGraphRelations: hasGraphRelations,
        getMemberRelationLines: getMemberRelationLines,
        buildRelationUpdatePrompt: buildRelationUpdatePrompt,
        collectChatForRelationUpdate: collectChatForRelationUpdate,
        parseRelationUpdateResponse: parseRelationUpdateResponse,
        applyRelationUpdate: applyRelationUpdate,
        autoUpdateGroupRelations: autoUpdateGroupRelations,
        onGroupReplyTriggered: onGroupReplyTriggered,
        openGroupRelationGraph: openGraphPage,
        closeGroupRelationGraph: closeGraphPage,
        refreshSettingsEntry: refreshSettingsEntry,
        saveManualEdge: saveManualEdge,
        deleteEdge: deleteEdge,
        _test: {
            defaultPositions: defaultPositions,
            renderGraph: renderGraph,
            openEditorSheet: openEditorSheet,
            buildFocusLayout: buildFocusLayout
        }
    };
    window.noteGroupReplyTriggerClick = onGroupReplyTriggered;
})();
