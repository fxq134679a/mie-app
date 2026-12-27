/* ============================================================
   A 模式 · 捉宠（小克）：表情图鉴 + 桌宠配置
   移植自 A（Claude 风）的 window.PETX 模块，适配 A 模式的
   覆盖层系统（不依赖 A 的 sheet 机制）。
   素材：pet/*.svg、pet/operit/*.png、pet/emotes/*.gif
   依赖：pet/clawd-pool.js → window.ClawdPool（职业四帧）
         pet/operit/pixel.js  → window.ClawdPixel（像素雪碧图）
   配置存 localStorage.homePetX（与 A 原版同 key，行为一致）
   ============================================================ */
(function () {
    'use strict';

    const KEY = 'homePetX';
    const $ = (id) => document.getElementById(id);

    /* ---------- 一、表情 ---------- */
    const MOOD = [
        { k: 'idle', n: '发呆', g: 'base', f: 'clawd-idle-follow.svg', d: '站着轻轻呼吸，眼睛会跟着你转。没事干的时候就这一张。' },
        { k: 'thinking', n: '思考', g: 'base', f: 'clawd-working-thinking.svg', d: '头顶冒一串思考泡，边上有一圈光在慢慢绕着走。' },
        { k: 'typing', n: '打字', g: 'base', f: 'clawd-working-typing.svg', d: '疯狂敲键盘，整个人跟着一顿一顿。' },
        { k: 'happy', n: '开心', g: 'base', f: 'clawd-happy.svg', d: '一蹦一蹦，脚基本不沾地。' },
        { k: 'error', n: '出错', g: 'base', f: 'clawd-error.svg', d: '瘫在那儿重重喘气，像刚炸过一回。' },
        { k: 'living', n: '自己找事', g: 'life', f: 'clawd-idle-living.svg', d: '十六秒的小剧场：挠头、东摸西摸、最后自己坐好。' },
        { k: 'look', n: '东张西望', g: 'life', f: 'clawd-idle-look.svg', d: '左看看右看看，还顺便挠挠壳。' },
        { k: 'bubble', n: '吹泡泡', g: 'life', f: 'clawd-idle-bubble.svg', d: '一个接一个吹泡泡，飘走了再吹一个。' },
        { k: 'reading', n: '看书', g: 'life', f: 'clawd-idle-reading.svg', d: '摸出书、戴上眼镜，眼镜滑下来再推回去。' },
        { k: 'coffee', n: '端咖啡', g: 'life', f: 'clawd-coffee-hand.svg', d: '右手托一杯咖啡，走得稳稳的。' },
        { k: 'coffeeFlip', n: '顶咖啡', g: 'life', f: 'clawd-coffee-head-flip.svg', d: '杯子翻到头顶，还能稳稳顶着。' },
        { k: 'groove', n: '听歌', g: 'life', f: 'clawd-headphones-groove.svg', d: '戴着耳机点头，越点越起劲。' },
        { k: 'notify', n: '有新消息', g: 'life', f: 'clawd-notification.svg', d: '翻个身提醒你：有动静了。' },
        { k: 'ultrathink', n: '深度思考', g: 'work', f: 'clawd-working-ultrathink.svg', d: '浑身发抖，脑子在超频跑。' },
        { k: 'designing', n: '画设计', g: 'work', f: 'clawd-designing.svg', d: '掏出画板，比划比例。' },
        { k: 'debugger', n: '抓虫', g: 'work', f: 'clawd-working-debugger.svg', d: '举着一只虫子：就是你在捣乱。' },
        { k: 'building', n: '盖楼', g: 'work', f: 'clawd-working-building.svg', d: '戴上安全帽，一块一块往上垒。' },
        { k: 'carrying', n: '搬东西', g: 'work', f: 'clawd-working-carrying.svg', d: '抱着东西一路小跑，别挡道。' },
        { k: 'sweeping', n: '扫地', g: 'work', f: 'clawd-working-sweeping.svg', d: '拿着扫帚，一路扫过去。' },
        { k: 'juggling', n: '杂耍', g: 'work', f: 'clawd-working-juggling.svg', d: '三个球在抛，一个都不许掉。' },
        { k: 'wizard', n: '巫师帽', g: 'work', f: 'clawd-working-wizard.svg', d: '戴上尖帽，但走起来还是螃蟹的横步。' },
        { k: 'boss', n: '老板皮', g: 'work', f: 'clawd-working-typing-boss.svg', d: '墨镜一戴，敲键盘的气场都不一样了。' },
        { k: 'react', n: '吓一跳', g: 'poke', f: 'clawd-react-double-jump.svg', d: '整个人弹起来，落回去再拍拍胸口。' },
        { k: 'reactDouble', n: '手忙脚乱', g: 'poke', f: 'clawd-react-double.svg', d: '两只手不知道该护哪儿。' },
        { k: 'reactLeft', n: '往左看', g: 'poke', f: 'clawd-react-left.svg', d: '脑袋扭向左边，愣一下。' },
        { k: 'reactRight', n: '往右看', g: 'poke', f: 'clawd-react-right.svg', d: '脑袋扭向右边，愣一下。' },
        { k: 'reactDrag', n: '被拎起来', g: 'poke', f: 'clawd-react-drag.svg', d: '从上面被提着，两腿左右晃荡。' },
        { k: 'annoyed', n: '被烦到', g: 'poke', f: 'clawd-react-annoyed.svg', d: '先躲一下、忍住、最后叹一口长气。' },
        { k: 'shy', n: '害羞', g: 'poke', f: 'clawd-aegyo-shy.svg', d: '缩一下、停一下、再弹回来——一次性的那种。' },
        { k: 'heartEyes', n: '星星眼', g: 'poke', f: 'clawd-heart-eyes.svg', d: '眼睛变成心形，整个人往上飘。' },
        { k: 'dizzy', n: '晕头转向', g: 'poke', f: 'clawd-dizzy.svg', d: '蚊香眼，站都站不稳。' },
        { k: 'yawn', n: '打哈欠', g: 'sleep', f: 'clawd-idle-yawn.svg', d: '伸懒腰，越伸越扁，最后收在瘫着的姿势。' },
        { k: 'doze', n: '打盹', g: 'sleep', f: 'clawd-idle-doze.svg', d: '缩成一团轻轻呼吸，眼睛闭着。' },
        { k: 'lowBattery', n: '电量低', g: 'sleep', f: 'clawd-idle-low-battery.svg', d: '快没电了，缩着慢慢喘。' },
        { k: 'collapse', n: '瘫倒', g: 'sleep', f: 'clawd-idle-collapse.svg', d: '一秒垮下去，趴在原地不动了。' },
        { k: 'collapseSleep', n: '瘫着睡', g: 'sleep', f: 'clawd-collapse-sleep.svg', d: '先垮，再睡着，呼吸里带着小 Zzz。' },
        { k: 'sleeping', n: '睡熟', g: 'sleep', f: 'clawd-sleeping.svg', d: '深睡，呼吸又慢又沉。' },
        { k: 'wake', n: '醒来', g: 'sleep', f: 'clawd-wake.svg', d: '坐起来伸个懒腰——一次性的，演完就回发呆。' },
        { k: 'outlaw', n: '摆烂', g: 'sleep', f: 'clawd-outlaw-bender.svg', d: '喝一口、抽一口、晃两下，最后倒下去。十五秒一镜到底。' },
        { k: 'aboutHero', n: '出场', g: 'sleep', f: 'clawd-about-hero.svg', d: '“Deal with it” 的定格 pose，戴墨镜那一下。' },
        { k: 'staticBase', n: '静态底图', g: 'sleep', f: 'clawd-static-base.svg', d: '不动的那张基准帧，用来对位的——这张是真不会动。' },
    ];

    /* ---------- 二、小跟班 ---------- */
    const MINI = [
        { k: 'mini:enter', n: '冒头', g: 'mini', f: 'clawd-mini-enter.svg', d: '从边上冒出来，先打个照面。' },
        { k: 'mini:peek', n: '探头', g: 'mini', f: 'clawd-mini-peek.svg', d: '探出半个脑袋看你。' },
        { k: 'mini:idle', n: '待机', g: 'mini', f: 'clawd-mini-idle.svg', d: '小小一只，在旁边待着。' },
        { k: 'mini:happy', n: '高兴', g: 'mini', f: 'clawd-mini-happy.svg', d: '高兴地晃两下。' },
        { k: 'mini:alert', n: '警觉', g: 'mini', f: 'clawd-mini-alert.svg', d: '有情况，一下就竖起来了。' },
        { k: 'mini:walk', n: '横着走', g: 'mini', f: 'clawd-mini-crabwalk.svg', d: '横着横着就过去了——螃蟹嘛。' },
        { k: 'mini:type', n: '一起敲', g: 'mini', f: 'clawd-mini-typing.svg', d: '跟着一起敲键盘。' },
        { k: 'mini:sleep', n: '睡着', g: 'mini', f: 'clawd-mini-sleep.svg', d: '小小一颗，睡过去了。' },
        { k: 'mini:enterSleep', n: '悄悄睡下', g: 'mini', f: 'clawd-mini-enter-sleep.svg', d: '悄悄挪进去，躺平。' },
    ];

    /* ---------- 二·四、clawd-icons 图标 ---------- */
    /* 图标包：TangfanOVO/clawd-icons（MIT），每个 SVG 已内联动作，可直接当桌宠播放 */
    const ICONS = (window.ClawdIconsData || []).map((x) => ({
        k: 'ic:' + x.name, n: x.label, g: 'icons', cat: x.category,
        f: 'icons/' + x.name + '.svg', d: x.desc,
    }));

    /* ---------- 二·七、灵动岛小蟹 ---------- */
    /* TangfanOVO/clawd-icons island/（MIT），六只像素蟹各 10 秒一圈，SVG 自带动画自动播 */
    const ISLAND = [
        { k: 'il:fish', n: '在钓鱼', f: 'island/fish.svg', d: '等浮漂、打瞌睡、拽空了挠头、重新抛竿，钓上小鱼看一眼又放回水里。' },
        { k: 'il:care', n: '惦记你身体', f: 'island/care.svg', d: '吹凉一杯热水，双手捧到你面前，等你接。' },
        { k: 'il:letter', n: '在给你写信', f: 'island/letter.svg', d: '写两行、抬头想、折好装信封、贴心封口，举起来给你看。' },
        { k: 'il:window', n: '在看外面', f: 'island/window.svg', d: '趴窗台听雨、伸钳子接雨，雨停了月亮出来，蹦起来。' },
        { k: 'il:travel', n: '出门走走', f: 'island/travel.svg', d: '背着登山包走路，跟飞过的鸟招手，东张西望，掏地图。' },
        { k: 'il:food', n: '在挑吃的', f: 'island/food.svg', d: '摇骰子、扔出去、落地吓一跳，冒出一碗面，搓手。' },
    ];

    /* ---------- 二·五、像素款 ---------- */
    const PXN = {
        'ai_idle': ['发呆', '呼吸带一点点晃，像素款的看家姿势。'],
        'ai_look': ['东张西望', '左瞧瞧右瞧瞧，眼睛还眨。'],
        'ai_read': ['看书', '捧着书一页一页翻，很入神。'],
        'ai_write': ['写东西', '趴在纸上写写画画。'],
        'ai_type': ['打字', '噼里啪啦一顿敲。'],
        'ai_search': ['翻资料', '翻箱倒柜在找什么。'],
        'ai_tool': ['干活', '工具抡起来，一脸认真。'],
        'ai_talk': ['说话', '钳子一张一合，跟你唠。'],
        'ai_tap': ['点两下', '伸钳子点了点，像在敲玻璃。'],
        'ai_wave': ['招手', '看到你了，钳子挥得飞快。'],
        'ai_walk': ['散步', '横着走两步——螃蟹的正经走法。'],
        'ai_happy': ['开心', '原地一蹦一蹦的。'],
        'ai_error': ['出错', '冒烟了，蔫在那儿。'],
        'ai_charge': ['充电', '插上电慢慢回血。'],
        'ai_land': ['落地', '从上面掉下来，稳稳站住。'],
        'ai_drag': ['被拎起来', '被人提着，腿在半空划。'],
        'ai_sleep': ['睡熟', '缩成一团，睡得很沉。'],
        'neo_happy': ['特别高兴', '新版小蟹，高兴得直晃。'],
        'neo_sad': ['委屈', '耷拉着钳子，谁都别理我。'],
        'neo_angry': ['生气', '气鼓鼓地横过来瞪你。'],
        'neo_shy': ['害羞', '钳子捂脸，不敢看你。'],
        'neo_shock': ['震惊', '原地弹起来，钳子全张开。'],
        'neo_confused': ['疑惑', '歪着头看你：啥意思？'],
        'neo_poke': ['被戳一下', '被戳得跳了一下。'],
        'neo_listen': ['竖钳听', '钳子贴在耳边，认真听你说。'],
        'neo_paint': ['画画', '举着画笔刷刷刷。'],
        'neo_spin': ['转圈', '滴溜溜转，转得自己发晕。'],
        'neo_surf': ['冲浪', '踩着浪头，稳得很。'],
        'neo_toast': ['举杯', '钳子举起来，敬你一个。'],
        'neo_type': ['疯狂打字', '手速起飞，屏幕都在抖。'],
        'neo_type_kb': ['敲键盘', '正经敲键盘，一下是一下。'],
        'neo_bash': ['敲终端', '黑窗口里跑命令，跑得飞起。'],
        'neo_bash_hack': ['黑客上身', '满屏代码哗哗滚，看起来很厉害。'],
        'neo_bash_npm': ['装依赖', '等 npm 装完的那几秒。'],
        'neo_bash_test': ['跑测试', '一条一条跑，心里默默祈祷。'],
        'neo_bash_err': ['脚本炸了', '跑到一半红了，抱头。'],
        'neo_done': ['交付完成', '活干完了，站起来伸个懒腰。'],
        'neo_drop': ['摔下来', '啪叽一下，坐在地上缓。'],
        'neo_fling': ['被甩飞', '划出一道弧线飞出去了。'],
        'neo_dock': ['靠边停', '贴到边上，探头看你。'],
        'neo_sleep_bubble': ['睡着冒泡', '睡着了，鼻子上的泡一鼓一鼓。'],
        'neo_sleep_cap': ['戴帽睡觉', '戴上小睡帽，呼呼大睡。'],
        'neo_jelly_full': ['果冻回血', '整个人Q弹Q弹地充能，满了才停。'],
    };
    const PX = (window.ClawdPixel ? Object.keys(window.ClawdPixel) : [])
        .filter((id) => PXN[id])
        .map((id) => {
            const a = window.ClawdPixel[id];
            return {
                k: 'px:' + id, n: PXN[id][0], g: 'px', px: id,
                d: PXN[id][1],
                f: a.f, fps: a.fps, loop: a.loop !== false,
                dur: a.f / (a.fps || 6),
            };
        });

    /* ---------- 二·六、日常斗图 ---------- */
    const EMN = {
        'chi-wo-yi-quan': ['吃我一拳', '抡圆了给你一下。'],
        'da-jiao': ['大叫', '啊——有事吗没事我喊一声。'],
        'gan-ga': ['尴尬', '钳子脚趾扣地。'],
        'hao': ['好', '行，都听你的。'],
        'jia-you': ['加油', '钳子挥起来给你打气。'],
        'lao-po': ['老婆', '见了喜欢的人，就是这么直白。'],
        'ni-xing-la': ['你醒啦', '凑过来瞅瞅你醒了没。'],
        'wu-yu': ['无语', '翻着钳子走开了。'],
        'yun': ['晕', '蚊香眼，原地转三圈。'],
    };
    const EMOTE = Object.keys(EMN).map((id) => ({
        k: 'em:' + id, n: EMN[id][0], g: 'em', f: 'emotes/' + id + '.gif', d: EMN[id][1],
    }));

    /* ---------- 二·六·二、外援三包（2026-12-25 补录：本机 pet/ 原先没有的动画） ---------- */
    /* ClawdMoji（afspies/ClawdMoji，MIT）：128×128 透明底 Slack 表情动图，24 只 */
    const MOJI_RAW = [
        ['base', '原版小克', '12×8 像素网格的原版 Clawdster，静态图，一切从这只开始。', 'clawd_emoji.png'],
        ['fire', '淡定着火', '身后是 Doom-fire 实时烧出来的火，它一脸平静：没事，都挺好。', 'clawd_fire.gif'],
        ['rain', '伦敦小克', '乌云压在头顶，斜雨和地面水花一起下，无缝循环。', 'clawd_rain.gif'],
        ['surf', '冲浪小克', '踩着红冲浪板冲下浪头，板尾还甩出水花。', 'clawd_surf.gif'],
        ['mariachi', '墨西哥小克', '大草帽一戴，两只沙锤摇起来，还带左右踏步。', 'clawd_mariachi.gif'],
        ['bugcatcher', '捉蝴蝶小克', '戴探险帽、挎小包，挥着网兜追一只总差一点的蝴蝶。', 'clawd_bugcatcher.gif'],
        ['robinhood', '罗宾汉小克', '拉满弓、放箭、再抽一支——射箭循环。', 'clawd_robinhood.gif'],
        ['dealwithit', '墨镜小克', '墨镜啪地落下，GTA 式 Deal with it 定格。', 'clawd_dealwithit.gif'],
        ['notclawd', '绝对不是小克', '眼镜、假鼻子、小胡子——这伪装绝对没人认得出来。', 'clawd_notclawd.gif'],
        ['downunder', '南半球小克', '倒挂着的南半球小克，头顶是闪烁的南十字星。', 'clawd_downunder.gif'],
        ['corkhat', '软木帽小克', '澳洲农夫软木帽，帽穗晃来晃去，苍蝇就是落不下来。', 'clawd_corkhat.gif'],
        ['barbie', '烧烤小克', '澳洲小烧烤，翻着香肠的 Barbie 现场。', 'clawd_barbie.gif'],
        ['moonlight', '月夜小克', '在大月牙下面的小山坡上打瞌睡。', 'clawd_moonlight.gif'],
        ['love', '爱心小克', '头顶冒出一颗心，举手把它送走，心飘远后爆开。', 'clawd_love.gif'],
        ['mad', '生气小克', '眼睛变成白热红缝，两道红光直接射出画面。', 'clawd_mad.gif'],
        ['clawd9000', '小克 9000', '红色大镜头、炭黑面罩——HAL 9000，抱歉我不能那么做。', 'clawd_9000.gif'],
        ['clown', '小丑小克', '彩虹爆炸头、波点领结、大红鼻子，一圈还捏两下。', 'clawd_clown.gif'],
        ['melting', '融化小克', '从腿开始化掉，最后摊成一滩：没事，一切都好。', 'clawd_melting.gif'],
        ['sushi', '寿司小克', '它不是来吃寿司的——它自己就是那贯握寿司，筷子来了。', 'clawd_sushi.gif'],
        ['detective', '侦探小克', '猎鹿帽一戴，放大镜一抬，一只眼眯起另一只变得老大。', 'clawd_detective.gif'],
        ['santa', '圣诞小克', '捧着圣诞礼物，盒盖弹开、金光闪闪，忍不住偷看。', 'clawd_santa.gif'],
        ['unclesam', '山姆大叔小克', '星条旗前，燕尾服领结、伸手指着你，高帽晚半拍才落下。', 'clawd_unclesam.gif'],
        ['birthday', '许愿小克', '对着大蛋糕深吸一口气吹灭所有蜡烛——蜡烛又自己亮回来。', 'clawd_birthday.gif'],
        ['cakeaboo', '蛋糕惊喜小克', '从多层大蛋糕里蹦出来，彩带彩屑炸开，再沉回去来第二轮。', 'clawd_cakeaboo.gif'],
    ];
    const MOJI = MOJI_RAW.map((x) => ({
        k: 'cm:' + x[0], n: x[1], g: 'moji', d: x[2], f: 'clawdmoji/' + x[3], ext: 1,
    }));

    /* Clawd Pets（abderrahimghazali/clawd-pet，MIT）：纯 CSS 动画 SVG，只收本机没有的 149 张
       （另有 15 张与本机旧图同名，没覆盖也没重收） */
    const CPET_CAT = { emotions: '情绪', activities: '日常活动', working: '干活', seasonal: '节日季节', 'http-status': 'HTTP 状态码' };
    const CPET_CATS = ['emotions', 'activities', 'working', 'seasonal', 'http-status'];
    const CPET_RAW = [
        ['angry', '生气', '气鼓鼓地眯起眼，头顶直冒热气。', 'emotions'],
        ['bored', '无聊', '眼神放空，慢吞吞地眨两下眼。', 'emotions'],
        ['celebrating', '庆祝', '举起双手蹦起来，彩纸炸开。', 'emotions'],
        ['confused', '困惑', '脑袋上冒出问号，左右张望。', 'emotions'],
        ['cool', '耍酷', '墨镜一戴，嘴角一扬。', 'emotions'],
        ['crying', '大哭', '眼泪像两条小河往下淌。', 'emotions'],
        ['embarrassed', '不好意思', '脸红成一片，不敢看你。', 'emotions'],
        ['facepalm', '捂脸', '啪地一巴掌拍在额头上。', 'emotions'],
        ['grumpy', '不爽', '抱着胳膊，脸拉得老长。', 'emotions'],
        ['hopeful', '期待', '眼睛亮晶晶地抬头望着你。', 'emotions'],
        ['jealous', '吃醋', '斜眼看过去，酸味都快溢出来了。', 'emotions'],
        ['laughing', '大笑', '笑得直不起腰，肩膀一抖一抖。', 'emotions'],
        ['love', '喜欢', '双眼变成爱心，整个人往上飘。', 'emotions'],
        ['mindblown', '大脑爆炸', '头顶窜起小蘑菇云，看呆了。', 'emotions'],
        ['praying', '祈祷', '双手合十，诚心诚意。', 'emotions'],
        ['scared', '害怕', '吓得直哆嗦，冷汗直冒。', 'emotions'],
        ['shrug', '摊手', '钳子一摊：我也不知道啊。', 'emotions'],
        ['sick', '生病', '脸色发青，额头冒冷汗。', 'emotions'],
        ['sad', '难过', '耷拉着脑袋，眼泪在打转。', 'emotions'],
        ['smile', '微笑', '眯着眼，安安静静地笑。', 'emotions'],
        ['evil', '坏笑', '坏主意已经在心里打转了。', 'emotions'],
        ['surprised', '吃惊', '整个人往后一仰，眼睛瞪圆。', 'emotions'],
        ['yawning', '打哈欠', '张大嘴，伸个长长的懒腰。', 'emotions'],
        ['hallucinating', '出现幻觉', '眼前飘着不存在的东西，看呆了。', 'emotions'],
        ['skeptical', '怀疑', '眯起一只眼：你确定？', 'emotions'],
        ['astronaut', '宇航员', '穿着宇航服在太空里慢慢飘。', 'activities'],
        ['battery-low', '电量不足', '只剩一格电，走路都打晃。', 'activities'],
        ['birthday', '生日', '头顶小蛋糕，蜡烛一闪一闪。', 'activities'],
        ['bowling', '打保龄球', '抡圆了把球扔出去——全中！', 'activities'],
        ['camping', '露营', '帐篷前烤着火，头顶星星在闪。', 'activities'],
        ['charging', '充电中', '插着电线，电量一格一格往上涨。', 'activities'],
        ['chef', '大厨', '颠锅翻菜，动作有模有样。', 'activities'],
        ['clapping', '鼓掌', '钳子拍得啪啪响。', 'activities'],
        ['climbing', '攀岩', '一点点往上爬，还不忘往下看。', 'activities'],
        ['coding', '写代码', '对着笔记本噼里啪啦敲。', 'activities'],
        ['coffee', '喝咖啡', '捧着杯子小口抿，还冒着热气。', 'activities'],
        ['crab-walking', '横着走', '螃蟹嘛，当然是横着走。', 'activities'],
        ['crafting', '做手工', '叮叮当当敲敲打打。', 'activities'],
        ['dancing', '跳舞', '左右摇摆，越跳越起劲。', 'activities'],
        ['detective', '侦探', '举着放大镜找线索。', 'activities'],
        ['disconnected', '断线', '信号掉了，愣在原地。', 'activities'],
        ['dj', '打碟', '戴着耳机搓碟，节奏很稳。', 'activities'],
        ['driving', '开车', '方向盘打得飞快。', 'activities'],
        ['drumming', '打鼓', '鼓槌上下翻飞。', 'activities'],
        ['eating', '吃东西', '捧着饭碗吃得正香。', 'activities'],
        ['fire', '着火', '火苗窜起来，它还在原地发愣。', 'activities'],
        ['fishing', '钓鱼', '甩竿、等漂，一无所获。', 'activities'],
        ['flexing', '秀肌肉', '钳子一弯：看我多壮。', 'activities'],
        ['flying', '飞起来', '张开钳子，原地起飞。', 'activities'],
        ['gaming', '打游戏', '手柄握得紧紧的，身体跟着晃。', 'activities'],
        ['gardening', '做园艺', '拿着小铲子松土浇水。', 'activities'],
        ['gift', '礼物', '捧出一个盒子：给你。', 'activities'],
        ['going-away', '要走了', '背着包回头挥挥手。', 'activities'],
        ['ice-cream', '吃冰淇淋', '舔得正开心。', 'activities'],
        ['idea', '灵光一闪', '头顶灯泡亮起来。', 'activities'],
        ['king', '国王', '王冠一戴，披风一甩。', 'activities'],
        ['lifting', '举重', '憋红了脸，一下一下往上举。', 'activities'],
        ['loading', '加载中', '转着圈等进度。', 'activities'],
        ['magic', '变魔术', '魔术棒一挥，变出点什么。', 'activities'],
        ['mail', '寄信', '抱着信封一路小跑。', 'activities'],
        ['meditating', '冥想', '盘腿闭眼，慢慢浮起来。', 'activities'],
        ['money', '数钱', '票子甩得哗哗响。', 'activities'],
        ['music', '听音乐', '跟着拍子摇头晃脑。', 'activities'],
        ['ninja', '忍者', '围巾一甩，一个闪身。', 'activities'],
        ['painting', '画画', '拿着画笔涂抹。', 'activities'],
        ['peeking', '偷看', '从边上探出半个脑袋。', 'activities'],
        ['photography', '拍照', '举起相机，咔嚓一声。', 'activities'],
        ['pirate', '海盗', '独眼罩一戴，跳上船。', 'activities'],
        ['podcast', '录播客', '对着话筒讲得投入。', 'activities'],
        ['rainbow', '彩虹', '头顶架起一道彩虹。', 'activities'],
        ['reading', '看书', '捧着书一页页翻。', 'activities'],
        ['rocket', '火箭', '坐上火箭，嗖地往上升。', 'activities'],
        ['running', '跑步', '迈开腿一路狂奔。', 'activities'],
        ['security', '保安', '举着盾牌四处巡逻。', 'activities'],
        ['shipping', '发货', '把包裹推出去，船开走了。', 'activities'],
        ['singing', '唱歌', '张嘴就唱，调还挺高。', 'activities'],
        ['skateboard', '滑板', '踩着板左晃右晃。', 'activities'],
        ['snow', '下雪', '雪花落下来，缩着脖子。', 'activities'],
        ['star', '星星', '头顶一颗星闪啊闪。', 'activities'],
        ['studying', '学习', '埋头记笔记。', 'activities'],
        ['superhero', '超级英雄', '披风一扬，摆出起飞姿势。', 'activities'],
        ['surfing', '冲浪', '踩着板立上浪头。', 'activities'],
        ['swimming', '游泳', '在水里划拉，浮浮沉沉。', 'activities'],
        ['telescope', '望远镜', '眯起眼看星星。', 'activities'],
        ['time-travel', '时间旅行', '一阵漩涡卷过去。', 'activities'],
        ['trophy', '奖杯', '高高举起奖杯。', 'activities'],
        ['umbrella', '打伞', '撑开伞，雨点噼啪落。', 'activities'],
        ['waving', '招手', '钳子举起来挥呀挥。', 'activities'],
        ['yoga', '瑜伽', '稳稳地摆出单腿功夫。', 'activities'],
        ['success', '成功', '打个勾，亮出闪光。', 'activities'],
        ['warning', '警告', '警报灯一闪一闪。', 'activities'],
        ['searching', '搜索', '举着放大镜四处找。', 'activities'],
        ['empty', '空空如也', '什么都没有，摊在原地。', 'activities'],
        ['downloading', '下载中', '进度一点点往下填满。', 'activities'],
        ['uploading', '上传中', '进度一点点往上涨。', 'activities'],
        ['locked', '已锁定', '挂着小锁，进不去。', 'activities'],
        ['construction', '施工中', '路障一摆，正在修补。', 'activities'],
        ['working-beacon', '旋转警灯', '头顶警灯转起来，有情况。', 'working'],
        ['working-conducting', '指挥', '举起手打拍子，全场跟着节奏。', 'working'],
        ['working-confused', '工位迷茫', '敲两下停一下：这代码写了啥？', 'working'],
        ['working-deploying', '上线部署', '按下按钮，看着它飞出去。', 'working'],
        ['working-meeting', '开会', '正襟危坐，时不时点点头。', 'working'],
        ['working-merging', '合并代码', '两股线拧成一股，冲突要解决。', 'working'],
        ['working-oncall', '值班', '守着电话，随时待命。', 'working'],
        ['working-overheated', '过热', '温度爆表，头顶直冒热气。', 'working'],
        ['working-pairing', '结对编程', '一个敲一个看。', 'working'],
        ['working-pushing', '推送代码', '用力把代码推上去。', 'working'],
        ['working-reviewing', '代码评审', '一字一句地看，时不时点头。', 'working'],
        ['working-testing', '跑测试', '一条条跑，等结果别红。', 'working'],
        ['working-context-full', '上下文爆满', '脑袋里塞满了，快装不下。', 'working'],
        ['working-tool-calling', '调用工具', '举起工具一层层调。', 'working'],
        ['working-rubber-duck', '小黄鸭', '对着鸭子讲思路，讲着讲着就通了。', 'working'],
        ['working-firefighting', '救火', '拎着灭火器到处灭火。', 'working'],
        ['working-rollback', '回滚', '一键倒回去，瞬间回到上一版。', 'working'],
        ['working-planning', '做计划', '铺开图纸，分步骤。', 'working'],
        ['working-streaming', '流式输出', '字一个一个往外蹦。', 'working'],
        ['working-awaiting-approval', '等批准', '举着手等你说行。', 'working'],
        ['working-subagents', '分派子任务', '身后跑出一群小家伙。', 'working'],
        ['valentine', '情人节', '漫天爱心，捧到你面前。', 'seasonal'],
        ['halloween', '万圣节', '南瓜灯一亮，披上鬼披风。', 'seasonal'],
        ['christmas', '圣诞', '戴上圣诞帽，身边落雪。', 'seasonal'],
        ['new-year', '新年', '烟花砰砰，给你拜年。', 'seasonal'],
        ['spring', '春天', '花瓣飘落，探头看新芽。', 'seasonal'],
        ['summer', '夏天', '戴着墨镜，捧着冰饮。', 'seasonal'],
        ['autumn', '秋天', '落叶打着旋往下掉。', 'seasonal'],
        ['winter', '冬天', '雪人戴着围巾，缩在雪里。', 'seasonal'],
        ['thanksgiving', '感恩节', '南瓜火鸡，举杯感谢。', 'seasonal'],
        ['200', 'HTTP 200 正常', '一切正常，开开心心。', 'http-status'],
        ['201', 'HTTP 201 已创建', '新建成功，举起新东西。', 'http-status'],
        ['204', 'HTTP 204 无内容', '没内容，人直接隐身。', 'http-status'],
        ['301', 'HTTP 301 永久重定向', '箭头一指：请去别处。', 'http-status'],
        ['302', 'HTTP 302 临时重定向', '先绕个道。', 'http-status'],
        ['304', 'HTTP 304 未修改', '没变过，还用缓存。', 'http-status'],
        ['400', 'HTTP 400 错误请求', '请求看不懂，歪头。', 'http-status'],
        ['401', 'HTTP 401 未授权', '没凭证，被拦住。', 'http-status'],
        ['402', 'HTTP 402 需要付费', '要钱，亮出发票。', 'http-status'],
        ['403', 'HTTP 403 禁止访问', '不许进，举出禁止牌。', 'http-status'],
        ['404', 'HTTP 404 找不到', '页面不见了，举着放大镜找。', 'http-status'],
        ['408', 'HTTP 408 请求超时', '等太久，打瞌睡了。', 'http-status'],
        ['409', 'HTTP 409 冲突', '撞到一起，各不相让。', 'http-status'],
        ['410', 'HTTP 410 已消失', '东西彻底没了。', 'http-status'],
        ['418', 'HTTP 418 我是茶壶', '我是只茶壶，壶嘴冒蒸汽。', 'http-status'],
        ['422', 'HTTP 422 无法处理', '内容有问题，一头乱麻。', 'http-status'],
        ['429', 'HTTP 429 请求太多', '太快了，先喘口气。', 'http-status'],
        ['451', 'HTTP 451 因法律不可用', '被下架，抱着封条。', 'http-status'],
        ['500', 'HTTP 500 服务器错误', '炸了，冒烟。', 'http-status'],
        ['502', 'HTTP 502 网关错误', '中间那头没接上。', 'http-status'],
        ['503', 'HTTP 503 服务不可用', '暂停服务，挂个牌子。', 'http-status'],
        ['504', 'HTTP 504 网关超时', '那头等不到回应。', 'http-status'],
    ];
    const CPET = CPET_RAW.map((x) => ({
        k: 'cp:' + x[0], n: x[1], g: 'cpet', cat: CPET_CAT[x[3]] || x[3], d: x[2],
        f: 'clawdpet/clawd-' + x[0] + '.svg', ext: 1,
    }));

    /* Clawd 400（khiqwq/clawd-400，CC BY 4.0，署名「Clawd 400 by 风花叶」）：400 张 40×40 像素动图
       数据在 js/modules/clawd400_data.js：[编号, 中文名, 英文名, 主题id, 帧数, 总时长ms, 文件名] */
    const C400_THEME = { dev: '编程', emotions: '情绪', sports: '运动', life: '日常', costumes: '角色扮演', seasons: '节日季节', video: '视频重现', summer: '夏日篇' };
    const C400_THEMES = ['dev', 'emotions', 'sports', 'life', 'costumes', 'seasons', 'video', 'summer'];
    const C400 = (window.Clawd400Data || []).map((x) => ({
        k: 'c4:' + x[0], n: x[1], g: 'c400', cat: C400_THEME[x[3]] || x[3], f: 'clawd400/' + x[6], ext: 1,
        d: x[2] + ' · ' + x[4] + ' 帧 / ' + (x[5] >= 1000 ? (x[5] / 1000).toFixed(1) + ' 秒' : x[5] + ' 毫秒'),
    }));
    /* 外援三包：默认不参与随机（和图标包一个待遇），想用去「要播哪些」或状态里点名 */
    const EXT = MOJI.concat(CPET, C400);

    /* ---------- 三、职业 ---------- */
    const JOBD = {
        'chef-egg': '一边翻锅，一边把蛋颠起来。',
        'chef-knife': '菜刀举过头顶，剁得又稳又狠。',
        'chef-wok': '灶火直冲上来，锅铲翻飞。',
        'witch-brew': '守着坩埚搅药，白猫蹲在旁边看。',
        'post-letter': '把信举高，等你签收。',
        'post-run': '一路小跑，邮包在身后晃。',
        'post-mailbox': '踮起脚，把信塞进邮筒。',
        'post-doorbell': '按完门铃往后退半步，等你开门。',
        'post-squat': '蹲下来翻邮包，找下一封。',
        'painter-peek': '举着画笔，眯起一只眼看比例。',
        'gardener-water': '提着水壶，一勺一勺浇。',
        'keeper-lantern': '站在灯塔上举灯，海上有条小船。',
        'foreman-plan': '展开图纸，指指点点。',
        'astro-scope': '架着望远镜，星星会闪。',
        'lib-books': '托着一摞书，晃但不倒。',
        'ferry-pole': '竹篙一点，船就过去了。',
        'det-lens': '举着放大镜蹲下去，看脚印。',
        'magic-wand': '帽子一掀，兔子探出头。',
        'fisher-catch': '竿子一甩，等鱼上钩。',
        'fire-hose': '抱着水枪，水柱左右扫。',
        'astro-float': '没有重力，慢慢翻着飘。',
        'baker-peel': '拿长柄铲，把面包送进炉子。',
        'busk-uke': '抱着琴边弹边唱，脚打着拍子。',
        'writer-quill': '羽毛笔在纸上改改划划。',
        'catsit-teaser': '拿逗猫棒晃，猫在下面扑。',
        'cowboy-lasso': '绳子在头顶转圈，越转越快。',
        'racer-kart': '油门踩到底，人往后仰。',
        'ballet-arabesque': '优雅地单脚站——然后晃了一下。',
        'sci-boom': '试管一冒烟，人就飞出去了。',
        'surf-ride': '踩着板，冲上浪头。',
        'dive-float': '在水里浮着，鱼围着转。',
        'doc-listen': '举着听诊器，认真听。',
        'coffee-pour': '奶泡倒下去，画出一颗心。',
        'florist-wrap': '一张纸、一根绳，花就包好了。',
        'photo-hood': '整个人钻进黑布里对焦。',
        'pirate-swing': '抓着绳子荡过去，刀咬在嘴里。',
        'winter-scarf': '戴上围巾，雪落下来。',
    };
    const JOBS = (window.ClawdPool ? window.ClawdPool.POOL : []).map((o) => ({
        k: 'job:' + o.id, n: o.name, g: 'job', job: o.job, o,
        d: JOBD[o.id] || (o.job + '干活的样子。'),
    }));

    const ALL = MOOD.concat(ICONS, ISLAND, JOBS, MINI, PX, EMOTE, MOJI, CPET, C400);
    const BYKEY = {};
    ALL.forEach((it) => { BYKEY[it.k] = it; });

    /* ---------- 四、状态 ---------- */
    const STATES = [
        { k: 'idle', n: '发呆', d: '没在干什么，就站在那儿' },
        { k: 'typing', n: '我在打字', d: '输入框里有字，还没发出去' },
        { k: 'thinking', n: '等他开口', d: '发出去了，他还没开始说' },
        { k: 'replying', n: '正在回复', d: '字一句一句往外冒的时候' },
        { k: 'done', n: '说完了', d: '刚收尾那三秒' },
        { k: 'error', n: '出岔子', d: '报错、断线、跑挂了' },
        { k: 'night', n: '深夜', d: '凌晨到天亮，没人管的时候' },
        { k: 'away', n: '久没动', d: '放着不管五分钟以上' },
        { k: 'poke', n: '被戳一下', d: '你点他' },
        { k: 'drag', n: '被拎起来', d: '拖着他满屏跑' },
    ];

    /* ---------- 五、配置 ---------- */
    const SNOW_DEF = { amount: 1, speed: 1, wind: 1, thick: 30, ballMax: 20 };
    const SNOW_RNG = { amount: [0.4, 2.4], speed: [0.4, 2.2], wind: [0, 2], thick: [10, 50], ballMax: [16, 30] };
    const SNOW_CTLS = [
        { k: 'amount', label: '落雪量', min: 0.4, max: 2.4, step: 0.1, fmt: (v) => v.toFixed(1) + '×' },
        { k: 'speed', label: '落雪速度', min: 0.4, max: 2.2, step: 0.1, fmt: (v) => v.toFixed(1) + '×' },
        { k: 'wind', label: '风力', min: 0, max: 2, step: 0.1, fmt: (v) => v.toFixed(1) + '×' },
        { k: 'thick', label: '积雪厚度', min: 10, max: 50, step: 1, fmt: (v) => Math.round(v) + 'px' },
        { k: 'ballMax', label: '雪球大小', min: 16, max: 30, step: 1, fmt: (v) => Math.round(v) + 'px' },
    ];
    const DEFAULTS = {
        on: true, scope: 'chat', crab: false, crabOff: {}, snow: false, snowOpt: SNOW_DEF, cv: 2,
        state: {
            idle: 'idle', typing: 'typing', thinking: 'thinking', replying: 'typing',
            done: 'happy', error: 'error', night: 'doze', away: 'doze',
            poke: '', drag: 'reactDrag',
        },
    };
    let C = null;
    function cfg() {
        if (C) return C;
        let v = null;
        try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { v = null; }
        C = Object.assign({}, DEFAULTS, v || {});
        if (!C.off || typeof C.off !== 'object') C.off = {};
        // 图标包默认不参与随机，想用再到「要播哪些」里勾上
        if (C.iv !== 1) {
            ICONS.forEach((it) => { if (!(it.k in C.off)) C.off[it.k] = 1; });
            C.iv = 1;
        }
        // 外援三包（ClawdMoji / Clawd Pets / Clawd 400）也是一样：默认不进随机，图鉴里照常看
        if (C.xv !== 1) {
            EXT.forEach((it) => { if (!(it.k in C.off)) C.off[it.k] = 1; });
            C.xv = 1;
        }
        if (!C.state || typeof C.state !== 'object') C.state = Object.assign({}, DEFAULTS.state);
        else C.state = Object.assign({}, DEFAULTS.state, C.state);
        if (C.scope !== 'all') C.scope = 'chat';
        C.on = C.on !== false;
        C.crab = C.crab !== false;
        C.crabOff = Object.assign({}, (C.crabOff && typeof C.crabOff === 'object' && !Array.isArray(C.crabOff)) ? C.crabOff : {});
        // 圣诞雪景与输入框上方的小螃蟹互斥：只留一个
        C.snow = C.snow === true;
        const rawSO = (C.snowOpt && typeof C.snowOpt === 'object' && !Array.isArray(C.snowOpt)) ? C.snowOpt : {};
        C.snowOpt = {};
        Object.keys(SNOW_DEF).forEach((k) => {
            let v = Number(rawSO[k]);
            if (!Number.isFinite(v)) v = SNOW_DEF[k];
            const rg = SNOW_RNG[k];
            v = Math.min(rg[1], Math.max(rg[0], v));
            if (k === 'thick' || k === 'ballMax') v = Math.round(v);
            C.snowOpt[k] = v;
        });
        // v2：桌宠（输入框上方的小螃蟹）默认关；老配置里默认带出来的开启状态一次性关掉，
        // 之后用户手动打开会写 cv:2 + crab:true，就不再被强制关（按原始存档里的 cv 判断）
        const rawCv = (v && typeof v === 'object') ? v.cv : undefined;
        if (rawCv !== 2) { C.crab = false; C.cv = 2; }
        if (C.snow) C.crab = false;
        return C;
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg())); } catch (e) { } }
    const isOn = (k) => !cfg().off[k];
    const enabled = () => ALL.filter((it) => isOn(it.k));

    const RAND = {};
    function rollFor(state) {
        const pool = enabled();
        RAND[state] = pool.length ? pool[Math.floor(Math.random() * pool.length)].k : 'idle';
    }
    function pickFor(state) {
        const c = cfg();
        if (!STATES.some((s) => s.k === state)) {
            return (BYKEY[state] && isOn(state)) ? state : 'idle';
        }
        const hit = c.state[state];
        if (hit && BYKEY[hit]) return hit;
        if (RAND[state] && isOn(RAND[state])) return RAND[state];
        const pool = enabled();
        return pool.length ? pool[Math.floor(Math.random() * pool.length)].k : 'idle';
    }
    function nameOf(k) {
        if (!k) return '随机';
        const it = BYKEY[k];
        return it ? it.n : k;
    }

    /* ---------- 渲染工具 ---------- */
    const ONCE_MS = {
        'clawd-react-double-jump.svg': 3500,
        'clawd-react-annoyed.svg': 6000,
        'clawd-react-left.svg': 2500,
        'clawd-react-right.svg': 2500,
        'clawd-react-double.svg': 3500,
        'clawd-idle-yawn.svg': 3800,
        'clawd-idle-collapse.svg': 1000,
        'clawd-collapse-sleep.svg': 1000,
        'clawd-wake.svg': 1500,
        'clawd-mini-enter.svg': 3200,
        'clawd-mini-enter-sleep.svg': 3200,
        'clawd-about-hero.svg': 4400,
        'clawd-outlaw-bender.svg': 15000,
    };
    function imgTag(file) {
        return '<img data-pet="' + file + '" src="pet/' + file + '" alt="" loading="lazy" decoding="async">';
    }
    function pxSprite(item, s) {
        const w = s, n = item.f || 1;
        return '<span class="pxsprite' + (item.loop ? '' : ' once')
            + '" style="width:' + w + 'px;height:' + w + 'px;'
            + 'background-image:url(pet/operit/' + item.px + '.png);'
            + 'background-size:' + (n * w) + 'px ' + w + 'px;'
            + '--pxe:' + (-(n - 1) * w) + 'px;'
            + 'animation-duration:' + item.dur.toFixed(2) + 's;'
            + 'animation-timing-function:steps(' + n + ',end)"></span>';
    }
    function pxReplay(el, item) {
        if (item.loop || !el) return;
        const ms = item.dur * 1000 + 1300;
        const replayTimer = setInterval(() => {
            // 谁开的循环谁负责关：小人被从页面上拿走后，把它的重播闹钟一起关掉
            if (!el.isConnected) { clearInterval(replayTimer); return; }
            const r = el.getClientRects();
            if (!r.length) return;
            el.style.animation = 'none';
            void el.offsetWidth;
            el.style.animation = '';
        }, ms);
    }
    function replay(img, file) {
        const ms = ONCE_MS[file];
        if (!ms || !img) return;
        let n = 0;
        const beat = () => {
            if (!img.isConnected) return;
            const rs = img.getClientRects();
            if (rs.length) {
                const r = rs[0];
                const near = r.bottom > -260 && r.top < (window.innerHeight || 800) + 260;
                if (near) {
                    n++;
                    const url = 'pet/' + file + '?r=' + n;
                    const pre = new Image();
                    const put = () => { if (img.isConnected) img.src = url; };
                    pre.onload = put;
                    pre.onerror = put;
                    pre.src = url;
                }
            }
            setTimeout(beat, ms + 700);
        };
        setTimeout(beat, ms + 700);
    }
    function wireImgs(root) {
        if (!root) return;
        root.querySelectorAll('img[data-pet]').forEach((im) => replay(im, im.dataset.pet));
    }
    function mount(el, item) {
        if (!el || el.dataset.done) return;
        el.dataset.done = '1';
        if (item.px && window.ClawdPixel && window.ClawdPixel[item.px]) {
            el.innerHTML = pxSprite(item, 78);
            pxReplay(el.firstChild, item);
        } else if (item.o && window.ClawdPool) {
            el.innerHTML = window.ClawdPool.svg(item.o, { anim: true });
        } else {
            el.innerHTML = imgTag(item.f);
        }
        wireImgs(el);
    }

    /* ---------- 面板管理 ---------- */
    let pageEl = null;
    function panel(id) { return pageEl ? pageEl.querySelector('#' + id) : null; }
    function showPanel(id) {
        ['apx-list-panel', 'apx-one-panel', 'apx-cfg-panel', 'apx-pick-panel'].forEach((p) => {
            const el = panel(p);
            if (el) el.classList.toggle('on', p === id);
        });
        const headTitle = panel('apx-head-title');
        const headBack = panel('apx-head-back');
        const headGear = panel('apx-head-gear');
        const titles = {
            'apx-list-panel': '桌宠',
            'apx-one-panel': '这一只',
            'apx-cfg-panel': '桌宠设置',
            'apx-pick-panel': '挑一只',
        };
        if (headTitle) headTitle.textContent = titles[id] || '桌宠';
        // 返回按钮常显：列表页时点它 = 关闭整个页回聊天
        if (headBack) headBack.style.visibility = 'visible';
        if (headGear) headGear.style.visibility = id === 'apx-list-panel' ? 'visible' : 'hidden';
    }
    function backOf(id) {
        return {
            'apx-one-panel': 'apx-list-panel',
            'apx-cfg-panel': 'apx-list-panel',
            'apx-pick-panel': pickFrom === 'cfg' ? 'apx-cfg-panel' : 'apx-list-panel',
        }[id] || 'apx-list-panel';
    }

    /* ---------- 图鉴列表 ---------- */
    const GROUPS = [
        ['base', '基础'], ['life', '小日子'], ['work', '干活'],
        ['poke', '被戳一下'], ['sleep', '睡和瘫'],
    ];
    let tab = 'mood';
    let pickFrom = 'cfg';
    let crabOpen = false;
    let snowOpen = false;

    function card(item) {
        return '<button class="px-card" data-k="' + item.k + '">'
            + '<span class="px-stage" data-k="' + item.k + '"></span>'
            + '<span class="px-name">' + item.n + '</span>'
            + '<span class="px-mean">' + (item.d || '') + '</span>'
            + '</button>';
    }
    function grid(list) {
        return '<div class="px-grid">' + list.map(card).join('') + '</div>';
    }
    function renderList() {
        const b = panel('apxList');
        if (!b) return;
        let h = '';
        if (tab === 'mood') {
            for (const [g, name] of GROUPS) {
                const list = MOOD.filter((x) => x.g === g);
                if (!list.length) continue;
                h += '<div class="hsect">' + name + '</div>' + grid(list);
            }
        } else if (tab === 'job') {
            h = '<div class="hsect">三十七只职业，每只四帧</div>' + grid(JOBS);
        } else if (tab === 'icons') {
            h += '<div class="hsect">灵动岛 · 六只小蟹</div>' + grid(ISLAND);
            const seen = [];
            ICONS.forEach((it) => { if (seen.indexOf(it.cat) < 0) seen.push(it.cat); });
            seen.forEach((cat) => {
                const list = ICONS.filter((x) => x.cat === cat);
                h += '<div class="hsect">' + cat + '</div>' + grid(list);
            });
        } else if (tab === 'px') {
            h = '<div class="hsect">operit-clawd 的像素小蟹，逐帧播</div>' + grid(PX);
        } else if (tab === 'em') {
            h = '<div class="hsect">萌萌 Clawd 的日常，拿去斗图</div>' + grid(EMOTE)
                + '<div class="hsect">ClawdMoji · Slack 表情（' + MOJI.length + '）</div>' + grid(MOJI);
        } else if (tab === 'cpet') {
            CPET_CATS.forEach((cg) => {
                const list = CPET.filter((x) => x.cat === CPET_CAT[cg]);
                if (!list.length) return;
                h += '<div class="hsect">Clawd Pets · ' + CPET_CAT[cg] + '（' + list.length + '）</div>' + grid(list);
            });
        } else if (tab === 'c400') {
            C400_THEMES.forEach((th) => {
                const list = C400.filter((x) => x.cat === C400_THEME[th]);
                if (!list.length) return;
                h += '<div class="hsect">Clawd 400 · ' + C400_THEME[th] + '（' + list.length + '）</div>' + grid(list);
            });
        } else {
            h = '<div class="hsect">跟着大蟹混的那只</div>' + grid(MINI);
        }
        b.innerHTML = h;
        fillVisible();
    }
    function fillVisible() {
        const wrap = panel('apxListScroll');
        if (!wrap) return;
        const wr = wrap.getBoundingClientRect();
        const list = wrap.querySelectorAll('.px-stage:not([data-done])');
        for (let i = 0; i < list.length; i++) {
            const el = list[i];
            const r = el.getBoundingClientRect();
            if (r.bottom > wr.top - 260 && r.top < wr.bottom + 260) mount(el, BYKEY[el.dataset.k]);
        }
    }
    function renderMainPage() {
        const b = panel('apxListPanel');
        if (!b) return;
        const mine = tab === 'mood' ? MOOD.length : tab === 'job' ? JOBS.length
            : tab === 'px' ? PX.length : tab === 'em' ? (EMOTE.length + MOJI.length)
            : tab === 'cpet' ? CPET.length : tab === 'c400' ? C400.length : MINI.length;
        let h = '<div class="sh-head"><h1>小克</h1>'
            + '<div class="sub">' + ALL.length + ' 个样子 · 点开看它什么意思</div></div>'
            + '<div class="px-tabs">'
            + '<button data-t="mood" class="' + (tab === 'mood' ? 'on' : '') + '">表情<span class="cnt">' + MOOD.length + '</span></button>'
            + '<button data-t="icons" class="' + (tab === 'icons' ? 'on' : '') + '">图标<span class="cnt">' + (ICONS.length + ISLAND.length) + '</span></button>'
            + '<button data-t="px" class="' + (tab === 'px' ? 'on' : '') + '">像素款<span class="cnt">' + PX.length + '</span></button>'
            + '<button data-t="job" class="' + (tab === 'job' ? 'on' : '') + '">职业<span class="cnt">' + JOBS.length + '</span></button>'
            + '<button data-t="em" class="' + (tab === 'em' ? 'on' : '') + '">斗图<span class="cnt">' + (EMOTE.length + MOJI.length) + '</span></button>'
            + '<button data-t="mini" class="' + (tab === 'mini' ? 'on' : '') + '">小跟班<span class="cnt">' + MINI.length + '</span></button>'
            + '<button data-t="c400" class="' + (tab === 'c400' ? 'on' : '') + '">像素动图<span class="cnt">' + C400.length + '</span></button>'
            + '<button data-t="cpet" class="' + (tab === 'cpet' ? 'on' : '') + '">Clawd Pets<span class="cnt">' + CPET.length + '</span></button>'
            + '</div><div id="apxList"></div>'
            + '<div class="px-tip">像素款来自 operit-clawd（AGPL-3.0），斗图那 9 张来自萌萌 Clawd 的日常；'
            + '图标来自 TangfanOVO/clawd-icons（MIT，唐幡）；'
            + '像素动图 400 张来自 khiqwq/clawd-400（CC BY 4.0，Clawd 400 by 风花叶）；'
            + 'ClawdMoji 表情来自 afspies/ClawdMoji（MIT）；'
            + 'Clawd Pets 的 149 张 SVG 来自 abderrahimghazali/clawd-pet（MIT）。'
            + '这三包外援默认不参与随机，去「要播哪些」勾上才会轮到。'
            + 'Clawd 是 Claude Code 的吉祥物，归 Anthropic，这些都是非官方同人，请勿商用。'
            + '右上角能挑：让他只在聊天页出现，还是每个页面都跟着；也能给每个状态指定一只。</div>';
        b.innerHTML = h;
        b.querySelectorAll('.px-tabs button').forEach((btn) => {
            btn.addEventListener('click', () => { tab = btn.dataset.t; renderMainPage(); });
        });
        renderList();
    }

    /* ---------- 点开一只 ---------- */
    function openOne(k) {
        const it = BYKEY[k];
        if (!it) return;
        const body = panel('apxOneBody');
        if (!body) return;
        let stage;
        if (it.px && window.ClawdPixel && window.ClawdPixel[it.px]) stage = pxSprite(it, 168);
        else if (it.o && window.ClawdPool) stage = window.ClawdPool.svg(it.o, { anim: true });
        else stage = imgTag(it.f);
        body.innerHTML = '<div class="px-one">'
            + '<div class="big">' + stage + '</div>'
            + '<div class="nm">' + it.n + '</div>'
            + '<div class="jb">' + (it.job ? it.job : it.g === 'mini' ? '小跟班'
                : it.g === 'px' ? '像素款' : it.g === 'em' ? '日常斗图'
                : it.g === 'moji' ? 'ClawdMoji · Slack 表情'
                : it.g === 'cpet' ? ('Clawd Pets · ' + (it.cat || ''))
                : it.g === 'c400' ? ('Clawd 400 · 像素动图 · ' + (it.cat || ''))
                : it.g === 'island' ? '灵动岛'
                : it.g === 'icons' ? ('图标 · ' + (it.cat || '')) : '表情') + '</div>'
            + '<div class="ds">' + (it.d || '') + '</div></div>';
        wireImgs(body);
        if (it.px) pxReplay(body.querySelector('.pxsprite'), it);
        showPanel('apx-one-panel');
    }

    /* ---------- 设置 ---------- */
    function renderCfg() {
        const b = panel('apxCfgBody');
        if (!b) return;
        const c = cfg();
        const on = enabled().length;
        const crabActs = (window.CrabRunwayA && Array.isArray(window.CrabRunwayA.actions)) ? window.CrabRunwayA.actions : [];
        const crabOn = crabActs.filter((a) => !c.crabOff[a.id]).length;
        let crabPanel = '';
        if (crabOpen && crabActs.length) {
            const cats = [['daily', '日常'], ['mood', '心情'], ['scene', '风景']];
            let grid = '';
            cats.forEach(([cat, catName]) => {
                const list = crabActs.filter((a) => a.cat === cat);
                if (!list.length) return;
                grid += '<div class="apx-crab-cat">' + catName + '</div>';
                list.forEach((a) => {
                    const checked = !c.crabOff[a.id];
                    grid += '<button type="button" class="apx-crab-item ' + (checked ? 'on' : '') + '" data-crab-act="' + a.id + '">'
                        + '<span class="apx-crab-thumb"><img loading="lazy" src="' + a.asset + '" alt=""></span>'
                        + '<span class="apx-crab-name">' + a.label + '</span>'
                        + '<span class="apx-crab-box">✓</span></button>';
                });
            });
            crabPanel = '<div class="apx-crab-panel" id="apxCrabPanel">'
                + '<button class="grow static" id="apxCrabOnRow">小螃蟹显示在输入框上'
                + '<span class="px-sw ' + (c.crab ? 'on' : '') + '"></span></button>'
                + '<div class="apx-crab-tools"><span>勾上的动作会轮到 · 已选 ' + crabOn + ' / ' + crabActs.length + '</span>'
                + '<span class="apx-crab-tools-btns"><button type="button" id="apxCrabAll">全选</button>'
                + '<button type="button" id="apxCrabDefault">只留默认</button></span></div>'
                + '<div class="apx-crab-grid">' + grid + '</div>'
                + '</div>';
        }
        let snowPanel = '';
        if (snowOpen) {
            snowPanel = '<div class="apx-crab-panel apx-snow-panel" id="apxSnowPanel">'
                + '<button class="grow static" id="apxSnowOnRow">圣诞雪景显示在输入框上'
                + '<span class="px-sw ' + (c.snow ? 'on' : '') + '"></span></button>'
                + SNOW_CTLS.map((it) => {
                    const v = c.snowOpt[it.k];
                    const pct = ((v - it.min) / (it.max - it.min) * 100).toFixed(1);
                    return '<div class="apx-snow-ctl">'
                        + '<div class="apx-snow-head"><span>' + it.label + '</span>'
                        + '<span class="apx-snow-val" data-snow-val="' + it.k + '">' + it.fmt(v) + '</span></div>'
                        + '<input type="range" class="apx-snow-range lgr-skip" data-snow-key="' + it.k + '" min="' + it.min
                        + '" max="' + it.max + '" step="' + it.step + '" value="' + v + '" style="--pct:' + pct + '%">'
                        + '</div>';
                }).join('')
                + '<div class="apx-snow-foot"><button type="button" id="apxSnowReset">恢复默认</button></div>'
                + '</div>';
        }
        let h = '<div class="group-label">桌宠</div><div class="group">'
            + '<button class="grow" id="apxOnRow">小克在页面上'
            + '<span class="px-sw ' + (c.on ? 'on' : '') + '"></span></button>'
            + '<div class="grow static">出现范围<span class="px-seg">'
            + '<button data-scope="chat" class="' + (c.scope === 'chat' ? 'on' : '') + '">只在聊天页</button>'
            + '<button data-scope="all" class="' + (c.scope === 'all' ? 'on' : '') + '">每个页面</button>'
            + '</span></div>'
            + (window.AMaple ? '<button class="grow" id="apxMapleRow">枫枝螃蟹在顶上'
                + '<span class="px-sw ' + (window.AMaple.isOn() ? 'on' : '') + '"></span></button>' : '')
            + '<button class="grow apx-snow-row' + (snowOpen ? ' open' : '') + '" id="apxSnowRow"><span>圣诞雪景</span>'
            + '<span class="px-row-val" id="apxSnowSummary">' + (c.snow ? c.snowOpt.speed.toFixed(1) + '× · 厚 ' + Math.round(c.snowOpt.thick) + 'px' : '已关闭') + '</span>'
            + '<span class="px-row-ic">›</span></button>'
            + (snowOpen ? snowPanel : '')
            + '<button class="grow apx-crab-head' + (crabOpen ? ' open' : '') + '" id="apxCrabRow">'
            + '<span class="apx-crab-title">输入框上方的小螃蟹</span>'
            + '<span class="px-row-val">' + (c.crab ? (crabActs.length ? '已选 ' + crabOn + '/' + crabActs.length : '已开') : '已关闭') + '</span>'
            + '<span class="px-row-ic">›</span></button>'
            + (crabOpen ? crabPanel : '')
            + '</div>';

        h += '<div class="group-label">什么状态下演哪一只 · 不选就随机</div><div class="group">';
        STATES.forEach((s) => {
            const k = c.state[s.k];
            h += '<button class="grow" data-state="' + s.k + '">' + s.n
                + '<span class="px-row-val">' + nameOf(k) + '</span>'
                + '<span class="px-row-ic">›</span></button>';
        });
        h += '</div>';

        h += '<div class="group-label">演什么</div><div class="group">'
            + '<button class="grow" id="apxEnabledRow">播放哪些表情'
            + '<span class="px-row-val">已选 ' + on + ' / ' + ALL.length + '</span>'
            + '<span class="px-row-ic">›</span></button>'
            + '<button class="grow" id="apxResetRow">恢复默认<span class="px-row-val">全开 · 只在聊天页</span></button>'
            + '</div>';
        b.innerHTML = h;

        $('apxOnRow').addEventListener('click', () => {
            c.on = !c.on; save(); applyOn(); renderCfg();
        });
        const mapleRow = $('apxMapleRow');
        if (mapleRow) mapleRow.addEventListener('click', () => {
            window.AMaple.toggle(); renderCfg();
        });
        const crabRow = $('apxCrabRow');
        if (crabRow) crabRow.addEventListener('click', () => {
            crabOpen = !crabOpen;
            if (crabOpen) snowOpen = false;
            renderCfg();
        });
        const crabOnRow = $('apxCrabOnRow');
        if (crabOnRow) crabOnRow.addEventListener('click', () => {
            c.crab = !c.crab;
            if (c.crab) c.snow = false;   // 与小螃蟹互斥
            save(); applyOn(); renderCfg();
        });
        const snowRow = $('apxSnowRow');
        if (snowRow) snowRow.addEventListener('click', () => {
            snowOpen = !snowOpen;
            if (snowOpen) crabOpen = false;
            renderCfg();
        });
        const snowOnRow = $('apxSnowOnRow');
        if (snowOnRow) snowOnRow.addEventListener('click', () => {
            c.snow = !c.snow;
            if (c.snow) c.crab = false;   // 与小螃蟹互斥
            save(); applyOn(); renderCfg();
        });
        b.querySelectorAll('.apx-snow-range').forEach((inp) => {
            const key = inp.dataset.snowKey;
            const spec = SNOW_CTLS.find((x) => x.k === key);
            if (!spec) return;
            const paintVal = () => {
                const v = Number(inp.value);
                const pct = ((v - spec.min) / (spec.max - spec.min) * 100).toFixed(1);
                inp.style.setProperty('--pct', pct + '%');
                const lab = b.querySelector('[data-snow-val="' + key + '"]');
                if (lab) lab.textContent = spec.fmt(v);
            };
            inp.addEventListener('input', () => {
                const rg = SNOW_RNG[key];
                const v = Math.min(rg[1], Math.max(rg[0], Number(inp.value)));
                c.snowOpt[key] = v;
                paintVal();
                const sum = $('apxSnowSummary');
                if (sum) sum.textContent = c.snow ? c.snowOpt.speed.toFixed(1) + '× · 厚 ' + Math.round(c.snowOpt.thick) + 'px' : '已关闭';
                save();
                try { if (window.SnowPostA && window.SnowPostA.sync) window.SnowPostA.sync(); } catch (e) { /* ignore */ }
            });
            inp.addEventListener('change', save);
        });
        const snowReset = $('apxSnowReset');
        if (snowReset) snowReset.addEventListener('click', () => {
            c.snowOpt = Object.assign({}, SNOW_DEF);
            save();
            try { if (window.SnowPostA && window.SnowPostA.sync) window.SnowPostA.sync(); } catch (e) { /* ignore */ }
            renderCfg();
        });
        b.querySelectorAll('[data-crab-act]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.crabAct;
                if (c.crabOff[id]) {
                    delete c.crabOff[id];
                } else {
                    const left = crabActs.filter((a) => !c.crabOff[a.id]).length;
                    if (left <= 1) return;
                    c.crabOff[id] = 1;
                }
                save();
                try { if (window.CrabRunwayA && CrabRunwayA.refreshActions) CrabRunwayA.refreshActions(); } catch (e) { /* ignore */ }
                renderCfg();
            });
        });
        const crabAll = $('apxCrabAll');
        if (crabAll) crabAll.addEventListener('click', () => {
            c.crabOff = {}; save();
            try { if (window.CrabRunwayA && CrabRunwayA.refreshActions) CrabRunwayA.refreshActions(); } catch (e) { /* ignore */ }
            renderCfg();
        });
        const crabDefault = $('apxCrabDefault');
        if (crabDefault) crabDefault.addEventListener('click', () => {
            c.crabOff = {};
            crabActs.forEach((a) => { if (a.id !== 'dad-kid') c.crabOff[a.id] = 1; });
            save();
            try { if (window.CrabRunwayA && CrabRunwayA.refreshActions) CrabRunwayA.refreshActions(); } catch (e) { /* ignore */ }
            renderCfg();
        });
        b.querySelectorAll('[data-scope]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                c.scope = btn.dataset.scope; save(); applyScope(); renderCfg();
            });
        });
        b.querySelectorAll('[data-state]').forEach((btn) => {
            btn.addEventListener('click', () => renderPick('state', btn.dataset.state));
        });
        $('apxEnabledRow').addEventListener('click', () => renderPick('enable'));
        $('apxResetRow').addEventListener('click', () => {
            C = null; crabOpen = false; snowOpen = false;
            try { localStorage.removeItem(KEY); } catch (e) { }
            cfg(); save(); applyOn(); applyScope();
            try { if (window.CrabRunwayA && CrabRunwayA.refreshActions) CrabRunwayA.refreshActions(); } catch (e) { /* ignore */ }
            renderCfg();
        });
    }

    /* ---------- 挑一只 ---------- */
    let pickState = '';
    function pickRow(it, on) {
        return '<button class="px-pickrow ' + (on ? 'on' : '') + '" data-k="' + it.k + '">'
            + '<span class="mini"></span>'
            + '<span class="tx"><b>' + it.n + '</b><i>' + (it.d || '') + '</i></span>'
            + '<span class="bx"><span class="ic">✓</span></span></button>';
    }
    function renderPick(mode, stateKey) {
        pickFrom = mode === 'state' ? 'cfg' : 'list';
        pickState = stateKey || '';
        const c = cfg();
        const title = panel('apxPickTitle');
        const b = panel('apxPickBody');
        if (!b) return;
        let h = '';
        if (mode === 'state') {
            pickFrom = 'cfg';
            const s = STATES.find((x) => x.k === pickState);
            if (title) title.textContent = s ? s.n : '挑一只';
            h += '<div class="sh-head"><h1>' + (s ? s.n : '') + '</h1><div class="sub">'
                + (s ? s.d : '') + '</div></div><div class="group">'
                + '<button class="px-pickrow ' + (!c.state[pickState] ? 'on' : '') + '" data-k="">'
                + '<span class="mini"></span><span class="tx"><b>随机</b><i>从勾选的那些里随手挑</i></span>'
                + '<span class="bx"><span class="ic">✓</span></span></button>'
                + '</div><div class="group-label">挑一只定死</div><div class="group" id="apxPickList">'
                + ALL.map((it) => pickRow(it, c.state[pickState] === it.k)).join('')
                + '</div>';
        } else {
            pickFrom = 'list';
            if (title) title.textContent = '要播哪些';
            h += '<div class="sh-head"><h1>要播哪些</h1><div class="sub">勾上的才会出现；'
                + '关掉的连随机也轮不到</div></div>'
                + '<div class="group"><button class="grow" id="apxAllRow">全开／全关'
                + '<span class="px-row-val" id="apxAllVal">已选 ' + enabled().length + ' / ' + ALL.length + '</span></button></div>'
                + '<div class="group-label">表情</div><div class="group">'
                + MOOD.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">图标</div><div class="group">'
                + ICONS.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">灵动岛</div><div class="group">'
                + ISLAND.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">像素款</div><div class="group">'
                + PX.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">职业</div><div class="group">'
                + JOBS.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">小跟班</div><div class="group">'
                + MINI.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">日常斗图</div><div class="group">'
                + EMOTE.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">ClawdMoji 表情</div><div class="group">'
                + MOJI.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">Clawd Pets · CSS 动画</div><div class="group">'
                + CPET.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>'
                + '<div class="group-label">Clawd 400 · 像素动图</div><div class="group">'
                + C400.map((it) => pickRow(it, isOn(it.k))).join('') + '</div>';
        }
        b.innerHTML = h;

        b.querySelectorAll('.px-pickrow').forEach((row) => {
            row.addEventListener('click', () => {
                const k = row.dataset.k;
                if (mode === 'state') {
                    c.state[pickState] = k;
                    save(); renderCfg(); showPanel('apx-cfg-panel');
                    return;
                }
                if (!k) return;
                if (isOn(k)) c.off[k] = 1; else delete c.off[k];
                save();
                row.classList.toggle('on', isOn(k));
                const av = $('apxAllVal');
                if (av) av.textContent = '已选 ' + enabled().length + ' / ' + ALL.length;
            });
        });
        const allRow = $('apxAllRow');
        if (allRow) allRow.addEventListener('click', () => {
            const all = enabled().length === ALL.length;
            if (all) ALL.forEach((it) => { c.off[it.k] = 1; });
            else { c.off = {}; }
            save(); renderPick('enable'); renderCfg();
        });
        /* 挑单只的时候也让人看看动起来的样子（多了 570+ 只外援，滚到跟前再挂缩略图，别一口气拉 400 张 GIF） */
        const mountMini = (m) => {
            if (m.dataset.done) return;
            m.dataset.done = '1';
            const it = BYKEY[m.parentNode.dataset.k];
            if (!it) return;
            if (it.px && window.ClawdPixel && window.ClawdPixel[it.px]) {
                m.innerHTML = pxSprite(it, 52);
                pxReplay(m.firstChild, it);
            } else {
                m.innerHTML = it.o && window.ClawdPool
                    ? window.ClawdPool.svg(it.o, { anim: true })
                    : imgTag(it.f);
            }
            wireImgs(m);
        };
        const minis = b.querySelectorAll('.px-pickrow .mini');
        if (window.IntersectionObserver) {
            const io = new IntersectionObserver((ents) => {
                ents.forEach((en) => {
                    if (!en.isIntersecting) return;
                    io.unobserve(en.target);
                    mountMini(en.target);
                });
            }, { rootMargin: '320px 0px' });
            minis.forEach((m) => io.observe(m));
        } else {
            minis.forEach(mountMini);
        }
        showPanel('apx-pick-panel');
    }

    /* ---------- 桌宠状态应用（配置存着，桌宠本体后续接） ---------- */
    function applyOn() {
        document.body.classList.toggle('a-petx-off', !cfg().on);
        try { if (window.CrabRunwayA && window.CrabRunwayA.sync) window.CrabRunwayA.sync(); } catch (e) { /* ignore */ }
        try { if (window.SnowPostA && window.SnowPostA.sync) window.SnowPostA.sync(); } catch (e) { /* ignore */ }
    }
    function applyScope() {
        if (!petEl) return;
        if (cfg().scope === 'all') {
            petEl.classList.add('px-global');
        } else {
            petEl.classList.remove('px-global');
        }
    }

    /* ---------- 桌宠本体：浮在页面上的那只小蟹 ---------- */
    const PET_MAP = {
        idle: 'clawd-idle-follow.svg',
        thinking: 'clawd-working-thinking.svg',
        typing: 'clawd-working-typing.svg',
        happy: 'clawd-happy.svg',
        doze: 'clawd-idle-doze.svg',
        sleeping: 'clawd-sleeping.svg',
        wake: 'clawd-wake.svg',
        error: 'clawd-error.svg',
        react: 'clawd-react-double-jump.svg',
        reactLeft: 'clawd-react-left.svg',
        reactRight: 'clawd-react-right.svg',
        reactDouble: 'clawd-react-double.svg',
        reactDrag: 'clawd-react-drag.svg',
        annoyed: 'clawd-react-annoyed.svg',
        shy: 'clawd-aegyo-shy.svg',
        heartEyes: 'clawd-heart-eyes.svg',
        dizzy: 'clawd-dizzy.svg',
        reading: 'clawd-idle-reading.svg',
        yawn: 'clawd-idle-yawn.svg',
        look: 'clawd-idle-look.svg',
        living: 'clawd-idle-living.svg',
        bubble: 'clawd-idle-bubble.svg',
        coffee: 'clawd-coffee-hand.svg',
        coffeeFlip: 'clawd-coffee-head-flip.svg',
        groove: 'clawd-headphones-groove.svg',
        notify: 'clawd-notification.svg',
        lowBattery: 'clawd-idle-low-battery.svg',
        ultrathink: 'clawd-working-ultrathink.svg',
        designing: 'clawd-designing.svg',
        debugger: 'clawd-working-debugger.svg',
        building: 'clawd-working-building.svg',
        carrying: 'clawd-working-carrying.svg',
        sweeping: 'clawd-working-sweeping.svg',
        juggling: 'clawd-working-juggling.svg',
        boss: 'clawd-working-typing-boss.svg',
        wizard: 'clawd-working-wizard.svg',
        collapse: 'clawd-idle-collapse.svg',
        collapseSleep: 'clawd-collapse-sleep.svg',
        outlaw: 'clawd-outlaw-bender.svg',
    };
    const PET_WORK_THINK = ['thinking', 'ultrathink', 'designing', 'debugger', 'building', 'carrying', 'sweeping', 'juggling', 'wizard'];
    const PET_WORK_TYPE = ['typing', 'boss', 'wizard'];
    const PET_LIFE = ['reading', 'look', 'living', 'bubble', 'coffee', 'coffeeFlip', 'groove', 'notify',
        'px:ai_read', 'px:ai_look', 'px:ai_walk', 'px:neo_paint', 'px:neo_surf', 'px:neo_spin', 'px:neo_listen', 'px:ai_charge'];
    const PET_POKE = ['react', 'reactLeft', 'reactRight', 'reactDouble', 'heartEyes', 'shy', 'annoyed', 'dizzy',
        'px:neo_poke', 'px:neo_shock', 'px:neo_shy', 'px:neo_confused', 'px:ai_tap', 'px:ai_drag', 'px:neo_fling'];

    let petEl = null, petImg = null, petSvgBox = null;
    let petState = 'idle', petTimer = null, lastEventAt = Date.now(), pDrag = null;
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const jobSvgCache = {};

    function buildPet() {
        if (petEl || !document.body) return;
        petEl = document.createElement('div');
        petEl.id = 'pet';
        petEl.innerHTML = '<img alt=""><div class="petSvg"></div>';
        document.body.appendChild(petEl);
        petImg = petEl.querySelector('img');
        petSvgBox = petEl.querySelector('.petSvg');
        try {
            const p = JSON.parse(localStorage.getItem('petPos') || 'null');
            if (p) {
                petEl.style.left = Math.min(Math.max(4, p.l), window.innerWidth - 108) + 'px';
                petEl.style.top = Math.min(Math.max(4, p.t), window.innerHeight - 108) + 'px';
                petEl.style.right = 'auto'; petEl.style.bottom = 'auto';
            }
        } catch (e) { /* ignore */ }
        wirePetDrag();
        petState = '';
        petSet('idle');
        startPetLoops();
        prefetchPetSvg();
    }
    function wirePetDrag() {
        petEl.addEventListener('pointerdown', (e) => {
            const r = petEl.getBoundingClientRect();
            pDrag = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, w: r.width, h: r.height, moved: false };
            try { petEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        });
        petEl.addEventListener('pointermove', (e) => {
            if (!pDrag) return;
            const dx = e.clientX - pDrag.x, dy = e.clientY - pDrag.y;
            if (Math.abs(dx) + Math.abs(dy) > 6 && !pDrag.moved) { pDrag.moved = true; petSet('reactDrag'); }
            if (!pDrag.moved) return;
            petEl.style.left = Math.min(Math.max(4, pDrag.left + dx), window.innerWidth - pDrag.w - 4) + 'px';
            petEl.style.top = Math.min(Math.max(4, pDrag.top + dy), window.innerHeight - pDrag.h - 4) + 'px';
            petEl.style.right = 'auto'; petEl.style.bottom = 'auto';
        });
        petEl.addEventListener('pointerup', () => {
            if (!pDrag) return;
            if (pDrag.moved) {
                const r = petEl.getBoundingClientRect();
                try { localStorage.setItem('petPos', JSON.stringify({ l: r.left, t: r.top })); } catch (e) { /* ignore */ }
                petSet('idle');
            } else {
                petSet(pick(PET_POKE), 1800 + Math.random() * 1200);
                petJump();
            }
            pDrag = null;
        });
    }
    /* ---------- GSAP 时间轴驱动桌宠：呼吸 → 眨眼 → 歪头 ---------- */
    const petSvgText = {};
    let currentPetKey = null, currentPetFile = null;
    let petMotionTl = null, petJumpTl = null;

    function stopPetMotion() {
        if (petMotionTl) { petMotionTl.kill(); petMotionTl = null; }
    }

    function startPetMotion() {
        stopPetMotion();
        if (!window.gsap || !petSvgBox) return;
        const breathe = petSvgBox.querySelector('.breathe-anim');
        const eyes = petSvgBox.querySelector('.eyes-blink');
        // 这一帧没有可驱动的分组（像素图等）就保留原生动画
        if (!breathe && !eyes) return;
        // 关掉 SVG 自带的 CSS 关键帧，统一交给 GSAP
        if (breathe) breathe.style.animation = 'none';
        if (eyes) eyes.style.animation = 'none';

        const rnd = gsap.utils.random;
        const tl = gsap.timeline({ repeat: -1, repeatRefresh: true });

        // 呼吸：四拍一循环，每拍时长和幅度都随机（duration 不能给函数，GSAP 不支持）
        if (breathe) {
            gsap.set(breathe, { transformOrigin: '7.5px 13px' });
            for (let i = 0; i < 4; i++) {
                tl.to(breathe, {
                    scaleX: () => rnd(1.015, 1.03),
                    scaleY: () => rnd(0.965, 0.978),
                    y: () => rnd(0.4, 0.9),
                    duration: rnd(1.25, 2.05),
                    ease: 'sine.inOut',
                    yoyo: true,
                    repeat: 1,
                }, '>');
            }
        }
        // 眨眼：在呼吸之间随机插两下
        if (eyes) {
            gsap.set(eyes, { transformOrigin: '7.5px 9px' });
            for (let i = 0; i < 2; i++) {
                tl.fromTo(eyes, { scaleY: 1 }, {
                    scaleY: 0.12, duration: 0.085, ease: 'power2.inOut', yoyo: true, repeat: 1,
                }, '>-0.4');
            }
        }
        // 歪头：最后小幅倾斜再回正
        if (breathe) {
            tl.to(breathe, { rotate: () => rnd(-5, 5), duration: 0.55, ease: 'back.out(2)' }, '>-0.6')
              .to(breathe, { rotate: 0, duration: 0.85, ease: 'sine.inOut' }, '>');
        }
        petMotionTl = tl;
    }

    /* 点击时的跳跃，独立时间轴，不打断待机循环 */
    function petJump() {
        if (!window.gsap || !petEl || !cfg().on) return;
        const target = petSvgBox.classList.contains('on') ? petSvgBox : petImg;
        if (!target) return;
        if (petJumpTl) petJumpTl.kill();
        petJumpTl = gsap.timeline()
            .to(target, { y: -16, duration: 0.2, ease: 'power2.out' })
            .to(target, { y: 0, duration: 0.28, ease: 'back.out(3)' })
            .to(target, { scaleY: 0.92, scaleX: 1.04, duration: 0.09, ease: 'sine.inOut', yoyo: true, repeat: 1 });
    }

    /* 预取 SVG 文本：只有内联进 DOM，GSAP 才摸得到里面的呼吸/眨眼分组 */
    function prefetchPetSvg() {
        const files = new Set(Object.values(PET_MAP));
        ALL.forEach((it) => { if (it && it.f && !it.ext) files.add(it.f); });
        files.forEach((f) => {
            if (!/\.svg$/i.test(f) || petSvgText[f]) return;
            fetch('pet/' + f)
                .then((r) => (r.ok ? r.text() : ''))
                .then((txt) => {
                    if (!txt) return;
                    petSvgText[f] = txt;
                    if (currentPetFile === f) petShow(currentPetKey);
                })
                .catch(() => { /* file:// 下取不到就继续用 img */ });
        });
    }

    function petShow(key) {
        if (!petEl) return;
        const it = BYKEY[key];
        currentPetKey = key;
        if (it && it.px && window.ClawdPixel && window.ClawdPixel[it.px]) {
            currentPetFile = null;
            stopPetMotion();
            petSvgBox.innerHTML = pxSprite(it, 96);
            petSvgBox.classList.add('on');
            petImg.style.display = 'none';
            return;
        }
        if (it && it.o && window.ClawdPool) {
            currentPetFile = null;
            if (!jobSvgCache[it.k]) jobSvgCache[it.k] = window.ClawdPool.svg(it.o, { anim: true });
            petSvgBox.innerHTML = jobSvgCache[it.k];
            petSvgBox.classList.add('on');
            petImg.style.display = 'none';
            startPetMotion();
            return;
        }
        // 优先用条目自己的素材（图标包也走这里），再回落到状态默认图
        const file = (it && it.f) ? it.f : (PET_MAP[key] || PET_MAP.idle);
        currentPetFile = file;
        // 外援 SVG（clawd-pet）走 <img>，不内联：它们自带 <style>，内联会把样式漏到整页
        if (!(it && it.ext) && /\.svg$/i.test(file) && petSvgText[file]) {
            petSvgBox.innerHTML = petSvgText[file];
            petSvgBox.classList.add('on');
            petImg.style.display = 'none';
            startPetMotion();
            return;
        }
        stopPetMotion();
        petSvgBox.classList.remove('on');
        petSvgBox.innerHTML = '';
        petImg.style.display = '';
        petImg.src = 'pet/' + file;
    }
    function petSet(state, holdMs) {
        if (!petEl || !cfg().on) return;
        if (state === 'idle') {
            const h = new Date().getHours();
            if (h >= 0 && h < 6) state = 'night';
        }
        if (petState === state && !holdMs) return;
        const changed = petState !== state;
        petState = state;
        lastEventAt = Date.now();
        if (changed) rollFor(state);
        petShow(pickFor(state));
        if (petTimer) { clearTimeout(petTimer); petTimer = null; }
        if (holdMs) petTimer = setTimeout(() => petSet('idle'), holdMs);
    }
    function startPetLoops() {
        /* 干活时隔几秒换个花样（设置里点名了某一只就不换） */
        setInterval(() => {
            if (document.hidden || !cfg().on) return;
            if (petState === 'thinking' || petState === 'typing' || petState === 'replying') {
                if (!cfg().state[petState]) rollFor(petState);
                petShow(pickFor(petState));
            }
        }, 3800);
        /* 安静时自己过点小日子 */
        setInterval(() => {
            if (document.hidden || !cfg().on) return;
            if (petState !== 'idle' && petState !== 'calm' && petState !== 'night') return;
            if (Date.now() - lastEventAt > 3.5 * 60e3) return;
            petSet(pick(PET_LIFE), 5000 + Math.random() * 4000);
        }, 45e3);
        /* 一直没人理：打哈欠 → 犯困 → 睡熟 */
        setInterval(() => {
            if (document.hidden || !cfg().on) return;
            if (petState === 'thinking' || petState === 'typing' || petState === 'replying') return;
            const quiet = Date.now() - lastEventAt;
            if (quiet > 15 * 60e3) petSet('sleeping');
            else if (quiet > 5 * 60e3) petSet('away');
            else if (quiet > 4 * 60e3 && (petState === 'idle' || petState === 'night')) petSet('yawn', 6000);
        }, 30e3);
    }
    function boot() {
        buildPet();
        applyOn();
        applyScope();
    }

    /* ---------- 开张 ---------- */
    function build() {
        if (pageEl) return;
        pageEl = document.createElement('div');
        pageEl.id = 'a-petx-page';
        pageEl.innerHTML =
            '<div class="apx-head">' +
            '<button class="apx-hbtn" id="apx-head-back">←</button>' +
            '<div class="apx-htitle" id="apx-head-title">桌宠</div>' +
            '<button class="apx-hbtn" id="apx-head-gear">⚙</button>' +
            '</div>' +
            '<div class="apx-body">' +
            '<div class="apx-panel on" id="apx-list-panel"><div class="apx-panel-scroll" id="apxListScroll"><div id="apxListPanel"></div></div></div>' +
            '<div class="apx-panel" id="apx-one-panel"><div class="apx-panel-scroll"><div id="apxOneBody"></div></div></div>' +
            '<div class="apx-panel" id="apx-cfg-panel"><div class="apx-panel-scroll"><div id="apxCfgBody"></div></div></div>' +
            '<div class="apx-panel" id="apx-pick-panel"><div class="apx-panel-scroll"><div id="apxPickTitle" class="apx-pick-title"></div><div id="apxPickBody"></div></div></div>' +
            '</div>';
        document.body.appendChild(pageEl);

        pageEl.addEventListener('click', (e) => {
            if (e.target.id === 'apx-head-back') {
                const cur = currentPanel();
                if (cur === 'apx-list-panel') { close(); return; }
                showPanel(backOf(cur));
                return;
            }
            if (e.target.id === 'apx-head-gear') { renderCfg(); showPanel('apx-cfg-panel'); return; }
            const cardEl = e.target.closest && e.target.closest('.px-card');
            if (cardEl) { openOne(cardEl.dataset.k); return; }
        });
        const listScroll = panel('apxListScroll');
        if (listScroll) {
            let tick = null;
            listScroll.addEventListener('scroll', () => {
                if (tick) return;
                tick = setTimeout(() => { tick = null; fillVisible(); }, 90);
            }, { passive: true });
        }
    }
    function currentPanel() {
        const on = pageEl && pageEl.querySelector('.apx-panel.on');
        return on ? on.id : 'apx-list-panel';
    }

    function open() {
        build();
        applyOn();
        renderMainPage();
        showPanel('apx-list-panel');
        pageEl.classList.add('open');
    }
    function close() {
        if (pageEl) pageEl.classList.remove('open');
    }
    function isOpen() { return !!(pageEl && pageEl.classList.contains('open')); }

    window.APetX = {
        open, close, isOpen,
        MOOD, MINI, JOBS, PX, EMOTE, ISLAND, ALL, BYKEY, STATES,
        MOJI, CPET, C400,
        cfg, save, pickFor, rollFor, nameOf,
        pxSprite, pxReplay, renderMainPage, renderCfg, renderPick, openOne,
        boot, petSet, petShow, buildPet, applyOn, applyScope,
    };
})();
