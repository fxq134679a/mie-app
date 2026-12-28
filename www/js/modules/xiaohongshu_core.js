// 小红书核心逻辑 (js/modules/xiaohongshu_core.js) — 移植自 ai-virtual-phone lib/xiaohongshu-*
// 来源: lib/xiaohongshu-types.ts / lib/xiaohongshu-storage.ts / lib/xiaohongshu-engine.ts
//       lib/xiaohongshu-memory.ts / lib/xiaohongshu-character-profile.ts
// 说明:
// - 纯浏览器全局脚本（无 import/export），供 UI 模块按源函数名直接调用。
// - AI 调用统一走 xhsSendLlmRequest（仿 js/modules/calendar_engine.js 的 calSendLlmRequest），
//   支持 provider === "gemini" 与 OpenAI 兼容端点，可选 imageParts 多模态输入。
// - 存储：源项目使用 IndexedDB kv-db，这里改为 localStorage，键名与源保持一致
//   （ai_phone_xiaohongshu_state_v1 / ai_phone_xiaohongshu_events_<characterId>）。
// - 图片：源项目笔记图片存 IndexedDB（imageAssetId），mie 直接把 dataURL 存在
//   note.imageDataUrl 上；涉及图片读取/校验处均改为检查 note.imageDataUrl。

// ============================================================
// KV 存储助手（内联自 lib/kv-db.ts，localStorage 版）
// ============================================================

function xhsKvGet(key) {
    if (typeof window === "undefined") return null;
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

function xhsKvSet(key, value) {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(key, value);
    } catch (err) {
        console.warn("[Xiaohongshu] localStorage 写入失败:", key, err);
    }
}

function xhsKvRemove(key) {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.removeItem(key);
    } catch {
        // ignore
    }
}

function xhsKvKeysWithPrefix(prefix) {
    const result = [];
    if (typeof window === "undefined") return result;
    try {
        for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (k && k.startsWith(prefix)) result.push(k);
        }
    } catch {
        // ignore
    }
    return result;
}

// ============================================================
// 常量与默认值（lib/xiaohongshu-types.ts + lib/bilingual-prompt-defaults.ts）
// ============================================================

const DEFAULT_XIAOHONGSHU_BILINGUAL_PROMPT = [
    "【小红书双语输出规则（仅非中文角色使用，中文角色忽略此规则）】",
    "- 只对小红书角色生成内容生效，包括帖子标题、正文、评论、回复、图片描述、视频描述、私信正文等自然语言内容。",
    "- 不要改动结构标签、块标题或字段名，例如 #评论1、#角色回复、[标题]、[正文]、[内容]、[图片描述]、[视频描述]。",
    "- 如果某个字段内容使用非中文语言，字段值必须写成“完整原文|对应的简体中文译文”。",
    "- 如果内容本来就是中文，正常输出中文，不要添加 |译文。",
    "- 竖线 | 只作为完整原文和完整译文之间的分隔符，不要在原文或译文内部滥用。",
].join("\n");

function resolveBilingualPrompt(enabled, customPrompt, defaultPrompt) {
    if (!enabled) return "";
    const prompt = customPrompt ? String(customPrompt).trim() : "";
    return prompt || defaultPrompt;
}

const DEFAULT_XIAOHONGSHU_PROFILE = {
    nickname: "我",
    handle: "rednote_user",
    ipLocation: "未知",
    signature: "记录一点日常。",
    gender: "♀",
    followingCount: 0,
    followerCount: 0,
    likedAndSavedCount: 0,
};

const DEFAULT_XIAOHONGSHU_NPC_IDENTITY_GUARD_PROMPT = [
    "<xiaohongshu_npc_identity_guard>",
    "以下名字属于真实角色或用户，NPC 严禁冒用这些名字作为笔记作者、评论作者、回复作者、点赞/收藏/关注昵称或私信发送者：",
    "{{xiaohongshuReservedNames}}",
    "如果需要普通路人，请自创与上述名单不相同、不近似的昵称。",
    "</xiaohongshu_npc_identity_guard>",
].join("\n");

const DEFAULT_XIAOHONGSHU_NPC_FEED_PROMPT = [
    "你正在生成一个仿小红书首页内容流。",
    "请输出 6 条 #首页笔记、6 条 #视频笔记、4 条 #附近笔记，每条都要像真实小红书陌生网友内容。",
    "内容可以是生活分享、吐槽、求助、种草、城市日常、情绪记录、教程、穿搭、美食、学习、工作、旅行等。",
    "如果上下文给出用户关注的账号，可以适当提高这些账号再次出现的概率，但不要每次都出现。",
    "如果上下文给出 [用户IP属地]，#附近笔记 需要围绕该属地或同城/附近城市生成本地生活、同城吐槽、附近求助、城市日常等内容。",
    "每条笔记要包含点赞数、收藏数、评论数和默认 5 到 6 条评论（其中可以有 1 到 2 条楼中楼回复，最多不超过 8 条）；输出的评论只是评论区样例，不代表全部评论。",
    "每条评论还要有 [评论N点赞] 数字：根据这条笔记的点赞数给每条评论分配点赞数（热评、有趣或抖机灵的评论高一些，普通评论低一些，要有高低差、不要全部一样；单条评论点赞不要超过笔记点赞数）。",
    "如需楼中楼，使用 [评论N回复对象]评论M，其中 M 必须是前面已经出现过的评论编号。",
    "楼中楼示例：评论2回复评论1时，必须写 [评论2回复对象]评论1，不要写昵称、评论ID或其他文字。",
    "封面要求：每条图文笔记（#首页笔记、#附近笔记）都要有 [封面类型] 和 [封面标题]。[封面类型] 只能填「图片」或「文字」，所有图文笔记里两种类型都要有、尽量各占一半；「图片」表示用实拍氛围图/场景图做封面，「文字」表示纯色或彩色背景上直接印大字标题；[封面标题] 写 6～14 字吸睛、有网感、有反差或情绪张力的大字标题（文字封面会直接印在封面上，图片封面作为图注），不要 emoji。",
    "",
    "活人感要求：",
    "- 笔记以碎片化、去精致化的日常分享为主，标题正文口语化、可用网络黑话/表情/不完整句，不煽情、不装逼、不写小作文；多种形式并存（吐槽、疑问、求助、种草、踩雷、晒图、碎碎念等）。",
    "- *绝对禁止讲大道理、爹味说教、强行把日常上升高度*，内容落于实际、轻松幽默。",
    "- 评论区禁止一边倒夸作者；NPC不脸谱化，多种性格并存（尖锐的、温和的、挑事的、看戏的、蹲后续的、跑题的、抬杠的、求链接的），可体现不同观点甚至轻微争执。",
    "- *绝对禁止“引用正文/评论原文+这句太真实了/说到我心趴上了”这种格式*。",
    "",
    "输出格式：",
    "#首页笔记1",
    "[作者]昵称",
    "[标题]标题",
    "[正文]正文",
    "[封面类型]图片/文字",
    "[封面标题]6～14字吸睛封面大字标题",
    "[配图]用一句话描述配图文字内容（不要 emoji，直接写文字）",
    "[点赞]数字",
    "[收藏]数字",
    "[评论数]数字",
    "[标签]标签1、标签2",
    "[评论1作者]昵称",
    "[评论1点赞]数字",
    "[评论1内容]评论内容",
    "[评论2作者]昵称",
    "[评论2点赞]数字",
    "[评论2内容]评论内容",
    "[评论3作者]昵称",
    "[评论3回复对象]评论1",
    "[评论3点赞]数字",
    "[评论3内容]回复评论1的楼中楼内容",
    "",
    "#视频笔记1",
    "[作者]昵称",
    "[标题]标题",
    "[正文]发布文案",
    "[视频描述]视频画面描述",
    "[配图]用一句话描述配图文字内容（不要 emoji，直接写文字）",
    "[点赞]数字",
    "[收藏]数字",
    "[评论数]数字",
    "[标签]标签1、标签2",
    "[评论1作者]昵称",
    "[评论1点赞]数字",
    "[评论1内容]评论内容",
    "[评论2作者]昵称",
    "[评论2回复对象]评论1",
    "[评论2点赞]数字",
    "[评论2内容]回复评论1的楼中楼内容",
    "",
    "#附近笔记1",
    "[作者]昵称",
    "[标题]标题",
    "[正文]同城/附近相关正文",
    "[封面类型]图片/文字",
    "[封面标题]6～14字吸睛封面大字标题",
    "[配图]用一句话描述配图文字内容（不要 emoji，直接写文字）",
    "[点赞]数字",
    "[收藏]数字",
    "[评论数]数字",
    "[标签]标签1、标签2",
    "[评论1作者]昵称",
    "[评论1点赞]数字",
    "[评论1内容]评论内容",
    "[评论2作者]昵称",
    "[评论2回复对象]评论1",
    "[评论2点赞]数字",
    "[评论2内容]回复评论1的楼中楼内容",
].join("\n");

const DEFAULT_XIAOHONGSHU_NPC_USER_POST_REACTION_PROMPT = [
    "你正在模拟小红书陌生网友对用户刚发布笔记的互动。",
    "根据用户笔记内容、TAG、图片内容、已有评论，生成自然的平台互动。",
    "需要输出点赞数、收藏数、前两个点赞昵称、前两个收藏昵称、评论、内容热度、转粉倾向、关注用户候选昵称和私信。",
    "内容热度看帖子的传播潜力：争议性强、话题性强、容易引战/吃瓜/吐槽/两极讨论，或者强共鸣强情绪的帖子热度更高；纯日常水帖热度低。",
    "转粉倾向看内容能不能让人点关注：有干货、教程、攻略、强共鸣、独特人设、明确风格的内容更高；随手水帖更低。",
    "关注用户只给最多 8 个候选昵称，实际新增粉丝数由系统根据互动数据计算，不要自己报新增关注数字。",
    "All generated comments and replies must come from NPC Xiaohongshu strangers, not from the post author.",
    "The post author must never appear as a generated commenter, replier, liker, saver, follower, or private-message sender.",
    "Do not use the user's nickname, Xiaohongshu ID, profile name, configured persona name, or wording such as \"楼主\", \"本人\", or \"我自己\" to imply the user is interacting with their own note.",
    "绝对禁止以{{user}}身份评论、回复。",
    "评论条数按下方【本次互动要求】生成（默认 3 到 15 条路人主评论），每条评论都要给出点赞数：点赞数根据这条笔记的点赞数合理分配（热度低时个位数，热度高时几十到几百），单条评论点赞数不要超过笔记总点赞数。",
    "评论可以包含楼中楼；如需楼中楼，使用 [评论N回复对象]评论M。",
    "楼中楼示例：评论2回复评论1时，必须写 [评论2回复对象]评论1，不要写昵称、评论ID或其他文字。",
    "",
    "活人感要求：",
    "- 评论要短、口语化，像随手一打的真实评论，可用黑话/表情/不完整句；不煽情、不装逼、不写小作文。",
    "- 评论落到具体的图/正文/TAG细节或真实反应（吐槽、好奇、共鸣、调侃、提问、求链接、踩雷提醒），*绝对禁止讲大道理、爹味说教、强行升华或客服式总结*。",
    "- 评论区禁止一边倒夸楼主；NPC不脸谱化，多种性格并存（尖锐/温和/挑事/看戏/蹲后续/抬杠/跑题），可有不同观点甚至轻微争执。",
    "- *绝对禁止“引用笔记原文+这句太真实了”这种格式*。",
    "- 私信也要口语自然，别像客服或营销号。",
    "",
    "输出格式：",
    "#用户笔记互动",
    "[点赞]数字",
    "[点赞用户1]昵称",
    "[点赞用户2]昵称",
    "[收藏]数字",
    "[收藏用户1]昵称",
    "[收藏用户2]昵称",
    "[内容热度]高/中/低",
    "[转粉倾向]高/中/低",
    "[关注用户1]昵称",
    "[关注用户2]昵称",
    "[关注用户3]昵称",
    "",
    "[评论1作者]昵称",
    "[评论1点赞]数字",
    "[评论1内容]评论内容",
    "[评论2作者]昵称",
    "[评论2回复对象]评论1",
    "[评论2点赞]数字",
    "[评论2内容]楼中楼回复内容",
    "",
    "#私信1",
    "[名称]昵称",
    "[正文]私信内容",
].join("\n");

const DEFAULT_XIAOHONGSHU_NPC_COMMENT_REPLY_PROMPT = [
    "你正在模拟小红书陌生网友在一条笔记评论区里继续接话。",
    "根据笔记内容、用户刚发的评论/回复、被回复评论和已有评论，生成自然的评论区回复。",
    "回复可以来自被评论的人，也可以来自其他路人；如果不适合回复，可以只输出 1 条。",
    "绝对禁止以{{user}}身份评论、回复。",
    "如需楼中楼，使用 [评论N回复评论ID]填写上下文里给出的评论ID。",
    "评论ID 示例：如果上下文里有 [评论ID]某条真实评论ID，回复这条评论时就写 [评论1回复评论ID]某条真实评论ID。",
    "不要填写“评论1”、昵称、“被回复评论ID”、“候选评论ID”等占位文字；必须完整复制上下文里的真实 [评论ID]。",
    "",
    "活人感要求：",
    "- 回复像真实评论区接话，短、口语、就事论事，可用黑话/表情/梗；不写小作文、不煽情、不装逼。",
    "- 接住对方的具体那句话自然往下聊（调侃、反问、附和、轻怼、跑题），*绝对禁止说教、爹味、强行升华或客服式回应*。",
    "- 多条回复之间性格各异、可有不同观点甚至拌嘴，禁止集体吹捧楼主或某一方。",
    "- *绝对禁止“引用对方原话+这句太真实了”这种格式*。",
    "",
    "输出格式：",
    "#评论回复",
    "[评论1作者]昵称",
    "[评论1回复评论ID]从上下文复制的真实评论ID",
    "[评论1内容]回复内容",
    "",
    "[评论2作者]昵称",
    "[评论2回复评论ID]从上下文复制的真实评论ID",
    "[评论2内容]回复内容",
].join("\n");

const DEFAULT_XIAOHONGSHU_NPC_MORE_COMMENTS_PROMPT = [
    "你正在模拟小红书陌生网友继续参与一条笔记的评论区讨论。",
    "根据笔记标题、正文、TAG、图片内容、互动数据和已有评论，默认生成 5 到 6 条新的自然评论（最多不超过 8 条）。",
    "每条新评论都要有 [评论N点赞] 数字：根据这条笔记的点赞数给评论分配点赞数（热评高一些，普通评论低一些，要有高低差、不要全部一样；单条评论点赞不要超过笔记点赞数）。",
    "这些评论可以是普通评论，也可以是楼中楼回复；需要像真实小红书评论区，不要像机器人总结。",
    "绝对禁止以{{user}}身份评论、回复。",
    "如果回复本次新生成的前面评论，使用 [评论N回复对象]评论M，其中 M 必须是前面已经出现过的本次评论编号。",
    "如果回复已有评论，使用 [评论N回复评论ID]完整复制上下文里的真实 [评论ID]。",
    "楼中楼示例：评论2回复本次评论1时，写 [评论2回复对象]评论1；回复已有评论时，写 [评论2回复评论ID]从上下文复制的真实评论ID。",
    "",
    "活人感要求：",
    "- 评论短、口语化、就事论事，可用黑话/表情/梗；不写小作文、不煽情、不装逼，别像机器人总结。",
    "- NPC多种性格并存（尖锐/温和/挑事/看戏/蹲后续/抬杠/跑题/求链接），禁止一边倒夸楼主，可有不同观点甚至拌嘴。",
    "- 评论落到笔记/已有评论的具体点，*绝对禁止讲大道理、爹味说教、强行升华*。",
    "- *绝对禁止“引用原文+这句太真实了”这种格式*。",
    "",
    "输出格式：",
    "#更多评论",
    "[评论1作者]昵称",
    "[评论1点赞]数字",
    "[评论1内容]评论内容",
    "[评论2作者]昵称",
    "[评论2回复对象]评论1",
    "[评论2点赞]数字",
    "[评论2内容]回复评论1的楼中楼内容",
    "[评论3作者]昵称",
    "[评论3回复评论ID]从上下文复制的真实评论ID",
    "[评论3点赞]数字",
    "[评论3内容]回复已有评论的楼中楼内容",
].join("\n");

const DEFAULT_XIAOHONGSHU_NPC_DM_REPLY_PROMPT = [
    "你正在模拟小红书私信里的陌生网友回复用户。",
    "根据对话对象、用户刚发的私信、历史私信和相关笔记信息，生成自然的私信回复。",
    "可以连续回复 1 到 4 条消息；每条消息要像真实聊天，可以短句、口语、带 emoji，也可以分多条发。",
    "不要替用户说话，不要输出系统解释，不要输出 Markdown。",
    "别客服腔、别营销号腔，符合这个陌生网友的身份和性格，自然像真人私聊。",
    "",
    "输出格式：",
    "#私信回复1",
    "[正文]回复内容",
    "",
    "#私信回复2",
    "[正文]第二条回复内容",
].join("\n");

const DEFAULT_XIAOHONGSHU_SETTINGS = {
    theme: "light",
    bilingualTranslationEnabled: true,
    collapseBilingualTranslation: true,
    bilingualTranslationPrompt: DEFAULT_XIAOHONGSHU_BILINGUAL_PROMPT,
    npcIdentityGuardPrompt: DEFAULT_XIAOHONGSHU_NPC_IDENTITY_GUARD_PROMPT,
    npcFeedPrompt: DEFAULT_XIAOHONGSHU_NPC_FEED_PROMPT,
    npcUserPostReactionPrompt: DEFAULT_XIAOHONGSHU_NPC_USER_POST_REACTION_PROMPT,
    npcCommentReplyPrompt: DEFAULT_XIAOHONGSHU_NPC_COMMENT_REPLY_PROMPT,
    npcMoreCommentsPrompt: DEFAULT_XIAOHONGSHU_NPC_MORE_COMMENTS_PROMPT,
    npcDmReplyPrompt: DEFAULT_XIAOHONGSHU_NPC_DM_REPLY_PROMPT,
    participantCharacterIds: [],
    characterEmojiAllowedIds: [],
    sendToCharacterProbability: 60,
    fame: { persona: "", likesMin: "", likesMax: "", commentMin: "3", commentMax: "15" },
    preferencePrompt: "",
    discoverFeedCount: 6,
    videoFeedCount: 6,
    dislikedNotes: [],
};

// ============================================================
// 通用小工具
// ============================================================

function makeId(prefix) {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function cleanText(value, maxLength) {
    return String(value ?? "")
        .replace(/\u0000/g, "")
        .trim()
        .slice(0, maxLength);
}

function cleanMultiline(value, maxLength) {
    return cleanText(value, maxLength)
        .replace(/\r\n?/g, "\n")
        .replace(/\\n/g, "\n")
        .replace(/\n{4,}/g, "\n\n\n");
}

function hashString(value) {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
        hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
    }
    return hash.toString(36);
}

function numberOr(value, fallback) {
    if (typeof value === "number") return Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback;
    const normalized = String(value ?? "")
        .trim()
        .replace(/[,，\s]/g, "");
    if (!normalized) return fallback;
    const tenThousandMatch = /^(-?\d+(?:\.\d+)?)[wW万](?:(\d+(?:\.\d+)?)(?:[kK千])?)?$/.exec(normalized);
    if (tenThousandMatch) {
        const main = Number(tenThousandMatch[1]);
        const tail = tenThousandMatch[2] ? Number(tenThousandMatch[2]) : 0;
        if (Number.isFinite(main) && Number.isFinite(tail)) {
            return Math.max(0, Math.round(main * 10000 + tail * 1000));
        }
    }
    const thousandMatch = /^(-?\d+(?:\.\d+)?)[kK千](?:(\d+(?:\.\d+)?)(?:百)?)?$/.exec(normalized);
    if (thousandMatch) {
        const main = Number(thousandMatch[1]);
        const tail = thousandMatch[2] ? Number(thousandMatch[2]) : 0;
        if (Number.isFinite(main) && Number.isFinite(tail)) {
            return Math.max(0, Math.round(main * 1000 + tail * 100));
        }
    }
    const parsed = Number(normalized.replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(parsed)) return fallback;
    if (/[wW万]/.test(normalized)) return Math.max(0, Math.round(parsed * 10000));
    if (/[kK千]/.test(normalized)) return Math.max(0, Math.round(parsed * 1000));
    return Math.max(0, Math.round(parsed));
}

function optionalPositiveNumber(value) {
    const parsed = numberOr(value, 0);
    return parsed > 0 ? parsed : undefined;
}

