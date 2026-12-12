/* 气象功能（只在 A 模式）
   图层页来自 weather/corvus/（CC BY-NC-SA 4.0，原样使用）与 weather/mood/（MIT，原样使用）
   本文件只做：读设置 → 挂/摘透明图层 → 把要画的那一档告诉图层页 */
(function () {
    'use strict';

    const BASE = 'weather/';
    const LAYER_SRC = {
        fx: BASE + 'corvus/fx.html',
        sky: BASE + 'corvus/sky.html',
        caustic: BASE + 'corvus/caustic.html',
        glass: BASE + 'corvus/glass.html'
    };
    const LAYER_TYPE = { fx: 'weather-fx', sky: 'weather-sky', caustic: 'weather-caustic', glass: 'weather-glass' };
    // 图层内部的先后：天空/水波是底子，雨雪粒子压在它们上面，玻璃水珠最外一层。
    // 不定这个顺序时，天空层整块不透明底会把雨雪盖住，看起来就像「只变了个阴天、没下雨」
    const LAYER_Z = { sky: 1, caustic: 2, fx: 3, glass: 4 };
    const LOOK_SRC = { a: BASE + 'mood/mood-a.html', b: BASE + 'mood/mood-b.html', c: BASE + 'mood/mood-c.html' };

    const DEFAULTS = {
        on: false,
        source: 'emotion',          // emotion | real
        side: 'me',                 // me | char
        myCity: '',                 // 市名（取天气用）
        myCityObj: null,            // {p,c,d} 省市区完整选择
        look: 'none',               // none | a | b | c
        bg: '',                     // 自己上传的背景照片（dataURL）
        intensity: 60,
        layers: { fx: true, sky: false, caustic: false, glass: false },
        calmLook: 'calm',
        calmTint: 'none',
        emotions: null,
        tempOn: false,              // 真实天气按气温分档选效果（关=沿用按天气类型）
        tempBands: null,            // [{max, look}]，上限为 null 表示「以上」
        customPresets: [],          // 自定义气象预设
        customId: ''                // 当前选中的自定义预设 id
    };

    // 天气档：两套仓库能画的样子全列进来，情绪表按档挑
    const LOOK_OPTS = [
        ['calm', '放晴', { mood: 'clear', fx: null, sky: 'clear' }, 'gold'],
        ['sunrain', '太阳雨', { mood: 'rain', fx: 'rain-streak', sky: 'clear' }, 'pink'],
        ['rain', '落雨', { mood: 'rain', fx: 'rain-streak', sky: 'cloudy' }, 'grey'],
        ['drizzle', '细雨', { mood: 'rain', fx: 'soft-fog', sky: 'cloudy' }, 'cool'],
        ['storm', '雷暴', { mood: 'storm', fx: null, sky: 'storm' }, 'night'],
        ['hail', '冰雹', { mood: 'hail', fx: 'rain-streak', sky: 'storm' }, 'cool'],
        ['snow', '落雪', { mood: 'snow', fx: 'soft-snow', sky: 'cloudy' }, 'night'],
        ['sleet', '雨夹雪', { mood: 'snow', fx: 'slant-snow', sky: 'cloudy' }, 'cool'],
        ['fog', '起雾', { mood: 'clear', fx: 'soft-fog', sky: 'fog' }, 'grey'],
        ['overcast', '阴天', { mood: 'clear', fx: null, sky: 'cloudy' }, 'grey'],
        ['rainbow', '彩虹', { mood: 'rainbow', fx: null, sky: 'rainbow' }, 'pink'],
        ['night', '夜里', { mood: 'clear', fx: null, sky: 'none' }, 'night']
    ];
    const LOOK = Object.fromEntries(LOOK_OPTS.map(l => [l[0], l[2]]));
    // 每档天气自带配色：情绪只选天气档，颜色自动跟档走
    const LOOK_TINT = Object.fromEntries(LOOK_OPTS.map(l => [l[0], l[3]]));

    // 配色只加在背景层上，粒子保持原色，免得整屏每帧做滤镜
    const TINT_OPTS = [
        ['none', '原色', 'none'],
        ['warm', '暖', 'sepia(.22) saturate(1.25) hue-rotate(-10deg)'],
        ['cool', '冷', 'saturate(.85) hue-rotate(10deg) brightness(.96)'],
        ['pink', '粉', 'saturate(1.3) hue-rotate(-28deg) brightness(1.05)'],
        ['grey', '灰', 'saturate(.35) brightness(.9)'],
        ['night', '夜', 'brightness(.7) saturate(.8) hue-rotate(20deg)'],
        ['gold', '金', 'sepia(.4) saturate(1.35) brightness(1.06)'],
        ['green', '青', 'hue-rotate(38deg) saturate(1.1)']
    ];
    const TINT = Object.fromEntries(TINT_OPTS.map(t => [t[0], t[2]]));

    // 默认情绪表：前 5 条沿用情绪黑箱原有的类别，后面是可以自己加的
    const DEFAULT_EMOTIONS = [
        { key: 'lust', name: '欲望', halflife: 24, desc: '没被满足的亲近和占有欲、被打断的兴致、攒着没发出来的冲动', look: 'drizzle', tint: 'warm' },
        { key: 'irritation', name: '燥火', halflife: 12, desc: '被敷衍、被顶嘴、看{user}熬夜空腹不吃东西、被{user}惹毛的火气', look: 'storm', tint: 'night' },
        { key: 'sullen', name: '憋闷', halflife: 72, desc: '{user}冷淡划界限、拿你当工具人、没挑明但堵在胸口的闷气', look: 'fog', tint: 'grey' },
        { key: 'jealousy', name: '嫉妒', halflife: 36, desc: '{user}提别人太多、注意力从你身上移开、领地被冒犯', look: 'hail', tint: 'cool' },
        { key: 'neglect', name: '冷落', halflife: 48, desc: '{user}消失太久、不回你、把你晾着', look: 'snow', tint: 'night' },
        { key: 'anger', name: '生气', halflife: 12, desc: '当面顶撞、被否定、说了不听', look: 'storm', tint: 'none' },
        { key: 'grievance', name: '委屈', halflife: 48, desc: '没做错却被怪、被凶、好心当成驴肝肺', look: 'rain', tint: 'grey' },
        { key: 'shy', name: '害羞', halflife: 6, desc: '被夸、被看穿、被说了暧昧的话', look: 'fog', tint: 'pink' },
        { key: 'flutter', name: '心动', halflife: 12, desc: '突然被撩到、想起对方的好、心里发痒', look: 'rainbow', tint: 'pink' },
        { key: 'miss', name: '思念', halflife: 72, desc: '好久没见、想对方在想自己做什么', look: 'fog', tint: 'cool' },
        { key: 'anxiety', name: '焦虑', halflife: 12, desc: '事情没落定、怕出错、反复确认', look: 'hail', tint: 'cool' },
        { key: 'tired', name: '疲惫', halflife: 24, desc: '熬夜、忙太久、被反复消耗', look: 'overcast', tint: 'grey' },
        { key: 'resigned', name: '无奈', halflife: 24, desc: '说了也没用、只能顺着、懒得争', look: 'drizzle', tint: 'grey' },
        { key: 'coquettish', name: '撒娇', halflife: 6, desc: '讨抱讨陪、故意黏人、要哄', look: 'sunrain', tint: 'pink' },
        { key: 'relief', name: '安心', halflife: 72, desc: '被接住、确认了没被丢下', look: 'calm', tint: 'gold' },
        { key: 'release', name: '释怀', halflife: 72, desc: '想通了、翻篇了、不再计较', look: 'sunrain', tint: 'gold' },
        { key: 'fear', name: '恐惧', halflife: 12, desc: '怕失去、被吓到、听到坏消息', look: 'sleet', tint: 'night' }
    ];

    // 真实天气的气温分档：默认五档，用户可在设置面板改上限和效果
    const DEFAULT_TEMP_BANDS = [
        { max: -2, look: 'sleet' },
        { max: 5, look: 'snow' },
        { max: 12, look: 'drizzle' },
        { max: 22, look: 'rain' },
        { max: null, look: 'calm' }
    ];

    function tempBands() {
        const p = prefs();
        if (!Array.isArray(p.tempBands) || p.tempBands.length !== DEFAULT_TEMP_BANDS.length) {
            p.tempBands = DEFAULT_TEMP_BANDS.map(b => Object.assign({}, b));
        }
        return p.tempBands;
    }

    // ── 自定义气象预设 ──
    function customPresets() {
        const p = prefs();
        if (!Array.isArray(p.customPresets)) p.customPresets = [];
        p.customPresets = p.customPresets.filter(x => x && x.id);
        return p.customPresets;
    }

    function customPreset() {
        const p = prefs();
        const list = customPresets();
        if (!list.length) return null;
        return list.find(x => x.id === p.customId) || list[0];
    }

    function normPreset(raw) {
        const src = raw || {};
        const kind = LOOK[src.kind] ? src.kind : 'calm';
        const sceneOk = src.scene === 'none' || !!LOOK_SRC[src.scene];
        const tintOk = src.tint === 'none' || !!TINT[src.tint];
        const layers = Object.assign({}, DEFAULTS.layers, src.layers && typeof src.layers === 'object' ? src.layers : {});
        ['fx', 'sky', 'caustic', 'glass'].forEach(k => { layers[k] = !!layers[k]; });
        return {
            id: String(src.id || ('w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))),
            name: String(src.name || '自定义气象').trim().slice(0, 24) || '自定义气象',
            kind: kind,
            tint: tintOk ? src.tint : (LOOK_TINT[kind] || 'none'),
            scene: sceneOk ? src.scene : 'none',
            intensity: Math.max(10, Math.min(100, Number(src.intensity) || 60)),
            layers: layers
        };
    }

    const CALM_FLOOR = 20;   // 数值低于这档就按平静算

    function emotions() {
        const p = prefs();
        if (!Array.isArray(p.emotions) || !p.emotions.length) {
            p.emotions = DEFAULT_EMOTIONS.map(e => Object.assign({}, e));
        }
        const out = p.emotions.filter(e => e && e.key && e.name);
        // 就地补齐，不换新对象：改名字时拿到的引用必须还是库里那一个
        out.forEach(e => {
            if (typeof e.desc !== 'string') e.desc = '';
            if (!(Number(e.halflife) > 0)) e.halflife = 24;
            if (!LOOK[e.look]) e.look = 'calm';
            e.tint = LOOK_TINT[e.look] || 'none';   // 配色跟随天气档，不再手动选
        });
        p.emotions = out;
        return out;
    }

    // 交给情绪黑箱当类别表用：重名重码和坏半衰期在这里挡掉，免得 createConfig 抛错
    function slots() {
        const out = [], seen = {};
        emotions().forEach(e => {
            const key = String(e.key || '').trim(), name = String(e.name || '').trim();
            if (!key || !name || seen[key] || seen[name]) return;
            seen[key] = seen[name] = true;
            out.push({ key: key, name: name, halflife: Math.max(1, Number(e.halflife) || 24), desc: String(e.desc || '') });
        });
        return out;
    }

    function emotionNote() {
        return emotions().length > 5 ? '类别里也有会往上涨的心情，和负面那几类一样记、一样写标签。' : '';
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function prefs() {
        const raw = (typeof db !== 'undefined' && db.weatherFx) || {};
        const p = Object.assign({}, DEFAULTS, raw);
        p.layers = Object.assign({}, DEFAULTS.layers, raw.layers || {});
        db.weatherFx = p;
        return p;
    }

    const NO_CHAT = { on: null, city: '' };

    function chatWeather(chat) {
        if (!chat) return NO_CHAT;
        if (!chat.weatherFx || typeof chat.weatherFx !== 'object') chat.weatherFx = { on: null, city: '' };
        return chat.weatherFx;
    }

    function currentChat() {
        if (typeof currentChatId === 'undefined' || !currentChatId) return null;
        if (typeof currentChatType !== 'undefined' && currentChatType === 'group') {
            return (db.groups || []).find(g => g.id === currentChatId) || null;
        }
        return (db.characters || []).find(c => c.id === currentChatId) || null;
    }

    const isAMode = () => document.body.classList.contains('a-mode');
    const isCMode = () => document.body.classList.contains('c-mode');
    const isPhoneMode = () => !isAMode() && !isCMode();
    const isAppMode = () => isAMode() || isCMode() || isPhoneMode();
    // 聊天界面没顶在前面时（设置页、其他界面把外壳收走了），连量矩形都不用做
    const appShown = () => {
        if (isAMode()) {
            const a = document.getElementById('a-app');
            return !!(a && a.classList.contains('on'));
        }
        if (isCMode()) {
            const a = document.getElementById('c-app');
            const cv = document.getElementById('c-cv');   // 微信风主页和聊天页共用外壳，只有聊天页带 on
            return !!(a && a.classList.contains('on') && !a.classList.contains('borrow') &&
                cv && cv.classList.contains('on'));
        }
        if (isPhoneMode()) {
            const scr = document.getElementById('chat-room-screen');
            return !!(scr && scr.classList.contains('active'));
        }
        return false;
    };

    // ── 图层挂载 ──
    const frames = {};
    const ready = {};

    function ensureStyle() {
        if (document.getElementById('a-weather-style')) return;
        const s = document.createElement('style');
        s.id = 'a-weather-style';
        s.textContent = `
#a-weather,#a-weather-look{position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none;display:none;}
#a-weather-look{z-index:0;}
/* 气象图层是「聊天背景层」：压在壁纸/#a-bgimg 上面，但在消息流(#a-log)、顶栏、输入区下面，
   气泡、按钮、底栏永远看得见（原来 z-index:1410 是一整屏盖住整个聊天页的遮罩） */
#a-weather{z-index:0;}
/* 手机（phone）模式：聊天页 #chat-room-screen 自带不透明底色（#ededed）并自成层叠上下文，
   图层挂在它外面时整块被底色盖住 → 看着像「开了气象但一点效果都没有」。
   挂进聊天页内部、用负 z-index 当真正的背景层：盖在底色/壁纸之上、消息流之下，
   也不会再挡住上下滑动（触摸全部落在消息区上）。 */
#chat-room-screen > #a-weather,
#chat-room-screen > #a-weather-look{z-index:-1;}
#chat-room-screen > #a-weather{overflow:hidden;}
body.aw-look #a-app{background:transparent;}
body.aw-look #c-app{background:transparent;}
body.aw-look .phone-screen{background:transparent;}
.aw-band-max{width:54px;border:none;background:transparent;font:inherit;color:inherit;text-align:right;padding:0;}
.aw-band-max:focus{outline:none;}
#aw-temp-bands .kkt-item-control select{max-width:88px;border:none;background:transparent;font:inherit;font-size:calc(12px * var(--app-font-scale, 1));color:inherit;}
#aw-temp-bands .kkt-item-control select:focus{outline:none;}
.aw-emo .kkt-item-label{display:flex;gap:8px;align-items:center;flex:1;min-width:0;}
.aw-emo .aw-emo-name{width:60px;flex:none;border:none;background:transparent;font:inherit;color:inherit;text-align:left;padding:0;}
.aw-emo .aw-emo-desc{flex:1;min-width:0;border:none;background:transparent;font:inherit;color:inherit;opacity:.5;text-align:left;padding:0;font-size:calc(12px * var(--app-font-scale, 1));overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.aw-emo .kkt-item-control{flex:none;}.aw-emo .kkt-item-control select{max-width:76px;border:none;background:transparent;font:inherit;font-size:calc(12px * var(--app-font-scale, 1));color:inherit;}.aw-emo .kkt-item-control select:focus{outline:none;}
.aw-emo-del{border:none;background:transparent;color:inherit;opacity:.45;font-size:calc(14px * var(--app-font-scale, 1));cursor:pointer;padding:0 2px;}
.aw-emo-btn,.aw-bg-btn{border:none;background:transparent;color:inherit;font-size:calc(12px * var(--app-font-scale, 1));cursor:pointer;padding:0 4px;opacity:.7;}
#aw-bg-thumb{width:26px;height:26px;border-radius:6px;object-fit:cover;display:none;}
/* 气象+情绪 独立大区块：与其他卡片保持间距 */
#a-weather-section{margin-top:15px;margin-bottom:16px;}
/* A 模式下 kkt-group 的 margin-bottom 被清零，天气 section 需要自己撑开 */
body.a-mode #chat-settings-screen #a-weather-section{margin-bottom:12px;}
/* C / Phone 模式下确保不被 margin 合并吃掉 */
#setting-tab-style > #a-weather-section{margin-bottom:16px;}
/* 气象头行可点展开 */
.a-weather-group.folded .aw-body{display:none;}
.a-weather-group.folded #aw-head{border-bottom:none;}
.a-weather-group #aw-head{cursor:pointer;}
.a-weather-group #aw-head .kkt-arrow{display:inline-block;transition:transform .18s;}
.a-weather-group:not(.folded) #aw-head .kkt-arrow{transform:rotate(90deg);}
/* 情绪：默认只露一行标题，点了才展开；新增按钮在展开区顶部 */
.a-weather-group #aw-emo-head{cursor:pointer;}
.a-weather-group #aw-emo-head .kkt-arrow{display:inline-block;transition:transform .18s;}
.a-weather-group:not(.emo-folded) #aw-emo-head .kkt-arrow{transform:rotate(90deg);}
.a-weather-group.emo-folded .aw-emo-body{display:none;}
body.aw-look #a-app .a-gu,body.aw-look #a-app .a-nb-me{color:#f4f4f2;}
body.aw-look #a-app .a-who,body.aw-look #a-app .a-time,body.aw-look #a-app .a-sys{color:rgba(244,244,242,.62);}
body.aw-look #a-app .a-bubble{color:#2b2a27;}
/* 高级区：默认收起 */
#aw-advanced-head{cursor:pointer;}
#aw-advanced-head .kkt-arrow{display:inline-block;transition:transform .18s;opacity:.5;}
#aw-advanced-head.open .kkt-arrow{transform:rotate(90deg);}
.aw-advanced.folded{display:none;}
/* 城市按钮 */
.aw-city-btn{border:none;background:transparent;color:inherit;font:inherit;font-size:calc(13px * var(--app-font-scale, 1));opacity:.75;cursor:pointer;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0;}
/* 省市区选择弹层 */
.aw-city-mask{position:fixed;inset:0;z-index:3000;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.4);}
.aw-city-panel{width:100%;max-width:420px;background:#fff;color:#222;border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.2);}
.aw-city-title{font-size:calc(15px * var(--app-font-scale, 1));font-weight:600;text-align:center;margin-bottom:14px;}
.aw-city-sels{display:flex;gap:8px;}
.aw-city-sels select{flex:1;min-width:0;height:38px;border:1px solid #ddd;border-radius:9px;background:#f7f7f7;color:#222;font-size:calc(14px * var(--app-font-scale, 1));padding:0 6px;}
.aw-city-btns{display:flex;gap:10px;margin-top:16px;}
.aw-city-btns button{flex:1;height:40px;border:none;border-radius:10px;font-size:calc(15px * var(--app-font-scale, 1));cursor:pointer;}
#aw-p-cancel{background:#eee;color:#333;}
#aw-p-ok{background:#07c160;color:#fff;}
/* 自定义气象：预设行 + 新建弹窗 */
.aw-preset-add{border:none;background:transparent;color:inherit;font:inherit;font-size:calc(20px * var(--app-font-scale, 1));line-height:1;cursor:pointer;padding:0 4px;margin-left:2px;opacity:.7;}
.aw-preset-add:active{opacity:1;}
.aw-preset-mgr{border:none;background:transparent;color:inherit;font:inherit;font-size:calc(12px * var(--app-font-scale, 1));cursor:pointer;padding:0 4px;margin-left:4px;opacity:.6;}
.aw-preset-mgr:active{opacity:1;}
/* 预设管理弹窗：一行一个预设，右侧删除 */
.aw-mgr-list{max-height:52vh;overflow-y:auto;-webkit-overflow-scrolling:touch;margin:2px 0 6px;}
.aw-mgr-row{display:flex;align-items:center;gap:10px;padding:11px 4px;border-bottom:1px solid rgba(0,0,0,.06);font-size:calc(14px * var(--app-font-scale, 1));color:#1d1d1f;}
.aw-mgr-row:last-child{border-bottom:none;}
.aw-mgr-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.aw-mgr-kind{flex:none;font-size:calc(12px * var(--app-font-scale, 1));opacity:.45;}
.aw-mgr-del{flex:none;border:none;background:transparent;color:#e5484d;font:inherit;font-size:calc(13px * var(--app-font-scale, 1));cursor:pointer;padding:2px 4px;}
.aw-mgr-empty{padding:22px 0;text-align:center;font-size:calc(13px * var(--app-font-scale, 1));color:#1d1d1f;opacity:.4;}
#aw-custom-sel{max-width:120px;}
/* 自定义气象弹窗：iOS 液态玻璃（白底黑字，任何模式统一，无彩色） */
.aw-preset-mask{position:fixed;inset:0;z-index:3001;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.28);padding:20px;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);}
.aw-preset-panel{width:100%;max-width:360px;max-height:82vh;overflow:auto;background:rgba(255,255,255,.85);color:#1d1d1f;border:1px solid rgba(255,255,255,.9);border-radius:28px;padding:20px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 16.5px 36px rgba(0,0,0,.08),0 26.4px 55.9px rgba(0,0,0,.08);-webkit-backdrop-filter:blur(24px) saturate(150%);backdrop-filter:blur(24px) saturate(150%);}
.aw-preset-title{font-size:calc(16px * var(--app-font-scale, 1));font-weight:600;text-align:center;margin-bottom:14px;color:#1d1d1f;}
.aw-pp-field{display:flex;align-items:center;gap:12px;margin-bottom:11px;font-size:calc(14px * var(--app-font-scale, 1));}
.aw-pp-field>span{flex:none;width:64px;color:#1d1d1f;}
.aw-pp-field input[type=text],.aw-pp-field select{flex:1;min-width:0;height:38px;border:1px solid rgba(0,0,0,.1);border-radius:12px;background:rgba(255,255,255,.7);color:#1d1d1f;font-size:calc(14px * var(--app-font-scale, 1));padding:0 10px;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 1px 2px rgba(0,0,0,.04);}
.aw-pp-field input[type=range]{flex:1;min-width:0;}
.aw-pp-sub{font-size:calc(12px * var(--app-font-scale, 1));color:#1d1d1f;opacity:.5;margin:14px 0 8px;}
.aw-pp-layers{display:flex;flex-wrap:wrap;gap:9px 16px;margin-bottom:14px;font-size:calc(14px * var(--app-font-scale, 1));color:#1d1d1f;}
.aw-pp-layers label{display:flex;align-items:center;gap:6px;}
.aw-pp-layers input[type=checkbox]{accent-color:#1d1d1f;width:17px;height:17px;margin:0;cursor:pointer;}
.aw-pp-btns{display:flex;gap:10px;margin-top:6px;}
.aw-pp-btns button{flex:1;height:42px;border:1px solid rgba(255,255,255,.9);border-radius:14px;font-size:calc(15px * var(--app-font-scale, 1));font-weight:500;cursor:pointer;background:rgba(255,255,255,.7);color:#1d1d1f;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 1px 3px rgba(0,0,0,.06),inset 0 1px 0 #fff;}
.aw-pp-btns button:active{transform:scale(.97);background:rgba(255,255,255,.55);}
#aw-pp-cancel{background:rgba(255,255,255,.7);color:#1d1d1f;}
#aw-pp-ok{background:rgba(255,255,255,.85);color:#1d1d1f;font-weight:600;}
.aw-pp-tip{font-size:calc(11px * var(--app-font-scale, 1));color:#1d1d1f;opacity:.4;text-align:center;margin-top:10px;}
`;
        document.head.appendChild(s);
    }

    // 图层挂在当前模式的外壳里面：设置页/其他界面顶掉外壳时，天气跟着一起不见，不会盖住面板
    function hostParent() {
        // 手机模式：必须挂进聊天页内部当下层，挂在外面会被 #chat-room-screen 自己的底色盖掉
        if (isPhoneMode()) {
            const scr = document.getElementById('chat-room-screen');
            if (scr) return scr;
        }
        const a = document.getElementById('a-app');
        if (a) return a;
        const c = document.getElementById('c-app');
        if (c) return c;
        const p = document.querySelector('.phone-screen');
        if (p) return p;
        return document.body;
    }

    function place(id, beforeBg) {
        const host = hostParent(), el = document.getElementById(id);
        if (!el) return null;
        if (el.parentNode === host) return el;
        if (beforeBg) {
            const bg = document.getElementById('a-bgimg');
            host.insertBefore(el, bg && bg.parentNode === host ? bg.nextSibling : host.firstChild);
        } else host.appendChild(el);
        return el;
    }

    function buildHosts() {
        ensureStyle();
        if (!document.getElementById('a-weather-look')) {
            const look = document.createElement('iframe');
            look.id = 'a-weather-look';
            look.setAttribute('aria-hidden', 'true');
            look.addEventListener('load', () => { dressLookFrame(look); applyPlan(lastPlan); });
            document.body.appendChild(look);
        }
        if (!document.getElementById('a-weather')) {
            const box = document.createElement('div');
            box.id = 'a-weather';
            document.body.appendChild(box);
        }
        // 外壳可能比这两个节点晚一步建好，每次同步时把它们挪进去
        place('a-weather-look', true);
        place('a-weather', false);
    }

    function layerFrame(key) {
        const box = document.getElementById('a-weather');
        if (!box) return null;
        let f = frames[key];
        if (f && f.isConnected) return f;
        f = document.createElement('iframe');
        f.className = 'a-weather-layer';
        f.setAttribute('aria-hidden', 'true');
        f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none;';
        f.style.zIndex = String(LAYER_Z[key] || 1);
        f.src = LAYER_SRC[key];
        ready[key] = false;
        bubLast = '';        // 新帧什么都还不知道，矩形必须重推一遍
        // 就绪信息可能比 load 还早到（fx.html 只在收到第一条消息后停止重报），
        // 所以监听挂在父页 window 上、按 source 认帧，建帧的那一刻就开始收。
        window.addEventListener('message', ev => {
            if (ev.source !== f.contentWindow) return;
            if (ev.data && ev.data.type === LAYER_TYPE[key] + '-ready') {
                ready[key] = true;
                applyPlan(lastPlan);
            }
        });
        box.appendChild(f);
        frames[key] = f;
        f.addEventListener('load', () => {
            watchContext(key, f);
            // 报到信息万一丢了（页面被冻住、加载卡顿），4 秒后当作就绪补推一版，别把图层晾着
            setTimeout(() => { if (!ready[key]) { ready[key] = true; applyPlan(lastPlan); } }, 4000);
        });
        return f;
    }

    // ── 显卡把 WebGL 上下文收走了（切后台、驱动重置、显存不够）：图层会僵成一张死图。
    //    上游页面自己不认这个事件，所以由宿主悄悄把这个图层重挂一次，坏太多次就收手。
    const glFix = {};

    function watchContext(key, f) {
        let d = null;
        try { d = f.contentDocument; } catch (e) { return; }
        if (!d) return;
        Array.prototype.forEach.call(d.querySelectorAll('canvas'), cv => {
            if (cv.__awGl) return;
            cv.__awGl = true;
            cv.addEventListener('webglcontextlost', () => reloadLayer(key));
        });
    }

    function reloadLayer(key) {
        const f = frames[key];
        if (!f) return;
        const now = Date.now();
        const s = glFix[key] || (glFix[key] = { at: 0, n: 0 });
        if (now - s.at > 60000) s.n = 0;        // 只有一分钟内连着坏才算修不好
        s.at = now;
        if (++s.n > 3) return;
        ready[key] = false;
        bubLast = '';
        f.__awBg = null;          // 重挂后这张图就没了，照片要重新推一遍
        f.src = LAYER_SRC[key] + '?r=' + now;
    }

    function send(key, op, value) {
        const f = frames[key];
        if (!f || !f.contentWindow) return;
        try {
            f.contentWindow.postMessage({ type: LAYER_TYPE[key], op: op, value: value }, '*');
        } catch (e) { /* 忽略 */ }
    }

    const HIDE_CSS = 'main.stage,#dock,.top-bar,.intensity,.lens-hint,#motion-btn,#prism-btn,#lens-canvas,#bg-file{display:none!important}';

    // 背景页自带的演示界面在图层里不该出现；强度滑杆由外部推动
    function dressLookFrame(f) {
        if (!f) return;
        try {
            const d = f.contentDocument;
            if (!d) return;
            if (!d.getElementById('mie-weather-hide')) {
                const s = d.createElement('style');
                s.id = 'mie-weather-hide';
                s.textContent = HIDE_CSS;
                (d.head || d.documentElement).appendChild(s);
            }
        } catch (e) { /* 跨域时跳过 */ }
    }

    function setLookIntensity(f, v) {
        if (!f) return;
        try {
            const s = f.contentDocument && f.contentDocument.getElementById('slider');
            if (!s) return;
            s.value = v;
            s.dispatchEvent(new Event('input', { bubbles: true }));
        } catch (e) { /* 跨域时跳过 */ }
    }

    function lookFrame(key) {
        const f = document.getElementById('a-weather-look');
        if (!f) return null;
        const k = key != null ? key : prefs().look;
        const src = LOOK_SRC[k];
        if (!src) { f.style.display = 'none'; f.__awBg = null; f.src = 'about:blank'; return null; }
        if (!f.dataset.loaded || f.dataset.loaded !== src) {
            f.dataset.loaded = src;
            f.__awBg = null;      // 页面一重挂，自己上传的那张就没了，必须重推
            f.src = src;
        }
        f.style.display = 'block';
        dressLookFrame(f);
        return f;
    }

    // 自己上传的照片：琉璃页有换图接口、雨滴玻璃有换图接口，山谷/流光没有就继续用它自己的画面
    function pushLookBg(f) {
        if (!f) return;
        const bg = prefs().bg || '';
        if (!bg || f.__awBg === bg) return;
        try {
            if (typeof f.contentWindow.setBackground !== 'function') return;   // 还没加载完，下次同步再推
            f.contentWindow.setBackground(bg);
            f.__awBg = bg;
        } catch (e) { /* 跨域时跳过 */ }
    }

    // 换图/清图后让背景页重新挂载，回到它自带的那几张照片
    function reloadLook() {
        const f = document.getElementById('a-weather-look');
        if (!f) return;
        f.__awBg = null;
        if (!LOOK_SRC[prefs().look]) return;
        f.dataset.loaded = '';
        lookFrame();
    }

    /* 雨水玻璃层的底图：优先用设置里自己上传的那张，否则用当前聊天的壁纸。
       壁纸是远程图时先在父页转成 dataURL 再推——WebGL 会直接拒收跨域纹理，
       原样推过去会整块变黑。转不出来（CORS）就退回玻璃页自带的场景，不影响其它层。 */
    const glassBgCache = { src: '', data: '', failed: '' };

    function glassBackground(onReady) {
        const p = prefs();
        if (p.bg) return p.bg;
        const el = document.getElementById('a-bgimg');
        const src = (el && el.classList.contains('on')) ? (el.dataset.bg || '') : '';
        if (!src) return '';
        if (/^data:/i.test(src)) return src;
        if (glassBgCache.src === src) {
            if (glassBgCache.data) return glassBgCache.data;
            return '';
        }
        if (glassBgCache.failed === src) return '';
        glassBgCache.src = src;
        glassBgCache.data = '';
        // 同一个源基本都能 fetch 到；拿不到就当没有（下一次换壁纸再试）
        fetch(src, { mode: 'cors' })
            .then(r => r.blob())
            .then(b => new Promise(res => {
                const fr = new FileReader();
                fr.onload = () => res(String(fr.result || ''));
                fr.onerror = () => res('');
                fr.readAsDataURL(b);
            }))
            .then(d => {
                glassBgCache.data = d;
                if (!d) glassBgCache.failed = src;
                if (d && typeof onReady === 'function') onReady();
            })
            .catch(() => { glassBgCache.failed = src; });
        return '';
    }

    // ── 气泡矩形桥：雨点砸到气泡上溅开、雪在气泡顶堆起来（推法照 corvus demo/chat.html）──
    // 只量有底色的东西：我的气泡、语音条、图片、输入框、正在输入；纯文字回复没有面儿，堆雪会飘在空中。
    const BUB_SEL = '#a-app .a-bubble, #a-app .a-voice, #a-app .a-imgs img, #a-app .a-composer, #a-app .a-typing, ' +
                    '#c-app .c-bub, #c-app .c-row.me .c-body, #c-app .c-foot, ' +
                    '#chat-room-screen .message-bubble, #chat-room-screen .voice-bubble, ' +
                    '#chat-room-screen .chat-input-wrapper, #chat-room-screen .typing-indicator';
    let bubTimer = null;
    let bubLast = '';

    function bubbleList() {
        const list = [];
        const vh = window.innerHeight || 0, vw = window.innerWidth || 0;
        document.querySelectorAll(BUB_SEL).forEach((el, i) => {
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 16) return;
            if (r.bottom < -60 || r.top > vh + 60 || r.right < 0 || r.left > vw) return;
            list.push({ i: 'b' + i, l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) });
        });
        return list;
    }

    function pushBubbles() {
        const p = prefs();
        const layers = (lastPlan && lastPlan.layers) || p.layers;
        if (!isAppMode() || !appShown() || !p.on || !layers.fx || !ready.fx) return;
        const list = bubbleList();
        const json = JSON.stringify(list);
        if (json === bubLast) return;   // 位置没动就不推
        bubLast = json;
        send('fx', 'setBubbles', list);
    }

    /* 滚动时每帧最多量一次矩形：原来每个 scroll 事件都量一遍全部气泡（getBoundingClientRect 强制重排），
       消息一多、再叠上一层 WebGL iframe，iOS 上滚动就会发涩、像滑不动。 */
    let bubRaf = 0;
    function onBubScroll() {
        if (bubRaf) return;
        bubRaf = (typeof requestAnimationFrame === 'function')
            ? requestAnimationFrame(() => { bubRaf = 0; pushBubbles(); })
            : setTimeout(() => { bubRaf = 0; pushBubbles(); }, 60);
    }

    function startBubbles() {
        if (bubTimer) return;
        bubTimer = setInterval(pushBubbles, 350);
        document.addEventListener('scroll', onBubScroll, true);
        window.addEventListener('resize', pushBubbles);
        pushBubbles();
    }

    function stopBubbles() {
        if (!bubTimer) return;
        clearInterval(bubTimer);
        bubTimer = null;
        document.removeEventListener('scroll', onBubScroll, true);
        window.removeEventListener('resize', pushBubbles);
        bubLast = '';
        if (ready.fx) send('fx', 'setBubbles', []);
    }

    // ── 把一档天气推给各层 ──
    let lastPlan = null;

    function applyPlan(plan) {
        if (!plan) return;
        lastPlan = plan;
        const p = prefs();
        // 只有角色聊天页顶在前面时才出画面：设置页、聊天列表、主页等其他界面一律不显示
        const shown = appShown();
        const box = document.getElementById('a-weather');
        if (box) box.style.display = (shown && p.on) ? 'block' : 'none';

        // 自定义预设可以自带背景页和图层，缺省时沿用全局设置
        const planLook = plan.look != null ? plan.look : p.look;
        const planLayers = plan.layers || p.layers;
        const planIntensity = plan.intensity == null ? p.intensity : plan.intensity;
        const showLook = !!(shown && p.on && planLook !== 'none' && plan.mood);
        document.body.classList.toggle('aw-look', showLook);
        // 气象整体开着时给 body 打标：A 模式顶栏据此去掉白雾，让画面一直铺到屏幕最上沿
        document.body.classList.toggle('aw-live', !!(shown && p.on));
        const lf = showLook ? lookFrame(planLook) : null;
        const lookBox = document.getElementById('a-weather-look');
        if (!showLook && lookBox) lookBox.style.display = 'none';
        if (lf) lf.style.filter = TINT[plan.tint] || 'none';

        Object.keys(LAYER_SRC).forEach(key => {
            // 平静/阴天/雷暴/彩虹这些档没有粒子（fx 为 null），天空层就是它们的画面本体；
            // 用户没开天空层时自动兜底点亮，不然开完气象、没触发情绪前页面一点反应都没有
            const forceSky = key === 'sky' && !plan.fx;
            const on = !!(shown && p.on && (!!planLayers[key] || forceSky));
            const f = on ? layerFrame(key) : frames[key];
            if (f) f.style.display = on ? 'block' : 'none';
            if (!on) { if (ready[key]) send(key, 'setPaused', true); return; }
            // 图层一收到消息就不再重报"我好了"，所以没报到之前一句都不发，
            // 等它自己报上来再由 applyPlan 补推这一档（重挂恢复也走这条）。
            if (!ready[key]) return;
            send(key, 'setPaused', false);
            if (key === 'fx') {
                if (plan.fx) {
                    send(key, 'setEffect', plan.fx);
                    send(key, 'setCount', plan.fxCount || p.intensity);
                    send(key, 'setSpeed', plan.fxSpeed || 1);
                    send(key, 'setOpacity', plan.fxOpacity == null ? 100 : plan.fxOpacity);
                    send(key, 'setFrost', !!plan.frost);
                    send(key, 'setSplash', !!plan.splash);
                    send(key, 'setAccumulate', !!plan.accumulate);
                }
            } else if (key === 'sky') {
                // 没有选背景页时，天空层就是画面本体：把预设的「背景色调」加在它身上，
                // 否则用户改了色调什么都看不见（雨点也正好在浅色天空上更清楚）
                f.style.filter = showLook ? 'none' : (TINT[plan.tint] || 'none');
                send(key, 'setState', plan.sky || 'none');
                send(key, 'setStrength', plan.skyStrength == null ? 60 : plan.skyStrength);
            } else if (key === 'caustic') {
                send(key, 'setPower', plan.caustic == null ? 90 : plan.caustic);
            } else if (key === 'glass') {
                send(key, 'start');
                // 玻璃层自带一张暗场景；把当前聊天壁纸推过去，雨滴才是落在「自己的背景」上
                const gbg = glassBackground(() => applyPlan(lastPlan));
                if (f && gbg && f.__awBg !== gbg) { send(key, 'setBackground', gbg); f.__awBg = gbg; }
            }
        });

        if (lf) {
            try {
                if (typeof lf.contentWindow.setWeather === 'function') lf.contentWindow.setWeather(plan.mood);
            } catch (e) { /* 同源被限制时留给图层自己 */ }
            setLookIntensity(lf, planIntensity);
            pushLookBg(lf);
        }
    }

    // ── 该画哪一档：第 3、4 步接进来 ──
    function emotionPlan(chat) {
        const p = prefs();
        const calmLook = p.calmLook || 'calm';
        const calm = { look: calmLook, tint: LOOK_TINT[calmLook] || 'none', value: 0, name: '' };
        if (!chat || !window.ChatBlackbox || !ChatBlackbox.enabled(chat)) return calm;
        let st = null;
        try { st = ChatBlackbox.stateFor(chat); } catch (e) { return calm; }
        if (!st || !Array.isArray(st.slots)) return calm;
        const table = {};
        emotions().forEach(e => { table[e.key] = e; });
        let best = null;
        st.slots.forEach(s => {
            const e = table[s.key];
            if (e && s.value >= CALM_FLOOR && (!best || s.value > best.value)) best = { e: e, value: s.value };
        });
        if (!best) return calm;
        return { look: best.e.look, tint: best.e.tint, value: best.value, name: best.e.name };
    }

    function customPlan() {
        const p = prefs();
        const preset = customPreset();
        if (!preset) return { mood: null, fx: null, sky: 'none' };
        const L = LOOK[preset.kind] || LOOK.calm;
        return {
            mood: L.mood, fx: L.fx, sky: L.sky,
            tint: preset.tint || LOOK_TINT[preset.kind] || 'none',
            fxCount: Math.round(Number(preset.intensity) || p.intensity),
            fxSpeed: 1, splash: true, accumulate: true,
            look: preset.scene, layers: preset.layers, intensity: preset.intensity,
            emotion: '', weather: preset.name || ''
        };
    }

    function planFor() {
        const p = prefs();
        // 只有一个总开关：角色身上的旧 per-char 开关值不再参与判断
        if (!p.on) return { mood: null, fx: null, sky: 'none' };
        if (p.source === 'real') return realPlan();
        if (p.source === 'custom') return customPlan();
        const em = emotionPlan(currentChat());
        const L = LOOK[em.look] || LOOK.calm;
        const dens = em.value ? 0.4 + 0.6 * Math.min(1, em.value / 100) : 1;
        return {
            mood: L.mood, fx: L.fx, sky: L.sky, tint: em.tint,
            fxCount: Math.round(p.intensity * dens),
            fxSpeed: em.value ? 0.8 + em.value / 100 : 1,
            splash: true, accumulate: true, emotion: em.name
        };
    }

    // ── 真实天气：Open-Meteo（geocoding 拿经纬度 → forecast 读数）→ 12 档里的哪一档 ──
    // 数据源从 wttr.in 换掉：wttr.in 是境外服务，WKWebView file:// 下时好时坏；
    // Open-Meteo 免费、无需 key、支持跨域，中文城市名也能查。
    const REAL_LOOK = { clear: 'calm', cloudy: 'overcast', fog: 'fog', storm: 'storm', rain: 'rain', snow: 'snow' };
    const REAL_CACHE_KEY = 'mieWeatherReal';
    const REAL_TTL = 30 * 60 * 1000;
    const GEO_TTL = 30 * 24 * 60 * 60 * 1000;   // 经纬度缓存 30 天，城市坐标基本不变
    let real = null;      // { city, reading, at, failed }
    let realBusy = false;
    let realTimer = null;

    // WMO weather code → 六种状态（和 Open-Meteo 官方文档一致）
    function wmoKind(code) {
        const c = Number(code);
        if (c === 0 || c === 1) return 'clear';
        if (c === 2 || c === 3) return 'cloudy';
        if (c === 45 || c === 48) return 'fog';
        if (c >= 51 && c <= 57) return 'rain';   // 毛毛雨 / 冻毛毛雨
        if (c >= 61 && c <= 67) return 'rain';   // 雨 / 冻雨
        if (c >= 71 && c <= 77) return 'snow';   // 雪
        if (c >= 80 && c <= 82) return 'rain';   // 阵雨
        if (c === 85 || c === 86) return 'snow'; // 阵雪
        if (c >= 95) return 'storm';             // 雷暴（含冰雹）
        return 'cloudy';
    }
    const WMO_LABEL = {
        0: '晴', 1: '大部晴朗', 2: '多云', 3: '阴', 45: '雾', 48: '冻雾',
        51: '毛毛雨', 53: '毛毛雨', 55: '毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
        61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
        71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒',
        80: '阵雨', 81: '阵雨', 82: '强阵雨', 85: '阵雪', 86: '强阵雪',
        95: '雷雨', 96: '雷雨伴冰雹', 99: '雷雨伴冰雹'
    };

    function fetchJson(url, timeout) {
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ac ? setTimeout(() => ac.abort(), timeout || 12000) : 0;
        return fetch(url, { signal: ac ? ac.signal : undefined })
            .then(r => r.ok ? r.json() : null)
            .catch(() => null)
            .finally(() => { if (timer) clearTimeout(timer); });
    }

    // 城市名 → 经纬度：优先用缓存，省名用来消歧（同名城市很多）
    function geocode(city, province) {
        const key = 'mieWeatherGeo';
        let cache = {};
        try { cache = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { cache = {}; }
        const ck = (province || '') + '|' + city;
        const hit = cache[ck];
        if (hit && Date.now() - (hit.at || 0) < GEO_TTL) return Promise.resolve(hit);

        const url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(city) +
            '&count=8&language=zh&format=json';
        return fetchJson(url).then(j => {
            const list = (j && j.results) || [];
            // 优先挑 country=中国、且 admin1（省）能匹配上的
            let best = list.find(x => x.country_code === 'CN' && province && (x.admin1 || '').indexOf(province.slice(0, 2)) >= 0)
                || list.find(x => x.country_code === 'CN');
            if (!best) return null;
            const out = { lat: best.latitude, lon: best.longitude, at: Date.now() };
            cache[ck] = out;
            try { localStorage.setItem(key, JSON.stringify(cache)); } catch (e) { /* 存不下就算了 */ }
            return out;
        });
    }

    // 真正的取数：geocode → forecast → 读数
    function fetchReal(city, province) {
        return geocode(city, province).then(g => {
            if (!g) return null;
            const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + g.lat + '&longitude=' + g.lon +
                '&current=temperature_2m,weather_code,precipitation&timezone=Asia%2FShanghai';
            return fetchJson(url).then(j => {
                const cur = j && j.current;
                if (!cur) return null;
                const code = Number(cur.weather_code);
                const precip = Number(cur.precipitation) || 0;
                const kind = wmoKind(code);
                return {
                    kind: kind,
                    label: WMO_LABEL[code] || fallbackLabel(kind),
                    temp: Math.round(Number(cur.temperature_2m) || 0),
                    precip: precip,
                    level: precip >= 4 ? 3 : precip >= 0.5 ? 2 : 1,
                    text: WMO_LABEL[code] || fallbackLabel(kind)
                };
            });
        });
    }

    function fallbackLabel(kind) {
        return { clear: '晴', cloudy: '多云', rain: '雨', snow: '雪', storm: '雷雨', fog: '雾' }[kind] || '天气';
    }

    function loadRealCache() {
        try {
            const c = JSON.parse(localStorage.getItem(REAL_CACHE_KEY) || 'null');
            if (c && c.reading && c.reading.kind) real = { city: String(c.city || ''), reading: c.reading, at: Number(c.at) || 0, failed: false };
        } catch (e) { real = null; }
    }

    function saveRealCache() {
        if (!real || !real.reading) return;
        try { localStorage.setItem(REAL_CACHE_KEY, JSON.stringify({ city: real.city, reading: real.reading, at: real.at })); } catch (e) { /* 存不下就算了 */ }
    }

    function realCityInfo() {
        const p = prefs();
        if (p.side === 'char') {
            const w = chatWeather(currentChat());
            return { city: String(w.city || '').trim(), province: String((w.cityObj && w.cityObj.p) || '').trim() };
        }
        return { city: String(p.myCity || '').trim(), province: String((p.myCityObj && p.myCityObj.p) || '').trim() };
    }

    function realCity() { return realCityInfo().city; }

    // 雨夹雪、大雪这些级别差，落到不同的档上
    function lookKey(r) {
        if (!r) return 'calm';
        const p = prefs();
        if (p.tempOn && r.temp != null && r.temp !== '') {
            const t = Number(r.temp);
            if (Number.isFinite(t)) {
                const ordered = tempBands().slice().sort((a, b) => (a.max == null ? Infinity : a.max) - (b.max == null ? Infinity : b.max));
                const hit = ordered.find(b => b.max == null || t <= Number(b.max));
                if (hit) return LOOK[hit.look] ? hit.look : 'calm';
            }
        }
        if (r.kind === 'rain') return r.level >= 2 ? 'rain' : 'drizzle';
        if (r.kind === 'snow') return r.level >= 3 ? 'sleet' : 'snow';
        return REAL_LOOK[r.kind] || 'calm';
    }

    function refreshReal(force) {
        const p = prefs();
        if (!p.on || p.source !== 'real' || realBusy) return;
        const info = realCityInfo();
        const city = info.city;
        if (!city) return;                       // 没选城市就不查，不按 IP 猜
        if (!force && real && real.city === city && Date.now() - real.at < REAL_TTL) return;
        if (navigator.onLine === false) {       // 断网时不敲门，接着用上一次读数，画面不跳
            paintReal(); applyPlan(planFor()); return;
        }
        realBusy = true;
        fetchReal(city, info.province).then(r => {
            if (r) {
                real = { city: city, reading: r, at: Date.now(), failed: false };
                saveRealCache();
            } else if (real && real.reading && real.city === city) {
                real.failed = true;   // 查不到就接着用上一次，画面不许跳
            } else {
                real = { city: city, reading: null, at: Date.now(), failed: true };
            }
        }).catch(() => {
            if (real) real.failed = true;
        }).then(() => {
            realBusy = false;
            paintReal();
            applyPlan(planFor());
        });
    }

    function realText(r) {
        if (!r) return '';
        const label = r.label || fallbackLabel(r.kind);
        return label + ' ' + r.temp + '℃';
    }

    function realPlan() {
        const p = prefs();
        const r = real && real.reading ? real.reading : null;
        const L = LOOK[lookKey(r)] || LOOK.calm;
        const dens = r ? (r.level >= 3 ? 1 : r.level === 2 ? 0.7 : 0.4) : 1;
        return {
            mood: L.mood, fx: L.fx, sky: L.sky, tint: 'none',
            fxCount: Math.round(p.intensity * dens),
            fxSpeed: 1, splash: true, accumulate: true,
            emotion: '', weather: realText(r)
        };
    }

    function paintReal() {
        const el = document.getElementById('aw-real-now');
        if (!el) return;
        if (!real) { el.textContent = ''; return; }
        if (!real.reading) { el.textContent = '没查到'; return; }
        const t = new Date(real.at);
        el.textContent = (real.city || '按定位') + ' · ' + realText(real.reading) + ' · ' +
            ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
    }

    function startRealTimer() {
        if (realTimer) return;
        realTimer = setInterval(() => refreshReal(false), REAL_TTL);
    }

    function sync() {
        if (!isAppMode()) { teardown(); return; }
        buildHosts();
        watchC();
        startBubbles();
        if (prefs().source === 'real') refreshReal(false);
        applyPlan(planFor());
    }

    function teardown() {
        stopBubbles();
        /* zk12：remove 在类不存在时也会重设 class 属性产生 mutation record，
           不加守卫会让 body class 观察者无限自触发（主线程被微任务级联焊死） */
        if (document.body.classList.contains('aw-look')) document.body.classList.remove('aw-look');
        const box = document.getElementById('a-weather');
        if (box && box.style.display !== 'none') box.style.display = 'none';
        const look = document.getElementById('a-weather-look');
        if (look && look.style.display !== 'none') look.style.display = 'none';
    }

    // ── 设置面板（A 模式 · 聊天设置 · 美化）──
    const OPTS = {
        source: [['emotion', '角色情绪'], ['real', '真实天气'], ['custom', '自定义']],
        side: [['me', '我这边'], ['char', '角色那边']],
        look: [['none', '不铺'], ['a', '琉璃'], ['b', '山谷'], ['c', '流光']]
    };

    function row(label, controlHtml, id) {
        return `<div class="kkt-item"${id ? ` id="${id}"` : ''}><div class="kkt-item-label">${label}</div>` +
            `<div class="kkt-item-control">${controlHtml}<span class="kkt-arrow">›</span></div></div>`;
    }

    // 城市按钮：显示已选城市，点开省市区三级选择
    function cityLabel(obj, fallback) {
        if (obj && obj.c) return [obj.p, obj.c, obj.d].filter(Boolean).join(' · ');
        return fallback || '选择城市';
    }

    function selectHtml(id, opts, val) {
        return `<select id="${id}" style="border:none;background:transparent;text-align:right;">` +
            opts.map(o => `<option value="${o[0]}"${o[0] === val ? ' selected' : ''}>${o[1]}</option>`).join('') +
            '</select>';
    }

    function switchHtml(id, checked) {
        return `<label class="lgs-switch" data-ios-cb-skip data-native-toggle><input type="checkbox" id="${id}"${checked ? ' checked' : ''}><span class="lgs-track"><span class="lgs-knob"></span></span></label>`;
    }

    function customOptionsHtml() {
        const p = prefs(), list = customPresets();
        if (!list.length) return '<option value="">还没有预设</option>';
        const cur = list.some(x => x.id === p.customId) ? p.customId : list[0].id;
        return list.map(x => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
    }

    // 自定义气象预设弹窗：气象档 + 背景色调 + 背景页 + 强度 + 图层
    let presetMask = null;
    function openPresetEditor(done) {
        if (presetMask) presetMask.remove();
        const p = prefs();
        const seed = normPreset({
            name: '自定义气象',
            kind: 'rain',
            tint: 'cool',
            scene: LOOK_SRC[p.look] ? p.look : 'none',
            intensity: p.intensity,
            layers: p.layers
        });
        const mask = document.createElement('div');
        mask.className = 'aw-preset-mask';
        mask.innerHTML =
            '<div class="aw-preset-panel">' +
            '<div class="aw-preset-title">新建自定义气象</div>' +
            '<label class="aw-pp-field"><span>名称</span><input type="text" id="aw-pp-name" maxlength="24" placeholder="给这个气象起个名字"></label>' +
            '<label class="aw-pp-field"><span>气象</span><select id="aw-pp-kind">' +
            LOOK_OPTS.map(l => `<option value="${l[0]}">${l[1]}</option>`).join('') + '</select></label>' +
            '<label class="aw-pp-field"><span>背景色调</span><select id="aw-pp-tint">' +
            TINT_OPTS.map(t => `<option value="${t[0]}">${t[1]}</option>`).join('') + '</select></label>' +
            '<label class="aw-pp-field"><span>背景</span><select id="aw-pp-scene">' +
            OPTS.look.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('') + '</select></label>' +
            '<label class="aw-pp-field"><span>强度</span><input type="range" id="aw-pp-int" min="10" max="100" step="1"></label>' +
            '<div class="aw-pp-sub">图层</div>' +
            '<div class="aw-pp-layers">' +
            '<label><input type="checkbox" data-layer="fx" data-ios-cb-skip>雨雪雾</label>' +
            '<label><input type="checkbox" data-layer="sky" data-ios-cb-skip>天空</label>' +
            '<label><input type="checkbox" data-layer="caustic" data-ios-cb-skip>水波</label>' +
            '<label><input type="checkbox" data-layer="glass" data-ios-cb-skip>雨水玻璃</label>' +
            '</div>' +
            '<div class="aw-pp-btns"><button type="button" id="aw-pp-cancel">取消</button>' +
            '<button type="button" id="aw-pp-ok">确定</button></div>' +
            '<div class="aw-pp-tip">保存后可在「预设」下拉里选择</div>' +
            '</div>';
        document.body.appendChild(mask);
        presetMask = mask;

        const $ = s => mask.querySelector(s);
        $('#aw-pp-name').value = seed.name;
        $('#aw-pp-kind').value = seed.kind;
        $('#aw-pp-tint').value = seed.tint;
        $('#aw-pp-scene').value = seed.scene;
        $('#aw-pp-int').value = seed.intensity;
        mask.querySelectorAll('input[data-layer]').forEach(cb => { cb.checked = !!seed.layers[cb.dataset.layer]; });

        // 选气象时自动带出这一档的默认色调；用户改过色调就不再覆盖
        let tintTouched = false;
        $('#aw-pp-tint').addEventListener('change', () => { tintTouched = true; });
        $('#aw-pp-kind').addEventListener('change', e => {
            if (!tintTouched) $('#aw-pp-tint').value = LOOK_TINT[e.target.value] || 'none';
        });

        const close = () => { mask.remove(); if (presetMask === mask) presetMask = null; };
        mask.addEventListener('click', e => { if (e.target === mask) close(); });
        $('#aw-pp-cancel').addEventListener('click', close);
        $('#aw-pp-ok').addEventListener('click', () => {
            const layers = {};
            mask.querySelectorAll('input[data-layer]').forEach(cb => { layers[cb.dataset.layer] = cb.checked; });
            const preset = normPreset({
                name: $('#aw-pp-name').value,
                kind: $('#aw-pp-kind').value,
                tint: $('#aw-pp-tint').value,
                scene: $('#aw-pp-scene').value,
                intensity: $('#aw-pp-int').value,
                layers: layers
            });
            close();
            if (typeof done === 'function') done(preset);
        });
        mask.style.display = 'flex';
        setTimeout(() => { try { $('#aw-pp-name').focus(); } catch (e) { } }, 30);
    }

    // ── 预设管理：列出自己建的气象，可逐条删除 ──
    let mgrMask = null;
    function openPresetManager(onChange) {
        if (mgrMask) { mgrMask.remove(); mgrMask = null; }
        const mask = document.createElement('div');
        mask.className = 'aw-preset-mask';
        mask.innerHTML =
            '<div class="aw-preset-panel">' +
            '<div class="aw-preset-title">管理气象预设</div>' +
            '<div class="aw-mgr-list" id="aw-mgr-list"></div>' +
            '<div class="aw-pp-tip">删除后不可恢复，正在用的预设会自动换成剩下的第一个</div>' +
            '<div class="aw-pp-btns"><button type="button" id="aw-mgr-close">关闭</button></div>' +
            '</div>';
        document.body.appendChild(mask);
        mgrMask = mask;

        const listEl = mask.querySelector('#aw-mgr-list');
        const kindLabel = k => {
            const hit = LOOK_OPTS.find(l => l[0] === k);
            return hit ? hit[1] : '未知';
        };
        const render = () => {
            const list = customPresets();
            if (!list.length) {
                listEl.innerHTML = '<div class="aw-mgr-empty">还没有建过预设</div>';
                return;
            }
            listEl.innerHTML = list.map(x =>
                `<div class="aw-mgr-row"><span class="aw-mgr-name">${esc(x.name)}</span>` +
                `<span class="aw-mgr-kind">${esc(kindLabel(x.kind))}</span>` +
                `<button type="button" class="aw-mgr-del" data-id="${esc(x.id)}">删除</button></div>`
            ).join('');
        };
        render();

        const close = () => { mask.remove(); if (mgrMask === mask) mgrMask = null; };
        mask.addEventListener('click', e => { if (e.target === mask) close(); });
        mask.querySelector('#aw-mgr-close').addEventListener('click', close);
        listEl.addEventListener('click', async e => {
            const btn = e.target.closest && e.target.closest('.aw-mgr-del');
            if (!btn) return;
            const id = btn.dataset.id;
            const p = prefs();
            const arr = customPresets();
            const hit = arr.find(x => x.id === id);
            const i = arr.findIndex(x => x.id === id);
            if (i < 0) return;
            arr.splice(i, 1);
            if (p.customId === id) p.customId = arr.length ? arr[0].id : '';
            render();
            try { await saveData(); } catch (err) { console.error('[Weather] save failed:', err); }
            applyPlan(planFor());
            if (typeof onChange === 'function') onChange();
            if (window.showToast) showToast('已删除「' + ((hit && hit.name) || '预设') + '」');
        });
        mask.style.display = 'flex';
    }

    // ── 省市区三级选择弹层 ──
    let cityPicker = null;
    function openCityPicker(cur, fallback, done) {
        const areas = window.CHINA_AREAS || [];
        if (!areas.length) { if (window.showToast) showToast('城市数据没加载'); return; }
        if (!cityPicker) {
            const mask = document.createElement('div');
            mask.className = 'aw-city-mask';
            mask.innerHTML = '<div class="aw-city-panel">' +
                '<div class="aw-city-title">选择城市</div>' +
                '<div class="aw-city-sels">' +
                '<select id="aw-p-prov" aria-label="省"></select>' +
                '<select id="aw-p-city" aria-label="市"></select>' +
                '<select id="aw-p-dist" aria-label="区"></select>' +
                '</div>' +
                '<div class="aw-city-btns"><button type="button" id="aw-p-cancel">取消</button>' +
                '<button type="button" id="aw-p-ok">确定</button></div>' +
                '</div>';
            document.body.appendChild(mask);
            mask.addEventListener('click', e => { if (e.target === mask) mask.style.display = 'none'; });
            mask.querySelector('#aw-p-cancel').addEventListener('click', () => { mask.style.display = 'none'; });
            cityPicker = mask;
        }
        const mask = cityPicker;
        const pSel = mask.querySelector('#aw-p-prov');
        const cSel = mask.querySelector('#aw-p-city');
        const dSel = mask.querySelector('#aw-p-dist');

        function fillProvinces() {
            pSel.innerHTML = areas.map((pr, i) => `<option value="${i}">${pr[0]}</option>`).join('');
        }
        function fillCities() {
            const pr = areas[+pSel.value] || areas[0];
            cSel.innerHTML = (pr[2] || []).map((c, i) => `<option value="${i}">${c[0]}</option>`).join('');
        }
        function fillDistricts() {
            const pr = areas[+pSel.value] || areas[0];
            const c = (pr[2] || [])[+cSel.value];
            dSel.innerHTML = '<option value="">不限定区县</option>' +
                ((c && c[1]) || []).map(d => `<option value="${d}">${d}</option>`).join('');
        }
        // 回填已选：按名字找省、市、区；只有旧市名（没存 cityObj）时反查它属于哪个省
        fillProvinces();
        const pName = (cur && cur.p) || '';
        const cName = (cur && cur.c) || fallback || '';
        const dName = (cur && cur.d) || '';
        let pi = areas.findIndex(pr => pr[0] === pName || (cName && cName.indexOf(pr[0]) === 0));
        if (pi < 0 && cName) {
            pi = areas.findIndex(pr => (pr[2] || []).some(c => c[0] === cName || cName.indexOf(c[0]) >= 0));
        }
        pSel.value = pi >= 0 ? pi : 0;
        fillCities();
        const pr0 = areas[+pSel.value];
        let ci = (pr0[2] || []).findIndex(c => c[0] === cName || (cName && cName.indexOf(c[0]) >= 0));
        cSel.value = ci >= 0 ? ci : 0;
        fillDistricts();
        if (dName) dSel.value = dName;

        pSel.onchange = () => { fillCities(); fillDistricts(); };
        cSel.onchange = fillDistricts;
        mask.querySelector('#aw-p-ok').onclick = () => {
            const pr = areas[+pSel.value];
            const c = (pr[2] || [])[+cSel.value];
            if (!c) return;
            const obj = { p: pr[0], c: c[0], d: dSel.value || '' };
            mask.style.display = 'none';
            done(obj);
        };
        mask.style.display = 'flex';
    }

    function tempRowsHtml() {
        const bands = tempBands();
        return bands.map((b, i) => {
            const label = b.max == null ? '以上'
                : `≤ <input type="number" class="aw-band-max" value="${esc(b.max)}"> ℃`;
            return `<div class="kkt-item aw-band" data-i="${i}"><div class="kkt-item-label">${label}</div>` +
                `<div class="kkt-item-control"><select class="aw-band-look">` +
                LOOK_OPTS.map(l => `<option value="${l[0]}"${l[0] === b.look ? ' selected' : ''}>${l[1]}</option>`).join('') +
                `</select></div></div>`;
        }).join('');
    }

    function buildGroup() {
        const tab = document.getElementById('setting-tab-style');
        if (!tab || !isAppMode() || document.getElementById('a-weather-section')) return;
        const p = prefs();
        const chat = currentChat();
        const w = chatWeather(chat);
        const hasChat = !!chat;
        const isReal = p.source === 'real';
        // 气象 + 情绪 装进同一个独立大区块，跟其他设置卡片分开
        const section = document.createElement('div');
        section.className = 'kkt-group';
        section.id = 'a-weather-section';
        const group = document.createElement('div');
        group.className = 'a-weather-group folded';
        group.id = 'a-weather-group';
        group.innerHTML = [
            row('气象', switchHtml('aw-on', p.on), 'aw-head'),
            '<div class="aw-body">' + [
                row('天气来源', selectHtml('aw-source', OPTS.source, p.source)),
                `<div id="aw-custom-row" style="display:${p.source === 'custom' ? '' : 'none'}"><div class="kkt-item"><div class="kkt-item-label">预设</div>` +
                `<div class="kkt-item-control"><select id="aw-custom-sel" style="border:none;background:transparent;text-align:right;">${customOptionsHtml()}</select>` +
                `<button type="button" class="aw-preset-mgr" id="aw-custom-manage">管理</button>` +
                `<button type="button" class="aw-preset-add" id="aw-custom-add" aria-label="新建自定义气象">＋</button></div></div></div>`,
                `<div id="aw-side-row" style="display:${isReal ? '' : 'none'}">${row('取哪边', selectHtml('aw-side', OPTS.side, p.side))}</div>`,
                `<div id="aw-mycity-row" style="display:${isReal && p.side === 'me' ? '' : 'none'}">${row('我的城市', `<button type="button" class="aw-city-btn" id="aw-mycity">${cityLabel(p.myCityObj, p.myCity)}</button>`)}</div>`,
                `<div id="aw-charcity-row" style="display:${isReal && hasChat && p.side === 'char' ? '' : 'none'}">${row('角色城市', `<button type="button" class="aw-city-btn" id="aw-charcity">${cityLabel(w.cityObj, w.city)}</button>`)}</div>`,
                `<div id="aw-real-row" style="display:${isReal ? '' : 'none'}"><div class="kkt-item"><div class="kkt-item-label">现在</div><div class="kkt-item-control"><span id="aw-real-now"></span></div></div></div>`,
                `<div id="aw-temp-row" style="display:${isReal ? '' : 'none'}">${row('气温分档', switchHtml('aw-temp-on', p.tempOn))}</div>`,
                `<div id="aw-temp-bands" style="display:${isReal && p.tempOn ? '' : 'none'}">${tempRowsHtml()}</div>`,
                row('高级', '', 'aw-advanced-head') +
                '<div id="aw-advanced" class="aw-advanced folded">' + [
                    row('雨雪雾', switchHtml('aw-l-fx', p.layers.fx)),
                    row('天空', switchHtml('aw-l-sky', p.layers.sky)),
                    row('水波', switchHtml('aw-l-caustic', p.layers.caustic)),
                    row('雨水玻璃', switchHtml('aw-l-glass', p.layers.glass)),
                    row('背景', selectHtml('aw-look', OPTS.look, p.look)),
                    row('背景照片', `<img id="aw-bg-thumb" alt="">` +
                        `<label class="aw-bg-btn" for="aw-bg-file">上传</label>` +
                        `<button type="button" class="aw-bg-btn" id="aw-bg-clear">清除</button>` +
                        `<input type="file" id="aw-bg-file" accept="image/*" style="display:none;">`),
                    row('强度', `<input type="range" id="aw-int" min="10" max="100" step="1" value="${p.intensity}">`)
                ].join('') + '</div>'
            ].join('') + '</div>'
        ].join('');
        section.appendChild(group);
        // 情绪块：默认收起，只显示一行标题
        buildEmoGroup(section);
        // 气象 + 情绪整块放在美化页最底部（用户要求：气象/情绪下沉到页面最后）
        tab.appendChild(section);

        // 整块默认折叠：点「气象」那一行才展开，开关本身不算点行
        group.querySelector('#aw-head').addEventListener('click', e => {
            if (e.target.closest('.lgs-switch, .kkt-switch')) return;
            group.classList.toggle('folded');
        });
        // 高级区单独折叠
        group.querySelector('#aw-advanced-head').addEventListener('click', e => {
            const adv = group.querySelector('#aw-advanced');
            adv.classList.toggle('folded');
            e.currentTarget.classList.toggle('open', !adv.classList.contains('folded'));
        });

        const save = async () => {
            try { await saveData(); } catch (e) { console.error('[Weather] save failed:', e); }
            applyPlan(planFor());
        };
        const q = sel => group.querySelector(sel);

        // 城市行显隐：只有真实天气 + 对应那边才露出来
        const paintCityRows = () => {
            const pp = prefs();
            const real = pp.source === 'real';
            q('#aw-side-row').style.display = real ? '' : 'none';
            q('#aw-mycity-row').style.display = (real && pp.side === 'me') ? '' : 'none';
            q('#aw-charcity-row').style.display = (real && pp.side === 'char' && !!currentChat()) ? '' : 'none';
            q('#aw-real-row').style.display = real ? '' : 'none';
            q('#aw-temp-row').style.display = real ? '' : 'none';
            q('#aw-temp-bands').style.display = (real && pp.tempOn) ? '' : 'none';
        };

        // 自定义：预设行只在「自定义」来源下露出来
        const paintCustomRow = () => {
            const list = customPresets();
            const pp = prefs();
            q('#aw-custom-row').style.display = pp.source === 'custom' ? '' : 'none';
            if (!list.length) { pp.customId = ''; }
            else if (!list.some(x => x.id === pp.customId)) pp.customId = list[0].id;
            q('#aw-custom-sel').innerHTML = list.length
                ? list.map(x => `<option value="${esc(x.id)}"${x.id === pp.customId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')
                : '<option value="">还没有预设</option>';
        };

        q('#aw-on').addEventListener('change', e => { prefs().on = e.target.checked; save(); });
        q('#aw-source').addEventListener('change', e => {
            prefs().source = e.target.value;
            paintCityRows();
            paintCustomRow();
            save();
            if (e.target.value === 'real') refreshReal(true);
        });
        q('#aw-custom-sel').addEventListener('change', e => {
            prefs().customId = e.target.value;
            save();
        });
        q('#aw-custom-add').addEventListener('click', () => {
            openPresetEditor(preset => {
                customPresets().push(preset);
                const pp = prefs();
                pp.customId = preset.id;
                if (pp.source !== 'custom') { pp.source = 'custom'; q('#aw-source').value = 'custom'; paintCityRows(); }
                paintCustomRow();
                save();
            });
        });
        q('#aw-custom-manage').addEventListener('click', () => {
            openPresetManager(() => paintCustomRow());
        });
        q('#aw-side').addEventListener('change', e => { prefs().side = e.target.value; paintCityRows(); save(); refreshReal(true); });
        q('#aw-temp-on').addEventListener('change', e => {
            prefs().tempOn = e.target.checked;
            q('#aw-temp-bands').style.display = e.target.checked ? '' : 'none';
            save();
        });
        group.addEventListener('change', e => {
            const t = e.target;
            if (!t.closest || !t.closest('.aw-band')) return;
            const band = tempBands()[+t.closest('.aw-band').dataset.i];
            if (!band) return;
            if (t.classList.contains('aw-band-max')) {
                const v = t.value.trim();
                if (v === '') return;
                band.max = v === '-' ? band.max : Number(v);
            } else if (t.classList.contains('aw-band-look')) {
                band.look = t.value;
            } else return;
            save();
        });
        // 城市点选：省 → 市 → 区 三级
        q('#aw-mycity').addEventListener('click', () => {
            openCityPicker(p.myCityObj, p.myCity, obj => {
                prefs().myCityObj = obj; prefs().myCity = obj.c;
                q('#aw-mycity').textContent = cityLabel(obj);
                save(); refreshReal(true);
            });
        });
        q('#aw-charcity').addEventListener('click', () => {
            const cw = chatWeather(currentChat());
            openCityPicker(cw.cityObj, cw.city, obj => {
                cw.cityObj = obj; cw.city = obj.c;
                q('#aw-charcity').textContent = cityLabel(obj);
                save(); refreshReal(true);
            });
        });
        [['#aw-l-fx', 'fx'], ['#aw-l-sky', 'sky'], ['#aw-l-caustic', 'caustic'], ['#aw-l-glass', 'glass']].forEach(pair => {
            q(pair[0]).addEventListener('change', e => { prefs().layers[pair[1]] = e.target.checked; save(); });
        });
        q('#aw-look').addEventListener('change', e => { prefs().look = e.target.value; save(); });
        q('#aw-int').addEventListener('change', e => { prefs().intensity = +e.target.value; save(); });

        const thumb = q('#aw-bg-thumb');
        const paintBg = () => {
            const bg = prefs().bg || '';
            if (bg) thumb.src = bg; else thumb.removeAttribute('src');
            thumb.style.display = bg ? 'block' : 'none';
        };
        q('#aw-bg-file').addEventListener('change', async e => {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file || !/^image\//i.test(file.type || '')) return;
            let url = '';
            try { url = await compressImage(file, { quality: 0.8, maxWidth: 1440, maxHeight: 1440 }); }
            catch (err) { showToast('图片读不出来'); return; }
            if (!url || url.length > 2.5e6) { showToast('这张太大了，换一张'); return; }
            prefs().bg = url;
            await save();
            paintBg();
        });
        q('#aw-bg-clear').addEventListener('click', async () => {
            if (!prefs().bg) return;
            prefs().bg = '';
            await save();
            reloadLook();
            reloadLayer('glass');
            paintBg();
        });
        paintBg();

        paintReal();
        paintCustomRow();
    }

    function emoRowsHtml() {
        const p = prefs();
        return [
            row('平静', selectHtml('aw-calm-look', LOOK_OPTS, p.calmLook || 'calm')),
            emotions().map((e, i) =>
                `<div class="kkt-item aw-emo" data-i="${i}">` +
                `<div class="kkt-item-label"><input type="text" class="aw-emo-name" value="${esc(e.name)}">` +
                `<input type="text" class="aw-emo-desc" value="${esc(e.desc)}"></div>` +
                `<div class="kkt-item-control">` +
                `<select class="aw-emo-look">` + LOOK_OPTS.map(l => `<option value="${l[0]}"${l[0] === e.look ? ' selected' : ''}>${l[1]}</option>`).join('') + `</select>` +
                `<button type="button" class="aw-emo-del">✕</button></div></div>`
            ).join('')
        ].join('');
    }

    function buildEmoGroup(section) {
        section = section || document.getElementById('a-weather-section');
        if (!section || document.getElementById('a-weather-emo-group')) return;
        const group = document.createElement('div');
        group.className = 'a-weather-group emo-folded';
        group.id = 'a-weather-emo-group';
        // 标题行只放「情绪」+箭头；新增按钮和条目都在展开区里
        group.innerHTML =
            row('情绪', '', 'aw-emo-head') +
            '<div class="aw-emo-body">' +
            '<div class="kkt-item"><div class="kkt-item-label"></div><div class="kkt-item-control">' +
            '<button type="button" class="aw-emo-btn" id="aw-emo-add">新增</button></div></div>' +
            emoRowsHtml() + '</div>';
        section.appendChild(group);

        const save = async () => {
            try { await saveData(); } catch (e) { console.error('[Weather] save failed:', e); }
            applyPlan(planFor());
        };
        // 重建情绪块：保留展开状态
        const reBuild = () => {
            const wasOpen = !group.classList.contains('emo-folded');
            const host = group.parentNode;
            group.remove();
            buildEmoGroup(host);
            const next = document.getElementById('a-weather-emo-group');
            if (next && wasOpen) next.classList.remove('emo-folded');
        };
        // 每次现取现改：saveData 之后 db 里的数组可能被换掉，缓存下来会写到旧副本上
        const at = el => emotions()[+el.closest('.aw-emo').dataset.i];

        // 点标题行展开/收起（点新增按钮不算）
        group.querySelector('#aw-emo-head').addEventListener('click', e => {
            if (e.target.closest('#aw-emo-add')) return;
            group.classList.toggle('emo-folded');
        });
        group.querySelector('#aw-emo-add').addEventListener('click', async () => {
            emotions().push({ key: 'e' + Date.now().toString(36), name: '新情绪', halflife: 24, desc: '', look: 'calm', tint: 'none' });
            await save();
            reBuild();
        });
        group.addEventListener('change', async e => {
            const t = e.target;
            if (t.id === 'aw-calm-look') { prefs().calmLook = t.value; await save(); return; }
            if (!t.closest || !t.closest('.aw-emo')) return;
            const it = at(t);
            if (t.classList.contains('aw-emo-look')) it.look = t.value;
            else if (t.classList.contains('aw-emo-desc')) it.desc = t.value.trim();
            else if (t.classList.contains('aw-emo-name')) {
                const v = t.value.trim();
                const dup = emotions().some((x, i) => i !== +t.closest('.aw-emo').dataset.i && (x.name === v || x.key === v));
                if (!v || dup) { t.value = it.name; return; }
                it.name = v;
            }
            await save();
        });
        group.addEventListener('click', async e => {
            const btn = e.target.closest && e.target.closest('.aw-emo-del');
            if (!btn) return;
            const arr = emotions();
            if (arr.length <= 1) return;
            arr.splice(+btn.closest('.aw-emo').dataset.i, 1);
            await save();
            reBuild();
        });
    }

    function removeEmoGroup() {
        const g = document.getElementById('a-weather-emo-group');
        if (g) g.remove();
    }

    function removeGroup() {
        const s = document.getElementById('a-weather-section');
        if (s) s.remove();
    }

    // 打开聊天设置时刷新面板里的值
    const origLoad = window.loadSettingsToSidebar;
    window.loadSettingsToSidebar = function () {
        const r = origLoad && origLoad.apply(this, arguments);
        removeGroup();
        setTimeout(buildGroup, 0);
        return r;
    };

    // 聊天页切换角色 / 进出聊天时同步画面
    let watching = false, cWatching = false, scheduleSync = () => {};
    // C 模式的外壳常驻，主页/聊天页只切 #c-cv 的 on，外壳 class 不一定变
    function watchC() {
        if (cWatching || typeof MutationObserver === 'undefined') return;
        const capp = document.getElementById('c-app');
        if (!capp) return;
        cWatching = true;
        new MutationObserver(scheduleSync).observe(capp, { attributes: true, attributeFilter: ['class'], subtree: true });
    }
    function watch() {
        if (watching || typeof MutationObserver === 'undefined') return;
        watching = true;
        /* zk12：回调合并到宏任务，防同步级联；连续变更只跑一次 sync */
        let queued = false;
        scheduleSync = () => {
            if (queued) return;
            queued = true;
            setTimeout(() => { queued = false; sync(); }, 0);
        };
        new MutationObserver(scheduleSync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        const nameEl = document.getElementById('a-name');
        if (nameEl) new MutationObserver(scheduleSync).observe(nameEl, { childList: true, characterData: true, subtree: true });
        // Phone 模式：监听 .phone-screen 内 .screen 的 active 切换（设置页 ↔ 聊天页）
        const phone = document.querySelector('.phone-screen');
        if (phone) {
            new MutationObserver(scheduleSync).observe(phone, { attributes: true, attributeFilter: ['class'], subtree: true });
        }
        // 聊天页每次换角色都会整块重建 innerHTML，挂在里面的图层会被一起冲掉 → 重建后再补挂一次
        const scr = document.getElementById('chat-room-screen');
        if (scr) new MutationObserver(scheduleSync).observe(scr, { childList: true });
        watchC();
    }

    window.MieWeather = {
        prefs: prefs,
        sync: sync,
        apply: applyPlan,
        planFor: planFor,
        slots: slots,
        emotionNote: emotionNote,
        buildGroup: buildGroup,
        removeGroup: removeGroup,
        buildEmoGroup: buildEmoGroup,
        removeEmoGroup: removeEmoGroup,
        realState: () => real,
        refreshReal: refreshReal,
        bubbleList: bubbleList,
        pushBubbles: pushBubbles
    };

    // TA 每写完一轮黑箱，画面跟着换一档
    function hookBlackbox() {
        const BB = window.ChatBlackbox;
        if (!BB || BB.__weatherHook || typeof BB.onReply !== 'function') return;
        BB.__weatherHook = true;
        const orig = BB.onReply;
        BB.onReply = function () {
            const out = orig.apply(this, arguments);
            setTimeout(sync, 0);
            return out;
        };
    }

    // 切走的时候别白算：量矩形的轮询停掉；切回来重新排一档，断网期间攒下的变化也补上
    function bindWake() {
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stopBubbles();
            else sync();
        });
        window.addEventListener('online', () => {
            const p = prefs();
            if (p.on && p.source === 'real') refreshReal(true);
        });
    }

    // A 模式的 body 标记可能比本文件晚一步打上，所以先挂监听，再按当前状态决定挂不挂图层
    function boot() {
        watch();
        bindWake();
        hookBlackbox();
        loadRealCache();
        startRealTimer();
        ensureStyle();
        if (isAppMode()) {
            buildHosts();
            sync();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
