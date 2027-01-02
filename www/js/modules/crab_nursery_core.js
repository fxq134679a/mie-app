/* CribNurseryCore — MIE 养崽核心引擎（移植自 llm-nursery 的可离线运行部分）
 * 角色化存档：每个微信/PHONE 私聊角色一只小螃蟹。
 * 纯本地：插值式可变阶字符 Markov（0-5 阶）+ 阶段化解码 + 原文重合护栏，不调用任何 API。
 */
(function () {
    'use strict';

    var DAY = 86400000;
    var STAGES = [
        { key: 'infant', cn: '婴儿期', en: 'INFANT', min: 0, max: 4, color: '#D98A62', art: 'js/lib/crab-runway/assets/sleep.webp', size: 0.55 },
        { key: 'toddler', cn: '幼儿期', en: 'TODDLER', min: 4, max: 12, color: '#D98A62', art: 'js/lib/crab-runway/assets/balloon.svg', size: 0.72 },
        { key: 'child', cn: '童年期', en: 'CHILDHOOD', min: 12, max: 24, color: '#C58B52', art: 'js/lib/crab-runway/assets/paperplane.svg', size: 0.86 },
        { key: 'teen', cn: '青春期', en: 'TEEN', min: 24, max: 48, color: '#7A7FA6', art: 'js/lib/crab-runway/assets/sulk.svg', size: 1.0 },
        { key: 'adult', cn: '成年期', en: 'ADULT', min: 48, max: 99999, color: '#6E9A7A', art: 'js/lib/crab-runway/assets/tea.svg', size: 1.0 }
    ];
    var STAGE_KEYS = ['infant', 'toddler', 'child', 'teen', 'adult'];
    var ENDING_CN = {
        reconciled: '理解与原谅',
        independent: '离家独立',
        silent: '沉默平凡',
        precocious: '早熟毒舌',
        hidden_reunion: '和解重生'
    };
    var STAGE_ACTIONS = [
        ['feed', 'soothe', 'diaper', 'burp', 'touch', 'hold'],
        ['feed', 'soothe', 'play', 'teach', 'discipline', 'touch'],
        ['feed', 'soothe', 'play', 'teach', 'talk', 'discipline', 'touch'],
        ['feed', 'soothe', 'play', 'talk', 'discipline', 'touch'],
        ['feed', 'soothe', 'talk', 'touch']
    ];
    var ACTION_META = {
        feed: { label: '喂奶', icon: '🍼' },
        hold: { label: '抱抱', icon: '♡' },
        soothe: { label: '哄哄', icon: '♡' },
        diaper: { label: '换尿布', icon: '☁' },
        burp: { label: '拍嗝', icon: '○' },
        touch: { label: '摸摸', icon: '✿' },
        play: { label: '陪玩', icon: '✦' },
        teach: { label: '教它说', icon: '✎' },
        talk: { label: '聊聊天', icon: '…' },
        discipline: { label: '管教', icon: '!' }
    };
    // 每个成长阶段都有喂食动作，名称、台词按阶段来
    var FEED_META = {
        0: { label: '喂奶', line: '你把它抱起来，慢慢喂了一小瓶奶。', cry: '饿醒了，哭声一阵一阵的，是要喝奶的那种哭法。' },
        1: { label: '喂饭', line: '你盛了一小碗软饭，一口一口喂它吃完了。', cry: '饿醒了，哭声一阵一阵的，小肚子空空的，得赶紧喂点吃的。' },
        2: { label: '喂饭', line: '你端来一碗热饭，它自己拿着勺子吃得干干净净。', cry: '饿醒了，肚子咕咕叫，得赶紧喂点吃的。' },
        3: { label: '投喂', line: '你给它带了份热乎的吃食，它嘴上不说，吃得挺快。', cry: '饿醒了，肚子咕咕叫，得赶紧找点吃的。' },
        4: { label: '做饭', line: '你下了碗面端过去，它放下手里的事，安安静静吃完了。', cry: '饿醒了，肚子咕咕叫，得赶紧做点吃的。' }
    };
    function feedMetaFor(stage) {
        return FEED_META[stage] || FEED_META[0];
    }
    function actionMeta(kind, stage) {
        var base = ACTION_META[kind];
        if (!base) return null;
        if (kind === 'feed') {
            var fm = feedMetaFor(stage);
            return { label: fm.label, icon: base.icon };
        }
        return { label: base.label, icon: base.icon };
    }
    function actionLabel(kind, stage) {
        var m = actionMeta(kind, stage);
        return m ? m.label : '';
    }
    var LOCKED_HINTS = {
        diaper: '它早就不用尿布了。',
        burp: '它早过了要拍嗝的年纪了。',
        play: '它还太小，等能坐起来再玩。',
        teach: '现在教还太早，先多跟它说话。',
        talk: '谈心要等它能听懂事情。',
        discipline: '这么小，管教什么。'
    };
    var DAILY_EVENTS = {
        infant: [
            ['sneeze', '打了个很小的喷嚏，晶面闪了一下。'],
            ['stare', '盯着窗帘缝里漏进来的光，看了很久很久。'],
            ['grip', '攥住了你的手指，劲儿不大，但不肯松。'],
            ['babble', '对着自己的脚丫子咿咿呀呀说了半天，像在开会。'],
            ['startle', '被自己的嗝吓了一跳，愣了两秒，又若无其事了。'],
            ['sleepsmile', '睡着睡着忽然笑了一下，不知道梦见了什么。']
        ],
        toddler: [
            ['tumble', '自己练走路摔了一跤，愣了两秒，没哭，爬起来了。'],
            ['hide', '把一样小东西藏进了纸箱，藏完自己先笑了。'],
            ['mimic', '偷偷模仿你说话的调子，被发现后装没事。'],
            ['stack', '把积木叠到第四块，塌了，深吸一口气又从头来。'],
            ['shoe', '非要自己穿鞋，左右穿反了，走得特别骄傲。'],
            ['bug', '蹲在地上看一只小虫看了十分钟，谁叫都不动。'],
            ['nightowl', '该睡觉的点儿还醒着，躲在被子里小声说话。']
        ],
        child: [
            ['stone', '回来时兜里多了一颗小石头，说是捡给你的。'],
            ['drawing', '画了一张全家福，你的头发被涂成了蓝色。'],
            ['question', '问了一个你答不上来的问题，然后自己记在小本子上了。'],
            ['trade', '用两张贴纸换了一颗弹珠，自认为赚翻了。'],
            ['teacher', '回来学大人说话，学得有鼻子有眼，自己先绷不住笑了。'],
            ['secretpocket', '口袋里攒了一兜子“宝贝”，被翻出来时紧张得不行。'],
            ['bigword', '不知从哪学了个大词，一天用了八遍，一半都不对地方。']
        ],
        teen: [
            ['door', '进屋把门带得很响，过了一会儿又轻轻开了条缝。'],
            ['headphones', '戴着耳机谁叫都不应，但你说吃饭的时候它出来了。'],
            ['late', '回来得比说好的晚，进门前在门口站了一小会儿。'],
            ['mirror', '在镜子前面站了很久，出门还是原来那个。'],
            ['halfword', '话说一半忽然说“算了没事”，问也问不出来。'],
            ['kindness', '嘴上嫌你烦，但你咳了一声，它把水杯推过来了。'],
            ['poster', '房间里贴了新海报，你多看了两眼，它假装没注意。']
        ],
        adult: [
            ['call', '忙到一半忽然想起什么，给家里发了条没头没尾的消息。'],
            ['cook', '照着记忆做了一道家里的菜，卖相一言难尽。'],
            ['oldtoy', '收拾东西翻出小时候的玩具，擦了擦，摆在了桌上。'],
            ['hometown', '路过一个像家的地方，站了一会儿才走。']
        ]
    };
    var ASK_SCENES = {
        toddler: ['它抱着一样东西蹭过来，仰着头看你。', '它拽了拽你的袖子，把手里的东西往你手里塞。', '它举着什么跑过来，眼睛亮亮的。'],
        child: ['它捧着小本子过来，一脸认真。', '它在门口探了半天头，终于凑过来。', '它把刚弄好的东西摆到你面前，等你来看。'],
        teen: ['它在门口站了一会儿，像是有话。', '它路过的时候慢了半步，像随口一说。'],
        adult: ['它难得主动凑过来，叫了你一声。']
    };
    var CHOICE_SCENES = {
        swear: '它不知道从哪儿听来一句「{word}」，当着你的面说得字正腔圆，说完还看你。',
        stray_cat: '它抱着个纸箱回来，里面是只脏兮兮的小猫。它不说话，就那么抱着，等你开口。',
        stay_up: '都该睡了，它抱着被子不撒手。'
    };
    var CHOICE_OPTIONS = {
        swear: { a: '认真跟它说，这个词不说', b: '没绷住，笑了' },
        stray_cat: { a: '留下它', b: '送它回去' },
        stay_up: { a: '再讲一个', b: '哄它睡觉' }
    };
    var CHOICE_RESULT = {
        'swear:a': '你把话说得很轻，但说清楚了。它把那个词咽了回去，好一会儿没吭声。',
        'swear:b': '你笑了，它也得意起来。这个词大概是甩不掉了。',
        'stray_cat:a': '小猫留下了。它郑重其事地给小猫腾了个窝。',
        'stray_cat:b': '它把纸箱抱走了，一路都没回头。那天晚上它没怎么说话。',
        'stay_up:a': '又讲了一个。讲完它还睁着眼，但你数到十，它就睡着了。',
        'stay_up:b': '你把灯拧暗，拍着它。故事明天还有，觉是今天的。'
    };
    var CHOICE_SAY = {
        'swear:a': '这个词不好听，我们不说这个。',
        'stray_cat:a': '它可以留下来。答应我，好好照顾它。',
        'stray_cat:b': '我们不能养它。把它送回去，跟它好好道别。',
        'stay_up:b': '故事明天再讲，现在闭眼睛。'
    };
    var CHAIN_EPISODES = {
        friend: {
            1: '{name}今天交到了一个朋友，回来一直讲，讲到饭都忘了吃。',
            2: '{name}跟那个朋友吵架了。回来不说话，晚饭也只扒了两口。',
            good: '{name}跟朋友和好了——它说是自己先开的口。回来的路上一直哼歌。',
            bad: '{name}说不跟那个人玩了。说这话的时候没看你，声音很平。'
        },
        contest: {
            1: '{name}报名了朗诵比赛，稿子要自己写。它关上门写了一晚上。',
            2: '{name}排练砸了，被人笑了一声。回来把稿子塞进了抽屉最里面。',
            good: '{name}上台了。稿子念完的时候它朝台下看了一眼——在找你。',
            bad: '{name}退赛了。它说无所谓，那张稿子再也没拿出来过。'
        }
    };
    var CHAIN_TITLES = { friend: '{name}的朋友风波', contest: '{name}的朗诵比赛' };
    var BAD_WORDS = ['笨蛋', '傻瓜', '滚蛋', '滚开', '讨厌你', '去死', '白痴', '闭嘴', '神经病', '烦死了', '打死你', '你妈的', '他妈的'];
    var STOP_CHUNKS = {
        '我们': 1, '你们': 1, '他们': 1, '什么': 1, '这个': 1, '那个': 1, '就是': 1, '然后': 1, '因为': 1, '所以': 1, '但是': 1, '可以': 1, '不是': 1, '没有': 1, '一个': 1, '一下': 1, '自己': 1, '知道': 1, '现在': 1, '时候': 1, '真的': 1, '还是': 1, '已经': 1, '这么': 1, '那么': 1, '怎么': 1, '今天': 1, '明天': 1, '昨天': 1, '喜欢': 1, '觉得': 1, '如果': 1, '只是': 1, '其实': 1, '不过': 1, '而且': 1, '或者': 1, '应该': 1, '可能': 1, '一直': 1, '有点': 1, '一点': 1, '一样': 1, '这样': 1, '那样': 1, '这里': 1, '那里': 1, '起来': 1, '出来': 1, '下来': 1, '过来': 1, '回来': 1, '上去': 1, '下去': 1, '进去': 1, '出去': 1, '好的': 1, '好吧': 1, '嗯嗯': 1, '哈哈': 1, '呵呵': 1, '为什么': 1, '没关系': 1, '不知道': 1, '可以吗': 1, '是不是': 1, '有没有': 1, '一点都': 1, '我真的': 1, '然后呢': 1, '怎么样': 1, '为什么': 1
    };

    // ---------- utils ----------
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function round1(v) { return Math.round(v * 10) / 10; }
    function nowMs() { return Date.now(); }
    function dayKey(ts) { var d = new Date(ts); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
    function hashStr(s) { var h = 2166136261 >>> 0; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
    function rngFrom(seed) {
        var a = typeof seed === 'string' ? hashStr(seed) : (seed >>> 0);
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function pick(arr, rnd) { return arr[Math.floor(rnd() * arr.length)]; }
    function getDB() { try { return typeof db !== 'undefined' && db ? db : window.db; } catch (e) { return window.db; } }
    function saveNow() { try { if (typeof saveData === 'function') saveData(); } catch (e) { } }
    function scrubPII(text) {
        var t = String(text == null ? '' : text).replace(/\r/g, '');
        t = t.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '[邮箱]');
        t = t.replace(/(^|\D)(?:1[3-9]\d{9})(?!\d)/g, '$1[电话]');
        t = t.replace(/(^|\D)\d{12,}(?!\d)/g, '$1[数字]');
        t = t.replace(/\b(?:sk|pk|ghp|AKIA|xox[baprs])[-_A-Za-z0-9]{12,}\b/g, '[密钥]');
        return t;
    }
    function cleanText(text, maxLen) {
        var t = scrubPII(String(text || '')).replace(/\s+/g, ' ').trim();
        if (maxLen && t.length > maxLen) t = t.slice(0, maxLen);
        return t;
    }
    // 聊天记录里的消息带 [xxx的消息：正文] / [xxx的语音：正文] 外壳，偷听时只学正文，不能把名字和外壳学进去
    function stripChatEnvelope(text) {
        var t = String(text == null ? '' : text).trim();
        var m = t.match(/^\[([^\[\]\n]{1,32}?)(的消息|的语音)[：:]([\s\S]*)\]$/);
        if (m) return m[3].trim();
        if (/^\[([^\[\]\n]{1,32}?)(发来的照片|发来的视频|发来的图片|的转账|的红包|的位置|的文件|的语音通话|视频通话)[：:]/.test(t)) return '';
        return t;
    }
    // 旧版本偷听时把外壳一起学进了语料/模型，这里清洗旧数据并从干净语料重建词库
    function sanitizeOverheardCorpus(pet) {
        if (!pet || !Array.isArray(pet.corpus)) return false;
        var changed = false, out = [];
        for (var i = 0; i < pet.corpus.length; i++) {
            var it = pet.corpus[i];
            if (!it || typeof it !== 'object') { changed = true; continue; }
            if (it.src === 'overheard' && typeof it.t === 'string') {
                var body = stripChatEnvelope(it.t);
                var cleaned = cleanText(body, 80);
                if (cleaned !== it.t) { changed = true; it.t = cleaned; }
                if (!cleaned || cleaned.length < 2) { changed = true; continue; }
            }
            out.push(it);
        }
        if (changed) {
            pet.corpus = out;
            var model = { ctx: {} };
            out.forEach(function (it) { if (it && it.t) learnInto(model, it.t); });
            pet.model = model;
            rebuildChunks(pet);
        }
        return changed;
    }
    function hashText(t) { return hashStr(t).toString(36) + '_' + t.length; }
    function trimPunct(t) {
        return String(t || '').replace(/^[，。！？、,.!?：:；;~～…\s]+/, '').replace(/[，、,.：:；;\s]+$/, '');
    }
    function isHanOrAlnum(ch) { return /[\u4e00-\u9fffA-Za-z0-9]/.test(ch || ''); }

    // ---------- storage ----------
    function store() {
        var d = getDB();
        if (!d) return { version: 1, pets: {} };
        if (!d.nursery || typeof d.nursery !== 'object') d.nursery = { version: 1, pets: {} };
        if (!d.nursery.pets || typeof d.nursery.pets !== 'object') d.nursery.pets = {};
        return d.nursery;
    }
    function getPet(chatId) {
        if (!chatId) return null;
        var s = store();
        return s.pets[chatId] || null;
    }
    function allPets() {
        var s = store(); var out = [];
        for (var k in s.pets) if (Object.prototype.hasOwnProperty.call(s.pets, k) && s.pets[k]) out.push(s.pets[k]);
        return out;
    }

    // ---------- model ----------
    function learnInto(model, text) {
        if (!model) return;
        if (!model.ctx) model.ctx = {};
        var s = String(text || '');
        for (var i = 0; i < s.length; i++) {
            var ch = s[i];
            var maxOrder = Math.min(5, i);
            for (var o = 0; o <= maxOrder; o++) {
                var key = o === 0 ? '' : s.slice(i - o, i);
                var m = model.ctx[key] || (model.ctx[key] = {});
                m[ch] = (m[ch] || 0) + 1;
            }
        }
    }
    function vocabOf(model) {
        var uni = model && model.ctx && model.ctx[''] || {};
        var arr = [];
        for (var ch in uni) if (uni[ch] > 0) arr.push({ ch: ch, n: uni[ch] });
        arr.sort(function (a, b) { return b.n - a.n || a.ch.localeCompare(b.ch); });
        return arr;
    }
    function allowedSet(pet) {
        var stage = stageIdx(pet);
        var ratios = [0.42, 0.62, 0.8, 0.94, 1];
        var v = vocabOf(pet.model);
        var chars = v.filter(function (x) { return isHanOrAlnum(x.ch); });
        var n = Math.max(1, Math.ceil(chars.length * ratios[stage]));
        var set = {};
        chars.slice(0, n).forEach(function (x) { set[x.ch] = 1; });
        // 标点始终允许少量
        v.forEach(function (x) { if (!isHanOrAlnum(x.ch)) set[x.ch] = 1; });
        return set;
    }
    function forEachNgram(text, n, cb) {
        var s = String(text || '');
        for (var i = 0; i + n <= s.length; i++) cb(s.slice(i, i + n));
    }
    function hasSubstring(pet, sub, minLen) {
        if (!sub || sub.length < minLen) return false;
        var corpus = pet.corpus || [];
        for (var i = 0; i < corpus.length; i++) {
            if ((corpus[i].t || '').indexOf(sub) >= 0) return true;
        }
        return false;
    }
    function overlapsCorpus(pet, text) {
        var s = trimPunct(text);
        if (!s) return false;
        if (s.length >= 6) {
            for (var i = 0; i + 6 <= s.length; i++) {
                if (hasSubstring(pet, s.slice(i, i + 6), 6)) return true;
            }
        }
        var corpus = pet.corpus || [];
        if (s.length >= 6 && corpus.length) {
            var grams = {};
            forEachNgram(s, 4, function (g) { grams[g] = 1; });
            var keys = Object.keys(grams);
            if (keys.length >= 2) {
                var hit = 0;
                keys.forEach(function (g) { if (hasSubstring(pet, g, 4)) hit++; });
                if (hit / keys.length > 0.62) return true;
            }
        }
        return false;
    }
    function rebuildChunks(pet) {
        var counts = {};
        var corpus = pet.corpus || [];
        corpus.forEach(function (it) {
            var raw = it.t || '';
            // 只取连续中文片段
            var segs = raw.match(/[\u4e00-\u9fff]{2,}/g) || [];
            segs.forEach(function (seg) {
                for (var len = 2; len <= 4; len++) {
                    for (var i = 0; i + len <= seg.length; i++) {
                        var sub = seg.slice(i, i + len);
                        if (STOP_CHUNKS[sub]) continue;
                        counts[sub] = (counts[sub] || 0) + 1;
                    }
                }
            });
        });
        var arr = [];
        for (var k in counts) {
            if (counts[k] >= 2) arr.push({ t: k, n: counts[k], score: counts[k] * k.length });
        }
        // 子串吸收：长词优先，短词若是长词子串降权
        arr.sort(function (a, b) { return b.score - a.score || b.t.length - a.t.length; });
        var kept = [];
        arr.forEach(function (x) {
            for (var i = 0; i < kept.length; i++) {
                if (kept[i].t.indexOf(x.t) >= 0) return;
            }
            kept.push(x);
        });
        var sceneMap = {};
        corpus.forEach(function (it) {
            var sc = it.scene || 'teaching';
            if (!sceneMap[sc]) sceneMap[sc] = {};
            var segs = (it.t || '').match(/[\u4e00-\u9fff]{2,}/g) || [];
            segs.forEach(function (seg) {
                kept.forEach(function (k) {
                    if (seg.indexOf(k.t) >= 0) sceneMap[sc][k.t] = (sceneMap[sc][k.t] || 0) + 1;
                });
            });
        });
        pet.chunks = kept.slice(0, 30).map(function (k) {
            var scenes = [];
            for (var sc in sceneMap) if (sceneMap[sc][k.t]) scenes.push(sc);
            return { t: k.t, n: k.n, scenes: scenes };
        });
        return pet.chunks;
    }
    function pickChunk(pet, scene) {
        var chunks = pet.chunks || [];
        if (!chunks.length) return '';
        var allowed = allowedSet(pet);
        var pool = chunks.filter(function (c) {
            for (var i = 0; i < c.t.length; i++) if (!allowed[c.t[i]]) return false;
            return true;
        });
        if (!pool.length) return '';
        var weights = pool.map(function (c) { return c.n * (scene && c.scenes && c.scenes.indexOf(scene) >= 0 ? 2.2 : 1); });
        var total = weights.reduce(function (a, b) { return a + b; }, 0);
        var r = Math.random() * total;
        for (var i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) return pool[i].t; }
        return pool[0].t;
    }
    function generateText(pet) {
        var stage = stageIdx(pet);
        var model = pet.model;
        var uni = model && model.ctx && model.ctx[''];
        var vocab = vocabOf(model);
        var chars = vocab.filter(function (x) { return isHanOrAlnum(x.ch); });
        if (!uni || !chars.length) {
            var vowels = ['啊', '哇', '呀', '呜', '嗯', '嘛'];
            var v = pick(vowels, Math.random);
            return stage === 0 ? v + v : v + pick(vowels, Math.random) + '呀';
        }
        var allow = allowedSet(pet);
        var allowChars = chars.filter(function (x) { return allow[x.ch]; });
        if (!allowChars.length) allowChars = chars.slice(0, 1);
        var cfg = [
            { maxLen: 8, minLen: 1, maxOrder: 1, orderBias: 1.0, stop: 0.26, redup: 0.55 },
            { maxLen: 9, minLen: 2, maxOrder: 2, orderBias: 1.25, stop: 0.2, redup: 0.22 },
            { maxLen: 14, minLen: 3, maxOrder: 3, orderBias: 1.45, stop: 0.15, redup: 0.05 },
            { maxLen: 20, minLen: 4, maxOrder: 4, orderBias: 1.55, stop: 0.12, redup: 0.02 },
            { maxLen: 26, minLen: 5, maxOrder: 5, orderBias: 1.65, stop: 0.11, redup: 0 }
        ][stage];
        if (pet.state && pet.state.digestLoad >= 100) {
            cfg.maxLen = Math.max(3, Math.ceil(cfg.maxLen * 0.6));
            cfg.maxOrder = Math.max(1, cfg.maxOrder - 1);
            cfg.stop += 0.12;
        }
        if (pet.sick && pet.sick.active) {
            cfg.maxLen = Math.max(3, Math.ceil(cfg.maxLen * 0.55));
            cfg.maxOrder = Math.max(1, cfg.maxOrder - 1);
            cfg.stop += 0.12;
        }
        var chunkProb = [0, 0.32, 0.42, 0.36, 0.25][stage];
        var useChunk = stage >= 1 && Math.random() < chunkProb ? pickChunk(pet, 'overheard') : '';
        for (var attempt = 0; attempt < 16; attempt++) {
            var out = useChunk || '';
            if (!out) {
                // 起点：优先从真实语料的首字里抽
                var starts = (pet.corpus || []).map(function (it) { return (it.t || '')[0]; }).filter(function (c) { return c && allow[c] && isHanOrAlnum(c); });
                if (starts.length && Math.random() < 0.55) out = pick(starts, Math.random);
                else {
                    var totalW = allowChars.reduce(function (s, x) { return s + Math.min(x.n, 20); }, 0);
                    var r = Math.random() * totalW;
                    for (var ai = 0; ai < allowChars.length; ai++) { r -= Math.min(allowChars[ai].n, 20); if (r <= 0) { out = allowChars[ai].ch; break; } }
                    if (!out) out = allowChars[0].ch;
                }
            }
            var guard = 0;
            while (out.length < cfg.maxLen && guard++ < 80) {
                // 收集所有阶的候选，按阶加权混合采样
                var cand = {};
                var maxOrder = Math.min(cfg.maxOrder, out.length);
                for (var o = 0; o <= maxOrder; o++) {
                    var ctx = o === 0 ? '' : out.slice(-o);
                    var map = model.ctx[ctx];
                    if (!map) continue;
                    var ow = Math.pow(o + 1, 1.8) * cfg.orderBias;
                    for (var ch in map) {
                        if (!allow[ch]) continue;
                        if (!isHanOrAlnum(ch)) {
                            // 标点：只在已经说了至少两个字、且概率低时允许
                            if (out.length < 2 || Math.random() > 0.16) continue;
                        }
                        var w = map[ch] * ow / Math.max(1, o === 0 ? 1 : 1.4);
                        cand[ch] = (cand[ch] || 0) + w;
                    }
                }
                var keys = Object.keys(cand);
                if (!keys.length) break;
                var tot = 0;
                keys.forEach(function (k) { tot += cand[k]; });
                var rr = Math.random() * tot, nxt = keys[0];
                for (var ki = 0; ki < keys.length; ki++) { rr -= cand[keys[ki]]; if (rr <= 0) { nxt = keys[ki]; break; } }
                // 叠词：婴儿/幼儿重复刚出现的字
                if (out.length >= 1 && out[out.length - 1] === nxt && stage <= 1 && Math.random() < cfg.redup) {
                    if (out.length + 1 <= cfg.maxLen) out += nxt;
                }
                out += nxt;
                if (out.length >= cfg.minLen && Math.random() < cfg.stop) break;
            }
            var cleaned = trimPunct(out);
            if (!cleaned) continue;
            if (cfg.maxLen && cleaned.length > cfg.maxLen) cleaned = cleaned.slice(0, cfg.maxLen);
            if (stage <= 1 && cleaned.length >= 1 && Math.random() < cfg.redup && cleaned.length <= 4) {
                var first = cleaned[0];
                if (cleaned.indexOf(first) === 0 && cleaned[1] !== first) cleaned = first + cleaned;
            }
            if (overlapsCorpus(pet, cleaned)) continue;
            return cleaned;
        }
        // 护栏全拒：兜底咿呀
        var fb = ['啊', '呀', '哇', '呜', '嗯'];
        var a = pick(fb, Math.random), b = pick(fb, Math.random);
        if (overlapsCorpus(pet, a + b)) return stage <= 1 ? '(咿呀……)' : '(嗯……)';
        return a + b;
    }
    function speak(pet, opts) {
        opts = opts || {};
        if (!pet) return '';
        if (pet.status === 'graduated') return '';
        var text = generateText(pet);
        pet.utterances = pet.utterances || [];
        pet.utterances.push({ ts: opts.ts || nowMs(), t: text });
        if (pet.utterances.length > 160) pet.utterances = pet.utterances.slice(-160);
        recordMilestones(pet, text, opts.ts || nowMs());
        return text;
    }
    function recordMilestones(pet, text, ts) {
        pet.flags = pet.flags || {};
        function once(k, title, note) {
            if (pet.flags[k]) return;
            pet.flags[k] = ts;
            addAlbum(pet, { kind: 'milestone', title: title, note: note || '', ts: ts });
        }
        if (text.indexOf('不要') >= 0) once('ms_no', pet.name + '第一次说了「不要」', '有自己的意见了。');
        if (pet.name && pet.name.length >= 2 && text.indexOf(pet.name) >= 0) once('ms_name', pet.name + '第一次说出了自己的名字', '它知道那是自己。');
        if (stageIdx(pet) >= 2 && text.length >= 6 && /[，。！？,.!?]/.test(text + '。')) once('ms_sentence', pet.name + '第一次说出完整的话', '「' + text + '」');
        if (pet.roleName && stageIdx(pet) >= 1) {
            var rn = pet.roleName;
            var callA = rn.length >= 2 ? rn.slice(-2) : rn;
            if (rn.length >= 2 && text.indexOf(rn) >= 0 || (callA && text.indexOf(callA) >= 0)) once('ms_call', pet.name + '第一次叫了' + rn, '「' + text.slice(0, 12) + '」');
        }
        if (stageIdx(pet) >= 1 && text.length >= 3 && !hasSubstring(pet, text, 3)) once('ms_emerge', pet.name + '第一次说出没人教过的组合', '「' + text.slice(0, 14) + '」');
        if (stageIdx(pet) >= 1 && pet.flags && pet.flags.chunkHeard && !pet.flags.ms_chunk) {
            // 若说出的整词来自词块且长度>=2，记一次整词说话
            var chunks = pet.chunks || [];
            for (var i = 0; i < chunks.length; i++) {
                if (text.indexOf(chunks[i].t) === 0) { once('ms_chunk', pet.name + '第一次整词说话', '不再一个字一个字往外蹦了。'); break; }
            }
        }
    }
    function addAlbum(pet, entry) {
        pet.album = pet.album || [];
        pet.album.unshift(entry);
        if (pet.album.length > 80) pet.album.length = 80;
    }
    function addLog(pet, kind, text, ts) {
        pet.log = pet.log || [];
        pet.log.unshift({ ts: ts || nowMs(), kind: kind || 'note', text: text });
        if (pet.log.length > 160) pet.log.length = 160;
    }
    function sayLine(pet, text, kind, ts) {
        addLog(pet, kind || 'baby', '「' + text + '」', ts);
    }
    function speakerLabel(pet, sp) {
        if (sp === 'you') return '你';
        if (sp === 'role') return (pet && pet.roleName) ? pet.roleName : 'TA';
        return sp || '你';
    }
    function bondAdd(pet, who, patch) {
        if (!pet) return;
        ensureRelationsOnly(pet);
        var r = pet.relations[who];
        if (!r) { r = pet.relations[who] = { close: 12, secure: 12, steady: 12, grievance: 0 }; }
        for (var k in patch) {
            if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
            r[k] = clamp((r[k] || 0) + patch[k], 0, 100);
        }
    }
    function ensureRelationsOnly(pet) {
        if (!pet.relations || typeof pet.relations !== 'object') pet.relations = {};
        ['you', 'role'].forEach(function (who) {
            if (!pet.relations[who]) pet.relations[who] = { close: 12, secure: 12, steady: 12, grievance: 0 };
            ['close', 'secure', 'steady', 'grievance'].forEach(function (k) { if (pet.relations[who][k] == null) pet.relations[who][k] = k === 'grievance' ? 0 : 12; });
        });
    }

    // ---------- pet creation / stages ----------
    function defaultPet(chatId, roleName, ts) {
        return {
            id: 'pet_' + hashStr(chatId + '_' + ts).toString(36),
            chatId: chatId,
            roleName: roleName || '',
            name: '小团子',
            bornAt: ts,
            status: 'active',
            ending: null,
            state: {
                mood: 65, health: 85, intimacy: 15, nutrition: 55,
                fatigue: 12, darkness: 0, digestLoad: 0, annoyance: 0,
                dependence: 18, independence: 55,
                lastSettledAt: ts
            },
            relations: {
                you: { close: 12, secure: 12, steady: 12, grievance: 0 },
                role: { close: 12, secure: 12, steady: 12, grievance: 0 }
            },
            cryLedger: [],
            notebook: [],
            surpriseDays: [],
            stageStartAt: ts,
            dailySnapshots: [],
            model: { ctx: {} },
            corpus: [],
            seen: {},
            chunks: [],
            log: [],
            album: [],
            utterances: [],
            actionDay: { date: dayKey(ts), counts: {}, actions: [] },
            lastDayKey: dayKey(ts),
            digestResetDate: dayKey(ts),
            dailyNewChars: 0,
            flags: {},
            done: {},
            pending: { cry: null, ask: null, choice: null },
            farewell: null,
            chain: null,
            sick: null,
            letters: [],
            float: { enabled: false, x: null, y: null },
            chatSpeak: { enabled: false, lastAt: 0, dayKey: '', count: 0, markTs: 0, dailyLimit: 3, lastMentionId: '' },
            lastOverheardTs: 0,
            seenMsg: {},
            runawayCount: 0,
            lastActionAt: ts,
            stats: { fedChars: 0, feedCount: 0, nightCries: 0, nightResponded: 0, ignoredAsks: 0, ignoredReads: 0, discipline: 0 },
            createdBy: 'mie'
        };
    }
    function ensureShape(pet) {
        if (!pet) return pet;
        pet.state = pet.state || { mood: 65, health: 85, intimacy: 15, nutrition: 55, fatigue: 12, darkness: 0, digestLoad: 0, annoyance: 0, dependence: 18, independence: 55, lastSettledAt: pet.bornAt || nowMs() };
        if (pet.state.dependence == null) pet.state.dependence = 18;
        if (pet.state.independence == null) pet.state.independence = 55;
        if (!pet.relations || typeof pet.relations !== 'object') pet.relations = { you: { close: 12, secure: 12, steady: 12, grievance: 0 }, role: { close: 12, secure: 12, steady: 12, grievance: 0 } };
        ['you', 'role'].forEach(function (who) {
            if (!pet.relations[who]) pet.relations[who] = { close: 12, secure: 12, steady: 12, grievance: 0 };
            ['close', 'secure', 'steady', 'grievance'].forEach(function (k) { if (pet.relations[who][k] == null) pet.relations[who][k] = k === 'grievance' ? 0 : 12; });
        });
        pet.cryLedger = pet.cryLedger || [];
        pet.notebook = pet.notebook || [];
        pet.surpriseDays = pet.surpriseDays || [];
        if (!pet.stageStartAt) pet.stageStartAt = pet.bornAt || nowMs();
        pet.dailySnapshots = pet.dailySnapshots || [];
        pet.model = pet.model || { ctx: {} };
        if (!pet.model.ctx) pet.model.ctx = {};
        pet.corpus = pet.corpus || [];
        pet.seen = pet.seen || {};
        pet.chunks = pet.chunks || [];
        pet.log = pet.log || [];
        pet.album = pet.album || [];
        pet.utterances = pet.utterances || [];
        pet.flags = pet.flags || {};
        pet.done = pet.done || {};
        pet.pending = pet.pending || {};
        pet.stats = pet.stats || { fedChars: 0, feedCount: 0, nightCries: 0, nightResponded: 0, ignoredAsks: 0, ignoredReads: 0, discipline: 0 };
        pet.actionDay = pet.actionDay || { date: dayKey(nowMs()), counts: {}, actions: [] };
        pet.float = pet.float || { enabled: false, x: null, y: null };
        pet.chatSpeak = pet.chatSpeak || { enabled: false, lastAt: 0, dayKey: '', count: 0, markTs: 0, dailyLimit: 3, lastMentionId: '' };
        if (pet.chatSpeak.enabled == null) pet.chatSpeak.enabled = false;
        if (pet.chatSpeak.lastAt == null) pet.chatSpeak.lastAt = 0;
        if (!pet.chatSpeak.dayKey) pet.chatSpeak.dayKey = '';
        if (pet.chatSpeak.count == null) pet.chatSpeak.count = 0;
        if (pet.chatSpeak.markTs == null) pet.chatSpeak.markTs = 0;
        if (pet.chatSpeak.dailyLimit == null) pet.chatSpeak.dailyLimit = 3;
        if (pet.chatSpeak.lastMentionId == null) pet.chatSpeak.lastMentionId = '';
        pet.letters = pet.letters || [];
        pet.seenMsg = pet.seenMsg || {};
        if (!pet.digestResetDate) pet.digestResetDate = dayKey(pet.bornAt || nowMs());
        if (!pet.lastDayKey) pet.lastDayKey = dayKey(pet.bornAt || nowMs());
        return pet;
    }
    function createPet(chatId, roleName, now) {
        now = now || nowMs();
        var s = store();
        if (s.pets[chatId]) return s.pets[chatId];
        var pet = defaultPet(chatId, roleName, now);
        ensureShape(pet);
        s.pets[chatId] = pet;
        addLog(pet, 'birth', '你听见一声很轻的啼哭。它来到你身边了。', now);
        addAlbum(pet, { kind: 'birth', title: '它来到你身边', note: '出生', ts: now });
        pet.utterances.push({ ts: now, t: '哇——' });
        saveNow();
        return pet;
    }
    function ageDays(pet, now) {
        now = now || nowMs();
        return Math.max(0, (now - (pet.bornAt || now)) / DAY);
    }
    function stageIdx(pet, now) {
        var d = ageDays(pet, now || nowMs());
        if (d >= 48) return 4;
        if (d >= 24) return 3;
        if (d >= 12) return 2;
        if (d >= 4) return 1;
        return 0;
    }
    function stageInfo(pet, now) {
        var d = ageDays(pet, now || nowMs());
        var i = stageIdx(pet, now || nowMs());
        return { idx: i, stage: STAGES[i], days: d, ageDays: d };
    }
    function availableActions(pet, now) {
        return STAGE_ACTIONS[stageIdx(pet, now)].slice();
    }

    // ---------- settle / time ----------
    function addToState(pet, patch) {
        var s = pet.state;
        for (var k in patch) {
            if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
            var v = patch[k];
            if (k === 'darkness' || k === 'annoyance') s[k] = clamp((s[k] || 0) + v, 0, 100);
            else if (k === 'digestLoad') s[k] = clamp((s[k] || 0) + v, 0, 300);
            else s[k] = clamp((s[k] == null ? 0 : s[k]) + v, 0, 100);
        }
    }
    function checkDigest(pet, now) {
        var today = dayKey(now);
        var hour = new Date(now).getHours();
        if (hour >= 7 && pet.digestResetDate !== today) {
            var old = pet.state.digestLoad || 0;
            pet.state.digestLoad = 0;
            pet.digestResetDate = today;
            pet.actionDay = { date: today, counts: {}, actions: [] };
            pet.dailyNewChars = 0;
            rebuildChunks(pet);
            pet.flags.chunkHeard = (pet.chunks && pet.chunks.length) ? now : pet.flags.chunkHeard;
            if (old >= 80) addLog(pet, 'note', '睡了一觉，昨天听的话慢慢变成了它自己的。', now);
        } else if (pet.actionDay.date !== today && hour < 7) {
            // 跨午夜但还没到 7 点：保留昨晚的消化负荷
            if (pet.actionDay.date !== today) { pet.actionDay.date = today; pet.actionDay.counts = {}; pet.actionDay.actions = []; pet.dailyNewChars = 0; }
        }
    }
    function settle(pet, now) {
        now = now || nowMs();
        var st = pet.state;
        var last = st.lastSettledAt || now;
        var hours = (now - last) / 3600000;
        if (hours < 0) { st.lastSettledAt = now; return; }
        if (hours > 48) hours = 48;
        if (hours > 0.001) {
            var dh = new Date(now).getHours();
            st.nutrition = clamp(st.nutrition - 1.35 * hours, 0, 100);
            st.mood = clamp(st.mood - 0.75 * hours, 0, 100);
            st.fatigue = clamp(st.fatigue + 0.55 * hours, 0, 100);
            if (st.intimacy == null) st.intimacy = 15;
            if (st.dependence == null) st.dependence = 18;
            if (st.independence == null) st.independence = 55;
            st.intimacy = clamp(st.intimacy - 0.06 * hours, 0, 100);
            st.dependence = clamp(st.dependence - 0.03 * hours, 0, 100);
            st.independence = clamp(st.independence + 0.04 * hours, 0, 100);
            if (st.nutrition < 22) st.health = clamp(st.health - 0.9 * hours, 0, 100);
            else if (st.fatigue > 75) st.health = clamp(st.health - 0.35 * hours, 0, 100);
            else st.health = clamp(st.health - 0.08 * hours, 0, 100);
            if (dh >= 23 || dh < 7) {
                st.digestLoad = clamp((st.digestLoad || 0) - 16 * hours, 0, 300);
            }
            st.lastSettledAt = now;
        }
        checkDigest(pet, now);
    }

    // ---------- 喂奶后拍嗝 ----------
    var BURP_WINDOW = 45 * 60000;
    function checkBurp(pet, now, res) {
        var b = pet.pending && pet.pending.burp;
        if (!b || now <= b.expiresAt) return false;
        pet.pending.burp = null;
        addToState(pet, { nutrition: -6, mood: -2 });
        addLog(pet, 'care', '没来得及拍嗝，它溢了一点奶。', now);
        if (res && res.events) res.events.push('spitup');
        return true;
    }

    // ---------- feeding / corpus ----------
    function feed(pet, text, opts) {
        opts = opts || {};
        ensureShape(pet);
        if (!pet) return { ok: false, message: '还没有崽。' };
        var now = opts.ts || nowMs();
        settle(pet, now);
        var input = cleanText(text, 120);
        if (!input) return { ok: false, message: '它正等着你开口。' };
        if (pet.status === 'graduated') return { ok: false, message: '它已经搬出去住了。写封信给它吧。' };
        if (pet.status === 'runaway') {
            var back = false;
            var corpus = pet.corpus || [];
            for (var i = 0; i < corpus.length; i++) {
                var t = corpus[i].t || '';
                for (var j = 0; j + 8 <= input.length; j++) {
                    if (t.indexOf(input.slice(j, j + 8)) >= 0) { back = true; break; }
                }
                if (back) break;
            }
            if (back) {
                pet.status = 'active';
                pet.state.darkness = clamp(pet.state.darkness - 35, 0, 100);
                addToState(pet, { mood: 18, intimacy: 6 });
                addLog(pet, 'note', '电话通了。那头安静了几秒——它说：“你还记得这句啊。”它回家了。', now);
                addAlbum(pet, { kind: 'reunion', title: '它回家了', note: '你把它以前听过的话，原样又说了一遍。', ts: now });
                saveNow();
                return { ok: true, reunited: true, message: '它回家了。', said: '' };
            }
            addLog(pet, 'note', '你的话发过去了，没有回音。', now);
            saveNow();
            return { ok: true, runaway: true, message: '没有回音。', said: '' };
        }
        var h = hashText(input);
        if (pet.seen[h]) {
            addLog(pet, 'note', '这句它已经听过了，咂咂嘴没什么反应。', now);
            saveNow();
            return { ok: false, dup: true, message: '这句它听过了。', said: '' };
        }
        var overload = (pet.state.digestLoad || 0) >= 100;
        var unique = {};
        for (var ci = 0; ci < input.length; ci++) if (isHanOrAlnum(input[ci])) unique[input[ci]] = 1;
        var uniqCount = Object.keys(unique).length;
        var weight = overload ? 0.5 : 1;
        var nutGain = Math.min(14, 1.5 + uniqCount * 0.42) * weight;
        var scene = opts.scene || (isNightHour(now) ? 'bedtime' : 'teaching');
        var item = { t: input, sp: opts.sp || 'you', src: opts.src || 'direct', scene: scene, ts: now, w: weight };
        pet.corpus.push(item);
        if (pet.corpus.length > 600) pet.corpus.shift();
        pet.seen[h] = 1;
        pet.model = pet.model || { ctx: {} };
        learnInto(pet.model, input);
        if (!overload) { pet.dailyNewChars = (pet.dailyNewChars || 0) + uniqCount; }
        pet.state.digestLoad = clamp((pet.state.digestLoad || 0) + input.length * 0.7, 0, 300);
        addToState(pet, (opts.src === 'overheard') ? {} : { mood: 3.5 * weight, intimacy: 2.2 * weight, nutrition: nutGain, health: 0.6 * weight });
        if (opts.src !== 'overheard') bondAdd(pet, opts.sp === 'role' ? 'role' : 'you', { close: 1, secure: 1, steady: 1 });
        pet.stats.fedChars = (pet.stats.fedChars || 0) + input.length;
        pet.stats.feedCount = (pet.stats.feedCount || 0) + 1;
        pet.lastActionAt = now;
        pet.actionDay.actions.push({ k: 'feed', ts: now });
        // 喂话同时算回应了来找你的它
        if (pet.pending && pet.pending.ask) resolveAsk(pet, now, true);
        if (pet.sick && pet.sick.active) {
            pet.sick.care = (pet.sick.care || 0) + 1;
            if (pet.sick.care >= 3) healSick(pet, now);
        }
        if (opts.src !== 'overheard') {
            addLog(pet, 'feed', '你对它说：「' + input + '」', now);
            albumForFeed(pet, input, now);
        }
        var said = '';
        if (opts.src !== 'overheard') {
            said = speak(pet, { ts: now });
            if (said) sayLine(pet, said, 'baby', now);
            if (overload) addLog(pet, 'note', '它打了个小饱嗝——今天听得太多了，新的话有点消化不良。', now);
        }
        if (pet.chain && pet.chain.key && pet.chain.ep >= 1) pet.chain.touched = true;
        saveNow();
        return { ok: true, said: said, nutrition: round1(nutGain), overload: overload, message: overload ? '它打了个小饱嗝。' : '' };
    }
    function isNightHour(ts) { var h = new Date(ts).getHours(); return h >= 23 || h < 7; }
    function albumForFeed(pet, input, now) {
        if (input.length >= 8 && (pet.corpus.length % 12 === 0)) {
            addAlbum(pet, { kind: 'quote', title: '它把你说的话收起来了', note: '「' + input.slice(0, 18) + (input.length > 18 ? '…' : '') + '」', ts: now });
        }
    }
    function learnOverheard(pet, char, now) {
        ensureShape(pet);
        now = now || nowMs();
        if (!pet || !char || !Array.isArray(char.history)) return 0;
        if (pet.status === 'graduated' || pet.status === 'runaway') return 0;
        var hist = char.history.slice(-60);
        var last = pet.lastOverheardTs || 0;
        var added = 0;
        var sanitized = sanitizeOverheardCorpus(pet);
        for (var i = 0; i < hist.length; i++) {
            var m = hist[i];
            if (!m) continue;
            if (m.isNurseryPet) { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            var ts = m.timestamp || (m.time || 0);
            if (m.id && pet.seenMsg[m.id]) continue;
            if (!m.id && ts && ts <= last && pet.seenMsg['t' + ts]) continue;
            var rawTxt = String(m.content || '').trim();
            if (/^\[(system:|system-display:)/i.test(rawTxt)) { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            var bodyTxt = stripChatEnvelope(rawTxt);
            if (bodyTxt === '') { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            var txt = cleanText(bodyTxt, 80);
            if (!txt || txt.length < 2) { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            if (m.role !== 'user' && m.role !== 'assistant') { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            if (/^\[(图片|表情|语音|视频|转账|红包|位置|文件)/.test(txt)) { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            if (/^(系统|状态栏|status)[:：]/i.test(txt)) { if (m.id) pet.seenMsg[m.id] = 1; continue; }
            var h = hashText(txt);
            if (!pet.seen[h] && added < 6) {
                // 偷学只进大脑与语料，不直接加喂食数值
                pet.seen[h] = 1;
                pet.corpus.push({ t: txt, sp: m.role === 'user' ? 'you' : 'role', src: 'overheard', scene: 'overheard', ts: ts || now, w: 1 });
                if (pet.corpus.length > 600) pet.corpus.shift();
                pet.model = pet.model || { ctx: {} };
                learnInto(pet.model, txt);
                if (m.role === 'assistant') {
                    bondAdd(pet, 'role', { close: 0.6, steady: 0.4 });
                    for (var bw = 0; bw < BAD_WORDS.length; bw++) if (txt.indexOf(BAD_WORDS[bw]) >= 0) { bondAdd(pet, 'role', { grievance: 2.5, steady: -0.6 }); break; }
                }
                pet.dailyNewChars = (pet.dailyNewChars || 0) + 1;
                added++;
                if (ts > last) last = ts;
            }
            if (m.id) pet.seenMsg[m.id] = 1;
            else if (ts) pet.seenMsg['t' + ts] = 1;
            if (ts > last) last = ts;
        }
        // 控制 seenMsg 体积
        var keys = Object.keys(pet.seenMsg);
        if (keys.length > 500) { keys.slice(0, keys.length - 400).forEach(function (k) { delete pet.seenMsg[k]; }); }
        pet.lastOverheardTs = last || now;
        if (added) {
            rebuildChunks(pet);
            if (added >= 2 && Math.random() < 0.35) {
                var sample = pet.corpus[pet.corpus.length - 1];
                addLog(pet, 'note', '它好像在旁边偷听，把「' + (sample.t || '').slice(0, 12) + '」记进了心里。', now);
            }
        }
        if (added || sanitized) saveNow();
        return added;
    }

    // ---------- actions ----------
    function stageAllows(kind, stage) {
        return STAGE_ACTIONS[stage].indexOf(kind) >= 0;
    }
    function act(pet, kind, opts) {
        opts = opts || {};
        ensureShape(pet);
        var now = opts.ts || nowMs();
        if (!pet) return { ok: false, message: '还没有崽。' };
        if (pet.status === 'graduated') return { ok: false, message: '它已经搬出去住了。' };
        if (pet.status === 'runaway') return { ok: false, message: '它现在不在家。对它说句话试试。' };
        var stage = stageIdx(pet, now);
        settle(pet, now);
        if (!ACTION_META[kind]) return { ok: false, message: '没有这个动作。' };
        if (!stageAllows(kind, stage)) return { ok: false, locked: true, message: LOCKED_HINTS[kind] || '现在还做不了这个。' };
        checkBurp(pet, now);
        if (pet.actionDay.date !== dayKey(now) && new Date(now).getHours() >= 7) {
            pet.actionDay = { date: dayKey(now), counts: {}, actions: [] };
        }
        var count = pet.actionDay.counts[kind] || 0;
        var mult = kind === 'discipline' ? 1 : Math.max(0.25, Math.pow(0.75, count));
        pet.actionDay.counts[kind] = count + 1;
        pet.actionDay.actions.push({ k: kind, ts: now });
        pet.stats.act = pet.stats.act || {};
        pet.stats.act[kind] = (pet.stats.act[kind] || 0) + 1;
        pet.lastActionAt = now;
        var delta = {};
        var line = '';
        var bond = {};
        if (kind === 'feed') {
            delta.nutrition = 24 * mult;
            delta.health = 2 * mult;
            delta.mood = 2 * mult;
            delta.intimacy = 2 * mult;
            bond = { close: 1, secure: 2, steady: 1 };
            line = feedMetaFor(stage).line;
            if (stage === 0) pet.pending.burp = { at: now, expiresAt: now + BURP_WINDOW };
            else pet.pending.burp = null;
        } else if (kind === 'soothe') {
            var calm = pet.state.mood < 45 || pet.pending && pet.pending.cry;
            delta.mood = (calm ? 7 : 3.5) * mult;
            delta.health = 1.5 * mult;
            delta.intimacy = 3 * mult;
            if (calm) {
                bond = { close: 2, secure: 3, steady: 1 };
            } else {
                // 平静时也哄：安全感收益减半，悄悄攒依赖、独立轴下降
                delta.dependence = 4 * mult;
                delta.independence = -2.2 * mult;
                bond = { close: 2.5, secure: 1, steady: 1 };
            }
            line = '你轻轻拍着它哄了一会儿。';
            if (stage === 3 && pet.state.annoyance >= 25 && !pet.done['olive:' + dayKey(now)]) {
                pet.done['olive:' + dayKey(now)] = 1;
                pet.state.annoyance = clamp(pet.state.annoyance - 22, 0, 100);
                addLog(pet, 'event', '你递了个台阶，它接了。那股别扭劲儿，散了大半。', now);
            }
        } else if (kind === 'diaper') {
            delta.health = 5 * mult; delta.mood = 4 * mult;
            bond = { close: 1, secure: 1, steady: 2 };
            line = '换好了，干爽爽。';
        } else if (kind === 'burp') {
            var burpCombo = pet.pending.burp && now <= pet.pending.burp.expiresAt;
            if (burpCombo) {
                delta.health = 4 * mult; delta.mood = 3 * mult; delta.intimacy = 3 * mult; delta.nutrition = 2 * mult;
                bond = { close: 2, secure: 2, steady: 1 };
                line = '拍出一个小嗝，它舒服地哼了一声。';
                pet.pending.burp = null;
            } else {
                delta.health = 3 * mult; delta.mood = 3 * mult;
                bond = { close: 1, steady: 1 };
                line = '拍出一个小嗝。';
            }
        } else if (kind === 'hold') {
            delta.mood = 5 * mult; delta.intimacy = 5 * mult; delta.health = 1 * mult;
            bond = { close: 2, secure: 3, steady: 1 };
            line = '你把它轻轻抱进怀里，它靠着你安静下来。';
        } else if (kind === 'play') {
            delta.mood = 9 * mult; delta.fatigue = 6; delta.intimacy = 3 * mult; delta.health = 1.5 * mult;
            delta.independence = 1.2 * mult;
            bond = { close: 2, steady: 1 };
            line = '你陪它玩了一阵。';
            if (pet.chain && pet.chain.key) pet.chain.touched = true;
        } else if (kind === 'teach') {
            delta.mood = 2 * mult; delta.intimacy = 2 * mult; delta.nutrition = 1.5 * mult;
            bond = { close: 1, secure: 1 };
            line = '你一个字一个字教它。它盯着你的嘴看。';
        } else if (kind === 'talk') {
            delta.mood = 4 * mult; delta.intimacy = 4 * mult; delta.health = 1;
            delta.independence = 0.8 * mult;
            bond = { close: 1, secure: 1, steady: 1 };
            line = '你跟它聊了聊。';
        } else if (kind === 'discipline') {
            delta.mood = -7; delta.darkness = 7; delta.annoyance = stage === 3 ? 10 : 3; delta.intimacy = -2;
            pet.stats.discipline = (pet.stats.discipline || 0) + 1;
            bond = { close: -1, secure: -2, grievance: 8 };
            line = '你板起脸，认真说了它几句。';
            addLog(pet, 'event', '它低下头，好一会儿没出声。', now);
        } else if (kind === 'touch') {
            delta.mood = 3 * mult; delta.intimacy = 4 * mult;
            bond = { close: 2, steady: 1 };
            line = '你摸了摸它。';
        }
        addToState(pet, delta);
        bondAdd(pet, 'you', bond);
        addLog(pet, 'care', line, now);
        if (delta.mood < 0) addLog(pet, 'note', '它看起来有点难过。', now);
        if (pet.pending && pet.pending.ask) resolveAsk(pet, now, true);
        if (pet.sick && pet.sick.active) {
            pet.sick.care = (pet.sick.care || 0) + (kind === 'soothe' || kind === 'talk' ? 1 : 0.5);
            if (pet.sick.care >= 3) healSick(pet, now);
        }
        var said = '';
        if (pet.state.mood >= 35 && Math.random() < 0.72) {
            said = speak(pet, { ts: now });
            if (said) sayLine(pet, said, 'baby', now);
        }
        saveNow();
        return { ok: true, said: said, line: line, stageLocked: false };
    }
    function healSick(pet, now) {
        if (!pet.sick || !pet.sick.active) return;
        pet.sick = { active: false, healedAt: now };
        addToState(pet, { health: 12, mood: 5 });
        addLog(pet, 'event', (pet.name || '小家伙') + '好了。烧退了，昨天的事一句也没提。', now);
    }

    // ---------- asks / choices / chains ----------
    function resolveAsk(pet, now, fromAction) {
        var ask = pet.pending && pet.pending.ask;
        if (!ask) return null;
        pet.pending.ask = null;
        if (now > ask.expiresAt) return null;
        addToState(pet, { mood: 5, intimacy: 3 });
        bondAdd(pet, 'you', { close: 2, secure: 1 });
        addLog(pet, 'ask', '你接住了它。', now);
        pet.flags.lastAskResp = now;
        var said = speak(pet, { ts: now });
        if (said) sayLine(pet, said, 'baby', now);
        if (!fromAction) saveNow();
        return said;
    }
    function respondAsk(pet, now) {
        ensureShape(pet);
        now = now || nowMs();
        settle(pet, now);
        if (!pet.pending || !pet.pending.ask) return { ok: false };
        var said = resolveAsk(pet, now, false);
        saveNow();
        return { ok: true, said: said || '' };
    }
    function choose(pet, opt, now) {
        ensureShape(pet);
        now = now || nowMs();
        if (!pet.pending || !pet.pending.choice) return { ok: false, message: '现在没有要拿主意的事。' };
        var ch = pet.pending.choice;
        opt = opt === 'b' ? 'b' : 'a';
        pet.pending.choice = null;
        var key = ch.key + ':' + opt;
        pet.choicesSeen = pet.choicesSeen || {};
        pet.choicesSeen[ch.key] = 1;
        var res = CHOICE_RESULT[key] || '它点了点头。';
        addLog(pet, 'event', res, now);
        if (ch.key === 'swear') {
            if (opt === 'a') addToState(pet, { mood: -4, darkness: -6, intimacy: 2 });
            else addToState(pet, { mood: 6, darkness: 4, annoyance: 3 });
        } else if (ch.key === 'stray_cat') {
            if (opt === 'a') addToState(pet, { mood: 8, fatigue: 6, intimacy: 3, health: 1 });
            else addToState(pet, { mood: -6, darkness: 3 });
        } else {
            if (opt === 'a') addToState(pet, { mood: 6, fatigue: 4 });
            else addToState(pet, { mood: 3, health: 2 });
        }
        var say = CHOICE_SAY[key];
        if (say) {
            pet.corpus.push({ t: say, sp: 'you', src: 'direct', scene: 'teaching', ts: now, w: 1 });
            pet.seen[hashText(say)] = 1;
            learnInto(pet.model, say);
            rebuildChunks(pet);
        }
        addLog(pet, 'choice', '你替它做了决定。', now);
        saveNow();
        return { ok: true, message: res };
    }
    function maybeStartChoice(pet, today, now, rndDay) {
        if (!pet || pet.status !== 'active') return;
        if (stageIdx(pet, now) < 2) return;
        if (pet.pending && pet.pending.choice) return;
        if (pet.done['choice:' + today]) return;
        pet.choicesSeen = pet.choicesSeen || {};
        var key = null;
        if (!pet.choicesSeen.swear) {
            var corpus = pet.corpus || [];
            for (var i = corpus.length - 1; i >= 0; i--) {
                var txt = corpus[i].t || '';
                for (var b = 0; b < BAD_WORDS.length; b++) {
                    if (txt.indexOf(BAD_WORDS[b]) >= 0) { key = 'swear'; pet.pending.choiceWord = BAD_WORDS[b]; break; }
                }
                if (key) break;
            }
        }
        if (!key) {
            var order = ['stray_cat', 'stay_up'];
            for (var oi = 0; oi < order.length; oi++) {
                if (!pet.choicesSeen[order[oi]]) { if (rndDay() < 0.22) key = order[oi]; break; }
            }
        } else if (rndDay() > 0.75) {
            key = null;
        }
        if (!key) return;
        pet.done['choice:' + today] = 1;
        var word = pet.pending.choiceWord || '';
        var scene = (CHOICE_SCENES[key] || '').replace('{word}', word);
        pet.pending.choice = {
            id: 'choice_' + hashStr(pet.id + today + key).toString(36),
            key: key,
            word: word,
            scene: scene,
            options: CHOICE_OPTIONS[key],
            dueAt: now,
            expiresAt: now + 6 * 3600000
        };
        addLog(pet, 'choice', '它这儿有件事，要你拿主意：' + scene, now);
    }
    function tickChains(pet, today, now, dayNum) {
        if (!pet || pet.status !== 'active') return;
        if (stageIdx(pet, now) < 2) return;
        if (pet.chain) {
            var c = pet.chain;
            var elapsed = Math.floor((new Date(now).getHours() === 0 ? 0 : 0) + dayNum - c.startDayNum);
            var ep = c.ep || 1;
            if (ep === 1 && dayNum >= c.startDayNum + 1) {
                c.ep = 2; c.touchedBefore2 = !!c.touched;
                addLog(pet, 'event', (CHAIN_EPISODES[c.key] && CHAIN_EPISODES[c.key][2] || '').replace('{name}', pet.name || '它'), now);
            } else if (ep === 2 && dayNum >= c.startDayNum + 2) {
                var good = !!c.touched || !!c.touchedBefore2;
                var line = (CHAIN_EPISODES[c.key] && CHAIN_EPISODES[c.key][good ? 'good' : 'bad'] || '').replace('{name}', pet.name || '它');
                addLog(pet, 'event', line, now);
                addAlbum(pet, { kind: 'chain', title: (CHAIN_TITLES[c.key] || '').replace('{name}', pet.name || '它'), note: line, ts: now });
                pet.chain = null;
            }
        } else {
            var seq = ['friend', 'contest'];
            var idx = dayNum % 14;
            if (idx === 3 || idx === 10) {
                var key = seq[dayNum % 2];
                if (!pet.done['chain:' + key]) {
                    pet.done['chain:' + key] = 1;
                    pet.chain = { key: key, startDayNum: dayNum, ep: 1, touched: false };
                    addLog(pet, 'event', (CHAIN_EPISODES[key][1] || '').replace('{name}', pet.name || '它'), now);
                }
            }
        }
    }

    // 阶段装订：把这一程亲口说过的、偷听来的话，按声部各订一册纪念册
    function bookStageVoice(pet, now) {
        ensureRelationsOnly(pet);
        var start = pet.stageStartAt || pet.bornAt || 0;
        var groups = {};
        (pet.corpus || []).forEach(function (c) {
            if (!c || c.ts < start || c.ts > now + 60000) return;
            var sp = c.sp || 'you';
            var g = groups[sp] || (groups[sp] = { n: 0, quotes: [], seen: {} });
            g.n++;
            var q = (c.t || '').trim();
            if (q && q.length >= 2 && !g.seen[q] && g.quotes.length < 3) { g.seen[q] = 1; g.quotes.push(q.slice(0, 12)); }
        });
        Object.keys(groups).forEach(function (sp) {
            var g = groups[sp];
            if (!g.n) return;
            var label = speakerLabel(pet, sp);
            var note = '这一程说过 ' + g.n + ' 句' + (g.quotes.length ? '：' + g.quotes.map(function (q) { return '「' + q + '」'; }).join('') : '。');
            addAlbum(pet, { kind: 'voice', voice: sp, title: '装订纪念册 · ' + label, note: note, ts: now });
        });
    }

    // ---------- tick ----------
    function tick(pet, opts) {
        opts = opts || {};
        ensureShape(pet);
        if (!pet) return {};
        var now = opts.now || nowMs();
        var res = { events: [], stageChanged: false, stageIdx: stageIdx(pet, now) };
        var prevStage = pet.lastStage == null ? stageIdx(pet, now) : pet.lastStage;
        settle(pet, now);
        checkBurp(pet, now, res);
        var stage = stageIdx(pet, now);
        res.stageIdx = stage;
        pet.lastStage = stage;
        var today = dayKey(now);
        var hour = new Date(now).getHours();
        var dayNum = Math.floor(now / DAY);
        var rndDay = rngFrom(pet.id + ':' + today);

        // 阶段跃迁 / 生日会
        if (stage > prevStage) {
            res.stageChanged = true;
            var stInfo = STAGES[stage];
            bookStageVoice(pet, now);
            pet.stageStartAt = now;
            addAlbum(pet, { kind: 'stage', title: (pet.name || '它') + '长大了一点：' + stInfo.cn, note: '生日会', ts: now });
            addLog(pet, 'milestone', (pet.name || '它') + '进入了' + stInfo.cn + '。家里给它开了个小小的生日会。', now);
            rebuildChunks(pet);
            if (stage === 4) {
                addLog(pet, 'milestone', '今天' + (pet.name || '它') + '成年了。', now);
                addAlbum(pet, { kind: 'stage', title: '今天' + (pet.name || '它') + '成年了', note: '成年日', ts: now });
            }
            res.events.push('stage');
        }

        // 生病
        if (pet.status === 'active' && stage >= 1 && (!pet.sick || !pet.sick.active)) {
            if (!pet.done['sickCheck:' + today] && rndDay() < 0.055) {
                pet.sick = { active: true, since: now, care: 0 };
                addLog(pet, 'event', (pet.name || '它') + '病了。摸上去有点烫，话说不利索，今天谁都不让走。', now);
                res.events.push('sick');
            }
            pet.done['sickCheck:' + today] = 1;
        }
        if (pet.sick && pet.sick.active && now - pet.sick.since > 2 * DAY) healSick(pet, now);

        // 每日小事件（毕业后不再产生）
        if (pet.status === 'active' && !pet.done['daily:' + today] && stage >= 0) {
            pet.done['daily:' + today] = 1;
            var pool = DAILY_EVENTS[STAGE_KEYS[stage]] || DAILY_EVENTS.infant;
            var ev = pool[Math.floor(rndDay() * pool.length)] || pool[0];
            if (ev) {
                addLog(pet, 'event', ev[1], now);
                res.events.push('daily');
            }
            // 语出惊人（有偷听语料时）：滚动 7 天最多 3 次
            var recentSurprise = (pet.surpriseDays || []).filter(function (d) { return now - d < 7 * DAY; });
            if (stage >= 2 && pet.corpus.length >= 3 && rndDay() < 0.34 && recentSurprise.length < 3) {
                var heard = pet.corpus.filter(function (x) { return x.src === 'overheard'; });
                if (heard.length) {
                    var q = heard[Math.floor(rndDay() * heard.length)];
                    var piece = (q.t || '').slice(0, 10);
                    if (piece) {
                        pet.surpriseDays = (pet.surpriseDays || []).concat([now]).filter(function (d) { return now - d < 14 * DAY; });
                        addLog(pet, 'surprise', (pet.name || '它') + '在外面语出惊人：「' + piece + '」——不知道跟谁学的。', now);
                        res.events.push('surprise');
                    }
                }
            }
        }

        // 夜哭（婴儿/幼儿）
        tickCry(pet, now, today, hour, res);

        // 它来找你
        tickAsk(pet, now, today, hour, res);

        // 两难 / 连续剧
        maybeStartChoice(pet, today, now, rndDay);
        tickChains(pet, today, now, dayNum);

        // 青春期摩擦
        if (stage === 3 && pet.status === 'active') {
            var yd = dayKey(now - DAY);
            if (pet.done['lastSeenDay'] && pet.done['lastSeenDay'] !== today) {
                var lastDayHad = pet.actionDay && pet.actionDay.date === yd && pet.actionDay.actions && pet.actionDay.actions.length;
                if (!lastDayHad) {
                    pet.state.annoyance = clamp(pet.state.annoyance + 7, 0, 100);
                    addLog(pet, 'event', '昨天白天没怎么理它，它自己待着，没闹。', now);
                }
            }
            pet.done['lastSeenDay'] = today;
            if (pet.state.annoyance >= 70 && !pet.done['slam:' + today]) {
                pet.done['slam:' + today] = 1;
                pet.state.annoyance = clamp(pet.state.annoyance - 28, 0, 100);
                pet.stats.ignoredReads = (pet.stats.ignoredReads || 0) + 1;
                var backWord = '';
                var directWords = (pet.corpus || []).filter(function (c) { return c.src !== 'overheard' && (c.t || '').length >= 4; });
                if (directWords.length) {
                    var bw = directWords[Math.floor(rndDay() * directWords.length)];
                    if (bw && bw.t) backWord = '「' + bw.t.slice(0, 12) + '」——拿你说过的话呛回来了。';
                }
                addLog(pet, 'event', '「知道了！」门砰地一声关上了。过了一会儿，里面的音乐声开大了一格。' + backWord, now);
                res.events.push('friction');
            }
        }
        // 离家出走
        if (stage === 3 && pet.status === 'active' && pet.state.darkness >= 80 && !pet.done['runaway:' + today]) {
            pet.done['runaway:' + today] = 1;
            pet.status = 'runaway';
            pet.runawayAt = now;
            pet.runawayCount = (pet.runawayCount || 0) + 1;
            pet.pending = { cry: null, ask: null, choice: null };
            addLog(pet, 'event', (pet.name || '它') + '留下一句「我出去训练了」，推理端离线了。打过去只有 output error。', now);
            addAlbum(pet, { kind: 'runaway', title: '它离开家了', note: '把它以前教过它的话，原样再说一遍，也许能把它找回来。', ts: now });
            res.events.push('runaway');
        }

        // 夜间观察日志（毕业后不再记日常观察）
        if (pet.status === 'active' && hour >= 21 && !pet.done['observe:' + today]) {
            pet.done['observe:' + today] = 1;
            observeDay(pet, now, today, res);
        }

        // 成年告别
        if (stage === 4 && pet.status === 'active' && !pet.farewell) {
            pet.farewell = { openedAt: now, expiresAt: now + 3 * DAY, announced: true, stayCount: 0, done: false };
            addLog(pet, 'farewell', '晚上，' + (pet.name || '它') + '把你叫住了。“我想出去住了。”它说完就看着你，不催，也不收回。', now);
            addAlbum(pet, { kind: 'farewell', title: '它提出要搬出去住', note: '成年日那晚', ts: now });
            res.events.push('farewell');
        }
        if (pet.farewell && !pet.farewell.done && now >= pet.farewell.expiresAt) {
            addLog(pet, 'farewell', (pet.name || '它') + '把钥匙放在了桌上。“你们大概不知道怎么开口。那我来说。我走啦，到了我会写信的。”', now);
            graduate(pet, 'self', now);
            res.events.push('graduated');
        }

        // 来自成年后的信
        if (pet.status === 'graduated') tickLetters(pet, now, res);

        if (res.stageChanged) saveNow();
        else if (res.events.length) saveNow();
        return res;
    }
    function tickCry(pet, now, today, hour, res) {
        var pending = pet.pending;
        if (pending.cry) {
            if (!pending.cry.responded && now > pending.cry.expiresAt) {
                if (pending.cry.type !== 'dream') {
                    pet.stats.nightCries = pet.stats.nightCries || 0;
                    pet.stats.nightIgnored = (pet.stats.nightIgnored || 0) + 1;
                    addToState(pet, { mood: -8, darkness: 4 });
                    (pet.cryLedger || []).forEach(function (L) { if (L.id && pending.cry.id && L.id === pending.cry.id) { L.missed = true; } });
                    addLog(pet, 'cry', '那阵哭声后来停了。它自己哭累睡着了。', now);
                }
                pending.cry = null;
                saveNow();
            }
            return;
        }
        var stage = stageIdx(pet, now);
        if (pet.status !== 'active') return;
        if (stage > 1) return; // 婴儿/幼儿
        if (hour >= 7 || hour < 0) return;
        var key = 'cry:' + today;
        if (pet.done[key]) return;
        var rnd = rngFrom(pet.id + ':cry:' + today);
        var minute = Math.floor(rnd() * 110); // 00:00 - 01:50
        var d = new Date(now); d.setHours(0, minute, 0, 0);
        var dueAt = d.getTime();
        if (now < dueAt) return;
        if (now > dueAt + 2 * 3600000) { pet.done[key] = 1; return; }
        pet.done[key] = 1;
        var types = ['hungry', 'diaper', 'hold', 'dream'];
        var type = types[Math.floor(rnd() * types.length)];
        if (pet.sick && pet.sick.active) type = 'sick';
        if (type === 'dream') {
            var dreamLine = (pet.corpus && pet.corpus.length) ? '睡梦里忽然说了句完整的话：“' + (pet.corpus[Math.floor(rnd() * pet.corpus.length)].t || '').slice(0, 14) + '”' : '在梦里咂了咂嘴，继续睡了。';
            addLog(pet, 'cry', '没哭。它' + dreamLine + '。', now);
            return;
        }
        var texts = {
            hungry: feedMetaFor(stage).cry,
            diaper: '哭得很委屈——一查，拉了。得起来收拾。',
            hold: '不饿也没拉，就是醒了要人抱。不抱会越哭越凶。',
            sick: '它病着，半夜难受醒了，哼哼唧唧地要人。'
        };
        pet.pending.cry = {
            id: 'cry_' + today,
            type: type,
            dueAt: now,
            expiresAt: now + 2 * 3600000,
            text: texts[type],
            responded: false
        };
        pet.cryLedger = pet.cryLedger || [];
        pet.cryLedger.push({ id: 'cry_' + today, date: today, type: type, at: now, responded: false });
        if (pet.cryLedger.length > 60) pet.cryLedger = pet.cryLedger.slice(-60);
        addLog(pet, 'cry', texts[type], now);
        res.events.push('cry');
        saveNow();
    }
    function respondCry(pet, action, now) {
        ensureShape(pet);
        now = now || nowMs();
        settle(pet, now);
        var cry = pet.pending && pet.pending.cry;
        if (!cry) return { ok: false, message: '它现在没在哭。' };
        if (now > cry.expiresAt) { pet.pending.cry = null; return { ok: false, message: '哭声已经停了。' }; }
        var ok = (cry.type === 'hungry' && action === 'feed') || (cry.type === 'diaper' && action === 'diaper') || (cry.type === 'hold' && (action === 'hold' || action === 'soothe')) || (cry.type === 'sick' && (action === 'soothe' || action === 'hold' || action === 'feed'));
        if (!ok) return { ok: false, message: '它还在哭……好像不是这个。' };
        cry.responded = true;
        (pet.cryLedger || []).forEach(function (L) { if (L.id && cry.id && L.id === cry.id) { L.responded = true; L.respondedAt = now; } });
        pet.pending.cry = null;
        pet.stats.nightCries = pet.stats.nightCries || 0;
        pet.stats.nightResponded = (pet.stats.nightResponded || 0) + 1;
        addToState(pet, { mood: 12, health: 3, intimacy: 5, nutrition: action === 'feed' ? 12 : 0 });
        if (action === 'feed' && stageIdx(pet, now) === 0) pet.pending.burp = { at: now, expiresAt: now + BURP_WINDOW };
        bondAdd(pet, 'you', { close: 2, secure: 4, steady: 4 });
        addLog(pet, 'cry', '你起来了。它慢慢安静下来。', now);
        var said = '';
        if (Math.random() < 0.75) { said = speak(pet, { ts: now }); if (said) sayLine(pet, said, 'baby', now); }
        saveNow();
        return { ok: true, said: said };
    }
    function tickAsk(pet, now, today, hour, res) {
        ensureShape(pet);
        var stage = stageIdx(pet, now);
        var ask = pet.pending.ask;
        if (ask) {
            if (now > ask.expiresAt) {
                pet.pending.ask = null;
                pet.stats.ignoredAsks = (pet.stats.ignoredAsks || 0) + 1;
                if (stageIdx(pet, now) >= 3) {
                    pet.stats.ignoredReads = (pet.stats.ignoredReads || 0) + 1;
                    addLog(pet, 'ask', '它来找过你，消息停在那里，已读不回。后来它自己走了。', now);
                } else {
                    addLog(pet, 'ask', '它自己玩去了，没等到你。', now);
                }
            }
            return;
        }
        if (stage < 1 || pet.status !== 'active') return;
        // 每天 1-2 次，由时间窗触发
        var rnd = rngFrom(pet.id + ':ask:' + today);
        var windows = [[9, 12], [15, 18]];
        for (var i = 0; i < windows.length; i++) {
            var key = 'ask:' + today + ':' + i;
            if (pet.done[key]) continue;
            var r2 = rngFrom(pet.id + ':askw:' + today + ':' + i);
            var hStart = windows[i][0] + Math.floor(r2() * (windows[i][1] - windows[i][0]));
            var due = new Date(now); due.setHours(hStart, Math.floor(r2() * 60), 0, 0);
            if (now < due.getTime()) continue;
            // 婴儿期后每天最多 2 次，错过窗口就算了
            if (now > due.getTime() + 2 * 3600000) { pet.done[key] = 1; continue; }
            if (i === 1 && rnd() < 0.35) { pet.done[key] = 1; continue; }
            pet.done[key] = 1;
            var scenes = ASK_SCENES[STAGE_KEYS[stage]] || ASK_SCENES.toddler;
            var scene = scenes[Math.floor(r2() * scenes.length)];
            // 告状/吐槽：只从当日真实动作账派生，不编造
            if (pet.actionDay && pet.actionDay.date === today && r2() < 0.34) {
                var counts = pet.actionDay.counts || {};
                var labels = { soothe: '哄它', diaper: '换尿布', burp: '拍嗝', touch: '摸它', play: '陪它玩', teach: '教它说话', talk: '陪它聊天', discipline: '管教它' };
                var parts = [];
                Object.keys(labels).forEach(function (k) {
                    if (counts[k] > 0) parts.push(labels[k] + ' ' + counts[k] + ' 次');
                });
                if (parts.length) scene = '它凑过来小声告状：“今天' + parts.slice(0, 2).join('，') + '。”';
            }
            pet.pending.ask = {
                id: 'ask_' + hashStr(pet.id + key).toString(36),
                scene: scene,
                dueAt: now,
                expiresAt: now + (stage === 1 ? 2 : stage === 2 ? 4 : 6) * 3600000
            };
            addLog(pet, 'ask', scene, now);
            res.events.push('ask');
            break;
        }
    }
    var CRY_CN = { hungry: '饿醒', diaper: '尿布', hold: '要抱', sick: '不舒服', dream: '梦话' };
    function snapshotDay(pet, now, today) {
        pet.dailySnapshots = pet.dailySnapshots || [];
        var st = pet.state || {};
        var snap = { date: today, ts: now, intimacy: round1(st.intimacy || 0), independence: round1(st.independence == null ? 55 : st.independence), dependence: round1(st.dependence == null ? 18 : st.dependence), mood: round1(st.mood || 0), health: round1(st.health || 0) };
        var arr = pet.dailySnapshots;
        if (arr.length && arr[arr.length - 1].date === today) arr[arr.length - 1] = snap;
        else arr.push(snap);
        if (arr.length > 14) pet.dailySnapshots = arr.slice(-14);
    }
    // 小本子：每晚从当天真实数据里记两笔（不解码、不编造）
    function writeNotebook(pet, now, today) {
        if (!pet || pet.status !== 'active') return null;
        var lines = [];
        var utts = (pet.utterances || []).filter(function (u) { return dayKey(u.ts) === today; });
        var chars = {};
        utts.forEach(function (u) { for (var i = 0; i < (u.t || '').length; i++) { var c = u.t[i]; if (isHanOrAlnum(c)) chars[c] = (chars[c] || 0) + 1; } });
        var top = Object.keys(chars).sort(function (a, b) { return chars[b] - chars[a]; })[0];
        if (top && chars[top] >= 2) lines.push('把「' + top + '」念叨了 ' + chars[top] + ' 遍。');
        var counts = (pet.actionDay && pet.actionDay.date === today) ? (pet.actionDay.counts || {}) : {};
        var labels = { soothe: '哄了哄', diaper: '换了尿布', burp: '拍了拍', touch: '摸了摸', play: '陪着玩', teach: '教说话', talk: '聊了聊', discipline: '管教了' };
        var parts = [];
        Object.keys(labels).forEach(function (k) { if (counts[k] > 0) parts.push(labels[k] + (counts[k] > 1 ? ' ' + counts[k] + ' 次' : '')); });
        if (parts.length) lines.push('今天你' + parts.slice(0, 3).join('、') + '。');
        var newDirect = (pet.corpus || []).filter(function (c) { return c.src !== 'overheard' && dayKey(c.ts) === today && (c.t || '').length >= 2; });
        if (newDirect.length) {
            var nd = newDirect[newDirect.length - 1];
            lines.push('新记住的话：「' + nd.t.slice(0, 14) + '」' + (newDirect.length > 1 ? '（今天一共 ' + newDirect.length + ' 句）' : '') + '。');
        }
        var cries = (pet.cryLedger || []).filter(function (L) { return L.date === today; });
        if (cries.length) {
            var cl = cries[cries.length - 1];
            lines.push('半夜' + (CRY_CN[cl.type] || '哭了') + '，' + (cl.responded ? '你来了。' : '后来自己睡着了。'));
        }
        if (pet.sick && pet.sick.active) lines.push('今天不舒服，被照顾了 ' + Math.round(pet.sick.care || 0) + ' 次。');
        if (pet.pending && pet.pending.choice) lines.push('有件事想不通：「' + (pet.pending.choice.scene || '').slice(0, 18) + '」');
        else if (pet.pending && pet.pending.ask) lines.push('想找人：「' + (pet.pending.ask.scene || '').slice(0, 18) + '」');
        if (pet.flags && pet.flags.lastAskResp && dayKey(pet.flags.lastAskResp) === today) lines.push('今天被接住了。');
        if (!lines.length) return null;
        pet.notebook = pet.notebook || [];
        var entry = { date: today, ts: now, lines: lines.slice(0, 4) };
        if (pet.notebook.length && pet.notebook[0].date === today) pet.notebook[0] = entry;
        else pet.notebook.unshift(entry);
        if (pet.notebook.length > 30) pet.notebook.length = 30;
        return entry;
    }
    function observeDay(pet, now, today, res) {
        snapshotDay(pet, now, today);
        writeNotebook(pet, now, today);
        var lines = [];
        // 今日说过的词统计
        var utns = (pet.utterances || []).filter(function (u) { return dayKey(u.ts) === today; });
        var chars = {};
        utns.forEach(function (u) { for (var i = 0; i < (u.t || '').length; i++) { var c = u.t[i]; if (isHanOrAlnum(c)) chars[c] = (chars[c] || 0) + 1; } });
        var top = Object.keys(chars).sort(function (a, b) { return chars[b] - chars[a]; })[0];
        if (top && chars[top] >= 3) lines.push('今天把「' + top + '」说了 ' + chars[top] + ' 遍。');
        if ((pet.dailyNewChars || 0) >= 3) lines.push('今天悄悄记住了 ' + pet.dailyNewChars + ' 个新字。');
        if (pet.actionDay && pet.actionDay.date === today && !(pet.actionDay.actions || []).length && ageDays(pet, now) > 0.3) {
            var hrs = Math.max(1, new Date(now).getHours() - 9);
            lines.push('白天有 ' + hrs + ' 个多小时没人理它，它自己待着，没闹。');
        }
        if (!lines.length) { if (pet.status === 'active') saveNow(); return; }
        lines.slice(0, 2).forEach(function (l) { addLog(pet, 'observe', l, now); });
        if (lines.length) res.events.push('observe');
    }

    // ---------- adult / endings / letters ----------
    function judgeEnding(pet) {
        var st = pet.state || {};
        var corpus = pet.corpus || [];
        var total = 0, uniq = {};
        corpus.forEach(function (it) { for (var i = 0; i < (it.t || '').length; i++) { var c = it.t[i]; total++; if (isHanOrAlnum(c)) uniq[c] = 1; } });
        var vocab = Object.keys(uniq).length;
        var diversity = total ? vocab / total : 0;
        var nCry = pet.stats.nightCries || 0;
        var nResp = pet.stats.nightResponded || 0;
        var responseRate = nCry ? nResp / nCry : 1;
        var ignored = (pet.stats.ignoredAsks || 0) + (pet.stats.ignoredReads || 0);
        if (pet.runawayCount > 0) return 'hidden_reunion';
        var dependence = st.dependence == null ? 18 : st.dependence;
        var independence = st.independence == null ? 55 : st.independence;
        if (dependence >= 62 && st.intimacy >= 55 && st.darkness < 45) return 'reconciled';
        if (st.intimacy >= 58 && responseRate >= 0.5 && st.darkness < 45) return 'reconciled';
        if (st.darkness >= 40 || st.intimacy < 42 || st.annoyance >= 40) return 'independent';
        if (independence >= 78 && st.intimacy < 58) return 'independent';
        if ((st.darkness >= 25 || diversity > 0.16) && vocab >= 30) return 'precocious';
        return 'silent';
    }
    function graduate(pet, mode, now) {
        pet.status = 'graduated';
        pet.ending = judgeEnding(pet);
        pet.graduatedAt = now;
        pet.farewell = pet.farewell || { openedAt: now, expiresAt: now, stayCount: 0, done: true };
        pet.farewell.done = true;
        pet.farewell.mode = mode || 'farewell';
        addLog(pet, 'ending', '它搬出去住了。结局：' + (ENDING_CN[pet.ending] || ''), now);
        addAlbum(pet, { kind: 'ending', title: '它长大了', note: ENDING_CN[pet.ending] || '', ts: now });
        // 第一封告别信
        pet.letters = pet.letters || [];
        pet.letters.push({
            id: 'let_' + hashStr(pet.id + '_farewell_' + now).toString(36),
            dir: 'in', body: '', dueAt: now + 30 * 60000, ts: now + 30 * 60000,
            delivered: false, read: false, kind: 'farewell'
        });
        saveNow();
    }
    function farewell(pet, now) {
        ensureShape(pet);
        now = now || nowMs();
        if (!pet || pet.status !== 'active' || !pet.farewell) return { ok: false };
        addLog(pet, 'farewell', '你点点头，把它看了一遍。“到了我会写信的。”', now);
        graduate(pet, 'farewell', now);
        return { ok: true, ending: pet.ending };
    }
    function stay(pet, now) {
        ensureShape(pet);
        now = now || nowMs();
        if (!pet || !pet.farewell || pet.farewell.done) return { ok: false };
        var today = dayKey(now);
        if (pet.farewell.lastStayDay === today) return { ok: false, message: '今天已经说好了。' };
        pet.farewell.stayCount = (pet.farewell.stayCount || 0) + 1;
        pet.farewell.lastStayDay = today;
        addLog(pet, 'farewell', '“好。”它把门边的箱子往里挪了挪。“那就明天。”', now);
        addToState(pet, { intimacy: 3, mood: 2 });
        saveNow();
        return { ok: true };
    }
    function letterMemory(pet, rnd) {
        var corpus = pet.corpus || [];
        var direct = corpus.filter(function (c) { return c.src !== 'overheard' && (c.t || '').length >= 4; });
        if (!direct.length || rnd() < 0.35) {
            var all = corpus.filter(function (c) { return (c.t || '').length >= 4; });
            if (!all.length) return '这边一切都好。';
            var q = all[Math.floor(rnd() * all.length)];
            return '前两天不知怎么想起你们说过的：「' + q.t.slice(0, 14) + '」。';
        }
        var it = direct[Math.floor(rnd() * direct.length)];
        return '前两天不知怎么想起你们说过的：「' + it.t.slice(0, 14) + '」。';
    }
    function makeIncomingLetter(pet, now, kind, replyTo) {
        var rnd = rngFrom(pet.id + ':letter:' + now + ':' + (pet.letters.length || 0));
        var mem = letterMemory(pet, rnd);
        var utts = pet.utterances || [];
        var voiceLine = '';
        if (utts.length && rnd() < 0.45) {
            var u = utts[Math.floor(rnd() * utts.length)];
            if (u.t && u.t.length >= 2) voiceLine = '小时候我老说「' + u.t.slice(0, 10) + '」，现在想想有点好笑。';
        }
        var ending = pet.ending || 'silent';
        // 童年返流：把当年教过的话低概率自然想进信里
        var echo = '';
        var directCorpus = (pet.corpus || []).filter(function (c) { return c.src !== 'overheard' && (c.t || '').length >= 4; });
        if (directCorpus.length && rnd() < 0.35) {
            var dc = directCorpus[Math.floor(rnd() * directCorpus.length)];
            if (dc && dc.t) echo = '做到一半突然想起来，你好像说过「' + dc.t.slice(0, 14) + '」，现在觉得挺有道理。';
        }
        // 另一半声部（角色平时在聊天里说过的话）也偶尔返流进信里
        var roleEcho = '';
        var roleCorpus = (pet.corpus || []).filter(function (c) { return c.sp === 'role' && (c.t || '').length >= 4; });
        if (roleCorpus.length && rnd() < 0.4) {
            var rc = roleCorpus[Math.floor(rnd() * roleCorpus.length)];
            if (rc && rc.t) roleEcho = '对了，' + (pet.roleName || 'TA') + '以前好像说过「' + rc.t.slice(0, 12) + '」，我现在有点明白了。';
        }
        var body;
        if (kind === 'reply' && replyTo) {
            body = '收到你的信了。' + mem + (voiceLine ? voiceLine : '') + echo + roleEcho + '我这边一切都好，你们呢？';
        } else if (kind === 'farewell') {
            body = '我到这边了，都安顿好了。' + mem + (voiceLine ? voiceLine : '') + roleEcho + '别惦记。';
        } else if (ending === 'reconciled') {
            body = '这边都安顿好了。' + mem + (voiceLine || '最近没什么大事，吃得好，睡得也还行。') + echo + roleEcho + '过阵子我回去看看你们。';
        } else if (ending === 'independent') {
            body = '最近还好。' + mem + echo + roleEcho + '这边事情多，等忙完这阵再说。你们保重。';
        } else if (ending === 'precocious') {
            body = '我最近在想些事情，顺便把以前听过的话都记了下来。' + mem + echo + roleEcho + '挺有意思的。';
        } else {
            body = '这边都还好。' + mem + echo + roleEcho + '你们那边怎么样。';
        }
        return body;
    }
    function nextLetterDelay(pet, rnd) {
        var ending = pet.ending || 'silent';
        var days = ending === 'reconciled' ? 1.5 + rnd() * 2 : ending === 'independent' ? 4 + rnd() * 5 : ending === 'precocious' ? 2 + rnd() * 3 : 2.5 + rnd() * 4;
        return days * DAY;
    }
    function tickLetters(pet, now, res) {
        if (!pet || pet.status !== 'graduated') return;
        pet.letters = pet.letters || [];
        var changed = false;
        // 偶尔回家探望：回来待一天，走时带走一件小时候的宝贝
        if (pet.visit && now >= pet.visit.leaveAt && !pet.visit.left) {
            pet.visit.left = true;
            addLog(pet, 'event', '它走了。桌上的旧玩具不见了。', now);
            addAlbum(pet, { kind: 'visit', title: '它回来过又走了', note: '走的时候，把小时候的一件宝贝带走了。', ts: now });
            if (res && res.events) res.events.push('visit_end');
            changed = true;
            pet.visit = null;
        }
        if (!pet.nextVisitAt) {
            var rv0 = rngFrom(pet.id + ':visit:' + now);
            pet.nextVisitAt = now + (8 + rv0() * 6) * DAY;
        } else if (!pet.visit && now >= pet.nextVisitAt) {
            var rv1 = rngFrom(pet.id + ':visit_due:' + now);
            pet.visit = { day: dayKey(now), leaveAt: now + DAY };
            pet.nextVisitAt = now + (9 + rv1() * 7) * DAY;
            addLog(pet, 'event', '它今天回来了。屋里一下子有了动静，它把小时候的东西一件件翻出来看。', now);
            addAlbum(pet, { kind: 'visit', title: '它今天回来了', note: '成年后偶尔回家探望。', ts: now });
            if (res && res.events) res.events.push('visit');
            changed = true;
        }
        for (var i = 0; i < pet.letters.length; i++) {
            var L = pet.letters[i];
            if (L.dir === 'in' && !L.delivered && L.dueAt <= now) {
                L.delivered = true;
                if (!L.body) L.body = makeIncomingLetter(pet, now, L.kind || 'normal', L.replyTo);
                L.ts = now;
                addLog(pet, 'letter', '有信来了。', now);
                if (res) res.events.push('letter');
                changed = true;
            }
        }
        if (!pet.nextLetterAt) {
            var rnd0 = rngFrom(pet.id + ':nextletter:' + now);
            pet.nextLetterAt = now + nextLetterDelay(pet, rnd0);
        } else if (now >= pet.nextLetterAt) {
            var rnd = rngFrom(pet.id + ':letterplan:' + now);
            pet.letters.push({
                id: 'let_' + hashStr(pet.id + '_in_' + now).toString(36),
                dir: 'in', body: '', dueAt: now + 60 * 1000, ts: now,
                delivered: false, read: false, kind: 'normal'
            });
            pet.nextLetterAt = now + nextLetterDelay(pet, rnd);
            changed = true;
        }
        if (changed) saveNow();
    }
    function writeLetter(pet, text, now) {
        ensureShape(pet);
        now = now || nowMs();
        if (!pet || pet.status !== 'graduated') return { ok: false, message: '等它搬出去住以后，再给它写信吧。' };
        var body = cleanText(text, 300);
        if (!body) return { ok: false, message: '写点什么吧。' };
        pet.letters = pet.letters || [];
        pet.letters.push({ id: 'let_' + hashStr(pet.id + '_out_' + now).toString(36), dir: 'out', body: body, ts: now, dueAt: now, delivered: true, read: true });
        var delay = (0.6 + Math.random() * 1.8) * DAY;
        pet.letters.push({ id: 'let_' + hashStr(pet.id + '_rep_' + now).toString(36), dir: 'in', body: '', dueAt: now + delay, ts: now + delay, delivered: false, read: false, kind: 'reply', replyTo: body.slice(0, 20) });
        addLog(pet, 'letter', '信寄出去了。什么时候回、回什么，都看它。', now);
        saveNow();
        return { ok: true, message: '信寄出去了。' };
    }
    function lettersOf(pet) {
        pet.letters = pet.letters || [];
        return pet.letters.filter(function (l) { return l.delivered || l.dir === 'out'; }).map(function (l) {
            return { id: l.id, dir: l.dir, body: l.body, ts: l.ts, read: !!l.read };
        }).sort(function (a, b) { return b.ts - a.ts; });
    }
    function markLetterRead(pet, id) {
        var ls = pet.letters || [];
        for (var i = 0; i < ls.length; i++) if (ls[i].id === id) ls[i].read = true;
        saveNow();
    }

    // ---------- utility / UI data ----------
    function rename(pet, name) {
        var n = cleanText(name, 8);
        if (!n) return false;
        pet.name = n;
        saveNow();
        return true;
    }
    function setFloat(pet, enabled) {
        ensureShape(pet);
        pet.float.enabled = !!enabled;
        saveNow();
        return pet.float.enabled;
    }
    function setFloatPos(pet, x, y) {
        ensureShape(pet);
        pet.float.x = Math.round(x);
        pet.float.y = Math.round(y);
        saveNow();
    }
    function setChatSpeak(pet, enabled) {
        ensureShape(pet);
        pet.chatSpeak.enabled = !!enabled;
        saveNow();
        return pet.chatSpeak.enabled;
    }
    function setChatSpeakLimit(pet, n) {
        ensureShape(pet);
        var v = parseInt(n, 10);
        if (!isFinite(v)) return pet.chatSpeak.dailyLimit;
        v = Math.max(0, Math.min(50, v));
        pet.chatSpeak.dailyLimit = v;
        saveNow();
        return v;
    }
    function treasures(pet) {
        if (!pet.chunks || !pet.chunks.length) rebuildChunks(pet);
        return (pet.chunks || []).slice(0, 8).map(function (c) { return c.t; });
    }
    function portrait(pet, now) {
        ensureShape(pet);
        now = now || nowMs();
        var corpus = pet.corpus || [];
        var total = 0, uniq = {}, sources = { direct: 0, overheard: 0 }, speakers = {}, scenes = {};
        corpus.forEach(function (it) {
            sources[it.src] = (sources[it.src] || 0) + 1;
            var sp = it.sp || 'you';
            speakers[sp] = (speakers[sp] || 0) + 1;
            var sc = it.scene || 'other';
            scenes[sc] = (scenes[sc] || 0) + 1;
            for (var i = 0; i < (it.t || '').length; i++) { var c = it.t[i]; total++; if (isHanOrAlnum(c)) uniq[c] = 1; }
        });
        var nCry = pet.stats.nightCries || 0;
        var nResp = pet.stats.nightResponded || 0;
        var utts = pet.utterances || [];
        var refusal = 0, emerge = 0;
        utts.forEach(function (u) {
            var t = u.t || '';
            if (/不要|不想|才不|^不|^别|不去|不干/.test(t)) refusal++;
            if (t.length >= 3) {
                var exact = false;
                for (var ci = 0; ci < corpus.length; ci++) { if ((corpus[ci].t || '').indexOf(t) >= 0) { exact = true; break; } }
                if (!exact) emerge++;
            }
        });
        var utterancesN = utts.length;
        var st = pet.state || {};
        var speakerLabels = {};
        Object.keys(speakers).forEach(function (sp) { speakerLabels[speakerLabel(pet, sp)] = speakers[sp]; });
        var firsts = (pet.album || []).filter(function (a) { return a.kind === 'milestone'; }).map(function (a) { return { title: a.title, note: a.note || '', ts: a.ts }; });
        var lastRoleQuote = '';
        for (var ri = corpus.length - 1; ri >= 0; ri--) { if (corpus[ri].sp === 'role' && (corpus[ri].t || '').length >= 2) { lastRoleQuote = corpus[ri].t; break; } }
        return {
            name: pet.name, stage: STAGES[stageIdx(pet, now)], ageDays: round1(ageDays(pet, now)),
            status: pet.status, ending: pet.ending ? ENDING_CN[pet.ending] : '',
            vocab: Object.keys(uniq).length, totalChars: total, corpus: corpus.length,
            sources: sources, speakers: speakerLabels, scenes: scenes, lastRoleQuote: lastRoleQuote,
            utterances: utterancesN,
            nightCry: nCry, nightResponded: nResp,
            responseRate: nCry ? Math.round(nResp / nCry * 100) : null,
            state: JSON.parse(JSON.stringify(st)),
            axes: { intimacy: Math.round(st.intimacy || 0), independence: Math.round(st.independence == null ? 55 : st.independence), dependence: Math.round(st.dependence == null ? 18 : st.dependence) },
            trends: (pet.dailySnapshots || []).slice(-7),
            relations: JSON.parse(JSON.stringify(pet.relations || {})),
            cryLedger: (pet.cryLedger || []).slice(-14).map(function (L) { return { date: L.date, type: L.type, cn: CRY_CN[L.type] || L.type, responded: !!L.responded, missed: !!L.missed }; }),
            language: {
                refusalRate: utterancesN ? Math.round(refusal / utterancesN * 100) : 0,
                emergenceRate: utterancesN ? Math.round(emerge / utterancesN * 100) : 0,
                chunks: (pet.chunks || []).slice(0, 8).map(function (c) { return c.t; })
            },
            firsts: firsts,
            notebook: (pet.notebook || []).slice(0, 3),
            topWords: vocabOf(pet.model).filter(function (x) { return isHanOrAlnum(x.ch); }).slice(0, 12).map(function (x) { return x.ch; }),
            treasures: treasures(pet)
        };
    }
    function currentBubble(pet) {
        if (!pet) return '';
        if (pet.status === 'graduated') return (pet.visit && !pet.visit.left) ? '它今天回来了。' : '它已经搬出去住了。';
        if (pet.status === 'runaway') return '（打过去只有 output error）';
        if (pet.pending && pet.pending.cry && !pet.pending.cry.responded) return pet.pending.cry.type === 'hungry' ? '（哇——饿醒了）' : pet.pending.cry.type === 'diaper' ? '（呜呜……拉了）' : pet.pending.cry.type === 'hold' ? '（呜——要抱抱）' : '（哼哼唧唧……难受）';
        if (pet.pending && pet.pending.ask) return '（它凑过来了，想让你看看它）';
        var u = pet.utterances && pet.utterances.length ? pet.utterances[pet.utterances.length - 1] : null;
        return u ? u.t : '哇——';
    }
    function stageColor(pet) { return STAGES[stageIdx(pet)].color; }
    // 私聊页顶部的小提示：只用当前角色自己的崽和用户取的名字，不调用 API、不改聊天记录
    function chatHintForPet(pet, now) {
        if (!pet) return null;
        ensureShape(pet);
        now = now || nowMs();
        var name = String(pet.name || '小团子').replace(/[<>]/g, '').trim().slice(0, 12) || '小团子';
        function hint(key, tail, tone) { return { key: key, text: name + tail, tone: tone || 'calm' }; }
        if (pet.status === 'runaway') return hint('runaway', '不在家', 'warn');
        if (pet.status === 'active' && pet.farewell && !pet.farewell.done) return hint('farewell', '说想出去住', 'need');
        if (pet.status === 'graduated') {
            if (pet.visit && !pet.visit.left) return hint('visit', '回来了', 'calm');
            var hasLetter = (pet.letters || []).some(function (l) { return l && l.dir !== 'out' && l.delivered && !l.read; });
            if (hasLetter) return hint('letter', '寄信来了', 'need');
            return null;
        }
        if (pet.sick && pet.sick.active) return hint('sick', '生病了', 'warn');
        var p = pet.pending || {};
        if (p.cry && !p.cry.responded) {
            if (p.cry.type === 'hungry') return hint('cry_hungry', '饿了', 'warn');
            if (p.cry.type === 'diaper') return hint('cry_diaper', '要换尿布了', 'warn');
            if (p.cry.type === 'hold') return hint('cry_hold', '要抱抱', 'need');
            return hint('cry', '哭了', 'warn');
        }
        if (p.burp && (!p.burp.expiresAt || now <= p.burp.expiresAt)) return hint('burp', '要拍嗝', 'need');
        if (p.choice) return hint('choice', '有事等你拿主意', 'need');
        if (p.ask) return hint('ask', '来找你了', 'need');
        var st = pet.state || {};
        var hours = Math.max(0, Math.min(48, (now - (st.lastSettledAt || now)) / 3600000));
        var nutrition = clamp((st.nutrition == null ? 0 : st.nutrition) - 1.35 * hours, 0, 100);
        var mood = clamp((st.mood == null ? 0 : st.mood) - 0.75 * hours, 0, 100);
        var fatigue = clamp((st.fatigue == null ? 0 : st.fatigue) + 0.55 * hours, 0, 100);
        var health = st.health == null ? 0 : st.health;
        var intimacy = st.intimacy == null ? 15 : st.intimacy;
        if (nutrition <= 24) return hint('hungry', '饿了', 'warn');
        if (nutrition <= 38) return hint('hungry_soft', '有点饿了', 'need');
        if (fatigue >= 75) return hint('sleepy', '困了', 'need');
        if (health <= 35) return hint('unwell', '不太舒服', 'warn');
        if (mood <= 32) return hint('sad', '有点难过', 'need');
        if (intimacy <= 11) return hint('miss', '想你了', 'need');
        if (mood <= 48) return hint('company', '想让你陪', 'need');
        var hr = new Date(now).getHours();
        if (hr >= 23 || hr < 7) return hint('sleep', '睡着了', 'calm');
        if (mood >= 70 && health >= 60) return hint('happy', '心情很好', 'calm');
        if (nutrition >= 58) return hint('full', '吃饱了', 'calm');
        if (health >= 70) return hint('good', '今天很乖', 'calm');
        return hint('idle', '在发呆', 'calm');
    }
    // 角色私聊的系统提示词：只有已经点过首次确认、正式开始一起养崽的角色才会带上这段
    function chatPromptBlock(character) {
        if (!character || !character.id) return '';
        if (!window.db || !db.nursery) return '';
        var pet = getPet(character.id);
        if (!pet) return '';
        ensureShape(pet);
        var now = nowMs();
        var st = stageInfo(pet, now);
        var stageCn = (st && st.stage && st.stage.cn) || '幼年期';
        var dayN = Math.max(0, Math.floor((st && st.days) || 0));
        var name = String(pet.name || '小团子').replace(/[<>]/g, '').slice(0, 20) || '小团子';
        var userN = String(character.myName || 'TA').replace(/[<>]/g, '').slice(0, 20) || 'TA';
        var roleN = String(character.realName || character.name || pet.roleName || '你').replace(/[<>]/g, '').slice(0, 20) || '你';
        var lines = [];
        lines.push('<共同养的小螃蟹>');
        lines.push('你和' + userN + '一起养了一只电子宠物小螃蟹，名字叫「' + name + '」，现在是' + stageCn + '（第' + dayN + '天）。它是你们俩共同的宠物，住在手机里的「养崽」页面；你是' + roleN + '，不能打开养崽页面或替' + userN + '操作养崽，但可以在聊天里自然提到它、叫它的名字、关心它。');
        if (pet.status === 'graduated') {
            lines.push('它已经成年搬出去住了，会偶尔寄信回来或回家看看。');
        } else if (pet.status === 'runaway') {
            lines.push('它现在不在家。');
        } else if (pet.chatSpeak && pet.chatSpeak.enabled) {
            lines.push('它现在会在聊天里说话：当你想叫它出来时，在消息里写「@' + name + '」或「@小螃蟹」，它会马上在聊天里回你一句。不要每条消息都@它，只在自然想叫它、聊到它或它刚说过话时偶尔这样做。');
        } else {
            lines.push('它现在不在聊天里出声，不要用「@' + name + '」叫它；可以自然地问' + userN + '它今天怎么样、有没有乖。');
        }
        lines.push('不要编造它做过但实际没发生的事，也不要替' + userN + '安排养崽操作。');
        lines.push('</共同养的小螃蟹>');
        return lines.join('\n') + '\n\n';
    }

    window.CrabNurseryCore = {
        DAY: DAY, STAGES: STAGES, STAGE_KEYS: STAGE_KEYS, ACTION_META: ACTION_META, FEED_META: FEED_META, actionMeta: actionMeta, actionLabel: actionLabel, ENDING_CN: ENDING_CN, CHOICE_OPTIONS: CHOICE_OPTIONS,
        getPet: getPet, allPets: allPets, createPet: createPet, ensureShape: ensureShape,
        ageDays: ageDays, stageIdx: stageIdx, stageInfo: stageInfo, availableActions: availableActions,
        tick: tick, feed: feed, act: act, speak: speak, learnOverheard: learnOverheard,
        respondCry: respondCry, respondAsk: respondAsk, choose: choose,
        farewell: farewell, stay: stay, writeLetter: writeLetter, lettersOf: lettersOf, markLetterRead: markLetterRead,
        rename: rename, setFloat: setFloat, setFloatPos: setFloatPos, setChatSpeak: setChatSpeak, setChatSpeakLimit: setChatSpeakLimit, treasures: treasures, portrait: portrait,
        currentBubble: currentBubble, rebuildChunks: rebuildChunks, judgeEnding: judgeEnding, chatPromptBlock: chatPromptBlock, chatHint: chatHintForPet,
        // 测试/调试用
        _debug: {
            setBornAt: function (pet, ts) { pet.bornAt = ts; pet.stagePolicy = 2; },
            triggerCry: function (pet, type, now) {
                ensureShape(pet); now = now || nowMs();
                pet.pending.cry = { id: 'cry_' + dayKey(now) + '_dbg', type: type || 'hungry', dueAt: now, expiresAt: now + 2 * 3600000, text: '饿醒了，哭声一阵一阵的。', responded: false };
                pet.cryLedger = pet.cryLedger || [];
                pet.cryLedger.push({ id: pet.pending.cry.id, date: dayKey(now), type: type || 'hungry', at: now, responded: false });
                saveNow();
            },
            triggerAsk: function (pet, now) {
                ensureShape(pet); now = now || nowMs();
                pet.pending.ask = { id: 'ask_dbg', scene: '它凑过来，仰着头看你。', dueAt: now, expiresAt: now + 4 * 3600000 };
                saveNow();
            },
            makeGraduated: function (pet, now) {
                ensureShape(pet); now = now || nowMs();
                pet.farewell = { openedAt: now, expiresAt: now + 3 * DAY, stayCount: 0, done: false };
                graduate(pet, 'farewell', now);
            },
            deliverLetters: function (pet, now) {
                ensureShape(pet); now = now || nowMs();
                pet.nextLetterAt = pet.nextLetterAt || now;
                tickLetters(pet, now, { events: [] });
            }
        }
    };
    try { window.dispatchEvent(new CustomEvent('mie:nursery-core-ready')); } catch (e) { }
})();