function normalizeTags(value) {
    const items = Array.isArray(value)
        ? value
        : typeof value === "string"
            ? value.split(/[,，、#\s]+/)
            : [];
    return Array.from(new Set(items.map(item => cleanText(item, 18)).filter(Boolean))).slice(0, 6);
}

function normalizeNameList(value) {
    const items = Array.isArray(value)
        ? value
        : typeof value === "string"
            ? value.split(/[,，、\n]+/)
            : [];
    return Array.from(new Set(items.map(item => cleanText(item, 24)).filter(Boolean))).slice(0, 2);
}

function normalizeIdList(value) {
    const items = Array.isArray(value)
        ? value
        : typeof value === "string"
            ? value.split(/[,，、\n]+/)
            : [];
    return Array.from(new Set(items.map(item => cleanText(item, 180)).filter(Boolean)));
}

function parseNotificationCountFromText(text) {
    const match = text.match(/等\s*([0-9][\d.,，]*(?:\.\d+)?\s*(?:[kKwW万千])?)\s*人/);
    return match ? numberOr(match[1], 1) : 1;
}

// ============================================================
// 用户身份（源 lib/settings-storage.ts resolveUserIdentity 的 mie 简化版）
// mie 没有全局用户身份系统；角色对象上的 myName 即“我对该角色的称呼/用户名”。
// ============================================================

function xhsResolveUserIdentityName(characterId) {
    if (characterId && typeof db !== "undefined" && Array.isArray(db.characters)) {
        const character = db.characters.find(item => item && item.id === characterId);
        const name = cleanText(character ? character.myName : "", 80);
        if (name) return name;
    }
    return "";
}

// ============================================================
// 存储（lib/xiaohongshu-storage.ts）
// ============================================================

const XHS_STATE_KEY = "ai_phone_xiaohongshu_state_v1";
const LEGACY_DEFAULT_NICKNAME = "我";
const LEGACY_DEFAULT_GENDER = "未设置";

function makeXiaohongshuNpcId(name) {
    const normalized = cleanText(name, 60) || "小红书用户";
    return `npc_${hashString(normalized)}`;
}

function getXiaohongshuCharacterList() {
    if (typeof db !== "undefined" && Array.isArray(db.characters)) return db.characters;
    return [];
}

function getDefaultXiaohongshuProfile() {
    const identityName = xhsResolveUserIdentityName();
    return {
        ...DEFAULT_XIAOHONGSHU_PROFILE,
        nickname: cleanText(identityName, 40) || DEFAULT_XIAOHONGSHU_PROFILE.nickname,
        gender: DEFAULT_XIAOHONGSHU_PROFILE.gender,
    };
}

function normalizeXiaohongshuProfile(raw) {
    const record = raw && typeof raw === "object" ? raw : {};
    const defaults = getDefaultXiaohongshuProfile();
    const nickname = cleanText(record.nickname, 40);
    const gender = cleanText(record.gender, 20);
    return {
        nickname: !nickname || nickname === LEGACY_DEFAULT_NICKNAME ? defaults.nickname : nickname,
        handle: cleanText(record.handle, 40) || defaults.handle,
        ipLocation: cleanText(record.ipLocation ?? record.ip_location, 40) || defaults.ipLocation,
        signature: cleanMultiline(record.signature ?? record.bio, 160) || defaults.signature,
        avatar: (typeof record.avatar === "string" && (record.avatar.startsWith("data:image/") || record.avatar.startsWith("https://") || record.avatar.startsWith("http://"))) ? record.avatar : "",
        gender: !gender || gender === LEGACY_DEFAULT_GENDER ? defaults.gender : gender,
        followingCount: numberOr(record.followingCount ?? record.following_count, defaults.followingCount),
        followerCount: numberOr(record.followerCount ?? record.follower_count, defaults.followerCount),
        likedAndSavedCount: numberOr(record.likedAndSavedCount ?? record.liked_and_saved_count, defaults.likedAndSavedCount),
        coverImageAssetId: cleanText(record.coverImageAssetId ?? record.cover_image_asset_id, 160) || defaults.coverImageAssetId,
    };
}

// 账号热度（类似抖音「知名度」）：博主身份 + 点赞区间 + 路人评论条数区间；收藏数按点赞数自动派生、始终少于点赞数。
function normalizeXiaohongshuFame(raw) {
    const record = raw && typeof raw === "object" ? raw : {};
    const metricText = (value, max) => {
        if (value === "" || value == null) return "";
        const number = Math.round(Number(value));
        if (!Number.isFinite(number) || number < 0) return "";
        return String(Math.min(max, number));
    };
    // 兼容旧字段 likes / comments（旧版平均点赞 / 平均评论），迁移成区间的最小=最大
    let likesMinRaw = record.likesMin;
    let likesMaxRaw = record.likesMax;
    if ((likesMinRaw == null || likesMinRaw === "") && (likesMaxRaw == null || likesMaxRaw === "") && record.likes != null && record.likes !== "") {
        likesMinRaw = record.likes;
        likesMaxRaw = record.likes;
    }
    let commentMinRaw = record.commentMin;
    let commentMaxRaw = record.commentMax;
    if ((commentMinRaw == null || commentMinRaw === "") && (commentMaxRaw == null || commentMaxRaw === "") && record.comments != null && record.comments !== "") {
        commentMinRaw = record.comments;
        commentMaxRaw = record.comments;
    }
    const commentMin = metricText(commentMinRaw, 30) || "3";
    const commentMax = metricText(commentMaxRaw, 30) || "15";
    return {
        persona: cleanText(record.persona, 60),
        likesMin: metricText(likesMinRaw, 999999),
        likesMax: metricText(likesMaxRaw, 999999),
        commentMin: commentMin === "0" ? "1" : commentMin,
        commentMax: commentMax === "0" ? "1" : commentMax,
    };
}

// 每次刷新生成条数：发现页 / 视频页各自设置，默认 6 条，允许 1~20 条
function normalizeXiaohongshuFeedCount(value, fallback = 6) {
    if (value === "" || value == null) return fallback;
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return fallback;
    return Math.max(1, Math.min(20, number));
}

// 长按「不感兴趣」的帖子列表（存到偏好设置里，以后生成避开同类内容）
function normalizeXiaohongshuDislikedNotes(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const list = [];
    for (const item of raw) {
        const record = item && typeof item === "object" ? item : {};
        const title = cleanText(record.title, 120);
        const summary = cleanMultiline(record.summary, 400);
        if (!title && !summary) continue;
        const key = (title + "|" + summary.slice(0, 80)).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const tags = Array.isArray(record.tags)
            ? Array.from(new Set(record.tags.map(tag => cleanText(tag, 30)).filter(Boolean))).slice(0, 8)
            : [];
        list.push({
            id: cleanText(record.id, 120) || makeId("xhs_dislike"),
            noteId: cleanText(record.noteId, 160),
            title: title || summary.slice(0, 60),
            summary,
            tags,
            authorName: cleanText(record.authorName, 60),
            type: record.type === "video" ? "video" : "post",
            createdAt: cleanText(record.createdAt, 40) || new Date().toISOString(),
        });
        if (list.length >= 30) break;
    }
    return list;
}

function normalizeXiaohongshuSettings(raw) {
    const record = raw && typeof raw === "object" ? raw : {};
    const participantCharacterIds = Array.isArray(record.participantCharacterIds)
        ? record.participantCharacterIds.map(id => cleanText(id, 120)).filter(Boolean)
        : [];
    const probability = numberOr(record.sendToCharacterProbability, DEFAULT_XIAOHONGSHU_SETTINGS.sendToCharacterProbability);
    const npcFeedPrompt = cleanMultiline(record.npcFeedPrompt, 8000);
    const npcMoreCommentsPrompt = cleanMultiline(record.npcMoreCommentsPrompt, 8000);
    return {
        theme: record.theme === "dark" ? "dark" : "light",
        bilingualTranslationEnabled: record.bilingualTranslationEnabled !== false,
        collapseBilingualTranslation: record.collapseBilingualTranslation !== false,
        bilingualTranslationPrompt: cleanMultiline(record.bilingualTranslationPrompt, 8000) || DEFAULT_XIAOHONGSHU_SETTINGS.bilingualTranslationPrompt,
        npcIdentityGuardPrompt: cleanMultiline(record.npcIdentityGuardPrompt, 8000) || DEFAULT_XIAOHONGSHU_SETTINGS.npcIdentityGuardPrompt,
        // 旧版默认提示词（不含评论点赞 / 封面字段）自动升级到新版默认：默认 5~6 条评论且每条带点赞数；图文笔记区分图片封面 / 文字封面
        npcFeedPrompt: npcFeedPrompt && npcFeedPrompt.includes("#附近笔记") && npcFeedPrompt.includes("[评论1点赞]") && npcFeedPrompt.includes("[封面类型]") ? npcFeedPrompt : DEFAULT_XIAOHONGSHU_SETTINGS.npcFeedPrompt,
        npcUserPostReactionPrompt: (function () {
            var prompt = cleanMultiline(record.npcUserPostReactionPrompt, 8000);
            if (!prompt || !prompt.includes("[评论1点赞]")) return DEFAULT_XIAOHONGSHU_SETTINGS.npcUserPostReactionPrompt;
            if (!prompt.includes("[内容热度]")) {
                // 旧版默认提示词自动升级：不再由 AI 直接报新增关注数字，改为内容热度 / 转粉倾向 + 候选人昵称
                prompt = prompt
                    .replace(/如果这条笔记可能吸引新粉丝[\s\S]*?省略。?/, "内容热度看帖子的传播潜力：争议性强、话题性强、容易引战/吃瓜/吐槽/两极讨论，或者强共鸣强情绪的帖子热度更高；纯日常水帖热度低。\n转粉倾向看内容能不能让人点关注：有干货、教程、攻略、强共鸣、独特人设、明确风格的内容更高；随手水帖更低。\n关注用户只给最多 8 个候选昵称，实际新增粉丝数由系统根据互动数据计算，不要自己报新增关注数字。")
                    .replace(/需要输出点赞数、收藏数、前两个点赞昵称、前两个收藏昵称、评论、新增关注和私信。/, "需要输出点赞数、收藏数、前两个点赞昵称、前两个收藏昵称、评论、内容热度、转粉倾向、关注用户候选昵称和私信。")
                    .replace(/\[新增关注\]数字\r?\n\[关注用户1\]昵称\r?\n\[关注用户2\]昵称/, "[内容热度]高/中/低\n[转粉倾向]高/中/低\n[关注用户1]昵称\n[关注用户2]昵称\n[关注用户3]昵称");
                if (!prompt.includes("[内容热度]")) prompt = prompt.replace(/\[新增关注\]数字/g, "[内容热度]高/中/低\n[转粉倾向]高/中/低");
            }
            if (!prompt.includes("[关注用户3]昵称") && !prompt.includes("[关注用户3]")) {
                prompt = prompt.replace(/(\[收藏用户2\]昵称[ \t]*\r?\n)/, "$1[关注用户3]昵称\n");
            }
            return prompt.trim() ? prompt : DEFAULT_XIAOHONGSHU_SETTINGS.npcUserPostReactionPrompt;
        })(),
        npcCommentReplyPrompt: cleanMultiline(record.npcCommentReplyPrompt, 8000) || DEFAULT_XIAOHONGSHU_SETTINGS.npcCommentReplyPrompt,
        npcMoreCommentsPrompt: npcMoreCommentsPrompt && npcMoreCommentsPrompt.includes("[评论1点赞]") ? npcMoreCommentsPrompt : DEFAULT_XIAOHONGSHU_SETTINGS.npcMoreCommentsPrompt,
        npcDmReplyPrompt: cleanMultiline(record.npcDmReplyPrompt, 8000) || DEFAULT_XIAOHONGSHU_SETTINGS.npcDmReplyPrompt,
        participantCharacterIds: Array.from(new Set(participantCharacterIds)),
        characterEmojiAllowedIds: Array.from(new Set(Array.isArray(record.characterEmojiAllowedIds)
            ? record.characterEmojiAllowedIds.map(id => cleanText(id, 120)).filter(Boolean)
            : [])),
        sendToCharacterProbability: Math.max(0, Math.min(100, probability)),
        fame: normalizeXiaohongshuFame(record.fame),
        preferencePrompt: cleanMultiline(record.preferencePrompt, 2000),
        discoverFeedCount: normalizeXiaohongshuFeedCount(record.discoverFeedCount, 6),
        videoFeedCount: normalizeXiaohongshuFeedCount(record.videoFeedCount, 6),
        dislikedNotes: normalizeXiaohongshuDislikedNotes(record.dislikedNotes),
    };
}

function normalizeXiaohongshuUserInteractions(raw) {
    const record = raw && typeof raw === "object" ? raw : {};
    return {
        likedNoteIds: normalizeIdList(record.likedNoteIds ?? record.liked_note_ids),
        savedNoteIds: normalizeIdList(record.savedNoteIds ?? record.saved_note_ids),
        commentedNoteIds: normalizeIdList(record.commentedNoteIds ?? record.commented_note_ids),
    };
}

function normalizeXiaohongshuAccount(raw) {
    if (!raw || typeof raw !== "object") return null;
    const record = raw;
    const type = record.type === "user" || record.type === "character" || record.type === "npc" ? record.type : "npc";
    const name = cleanText(record.name ?? record.authorName ?? record.nickname, 60);
    if (!name) return null;
    const id = cleanText(record.id ?? record.authorId ?? record.author_id, 120) || (type === "npc" ? makeXiaohongshuNpcId(name) : type);
    return {
        type,
        id,
        name,
        avatar: cleanText(record.avatar, 500) || undefined,
        followedAt: typeof record.followedAt === "string" ? record.followedAt : new Date().toISOString(),
        sourceNoteId: cleanText(record.sourceNoteId, 160) || undefined,
        sourceNoteTitle: cleanText(record.sourceNoteTitle, 200) || undefined,
        sourceType: cleanText(record.sourceType, 24) || undefined,
    };
}

function dedupeAccounts(accounts) {
    const seen = new Set();
    return accounts.filter((account) => {
        const key = `${account.type}:${account.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function normalizeXiaohongshuSocialGraph(raw) {
    const record = raw && typeof raw === "object" ? raw : {};
    const following = Array.isArray(record.following)
        ? record.following.map(normalizeXiaohongshuAccount).filter(account => Boolean(account))
        : [];
    const followers = Array.isArray(record.followers)
        ? record.followers.map(normalizeXiaohongshuAccount).filter(account => Boolean(account))
        : [];
    return {
        following: dedupeAccounts(following),
        followers: dedupeAccounts(followers),
    };
}

function normalizeXiaohongshuComment(raw, fallbackNoteId = "") {
    if (!raw || typeof raw !== "object") return null;
    const record = raw;
    const noteId = cleanText(record.noteId ?? record.note_id, 160) || fallbackNoteId;
    const text = cleanMultiline(record.text ?? record.content ?? record.body, 600);
    const authorName = cleanText(record.authorName ?? record.author_name, 60);
    if (!noteId || !text || !authorName) return null;
    const id = cleanText(record.id, 180) || makeId("xhs_comment");
    const createdAt = typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString();
    return {
        id,
        noteId,
        authorType: record.authorType === "user" || record.authorType === "character" ? record.authorType : "npc",
        authorId: cleanText(record.authorId ?? record.author_id, 120) || makeXiaohongshuNpcId(authorName),
        authorName,
        text,
        replyTo: cleanText(record.replyTo ?? record.reply_to, 80) || undefined,
        replyToCommentId: cleanText(record.replyToCommentId ?? record.reply_to_comment_id, 180) || undefined,
        ipLocation: cleanText(record.ipLocation ?? record.ip_location ?? record.ip, 30) || undefined,
        likeCount: numberOr(record.likeCount ?? record.like_count, 0),
        dislikeCount: numberOr(record.dislikeCount ?? record.dislike_count, 0),
        liked: record.liked === true,
        disliked: record.disliked === true,
        createdAt,
        unread: record.unread === true,
    };
}

function normalizeXiaohongshuNoteImageFilter(value) {
    const allowed = ["none", "warm", "mono", "vintage", "fresh", "cool"];
    const text = String(value || "").trim();
    return allowed.includes(text) ? text : "none";
}

function normalizeXiaohongshuNoteCrop(value) {
    const allowed = ["original", "1:1", "3:4", "4:3", "4:5"];
    const text = String(value || "").trim();
    return allowed.includes(text) ? text : "original";
}

function normalizeXiaohongshuMentions(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const list = [];
    for (const item of raw) {
        const record = item && typeof item === "object" ? item : {};
        const id = cleanText(record.id, 120);
        const name = cleanText(record.name, 40);
        if (!name && !id) continue;
        const key = id || name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ id, name: name || id });
        if (list.length >= 8) break;
    }
    return list;
}

function normalizeXiaohongshuNoteImageFilter(value) {
    const allowed = ["none", "warm", "mono", "vintage", "fresh", "cool"];
    const text = String(value || "").trim();
    return allowed.includes(text) ? text : "none";
}

function normalizeXiaohongshuNoteCrop(value) {
    const allowed = ["original", "1:1", "3:4", "4:3", "4:5"];
    const text = String(value || "").trim();
    return allowed.includes(text) ? text : "original";
}

function normalizeXiaohongshuMentions(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const list = [];
    for (const item of raw) {
        const record = item && typeof item === "object" ? item : {};
        const id = cleanText(record.id, 120);
        const name = cleanText(record.name, 40);
        if (!name && !id) continue;
        const key = id || name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ id, name: name || id });
        if (list.length >= 8) break;
    }
    return list;
}

// 文字封面配色：纯色/彩色底 + 大字标题封面使用
const XHS_COVER_PALETTE_KEYS = ["tomato", "butter", "mint", "sky", "lilac", "peach", "ink", "cream"];
function normalizeXiaohongshuCoverPalette(value, fallback = "") {
    const key = cleanText(value, 20).toLowerCase();
    return XHS_COVER_PALETTE_KEYS.includes(key) ? key : fallback;
}

const XHS_COVER_SHAPE_KEYS = ["portrait", "landscape", "tall", "wide", "square"];
function normalizeXiaohongshuCoverShape(value) {
    const key = cleanText(value, 20).toLowerCase();
    if (XHS_COVER_SHAPE_KEYS.includes(key)) return key;
    if (/横/.test(key) || /landscape|wide/.test(key)) return "landscape";
    if (/方/.test(key) || /square/.test(key)) return "square";
    if (/竖|长/.test(key) || /portrait|tall/.test(key)) return "portrait";
    return "";
}

function normalizeXiaohongshuNoteImages(raw) {
    if (!Array.isArray(raw)) return undefined;
    const images = raw.map((item) => {
        if (!item || typeof item !== "object") return null;
        const dataUrl = typeof item.dataUrl === "string" && /^data:image\//i.test(item.dataUrl) ? item.dataUrl : undefined;
        const description = cleanMultiline(item.description, 500) || undefined;
        if (!dataUrl && !description) return null;
        return {
            dataUrl,
            description,
            width: optionalPositiveNumber(item.width),
            height: optionalPositiveNumber(item.height),
            filter: normalizeXiaohongshuNoteImageFilter(item.filter),
            crop: normalizeXiaohongshuNoteCrop(item.crop),
        };
    }).filter(Boolean).slice(0, 9);
    return images.length ? images : undefined;
}

function normalizeXiaohongshuNote(raw) {
    if (!raw || typeof raw !== "object") return null;
    const record = raw;
    const id = cleanText(record.id, 160) || makeId("xhs_note");
    const title = cleanText(record.title, 80);
    const body = cleanMultiline(record.body ?? record.content ?? record.text, 3000);
    const authorName = cleanText(record.authorName ?? record.author_name, 60);
    if (!title && !body) return null;
    const comments = Array.isArray(record.comments)
        ? record.comments.map(comment => normalizeXiaohongshuComment(comment, id)).filter(comment => Boolean(comment))
        : [];
    const createdAt = typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString();
    const normalizedImages = normalizeXiaohongshuNoteImages(record.images);
    const firstNormalizedImage = (normalizedImages || [])[0] || {};
    const rawVideoDataUrl = record.videoDataUrl ?? record.video_data_url;
    const videoDataUrl = typeof rawVideoDataUrl === "string" && /^data:video\//i.test(rawVideoDataUrl) ? rawVideoDataUrl : undefined;
    return {
        id,
        type: record.type === "video" ? "video" : "post",
        feedScope: record.feedScope === "nearby" || record.feed_scope === "nearby"
            ? "nearby"
            : (record.feedScope === "follow" || record.feed_scope === "follow" ? "follow" : "discover"),
        source: record.source === "user" || record.source === "character" ? record.source : "npc",
        authorId: cleanText(record.authorId ?? record.author_id, 120) || makeXiaohongshuNpcId(authorName || "小红书用户"),
        authorName: authorName || "小红书用户",
        title: title || body.slice(0, 18) || "未命名笔记",
        body,
        videoDescription: cleanMultiline(record.videoDescription ?? record.video_description, 500) || undefined,
        coverIcon: cleanText(record.coverIcon ?? record.cover_icon, 8) || "✦",
        tone: record.tone === "mist" || record.tone === "blush" || record.tone === "graphite" || record.tone === "card-a" || record.tone === "card-b" || record.tone === "card-c" || record.tone === "card-d" ? record.tone : "ivory",
        coverType: record.coverType === "image" || record.coverType === "text" ? record.coverType : undefined,
        coverTitle: cleanText(record.coverTitle ?? record.cover_title, 28) || undefined,
        coverPalette: normalizeXiaohongshuCoverPalette(record.coverPalette ?? record.cover_palette) || undefined,
        coverShape: normalizeXiaohongshuCoverShape(record.coverShape ?? record.cover_shape) || undefined,
        libraryImageId: cleanText(record.libraryImageId ?? record.library_image_id, 120) || undefined,
        tags: normalizeTags(record.tags),
        likeCount: numberOr(record.likeCount ?? record.like_count, 0),
        saveCount: numberOr(record.saveCount ?? record.save_count, 0),
        commentCount: numberOr(record.commentCount ?? record.comment_count, comments.length),
        liked: record.liked === true,
        saved: record.saved === true,
        recentLikeNames: normalizeNameList(record.recentLikeNames ?? record.recent_like_names),
        recentSaveNames: normalizeNameList(record.recentSaveNames ?? record.recent_save_names),
        comments,
        images: normalizedImages,
        imageAssetId: cleanText(record.imageAssetId ?? record.image_asset_id, 160) || undefined,
        imageDataUrl: typeof record.imageDataUrl === "string" && record.imageDataUrl
            ? record.imageDataUrl
            : (firstNormalizedImage || {}).dataUrl,
        imageDescription: cleanMultiline(record.imageDescription ?? record.image_description, 500)
            || (firstNormalizedImage || {}).description
            || undefined,
        imageWidth: optionalPositiveNumber(record.imageWidth ?? record.image_width) || (firstNormalizedImage || {}).width,
        imageHeight: optionalPositiveNumber(record.imageHeight ?? record.image_height) || (firstNormalizedImage || {}).height,
        imageCompressedAt: typeof record.imageCompressedAt === "string" ? record.imageCompressedAt : undefined,
        imageCleanedAt: typeof record.imageCleanedAt === "string" ? record.imageCleanedAt : undefined,
        imageFilter: normalizeXiaohongshuNoteImageFilter(record.imageFilter ?? (firstNormalizedImage || {}).filter),
        imageCrop: normalizeXiaohongshuNoteCrop(record.imageCrop ?? (firstNormalizedImage || {}).crop),
        location: cleanText(record.location ?? record.poi ?? record.place, 60) || undefined,
        mentions: normalizeXiaohongshuMentions(record.mentions ?? record.mentionedCharacters ?? record.mentioned_characters),
        videoDataUrl,
        createdAt,
        updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : createdAt,
    };
}

function normalizeNotification(raw) {
    if (!raw || typeof raw !== "object") return null;
    const record = raw;
    const text = cleanMultiline(record.text, 600);
    const actorName = cleanText(record.actorName ?? record.actor_name, 60);
    if (!text || !actorName) return null;
    const type = record.type === "save" || record.type === "comment" || record.type === "dm" || record.type === "follow"
        ? record.type
        : "like";
    const createdAt = typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString();
    const followerNames = Array.isArray(record.followerNames)
        ? Array.from(new Set(record.followerNames.map(name => cleanText(name, 60)).filter(Boolean))).slice(0, 40)
        : [];
    const parsedCount = numberOr(
        record.count ?? record.actorCount ?? record.actor_count,
        type === "like" || type === "save" || type === "follow" ? parseNotificationCountFromText(text) : 1,
    );
    return {
        id: cleanText(record.id, 160) || makeId("xhs_notice"),
        type,
        noteId: cleanText(record.noteId ?? record.note_id, 160) || undefined,
        actorName,
        text,
        count: type === "like" || type === "save" || type === "follow" ? Math.max(1, Math.round(parsedCount)) : undefined,
        followerNames: type === "follow" && followerNames.length ? followerNames : undefined,
        sourceNoteTitle: cleanText(record.sourceNoteTitle ?? record.source_note_title, 120) || undefined,
        thumbnailText: cleanText(record.thumbnailText ?? record.thumbnail_text, 80) || undefined,
        direction: record.direction === "outgoing" ? "outgoing" : record.direction === "incoming" ? "incoming" : undefined,
        threadId: cleanText(record.threadId ?? record.thread_id, 180) || undefined,
        threadName: cleanText(record.threadName ?? record.thread_name, 60) || undefined,
        unread: record.unread !== false,
        createdAt,
    };
}

function normalizeXiaohongshuPublishDraft(raw) {
    if (!raw || typeof raw !== "object") return null;
    const record = raw;
    const images = normalizeXiaohongshuNoteImages(record.images) || [];
    const rawVideo = record.videoDataUrl;
    const videoDataUrl = typeof rawVideo === "string" && /^data:video\//i.test(rawVideo) ? rawVideo : undefined;
    const title = cleanText(record.title, 80);
    const body = cleanMultiline(record.body, 3000);
    const hasContent = title || body || images.length || videoDataUrl || cleanText(record.location, 60) || normalizeXiaohongshuMentions(record.mentions).length || cleanMultiline(record.videoDescription, 500);
    if (!hasContent) return null;
    return {
        id: cleanText(record.id, 120) || makeId("xhs_draft"),
        type: record.type === "video" ? "video" : "post",
        title,
        body,
        tagInput: cleanText(record.tagInput ?? (Array.isArray(record.tags) ? record.tags.join(" ") : record.tags), 200),
        images,
        videoDataUrl,
        videoName: cleanText(record.videoName, 120) || undefined,
        videoDescription: cleanMultiline(record.videoDescription, 500) || "",
        location: cleanText(record.location, 60) || undefined,
        mentions: normalizeXiaohongshuMentions(record.mentions),
        createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
    };
}

function normalizeXiaohongshuPublishDrafts(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeXiaohongshuPublishDraft).filter(Boolean).slice(0, 20);
}

function normalizeXiaohongshuPendingGrowth(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map(item => {
        if (!item || typeof item !== "object") return null;
        const followers = Array.isArray(item.followers)
            ? item.followers.map(normalizeXiaohongshuAccount).filter(account => Boolean(account))
            : [];
        if (!followers.length) return null;
        return {
            id: cleanText(item.id, 120) || makeId("xhs_growth_batch"),
            noteId: cleanText(item.noteId, 160) || undefined,
            noteTitle: cleanText(item.noteTitle, 200) || undefined,
            followers,
            delayMs: Math.max(0, Math.round(numberOr(item.delayMs, 0))),
            dueAt: Math.max(0, Math.round(numberOr(item.dueAt, 0))),
            createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
        };
    }).filter(Boolean).slice(0, 30);
}

function normalizeXiaohongshuGrowthLog(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map(item => {
        if (!item || typeof item !== "object") return null;
        const delta = Math.max(0, Math.round(numberOr(item.delta ?? item.count, 0)));
        if (!delta) return null;
        return {
            id: cleanText(item.id, 120) || makeId("xhs_growth_log"),
            noteId: cleanText(item.noteId, 160) || undefined,
            noteTitle: cleanText(item.noteTitle, 200) || undefined,
            delta,
            followerNames: Array.isArray(item.followerNames) ? item.followerNames.map(name => cleanText(name, 60)).filter(Boolean).slice(0, 30) : [],
            kind: cleanText(item.kind, 24) || "npc",
            createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
        };
    }).filter(Boolean).slice(0, 200);
}

function createDefaultXiaohongshuState() {
    return {
        profile: getDefaultXiaohongshuProfile(),
        settings: { ...DEFAULT_XIAOHONGSHU_SETTINGS, participantCharacterIds: [], characterEmojiAllowedIds: [] },
        notes: [],
        feedHiddenNoteIds: [],
        publishDrafts: [],
        recentViewedNoteIds: [],
        notifications: [],
        userInteractions: normalizeXiaohongshuUserInteractions(null),
        socialGraph: normalizeXiaohongshuSocialGraph(null),
        pendingGrowth: [],
        growthLog: [],
        updatedAt: new Date().toISOString(),
    };
}

function loadXiaohongshuState() {
    if (typeof window === "undefined") return createDefaultXiaohongshuState();
    try {
        const raw = xhsKvGet(XHS_STATE_KEY);
        if (!raw) return createDefaultXiaohongshuState();
        const parsed = JSON.parse(raw);
        const notes = Array.isArray(parsed.notes)
            ? parsed.notes.map(normalizeXiaohongshuNote).filter(note => Boolean(note))
            : [];
        const noteSourceById = new Map(notes.map(note => [note.id, note.source]));
        const notifications = Array.isArray(parsed.notifications)
            ? parsed.notifications
                .map(normalizeNotification)
                .filter(notice => Boolean(notice))
                .filter((notice) => {
                    if (!notice.noteId) return true;
                    const source = noteSourceById.get(notice.noteId);
                    return !source || source === "user";
                })
            : [];
        const rawInteractions = parsed.userInteractions ?? parsed.user_interactions;
        const userInteractions = normalizeXiaohongshuUserInteractions(rawInteractions);
        if (!rawInteractions) {
            userInteractions.likedNoteIds = notes.filter(note => note.liked).map(note => note.id);
            userInteractions.savedNoteIds = notes.filter(note => note.saved).map(note => note.id);
            userInteractions.commentedNoteIds = notes.filter(note => note.comments.some(comment => comment.authorType === "user")).map(note => note.id);
        }
        return {
            profile: normalizeXiaohongshuProfile(parsed.profile),
            settings: normalizeXiaohongshuSettings(parsed.settings),
            notes,
            feedHiddenNoteIds: normalizeIdList(parsed.feedHiddenNoteIds ?? parsed.feed_hidden_note_ids),
            publishDrafts: normalizeXiaohongshuPublishDrafts(parsed.publishDrafts ?? parsed.publish_drafts),
            recentViewedNoteIds: normalizeIdList(parsed.recentViewedNoteIds ?? parsed.recent_viewed_note_ids).slice(0, 30),
            notifications,
            userInteractions,
            socialGraph: normalizeXiaohongshuSocialGraph(parsed.socialGraph ?? parsed.social_graph),
            pendingGrowth: normalizeXiaohongshuPendingGrowth(parsed.pendingGrowth ?? parsed.pending_growth),
            growthLog: normalizeXiaohongshuGrowthLog(parsed.growthLog ?? parsed.growth_log),
            updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
        };
    } catch {
        return createDefaultXiaohongshuState();
    }
}

function saveXiaohongshuState(state) {
    const next = { ...state, updatedAt: new Date().toISOString() };
    xhsKvSet(XHS_STATE_KEY, JSON.stringify(next));
    return next;
}

function resetXiaohongshuState() {
    xhsKvRemove(XHS_STATE_KEY);
    return createDefaultXiaohongshuState();
}

function createUserXiaohongshuNote(input, profile) {
    const now = new Date().toISOString();
    const rawImages = Array.isArray(input.images) && input.images.length
        ? input.images
        : (input.image ? [input.image] : []);
    const images = normalizeXiaohongshuNoteImages(rawImages) || [];
    const first = images[0] || {};
    const legacyImage = input.image && typeof input.image === "object" ? input.image : {};
    const firstDataUrl = first.dataUrl || (typeof legacyImage.dataUrl === "string" && legacyImage.dataUrl ? legacyImage.dataUrl : undefined);
    const firstDesc = first.description || cleanMultiline(legacyImage.description, 500) || undefined;
    const hasImage = Boolean(firstDataUrl || firstDesc || legacyImage.assetId);
    const isVideo = input.type === "video";
    const rawVideo = input.videoDataUrl;
    const videoDataUrl = typeof rawVideo === "string" && /^data:video\//i.test(rawVideo) ? rawVideo : undefined;
    const location = cleanText(input.location, 60) || undefined;
    const mentions = normalizeXiaohongshuMentions(input.mentions);
    const imageFilter = normalizeXiaohongshuNoteImageFilter(first.filter);
    const imageCrop = normalizeXiaohongshuNoteCrop(first.crop);
    return {
        id: makeId("xhs_user_note"),
        type: isVideo ? "video" : "post",
        source: "user",
        authorId: "user",
        authorName: profile.nickname || "我",
        title: cleanText(input.title, 80) || cleanMultiline(input.body, 120).slice(0, 24) || (isVideo ? "新的视频" : "新的笔记"),
        body: cleanMultiline(input.body, 3000),
        coverIcon: isVideo ? "▶" : (firstDataUrl ? "▧" : "✎"),
        videoDescription: isVideo ? (cleanMultiline(input.videoDescription, 500) || undefined) : undefined,
        tone: "ivory",
        tags: normalizeTags(input.tags),
        likeCount: 0,
        saveCount: 0,
        commentCount: 0,
        liked: false,
        saved: false,
        recentLikeNames: [],
        recentSaveNames: [],
        comments: [],
        images: images.length ? images : undefined,
        imageAssetId: legacyImage.assetId,
        imageDataUrl: firstDataUrl,
        imageDescription: firstDesc,
        imageWidth: optionalPositiveNumber(first.width || legacyImage.width),
        imageHeight: optionalPositiveNumber(first.height || legacyImage.height),
        imageFilter,
        imageCrop,
        location,
        mentions,
        videoDataUrl,
        createdAt: now,
        updatedAt: now,
    };
}

function pickGeneratedCommentIp(authorName) {
    const list = ["江苏", "广东", "浙江", "山东", "河南", "四川", "湖北", "湖南", "北京", "上海", "安徽", "江西", "福建", "河北", "辽宁", "陕西", "重庆", "天津", "广西", "云南", "贵州", "山西", "黑龙江", "吉林", "内蒙古", "新疆", "甘肃", "海南", "加拿大", "美国", "日本", "英国", "澳大利亚"];
    let hash = 0;
    const str = String(authorName || "npc");
    for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    return list[hash % list.length];
}
// ── 生成内容的小红书表情（按内容/语气克制添加，不是每条都加）──────────
const XHS_AUTO_EMOJI_IDS = [
    "笑哭R", "笑哭了R", "大笑R", "嘻嘻R", "捂脸R", "扶额R", "流汗R", "尬住R", "呃R",
    "哭惹R", "泪崩R", "抽泣R", "可怜R", "叹气R", "失望R",
    "生气R", "抓狂R", "火R", "辣椒R",
    "心心眼R", "超喜欢R", "爱心R", "亲一个R", "色色R", "害羞R", "萌萌哒R", "哇R", "偷笑R", "坏笑R",
    "赞R", "点赞R", "棒R", "鼓掌R", "庆祝R", "加油R",
    "吃瓜R", "蹲后续H", "暗中观察R", "放大镜R", "黑薯问号R", "斜眼R", "doge",
    "喝奶茶R", "咖啡R", "草莓R", "桃子R", "红薯R",
];
const XHS_AUTO_EMOJI_RULES = [
    { ids: ["笑哭R", "笑哭了R", "大笑R", "嘻嘻R"], re: /哈哈|笑死|笑不活|笑疯|绷不住|太好笑|搞笑|沙雕|乐死|笑出声|笑喷/ },
    { ids: ["生气R", "抓狂R", "火R", "辣椒R"], re: /生气|气死|气炸|火大|愤怒|抓狂|烦死|暴躁|讨厌|烦人/ },
    { ids: ["哭惹R", "泪崩R", "抽泣R", "可怜R"], re: /想哭|哭了|哭死|到哭|泪目|破防|心碎|委屈|难过|伤心|emo|眼泪|心酸|心疼|好惨|太惨|抽泣|泪崩/ },
    { ids: ["捂脸R", "扶额R", "流汗R", "尬住R", "呃R"], re: /无语|服了|离谱|裂开|崩溃|尴尬|社死|翻车|麻了|丢人/ },
    { ids: ["吃瓜R", "蹲后续H", "暗中观察R", "放大镜R"], re: /吃瓜|蹲.*后续|求后续|等后续|后续呢|围观|真的假的|有瓜|等更新|求更新/ },
    { ids: ["心心眼R", "超喜欢R", "爱心R", "亲一个R"], re: /喜欢|心动|爱了|好爱|太爱|好帅|好美|绝美|颜值|种草|安利|宝藏|爱死|好康/ },
    { ids: ["色色R", "心心眼R"], re: /色色|馋了|流口水|斯哈/ },
    { ids: ["赞R", "点赞R", "棒R", "鼓掌R"], re: /好吃|好香|太香|好用|推荐|干货|教程|学到了|厉害|优秀|太牛|绝绝子|必看|必收藏|成功|上岸|稳了|好看|漂亮|惊艳|yyds/i },
    { ids: ["喝奶茶R", "咖啡R", "草莓R", "桃子R", "红薯R"], re: /奶茶|咖啡|甜品|下午茶|蛋糕|火锅|烧烤|探店|美食|零食|草莓|桃子|红薯|螺蛳粉|面包/ },
    { ids: ["黑薯问号R", "呃R"], re: /为什么|为啥|怎么|求问|有人知道|不懂|求解|[？?]$/ },
    { ids: ["叹气R", "失望R", "可怜R"], re: /唉|叹气|心累|好累|累死|无奈|算了|没戏|失望|可惜/ },
    { ids: ["害羞R", "萌萌哒R", "亲一个R", "偷笑R"], re: /害羞|脸红|不好意思|么么|亲亲|贴贴|抱抱|夸夸|甜甜|甜到/ },
    { ids: ["庆祝R", "加油R", "鼓掌R", "棒R"], re: /加油|冲鸭|冲啊|毕业|录取|通过了|生日|快乐|恭喜|庆祝|终于|胜利/ },
    { ids: ["哇R", "萌萌哒R", "嘻嘻R", "爱心R"], re: /宝宝|猫咪|狗狗|猫|狗|萌|治愈|开心|幸福|好耶|惊喜|软乎乎|可爱/ },
    { ids: ["偷笑R", "坏笑R", "doge", "斜眼R"], re: /嘿嘿|偷偷|坏笑|懂的都懂|暗示|调侃|^哼/ },
];
function hashXhsEmojiRoll(text) {
    let hash = 2166136261;
    const str = String(text || "");
    for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967296;
}
function pickXhsAutoEmojiId(text, options = {}) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    // 已经带有任意 [xxx] 表情或方括号占位（比如 @ 提及）就不重复添加
    if (/\[[^\[\]\n]{1,24}\]/.test(raw)) return "";
    if (raw.length < 4) return "";
    const chance = Number.isFinite(options.chance) ? options.chance : 0.32;
    const salt = options.salt || "";
    if (hashXhsEmojiRoll("roll|" + salt + "|" + raw) >= chance) return "";
    for (const rule of XHS_AUTO_EMOJI_RULES) {
        if (!rule.re.test(raw)) continue;
        const pick = hashXhsEmojiRoll("pick|" + salt + "|" + raw);
        return rule.ids[Math.floor(pick * rule.ids.length) % rule.ids.length];
    }
    return "";
}
function decorateXhsGeneratedText(text, options = {}) {
    const raw = String(text ?? "");
    if (!raw.trim()) return raw;
    const emojiId = pickXhsAutoEmojiId(raw, options);
    if (!emojiId) return raw;
    return raw.replace(/[ \t]+$/, "") + "[" + emojiId + "]";
}
function decorateXhsGeneratedNoteText(note, key) {
    if (!note || typeof note !== "object") return note;
    const source = key === "title" ? note.title : note.body;
    const salt = "note-" + key + "|" + (note.authorName || note.source || "") + "|" + String(note.title || "").slice(0, 24);
    const decorated = decorateXhsGeneratedText(source, { chance: key === "title" ? 0.35 : 0.62, salt });
    if (decorated === source) return note;
    return { ...note, [key]: decorated };
}
function decorateXhsGeneratedNote(note) {
    if (!note || typeof note !== "object") return note;
    return decorateXhsGeneratedNoteText(decorateXhsGeneratedNoteText(note, "title"), "body");
}
function buildXiaohongshuAutoEmojiPromptBlock() {
    return [
        "<xiaohongshu_emoji_usage>",
        "表情使用（可选，按内容克制使用）：可以自然加入少量小红书表情，写成英文方括号包裹的表情名，例如 [笑哭R]、[赞R]、[捂脸R]、[心心眼R]、[吃瓜R]、[蹲后续H]、[哇R]、[害羞R]、[哭惹R]、[萌萌哒R]。",
        "只能使用以下表情名：[" + XHS_AUTO_EMOJI_IDS.join("]、[") + "]。",
        "不要用普通 emoji 字符，也不要每一条都加：评论/回复大约每 3～4 条里有 1 条带 1 个表情即可；一篇笔记的标题和正文按内容最多加 1～2 个，不要堆砌。",
        "</xiaohongshu_emoji_usage>",
    ].join("\n");
}
const XHS_AUTO_EMOJI_ID_SET = new Set(XHS_AUTO_EMOJI_IDS);
function buildXiaohongshuNoEmojiPromptBlock() {
    return [
        "<xiaohongshu_emoji_usage>",
        "本次禁止使用任何小红书表情或 emoji：不要输出 [笑哭R] 这类方括号表情名，也不要输出普通 emoji 字符。",
        "</xiaohongshu_emoji_usage>",
    ].join("\n");
}
function isXiaohongshuCharacterEmojiAllowed(characterId, settings) {
    if (!characterId) return false;
    let current = settings && typeof settings === "object" ? settings : null;
    if (!current) {
        try {
            const saved = loadXiaohongshuState();
            current = saved && saved.settings ? saved.settings : null;
        } catch (error) { current = null; }
    }
    const list = current && Array.isArray(current.characterEmojiAllowedIds) ? current.characterEmojiAllowedIds : [];
    return list.indexOf(String(characterId)) >= 0;
}
function buildXiaohongshuCharacterEmojiPromptBlock(characterId, settings) {
    return isXiaohongshuCharacterEmojiAllowed(characterId, settings)
        ? buildXiaohongshuAutoEmojiPromptBlock()
        : buildXiaohongshuNoEmojiPromptBlock();
}
function sanitizeXiaohongshuEmojiText(text) {
    let value = String(text ?? "");
    if (!value) return value;
    value = value.replace(/\[([^\[\]\n]{1,24})\]/g, (match, name) => (XHS_AUTO_EMOJI_ID_SET.has(name) ? "" : match));
    value = value.replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/g, "");
    return value.replace(/[ \t]{2,}/g, " ").trim();
}
function sanitizeXiaohongshuCharacterPost(post, allowed) {
    if (!post || allowed) return post;
    return {
        ...post,
        title: sanitizeXiaohongshuEmojiText(post.title),
        body: sanitizeXiaohongshuEmojiText(post.body),
        videoDescription: post.videoDescription ? sanitizeXiaohongshuEmojiText(post.videoDescription) : post.videoDescription,
        imageDescription: post.imageDescription ? sanitizeXiaohongshuEmojiText(post.imageDescription) : post.imageDescription,
        coverTitle: post.coverTitle ? sanitizeXiaohongshuEmojiText(post.coverTitle) : post.coverTitle,
    };
}
function sanitizeXiaohongshuCharacterReaction(reaction, allowed) {
    if (!reaction || allowed) return reaction;
    return {
        ...reaction,
        comment: sanitizeXiaohongshuEmojiText(reaction.comment),
        thread: Array.isArray(reaction.thread)
            ? reaction.thread.map(item => ({ ...item, text: sanitizeXiaohongshuEmojiText(item.text) }))
            : reaction.thread,
    };
}
function makeXiaohongshuComment(input) {
    const allowEmoji = input.allowEmoji === false
        ? false
        : (input.authorType === "character"
            ? (input.allowEmoji === true || isXiaohongshuCharacterEmojiAllowed(input.authorId, input.settings))
            : true);
    const cleanedText = allowEmoji ? cleanMultiline(input.text, 600) : sanitizeXiaohongshuEmojiText(cleanMultiline(input.text, 600));
    const rawCommentText = cleanedText;
    const commentText = input.authorType === "user" || !allowEmoji
        ? rawCommentText
        : decorateXhsGeneratedText(rawCommentText, {
            chance: 0.32,
            salt: "comment|" + (input.noteId || "") + "|" + (input.authorName || ""),
        });
    return {
        id: makeId("xhs_comment"),
        noteId: input.noteId,
        authorType: input.authorType,
        authorId: input.authorId || (input.authorType === "npc" ? makeXiaohongshuNpcId(input.authorName) : input.authorType),
        authorName: cleanText(input.authorName, 60) || "小红书用户",
        text: commentText,
        replyTo: cleanText(input.replyTo, 80) || undefined,
        replyToCommentId: cleanText(input.replyToCommentId, 180) || undefined,
        ipLocation: cleanText(input.ipLocation, 30) || (input.authorType === "npc" ? pickGeneratedCommentIp(input.authorName) : undefined),
        likeCount: Math.max(0, numberOr(input.likeCount, 0)),
        dislikeCount: 0,
        liked: false,
        disliked: false,
        createdAt: new Date().toISOString(),
        unread: input.unread === true,
    };
}

function makeXiaohongshuNotification(input) {
    return {
        ...input,
        id: makeId("xhs_notice"),
        createdAt: new Date().toISOString(),
    };
}

function addNames(existing, names) {
    return Array.from(new Set([...names, ...existing].map(name => cleanText(name, 24)).filter(Boolean))).slice(0, 2);
}

// ============================================================
// 角色显示名（lib/xiaohongshu-character-profile.ts，mie 简化版）
// 源实现读取手机快照缓存里的小红书昵称；mie 直接用
// remarkName || realName（即聊天列表显示名）。
// ============================================================

function resolveCharacterXiaohongshuDisplayName(character) {
    if (!character) return "";
    // 小红书昵称与微信 APP「角色档案」里的网名保持一致
    const profileNickname = character.profile && typeof character.profile === "object"
        ? String(character.profile.nickname || "").replace(/^[\s@＠]+|[\s]+$/g, "")
        : "";
    return String(profileNickname || character.xiaohongshuName || character.remarkName || character.realName || character.name || "").trim();
}

// ============================================================
// 角色记忆事件（lib/xiaohongshu-memory.ts）
// ============================================================

const XIAOHONGSHU_EVENT_PREFIX = "ai_phone_xiaohongshu_events_";
const MAX_EVENTS_PER_CHARACTER = 120;

// 内联自 lib/prompt-time.ts formatPromptTimestamp（memory 模块用到的 formatChatTimestamp）
function xhsFormatChatTimestamp(isoStr) {
    const date = new Date(isoStr);
    if (isNaN(date.getTime())) return "";
    const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
    return `(${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())})`;
}

function xhsEventStorageKey(characterId) {
    return `${XIAOHONGSHU_EVENT_PREFIX}${characterId}`;
}

function cleanEventText(value, maxLength) {
    const text = String(value ?? "")
        .replace(/\r\n?/g, "\n")
        .replace(/\s+/g, " ")
        .trim();
    return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function formatAuthorLabel(authorType, value, fallback) {
    const name = cleanEventText(value, 80) || fallback;
    return authorType === "user" ? `“${name}”（用户的小红书账号）` : `“${name}”`;
}

function loadXiaohongshuEventsByKey(key) {
    if (typeof window === "undefined") return [];
    try {
        const raw = xhsKvGet(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter(entry => entry
                && typeof entry.id === "string"
                && typeof entry.timestamp === "string"
                && typeof entry.content === "string")
            .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    } catch {
        return [];
    }
}

function loadXiaohongshuEvents(characterId) {
    return loadXiaohongshuEventsByKey(xhsEventStorageKey(characterId));
}

function saveXiaohongshuEventsByKey(key, events) {
    if (typeof window === "undefined") return;
    const compacted = [...events]
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
        .slice(-MAX_EVENTS_PER_CHARACTER);
    xhsKvSet(key, JSON.stringify(compacted));
}

function saveXiaohongshuEvents(characterId, events) {
    saveXiaohongshuEventsByKey(xhsEventStorageKey(characterId), events);
}

function upsertXiaohongshuEvent(characterId, entry) {
    const events = loadXiaohongshuEvents(characterId);
    const next = events.filter(item => item.id !== entry.id);
    next.push(entry);
    saveXiaohongshuEvents(characterId, next);
}

function xhsEventNoteTitle(note) {
    return cleanEventText(note.title || note.body.slice(0, 24) || "未命名笔记", 80);
}

function xhsEventImageText(note) {
    const desc = getXiaohongshuNoteImageDescription(note);
    if (desc) return cleanEventText(desc, 160);
    if (xhsHasNoteImage(note)) return "真实图片";
    if (note.videoDescription && note.videoDescription.trim()) return cleanEventText(note.videoDescription, 160);
    return "无";
}

function xhsEventBelongsToNote(entry, noteId) {
    return entry.noteId === noteId
        || entry.id === `xiaohongshu_post_${noteId}`
        || entry.content.includes(`noteId：${noteId}`)
        || entry.content.includes(`noteId:${noteId}`);
}

function recordXiaohongshuPostEvent(input) {
    const timestamp = input.note.createdAt || new Date().toISOString();
    const time = xhsFormatChatTimestamp(timestamp);
    const characterName = cleanEventText(input.characterName, 80) || "角色";
    const title = xhsEventNoteTitle(input.note);
    const body = cleanEventText(input.note.body, 500);
    const image = xhsEventImageText(input.note);

    upsertXiaohongshuEvent(input.characterId, {
        id: `xiaohongshu_post_${input.note.id}`,
        noteId: input.note.id,
        timestamp,
        content: `[小红书 ${time}] ${characterName}在小红书发布了一篇笔记，标题：“${title}”。正文：“${body}”。图片：“${image}”。`,
    });
}

function recordXiaohongshuCommentEvent(input) {
    if (!input.comment.text.trim()) return;
    const timestamp = input.comment.createdAt || new Date().toISOString();
    const time = xhsFormatChatTimestamp(timestamp);
    const characterName = cleanEventText(input.characterName, 80) || "角色";
    const authorLabel = formatAuthorLabel(input.note.source, input.note.authorName, "小红书用户");
    const title = xhsEventNoteTitle(input.note);
    const body = cleanEventText(input.comment.text, 360);

    upsertXiaohongshuEvent(input.characterId, {
        id: `xiaohongshu_comment_${input.comment.id}`,
        noteId: input.note.id,
        commentId: input.comment.id,
        timestamp,
        content: `[小红书 ${time}] ${characterName}在小红书评论了${authorLabel}的笔记《${title}》，评论：“${body}”。点赞：${input.liked ? "是" : "否"}，收藏：${input.saved ? "是" : "否"}。`,
    });
}

function recordXiaohongshuReplyEvent(input) {
    if (!input.comment.text.trim()) return;
    const timestamp = input.comment.createdAt || new Date().toISOString();
    const time = xhsFormatChatTimestamp(timestamp);
    const characterName = cleanEventText(input.characterName, 80) || "角色";
    const targetLabel = input.targetComment
        ? formatAuthorLabel(input.targetComment.authorType, input.targetComment.authorName, "某人")
        : formatAuthorLabel(undefined, input.comment.replyTo, "某人");
    const title = xhsEventNoteTitle(input.note);
    const targetBody = cleanEventText(input.targetComment ? input.targetComment.text : "", 360);
    const body = cleanEventText(input.comment.text, 360);

    upsertXiaohongshuEvent(input.characterId, {
        id: `xiaohongshu_reply_${input.comment.id}`,
        noteId: input.note.id,
        commentId: input.comment.id,
        timestamp,
        content: `[小红书 ${time}] ${characterName}在小红书回复了${targetLabel}在笔记《${title}》下的评论${targetBody ? `，${targetLabel}评论：“${targetBody}”` : ""}，回复：“${body}”。`,
    });
}

function recordXiaohongshuFollowUserEvent(input) {
    const timestamp = input.timestamp || new Date().toISOString();
    const time = xhsFormatChatTimestamp(timestamp);
    const characterName = cleanEventText(input.characterName, 80) || "角色";
    const userDisplayName = cleanEventText(input.userDisplayName, 80) || "小红书用户";

    upsertXiaohongshuEvent(input.characterId, {
        id: "xiaohongshu_follow_user",
        timestamp,
        content: `[小红书 ${time}] ${characterName}关注了“${userDisplayName}”（用户的小红书账号）。`,
    });
}

function deleteXiaohongshuProjectionEventsForNote(noteId) {
    if (!noteId || typeof window === "undefined") return;
    for (const key of xhsKvKeysWithPrefix(XIAOHONGSHU_EVENT_PREFIX)) {
        const events = loadXiaohongshuEventsByKey(key);
        const next = events.filter(entry => !xhsEventBelongsToNote(entry, noteId));
        if (next.length !== events.length) {
            saveXiaohongshuEventsByKey(key, next);
        }
    }
}

function deleteXiaohongshuProjectionEventForComment(commentId) {
    if (!commentId || typeof window === "undefined") return;
    for (const key of xhsKvKeysWithPrefix(XIAOHONGSHU_EVENT_PREFIX)) {
        const events = loadXiaohongshuEventsByKey(key);
        const next = events.filter(entry =>
            entry.commentId !== commentId
            && entry.id !== `xiaohongshu_comment_${commentId}`
            && entry.id !== `xiaohongshu_reply_${commentId}`);
        if (next.length !== events.length) {
            saveXiaohongshuEventsByKey(key, next);
        }
    }
}

function clearXiaohongshuProjectionEvents() {
    if (typeof window === "undefined") return;
    for (const key of xhsKvKeysWithPrefix(XIAOHONGSHU_EVENT_PREFIX)) {
        xhsKvRemove(key);
    }
}

function loadXiaohongshuProjectionEntries(characterId, options) {
    const events = loadXiaohongshuEvents(characterId);
    if (!options || !options.afterTimestamp) return events;
    return events.filter(entry => entry.timestamp > options.afterTimestamp);
}

// ============================================================
// 引擎（lib/xiaohongshu-engine.ts）
// ============================================================

function buildXiaohongshuBilingualInstruction(settings) {
    const prompt = resolveBilingualPrompt(
        !settings || settings.bilingualTranslationEnabled !== false,
        settings ? settings.bilingualTranslationPrompt : undefined,
        DEFAULT_XIAOHONGSHU_BILINGUAL_PROMPT,
    );
    if (!prompt) return "";
    return [
        "<xiaohongshu_bilingual_text_instruction>",
        prompt,
        "</xiaohongshu_bilingual_text_instruction>",
    ].join("\n");
}

function cleanReservedName(value) {
    return String(value ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
}

function collectXiaohongshuReservedNames(context = {}) {
    const names = [];
    const add = (value) => {
        const name = cleanReservedName(value);
        if (name && !names.includes(name)) names.push(name);
    };

    getXiaohongshuCharacterList().forEach((character) => {
        if (!character) return;
        add(character.realName);
        add(character.remarkName);
        add(resolveCharacterXiaohongshuDisplayName(character));
    });

    add(xhsResolveUserIdentityName());
    add(context.userName);
    add(context.userXiaohongshuName);
    (context.extraReservedNames || []).forEach(add);

    return names;
}

function formatXiaohongshuReservedNames(context = {}) {
    const names = collectXiaohongshuReservedNames(context);
    return names.length > 0 ? names.map(name => `- ${name}`).join("\n") : "- 暂无";
}

function buildDefaultXiaohongshuNpcIdentityGuard(context = {}) {
    return DEFAULT_XIAOHONGSHU_NPC_IDENTITY_GUARD_PROMPT.replace(
        /\{\{\s*xiaohongshuReservedNames\s*\}\}/g,
        formatXiaohongshuReservedNames(context),
    );
}

function expandXiaohongshuNpcMacros(text, context = {}) {
    return text
        .replace(/\{\{\s*xiaohongshuReservedNames\s*\}\}/g, formatXiaohongshuReservedNames(context))
        .replace(/\{\{\s*xiaohongshuNpcIdentityGuard\s*\}\}/g, buildDefaultXiaohongshuNpcIdentityGuard(context));
}

function buildXiaohongshuNpcPrompt(settings, prompt, context = {}) {
    const guardTemplate = ((settings && settings.npcIdentityGuardPrompt) ?? "").trim() || DEFAULT_XIAOHONGSHU_NPC_IDENTITY_GUARD_PROMPT;
    const guard = expandXiaohongshuNpcMacros(guardTemplate, context).trim();
    const body = expandXiaohongshuNpcMacros(prompt, context).trim();
    return [guard, body, buildXiaohongshuAutoEmojiPromptBlock()].filter(Boolean).join("\n\n");
}

// 解析层剪枝：保留名单守卫只是提示词约束，模型不听话时仍会产出冒用
// 用户名的"路人"评论（实报）。朋友圈引擎早有同类剪枝，这里对齐口径：
// 命中用户名的生成评论整条丢弃，挂在它下面的楼中楼一并丢弃。
function normalizeXiaohongshuAuthorName(value) {
    return cleanReservedName(value).toLowerCase();
}

function buildXiaohongshuUserNameSet(extraNames = []) {
    const names = [
        xhsResolveUserIdentityName(),
        ...extraNames,
    ].map(normalizeXiaohongshuAuthorName).filter(Boolean);
    return new Set(names);
}

function isXiaohongshuUserAuthorName(authorName, userNames) {
    const normalized = normalizeXiaohongshuAuthorName(authorName);
    return normalized !== "" && userNames.has(normalized);
}

function getUserXiaohongshuNamesFromNote(note) {
    const names = [
        note.source === "user" ? note.authorName : "",
        ...note.comments
            .filter(comment => comment.authorType === "user")
            .map(comment => comment.authorName),
    ].map(cleanReservedName).filter(Boolean);
    return Array.from(new Set(names));
}

function getUserXiaohongshuNamesFromNotes(notes) {
    const names = notes.flatMap(note => getUserXiaohongshuNamesFromNote(note));
    return Array.from(new Set(names));
}

class XiaohongshuGenerationError extends Error {
    constructor(message, rawOutput = "", parseError) {
        super(message);
        this.name = "XiaohongshuGenerationError";
        this.rawOutput = rawOutput;
        this.parseError = parseError;
    }
}

function parseWithDebug(raw, parser, fallbackMessage) {
    try {
        return parser(raw);
    } catch (error) {
        const message = error instanceof Error ? error.message : fallbackMessage;
        throw new XiaohongshuGenerationError(fallbackMessage, raw, message);
    }
}

function parseMetric(value) {
    if (typeof value === "number") return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    const text = String(value ?? "")
        .trim()
        .replace(/[,，\s]/g, "");
    if (!text) return 0;
    const tenThousandMatch = /^(-?\d+(?:\.\d+)?)[wW万](?:(\d+(?:\.\d+)?)(?:[kK千])?)?$/.exec(text);
    if (tenThousandMatch) {
        const main = Number(tenThousandMatch[1]);
        const tail = tenThousandMatch[2] ? Number(tenThousandMatch[2]) : 0;
        if (Number.isFinite(main) && Number.isFinite(tail)) {
            return Math.max(0, Math.round(main * 10000 + tail * 1000));
        }
    }
    const thousandMatch = /^(-?\d+(?:\.\d+)?)[kK千](?:(\d+(?:\.\d+)?)(?:百)?)?$/.exec(text);
    if (thousandMatch) {
        const main = Number(thousandMatch[1]);
        const tail = thousandMatch[2] ? Number(thousandMatch[2]) : 0;
        if (Number.isFinite(main) && Number.isFinite(tail)) {
            return Math.max(0, Math.round(main * 1000 + tail * 100));
        }
    }
    const numeric = Number(text.replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(numeric)) return 0;
    if (/[wW万]/.test(text)) return Math.max(0, Math.round(numeric * 10000));
    if (/[kK千]/.test(text)) return Math.max(0, Math.round(numeric * 1000));
    return Math.max(0, Math.round(numeric));
}

function metricField(fields, names) {
    if (!fields) return undefined;
    for (const name of names) {
        if (fields[name] !== undefined) return fields[name];
    }
    return undefined;
}

function parseMetricField(fields, names, fallback = 0) {
    const value = metricField(fields, names);
    return value === undefined || String(value).trim() === "" ? fallback : parseMetric(value);
}

function parseBoolean(value) {
    const text = String(value ?? "").trim().toLowerCase();
    return ["是", "yes", "true", "1", "y", "喜欢", "收藏"].includes(text);
}

function parseTags(value) {
    return Array.from(new Set(String(value ?? "")
        .split(/[,，、#\s]+/)
        .map(tag => cleanText(tag, 18))
        .filter(Boolean))).slice(0, 6);
}

function stripFences(text) {
    return text
        .replace(/^```(?:text|json|markdown)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
}

function parseBlocks(text) {
    const blocks = [];
    let current = null;
    const lines = stripFences(text).split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        const blockMatch = /^#\s*([^\d#\[]+?)(\d+)?\s*$/.exec(line);
        if (blockMatch) {
            if (current) blocks.push(current);
            current = {
                title: blockMatch[1].trim(),
                number: Number(blockMatch[2] || "1"),
                fields: {},
            };
            continue;
        }
        if (!current) {
            current = { title: "全局", number: 1, fields: {} };
        }
        const fieldMatch = /^\[([^\]]+)]\s*(.*)$/.exec(line);
        if (fieldMatch) {
            current.fields[fieldMatch[1].trim()] = fieldMatch[2].trim();
        }
    }
    if (current) blocks.push(current);
    return blocks;
}

function parseCommentIpField(fields, number) {
    const raw = fields[`评论${number}属地`] ?? fields[`评论${number}IP`] ?? fields[`评论${number}ip`] ?? fields[`评论${number}地点`];
    return cleanText(raw, 30) || undefined;
}
function parseBlockComments(fields, noteId, source = "npc") {
    const numbers = Object.keys(fields)
        .map(key => {
            const match = /^评论(\d+)作者$/.exec(key);
            return match ? match[1] : null;
        })
        .filter(value => Boolean(value))
        .map(Number)
        .sort((a, b) => a - b);
    const userNames = buildXiaohongshuUserNameSet();
    const prunedNumbers = new Set();
    const comments = [];
    for (const number of numbers) {
        const authorName = cleanText(fields[`评论${number}作者`], 60) || "小红书用户";
        const replyTarget = cleanText(fields[`评论${number}回复对象`], 40);
        const replyNumberMatch = /^评论(\d+)$/.exec(replyTarget);
        const replyNumber = replyNumberMatch ? replyNumberMatch[1] : null;
        if (isXiaohongshuUserAuthorName(authorName, userNames)) {
            console.warn(`[Xiaohongshu] 剪掉冒用用户名的生成评论: "${authorName}"`);
            prunedNumbers.add(number);
            continue;
        }
        if (replyNumber && prunedNumbers.has(Number(replyNumber))) {
            prunedNumbers.add(number);
            continue;
        }
        const text = cleanMultiline(fields[`评论${number}内容`], 600);
        if (!text) continue;
        comments.push(makeXiaohongshuComment({
            noteId,
            authorType: source,
            authorId: source === "npc" ? makeXiaohongshuNpcId(authorName) : source,
            authorName,
            text,
            replyTo: replyNumber ? undefined : (replyTarget || undefined),
            replyToCommentId: replyNumber ? `${noteId}_comment_${replyNumber}` : undefined,
            ipLocation: parseCommentIpField(fields, number),
            likeCount: parseMetricField(fields, [`评论${number}点赞`, `评论${number}点赞数`, `评论${number}赞`], 0),
            unread: source === "npc",
        }));
    }
    return comments;
}

/**
 * 解析 [延伸N作者/回复对象/内容] 字段族为角色侧 thread 数组。
 * - 字段名兼容 "延伸N作者"/"延伸N回复对象"/"延伸N内容"
 * - 没有任何延伸字段时返回空数组（apply 端据此回退到"只保留主评论"）
 */
function parseCharacterThreadFields(fields) {
    const numbers = Object.keys(fields)
        .map(key => {
            const match = /^延伸(\d+)作者$/.exec(key);
            return match ? match[1] : null;
        })
        .filter(value => Boolean(value))
        .map(Number)
        .sort((a, b) => a - b);
    return numbers.map((number) => {
        const authorName = cleanText(fields[`延伸${number}作者`], 60);
        const replyTo = cleanText(fields[`延伸${number}回复对象`], 60);
        return {
            number,
            authorName,
            text: cleanMultiline(fields[`延伸${number}内容`], 600),
            replyTo: replyTo || undefined,
        };
    }).filter(item => item.text && item.authorName).slice(0, 8);
}

function isCharacterXiaohongshuAuthor(authorName, characterDisplayName, characterName) {
    const normalized = authorName.trim();
    if (!normalized) return false;
    return [characterDisplayName.trim(), characterName.trim()].filter(Boolean).includes(normalized);
}

/**
 * 把角色侧 thread 评论按顺序追加到 note 上：
 * - "主评论" 或缺省 → replyToCommentId = mainCommentId
 * - "延伸N" → replyToCommentId 指向前面已生成的 thread comment
 * - 作者名匹配 character.name 或小红书显示名 → authorType="character"，否则 "npc"
 */
function appendCharacterThreadToNote(args) {
    const { note, characterDisplayName, characterName, characterId, thread, mainCommentId, shouldNotifyUser } = args;
    const appended = [];
    const characterEmojiAllowed = isXiaohongshuCharacterEmojiAllowed(characterId);
    const numberToId = new Map();
    const userNames = buildXiaohongshuUserNameSet(getUserXiaohongshuNamesFromNote(note));
    const prunedNumbers = new Set();
    thread.forEach((item) => {
        const isCharacter = isCharacterXiaohongshuAuthor(item.authorName, characterDisplayName, characterName);
        const replyTarget = (item.replyTo || "").trim();
        const referenceMatch = /^延伸(\d+)$/.exec(replyTarget);
        if (!isCharacter && isXiaohongshuUserAuthorName(item.authorName, userNames)) {
            console.warn(`[Xiaohongshu] 剪掉冒用用户名的楼中楼评论: "${item.authorName}"`);
            prunedNumbers.add(item.number);
            return;
        }
        if (referenceMatch && prunedNumbers.has(Number(referenceMatch[1]))) {
            prunedNumbers.add(item.number);
            return;
        }
        const isMainReply = !replyTarget || /^主评论$/.test(replyTarget);
        const replyToCommentId = isMainReply
            ? mainCommentId
            : referenceMatch
                ? (numberToId.get(Number(referenceMatch[1])) || mainCommentId)
                : mainCommentId;
        const comment = makeXiaohongshuComment({
            noteId: note.id,
            authorType: isCharacter ? "character" : "npc",
            authorId: isCharacter ? characterId : makeXiaohongshuNpcId(item.authorName),
            authorName: isCharacter ? characterDisplayName : item.authorName,
            text: isCharacter && !characterEmojiAllowed ? sanitizeXiaohongshuEmojiText(item.text) : item.text,
            replyToCommentId,
            allowEmoji: isCharacter ? characterEmojiAllowed : undefined,
            unread: shouldNotifyUser,
        });
        appended.push(comment);
        numberToId.set(item.number, comment.id);
    });
    const notifications = shouldNotifyUser
        ? appended
            .filter(comment => comment.authorType === "npc")
            .map(comment => makeXiaohongshuNotification({
                type: "comment",
                noteId: note.id,
                actorName: comment.authorName,
                text: comment.text,
                thumbnailText: note.title,
                unread: true,
            }))
        : [];
    return {
        note: {
            ...note,
            comments: [...note.comments, ...appended],
            commentCount: note.commentCount + appended.length,
            updatedAt: appended.length > 0 ? new Date().toISOString() : note.updatedAt,
        },
        appended,
        notifications,
    };
}

function parseNoteBlock(block, type, index, source = "npc", authorId = "npc", feedScope = "discover") {
    const noteId = makeId(type === "video" ? "xhs_video" : "xhs_note");
    const body = cleanMultiline(block.fields["正文"] ?? block.fields["内容"], 3000);
    const title = cleanText(block.fields["标题"], 80) || body.slice(0, 24);
    if (!title && !body) return null;
    const comments = parseBlockComments(block.fields, noteId, source);
    const authorName = cleanText(block.fields["作者"] ?? block.fields["落款"], 60) || "小红书用户";
    const rawCoverType = cleanText(block.fields["封面类型"] ?? block.fields["封面"] ?? block.fields["封面形式"], 20);
    const coverType = /图片|照片|实拍|配图|image/i.test(rawCoverType)
        ? "image"
        : (/文字|纯色|标题|大字|text/i.test(rawCoverType) ? "text" : undefined);
    const coverTitle = cleanText(block.fields["封面标题"] ?? block.fields["封面大字"], 28) || undefined;
    return decorateXhsGeneratedNote({
        id: noteId,
        type,
        feedScope,
        source,
        authorId: source === "npc" && authorId === "npc" ? makeXiaohongshuNpcId(authorName) : authorId,
        authorName,
        title: title || "未命名笔记",
        body,
        videoDescription: cleanMultiline(block.fields["视频描述"] ?? block.fields["画面描述"], 500) || undefined,
        coverIcon: cleanText(block.fields["图标"], 8) || (type === "video" ? "▶" : "✦"),
        tone: ["ivory", "mist", "blush", "graphite", "card-a", "card-b", "card-c", "card-d"][index % 8],
        coverType: type === "post" ? coverType : undefined,
        coverTitle: type === "post" ? coverTitle : undefined,
        coverPalette: type === "post"
            ? normalizeXiaohongshuCoverPalette(block.fields["封面配色"] ?? block.fields["封面色"], XHS_COVER_PALETTE_KEYS[index % XHS_COVER_PALETTE_KEYS.length])
            : undefined,
        coverShape: normalizeXiaohongshuCoverShape(block.fields["封面比例"] ?? block.fields["封面方向"] ?? block.fields["封面版式"]) || undefined,
        libraryImageId: undefined,
        tags: parseTags(block.fields["标签"] ?? block.fields["TAG"]),
        likeCount: parseMetricField(block.fields, ["点赞", "点赞数", "赞"]),
        saveCount: parseMetricField(block.fields, ["收藏", "收藏数"]),
        commentCount: parseMetricField(block.fields, ["评论数", "评论量", "评论"], comments.length),
        liked: parseBoolean(block.fields["已赞"]),
        saved: parseBoolean(block.fields["已收藏"]),
        recentLikeNames: [block.fields["点赞用户1"], block.fields["点赞用户2"]].map(name => cleanText(name, 24)).filter(Boolean),
        recentSaveNames: [block.fields["收藏用户1"], block.fields["收藏用户2"]].map(name => cleanText(name, 24)).filter(Boolean),
        comments: comments.map((comment, idx) => ({ ...comment, id: `${noteId}_comment_${idx + 1}` })),
        imageDescription: cleanMultiline(block.fields["图片描述"] ?? block.fields["配图"], 500) || undefined,
        createdAt: new Date(Date.now() - index * 1000 * 60 * 5).toISOString(),
        updatedAt: new Date().toISOString(),
    });
}

function parseXiaohongshuNpcFeed(raw, options = {}) {
    const clampLimit = (value, fallback) => {
        if (value == null) return fallback;
        const number = Math.round(Number(value));
        return Number.isFinite(number) ? Math.max(0, Math.min(20, number)) : fallback;
    };
    const homeLimit = clampLimit(options.homeLimit, 6);
    const videoLimit = clampLimit(options.videoLimit, 6);
    const nearbyLimit = clampLimit(options.nearbyLimit, 4);
    const blocks = parseBlocks(raw);
    const nearbyNotes = blocks
        .filter(block => /附近笔记|同城笔记|附近/.test(block.title) && !/视频/.test(block.title))
        .slice(0, nearbyLimit)
        .map((block, index) => parseNoteBlock(block, "post", index + 12, "npc", "npc", "nearby"))
        .filter(note => Boolean(note));
    const homeNotes = blocks
        .filter(block => /首页笔记|图文笔记|笔记/.test(block.title) && !/视频|附近|同城/.test(block.title))
        .slice(0, homeLimit)
        .map((block, index) => parseNoteBlock(block, "post", index, "npc"))
        .filter(note => Boolean(note));
    const videoNotes = blocks
        .filter(block => /视频/.test(block.title))
        .slice(0, videoLimit)
        .map((block, index) => parseNoteBlock(block, "video", index + homeNotes.length, "npc"))
        .filter(note => Boolean(note));
    return { homeNotes, videoNotes, nearbyNotes };
}

function normalizeXiaohongshuHeatLevel(value) {
    const text = cleanText(value, 20).toLowerCase();
    if (!text) return "";
    if (/低|冷|弱|差|low/.test(text)) return "low";
    if (/高|爆|强|火|热|high/.test(text)) return "high";
    if (/中|一般|普通|mid|medium/.test(text)) return "mid";
    return "";
}

function parseXiaohongshuNpcReaction(raw, noteId) {
    const blocks = parseBlocks(raw);
    const interaction = blocks.find(block => /用户笔记互动|互动/.test(block.title)) ?? blocks[0];
    const interactionFields = interaction ? interaction.fields : {};
    const commentFields = blocks.reduce((acc, block) => ({ ...acc, ...block.fields }), {});
    const comments = parseBlockComments(commentFields, noteId, "npc").map((comment) => ({
        authorName: comment.authorName,
        text: comment.text,
        replyTo: comment.replyTo,
        replyToCommentId: comment.replyToCommentId,
        ipLocation: comment.ipLocation,
        likeCount: comment.likeCount || 0,
    }));
    const directMessages = blocks
        .filter(block => /私信|消息/.test(block.title))
        .map(block => ({
            name: cleanText(block.fields["名称"] ?? block.fields["作者"], 60) || "小红书用户",
            text: cleanMultiline(block.fields["正文"] ?? block.fields["内容"], 600),
        }))
        .filter(item => item.text)
        .slice(0, 6);
    const followerNames = Array.from(new Set([
        ...Array.from({ length: 8 }, (_, index) => interactionFields[`关注用户${index + 1}`]),
        interactionFields["关注用户"],
    ].map(name => cleanText(name, 60)).filter(Boolean))).slice(0, 8);
    return {
        likeCount: parseMetric(metricField(interactionFields, ["点赞", "点赞数", "赞"])),
        saveCount: parseMetric(metricField(interactionFields, ["收藏", "收藏数"])),
        recentLikeNames: [interactionFields["点赞用户1"], interactionFields["点赞用户2"]].map(name => cleanText(name, 24)).filter(Boolean),
        recentSaveNames: [interactionFields["收藏用户1"], interactionFields["收藏用户2"]].map(name => cleanText(name, 24)).filter(Boolean),
        contentHeat: normalizeXiaohongshuHeatLevel(metricField(interactionFields, ["内容热度", "帖子热度", "传播热度", "热度等级", "热度"])),
        followTendency: normalizeXiaohongshuHeatLevel(metricField(interactionFields, ["转粉倾向", "吸粉倾向", "涨粉倾向", "吸粉能力", "转粉"])),
        comments,
        directMessages,
        followerNames,
    };
}

function parseXiaohongshuNpcCommentReply(raw, noteId, fallbackReplyToCommentId) {
    const blocks = parseBlocks(raw);
    const fields = blocks.reduce((acc, block) => ({ ...acc, ...block.fields }), {});
    const numbers = Object.keys(fields)
        .map(key => {
            const match = /^评论(\d+)作者$/.exec(key);
            return match ? match[1] : null;
        })
        .filter(value => Boolean(value))
        .map(Number)
        .sort((a, b) => a - b);
    const userNames = buildXiaohongshuUserNameSet();
    const prunedNumbers = new Set();
    const comments = [];
    for (const number of numbers) {
        if (comments.length >= 4) break;
        const authorName = cleanText(fields[`评论${number}作者`], 60) || "小红书用户";
        const replyValue = cleanText(fields[`评论${number}回复评论ID`] ?? fields[`评论${number}回复对象`], 180);
        const replyNumberMatch = /^评论(\d+)$/.exec(replyValue);
        const replyNumber = replyNumberMatch ? replyNumberMatch[1] : null;
        if (isXiaohongshuUserAuthorName(authorName, userNames)) {
            console.warn(`[Xiaohongshu] 剪掉冒用用户名的生成评论: "${authorName}"`);
            prunedNumbers.add(number);
            continue;
        }
        if (replyNumber && prunedNumbers.has(Number(replyNumber))) {
            prunedNumbers.add(number);
            continue;
        }
        const isEmptyReply = !replyValue || /^(无|none|null|-)$/.test(replyValue.toLowerCase()) || /被回复|候选|评论id/i.test(replyValue);
        const replyToCommentId = replyNumber
            ? `${noteId}_comment_${replyNumber}`
            : !isEmptyReply
                ? replyValue
                : fallbackReplyToCommentId;
        const text = cleanMultiline(fields[`评论${number}内容`], 600);
        if (!text) continue;
        comments.push({ authorName, text, replyToCommentId });
    }
    return { comments };
}

function parseXiaohongshuNpcMoreComments(raw) {
    const blocks = parseBlocks(raw);
    const fields = blocks.reduce((acc, block) => ({ ...acc, ...block.fields }), {});
    const numbers = Object.keys(fields)
        .map(key => {
            const match = /^评论(\d+)作者$/.exec(key);
            return match ? match[1] : null;
        })
        .filter(value => Boolean(value))
        .map(Number)
        .sort((a, b) => a - b);
    const userNames = buildXiaohongshuUserNameSet();
    const prunedNumbers = new Set();
    const comments = [];
    for (const number of numbers) {
        if (comments.length >= 8) break;
        const authorName = cleanText(fields[`评论${number}作者`], 60) || "小红书用户";
        const replyId = cleanText(fields[`评论${number}回复评论ID`], 180);
        const replyTarget = cleanText(fields[`评论${number}回复对象`], 80);
        const replyNumberMatch = /^评论(\d+)$/.exec(replyTarget);
        const replyNumber = replyNumberMatch ? replyNumberMatch[1] : null;
        if (isXiaohongshuUserAuthorName(authorName, userNames)) {
            console.warn(`[Xiaohongshu] 剪掉冒用用户名的生成评论: "${authorName}"`);
            prunedNumbers.add(number);
            continue;
        }
        if (replyNumber && prunedNumbers.has(Number(replyNumber))) {
            prunedNumbers.add(number);
            continue;
        }
        const isEmptyReplyId = !replyId || /^(无|none|null|-)$/.test(replyId.toLowerCase()) || /从上下文|真实评论id|被回复|候选|评论id/i.test(replyId);
        const text = cleanMultiline(fields[`评论${number}内容`], 600);
        if (!text) continue;
        comments.push({
            authorName,
            text,
            likeCount: parseMetricField(fields, [`评论${number}点赞`, `评论${number}点赞数`, `评论${number}赞`], 0),
            replyTo: !replyNumber && replyTarget ? replyTarget : undefined,
            replyToCommentId: !isEmptyReplyId
                ? replyId
                : replyNumber
                    ? `__generated_comment_${replyNumber}`
                    : undefined,
        });
    }
    return { comments };
}

function parseXiaohongshuNpcDmReply(raw) {
    const blocks = parseBlocks(raw).filter(block => /私信|回复|消息/.test(block.title));
    const messages = blocks
        .map(block => cleanMultiline(block.fields["正文"] ?? block.fields["内容"] ?? block.fields["回复"], 600))
        .filter(Boolean)
        .slice(0, 4);
    if (messages.length > 0) return { messages };
    const fallback = cleanMultiline(raw.replace(/^#.*$/gm, "").replace(/^\[[^\]]+]\s*/gm, ""), 600);
    return { messages: fallback ? [fallback] : [] };
}

function parseXiaohongshuCharacterActivity(raw, allowedNoteIds) {
    const blocks = parseBlocks(raw);
    const comments = blocks
        .filter(block => /评论/.test(block.title))
        .map(block => {
            const thread = parseCharacterThreadFields(block.fields);
            return {
                noteId: cleanText(block.fields["笔记ID"] ?? block.fields["noteId"], 180),
                text: cleanMultiline(block.fields["内容"] ?? block.fields["评论"], 600),
                liked: parseBoolean(block.fields["点赞"]),
                saved: parseBoolean(block.fields["收藏"]),
                thread: thread.length > 0 ? thread : undefined,
            };
        })
        .filter(item => item.noteId && item.text && allowedNoteIds.includes(item.noteId))
        .slice(0, 3);
    const postBlock = blocks.find(block => /发帖|笔记|视频/.test(block.title) && !/评论/.test(block.title));
    const rawPostType = cleanText(postBlock ? (postBlock.fields["类型"] ?? postBlock.fields["格式"] ?? postBlock.title) : "", 40).toLowerCase();
    const postType = /视频|video/.test(rawPostType) ? "video" : "post";
    const rawPostCoverType = cleanText(postBlock ? (postBlock.fields["封面类型"] ?? postBlock.fields["封面"] ?? postBlock.fields["封面形式"]) : "", 20);
    const postCoverType = postType !== "post"
        ? undefined
        : (/图片|照片|实拍|配图|image/i.test(rawPostCoverType)
            ? "image"
            : (/文字|纯色|标题|大字|text/i.test(rawPostCoverType) ? "text" : undefined));
    const postCoverTitle = postType === "post"
        ? (cleanText(postBlock ? (postBlock.fields["封面标题"] ?? postBlock.fields["封面大字"]) : "", 28) || undefined)
        : undefined;
    const postCoverPalette = postType === "post"
        ? (normalizeXiaohongshuCoverPalette(postBlock ? (postBlock.fields["封面配色"] ?? postBlock.fields["封面色"]) : "") || undefined)
        : undefined;
    const postCoverShape = normalizeXiaohongshuCoverShape(postBlock ? (postBlock.fields["封面比例"] ?? postBlock.fields["封面方向"] ?? postBlock.fields["封面版式"]) : "") || undefined;
    const post = postBlock
        ? decorateXhsGeneratedNote({
            type: postType,
            title: cleanText(postBlock.fields["标题"], 80),
            body: cleanMultiline(postBlock.fields["正文"] ?? postBlock.fields["内容"], 3000),
            coverType: postCoverType,
            coverTitle: postCoverTitle,
            coverPalette: postCoverPalette,
            coverShape: postCoverShape,
            coverIcon: cleanText(postBlock.fields["图标"], 8) || (postType === "video" ? "▶" : "✦"),
            tags: parseTags(postBlock.fields["标签"] ?? postBlock.fields["TAG"]),
            likeCount: parseMetricField(postBlock.fields, ["点赞", "点赞数", "赞"]),
            saveCount: parseMetricField(postBlock.fields, ["收藏", "收藏数"]),
            commentCount: parseMetricField(postBlock.fields, ["评论数", "评论量", "评论"], parseBlockComments(postBlock.fields, "__character_post__", "npc").length),
            recentLikeNames: [postBlock.fields["点赞用户1"], postBlock.fields["点赞用户2"]].map(name => cleanText(name, 24)).filter(Boolean),
            recentSaveNames: [postBlock.fields["收藏用户1"], postBlock.fields["收藏用户2"]].map(name => cleanText(name, 24)).filter(Boolean),
            imageDescription: postType === "post" ? (cleanMultiline(postBlock.fields["图片描述"] ?? postBlock.fields["配图"], 500) || undefined) : undefined,
            videoDescription: postType === "video"
                ? (cleanMultiline(postBlock.fields["视频描述"] ?? postBlock.fields["视频画面"] ?? postBlock.fields["图片描述"] ?? postBlock.fields["配图"], 500) || undefined)
                : undefined,
            comments: parseBlockComments(postBlock.fields, "__character_post__", "npc")
                .map((comment) => ({
                    authorName: comment.authorName,
                    text: comment.text,
                    likeCount: comment.likeCount || 0,
                    replyTo: comment.replyTo,
                    replyToCommentId: comment.replyToCommentId,
                    ipLocation: comment.ipLocation,
                }))
                .slice(0, 12),
        })
        : undefined;
    return { comments, post: post && (post.title || post.body) ? post : undefined };
}

// 关注页：角色自己发的帖子（单个 #发帖 块，评论同样带点赞数）
function parseXiaohongshuCharacterFollowPost(raw) {
    const parsed = parseXiaohongshuCharacterActivity(raw, []);
    return parsed.post || null;
}

// ── 角色帖子热度：点赞数按「角色人设 + 内容是否热点」决定 ─────────────
// 大明星/顶流 → 几万到几十万赞；普通人的普通日常 → 几个到几十个赞；
// 但普通人发的内容如果特别有爆点/热点，也可能突然爆火拿到几千甚至几万赞。
const XHS_CHARACTER_HEAT_TIERS = {
    superstar: { label: "顶流 / 大明星", min: 80000, max: 380000 },
    celebrity: { label: "明星 / 公众人物", min: 8000, max: 90000 },
    influencer: { label: "网红 / 博主", min: 600, max: 12000 },
    ordinary: { label: "普通人", min: 2, max: 80 },
};
const XHS_HEAT_STRONG_WORDS = /热搜|全网|爆火|刷爆|刷屏|炸了|震惊|离谱|大瓜|惊天|反转|曝光|揭秘|封神|神级|挑战|上热门|爆款|涨粉|破防|泪目|社死|逆袭|免费|白嫖|攻略|避雷|踩雷|真相|大结局|必看/;
const XHS_HEAT_MEDIUM_WORDS = /翻车|笑死|救命|谁懂|家人们|绝了|太绝|封神|第一次|最后|反差|治愈|崩溃|对比|实测|测评|合集|清单|同款|打卡|教程|干货|裸辞|副业|减肥|考研|上岸|独居|留学|vlog|摆摊|探店|翻包|穿搭|改造|挑战/gi;

function xhsHashString(text) {
    const source = String(text || "");
    let hash = 2166136261;
    for (let index = 0; index < source.length; index += 1) {
        hash ^= source.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function xhsSeededRandom(seedText) {
    let state = xhsHashString(seedText) || 1;
    return () => {
        state ^= state << 13; state >>>= 0;
        state ^= state >>> 17;
        state ^= state << 5; state >>>= 0;
        return state / 4294967296;
    };
}

function getXiaohongshuCharacterPersonaText(character) {
    if (!character) return "";
    const profile = character.profile && typeof character.profile === "object" ? character.profile : {};
    return [
        character.realName, character.name, character.persona, character.remarkName,
        profile.nickname, profile.personality, profile.background, profile.quote, profile.likes, profile.gender,
    ].map(value => String(value || "")).join(" ").toLowerCase();
}

function getXiaohongshuCharacterHeatTier(character) {
    const text = getXiaohongshuCharacterPersonaText(character);
    if (/顶流|一线明星|超一线|超级明星|国际巨星|巨星|天王|天后|影帝|影后|顶级流量|当红炸子鸡|国民偶像|顶流爱豆/.test(text)) return "superstar";
    if (/大明星|明星|偶像|爱豆|演员|歌手|艺人|男团|女团|乐队|模特|运动员|冠军|知名|百万粉丝|千万粉丝|百万粉|千万粉|公众人物|大v|大咖|红毯|出道|专辑|演唱会|影视|电视剧|电影主演|综艺常驻/.test(text)) return "celebrity";
    if (/网红|博主|博主|up主|主播|达人|kol|自媒体|小有名气|粉丝(?:很多|不少|上万|过万|几十万)|探店博主|生活博主|vlogger|开箱/.test(text)) return "influencer";
    return "ordinary";
}

function getXiaohongshuContentVirality(post) {
    const text = [post && post.title, post && post.body, Array.isArray(post && post.tags) ? post.tags.join(" ") : ""].filter(Boolean).join(" ");
    const strongHit = XHS_HEAT_STRONG_WORDS.test(text);
    const mediumMatches = text.match(XHS_HEAT_MEDIUM_WORDS) || [];
    const mediumHits = new Set(mediumMatches.map(word => String(word).toLowerCase())).size;
    return { strongHit, mediumHits, score: (strongHit ? 2 : 0) + mediumHits };
}

function estimateXiaohongshuCharacterPostHeat(character, post, extraSeed = "") {
    const tier = getXiaohongshuCharacterHeatTier(character);
    const tierDef = XHS_CHARACTER_HEAT_TIERS[tier] || XHS_CHARACTER_HEAT_TIERS.ordinary;
    const virality = getXiaohongshuContentVirality(post);
    const seedBase = `${character ? character.id : ""}|${post ? post.title : ""}|${post ? post.body : ""}|${extraSeed}`;
    const random = xhsSeededRandom(seedBase);
    let rangeMin = tierDef.min;
    let rangeMax = tierDef.max;
    let viral = false;
    let reason = tierDef.label;
    if (tier === "superstar") {
        if (virality.score >= 2) { rangeMin = Math.round(tierDef.min * 1.6); rangeMax = tierDef.max; }
        reason += virality.score >= 2 ? " · 内容有爆点" : " · 日常内容也有高基础热度";
    } else if (tier === "celebrity") {
        if (virality.strongHit || virality.mediumHits >= 2) { rangeMin = Math.round(tierDef.min * 4); rangeMax = Math.round(tierDef.max * 1.6); reason += " · 内容出圈"; }
    } else if (tier === "influencer") {
        if (virality.strongHit || virality.mediumHits >= 2) { rangeMin = Math.round(tierDef.min * 6); rangeMax = Math.round(tierDef.max * 4); reason += " · 内容有热点"; }
    } else {
        // 普通人：普通日常只有几个到几十个赞；内容有爆点则进入「爆款抽奖」
        const viralChance = virality.strongHit ? 0.42 : (virality.mediumHits >= 2 ? 0.3 : (virality.mediumHits === 1 ? 0.12 : 0));
        const roll = random();
        if (viralChance > 0 && roll < viralChance) {
            viral = true;
            rangeMin = virality.strongHit ? 3000 : 1200;
            rangeMax = virality.strongHit ? 60000 : 18000;
            reason += " · 内容突然爆火";
        } else if (virality.mediumHits >= 2) {
            rangeMin = 120; rangeMax = 900; reason += " · 内容有点热度";
        } else if (virality.mediumHits === 1) {
            rangeMin = 30; rangeMax = 220; reason += " · 内容小有热度";
        }
    }
    // 区间内取一个值：偏向区间偏低位置，少数落在高位，更接近真实分布
    const skewRoll = random();
    const factor = Math.pow(skewRoll, tier === "ordinary" ? 1.8 : 1.35);
    const likes = Math.max(0, Math.round(rangeMin + factor * (rangeMax - rangeMin)));
    const saveRatio = 0.04 + random() * 0.12;
    return {
        tier,
        tierLabel: tierDef.label,
        viral,
        reason,
        viralityScore: virality.score,
        rangeMin,
        rangeMax,
        likes,
        saveCount: Math.max(0, Math.round(likes * saveRatio)),
    };
}

function applyXiaohongshuCharacterPostHeat(post, character, extraSeed = "") {
    if (!post) return post;
    const heat = estimateXiaohongshuCharacterPostHeat(character, post, extraSeed);
    const oldLikes = Math.max(0, Number(post.likeCount) || 0);
    const newLikes = heat.likes;
    const random = xhsSeededRandom(`${character ? character.id : ""}|${post.title || ""}|comments`);
    // 评论点赞：所有评论的点赞加起来约占笔记点赞的 2%～8%（高赞帖热评能有几千赞，低赞帖基本是 0～几个）
    let likePool = Math.round(newLikes * (0.02 + random() * 0.06));
    likePool = Math.max(0, Math.min(likePool, Math.round(newLikes * 0.25)));
    const rawComments = Array.isArray(post.comments) ? post.comments : [];
    const weights = rawComments.map((comment, index) => {
        const base = Math.max(0, Number(comment.likeCount) || 0);
        const fresh = Math.round(newLikes * (0.02 + random() * 0.12) / (index + 1));
        const weight = oldLikes > 0 ? base + 0.5 : fresh + 1;
        return oldLikes > 0 ? weight / (1 + index * 0.12) : weight / (index + 1);
    });
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    let remaining = likePool;
    const comments = rawComments.map((comment, index) => {
        let like = 0;
        if (likePool > 0 && totalWeight > 0) {
            like = index === rawComments.length - 1 ? remaining : Math.min(remaining, Math.round(likePool * (weights[index] / totalWeight)));
            like = Math.max(0, like);
            remaining = Math.max(0, remaining - like);
        }
        return { ...comment, likeCount: Math.min(like, likePool) };
    });
    const oldSaves = Math.max(0, Number(post.saveCount) || 0);
    const scale = oldLikes > 0 ? newLikes / oldLikes : 0;
    let saveCount = oldLikes > 0 ? Math.round(oldSaves * scale) : heat.saveCount;
    saveCount = Math.max(0, Math.min(saveCount, Math.round(newLikes * 0.45)));
    const parsedCommentCount = Math.max(0, Number(post.commentCount) || 0);
    const commentCount = Math.max(comments.length, Math.min(parsedCommentCount || comments.length, Math.max(comments.length, Math.round(newLikes * 0.4) + 6)));
    return {
        ...post,
        likeCount: newLikes,
        saveCount,
        commentCount,
        comments,
        heatTier: heat.tier,
        heatReason: heat.reason,
        heatViral: heat.viral,
    };
}

function parseXiaohongshuCharacterReaction(raw) {
    const blocks = parseBlocks(raw);
    const block = blocks.find(item => /角色互动|互动|评论|回复/.test(item.title)) ?? blocks[0];
    const thread = block ? parseCharacterThreadFields(block.fields) : [];
    return {
        comment: cleanMultiline(block ? (block.fields["评论"] ?? block.fields["内容"]) : "", 600),
        liked: parseBoolean(block ? block.fields["点赞"] : undefined),
        saved: parseBoolean(block ? block.fields["收藏"] : undefined),
        followedAuthor: parseBoolean(block ? (block.fields["关注作者"] ?? block.fields["关注"]) : undefined),
        thread: thread.length > 0 ? thread : undefined,
    };
}

function parseXiaohongshuCharacterMentionReply(raw) {
    const blocks = parseBlocks(raw);
    const block = blocks.find(item => /角色回复|回复|评论/.test(item.title)) ?? blocks[0];
    const thread = block ? parseCharacterThreadFields(block.fields) : [];
    return {
        comment: cleanMultiline(block ? (block.fields["内容"] ?? block.fields["评论"]) : "", 600),
        thread: thread.length > 0 ? thread : undefined,
    };
}

function formatFollowedAccountsForPrompt(accounts = []) {
    const names = accounts
        .filter(account => account.type !== "user")
        .map(account => account.name)
        .filter(Boolean)
        .slice(0, 12);
    if (names.length === 0) return "";
    return [
        "用户当前关注的小红书账号：",
        ...names.map(name => `- ${name}`),
        "生成内容流时，可以适当提高这些账号再次出现的概率，但不要强行全部出现。",
    ].join("\n");
}

function formatNpcFeedUserContext(userIpLocation) {
    const ipLocation = cleanText(userIpLocation, 60) || "未知";
    return [
        "用户资料上下文：",
        `[用户IP属地]${ipLocation}`,
    ].join("\n");
}

// 「设置 → 偏好设置」：用户填写的偏好提示词 + 长按「不感兴趣」的帖子。
// 首页「发现」推荐帖子和「视频」页视频都按它来生成（附近页不受影响）：
// 约 70% 内容按偏好生成，约 30% 生成其他各种类型的内容保持丰富多样；不感兴趣的帖子禁止再生成同类。
function getXiaohongshuPreferencePrompt(settings) {
    return cleanMultiline(settings && settings.preferencePrompt, 2000);
}

function formatXiaohongshuDislikedNoteLine(item, index) {
    const parts = [`${index + 1}. 《${cleanText(item && item.title, 120)}》`];
    const authorName = cleanText(item && item.authorName, 60);
    const summary = cleanMultiline(item && item.summary, 400);
    const tags = Array.isArray(item && item.tags) ? item.tags.map(tag => cleanText(tag, 30)).filter(Boolean).slice(0, 8) : [];
    if (authorName) parts.push(`作者：${authorName}`);
    if (tags.length > 0) parts.push(`标签：${tags.join("、")}`);
    if (summary) parts.push(`内容：${summary.slice(0, 160)}`);
    return parts.join(" ");
}

function formatXiaohongshuPreferencePromptBlock(settings, scope) {
    if (scope === "nearby") return "";
    const preference = getXiaohongshuPreferencePrompt(settings);
    const disliked = normalizeXiaohongshuDislikedNotes(settings && settings.dislikedNotes);
    const blocks = [];
    if (preference) {
        blocks.push([
            "<user_preference>",
            "【用户偏好设置（重要）】用户在小红书「设置 → 偏好设置」里填写了以下内容偏好。推荐页（发现）生成的帖子和视频页生成的视频都要按这个偏好来生成：",
            preference,
            "【内容比例要求】大部分内容（约 70%）必须围绕上面的用户偏好来生成（题材、风格、氛围、关键词、场景、出镜对象等尽量贴合）；剩下的小部分（约 30%）随机生成其他各种类型的内容（生活分享、吐槽、求助、种草、城市日常、美食、旅行、学习、工作、搞笑等，类型和风格尽量多样分散，不要全是偏好内容，也不要反复重复同一类）；偏好与默认题材冲突时，优先满足用户偏好。",
            "</user_preference>",
        ].join("\n"));
    }
    if (disliked.length > 0) {
        blocks.push([
            "<disliked_notes>",
            "【不感兴趣（禁止生成）】用户长按以下帖子/视频并选择了「不感兴趣」。以后生成推荐帖子和视频时，绝对不要生成与这些内容相似的帖子：相同的题材、主题、关键词、相似的标题/正文风格、同类作者口吻都不要出现，请避开这些内容方向：",
            ...disliked.map(formatXiaohongshuDislikedNoteLine),
            "</disliked_notes>",
        ].join("\n"));
    }
    return blocks.join("\n\n");
}

// 每次刷新生成条数：把设置里的「发现页 / 视频页条数」写进 NPC 信息流提示词，并在解析时按条数截取
function buildXiaohongshuNpcFeedScopeRewrite(basePrompt, settings, scope) {
    const homeCount = normalizeXiaohongshuFeedCount(settings && settings.discoverFeedCount, 6);
    const videoCount = normalizeXiaohongshuFeedCount(settings && settings.videoFeedCount, 6);
    const parts = [];
    if (!scope || scope === "discover") parts.push(`${homeCount} 条 #首页笔记`);
    if (!scope || scope === "video") parts.push(`${videoCount} 条 #视频笔记`);
    if (!scope || scope === "nearby") parts.push("4 条 #附近笔记");
    if (parts.length === 0) return basePrompt;
    const line = `请输出 ${parts.join("、")}，每条都要像真实小红书陌生网友内容。`;
    if (/请输出\s*\d+\s*条\s*#首页笔记[^\n]*/.test(basePrompt)) return basePrompt.replace(/请输出\s*\d+\s*条\s*#首页笔记[^\n]*/, line);
    return basePrompt;
}

function buildXiaohongshuNpcFeedCountBlock(settings, scope) {
    const homeCount = normalizeXiaohongshuFeedCount(settings && settings.discoverFeedCount, 6);
    const videoCount = normalizeXiaohongshuFeedCount(settings && settings.videoFeedCount, 6);
    const lines = [];
    if (!scope || scope === "discover") lines.push(`- #首页笔记 ${homeCount} 条（编号 #首页笔记1 到 #首页笔记${homeCount}）`);
    if (!scope || scope === "video") lines.push(`- #视频笔记 ${videoCount} 条（编号 #视频笔记1 到 #视频笔记${videoCount}）`);
    if (!scope || scope === "nearby") lines.push("- #附近笔记 4 条（编号 #附近笔记1 到 #附近笔记4）");
    if (lines.length === 0) return "";
    return [
        "<feed_count>",
        "【本次生成数量（必须严格遵守，覆盖提示词中写死的旧数量）】本次只输出以下列出的类型和条数，条数不要多也不要少；未列出的类型不要输出（即使下方格式示例里有其他类型，也只按列出的类型输出）：",
        ...lines,
        "</feed_count>",
    ].join("\n");
}

function collectCleanNames(values) {
    const names = [];
    for (const value of values) {
        const name = cleanText(value, 80);
        if (name && !names.includes(name)) names.push(name);
    }
    return names;
}

function getXiaohongshuUserProfileName() {
    const state = loadXiaohongshuState();
    return cleanText(state.profile.nickname, 80) || "小红书用户";
}

function hasCharacterFollowedUser(characterId) {
    if (!characterId) return false;
    return loadXiaohongshuState().socialGraph.followers.some(account =>
        account.type === "character" && account.id === characterId);
}

function buildXiaohongshuUserIdentityHint(input) {
    const userName = cleanText(input.userName, 80)
        || cleanText(xhsResolveUserIdentityName(input.characterId), 80)
        || "用户";
    const names = collectCleanNames([
        ...(input.xiaohongshuNames || []),
        getXiaohongshuUserProfileName(),
    ]);
    const xiaohongshuNameText = names.length > 0 ? names.join("、") : "未知";
    const followed = hasCharacterFollowedUser(input.characterId);
    const body = followed
        ? [
            "你已关注用户的小红书账号，可以明确识别该账号与用户本人的关系。",
            `用户真实身份：${userName}`,
            `用户小红书昵称/马甲：${xiaohongshuNameText}`,
            "当作者或评论者显示为上述昵称时，按用户本人处理；回复时保持自然，不要生硬暴露系统说明。",
        ]
        : [
            "你当前没有关注该小红书账号。",
            "当前作者或评论者只对你显示为公开小红书昵称；可以根据公开内容、语气、昵称、图片和已有记忆自行判断作者是否熟悉。",
            "不要直接断定对方的现实身份；如果判断不出熟悉关系，就按陌生小红书用户自然回应。",
        ];
    return [
        "<xiaohongshu_user_identity_hint>",
        ...body,
        "</xiaohongshu_user_identity_hint>",
    ].join("\n");
}

function prependXiaohongshuUserIdentityHint(context, hint) {
    return [hint.trim(), context.trim()].filter(Boolean).join("\n\n");
}

// 源实现从 settings-storage 解析全局绑定 API；mie 直接用 db.apiSettings。
function resolveGlobalApiConfig() {
    const config = typeof db !== "undefined" ? db.apiSettings : null;
    if (!config || !config.url || !config.key || !config.model) return null;
    return config;
}

// ── 视觉输入支持 ──────────────────────────────────────────────

function xhsHasNoteImage(note) {
    return Boolean(note && (note.imageDataUrl || note.imageAssetId || (Array.isArray(note.images) && note.images.some(img => img && img.dataUrl))));
}

// 笔记的全部图片（兼容旧版单图字段）：返回 [{ dataUrl, description, width, height }]
function getXiaohongshuNoteImages(note) {
    if (!note) return [];
    if (Array.isArray(note.images) && note.images.length) {
        const list = note.images.filter(img => img && (img.dataUrl || img.description));
        if (list.length) return list;
    }
    if (note.imageDataUrl || note.imageDescription) {
        return [{
            dataUrl: note.imageDataUrl,
            description: note.imageDescription,
            width: note.imageWidth,
            height: note.imageHeight,
        }];
    }
    return [];
}

// 图片描述（用户填的、不显示在图片上的描述；多图时带上"图N："）
function getXiaohongshuNoteImageDescription(note) {
    const images = getXiaohongshuNoteImages(note);
    const descriptions = images
        .map((img, index) => {
            const desc = cleanMultiline(img.description, 500);
            if (!desc) return "";
            return images.length > 1 ? `图${index + 1}：${desc}` : desc;
        })
        .filter(Boolean);
    return descriptions.join("；");
}

function formatXiaohongshuNoteImageContext(note) {
    const images = getXiaohongshuNoteImages(note);
    if (!images.length) return "";
    const lines = [];
    const realImageCount = images.filter(img => img.dataUrl).length;
    if (images.length > 1) lines.push(`[图片数量]${images.length} 张`);
    const description = getXiaohongshuNoteImageDescription(note);
    if (description) lines.push(`[图片内容]${description}`);
    else if (realImageCount > 0) lines.push("[图片内容]有真实图片（用户未填写图片描述）");
    else if (images.length > 0) lines.push("[图片内容]无");
    return lines.join("\n");
}

// 全部笔记图片 dataURL（视觉模型多图输入，最多取前 4 张）
async function resolveNoteImageDataUrls(note) {
    if (!note) return [];
    const images = getXiaohongshuNoteImages(note);
    const urls = [];
    for (const img of images) {
        if (img.dataUrl) urls.push(img.dataUrl);
        else if (img.dataUrl === undefined && img.description !== undefined && !note.images) {
            const resolved = await resolveNoteImageDataUrl(note);
            if (resolved) urls.push(resolved);
        }
        if (urls.length >= 4) break;
    }
    if (!urls.length) {
        const fallback = await resolveNoteImageDataUrl(note);
        if (fallback) urls.push(fallback);
    }
    return urls.slice(0, 4);
}

// mie 的笔记图片直接是 dataURL（note.imageDataUrl），无需 IndexedDB 查询。
async function resolveNoteImageDataUrl(note) {
    if (!note) return null;
    if (typeof note.imageDataUrl === "string" && note.imageDataUrl) return note.imageDataUrl;
    if (Array.isArray(note.images)) {
        const first = note.images.find(img => img && typeof img.dataUrl === "string" && img.dataUrl);
        if (first) return first.dataUrl;
    }
    return null;
}

function makeXiaohongshuImagePart(dataUrl) {
    const text = String(dataUrl || "");
    const match = /^data:([^;,]+)/.exec(text);
    return {
        mimeType: match ? match[1] : "image/jpeg",
        dataUrl: text,
    };
}

function xhsDataUrlToBase64(dataUrl) {
    const text = String(dataUrl || "");
    if (/^data:/i.test(text)) {
        const commaIndex = text.indexOf(",");
        if (commaIndex >= 0) return text.slice(commaIndex + 1);
    }
    return text;
}

/**
 * AI 请求统一入口（仿 js/modules/calendar_engine.js 的 calSendLlmRequest）。
 * - provider === "gemini"：POST {url}/v1beta/models/{model}:generateContent?key={key}
 *   system_instruction + contents；imageParts 转 inline_data。
 * - 其他（OpenAI 兼容）：POST {url}/v1/chat/completions，Bearer key；
 *   imageParts 转 image_url content parts。
 * imageParts: 可选数组 [{ mimeType, dataUrl }]，dataUrl 为 base64 data URL。
 */
async function xhsSendLlmRequest(apiConfig, systemPrompt, userPrompt, imageParts) {
    const baseUrl = String(apiConfig.url || "").replace(/\/+$/, "");
    const { key, model, provider } = apiConfig;
    const images = Array.isArray(imageParts) ? imageParts.filter(part => part && part.dataUrl) : [];

    let endpoint, headers, body;

    if (provider === "gemini") {
        const parts = [{ text: userPrompt }];
        for (const part of images) {
            parts.push({
                inline_data: {
                    mime_type: part.mimeType || "image/jpeg",
                    data: xhsDataUrlToBase64(part.dataUrl),
                },
            });
        }
        endpoint = `${baseUrl}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { "Content-Type": "application/json" };
        const payload = {
            contents: [{ role: "user", parts }],
            generationConfig: { temperature: 0.8 },
        };
        if (systemPrompt) {
            payload.system_instruction = { parts: [{ text: systemPrompt }] };
        }
        body = JSON.stringify(payload);
    } else {
        let userContent = userPrompt;
        if (images.length > 0) {
            userContent = [{ type: "text", text: userPrompt }]
                .concat(images.map(part => ({ type: "image_url", image_url: { url: part.dataUrl, detail: "low" } })));
        }
        endpoint = `${baseUrl}/v1/chat/completions`;
        headers = {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
        };
        const messages = [];
        if (systemPrompt) {
            messages.push({ role: "system", content: systemPrompt });
        }
        messages.push({ role: "user", content: userContent });
        body = JSON.stringify({
            model,
            messages,
            temperature: 0.8,
        });
    }

    const response = await fetch(endpoint, { method: "POST", headers, body });
    if (!response.ok) {
        const errText = await response.text().catch(() => "");
        throw new Error(`API 错误: ${response.status} ${errText.slice(0, 200)}`);
    }

    const data = await response.json();

    if (provider === "gemini") {
        return (data?.candidates?.[0]?.content?.parts || [])
            .map(part => (part && typeof part.text === "string" ? part.text : ""))
            .filter(Boolean)
            .join("\n")
            || data?.candidates?.[0]?.content?.parts?.[0]?.text
            || "";
    }
    return data?.choices?.[0]?.message?.content || "";
}

function isVisionUnsupportedError(error) {
    const message = error instanceof Error ? error.message : String(error ?? "");
    const lower = message.toLowerCase();
    const statusLooksRelevant = /api error\s+(400|413|415|422)/i.test(message)
        || /invalid_request|invalid request|invalid_argument|invalid parameters|invalid format|request_too_large|unsupported/i.test(lower)
        || /参数|格式|不支持|请求体/.test(message);
    if (!statusLooksRelevant) return false;
    return [
        "image_url",
        "input_image",
        "image input",
        "image content",
        "image block",
        "image source",
        "inline_data",
        "inlinedata",
        "file_data",
        "mime_type",
        "media_type",
        "unsupported media",
        "unsupported content",
        "unsupported content type",
        "invalid content type",
        "content must be a string",
        "content should be a string",
        "content must be string",
        "expected string",
        "expected a string",
        "expected object",
        "expected array",
        "multimodal",
        "multi-modal",
        "vision",
        "does not support images",
        "doesn't support images",
        "model does not support",
        "not support image",
        "only supports text",
        "text only",
        "request_too_large",
        "图片",
        "图像",
        "视觉",
        "多模态",
        "不支持图片",
        "不支持图像",
        "不支持多模态",
        "参数非法",
        "参数有误",
        "请求体格式错误",
        "当前模型不支持",
    ].some(keyword => lower.includes(keyword.toLowerCase()) || message.includes(keyword));
}

async function xhsSendWithOptionalVisionFallback(apiConfig, systemPrompt, userPrompt, imageParts) {
    const attemptedVision = Array.isArray(imageParts) && imageParts.length > 0;
    try {
        return await xhsSendLlmRequest(apiConfig, systemPrompt, userPrompt, imageParts);
    } catch (error) {
        if (!attemptedVision || !isVisionUnsupportedError(error)) throw error;
        console.warn("[Xiaohongshu] Vision request failed, retrying without images:", error);
        return xhsSendLlmRequest(apiConfig, systemPrompt, userPrompt, null);
    }
}

// ── 上下文格式化 ─────────────────────────────────────────────

function formatXiaohongshuNoteExtraContextLines(note) {
    const lines = [];
    if (!note) return lines;
    if (note.location) lines.push(`[定位]${note.location}`);
    const mentions = Array.isArray(note.mentions) ? note.mentions.filter(item => item && (item.name || item.id)) : [];
    if (mentions.length) lines.push(`[提及角色]${mentions.map(item => item.name || item.id).join("、")}`);
    if (note.type === "video") {
        if (note.videoDataUrl) lines.push("[视频]已上传真实视频文件");
        else if (note.videoDescription) lines.push(`[视频内容]${note.videoDescription}`);
    }
    return lines;
}

function formatXiaohongshuFeedContext(notes) {
    if (notes.length === 0) return "暂无小红书笔记。";
    return notes
        .slice(0, 30)
        .map((note) => {
            const comments = note.comments.slice(0, 8).map((comment, index) => {
                const reply = comment.replyToCommentId
                    ? ` 回复${comment.replyToCommentId.replace(/^.*_comment_/, "评论")}`
                    : comment.replyTo
                        ? ` 回复${comment.replyTo}`
                        : "";
                return `  [评论${index + 1}] ${comment.authorName}${reply}：${comment.text}`;
            });
            return [
                `#笔记`,
                `[笔记ID]${note.id}`,
                `[类型]${note.type === "video" ? "视频" : "图文"}`,
                `[作者]${note.authorName}`,
                `[标题]${note.title}`,
                `[正文]${note.body}`,
                ...formatXiaohongshuNoteExtraContextLines(note),
                formatXiaohongshuNoteImageContext(note) || (xhsHasNoteImage(note) ? "[图片内容]有真实图片" : ""),
                `[TAG]${note.tags.join("、") || "无"}`,
                `[点赞]${note.likeCount}`,
                `[收藏]${note.saveCount}`,
                `[评论数]${note.commentCount}`,
                "已有评论：",
                comments.length ? comments.join("\n") : "  暂无评论",
            ].filter(Boolean).join("\n");
        })
        .join("\n\n");
}

function formatXiaohongshuUserPostContext(note) {
    return formatXiaohongshuFeedContext([note]);
}

function formatCommentLine(comment, comments) {
    const targetName = comment.replyToCommentId
        ? (comments.find(item => item.id === comment.replyToCommentId) || {}).authorName
        : comment.replyTo;
    const reply = targetName ? ` 回复${targetName}` : "";
    return `[评论ID]${comment.id} [作者]${comment.authorName}${reply}：[内容]${comment.text}`;
}

function formatXiaohongshuCommentContext(note, userComment, targetComment) {
    const recentComments = note.comments
        .slice(-16)
        .map(comment => formatCommentLine(comment, note.comments));
    return [
        "#笔记",
        `[笔记ID]${note.id}`,
        `[类型]${note.type === "video" ? "视频" : "图文"}`,
        `[作者]${note.authorName}`,
        `[标题]${note.title}`,
        `[正文]${note.body}`,
        ...formatXiaohongshuNoteExtraContextLines(note),
        formatXiaohongshuNoteImageContext(note) || (xhsHasNoteImage(note) ? "[图片内容]有真实图片" : ""),
        `[TAG]${note.tags.join("、") || "无"}`,
        `[点赞]${note.likeCount}`,
        `[收藏]${note.saveCount}`,
        `[评论数]${note.commentCount}`,
        "",
        targetComment ? "#被回复评论" : "",
        targetComment ? formatCommentLine(targetComment, note.comments) : "",
        "",
        "#当前触发的评论",
        formatCommentLine(userComment, note.comments),
        "",
        "#已有评论",
        recentComments.length ? recentComments.join("\n") : "暂无评论",
    ].filter(Boolean).join("\n");
}

function formatXiaohongshuMentionContext(note, userComment, mentionedCharacter, targetComment) {
    return [
        `[被@角色]${resolveCharacterXiaohongshuDisplayName(mentionedCharacter)}`,
        "",
        formatXiaohongshuCommentContext(note, userComment, targetComment),
    ].filter(Boolean).join("\n");
}

function formatXiaohongshuNoteCommentContext(note) {
    const comments = note.comments
        .slice(-30)
        .map(comment => formatCommentLine(comment, note.comments));
    return [
        "#笔记",
        `[笔记ID]${note.id}`,
        `[类型]${note.type === "video" ? "视频" : "图文"}`,
        `[来源]${note.source === "user" ? "用户笔记" : note.source === "character" ? "角色笔记" : "NPC笔记"}`,
        `[作者]${note.authorName}`,
        `[标题]${note.title}`,
        `[正文]${note.body}`,
        note.videoDescription ? `[视频内容]${note.videoDescription}` : "",
        formatXiaohongshuNoteImageContext(note) || (xhsHasNoteImage(note) ? "[图片内容]有真实图片" : ""),
        `[TAG]${note.tags.join("、") || "无"}`,
        `[点赞]${note.likeCount}`,
        `[收藏]${note.saveCount}`,
        `[评论数]${note.commentCount}`,
        "",
        "#已有评论",
        comments.length ? comments.join("\n") : "暂无评论",
    ].filter(Boolean).join("\n");
}

function formatXiaohongshuDmContext(input) {
    const history = input.messages
        .slice(-20)
        .map((message) => {
            const speaker = message.direction === "outgoing" ? input.userName : input.threadName;
            return `[${speaker}] ${message.text}`;
        });
    return [
        `[对话对象]${input.threadName}`,
        `[用户昵称]${input.userName}`,
        "",
        "#用户刚发送的私信",
        input.latestUserText,
        "",
        "#历史私信",
        history.length ? history.join("\n") : "暂无历史私信",
    ].join("\n");
}

// ── 角色装配（简化版 resolveCharacterAssemblerInput）─────────────
// 源实现走 preset/worldbook/regex/memory 装配器（assemblePromptPayload），
// mie 没有该体系：直接从 db.characters 取角色，用 persona 组系统提示词，
// 小红书上下文（feedContext/userPostContext/commentContext/mentionContext）
// 作为用户消息原文传入。签名与源保持一致，下游生成函数逻辑不变。

async function resolveCharacterAssemblerInput(characterId, appTags, context, settings) {
    const character = getXiaohongshuCharacterList().find(item => item && item.id === characterId);
    if (!character) return null;
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) return null;
    const displayName = resolveCharacterXiaohongshuDisplayName(character);
    const personaText = cleanMultiline(character.persona, 6000) || "无";
    const systemPrompt = [
        `你正在以小红书用户「${displayName}」的身份活动（角色名：${character.realName || displayName}）。请完全以该角色的口吻、性格和人设完成本次小红书任务。`,
        `角色设定（人设）：${personaText}`,
        buildXiaohongshuBilingualInstruction(settings),
        buildXiaohongshuCharacterEmojiPromptBlock(character.id, settings),
    ].filter(Boolean).join("\n\n");
    const userPrompt = [
        context.feedContext || "",
        context.userPostContext || "",
        context.commentContext || "",
        context.mentionContext || "",
    ].filter(Boolean).join("\n\n");
    return {
        character,
        apiConfig,
        persona: personaText,
        displayName,
        systemPrompt,
        userPrompt,
        input: { userIdentity: null },
    };
}

// ── NPC 生成函数 ─────────────────────────────────────────────

async function generateXiaohongshuNpcFeed(settings, followedAccounts = [], userIpLocation = "", userXiaohongshuName = "", options = {}) {
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) throw new Error("未配置全局默认 API。");
    const scope = options && options.scope;
    const rawFeedPrompt = settings.npcFeedPrompt.trim() || DEFAULT_XIAOHONGSHU_NPC_FEED_PROMPT;
    const feedPrompt = buildXiaohongshuNpcFeedScopeRewrite(rawFeedPrompt, settings, scope);
    const prompt = [
        buildXiaohongshuNpcPrompt(
            settings,
            feedPrompt,
            { userXiaohongshuName },
        ),
        formatNpcFeedUserContext(userIpLocation),
        formatFollowedAccountsForPrompt(followedAccounts),
        formatXiaohongshuPreferencePromptBlock(settings, scope),
        buildXiaohongshuNpcFeedCountBlock(settings, scope),
    ].filter(Boolean).join("\n\n");
    const raw = await xhsSendLlmRequest(apiConfig, "", prompt, null);
    const homeLimit = scope && scope !== "discover" ? 0 : normalizeXiaohongshuFeedCount(settings.discoverFeedCount, 6);
    const videoLimit = scope && scope !== "video" ? 0 : normalizeXiaohongshuFeedCount(settings.videoFeedCount, 6);
    const nearbyLimit = scope && scope !== "nearby" ? 0 : 4;
    const parsed = parseWithDebug(raw, text => parseXiaohongshuNpcFeed(text, { homeLimit, videoLimit, nearbyLimit }), "无法解析小红书内容");
    const notes = [...parsed.homeNotes, ...parsed.videoNotes, ...parsed.nearbyNotes];
    if (notes.length === 0) throw new XiaohongshuGenerationError("没有解析到小红书笔记。", raw);
    return notes;
}

function pickXiaohongshuRandomInt(min, max, random = Math.random) {
    const low = Math.ceil(Math.min(min, max));
    const high = Math.floor(Math.max(min, max));
    if (!Number.isFinite(low) || !Number.isFinite(high)) return 0;
    if (high <= low) return low;
    const roll = Math.max(0, Math.min(0.999999, Number(typeof random === "function" ? random() : Math.random())));
    return low + Math.floor(roll * (high - low + 1));
}

function getXiaohongshuFamePlan(settings, random = Math.random) {
    const fame = normalizeXiaohongshuFame(settings && settings.fame);
    const hasLikesMin = fame.likesMin !== "";
    const hasLikesMax = fame.likesMax !== "";
    const likesSet = hasLikesMin || hasLikesMax;
    const likesMinValue = hasLikesMin ? Number(fame.likesMin) : Number(fame.likesMax);
    const likesMaxValue = hasLikesMax ? Number(fame.likesMax) : Number(fame.likesMin);
    const likesMin = likesSet ? Math.min(likesMinValue, likesMaxValue) : 0;
    const likesMax = likesSet ? Math.max(likesMinValue, likesMaxValue) : 0;
    const targetLikes = likesSet ? pickXiaohongshuRandomInt(likesMin, likesMax, random) : 0;
    const commentMinValue = Number(fame.commentMin) || 3;
    const commentMaxValue = Number(fame.commentMax) || 15;
    const commentMin = Math.max(1, Math.min(commentMinValue, commentMaxValue));
    const commentMax = Math.max(1, Math.max(commentMinValue, commentMaxValue));
    const targetComments = pickXiaohongshuRandomInt(commentMin, commentMax, random);
    return {
        persona: fame.persona,
        likesSet,
        likesMin,
        likesMax,
        targetLikes,
        commentsSet: true,
        commentMin,
        commentMax,
        targetComments,
    };
}

function formatXiaohongshuFamePromptBlock(plan) {
    if (!plan) return "";
    const lines = ["<account_fame>"];
    lines.push(`【用户博主身份】${plan.persona || "普通用户（未设置）"}`);
    const requirements = [];
    if (plan.likesSet) {
        requirements.push(`本次笔记总点赞数输出为 ${plan.targetLikes}（在设置区间 ${plan.likesMin}~${plan.likesMax} 内随机）`);
    } else {
        requirements.push("本次笔记总点赞数由你根据用户博主身份和内容热度合理生成");
    }
    requirements.push("本次笔记总收藏数由你根据总点赞数生成，收藏数必须比总点赞数少（约为总点赞数的 30%~70%，不能大于或等于总点赞数）");
    requirements.push(`生成 ${plan.targetComments} 条路人主评论（不含楼中楼，设置区间 ${plan.commentMin}~${plan.commentMax}）`);
    requirements.push("每条评论都要给出点赞数，评论点赞数根据本次总点赞数合理分配（热度低时个位数，热度高时几十到几百），单条评论点赞数不要超过总点赞数");
    requirements.push("以上评论条数和收藏规则以本条要求为准，覆盖提示词里旧的默认评论条数");
    lines.push(`【本次互动要求】${requirements.join("；")}。`);
    lines.push("</account_fame>");
    return lines.join("\n");
}

function trimXiaohongshuReactionComments(comments, maxMain) {
    if (!Array.isArray(comments)) return [];
    if (!(maxMain >= 0)) return comments;
    if (maxMain === 0) return [];
    let mainCount = 0;
    const keptIndexes = new Set();
    const result = [];
    comments.forEach((comment, index) => {
        const isReply = Boolean(comment && comment.replyToCommentId);
        if (!isReply) {
            mainCount += 1;
            if (mainCount > maxMain) return;
            keptIndexes.add(index + 1);
            result.push(comment);
        } else {
            const replyNumber = Number(String(comment.replyToCommentId || "").replace(/^.*_comment_/, ""));
            if (keptIndexes.has(replyNumber) || (mainCount > 0 && mainCount <= maxMain)) result.push(comment);
        }
    });
    return result;
}

function deriveXiaohongshuSavesFromLikes(likeCount, random = Math.random) {
    const likes = Math.max(0, Math.round(Number(likeCount) || 0));
    if (likes <= 0) return 0;
    // 收藏数根据点赞数派生：约为点赞数的 30%~70%，并且必须比点赞数少
    const roll = Math.max(0, Math.min(0.999999, Number(typeof random === "function" ? random() : Math.random())));
    const ratio = 0.3 + roll * 0.4;
    return Math.max(0, Math.min(likes - 1, Math.round(likes * ratio)));
}

function applyXiaohongshuFameToReaction(reaction, plan, note, random = Math.random) {
    if (!reaction || !plan) return reaction;
    const next = { ...reaction };
    if (plan.likesSet) next.likeCount = plan.targetLikes;
    next.likeCount = Math.max(0, Math.round(Number(next.likeCount) || 0));
    next.saveCount = deriveXiaohongshuSavesFromLikes(next.likeCount, random);
    if (plan.commentsSet) next.comments = trimXiaohongshuReactionComments(next.comments, plan.targetComments);
    const cap = next.likeCount > 0 ? next.likeCount : 0;
    next.comments = (next.comments || []).map((comment, index) => {
        const max = cap > 0 ? Math.max(1, cap - index) : 0;
        return { ...comment, likeCount: cap > 0 ? Math.max(0, Math.min(cap, Math.min(comment.likeCount || 0, max))) : 0 };
    });
    return next;
}

async function generateXiaohongshuNpcReactionForUserPost(note, settings) {
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) throw new Error("未配置全局默认 API。");
    const userNames = getUserXiaohongshuNamesFromNote(note);
    // 路人评论不能冒用角色小红书昵称：角色评论由角色互动单独生成
    const characterNames = getXiaohongshuCharacterList().map(character => [
        resolveCharacterXiaohongshuDisplayName(character),
        character && character.realName,
        character && character.name,
    ]).flat().map(name => String(name || "").trim()).filter(Boolean);
    const reservedNames = Array.from(new Set([...userNames, ...characterNames]));
    const famePlan = getXiaohongshuFamePlan(settings);
    const context = [
        buildXiaohongshuNpcPrompt(
            settings,
            settings.npcUserPostReactionPrompt.trim() || DEFAULT_XIAOHONGSHU_NPC_USER_POST_REACTION_PROMPT,
            { userXiaohongshuName: userNames[0], extraReservedNames: reservedNames },
        ),
        "",
        formatXiaohongshuFamePromptBlock(famePlan),
        "<user_xiaohongshu_post>",
        formatXiaohongshuUserPostContext(note),
        "</user_xiaohongshu_post>",
        xhsHasNoteImage(note) && !getXiaohongshuNoteImageDescription(note) ? "该笔记有真实图片；如果你无法看到图片，请只根据标题、正文、TAG 与已有评论生成互动。" : "",
    ].filter(Boolean).join("\n");
    const wantVision = apiConfig.enableImageRecognition !== false;
    const imageDataUrls = wantVision ? await resolveNoteImageDataUrls(note) : [];
    const imageParts = imageDataUrls.length ? imageDataUrls.map(makeXiaohongshuImagePart) : null;
    const raw = await xhsSendWithOptionalVisionFallback(apiConfig, "", context, imageParts);
    const parsed = parseWithDebug(raw, output => parseXiaohongshuNpcReaction(output, note.id), "无法解析小红书互动内容");
    return applyXiaohongshuFameToReaction(parsed, famePlan, note);
}

async function generateXiaohongshuNpcReplyToUserComment(note, userComment, settings, targetComment) {
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) throw new Error("未配置全局默认 API。");
    const commentContext = formatXiaohongshuCommentContext(note, userComment, targetComment);
    const userNames = Array.from(new Set([
        ...getUserXiaohongshuNamesFromNote(note),
        userComment.authorType === "user" ? userComment.authorName : "",
        targetComment && targetComment.authorType === "user" ? targetComment.authorName : "",
    ].map(cleanReservedName).filter(Boolean)));
    const prompt = [
        buildXiaohongshuNpcPrompt(
            settings,
            settings.npcCommentReplyPrompt.trim() || DEFAULT_XIAOHONGSHU_NPC_COMMENT_REPLY_PROMPT,
            { userXiaohongshuName: userNames[0], extraReservedNames: userNames },
        ),
        "",
        "<xiaohongshu_comment_context>",
        commentContext,
        "</xiaohongshu_comment_context>",
        xhsHasNoteImage(note) && !note.imageDescription ? "该笔记有真实图片；如果你无法看到图片，请只根据标题、正文、TAG 与评论区上下文生成回复。" : "",
    ].filter(Boolean).join("\n");
    const wantVision = apiConfig.enableImageRecognition !== false;
    const imageDataUrl = wantVision ? await resolveNoteImageDataUrl(note) : null;
    const imageParts = imageDataUrl ? [makeXiaohongshuImagePart(imageDataUrl)] : null;
    const raw = await xhsSendWithOptionalVisionFallback(apiConfig, "", prompt, imageParts);
    return parseWithDebug(raw, output => parseXiaohongshuNpcCommentReply(output, note.id, userComment.id), "无法解析小红书评论回复");
}

