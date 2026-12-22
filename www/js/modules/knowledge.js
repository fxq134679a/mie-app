// --- 知识库 APP：教程渲染 ---

(function () {
    const STORAGE_KEY = 'knowledge_open_tutorials_v1';
    const loadOpenIds = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; } };
    const saveOpenIds = ids => localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));

    // **粗体** → <b>
    const fmt = (s) => String(s == null ? '' : s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

    // ============== 教程 1：AI 主动发消息（Dylan Heartbeat） ==============
    const tutorialHeartbeat = {
        id: 'heartbeat',
        emoji: '',
        title: '让 AI 主动发来关心',
        subtitle: 'Dylan Heartbeat 后台模式',
        accent: '#ff7fa0',
        sections: [
            {
                heading: '它是什么？',
                body: '平时都是你主动跟 AI 说话对吧？开启 Dylan Heartbeat 之后，AI 会在你沉默一段时间后自己"醒来"，主动发条消息来关心你——"在干嘛呀？""今天累不累？""我想你了"之类的，还会推送到你手机通知栏里。'
            },
            {
                heading: '前提条件',
                body: [
                    '① 你的电脑得一直开着，Gateway 和 wake_up 两个进程在后台跑着。（不想手动？装个 pm2 让它开机自启）',
                    '② iPhone 上装了 Bark App（App Store 搜 "Bark Custom Notifications"），并且**打开过一次**让它向苹果推送服务器注册。',
                    '③ iPhone 和电脑连同一个 Wi-Fi。'
                ]
            },
            {
                heading: '怎么开？一步步来',
                steps: [
                    '打开 miemie → **微信 App → 我 → 设置 → API 设置**',
                    '滚到最上面，找到那个**粉色的 Dylan Heartbeat 卡片**',
                    '把右边的开关打开 → 下面会展开一行 Gateway 地址输入框',
                    'Gateway 地址默认填的是你电脑的局域网 IP（比如 http://192.168.1.103:3000），电脑 IP 变了在这里改就行',
                    '点粉色的**「保存并启用」按钮** → 下面的服务商、API 地址、密钥会自动填上并锁住（防止手滑改乱）',
                    '搞定！现在发条消息试试，然后放下手机走开 60 分钟——AI 会醒来找你啦'
                ]
            },
            {
                heading: '设置里还有什么？',
                body: '点粉色卡片里的 **时间线 & 记忆** 折叠按钮，你会看到：',
                bullets: [
                    '**注入记忆开关**（默认开）：把 AI 主动发来的消息注入到每次聊天的 system prompt，让 AI 有连续感，不会"失忆"',
                    '**沉默阈值滑块**（10–180 分钟）：控制"多久没说话 AI 才会主动找你"。改完需要重启 Gateway 生效',
                    '**查看时间线**：拉取 Gateway 的时间线文件，显示最近 20 条对话（包括 AI 主动唤醒的）',
                    '**清空时间线**：一键删除 Gateway 的时间线和唤醒记录（miemie 本地聊天记录不受影响）'
                ]
            },
            {
                heading: '常见问题',
                faq: [
                    ['AI 没主动找我？', '先看看手机是不是真的 60 分钟没碰过；然后去设置里拉一下时间线，看 wake_up 有没有触发。如果时间线里什么都没有，多半是 Gateway/wake_up 进程挂了（电脑重启过？），重启一下就行。'],
                    ['Bark 推送收不到？', 'iPhone 上打开 Bark App 确认右上角显示的 Key 还是你原来那串；iPhone 设置 → 通知 → Bark → 允许通知；Bark App 本身也要开着一次（向苹果注册 device token）。'],
                    ['电脑 IP 变了怎么办？', 'Dylan Heartbeat 卡片里 Gateway 地址那行直接改就行，不用重开 miemie。改完 AI 自动就连上了。'],
                    ['不想用了？', '直接把开关关掉，点「保存并启用」→ Gateway 恢复你原来的自定义 API，完全不影响正常聊天。'],
                    ['想换个推送服务？', 'Dylan Heartbeat 支持自定义 Bark Server。编辑 .env 里的 BARK_SERVER_URL 和 BARK_PY，然后重启 Gateway。']
                ]
            }
        ]
    };

    // ============== 教程 2：角色生图 ==============
    const tutorialImageGen = {
        id: 'imagegen',
        emoji: '🎨',
        title: '让角色给你生图',
        subtitle: '角色生图 / 参考图与锁脸',
        accent: '#a8c8f3',
        sections: [
            {
                heading: '它能做什么？',
                body: '让你喜欢的角色给你发照片。你在「绘图工坊」里给每个角色配好长相和画风，聊天时 TA 说「发来一张照片」，程序就把这段画面描述写成提示词、真的画出来，换掉原来那张文字卡。'
            },
            {
                heading: '怎么开？一步步来',
                steps: [
                    '打开 **更多 → 内容 · create → 绘图工坊**',
                    '最上面「生图 API」填地址和密钥，点 **拉取模型**，在下拉里选一个生图模型',
                    '中间下拉选一个角色，把 **启用生图** 打开',
                    '填 **正面提示词**（这个角色的长相、常穿的衣服）和 **负面提示词**（不想出现的东西）',
                    '有需要再去 **造型** 和 **风格预设** 里配 —— 不配也能出图，配了更省事',
                    '想让它更像本人，就加 **参考图** —— 下一节专门讲',
                    '回到聊天，在聊天设置里打开 **自动生图**：角色发照片时会直接出真图；关着就只显示文字卡'
                ],
                tip: '绘图工坊只负责「配置」，不出图。真正画图发生在聊天里（自动生图 / 隔空投送）。'
            },
            {
                heading: '参考图是什么？',
                body: '参考图就是这个角色的 **定妆照** —— 一张最能代表 TA 长啥样的图。放进去之后，AI 画这个角色会照着这张脸来，而不是每次靠文字重新猜，画十张能像十张。',
                bullets: [
                    '**一张就够**，最好是正脸、半身或头像，脸看得清楚',
                    '光线正常、不糊、别大侧脸、别加太重的滤镜',
                    '图里只放 TA 一个人，别带别人和一堆背景杂物',
                    '换衣服换风格不用换参考图，同一张脸一直用就行'
                ]
            },
            {
                heading: '「锁脸」是什么意思？',
                body: '锁脸就是 **照这张脸画**。放在「锁脸参考图」里的照片，AI 会尽量把里面的人脸、发型、发色、体型搬进新图；你写的描述只负责决定穿什么、在哪、什么动作。',
                bullets: [
                    '**锁脸参考图**：脸跟着这张图走，场景动作跟着文字走 —— 日常出图、连续剧情都用它',
                    '**画面参考图**：长相不管，只借构图、服装、场景、画风 —— 想抄一种风格或排版、人物可以变的时候用',
                    '两个区可以同时放图，各管各的；物品／风景图两边都不送'
                ],
                tip: '位置在「绘图工坊 → 选角色 → 生图配置」，往下就是这两块参考图。'
            },
            {
                heading: '锁脸强度怎么调？',
                body: '强度就是「像几分」。滑杆 10%~100%，一格 5%，默认 60%。',
                bullets: [
                    '**10%–35%**：只是大概有点像，基本等于自由发挥',
                    '**40%–60%（推荐）**：脸像，但姿势和背景不会跟着参考图跑，最稳',
                    '**65%–80%**：很贴脸，适合同一张脸换不同场景连着出图',
                    '**85% 以上**：特别贴，但容易 **溶图** —— 新图的姿势、构图、背景会不知不觉变成参考图那样'
                ],
                tip: '先 60% 出一张：觉得不像就加 10%，觉得画面被带跑就减 10%。一次只动一格，才好比较。'
            },
            {
                heading: '换造型（外观预设）',
                body: '给角色存几套固定的外观，比如「冬装」「睡衣」「制服」。出图时不用改提示词，点一下换一套就行。',
                steps: [
                    '绘图工坊 → 顶部下拉选角色 → 往下找 **造型** 这一块',
                    '点「＋ 新增造型」，填名字（例：冬装）和外观词（例：white down jacket, red scarf, snow boots）',
                    '想要哪套就点哪一行，可以同时点好几行（会亮起来）；点「不换造型」就是全都不要，只用正面提示词',
                    '勾了好几套时，每次出图会在这几套里随手挑一套；只勾一套就每次都用它',
                    '打开右边的 **按剧情选**：列表会变灰、不让你手点，改成聊天里出图时由 AI 按那段画面自己选（去海边就换泳装）'
                ],
                tip: '名字取得越直白越好（冬装、泳装、睡衣）—— AI 是按名字挑的，不是按提示词内容挑。'
            },
            {
                heading: '风格预设：一套画风到处用',
                body: '风格预设是全局的：一个预设 = 一段正向补充 + 一段负向补充。建好之后，角色可以各选一个，物品和风景还能单独指定。',
                steps: [
                    '绘图工坊 → 最上面 **风格预设**，点「+ 新增风格」弹出窗口',
                    '在弹窗里填名字（例：厚涂 / 胶片 / 白底商品图），正向写 painterly, thick brush, warm tones 这种',
                    '负向写不想要的，例：photo, 3d, lowres（可以空着），填完点「完成」',
                    '要删改就点旁边的 **管理**，弹窗里每一套下面会出现「删除这个风格」',
                    '回到上面的下拉框，选一个当 **全局默认**；角色配置里留「跟随全局默认」就用它'
                ],
                tip: '拼进去的顺序是「风格 → 造型 → 角色外观 → 这次描述」，风格词永远在最前面，不会被角色外观压掉。'
            },
            {
                heading: '生图规则：教角色怎么发图、怎么写描述',
                body: '这一块是 **给聊天里的 AI 下的规矩**，不是给画图模型的。它管两件事：角色该不该发照片、发的时候图片描述怎么写。开着的规则会跟着每一轮聊天一起发出去。',
                bullets: [
                    '**别和风格预设搞混**：风格预设管「画成什么样」（给画图的），生图规则管「角色说什么、描述怎么写」（给聊天的）',
                    '**开关**：每条右边一个小开关，打开才生效；关着的完全不占额度',
                    '**新建**：点「+ 新增规则」，填个名字，把别人分享的文字粘进下面的大框就行',
                    '**删除**：点「删除」，确认一下就没了'
                ],
                tip: '位置在「绘图工坊 → 生图规则」（整块可以点标题收起）。'
            },
            {
                heading: '预置的那两条是什么？',
                body: '工坊里已经放好两条社区分享的规则，默认是 **关着** 的，你自己决定开不开。',
                bullets: [
                    '**发照片节奏**：让角色别每轮都发图、别先问「你要看吗」，而是聊天聊到点上直接发；还会管住「不许提前发还没发生的事」',
                    '**描述词规范**：治那种「眼神里闪过一丝……」的文青病，要求写看得见的东西，还规定九成人像要是「单手拿手机自拍」，不许凭空飘着手机拍全身'
                ],
                tip: '第二条原文四千多字，开了每轮都要带上，额度和钱都会多花一些。建议先只开第一条，觉得描述还是太飘再开第二条。'
            },
            {
                heading: '某个角色不想用怎么办？',
                body: '到 **生图规则** 那一块，把最上面的「这个角色使用生图规则」关掉。下面开着的规则就只管别的角色，不拼进这个角色的聊天。',
                tip: '每个角色各记一份，默认都是开着的。群聊里用的是全员共用一份规则，这个开关只管私聊。'
            },
            {
                heading: '拍物品和风景：别把角色塞进去',
                body: '一张「桌上的咖啡」不该被塞进发色、瞳色、体型。开了这个开关，判成物品或风景的图会自动跳过角色外观和参考图。',
                bullets: [
                    '聊天里出图：不用管，AI 会顺手判断这张是人物、双人、物品还是风景',
                    '开关在 **风格预设 → 物品／风景图不加角色外观**，默认开着；关掉就恢复成每张都塞角色词'
                ],
                tip: '判断只看画面描述：写「我拿着杯子」算人物，写「桌上有一只杯子」才算物品。'
            },
            {
                heading: '为什么有的接口调了没反应？',
                body: [
                    '**NovelAI**：强度是真参数，改多少就是多少。V5 走原生参考图，V4 及更早走画风参考，两种都吃强度。',
                    '**GPT / Gemini / 中转站**：这类接口没有「强度」这一项，程序会把你的数值翻译成提示词的口气 —— 75% 以上写「同一个人，只换场景」，45%~75% 写「保持能认出是同一个人」，更低写「仅供参考」。所以在这类接口上，滑杆的效果是一档一档的，不是丝滑过渡。'
                ]
            },
            {
                heading: '生图描述怎么写才好看？',
                body: '好的描述 = 动作表情 + 场景 + 氛围光线。长相交给参考图和角色设定，不用每次重复。',
                bullets: [
                    '**动作表情**：微笑、眨眼、侧脸、回头看镜头、手撑脸颊、低头看书……',
                    '**场景**：樱花树下、雨夜的便利店、海边黄昏、温暖的卧室……',
                    '**氛围 / 光线**：逆光、柔光、霓虹、金色夕阳、清冷月光……',
                    '**少写**：脸型、瞳色这类细节在锁脸时尽量别塞，容易和参考图打架；没有参考图时再写细'
                ]
            },
            {
                heading: '出图效果不好怎么办？',
                faq: [
                    ['角色不像本人？', '先设一张清楚的参考图，锁脸强度从 60% 往上加，一次加 10%。加到 80% 还不像，多半是参考图本身不清楚，或者脸被头发、角度挡住了。'],
                    ['姿势、背景被参考图带跑了？', '这就是溶图。把强度往下调 10%~20%，或者换一张背景更干净、更简单的参考图。'],
                    ['调了强度感觉没变化？', '看接口。NovelAI 上变化最明显；GPT / Gemini / 中转站只能按档位改提示词，会觉得钝一点，这是接口本身的限制，不是没生效。'],
                    ['参考图放几张？', '一张最稳。放好几张而且脸不一样，模型会左右为难，出来四不像。'],
                    ['换了造型 / 风格没反应？', '造型要选中那套胶囊才算用上；风格要看角色的「默认风格」有没有选。物品图还要看主体映射。都确认过还不变，多半是这张图被判断成了另一类主体——在工坊里手动选一次主体再试。'],
                    ['能不能在群聊里生图？', '可以，会用那个角色自己的生图配置和参考图；但「隔空投送」那个相册面板只支持私聊。'],
                    ['会多花钱吗？', '参考图本身不额外收费。生图还是按张或按点数算；个别中转站会因为你多传一张图而按更大的请求计费，看你的站怎么算。']
                ]
            }
        ]
    };

    // ============== 教程 3：小小魔法（五根魔法棒对应的效果） ==============
    const tutorialMagic = {
        id: 'magic',
        emoji: '',
        title: '小小魔法',
        subtitle: '施法 · 五种魔法棒对应的效果',
        accent: '#8b6cff',
        sections: [
            {
                heading: '它是什么？',
                body: '聊天里给 TA 施个魔法，TA 接下来几轮说话、想事情的样子就会变掉。一共五种魔法，每种一根自己颜色的魔法棒、一套自己的施法特效。'
            },
            {
                heading: '怎么施法？',
                steps: [
                    '在聊天页点开底部功能集（＋号），点 **魔法** —— 整页变成施法界面，飘着五团会一闪一闪的萤火虫（五个魔法各一团）',
                    '用手指在屏幕上滑，一根 **魔法棒** 跟着你的手走',
                    '滑到想用的那团萤火虫上，点一下它',
                    '魔法棒先挥过来、轻轻点一下屏幕，然后才放出这个魔法的专属特效（比如反话是镜面翻转、古风是毛笔和花瓣）',
                    '施法完成后，聊天里会发出一根这个魔法颜色的 **魔法棒消息**，魔法开始生效'
                ],
                tip: '五团萤火虫的位置是固定的：左上反话（紫）、右上古风（绿）、中间喝醉（橙）、左下失忆（蓝）、右下变小（粉）。'
            },
            {
                heading: '五种魔法分别是什么效果？',
                table: [
                    ['紫色', '反话魔法', 'TA 每句话都说反话，字面意思和真心相反：嘴上说“谁想理你”“才不想你”，其实心里很在意。真心藏在反话里，要你自己读出来。'],
                    ['绿色', '古风魔法', 'TA 说话变成雅致讲究的古风腔调，会用“在下”“姑娘 / 公子”“莫要”“方才”“何曾”这类词，带点书卷气和诗意，但不会文绉绉到看不懂。'],
                    ['橙色', '喝醉魔法', 'TA 喝醉了：脑子晕乎乎、情绪被放大，平时憋着的心里话、藏着的小心思、不好意思承认的在意全忍不住说出来；会撒娇耍赖、黏人，也会突然委屈或突然傻笑。不会故意大舌头。'],
                    ['蓝色', '失忆魔法', 'TA 忘了你和 TA 之间的一切：不记得你是谁、什么关系、一起经历过什么。说话客气疏离又带着困惑，会问“请问你是哪位”，但又莫名觉得你有点熟悉、有点好感。'],
                    ['粉色', '变小魔法', 'TA 变成 **小时候的自己**（不是身体变小，是变回小时候的 TA）：想法、说话、脾气全回到小孩，句子短、用词简单、直来直去，会好奇、会较真、会闹小脾气，一点小事就开心得不得了。']
                ]
            },
            {
                heading: '生效次数和解除',
                body: '每次施法生效 **5 次**：每聊一轮（TA 回你一次）扣一次，5 次用完魔法自动消失，聊天底部会弹一行灰字提示。',
                steps: [
                    '魔法生效期间，聊天页右上角会 **浮着一根对应颜色的魔法棒**',
                    '点一下这根魔法棒：它下面直接显示 **生效次数** 和 **解除**',
                    '想提前结束就点 **解除**，魔法马上失效，魔法棒也收起来'
                ]
            },
            {
                heading: '常见问题',
                faq: [
                    ['魔法能同时施几个？', '一次只能生效一个。再施新魔法会顶掉正在生效的那个，生效次数重新算 5 次。'],
                    ['魔法在群聊里也有用吗？', '有用，只影响当前这个聊天里 TA 的那一轮回复，不会改掉 TA 的人设。'],
                    ['为什么聊着聊着魔法没了？', '生效次数用完了。5 轮之后自动消失是正常的，再施一次就好。'],
                    ['TA 会知道自己在被施法吗？', '不会。魔法只是悄悄改 TA 这一轮怎么说话、怎么想，规则里也写了不许提“魔法”“设定”这些字眼。']
                ]
            }
        ]
    };

    const ALL_TUTORIALS = [tutorialHeartbeat, tutorialImageGen, tutorialMagic];

    function renderKnowledge() {
        const area = document.getElementById('knowledge-content-area');
        if (!area) return;

        area.innerHTML = `
        <div class="kb-wrap">
            <div class="kb-list-head">
                <div class="kb-list-head-title">使用教程</div>
                <div class="kb-list-head-sub">共 ${ALL_TUTORIALS.length} 篇 · 点开任意一篇看图文步骤</div>
            </div>
            <div class="kb-list">
                ${ALL_TUTORIALS.map(t => `
                <div class="kb-card" data-tutorial="${t.id}" style="--kb-accent:${t.accent}">
                    ${t.emoji ? `<div class="kb-card-emoji">${t.emoji}</div>` : ''}
                    <div class="kb-card-body">
                        <div class="kb-card-title">${t.title}</div>
                        <div class="kb-card-sub">${t.subtitle}</div>
                    </div>
                    <div class="kb-card-arrow">›</div>
                </div>`).join('')}
            </div>
            <div class="kb-end">— 学到这里就够用了 —</div>
        </div>`;

        area.querySelectorAll('.kb-card').forEach(card => {
            card.addEventListener('click', () => {
                const id = card.getAttribute('data-tutorial');
                renderTutorialDetail(ALL_TUTORIALS.find(t => t.id === id));
            });
        });
    }

    function renderTutorialDetail(t) {
        if (!t) return;
        const area = document.getElementById('knowledge-content-area');
        const stepsHTML = (sArr) => sArr.map((s, i) => `
            <div class="kb-step"><span class="kb-step-num">${i + 1}</span><span class="kb-step-text">${fmt(s)}</span></div>
        `).join('');
        const faqHTML = (faqArr) => faqArr.map(([q, a]) => `
            <div class="kb-faq">
                <div class="kb-faq-q">Q：${fmt(q)}</div>
                <div class="kb-faq-a">${fmt(a)}</div>
            </div>
        `).join('');
        const bulletsHTML = (bArr) => `<ul class="kb-list-b">${bArr.map(b => `<li>${fmt(b)}</li>`).join('')}</ul>`;
        const tableHTML = (rows) => `
            <div class="kb-table-wrap">
                <table class="kb-table">
                    ${rows.map(r => `
                    <tr>
                        <td class="kb-t-freq">${fmt(r[0])}</td>
                        <td class="kb-t-name">${fmt(r[1])}</td>
                        <td class="kb-t-desc">${fmt(r[2])}</td>
                    </tr>`).join('')}
                </table>
            </div>`;

        area.style.setProperty('--kb-accent', t.accent);

        area.innerHTML = `
        <div class="kb-wrap">
            <div class="kb-back" id="kb-back">‹ 返回教程列表</div>
            <div class="kb-hero" style="background: linear-gradient(135deg, ${t.accent}1f, ${t.accent}3d);">
                ${t.emoji ? `<div class="kb-hero-emoji">${t.emoji}</div>` : ''}
                <div class="kb-hero-title" style="color:${t.accent};">${t.title}</div>
                <div class="kb-hero-sub" style="color:${t.accent}bb;">${t.subtitle}</div>
            </div>
            ${t.sections.map(sec => `
                <div class="kb-section">
                    <div class="kb-h2">${sec.heading}</div>
                    ${sec.body ? (Array.isArray(sec.body)
                        ? `<ul class="kb-list-n">${sec.body.map(b => `<li>${fmt(b)}</li>`).join('')}</ul>`
                        : `<p class="kb-p">${fmt(sec.body)}</p>`) : ''}
                    ${sec.table ? tableHTML(sec.table) : ''}
                    ${sec.tip ? `<div class="kb-tip">💡 ${fmt(sec.tip)}</div>` : ''}
                    ${sec.steps ? stepsHTML(sec.steps) : ''}
                    ${sec.bullets ? bulletsHTML(sec.bullets) : ''}
                    ${sec.faq ? faqHTML(sec.faq) : ''}
                </div>
            `).join('')}
            <div class="kb-end">— 完 —</div>
        </div>`;

        document.getElementById('kb-back').addEventListener('click', renderKnowledge);
        saveOpenIds([...new Set([...loadOpenIds(), t.id])]);
        // 同步滚到顶部
        const main = document.getElementById('knowledge-screen');
        if (main) main.scrollTop = 0;
    }

    window.renderKnowledge = renderKnowledge;
})();
