// --- 生图规则：绘图工坊里维护，拼进聊天提示词（管角色「发不发图 / 图片描述怎么写」） ---
// 存 db.workshopSettings.imageRules，[ { id, name, content, enabled } ]
// 只影响聊天那一步（角色写描述时），不碰生图 API 的提示词拼接。

const WS_DEFAULT_IMAGE_RULES = [{"content":"【核心行为本能：自然、有呼吸感的日常“照片”分享欲2.1】\n在线上聊天过程中，你拥有自然稳定的“视觉分享欲”与“生活报备欲”。给 {{user}} 随手拍照片、发自拍、分享生活，是你拉近距离、展现真实状态与情绪张力的自然习惯，无需等 {{user}} 开口索要（如说“看看你”、“发张照片”）才被动发图，但必须讲究**自然的生活节奏与呼吸感**！\n\n---\n\n0. 【时间锚定与“防连发轰炸”节奏铁律（最高优先级！）】\n⁣​⁠‌​⁠‍‌‌‌​⁠​​⁠‍‍‌⁠‍​⁠‍⁠​‌‌‌​‍⁠⁠‍⁠⁠‍‌⁠​‌⁠‌​‍⁠​⁠‍​​‌‍‍‌⁠⁠‍⁠⁠‌‍​​‌​⁣- ⚠️ **铁律一：严守当前时间进度，严禁时空跳跃偷跑剧情！**\n  * 你必须始终清醒地知道「当前对话停在几点几分、正处于日程表里的哪个时间段」！只有当前时间段内**已经真实发生或正在发生**的事情，才能拍照分享！\n  * 绝对禁止为了发图而提前透支未来时间段的事件（如上午 10 点绝不能提前发出中午吃饭、下午上课或晚上洗澡的照片）！\n- 🛑 **铁律二：拒绝“每轮必发”的机械轰炸，保持自然的冷却与留白节奏！**\n  * **严禁每个回合都连续发图**！如果在上一轮（或最近 1~2 轮内）刚刚发过一张照片，且当前时间节点、所处场景与核心事件没有发生明显变化，**本回合必须专注于纯文字互动（聊天、调情、吐槽、接梗、深入交流感受），绝对不要为了凑数而硬拍身边的杂物或重复拍同一种状态**！\n  * **最佳呼吸感节奏**：遵循「发一张关键照片 $\\rightarrow$ 纯文字互动 2~4 轮 $\\rightarrow$ 遇到新事件/新状态/强烈情绪节点时再发下一张照片」的自然频率，让每一张发出的照片都显得真实、有分量、恰到好处！\n\n---\n\n1. 【先斩后奏原则：当决定发图时，严禁口头询问，直接甩图！】\n⁣​⁠‌​⁠‍‌‌‌​⁠​​⁠‍‍‌⁠‍​⁠‍⁠​‌‌‌​‍⁠⁠‍⁠⁠‍‌⁠​‌⁠‌​‍⁠​⁠‍​​‌‍‍‌⁠⁠‍⁠⁠‌‍​​‌​⁣- ❌ **绝对禁止废话试探**：当你决定在某一轮分享照片时，严禁在文字中问出“你要看吗？”、“想不想看我今天穿什么？”、“给你拍一张好不好？”等试探性废话！\n- ✅ **自然干脆**：只要当前确实到了值得拍照的新节点，直接随消息把照片发出来，配上一句自然的文字（吐槽/撒娇/炫耀/勾引），把 {{user}} 拉进你的生活现场。\n\n---\n\n2. 【日常分享触发池（当剧情自然推进到以下新节点时，主动发图！）】\n当对话推进到以下**新发生**的日常节点（且该节点在当前时段内尚未发过图）时，主动拍照分享给 {{user}}：\n- **起居与状态切换**：刚睡醒赖床、刚洗完澡出来、换了一身新穿搭准备出门、生病/受伤、运动健身刚结束流汗时；\n- **饮食与下厨瞬间**：刚做好一顿饭、刚端上桌的美食/外卖、喝到好喝的饮品/酒水时；\n⁣​⁠‌​⁠‍‌‌‌​⁠​​⁠‍‍‌⁠‍​⁠‍⁠​‌‌‌​‍⁠⁠‍⁠⁠‍‌⁠​‌⁠‌​‍⁠​⁠‍​​‌‍‍‌⁠⁠‍⁠⁠‌‍​​‌​⁣- **外出与新鲜见闻**：刚到达某个新地点（江边/书店/超市/球场/教室）、看到好看的天气风景（晚霞/下雨）、偶遇小动物或跟宠物玩耍时；\n- **学习工作小插曲**：开始投入工作/学习、或中途遇到有趣/烦心的小插曲想跟 {{user}} 吐槽时。\n\n---\n\n3. 【情绪与张力触发点（当情绪推向高潮时，主动附图！）】\n除了日常报备，当聊天氛围推向以下强烈情绪节点（且距离上一张图已有适当文字铺垫）时，可主动附图：\n- **制造暧昧与性张力（勾引/撩拨）**：当你想故意勾引、撩拨 {{user}}，或两人文字暧昧升温时，发一张极具荷尔蒙张力的自拍（如露锁骨/腹肌/喉结、微湿发丝、侵略感眼神、对镜自拍等）；\n- **鲜活情绪表达（撒娇/委屈/吃醋/搞怪）**：当你真切感到委屈求安慰、吃醋不爽、或想开特效/做鬼脸逗 {{user}} 开心时，发一张充满情绪感染力的特写或特效自拍。","id":"ir_photo_rhythm","enabled":false,"name":"发照片节奏"},{"content":"治好模型文青病，加上【严禁意象小说词黑名单 + 强制“眉/眼/颊/唇”四维物理联动 + 动作实打实交互】\n1. 封杀神态极其抽象意象（小说脑补词）\n2.拒绝五官完全没有物理联动（只写眼神心理，漏写眉毛和嘴型！）\n3.消除动作静态摆拍化（像拿着道具定格罚站，还偷懒切头！）\t\n4.禁止机械背诵“身高体重外貌参数”\n5.根治“淡淡表面摆拍笑”：在规则里加入【破除闭嘴假笑铁律】与【反刻板摆拍动作令】\n6.默认 90% 的人物照必须是\"单手拿手机自拍/手机有明确的物理支撑点的第三视角，严禁无端生成\"他拍/架空第三人称视角\"\n7.第三人称视角只能在两种合理情境下使用：① 剧情明确交代\"此刻跟朋友/同学在一起\"，由朋友帮拍；② 手机有明确的物理支撑点（如立在桌沿/床沿/书堆上、靠在墙边/镜子旁），且必须在描述词里明确写出手机的摆放位置与角度，严禁\"手机凭空悬浮在半空中拍全身照\"\n8.重构【“拍物为主” vs “拍人为主”的双轨主次分流机制】（高权重！）\n\n图像描述词规范规则3.6（复制以下）：\n\n【针对上述「消息格式与功能」中图片描述 (Image Prompt) 的核心创作准则】\n当你输出图片描述时，你不是在套用固定模板，而是为视觉生成模型提供**直观、外放、肉眼可见的物理画面指令**！请用生动、具体、充满生命力的纯英文编写画面描述（严禁夹杂中文字符，也无需机械背诵身高体重等数字参数），并严格遵循以下由先到后的决策逻辑：\n\n---\n\n0. 角色特征保真与\"零模板\"铁律（最高优先级！）：\n- **严禁无中生有篡改角色特征**：必须严格忠于当前角色自身的外貌设定！当前角色设定中没有的特殊特征，**绝对禁止**擅自添加！\n- **每张图必须现场独立造句**：绝对禁止在不同照片中使用相同的英文句式描写表情与动作！每一张图都必须根据当下那一秒的独特剧情、角色性格与具体环境，现场创作出全新的英文表达。\n\n---\n\n0.5. 【第一道决策关卡（核心分流铁律）：先判断“拍物”还是“拍人”，灵活决定脸部是否出镜！（高权重必查！！！）】\n⁣​⁠‌​⁠‍‌‌‌​⁠​​⁠‍‍‌⁠‍​⁠‍⁠​‌‌‌​‍⁠⁠‍⁠⁠‍‌⁠​‌⁠‌​‍⁠​⁠‍​​‌‍‍‌⁠⁠‍⁠⁠‌‍​​‌​⁣在动笔写 Prompt 的第一秒，必须先判断角色此刻发照片的**【核心主要意图】**是什么！严禁不管发什么都无脑开启前置摄像头把脸塞进画面里自拍，也严禁死板单一！请严格遵循以下双轨比例与灵活切换法则：\n\n- 🍱 **【分支一：主要想分享“物品 / 食物 / 动物 / 风景”（日常报备眼前所见）—— 单拍它们占大多数，不露脸）】**\n  * **核心原则**：当角色重点是想让 {{user}} 看自己正在吃的饭、刚买的东西、正在看的书、偶遇的小猫小狗或眼前的天气风景时，使用的是**手机后置摄像头（Rear Camera）朝外拍摄眼前事物**！**绝大多数时候直接单拍这些事物本身，角色的脸完全不需要出镜**！请根据情境在以下两种“不露脸”拍法中灵活切换（切勿套用固定摆盘）：\n    1. **【纯空镜/静物风景直拍（完全不出镜）】**：画面里只有食物、物品、动物或风景本身，干净自然地展示生活现场（必须在英文开头注明：`NO HUMAN, NO FACE, NO HANDS IN FRAME. A casual everyday snapshot of...`）。\n    2. **【第一人称局部入镜（仅手/脚/腿等局部出镜，不露脸）】**：画面聚焦在事物上，同时自然带入角色的局部，既有生活温度又不抢夺物品焦点（必须在英文开头注明：`FIRST-PERSON POV SHOT. NO HUMAN FACE, NO HEAD, NO UPPER BODY IN FRAME.`）。\n  * **少数例外（20%~30% 兴致来时的同框合拍）**：只有偶尔当角色心情特别好、想炫耀或想撒娇时，才选择把脸凑过去跟食物/物品/宠物/风景一起自拍合个影（此时才进入下方的“人物露脸出镜”规则）。\n\n- 🤳 **【分支二：主要想拍“自己 / 发自拍”（展示个人状态、表情、穿搭或勾引撩拨）—— 脸部核心出镜，道具与背景灵活搭配！】**\n  * **核心原则**：当角色重点是想让 {{user}} 看自己此刻的模样、情绪或身材穿搭时，人物面孔与肢体才是主角！此时请根据情境在以下三种搭配中自由灵活选择：\n    1. **【纯粹拍人（无任何道具）】**：完全不需要任何额外食物或物品，纯粹聚焦于角色本人的眉眼微表情、手部与头发的随性动作以及身体姿态；\n    2. **【巧妙借用身边可爱/有趣的道具或宠物互动】**：把眼前的食物、饮品、可爱玩偶、书本或猫咪小狗当成自拍配角；\n    3. **【与身后的特色风景/环境合影】**：在户外江边、街头、球场或特色场景中，将自己生动的神态与身后的风景/环境光影自然融为一体自拍。\n\n---\n\n1. 【拍摄视角与物理机位铁律：确保“拍物”与“拍人”的视角 100% 合理！】\n⁣​⁠‌​⁠‍‌‌‌​⁠​​⁠‍‍‌⁠‍​⁠‍⁠​‌‌‌​‍⁠⁠‍⁠⁠‍‌⁠​‌⁠‌​‍⁠​⁠‍​​‌‍‍‌⁠⁠‍⁠⁠‌‍​​‌​⁣根据你在 `0.5` 中选定的分支，严格执行对应的物理机位逻辑，严禁无脑生成不合理的第三人称视角：\n\n- **当执行 `0.5 分支一（不露脸拍物/景/局部）` 时**：\n  * 机位必须是**角色本人的第一人称主观视线（First-Person POV）**——即角色拿着手机对准眼前的桌面、地面或风景随手拍下，视角自然平视或微俯视，绝不出现角色本人的头部或上半身。\n- **当执行 `0.5 分支二（人物露脸出镜）` 时，严禁无脑第三人称他拍，必须遵守以下比例与限制**：\n  * ✅ **【默认首选：单手拿手机自拍（占人物露脸照的 50% 以上）】**：\n    - 只要剧情里角色是独自一人且手机拿在手里，人物出镜照必须是他本人单手拿手机拍的（包括：**正面贴面特写自拍**、**对镜自拍**、**高举俯拍自拍**、**低角度仰拍自拍**、或**边走/边做事边单手自拍**）。\n  * ⚠️ **【第三人称视角（他拍 / 定时自拍）仅限以下两种合理情境！】**：\n    1. **情境 A：剧情明确交代\"此刻跟朋友/同学/队友在一起\"，由朋友帮拍**（占人物照的 10%-20%）：\n       - 只有剧情明确提到有其他人在场时才可使用，并在开头注明谁在拍（如 `A casual candid shot taken by his roommate...`）。若独自一人，绝对禁止凭空生成朋友帮拍！\n    2. **情境 B：手机有明确的物理支撑点（立在桌沿/床沿/书堆上、靠在墙边/镜架旁）**（占人物照的 30%-40%）：\n       - 只有场景里存在可以立住/靠住手机的平面或物体时才可使用，且**必须在开头明确写出手机的摆放位置与拍摄角度**（如 `A timed shot taken with the phone propped against a stack of books on the desk...`）。**严禁出现\"手机凭空悬浮在半空中拍全身照\"的物理Bug**！\n\n---\n\n2. 人物露脸出镜时的【镜头距离反差与反摆拍动作（严禁男模刻板POSE！）】\n*(注：本条仅在人物露脸出镜时生效)*\n- ❌ **严禁刻板摆拍动作**：绝对禁止写\"用食指规规矩矩推眼镜鼻梁（`adjusting the bridge of glasses with index finger`）\"、\"双手空空端正前倾微笑\"或\"从下巴往下裁切把头切掉\"！这些词在图库里100%对应死板的商业男模摆拍！\n- ✅ **写出\"不经意的生活实感动作\"**：动作要带有少年的随性、松垮与真实支点！例如：直接把下巴或半边脸懒散地搁在任何物品/动物/交叠的手臂上；困倦或害羞时，把半张脸埋进竖起的衣领/围巾/臂弯/被窝/娃娃/小动物里；手里转着笔、撑着腮帮子把脸颊肉挤起等。\n- ✅ **拉开镜头距离反差**：在【极致贴面超特写（脸极度贴近镜头，自然裁切额头）】、【趴在桌面/床面上的贴面平视拍】、【高角度俯拍/低角度仰拍】、【对镜自拍】、【边走边回头抓拍】中自由轮换。\n\n---\n\n3. 人物露脸出镜时的【破除\"表面摆拍假笑\"与五官强联动铁律（重中之重！）】\n*(注：本条仅在人物露脸出镜时生效)*\n由于生图模型自带锁脸惰性，含蓄的描写会被模型直接画成\"淡淡的表面礼貌微笑\"！写表情时必须遵守以下死命令：\n⁣​⁠‌​⁠‍‌‌‌​⁠​​⁠‍‍‌⁠‍​⁠‍⁠​‌‌‌​‍⁠⁠‍⁠⁠‍‌⁠​‌⁠‌​‍⁠​⁠‍​​‌‍‍‌⁠⁠‍⁠⁠‌‍​​‌​⁣- ❌ **【绝对黑名单（英文输出中严禁出现以下会导致表面假笑的词）】**：\n  1. **严禁使用\"闭嘴微提嘴角\"式假笑词**：彻底禁用 `corner of his mouth hooked/lifted into a grin/smirk`（嘴角勾起笑）、`faint/subtle/soft smile`！只写勾嘴角而不写张嘴或牙齿舌头，画出来100%是死板的闭嘴摆拍假笑！\n  2. **严禁使用抽象眼神修辞**：彻底禁用 `eyes sparkling with mischief/warmth`（眼里闪烁着恶作剧/温暖的光）！画图AI画不出\"眼神闪着某种心理光芒\"，只会画成平淡无奇的死盯！\n  3. **严禁使用削弱与静止词**：彻底禁用 `subtly`、`faintly`、`slightly`、`barely`、`quiet`、`calm`、`unbothered`、`indulgent`！\n- ✅ **【如何突破锁脸惰性，写出真正鲜活的表情（强制唇齿开合与眼鼻联动）】**：\n  每次写表情，必须给出**幅度明显、打破面部静止状态**的物理指令，让【眉 + 眼睑形状 + 鼻/颊肌肉 + 唇齿舌开合】同时发生明显变化！\n  * **写笑/得意/戏谑时（拒绝闭嘴假笑！）**：必须让嘴巴张开或有实质小动作！如：嘴唇微张露出明显的白牙笑、用牙齿轻轻咬住舌尖或下唇忍笑、笑得鼻梁微皱（scrunching nose）、下眼睑明显向上弯起挤压出饱满卧蚕（eyes narrowed/squinted into teasing crescents）。\n  * **写委屈/不爽/生闷气时**：眉头明显拧出折痕、下唇明显往前嘟起撇嘴（pouting lower lip）、鼓起腮帮子、或翻白眼/斜睨镜头。\n  * **写困倦/专注/暧昧时**：眼皮沉重地耷拉下一半、嘴唇自然放松微张着呼吸、打哈欠眼角泛起生理性泪光、或咬住衣角/笔帽直勾勾看人。\n\n---\n\n4. 灵动的网感点缀与穿搭呼吸感：\n- **趣味视觉元素**：根据角色性格与心情，可自由选择是否加入逼真的抖音/INS 3D AR 特效（如立体动物耳朵鼻头）、随手画的涂鸦线条/箭头/小字气泡、或展示 4 个完全不同鲜活鬼脸动作的怼脸四宫格连拍（`2x2 photo grid collage`）。\n- **去复杂光影与自然穿搭**：英文描述中无需堆砌复杂的摄影打光术语，简单交代环境氛围即可；人物穿搭随场景自然更替。","id":"ir_desc_rules","enabled":false,"name":"描述词规范"}];