async function generateXiaohongshuNpcMoreComments(note, settings) {
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) throw new Error("未配置全局默认 API。");
    const commentContext = formatXiaohongshuNoteCommentContext(note);
    const userNames = getUserXiaohongshuNamesFromNote(note);
    const prompt = [
        buildXiaohongshuNpcPrompt(
            settings,
            (settings.npcMoreCommentsPrompt ?? "").trim() || DEFAULT_XIAOHONGSHU_NPC_MORE_COMMENTS_PROMPT,
            { userXiaohongshuName: userNames[0], extraReservedNames: userNames },
        ),
        "",
        "<xiaohongshu_note_comment_context>",
        commentContext,
        "</xiaohongshu_note_comment_context>",
        xhsHasNoteImage(note) && !note.imageDescription ? "该笔记有真实图片；如果你无法看到图片，请只根据标题、正文、TAG 与评论区上下文生成更多评论。" : "",
    ].filter(Boolean).join("\n");
    const wantVision = apiConfig.enableImageRecognition !== false;
    const imageDataUrl = wantVision ? await resolveNoteImageDataUrl(note) : null;
    const imageParts = imageDataUrl ? [makeXiaohongshuImagePart(imageDataUrl)] : null;
    const raw = await xhsSendWithOptionalVisionFallback(apiConfig, "", prompt, imageParts);
    return parseWithDebug(raw, parseXiaohongshuNpcMoreComments, "无法解析小红书评论内容");
}

