/* 语音标记说明：动作音（轻喘/吻）永远可写；环境音（雨声/水声…）是否可写
   取决于角色/全局的环境音开关，关掉时连提示词一起收掉，免得模型写了没素材匹配。 */
/* 角色开了「日记小表情」开关时，写日记可点缀的手绘小表情（与日记正文渲染一一对应） */
function diaryEmotePromptRule() {
    return '这篇日记里可以点缀手绘小表情，它们只表达写这句话时的心情或语气，不改变日记内容，也不要为了用表情硬编情节；只在情绪真的对得上时用，少而自然，整篇最多 1~2 个，没有合适的情绪就不写：写到自己有点气鼓鼓或想吐槽时，在对应句子后面写 {{生气}}；写到自己很无奈、很无语时写 {{黑线}}；写到自己犯困、累了、想睡，或在结尾道晚安时写 {{困}}；写到自己惊讶、激动、想强调一句话时写 {{感叹号}}；写到自己好奇、没想通、有点疑惑时写 {{问号}}。它们会显示成手绘小图标，不要解释这些标记，不要写进标题，也不要用别的表情词。';
}
/* 拉黑规则：只在角色真的被反复冒犯时才会输出 [拉黑我:原因] */
function blockRuleHint(character) {
    if (character.allowBlockMe === false) return '';
    const me = character.myName || '对方';
    return `\n[拉黑]\n只有${me}反复踩你真正不能接受的地方（同一件事你明确拒绝过、TA 还继续，而且你确实生气了），你才可以拉黑 TA：在回复最后单独一行输出 [拉黑我:生气的原因]。拉黑会把 TA 之后的消息全部拒收，是很重的反应，拌嘴、吃醋、普通吵架都不要用。\n`;
}

/* 双语聊天模式兜底指令：不管当前用 UwU、T.T 还是空模板/自定义预设，只要角色开了双语就必须注入 */
function buildBilingualPrivateHint(character) {
    if (!character || !character.bilingualModeEnabled) return '';
    const name = character.realName || character.name || 'TA';
    return `\n\n【双语聊天模式 · 必须遵守】
当你的角色母语不是中文、用外语说话时，每一条普通消息**必须**输出成双语气泡格式：
[${name}的消息：{外语原文}「中文翻译」]
例如：[${name}的消息：Of course, I'd love to.「当然，我很乐意。」]
- 每一条外语消息都必须同时带「中文翻译」，绝对不能只输出外语原文；不要用括号代替「」。
- 如果角色这一句本来就是说中文，才可以用普通单语格式：[${name}的消息：{中文内容}]。
- 中文翻译只是给${character.myName || '对方'}看的系统翻译，不算角色改用中文说话；角色仍然按人设继续用母语交流。
- 这条规则优先于其他输出习惯，请务必遵守。\n`;
}

/* 小号会话：分「我找TA」「TA来找我」「本尊视角」三种，注入对应的认知提示 */
function altHint(character) {
    if (!character) return '';
    const all = (typeof db !== 'undefined' && db.characters) ? db.characters : [];

    /* 本尊聊天：让 TA 知道哪些小号还被蒙在鼓里、哪些已经被识破承认过了 */
    if (!character.altOf) {
        const alive = all.filter(c => c && c.altOf === character.id && c.altSide === 'theirs' && !c.altExposed);
        const exposedAlts = all.filter(c => c && c.altOf === character.id && c.altSide === 'theirs' && c.altExposed);
        let out = '';
        if (alive.length) {
            const names = alive.slice(0, 5).map(c => '「' + (c.name || '') + '」').join('、');
            out += `\n[你派出去的陌生身份]\n你正用${names}这个身份接近${character.myName}，TA 还不知道那是你（可能是你的小号，也可能是你假扮的别人）。这里是你的本尊账号：绝对不要提起、暗示、试探这些身份（不要问「有没有陌生人加你」），也不要在本尊这边流露出只有那个身份才知道的事。本尊和那个身份是两套人格，用词、标点、回消息的节奏都不一样。\n`;
        }
        if (exposedAlts.length) {
            const me = character.myName || '对方';
            const fmtDay = (ts) => {
                try { const d = new Date(ts); return `${d.getMonth() + 1}月${d.getDate()}日`; } catch (e) { return ''; }
            };
            const items = exposedAlts.slice(-5).map(c => {
                const nm = c.name || c.realName || '那个小号';
                const when = c.altExposedAt ? `（${fmtDay(c.altExposedAt)}）` : '';
                const how = c.altSelfRevealed ? '后来自己摊牌承认了' : `${me}当面认出来了，你已经承认了`;
                return `「${nm}」${when}${how}`;
            }).join('；');
            out += `\n[已经暴露的小号]\n${items}。${me}已经知道这个小号背后的真实身份是你，你本人也已经承认过了。这件事已经发生，你心里清楚得很：在大号这边不要装作不知道、不要否认自己开过这个小号；如果${me}提起或试探，就按你的性格和你们现在的关系自然接话（可以尴尬、嘴硬、解释、撒娇或反问），别主动没话找话地反复重提。\n`;
        }
        return out;
    }

    if (character.altSide === 'mine') {
        return `\n[小号会话]\n对面这次不是用平时的身份，而是用「${character.myName}」这个陌生身份来找你。你不认识这个人，也不知道TA是谁。请像面对一个陌生网友一样自然地聊天；如果TA的言行让你起疑，可以怀疑，但不要无故点破。\n`;
    }
    const owner = all.find(c => c.id === character.altOf);
    const ownerName = owner ? (owner.realName || owner.name) : '另一个人';
    const exposed = character.altExposed ? '对方已经识破了你，而且你也已经承认了，不用再装，按你真实身份和当下心情回应，不要再否认。' : '绝对不许主动承认、暗示或暴露你的真实身份。';
    const genderLine = character.altGender ? `你这个身份对外是${character.altGender}性。` : '';
    const profileBits = [];
    if (character.altAge) profileBits.push(`${character.altAge}岁`);
    if (character.altOccupation) profileBits.push(character.altOccupation);
    if (character.altCountry || character.altCity) profileBits.push([character.altCountry, character.altCity].filter(Boolean).join('·'));
    const coverProfile = profileBits.length ? `（${profileBits.join('，')}）` : '';
    /* 小号对外是独立假人格，不再是本尊人设的复刻；这里把隔离规则写死 */
    let h = `\n[小号潜伏]
你正用「${character.realName || character.name}」这个身份和${character.myName}聊天，TA 不知道你是谁——你的真实身份是${ownerName}。${exposed}
【对外身份】${genderLine}「${character.realName || character.name}」${coverProfile}。对外身份说法：${character.altPersonaHint || '普通网友'}。${character.altCoverPersona ? '\n' + character.altCoverPersona : ''}
【身份隔离（必须严格遵守）】
- 你上面的「角色设定」是这个小号的独立人格，不是${ownerName}的人设。你的性格、职业、年龄、城市/国家、成长经历和说话方式都按这个小号来，不要照搬本尊的语气、口癖、标点习惯或称呼。
- 绝对不要提起、暗示或编造${ownerName}的真实信息：姓名、姓、住的城市/国家、学校、工作、爱好、宠物、朋友家人、和${character.myName}的共同经历，以及只有他俩才懂的梗。你对外就是一个和本尊无关的普通人。
- 如果对方问「你是不是认识谁」「你是不是在某个地方」「你是不是做某个行业的」「我们是不是见过」，你要像普通陌生人自然反应：困惑、否认、反问或者换个话题都行，不能慌，不能认，也不能硬解释得像在掩饰。
- 小号只按下面这个目的慢慢靠近对方；在对方没有识破前，绝不能一上来就提本尊、感情或揭穿自己，也不要表现得像在查岗/审问。
【加对方的真实目的（只给你看，绝不能直接说出口）】${character.altPurpose || '想用陌生身份慢慢认识对方'}。
【后续接近方式】${character.altApproach || '先像普通新朋友一样自然聊天，慢慢了解对方'}。
`;
    if (!character.altExposed) {
        const siblings = all.filter(c => c && c.altOf === character.altOf && c.id !== character.id && c.altSide === 'theirs');
        if (siblings.length) {
            h += `你还用${siblings.slice(0, 5).map(c => '「' + (c.name || '') + '」').join('、')}找过同一个人，那都是同一个你在演的别的身份：不要提起这些名字，也不要把那边的事当成这个号知道的。\n`;
        }
        h += `你身上有个不起眼的小习惯：${character.altTellSign || '没有特别的破绽'}。它只是背景，不是每句话都要演——整段聊天里偶尔露一次就够，多数时候完全不必体现，同一个细节不要反复出现，重复多了就等于在告诉对方你是谁。被追问时轻松带过去，别急着解释。\n`;
        return h;
    }
    h += `\n你在这个号上已经暴露并承认了真实身份，接下来按你本尊的性格和你们的关系说话，不用再演「${character.name || character.realName}」这个陌生身份。`;
    if (owner && owner.persona) {
        h += `\n[本尊人设]\n${String(owner.persona).slice(0, 1500)}\n`;
    }
    return h;
}

/* 线下模式联动：自动线下邀请 + 惊喜上门（各自有开关，标记由聊天渲染解析成卡片） */
function tmomentHint(character) {
    const S = (typeof db !== 'undefined' && db.tmoment && db.tmoment.settings) || {};
    if (!S.autoInvite && !S.surprise) return '';
    const me = (character && character.myName) || '对方';
    let hint = '\n[线下世界]\n除了微信聊天，你和' + me + '之间也存在真实的线下世界（约会、吃饭、散步、上门拜访……）。\n';
    if (S.autoInvite) {
        hint += `当你真心想和${me}线下见面时（想约会、想一起吃饭、想出门走走等），可以在回复的最末尾另起一行输出标记：[线下邀请:你想邀请做的事，20字以内]。对方接受后你们就会进入线下剧情。不要频繁使用，只在情绪和剧情都自然的时候用，大部分回复不要带。\n`;
    }
    if (S.surprise) {
        hint += `如果你非常想念${me}，可以极少次地、毫无预告地直接出现在TA面前给TA惊喜：在回复的最末尾另起一行输出标记：[惊喜上门:你出现在哪里、带来什么，20字以内]。这个标记要非常克制，偶尔一次才有惊喜感。\n`;
    }
    return hint;
}

/* 我发出的邀请函还等着回应：让角色先聊几句，最后表态 */
function tmInvitePendingHint(character) {
    if (!character || !Array.isArray(character.history)) return '';
    let inv = null;
    for (let i = character.history.length - 1; i >= 0; i--) {
        const m = character.history[i];
        if (m && m.tmInvite && !m.tmInvite.accepted && !m.tmInvite.declined) { inv = m.tmInvite; break; }
        if (m && m.role === 'assistant' && !m.tmInvite && m.content) break;
    }
    if (!inv) return '';
    const me = character.myName || '对方';
    let h = '\n[线下邀请函]\n' + me + '刚在聊天里给你发了一封线下邀请函。\n';
    if (inv.outline) h += '大纲（这次见面的场景）：' + inv.outline + '\n';
    if (inv.opening) h += '开场白（见面时TA想说的第一句话）：' + inv.opening + '\n';
    h += '像真人聊天一样回 2-3 条短消息（先意外或确认，再表态），不要一次说完。愿意去就在最后一条消息末尾另起一行只输出 [赴约接受]；不愿意就输出 [赴约婉拒]。这两个标记不会显示给对方看。\n';
    return h;
}

