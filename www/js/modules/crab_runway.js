/* ============================================================
   A 模式 · 输入框上方的小螃蟹跑道（Crab Runway 1.4.3）
   组件本体：js/lib/crab-runway/crab-runway.js → window.CrabRunwayLib
   素材：js/lib/crab-runway/assets/（MIT，见 LICENSE / NOTICE.md）
   开关与动作勾选：桌宠设置里的「输入框上方的小螃蟹」，存 localStorage.homePetX
   （crab: 总开关；crabOff: 没勾的动作）

   44 个内置动作全部接进来：
   - 输入框打字 → watch「听你说」
   - 角色回复中 → type「在回你」
   - 角色回完 → 按回复内容里的关键词挑动作（love / hug / laugh / cry /
     sleep / rain / beach …），没命中就从勾选的轻松动作里随机挑一个
   - 空闲时每 22 秒左右轮一个勾选的日常动作（看书、喝茶、追蝴蝶、下雨、海边 …）
   ============================================================ */
(function () {
    'use strict';

    let pet = null;
    let mode = 'idle';
    let current = { action: 'dad-kid', status: '' };
    let doneTimer = null;
    let idleTimer = null;
    let box = null;
    let lastAmbient = '';
    let lastReply = '';
    let ambientDeck = [];

    /* 全部 44 个内置动作（id 与组件 assets 文件名一致） */
    const CRAB_ACTIONS = [
        /* 日常 */
        { id: 'walk', label: '走路', cat: 'daily' },
        { id: 'run', label: '快跑', cat: 'daily' },
        { id: 'watch', label: '抬头看', cat: 'daily' },
        { id: 'sleep', label: '睡觉', cat: 'daily' },
        { id: 'dance', label: '蹦迪', cat: 'daily' },
        { id: 'sweep', label: '扫地', cat: 'daily' },
        { id: 'carry', label: '搬箱子', cat: 'daily' },
        { id: 'dad-kid', label: '牵小螃蟹', cat: 'daily' },
        { id: 'chase', label: '追猫', cat: 'daily' },
        { id: 'skate', label: '滑板', cat: 'daily' },
        { id: 'juggle', label: '杂耍', cat: 'daily' },
        { id: 'read', label: '看书', cat: 'daily' },
        { id: 'tea', label: '喝茶', cat: 'daily' },
        { id: 'hop', label: '蹦蹦跳跳', cat: 'daily' },
        { id: 'cartwheel', label: '翻跟头', cat: 'daily' },
        { id: 'scooter', label: '骑小电驴', cat: 'daily' },
        { id: 'cart', label: '推购物车', cat: 'daily' },
        { id: 'umbrella', label: '打伞', cat: 'daily' },
        { id: 'snowball', label: '滚雪球', cat: 'daily' },
        { id: 'balloon', label: '气球飘', cat: 'daily' },
        { id: 'paperplane', label: '坐纸飞机', cat: 'daily' },
        { id: 'butterfly', label: '追蝴蝶', cat: 'daily' },
        { id: 'chick', label: '带小鸡', cat: 'daily' },
        { id: 'type', label: '打字', cat: 'daily' },
        /* 心情 */
        { id: 'love', label: '冒爱心', cat: 'mood' },
        { id: 'miss', label: '想你', cat: 'mood' },
        { id: 'hug', label: '求抱抱', cat: 'mood' },
        { id: 'shy', label: '害羞', cat: 'mood' },
        { id: 'excited', label: '激动', cat: 'mood' },
        { id: 'laugh', label: '笑翻', cat: 'mood' },
        { id: 'proud', label: '得意', cat: 'mood' },
        { id: 'comfort', label: '心疼', cat: 'mood' },
        { id: 'wronged', label: '委屈', cat: 'mood' },
        { id: 'gloomy', label: '低落', cat: 'mood' },
        { id: 'cry', label: '边跑边哭', cat: 'mood' },
        { id: 'jealous', label: '吃醋', cat: 'mood' },
        { id: 'sulk', label: '生闷气', cat: 'mood' },
        { id: 'angry-run', label: '生气跑掉', cat: 'mood' },
        { id: 'guilty', label: '心虚', cat: 'mood' },
        { id: 'puzzled', label: '懵', cat: 'mood' },
        { id: 'startled', label: '吓一跳', cat: 'mood' },
        { id: 'wave', label: '打招呼', cat: 'mood' },
        /* 风景 */
        { id: 'rain', label: '下雨天', cat: 'scene' },
        { id: 'beach', label: '海边晒太阳', cat: 'scene' },
    ];

    const SVG_ACTIONS = new Set([
        'angry-run', 'love', 'miss', 'hug', 'shy', 'excited', 'laugh', 'proud', 'comfort',
        'wronged', 'gloomy', 'jealous', 'sulk', 'guilty', 'puzzled', 'startled', 'wave',
        'type', 'read', 'tea', 'hop', 'cartwheel', 'scooter', 'cart', 'umbrella', 'snowball',
        'balloon', 'paperplane', 'butterfly', 'chick', 'rain', 'beach',
    ]);
    const ACTION_LABEL = {};
    CRAB_ACTIONS.forEach(function (a) {
        a.asset = 'js/lib/crab-runway/assets/' + a.id + (SVG_ACTIONS.has(a.id) ? '.svg' : '.webp');
        ACTION_LABEL[a.id] = a.label;
    });

    const STATES = {
        idle: { action: 'dad-kid', status: '' },
        input: { action: 'watch', status: '听你说' },
        replying: { action: 'type', status: '在回你' },
    };

    /* 空闲轮播：日常、不抢戏的动作（含两张铺满跑道的风景） */
    const AMBIENT = [
        { action: 'walk', status: '遛个弯' },
        { action: 'read', status: '看会儿书' },
        { action: 'tea', status: '喝口茶' },
        { action: 'hop', status: '晃晃悠悠' },
        { action: 'butterfly', status: '追蝴蝶' },
        { action: 'cart', status: '逛超市' },
        { action: 'sweep', status: '收拾一下' },
        { action: 'dance', status: '蹦两下' },
        { action: 'balloon', status: '发会儿呆' },
        { action: 'watch', status: '四处看看' },
        { action: 'run', status: '跑两步' },
        { action: 'carry', status: '搬东西' },
        { action: 'chase', status: '追猫去' },
        { action: 'skate', status: '滑一圈' },
        { action: 'cartwheel', status: '翻个跟头' },
        { action: 'scooter', status: '兜兜风' },
        { action: 'umbrella', status: '撑把伞' },
        { action: 'snowball', status: '滚雪球' },
        { action: 'paperplane', status: '折纸飞机' },
        { action: 'chick', status: '带小鸡' },
        { action: 'rain', status: '听雨' },
        { action: 'beach', status: '晒太阳' },
        { action: 'dad-kid', status: '' },
    ];

    /* 角色回完：按回复内容挑动作（顺序 = 优先级，越具体越靠前） */
    const REPLY_RULES = [
        [/下雨|雨天|淋雨|听雨|雨声/, 'rain', '听雨'],
        [/海边|沙滩|度假|晒太阳|海浪|旅行|旅游/, 'beach', '晒太阳'],
        [/心疼|别难过|抱抱你|别哭|我在呢|哄哄/, 'comfort', '心疼'],
        [/抱抱|贴贴|求抱|撒娇/, 'hug', '求抱抱'],
        [/想你|想念|惦记|好久不见/, 'miss', '想你'],
        [/爱你|喜欢你|心动|亲亲|么么|宝贝|甜到/, 'love', '喜欢你'],
        [/害羞|脸红|别夸|讨厌啦/, 'shy', '害羞'],
        [/委屈|冤枉|欺负|凭什么/, 'wronged', '委屈'],
        [/呜呜|哭了|眼泪|大哭|泪目/, 'cry', '要哭了'],
        [/吃醋|别人家|她比我|他比我|酸了/, 'jealous', '吃醋'],
        [/气炸|火大|滚开|气死我了/, 'angry-run', '气跑了'],
        [/生气|不理你|生闷气|哼[！!。]?$/, 'sulk', '生闷气'],
        [/哈哈|笑死|好笑|嘿嘿|搞笑|逗死/, 'laugh', '笑翻'],
        [/太好了|太棒|激动|期待|中奖|成功了|耶[！!]/, 'excited', '好激动'],
        [/厉害吧|夸我|骄傲|牛吧|搞定|完成啦/, 'proud', '得意'],
        [/晚安|睡觉|困了|哈欠|做梦/, 'sleep', '困了'],
        [/喝茶|泡茶|咖啡|下午茶|奶茶/, 'tea', '喝茶'],
        [/看书|读书|书里|读到|学习|复习|考试/, 'read', '看书'],
        [/跳舞|蹦迪|音乐|唱歌|嗨起来/, 'dance', '蹦一下'],
        [/打扫|扫地|收拾|整理/, 'sweep', '收拾一下'],
        [/搬东西|搬家|快递|箱子/, 'carry', '搬东西'],
        [/追猫|小猫|猫猫|小狗|宠物/, 'chase', '追猫'],
        [/滑板|耍帅/, 'skate', '滑板'],
        [/小电驴|骑车|兜风|出门/, 'scooter', '兜风'],
        [/超市|购物|买菜|逛街/, 'cart', '逛超市'],
        [/打伞|带伞/, 'umbrella', '打伞'],
        [/下雪|雪人|好冷|冬天|冷死/, 'snowball', '滚雪球'],
        [/气球|轻飘飘|发呆|幻想/, 'balloon', '飘一会儿'],
        [/纸飞机|传话|写信|寄信/, 'paperplane', '传信'],
        [/蝴蝶|走神/, 'butterfly', '追蝴蝶'],
        [/小鸡|小朋友|带着小/, 'chick', '带小鸡'],
        [/杂耍|耍宝|表演/, 'juggle', '耍宝'],
        [/吓我一跳|天哪|真的假的|吓死/, 'startled', '吓一跳'],
        [/咦|啥[？?]|什么意思|没听懂|疑惑|懵/, 'puzzled', '懵了'],
        [/我错了|对不起|心虚|被抓|被发现/, 'guilty', '心虚'],
        [/难过|伤心|低落|郁闷|心烦|不开心|叹气/, 'gloomy', '有点低落'],
        [/快点|赶时间|来不及|紧急|马上到/, 'run', '赶时间'],
        [/你好|早安|早上好|再见|拜拜|回头见/, 'wave', '打招呼'],
    ];

    const REPLY_FALLBACK = [
        { action: 'wave', status: '回好啦' },
        { action: 'hop', status: '心情不错' },
        { action: 'laugh', status: '嘿嘿' },
        { action: 'love', status: '聊得开心' },
        { action: 'dance', status: '开心转圈' },
        { action: 'balloon', status: '轻飘飘' },
        { action: 'cartwheel', status: '翻个跟头' },
        { action: 'proud', status: '妥妥的' },
    ];

    function enabled() {
        try {
            const c = (window.APetX && typeof window.APetX.cfg === 'function') ? window.APetX.cfg() : null;
            if (!c) return false;
            return c.crab === true && c.snow !== true;
        } catch (e) { return false; }
    }

    function crabOff() {
        try {
            const c = window.APetX && typeof window.APetX.cfg === 'function' ? window.APetX.cfg() : null;
            return (c && c.crabOff && typeof c.crabOff === 'object') ? c.crabOff : {};
        } catch (e) { return {}; }
    }

    function actionAllowed(id) {
        return !crabOff()[id];
    }

    function allowedSet() {
        const off = crabOff();
        return CRAB_ACTIONS.filter(function (a) { return !off[a.id]; }).map(function (a) { return a.id; });
    }

    function chatVisible() {
        const app = document.getElementById('a-app');
        return !!(app && app.classList.contains('on'));
    }

    function clearDoneTimer() {
        if (doneTimer) { clearTimeout(doneTimer); doneTimer = null; }
    }
    function clearIdleTimer() {
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    }

    function apply() {
        if (!pet || !enabled()) return;
        try { pet.setState(current); } catch (e) { /* ignore */ }
    }

    function idleState() {
        if (actionAllowed('dad-kid')) return STATES.idle;
        const allowed = allowedSet();
        if (!allowed.length) return STATES.idle;
        const pool = AMBIENT.filter(function (a) { return allowed.indexOf(a.action) >= 0; });
        if (pool.length) return pool[0];
        const id = allowed[0];
        return { action: id, status: '' };
    }

    function sync() {
        if (!pet) return;
        const on = enabled();
        pet.style.display = on ? '' : 'none';
        try { document.body.classList.toggle('a-crab-on', on); } catch (e) { /* ignore */ }
        if (on) apply();
    }

    function shuffleDeck() {
        const allowed = allowedSet();
        const pool = AMBIENT.filter(function (a) { return allowed.indexOf(a.action) >= 0; });
        ambientDeck = pool.slice();
        for (let i = ambientDeck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const t = ambientDeck[i]; ambientDeck[i] = ambientDeck[j]; ambientDeck[j] = t;
        }
        if (ambientDeck.length && ambientDeck[ambientDeck.length - 1].action === lastAmbient) {
            ambientDeck.unshift(ambientDeck.pop());
        }
    }

    function nextAmbient() {
        if (!ambientDeck.length) shuffleDeck();
        let st = ambientDeck.pop();
        let guard = 0;
        while (st && (!actionAllowed(st.action) || st.action === lastAmbient) && guard++ < 6) {
            if (!ambientDeck.length) shuffleDeck();
            st = ambientDeck.pop();
        }
        if (!st || !actionAllowed(st.action)) {
            const allowed = allowedSet();
            if (!allowed.length) return { action: 'dad-kid', status: '' };
            const id = allowed[Math.floor(Math.random() * allowed.length)];
            st = AMBIENT.find(function (a) { return a.action === id; }) || { action: id, status: ACTION_LABEL[id] || '' };
        }
        lastAmbient = st.action;
        return st;
    }

    function scheduleAmbient(delay) {
        clearIdleTimer();
        idleTimer = setTimeout(runAmbient, typeof delay === 'number' ? delay : 12000);
    }

    function runAmbient() {
        idleTimer = null;
        if (mode !== 'idle' || !enabled() || document.hidden || !chatVisible()) {
            scheduleAmbient(6000);
            return;
        }
        const st = nextAmbient();
        current = st;
        mode = 'ambient';
        apply();
        idleTimer = setTimeout(function () {
            idleTimer = null;
            if (mode === 'ambient') {
                current = idleState();
                mode = 'idle';
                apply();
            }
            scheduleAmbient(11000);
        }, 10000);
    }

    function cleanReplyText(raw) {
        let t = String(raw == null ? '' : raw);
        t = t.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/<think>[\s\S]*?<\/think>/gi, '');
        t = t.replace(/\[[^\]]*的消息[：:][\s\S]*?\]/g, ' ');
        t = t.replace(/<[^>]+>/g, ' ');
        return t;
    }

    function chooseReply(rawText) {
        const text = cleanReplyText(rawText);
        const allowed = allowedSet();
        if (text) {
            for (let i = 0; i < REPLY_RULES.length; i++) {
                const r = REPLY_RULES[i];
                if (allowed.indexOf(r[1]) >= 0 && r[0].test(text)) {
                    lastReply = r[1];
                    return { action: r[1], status: r[2] };
                }
            }
        }
        const pool = REPLY_FALLBACK.filter(function (x) {
            return allowed.indexOf(x.action) >= 0 && x.action !== lastReply;
        });
        if (pool.length) {
            const st = pool[Math.floor(Math.random() * pool.length)];
            lastReply = st.action;
            return st;
        }
        const allowedAmbi = AMBIENT.filter(function (x) { return allowed.indexOf(x.action) >= 0 && x.action !== lastReply; });
        if (allowedAmbi.length) {
            const st = allowedAmbi[Math.floor(Math.random() * allowedAmbi.length)];
            lastReply = st.action;
            return st;
        }
        if (allowed.length) {
            const id = allowed[Math.floor(Math.random() * allowed.length)];
            lastReply = id;
            return { action: id, status: ACTION_LABEL[id] || '' };
        }
        return { action: 'dad-kid', status: '' };
    }

    function setChatState(next, payload) {
        clearDoneTimer();
        clearIdleTimer();
        if (next === 'done') {
            const st = chooseReply(payload);
            current = st;
            mode = 'done';
            apply();
            const hold = (st.action === 'rain' || st.action === 'beach') ? 8000 : 5600;
            doneTimer = setTimeout(function () {
                doneTimer = null;
                if (mode === 'done') {
                    mode = 'idle';
                    current = idleState();
                    apply();
                    scheduleAmbient(12000);
                }
            }, hold);
            return;
        }
        mode = Object.prototype.hasOwnProperty.call(STATES, next) ? next : 'idle';
        let st = STATES[mode];
        if (!st) st = idleState();
        if (!actionAllowed(st.action)) st = idleState();
        current = st;
        apply();
        if (mode === 'idle') scheduleAmbient(12000);
    }

    function onInput() {
        if (mode === 'replying') return;
        const v = box ? String(box.value || '').replace(/\s+/g, '') : '';
        setChatState(v ? 'input' : 'idle');
    }

    function onSend() {
        if (mode === 'input' || mode === 'ambient') setChatState('idle');
    }

    function resetForChat() {
        setChatState('idle');
    }

    /* 桌宠设置里改了勾选：清掉轮播牌堆并让当前动作立即遵守新勾选 */
    function refreshActions() {
        ambientDeck = [];
        lastAmbient = '';
        if (!pet) return;
        if (!enabled()) { sync(); return; }
        if ((mode === 'ambient' || mode === 'done') && !actionAllowed(current.action)) {
            clearDoneTimer();
            clearIdleTimer();
            mode = 'idle';
            current = idleState();
            apply();
            scheduleAmbient(12000);
        } else if (mode === 'idle') {
            current = idleState();
            apply();
        } else {
            apply();
        }
    }

    function boot() {
        const app = document.getElementById('a-app');
        if (!app) return;
        const composer = app.querySelector('.a-composer');
        if (!composer || !window.CrabRunwayLib || typeof window.CrabRunwayLib.mountCrabRunway !== 'function') return;

        if (!pet || !pet.isConnected) {
            try {
                pet = window.CrabRunwayLib.mountCrabRunway(composer, {
                    initialState: { action: 'dad-kid', status: '' },
                });
            } catch (e) {
                console.error('[CrabRunway] mount failed:', e);
                pet = null;
                return;
            }
        }

        box = app.querySelector('#a-box');
        if (box && box.dataset.crabRunwayBound !== '1') {
            box.dataset.crabRunwayBound = '1';
            box.addEventListener('input', onInput);
        }

        mode = 'idle';
        current = idleState();
        ambientDeck = [];
        sync();
        scheduleAmbient(12000);
    }

    // 非 A 模式 / 组件未挂载时别留下标记
    try { if (!document.body.classList.contains('a-mode')) document.body.classList.remove('a-crab-on'); } catch (e) { /* ignore */ }

    window.CrabRunwayA = {
        boot, sync, setEnabled: sync, isEnabled: enabled,
        setChatState, resetForChat, onInput, onSend,
        refreshActions, chooseReply,
        actions: CRAB_ACTIONS,
        get pet() { return pet; },
        get state() { return mode; },
        get current() { return { action: current.action, status: current.status }; },
    };
})();