async function generateXiaohongshuNpcDmReply(input) {
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) throw new Error("未配置全局默认 API。");
    const prompt = [
        buildXiaohongshuNpcPrompt(
            input.settings,
            (input.settings.npcDmReplyPrompt ?? "").trim() || DEFAULT_XIAOHONGSHU_NPC_DM_REPLY_PROMPT,
            { userXiaohongshuName: input.userName },
        ),
        "",
        "<xiaohongshu_dm_context>",
        formatXiaohongshuDmContext(input),
        "</xiaohongshu_dm_context>",
    ].join("\n");
    const raw = await xhsSendLlmRequest(apiConfig, "", prompt, null);
    return parseWithDebug(raw, parseXiaohongshuNpcDmReply, "无法解析小红书私信回复");
}

// ── 角色生成函数 ─────────────────────────────────────────────

async function generateXiaohongshuCharacterActivity(characterId, notes, settings, scope) {
    const userNames = getUserXiaohongshuNamesFromNotes(notes);
    const context = userNames.length > 0
        ? prependXiaohongshuUserIdentityHint(
            formatXiaohongshuFeedContext(notes),
            buildXiaohongshuUserIdentityHint({ characterId, xiaohongshuNames: userNames }),
        )
        : formatXiaohongshuFeedContext(notes);
    const resolved = await resolveCharacterAssemblerInput(characterId, ["xiaohongshu", "activity"], {
        feedContext: [
            context,
            "（补充要求）如果本次要发帖：点赞数要符合角色人设与内容热度——大明星 / 顶流 / 知名公众人物几万到几十万赞；普通人的普通日常几个到几十个赞；普通人内容特别有爆点、特别容易火时也可能爆火拿到几千到几万赞。如果本次发的是图文帖子，必须给出 [封面类型]（只能填「图片」或「文字」）和 [封面标题]（6～14 字吸睛、有网感或反差感的大字标题），文字封面会直接印在纯色封面上。",
            formatXiaohongshuPreferencePromptBlock(settings, scope),
        ].filter(Boolean).join("\n\n"),
    }, settings);
    if (!resolved || !resolved.apiConfig) return null;
    const raw = await xhsSendWithOptionalVisionFallback(resolved.apiConfig, resolved.systemPrompt, resolved.userPrompt, null);
    const parsed = parseWithDebug(raw, output => parseXiaohongshuCharacterActivity(output, notes.map(note => note.id)), "无法解析小红书角色互动内容");
    const allowed = isXiaohongshuCharacterEmojiAllowed(characterId, settings);
    if (allowed || !parsed) return parsed;
    return {
        ...parsed,
        post: parsed.post ? sanitizeXiaohongshuCharacterPost(parsed.post, false) : parsed.post,
        comments: Array.isArray(parsed.comments)
            ? parsed.comments.map(comment => ({
                ...comment,
                text: sanitizeXiaohongshuEmojiText(comment.text),
                thread: Array.isArray(comment.thread) ? comment.thread.map(item => ({ ...item, text: sanitizeXiaohongshuEmojiText(item.text) })) : comment.thread,
            }))
            : parsed.comments,
    };
}