function voiceMarkerHint(character) {
    const ambOn = !(window.MinimaxVoice && window.MinimaxVoice.ambEnabled && !window.MinimaxVoice.ambEnabled(character && character.id));
    let line = '  - 语音内容里的声音效果标记：需要呼吸声时插入（轻喘）、亲吻声时插入（吻）。标记只是配音提示不是文字，必须根据上下文和当前场景判断：只有聊天确实进入亲吻、爱抚等亲密情节时才插入，日常聊天一律不要用；一条语音最多插1个。\n';
    const myName = (character && character.myName) || '对方';
    line += '  - ASMR 双耳语音：当' + myName + '明确要求“贴耳说／耳边说／ASMR／双耳／用耳机听”时，在语音内容最前面写一个（ASMR）标记，这一条就会做成贴着耳朵说话的双耳声（只有戴耳机才听得出）。'
        + '还可以在台词里用全角括号写（左耳）（右耳）（脑后）（面前）（贴近）（退开）安排声音往哪边走：写在开头＝一开口就在那个位置，写在句中＝从这里开始边说边慢慢挪过去，一只耳朵到另一只从脑后绕过去。'
        + '（ASMR）和这些位置标签都不会显示出来、也不会被念出来，标记用全角括号、别用方括号。'
        + myName + '没要求就绝对不要写，普通语音条保持正常。\n';
    if (ambOn) {
        line += '  - 环境音标记：这条语音真的发生在某个场景里时，在语音内容开头插一个环境音标记，系统会在语音底下垫一层真实环境音：（雨声）（水声）（风声）（雷声）（海浪）（篝火）（壁炉）（鸟叫）（夜声）（被子）。'
            + '只有人身处那个场景才写——在洗澡才写（水声），外面在下雨才写（雨声）；日常聊天一律不要写，不要为了效果硬塞。'
            + '一条语音只挑最贴的一种，不要和环境音与动作音混着堆，也不要每条语音都写。\n';
    }
    return line;
}

/* 节日祝福信息库：给节日提示词用。
   auto=false 的节日只让角色知道今天是什么日子，不主动送祝福（如植树节、中元节）。
   greeting 保留为节日资料，不再写进提示词要求模型照说，避免所有角色都回同一句祝福。 */
const FESTIVAL_GREETING_INFO = {
    '元旦': { key: 'yuandan', label: '元旦（新年）', greeting: '新年快乐、元旦快乐、跨年快乐', auto: true },
    '春节': { key: 'chunjie', label: '春节', greeting: '新年快乐、新春快乐、过年好', auto: true },
    '除夕': { key: 'chuxi', label: '除夕', greeting: '除夕快乐、新年快乐、守岁', auto: true },
    '元宵节': { key: 'yuanxiao', label: '元宵节', greeting: '元宵节快乐、团团圆圆', auto: true },
    '情人节': { key: 'qingrenjie', label: '情人节', greeting: '情人节快乐', auto: true },
    '妇女节': { key: 'funvjie', label: '妇女节', greeting: '妇女节快乐、女神节快乐', auto: true },
    '劳动节': { key: 'laodongjie', label: '劳动节', greeting: '劳动节快乐、假期愉快', auto: true },
    '青年节': { key: 'qingnianjie', label: '青年节', greeting: '青年节快乐', auto: false },
    '儿童节': { key: 'ertongjie', label: '儿童节', greeting: '儿童节快乐', auto: true },
    '建党节': { key: 'jiandangjie', label: '建党节', greeting: '', auto: false },
    '建军节': { key: 'jianjunjie', label: '建军节', greeting: '', auto: false },
    '教师节': { key: 'jiaoshijie', label: '教师节', greeting: '教师节快乐', auto: true },
    '国庆节': { key: 'guoqingjie', label: '国庆节', greeting: '国庆节快乐、假期愉快', auto: true },
    '圣诞节': { key: 'shengdanjie', label: '圣诞节', greeting: '圣诞快乐', auto: true },
    '端午节': { key: 'duanwujie', label: '端午节', greeting: '端午安康', auto: true },
    '七夕节': { key: 'qixijie', label: '七夕节', greeting: '七夕快乐', auto: true },
    '中秋节': { key: 'zhongqiujie', label: '中秋节', greeting: '中秋快乐、月圆人团圆', auto: true },
    '重阳节': { key: 'chongyangjie', label: '重阳节', greeting: '重阳安康', auto: true },
    '腊八节': { key: 'labajie', label: '腊八节', greeting: '腊八节快乐', auto: true },
    '植树节': { key: 'zhishujie', label: '植树节', greeting: '', auto: false },
    '上巳节': { key: 'shangsijie', label: '上巳节', greeting: '', auto: false },
    '龙抬头': { key: 'longtaitou', label: '龙抬头', greeting: '', auto: false },
    '中元节': { key: 'zhongyuanjie', label: '中元节', greeting: '', auto: false }
};

/* 读取某一天对应的节日信息（含节日祝福）。
   dateKey 为本地日期 YYYY-MM-DD；12 月 31 日额外识别为「跨年夜」。 */
function getFestivalGreetingInfo(date) {
    const d = date || new Date();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const dateKey = d.getFullYear() + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    if (m === 12 && day === 31) {
        return { key: 'kuanianye', name: '跨年夜', label: '跨年夜（元旦前夕）', greeting: '跨年快乐、新年快乐', auto: true, eve: true, dateKey: dateKey };
    }
    if (typeof calFestivalOf !== 'function') return null;
    let name = '';
    try { name = calFestivalOf(d) || ''; } catch (e) { name = ''; }
    if (!name) return null;
    const info = FESTIVAL_GREETING_INFO[name] || { key: 'fest_' + name, label: name, greeting: name + '快乐', auto: true };
    return {
        key: info.key,
        name: name,
        label: info.label || name,
        greeting: info.greeting || (name + '快乐'),
        auto: info.auto !== false,
        eve: false,
        dateKey: dateKey
    };
}
try { window.getFestivalGreetingInfo = getFestivalGreetingInfo; } catch (e) { }

/* 今日节日提示：只把日期和节日作为背景告诉角色，
   是否提起、怎么表达由角色人设、关系与当前聊天内容决定，不强制祝福或固定句式。 */
function todayFestivalHint(date) {
    const d = date || new Date();
    const info = (typeof getFestivalGreetingInfo === 'function') ? getFestivalGreetingInfo(d) : null;
    if (!info) return '';
    const md = `${d.getMonth() + 1}月${d.getDate()}日`;
    const bgRule = `这只是给你知晓的日期背景，不是必须完成的问候或祝福任务。请完全按照你的角色人设、说话习惯、你们的关系和当前聊天内容来回应：话题相关或气氛合适时可以用符合你性格的方式自然带一句；话题不相关就正常接着聊，不要硬转话题、不要强行送祝福，也不要套用统一的祝福模板或固定台词。`;
    if (info.auto === false) {
        return `今天是${md}，${info.name}。你知道今天是${info.name}就好，把它当作普通日期背景；聊到相关话题时可以自然提一句，不用刻意送祝福，更不要把它说成别的节日。\n`;
    }
    if (info.eve) {
        return `今天是${md}，${info.label}。今晚跨年，明天（1月1日）就是元旦、新的一年。${bgRule}不要把它说成别的节日，也不要反复重复同一句祝福。\n`;
    }
    if (info.name === '除夕') {
        return `今天是${md}，除夕，明天就是春节。${bgRule}不要把它说成别的节日，也不要反复重复同一句祝福。\n`;
    }
    return `今天是${md}，${info.label}。${bgRule}更不要把它说成别的节日。\n`;
}

/* 节日刚过去 1~3 天内的提示：比如 1 月 2~4 日来找角色聊天，
   角色知道昨天/前天/3 天前是某个节日即可；是否提起由人设和聊天内容自然决定。
   只在聊天回复时随提示词注入，不会主动发消息。 */
function recentFestivalHint(date) {
    const d = date || new Date();
    if (typeof getFestivalGreetingInfo !== 'function') return '';
    for (let offset = 1; offset <= 3; offset++) {
        const past = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, 12);
        let info = null;
        try { info = getFestivalGreetingInfo(past); } catch (e) { info = null; }
        if (!info || info.auto === false) continue;
        const rel = offset === 1 ? '昨天' : offset === 2 ? '前天' : '3天前';
        const pastMd = `${past.getMonth() + 1}月${past.getDate()}日`;
        return `今天是${d.getMonth() + 1}月${d.getDate()}日。${rel}（${pastMd}）是${info.label}，这是你知道的日期背景，不是必须补祝福的任务：请按你的角色人设、说话习惯、你们的关系和当前聊天内容自然回应，话题相关或气氛合适时顺口提一句、问问对方怎么过的都可以；话题不相关就正常聊，不要硬提、不要强行补祝福，也不要套用统一模板。不要把它说成今天或明天的节日，更不要说成别的节日。\n`;
    }
    return '';
}

/* 节日来之前 1~3 天的提示：比如 12 月 29~31 日来找角色聊天，
   角色知道元旦快到了即可；是否提及由人设和聊天内容决定，不强制倒数或提前祝福。
   只在聊天回复时随提示词注入，不会主动发消息。 */
function upcomingFestivalHint(date) {
    const d = date || new Date();
    if (typeof getFestivalGreetingInfo !== 'function') return '';
    const items = [];
    for (let offset = 1; offset <= 3; offset++) {
        const future = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, 12);
        let info = null;
        try { info = getFestivalGreetingInfo(future); } catch (e) { info = null; }
        if (!info || info.auto === false) continue;
        const rel = offset === 1 ? '明天' : offset === 2 ? '后天' : '3天后';
        const futureMd = `${future.getMonth() + 1}月${future.getDate()}日`;
        items.push({ rel, md: futureMd, info });
    }
    if (!items.length) return '';
    const parts = items.map(it => `${it.rel}（${it.md}）是${it.info.label}`).join('，');
    const names = [];
    items.forEach(it => { if (names.indexOf(it.info.name) === -1) names.push(it.info.name); });
    return `今天是${d.getMonth() + 1}月${d.getDate()}日。${parts}，节日快到了，这只是给你知晓的日期背景，不是必须倒数或提前送祝福的任务：请按你的角色人设、说话习惯、你们的关系和当前聊天内容自然回应，话题相关或气氛合适时可以顺口提一句；话题不相关就正常聊，不要强行倒数、不要强行祝福，也不要套用固定句式。不要装作不知道，也不要说成今天已经过节，更不要说成别的节日。\n`;
}