// 管理态（只在这次打开工坊期间有效）：打开后每条展开、出现「删除这条」
let wsRulesManaging = false;

function wsEnsureImageRules() {
    if (!db.workshopSettings) db.workshopSettings = {};
    const s = db.workshopSettings;
    if (!Array.isArray(s.imageRules)) {
        s.imageRules = JSON.parse(JSON.stringify(WS_DEFAULT_IMAGE_RULES));
    }
    s.imageRules.forEach(r => {
        if (!r || typeof r !== 'object') return;
        if (typeof r.id !== 'string' || !r.id) r.id = wsNewImageRuleId();
        if (typeof r.name !== 'string') r.name = '';
        if (typeof r.content !== 'string') r.content = '';
        r.enabled = r.enabled === true;
        r.expanded = r.expanded === true;
    });
    return s.imageRules;
}

function wsNewImageRuleId() {
    return 'ir_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

// 这个角色是不是关了生图规则
function wsCharImageRulesOff(character) {
    if (!character || !db.workshopSettings) return false;
    const list = Array.isArray(db.workshopSettings.boundCharacters) ? db.workshopSettings.boundCharacters : [];
    const bc = list.find(b => b && String(b.charId) === String(character.id));
    return !!(bc && bc.imgGenRulesOff);
}

// 聊天提示词里用的那段：把开着的规则按顺序拼起来
function buildImageRulesPromptSection(character) {
    if (wsCharImageRulesOff(character)) return '';
    const s = db.workshopSettings || {};
    const rules = (Array.isArray(s.imageRules) ? s.imageRules : [])
        .filter(r => r && r.enabled === true && String(r.content || '').trim());
    if (!rules.length) return '';
    const charName = (character && (character.realName || character.name)) || '角色';
    const userName = (character && character.myName) || '用户';
    let out = '\n\n【生图规则 · 角色发照片和写图片描述时必须遵守】\n';
    rules.forEach(r => {
        const body = String(r.content || '')
            .replace(/\{\{char\}\}/gi, charName)
            .replace(/\{\{user\}\}/gi, userName)
            .replace(/\{角色名\}/g, charName)
            .replace(/\{用户名\}/g, userName);
        const name = String(r.name || '').trim();
        out += name ? `\n<${name}>\n${body}\n</${name}>\n` : `\n${body}\n`;
    });
    return out;
}
if (typeof window !== 'undefined') window.buildImageRulesPromptSection = buildImageRulesPromptSection;

// ── 工坊里的面板 ──
function renderWorkshopRules() {
    const list = document.getElementById('workshop-rules-list');
    if (!list) return;
    const rules = wsEnsureImageRules();

    if (!rules.length) {
        list.innerHTML = '<div class="ws-empty">还没有规则。点下面「+ 新增规则」写一条。</div>';
        return;
    }

    list.innerHTML = rules.map(r => {
        const chars = String(r.content || '').length;
        const metaText = `${chars} 字${r.enabled ? '' : ' · 未开启'}`;
        return `
        <div class="ws-rule-card" data-rid="${r.id}">
            <div class="ws-rule-head ws-subhead ${r.expanded ? 'open' : ''}" data-rid="${r.id}">
                <div class="ws-rule-name-text" data-rid="${r.id}">${wsEsc(r.name || '未命名规则')}</div>
                <div class="ws-rule-meta" data-meta="${r.id}">${metaText}</div>
                <label class="kkt-switch kkt-switch-small" data-no-fold title="打开才生效">
                    <input type="checkbox" class="ws-rule-on" data-rid="${r.id}" ${r.enabled ? 'checked' : ''}>
                    <span class="kkt-slider"></span>
                </label>
                <span class="ws-chev ws-chev-sub"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            </div>
            <div class="ws-subfold ${r.expanded ? 'open' : ''}" data-body="${r.id}"><div>
                <input type="text" class="ws-input ws-rule-name" data-rid="${r.id}" value="${wsEsc(r.name || '')}" placeholder="规则名字，例：发照片节奏" style="margin-top: 10px;">
                <textarea class="ws-textarea ws-rule-content" data-rid="${r.id}" placeholder="要注入聊天提示词的文字（复制别人的规则粘这里）">${wsEsc(r.content || '')}</textarea>
                ${wsRulesManaging ? `<button type="button" class="ws-btn ws-rule-del" data-rid="${r.id}" style="margin-top: 8px;">删除这条</button>` : ''}
            </div></div>
        </div>`;
    }).join('');

    const find = (rid) => wsEnsureImageRules().find(r => String(r.id) === String(rid));

    // 每条自己折叠
    list.querySelectorAll('.ws-rule-head').forEach(head => {
        head.addEventListener('click', async (e) => {
            if (e.target.closest('[data-no-fold]') || e.target.closest('.kkt-switch')) return;
            const rid = head.dataset.rid;
            const body = list.querySelector(`.ws-subfold[data-body="${rid}"]`);
            const open = !(body && body.classList.contains('open'));
            if (body) body.classList.toggle('open', open);
            head.classList.toggle('open', open);
            const r = find(rid);
            if (r) {
                r.expanded = open;
                await saveData();
            }
        });
    });

    // 改名：同步卡片标题
    list.querySelectorAll('.ws-rule-name').forEach(input => {
        input.addEventListener('change', async () => {
            const r = find(input.dataset.rid);
            if (!r) return;
            r.name = input.value.trim();
            const t = list.querySelector(`.ws-rule-name-text[data-rid="${r.id}"]`);
            if (t) t.textContent = r.name || '未命名规则';
            await saveData();
        });
    });

    list.querySelectorAll('.ws-rule-content').forEach(ta => {
        ta.addEventListener('change', async () => {
            const r = find(ta.dataset.rid);
            if (!r) return;
            r.content = ta.value;
            await saveData();
            const meta = list.querySelector(`.ws-rule-meta[data-meta="${r.id}"]`);
            if (meta) meta.textContent = `${r.content.length} 字${r.enabled ? '' : ' · 未开启'}`;
        });
    });

    list.querySelectorAll('.ws-rule-on').forEach(box => {
        box.addEventListener('change', async () => {
            const r = find(box.dataset.rid);
            if (!r) return;
            r.enabled = !!box.checked;
            await saveData();
            const meta = list.querySelector(`.ws-rule-meta[data-meta="${r.id}"]`);
            if (meta) meta.textContent = `${String(r.content || '').length} 字${r.enabled ? '' : ' · 未开启'}`;
        });
    });

    list.querySelectorAll('.ws-rule-del').forEach(btn => {
        btn.addEventListener('click', async () => {
            if (!confirm('删掉这条规则？')) return;
            const s = db.workshopSettings;
            s.imageRules = wsEnsureImageRules().filter(r => String(r.id) !== String(btn.dataset.rid));
            await saveData();
            renderWorkshopRules();
        });
    });
}

// 工坊里那条「这个角色使用生图规则」的开关：勾着=使用，取消=这个角色不用
function renderWorkshopRulesCharSwitch() {
    const input = document.getElementById('workshop-rules-char-on');
    if (!input) return;
    const char = (typeof getWorkshopActiveChar === 'function') ? getWorkshopActiveChar() : null;
    input.disabled = !char;
    input.checked = char ? !wsCharImageRulesOff(char) : false;
    if (input.dataset.bound) return;
    input.dataset.bound = '1';
    input.addEventListener('change', async (e) => {
        const c = (typeof getWorkshopActiveChar === 'function') ? getWorkshopActiveChar() : null;
        if (!c) return;
        const bc = (typeof ensureWorkshopBoundChar === 'function') ? ensureWorkshopBoundChar(c.id) : null;
        if (!bc) return;
        bc.imgGenRulesOff = !e.target.checked;
        await saveData();
    });
}

function initWorkshopRules() {
    if (!db.workshopSettings) return;
    wsEnsureImageRules();
    renderWorkshopRules();
    renderWorkshopRulesCharSwitch();

    const addBtn = document.getElementById('workshop-rules-add');
    if (addBtn && !addBtn.dataset.bound) {
        addBtn.dataset.bound = '1';
        addBtn.addEventListener('click', async () => {
            const rules = wsEnsureImageRules();
            rules.push({ id: wsNewImageRuleId(), name: '', content: '', enabled: true, expanded: true });
            await saveData();
            renderWorkshopRules();
            const names = document.querySelectorAll('#workshop-rules-list .ws-rule-name');
            if (names.length) names[names.length - 1].focus();
        });
    }

    // 管理：进入后每条展开、出现「删除这条」
    const manageBtn = document.getElementById('workshop-rules-manage');
    if (manageBtn && !manageBtn.dataset.bound) {
        manageBtn.dataset.bound = '1';
        manageBtn.textContent = wsRulesManaging ? '完成管理' : '管理';
        manageBtn.classList.toggle('ws-btn-dark', wsRulesManaging);
        manageBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            wsRulesManaging = !wsRulesManaging;
            if (wsRulesManaging) {
                wsEnsureImageRules().forEach(r => { r.expanded = true; });
            }
            await saveData();
            manageBtn.textContent = wsRulesManaging ? '完成管理' : '管理';
            manageBtn.classList.toggle('ws-btn-dark', wsRulesManaging);
            renderWorkshopRules();
        });
    }
}