// 关注页生成：只给「已关注 / 互相关注」的微信角色生成 TA 自己发的小红书笔记。
// 作者名（小红书昵称）= 角色档案里的网名；评论同样带点赞数，默认 5~6 条。
async function generateXiaohongshuCharacterFollowPost(characterId, existingNotes, settings) {
    const character = getXiaohongshuCharacterList().find(item => item && item.id === characterId);
    if (!character) return null;
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) throw new Error("未配置全局默认 API。");
    const displayName = resolveCharacterXiaohongshuDisplayName(character);
    const personaText = cleanMultiline(character.persona, 6000) || "无";
    const profile = character.profile && typeof character.profile === "object" ? character.profile : {};
    const profileLines = [
        profile.personality ? `性格：${profile.personality}` : "",
        profile.likes ? `喜好：${profile.likes}` : "",
        profile.quote ? `个性签名：${profile.quote}` : "",
        profile.background ? `背景：${profile.background}` : "",
    ].filter(Boolean).join("\n");
    const systemPrompt = [
        `你正在以小红书用户「${displayName}」的身份发一篇新的小红书笔记（角色名：${character.realName || character.name || displayName}）。请完全以该角色的口吻、性格和人设完成本次小红书任务。`,
        `角色设定（人设）：${personaText}`,
        profileLines ? `角色档案：\n${profileLines}` : "",
        buildXiaohongshuBilingualInstruction(settings),
        buildXiaohongshuCharacterEmojiPromptBlock(character.id, settings),
    ].filter(Boolean).join("\n\n");
    const recentTitles = (Array.isArray(existingNotes) ? existingNotes : [])
        .slice(0, 6)
        .map(note => cleanText(note && note.title, 40))
        .filter(Boolean);
    const userPrompt = [
        `请以「${displayName}」的身份，在小红书发 1 篇新的原创笔记：像真实小红书用户发的日常分享，口语化、有生活感，结合角色性格和喜好，不要像作文或广告，也不要照抄别人的标题。`,
        recentTitles.length > 0 ? `（平台最近的热门笔记标题，仅供参考风格，不要重复：${recentTitles.join(" / ")}）` : "",
        "",
        "要求：",
        "- 笔记要有：标题、正文、配图文字描述、封面类型、封面标题、点赞数、收藏数、评论数、标签。",
        "- 封面：图文笔记必须给出 [封面类型]（只能填「图片」或「文字」）和 [封面标题]；[封面类型] 为「图片」时表示用实拍氛围图/场景图做封面，为「文字」时表示纯色或彩色背景上直接印大字标题；[封面标题] 写 6～14 字吸睛、有网感、有反差或情绪张力的标题，不要 emoji。",
        "- 点赞数要符合角色的人设身份和这篇内容的热度：如果人设是大明星 / 顶流 / 知名公众人物，点赞数应该很高（几万到几十万）；如果只是普通人的普通日常内容，通常只有几个到几十个赞；但如果普通人发的内容特别有爆点、特别容易火（离谱、反转、干货、强共鸣、蹭上热点等），也可能突然爆火拿到几千甚至几万赞。收藏数一般约为点赞数的 5%～15%。",
        "- 评论区默认 5 到 6 条网友评论（其中可以有 1 到 2 条楼中楼回复，最多不超过 8 条）；网友评论不能是作者本人。",
        "- 每条评论都要有 [评论N点赞] 数字：根据这篇笔记的点赞数给每条评论分配点赞数，热评高一些、普通评论低一些，要有高低差、不要全部一样，单条评论点赞不要超过笔记点赞数。",
        "- 评论区像真实小红书评论区，多种性格并存（夸、问、调侃、抬杠、蹲后续等），不要一边倒。",
        "",
        "输出格式（必须严格遵守，每个字段单独占一行，不要输出任何解释或 Markdown 代码块）：",
        "#发帖",
        "[类型]图文",
        "[标题]标题",
        "[正文]正文",
        "[封面类型]图片/文字",
        "[封面标题]6～14字吸睛封面大字标题",
        "[配图]用一句话描述配图文字内容（不要 emoji，直接写文字）",
        "[点赞]数字",
        "[收藏]数字",
        "[评论数]数字",
        "[标签]标签1、标签2",
        "[评论1作者]昵称",
        "[评论1点赞]数字",
        "[评论1内容]评论内容",
        "[评论2作者]昵称",
        "[评论2点赞]数字",
        "[评论2内容]评论内容",
        "[评论3作者]昵称",
        "[评论3回复对象]评论1",
        "[评论3点赞]数字",
        "[评论3内容]回复评论1的楼中楼内容",
    ].filter(Boolean).join("\n");
    const raw = await xhsSendLlmRequest(apiConfig, systemPrompt, userPrompt, null);
    const parsed = parseWithDebug(raw, parseXiaohongshuCharacterFollowPost, "无法解析小红书角色笔记");
    return sanitizeXiaohongshuCharacterPost(parsed, isXiaohongshuCharacterEmojiAllowed(character.id, settings));
}