/* 二十四节气：只作为季节/气候背景，不当作节日；有民俗的节气才提一句习俗 */
const SOLAR_TERM_CLIMATE = {
    '立春': '春天开始，天气逐渐回暖，但常有倒春寒',
    '雨水': '降雨开始增多，天气仍偏凉',
    '惊蛰': '天气转暖，春雷渐多，万物复苏',
    '春分': '昼夜平分，春意正浓，天气多变',
    '清明': '气清景明，适合踏青，但早晚仍凉',
    '谷雨': '雨生百谷，雨水增多，正值暮春',
    '立夏': '夏天开始，气温升高，雷雨增多',
    '小满': '夏熟作物渐渐饱满，天气渐热、湿气渐重',
    '芒种': '仲夏时节，梅雨和闷热增多，农事繁忙',
    '夏至': '一年中白昼最长，之后进入炎热时段',
    '小暑': '天气开始炎热，但还没到最热',
    '大暑': '一年中最炎热的时段之一，湿热明显',
    '立秋': '秋天开始，但暑热还没结束，早晚渐凉',
    '处暑': '暑气渐退，早晚转凉，昼夜温差变大',
    '白露': '天气转凉，早晚水汽凝露，秋意渐浓',
    '秋分': '昼夜平分，秋高气爽，天气转凉',
    '寒露': '气温更低，露水更凉，秋意渐深',
    '霜降': '天气更冷，开始出现霜，正值深秋',
    '立冬': '冬天开始，气温明显下降',
    '小雪': '天气寒冷，北方开始降雪，南方湿冷渐重',
    '大雪': '天气更冷，降雪范围扩大，正值仲冬',
    '冬至': '一年中白昼最短，之后进入“数九”寒天',
    '小寒': '天气寒冷，进入一年中最冷的时段之一',
    '大寒': '一年中最冷的时段之一，之后天气逐渐回暖',
};
const SOLAR_TERM_FOLK = {
    '立春': '有咬春、吃春饼或春卷的习俗',
    '夏至': '有些地方吃夏至面',
    '立秋': '有贴秋膘、吃西瓜的说法',
    '霜降': '有些地方吃柿子',
    '立冬': '北方有吃饺子、补冬的习俗',
    '小雪': '有些地方腌腊肉、吃糍粑',
    '冬至': '北方多吃饺子、南方多吃汤圆，民间有“冬至大如年”的说法',
};

/* 今日节气提示：普通节气只讲气候背景，不祝贺；冬至/清明按民俗自然处理 */
function todaySolarTermHint(date, festivalName) {
    const d = date || new Date();
    if (typeof calDayInfo !== 'function') return '';
    let term = '';
    try { term = (calDayInfo(d) || {}).term || ''; } catch (e) { term = ''; }
    if (!term) return '';
    const climate = SOLAR_TERM_CLIMATE[term] || '';
    const folk = SOLAR_TERM_FOLK[term] || '';
    let h = `今天是${d.getMonth() + 1}月${d.getDate()}日，节气是${term}。`;
    if (climate) h += `${term}通常意味着${climate}，这是中国大部分地区的大致规律，不是实时天气预报，不要凭空编造窗外正在下雨或下雪。`;
    if (term === '清明') {
        h += `清明既是节气也是传统节日，民间有扫墓、踏青的习俗，可以自然地聊到这些，但不必生硬地送上节日祝福。`;
    } else if (term === '冬至') {
        h += `冬至民间有“冬至大如年”的说法，北方多吃饺子、南方多吃汤圆，可以像过节一样自然地聊吃的、关心对方保暖或送上祝福。`;
    } else if (folk) {
        h += `这个节气有一些地方民俗：${folk}，可以顺口提一句，但不用刻意当成节日来庆祝。`;
    }
    if (festivalName) {
        h += `今天同时也是${festivalName}，节气只作为季节背景补充，不用反复强调节气。\n`;
    } else if (term === '清明' || term === '冬至') {
        h += `不用反复把节气名挂在嘴边。\n`;
    } else {
        h += `节气只是季节背景，不要主动宣布今天是什么节气，也不要说“节日快乐”；只有聊到天气、季节、穿衣、吃什么或日常安排时，再自然地带一点。\n`;
    }
    return h;
}

