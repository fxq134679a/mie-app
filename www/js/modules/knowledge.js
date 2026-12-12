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
                body: '锁脸就是 **照这张脸画**。开了之后，AI 会尽量把参考图里的人脸、发型、发色、体型搬进新图；你写的描述只负责决定穿什么、在哪、什么动作。',
                bullets: [
                    '**锁脸**：脸跟着参考图走，场景动作跟着文字走 —— 日常出图、连续剧情都用它',
                    '**只借画面**：长相不管，只借构图、服装、场景、画风 —— 想抄一种风格或排版、人物可以变的时候用'
                ],
                tip: '位置在「绘图工坊 → 选角色 → 生图配置 → 参考图怎么用」。默认就是锁脸。'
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
                    '绘图工坊 → 顶部下拉选角色 → 找「某某 · 生图配置」那一块（右上角有个开关，只管参不参与出图）',
                    '在 **造型** 里点「+ 新增造型」，填名字（例：冬装）和外观词（例：white down jacket, red scarf, snow boots）',
                    '想要哪套就点哪个胶囊；点「不换造型」就只用正面提示词',
                    '打开右边的 **AI 按剧情挑**：聊天里出图时，AI 会按那段画面描述自己选一套（去海边就换泳装），选不到就用当前这套'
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

    // ============== 教程 3：檐廊 engawa ==============
    const tutorialEngawa = {
        id: 'engawa',
        emoji: '🌙',
        title: '檐廊 · 让角色看到今天',
        subtitle: '今晚的月亮 / 今日一诗 / 每日一画',
        accent: '#5e6cff',
        sections: [
            {
                heading: '它是什么？',
                body: '聊天功能集里有一个 🌙 檐廊 按钮。点开是一个小面板，里面有四张卡片：今晚的月亮、今日一诗、每日一画、历史上的今天——都是当天的真实内容。点底部的「让 TA 看看今天 ✨」，这些内容会变成你发出去的消息，角色就会顺着聊起来。'
            },
            {
                heading: '手机上怎么用？',
                steps: [
                    '手机和电脑连**同一个 Wi-Fi**',
                    '电脑上双击 **D:\\A\\html\\mie\\启动檐廊.bat**，弹出两个黑窗口挂着别关（电脑重启后要重新双击）',
                    '手机打开 miemie → 进一个角色的聊天 → 点 ➕ → 翻到功能集**最后一页** → 点 **🌙 檐廊**',
                    '如果一直转圈或报错：点面板右上角 **⚙**，把地址改成下面这个再保存：',
                    '**http://192.168.1.103:3000/engawa/mcp**'
                ]
            },
            {
                heading: '电脑要一直开着吗？',
                body: '檐廊的内容是从你电脑上取的，所以用檐廊时：电脑得开着，而且「启动檐廊.bat」弹出的两个黑窗口要在跑。miemie 的其他功能（聊天、发动态这些）不需要电脑开着，只有檐廊需要。'
            },
            {
                heading: '常见问题 ❓',
                faq: [
                    ['那个地址会变吗？', '一般不会。但路由器重启后有小概率变。万一连不上了：电脑按 Win+R 输入 cmd 回车，再输入 ipconfig 回车，找到「IPv4 地址」，把 192.168.1.103 里的 103 换成新数字，填进檐廊的 ⚙ 里就行。'],
                    ['手机用流量（不在家）能用吗？', '檐廊不行——它要连你家 Wi-Fi 里的电脑。在外面时 miemie 其他功能照常，回家连上 Wi-Fi 檐廊就又能用了。'],
                    ['历史上的今天一直显示超时？', '正常，国内连不上维基百科，那一格看不了，其他三格不受影响。'],
                    ['月亮的月落时间看着不对劲？', '现在用的是默认的英国伦敦坐标，所以时间不对。想要你当地的月出月落时间，告诉我你的城市就行。']
                ]
            }
        ]
    };

    const tutorialTreasureMap = {
        id: 'treasure-map',
        emoji: '🗺️',
        title: '藏宝地图 · 在真实的地方藏东西',
        subtitle: '角色藏宝 / 手机寻宝 / 多人共享',
        accent: '#a86b77',
        sections: [
            {
                heading: '它是什么？',
                body: '藏宝地图是一个独立的小服务，可以在真实的地理位置藏东西——一封信、一段语音、一个成就。寻宝人（你）的手机上只露一片模糊的圈和一句谜语，走到附近才能拿到。每个角色都可以藏，地图上会显示是谁藏的。'
            },
            {
                heading: '怎么打开？',
                steps: [
                    '电脑上双击 **D:\\A\\html\\mie\\启动藏宝地图.bat**（或 **启动檐廊.bat** 里包含了它），弹出的黑窗口别关',
                    '第一次运行会自动装依赖和 build 页面，等几分钟',
                    '浏览器自动打开 **http://127.0.0.1:8800**，输入密码 **MieMap2026** 登录',
                    '在 MIE 里：桌面点「藏宝地图」图标也能打开（iframe 方式）'
                ]
            },
            {
                heading: '两个页面，各是什么？',
                bullets: [
                    '**寻宝人页面（/）**：看地图、找东西、拆信、钉「我来过」。封着的信只露雾圈和谜语，走到了才能打开',
                    '**藏宝人工作台（/hider.html）**：在地图上点位置藏东西、加路线站点、直接发成就。顶部可以改「当前藏宝人」名字'
                ],
                tip: '在 MIE 的藏宝地图页面，右上角那颗「藏」按钮可以切换到藏宝人工作台。'
            },
            {
                heading: '怎么藏东西？',
                steps: [
                    '打开藏宝人工作台（/hider.html）',
                    '顶部「当前藏宝人」输入框填上角色名（比如「小雪」），这样地图上会显示是谁藏的',
                    '点地图上的任意位置 → 弹出藏东西表单',
                    '填「地点」（只有藏宝人看得到）和「谜语」（寻宝人看得到）',
                    '选「走多近算到」（50米~10公里），地图上露出的雾圈是它的 3 倍',
                    '勾选要藏的内容：信 / 语音 / 成就（至少一样）',
                    '点「藏好」→ 东西就藏在那儿了'
                ]
            },
            {
                heading: '多个角色一起藏',
                body: '一张地图可以被多个角色共用。每个角色藏东西时，在「当前藏宝人」填自己的名字，寻宝人就能看到是谁藏的。',
                bullets: [
                    '角色 A 藏了一封信在蓝房子 → 地图上标「A 藏的」',
                    '角色 B 藏了一段语音在咖啡馆 → 地图上标「B 藏的」',
                    '寻宝人走到附近，打开信能看到是 A 写的，听语音知道是 B 录的'
                ]
            },
            {
                heading: '手机上怎么用？',
                body: '手机 Safari 打开藏宝地图，可以加到主屏幕当 APP 用，走到附近会推送提醒。',
                steps: [
                    '手机和电脑连**同一个 Wi-Fi**',
                    '在 MIE 藏宝地图页面，点右上角**手机图标**按钮',
                    '弹出二维码 → 用 Safari 扫描（或手动输入地址）',
                    'Safari 打开后 → 点分享按钮 → **添加到主屏幕**',
                    '允许定位权限 → 走到藏东西的地方会自动提醒'
                ],
                tip: '如果手机用流量（不在同一个 Wi-Fi），需要配 HTTPS 隧道（见下面的「常见问题」）。'
            },
            {
                heading: '寻宝人怎么找？',
                steps: [
                    '打开寻宝人页面（/），地图上露出几片雾圈和谜语',
                    '点「定位我」→ 地图飞到你的位置',
                    '走近某片雾圈 → 卡片会显示「你就在这片圈里」',
                    '点「我就在这附近」→ 手机当场定位 → 信到手（状态变成「找到了」）',
                    '再点一次「打开看看」→ 拆封蜡仪式 → 看到信、听语音、解锁成就'
                ]
            },
            {
                heading: '能藏哪几样？',
                table: [
                    ['信', 'body', '一段文字，拆开了才看得到'],
                    ['语音', 'voice = { url, text }', '自己准备好的 mp3/m4a 地址，拆了自动播放'],
                    ['成就', 'badge = { name, emoji, note }', '走到就解锁，挂在成就墙上']
                ],
                tip: '一个地点可以同时藏信+语音+成就，拆开了全给。'
            },
            {
                heading: '常见问题 ❓',
                faq: [
                    ['密码是什么？', '默认密码是 **MieMap2026**，在 D:\\A\\html\\mie\\hidden-letters\\.env 里改 PASSWORD 那行，改完重启服务。'],
                    ['手机扫码打不开？', '确认手机和电脑在同一个 Wi-Fi；如果电脑防火墙拦了 8800 端口，要去防火墙放行；或者用电脑浏览器手动输入地址。'],
                    ['想用流量（不在同一个 Wi-Fi）？', '需要配 HTTPS 隧道：① 装 Cloudflare Tunnel（cloudflared）或 Tailscale Funnel；② 把隧道地址填进 MIE 藏宝地图的设置里（localStorage 的 mie_treasure_map_url）；③ 手机扫码就是隧道地址了。'],
                    ['角色藏的东西怎么区分？', '每个角色藏东西时，在「当前藏宝人」填自己的名字。地图上每封信都会显示是谁藏的，拆信时落款也是那个名字。'],
                    ['信藏错了想收回？', '藏宝人工作台 → 点地图上的钉子 → 详情里点「收回这封信」。已经被找到的信收不回。'],
                    ['数据存在哪？', 'D:\\A\\html\\mie\\hidden-letters\\data\\ 目录下的几个 JSON 文件：map.json（信/站点/成就）、track.jsonl（足迹）、last-seen.json（最后位置）。想备份直接复制这个文件夹。'],
                    ['推送收不到？', '需要配 VAPID 密钥：在 .env 里填 VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY（用 npx web-push generate-vapid-keys 生成），重启服务，然后在寻宝人页面点「开通知」。']
                ]
            }
        ]
    };

    // ============== 教程 5：吧唧吧唧小厨房 ==============
    const tutorialKitchen = {
        id: 'kitchen',
        emoji: '🍳',
        title: '吧唧吧唧小厨房 · 给 TA 做饭吃',
        subtitle: '每角色独立厨房 / 买菜券 / 真实时间做饭',
        accent: '#f3a35e',
        sections: [
            {
                heading: '它是什么？',
                body: '每个角色都有一间自己的小厨房。TA 会自己买菜、开火做菜、吃饭、吃零食——冰箱里的食材放久了会不新鲜甚至坏掉，剩菜放到凌晨会长虫，做饭走的是**真实时间**（炒个菜真的要等几分钟）。你可以在旁边看、帮 TA 买菜、发买菜券、把做好的菜喂给 TA。'
            },
            {
                heading: '入口在哪？',
                steps: [
                    '进入任意一个角色的聊天页',
                    '点输入框旁边的 **➕** → 翻到功能面板，找 **🍳 小厨房** 按钮（和日记并排）',
                    '点开就是 TA 的厨房：饱食度条、体力条、买菜券、冰箱、菜单、零食柜一目了然',
                    '当 TA 的锅在煮的时候，聊天输入框上方会浮出一张**做饭卡**，点它也能直接进厨房看进度'
                ],
                tip: '每个角色的厨房互相独立——小雪的冰箱和小樱的冰箱是两回事，券也是各攒各的。'
            },
            {
                heading: '买菜券怎么来？🎟️',
                body: '做饭要先有食材，买菜要花券。券最多攒 **3 张**，来源有三条路：',
                bullets: [
                    '**陪聊赚券**：TA 每陪你聊满 **20 条**消息，自动得 1 张（每天最多 2 张）',
                    '**写日记赚券**：TA 写完一篇日记 +1 张（每天 1 张）',
                    '**暗号申请**：聊天里 TA 自己说「[买菜券 一句话理由]」来申请（每天最多成功 1 次）',
                    '**你直接发**：点厨房里冰箱旁的「发券」按钮，随手塞给 TA 一张'
                ]
            },
            {
                heading: '买菜 & 做饭怎么进行？',
                body: '这些基本都是 TA 在聊天里自己干的事，你负责看戏 + 偶尔搭把手：',
                steps: [
                    'TA 说「[买菜 番茄 鸡蛋]」→ 花 1 张券，买到的食材进冰箱（一次最多 5 样）',
                    'TA 说「[开锅 番茄炒蛋 番茄+鸡蛋]」→ 开火！做菜时长看做法：**拌 2–4 分钟、炒 4–8、煎 5–9、炸 6–10、煮 8–14、蒸 10–16、烤 15–25**',
                    '到点自动出锅进菜单，聊天里会有回执',
                    'TA 说「[吃 菜名]」吃饭，或「[零食 拿铁]」来杯零食（每天每样限 2 份）',
                    '不想等了说「[关火 菜名]」弃菜（食材不退）；冰箱有坏的说「[扔掉 名称]」丢掉'
                ],
                tip: '你也可以点「帮 TA 买菜」——你亲手买的**不花 TA 的券**，直接进 TA 冰箱。'
            },
            {
                heading: '做饭结果看食材 🥬',
                body: '端上来的菜好不好吃，取决于下锅时食材的状态：',
                table: [
                    ['做得很好', '全新鲜', '回饱食度最多，TA 也开心'],
                    ['普通 / 有点糊', '有不新鲜的', '普通能吃；1/5 概率手滑炒糊'],
                    ['坏了', '用了坏食材', 'TA 吃了会头晕 2.5 小时'],
                    ['整锅毁', '打了个坏蛋', '鸡蛋是盲盒——坏蛋一锅端，全没了']
                ],
                tip: '冰箱里每样食材标着「新鲜 / 不太新鲜 / 坏了」；鸡蛋看不出来（显示 新鲜?），开锅才知道。坏掉超 3 天的会被自动清理（鸡蛋除外）。'
            },
            {
                heading: '饱食度 & 体力',
                body: '开着的两个小系统，让 TA 像真的在生活：',
                bullets: [
                    '**饱食度**：每小时掉 9 点，吃饭、吃零食、你喂的菜都能补。低于 30 时 TA 会自己喊饿',
                    '**体力**：跟着 24 小时作息表起伏——深夜会困、白天精神，随真实时间漂移',
                    '吃了坏东西会**头晕 2.5 小时**；剩菜过了凌晨 4 点且放了 6 小时会**长虫 🪱**，虫还可能钻进零食柜'
                ],
                tip: '觉得太硬核？厨房右上角 ⚙ 设置里可以把饱食度、体力、两种赚券方式分别关掉。'
            },
            {
                heading: '常见问题 ❓',
                faq: [
                    ['做饭卡一直挂着？', '锅在煮的时候卡片才会显示，出锅自动消失。也可以点进厨房看真实倒计时。'],
                    ['TA 怎么不做饭？', '得先有食材和券。陪 TA 多聊聊天攒券，或点「帮 TA 买菜」直接塞食材；也可以主动跟 TA 提「冰箱里有什么」。'],
                    ['券满了赚不到？', '券最多 3 张，满了要先花（买菜）再赚。'],
                    ['不同角色共享厨房吗？', '不共享。每个角色一间独立厨房，冰箱、券、菜单都是自己的。'],
                    ['菜做坏了能重来吗？', '结果在下锅那一刻就由食材状态定了。想稳定做出好菜，就提醒 TA 别用过期食材，坏的让 TA 先扔掉。']
                ]
            }
        ]
    };

    const ALL_TUTORIALS = [tutorialHeartbeat, tutorialImageGen, tutorialEngawa, tutorialTreasureMap, tutorialKitchen];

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
