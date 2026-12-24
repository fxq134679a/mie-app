/* 小号与分身系统
 * 小号 = 挂在 db.characters 里的特殊角色（带 altOf 字段），聊天/拉黑/列表全部复用现有链路。
 * altSide: 'mine'  = 我用假身份去找 TA（列表显示本尊名字 + 「分身」标记，对面不知道我是谁）
 *          'theirs' = TA 开小号来接近我（列表显示假名，我要猜 TA 是谁）
 *
 * 申请层（本次新增）：TA 开小号来加我时，先落一条 db.altRequests 申请，
 * 我在「陌生人与小号」里接受后才变成真聊天；忽略/删除会影响名额。
 */
(function () {
    const FAKE_NAMES = ['晚风', '阿澈', '小满', '南屿', '拾一', '茶茶', '青山', '白鹭', '旧巷', '栀栀', '苏苏', '临川'];
    const MALE_NAMES = ['阿澈', '南屿', '临川', '江野', '陈默', '许然', '阿泽', '林深', '周予', '陆川', '顾北', '程野'];
    const FEMALE_NAMES = ['晚风', '小满', '栀栀', '茶茶', '苏苏', '阿梨', '鹿鹿', '晚晚', '乔乔', '朝朝', '青禾', '南枝'];
    const TELLS = [
        '打字几乎不带标点，句子全靠空格隔开',
        '一句话拆成三四条短句连着发，不爱写长句',
        '总在深夜出现，白天基本不回消息',
        '爱用「嗯…」开头，遇到为难的事更明显',
        '从来不聊自己的工作，一问就换话题',
        '对某个城市熟得过分，嘴上却说只是路过',
        '偶尔会把你说过的话原样复述出来，像记了很久',
        '常把「我这种人」挂在嘴边，说完就停住',
        '发消息前习惯先「在吗」，很少直接说事',
        '一聊到拍照、合影就明显躲',
        '用词偶尔太书面，像临时换了副嗓子',
        '被问到认识谁的时候，回答得又快又笼统'
    ];
    const HINTS = ['自称是同城的大学生', '说自己刚搬来没多久', '说是朋友的朋友介绍来的', '自称在附近上班', '说刷到过你的动态', '说是TA以前的同学', '说是TA朋友让加你的'];
    const INTROS = ['你好呀，好像在哪见过你', '在附近看到的，想认识一下', '朋友说你挺有意思的', '打扰一下，可以交个朋友吗'];
    const HOSTILE_WORDS = ['敌对', '仇人', '前任', '决裂', '讨厌', '翻脸', '冷淡', '恶劣'];
    const FIGHT_WORDS = ['滚', '别烦我', '不想理你', '分手', '别再找我', '闭嘴', '受够了', '恶心'];

    const DEFAULT_CONFIG = {
        enabled: true,
        maxAttempts: 3,
        selfRevealDays: 7,
        requestExpireDays: 7,
        ghostedFloorHours: 8,
        curiosityP: 0.02,
        sources: {
            blocked: true, released: true, hostile: true, fight: true,
            ghosted: true, longGap: true, anniversary: true,
            lateNight: true, rumor: true, curious: true,
            contentJudge: true, circleIntro: true, stranger: true
        }
    };

    /* ===== 配置 ===== */
    function config() {
        if (!db.altConfig || typeof db.altConfig !== 'object') db.altConfig = {};
        const c = db.altConfig;
        const out = Object.assign({}, DEFAULT_CONFIG, c);
        out.sources = Object.assign({}, DEFAULT_CONFIG.sources, c.sources || {});
        return out;
    }
    function patchConfig(patch) {
        if (!db.altConfig || typeof db.altConfig !== 'object') db.altConfig = {};
        Object.assign(db.altConfig, patch);
        if (patch && patch.sources) {
            db.altConfig.sources = Object.assign({}, config().sources, patch.sources);
        }
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return config();
    }

    /* ===== 基础 ===== */
    function ownerOf(alt) {
        if (!alt || !alt.altOf) return null;
        return (db.characters || []).find(c => c.id === alt.altOf) || null;
    }
    function isAltChar(c) { return !!(c && c.altOf); }
    function realChars() { return (db.characters || []).filter(c => !c.altOf); }
    function altCharsOf(ownerId) { return (db.characters || []).filter(c => c.altOf === ownerId); }
    function displayNameOf(c) { return (c && (c.remarkName || c.name)) || '未命名'; }

    function inferGender(owner) {
        if (!owner) return '男';
        const explicit = String(owner.gender || owner.sex || '').trim();
        if (/女|female|^f$/i.test(explicit)) return '女';
        if (/男|male|^m$/i.test(explicit)) return '男';
        const text = [owner.name, owner.realName, owner.persona, owner.status, owner.relationship].filter(Boolean).join(' ');
        const femaleWords = (text.match(/女生|女性|女孩|少女|姐姐|妹妹|妈妈|女友|老婆|女儿|闺蜜|她/g) || []).length;
        const maleWords = (text.match(/男生|男性|男孩|少年|哥哥|弟弟|爸爸|男友|老公|儿子|兄弟|他/g) || []).length;
        if (femaleWords > maleWords) return '女';
        if (maleWords > femaleWords) return '男';
        /* 人设没有明确性别线索时用稳定哈希二选一，避免每次生成都不一样 */
        let hash = 0;
        const key = String(owner.id || '') + String(owner.name || owner.realName || '');
        for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
        return hash % 2 === 0 ? '女' : '男';
    }
    function normalizeGender(v, owner) {
        const s = String(v == null ? '' : v).trim();
        if (/女|female|^f$/i.test(s)) return '女';
        if (/男|male|^m$/i.test(s)) return '男';
        return inferGender(owner);
    }
    function blankStatusPanel() {
        return {
            enabled: false, promptSuffix: '', regexPattern: '', replacePattern: '',
            historyLimit: 3, currentStatusRaw: '', currentStatusHtml: '', history: [], randomEnabled: false
        };
    }
    function xmlEsc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function makeAltAvatar(name, gender) {
        const isFemale = gender === '女';
        const bg = isFemale ? '#F6DDE7' : '#DDE8FA';
        const fg = isFemale ? '#B45B82' : '#4D72B8';
        const ch = String(name || '?').trim().charAt(0) || '?';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="30" fill="${bg}"/><text x="64" y="83" font-size="64" font-weight="600" text-anchor="middle" fill="${fg}" font-family="PingFang SC,Microsoft YaHei,sans-serif">${xmlEsc(ch)}</text></svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    function cleanAltName(raw, owner) {
        let n = String(raw == null ? '' : raw).trim();
        n = n.replace(/^(网名|昵称|名字|name)\s*[:：]\s*/i, '');
        n = n.replace(/^[“”"'「」《》【】\[\]]+|[“”"'「」《》【】\[\]]+$/g, '').trim();
        n = n.replace(/\s+/g, '');
        if (!n) return '';
        if (n.length > 6) n = n.slice(0, 6);
        const real = [owner && owner.name, owner && owner.realName, owner && owner.remarkName].filter(Boolean).map(x => String(x).trim());
        if (real.includes(n)) return '';
        /* 别和通讯录里已有的人（含其他小号）撞名 */
        const taken = (db.characters || []).some(c => c && c.id !== (owner && owner.id) && String(c.name || '').trim() === n);
        if (taken) return '';
        return n;
    }
    function pickFakeName(owner, gender) {
        if (!owner) {
            const used0 = new Set((db.characters || []).filter(c => c.altSide === 'theirs').map(c => c.name));
            const free0 = FAKE_NAMES.filter(n => !used0.has(n));
            const pool0 = free0.length ? free0 : FAKE_NAMES;
            return pool0[Math.floor(Math.random() * pool0.length)];
        }
        const g = normalizeGender(gender, owner);
        const used = new Set((db.characters || []).filter(c => c.altSide === 'theirs').map(c => c.name));
        const base = g === '女' ? FEMALE_NAMES : MALE_NAMES;
        const free = base.filter(n => !used.has(n));
        if (free.length) {
            let hash = 0;
            const key = String(owner.id || '') + String(owner.name || owner.realName || '') + String(g);
            for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
            return free[hash % free.length];
        }
        return base[Math.floor(Math.random() * base.length)] + String(used.size + 1);
    }
    function parseJsonObject(text) {
        const raw = String(text || '').replace(/```json|```/g, '').trim();
        const m = raw.match(/\{[\s\S]*\}/);
        if (!m) return null;
        try { return JSON.parse(m[0]); } catch (e) { return null; }
    }
    function fallbackProfile(owner, reason) {
        const gender = inferGender(owner);
        const name = pickFakeName(owner, gender);
        return {
            gender, name,
            hint: gender === '女' ? pickOne(['说自己刚搬来没多久', '说是在附近上班的女生', '说是朋友的朋友介绍来的'])
                : pickOne(['自称是同城的大学生', '说自己刚搬来没多久', '说是朋友的朋友介绍来的']),
            intro: pickOne(INTROS),
            avatar: makeAltAvatar(name, gender)
        };
    }
    async function generateAltProfile(owner, reason) {
        if (!owner) return null;
        const fallback = fallbackProfile(owner, reason);
        if (!apiCfg()) return fallback;
        try {
            const who = owner.myName || '她';
            const ownerName = displayNameOf(owner);
            const recent = (owner.history || []).slice(-12).map(m => {
                const raw = typeof m.content === 'string' ? m.content : '';
                const mm = raw.match(/^\[([^：]{1,20})的消息[：:]([\s\S]*)\]$/);
                return (m.role === 'user' ? who : ownerName) + '：' + (mm ? mm[2] : raw);
            }).join('\n');
            /* 世界观（世界书）也要给到：小号的网名、对外身份要从人设和那个世界里的设定里长出来 */
            let wbText = '';
            try {
                if (typeof wbRunForChat === 'function') {
                    const wb = wbRunForChat(owner, 'private', (owner.history || []).slice(-12), (owner.history || []).length);
                    if (typeof wbBlocksText === 'function') wbText = wbBlocksText(wb) || '';
                    if (!wbText && wb) wbText = [wb.jailbreak, wb.high, wb.medium, wb.low].filter(Boolean).join('\n\n');
                }
            } catch (e) { wbText = ''; }
            if (wbText.length > 4000) wbText = wbText.slice(0, 4000) + '\n……';
            const sys = `你现在不是在聊天，而是在替「${ownerName}」想一个用来加${who}的陌生身份。
【本尊人设】${owner.persona || '未填写'}
【本尊与${who}的关系】${owner.relationship || '未说明'}
【想加${who}的动机】${reasonLabel(reason || 'curious')}
【世界观设定（世界书）】
${wbText || '（这个世界暂无额外设定）'}
【最近聊天】
${recent || '（还没有聊天记录）'}
请完全按本尊的人设、以及上面的世界观设定来推断：以TA的性格、说话方式、处境、所在的世界和目的，TA如果要瞒着${who}去接近她，会以什么身份出现——可以是 TA 自己换个小号/用化名，也可以是 TA 装作另外一个人（比如 TA 的朋友、同事、同学、家人、邻居、圈里认识的人，或者一个和${who}有交集的陌生人），由 TA 自己决定，哪种最像 TA 会做的就选哪种。
要求：
1. 性别可以是男，也可以是女，必须符合本尊人设、选定的身份和这个动机；不要默认照搬本尊性别，也不要随机，若男扮女/女扮男要能从人设找到理由。
2. 昵称要由 TA 自己按人设、身份和世界设定现取：2~5 个字，像那个世界里真人会取的名字或网名，可以带世界书里的地名、组织、圈层、身份、称呼、意象或时代感，别用烂大街的通用网名；不要用本尊的真名、小名、别名，也不要叫“小号”“测试”，也不要和${who}通讯录里已有的人重名。
3. 对外身份和验证消息要自然，符合那个世界的设定；不管是小号还是装作别人，都不能让人看出来背后是${ownerName}本人，装别人的话这个人的身份要站得住脚。
只输出 JSON，不要解释：{"gender":"男|女","name":"2~5字昵称","identity":"一句话对外身份","intro":"好友验证消息，不超过30字"}`;
            const text = await callModel(sys, '按人设设计这个身份的资料，只输出 JSON。');
            const d = parseJsonObject(text);
            if (!d) return fallback;
            const gender = normalizeGender(d.gender, owner);
            const name = cleanAltName(d.name, owner) || pickFakeName(owner, gender);
            const hint = String(d.identity || d.hint || '').trim().slice(0, 60) || fallback.hint;
            const intro = String(d.intro || '').trim().slice(0, 60) || fallback.intro;
            return { gender, name, hint, intro, avatar: makeAltAvatar(name, gender) };
        } catch (e) {
            return fallback;
        }
    }
    function pickOne(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

    /* ===== 申请 ===== */
    function requests() {
        if (!Array.isArray(db.altRequests)) db.altRequests = [];
        /* 清理旧版本在启动/渲染列表时批量塞进来的自动申请（未带 fromChat、也非手动/聊天判定） */
        const before = db.altRequests.length;
        if (before) {
            const kept = db.altRequests.filter(r => !(r && r.status === 'pending' && !r.fromChat && r.reason !== 'manual' && r.reason !== 'contentJudge'));
            if (kept.length !== before) {
                db.altRequests = kept;
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
            }
        }
        return db.altRequests;
    }
    function isExpired(r) {
        const c = config();
        const days = Number(c.requestExpireDays) || 7;
        return r.status === 'pending' && r.createdAt && (Date.now() - r.createdAt > days * 86400000);
    }
    function pendingRequests() {
        const list = requests().filter(r => r.status === 'pending');
        let changed = false;
        list.forEach(r => { if (isExpired(r)) { r.status = 'expired'; changed = true; } });
        if (changed && typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return list.filter(r => r.status === 'pending');
    }
    function pendingOf(ownerId) {
        return pendingRequests().filter(r => r.ownerId === ownerId);
    }
    /* 该本尊已占用的名额：已成小号 + 待处理 + 已忽略（忽略也占名额，删掉才还） */
    function usedSlots(ownerId) {
        const chars = altCharsOf(ownerId).filter(c => c.altSide === 'theirs').length;
        const reqs = requests().filter(r => r.ownerId === ownerId && (r.status === 'pending' || r.status === 'ignored')).length;
        return chars + reqs;
    }

    function reasonLabel(reason) {
        return ({
            blocked: '被拉黑后开小号',
            released: '被放出来后开小号',
            hostile: '关系恶劣时开小号',
            fight: '刚吵完架之后',
            ghosted: '被冷落后开小号',
            longGap: '太久没联系了',
            anniversary: '认识满一个阶段',
            lateNight: '深夜情绪上头',
            rumor: '听说了关于你的事',
            curious: '纯好奇开小号',
            contentJudge: '看聊天自己想来加你',
            circleIntro: '角色的同事 / 家人来加',
            stranger: '论坛网友来加',
            manual: '手动创建'
        })[reason] || '来加你';
    }

    function createAltRequest(ownerId, opts) {
        opts = opts || {};
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (!owner) return null;
        const cfg = config();
        const now = Date.now();
        const gender = normalizeGender(opts.gender, owner);
        const name = cleanAltName(opts.name, owner) || pickFakeName(owner, gender);
        const req = {
            id: 'altr_' + now + '_' + Math.floor(Math.random() * 1000),
            ownerId: owner.id,
            ownerName: displayNameOf(owner),
            name,
            gender,
            avatar: opts.avatar || makeAltAvatar(name, gender),
            reason: opts.reason || 'curious',
            personaHint: String(opts.personaHint || '').trim() || pickOne(HINTS),
            tellSign: opts.tellSign || pickOne(TELLS),
            personaAppend: opts.personaAppend || '',
            intro: String(opts.intro || '').trim() || pickOne(INTROS),
            selfRevealDays: Number(opts.selfRevealDays != null ? opts.selfRevealDays : cfg.selfRevealDays) || 0,
            status: 'pending',
            createdAt: now,
            fromChat: !!opts.fromChat
        };
        requests().push(req);
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return req;
    }

    /* 角色自己用小号加人：先按人设生成小号资料（性别 / 昵称 / 对外身份），没有 API 时走人设推断兜底 */
    async function createAltRequestSmart(ownerId, opts) {
        opts = opts || {};
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (!owner) return null;
        let profile = null;
        if (!opts.name || !opts.gender || !opts.personaHint || !opts.intro || !opts.avatar) {
            profile = await generateAltProfile(owner, opts.reason || 'curious');
        }
        const cfg = config();
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        if (opts.fromChat && (pendingOf(ownerId).length || usedSlots(ownerId) >= max)) return null;
        return createAltRequest(ownerId, Object.assign({}, opts, {
            name: cleanAltName(opts.name, owner) || (profile && profile.name) || undefined,
            gender: opts.gender || (profile && profile.gender),
            personaHint: opts.personaHint || (profile && profile.hint),
            intro: opts.intro || (profile && profile.intro),
            avatar: opts.avatar || (profile && profile.avatar)
        }));
    }

    /* 接受申请 → 真正生成一个小号角色，落到聊天列表 */
    function acceptAltRequest(reqId) {
        const req = requests().find(r => r.id === reqId);
        if (!req || req.status !== 'pending') return null;
        const alt = createAltSession(req.ownerId, {
            side: 'theirs',
            fakeName: req.name,
            fakeAvatar: req.avatar,
            gender: req.gender,
            personaAppend: req.personaAppend,
            hint: req.personaHint,
            tell: req.tellSign,
            reason: req.reason
        });
        if (!alt) return null;
        alt.altRequestId = req.id;
        alt.altSelfRevealDays = req.selfRevealDays;
        alt.altCreatedAt = req.createdAt;
        giveAltIntro(alt);
        /* 刚通过就重置冷却，免得立刻又冒一个申请 */
        const _owner = (db.characters || []).find(c => c.id === req.ownerId);
        if (_owner) _owner.altLastTryAt = Date.now();
        req.status = 'accepted';
        req.acceptedAltId = alt.id;
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') renderChatList();
        if (typeof showToast === 'function') showToast(`已通过「${alt.name}」的好友申请`);
        return alt;
    }

    function ignoreAltRequest(reqId) {
        const req = requests().find(r => r.id === reqId);
        if (!req) return false;
        req.status = 'ignored';
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return true;
    }
    function deleteAltRequest(reqId) {
        const i = requests().findIndex(r => r.id === reqId);
        if (i < 0) return false;
        requests().splice(i, 1);
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return true;
    }

    /* ===== 小号档案统计 ===== */
    function stats() {
        const theirs = (db.characters || []).filter(c => c.altOf && c.altSide === 'theirs');
        const unmasked = theirs.filter(c => c.altExposed).length;
        const hidden = theirs.filter(c => !c.altExposed).length + pendingRequests().length;
        const received = requests().length + theirs.filter(c => !c.altRequestId).length;
        return { unmasked, hidden, received };
    }

    /* ===== 创建小号会话 ===== */
    function createAltSession(ownerId, opts = {}) {
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (!owner) return null;
        const side = opts.side === 'theirs' ? 'theirs' : 'mine';
        const now = Date.now();
        const ownerName = owner.remarkName || owner.name || owner.realName || '未命名';
        const gender = normalizeGender(opts.gender, owner);
        const fake = cleanAltName(opts.fakeName, owner) || pickFakeName(owner, gender);
        const alt = {
            id: 'alt_' + now + '_' + Math.floor(Math.random() * 1000),
            altOf: owner.id,
            altSide: side,
            altCreatedAt: now,
            name: side === 'theirs' ? fake : ownerName,
            realName: side === 'theirs' ? fake : (owner.realName || ownerName),
            avatar: opts.fakeAvatar || (side === 'theirs' ? makeAltAvatar(fake, gender) : ''),
            persona: owner.persona || '',
            /* 角色小号默认不带本尊状态，也默认不开启状态栏生成；只有我们手动打开状态栏才会开始生成 */
            status: side === 'theirs' ? '' : (owner.status || ''),
            statusPanel: blankStatusPanel(),
            altGender: side === 'theirs' ? gender : '',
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

    /* 判断这一刻这个角色有没有理由开小号 */
    function pickReason(char) {
        const cfg = config();
        const src = cfg.sources || {};
        const h = char.history || [];
        const now = Date.now();

        if (src.blocked && char.blockedByMe) return 'blocked';

        if (src.released && char.blockReleasedAt && (now - char.blockReleasedAt) < 7 * 86400000) return 'released';

        if (src.hostile) {
            const rel = [char.relationship, char.status, char.persona].filter(Boolean).join(' ');
            if (HOSTILE_WORDS.some(w => rel.indexOf(w) >= 0)) return 'hostile';
        }

        if (src.fight) {
            const tail = h.slice(-16);
            const fought = tail.some(m => {
                const txt = String(m.content || '') + ' ' + String((m.parts && m.parts[0] && m.parts[0].text) || '');
                return FIGHT_WORDS.some(w => txt.indexOf(w) >= 0);
            });
            if (fought) return 'fight';
        }

        let lastTs = 0;
        let lastRole = '';
        for (let i = h.length - 1; i >= 0; i--) {
            if (h[i] && h[i].timestamp) { lastTs = h[i].timestamp; lastRole = h[i].role; break; }
        }

        if (src.ghosted && lastRole === 'user') {
            if (now - lastTs >= (Number(cfg.ghostedFloorHours) || 8) * 3600000) return 'ghosted';
        }

        if (src.longGap && lastTs && (now - lastTs) >= 7 * 86400000) return 'longGap';

        if (src.anniversary) {
            const since = char.firstChatAt || char.createdAt || (h[0] && h[0].timestamp) || 0;
            if (since && (now - since) >= 30 * 86400000) return 'anniversary';
        }

        const hour = new Date().getHours();
        if (src.lateNight && h.length >= 6 && (hour >= 23 || hour < 3) && Math.random() < 0.18) return 'lateNight';

        if (src.rumor && h.length >= 8 && Math.random() < 0.01) return 'rumor';

        /* 纯好奇不是每聊两句就冒一个：要聊过一阵，且人设本身有好奇/多疑/占有欲/试探倾向 */
        const personaText = [char.persona, char.relationship, char.status].filter(Boolean).join(' ');
        const curiousTrait = /好奇|多疑|敏感|占有|控制|不安|试探|秘密|偏执|没安全感|缺爱/.test(personaText);
        if (src.curious && h.length >= 6 && curiousTrait && Math.random() < (Number(cfg.curiosityP) || 0.02)) return 'curious';

        /* 固定条件都没命中时，交给 TA 自己读聊天判断（异步，不阻塞） */
        if (src.contentJudge) scheduleContentJudge(char);
        return null;
    }

    /* ===== 让 TA 自己读聊天，决定要不要换个身份来加你 =====
       不是写死的规则，是一次独立判定：把角色人设、世界书、最近聊天交给模型，
       由 TA 自己决定此刻想不想换个陌生身份去接近你。 */
    const JUDGE_GAP_MS = 6 * 60 * 60 * 1000;
    const JUDGE_INFLIGHT = new Set();

    function apiCfg() {
        const a = db.apiSettings || {};
        if (!a.url || !a.key || !a.model) return null;
        return a;
    }

    async function callModel(sys, user) {
        const api = apiCfg();
        if (!api) throw new Error('未配置 API');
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

    function buildJudgePrompt(chat) {
        const wb = (typeof wbRunForChat === 'function')
            ? wbRunForChat(chat, 'private', (chat.history || []).slice(-20), (chat.history || []).length)
            : null;
        let sys = (typeof generatePrivateSystemPrompt === 'function') ? generatePrivateSystemPrompt(chat, wb) : '';
        const who = chat.myName || '她';
        sys += `\n\n[system: 现在是「要不要换个身份去加她」的自判环节，这段不要写进聊天记录。
上面这些就是你和她最近的聊天，${who} 就是你正在聊的人。
按你的人设、你们的关系、刚聊过的内容，判断你此刻有没有真的动机换个陌生身份去加她 —— 比如想试探她会不会对别人也这样、想听她说真话、想知道她背着你是什么样、想逗她、或者有句话用现在的身份说不出口。
这里说的「换个身份」不只指开小号：也可以是装作另外一个人去加她，比如装作你的朋友、同事、同学、家人、邻居、圈里认识的人，或者一个跟她有交集的陌生人，由你自己按人设决定。
没有真动机就别硬凑，宁可 open=false。
只输出 JSON，不要解释：{"open":true|false,"why":"一句话动机","gender":"男|女","name":"你用的名字或网名，2~5字，别用本名","identity":"一句话对外身份","intro":"好友验证消息，不超过30字"}]`;
        sys += `\n【会这么做的情况】主号联系不上她，或再用主号开口会有代价（被拉黑、刚被放出来、关系敌对/决裂、刚吵完架）；被她冷落、很久没联系，TA 拉不下脸先用主号低头，但想试探她还在不在意；有具体的情绪触发（深夜情绪上头、认识满一个阶段、听说了关于她的事）；人设本身占有欲强、多疑、好奇、爱试探，或有一个不能见光的身份。单纯无聊、想找人聊天、没话找话不算动机，open=false。
【身份必须由你的人设决定】性别可以是男，也可以是女，按TA的人设、选定的身份和这个动机来定，不要默认照搬本尊，也不要随机；昵称要由你自己按人设、身份和上面的世界观设定现取：2~5 个字，像那个世界里真人会取的名字或网名，可以带世界书里的地名、组织、圈层、身份、称呼、意象或时代感，别用通用网名，也不能用本尊真名/小名/别名，也不要叫“小号”“测试”；对外身份和验证消息要自然，要符合世界观设定；不管是小号还是装作别人，都不能让人看出背后是本尊，装成朋友/熟人的话那个人的身份要站得住脚，可以带一点只有你们俩才懂的破绽。`;
        return sys;
    }

    async function judgeByContent(chat) {
        const cfg = config();
        const src = cfg.sources || {};
        if (!cfg.enabled || !src.contentJudge) return false;
        if (!chat || chat.altOf) return false;
        if (JUDGE_INFLIGHT.has(chat.id)) return false;
        if ((chat.history || []).length < 6) return false;
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        if (usedSlots(chat.id) >= max) return false;
        if (pendingOf(chat.id).length) return false;
        if (chat.altJudgeAt && Date.now() - chat.altJudgeAt < JUDGE_GAP_MS) return false;
        if (!apiCfg()) return false;

        JUDGE_INFLIGHT.add(chat.id);
        chat.altJudgeAt = Date.now();
        try {
            const sys = buildJudgePrompt(chat);
            const text = await callModel(sys, '做决定，只输出 JSON。');
            const raw = String(text || '').replace(/```json|```/g, '').trim();
            const m = raw.match(/\{[\s\S]*\}/);
            if (!m) return false;
            let d = null;
            try { d = JSON.parse(m[0]); } catch (e) { return false; }
            if (!d || !d.open) return false;
            const gender = normalizeGender(d.gender, chat);
            const name = cleanAltName(d.name, chat) || pickFakeName(chat, gender);
            const identity = String(d.identity || d.hint || '').trim() || pickOne(HINTS);
            const intro = String(d.intro || '').trim() || pickOne(INTROS);
            const judgeWhy = String(d.why || '').trim();
            /* 判定通过 ≠ 马上冒出来：同样排到几小时后的随机时间点再投递 */
            scheduleAltPlan(chat, 'contentJudge', {
                precomputed: { gender, name, personaHint: identity, intro, avatar: makeAltAvatar(name, gender) },
                judgeWhy
            });
            return true;
        } catch (e) {
            return false;
        } finally {
            JUDGE_INFLIGHT.delete(chat.id);
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        }
    }

    function scheduleContentJudge(chat) {
        try { judgeByContent(chat); } catch (e) { }
    }

    /* 大号的验证消息被接受 = 直接把 TA 从黑名单里放出来 */
    function acceptBigAccountPlea(reqId) {
        const req = requests().find(r => r.id === reqId);
        if (!req || req.status !== 'pending' || !req.isBigAccount) return null;
        const char = (db.characters || []).find(c => c.id === req.ownerId);
        if (!char) return null;
        char.blockedByMe = false;
        delete char.blockedAt;
        char.blockReleasedAt = Date.now();
        char.blockReleasedJustFreed = true;
        req.status = 'accepted';
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') renderChatList();
        return char;
    }

    /* 潜伏到期，TA 自己收场：主动摊牌，算自己承认 */
    function maybeSelfReveal(alt) {
        const days = Number(alt && alt.altSelfRevealDays) || 0;
        if (!days || !alt || alt.altExposed) return false;
        const since = Number(alt.altCreatedAt) || 0;
        if (!since || Date.now() - since < days * 86400000) return false;
        const owner = ownerOf(alt);
        alt.altExposed = true;
        alt.altSelfRevealed = true;
        alt.altExposedAt = Date.now();
        alt.altExposedDays = days;
        alt.altGuessedId = owner ? owner.id : '';
        const who = owner ? displayNameOf(owner) : '我';
        const line = pickOne([
            `……算了，装不下去了。我是${who}。`,
            `行了，我承认，是我，${who}。`,
            `别猜了，是我，${who}。`
        ]);
        if (!Array.isArray(alt.history)) alt.history = [];
        alt.history.push({ role: 'assistant', content: line, timestamp: Date.now() });
        alt.lastMessageTime = Date.now();
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return true;
    }

    /* ===== 延迟投递：让「小号来加你」和「你刚跟谁聊完」脱钩 =====
       原来命中后在回复的同 1 秒内就把好友申请塞进列表，一眼就能看出是谁开的小号。
       现在命中只是排期（挂在角色身上，跨刷新仍在），等一个随机的
       20 分钟 ~ 5 小时之后才真的送达；到点时如果你还在和这个人聊天，再往后压几分钟。 */
    const PLAN_MIN_MS = 20 * 60 * 1000;
    const PLAN_MAX_MS = 5 * 60 * 60 * 1000;
    /* 从「本该送达的那一刻」算起：App 被划掉/几天没开，回来时照样补发；超过 7 天才作废 */
    const PLAN_STALE_MS = 7 * 24 * 60 * 60 * 1000;

    function planDelayMs() {
        /* 偏向慢的一头：多数落在 1.5 ~ 5 小时，少数二十来分钟 */
        const u = Math.random();
        const skew = 0.15 + 0.85 * Math.sqrt(u);
        return Math.round(PLAN_MIN_MS + skew * (PLAN_MAX_MS - PLAN_MIN_MS));
    }

    function scheduleAltPlan(char, reason, extra) {
        if (!char || char.altPlan) return false;
        char.altPlan = Object.assign({
            reason: reason || 'curious',
            madeAt: Date.now(),
            at: Date.now() + planDelayMs()
        }, extra || {});
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return true;
    }

    /* 到点时再看一眼：当时那个理由现在还成立吗（吵完架、被冷落这类会过时） */
    function planReasonStillValid(char, reason, plan) {
        const now = Date.now();
        const h = char.history || [];
        if (reason === 'contentJudge' || reason === 'curious' || reason === 'rumor') return true;
        if (reason === 'blocked') return !!char.blockedByMe;
        if (reason === 'released') return !!(char.blockReleasedAt && now - char.blockReleasedAt < 7 * 86400000);
        if (reason === 'hostile') {
            const rel = [char.relationship, char.status, char.persona].filter(Boolean).join(' ');
            return HOSTILE_WORDS.some(w => rel.indexOf(w) >= 0);
        }
        if (reason === 'fight') {
            const tail = h.slice(-24);
            return tail.some(m => {
                const txt = String(m.content || '') + ' ' + String((m.parts && m.parts[0] && m.parts[0].text) || '');
                return FIGHT_WORDS.some(w => txt.indexOf(w) >= 0);
            });
        }
        let last = null;
        for (let i = h.length - 1; i >= 0; i--) { if (h[i] && h[i].timestamp) { last = h[i]; break; } }
        if (reason === 'ghosted') return !!(last && last.role === 'user' && now - last.timestamp >= (Number(config().ghostedFloorHours) || 8) * 3600000);
        if (reason === 'longGap') return !!(last && now - last.timestamp >= 7 * 86400000);
        if (reason === 'anniversary') {
            const since = char.firstChatAt || char.createdAt || (h[0] && h[0].timestamp) || 0;
            return !!(since && now - since >= 30 * 86400000);
        }
        if (reason === 'lateNight') {
            /* 按「当初起意」的时刻算，隔夜补发也依然成立 */
            const ts = (plan && Number(plan.madeAt)) || now;
            const hour = new Date(ts).getHours();
            return hour >= 20 || hour < 4;
        }
        return true;
    }

    function deliverPlan(char) {
        const plan = char && char.altPlan;
        if (!plan) return false;
        char.altPlan = null;
        const cfg = config();
        if (!cfg.enabled) return false;
        const src = cfg.sources || {};
        if (!plan.precomputed && src[plan.reason] === false) return false;
        if (!planReasonStillValid(char, plan.reason, plan)) return false;
        /* 被拉黑后门外动作派来的小号（blocked + precomputed）本来就来自被拉黑的人，放行 */
        if (char.blockedByMe && !(plan.reason === 'blocked' && plan.precomputed)) return false;
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        if (usedSlots(char.id) >= max) return false;
        if (pendingOf(char.id).length) return false;
        if (SPAWNING.has(char.id)) return false;
        char.altLastTryAt = Date.now();
        SPAWNING.add(char.id);
        const opts = { reason: plan.reason, fromChat: true };
        if (plan.precomputed) Object.assign(opts, plan.precomputed);
        createAltRequestSmart(char.id, opts).then(req => {
            if (!req) return;
            if (plan.judgeWhy) req.judgeWhy = plan.judgeWhy;
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
            if (typeof showToast === 'function') showToast('有人想加你');
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { } }
            if (window.MieAltsCenter && window.MieAltsCenter.refreshBadge) { try { window.MieAltsCenter.refreshBadge(); } catch (e) { } }
        }).catch(() => { }).finally(() => { SPAWNING.delete(char.id); if (typeof saveData === 'function') { try { saveData(); } catch (e) { } } });
        return true;
    }

    function deliverDuePlans() {
        const now = Date.now();
        let any = false;
        for (const char of realChars()) {
            if (!char || !char.altPlan) continue;
            const at = Number(char.altPlan.at) || 0;
            if (now < at) continue;
            if (now - at > PLAN_STALE_MS) { char.altPlan = null; continue; }
            /* 正和本尊聊着，就先压着，过几分钟再说 */
            if (typeof currentChatId !== 'undefined' && currentChatId === char.id) {
                char.altPlan.at = now + (4 + Math.floor(Math.random() * 6)) * 60 * 1000;
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                continue;
            }
            if (deliverPlan(char)) any = true;
            else if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        }
        return any;
    }

    /* 角色自己开小号来加你：命中只是排期，到点才落一条好友申请（不是直接建聊天）
       同一本尊已有待处理申请 / 已到上限 / 还在冷却，就都不动。
       小号资料（性别/昵称/对外身份）由模型按本尊人设生成，避免固定随机名。 */
    const SPAWNING = new Set();
    function maybeAutoSpawn(charId) {
        const cfg = config();
        if (!cfg.enabled) return false;
        /* 先处理「潜伏到期自己收场」 */
        (db.characters || [])
            .filter(c => c && c.altSide === 'theirs' && !c.altExposed && Number(c.altSelfRevealDays) > 0)
            .forEach(c => maybeSelfReveal(c));
        /* 先看有没有到点的排期 */
        try { deliverDuePlans(); } catch (e) { }
        /* 只有明确传入「正在聊天的角色」才判定，绝不默认扫描全部角色 */
        if (!charId) return false;
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        const cooldown = 30 * 60 * 1000;
        let planned = false;
        for (const char of realChars()) {
            if (char.id !== charId) continue;
            if (SPAWNING.has(char.id)) continue;
            if (char.altPlan) continue;                       // 已经排上了，等它到点
            /* 被我拉黑的走「门外动作」判定（大号验证 / 小号 / 不做，由模型按人设决定），
               这里不再随机生成，免得两个机制抢同一个门 */
            if (char.blockedByMe) continue;
            if (usedSlots(char.id) >= max) continue;
            if (pendingOf(char.id).length) continue;
            if (char.altLastTryAt && Date.now() - char.altLastTryAt < cooldown) continue;
            const reason = pickReason(char);
            if (!reason) continue;
            char.altLastTryAt = Date.now();
            scheduleAltPlan(char, reason);
            planned = true;
        }
        return planned;
    }

    /* 识破：当面戳穿。只有猜对了才真的算识破；猜错就当没发生过，对方的反应本身就是线索 */
    function exposeAlt(altId, suspectCharId) {
        const alt = (db.characters || []).find(c => c.id === altId);
        if (!alt || alt.altSide !== 'theirs' || alt.altExposed) return false;
        const suspect = (db.characters || []).find(c => c.id === suspectCharId);
        if (!suspect) return false;
        if (alt.altOf !== suspect.id) {
            alt.altWrongGuessAt = Date.now();
            alt.altWrongGuessId = suspect.id;
            alt.altWrongGuesses = (Number(alt.altWrongGuesses) || 0) + 1;
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
            return false;
        }
        alt.altExposed = true;
        alt.altExposedAt = Date.now();
        alt.altExposedDays = Math.max(0, Math.floor((Date.now() - (alt.altCreatedAt || Date.now())) / 86400000));
        alt.altGuessedId = suspect.id;
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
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
                    <button type="button" class="btn btn-small btn-primary" data-side="mine">我去找他</button>
                    <button type="button" class="btn btn-small" data-side="theirs">让他来找我</button>
                </span>`;
            row.querySelectorAll('button[data-side]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    m.classList.remove('visible');
                    const side = btn.dataset.side;
                    if (side === 'mine') {
                        const fake = prompt('给这个小号起个网名', '新朋友');
                        if (fake === null) return;
                        const alt = createAltSession(c.id, { side: 'mine', myName: fake.trim() || '新朋友' });
                        finalizeCreate(alt);
                    } else {
                        const hasApi = !!(db.apiSettings && db.apiSettings.url && db.apiSettings.key && db.apiSettings.model);
                        if (hasApi && typeof showToast === 'function') showToast('TA 正在按人设想小号身份…');
                        const req = await createAltRequestSmart(c.id, { reason: 'manual' });
                        if (!req) return;
                        if (typeof renderChatList === 'function') renderChatList();
                        if (typeof showToast === 'function') showToast(`「${req.name}」想加你好友，去「陌生人与小号」处理`);
                        if (typeof switchScreen === 'function') switchScreen('alt-center-screen');
                        if (window.MieAltsCenter) window.MieAltsCenter.render();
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
                const alt = (db.characters || []).find(x => x.id === altId);
                if (!alt) return;
                const ok = exposeAlt(altId, c.id);
                const q = `你是不是「${displayNameOf(c)}」？`;
                pushUserMessage(altId, q);
                if (typeof getAiReply === 'function') { try { await getAiReply(altId, 'private', false); } catch (e) { } }
                if (typeof showToast === 'function') showToast(ok ? '你猜对了' : '你猜错了');
                window.MieAltsProfileRefresh && window.MieAltsProfileRefresh();
            });
            list.appendChild(row);
        }
        m.classList.add('visible');
    }

    window.MieAltsUI = { openCreateModal, quickMineFromBanner, openSuspectModal };

    window.MieAlts = {
        isAltChar, realChars, altCharsOf, ownerOf, displayNameOf,
        createAltSession, giveAltIntro, maybeAutoSpawn, exposeAlt, pickFakeName,
        createAltRequestSmart, generateAltProfile, inferGender,
        config, patchConfig, requests, pendingRequests, pendingOf, usedSlots,
        createAltRequest, acceptAltRequest, ignoreAltRequest, deleteAltRequest,
        acceptBigAccountPlea, judgeByContent,
        deliverDuePlans, scheduleAltPlan,
        stats, reasonLabel, isExpired
    };

    /* 排期到点检查：
       - 每分钟一次（App 开着时）
       - 回到前台时立刻一次（手机切后台定时器会被挂起）
       - 冷启动时补发：App 被划掉/几天没开，排期的时间已经过了，等数据加载完(__mieBooted)就送达 */
    let _planTicker = null;
    let _bootChecked = false;
    function _bootCatchUp() {
        if (_bootChecked) return;
        if (typeof db === 'undefined' || !db || !Array.isArray(db.characters) || !db.characters.length) return;
        if (!window.__mieBooted) return;
        _bootChecked = true;
        try { deliverDuePlans(); } catch (e) { }
    }
    function startPlanTicker() {
        if (_planTicker) return;
        _planTicker = setInterval(function () { try { deliverDuePlans(); } catch (e) { } }, 60 * 1000);
        /* 启动补发：先等启动完成，再稍缓 3 秒（别卡在开屏/首屏那一刻弹） */
        let waited = 0;
        const bootPoll = setInterval(function () {
            waited += 500;
            if (window.__mieBooted) {
                clearInterval(bootPoll);
                setTimeout(function () {
                    if (_bootChecked) return;
                    _bootChecked = true;
                    try { deliverDuePlans(); } catch (e) { }
                }, 3000);
            } else if (waited >= 30000) {
                clearInterval(bootPoll);
                _bootChecked = true;
                try { deliverDuePlans(); } catch (e) { }
            }
        }, 500);
        setTimeout(function () { _bootCatchUp(); }, 5000);
    }
    try { startPlanTicker(); } catch (e) { }
    try {
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) { try { deliverDuePlans(); } catch (e) { } }
        });
        window.addEventListener('pageshow', function () { try { deliverDuePlans(); } catch (e) { } });
        window.addEventListener('focus', function () { try { deliverDuePlans(); } catch (e) { } });
    } catch (e) { }

})();