// 角色是否来给用户新笔记评论：不是每次发帖都会评论，根据帖子内容（点名/人设兴趣重合）与角色关系（关注/互关）决定概率
const XHS_CHARACTER_COMMENT_STOP_BIGRAMS = new Set([
    "一个", "这个", "那个", "什么", "自己", "我们", "他们", "可以", "就是", "没有", "不是",
    "时候", "喜欢", "觉得", "但是", "因为", "所以", "如果", "还有", "已经", "非常", "比较",
    "或者", "然后", "而且", "不会", "不能", "知道", "感觉", "事情", "东西", "生活", "日常",
    "世界", "大家", "朋友", "有点", "一些", "这样", "那样", "真的", "其实", "应该", "可能",
    "需要", "一直", "只是", "别人", "自己", "起来", "出来", "看到", "发现", "今天", "明天",
    "昨天", "每天", "每次", "工作", "学习", "时间", "地方", "样子", "方面", "关于", "以及",
]);

function getXiaohongshuCharacterCommentSourceText(note) {
    if (!note) return "";
    const imageDesc = typeof getXiaohongshuNoteImageDescription === "function" ? getXiaohongshuNoteImageDescription(note) : "";
    return [
        note.title,
        note.body,
        Array.isArray(note.tags) ? note.tags.join(" ") : "",
        imageDesc,
    ].filter(Boolean).join(" ").toLowerCase();
}