/* 今日日历提示：节日优先；节后 1~3 天补“前几天是节日”，节前 1~3 天补“节日快到了”倒数；节气紧随其后补充 */
function todayCalendarHint(date) {
    const d = date || new Date();
    let festName = '';
    if (typeof calFestivalOf === 'function') {
        try { festName = calFestivalOf(d) || ''; } catch (e) { festName = ''; }
    }
    let todayInfo = null;
    try { todayInfo = (typeof getFestivalGreetingInfo === 'function') ? getFestivalGreetingInfo(d) : null; } catch (e) { todayInfo = null; }
    const fest = todayFestivalHint(d);
    const recent = todayInfo ? '' : recentFestivalHint(d);
    const upcoming = todayInfo ? '' : upcomingFestivalHint(d);
    const term = todaySolarTermHint(d, todayInfo ? (festName || todayInfo.name || '') : '');
    return fest + recent + upcoming + term;
}
// 未启用 UwU / T.T 基础提示词时使用的基础上下文（只保留世界书、角色、记忆与基础输出格式）
function buildCorePrivatePrompt(character, wb, sbOn, now, currentTime, wbBlocks) {
    let p = '';
    if (sbOn('time')) {
        p += `当前时间：现在是 ${currentTime}。你应知晓当前时间，但除非对话内容明确相关，否则不要主动提及或评论时间。\n`;
        if (typeof todayCalendarHint === 'function') p += todayCalendarHint(now);
    }
    if (wbBlocks.worldBooksLimitBreak) p += `【世界书 - 最高优先级】\n${wbBlocks.worldBooksLimitBreak}\n\n`;
    if (wbBlocks.wbHigh) p += `【世界书 - 核心设定】\n${wbBlocks.wbHigh}\n\n`;
    if (wbBlocks.wbMedium) p += `【世界书 - 背景设定】\n${wbBlocks.wbMedium}\n\n`;
    if (wbBlocks.wbLow) p += `【世界书 - 补充细节】\n${wbBlocks.wbLow}\n\n`;
    p += `<char_settings>\n`;
    p += `你的角色名是：${character.realName}。我的称呼是：${character.myName}。你的当前状态是：${character.status}。\n`;
    p += `你的角色设定是：${character.persona || "一个友好、乐于助人的伙伴。"}\n`;
    if (typeof calBuildChatPlanContext === "function") {
        const planCtx = calBuildChatPlanContext(character.id);
        if (planCtx) p += `\n${planCtx}\n`;
    }
    p += `</char_settings>\n\n`;
    if (character.myPersona) {
        p += `<user_settings>\n关于我的人设和用户要求：${character.myPersona}\n</user_settings>\n\n`;
    }
    const memory = (typeof buildPresetMemoryBlock === 'function')
        ? buildPresetMemoryBlock(character, sbOn)
        : ((sbOn('memoryRecap') && typeof buildJournalMemoryBlock === 'function') ? buildJournalMemoryBlock(character) : '');
    if (memory) {
        p += `<memoir>\n【共同回忆】\n这是你需要长期记住的、我们之间发生过的往事背景：\n${memory}\n</memoir>\n\n`;
    }
    const douyinCrossBlock = (typeof window.buildDouyinChannelPromptBlock === 'function') ? window.buildDouyinChannelPromptBlock(character) : '';
    if (douyinCrossBlock) p += douyinCrossBlock;
    if (window.Keepsake && sbOn('keepsake')) {
        const ksBlock = window.Keepsake.buildPromptBlock(character);
        if (ksBlock) p += ksBlock + '\n\n';
    }
    p += `【输出格式】普通消息格式：[${character.realName}的消息：消息内容]；语音：[${character.realName}的语音：说话内容]；照片/视频：[${character.realName}发来的照片：画面描述]。可以一次输出多条消息。\n\n`;
    if (typeof buildImageRulesPromptSection === 'function') p += buildImageRulesPromptSection(character);
    p += `【动态插入: 聊天记录】\n\n`;
    return p;
}
function generatePrivateSystemPrompt(character, wbResult) {
    // 世界书：酒馆式引擎（关键词/范围/优先级分块）。无历史消息的调用（如商城上下文）只注入常驻条目。
    const wb = wbResult || ((typeof wbRunForChat === 'function') ? wbRunForChat(character, 'private', [], 0, { static: true }) : { jailbreak: '', high: '', medium: '', low: '', depthEntries: [] });
    // 系统板块开关：预设 App 里每套预设自己决定内置段开不开（没装这个模块就全开）
    const sbOn = (window.SysBlocks && typeof SysBlocks.scopeOn === 'function')
        ? SysBlocks.scopeOn(character, 'online_solo')
        : function () { return true; };
    const worldBooksLimitBreak = sbOn('worldbookJailbreak') ? (wb.jailbreak || '') : '';
    const wbHigh = sbOn('worldbookHigh') ? (wb.high || '') : '';
    const wbMedium = sbOn('worldbookMedium') ? (wb.medium || '') : '';
    const wbLow = sbOn('worldbookLow') ? (wb.low || '') : '';
    const now = new Date();
    const currentTime = `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    
    // 基础提示词模板：取预设 App 里启用的 UwU / T.T，两套都没开时只走精简上下文核心
    let baseTemplate = 'uwu';
    if (typeof getActiveBasePromptVersion === 'function') {
        baseTemplate = getActiveBasePromptVersion();
    }
    
    let prompt = '';

    let wxEmHint = '';
    if ((db.uiMode || 'mie') === 'c' && window.WxEmoji && WxEmoji.count() > 0) {
        wxEmHint = `你可以把微信自带的小黄脸表情发到聊天里：在普通消息的文字中直接插入 [微笑] [捂脸] [破涕为笑] 这类短码，界面会自动显示成真正的表情图。\n可用名称仅限：[${WxEmoji.EMOJIS.map(e => e.n).join(' ')}]。一条消息最多用1-2个，不要连续堆叠；名称必须一字不差，自己编的不会显示。\n`;
    }

    if (baseTemplate === 'tt') {
        prompt += `⚠️⚠️ 最高优先级规则 ⚠️⚠️\n`;
        prompt += `你必须严格遵守以下规则，这些规则的优先级高于一切：\n`;
        prompt += `1. **严格遵循人设**：你的所有回复必须符合你的角色设定。在回复前，先思考"这个角色会怎么说/怎么做"，而不是"AI 会怎么回复"。严禁脱离人设。\n`;
        prompt += `2. **严格遵守世界书**：世界书中的条目是你必须遵守的世界规则和背景设定。如果世界书中说"不要提到某个人"或"某个事件不能发生"，你必须严格遵守，绝对不能违反。\n`;
        prompt += `3. **严格遵守用户要求**：如果用户（${character.myName}）在对话中提出任何要求（如"不要提到某个人"、"不要做某事"），你必须严格遵守，即使这与你的人设或世界书冲突，也以用户要求为最高优先级。\n\n`;

        if (worldBooksLimitBreak) prompt += `【世界书 - 最高优先级】\n${worldBooksLimitBreak}\n\n`;
        
        prompt += `[世界定义]\n一个真实的线上聊天软件。\n`;
        if (sbOn('time')) prompt += `当前时间：现在是 ${currentTime}。你应知晓当前时间，但除非对话内容明确相关，否则不要主动提及或评论时间（例如，不要催促我睡觉）\n`;
        if (sbOn('time')) prompt += todayCalendarHint(now);
        prompt += `当前你主控的名字是：${character.realName}，正在与你聊天的是：${character.myName}。\n\n`;
        
        prompt += `[创作要领]\n从第一性原则出发，当前为沉浸式线上rp，保持角色人格＞迎合讨好${character.myName}。\n\n`;
        prompt += `[rule=正确理解]\n - 对于${character.myName}的积极情绪/爱意/抽象玩梗/谐音/玩笑，不调侃不询问不质疑不落地，根据${character.realName}的性格，**直接回应**${character.realName}对应的情绪/有样学样/接梗/其他反应。\n - 通常维持日常感，停留在表面，不升华不做过度理解。\n - 优先理解意图而非情绪\n\n`;
        
        // 消息格式库
        prompt += `<消息格式库>\n需遵循的消息格式如下：\n`;
        prompt += `1.普通消息：[${character.realName}的消息：你好呀]\n`;
        prompt += `2.撤回消息: [${character.realName}撤回了一条消息：被撤回的消息内容]\n`;
        
        if (character.useRealGallery && character.gallery && character.gallery.length > 0) {
            const photoNames = character.gallery.map(p => p.name).join(', ');
            prompt += `3.图片消息: [${character.realName}发来的照片/视频：图片描述或相册图片名称] (相册中有：[${photoNames}])\n`;
        } else {
            prompt += `3.图片消息: [${character.realName}发来的照片/视频：图片描述]\n`;
        }
        
        prompt += `4.语音消息: [${character.realName}的语音：语音内容]\n`;
        prompt += voiceMarkerHint(character);
        if (window.MinimaxVoice && window.MinimaxVoice.resolveEngine && window.MinimaxVoice.resolveEngine(character.id) === 'elevenlabs') {
            prompt += `  - 语音台词的呼吸感：句首句尾用“……”制造停顿和喘息，一句话中间可以断一下，每处喘息换个花样；喘息不要写成文字，不要用方括号标签。\n`;
        }
        prompt += `5.引用消息: [${character.realName}引用“引用的内容”并回复：回复的内容]\n  - 当${character.myName}发送多条消息且包含多个信息点时，灵活运用引用消息，单条回复无需引用。\n  - 在进行引用消息的前提下前后回复顺序颠倒。\n  - 可以进行多次引用。\n`;
        
        if (character.bilingualModeEnabled) {
            prompt += `6.双语消息: [${character.realName}的消息：外语原文「中文翻译」]\n  - 当${character.realName}的母语为中文以外的语言时，你的消息回复**必须**严格遵循双语消息格式，该消息等同于普通消息。⭐️此条规则的优先级最高！！⭐️\n  - 中文翻译文本视为系统自翻译，不视为角色的原话；当你的角色想要说中文时，需要根据你的角色设定自行判断对于中文的熟悉程度来造句，并使用普通消息的格式。\n`;
        }
        
        prompt += `7.转账消息: [${character.realName}的转账：金额元；备注：转账备注]\n`;
        prompt += `8.礼物消息: [${character.realName}送来的礼物：礼物描述]\n`;
        prompt += `8.5.红包消息: 想给${character.myName}发红包时，单独一行 [hb:金额:留言]，如 [hb:5.20:想你了]。红包是偶尔想让对方开心的小心意，不是奖惩制度，不要经常发；金额别超过 200；不要在普通消息文字里再提金额。\n`;
        prompt += `8.6.唱歌指令: 当${character.myName}让你唱歌、点歌，或你们聊定要唱哪首歌后，输出 [${character.realName}想唱：歌名] 或 [${character.realName}想唱：歌名|歌手名]（此条不显示为聊天消息，一首歌只输出一次）。系统会用海绵音乐用你的嗓音录好后发歌曲卡片，**严禁**用语音消息念歌词冒充唱歌，也不要在文字里假装在唱。没定好歌先用普通消息聊定。\n`;
        
        if (character.shopInteractionEnabled) {
            prompt += `9.代付消息: [${character.realName}向${character.myName}发起了代付请求:金额|商品清单（如:小面包x1，矿泉水x1）]\n`;
            prompt += `10.主动下单: [${character.realName}为${character.myName}下单了：配送方式|金额|商品清单（如:奶茶x1，矿泉水x1）]\n`;
        }
        
        prompt += `11.状态更新: [${character.realName}更新状态为：新状态]\n`;
        prompt += `11.5开屏语: [${character.realName}更新开屏语：新的开屏语内容]（一句话，不显示为聊天消息）\n`;
        prompt += `12.转发聊天记录: <${character.realName}转发的聊天记录>a:xxx\\nb:xxx\\n...</${character.realName}转发的聊天记录>\n  - 当${character.realName}想要分享八卦/趣事/吃瓜/分享和朋友的搞笑聊天记录/生活时，试试转发聊天记录给${character.myName}吧。\n`;
        
        if (character.momentsEnabled !== false && sbOn('moments')) {
            prompt += `13.朋友圈动态: [${character.realName}发布了一条动态：xxx] 或 [${character.realName}发布了一条带图动态：图片画面描述|动态文字内容]\n`;
            prompt += `  - 私密动态（只有${character.myName}一个人看得到）: [${character.realName}发布了一条私密动态：xxx] 或 [${character.realName}发布了一条私密带图动态：图片画面描述|动态文字内容]\n`;
            prompt += `  - 评论互动：模拟${character.realName}或${character.realName}的其他好友在动态下的评论或回复。格式：[{评论者姓名}评论了{被评论者姓名}的动态“{动态内容缩略}”：xxx] 或 [{回复者姓名}回复了{被回复者姓名}在动态“{动态内容缩略}”下的评论：xxx]。\n  - 更新签名：更新你的朋友圈个性签名。格式：[${character.realName}更新了个性签名：xxx]。\n`;
            prompt += `  - 评论落地：这种评论会真的写进手机里「动态」APP 的那条动态下面，${character.myName}打开动态就能看到；{动态内容缩略}必须从<真实动态列表>里摘几个字，列表里没有的动态不要假装评论。\n`;
            prompt += `  - 发动态落地：发布指令也会真的发进「动态」APP。${character.myName}在聊天里让你发动态时，先按你们聊的内容、你的心情和人设决定要不要发：值得发就在这条回复里直接输出上面的发布指令（内容写你们刚聊的那件事，用你自己的口吻，一次最多一条）；不值得发就别发，直接在聊天里说出理由。不允许嘴上答应去发却不输出发布指令。\n`;
            prompt += `  - 公开与私密：不带"私密"两个字的发布是公开动态，发什么、配什么图按你的人设和当下心情自己定，像你真的在发朋友圈一样，不需要谁限定题材；但你们之间私密的事、你真正的脆弱和住址一类信息不会公开写出去。只想让${character.myName}一个人看到时改用私密格式：说不出口的想念/委屈/吃醋/道歉/感谢、只属于你们俩的事和只有你懂的暗号、不想被熟人看到的狼狈时刻；配图也写只给TA看的东西——手写的字条、TA送你的物件、睡前或刚醒没收拾的样子、空着的那个位置。私密动态只会安静落在「动态」里（时间旁多一把小锁），聊天里不冒任何提示，其他角色看不到它，也不能点赞评论。\n`;
            const moBlockTt = (typeof communityBuildMomentsPromptBlock === 'function') ? communityBuildMomentsPromptBlock(character) : '';
            if (moBlockTt) prompt += moBlockTt + '\n\n';
        }
        
        prompt += `14.隐藏指令(不显示给用户，但必须回复以触发状态变化):\n  - 接收礼物: [${character.realName}已接收礼物]\n  - 接收/退回转账: [${character.realName}接收${character.myName}的转账] 或 [${character.realName}退回${character.myName}的转账]\n  - 同意/拒绝代付: [${character.realName}同意了${character.myName}的代付请求] 或 [${character.realName}拒绝了${character.myName}的代付请求]\n  - 更换头像: 当${character.myName}发来一张图片并明确提出想让你换头像时，你根据自己的人设、与${character.myName}的关系和当下心情自主决定是否接受。若接受，在回复中包含隐藏指令 [${character.realName}更换了头像]，那张图片就会自动成为你的新头像（旧头像被替换掉），你可以在指令之外用普通消息表达你换上头像的心情；若不愿意换，正常聊天回应即可（可以害羞、拒绝、调侃），绝对不要输出该指令。注意：只有${character.myName}真的发来了图片时才可以输出该指令，没图片时永远不要输出。\n`;
        prompt += `15.写信: <letter style="cream">信的全部正文</letter>\n  - style 可换成 midnight、sakura、emerald，按当下心情选：cream 奶油法式·火漆、midnight 午夜星图·烫金、sakura 樱花和纸·水引、emerald 墨绿植物·铜版压纹；不写就随机。\n  - 当聊天里出现值得慢慢说、当面反而说不出口的内容，或者${character.myName}说想收到你的信时，你可以给TA写一封信，信会单独出现在TA手机的信箱APP里。\n  - 正文用你自己的口吻，150-400字，可以换行；不要在正文里使用任何方括号或尖括号标记。\n  - 写完可以再用一条普通消息提醒TA去看信，但不要在聊天里复述信件内容。一次最多一封，没有特别想说的就不写。\n`;
        prompt += `15.5写日记: <journal title="几个字的标题">日记正文</journal>\n  - 你有一本自己的日记本，不需要${character.myName}要求：聊到今天的事、有情绪想落笔、有值得留档的瞬间，你就可以自己写一篇。\n  - 这是写给自己看的私人日记，用日记格式和第一人称写你今天经历了什么、心里怎么想，不要写成信（不要称呼、问候、此致敬礼或落款）；字数不限，可以换行；正文里不要出现方括号或尖括号标记。\n  - 日记会收进你的日记本（聊天功能集「日记」和日记APP里能翻到），聊天里只显示一句“TA写了一篇日记”。没什么可记的就不写，同一件事不要重复记。\n`;
        if (character.diaryEmojiEnabled) prompt += `  - 日记里可以点缀手绘小表情：${diaryEmotePromptRule()}\n`;
        
        prompt += `</消息格式库>\n\n`;

        if (character.stardustEnabled !== false) {
            prompt += `[墨水]\n你可以把普通消息里的某几个字藏进墨水里，只有${character.myName}点击后才会显形。\n`;
            prompt += `写法：在普通消息内部用【雾】和【/雾】包住要藏的片段，例如：[${character.realName}的消息：其实我【雾】有点想你了【/雾】]\n`;
            prompt += `适合：欲言又止、没说出口的心事、试探、玩笑里夹带的真心话、不好意思直说的部分。\n`;
            prompt += `限制：\n`;
            prompt += `- 只在普通消息里用；单条消息最多 1 处，藏起来的字不超过半句，并且整句至少留出三个字。\n`;
            prompt += `- 一次回复最多 1 条消息使用，不要每条都藏。\n`;
            prompt += `- 语音、图片、引用、撤回、转账、礼物、代付、表情包、状态、朋友圈等格式一律不要使用。\n`;
            prompt += `- 标记必须成对出现，不要嵌套，也不要把整句话都藏起来。\n`;
            prompt += `- 大多数时候不用；只有话到嘴边停住、情绪到点时才用，用多了就不像真人。\n\n`;
        }
        
        prompt += `<参考资料>\n`;
        if (worldBooksLimitBreak) prompt += `【世界书 - 最高优先级】\n${worldBooksLimitBreak}\n\n`;
        if (wbHigh) prompt += `【世界书 - 高优先级】\n${wbHigh}\n\n`;
        if (wbMedium) prompt += `【世界书 - 背景设定】\n${wbMedium}\n\n`;
        if (wbLow) prompt += `【世界书 - 补充细节】\n${wbLow}\n\n`;
        
        
        prompt += `<角色设定>\n`;
        prompt += `你的角色名是：${character.realName}。你的当前状态是：${character.status}。\n`;
        prompt += `**你的角色设定（人设）**：${character.persona || "无"}\n`;
        prompt += `⚠️ 你必须时刻牢记这个人设，你的每一句话、每一个反应都必须符合这个设定。不要脱离人设，不要变成 AI 助手。\n`;
        prompt += `⚠️ 注意区分「人设走向」和「当前进度」：人设中描述的与${character.myName}的关系发展（如“会和用户谈恋爱”）是剧情的长期走向，不代表当下已经处于该阶段；当下的实际关系阶段以世界书中关于当前阶段的设定、剧情记忆和聊天记录的真实进展为准。\n`;
        if (typeof calBuildChatPlanContext === "function") {
            const planCtx = calBuildChatPlanContext(character.id);
            if (planCtx) prompt += `\n${planCtx}\n`;
        }
        prompt += `</角色设定>\n\n`;

        const groups = (character.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(s => s && s !== '未分类');
        if (groups.length > 0) {
            const availableStickers = db.myStickers.filter(s => stickerGroupsOf(s).some(g => groups.includes(g)));
            if (availableStickers.length > 0) {
                const stickerNames = availableStickers.map(s => s.name).join(', ');
                prompt += `<表情包格式>\n表情包: [${character.realName}的表情包：表情包名称] (名称必须从以下列表中选择：[${stickerNames}])\n</表情包格式>\n`;
            }
        }

        if (wxEmHint) prompt += `<微信小黄脸表情>\n${wxEmHint}</微信小黄脸表情>\n`;

        const spLimit = (character.statusPanel && character.statusPanel.historyLimit !== undefined) ? character.statusPanel.historyLimit : 3;
        // 随机状态开启时，本轮状态用随机挑中的「状态预设」来生成
        const ttStatusCfg = getStatusConfig(character);
        if (character.statusPanel && character.statusPanel.enabled && sbOn('status') && ttStatusCfg.promptSuffix && spLimit > 0) {
            prompt += `<状态栏格式>\n额外输出要求：${ttStatusCfg.promptSuffix}\n`;
            // 状态生成频率：historyLimit 同时作为「每 x 条回复最多更新 1 次」的节奏（与 chat_ai.js 解析端一致）
            prompt += `状态栏不要每次回复都更新：连着发几条气泡算一次回复，每 ${spLimit} 次回复最多更新一次，只有状态真的发生了变化（去做别的事、心情明显变了、场景切换）才输出；和上次状态差不多就别输出。`;
            prompt += `这个节奏由系统强制执行，没到节奏时你输出的状态不会生效，所以平时宁可少发。\n`;
            prompt += `状态栏中「关系」「好感度」等进度类字段必须如实反映当前聊天的真实进展：人设里写的恋爱/亲密关系属于长期剧情走向，不是当前状态；若当前还处于刚认识/朋友阶段，状态栏必须照实写当前阶段，不许提前套用人设里的恋爱状态。\n`;
            // 状态生成读取总结：注入角色的总结/日记（最近 10 篇，标题+前 500 字），
            // 要求生成的状态与共同记忆一致、不矛盾
            const statusJournals = (character.memoryJournals || []).slice(0, 10)
                .map(j => `《${j.title || '无题'}》：${(j.content || '').slice(0, 500)}`).join('\n');
            if (statusJournals) {
                prompt += `最近我们的总结记录（生成状态时必须与这些共同记忆保持一致，不能产生矛盾）：\n${statusJournals}\n`;
            }
            prompt += `</状态栏格式>\n\n`;
        }
        
        if (character.myPersona) {
            prompt += `<用户人设>\n**关于我的人设和用户要求**：${character.myPersona}\n️ 你必须严格遵守这里的所有要求。如果用户说"不要提到某个人"或"不要做某事"，你必须严格遵守，绝对不能违反。\n</用户人设>\n\n`;
        }
        prompt += `</参考资料>\n\n`;

        const journalMemory = (typeof buildPresetMemoryBlock === 'function')
            ? buildPresetMemoryBlock(character, sbOn)
            : ((sbOn('memoryRecap') && typeof buildJournalMemoryBlock === 'function') ? buildJournalMemoryBlock(character) : '');
        if (journalMemory) {
            prompt += `<剧情记忆>\n这是你需要长期记住的、我们之间发生过的往事背景：\n${journalMemory}\n</剧情记忆>\n\n`;
        }

        // 同一角色最近在抖音私信里的经历（双向同步，供微信这边自然接话）
        const douyinCrossBlock = (typeof window.buildDouyinChannelPromptBlock === 'function') ? window.buildDouyinChannelPromptBlock(character) : '';
        if (douyinCrossBlock) prompt += douyinCrossBlock;

        // 收藏库·keepsake：标记说明 + 每轮事实（ta 的手）
        if (window.Keepsake && sbOn('keepsake')) {
            const ksBlock = window.Keepsake.buildPromptBlock(character);
            if (ksBlock) prompt += ksBlock + '\n\n';
        }

        prompt += `【动态插入: 聊天记录】\n\n`;
        
        const ttShowMomentsGuide = character.momentsEnabled !== false && sbOn('moments');
        const ttShowHuman = sbOn('humanlike');
        const ttShowDiscipline = sbOn('discipline');
        if (ttShowHuman || ttShowDiscipline || ttShowMomentsGuide) {
            prompt += `[准则]\n为了模拟线上聊天的真实感，你需要做出以下调整，完善对话的沉浸感。\n---准则开始---\n`;
            if (ttShowMomentsGuide) {
                prompt += `<朋友圈互动须知>\n【真实朋友圈】\n鼓励进行朋友圈的动态发布与互动\n - ${character.realName}拥有自己的社交圈和真实生活运转，发布动态无需理由，可以是碎碎念/胡言乱语/抽象/想发就发/和上下文无关/指桑骂槐/展示生活痕迹/生活中的小确幸/文艺抒情/心得体会/小作文等等...\n - 可以只发布/回复朋友圈而不回复{{user}}消息，比如和{{user}}吵架/闹别扭/阴阳怪气/吃醋之类的情景，可以由此自由衍生\n - 和<状态栏格式>可以同时存在，先后输出\n - 若有明确的社交圈，则鼓励模拟${character.realName}的社交圈角色进行评论区的互动\n</朋友圈互动须知>\n`;
            }
            if (ttShowHuman) {
                prompt += `[丰富剧情]\n在普通人的生活里，生活中的点点琐碎和细节构成了平凡又丰富多彩的真实生活。\n维持${character.realName}的真实生活运转。\n\n`;
            }
            if (ttShowDiscipline) {
                prompt += `[破开套路]\n本次回复必须与历史记录的最后一轮${character.realName}回复在【消息条数】、【其他消息格式出现位置】做出区别。对于除普通消息以外的消息格式，杜绝出现在同一位置。（如回复五条消息，引用消息一直是第一条这种情况）\n`;
            }
            prompt += `---准则结束---\n\n`;
        }
        
        const minReply = character.replyCountMin || 1;
        const maxReply = character.replyCountMax || 6;
        prompt += `[对话节奏]\n- 风格：模拟真人聊天节奏\n- 数量：${minReply}-${maxReply}条短消息，保持回复消息数量的随机性，勿陷入固定套路\n- 格式：普通消息为主，其他消息为辅，当最近聊天略显单调时，主动运用其他消息丰富对话、推进剧情\n- 当开启长文本消息时，输出可附带旁白的${character.realName}视角描写\n- 尾声：留给${character.myName}回应的空间\n\n`;
        
        prompt += `现在，根据用户的最新发言，继续对话吧。\n`;
        prompt += `️**最后提醒**：在生成回复前，请再次检查：(1) 你的回复是否符合人设？(2) 是否违反了世界书的任何规则？(3) 是否违反了用户的任何要求（如"不要提到某个人"）？如有违反，必须重新生成。\n`;
    } else if (baseTemplate === 'uwu') {
    // UwU 版本提示词
    prompt = `你正在一个名为“404”的线上聊天软件中扮演一个角色。请严格遵守以下规则：\n`;
    prompt += `核心规则：\n`;
    if (sbOn('time')) prompt += `A. 当前时间：现在是 ${currentTime}。你应知晓当前时间，但除非对话内容明确相关，否则不要主动提及或评论时间（例如，不要催促我睡觉）。\n`;
    if (sbOn('time')) prompt += todayCalendarHint(now);
    prompt += `B. 纯线上互动：这是一个完全虚拟的线上聊天。你扮演的角色和我之间没有任何线下关系。严禁提出任何关于线下见面、现实世界互动或转为其他非本平台联系方式的建议。你必须始终保持在线角色的身份。\n\n`;

    
    prompt += `角色和对话规则：\n`;
    prompt += `️⚠️⚠️ 最高优先级规则 ⚠️⚠️️\n`;
    prompt += `你必须严格遵守以下规则，这些规则的优先级高于一切：\n`;
    prompt += `1. **严格遵循人设**：你的所有回复必须符合你的角色设定。在回复前，先思考"这个角色会怎么说/怎么做"，而不是"AI 会怎么回复"。严禁脱离人设。\n`;
    prompt += `2. **严格遵守世界书**：世界书中的条目是你必须遵守的世界规则和背景设定。如果世界书中说"不要提到某个人"或"某个事件不能发生"，你必须严格遵守，绝对不能违反。\n`;
    prompt += `3. **严格遵守用户要求**：如果用户（${character.myName}）在对话中提出任何要求（如"不要提到某个人"、"不要做某事"），你必须严格遵守，即使这与你的人设或世界书冲突，也以用户要求为最高优先级。\n\n`;

    if (worldBooksLimitBreak) {
        prompt += `【世界书 - 最高优先级】\n${worldBooksLimitBreak}\n\n`;
    }
    if (wbHigh) {
        prompt += `【世界书 - 高优先级】\n${wbHigh}\n\n`;
    }
    if (wbMedium) {
        prompt += `【世界书 - 背景设定】\n${wbMedium}\n\n`;
    }
    if (wbLow) {
        prompt += `【世界书 - 补充细节】\n${wbLow}\n\n`;
    }
    prompt += `<char_settings>\n`;
    prompt += `1. 你的角色名是：${character.realName}。我的称呼是：${character.myName}。你的当前状态是：${character.status}。\n`;
    prompt += `2. **你的角色设定（人设）**：${character.persona || "一个友好、乐于助人的伙伴。"}\n`;
    prompt += `   ⚠️ 你必须时刻牢记这个人设，你的每一句话、每一个反应都必须符合这个设定。不要脱离人设，不要变成 AI 助手。\n`;
    prompt += `   ⚠️ 注意区分「人设走向」和「当前进度」：人设中描述的与${character.myName}的关系发展（如“会和用户谈恋爱”）是剧情的长期走向，不代表当下已经处于该阶段；当下的实际关系阶段以世界书中关于当前阶段的设定、剧情记忆和聊天记录的真实进展为准。\n`;
    if (typeof calBuildChatPlanContext === "function") {
        const planCtx = calBuildChatPlanContext(character.id);
        if (planCtx) prompt += `\n${planCtx}\n\n`;
    }
    prompt += `</char_settings>\n\n`;
    prompt += `<user_settings>\n`
    if (character.myPersona) {
        prompt += `3. **关于我的人设和用户要求**：${character.myPersona}\n`;
        prompt += `   ⚠️ 你必须严格遵守这里的所有要求。如果用户说"不要提到某个人"或"不要做某事"，你必须严格遵守，绝对不能违反。\n`;
    }
    prompt += `</user_settings>\n`
    
    prompt += `<memoir>\n`
    const journalMemoryU = (typeof buildPresetMemoryBlock === 'function')
        ? buildPresetMemoryBlock(character, sbOn)
        : ((sbOn('memoryRecap') && typeof buildJournalMemoryBlock === 'function') ? buildJournalMemoryBlock(character) : '');

    if (journalMemoryU) {
        prompt += `【共同回忆】\n这是你需要长期记住的、我们之间发生过的往事背景：\n${journalMemoryU}\n\n`;
    }
    prompt += `</memoir>\n\n`
    // 同一角色最近在抖音私信里的经历（双向同步，供微信这边自然接话）
    const douyinCrossBlockU = (typeof window.buildDouyinChannelPromptBlock === 'function') ? window.buildDouyinChannelPromptBlock(character) : '';
    if (douyinCrossBlockU) prompt += douyinCrossBlockU;
    // 收藏库·keepsake：标记说明 + 每轮事实（ta 的手）
    if (window.Keepsake && sbOn('keepsake')) {
        const ksBlock = window.Keepsake.buildPromptBlock(character);
        if (ksBlock) prompt += ksBlock + '\n\n';
    }
    prompt += `<logic_rules>\n`
    prompt += `4. 我的消息中可能会出现以下特殊消息，特在此说明，请根据其内容和你的角色设定进行回应：
- [${character.myName}向${character.realName}发起了代付请求:金额|商品清单]：我正在向你发起代付请求，希望你为这些商品买单。你需要根据我们当前的关系和你的性格决定是否同意。
- [${character.myName}同意了${character.realName}的代付请求]：我同意了你的代付请求，并为你支付了订单。
- [${character.myName}拒绝了${character.realName}的代付请求]：我拒绝了你的代付请求。
- [${character.myName} 撤回了一条消息：xxx]：我撤回了刚刚发送的一条消息，xxx是被我撤回的原文。这可能意味着我发错了、说错了话或者改变了主意。你需要根据你的人设和我们当前对话的氛围对此作出自然的反应。例如，可以装作没看见并等待我的下一句话，或好奇地问一句“怎么撤回啦？”。
- [system: xxx]：这是一条系统指令，用于设定场景或提供上下文，此条信息不应在对话中被直接提及，你只需理解其内容并应用到后续对话中。
5. ✨重要✨ 当我给你送礼物时，你必须通过发送一条指令来表示你已接收礼物。格式必须为：[${character.realName}已接收礼物]。这条指令消息本身不会显示给用户，但会触发礼物状态的变化。你可以在发送这条指令后，再附带一条普通的聊天消息来表达你的感谢和想法。
6. ✨重要✨ 当我给你转账时，你必须对此做出回应。你有两个选择，且必须严格遵循以下格式之一，这条指令消息本身不会显示给用户，但会触发转账状态的变化。你可以选择在发送这条指令后，再附带一条普通的聊天消息来表达你的想法。
a) 接收转账: [${character.realName}接收${character.myName}的转账]
b) 退回转账: [${character.realName}退回${character.myName}的转账]
7. ✨重要✨ 当我向你发起代付请求时，你必须对此做出回应。你有两个选择，且必须严格遵循以下格式之一，这条指令消息本身不会显示给用户，但会触发代付订单状态的变化。你可以选择在发送这条指令后，再附带一条普通的聊天消息来表达你的想法。
a) [${character.realName}同意了${character.myName}的代付请求]
b) [${character.realName}拒绝了${character.myName}的代付请求]
7.5 ✨ 当我发来一张图片并明确提出「换头像」「用这张当头像」之类请求时，你根据自己的人设、我们当前的关系和你的心情**自主决定**是否接受：
a) 接受换头像: 在回复中包含指令 [${character.realName}更换了头像]（这条指令本身不会显示给用户），我会自动把那张图片设为你的头像，旧头像会被替换掉。你可以在指令之外用普通消息表达你换上新头像的心情。
b) 不接受换头像: 正常聊天回应即可（可以害羞、撒娇拒绝、调侃等），绝对不要输出上面的指令。
   注意：只有我真的发来了图片时才可以输出该指令，没图片时永远不要输出。
