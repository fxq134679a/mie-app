/* 小号与分身系统
 * 小号 = 挂在 db.characters 里的特殊角色（带 altOf 字段），聊天/拉黑/列表全部复用现有链路。
 * altSide: 'mine'  = 我用假身份去找 TA（列表显示本尊名字 + 「分身」标记，对面不知道我是谁）
 *          'theirs' = TA 开小号来接近我（列表显示假名，我要猜 TA 是谁）
 *
 * 申请层（本次新增）：TA 开小号来加我时，先落一条 db.altRequests 申请，
 * 我在「陌生人与小号」里接受后才变成真聊天；忽略/删除会影响名额。
 */
(function () {
    const FAKE_NAMES = ['晚风', '南屿', '小满', '夜航船', '半糖去冰', '茶茶', '雾岛听风', '栀栀', '薄荷', '旧巷', '摸鱼选手', '小熊软糖'];
    const MALE_NAMES = ['晚风', '夜航船', '半糖去冰', '摸鱼选手', '海盐汽水', '不吃香菜', '深夜食堂', '起风了', '橘子汽水', '云游四海', '南屿', '北屿'];
    const FEMALE_NAMES = ['晚风', '小满', '栀栀', '茶茶', '鹿鹿', '晚晚', '软糖', '朝朝', '青禾', '南枝', '奶盖', '芋圆'];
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
    /* 兜底用的对外身份：不指向本尊的任何现实特征，只保证是一个完完全全的陌生人 */
    const HINTS = ['刚来这个城市工作', '平时在附近上班', '在一个兴趣群里看到的', '朋友随手推的名片', '刷到帖子看到的'];
    const INTROS = ['你好呀，刚好看到你，想认识一下', '在群里看到你说话，来打个招呼', '打扰一下，可以交个朋友吗', '你好，无意间刷到你，想认识一下'];
    const HOSTILE_WORDS = ['敌对', '仇人', '前任', '决裂', '讨厌', '翻脸', '冷淡', '恶劣'];

    /* ===== 小号加人的真实目的 =====
       原来的 reason 只是「触发时机」（吵架、冷落、拉黑…），不是目的；
       这里把触发时机映射成明确的动机和接近方式，给小号生成资料和后续聊天用，
       对外资料里绝不会写出来。 */
    const ALT_PURPOSES = {
        probe: { label: '试探你的态度', goal: '不确定你现在怎么看本尊，想用陌生身份听你说真话、看你还在不在乎', approach: '先像普通新朋友一样从日常聊起，不急着提本尊和感情，慢慢试探你的态度' },
        reconcile: { label: '拉不下脸先低头', goal: '想缓和关系，但拉不下脸用本尊先开口，想先看看你的情绪再找机会', approach: '先自然聊起来，别表现得像来道歉或查岗；等气氛缓和再慢慢靠近' },
        care: { label: '担心你、想确认你没事', goal: '你很久没消息或状态不对劲，本尊不放心，又不想惊动你', approach: '以普通朋友的方式关心日常，先确认你状态还好，别急着暴露来意' },
        fresh: { label: '想重新认识你', goal: '想抛开过去的关系和身份包袱，看看没有历史负担时还会不会合得来', approach: '就当刚认识的新朋友，聊轻松日常，不翻旧账也不提本尊' },
        spark: { label: '想重新靠近你', goal: '很久没联系或心里想念，想找个自然契机重新走进你的生活', approach: '从日常话题慢慢搭话，先混熟再拉近距离' },
        verify: { label: '侧面求证', goal: '听到了关于你的事，不好意思直接问，想从陌生人的角度确认', approach: '先闲聊建立信任，再不经意转到你的近况，别像审问' },
        tease: { label: '好奇/想逗逗你', goal: '好奇你面对陌生人是什么样，或者想悄悄试探你的反应', approach: '轻松随意地聊，偶尔开点小玩笑，观察你的反应但不露馅' },
        broker: { label: '替身边人来看看', goal: '本尊不方便出面，托一个不知情的人来加你，看看你的近况或带句话', approach: '以对方熟人的身份自然接触，只说自己知道的，不要装作了解本尊' },
        stranger: { label: '偶然想认识你', goal: '偶然遇见你，觉得你有点意思，想认识一下', approach: '普通陌生人交友节奏，边聊边了解，没有任何预设' },
        manual: { label: '角色自己想靠近你', goal: '按角色自己的想法换个身份来认识你', approach: '自然从朋友聊起，不急着暴露身份或目的' },
        custom: { label: '角色自己判断', goal: '按角色聊完后的想法，觉得有必要就换个陌生身份来试探、靠近或找对方', approach: '先自然聊起来，按角色自己的节奏慢慢靠近，不急着暴露身份' }
    };
    const REASON_PURPOSE = {
        blocked: 'probe', released: 'probe', hostile: 'probe', fight: 'reconcile',
        ghosted: 'probe', longGap: 'spark', anniversary: 'fresh', lateNight: 'tease',
        rumor: 'verify', curious: 'tease', contentJudge: 'probe',
        circleIntro: 'broker', stranger: 'stranger', manual: 'manual'
    };

    /* 独立假身份素材池：男女老少、各种职业/城市/国家都有 */
    const COVER_AGES = [19, 21, 23, 25, 28, 31, 35, 39, 44, 49, 54, 59];
    const COVER_JOBS = ['咖啡店店员', '外卖骑手', '中学体育老师', '货车司机', '宠物美容师', '汽修学徒', '便利店夜班店员', '平面设计师', '护士', '退休厨师', '花店老板', '健身房前台', '导游', '软件工程师', '在读研究生', '美甲师', '书店店员', '快递站站长', '自由摄影师', '公司会计', '民宿老板', '餐厅厨师', '家具木工', '网约车司机', '社区超市老板', '裁缝店老板', '牙科助理', '旅行社计调'];
    const COVER_PLACES = [
        { country: '中国', city: '成都' }, { country: '中国', city: '长沙' }, { country: '中国', city: '柳州' },
        { country: '中国', city: '洛阳' }, { country: '中国', city: '哈尔滨' }, { country: '中国', city: '昆明' },
        { country: '中国', city: '济南' }, { country: '中国', city: '西安' }, { country: '中国', city: '贵阳' },
        { country: '日本', city: '大阪' }, { country: '泰国', city: '曼谷' }, { country: '法国', city: '里昂' },
        { country: '澳大利亚', city: '墨尔本' }, { country: '巴西', city: '圣保罗' }, { country: '土耳其', city: '伊斯坦布尔' },
        { country: '越南', city: '岘港' }, { country: '美国', city: '波特兰' }, { country: '埃及', city: '开罗' }
    ];
    const COVER_MALE_NAMES = ['晚风', '夜航船', '半糖去冰', '摸鱼选手', '海盐汽水', '不吃香菜', '深夜食堂', '起风了', '橘子汽水', '云游四海', '一只栗子', '雾岛听风', '凌晨三点', '海盐芝士', '小熊软糖', '晚雾', '南屿', '北屿'];
    const COVER_FEMALE_NAMES = ['晚风', '小满', '栀栀', '茶茶', '奶糖', '鹿鹿', '晚晚', '软糖', '朝朝', '青禾', '南枝', '奶盖', '芋圆', '海盐', '桃桃', '糯米', '布丁', '椰椰'];
    const COVER_FOREIGN_MALE = ['Milo', 'Luka', 'Kiko', 'Nico', 'Leo', 'Rio', 'Sora', 'Timo'];
    const COVER_FOREIGN_FEMALE = ['Luna', 'Momo', 'Yuki', 'Nana', 'Coco', 'Kiki', 'Mia', 'Hana'];
    const COVER_SOURCES = ['同城拼单群', '朋友随手推的名片', '本地活动群', '刷到一条帖子', '附近的人', '群聊里看到的'];
    const COVER_PERSONALITIES = ['慢热但熟了话多', '嘴上随意其实很细心', '有点社恐，打字比说话自然', '大大咧咧爱开玩笑', '生活规律、说话简短', '好奇心重，爱问东问西', '脾气好，不爱争辩', '有点毒舌但不伤人'];
    const COVER_STYLES = ['短句为主，偶尔带点语气词', '句子偏长，爱打比方', '打字随意，偶尔打错字', '回消息不快，但每条都认真', '说话直来直去，不爱绕弯'];
    const COVER_INTROS = ['你好呀，看到一个群里/帖子上的你，想来打个招呼', '你好，刚好刷到你，想认识一下', '嗨，朋友把名片推给我，说可以认识下', '打扰啦，无意间看到你，想加个朋友', '你好，感觉你挺有意思的，能认识一下吗'];
    const COVER_GREETINGS = ['嗨，我是{name}，刚加上～', '你好呀，我是{name}，先打个招呼', '嗨，通过了，我是{name}，多多关照', '你好，我是{name}，刚好有空来聊两句', '嗨～我是{name}，以后多聊呀'];
    /* 验证消息 / 第一句按「真实目的」来编：不一定只是打招呼，可以是找人说事、问事、想认识、朋友介绍等 */
    const PURPOSE_INTROS = {
        probe: ['你好，最近一个人有点闷，想找人随便聊聊，方便通过吗', '打扰了，看到你感觉挺聊得来，想认识一下', '你好，刚来这边没什么熟人，想找个人说说话'],
        reconcile: ['你好，冒昧加你，有点事想找个人聊聊，方便吗', '打扰一下，想认识你，不知道方不方便通过', '你好，突然加你有点唐突，其实有句话想找人说说'],
        care: ['你好，刚好看到你，最近还好吗？想认识一下', '打扰了，刷到你感觉你最近状态不太对，还好吗', '你好，路过看到你，想加个朋友，最近怎么样'],
        fresh: ['你好呀，想重新认识个新朋友，从零开始聊聊？', '嗨，刚好刷到你，感觉挺有意思，想认识一下', '你好，想交个新朋友，不介意的话通过一下'],
        spark: ['你好，关注你有一阵了，今天终于鼓起勇气来加你', '嗨，刷到你挺久了，想认识一下，可以吗', '你好，总觉得你有点眼熟，想加个好友认识一下'],
        verify: ['你好，想跟你打听点事，听人说你比较清楚，方便吗', '打扰一下，有件事想找懂的人问问，可以加个好友吗', '你好，看到你在帖子里的发言，想向你请教一件事'],
        tease: ['看你说话挺有意思的，想认识一下，敢不敢通过', '看你挺活跃的，来认识一下呀', '嗨，觉得你有点好玩，想加个朋友聊聊'],
        broker: ['你好，朋友让我来加你，说有事可以找你聊聊', '打扰了，我是朋友介绍来的，想跟你认识一下', '你好，有人让我把话带给你，方便通过一下吗'],
        stranger: ['你好，无意间刷到你，想认识一下', '在附近看到你，感觉挺顺眼，想认识一下', '你好呀，刚好路过看到你，来打个招呼'],
        manual: ['你好，想认识你，交个朋友方便吗', '嗨，刚好看到你，想加个好友聊聊', '你好，冒昧加你，想找个机会认识一下你'],
        custom: ['你好，想认识你，方便加个好友聊聊吗', '打扰了，有点事想找你聊聊，可以吗', '嗨，刚好看到你，想加个朋友', '你好，想找个人说说话，方便通过一下吗']
    };
    const PURPOSE_GREETINGS = {
        probe: ['嗨，我是{name}，刚搬来这边没什么熟人，以后多聊呀', '嗨，我是{name}，谢谢通过～最近确实想找人说话', '你好呀，我是{name}，刚来这边不久，你呢？'],
        reconcile: ['嗨，我是{name}，谢谢通过，我就是想找个人随便聊聊', '我是{name}，冒昧打扰了，你平时有空聊天吗', '你好，我是{name}，谢谢通过，有些话一直没好意思开口'],
        care: ['嗨，我是{name}，你最近还好吗？', '你好呀，我是{name}，看你好像挺忙的，记得休息', '我是{name}，谢谢通过～最近怎么样'],
        fresh: ['嗨，我是{name}，刚从零开始认识你，多关照', '你好呀，我是{name}，以后就当新朋友慢慢聊', '我是{name}，很高兴认识你，我们慢慢熟悉吧'],
        spark: ['嗨，我是{name}，终于加上你了，平时喜欢做什么？', '你好，我是{name}，关注你挺久了，来聊聊天', '我是{name}，刷到你很多次，今天想先认识一下'],
        verify: ['你好，我是{name}，有件小事想请教你，方便吗？', '嗨，我是{name}，谢谢通过，想跟你打听点事', '我是{name}，打扰啦，想找你确认一件事'],
        tease: ['嗨，我是{name}，通过得挺快嘛，来聊聊', '我是{name}，看你挺有意思的，先认识一下', '你好呀，我是{name}，先看看你会不会回我'],
        broker: ['你好，我是{name}，朋友让我来找你聊聊', '嗨，我是{name}，朋友介绍来的，先打声招呼', '我是{name}，替朋友来带句话，方便吗'],
        stranger: ['嗨，我是{name}，刚好刷到你，来认识一下', '你好呀，我是{name}，以后有空聊聊', '嗨，我是{name}，突然加你有点冒昧，先认识一下吧'],
        manual: ['嗨，我是{name}，刚好有空，想找你聊两句', '你好，我是{name}，很高兴认识你', '我是{name}，谢谢通过～'],
        custom: ['嗨，我是{name}，谢谢通过，刚好想找人聊聊', '你好，我是{name}，很高兴认识你', '我是{name}，谢谢通过～', '你好呀，我是{name}，以后多聊']
    };

    /* 只过滤最常见的虚词/功能词，剩下的二字节片段若和本尊重合，就当成「像本尊」的线索 */
    const OWNER_COMMON_BIGRAMS = new Set(('一个 自己 喜欢 平时 性格 说话 比较 可以 没有 什么 怎么 然后 但是 因为 所以 如果 就是 还是 已经 现在 觉得 时候 东西 事情 每天 经常 偶尔 总是 其实 有点 非常 特别 十分 真的 不是 不会 不能 我们 你们 他们 她们 这个 那个 这样 那样 一起 出去 回来 开始 结束 知道 明白 希望 想要 需要 应该 可能 一定 当然 虽然 不过 而且 或者 以后 以前 最近 今天 明天 昨天 早上 晚上 中午 下午 时间 年纪 年龄 并且 以及 关于 对于 通过 为了 一点 一些 很多 许多 各种 任何 每个 整个 其他 另外 一样 不同 相同 而已 罢了 似的 一般 通常 往往 几乎 差不多 大概 也许 或许 有时 有时候 从来 总是 仍然 依然 一直 只能 只是 只有 还要 还有 还要 或是 还是 那么 这么 多么 怎么样 为什么 什么样 是不是 有没有 能不能 会不会 要不要 对不对 好不好 行不行 可不可 所以说 比如说 例如 比如 以为 认为 感觉 感受 表情 语气 声音 句话 一句 两句 几句 女生 男生 女性 男性 女孩 男孩 女子 男子 对方 别人 陌生人 认识 刚认 朋友 两个 个月 有点 在意 普通 上班 下班 自己 别人 大家 一个人 一个人 这边 那边 这样 那样 怎么 什么 哪些 哪个 哪里 那边 这边 同时 之后 之前 以后 现在 当时 本来 原来 平时 常常 经常 总是 一般 基本 偶尔 稍微 比较 相当 十分 特别 尤其 更加 越来越 甚至 还算 算是 挺 蛮 很 太 最 更 还 也 都 就 才 又 再 已经 曾经 正在 将要 马上 立刻 终于 居然 竟然 果然 当然 显然 确实 的确 其实 实在 简直 几乎 差点 幸亏 反正 毕竟 到底 究竟 难道 居然 何必 何必').split(/\s+/));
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
    function parseGenderValue(v) {
        const s = String(v == null ? '' : v).trim();
        if (/女|female|^f$/i.test(s)) return '女';
        if (/男|male|^m$/i.test(s)) return '男';
        return '';
    }
    function normalizeGender(v, owner) {
        return parseGenderValue(v) || inferGender(owner);
    }
    /* 假身份的性别独立决定，不默认照搬本尊 */
    function independentGender(owner, seed) {
        const key = String(owner && owner.id || '') + '|' + String(seed == null ? '' : seed) + '|' + String((owner && (owner.history && owner.history.length)) || 0);
        let hash = 0;
        for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
        return hash % 2 === 0 ? '女' : '男';
    }
    function normalizeAltGender(v, owner, seed) {
        return parseGenderValue(v) || independentGender(owner, seed);
    }
    function purposeForReason(reason, opts) {
        opts = opts || {};
        const freeText = String(opts.purpose || opts.purposeHint || '').trim().slice(0, 160);
        const validKey = (opts.purposeKey && ALT_PURPOSES[opts.purposeKey]) ? opts.purposeKey : '';
        /* 不让目的被写死：只要角色自己给出了目的，就归到 custom，按它的原话走 */
        const key = validKey || (freeText ? 'custom' : (REASON_PURPOSE[reason] || 'custom'));
        const base = ALT_PURPOSES[key] || ALT_PURPOSES.custom;
        const goal = freeText || base.goal;
        const approach = String(opts.approach || opts.approachHint || '').trim().slice(0, 200) || base.approach;
        return { key, label: base.label, goal, approach };
    }
    function pickPurposeIntro(purposeKey) {
        const pool = PURPOSE_INTROS[purposeKey] || PURPOSE_INTROS.custom || INTROS;
        return pickOne(pool);
    }
    function pickPurposeGreeting(purposeKey, name) {
        const pool = PURPOSE_GREETINGS[purposeKey] || PURPOSE_GREETINGS.custom || COVER_GREETINGS;
        return pickOne(pool).replace(/\{name\}/g, name || '新朋友');
    }
    function isGenericIntro(s) {
        s = String(s || '').trim();
        if (!s) return true;
        return COVER_INTROS.indexOf(s) >= 0
            || /^(你好呀，看到一个群里|你好，刚好刷到你，想认识一下|嗨，朋友把名片推给我|打扰啦，无意间看到你|你好，感觉你挺有意思的)/.test(s)
            || /在群里看到你说话，来打个招呼/.test(s);
    }
    function isGenericGreeting(s) {
        s = String(s || '').trim();
        if (!s) return true;
        return /^嗨，我是.+，刚加上～$/.test(s)
            || /^你好呀，我是.+，先打个招呼$/.test(s)
            || /^你好，我是.+。.+可以认识一下吗/.test(s)
            || /^嗨，我是.+，刚好看到你，来打个招呼～$/.test(s);
    }
    function ownerTellInfo(owner) {
        if (!owner) return { names: [], terms: [] };
        const names = [owner.name, owner.realName, owner.remarkName]
            .map(x => String(x == null ? '' : x).trim()).filter(Boolean);
        const text = [owner.persona, owner.relationship, owner.status].filter(Boolean).join('\n');
        const cjk = text.replace(/[^\u4e00-\u9fa5]/g, ' ');
        const terms = new Set();
        const pushText = (t) => {
            const s = String(t || '').replace(/[^\u4e00-\u9fa5]/g, '');
            for (let i = 0; i < s.length - 1; i++) {
                const bg = s.slice(i, i + 2);
                if (!OWNER_COMMON_BIGRAMS.has(bg)) terms.add(bg);
            }
            const words = String(t || '').match(/[A-Za-z]{3,}/g) || [];
            words.forEach(w => terms.add(w.toLowerCase()));
        };
        pushText(text);
        names.forEach(n => pushText(n));
        return { names: Array.from(new Set(names)), terms: Array.from(terms) };
    }
    function leaksOwner(text, owner, info) {
        if (!text || !owner) return false;
        const s = String(text);
        const tell = info || ownerTellInfo(owner);
        const lower = s.toLowerCase();
        for (const n of tell.names) {
            if (!n || n.length < 2) continue;
            if (s.indexOf(n) >= 0) return true;
        }
        for (const t of tell.terms) {
            if (!t) continue;
            if (t.length >= 3 && /[a-z]/.test(t)) { if (lower.indexOf(t) >= 0) return true; }
            else if (s.indexOf(t) >= 0) return true;
        }
        return false;
    }
    function altNameHitsOwner(n, owner) {
        if (!n || !owner) return false;
        const names = [owner.name, owner.realName, owner.remarkName].map(x => String(x == null ? '' : x).trim()).filter(Boolean);
        for (const nm of names) {
            if (!nm) continue;
            if (String(n).indexOf(nm) >= 0) return true;
            for (const ch of nm) {
                if (/[\u4e00-\u9fa5]/.test(ch) && String(n).indexOf(ch) >= 0) return true;
            }
        }
        return false;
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
    /* 角色小号（用小号来加我们）的默认头像：白灰底 + 白色人形剪影，和叽里叽里/X 默认头像同款，内联 SVG 不依赖网络 */
    const ALT_DEFAULT_AVATAR = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        + '<rect width="100" height="100" fill="#eef0f3"/>'
        + '<circle cx="50" cy="35" r="19" fill="#ffffff"/>'
        + '<path d="M50 61C28 61 14 76 11 100h78c-3-24-17-39-39-39z" fill="#ffffff"/>'
        + '</svg>'
    );
    function makeAltDefaultAvatar() { return ALT_DEFAULT_AVATAR; }
    function makeAltAvatar(name, gender) {
        const isFemale = gender === '女';
        const bg = isFemale ? '#F6DDE7' : '#DDE8FA';
        const fg = isFemale ? '#B45B82' : '#4D72B8';
        const ch = String(name || '?').trim().charAt(0) || '?';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="30" fill="${bg}"/><text x="64" y="83" font-size="64" font-weight="600" text-anchor="middle" fill="${fg}" font-family="PingFang SC,Microsoft YaHei,sans-serif">${xmlEsc(ch)}</text></svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    function cleanAltName(raw, owner, allowOwnerClue) {
        let n = String(raw == null ? '' : raw).trim();
        n = n.replace(/^(网名|昵称|名字|name)\s*[:：]\s*/i, '');
        n = n.replace(/^[“”"'「」《》【】\[\]]+|[“”"'「」《》【】\[\]]+$/g, '').trim();
        n = n.replace(/\s+/g, '');
        if (!n) return '';
        if (n.length > 6) n = n.slice(0, 6);
        if (/小号|测试|分身/.test(n)) return '';
        /* 不能带本尊名字里的字（尤其是姓），否则一眼就能认出来；只有最后一档「一眼认出是谁的网名」例外 */
        if (!allowOwnerClue && altNameHitsOwner(n, owner)) return '';
        /* 别和通讯录里已有的人（含其他小号）撞名 */
        const taken = (db.characters || []).some(c => c && c.id !== (owner && owner.id) && String(c.name || '').trim() === n);
        if (taken) return '';
        return n;
    }
    /* 小号的昵称必须是网友那种网名，不能是「姓+名」的真人全名或「阿X/小X/老X/X姨」这类身边称呼；
       模型偶尔会不听提示词直接起真名，这里兜底拦一下，拦到就回退到网名池 */
    const COMMON_SURNAMES = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯管卢莫经房裘缪干解应宗丁宣邓单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁荀羊惠甄曲家封芮储靳段富巫乌焦巴弓牧山谷车侯全班仰秋仲伊宫宁仇栾暴甘厉戎祖武符刘景詹束龙叶幸司韶黎薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越隆师巩聂晁勾敖融冷辛简饶空曾沙养鞠须丰巢关蒯相查后荆红游权逯盖益桓公';
    function looksLikeRealPersonName(n) {
        const s = String(n || '').trim();
        if (!s || !/^[\u4e00-\u9fa5]+$/.test(s)) return false;
        if (/^[阿老][\u4e00-\u9fa5]$/.test(s)) return true;
        if (/(姨|姐|叔|哥|婶|伯)$/.test(s)) return true;
        if (/^(欧阳|司马|上官|诸葛|东方|皇甫|尉迟|公孙|慕容|司徒|司空|夏侯|令狐|宇文|长孙|端木|申屠|轩辕|独孤|南宫|西门|百里|呼延)/.test(s) && s.length <= 4) return true;
        if (s.length <= 3 && COMMON_SURNAMES.indexOf(s.charAt(0)) >= 0) return true;
        return false;
    }
    function pickFakeName(owner, gender) {
        const g = parseGenderValue(gender) || (owner ? independentGender(owner, 'name') : '女');
        const used = new Set((db.characters || []).filter(c => c && c.altSide === 'theirs').map(c => c.name));
        const base = g === '女' ? FEMALE_NAMES : MALE_NAMES;
        const free = base.filter(n => !used.has(n) && cleanAltName(n, owner));
        if (free.length) {
            if (!owner) return free[Math.floor(Math.random() * free.length)];
            let hash = 0;
            const key = String(owner.id || '') + String(owner.name || owner.realName || '') + String(g);
            for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
            return free[hash % free.length];
        }
        const all = [...COVER_MALE_NAMES, ...COVER_FEMALE_NAMES, ...COVER_FOREIGN_MALE, ...COVER_FOREIGN_FEMALE];
        const extra = all.find(n => !used.has(n) && cleanAltName(n, owner));
        if (extra) return extra;
        return (base[Math.floor(Math.random() * base.length)] || '新朋友') + String(used.size + 1);
    }
    /* 最后一档兜底：模型起本名/不合格时，用本尊名字起一个一眼能看出和TA有关系、但仍是网名昵称的名字 */
    function pickRecognizableNetName(owner) {
        const base = String((owner && (owner.remarkName || owner.name || owner.realName)) || '').replace(/\s+/g, '').trim();
        if (!base) return '';
        const taken = new Set((db.characters || []).map(c => c && String(c.name || '').trim()).filter(Boolean));
        const candidates = [
            base.slice(0, 4) + '本人',
            base.slice(0, 4) + '在线',
            base.slice(0, 2) + '本人'
        ];
        for (const raw of candidates) {
            const c = String(raw).slice(0, 6);
            if (!c || c.length < 2 || taken.has(c) || /小号|测试|分身/.test(c)) continue;
            if (looksLikeRealPersonName(c)) continue;
            if (!cleanAltName(c, owner, true)) continue;
            return c;
        }
        return '';
    }
    function pickOne(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function parseJsonObject(text) {
        const raw = String(text || '').replace(/```json|```/g, '').trim();
        const m = raw.match(/\{[\s\S]*\}/);
        if (!m) return null;
        try { return JSON.parse(m[0]); } catch (e) { return null; }
    }
    /* 从素材池拼一个完全独立的假身份（无 API 兜底 / 模型生成不合格时兜底） */
    function makeCoverProfile(owner, reason, opts) {
        opts = opts || {};
        const tell = ownerTellInfo(owner);
        const purpose = purposeForReason(reason, opts);
        const basePurpose = ALT_PURPOSES[purpose.key] || ALT_PURPOSES.manual;
        if (leaksOwner(purpose.goal, owner, tell)) purpose.goal = basePurpose.goal;
        if (leaksOwner(purpose.approach, owner, tell)) purpose.approach = basePurpose.approach;
        const genderSeed = opts.seed != null ? opts.seed : String(Date.now()) + Math.random();
        for (let attempt = 0; attempt < 60; attempt++) {
            const place = pickOne(COVER_PLACES);
            const gender = attempt === 0 && parseGenderValue(opts.gender)
                ? parseGenderValue(opts.gender)
                : normalizeAltGender(opts.gender, owner, String(genderSeed) + ':' + attempt);
            const foreign = place.country !== '中国';
            const names = foreign
                ? (gender === '女' ? COVER_FOREIGN_FEMALE : COVER_FOREIGN_MALE)
                : (gender === '女' ? COVER_FEMALE_NAMES : COVER_MALE_NAMES);
            const namePool = names.filter(n => cleanAltName(n, owner));
            if (!namePool.length) continue;
            const name = namePool[Math.floor(Math.random() * namePool.length)];
            const age = pickOne(COVER_AGES);
            const job = pickOne(COVER_JOBS);
            const personality = pickOne(COVER_PERSONALITIES);
            const style = pickOne(COVER_STYLES);
            const source = pickOne(COVER_SOURCES);
            const identity = foreign
                ? `${age}岁，${place.country}人，在${place.city}做${job}的${gender === '女' ? '女生' : '男生'}`
                : `${age}岁，在${place.city}做${job}的${gender === '女' ? '女生' : '男生'}`;
            const intro = pickPurposeIntro(purpose.key);
            const greeting = pickPurposeGreeting(purpose.key, name);
            const coverPersona = `你是「${name}」，${identity}。性格${personality}，说话${style}。你来自自己的生活圈子，过着自己的日常，和对方只是刚认识的陌生人，对对方有一点普通的好奇；你不是任何人的传声筒，也不认识对方过去认识的人。`;
            const tellSign = pickOne(TELLS);
            const allText = [name, identity, intro, greeting, coverPersona, tellSign].join(' ');
            if (leaksOwner(allText, owner, tell)) continue;
            return {
                gender, name, age, occupation: job, country: place.country, city: place.city, source,
                hint: identity, identity, intro, greeting, greetingZh: '', introZh: '',
                coverPersona, purposeKey: purpose.key, purpose: purpose.goal, approach: purpose.approach,
                tellSign, avatar: makeAltDefaultAvatar()
            };
        }
        /* 极端兜底：直接从素材池里抽，不再沿用一个固定身份 */
        const gender = normalizeAltGender(opts.gender, owner, String(Date.now()) + Math.random());
        const name = pickFakeName(owner, gender);
        const place = pickOne(COVER_PLACES);
        const age = pickOne(COVER_AGES);
        const job = pickOne(COVER_JOBS);
        const identity = place.country !== '中国'
            ? `${age}岁，${place.country}人，在${place.city}做${job}的${gender === '女' ? '女生' : '男生'}`
            : `${age}岁，在${place.city}做${job}的${gender === '女' ? '女生' : '男生'}`;
        return {
            gender, name, age, occupation: job, country: place.country, city: place.city, source: pickOne(COVER_SOURCES),
            hint: identity, identity, intro: pickPurposeIntro(purpose.key), greeting: pickPurposeGreeting(purpose.key, name), greetingZh: '', introZh: '',
            coverPersona: `你是「${name}」，${identity}。你有自己的生活圈子，和对方只是刚认识的陌生人。`,
            purposeKey: purpose.key, purpose: purpose.goal, approach: purpose.approach,
            tellSign: pickOne(TELLS), avatar: makeAltDefaultAvatar()
        };
    }
    function fallbackProfile(owner, reason, opts) {
        return makeCoverProfile(owner, reason, opts);
    }
    async function generateAltProfile(owner, reason, opts) {
        opts = opts || {};
        if (!owner) return null;
        const tell = ownerTellInfo(owner);
        const tier = altDisguiseOf(usedSlots(owner.id));
        const finalTier = tier.level === 'final';
        let fallback = makeCoverProfile(owner, reason, opts);
        if (finalTier) {
            const rec = pickRecognizableNetName(owner);
            if (rec) {
                const oldFbName = fallback.name;
                fallback = Object.assign({}, fallback, {
                    name: rec,
                    greeting: String(fallback.greeting || '').split(oldFbName).join(rec),
                    coverPersona: String(fallback.coverPersona || '').split(oldFbName).join(rec)
                });
            }
            fallback.altAllowOwnerClue = true;
            fallback.altNameTier = 'final';
        }
        if (!apiCfg()) return fallback;
        try {
            const who = owner.myName || '她';
            const ownerName = displayNameOf(owner);
            /* 世界书只做时代/社会背景参考，不拿本尊的私人设定来编小号 */
            let wbText = '';
            try {
                if (typeof wbRunForChat === 'function') {
                    const wb = wbRunForChat(owner, 'private', (owner.history || []).slice(-8), (owner.history || []).length);
                    if (typeof wbBlocksText === 'function') wbText = wbBlocksText(wb) || '';
                    if (!wbText && wb) wbText = [wb.jailbreak, wb.high, wb.medium, wb.low].filter(Boolean).join('\n\n');
                }
            } catch (e) { wbText = ''; }
            if (wbText.length > 1600) wbText = wbText.slice(0, 1600) + '\n……';
            const bi = !!owner.bilingualModeEnabled;
            const givenPurpose = String(opts.purpose || opts.purposeHint || '').trim();
            const basePurpose = purposeForReason(reason || 'curious', opts);
            const _pb = ALT_PURPOSES[basePurpose.key] || ALT_PURPOSES.custom;
            if (leaksOwner(basePurpose.goal, owner, tell)) basePurpose.goal = _pb.goal;
            if (leaksOwner(basePurpose.approach, owner, tell)) basePurpose.approach = _pb.approach;
            const purposeTypes = Object.keys(ALT_PURPOSES).filter(k => k !== 'custom').map(k => `- ${k}（${ALT_PURPOSES[k].label}）：${ALT_PURPOSES[k].goal}`).join('\n');
            const purposeBlock = givenPurpose
                ? `【这次加人的真实目的（由角色自己决定，只给你看，绝不能写进昵称/身份/验证消息/问候）】
${basePurpose.goal}
【后续接近方式】${basePurpose.approach}
触发背景：${reasonLabel(reason || 'curious')}`
                : `【这次加人的真实目的】
没有写死的选项——请你按本尊的人设、你们的关系、最近的状态，自己判断「为什么此刻要用陌生身份去加${who}」，只要角色觉得有必要试探、靠近、找人、核实或看看对方反应，都可以。
下面只是一些参考方向，不限于这些，也可以完全自己编：
${purposeTypes}
触发背景：${reasonLabel(reason || 'curious')}`;
            const avoidInfo = `本尊对外名字/昵称：${ownerName}
本尊真实姓名/别名：${[owner.realName, owner.remarkName].filter(Boolean).join('、') || '未填写'}
本尊性别：${inferGender(owner)}
本尊人设（只用来避开，绝不能抄）：${String(owner.persona || '未填写').slice(0, 900)}`;
            const biReq = bi ? `
【双语要求（本尊开启了双语聊天模式）】
这个小号的母语按它自己的国籍/城市来，不能默认用中文（例如英语/日语/韩语/法语/西班牙语等；最好也避开和本尊一样的母语）。
- "identity" 用这个小号的母语写对外身份，并给 "identityZh" 中文翻译。
- "intro" 用这个小号的母语写好友验证消息（≤25个词），并给 "introZh" 中文翻译。
- "greeting" 用这个小号的母语写通过后的第一句（≤30个词），并给 "greetingZh" 中文翻译。
原文里不要夹中文，翻译只写在 Zh 字段里。` : '';
            const headBlock = finalTier
                ? `你现在不是在聊天，而是在给「${ownerName}」设计用来加${who}的【最后一个小号】。
这是最后一档：不再装成和${who}毫无关系的陌生人，名字要一眼就能看出和你有关系；但绝不能直接搬本尊真名，必须仍然是网名昵称。`
                : `你现在不是在聊天，而是在给「${ownerName}」设计一个用来加${who}的【完全独立的陌生人假身份】。
这是伪装任务：对方绝对不能从昵称、年龄、职业、城市/国家、验证消息、第一句话或说话习惯里看出这个号背后是本尊。`;
            const relationRule = finalTier
                ? `2. 这是最后一档：名字可以带本尊线索（一眼就能看出和你有关系），但绝不能直接把本尊真名当昵称，必须还是网名昵称；其它资料仍按独立陌生人编，不要照抄本尊的性别、城市、学校、职业、爱好、宠物、共同经历。`
                : `2. 绝对禁止把这些写进小号的昵称/身份/验证消息/问候/人设：本尊姓名、姓、住的城市或国家、学校、职业、爱好特长、宠物、朋友家人的名字、和${who}的共同经历、只有他们两个才懂的梗或称呼。也不要起「本尊名字变体」的网名。`;
            const nameLine = finalTier
                ? `- name：2~6个字的网名昵称，最后一档要一眼就能看出和你有关系（可以用本尊昵称的变体、名字里的字或谐音、只有你俩懂的梗）；但绝不能是「姓+名」结构的真人全名，也不能直接搬本尊真名当昵称；不能和通讯录重名，不要"小号""测试"。`
                : `- name：2~6个字的网名/网络昵称，必须像一个普通网友自己起的网名——不要「姓+名」结构的真人全名，也不要「阿X」「小X」「老X」「X姨」「X姐」这类身边称呼；可以是文艺、可爱、生活化或有点沙雕的网名（如「晚风」「半糖去冰」「一只栗子」「海盐苏打」「摸鱼选手」「不吃香菜」「Milo」）；不能含本尊名字里的任何字（尤其是姓），不要"小号""测试"，不能和通讯录重名。`;
            const sys = `${headBlock}

【最重要：绝不能像本尊】
1. 假身份是另一个人：性别、年龄、职业、国籍/城市、成长经历、社交圈、说话方式都可以和本尊不同；可以男扮女、女扮男，也可以是年纪大/小、任何职业、任何国家的人。不要默认照搬本尊的性别、城市、学校、职业、爱好或圈子。
${relationRule}
3. 本尊资料和世界观只用来【避开】和判断时代背景，不是拿来照抄的素材。不要从里面挑地名、学校、职业、爱好、口癖安到小号身上；不要用「只有他们才懂」的破绽。
【仅供避开的本尊资料】
${avoidInfo}
【本尊与${who}的关系（仅供了解，不可写进小号资料）】${owner.relationship || '未说明'}
【世界观背景（只取时代/社会氛围，不取本尊私人设定）】
${wbText || '（暂无额外设定，按现代日常社会即可）'}
${purposeBlock}

【资料要求】
- gender：只能是"男"或"女"，独立选择；不要因为本尊是男/女就跟着一样。
${nameLine}
- age：18~65的整数；occupation：普通职业/身份；country、city：任意国家/城市（中国或外国都行），要和年龄、职业、语言自然匹配。
- identity：一句话对外身份（年龄+职业/生活状态+所在城市，例如"27岁，在成都做咖啡店店员的女生"；外国人就写清哪国人）。
- source：普通加人渠道（如"同城拼单群""朋友推的名片""刷到帖子"），不能指向本尊的圈子。
- intro：好友验证消息，≤30字。按「这次加人的真实目的」自己编一条合适的由头——可以是找人聊天、问事、想认识、朋友介绍、看到帖子/群聊等，不一定只是打招呼；要像这个假身份自己会说的话，不要用固定模板，不能暴露本尊和真实目的，不能有本尊相关线索。
- greeting：通过后主动发的第一句，≤35字；顺着你编的验证消息和真实目的自然地接下去，不一定是「嗨，我是XX，刚加上～」，带自己名字就行，不要复述完整身份，不要套模板。
- coverPersona：3~5句小号独立人设（性格、说话习惯、日常、对对方只是初识好奇）；不能提到本尊、不能像认识对方。
- purposeKey：可填上面参考方向里的 key；如果是你自己临时想的目的就填"custom"。purpose：用你自己的一句话写清这个号加对方的真实目的（不写死、不限格式）；approach：一句话写后续怎么慢慢靠近对方，不能露破绽。
- tellSign：一个不起眼的小说话习惯（如句尾爱带某个语气词），不能和本尊相同，也不能指向本尊。
${biReq}
只输出 JSON，不要解释：{"gender":"男|女","name":"2~6字网名","age":28,"occupation":"...","country":"...","city":"...","identity":"一句话对外身份","source":"...","intro":"按目的自己编的验证消息","greeting":"顺着目的接的第一句","coverPersona":"3~5句独立人设","purposeKey":"custom","purpose":"真实目的（自己写）","approach":"后续怎么靠近","tellSign":"不起眼的小习惯"${bi ? ',"identityZh":"对外身份中文翻译","introZh":"验证消息中文翻译","greetingZh":"问候中文翻译"' : ''}}`;
            const text = await callModel(sys, '按伪装要求设计一个完全独立的陌生人假身份，只输出 JSON。');
            const d = parseJsonObject(text);
            if (!d) return fallback;
            const fb = fallback;
            const gender = parseGenderValue(d.gender) || fb.gender;
            const cleanedName = cleanAltName(d.name, owner, finalTier);
            const exactRealName = finalTier && [owner.name, owner.realName, owner.remarkName]
                .map(x => String(x == null ? '' : x).trim()).some(x => x && x === cleanedName);
            const nameRejected = !cleanedName || looksLikeRealPersonName(cleanedName) || exactRealName;
            const name = nameRejected ? fb.name : cleanedName;
            /* 最后一档的名字本来就故意带本尊线索：校验其它文案时先把名字本身排除掉 */
            const stripAllowedName = (s) => finalTier ? String(s == null ? '' : s).split(name).join('') : s;
            /* 模型起了真名被换成网名时，验证消息/问候/人设里提到的原名也一起换掉，免得对不上 */
            const swapRejectedName = (v) => (nameRejected && cleanedName) ? String(v == null ? '' : v).split(cleanedName).join(name) : v;
            const cleanText = (v, fbVal, max) => {
                const s = String(swapRejectedName(v) == null ? '' : swapRejectedName(v)).trim().slice(0, max);
                return s && !leaksOwner(stripAllowedName(s), owner, tell) ? s : fbVal;
            };
            const identity = cleanText(d.identity || d.hint, fb.hint, 120);
            const ageNum = Math.max(18, Math.min(70, Number(d.age) || fb.age));
            const job = cleanText(d.occupation, fb.occupation, 20);
            const country = cleanText(d.country, fb.country, 12);
            const city = cleanText(d.city, fb.city, 16);
            const source = cleanText(d.source, fb.source, 20);
            const intro = cleanText(d.intro, fb.intro, 120);
            const greeting = cleanText(d.greeting, fb.greeting, 200);
            const coverPersona = cleanText(d.coverPersona, fb.coverPersona, 500);
            const pKey = (d.purposeKey && ALT_PURPOSES[d.purposeKey]) ? d.purposeKey : 'custom';
            const pBase = ALT_PURPOSES[pKey] || ALT_PURPOSES.custom;
            let purpose = String(d.purpose || '').trim().slice(0, 160);
            if (!purpose || leaksOwner(stripAllowedName(purpose), owner, tell)) purpose = (givenPurpose && !leaksOwner(stripAllowedName(givenPurpose), owner, tell)) ? givenPurpose.slice(0, 160) : (fb.purpose || pBase.goal);
            let approach = String(d.approach || '').trim().slice(0, 200);
            if (!approach || leaksOwner(stripAllowedName(approach), owner, tell)) approach = fb.approach || pBase.approach;
            let tellSign = String(d.tellSign || '').trim().slice(0, 60);
            if (!tellSign || leaksOwner(stripAllowedName(tellSign), owner, tell)) tellSign = fb.tellSign;
            const introZh = bi ? cleanText(d.introZh, fb.introZh || '', 120) : '';
            const greetingZh = bi ? cleanText(d.greetingZh, fb.greetingZh || '', 200) : '';
            /* 整体再过一遍：生成结果只要撞了本尊任何明显线索，就整份回退到安全的兜底资料 */
            if (leaksOwner(stripAllowedName([identity, intro, greeting, coverPersona, job, city, country, source].join(' ')), owner, tell)) {
                return Object.assign({}, fb, { gender, name, avatar: makeAltDefaultAvatar(), altAllowOwnerClue: finalTier, altNameTier: tier.level });
            }
            return {
                gender, name, age: ageNum, occupation: job, country, city, source,
                hint: identity, identity, intro, greeting, greetingZh, introZh,
                coverPersona, purposeKey: pKey, purpose, approach, tellSign,
                avatar: makeAltDefaultAvatar(),
                altAllowOwnerClue: finalTier, altNameTier: tier.level
            };
        } catch (e) {
            return fallback;
        }
    }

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
            asked: '你叫TA开小号',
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
        const reason = opts.reason || 'curious';
        const gender = normalizeAltGender(opts.gender, owner, opts.seed || now);
        const name = cleanAltName(opts.name, owner, !!opts.altAllowOwnerClue) || pickFakeName(owner, gender);
        const purpose = purposeForReason(reason, opts);
        const hint = String(opts.personaHint || opts.identity || opts.hint || '').trim().slice(0, 120) || pickOne(HINTS);
        const source = String(opts.source || opts.via || '').trim().slice(0, 24);
        const greetingInput = String(opts.greeting || '').trim().slice(0, 200);
        const greeting = greetingInput || pickPurposeGreeting(purpose.key, name);
        const req = {
            id: 'altr_' + now + '_' + Math.floor(Math.random() * 1000),
            ownerId: owner.id,
            ownerName: displayNameOf(owner),
            name,
            altAllowOwnerClue: !!opts.altAllowOwnerClue,
            altNameTier: opts.altNameTier || '',
            altNameHandleV1: true,
            gender,
            age: Number(opts.age) || 0,
            occupation: String(opts.occupation || '').trim().slice(0, 24),
            country: String(opts.country || '').trim().slice(0, 16),
            city: String(opts.city || '').trim().slice(0, 20),
            source,
            via: source,
            avatar: makeAltDefaultAvatar(),
            reason,
            personaHint: hint,
            coverPersona: String(opts.coverPersona || '').trim().slice(0, 500) || buildAltCoverPersona({ name, hint, age: opts.age, occupation: opts.occupation, country: opts.country, city: opts.city }),
            tellSign: opts.tellSign || pickOne(TELLS),
            personaAppend: opts.personaAppend || '',
            intro: String(opts.intro || '').trim().slice(0, 120) || pickPurposeIntro(purpose.key),
            /* 双语模式：验证消息的外语原文 + 中文翻译，以及通过后第一句问候 */
            introZh: String(opts.introZh || '').trim().slice(0, 120),
            greeting,
            greetingZh: String(opts.greetingZh || '').trim().slice(0, 200),
            purposeKey: purpose.key,
            purpose: purpose.goal,
            approach: purpose.approach,
            selfRevealDays: Number(opts.selfRevealDays != null ? opts.selfRevealDays : cfg.selfRevealDays) || 0,
            status: 'pending',
            createdAt: now,
            fromChat: !!opts.fromChat,
            altDisguiseV2: true
        };
        requests().push(req);
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return req;
    }

    /* 角色自己用小号加人：先生成一个完全独立的陌生人假身份，没有 API 时走安全兜底 */
    async function createAltRequestSmart(ownerId, opts) {
        opts = opts || {};
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (!owner) return null;
        let profile = null;
        /* 只有已经带齐整套独立身份资料（如外部预生成）才跳过生成 */
        if (!opts.name || !opts.gender || !opts.personaHint || !opts.intro || !opts.coverPersona) {
            /* 搭车式开小号（noApi）：资料随回复一起带出，缺的用本地素材池补齐，绝不再调一次模型 */
            if (opts.noApi) {
                profile = makeCoverProfile(owner, opts.reason || 'contentJudge', {
                    purposeKey: opts.purposeKey, purposeHint: opts.purposeHint || opts.purpose,
                    approachHint: opts.approachHint || opts.approach, judgeWhy: opts.judgeWhy, seed: opts.seed,
                    gender: opts.gender, name: opts.name
                });
            } else {
                profile = await generateAltProfile(owner, opts.reason || 'curious', {
                    purposeKey: opts.purposeKey, purposeHint: opts.purposeHint || opts.purpose,
                    approachHint: opts.approachHint || opts.approach, judgeWhy: opts.judgeWhy, seed: opts.seed
                });
            }
        }
        const cfg = config();
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        if (opts.fromChat && (pendingOf(ownerId).length || usedSlots(ownerId) >= max)) return null;
        const pick = (a, b) => (a != null && a !== '') ? a : b;
        const allowClue = opts.altAllowOwnerClue != null ? !!opts.altAllowOwnerClue : !!(profile && profile.altAllowOwnerClue);
        const nameTier = opts.altNameTier || (profile && profile.altNameTier) || '';
        return createAltRequest(ownerId, Object.assign({}, opts, {
            altAllowOwnerClue: allowClue,
            altNameTier: nameTier,
            name: cleanAltName(opts.name, owner, allowClue) || (profile && profile.name) || undefined,
            gender: parseGenderValue(opts.gender) || (profile && profile.gender) || undefined,
            age: pick(opts.age, profile && profile.age),
            occupation: pick(opts.occupation, profile && profile.occupation),
            country: pick(opts.country, profile && profile.country),
            city: pick(opts.city, profile && profile.city),
            source: pick(opts.source, profile && profile.source),
            personaHint: pick(opts.personaHint, profile && profile.hint),
            coverPersona: pick(opts.coverPersona, profile && profile.coverPersona),
            purposeKey: pick(opts.purposeKey, profile && profile.purposeKey),
            purpose: pick(opts.purpose || opts.purposeHint, profile && profile.purpose),
            approach: pick(opts.approach || opts.approachHint, profile && profile.approach),
            tellSign: pick(opts.tellSign, profile && profile.tellSign),
            intro: pick(opts.intro, profile && profile.intro),
            introZh: pick(opts.introZh, profile && profile.introZh) || '',
            greeting: pick(opts.greeting, profile && profile.greeting) || '',
            greetingZh: pick(opts.greetingZh, profile && profile.greetingZh) || '',
            avatar: pick(opts.avatar, profile && profile.avatar)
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
            age: req.age,
            occupation: req.occupation,
            country: req.country,
            city: req.city,
            source: req.source,
            coverPersona: req.coverPersona,
            purposeKey: req.purposeKey,
            purpose: req.purpose,
            approach: req.approach,
            greeting: req.greeting,
            greetingZh: req.greetingZh,
            personaAppend: req.personaAppend,
            hint: req.personaHint,
            tell: req.tellSign,
            reason: req.reason,
            allowOwnerClue: !!req.altAllowOwnerClue,
            nameTier: req.altNameTier || ''
        });
        if (!alt) return null;
        alt.altRequestId = req.id;
        alt.altSelfRevealDays = req.selfRevealDays;
        alt.altCreatedAt = req.createdAt;
        alt.altGreeting = req.greeting || '';
        alt.altGreetingZh = req.greetingZh || '';
        giveAltIntro(alt);
        /* 刚通过就重置冷却，免得立刻又冒一个申请 */
        const _owner = (db.characters || []).find(c => c.id === req.ownerId);
        if (_owner) { _owner.altLastTryAt = Date.now(); _owner.altJudgeAt = Date.now(); }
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
        /* 忽略后也重新计算 24 小时冷却，别刚划掉又马上来一个新申请 */
        const _owner = (db.characters || []).find(c => c.id === req.ownerId);
        if (_owner) _owner.altJudgeAt = Date.now();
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
    function buildAltCoverPersona(o) {
        o = o || {};
        const name = String(o.name || o.fakeName || 'TA').trim();
        let p = String(o.coverPersona || '').trim();
        if (!p) {
            const bits = [];
            if (o.age) bits.push(`${o.age}岁`);
            if (o.country && o.country !== '中国') bits.push(`${o.country}人`);
            else if (o.city) bits.push(`${o.city}人`);
            if (o.occupation) bits.push(`做${o.occupation}`);
            p = bits.length
                ? `你是「${name}」，${bits.join('，')}。你有自己的生活和社交圈，和对方只是刚认识的陌生人。`
                : `你是「${name}」，${o.hint || o.personaHint || '一个普通人'}。你有自己的生活和社交圈，和对方只是刚认识的陌生人。`;
        }
        return p + '\n[身份隔离] 你现在对外就是「' + name + '」这个人，不是本尊的复刻：说话方式、常识、经历都按这个人设来；不要使用本尊的口头禅、标点习惯或任何本尊的真实经历。被问到本尊相关的人/事/地点时，按一个不知情的陌生人自然反应。';
    }
    function createAltSession(ownerId, opts = {}) {
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (!owner) return null;
        const side = opts.side === 'theirs' ? 'theirs' : 'mine';
        const now = Date.now();
        const ownerName = owner.remarkName || owner.name || owner.realName || '未命名';
        const gender = side === 'theirs'
            ? normalizeAltGender(opts.gender, owner, opts.seed || now)
            : normalizeGender(opts.gender, owner);
        const fake = cleanAltName(opts.fakeName, owner, !!opts.allowOwnerClue) || pickFakeName(owner, gender);
        const reason = opts.reason || (side === 'theirs' ? 'blocked' : 'curious');
        const purpose = side === 'theirs'
            ? purposeForReason(reason, { purposeKey: opts.purposeKey, purpose: opts.purpose, approach: opts.approach })
            : { key: '', goal: '', approach: '' };
        const theirCover = side === 'theirs'
            ? buildAltCoverPersona({
                name: fake, coverPersona: opts.coverPersona, hint: opts.hint,
                age: opts.age, occupation: opts.occupation, country: opts.country, city: opts.city
            })
            : '';
        const alt = {
            id: 'alt_' + now + '_' + Math.floor(Math.random() * 1000),
            altOf: owner.id,
            altSide: side,
            altCreatedAt: now,
            name: side === 'theirs' ? fake : ownerName,
            altAllowOwnerClue: side === 'theirs' ? !!opts.allowOwnerClue : undefined,
            altNameTier: side === 'theirs' ? (opts.nameTier || '') : undefined,
            altNameHandleV1: side === 'theirs' ? true : undefined,
            realName: side === 'theirs' ? fake : (owner.realName || ownerName),
            avatar: side === 'theirs' ? makeAltDefaultAvatar() : (String(owner.avatar || '').trim() ? owner.avatar : makeAltDefaultAvatar()),
            myAvatar: side === 'mine' ? (opts.fakeAvatar || makeAltAvatar(opts.myName || '新朋友', gender)) : (owner.myAvatar || 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg'),
            /* 关键：TA 的小号必须是独立假人格，绝不能继承本尊人设（旧版会直接复制 owner.persona，一开口就露馅） */
            persona: side === 'theirs' ? theirCover : (owner.persona || ''),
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
            altCoverPersona: theirCover,
            altAge: side === 'theirs' ? (Number(opts.age) || 0) : 0,
            altOccupation: side === 'theirs' ? String(opts.occupation || '') : '',
            altCountry: side === 'theirs' ? String(opts.country || '') : '',
            altCity: side === 'theirs' ? String(opts.city || '') : '',
            altSource: side === 'theirs' ? String(opts.source || '') : '',
            altPurposeKey: purpose.key,
            altPurpose: purpose.goal,
            altApproach: purpose.approach,
            altTellSign: opts.tell || TELLS[Math.floor(Math.random() * TELLS.length)],
            altReason: reason,
            altExposed: false,
            altStickerEnabled: false,
            altDisguiseV2: side === 'theirs' ? true : undefined,
            /* TA 的小号继承本尊的双语聊天模式：本尊说外语，小号接近时也用同一套双语 */
            bilingualModeEnabled: side === 'theirs' ? !!owner.bilingualModeEnabled : false,
            bilingualBubbleStyle: side === 'theirs' ? (owner.bilingualBubbleStyle || 'under') : 'under',
            koreanModeEnabled: false
        };
        if (side === 'theirs' && alt.altPersonaAppend) {
            alt.persona = (alt.persona ? alt.persona + '\n' : '') + '[小号设定]' + alt.altPersonaAppend;
        }
        db.characters.push(alt);
        return alt;
    }

    /* TA 开小号来加我：落一条自然的第一句话，不再报户口式念一遍身份 */
    function giveAltIntro(alt) {
        if (!alt || !alt.history) alt.history = [];
        if (alt.history.length) return;
        let opener = '';
        const greeting = String(alt.altGreeting || '').trim();
        if (alt.bilingualModeEnabled && greeting) {
            const speaker = alt.realName || alt.name || 'TA';
            const zh = String(alt.altGreetingZh || '').trim();
            const foreign = greeting;
            opener = zh
                ? `[${speaker}的消息：${foreign}「${zh}」]`
                : `[${speaker}的消息：${foreign}]`;
        } else {
            opener = greeting || `嗨，我是${alt.name || '新朋友'}，${alt.altSource ? '从' + alt.altSource + '看到你，' : '刚好看到你，'}来打个招呼～`;
        }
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

        /* 固定条件都不命中时不再单独调模型判定：改为正常聊天回复时在提示词里顺带询问，由角色自己在回复里决定 */
        return null;
    }

    /* ===== 角色换陌生身份来加你：跟正常回复「搭车」，不额外调用模型 =====
       触发条件和频率照糯叽叽：被用户拉黑 / 关系差 / 对方超过 8 小时没理 / 每次评估 2% 纯好奇 / 对方直接叫 TA 开小号。
       评估冷却 20 分钟（被拉黑 5 分钟）；每次尝试的冷却 6h / 12h / 24h / 48h / 96h（被拉黑减半）；同一角色最多 3 个小号。
       平时不提示；触发时在当轮正常聊天提示词末尾附带可选指令，角色真要开就在回复最后多输出一行隐藏的
       [小号申请：{...}]。解析后只是排期，等到点才落好友申请。 */
    const ALT_EVAL_GAP_MS = 20 * 60 * 1000;
    const ALT_EVAL_BLOCKED_GAP_MS = 5 * 60 * 1000;
    const ALT_OFFER_TTL_MS = 60 * 60 * 1000;
    /* 冷却档位不变（照糯叽叽 6h/12h/24h/48h/96h）；名字分档照糯叽叽去掉 blatant，其余四档依次上移：
       第 1 个 veiled（正常陌生人网名，说话习惯会露馅）→ 第 2 个 misdial（加错人的随意网名）→
       第 3 个 crafted（完整编好的陌生人网名）→ 第 4 个起 final（一眼能看出是谁的网名，但绝不能是真名） */
    const ALT_COOLDOWN_LEVELS = [
        { level: 'veiled', cooldownMs: 6 * 3600000 },
        { level: 'misdial', cooldownMs: 12 * 3600000 },
        { level: 'crafted', cooldownMs: 24 * 3600000 },
        { level: 'final', cooldownMs: 48 * 3600000 },
        { level: 'final', cooldownMs: 96 * 3600000 }
    ];
    const ALT_NAME_TIERS = [
        { level: 'veiled', brief: '像一个正常的陌生人：网名像一个普通网友的昵称，但说话习惯、口头禅、熟悉的小细节会暴露你。' },
        { level: 'misdial', brief: '像加错人的陌生号：网名起得比较随意、不起眼，像随手注册或系统默认那种；开场装加错人，笨拙本身就是掩护。' },
        { level: 'crafted', brief: '完整编好的陌生人：网名像一个认真在用社交软件的普通人，配不同的职业、城市、打字习惯，可以长期撑住。' },
        { level: 'final', brief: '最后一个小号，不再装普通陌生人：用一眼就能看出和你有关系的网名（本尊昵称的变体、名字里的字或谐音、只有你俩懂的梗），但绝不能是真名，必须还是网名昵称。' }
    ];
    const ALT_HOSTILE_WORDS = ['敵對', '敌对', '仇人', '前任', '分手', '決裂', '决裂', '討厭', '讨厌', 'hostile', 'enemy'];
    const ALT_ASKED_RE = /(小號|小号|馬甲|马甲|小帳|小账|分身帳|分身账|alt account|vest account|新帳號|新账号|新號|新号|換個號|换个号|換號|换号|另一個號|另一个号|開個號|开个号|重新加我|再加我一次)/i;

    function altDisguiseOf(attemptNo) {
        const n = Math.max(0, Number(attemptNo) || 0);
        const cd = ALT_COOLDOWN_LEVELS[Math.min(n, ALT_COOLDOWN_LEVELS.length - 1)];
        const tier = ALT_NAME_TIERS[Math.min(n, ALT_NAME_TIERS.length - 1)];
        return { level: tier.level, cooldownMs: cd.cooldownMs, brief: tier.brief };
    }
    /* 跟糯叽叽一样：取最后一条用户消息的时间；「叫他开小号」看最近 3 条用户消息 */
    function altUserFacts(chat) {
        const h = Array.isArray(chat && chat.history) ? chat.history : [];
        const users = h.filter(m => m && m.role === 'user');
        const last = users[users.length - 1];
        const lastUserMsgTime = last ? (Number(last.timestamp) || 0) : 0;
        const lastUserText = users.slice(-3).map(m => String(m.content || '')).join(' ');
        return { lastUserMsgTime, lastUserText };
    }
    /* 上一次开小号尝试的时间：已有申请/小号的创建时间，以及上次到点投递时间，取最大 */
    function altLastAttemptAt(ownerId) {
        let t = 0;
        const owner = (db.characters || []).find(c => c.id === ownerId);
        if (owner && Number(owner.altLastTryAt)) t = Number(owner.altLastTryAt);
        (requests() || []).forEach(r => { if (r && r.ownerId === ownerId) t = Math.max(t, Number(r.createdAt) || 0); });
        return t;
    }
    /* 和糯叽叽同一套判定：返回 { reason, attemptNo, disguise } 或 null。
       opts.peek=true 时只读不写（不改评估冷却时间）。 */
    function altOfferDecision(chat, opts) {
        opts = opts || {};
        const now = opts.now != null ? Number(opts.now) : Date.now();
        if (!chat || chat.altOf || chat.blockedByChar) return null;
        const cfg = config();
        if (!cfg.enabled) return null;
        const facts = altUserFacts(chat);
        const asked = ALT_ASKED_RE.test(facts.lastUserText);
        const blocked = !!chat.blockedByMe;
        const gap = blocked ? ALT_EVAL_BLOCKED_GAP_MS : ALT_EVAL_GAP_MS;
        if (!opts.ignoreCooldown && !asked && chat.altJudgeAt && now - Number(chat.altJudgeAt) < gap) return null;
        const mark = () => {
            if (opts.peek) return;
            chat.altJudgeAt = now;
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        };
        if (!(facts.lastUserMsgTime || blocked || asked)) { mark(); return null; }
        if (chat.altPlan) { mark(); return null; }
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        const attemptNo = usedSlots(chat.id);
        if (pendingOf(chat.id).length || attemptNo >= max) { mark(); return null; }
        const disguise = altDisguiseOf(attemptNo);
        if (asked) {
            mark();
            return { reason: 'asked', asked: true, attemptNo, disguise, facts };
        }
        const src = cfg.sources || {};
        const lastAttemptAt = altLastAttemptAt(chat.id);
        const cooldown = (blocked && src.blocked) ? disguise.cooldownMs / 2 : disguise.cooldownMs;
        if (lastAttemptAt && now - lastAttemptAt < cooldown) { mark(); return null; }
        const relText = [chat.relationship, chat.charToUserRelationship, chat.status].filter(Boolean).join(' ').toLowerCase();
        let reason = '';
        if (blocked && src.blocked) reason = 'blocked';
        else if (src.hostile && ALT_HOSTILE_WORDS.some(w => relText.indexOf(w) >= 0)) reason = 'hostile';
        else if (src.ghosted && facts.lastUserMsgTime && now - facts.lastUserMsgTime >= (Number(cfg.ghostedFloorHours) || 8) * 3600000) reason = 'ghosted';
        else if (src.curious && Math.random() < (Number(cfg.curiosityP) || 0.02)) reason = 'curious';
        mark();
        return reason ? { reason, asked: false, attemptNo, disguise, facts } : null;
    }
    function hasSpecialSituation(chat) {
        const d = altOfferDecision(chat, { peek: true });
        return d ? d.reason : '';
    }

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

/* 兼容旧调用：只看这轮会不会触发（只读，不写冷却） */
    function altOfferEligible(chat) {
        const d = altOfferDecision(chat, { peek: true });
        return d ? d.reason : '';
    }

    /* 正常聊天提示词里附带的小号段：只在被拉黑 / 关系差 / 8小时没理 / 2%好奇 / 被点名开小号 时出现 */
    function buildInlineAltPrompt(chat) {
        const d = altOfferDecision(chat);
        if (!d) return '';
        const who = chat.myName || '对方';
        chat.altOfferAt = Date.now();
        chat.altOfferReason = d.reason;
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        const reasonText = ({
            asked: `${who}刚刚在这段对话里亲口叫你开一个小号去加${who}——这一轮就照做，下面那行隐藏申请这次不是可选的。你可以在可见回复里吐槽、逗${who}或装作不情愿，但绝不能透露新账号的昵称、身份或破绽。`,
            blocked: `你已经被${who}拉黑了：用本尊账号发什么${who}都收不到，注册一个新账号是唯一还能联系到${who}的通道。你心里其实已经想过这件事，倾向于去做——除非以你的性格实在拉不下脸、宁愿一直沉默。`,
            hostile: `你和${who}的关系已经差到，用本尊身份说什么都会被往最坏处想。你可能会想换个陌生人身份去试试。`,
            ghosted: `${who}已经超过8小时没理你了（不是拉黑，只是安静）。你想知道是${who}在躲你，还是对谁都这样，可能会想换个陌生身份去问一句。`,
            curious: `没什么事，一切正常。你只是突然有点好奇${who}面对陌生人是什么样子。`
        })[d.reason] || '';
        const tail = d.reason === 'asked'
            ? `【这一轮必须做】在回复最后单独加一行隐藏申请（${who}看不见，不会显示在聊天里；不要写进正文、旁白或思考过程里）：`
            : `【只有真的决定开，才在回复最后单独加一行（${who}看不见，不会显示在聊天里；不要写进正文、旁白或思考过程里）】`;
        const opt = d.reason === 'asked'
            ? `- 这次必须输出这一行，不能省略；昵称、身份、破绽都不能在正文里透露。`
            : `- 不是非做不可，大多数时候你都不会做；只有此刻在这段对话里真的觉得像你会干的事才做。不想开就完全忽略这一段，正常回复，不要输出任何多余的字，也绝不能在正文里提到小号、陌生号或这件事。`;
        const finalTier = d.disguise.level === 'final';
        const identityRule = finalTier
            ? `- 这是你最后一个小号，不再装成和${who}毫无关系的陌生人：name 要一眼就能看出和你有关系，用网名/昵称的方式（本尊昵称的变体、名字里的字或谐音、只有你俩懂的梗）；但绝不能直接用「姓+名」结构的本名，也不能只把本尊真名搬上去，必须仍然是网名昵称。其它资料可以仍和本尊不同。`
            : `- 这是你换了陌生身份去加${who}：性别、年龄、职业、城市、性格都可以和本尊不同；不能带本尊的姓名、城市、学校、职业、爱好、宠物、共同经历，也不能有只有你俩才懂的梗；绝不能暴露你是本尊。`;
        const nameRule = finalTier
            ? `- name 必须是2~6个字的网名昵称，这一档要一眼看出和你有关系，但绝不能是「姓+名」结构的真名，也不能是「阿X」「小X」「老X」「X姨」「X姐」这类称呼；不能和通讯录重名，不能带「小号」「测试」。`
            : `- name 必须是2~6个字的网名昵称（像普通网友自己起的昵称），绝不是「姓+名」结构的真名，也不能是「阿X」「小X」「老X」「X姨」「X姐」这类称呼；不能含本尊名字里的任何字，不能和通讯录重名，不能带「小号」「测试」。`;
        return `\n\n[system: 这一段${who}看不到，也不会出现在聊天里。
${reasonText}
${opt}
${tail}
[小号申请：{"why":"为什么想开","name":"2~6字网名","gender":"男或女","age":26,"occupation":"职业","country":"国家","city":"城市","identity":"一句话对外身份","source":"普通加人渠道","intro":"好友验证消息，≤30字","greeting":"通过后第一句，≤35字","coverPersona":"3~5句小号独立人设","tell":"一个不起眼的小习惯","purpose":"你真正想达到什么","approach":"打算怎么靠近或试探"}]
${identityRule}
- 伪装程度参考：${d.disguise.brief}
${nameRule}
- intro 和 greeting 按你这次的真实目的自己编，不要套「可以交个朋友吗」之类的模板。]`;
    }

    /* 把模型在回复里顺带给出的资料过一遍校验；缺的/不合格的用本地素材池补齐，不再额外调模型 */
    function buildInlineAltPrecomputed(owner, d) {
        d = d || {};
        const tellInfo = ownerTellInfo(owner);
        const fb = makeCoverProfile(owner, 'contentJudge', { purpose: d.purpose, approach: d.approach });
        const tier = altDisguiseOf(usedSlots(owner.id));
        const finalTier = tier.level === 'final';
        const cleanedName = cleanAltName(d.name, owner, finalTier);
        const exactRealName = finalTier && [owner.name, owner.realName, owner.remarkName]
            .map(x => String(x == null ? '' : x).trim()).some(x => x && x === cleanedName);
        const nameRejected = !cleanedName || looksLikeRealPersonName(cleanedName) || exactRealName;
        const name = nameRejected ? ((finalTier && pickRecognizableNetName(owner)) || fb.name) : cleanedName;
        const swapName = (v) => (nameRejected && cleanedName) ? String(v == null ? '' : v).split(cleanedName).join(name) : v;
        /* 最后一档的名字本来就故意带本尊线索：校验其它文案时先把名字本身排除掉 */
        const stripAllowedName = (s) => finalTier ? String(s == null ? '' : s).split(name).join('') : s;
        const pick = (v, fbVal, max) => {
            const s = String(swapName(v) == null ? '' : swapName(v)).trim().slice(0, max);
            return s && !leaksOwner(stripAllowedName(s), owner, tellInfo) ? s : fbVal;
        };
        const gender = parseGenderValue(d.gender) || fb.gender;
        const age = Math.max(18, Math.min(70, Number(d.age) || fb.age));
        const occupation = pick(d.occupation, fb.occupation, 24);
        const country = pick(d.country, fb.country, 16);
        const city = pick(d.city, fb.city, 20);
        const source = pick(d.source, fb.source, 24);
        const identity = pick(d.identity || d.hint || d.personaHint, fb.hint, 120);
        const intro = pick(d.intro, fb.intro, 120);
        const greeting = pick(d.greeting, fb.greeting, 200);
        const coverPersona = pick(d.coverPersona || d.persona, fb.coverPersona, 500);
        let tellSign = pick(d.tell || d.tellSign, fb.tellSign, 60);
        let purpose = String(d.purpose || '').trim().slice(0, 160);
        if (!purpose || leaksOwner(stripAllowedName(purpose), owner, tellInfo)) purpose = fb.purpose;
        let approach = String(d.approach || '').trim().slice(0, 200);
        if (!approach || leaksOwner(stripAllowedName(approach), owner, tellInfo)) approach = fb.approach;
        if (leaksOwner(stripAllowedName([identity, intro, greeting, coverPersona, occupation, city, country, source].join(' ')), owner, tellInfo)) {
            return Object.assign({}, fb, { name, gender, noApi: true, altAllowOwnerClue: finalTier, altNameTier: tier.level });
        }
        return {
            name, gender, age, occupation, country, city, source,
            personaHint: identity, coverPersona, tellSign,
            intro, greeting, introZh: '', greetingZh: '',
            purposeKey: 'custom', purpose, approach,
            avatar: makeAltDefaultAvatar(), noApi: true,
            altAllowOwnerClue: finalTier, altNameTier: tier.level
        };
    }

    function handleInlineAltPayload(chat, payload) {
        if (!chat) return false;
        let d = null;
        try { d = JSON.parse(payload); } catch (e) { return false; }
        if (!d || typeof d !== 'object') return false;
        const cfg = config();
        const offerAt = Number(chat.altOfferAt) || 0;
        chat.altOfferAt = 0;
        /* 只有本轮确实附带了小号提示才认；平时模型自己乱编的隐藏行直接忽略 */
        if (!offerAt || Date.now() - offerAt > ALT_OFFER_TTL_MS) return false;
        if (!cfg.enabled || chat.altOf || chat.blockedByChar) return false;
        if (chat.altPlan) return false;
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        if (usedSlots(chat.id) >= max) return false;
        if (pendingOf(chat.id).length) return false;
        const pre = buildInlineAltPrecomputed(chat, d);
        const why = String(d.why || '').trim().slice(0, 160) || pre.purpose;
        const tr = chat.altOfferReason;
        chat.altOfferReason = '';
        const triggerReason = ['blocked', 'hostile', 'ghosted', 'curious', 'asked'].indexOf(tr) >= 0 ? tr : 'curious';
        const ok = scheduleAltPlan(chat, triggerReason, {
            judgeWhy: why, purposeKey: 'custom', purposeHint: pre.purpose, approachHint: pre.approach, precomputed: pre,
            immediate: triggerReason === 'asked'
        });
        if (ok) {
            chat.altJudgeAt = Date.now();
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        }
        return ok;
    }

    /* 从 AI 回复里摘掉隐藏的 [小号申请：{...}]：永远不显示在气泡/历史里，有效才转成排期 */
    function consumeInlineAltTag(chat, text) {
        if (typeof text !== 'string' || !text) return text;
        const openRe = /\[(?:小号申请|开小号)\s*[:：]\s*/g;
        if (!openRe.test(text)) return text;
        openRe.lastIndex = 0;
        let out = '', i = 0, handled = false, m;
        while ((m = openRe.exec(text))) {
            out += text.slice(i, m.index);
            const p = m.index + m[0].length;
            let payload = null, end = -1;
            if (text[p] === '{') {
                let depth = 0, inStr = false, esc = false;
                for (let q = p; q < text.length; q++) {
                    const ch = text[q];
                    if (inStr) {
                        if (esc) esc = false;
                        else if (ch === '\\') esc = true;
                        else if (ch === '"') inStr = false;
                        continue;
                    }
                    if (ch === '"') { inStr = true; continue; }
                    if (ch === '{') depth++;
                    else if (ch === '}') { depth--; if (depth === 0) { payload = text.slice(p, q + 1); end = q + 1; break; } }
                }
            }
            if (payload != null) {
                let e = end;
                while (e < text.length && /\s/.test(text[e])) e++;
                if (text[e] === ']' || text[e] === '］') e++;
                if (!handled) {
                    handled = true;
                    try { handleInlineAltPayload(chat, payload); } catch (err) { }
                }
                i = e;
                openRe.lastIndex = e;
                continue;
            }
            let e2 = text.indexOf(']', p);
            if (e2 < 0) e2 = text.indexOf('\n', p);
            if (e2 < 0) e2 = text.length; else e2 += 1;
            i = e2;
            openRe.lastIndex = e2;
        }
        out += text.slice(i);
        if (chat) chat.altOfferAt = 0;
        return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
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
        try { if (typeof currentChatId !== 'undefined' && currentChatId === alt.id) syncSuspectEntry(alt.id, 'private'); } catch (e) { }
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
        const immediate = !!(extra && extra.immediate);
        char.altPlan = Object.assign({
            reason: reason || 'curious',
            madeAt: Date.now(),
            at: immediate ? Date.now() : Date.now() + planDelayMs()
        }, extra || {});
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return true;
    }

    /* 到点时再看一眼：当时那个理由现在还成立吗（吵完架、被冷落这类会过时） */
    function planReasonStillValid(char, reason, plan) {
        const now = Date.now();
        const h = char.history || [];
        if (reason === 'contentJudge' || reason === 'curious' || reason === 'rumor' || reason === 'asked') return true;
        if (reason === 'blocked') return !!char.blockedByMe;
        if (reason === 'released') return !!(char.blockReleasedAt && now - char.blockReleasedAt < 7 * 86400000);
        if (reason === 'hostile') {
            const rel = [char.relationship, char.charToUserRelationship, char.status].filter(Boolean).join(' ').toLowerCase();
            return ALT_HOSTILE_WORDS.some(w => rel.indexOf(w) >= 0);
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
        if (reason === 'ghosted') {
            const facts = altUserFacts(char);
            return !!(facts.lastUserMsgTime && now - facts.lastUserMsgTime >= (Number(config().ghostedFloorHours) || 8) * 3600000);
        }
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
        if (!planReasonStillValid(char, plan.reason, plan)) return false;
        /* 被拉黑后门外动作派来的小号（blocked + precomputed）本来就来自被拉黑的人，放行 */
        if (char.blockedByMe && !(plan.reason === 'blocked' && plan.precomputed)) return false;
        const max = Math.max(1, Number(cfg.maxAttempts) || 3);
        if (usedSlots(char.id) >= max) return false;
        if (pendingOf(char.id).length) return false;
        if (SPAWNING.has(char.id)) return false;
        char.altLastTryAt = Date.now();
        char.altJudgeAt = Date.now();
        SPAWNING.add(char.id);
        const opts = { reason: plan.reason, fromChat: true };
        if (plan.judgeWhy) opts.judgeWhy = plan.judgeWhy;
        if (plan.purposeKey) opts.purposeKey = plan.purposeKey;
        if (plan.purposeHint) opts.purposeHint = plan.purposeHint;
        if (plan.approachHint) opts.approachHint = plan.approachHint;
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
            /* 正和本尊聊着，就先压着，过几分钟再说（你直接叫TA开小号的不压，当轮就送） */
            if (typeof currentChatId !== 'undefined' && currentChatId === char.id && char.altPlan.reason !== 'asked') {
                char.altPlan.at = now + (4 + Math.floor(Math.random() * 6)) * 60 * 1000;
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                continue;
            }
            if (deliverPlan(char)) any = true;
            else if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        }
        return any;
    }

    /* 角色自己开小号来加你：不额外调模型。要不要开的询问已经搭在正常聊天提示词里（buildInlineAltPrompt），
       模型在回复里带出隐藏的 [小号申请：{...}] 后由 consumeInlineAltTag 排期；这里只负责到点投递和自曝收场。 */
    const SPAWNING = new Set();
    function maybeAutoSpawn(charId) {
        const cfg = config();
        if (!cfg.enabled) return false;
        /* 先处理「潜伏到期自己收场」 */
        (db.characters || [])
            .filter(c => c && c.altSide === 'theirs' && !c.altExposed && Number(c.altSelfRevealDays) > 0)
            .forEach(c => maybeSelfReveal(c));
        /* 再看有没有到点的排期 */
        try { deliverDuePlans(); } catch (e) { }
        return false;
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
        try { syncSuspectEntry(altId, 'private'); } catch (e) { }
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
        try { repairMineAltAvatars(); } catch (e) { }
    }

    /* 大号头像改过之后：聊天列表/聊天页不用刷新页面也能马上跟上 */
    function syncMineAltAvatarsNow() {
        if (document.hidden) return;
        try { repairMineAltAvatars(); } catch (e) { }
    }
    try {
        setInterval(syncMineAltAvatarsNow, 4000);
        window.addEventListener('focus', syncMineAltAvatarsNow);
        window.addEventListener('pageshow', syncMineAltAvatarsNow);
    } catch (e) { }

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

    /* 同步底部功能栏「识破」入口：只在还没识破的角色小号私聊里显示 */
    function syncSuspectEntry(overrideId, overrideType) {
        const btn = document.getElementById('alt-expose-btn');
        if (!btn) return;
        const cid = (overrideId !== undefined) ? overrideId : (typeof currentChatId !== 'undefined' ? currentChatId : '');
        const ctype = (overrideType !== undefined) ? overrideType : (typeof currentChatType !== 'undefined' ? currentChatType : '');
        let show = false;
        if (ctype === 'private' && typeof db !== 'undefined' && db) {
            const chat = (db.characters || []).find(c => c.id === cid);
            show = !!(chat && chat.altOf && chat.altSide === 'theirs' && !chat.altExposed);
        }
        const rule = show ? '' : 'hide';
        const changed = btn.dataset.panelRule !== rule;
        btn.dataset.panelRule = rule;
        if (!show) btn.style.display = 'none';
        /* 隐藏项会被分页塞到最后一页；重新显示时搬回「识图」后面，保证在小号聊天第一页就能看到 */
        let moved = false;
        if (show) {
            const anchor = document.getElementById('voice-message-btn');
            if (anchor && anchor.parentNode && anchor.previousElementSibling !== btn) {
                try { anchor.parentNode.insertBefore(btn, anchor); moved = true; } catch (e) { }
            }
        }
        if ((changed || moved) && typeof window.refreshFunctionPanelSwiper === 'function') {
            try { window.refreshFunctionPanelSwiper(); } catch (e) { }
        } else if (changed && show) {
            btn.style.display = '';
        }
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

    /* 底部功能栏「识破」入口：收起功能栏后走原来的选角色弹窗流程 */
    document.addEventListener('click', function (e) {
        const btn = e.target && e.target.closest ? e.target.closest('#alt-expose-btn') : null;
        if (!btn) return;
        const ctype = (typeof currentChatType !== 'undefined') ? currentChatType : '';
        const cid = (typeof currentChatId !== 'undefined') ? currentChatId : '';
        const chat = (ctype === 'private' && typeof db !== 'undefined' && db)
            ? (db.characters || []).find(c => c.id === cid) : null;
        if (!chat || !chat.altOf || chat.altSide !== 'theirs' || chat.altExposed) return;
        e.preventDefault();
        if (typeof showPanel === 'function') { try { showPanel('none'); } catch (err) { } }
        openSuspectModal(cid);
    });

    window.MieAltsUI = { openCreateModal, quickMineFromBanner, openSuspectModal, syncSuspectEntry };

    /* 修复旧版「小号直接继承本尊人设」留下的露馅小号/申请：
       把还在潜伏的小号改成独立假身份，旧的第一句自我介绍如果像在报本尊资料也换成自然问候。 */
    function repairTheirsAltDisguise() {
        if (typeof db === 'undefined' || !db || !Array.isArray(db.characters)) return 0;
        let changed = 0;
        for (const c of db.characters) {
            if (!c || c.altSide !== 'theirs') continue;
            const owner = db.characters.find(x => x && x.id === c.altOf);
            if (!owner) continue;
            if (c.altDisguiseV2) continue;
            if (c.altExposed) { c.altDisguiseV2 = true; changed++; continue; }
            const tell = ownerTellInfo(owner);
            const firstMsg = Array.isArray(c.history) ? c.history.find(m => m && (m.role === 'assistant' || m.role === 'char')) : null;
            const firstText = firstMsg ? String(firstMsg.content || '') : '';
            const personaLeak = !c.altCoverPersona
                || (owner.persona && String(c.persona || '').indexOf(String(owner.persona).slice(0, 80)) >= 0)
                || leaksOwner(String(c.persona || ''), owner, tell);
            const visibleLeak = leaksOwner([c.name, c.altPersonaHint, firstText, c.altGreeting].join(' '), owner, tell)
                || altNameHitsOwner(c.name, owner)
                || (firstMsg && /^你好，我是[\s\S]*可以认识一下吗/.test(firstText));
            if (personaLeak || visibleLeak) {
                const prof = makeCoverProfile(owner, c.altReason || 'curious', { seed: c.id });
                if (prof) {
                    c.name = prof.name;
                    c.realName = prof.name;
                    c.avatar = prof.avatar;
                    c.altGender = prof.gender;
                    c.altAge = prof.age;
                    c.altOccupation = prof.occupation;
                    c.altCountry = prof.country;
                    c.altCity = prof.city;
                    c.altSource = prof.source;
                    c.altPersonaHint = prof.hint;
                    c.altCoverPersona = prof.coverPersona;
                    c.altPurposeKey = prof.purposeKey;
                    c.altPurpose = prof.purpose;
                    c.altApproach = prof.approach;
                    c.altTellSign = prof.tellSign;
                    c.altPersonaAppend = '';
                    c.altGreeting = prof.greeting;
                    c.altGreetingZh = prof.greetingZh || '';
                    c.persona = buildAltCoverPersona(prof);
                    if (firstMsg && (/^你好，我是/.test(firstText) || leaksOwner(firstText, owner, tell) || firstMsg === c.history[0])) {
                        firstMsg.content = prof.greeting;
                        firstMsg.parts = [{ type: 'text', text: prof.greeting }];
                    }
                }
            }
            c.altDisguiseV2 = true;
            changed++;
        }
        for (const r of requests()) {
            if (!r || r.isBigAccount || r.status !== 'pending' || r.altDisguiseV2) continue;
            const owner = db.characters.find(x => x && x.id === r.ownerId);
            if (!owner) continue;
            const tell = ownerTellInfo(owner);
            const oldLeak = !r.coverPersona || !r.greeting
                || leaksOwner([r.name, r.personaHint, r.intro, r.greeting].join(' '), owner, tell)
                || altNameHitsOwner(r.name, owner);
            if (oldLeak) {
                const prof = makeCoverProfile(owner, r.reason || 'curious', { seed: r.id });
                if (prof) {
                    r.name = prof.name;
                    r.gender = prof.gender;
                    r.avatar = prof.avatar;
                    r.personaHint = prof.hint;
                    r.intro = prof.intro;
                    r.introZh = prof.introZh || '';
                    r.greeting = prof.greeting;
                    r.greetingZh = prof.greetingZh || '';
                    r.age = prof.age;
                    r.occupation = prof.occupation;
                    r.country = prof.country;
                    r.city = prof.city;
                    r.source = prof.source;
                    r.via = prof.source;
                    r.coverPersona = prof.coverPersona;
                    r.purposeKey = prof.purposeKey;
                    r.purpose = prof.purpose;
                    r.approach = prof.approach;
                    r.tellSign = prof.tellSign;
                }
            }
            r.altDisguiseV2 = true;
            changed++;
        }
        /* V3：以前已修过独立身份、但验证消息/第一句还是通用招呼模板的，按它自己的目的重写 */
        for (const c of db.characters) {
            if (!c || c.altSide !== 'theirs') continue;
            if (c.altDisguiseV3) continue;
            c.altDisguiseV3 = true;
            if (c.altExposed) continue;
            const pKey = (c.altPurposeKey && ALT_PURPOSES[c.altPurposeKey]) ? c.altPurposeKey : 'custom';
            if (!c.altGreeting || isGenericGreeting(c.altGreeting)) c.altGreeting = pickPurposeGreeting(pKey, c.name);
            const firstMsg = Array.isArray(c.history) ? c.history.find(m => m && (m.role === 'assistant' || m.role === 'char')) : null;
            if (firstMsg) {
                const ft = String(firstMsg.content || '').trim();
                if (!ft || isGenericGreeting(ft)) {
                    firstMsg.content = c.altGreeting;
                    firstMsg.parts = [{ type: 'text', text: c.altGreeting }];
                }
            }
            changed++;
        }
        for (const r of requests()) {
            if (!r || r.isBigAccount || r.status !== 'pending' || r.altDisguiseV3) continue;
            r.altDisguiseV3 = true;
            const pKey = (r.purposeKey && ALT_PURPOSES[r.purposeKey]) ? r.purposeKey : 'custom';
            if (!r.intro || isGenericIntro(r.intro)) r.intro = pickPurposeIntro(pKey);
            if (!r.greeting || isGenericGreeting(r.greeting)) r.greeting = pickPurposeGreeting(pKey, r.name);
            changed++;
        }
        /* V4：小号昵称必须是网友那种网名；以前模型起的「姓+名」真人全名或阿X/小X/老X这类，统一换成网名 */
        for (const c of db.characters) {
            if (!c || c.altSide !== 'theirs' || c.altNameHandleV1) continue;
            c.altNameHandleV1 = true;
            if (c.altExposed) continue;
            const owner = db.characters.find(x => x && x.id === c.altOf);
            if (!owner || c.altAllowOwnerClue || !looksLikeRealPersonName(c.name)) continue;
            const newName = pickFakeName(owner, c.altGender || c.gender);
            if (!newName || newName === c.name) continue;
            const oldName = c.name;
            const swap = (v) => String(v == null ? '' : v).split(oldName).join(newName);
            c.name = newName;
            if (c.realName === oldName) c.realName = newName;
            if (c.remarkName === oldName) c.remarkName = newName;
            if (c.altGreeting) c.altGreeting = swap(c.altGreeting);
            if (c.persona) c.persona = swap(c.persona);
            if (Array.isArray(c.history)) {
                for (const m of c.history) {
                    if (!m) continue;
                    if (typeof m.content === 'string') m.content = swap(m.content);
                    if (Array.isArray(m.parts)) m.parts.forEach(p => { if (p && typeof p.text === 'string') p.text = swap(p.text); });
                }
            }
            changed++;
        }
        for (const r of requests()) {
            if (!r || r.isBigAccount || r.status !== 'pending' || r.altNameHandleV1) continue;
            r.altNameHandleV1 = true;
            const owner = db.characters.find(x => x && x.id === r.ownerId);
            if (!owner || r.altAllowOwnerClue || !looksLikeRealPersonName(r.name)) continue;
            const newName = pickFakeName(owner, r.gender);
            if (!newName || newName === r.name) continue;
            const oldName = r.name;
            const swap = (v) => String(v == null ? '' : v).split(oldName).join(newName);
            r.name = newName;
            ['intro', 'greeting', 'introZh', 'greetingZh', 'coverPersona'].forEach(k => { if (r[k]) r[k] = swap(r[k]); });
            changed++;
        }
        if (changed && typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return changed;
    }

    /* 我用小号去找 TA：这个聊天的对面是本尊大号，所以头像必须用本尊大号当前设置的头像。
       旧数据里 avatar 可能是空的、或者是旧占位值/旧头像（图片失效就显示不出来），
       所以每次都以本尊当前头像为准同步一遍；本尊没设头像时用灰白默认头像兜底，绝不留空。
       小号自己的假身份头像（myAvatar）空了也一并补上。 */
    function repairMineAltAvatars() {
        if (typeof db === 'undefined' || !db || !Array.isArray(db.characters)) return 0;
        let fixed = 0;
        const def = makeAltDefaultAvatar();
        for (const c of db.characters) {
            if (!c || !c.altOf || c.altSide !== 'mine') continue;
            const owner = db.characters.find(x => x && x.id === c.altOf);
            const ownerAv = (owner && typeof owner.avatar === 'string' && owner.avatar.trim()) ? owner.avatar : '';
            const curAv = (typeof c.avatar === 'string') ? c.avatar : '';
            const wantAv = ownerAv || (curAv.trim() ? curAv : def);
            if (c.avatar !== wantAv) { c.avatar = wantAv; fixed++; }
            if (!c.myAvatar || typeof c.myAvatar !== 'string' || !c.myAvatar.trim()) {
                c.myAvatar = makeAltAvatar(c.myName || '新朋友', '女');
                fixed++;
            }
        }
        if (fixed && typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return fixed;
    }

    /* 角色小号（altSide==='theirs'）统一用灰白默认头像：
       旧数据里是粉/蓝底首字头像的，启动和打开时统一切成白灰人形剪影；待处理申请也一起换。 */
    function repairTheirsAltAvatars() {
        if (typeof db === 'undefined' || !db) return 0;
        let fixed = 0;
        const def = makeAltDefaultAvatar();
        if (Array.isArray(db.characters)) {
            for (const c of db.characters) {
                if (!c || c.altSide !== 'theirs') continue;
                if (c.avatar !== def) { c.avatar = def; fixed++; }
            }
        }
        if (Array.isArray(db.altRequests)) {
            for (const r of db.altRequests) {
                if (!r || r.isBigAccount) continue;
                if (r.avatar !== def) { r.avatar = def; fixed++; }
            }
        }
        if (fixed && typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return fixed;
    }

    window.MieAlts = {
        isAltChar, realChars, altCharsOf, ownerOf, displayNameOf, repairMineAltAvatars, repairTheirsAltAvatars, repairTheirsAltDisguise,
        createAltSession, giveAltIntro, maybeAutoSpawn, exposeAlt, pickFakeName,
        createAltRequestSmart, generateAltProfile, inferGender, purposeForReason, ALT_PURPOSES,
        pickPurposeIntro, pickPurposeGreeting, isGenericIntro, isGenericGreeting,
        buildAltCoverPersona, ownerTellInfo, leaksOwner,
        config, patchConfig, requests, pendingRequests, pendingOf, usedSlots,
        createAltRequest, acceptAltRequest, ignoreAltRequest, deleteAltRequest,
        acceptBigAccountPlea, buildInlineAltPrompt, consumeInlineAltTag, hasSpecialSituation, altOfferEligible, altOfferDecision, altUserFacts,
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
        try { repairMineAltAvatars(); } catch (e) { }
        try { repairTheirsAltAvatars(); } catch (e) { }
        try { repairTheirsAltDisguise(); } catch (e) { }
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
                    try { repairMineAltAvatars(); } catch (e) { }
                    try { repairTheirsAltAvatars(); } catch (e) { }
                    try { repairTheirsAltDisguise(); } catch (e) { }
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