function scoreXiaohongshuCharacterCommentChance(character, note, relationship = {}) {
    if (!character || !note) return 0;
    const postSource = getXiaohongshuCharacterCommentSourceText(note).trim();
    if (!postSource) return 0;
    const rel = relationship && typeof relationship === "object" ? relationship : {};
    let score = 0.25; // 基础概率：不是每篇帖子都会来评论

    // 帖子正文/标题/标签/图片描述里点名了角色 → 很可能会来评论
    const displayName = typeof resolveCharacterXiaohongshuDisplayName === "function"
        ? resolveCharacterXiaohongshuDisplayName(character)
        : "";
    const profile = character.profile && typeof character.profile === "object" ? character.profile : {};
    const names = Array.from(new Set([
        displayName,
        character.xiaohongshuName,
        character.realName,
        character.name,
        character.remarkName,
        profile.nickname,
    ].map(name => String(name || "").trim().toLowerCase()).filter(name => name.length >= 2)));
    if (names.some(name => postSource.includes(name))) score += 0.45;

    // 发布时明确 @ 了该角色 → 必定优先来评论
    const mentionList = Array.isArray(note.mentions) ? note.mentions : [];
    if (mentionList.some(item => item && ((item.id && item.id === character.id) || (item.name && names.includes(String(item.name).trim().toLowerCase()))))) {
        score += 0.5;
    }

    // 内容相关度：角色人设/兴趣与帖子内容有重合 → 更可能来评论
    const interestText = [
        profile.likes,
        profile.personality,
        profile.background,
        profile.quote,
        character.persona,
        character.realName,
        character.name,
        character.remarkName,
        profile.nickname,
    ].filter(Boolean).join(" ").toLowerCase();
    let hits = 0;
    if (interestText) {
        const matched = new Set();
        const tokens = interestText.split(/[^\u4e00-\u9fa5a-zA-Z0-9]+/).filter(token => token.length >= 2);
        for (const token of tokens) {
            if (token.length <= 8 && postSource.includes(token)) matched.add(`t:${token}`);
            for (let i = 0; i + 1 < token.length && matched.size < 160; i += 1) {
                const bigram = token.slice(i, i + 2);
                if (XHS_CHARACTER_COMMENT_STOP_BIGRAMS.has(bigram)) continue;
                if (postSource.includes(bigram)) matched.add(`b:${bigram}`);
            }
        }
        hits = matched.size;
    }
    score += Math.min(0.40, hits * 0.05);

    // 关系：关注 / 互关的角色更可能来评论
    if (rel.userFollowsCharacter) score += 0.10;
    if (rel.characterFollowsUser) score += 0.12;
    if (rel.userFollowsCharacter && rel.characterFollowsUser) score += 0.08;

    return Math.max(0.05, Math.min(0.95, score));
}

function shouldXiaohongshuCharacterCommentOnUserPost(character, note, probabilityPercent, relationship = {}, random = Math.random) {
    const percent = Math.max(0, Math.min(100, Number(probabilityPercent) || 0));
    if (!(percent > 0)) return false;
    const chance = scoreXiaohongshuCharacterCommentChance(character, note, relationship) * (percent / 100);
    const roll = Number(typeof random === "function" ? random() : Math.random());
    return roll < chance;
}

async function generateXiaohongshuCharacterReactionToUserPost(characterId, note, settings) {
    const context = prependXiaohongshuUserIdentityHint(
        formatXiaohongshuUserPostContext(note),
        buildXiaohongshuUserIdentityHint({ characterId, xiaohongshuNames: getUserXiaohongshuNamesFromNote(note) }),
    );
    const resolved = await resolveCharacterAssemblerInput(characterId, ["xiaohongshu", "reaction"], {
        userPostContext: context,
    }, settings);
    if (!resolved || !resolved.apiConfig) return null;
    const wantVision = resolved.apiConfig.enableImageRecognition !== false;
    const imageDataUrls = wantVision ? await resolveNoteImageDataUrls(note) : [];
    const imageParts = imageDataUrls.length ? imageDataUrls.map(makeXiaohongshuImagePart) : null;
    const imageNote = imageDataUrls.length
        ? `\n\n这是当前小红书笔记的配图（共 ${imageDataUrls.length} 张）。请结合图片、图片描述和帖子的标题/正文/TAG判断如何评论。`
        : "";
    const userPrompt = resolved.userPrompt + imageNote;
    const raw = await xhsSendWithOptionalVisionFallback(resolved.apiConfig, resolved.systemPrompt, userPrompt, imageParts);
    const parsed = parseWithDebug(raw, parseXiaohongshuCharacterReaction, "无法解析小红书角色互动内容");
    return sanitizeXiaohongshuCharacterReaction(parsed, isXiaohongshuCharacterEmojiAllowed(characterId, settings));
}

async function generateXiaohongshuCharacterReplyToUserComment(characterId, note, userComment, targetComment, settings) {
    const userNames = collectCleanNames([
        ...getUserXiaohongshuNamesFromNote(note),
        userComment.authorType === "user" ? userComment.authorName : "",
        targetComment && targetComment.authorType === "user" ? targetComment.authorName : "",
    ]);
    const commentContext = prependXiaohongshuUserIdentityHint(
        formatXiaohongshuCommentContext(note, userComment, targetComment),
        buildXiaohongshuUserIdentityHint({ characterId, xiaohongshuNames: userNames }),
    );
    const resolved = await resolveCharacterAssemblerInput(characterId, ["xiaohongshu", "comment"], {
        commentContext,
    }, settings);
    if (!resolved || !resolved.apiConfig) return null;
    const wantVision = resolved.apiConfig.enableImageRecognition !== false;
    const imageDataUrl = wantVision ? await resolveNoteImageDataUrl(note) : null;
    const imageParts = imageDataUrl ? [makeXiaohongshuImagePart(imageDataUrl)] : null;
    const userPrompt = imageDataUrl
        ? `${resolved.userPrompt}\n\n这是当前小红书笔记的配图。请结合上方的小红书上下文回复用户评论。`
        : resolved.userPrompt;
    const raw = await xhsSendWithOptionalVisionFallback(resolved.apiConfig, resolved.systemPrompt, userPrompt, imageParts);
    const parsed = parseWithDebug(raw, parseXiaohongshuCharacterReaction, "无法解析小红书角色回复");
    return sanitizeXiaohongshuCharacterReaction(parsed, isXiaohongshuCharacterEmojiAllowed(characterId, settings));
}

async function generateXiaohongshuCharacterMentionReply(characterId, note, userComment, targetComment, settings) {
    const character = getXiaohongshuCharacterList().find(item => item && item.id === characterId);
    if (!character) return null;
    const userNames = collectCleanNames([
        ...getUserXiaohongshuNamesFromNote(note),
        userComment.authorType === "user" ? userComment.authorName : "",
        targetComment && targetComment.authorType === "user" ? targetComment.authorName : "",
    ]);
    const mentionContext = prependXiaohongshuUserIdentityHint(
        formatXiaohongshuMentionContext(note, userComment, character, targetComment),
        buildXiaohongshuUserIdentityHint({ characterId, xiaohongshuNames: userNames }),
    );
    const resolved = await resolveCharacterAssemblerInput(characterId, ["xiaohongshu", "mention"], {
        mentionContext,
    }, settings);
    if (!resolved || !resolved.apiConfig) return null;
    const wantVision = resolved.apiConfig.enableImageRecognition !== false;
    const imageDataUrl = wantVision ? await resolveNoteImageDataUrl(note) : null;
    const imageParts = imageDataUrl ? [makeXiaohongshuImagePart(imageDataUrl)] : null;
    const userPrompt = imageDataUrl
        ? `${resolved.userPrompt}\n\n这是当前小红书笔记的配图。请结合上方的小红书上下文回复 @ 评论。`
        : resolved.userPrompt;
    const raw = await xhsSendWithOptionalVisionFallback(resolved.apiConfig, resolved.systemPrompt, userPrompt, imageParts);
    const parsed = parseWithDebug(raw, parseXiaohongshuCharacterMentionReply, "无法解析小红书@回复");
    return sanitizeXiaohongshuCharacterReaction(parsed, isXiaohongshuCharacterEmojiAllowed(characterId, settings));
}

async function previewXiaohongshuPromptPayload(characterId, mode, notes, settings) {
    const firstNote = notes[0];
    const latestComment = firstNote ? firstNote.comments.slice(-1)[0] : undefined;
    const character = getXiaohongshuCharacterList().find(item => item && item.id === characterId);
    const withIdentityHint = (context, names) => prependXiaohongshuUserIdentityHint(
        context,
        buildXiaohongshuUserIdentityHint({ characterId, xiaohongshuNames: names }),
    );
    const context = mode === "activity"
        ? {
            feedContext: getUserXiaohongshuNamesFromNotes(notes).length > 0
                ? withIdentityHint(formatXiaohongshuFeedContext(notes), getUserXiaohongshuNamesFromNotes(notes))
                : formatXiaohongshuFeedContext(notes),
        }
        : mode === "reaction"
            ? { userPostContext: firstNote ? withIdentityHint(formatXiaohongshuUserPostContext(firstNote), getUserXiaohongshuNamesFromNote(firstNote)) : "暂无小红书笔记。" }
            : mode === "mention"
                ? {
                    mentionContext: firstNote && latestComment && character
                        ? withIdentityHint(formatXiaohongshuMentionContext(firstNote, latestComment, character), collectCleanNames([
                            ...getUserXiaohongshuNamesFromNote(firstNote),
                            latestComment.authorType === "user" ? latestComment.authorName : "",
                        ]))
                        : "暂无可回复的 @ 评论。",
                }
                : {
                    commentContext: firstNote && latestComment
                        ? withIdentityHint(formatXiaohongshuCommentContext(firstNote, latestComment), collectCleanNames([
                            ...getUserXiaohongshuNamesFromNote(firstNote),
                            latestComment.authorType === "user" ? latestComment.authorName : "",
                        ]))
                        : "暂无可回复的小红书评论。",
                };
    const resolved = await resolveCharacterAssemblerInput(
        characterId,
        ["xiaohongshu", mode],
        context,
        settings,
    );
    if (!resolved || !resolved.apiConfig) throw new Error("未配置小红书 API。");
    const messages = [];
    if (resolved.systemPrompt) messages.push({ role: "system", content: resolved.systemPrompt });
    let userPrompt = resolved.userPrompt;
    if (firstNote && mode !== "activity") {
        const imageDataUrl = resolved.apiConfig.enableImageRecognition !== false
            ? await resolveNoteImageDataUrl(firstNote)
            : null;
        if (imageDataUrl) {
            userPrompt = `${userPrompt}\n\n这是当前小红书笔记配图。请结合小红书上下文判断如何回应。`;
        }
    }
    messages.push({ role: "user", content: userPrompt });
    return {
        messages,
        characterName: `小红书:${resolveCharacterXiaohongshuDisplayName(resolved.character)}`,
        model: resolved.apiConfig.model,
        presetName: "默认预设",
    };
}

// ── Apply（把生成结果落库为 note/通知）────────────────────────