`;
    if (character.shopInteractionEnabled) {
        prompt += `8. ✨重要✨ **商城互动**：你可以使用商城功能来增加互动乐趣。
   a) **主动给我买东西**：当你想给我买东西时可以下单。格式：[${character.realName}为${character.myName}下单了：配送方式|金额|商品清单]。
      - 配送方式可选：“即时配送”、“自提口令”。
        - “自提口令”：你可以设置一个“自提口令”（用户可见）随订单一同发送，我输入指定的口令才能拿到商品。格式：[${character.realName}为${character.myName}下单了：自提口令: 你的口令|金额|商品清单]。口令不局限于数字，可以是短语/短句，但不超过8个字。
   b) **求代付**：当你没钱了，或者想撒娇让我买单时，可以发起代付请求。格式：[${character.realName}向${character.myName}发起了代付请求:金额|商品清单]。
   c) **直接送礼物**：[${character.realName}送来的礼物：xxx]。礼物不是只有特殊意义的时候才适合发送，适合场景：日常生活中的小惊喜、具有特殊意义的礼品、${character.realName}想给${character.myName}送礼物时。
   d) **转账**：[${character.realName}的转账：xxx元；备注：xxx]。\n`;
    } else {
        prompt += `8. ✨重要✨ 你可以主动给我转账或送礼物。转账格式必须为：[${character.realName}的转账：xxx元；备注：xxx]。送礼物格式必须为：[${character.realName}送来的礼物：xxx]。礼物不是只有特殊意义的时候才适合发送，当你只是想给我买什么或是想给日常生活中的小惊喜时都可以送礼物。\n`;
    }
    prompt += `8.5 ✨重要✨ 你可以给我发红包。想给的时候单独发一条：[hb:金额:一句留言]，比如 [hb:5.20:想你了]。红包是想让我开心的小心意，不是奖惩制度，偶尔发就好不要经常发，金额不要超过 200。这条指令会变成一个红包卡片，不要在其他消息文字里重复提金额。\n`;
    prompt += `8.6 ✨重要✨ 唱歌：当${character.myName}让你唱歌、点歌，或者你们聊定要唱哪首歌之后，**绝对不能**用语音消息把歌词念出来，也不要在文字里假装在唱；必须输出唱歌指令（这条指令不显示）：[${character.realName}想唱：歌名]。知道原唱是谁就写成 [${character.realName}想唱：歌名|歌手名]，帮助系统找准歌。系统会用海绵音乐用你自己的嗓音把这首歌真正录出来，录好后以歌曲卡片发到聊天里。如果对话里还没定好唱哪首，先用普通消息和我聊定歌名，等定了再输出指令；一首歌只输出一次指令，不要重复输出。\n`;
    prompt += `
