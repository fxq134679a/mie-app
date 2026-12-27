/* 被拉黑后的「门外动作」判定
 * ------------------------------------------------------------------
 * 用户把角色拉黑后，角色那边有两件事要做：
 *   1) 触发回复时，除了说几句被拒收的话，还要在同一轮里决定：
 *      用大号发验证消息 / 开小号来加 / 什么都不做
 *   2) 没有触发回复时，按现实时间算：拉黑满 30 分钟后，用户下次进到聊天列表
 *      就立刻判定一次（不是挂后台计时）
 *
 * 判定走一次独立的模型调用，读取的是角色人设、世界书、记忆/总结、最近对话和关系状态，
 * 所以「敲不敲门、怎么敲」由角色自己决定，而不是按概率发。
 * 每个拉黑周期只判定一次：判定为 none 也记下来，不再反复骚扰。
 */
(function () {
    const INFLIGHT = new Set();
    const MIN_GAP_MS = 30 * 60 * 1000;      // 拉黑满 30 分钟才考虑敲门
    const RETRY_AFTER_MS = 60 * 1000;       // 同一次进入页面，最多每分钟尝试一次
    const RECONSIDER_MS = 4 * 60 * 60 * 1000; // 判定「什么都不做」后，过几小时可能又后悔想敲门
    const RECONSIDER_JITTER_MS = 60 * 60 * 1000;

    function nextReconsiderAt() {
        return Date.now() + RECONSIDER_MS + Math.floor(Math.random() * RECONSIDER_JITTER_MS);
    }

    function apiCfg() {
        const a = db.apiSettings || {};
        if (!a.url || !a.key || !a.model) return null;
        return a;
    }

    function elapsedText(ms) {
        const m = Math.max(1, Math.round(ms / 60000));
        if (m >= 1440) return `${Math.floor(m / 1440)} 天`;
        if (m >= 60) return `${Math.floor(m / 60)} 个多小时`;
        return `${m} 分钟`;
    }

    function transcript(chat, n) {
        const list = (chat.history || []).filter(m => m && (m.role === 'user' || m.role === 'assistant')).slice(-(n || 24));
        const name = chat.realName || chat.name || '你';
        return list.map(m => {
            const raw = typeof m.content === 'string' ? m.content : '';
            const wrapped = raw.match(/^\[([^：]{1,20})的消息[：:]([\s\S]*)\]$/);
            const body = wrapped ? wrapped[2] : raw;
            return `${m.role === 'user' ? (chat.myName || '对方') : name}：${body}`;
        }).join('\n');
    }

    function buildDecisionPrompt(chat) {
        const wb = (typeof wbRunForChat === 'function')
            ? wbRunForChat(chat, 'private', (chat.history || []).slice(-20), (chat.history || []).length)
            : null;
        let sys = (typeof generatePrivateSystemPrompt === 'function') ? generatePrivateSystemPrompt(chat, wb) : '';
        const since = Number(chat.blockedAt) || Date.now();
        const who = chat.myName || '她';
        const altShape = '"alt":{"purposeKey":"probe|reconcile|care|fresh|spark|verify|tease|broker|stranger","purpose":"这个小号加她的真实目的（一句话）","approach":"后续怎么慢慢靠近她（一句话）"}';
        sys += `\n\n[system: 现在是「被拉黑后的门外动作」判定环节，这段不要写进聊天记录。
${who} 已经把你拉黑了，已经过去 ${elapsedText(Date.now() - since)}。你发的消息她一句都收不到。
按你的人设、你们的关系、最近发生的事、你现在的处境，决定你此刻做什么，三选一：
- "big"：不换身份，就用这个号，在好友申请的验证消息里敲她一下。note 写你真正想对她说的话（1~2 句，像验证消息，不写旁白，不超过 40 字）。
- "alt"：换一个完全独立的新身份去加她。注意：不是让你从本尊人设/世界观里挑身份，也不是用你们的共同经历当线索；小号要是和本尊毫无关系的另一个人（性别、年龄、职业、国籍城市都可以和本尊不同，可以是男是女、年纪大或小、任何职业、任何国家）。这里只写你加她的【真实目的】purposeKey / purpose / approach；名字、身份、验证消息、第一句话由后续环节另外生成。后续资料绝对不能出现本尊的姓名、城市、学校、职业、爱好、圈子、宠物、和${who}的共同经历，也不能用「只有你们才懂」的话。
- "none"：什么都不做。你选择等着她自己把你放出来。
判断要像这个人：嘴硬的人可能只发一条干巴巴的验证；别扭的人可能换个独立身份试探；真的伤到的人可能什么都不做。
可选 purposeKey：probe（试探她还在不在乎）、reconcile（想缓和但拉不下脸）、care（担心她想确认她没事）、fresh（想重新认识）、spark（想重新靠近）、verify（侧面求证）、tease（好奇/想逗逗她）、broker（托不知情的人来看看）、stranger（偶然想认识）。
只输出 JSON，不要解释：{"action":"big|alt|none","note":"...",${altShape}}`;
        return sys;
    }

    async function callModel(sys, user) {
        const api = apiCfg();
        if (!api) throw new Error('请先在 api 应用里完成设置！');
        const endpoint = (typeof buildApiEndpoint === 'function')
            ? buildApiEndpoint(api.url, api.provider, api.model, api.key, false)
            : String(api.url).replace(/\/$/, '') + '/chat/completions';
        const isGemini = api.provider === 'gemini';
        const headers = isGemini
            ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.key };
        const body = isGemini
            ? { contents: [{ role: 'user', parts: [{ text: sys + '\n\n' + user }] }], generationConfig: { temperature: 0.9 } }
            : { model: api.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature: 0.9, stream: false };
        const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
        if (!res.ok) throw new Error('API ' + res.status);
        const json = await res.json();
        const text = isGemini
            ? (((json.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || '').join('') || ''
            : (((json.choices || [])[0] || {}).message || {}).content || '';
        return String(text);
    }

    function parseDecision(text) {
        const raw = String(text || '').replace(/```json|```/g, '').trim();
        const m = raw.match(/\{[\s\S]*\}/);
        if (!m) return null;
        try { return JSON.parse(m[0]); } catch (e) { return null; }
    }

    function hasPending(chatId) {
        return !!(window.MieAlts && window.MieAlts.pendingOf && window.MieAlts.pendingOf(chatId).length);
    }

    /* 落库：大号验证消息 / 小号申请 */
    function deliverBig(chat, note) {
        const A = window.MieAlts;
        if (!A) return false;
        const now = Date.now();
        A.requests().push({
            id: 'altr_big_' + now + '_' + Math.floor(Math.random() * 1000),
            ownerId: chat.id,
            ownerName: A.displayNameOf(chat),
            name: A.displayNameOf(chat),
            avatar: chat.avatar || '',
            reason: 'blocked',
            intro: String(note || '').trim() || '加我一下，就一句话。',
            via: '通过搜索添加',
            status: 'pending',
            isBigAccount: true,
            createdAt: now
        });
        return true;
    }

    function deliverAlt(chat, alt) {
        const A = window.MieAlts;
        if (!A) return false;
        const purposeKey = alt && alt.purposeKey && A.ALT_PURPOSES && A.ALT_PURPOSES[alt.purposeKey] ? alt.purposeKey : 'probe';
        const pre = {
            precomputed: {
                purposeKey,
                purposeHint: alt && alt.purpose ? String(alt.purpose).trim().slice(0, 160) : '',
                approachHint: alt && alt.approach ? String(alt.approach).trim().slice(0, 200) : ''
            }
        };
        /* 和「角色自己开小号来加你」一样延迟送达：不在回复那一刻立刻冒出来 */
        if (typeof A.scheduleAltPlan === 'function') {
            return !!A.scheduleAltPlan(chat, 'blocked', pre);
        }
        const req = A.createAltRequest(chat.id, {
            reason: 'blocked',
            purposeKey,
            purpose: pre.precomputed.purposeHint,
            approach: pre.precomputed.approachHint
        });
        return !!req;
    }

    /* 真正做一次判定。force=true 用于「触发回复」那一轮 */
    async function decide(chat, opts) {
        opts = opts || {};
        if (!chat || !chat.blockedByMe) return null;
        if (INFLIGHT.has(chat.id)) return null;
        /* 这个周期已经判定过：大号/小号已敲过就彻底结束；
           判定为「什么都不做」的，过了几小时可以再后悔一次 */
        let reconsidered = false;
        if (chat.blockOutreachDone) {
            const nextAt = Number(chat.blockOutreachNextAt) || 0;
            if (!nextAt || Date.now() < nextAt) return null;
            chat.blockOutreachDone = false;
            reconsidered = true;
        }
        if (hasPending(chat.id)) { chat.blockOutreachDone = true; chat.blockOutreachNextAt = 0; return null; }
        if (!apiCfg()) return null;
        if (!opts.force && !reconsidered) {
            const since = Number(chat.blockedAt) || 0;
            if (!since || Date.now() - since < MIN_GAP_MS) return null;
            if (chat.blockOutreachAt && Date.now() - chat.blockOutreachAt < RETRY_AFTER_MS) return null;
        }

        INFLIGHT.add(chat.id);
        chat.blockOutreachAt = Date.now();
        try {
            const sys = buildDecisionPrompt(chat);
            const user = `[最近对话]\n${transcript(chat, 24)}\n\n[判定] 只输出 JSON。`;
            const text = await callModel(sys, user);
            const d = parseDecision(text);
            if (!d || !d.action) throw new Error('判定结果无法解析');
            const action = d.action === 'big' || d.action === 'alt' ? d.action : 'none';
            let delivered = false;
            if (action === 'big') delivered = deliverBig(chat, d.note);
            else if (action === 'alt') delivered = deliverAlt(chat, d.alt);
            chat.blockOutreachDone = true;
            chat.blockOutreachAction = delivered ? action : 'none';
            /* 敲过就到此为止；「什么都不做」的，几小时后再给一次后悔的机会 */
            chat.blockOutreachNextAt = delivered ? 0 : nextReconsiderAt();
            if (typeof saveData === 'function') { try { await saveData(); } catch (e) { } }
            if (delivered) {
                if (typeof showToast === 'function') showToast('有人想加你');
                if (window.MieAltsCenter) { try { window.MieAltsCenter.refreshBadge(); } catch (e) { } }
            }
            console.log('[BlockOutreach]', chat.name, action, delivered, String(d.note || (d.alt && d.alt.intro) || '').slice(0, 40));
            return { action, delivered };
        } catch (e) {
            console.warn('[BlockOutreach] 判定失败', e && e.message);
            return null;   // 失败不标记 done，下次进来还能重试
        } finally {
            INFLIGHT.delete(chat.id);
        }
    }

    /* 触发回复那一轮：同步决定要不要敲门（不 await，避免拖慢聊天） */
    function onTriggerBlocked(chat) {
        if (!chat || !chat.blockedByMe) return;
        setTimeout(() => { decide(chat, { force: true }); }, 600);
    }

    /* 进页面时按现实时间补判：拉黑满 30 分钟且这个周期还没判定过 */
    function maybeDue(chat) {
        if (!chat || !chat.blockedByMe) return;
        if (chat.blockOutreachDone) {
            const nextAt = Number(chat.blockOutreachNextAt) || 0;
            if (!nextAt || Date.now() < nextAt) return;   // 还没到「后悔」的时间
        }
        const since = Number(chat.blockedAt) || 0;
        if (!since || Date.now() - since < MIN_GAP_MS) return;
        if (hasPending(chat.id)) { chat.blockOutreachDone = true; chat.blockOutreachNextAt = 0; return; }
        decide(chat, { force: false });
    }

    /* ===== 被 TA 拉黑后的「求原谅判定」 =====
       按 AI 键不是让 TA 回消息，而是把你这段时间说的话送到 TA 面前，
       由 TA 自己决定：心软放人，还是看完继续关着。 */
    function buildPleadPrompt(chat) {
        const wb = (typeof wbRunForChat === 'function')
            ? wbRunForChat(chat, 'private', (chat.history || []).slice(-20), (chat.history || []).length)
            : null;
        let sys = (typeof generatePrivateSystemPrompt === 'function') ? generatePrivateSystemPrompt(chat, wb) : '';
        sys += `\n\n[system: 现在是「被拉黑后的求原谅判定」，这段不进聊天记录，也不要说破规则。
你把 TA 拉黑了${chat.blockedByCharReason ? `，原因是「${chat.blockedByCharReason}」` : ''}。现在 TA 想让你把她放出来。
结合你的人设、你有多生气、她这段时间说了什么（说了多少、什么态度、有没有说到点上）、时间过去多久，决定：
- 放人："forgive": true，并给一句你放她出来时说的话（"line"，1 句，像在门口说的，不超过 30 字）。
- 继续关着："forgive": false，"line" 写你隔着门/屏幕丢给她的那一句（可以冷、可以刺、可以只留半句，不超过 30 字）。
判断要像这个人：真被伤到的不可能一两句话就软化；嘴硬心软的会先刺一句再放人；无所谓的人可能连话都懒得说（line 可以很短）。
只输出 JSON，不要解释：{"forgive":true|false,"line":"..."}]`;
        return sys;
    }

    async function plead(chat) {
        if (!chat || !chat.blockedByChar) return null;
        if (!apiCfg()) return null;
        const since = Number(chat.blockedByCharAt) || 0;
        const after = (chat.history || []).filter(m => (Number(m.timestamp) || 0) >= since && m.role === 'user');
        const said = after.map(m => {
            const raw = typeof m.content === 'string' ? m.content : '';
            const w = raw.match(/^\[([^：]{1,20})的消息[：:]([\s\S]*)\]$/);
            return `- ${w ? w[2] : raw}`;
        }).join('\n') || '（她还没说话）';
        const user = `[拉黑已经] ${elapsedText(Date.now() - since)}
[她拉黑你之后说的话，共 ${after.length} 条]
${said}

只输出 JSON。`;
        try {
            const text = await callModel(buildPleadPrompt(chat), user);
            const d = parseDecision(text);
            if (!d || typeof d.forgive !== 'boolean') return null;
            return { forgive: !!d.forgive, line: String(d.line || '').trim().slice(0, 60) };
        } catch (e) {
            console.warn('[BlockPlead] 判定失败', e && e.message);
            return null;
        }
    }

    /* ===== 线下面谈判定（此时此刻）：当面聊成什么样，TA 才肯把拉黑解掉 ===== */
    function buildOfflinePrompt(char, scene) {
        const wb = (typeof wbRunForChat === 'function') ? wbRunForChat(char, 'private', [], 0, { static: true, channel: 'offline' }) : null;
        let sys = (typeof generatePrivateSystemPrompt === 'function') ? generatePrivateSystemPrompt(char, wb) : '';
        sys += `\n\n[system: 现在是「线下面谈后的判定」，这段不进剧情，也不要说破规则。
你之前把 TA 拉黑了${char.blockedByCharReason ? `，原因是「${char.blockedByCharReason}」` : ''}，现在你们在线下当面。
刚刚这段当面相处、当面说的话，才是你判断的依据：
- 她有没有正面认错、有没有说清你为什么生气的那件事；
- 她是敷衍地绕开，还是真的把话听进去了；
- 当面她的态度、举动，有没有让你心里那口气松一点。
决定：
- 松口放人："forgive": true，"line" 写你当面说的那一句（1 句，不超过 30 字，像当口说出来的，不要解释内心）。
- 还不想放："forgive": false，"line" 写你当面丢给她的那一句（可以冷、可以避、可以只顾自己的事，不超过 30 字）。
不要因为见了一面就自动和好：真被伤到的，当面也不会马上松；嘴硬心软的会先别开脸再放人。
只输出 JSON，不要解释：{"forgive":true|false,"line":"..."}]`;
        return sys;
    }

    async function pleadOffline(char, scene) {
        if (!char || !char.blockedByChar || !apiCfg()) return null;
        const since = Number(char.blockedByCharAt) || 0;
        const paras = ((scene && scene.paras) || []).filter(p => (Number(p.ts) || 0) >= since).slice(-14);
        if (!paras.length) return null;
        const body = paras.map(p => `${p.role === 'user' ? '〔她〕' : `〔${char.name || 'TA'}〕`}${String(p.text || '').replace(/\n+/g, ' ').slice(0, 160)}`).join('\n');
        const user = `[拉黑已经] ${elapsedText(Date.now() - since)}
[当面这段]
${body}

只输出 JSON。`;
        try {
            const d = parseDecision(await callModel(buildOfflinePrompt(char, scene), user));
            if (!d || typeof d.forgive !== 'boolean') return null;
            return { forgive: !!d.forgive, line: String(d.line || '').trim().slice(0, 60) };
        } catch (e) {
            console.warn('[BlockOffline] 判定失败', e && e.message);
            return null;
        }
    }

    /* ===== 不管页面挂在哪个界面，都要能「一到点就动」 =====
       这套东西不靠后台常驻：每次回到前台 / 重新获得焦点 / 从缓存里恢复 / 页面开着超过一分钟，
       就扫一遍所有被我拉黑的角色，谁的 30 分钟（或后悔时间）到了、又还没判定过，就当场判一次。 */
    let sweeping = false;
    function sweepAll(why) {
        if (sweeping) return;
        if (!db || !Array.isArray(db.characters)) return;
        sweeping = true;
        try {
            (db.characters || []).forEach(c => {
                if (!c || !c.blockedByMe) return;
                try { maybeDue(c); } catch (e) { /* 单个失败不影响其他 */ }
            });
        } finally { sweeping = false; }
    }

    function initWatchers() {
        if (window.__mieBlockOutreachWatched) return;
        window.__mieBlockOutreachWatched = true;

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) sweepAll('visible');
        });
        window.addEventListener('focus', () => sweepAll('focus'));
        window.addEventListener('pageshow', () => sweepAll('pageshow'));
        window.addEventListener('online', () => sweepAll('online'));
        /* 页面一直开着：每分钟对一次表，到点就触发（只是时间比较，不额外请求） */
        setInterval(() => { if (!document.hidden) sweepAll('tick'); }, 60 * 1000);

        if (document.readyState === 'complete') setTimeout(() => sweepAll('boot'), 1200);
        else window.addEventListener('load', () => setTimeout(() => sweepAll('boot'), 1200));
    }

    initWatchers();

    window.MieBlockOutreach = { decide, onTriggerBlocked, maybeDue, sweepAll, plead, pleadOffline, MIN_GAP_MS };
})();