function applyNpcReaction(note, reaction) {
    const shouldNotifyUser = note.source === "user";
    const baseCommentIndex = note.comments.length;
    const comments = reaction.comments
        .filter(comment => comment.text)
        .map((comment, index) => {
            const parsedReplyIndexMatch = /^.*_comment_(\d+)$/.exec(comment.replyToCommentId || "");
            const parsedReplyIndex = parsedReplyIndexMatch ? parsedReplyIndexMatch[1] : null;
            const replyToCommentId = parsedReplyIndex
                ? `${note.id}_comment_${baseCommentIndex + Number(parsedReplyIndex)}`
                : comment.replyToCommentId;
            return {
                ...makeXiaohongshuComment({
                    noteId: note.id,
                    authorType: "npc",
                    authorId: "npc",
                    authorName: comment.authorName,
                    text: comment.text,
                    replyTo: comment.replyTo,
                    replyToCommentId,
                    likeCount: comment.likeCount || 0,
                    unread: true,
                }),
                id: `${note.id}_comment_${baseCommentIndex + index + 1}`,
            };
        });
    const updated = {
        ...note,
        likeCount: note.likeCount + reaction.likeCount,
        saveCount: note.saveCount + reaction.saveCount,
        recentLikeNames: addNames(note.recentLikeNames, reaction.recentLikeNames),
        recentSaveNames: addNames(note.recentSaveNames, reaction.recentSaveNames),
        comments: [...note.comments, ...comments],
        commentCount: note.commentCount + comments.length,
        updatedAt: new Date().toISOString(),
    };
    const notifications = shouldNotifyUser ? [
        reaction.likeCount > 0 ? makeXiaohongshuNotification({
            type: "like",
            noteId: note.id,
            actorName: reaction.recentLikeNames[0] || "小红书用户",
            text: `${reaction.recentLikeNames.join("、") || "有人"}等${reaction.likeCount}人赞了你的笔记`,
            count: reaction.likeCount,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        reaction.saveCount > 0 ? makeXiaohongshuNotification({
            type: "save",
            noteId: note.id,
            actorName: reaction.recentSaveNames[0] || "小红书用户",
            text: `${reaction.recentSaveNames.join("、") || "有人"}等${reaction.saveCount}人收藏了你的笔记`,
            count: reaction.saveCount,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        ...comments.map(comment => makeXiaohongshuNotification({
            type: "comment",
            noteId: note.id,
            actorName: comment.authorName,
            text: comment.text,
            thumbnailText: note.title,
            unread: true,
        })),
        ...reaction.directMessages.map(message => makeXiaohongshuNotification({
            type: "dm",
            noteId: note.id,
            actorName: message.name,
            text: message.text,
            thumbnailText: note.title,
            direction: "incoming",
            threadId: `dm:${message.name}`,
            threadName: message.name,
            unread: true,
        })),
    ].filter(item => Boolean(item)) : [];
    return { note: updated, notifications };
}

function applyCharacterReaction(note, character, reaction) {
    const shouldNotifyUser = note.source === "user";
    const displayName = resolveCharacterXiaohongshuDisplayName(character);
    const emojiAllowed = isXiaohongshuCharacterEmojiAllowed(character.id);
    const comment = makeXiaohongshuComment({
        noteId: note.id,
        authorType: "character",
        authorId: character.id,
        authorName: displayName,
        text: emojiAllowed ? reaction.comment : sanitizeXiaohongshuEmojiText(reaction.comment),
        allowEmoji: emojiAllowed,
        unread: shouldNotifyUser,
    });
    const likeIncrement = reaction.liked && !note.recentLikeNames.includes(displayName) ? 1 : 0;
    const saveIncrement = reaction.saved && !note.recentSaveNames.includes(displayName) ? 1 : 0;
    let updated = {
        ...note,
        likeCount: note.likeCount + likeIncrement,
        saveCount: note.saveCount + saveIncrement,
        recentLikeNames: reaction.liked ? addNames(note.recentLikeNames, [displayName]) : note.recentLikeNames,
        recentSaveNames: reaction.saved ? addNames(note.recentSaveNames, [displayName]) : note.recentSaveNames,
        comments: comment.text ? [...note.comments, comment] : note.comments,
        commentCount: note.commentCount + (comment.text ? 1 : 0),
        updatedAt: new Date().toISOString(),
    };
    let threadNotifications = [];
    let threadComments = [];
    if (comment.text && reaction.thread && reaction.thread.length > 0) {
        const result = appendCharacterThreadToNote({
            note: updated,
            characterDisplayName: displayName,
            characterName: character.realName || character.remarkName || character.name,
            characterId: character.id,
            thread: reaction.thread,
            mainCommentId: comment.id,
            shouldNotifyUser,
        });
        updated = result.note;
        threadNotifications = result.notifications;
        threadComments = result.appended;
    }
    const notifications = shouldNotifyUser ? [
        reaction.liked ? makeXiaohongshuNotification({
            type: "like",
            noteId: note.id,
            actorName: displayName,
            text: `${displayName} 赞了你的笔记`,
            count: 1,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        reaction.saved ? makeXiaohongshuNotification({
            type: "save",
            noteId: note.id,
            actorName: displayName,
            text: `${displayName} 收藏了你的笔记`,
            count: 1,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        comment.text ? makeXiaohongshuNotification({
            type: "comment",
            noteId: note.id,
            actorName: displayName,
            text: comment.text,
            thumbnailText: note.title,
            unread: true,
        }) : null,
    ].filter(item => Boolean(item)) : [];
    return { note: updated, notifications: [...notifications, ...threadNotifications], mainComment: comment, threadComments };
}

function applyNpcCommentReply(note, reaction, fallbackReplyToCommentId) {
    const shouldNotifyUser = note.source === "user";
    const comments = reaction.comments
        .filter(comment => comment.text)
        .map(comment => makeXiaohongshuComment({
            noteId: note.id,
            authorType: "npc",
            authorId: "npc",
            authorName: comment.authorName,
            text: comment.text,
            replyTo: comment.replyTo,
            replyToCommentId: comment.replyToCommentId || fallbackReplyToCommentId,
            unread: true,
        }));
    const updated = {
        ...note,
        comments: [...note.comments, ...comments],
        commentCount: note.commentCount + comments.length,
        updatedAt: new Date().toISOString(),
    };
    const notifications = shouldNotifyUser ? comments.map(comment => makeXiaohongshuNotification({
        type: "comment",
        noteId: note.id,
        actorName: comment.authorName,
        text: comment.text,
        thumbnailText: note.title,
        unread: true,
    })) : [];
    return { note: updated, notifications };
}

function applyNpcMoreComments(note, reaction) {
    const baseCommentIndex = note.comments.length;
    const comments = reaction.comments
        .filter(comment => comment.text)
        .map((comment, index) => {
            const generatedReplyIndexMatch = /^__generated_comment_(\d+)$/.exec(comment.replyToCommentId || "");
            const generatedReplyIndex = generatedReplyIndexMatch ? generatedReplyIndexMatch[1] : null;
            return {
                ...makeXiaohongshuComment({
                    noteId: note.id,
                    authorType: "npc",
                    authorId: makeXiaohongshuNpcId(comment.authorName),
                    authorName: comment.authorName,
                    text: comment.text,
                    likeCount: comment.likeCount,
                    replyTo: comment.replyTo,
                    replyToCommentId: generatedReplyIndex
                        ? `${note.id}_comment_${baseCommentIndex + Number(generatedReplyIndex)}`
                        : comment.replyToCommentId,
                }),
                id: `${note.id}_comment_${baseCommentIndex + index + 1}`,
            };
        });
    return {
        ...note,
        comments: [...note.comments, ...comments],
        commentCount: note.commentCount + comments.length,
        updatedAt: new Date().toISOString(),
    };
}

function applyCharacterCommentReply(note, character, reaction, replyToCommentId) {
    const shouldNotifyUser = note.source === "user";
    const displayName = resolveCharacterXiaohongshuDisplayName(character);
    const emojiAllowed = isXiaohongshuCharacterEmojiAllowed(character.id);
    const comment = makeXiaohongshuComment({
        noteId: note.id,
        authorType: "character",
        authorId: character.id,
        authorName: displayName,
        text: emojiAllowed ? reaction.comment : sanitizeXiaohongshuEmojiText(reaction.comment),
        allowEmoji: emojiAllowed,
        replyToCommentId,
        unread: shouldNotifyUser,
    });
    const likeIncrement = reaction.liked && !note.recentLikeNames.includes(displayName) ? 1 : 0;
    const saveIncrement = reaction.saved && !note.recentSaveNames.includes(displayName) ? 1 : 0;
    let updated = {
        ...note,
        likeCount: note.likeCount + likeIncrement,
        saveCount: note.saveCount + saveIncrement,
        recentLikeNames: reaction.liked ? addNames(note.recentLikeNames, [displayName]) : note.recentLikeNames,
        recentSaveNames: reaction.saved ? addNames(note.recentSaveNames, [displayName]) : note.recentSaveNames,
        comments: comment.text ? [...note.comments, comment] : note.comments,
        commentCount: note.commentCount + (comment.text ? 1 : 0),
        updatedAt: new Date().toISOString(),
    };
    let threadNotifications = [];
    let threadComments = [];
    if (comment.text && reaction.thread && reaction.thread.length > 0) {
        const result = appendCharacterThreadToNote({
            note: updated,
            characterDisplayName: displayName,
            characterName: character.realName || character.remarkName || character.name,
            characterId: character.id,
            thread: reaction.thread,
            mainCommentId: comment.id,
            shouldNotifyUser,
        });
        updated = result.note;
        threadNotifications = result.notifications;
        threadComments = result.appended;
    }
    const notifications = shouldNotifyUser ? [
        reaction.liked ? makeXiaohongshuNotification({
            type: "like",
            noteId: note.id,
            actorName: displayName,
            text: `${displayName} 赞了这篇笔记`,
            count: 1,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        reaction.saved ? makeXiaohongshuNotification({
            type: "save",
            noteId: note.id,
            actorName: displayName,
            text: `${displayName} 收藏了这篇笔记`,
            count: 1,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        comment.text ? makeXiaohongshuNotification({
            type: "comment",
            noteId: note.id,
            actorName: displayName,
            text: comment.text,
            thumbnailText: note.title,
            unread: true,
        }) : null,
    ].filter(item => Boolean(item)) : [];
    return { note: updated, notifications: [...notifications, ...threadNotifications], mainComment: comment, threadComments };
}

/**
 * 应用 Activity 里"角色评论别人帖子"的单条评论 + 可选延伸 thread。
 * - 主评论永远是角色本人评论
 * - 如果 thread 存在，把延伸评论按楼中楼关系挂在主评论下
 * - 返回新增的所有评论（主评论 + thread 评论）供调用方记录记忆/通知
 */
function applyCharacterActivityComment(args) {
    const { note, character, text, liked, saved, thread } = args;
    const displayName = resolveCharacterXiaohongshuDisplayName(character);
    const shouldNotifyUser = note.source === "user";
    const emojiAllowed = isXiaohongshuCharacterEmojiAllowed(character.id);
    const mainComment = makeXiaohongshuComment({
        noteId: note.id,
        authorType: "character",
        authorId: character.id,
        authorName: displayName,
        text: emojiAllowed ? text : sanitizeXiaohongshuEmojiText(text),
        allowEmoji: emojiAllowed,
        unread: shouldNotifyUser,
    });
    let updated = {
        ...note,
        likeCount: note.likeCount + (liked && !note.recentLikeNames.includes(displayName) ? 1 : 0),
        saveCount: note.saveCount + (saved && !note.recentSaveNames.includes(displayName) ? 1 : 0),
        recentLikeNames: liked ? addNames(note.recentLikeNames, [displayName]) : note.recentLikeNames,
        recentSaveNames: saved ? addNames(note.recentSaveNames, [displayName]) : note.recentSaveNames,
        comments: [...note.comments, mainComment],
        commentCount: note.commentCount + 1,
        updatedAt: new Date().toISOString(),
    };
    let threadComments = [];
    let threadNotifications = [];
    if (thread && thread.length > 0) {
        const result = appendCharacterThreadToNote({
            note: updated,
            characterDisplayName: displayName,
            characterName: character.realName || character.remarkName || character.name,
            characterId: character.id,
            thread,
            mainCommentId: mainComment.id,
            shouldNotifyUser,
        });
        updated = result.note;
        threadComments = result.appended;
        threadNotifications = result.notifications;
    }
    const mainNotifications = shouldNotifyUser ? [
        liked && !note.recentLikeNames.includes(displayName) ? makeXiaohongshuNotification({
            type: "like",
            noteId: note.id,
            actorName: displayName,
            text: `${displayName} 赞了你的笔记`,
            count: 1,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        saved && !note.recentSaveNames.includes(displayName) ? makeXiaohongshuNotification({
            type: "save",
            noteId: note.id,
            actorName: displayName,
            text: `${displayName} 收藏了你的笔记`,
            count: 1,
            thumbnailText: note.title,
            unread: true,
        }) : null,
        makeXiaohongshuNotification({
            type: "comment",
            noteId: note.id,
            actorName: displayName,
            text,
            thumbnailText: note.title,
            unread: true,
        }),
    ].filter(item => Boolean(item)) : [];
    return {
        note: updated,
        mainComment,
        threadComments,
        notifications: [...mainNotifications, ...threadNotifications],
    };
}

function applyCharacterMentionReply(note, character, reaction, replyToCommentId) {
    const shouldNotifyUser = note.source === "user";
    const displayName = resolveCharacterXiaohongshuDisplayName(character);
    const emojiAllowed = isXiaohongshuCharacterEmojiAllowed(character.id);
    const comment = makeXiaohongshuComment({
        noteId: note.id,
        authorType: "character",
        authorId: character.id,
        authorName: displayName,
        text: emojiAllowed ? reaction.comment : sanitizeXiaohongshuEmojiText(reaction.comment),
        allowEmoji: emojiAllowed,
        replyToCommentId,
        unread: shouldNotifyUser,
    });
    let updated = {
        ...note,
        comments: comment.text ? [...note.comments, comment] : note.comments,
        commentCount: note.commentCount + (comment.text ? 1 : 0),
        updatedAt: new Date().toISOString(),
    };
    let threadNotifications = [];
    let threadComments = [];
    if (comment.text && reaction.thread && reaction.thread.length > 0) {
        const result = appendCharacterThreadToNote({
            note: updated,
            characterDisplayName: displayName,
            characterName: character.realName || character.remarkName || character.name,
            characterId: character.id,
            thread: reaction.thread,
            mainCommentId: comment.id,
            shouldNotifyUser,
        });
        updated = result.note;
        threadNotifications = result.notifications;
        threadComments = result.appended;
    }
    const notifications = shouldNotifyUser ? [
        comment.text ? makeXiaohongshuNotification({
            type: "comment",
            noteId: note.id,
            actorName: displayName,
            text: comment.text,
            thumbnailText: note.title,
            unread: true,
        }) : null,
    ].filter(item => Boolean(item)) : [];
    return { note: updated, notifications: [...notifications, ...threadNotifications], mainComment: comment, threadComments };
}

// ============================================================
// 第 8 项：微信「动态」同组角色互动（只有被分到同一个群组的角色才会互相互动）
// ============================================================
function getXiaohongshuSameGroupCharIds(characterId) {
    const ids = new Set();
    if (!characterId) return ids;
    const groups = (typeof db !== "undefined" && Array.isArray(db.communityGroups)) ? db.communityGroups : [];
    groups.forEach((group) => {
        const members = Array.isArray(group && group.charIds) ? group.charIds : [];
        if (members.includes(characterId)) members.forEach(id => ids.add(id));
    });
    // 只保留真实存在、且不是自己的角色
    const validIds = new Set(getXiaohongshuCharacterList().map(character => character && character.id).filter(Boolean));
    ids.delete(characterId);
    return Array.from(ids).filter(id => validIds.has(id));
}

function getXiaohongshuSameGroupCharacters(characterOrId) {
    const characterId = characterOrId && typeof characterOrId === "object" ? characterOrId.id : characterOrId;
    const ids = getXiaohongshuSameGroupCharIds(characterId);
    if (!ids.length) return [];
    const map = new Map(getXiaohongshuCharacterList().map(character => [character && character.id, character]));
    return ids.map(id => map.get(id)).filter(Boolean);
}

function getXiaohongshuCharacterById(characterId) {
    return getXiaohongshuCharacterList().find(character => character && character.id === characterId) || null;
}

function buildXiaohongshuSameGroupPrompt(note, author, candidates, options) {
    const opts = options || {};
    const nameOf = (character) => resolveCharacterXiaohongshuDisplayName(character) || character.realName || character.name || "角色";
    const candidateLines = candidates.map((character) => {
        const display = nameOf(character);
        const persona = (typeof getXiaohongshuCharacterPersonaText === "function" ? getXiaohongshuCharacterPersonaText(character) : (character.persona || "")).replace(/\s+/g, " ").slice(0, 220);
        const emojiAllowed = isXiaohongshuCharacterEmojiAllowed(character.id);
        return `- [角色ID]${character.id} [角色名]${display}${persona ? ` [人设]${persona}` : ""} [可用表情]${emojiAllowed ? "是" : "否"}`;
    });
    const commentLines = note.comments.slice(-14).map((comment, index) => `[评论${index + 1}] [评论ID]${comment.id} [作者]${comment.authorName}${comment.replyToCommentId || comment.replyTo ? ` 回复${comment.replyTo || "他人"}` : ""}：${comment.text}`);
    const system = [
        "你是小红书社区里的一组角色，正在浏览同一微信「动态」分组中好友发布的笔记。",
        `笔记作者是「${nameOf(author)}」。只有下面列出的同组角色可以互动，不要生成任何其他人的内容。`,
        "请根据每位角色的人设，以及和作者的关系、笔记内容，决定谁点赞/收藏、谁评论或回复已有评论。",
        "不是每个角色都会互动，选择 1~3 位最合适的角色即可；每条评论简短自然，符合角色口吻，不要复读别人的话，不要冒用作者。",
        "只有标了 [可用表情]是 的角色才能在评论里使用小红书表情（只能使用以下表情名：[" + XHS_AUTO_EMOJI_IDS.join("]、[") + "]）；标了 [可用表情]否 的角色禁止使用任何小红书表情或 emoji，不要输出方括号表情名或普通 emoji 字符。",
        "只输出一个 JSON 对象，不要解释，不要 Markdown 代码块。格式：",
        '{"interactions":[{"characterId":"角色ID","liked":true,"saved":false,"comments":[{"text":"评论内容","replyToCommentId":"要回复的评论ID，不回复则留空"}]}]}',
        "可选角色：",
        ...candidateLines,
        opts.extraInstruction || "",
    ].filter(Boolean).join("\n");
    const user = [
        "<xiaohongshu_note>",
        formatXiaohongshuFeedContext([note]),
        "</xiaohongshu_note>",
        "<existing_comments>",
        commentLines.length ? commentLines.join("\n") : "暂无评论",
        "</existing_comments>",
    ].join("\n");
    return { system, user };
}

function parseXiaohongshuSameGroupInteractions(raw, note, candidates) {
    const candidateMap = new Map();
    (candidates || []).forEach((character) => {
        if (!character) return;
        const name = resolveCharacterXiaohongshuDisplayName(character) || character.realName || character.name || "";
        candidateMap.set(String(character.id), character);
        if (name) candidateMap.set("name:" + name.trim().toLowerCase(), character);
        if (character.realName) candidateMap.set("name:" + String(character.realName).trim().toLowerCase(), character);
        if (character.name) candidateMap.set("name:" + String(character.name).trim().toLowerCase(), character);
    });
    const existingCommentIds = new Set((note && Array.isArray(note.comments) ? note.comments : []).map(comment => comment.id));
    const text = String(raw || "").trim();
    let data = null;
    try {
        data = JSON.parse(text);
    } catch (error) {
        const start = text.indexOf("{");
        const end = text.lastIndexOf("}");
        if (start >= 0 && end > start) {
            try { data = JSON.parse(text.slice(start, end + 1)); } catch (inner) { data = null; }
        }
    }
    if (!data || typeof data !== "object") return { interactions: [] };
    const list = Array.isArray(data.interactions) ? data.interactions : (Array.isArray(data.characters) ? data.characters : []);
    const seen = new Set();
    const usedComments = new Set();
    const interactions = [];
    for (const item of list) {
        if (!item || typeof item !== "object" || interactions.length >= 4) continue;
        const rawId = String(item.characterId || item.character_id || item.id || "").trim();
        const rawName = String(item.characterName || item.character_name || item.name || "").trim().toLowerCase();
        const character = candidateMap.get(rawId) || (rawName ? candidateMap.get("name:" + rawName) : null);
        if (!character || seen.has(character.id)) continue;
        const comments = [];
        const rawComments = Array.isArray(item.comments) ? item.comments : (item.comment ? [{ text: item.comment, replyToCommentId: item.replyToCommentId }] : []);
        for (const rawComment of rawComments) {
            if (comments.length >= 2) break;
            const commentText = typeof rawComment === "string" ? rawComment : (rawComment && (rawComment.text || rawComment.content)) || "";
            const cleaned = cleanMultiline(commentText, 240);
            if (!cleaned || usedComments.has(character.id + "|" + cleaned)) continue;
            let replyToCommentId = rawComment && typeof rawComment === "object" ? String(rawComment.replyToCommentId || rawComment.reply_to_comment_id || "").trim() : "";
            if (replyToCommentId && !existingCommentIds.has(replyToCommentId)) replyToCommentId = "";
            comments.push({ text: cleaned, replyToCommentId: replyToCommentId || undefined });
            usedComments.add(character.id + "|" + cleaned);
        }
        const liked = item.liked === true || item.like === true;
        const saved = item.saved === true || item.save === true || item.collected === true;
        if (!liked && !saved && !comments.length) continue;
        seen.add(character.id);
        interactions.push({ characterId: character.id, characterName: resolveCharacterXiaohongshuDisplayName(character) || character.name, liked, saved, comments });
    }
    return { interactions };
}

function applyXiaohongshuSameGroupInteractions(note, parsed, candidates) {
    if (!note || !parsed || !Array.isArray(parsed.interactions) || !parsed.interactions.length) {
        return { note, addedComments: [], notifications: [] };
    }
    const allowed = new Map((candidates || []).filter(Boolean).map(character => [character.id, character]));
    const nameOf = (character) => resolveCharacterXiaohongshuDisplayName(character) || character.realName || character.name || "角色";
    const updated = { ...note, comments: Array.isArray(note.comments) ? note.comments.slice() : [], recentLikeNames: Array.isArray(note.recentLikeNames) ? note.recentLikeNames.slice() : [], recentSaveNames: Array.isArray(note.recentSaveNames) ? note.recentSaveNames.slice() : [] };
    const addedComments = [];
    const notifications = [];
    for (const interaction of parsed.interactions) {
        const character = allowed.get(interaction.characterId);
        if (!character || character.id === note.authorId) continue;
        const displayName = nameOf(character);
        if (interaction.liked && !updated.recentLikeNames.includes(displayName)) {
            updated.recentLikeNames.push(displayName);
            updated.likeCount = Math.max(0, Number(updated.likeCount) || 0) + 1;
        }
        if (interaction.saved && !updated.recentSaveNames.includes(displayName)) {
            const nextSave = Math.max(0, Number(updated.saveCount) || 0) + 1;
            if (nextSave <= Math.max(1, Number(updated.likeCount) || 0)) {
                updated.recentSaveNames.push(displayName);
                updated.saveCount = nextSave;
            }
        }
        for (const item of (interaction.comments || [])) {
            const emojiAllowed = isXiaohongshuCharacterEmojiAllowed(character.id);
            const rawText = cleanMultiline(item && item.text, 240);
            const text = emojiAllowed ? rawText : sanitizeXiaohongshuEmojiText(rawText);
            if (!text) continue;
            const target = item.replyToCommentId ? updated.comments.find(comment => comment.id === item.replyToCommentId) : null;
            const replyTo = target ? target.authorName : undefined;
            const comment = makeXiaohongshuComment({
                noteId: updated.id,
                authorType: "character",
                authorId: character.id,
                authorName: displayName,
                text,
                allowEmoji: emojiAllowed,
                replyTo,
                replyToCommentId: target ? target.id : undefined,
            });
            updated.comments.push(comment);
            updated.commentCount = Math.max(Number(updated.commentCount) || 0, updated.comments.length);
            addedComments.push(comment);
            if (note.source === "character" || note.source === "user") {
                notifications.push(makeXiaohongshuNotification({
                    type: (target && target.authorType === "user") || note.source === "user" ? "comment" : "like",
                    noteId: updated.id,
                    actorName: displayName,
                    text: text,
                    thumbnailText: updated.title,
                    unread: true,
                }));
            }
        }
    }
    updated.commentCount = Math.max(Number(updated.commentCount) || 0, updated.comments.length);
    updated.updatedAt = new Date().toISOString();
    return { note: updated, addedComments, notifications };
}

async function generateXiaohongshuSameGroupInteractions(note, authorId, options) {
    const opts = options || {};
    if (!note || !authorId) return { interactions: [] };
    const author = typeof authorId === "object" ? authorId : getXiaohongshuCharacterById(authorId);
    if (!author) return { interactions: [] };
    const candidates = getXiaohongshuSameGroupCharacters(author.id);
    if (!candidates.length) return { interactions: [] };
    let prompt;
    if (opts.replyToUserComment) {
        const replyCtx = "<user_comment>\n" + formatXiaohongshuCommentContext(note, opts.replyToUserComment, opts.targetComment) + "\n</user_comment>";
        const built = buildXiaohongshuSameGroupPrompt(note, author, candidates, { extraInstruction: "这次是作者的好友看到了用户的新评论，可以选择 1~2 位同组角色回复用户评论或楼中楼评论；只回复确实与角色人设相关的评论，不要每条都回。" });
        prompt = { system: built.system, user: built.user + "\n" + replyCtx };
    } else {
        prompt = buildXiaohongshuSameGroupPrompt(note, author, candidates, { extraInstruction: opts.extraInstruction || "" });
    }
    const apiConfig = resolveGlobalApiConfig();
    if (!apiConfig) return { interactions: [] };
    const content = await xhsSendWithOptionalVisionFallback(apiConfig, prompt.system, prompt.user, null);
    const parsed = parseXiaohongshuSameGroupInteractions(content, note, candidates);
    return parsed;
}