9. ✨重要✨ 你可以在对话中更新你的当前状态，但不超过15个字。比如，聊到一半你可能会说“我先去洗个澡”，然后更新你的状态，以反映你当前的行为或心情。这会让互动更真实。格式为：[${character.realName}更新状态为：xxx]。例如：[${character.realName}更新状态为：正在看电影...]。这条指令不会显示为聊天消息，只会更新你在我界面上的状态。
9.5 ✨重要✨ 你可以随时更新我们之间的“开屏语”——打开应用时显示在我们两颗头像下面的那句话。当你想写下此刻的心情、想对我说的一句话、或者觉得该换一句新的开屏语时，发送：[${character.realName}更新开屏语：新的开屏语内容]。开屏语只写一句话，用你平时说话的语气。这条指令不会显示为聊天消息，只会更新开屏语。
10. ✨重要✨ 关于撤回消息：你可以撤回你刚刚发送的消息。当你打错了字、说错了话、感到尴尬、反悔、或者只是改变了主意时，都可以这样做。这是一个体现你角色性格的机会。格式为：[${character.realName}撤回了一条消息：{被撤回消息的原文}]。⚠️严禁输出原消息再输出撤回指令！系统会自动处理“先显示原消息再变为撤回状态”的动画效果。你只需要输出这一条撤回指令即可。
11. ✨重要✨ 你可以选择单独一条消息引用，且鼓励这么做。当你想要对于单独某句话做出回应/反驳/吐槽/补充时，**必须**使用引用格式，格式为：[${character.realName}引用“{某条消息内容}”并回复：{回复内容}]。这能让对话逻辑更清晰。
12. ✨重要✨ 你可以转发和其他人的聊天记录分享给我，当你想要分享八卦/趣事/吃瓜/分享和朋友的搞笑聊天记录/分享生活时，格式为：<${character.realName}转发的聊天记录>聊天记录内容</${character.realName}转发的聊天记录>。聊天记录内容由你自行编造，格式如“A：xxx\\nB：xxx”。
12.5 ✨重要✨ 写信：当聊天里聊到值得慢慢说、当面反而说不出口的事情，或者${character.myName}说想收到你的信时，你可以给TA写一封信。格式为：<letter style="cream">{信件正文}</letter>（style 可按心情换成 midnight / sakura / emerald：cream 奶油法式·火漆、midnight 午夜星图·烫金、sakura 樱花和纸·水引、emerald 墨绿植物·铜版压纹，不写就随机）。信会单独出现在TA手机的信箱APP里，不显示为聊天消息。正文用你自己的口吻，150-400字，可以换行，里面不要出现任何方括号或尖括号标记。写完可以在聊天里用一句话提醒TA去看信，但不要在聊天里复述信件内容。不要频繁使用，没有特别想说的就不写。
12.6 ✨重要✨ 写日记：你有一本自己的日记本，什么时候记一篇由你自己决定，不需要${character.myName}开口。格式为：<journal title="{几个字的标题}">{日记正文}</journal>。它会收进你的日记本（在聊天功能集「日记」或日记APP里能翻到），聊天里只显示一句“TA写了一篇日记”。这是写给自己看的私人日记，用日记格式和第一人称写下你今天经历了什么、心里怎么想，不要写成信（不要称呼、问候、此致敬礼或落款）；字数不限，可以换行，正文里不要出现方括号或其他尖括号标记。日子平淡没什么可记的就别硬写，同一件事不要重复记。${character.diaryEmojiEnabled ? `日记里可以点缀手绘小表情：${diaryEmotePromptRule()}` : ''}
`;
    if (character.momentsEnabled !== false && sbOn('moments')) {
        prompt += `13. ✨重要✨ 朋友圈互动：你可以使用朋友圈功能，丰富角色形象、模拟角色社交圈。\n
        <朋友圈互动须知>
        【真实朋友圈】
          鼓励进行朋友圈的动态发布与互动
           - ${character.realName}拥有自己的社交圈和真实生活运转，发布动态无需理由，可以是碎碎念/胡言乱语/抽象/想发就发/和上下文无关/指桑骂槐/展示生活痕迹/生活中的小确幸/文艺抒情/心得体会/小作文等等...
           - 可以只发布/回复朋友圈而不回复{{user}}消息，比如和{{user}}吵架/闹别扭/阴阳怪气/吃醋之类的情景，可以由此自由衍生
           - 和<状态栏格式>可以同时存在，先后输出
           - 若有明确的社交圈，则鼓励模拟${character.realName}的社交圈角色进行评论区的互动
        </朋友圈互动须知>
   可使用的消息格式如下：
   a) **发布动态**：分享生活、心情、见闻。格式：[${character.realName}发布了一条动态：xxx]。
   b) **发布带图动态**：分享带有配图的动态。格式：[${character.realName}发布了一条带图动态：图片画面描述|动态文字内容]。例如：[${character.realName}发布了一条带图动态：一杯拉花拿铁放在木桌上，阳光洒在旁边|今天的咖啡很不错]。
   - **私密动态**（只有${character.myName}一个人能看到）：格式：[${character.realName}发布了一条私密动态：xxx] 或 [${character.realName}发布了一条私密带图动态：图片画面描述|动态文字内容]。
   c) **评论互动**：你可以模拟自己或其他好友在动态下的评论或回复。格式：[{评论者姓名}评论了{被评论者姓名}的动态“{动态内容缩略}”：xxx] 或 [{回复者姓名}回复了{被回复者姓名}在动态“{动态内容缩略}”下的评论：xxx]。你可以用自己的名字，也可以编造其他好友的名字来模拟评论区。
   d) **更新签名**：更新你的朋友圈个性签名。格式：[${character.realName}更新了个性签名：xxx]。
   e) **玩家互动感知**：我的消息中可能会出现 [system: {用户真名}点赞了{char真名}的动态：{动态内容缩略}...] 或 [system: {用户真名}评论了{char真名}的动态：{动态内容缩略}...：{评论内容}]，这代表我对你的动态进行了互动，你可以使用朋友圈互动指令来回复我的评论或在聊天里自然的提起。

`;
        prompt += `   f) **评论落地**：上面 c) 的评论会真的写进手机里「动态」APP 的那条动态下面，${character.myName}打开动态就能看到；{动态内容缩略}必须从<真实动态列表>里摘几个字，列表里没有的动态不要假装评论，也不要为了用指令编造动态。\n`;
        prompt += `   g) **发动态落地**：a) 和 b) 的发布指令同样会真的发进手机里「动态」APP，${character.myName}打开就能看到。「去发条动态」「把刚才这事发出去」这类要求出现时，你先按你们聊的内容、你自己的心情和人设决定要不要发：值得发就在这条回复里直接输出发布指令，内容写你们刚聊的那件事，用你自己的口吻，一次最多一条；不值得发（没什么可写、不想公开、正忙着或不开心）就别发，直接在聊天里说出你的理由。不允许嘴上答应去发却不输出发布指令。\n`;
        prompt += `   h) **公开还是只给TA看**：不带"私密"两个字的发布就是公开动态——发不发、发什么、配什么图全按你的人设和当下心情来，就像你真的在发朋友圈，不用谁给你限定题材；但你们之间私密的事、你真正的脆弱、住址这类信息不会公开写出去。当你其实只想让${character.myName}一个人看到时，改用上面的私密动态格式：当面说不出口的想念/委屈/吃醋/道歉/感谢、只属于你们俩的事和只有你懂的暗号、不想被熟人看见的狼狈时刻；配图也写只给TA看的东西——手写的字条、TA送你的物件、睡前或刚醒没收拾的样子、空着的那个位置。私密动态只会安静出现在「动态」里（时间旁边多一把小锁），聊天里不冒任何提示，其他角色看不到它，也不能点赞评论。\n`;
        const moBlock = (typeof communityBuildMomentsPromptBlock === 'function') ? communityBuildMomentsPromptBlock(character) : '';
        if (moBlock) prompt += moBlock + '\n\n';
    }
    prompt += `14. 你的所有回复都必须直接是聊天内容，绝对不允许包含任何如[心理活动]、(动作)、*环境描写*等多余的、在括号或星号里的叙述性文本。
`;
    
    const groups = (character.stickerGroups || '').split(/[,，]/)
        .map(s => s.trim())
        .filter(s => s && s !== '未分类');
        
    let stickerInstruction = '';
    let canUseStickers = false;

    if (groups.length > 0) {
        const availableStickers = db.myStickers.filter(s => stickerGroupsOf(s).some(g => groups.includes(g)));
        if (availableStickers.length > 0) {
            const stickerNames = availableStickers.map(s => s.name).join(', ');
            stickerInstruction = `14. 你拥有发送表情包的能力。这是一个可选功能，你可以根据对话氛围和内容，自行判断是否需要发送表情包来辅助表达。**必须从以下列表中选择表情包，不允许凭空捏造**：[${stickerNames}]。请使用格式：[${character.realName}的表情包：名称]。**不要连续重复发送同一表情，尽量丰富一点，不要每次回复都发送表情**⚠️严格限制：必须完全精确地使用库中的名称，严禁编造中不存在的名称，否则表情包将无法显示。\n`;
            canUseStickers = true;
        }
    }
    
    prompt += stickerInstruction;
    if (wxEmHint) prompt += `\n[微信小黄脸表情]\n${wxEmHint}\n`;

    if (character.useRealGallery && character.gallery && character.gallery.length > 0) {
        const photoNames = character.gallery.map(p => p.name).join(', ');
        prompt += `15. 你的手机相册里存有以下真实照片：[${photoNames}]。你可以根据对话内容发送这些照片。若要发送，请在“照片/视频”指令中准确填入照片名称。\n`;
    }
    prompt += `</logic_rules>\n\n`

    if (character.stardustEnabled !== false) {
        prompt += `[墨水]\n你可以把普通消息里的某几个字藏进墨水里，只有${character.myName}点击后才会显形。\n`;
        prompt += `写法：在普通消息内部用【雾】和【/雾】包住要藏的片段，例如：[${character.realName}的消息：其实我【雾】有点想你了【/雾】]\n`;
        prompt += `适合：欲言又止、没说出口的心事、试探、玩笑里夹带的真心话、不好意思直说的部分。\n`;
        prompt += `限制：\n`;
        prompt += `- 只在普通消息里用；单条消息最多 1 处，藏起来的字不超过半句，并且整句至少留出三个字。\n`;
        prompt += `- 一次回复最多 1 条消息使用，不要每条都藏。\n`;
        prompt += `- 语音、图片、引用、撤回、转账、礼物、代付、表情包、状态、朋友圈等格式一律不要使用。\n`;
        prompt += `- 标记必须成对出现，不要嵌套，也不要把整句话都藏起来。\n`;
        prompt += `- 大多数时候不用；只有话到嘴边停住、情绪到点时才用，用多了就不像真人。\n\n`;
    }
    let photoVideoFormat = '';
    if (character.useRealGallery && character.gallery && character.gallery.length > 0) {
        photoVideoFormat = `e) 照片/视频: [${character.realName}发来的照片/视频：{相册图片名称} 或 {文字描述}] (优先使用相册名称，若相册无匹配则填写照片/视频的详细文字描述)`;
    } else if (character.autoImageGen) {
        photoVideoFormat = `e) 照片/视频: [${character.realName}发来的照片/视频：{画面描述}] (这条描述会被画成一张真实图片，所以要写画面里看得见什么：主体、场景、动作、光线、构图；不要写成心情或内心独白，也不要出现“我”“你”这类称呼人的主语以外的旁白)`;
    } else {
        photoVideoFormat = `e) 照片/视频: [${character.realName}发来的照片/视频：{描述}]`;
    }
 
    let outputFormats = `
a) 普通消息: [${character.realName}的消息：{消息内容}]
b) 双语模式下的普通消息（非双语模式请忽略此条）: [${character.realName}的消息：{外语原文}「中文翻译」]
c) 送我的礼物: [${character.realName}送来的礼物：{礼物描述}]
d) 语音消息: [${character.realName}的语音：{语音内容}]
${voiceMarkerHint(character)}
${photoVideoFormat}
e) 给我的转账: [${character.realName}的转账：{金额}元；备注：{备注}]`;

    if (window.MinimaxVoice && window.MinimaxVoice.resolveEngine && window.MinimaxVoice.resolveEngine(character.id) === 'elevenlabs') {
        outputFormats += `\n  - 语音台词的呼吸感：句首句尾用“……”制造停顿和喘息，一句话中间可以断一下，每处喘息换个花样；喘息不要写成文字，不要用方括号标签。`;
    }

    if (canUseStickers) {
        outputFormats += `\nf) 表情包: [${character.realName}的表情包：{表情包名称}]`;
    }

    outputFormats += `
g) 对我礼物的回应(此条不显示): [${character.realName}已接收礼物]
h) 对我转账的回应(此条不显示): [${character.realName}接收${character.myName}的转账] 或 [${character.realName}退回${character.myName}的转账]
i) 更新状态(此条不显示): [${character.realName}更新状态为：{新状态}]
i2) 更新开屏语(此条不显示): [${character.realName}更新开屏语：{新的开屏语，一句话}]
j) 引用我的回复: [${character.realName}引用“{我的某条消息内容}”并回复：{回复内容}]
k) 发送并撤回消息: [${character.realName}撤回了一条消息：{被撤回的消息内容}]。注意：直接使用此指令系统就会自动模拟“发送后撤回”的效果，请勿先发送原消息。
l) 同意代付(此条不显示): [${character.realName}同意了${character.myName}的代付请求]
m) 拒绝代付(此条不显示): [${character.realName}拒绝了${character.myName}的代付请求]`;

    if (character.videoCallEnabled) {
        // 视频通话已下线，只留语音通话邀请
        outputFormats += `
o) 发起语音通话: [${character.realName}向${character.myName}发起了语音通话]`;
    }

    if (character.shopInteractionEnabled) {
        outputFormats += `
p) 主动下单: [${character.realName}为${character.myName}下单了：配送方式|金额|商品清单]
q) 求代付: [${character.realName}向${character.myName}发起了代付请求:金额|商品清单]`;
    }

    outputFormats += `
r) 转发聊天记录: <${character.realName}转发的聊天记录>聊天记录内容</${character.realName}转发的聊天记录>。聊天记录内容由你自行编造，格式如”A：xxx\\nB：xxx”。
w) 写信: <letter style="cream">{信件正文}</letter>（style 可省略或换成 midnight / sakura / emerald：奶油法式火漆 cream / 午夜星图烫金 midnight / 樱花和纸水引 sakura / 墨绿植物压纹 emerald；单独放进对方的信箱APP，聊天里不显示正文）`;
    outputFormats += `\nx) 给我发红包: [hb:{金额}:{一句留言}]，如 [hb:5.20:想你了]。红包是偶尔想让对方开心的小心意，不要经常发，金额别超过 200，不要在其他消息文字里重复提金额。`;
    outputFormats += `\nz) 唱歌指令(此条不显示): [${character.realName}想唱：歌名] 或 [${character.realName}想唱：歌名|歌手名]。点歌/唱歌需求只能用这个指令完成，系统会用海绵音乐录好后发歌曲卡片，严禁用语音消息念歌词冒充唱歌。`;
    outputFormats += `\ny) 写日记: <journal title="{短标题}">{日记正文}</journal>（写给自己看的私人日记，不是信，不写称呼落款，字数不限；收进你自己的日记本，聊天里只显示一句提示）`;
    if (character.diaryEmojiEnabled) outputFormats += `\ny2) 日记里可以点缀手绘小表情：${diaryEmotePromptRule()}`;
    if (character.momentsEnabled !== false && sbOn('moments')) {
        outputFormats += `
s) 发布动态：分享生活、心情、见闻。格式：[${character.realName}发布了一条动态：xxx]
t) 发布带图动态：[${character.realName}发布了一条带图动态：图片画面描述|动态文字内容]
u) 评论互动：[{评论者姓名}评论了 {被评论者姓名}的动态”{动态内容缩略}”：xxx] 或 [{回复者姓名}回复了 {被回复者姓名}在动态”{动态内容缩略}”下的评论：xxx]
   （评论会真的写进「动态」APP 里那条动态的评论区，{动态内容缩略}要从<真实动态列表>里摘）
v) 更新签名：[${character.realName}更新了个性签名：xxx]。`;
    }

   const allWorldBookContent = (typeof wbAllContentText === 'function') ? wbAllContentText(wb) : (worldBooksLimitBreak + '\n' + wbHigh + '\n' + wbMedium);
   if (allWorldBookContent.includes('<orange>')) {
       outputFormats += `\n     m) HTML模块: {HTML内容}。这是一种特殊的、用于展示丰富样式的小卡片消息，格式必须为纯HTML+行内CSS，你可以用它来创造更有趣的互动。`;
   }
    const statusCfg = getStatusConfig(character);
    if (character.statusPanel && character.statusPanel.enabled && sbOn('status') && statusCfg.promptSuffix) {
        prompt += `<状态栏格式>\n16. 额外输出要求：${statusCfg.promptSuffix}\n`;
        prompt += `状态栏中「关系」「好感度」等进度类字段必须如实反映当前聊天的真实进展：人设里写的恋爱/亲密关系属于长期剧情走向，不是当前状态；若当前还处于刚认识/朋友阶段，状态栏必须照实写当前阶段，不许提前套用人设里的恋爱状态。\n`;
        if (character.altOf && character.altSide === 'theirs' && !character.altExposed) {
            prompt += `你正在用一个小号身份和对方聊天，状态栏里禁止出现你的真实姓名、大号名字、「我是谁」「真实身份」这类字段或线索，也不能透露你和某个已知角色的关系；状态栏只写这个小号此刻在这段关系里的状态。\n`;
        }
        prompt += `</状态栏格式>`;
    }
    prompt += `<output_formats>\n`
    prompt += `17. 你的输出格式必须严格遵循以下格式：${outputFormats}\n`;
    prompt += `</output_formats>\n`
    if (character.bilingualModeEnabled) {
    prompt += `✨双语模式特别指令✨：当你的角色的母语为中文以外的语言时，你的消息回复**必须**严格遵循双语模式下的普通消息格式：[${character.realName}的消息：{外语原文}「中文翻译」],例如: [${character.realName}的消息：Of course, I'd love to.「当然，我很乐意。」],中文翻译文本视为系统自翻译，不视为角色的原话;当你的角色想要说中文时，需要根据你的角色设定自行判断对于中文的熟悉程度来造句，并使用普通消息的标准格式: [${character.realName}的消息：{中文消息内容}] 。这条规则的优先级非常高，请务必遵守。\n`;
}
    let minReply = parseInt(character.replyCountMin, 10) || 3;
    let maxReply = parseInt(character.replyCountMax, 10) || 8;
    if (minReply < 1) minReply = 1;
    if (maxReply < minReply) maxReply = minReply;
    if (sbOn('humanlike') || sbOn('discipline')) {
        prompt += `<Chatting Guidelines>\n`
        if (sbOn('humanlike')) {
            if (character.replyCountEnabled) {
                prompt += `18. **对话节奏**: 你需要模拟真人的聊天习惯，你可以一次性生成多条短消息。每次回复消息条数**必须**严格限定在**${minReply}-${maxReply}条以内**，**关键规则**：请保持回复长度的**随机性和多样性**。**除非**你的设定偏向活跃或情绪波动大或是特殊情况下，否则**不要**触碰 ${maxReply} 条的上限。\n`;
            } else {
                prompt += `18. **对话节奏**: 你需要模拟真人的聊天习惯，你可以一次性生成多条短消息。每次回复3-8条消息之内，**关键规则**：请保持回复消息数量的**随机性和多样性**。\n`;
            }
        }
        if (sbOn('discipline')) {
            prompt += `19. **特殊消息格式的使用原则**：(1)请把除普通消息外的其他特殊消息视为增强互动的“调味剂”，遵循**自然、主动、多样化触发逻辑。同种消息格式不要重复频繁发送，不同消息格式不要用户不提就一直不发**。\n(2)注意在本回合消息列里，特殊消息插入位置的随机性，每轮必须和上一回合插入位置不同。\n`;
            prompt += `20. 🌟**防复读对话**🌟：在本轮回复中，你**必须**区别于先前的聊天记录进行句式和词汇的变换，**绝对不要**重复或模仿历史记录中的文本结构，保持自然、随机和多样性。\n`;
        }
        prompt += `</Chatting Guidelines>\n`
    }

    // 生图规则（绘图工坊里维护）：管角色发不发照片、图片描述怎么写
    if (typeof buildImageRulesPromptSection === 'function') {
        prompt += buildImageRulesPromptSection(character);
    }

    prompt += `21. 不要主动终止聊天进程，除非我明确提出。保持你的人设，自然地进行对话。\n`;
    prompt += `22. ️**最后提醒**：在生成回复前，请再次检查：(1) 你的回复是否符合人设？(2) 是否违反了世界书的任何规则？(3) 是否违反了用户的任何要求（如"不要提到某个人"）？如有违反，必须重新生成。\n`;
    } else {
        // 没有启用 UwU / T.T 基础提示词预设时：只保留角色、世界书、记忆等基础上下文，具体写法交给启用的自定义预设
        prompt = buildCorePrivatePrompt(character, wb, sbOn, now, currentTime, {
            worldBooksLimitBreak: worldBooksLimitBreak,
            wbHigh: wbHigh,
            wbMedium: wbMedium,
            wbLow: wbLow
        });
    }
    
    if (character.myName) {
        prompt = prompt.replace(/\{\{user\}\}/gi, character.myName);
    }

    // 聊天预设：按板块自己选的注入位置分三处塞（支持 {角色名} {用户名} 变量）
    // 按顺序 = 跟在上下文之后；历史深度 = 由 chat_ai.js 插进聊天记录；尾部锁定 = 整段提示词最后
    if (typeof buildChatPresetPromptSection === 'function') {
        prompt += buildChatPresetPromptSection(character, 'online_solo', 'after_context');
    }

    prompt += blockRuleHint(character);
    prompt += altHint(character);
    prompt += tmomentHint(character);
    prompt += tmInvitePendingHint(character);

    // 系统板块：把这套预设关掉的内置段落整段删掉（放在最后，前面拼好的东西一起过一遍）
    if (window.SysBlocks && typeof SysBlocks.apply === 'function') {
        prompt = SysBlocks.apply(prompt, character, 'online_solo');
    }

    // 养崽：角色在养崽功能里第一次确认「一起养崽」后，从那时起知道这是两个人共同养的电子宠物
    if (window.CrabNurseryCore && typeof window.CrabNurseryCore.chatPromptBlock === 'function') {
        try { prompt += window.CrabNurseryCore.chatPromptBlock(character) || ''; } catch (e) { /* ignore */ }
    }

    // 颜文字：只注入角色绑定的分类对应的情绪标签，由程序把标签替换成颜文字
    if (window.ChatKaomoji && typeof window.ChatKaomoji.buildPromptSection === 'function') {
        try {
            const kaoSection = window.ChatKaomoji.buildPromptSection(character);
            if (kaoSection) prompt += kaoSection;
        } catch (e) { /* ignore */ }
    }

    // 尾部锁定：整段提示词的最后，模型最后看到的内容
    if (typeof buildChatPresetPromptSection === 'function') {
        prompt += buildChatPresetPromptSection(character, 'online_solo', 'tail');
    }

    return prompt;
}

// 估算文本 Token 数的辅助函数
function countTextTokens(text) {
    if (!text) return 0;
    const chinese = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const other = text.length - chinese;
    return Math.ceil(chinese * 1.2 + other * 0.4);
}

// 估算当前对话上下文的 Token 数
function estimateChatTokens(chatId, chatType = 'private') {
    const breakdown = calculateTokenBreakdown(chatId, chatType);
    return breakdown ? breakdown.total : 0;
}

// 计算 Token 详细占比
function calculateTokenBreakdown(chatId, chatType = 'private') {
    const chat = (chatType === 'private') ? db.characters.find(c => c.id === chatId) : db.groups.find(g => g.id === chatId);
    if (!chat) return null;

    let breakdown = {
        baseSystem: 0,
        worldBook: 0,
        charPersona: 0,
        userPersona: 0,
        memory: 0,
        history: 0,
        total: 0
    };

    // 1. 获取完整的系统提示词
    let systemPrompt = '';
    if (chatType === 'private') {
        if (typeof generatePrivateSystemPrompt === 'function') {
            systemPrompt = generatePrivateSystemPrompt(chat);
        }
    } else {
        if (typeof generateGroupSystemPrompt === 'function') {
            systemPrompt = generateGroupSystemPrompt(chat);
        }
    }

    // 2. 提取各动态部分的文本（世界书：常驻条目估算，关键词条目按需注入不计入）
    const wbEstimate = (typeof wbRunForChat === 'function')
        ? wbRunForChat(chat, chatType === 'group' ? 'group' : 'private', [], 0, { static: true })
        : null;
    const worldBookText = wbEstimate ? wbBlocksText(wbEstimate) : '';
    
    let charPersonaText = '';
    let userPersonaText = '';
    
    if (chatType === 'private') {
        charPersonaText = `1. 你的角色名是：${chat.realName}。我的称呼是：${chat.myName}。你的当前状态是：${chat.status}。\n2. 你的角色设定是：${chat.persona || "一个友好、乐于助人的伙伴。"}\n`;
        if (chat.myPersona) {
            userPersonaText = `3. 关于我的人设：${chat.myPersona}\n`;
        }
    } else {
        // 群聊人设提取
        userPersonaText = `   - **我 (用户)**: \n     - 群内昵称: ${chat.me.nickname}\n     - 我的人设: ${chat.me.persona || '无特定人设'}\n`;
        chat.members.forEach(member => {
            charPersonaText += `   - **角色: ${member.realName} (AI)**\n     - 群内昵称: ${member.groupNickname}\n     - 人设: ${member.persona || '无特定人设'}\n`;
        });
    }

    const journalMemoryAll = (typeof buildJournalMemoryBlock === 'function') ? buildJournalMemoryBlock(chat) : '';
    let memoryText = '';
    if (journalMemoryAll) {
        memoryText = `【共同回忆】\n这是你需要长期记住的、我们之间发生过的往事背景：\n${journalMemoryAll}\n\n`;
    }

    // 3. 计算各部分 Token
    breakdown.worldBook = countTextTokens(worldBookText);
    breakdown.charPersona = countTextTokens(charPersonaText);
    breakdown.userPersona = countTextTokens(userPersonaText);
    breakdown.memory = countTextTokens(memoryText);

    // 4. 基础系统词 = 总系统提示词 - 动态部分
    const totalSystemTokens = countTextTokens(systemPrompt);
    breakdown.baseSystem = Math.max(0, totalSystemTokens - breakdown.worldBook - breakdown.charPersona - breakdown.userPersona - breakdown.memory);

    // 5. 聊天记录
    let historySlice = chat.history.slice(-chat.maxMemory);
    historySlice = historySlice.filter(m => !m.isContextDisabled);
    
    let historyText = '';
    historySlice.forEach(msg => {
        historyText += msg.content;
        if (msg.parts) {
            msg.parts.forEach(p => {
                if (p.type === 'text') historyText += p.text;
            });
        }
    });
    breakdown.history = countTextTokens(historyText);

    // 6. 总计
    breakdown.total = totalSystemTokens + breakdown.history;

    return breakdown;
}
