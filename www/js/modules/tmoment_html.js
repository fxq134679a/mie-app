/* ============================================================
   此时此刻 —— 线下模式（复刻糯叽叽「此時此刻」阅读器）
   v3：结构对齐原版 #this-moment-screen
   ============================================================ */
(function () {
    'use strict';

    // ---------- 工具 ----------
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    function uid() { return 'tm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function nowStr() { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`; }
    function dateShort() { const d = new Date(); return `${d.getMonth() + 1}月${d.getDate()}日`; }

    function cfg() {
        const s = (typeof db !== 'undefined' && db.tmoment) ? db.tmoment : null;
        return s && typeof s === 'object' ? s : { scenes: [], favs: [], invites: [], settings: {} };
    }
    function saveCfg() { try { if (typeof saveData === 'function') saveData(); } catch (e) { } }

    const SET = () => (cfg().settings = cfg().settings || {});
    function setS(key, val) { cfg().settings = cfg().settings || {}; cfg().settings[key] = val; saveCfg(); }

    // ---------- 状态 ----------
    let curSceneId = null;
    let mode = 'solo';            // 兼容字段：normal→solo | observe | story
    let generating = false;
    let aiAbort = null;
    function setSendStop(on) {
        const b = document.getElementById('tm-send-btn');
        if (!b) return;
        b.classList.toggle('stop', !!on);
        b.title = on ? '终止生成' : '发送';
        if (on) b.innerHTML = '<span class="tm-stop-sq"></span>';
        else if (b.dataset.sendIcon) b.innerHTML = b.dataset.sendIcon;
    }
    let pendingPhotos = [];       // 给TA看图：待发送照片 dataURL
    let drawerState = { view: 'list', search: '', date: '', manage: false, showSearch: false };
    let manageSel = new Set();

    // 阅读器窗口：只渲染最近 N 层，滚到顶再往前加载（原版每次 +10）
    const STORY_STEP = 10;
    let storyWindow = STORY_STEP;
    let storyPendingScroll = null;   // {h, t} 加载更早后要还原的滚动位置
    let loadingEarlier = false;
    // 载入状态：ok | loading | stuck | failed
    let loadState = 'ok';
    let loadTimer = null;
    let lastSceneForWindow = null;

    function scenesOf(m) { return cfg().scenes.filter(s => (s.mode || 'solo') === m); }
    function curScene() { return cfg().scenes.find(s => s.id === curSceneId) || null; }
    function charsOf(sc) {
        if (!sc) return [];
        return (sc.charIds || []).map(id => getChar(id)).filter(Boolean);
    }
    function getChar(id) {
        return (typeof db !== 'undefined' && db.characters) ? db.characters.find(c => c.id === id) : null;
    }
    function charName(c) { return c ? (c.realName || c.name) : ''; }

    // ---------- 开场白：主开场白 + 其他开场白 ----------
    // 其他开场白按角色存：cfg().altGreetings = { 角色id: ['…', '…'] }
    // 没有手动存过时，默认吃角色卡里读进来的开场白（第一条是主开场白，后面的算「其他」）
    let greetSwipe = null;   // 本次渲染要显示切换条的楼层面板 { pid, index, total }

    function altGreetingsOf(cid) {
        const map = cfg().altGreetings = cfg().altGreetings || {};
        if (Array.isArray(map[cid])) return map[cid];
        const c = getChar(cid);
        const card = Array.isArray(c && c.tmCardGreetings)
            ? c.tmCardGreetings.filter(x => typeof x === 'string' && x.trim()) : [];
        return card.slice(1);
    }
    function setAltGreetings(cid, arr) {
        const map = cfg().altGreetings = cfg().altGreetings || {};
        map[cid] = (arr || []).map(x => String(x == null ? '' : x));
        saveCfg();
    }
    function greetSub(t, c, sc) {
        const me = sc ? meInfo(sc) : { name: '我' };
        return String(t == null ? '' : t)
            .replace(/\{\{\s*char\s*\}\}|<BOT>/gi, charName(c))
            .replace(/\{\{\s*user\s*\}\}|<USER>/gi, me.name || '我')
            .replace(/\{char\}/g, charName(c))
            .replace(/\{name\}/g, charName(c))
            .replace(/\{user\}/g, me.name || '我');
    }
    function greetMainRaw(c) {
        if (SET().greetingOn === false) return '';
        const gt = String(SET().greetingText || '').trim();
        return gt || (c ? autoOpeningText(c) : '');
    }
    function greetLists(cid, sc) {
        const c = getChar(cid);
        const raw = [greetMainRaw(c), ...altGreetingsOf(cid)]
            .map(x => String(x || '').trim()).filter(Boolean);
        return { raw, display: raw.map(t => greetSub(t, c, sc)) };
    }
    function greetSwipeInfo(sc) {
        if (!sc || generating) return null;
        const cid = (sc.charIds || [])[0];
        if (!cid) return null;
        const paras = sc.paras || [];
        if (paras.length !== 1) return null;
        const p = paras[0];
        if (!p || p.role !== 'ai') return null;
        const g = greetLists(cid, sc);
        if (!g.display.length) return null;
        const txt = String(p.text || '');
        let idx = g.display.indexOf(txt);
        if (idx < 0) idx = g.raw.indexOf(txt);
        if (idx < 0) return null;
        return { pid: p.id, index: idx, total: g.display.length };
    }
    function swipeGreeting(dir) {
        const sc = curScene(); if (!sc) return;
        const info = greetSwipeInfo(sc); if (!info) return;
        const g = greetLists((sc.charIds || [])[0], sc);
        const n = g.display.length; if (!n) return;
        const idx = ((info.index + dir) % n + n) % n;
        const p = (sc.paras || []).find(x => x.id === info.pid); if (!p) return;
        p.text = g.display[idx];
        sc.updatedAt = Date.now();
        saveCfg();
        renderStory();
    }
    function skipGreeting() {
        const sc = curScene(); if (!sc) return;
        const info = greetSwipeInfo(sc); if (!info) return;
        sc.paras = (sc.paras || []).filter(x => x.id !== info.pid);
        sc.greetingSkipped = true;
        sc.updatedAt = Date.now();
        saveCfg();
        renderStory();
    }
    function sceneGreetRestorable(sc) {
        if (!sc || (sc.paras || []).length) return false;
        if (!sc.greetingSkipped) return false;
        const cid = (sc.charIds || [])[0];
        return !!cid && greetLists(cid, sc).display.length > 0;
    }
    function restoreGreeting() {
        const sc = curScene(); if (!sc) return;
        const cid = (sc.charIds || [])[0];
        const g = greetLists(cid, sc);
        if (!g.display.length) return;
        sc.paras = sc.paras || [];
        sc.paras.push({ id: uid(), role: 'ai', charId: cid, text: g.display[0], ts: Date.now() });
        sc.greetingSkipped = false;
        sc.updatedAt = Date.now();
        saveCfg();
        renderStory();
    }

    function sceneKind(sc) { return sc.kind || (sc.mode === 'story' ? 'story' : (sc.mode === 'observe' ? 'observe' : 'normal')); }
    // 翻译（送出去）：把你说的话先译成外语再交给 AI，原文以「翻译」折叠区显示在下面
    const TM_LANGS = [
        ['en', '英语', 'English'], ['ja', '日语', '日本語'], ['ko', '韩语', '한국어'],
        ['fr', '法语', 'Français'], ['de', '德语', 'Deutsch'], ['es', '西班牙语', 'Español'], ['ru', '俄语', 'Русский']
    ];
    function tmLang() {
        const code = SET().translateLang || 'en';
        return TM_LANGS.find(l => l[0] === code) || TM_LANGS[0];
    }
    function allScenes() { return (cfg().scenes || []).slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)); }

    function ensureActive() {
        const list = allScenes();
        if (!list.length) { curSceneId = null; return; }
        const last = (cfg().settings || {}).lastSceneId || cfg().lastSceneId || null;
        if (!list.some(s => s.id === curSceneId) && last && list.some(s => s.id === last)) curSceneId = last;
        if (!list.some(s => s.id === curSceneId)) curSceneId = list[0].id;
    }

    // ---------- AI ----------
    function getApi() {
        const t = SET().api;
        if (t && t.url && t.key) return { url: t.url, key: t.key, model: t.model || '', provider: t.provider || '', fromTm: true };
        const g = (typeof db !== 'undefined' && db.apiSettings) || {};
        return { url: g.url || '', key: g.key || '', model: g.model || '', provider: g.provider || '', fromTm: false };
    }

    // 思维链抢救：剥掉 <think>/<thinking>；若正文全被误包进标签，从标签内捞回
    let lastThink = '';
    function stripThink(raw) {
        let t = String(raw || '');
        const blocks = [];
        t = t.replace(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/gi, (m, inner) => { blocks.push(inner); return ''; });
        // 未闭合的开头标签
        t = t.replace(/^<think(?:ing)?>([\s\S]*)$/i, (m, inner) => { blocks.push(inner); return ''; });
        let body = t.trim();
        if (!body && blocks.length) {
            // 正文被误判进思维链 → 从最后一块里抢救非标签行
            body = blocks[blocks.length - 1].split('\n').filter(l => !/^[<[【\[]/.test(l.trim())).join('\n').trim();
        }
        lastThink = blocks.join('\n\n').trim();
        body = body.replace(/\[赴约(?:接受|婉拒)\]/g, '').trim();
        return body;
    }

    function extractCG(text) {
        const list = [];
        const body = String(text || '').replace(/[\[【]\s*CG\s*[：:]\s*([^\]】\n]+)[\]】]/gi, (m, d) => {
            const t = String(d || '').trim();
            if (t) list.push(t);
            return '';
        }).replace(/\n{3,}/g, '\n\n').trim();
        return { body, list };
    }

    /* 额外请求模式：用图片提示词 AI 把正文精修成生图提示词 */
    async function refineCGPrompt(text) {
        const s = SET();
        const api = Object.assign({}, s.cgApi || {});
        if (!api.url || !api.key || !api.model) return '';
        const base = String(api.url).replace(/\/$/, '');
        const endpoint = /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + api.key },
            body: JSON.stringify({
                model: api.model,
                temperature: 0.4,
                messages: [
                    { role: 'system', content: '你是小说插图的生图提示词写手。根据给到的剧情片段，写一条具体、可画的画面描述：人物、动作、表情、场景、光线、氛围。只输出画面描述本身，40 字以内，不要解释、不要引号。' },
                    { role: 'user', content: String(text || '').slice(0, 800) }
                ]
            })
        });
        if (!res.ok) throw new Error('提示词 API ' + res.status);
        const data = await res.json();
        const t = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : '';
        return String(t || '').replace(/^["「『]|["」』]$/g, '').trim();
    }

    /* 生成 CG：合并模式直接用标记文字；额外请求模式先精修提示词 */
    async function genCGForPara(sc, p, refine) {
        if (!p || (!refine && !(p.cg && p.cg.length))) return;
        if (p.cgBusy) return;
        if (typeof window.executeImageGeneration !== 'function') {
            toast('未配置生图 API');
            return;
        }
        if (!p.cg || !p.cg.length) p.cg = [{ prompt: '' }];
        const one = p.cg[0];
        p.cgBusy = true;
        renderStory();
        try {
            let prompt = one.prompt;
            if (!prompt) {
                try { prompt = await refineCGPrompt(p.text); } catch (e) { tmLog('CG 提示词失败: ' + e.message, 'warn'); }
                one.prompt = prompt || '';
            }
            if (!prompt) throw new Error('没有得到画面描述');
            const out = await window.executeImageGeneration({ aspectRatio: '3:4' }, prompt);
            const src = out && (out.imageData || out.url);
            if (!src) throw new Error('生图没有返回图片');
            one.url = (/^(data:|https?:|blob:)/.test(src) ? src : 'data:image/png;base64,' + src);
            one.err = '';
        } catch (e) {
            one.err = e.message || '生成失败';
        }
        p.cgBusy = false;
        saveCfg();
        renderStory();
    }

    async function callAI(sys, user, opts) {
        opts = opts || {};
        const api = getApi();
        if (!api.key || !api.url || !api.model) throw new Error('请先在 api 应用里完成设置！');
        const endpoint = (typeof buildApiEndpoint === 'function')
            ? buildApiEndpoint(api.url, api.provider, api.model, api.key, false)
            : api.url.replace(/\/$/, '') + '/chat/completions';
        const headers = api.provider === 'gemini'
            ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + api.key };
        const temp = (opts.temp !== undefined) ? opts.temp : (SET().temperature !== undefined ? SET().temperature : 0.85);
        const messages = [{ role: 'system', content: sys }, { role: 'user', content: user }];
        let text = '', finish = '';
        aiAbort = new AbortController();
        const sig = aiAbort.signal;
        const stMode = opts.stream || SET().streamMode || 'follow';
        if (stMode === 'on') {
            const res = await fetch(endpoint, {
                method: 'POST', headers, signal: sig,
                body: JSON.stringify({ model: api.model, messages, temperature: temp, stream: true })
            });
            if (res.status === 429) throw new Error('API 频率限制 (429)，请稍后再试');
            if (!res.ok) throw new Error('API ' + res.status);
            if (res.body && res.body.getReader) {
                const reader = res.body.getReader();
                const dec = new TextDecoder();
                let buf = '', out = '';
                while (true) {
                    const rd = await reader.read();
                    if (rd.done) break;
                    buf += dec.decode(rd.value, { stream: true });
                    const lines = buf.split('\n');
                    buf = lines.pop();
                    for (const line of lines) {
                        const seg = line.trim();
                        if (!seg.startsWith('data:')) continue;
                        const pay = seg.slice(5).trim();
                        if (!pay || pay === '[DONE]') continue;
                        try {
                            const j = JSON.parse(pay);
                            const ch = j.choices && j.choices[0];
                            if (ch && ch.delta && ch.delta.content) out += ch.delta.content;
                            if (ch && ch.finish_reason) finish = ch.finish_reason;
                        } catch (e) { }
                    }
                }
                text = out.trim();
                if (finish === 'length') {
                    messages.push({ role: 'assistant', content: text });
                    messages.push({ role: 'user', content: '[继续输出] 请从中断处直接接着写，不要重复已有内容。' });
                    const res2 = await fetch(endpoint, {
                        method: 'POST', headers, signal: sig,
                        body: JSON.stringify({ model: api.model, messages, temperature: temp, stream: true })
                    });
                    if (res2.ok && res2.body && res2.body.getReader) {
                        const r2 = res2.body.getReader();
                        let b2 = '';
                        while (true) {
                            const rd2 = await r2.read();
                            if (rd2.done) break;
                            b2 += dec.decode(rd2.value, { stream: true });
                            const ls = b2.split('\n'); b2 = ls.pop();
                            for (const line of ls) {
                                const seg2 = line.trim();
                                if (!seg2.startsWith('data:')) continue;
                                const pay2 = seg2.slice(5).trim();
                                if (!pay2 || pay2 === '[DONE]') continue;
                                try {
                                    const j2 = JSON.parse(pay2);
                                    const ch2 = j2.choices && j2.choices[0];
                                    if (ch2 && ch2.delta && ch2.delta.content) text += ch2.delta.content;
                                } catch (e) { }
                            }
                        }
                    }
                }
            }
        } else {
            for (let round = 0; round < 3; round++) {
                const res = await fetch(endpoint, {
                    method: 'POST', headers, signal: sig,
                    body: JSON.stringify({ model: api.model, messages, temperature: temp })
                });
                if (res.status === 429) throw new Error('API 频率限制 (429)，请稍后再试');
                if (!res.ok) throw new Error('API ' + res.status);
                const data = await res.json();
                let piece = '';
                if (data.choices && data.choices[0] && data.choices[0].message) piece = data.choices[0].message.content || '';
                else if (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
                    piece = data.candidates[0].content.parts.map(pp => pp.text || '').join('');
                }
                finish = (data.choices && data.choices[0] && data.choices[0].finish_reason) || (data.candidates && data.candidates[0] && data.candidates[0].finish_reason) || '';
                piece = String(piece || '').trim();
                if (!piece && !text) {
                    // 模型只输出了思考过程 / 空回覆
                    throw new Error('模型只输出了思考过程（reasoning）而没生成正式回覆，请重试或更换模型。');
                }
                text = (text + '\n' + piece).trim();
                if (finish === 'length') {
                    tmLog('回应被截断，自动续写第 ' + (round + 1) + ' 次');
                    messages.push({ role: 'assistant', content: piece });
                    messages.push({ role: 'user', content: '[继续输出] 请从中断处直接接着写，不要重复已有内容。' });
                    continue;
                }
                break;
            }
        }
        const out = stripThink(text);
        if (!out) throw new Error('AI 回应只输出了系统标签或思考过程，没有故事内容。请重新生成。');
        return out;
    }

    // ---------- 识图：独立识图模型 → 客观描述 → 喂主模型 ----------
    async function describePhotos(datas) {
        const g = (typeof db !== 'undefined' && db.apiSettings) || {};
        const vModel = (g.visionModel || '').trim() || getApi().model;
        if (!vModel) throw new Error('未配置识图模型');
        const url = g.url || '', key = g.key || '';
        if (!url || !key) throw new Error('识图缺少 API 地址/密钥');
        const endpoint = (typeof buildApiEndpoint === 'function')
            ? buildApiEndpoint(url, g.provider || '', vModel, key, false)
            : url.replace(/\/$/, '') + '/chat/completions';
        const headers = g.provider === 'gemini'
            ? { 'Content-Type': 'application/json' }
            : { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key };
        const content = [
            { type: 'text', text: '请客观、详细地描述这张照片：人物（外貌/动作/表情）、物品、场景环境、光线氛围、可见的文字内容。只输出描述本身，不要评价、建议或问候。多张照片时逐张编号描述。' },
            ...datas.slice(0, 4).map(d => ({ type: 'image_url', image_url: { url: d } }))
        ];
        const res = await fetch(endpoint, {
            method: 'POST', headers,
            body: JSON.stringify({ model: vModel, messages: [{ role: 'user', content }], temperature: 0.3 })
        });
        if (res.status === 429) throw new Error('识图 API 频率限制 (429)');
        if (!res.ok) throw new Error('识图 API ' + res.status);
        const data = await res.json();
        let t = '';
        if (data.choices && data.choices[0] && data.choices[0].message) t = data.choices[0].message.content || '';
        else if (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) {
            t = data.candidates[0].content.parts.map(p => p.text || '').join('');
        }
        t = String(t || '').trim();
        if (!t) throw new Error('识图模型没有返回描述');
        return t;
    }

    // ---------- 控制台日志 ----------
    const tmLogs = [];
    function tmLog(msg, level) {
        tmLogs.push({ t: Date.now(), level: level || 'info', msg: String(msg) });
        if (tmLogs.length > 120) tmLogs.shift();
    }

    // ---------- 时间系统（现实 / 关闭 / 自定义 + 跳转时间标签） ----------
    function tmPad2(n) { return String(n).padStart(2, '0'); }
    function tmWeekday(ms) { return '周' + '日一二三四五六'[new Date(ms).getDay()]; }
    function tmPeriodOf(ms) {
        const h = new Date(ms).getHours();
        if (h < 5) return '凌晨';
        if (h < 8) return '早晨';
        if (h < 11) return '上午';
        if (h < 13) return '中午';
        if (h < 17) return '下午';
        if (h < 19) return '傍晚';
        if (h < 23) return '晚上';
        return '深夜';
    }
    function tmClockDate(ms) {
        const d = new Date(ms);
        if (isNaN(d.getTime())) return '';
        return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    }
    function tmClockLabel(ms, withWeek) {
        const d = new Date(ms);
        if (isNaN(d.getTime())) return '';
        const base = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${withWeek === false ? '' : tmWeekday(ms) + ' '}${tmPad2(d.getHours())}:${tmPad2(d.getMinutes())}`;
        return base.replace(/\s+/g, ' ').trim();
    }
    function tmToLocalInput(ms) {
        const d = new Date(ms);
        if (isNaN(d.getTime())) return '';
        return `${d.getFullYear()}-${tmPad2(d.getMonth() + 1)}-${tmPad2(d.getDate())}T${tmPad2(d.getHours())}:${tmPad2(d.getMinutes())}`;
    }
    function tmParseLocalInput(v) {
        if (!v) return NaN;
        const t = new Date(String(v)).getTime();
        return Number.isFinite(t) ? t : NaN;
    }
    // 当前分页的时间模式。分页自己跳转过时间就用分页时钟，否则跟随全局设置。
    function tmSceneClock(sc) {
        const s = SET();
        const scClock = sc && sc.clock;
        if (scClock && scClock.mode === 'custom' && Number.isFinite(Number(scClock.anchorVirtualMs))) {
            return {
                mode: 'custom', source: 'scene',
                flow: scClock.flow === 'frozen' ? 'frozen' : 'flow',
                anchorRealMs: Number.isFinite(Number(scClock.anchorRealMs)) ? Number(scClock.anchorRealMs) : Date.now(),
                anchorVirtualMs: Number(scClock.anchorVirtualMs)
            };
        }
        if (s.timeMode === 'off') return { mode: 'off' };
        if (s.timeMode === 'custom') {
            const vr = Number(s.customAnchorVirtualMs);
            if (Number.isFinite(vr)) {
                return {
                    mode: 'custom', source: 'global',
                    flow: s.customTimeFlow === 'frozen' ? 'frozen' : 'flow',
                    anchorRealMs: Number.isFinite(Number(s.customAnchorRealMs)) ? Number(s.customAnchorRealMs) : Date.now(),
                    anchorVirtualMs: vr
                };
            }
        }
        // 现实（默认）：时间感知关闭时按固定故事时间处理，否则按现实时间；旧版 follow 同样按现实处理。
        if (s.timeAware === false) {
            return { mode: 'manual', storyTime: String(s.storyTime || '').trim(), storyPeriod: String(s.storyPeriod || '').trim() };
        }
        return { mode: 'real' };
    }
    function tmClockNowMs(sc, nowMs, clockOverride) {
        const c = clockOverride || tmSceneClock(sc);
        const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
        if (!c || c.mode === 'off' || c.mode === 'manual') return null;
        if (c.mode === 'real') return now;
        if (c.mode === 'custom') {
            if (c.flow === 'frozen') return c.anchorVirtualMs;
            return c.anchorVirtualMs + (now - c.anchorRealMs);
        }
        return null;
    }
    // 把真实消息时间映射成故事时间（自定义时钟下用于消息头与总结）。
    function tmStoryMs(sc, realMs, clockOverride) {
        const c = clockOverride || tmSceneClock(sc);
        const ts = Number.isFinite(Number(realMs)) ? Number(realMs) : Date.now();
        if (c && c.mode === 'custom') {
            if (c.flow === 'frozen') return c.anchorVirtualMs;
            return c.anchorVirtualMs + (ts - c.anchorRealMs);
        }
        return ts;
    }
    function tmParaTs(sc, p) {
        if (p && Number.isFinite(Number(p.storyTs))) return Number(p.storyTs);
        const ts = p && Number.isFinite(Number(p.ts || p.timestamp)) ? Number(p.ts || p.timestamp) : ((sc && Number.isFinite(Number(sc.createdAt))) ? Number(sc.createdAt) : Date.now());
        return tmStoryMs(sc, ts);
    }
    // 切换/跳转时间前，把已有消息的时间固化下来，避免旧消息跟着新时钟一起变。
    function tmFreezeSceneTimes(sc, clockOverride) {
        if (!sc || !Array.isArray(sc.paras)) return;
        const c = clockOverride || tmSceneClock(sc);
        sc.paras.forEach(function (p) {
            if (!p) return;
            if (!Number.isFinite(Number(p.storyTs))) {
                const ts = Number.isFinite(Number(p.ts || p.timestamp)) ? Number(p.ts || p.timestamp) : Number(sc.createdAt) || Date.now();
                p.storyTs = tmStoryMs(sc, ts, c);
            }
        });
    }
    function tmFreezeAllSceneTimes() {
        (cfg().scenes || []).forEach(function (sc) { tmFreezeSceneTimes(sc); });
    }
    function tmSetCustomTimeFlow(flow) {
        const s = SET();
        if ((s.timeMode || 'real') !== 'custom') { setS('customTimeFlow', flow); return; }
        const curMs = tmClockNowMs(null);
        tmFreezeAllSceneTimes();
        setS('customTimeFlow', flow === 'frozen' ? 'frozen' : 'flow');
        setS('customAnchorRealMs', Date.now());
        if (Number.isFinite(curMs)) setS('customAnchorVirtualMs', curMs);
    }
    function tmIsCustomClock(sc) { return tmSceneClock(sc).mode === 'custom'; }
    function tmCurrentClockLabel(sc) {
        const c = tmSceneClock(sc);
        if (c.mode === 'manual') {
            const txt = [c.storyTime, c.storyPeriod].filter(Boolean).join(' ');
            return txt || '未指定';
        }
        const ms = tmClockNowMs(sc);
        return Number.isFinite(ms) ? tmClockLabel(ms) : '未指定';
    }
    function tmJumpPrompt(jump) {
        if (!jump) return '';
        const vts = Number(jump.vts);
        if (!Number.isFinite(vts)) return '';
        const label = jump.label || tmClockLabel(vts);
        const back = jump.dir === 'backward';
        return `[时间跳转] 故事时间${back ? '回到' : '跳转到'} ${label}。请按新的时间自然衔接后续场景与人物状态，不要停留在旧时刻。`;
    }
    function tmApplyTimeJump(sc, targetMs, opts) {
        opts = opts || {};
        if (!sc || !Number.isFinite(Number(targetMs))) return null;
        const target = Number(targetMs);
        const prevClock = tmSceneClock(sc);
        const prevMs = tmClockNowMs(sc, Date.now(), prevClock);
        const dir = prevMs !== null && target < prevMs ? 'backward' : (prevMs !== null && target > prevMs ? 'forward' : 'same');
        tmFreezeSceneTimes(sc, prevClock);
        const flow = prevClock.mode === 'custom' ? prevClock.flow : 'flow';
        sc.clock = { mode: 'custom', flow: flow, anchorRealMs: Date.now(), anchorVirtualMs: target, updatedAt: Date.now() };
        const jump = { vts: target, dir: dir, at: Date.now(), label: tmClockLabel(target) };
        let last = null;
        for (let i = (sc.paras || []).length - 1; i >= 0; i--) {
            const p = sc.paras[i];
            if (p && !p.excluded) { last = p; break; }
        }
        if (!last) last = (sc.paras || [])[sc.paras.length - 1] || null;
        if (last) last.timeJumpAfter = jump;
        else sc.pendingTimeJump = jump;
        sc.updatedAt = Date.now();
        saveCfg();
        if (opts.render !== false) renderStory();
        return jump;
    }
    function tmRemoveTimeMark(pid) {
        const sc = curScene();
        if (!sc) return;
        const p = (sc.paras || []).find(function (x) { return x && x.id === pid; });
        if (p && p.timeJumpAfter) {
            delete p.timeJumpAfter;
            saveCfg();
            renderStory();
        } else if (sc.pendingTimeJump) {
            delete sc.pendingTimeJump;
            saveCfg();
            renderStory();
        }
    }

    // ---------- 专属提示词预设（对齐糯叽叽：绑定「预设」App 的线下预设） ----------
    function tmPresetScope(sc) { return (sc && (sc.charIds || []).length > 1) ? 'offline_multi' : 'offline_solo'; }
    function tmPresetTarget(sc, c0) {
        const scope = tmPresetScope(sc);
        if (scope === 'offline_multi') {
            // 线下多人：按场景绑定；没绑定就跟随「预设」App 里全局启用的那套
            if (sc && sc.exclusiveChatPresetByScope && sc.exclusiveChatPresetByScope.offline_multi) {
                return { exclusiveChatPresetByScope: sc.exclusiveChatPresetByScope, presetBlockOverrides: sc.presetBlockOverrides || {}, members: [] };
            }
            return { exclusiveChatPresetByScope: {}, presetBlockOverrides: (sc && sc.presetBlockOverrides) || {}, members: [] };
        }
        return c0;
    }
    function tmActiveOfflinePresets(sc, c0) {
        const scope = tmPresetScope(sc);
        const target = tmPresetTarget(sc, c0);
        try {
            if (typeof _collectActiveChatPresets === 'function') return _collectActiveChatPresets(target, scope) || [];
        } catch (e) { }
        const presets = (typeof _getChatPresets === 'function')
            ? _getChatPresets()
            : ((typeof db !== 'undefined' && db && Array.isArray(db.chatPresets)) ? db.chatPresets : []);
        const out = [];
        presets.forEach(function (p) {
            if (p && p.isDefault && (p.scope || 'online_solo') === scope && p.enabled !== false) out.push(p);
        });
        let activeId = '';
        const boundMap = target && target.exclusiveChatPresetByScope;
        if (boundMap && boundMap[scope]) activeId = boundMap[scope];
        if (!activeId && typeof db !== 'undefined' && db.presetApp && db.presetApp.activeByScope) activeId = db.presetApp.activeByScope[scope] || '';
        if (activeId && activeId !== '__default__') {
            const hit = presets.find(function (p) { return p && p.id === activeId && p.enabled !== false && (p.scope || 'online_solo') === scope; });
            if (hit && out.indexOf(hit) < 0) out.push(hit);
        }
        return out;
    }
    function tmPresetBlockOverrides(target, presetId) {
        if (target && target.presetBlockOverrides && target.presetBlockOverrides[presetId]) return target.presetBlockOverrides[presetId];
        if (typeof getPresetBlockOverride === 'function') {
            try { return getPresetBlockOverride(target, presetId) || {}; } catch (e) { }
        }
        return {};
    }
    function tmPresetEntryPos(e) {
        const p = e && e.position;
        return (p === 'deep' || p === 'tail') ? p : 'after_context';
    }
    function tmPresetEntryDepth(e) {
        const n = parseInt(e && e.depth, 10);
        return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 4;
    }
    function tmPresetRenderVars(text, sc, c0) {
        const charN = c0 ? charName(c0) : '角色';
        const userN = meInfo(sc || {}).name || '用户';
        return String(text == null ? '' : text)
            .replace(/\{\{\s*char\s*\}\}/gi, charN)
            .replace(/\{\{\s*user\s*\}\}/gi, userN)
            .replace(/\{角色名\}/g, charN)
            .replace(/\{用户名\}/g, userN);
    }
    function tmPresetPromptBlock(sc, c0, position) {
        const pos = position === 'tail' ? 'tail' : 'after_context';
        const list = tmActiveOfflinePresets(sc, c0);
        const target = tmPresetTarget(sc, c0);
        const groups = [];
        const names = [];
        list.forEach(function (p) {
            if (!p || p.enabled === false) return;
            const ov = tmPresetBlockOverrides(target, p.id) || {};
            const entries = Array.isArray(p.promptEntries) ? p.promptEntries : [];
            const picked = [];
            entries.forEach(function (e) {
                if (!e || e.enabled === false) return;
                if (ov && ov[e.id] === false) return;
                if (tmPresetEntryPos(e) !== pos) return;
                const txt = String(e.content || '').trim();
                if (!txt) return;
                const body = tmPresetRenderVars(txt, sc, c0);
                picked.push((e.title ? '【' + e.title + '】' : '') + body);
            });
            if (!picked.length) return;
            if (p.name) names.push(p.name);
            groups.push('《' + (p.name || '未命名预设') + '》\n' + picked.join('\n'));
        });
        if (!groups.length) return '';
        return `\n【专属提示词预设（${names.join(' + ') || '当前启用'}${pos === 'tail' ? ' · 尾部锁定' : ''}）】\n${groups.join('\n\n')}\n`;
    }
    /* 线下场景的「历史深度」板块：按深度插进最近剧情段落（buildUserMsg 用） */
    function tmPresetDepthEntries(sc, c0) {
        const list = tmActiveOfflinePresets(sc, c0);
        const target = tmPresetTarget(sc, c0);
        const out = [];
        list.forEach(function (p) {
            if (!p || p.enabled === false) return;
            const ov = tmPresetBlockOverrides(target, p.id) || {};
            (Array.isArray(p.promptEntries) ? p.promptEntries : []).forEach(function (e) {
                if (!e || e.enabled === false || (ov && ov[e.id] === false)) return;
                if (tmPresetEntryPos(e) !== 'deep') return;
                const txt = String(e.content || '').trim();
                if (!txt) return;
                let body = tmPresetRenderVars(txt, sc, c0);
                if (e.title && String(e.title).trim()) body = `【${String(e.title).trim()}】${body}`;
                out.push({ content: body, depth: tmPresetEntryDepth(e) });
            });
        });
        return out;
    }

    function sysPrompt(sc) {
        const s = SET();
        const chars = charsOf(sc);
        const words = s.words || 600;
        const wMin = s.wordsMin !== undefined ? parseInt(s.wordsMin) : Math.max(60, Math.round(words * 0.6));
        const wMax = s.wordsMax !== undefined ? parseInt(s.wordsMax) : words;
        const kind = sceneKind(sc);
        const c0 = chars[0], userName = meInfo(sc).name;
        const charN = c0 ? charName(c0) : '角色';
        // 系统板块开关（预设 App 里每套预设自己决定内置段开不开；线下按登场人数算单人 / 多人）
        const sbScope = chars.length > 1 ? 'offline_multi' : 'offline_solo';
        const presetTarget = tmPresetTarget(sc, c0);
        const sbOn = (window.SysBlocks && typeof SysBlocks.scopeOn === 'function')
            ? SysBlocks.scopeOn(presetTarget, sbScope)
            : function () { return true; };
        // —— 文风（原版四体） ——
        const STYLES = {
            novel: '细腻描写；第三人称全知视角，深入角色内心独白与感官细节。善用比喻与意象，节奏张弛有度。注重氛围营造、场景转换与情绪递进。对话与叙事自然交织，留白与节制并重。',
            script: '剧本体；场景描述开头（时间/地点/氛围），角色动作以简短叙述穿插，对话直接呈现。节奏明快，注重动作性与画面感，如电影分镜。少用内心独白，用行为暗示情绪。',
            immerse: '第一人称沉浸；角色用「我」书写，对方（' + userName + '）称「你」——禁止用她/他/名字等第三人称指代 ' + userName + '。大量内心活动、感官体验与情绪波动。语言带有角色个人口癖与说话习惯。主观、私密，思绪可以跳跃、矛盾、不完整。',
            translate: '翻译文学风；模仿欧美/日本文学翻译的中文语感。句式偏长，善用「——」破折号与省略号。意识流描写，抽象比喻，冷冽而诗意。带有轻微翻译体的生硬与距离感。'
        };
        let styleText = STYLES[s.style] || s.style || STYLES.novel;
        // —— 人称硬约束（最高优先级，覆盖文风里的人称说法） ——
        let person = '';
        if (s.person === 'second') {
            person = `${charN} refers to self as 「我」, and addresses ${userName} as 「你/你」. BAN: referring to ${userName} in third person (他/她/「${charN}」) in narration (dialogue inside quotes is exempt — spoken lines keep natural 我/你).`;
        } else if (s.person === 'third') {
            person = `${userName} is referred to by name or 他/她 throughout. BAN: writing ${userName} as 「我」; BAN: addressing ${userName} as 「你」 in narration (dialogue inside quotes is exempt — spoken lines keep natural 我/你).`;
        } else if (s.person === 'first') {
            person = `${userName} refers to self as 「我」 and narration sits with ${userName}'s POV; ${charN} is addressed as 「你」 in narration (dialogue inside quotes is exempt). BAN: narrating ${charN}'s inner thoughts directly.`;
        }
        let p = '你是一个线下同居生活的叙事引擎。请基于用户输入与剧情走向，继续书写这个故事。\n';
        p += `文风：${styleText}\n`;
        if (person) p += `叙述人称（最高优先级，覆盖上文文风中的人称说法）：${person}\n`;
        p += `本轮正文 ${wMin}~${wMax} 字，直接输出正文，不要任何解释、标题或选项。\n`;
        const presetPrompt = tmPresetPromptBlock(sc, c0);
        if (presetPrompt) p += presetPrompt;
        // —— CG 插图 ——
        if (s.cgOn === true) {
            if ((s.cgMode || 'combined') === 'combined') {
                p += `插图：在最适合用画面表现的地方另起一行输出 [CG: 画面描述，含人物、动作、场景、光线，20 字以内]，标记单独一行、不要写进对话里；${s.cgMulti ? '本回最多 3 处' : '本回最多 1 处'}，不需要就不写。\n`;
            } else {
                p += `插图：本回会自动配插图，不必输出任何 CG 标记。\n`;
            }
        }
        if (s.scenario || s.plotOutline) p += `当前剧情大纲（场景与长期走向，分多次慢慢推进，不要一次写完）${s.scnAuto === false ? '，不要自行改动大纲' : ''}：${s.scenario || s.plotOutline}\n`;
        if (sc && sc.outline) p += `这次见面的场景设定（邀请函大纲）：${sc.outline}\n`;
        if (s.soloUpgradeMode === 'auto' || s.soloUpgradeMode === 'suggest') p += `如果剧情自然需要另一个角色出场（敲门、叫人、有人突然来访），用一段简短的场景提示把对方带进来。\n`;
        if (!sbOn('time')) p += `不要强调具体日期和时间。\n`;
        else {
            const clockInfo = tmSceneClock(sc);
            if (clockInfo.mode === 'off') p += `不要强调具体日期和时间。\n`;
            // —— 自定义故事时钟（糯叽叽式：可设起点，保留流动 / 完全静止） ——
            else if (clockInfo.mode === 'custom') {
                const nowMs = tmClockNowMs(sc);
                const label = tmClockLabel(nowMs);
                const period = tmPeriodOf(nowMs);
                p += `[CURRENT_STATUS]\n[STORY_TIME:${label}（${period}）] 这是故事当前的时间（自定义故事时钟，${clockInfo.flow === 'frozen' ? '时间保持静止' : '时间随现实正常流动'}），请按这个时间叙事（季节、昼夜、作息都以此为准），不要用现实时间。\n`;
            }
            else if (clockInfo.mode === 'manual') {
                const st = clockInfo.storyTime || '';
                const sp = clockInfo.storyPeriod || '';
                if (st || sp) p += `[CURRENT_STATUS]\n[STORY_TIME:${st || '（未指定）'}${sp ? `【${sp}】` : ''}] 这是故事当前的时间，请按这个时间叙事（季节、昼夜、作息都以此为准），不要用现实时间。\n`;
                else p += `不要强调具体日期和时间。\n`;
            }
            else {
                const d = new Date();
                p += `[CURRENT_STATUS]\n现在是真实时间：${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${tmPad2(d.getHours())}:${tmPad2(d.getMinutes())}（${tmWeekday(d.getTime())}），请据此把握季节、昼夜与作息。\n`;
            }
        }
        if (s.customPrompt) p += `专属提示词：${s.customPrompt}\n`;
        const cPrompt = c0 && c0.tmPrompt ? String(c0.tmPrompt).trim() : '';
        if (cPrompt) p += `${charN} 的专属提示词（优先遵守）：${cPrompt}\n`;
        if (s.coStyle) p += `思维链风格：${s.coStyle}\n`;
        // —— user 回应（原版：与正文一起 / 单独 / 建议 + 方向） ——
        const DIRS = DIR_PRESETS();
        const dir = DIRS.find(d => d.id === (s.dir || 'free'));
        if (s.genUser === 'together') {
            p += `正文结束后，另起一行以「[user回应] …」给出${userName}的回应（一两句以内），此回应必须${dir ? dir.desc : '符合当前情境'}。\n`;
        }
        if (suggOn() && suggMode() === 'combined') p += suggPromptLine();
        if (s.memMode === 'off') p += '无需刻意维持长期记忆。\n';
        // —— 小说写法硬格式（环境 / 动作 / 内心 / 对白分段，关键词加粗） ——
        p += `\n【写作格式（硬要求）】
1. 用小说写法：环境与氛围、角色动作神态、内心戏、对白，各自独立成段，段与段之间空一行；
2. 动作与神态写在 *星号* 里，单独成段或用短句穿插；
3. 内心戏单独成段，用叙述写出角色的念头；
4. 对白用「」独立成段，一句一段，不要塞进叙述里；
5. 每段里最关键的 1~2 个词用 **两个星号** 包起来加粗，整回不超过 6 处；
6. 不要写小标题、不要列举、不要旁白说明。\n`;
        // —— 讀者劃線評（与正文同一次生成，不额外花 API） ——
        if (s.pcOn !== false) {
            const PC_DENSITY = {
                low: '挑 2 个最有戏的段落，每段保底 5 个读者评论',
                normal: '挑 2~3 个最有戏的段落，每段 5~7 个读者评论',
                high: '挑 4~5 个最有戏的段落，每段 6~9 个读者评论'
            };
            p += `\n【讀者劃線評】像网文段评一样，${PC_DENSITY[s.pcDensity] || PC_DENSITY.low}：以陌生读者口吻，对剧情最有戏剧性的自然段发表划线评论——吐槽、共情、玩梗、猜测后续、锐评角色，长短不一、风格各异（礼貌的、毒舌的、发疯的都有），昵称要像真实网文读者ID。\n正文全部结束后，最后一行严格按此格式输出（单行JSON）：\n<<<TM_PARA_COMMENTS>>>[{"para":自然段序号,"c":[{"n":"昵称","t":"评论"}]}]\npara=正文第几个自然段（按换行分隔，从1数起）。除该行外不要输出任何解释。\n`;
        }
        if (s.ctxDepth) p += `请结合最近 ${s.ctxDepth} 回的内容保持连贯。\n`;
        if (s.onlineContent !== false) { p += '线下世界里也可以有线上行为（发消息、发朋友圈、写便签、评论）。剧情自然时可以让角色做出这些举动。\n'; } else { p += '只专注散文叙事：不要出现发朋友圈、便签、评论、转发等线上行为。\n'; }
        // —— 世界书真注入（与线上聊天同一引擎，走「线下」通道） ——
        const tmWbOn = sbOn('worldbookJailbreak') || sbOn('worldbookHigh') || sbOn('worldbookMedium') || sbOn('worldbookLow');
        if (s.worldbookOn !== false && tmWbOn && typeof wbRunForChat === 'function') {
            /* 以前这里 messages 传的是空数组，结果只有常驻条目能进来，关键词条目永远匹配不到。
               现在把最近几段剧情喂进去当扫描文本，关键词/递归才能正常触发。 */
            const recentForWb = (sc && Array.isArray(sc.paras) ? sc.paras : [])
                .slice(-6)
                .map(x => ({ role: x.role === 'user' ? 'user' : 'assistant', content: String(x.text || '') }))
                .filter(m => m.content.trim());
            chars.slice(0, 3).forEach(c => {
                try {
                    const wb = wbRunForChat(c, 'private', recentForWb, 0, { static: true, channel: 'offline' });
                    // 四档世界书按预设里的细开关逐档拼
                    const wbParts = [];
                    if (sbOn('worldbookJailbreak') && wb && wb.jailbreak) wbParts.push(wb.jailbreak);
                    if (sbOn('worldbookHigh') && wb && wb.high) wbParts.push(wb.high);
                    if (sbOn('worldbookMedium') && wb && wb.medium) wbParts.push(wb.medium);
                    if (sbOn('worldbookLow') && wb && wb.low) wbParts.push(wb.low);
                    const txt = wbParts.filter(Boolean).join('\n\n');
                    if (txt) p += `\n【${charName(c)} 的世界书设定】\n${txt.slice(0, 4000)}\n`;
                } catch (e) { tmLog('世界书加载失败: ' + e.message, 'warn'); }
            });
        }
        // —— 剧情总结 / 向量记忆注入（更早剧情靠总结或按话题召回保持连贯） ——
        if (sbOn('memoryRecap')) {
            const lastU = [...(sc && sc.paras ? sc.paras : [])].reverse().find(x => x && x.role === 'user' && String(x.text || '').trim());
            const memBlock = tmMemoryPromptBlock(sc, lastU ? String(lastU.text || '').trim() : '');
            if (memBlock) p += memBlock;
        }
        if (kind === 'observe') p += `这是旁观分页：${userName}只是旁观者，不亲自参与剧情。以旁观视角描写角色们之间的互动，${userName}的输入视为旁白或指示。BAN: 「我」作为叙述者的自称；在叙述中把${userName}称为「你」（对白内的引号除外）。`;
        if (kind === 'story') p += `这是剧情分页：请大胆按剧情推进故事，不必等${userName}逐条指示，${userName}的输入是偶尔的介入。\n`;
        const desc = chars.map(c => `【${charName(c)}】${c.persona || c.desc || ''}`.slice(0, 260)).join('\n');
        if (desc && sbOn('persona')) p += '\n登场人物设定：\n' + desc;
        // —— 被拉黑后的当面：把关系状态交给引擎，别让它自己判「已经和好」 ——
        const blockedOnes = chars.filter(c => c.blockedByChar);
        if (blockedOnes.length) {
            const who = blockedOnes.map(c => `${charName(c)}${c.blockedByCharReason ? `（拉黑原因：${c.blockedByCharReason}）` : ''}`).join('；');
            p += `\n【关系状态｜当面】${who} 之前在线上把 ${userName} 拉黑了，现在两人在线下当面。TA 还带着这口气：不会因为见了面就自动和好——不想理就当着面冷着、只顾自己的事、话说一半就走，真的要松口才松。不要写「我把你从黑名单里放出来了」这类操作说明，也不要点破黑名单。\n`;
        }
        // —— 聊天预设（线下场景：一个人登场算单人，多人登场算多人）统一由上方 tmPresetPromptBlock 注入，不再重复拼一遍 ——
        // —— 系统板块：把这套预设关掉的内置段落整段删掉 ——
        if (window.SysBlocks && typeof SysBlocks.apply === 'function') {
            p = SysBlocks.apply(p, presetTarget, sbScope);
        }
        // —— 尾部锁定：整段提示词最后 ——
        const tailPreset = tmPresetPromptBlock(sc, c0, 'tail');
        if (tailPreset) p += tailPreset;
        return p;
    }

    // 方向预设（原版：推剧情/谈心/转移话题/自由发挥 + 自定义）
    function DIR_PRESETS() {
        const base = [
            { id: 'plot', label: '推剧情', desc: '推动剧情发展：让' + meInfo(curScene() || {}).name + '的行为或说话必须影响故事的发展，做出关键决定，推动剧情往前走' },
            { id: 'talk', label: '谈心', desc: '敞开心扉，分享内心感受、回忆或脆弱的一面，增进情感连结' },
            { id: 'topic', label: '转移话题', desc: '自然地将话题引向新的方向、事件，或改变当前氛围' },
            { id: 'free', label: '自由发挥', desc: '顺着剧情自由回应，不做额外限制' }
        ];
        const custom = (SET().dirs || []);
        return base.concat(custom.map(c => ({ id: c.id, label: c.label, desc: c.desc, custom: true })));
    }

    function buildUserMsg(sc) {
        const s = SET();
        const paras = sc.paras || [];
        const depth = parseInt(s.ctxDepth) || 20;
        const sumUntil = sc.sumUntil || 0;
        const lines = [];
        let pendingJump = null;
        paras.forEach((p, i) => {
            if (p.excluded) return; // 批量排除：整段不再送给 AI
            const inDepth = i >= paras.length - depth;
            if ((i + 1) <= sumUntil && !(s.ctxMustRead && inDepth)) return; // 已总结 → 只靠摘要（必读除外）
            if (pendingJump) { lines.push(tmJumpPrompt(pendingJump)); pendingJump = null; }
            lines.push(p.role === 'user' ? `[用户行动] ${p.text}${p.hint ? '（' + p.hint + '）' : ''}${p.photoDesc ? '（TA递来的照片内容：' + p.photoDesc + '）' : ''}` : `[上一回] ${p.text}`);
            if (p.timeJumpAfter) pendingJump = p.timeJumpAfter;
        });
        if (pendingJump) lines.push(tmJumpPrompt(pendingJump));
        if (sc && sc.pendingTimeJump) lines.push(tmJumpPrompt(sc.pendingTimeJump));
        // 聊天预设「历史深度」板块：按各自深度插进最近剧情段落（仅本次请求）
        const pDeep = tmPresetDepthEntries(sc, charsOf(sc)[0]);
        if (pDeep.length) {
            const byDepth = new Map();
            pDeep.forEach(e => {
                if (!byDepth.has(e.depth)) byDepth.set(e.depth, []);
                byDepth.get(e.depth).push(e.content);
            });
            Array.from(byDepth.keys()).sort((a, b) => b - a).forEach(d => {
                const at = Math.max(0, lines.length - d);
                lines.splice(at, 0, ...byDepth.get(d));
            });
        }
        const cur = document.getElementById('tm-input');
        const input = cur ? cur.value.trim() : '';
        if (input) lines.push(`[用户本轮输入] ${input}`);
        else if (continueMode) lines.push('[用户本轮输入] （用户什么都不说，让故事顺着往下继续写一段）');
        if (pendingPhotos.length && !(sc.paras || []).some(p => p.photoDesc)) {
            lines.push(`[用户给TA看了 ${pendingPhotos.length} 张手机里的照片，请描写TA看照片时的反应。]`);
        }
        return lines.join('\n\n') || '（故事开始，请写下第一回开场）';
    }

    // ---------- 渲染 ----------
    const D = {
        chevron: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
        caret: '<svg class="tm-top-drop-caret" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M6 9l6 6 6-6z"/></svg>',
        person: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8a94a4" stroke-width="1.8" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        pages: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 5.2A2.2 2.2 0 0 1 7 3h11.4a.8.8 0 0 1 .8.8v16.4a.8.8 0 0 1-.8.8H7a2.2 2.2 0 0 1-2.2-2.2z"/><path d="M4.8 17.6A2.2 2.2 0 0 1 7 15.4h12.2"/><path d="M9.2 3v6.4l2.1-1.6 2.1 1.6V3"/></svg>',
        gear: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.82-.33 1.7 1.7 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .33-1.82 1.7 1.7 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.82.33H9a1.7 1.7 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.33 1.82V9a1.7 1.7 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>',
        close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        pen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 3l4 4L8 20l-5 1 1-5z"/></svg>',
        trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
        regen: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/></svg>',
        send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3L10.5 13.5"/><path d="M21 3l-6.8 18-3.7-7.5L3 9.8 21 3z"/></svg>',
        book: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 4h6a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H2zM22 4h-6a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H22z"/></svg>',
        sliders: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2"/><circle cx="10" cy="16" r="2"/></svg>',
        play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 5l12 7-12 7z"/></svg>',
        stop: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 5h10v14H7z"/></svg>',
        spin: '<svg class="tm-spin-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9" opacity=".9"/></svg>',
        speak: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L7 9H3v6h4l4 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/></svg>',
        plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
        image: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>',
        phone: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
        hand: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 7-6 7s-5-2-6-5l-1.5-4.5A1.4 1.4 0 0 1 6 8.6c.8 0 1.4.5 1.7 1.3L8 12"/></svg>',
        mute: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 5L7 9H3v6h4l4 4zM16 9l5 5M21 9l-5 5"/></svg>',
        clock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
        camera: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l1.5-2.5h5L16 7"/></svg>',
        download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>',
        moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5 8.7 8.7 0 1 0 20.5 14.6z"/></svg>',
        leaf: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20c0-8 5-14 16-15 0 11-5.5 15.5-13 15.5"/><path d="M4 20c2.5-4.5 6-7.5 10.5-9"/></svg>'
    };

    function avatarHtml(c, cls, avOverride) {
        const av = avOverride || (c && (c.avatar || c.avatarUrl));
        // tm-avatar-clip：兼容「此时此刻」原版皮肤里给头像加圆角/裁切的写法
        if (av) return `<img loading="lazy" decoding="async" class="${cls} tm-avatar-clip" src="${esc(av)}" alt="">`;
        return `<div class="${cls} tm-avatar-clip tm-header-avatar-fallback">${D.person}</div>`;
    }

    function screenEl() { return document.getElementById('tmoment-screen'); }

    /* ================= 小手机（线下场景里可拖动、可装扮的手机） ================= */
    const TM_PHONE_KEY = 'mieTmPhone';
    const TM_PH_MODELS = [['iphone', 'iPhone 风'], ['android', '安卓风'], ['fold', '大折叠'], ['flipz', '小折叠'], ['nokia', '诺基亚风直板机'], ['flip', '翻盖机'], ['brick', '大哥大']];
    const TM_PH_CASES = [['', '裸机'], ['basic', '普通壳'], ['clear', '透明壳'], ['frosted', '磨砂糖霜'], ['ripple', '水波壳'], ['quilted', '软菱格'], ['dots', '波点'], ['gingham', '格纹'], ['fluffy', '毛绒绒'], ['folio', '翻盖皮套']];
    const TM_PH_COLORS = ['#f3a6c4', '#ffc9dc', '#c7b6f2', '#a8dcc6', '#a9cdf0', '#f1dcbc', '#ffe08a', '#e8e4dc', '#2a2830'];
    const TM_PH_EARS = [['', '不要'], ['cat', '猫耳'], ['bear', '熊耳'], ['bunny', '兔耳']];
    const TM_PH_STRAPS = [['', '不挂'], ['windchime', '风铃'], ['bell', '铃铛'], ['moon', '月亮'], ['cloud', '云朵']];
    const TM_PH_DEF = { enabled: false, model: 'iphone', caseId: 'basic', caseColor: '#f3a6c4', ears: '', strapId: '', x: null, y: null };
    const TM_PH_SIZE = {
        iphone: { w: 272, h: 560, r: 46, bezel: 8, top: 36, bottom: 18 },
        android: { w: 272, h: 560, r: 24, bezel: 5, top: 28, bottom: 28 },
        fold: { w: 340, h: 404, r: 20, bezel: 7, top: 28, bottom: 16 },
        flipz: { w: 250, h: 584, r: 36, bezel: 7, top: 30, bottom: 16 },
        nokia: { w: 208, h: 250, r: 34, bezel: 0, top: 20, bottom: 0 },
        flip: { w: 214, h: 244, r: 22, bezel: 0, top: 20, bottom: 0 },
        brick: { w: 196, h: 236, r: 22, bezel: 0, top: 20, bottom: 0 }
    };
    const phFoldUI = { model: false, case: false, color: false, ears: false };

    function phHexRgb(hex) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : [243, 166, 196];
    }
    function phMix(a, b, t) {
        const A = phHexRgb(a), B = phHexRgb(b);
        return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
    }
    function phRgba(hex, a) {
        const [r, g, b] = phHexRgb(hex);
        return `rgba(${r},${g},${b},${a})`;
    }
    function phCaseBackground(id, color) {
        const soft = phMix(color, '#ffffff', .35);
        const base = `linear-gradient(150deg, ${soft}, ${color} 60%, ${phMix(color, '#ffffff', .15)})`;
        switch (id) {
            case 'basic': return base;
            case 'clear': return `linear-gradient(150deg, rgba(255,255,255,.55), ${phRgba(color, .28)})`;
            case 'frosted': return `linear-gradient(145deg, ${phRgba(phMix(color, '#ffffff', .72), .94)}, ${phRgba(color, .68)} 58%, ${phRgba(phMix(color, '#ffffff', .32), .82)})`;
            case 'ripple': return `radial-gradient(ellipse at 50% -12%, transparent 0 29px, ${phRgba(phMix(color, '#ffffff', .72), .72)} 30px 33px, transparent 34px 43px, ${phRgba(phMix(color, '#ffffff', .82), .54)} 44px 47px, transparent 48px), ${base}`;
            case 'quilted': return `linear-gradient(135deg, transparent 44%, ${phRgba(phMix(color, '#ffffff', .8), .52)} 47% 52%, transparent 55%) 0 0/22px 22px, linear-gradient(45deg, transparent 44%, ${phRgba(phMix(color, '#000000', .18), .22)} 47% 52%, transparent 55%) 0 0/22px 22px, ${base}`;
            case 'dots': return `radial-gradient(${phMix(color, '#ffffff', .85)} 2px, transparent 2.4px) 0 0/11px 11px, ${base}`;
            case 'gingham': return `repeating-linear-gradient(0deg, rgba(255,255,255,.42) 0 6px, transparent 6px 12px), repeating-linear-gradient(90deg, rgba(255,255,255,.42) 0 6px, transparent 6px 12px), ${color}`;
            case 'fluffy': return `radial-gradient(circle at 30% 30%, rgba(255,255,255,.4) 1px, transparent 1.7px) 0 0/5px 5px, radial-gradient(circle at 70% 65%, ${phRgba(phMix(color, '#000000', .2), .35)} 1px, transparent 1.7px) 0 0/6px 6px, ${color}`;
            case 'folio': return `repeating-linear-gradient(45deg, rgba(0,0,0,.035) 0 2px, transparent 2px 4px), linear-gradient(150deg, ${phMix(color, '#ffffff', .18)}, ${phMix(color, '#000000', .12)})`;
            default: return '';
        }
    }

    function phCfg() {
        try {
            const c = Object.assign({}, TM_PH_DEF, JSON.parse(localStorage.getItem(TM_PHONE_KEY) || '{}') || {});
            if (!TM_PH_SIZE[c.model]) c.model = 'iphone';
            if (!TM_PH_CASES.some(m => m[0] === c.caseId)) c.caseId = 'basic';
            if (!TM_PH_EARS.some(m => m[0] === c.ears)) c.ears = '';
            if (!TM_PH_STRAPS.some(m => m[0] === (c.strapId || ''))) c.strapId = '';
            if (!/^#[0-9a-f]{6}$/i.test(c.caseColor || '')) c.caseColor = TM_PH_DEF.caseColor;
            return c;
        } catch (e) { return Object.assign({}, TM_PH_DEF); }
    }
    function phSave(patch) {
        const c = Object.assign(phCfg(), patch || {});
        try { localStorage.setItem(TM_PHONE_KEY, JSON.stringify(c)); } catch (e) { /* 配额满算了 */ }
        return c;
    }
    function phMsgs(cid) {
        const c = getChar(cid);
        const arr = (c && c.messages) || [];
        return arr.filter(m => m && !m.deleted).slice(-20);
    }
    function phUnread(cid) { return 0; } // 线上未读由列表页自己算，这里只显示最后一条预览
    function phSend(cid, text) {
        const c = getChar(cid);
        if (!c || !text) return;
        c.messages = c.messages || [];
        c.messages.push({
            id: 'msg_' + Date.now(), role: 'user', content: text,
            parts: [{ type: 'text', text }], timestamp: Date.now()
        });
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { } }
    }

    const phState = { page: 'home', chatId: null, draft: '' };
    let phJustDragged = 0;

    function phMount() {
        const root = screenEl();
        if (!root) return;
        const on = phCfg().enabled;
        let el = document.getElementById('tm-phone');
        let fab = document.getElementById('tm-phone-fab');
        if (!on) { if (el) el.remove(); if (fab) fab.remove(); return; }
        if (!el) {
            el = document.createElement('div');
            el.id = 'tm-phone';
            root.appendChild(el);
        }
        if (!fab) {
            fab = document.createElement('div');
            fab.id = 'tm-phone-fab';
            fab.innerHTML = '<span class="tm-ph-fabico"></span>';
            fab.title = '小手机';
            root.appendChild(fab);
        }
        phApplyLook();
        phRender();
        phBindDrag();
    }

    function phApplyLook() {
        const el = document.getElementById('tm-phone');
        if (!el) return;
        const c = phCfg();
        el.className = 'tmp-root tmp-model-' + c.model + ' tmp-wp-default tmp-case-' + (c.caseId || 'none') + ' tmp-ears-' + (c.ears || 'none');
        el.style.setProperty('--tmp-case-c', c.caseColor);
        el.style.setProperty('--ph-case', c.caseColor);
        const fab = document.getElementById('tm-phone-fab');
        if (fab) fab.style.setProperty('--ph-case', c.caseColor);
        if (c.x != null && c.y != null) {
            el.style.left = c.x + 'px'; el.style.top = c.y + 'px';
            el.style.right = 'auto'; el.style.bottom = 'auto';
        }
    }

    function phStatusHtml(hhmm) {
        return `<div class="tmp-status"><span>${hhmm}</span><span class="tmp-status-tools">
            <span class="tmp-signal" aria-hidden="true"><i></i><i></i><i></i></span><span class="tmp-battery" aria-hidden="true"></span>
            <button type="button" class="tmp-iconbtn" data-phact="decor" title="装扮" aria-label="装扮">✿</button>
            <button type="button" class="tmp-iconbtn" data-phact="min" title="收起" aria-label="收起">×</button>
        </span></div>`;
    }
    function phHeadHtml(title, backAct) {
        return `<div class="tmp-chathead"><button type="button" class="tmp-iconbtn" data-phact="${backAct || 'home'}" aria-label="返回">‹</button><div class="tmp-chatname">${esc(title)}</div></div>`;
    }
    function phChipsHtml(attr, list, value) {
        return `<div class="tmp-chips">${list.map(m => `<button type="button" class="tmp-chip${value === m[0] ? ' on' : ''}" ${attr}="${m[0]}">${m[1]}</button>`).join('')}</div>`;
    }
    function phDecorGroup(key, label, summary, body) {
        const open = !!phFoldUI[key];
        return `<section class="tmp-fold${open ? ' open' : ''}">
            <button type="button" class="tmp-fold-head" data-phfold="${key}">
                <span class="tmp-fold-label">${label}</span>
                <span class="tmp-fold-right"><em>${summary}</em><i class="tmp-fold-arrow"></i></span>
            </button>
            <div class="tmp-fold-body"${open ? '' : ' hidden'}>${body}</div>
        </section>`;
    }
    function phDecorSummary(list, value) {
        return (list.find(m => m[0] === value) || ['', ''])[1] || '';
    }
    function phKeypadHtml() {
        const nums = [['1', ''], ['2', 'abc'], ['3', 'def'], ['4', 'ghi'], ['5', 'jkl'], ['6', 'mno'], ['7', 'pqrs'], ['8', 'tuv'], ['9', 'wxyz'], ['*', ''], ['0', '+'], ['#', '']];
        return `<div class="tmp-keypad">
            <div class="tmp-softrow">
                <button type="button" class="tmp-key" data-phact="decor">装扮</button>
                <div class="tmp-dpad" data-phact="home" role="button" aria-label="主页"></div>
                <button type="button" class="tmp-key" data-phact="back">返回</button>
            </div>
            <div class="tmp-softrow">
                <button type="button" class="tmp-key tmp-key-call" data-phact="msgs" aria-label="信息">✆</button><span></span>
                <button type="button" class="tmp-key tmp-key-end" data-phact="min" aria-label="收起">×</button>
            </div>
            <div class="tmp-numpad">${nums.map(([n, sub]) => `<button type="button" class="tmp-key" tabindex="-1">${n}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>
        </div>`;
    }
    function phEarsHtml(c) {
        if (!c.ears) return '';
        const bridgeColor = phMix(c.caseColor, '#ffffff', .1);
        const innerColor = phMix(c.caseColor, '#ffb3cc', .55);
        if (c.ears === 'cat') {
            return `<div class="tmp-cat-cap" style="left:4px;right:4px;top:-39px;height:58px;--tmp-cat-color:${bridgeColor};--tmp-cat-shadow:0 4px 10px ${phRgba(c.caseColor, .22)}"></div>`;
        }
        const ear = side => {
            if (c.ears === 'bear') {
                return `<div class="tmp-ear" style="${side === 'l' ? 'left:18px' : 'right:18px'};top:-25px;width:46px;height:46px;border-radius:50%;background:${bridgeColor};box-shadow:0 4px 10px ${phRgba(c.caseColor, .22)}">
                    <div style="position:absolute;inset:24%;border-radius:50%;background:${innerColor}"></div></div>`;
            }
            return `<div class="tmp-ear" style="${side === 'l' ? 'left:18px;transform:rotate(-12deg)' : 'right:18px;transform:rotate(12deg)'};top:-64px;width:30px;height:78px;border-radius:50% 50% 45% 45%/60% 60% 40% 40%;background:${bridgeColor};box-shadow:0 4px 10px ${phRgba(c.caseColor, .22)};transform-origin:50% 100%">
                <div style="position:absolute;left:28%;right:28%;top:14%;bottom:18%;border-radius:50%/60%;background:${innerColor}"></div></div>`;
        };
        return `${ear('l')}${ear('r')}`;
    }
    function phCaseHtml(c, body) {
        const bg = phCaseBackground(c.caseId, c.caseColor);
        const style = `--tmp-case-c:${c.caseColor};--tmp-case-dark:${phMix(c.caseColor, '#000000', .28)};${bg ? `background:${bg};` : ''}`;
        const folio = c.caseId === 'folio' ? '<div class="tmp-folio-flap" aria-hidden="true"></div><div class="tmp-folio-clasp" aria-hidden="true"></div>' : '';
        return `<div class="tmp-case tmp-case-${c.caseId || 'none'}${c.caseId === 'fluffy' ? ' tmp-case-fluffy' : ''}" style="${style}">${phEarsHtml(c)}${folio}${body}${phStrapHtml(c)}</div>`;
    }
    function phStrapClasp() {
        return `<rect x="69" y="4.5" width="24" height="15" rx="7.5" fill="var(--tmp-case-c, #d9c7ee)" stroke="rgba(255,255,255,.88)" stroke-width="1.6"/>
            <circle cx="81" cy="12" r="5.2" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>
            <circle cx="81" cy="12" r="3.7" fill="rgba(69,55,88,.34)"/>`;
    }
    const PH_STRAP_CORD = '<path d="M81 13 V60" stroke="#c9b5c1" stroke-width="2.4" stroke-linecap="round"/>';
    function phStrapSvg(id) {
        if (id === 'windchime') return `${PH_STRAP_CORD}
            <circle cx="81" cy="62" r="4.5" fill="#f4d3df" stroke="#d7a8bc" stroke-width="1.2"/>
            <path d="M56 102 C56 80 66 66 80 66 C94 66 104 80 104 102 L98 108 H62 Z" fill="#edf8fd" stroke="#9ebccc" stroke-width="2"/>
            <path d="M64 98 C64 85 70 76 79 72" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".95"/>
            <path d="M70 108 V154 M80 108 V190 M90 108 V146" stroke="#c6b5bc" stroke-width="1.9" stroke-linecap="round"/>
            <circle cx="70" cy="132" r="3.2" fill="#f2b9cb"/><circle cx="80" cy="152" r="3.2" fill="#b9d9ea"/><circle cx="90" cy="134" r="3.2" fill="#f6d98c"/>
            <g transform="rotate(7 90 122)">
                <rect x="83" y="122" width="17" height="46" rx="3" fill="#fdf6e8" stroke="#e4d2bd" stroke-width="1.6"/>
                <path d="M87.5 134h8M87.5 142h8M87.5 150h5.5" stroke="#d8b9aa" stroke-width="1.4" stroke-linecap="round"/>
            </g>
            <circle cx="80" cy="194" r="5" fill="#dceef6" stroke="#9ebccc" stroke-width="1.8"/>`;
        if (id === 'bell') return `${PH_STRAP_CORD}
            <circle cx="81" cy="60" r="5.5" fill="none" stroke="#cf9a36" stroke-width="2.4"/>
            <circle cx="81" cy="92" r="26" fill="#f2c65f" stroke="#c9922f" stroke-width="2.2"/>
            <path d="M75 69 C77 66 85 66 87 69" stroke="#c9922f" stroke-width="2" stroke-linecap="round"/>
            <path d="M64 85 C66 76 72 70 80 68" stroke="#fff2c8" stroke-width="4" stroke-linecap="round" opacity=".9"/>
            <path d="M58 99 C67 104 95 104 104 99" stroke="#c2892a" stroke-width="2.4" fill="none" stroke-linecap="round"/>
            <circle cx="81" cy="106" r="5" fill="#b9822d"/><circle cx="79.4" cy="104.4" r="1.4" fill="#f7dda1"/>`;
        if (id === 'moon') return `${PH_STRAP_CORD}
            <defs><mask id="tmpStrapMoonMask"><rect x="0" y="0" width="108" height="140" fill="#fff"/><circle cx="98" cy="84" r="23" fill="#000"/></mask></defs>
            <circle cx="81" cy="63" r="4" fill="#f4d67c" stroke="#d6b353" stroke-width="1.4"/>
            <circle cx="78" cy="94" r="27" fill="#f4d67c" stroke="#d6b353" stroke-width="1.8" mask="url(#tmpStrapMoonMask)"/>
            <circle cx="61" cy="141" r="3.2" fill="#f4d67c" opacity=".8"/>
            <circle cx="78" cy="154" r="2.6" fill="#f4d67c" opacity=".7"/>
            <path d="M92 137 v12 M86 143 h12" stroke="#e7c66b" stroke-width="2.2" stroke-linecap="round"/>`;
        if (id === 'cloud') return `${PH_STRAP_CORD}
            <path d="M58 100 C50 100 44 94 44 86 C44 79 49 73 56 72 C59 62 67 56 77 56 C87 56 95 62 97 71 C102 72 106 77 106 83 C106 93 99 100 91 100 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" stroke-linejoin="round"/>
            <path d="M58 81 C60 72 67 66 76 65" stroke="#eef4fa" stroke-width="3" stroke-linecap="round"/>
            <path d="M64 101 V121 M82 101 V130" stroke="#b9c9d8" stroke-width="2" stroke-linecap="round"/>
            <path d="M64 123 C70 131 69.6 137 64 139 C58.4 137 58 131 64 123 Z" fill="#b6d8f2" stroke="#8db9dd" stroke-width="1.4"/>
            <path d="M82 132 C88 140 87.6 146 82 148 C76.4 146 76 140 82 132 Z" fill="#b6d8f2" stroke="#8db9dd" stroke-width="1.4"/>`;
        return '';
    }
    function phStrapHtml(c) {
        const id = (c && c.strapId) || '';
        const inner = phStrapSvg(id);
        if (!inner) return '';
        return `<div class="tmp-strap tmp-strap-${id}" aria-hidden="true"><svg viewBox="0 0 108 214" width="108" height="214" fill="none">${phStrapClasp()}<g class="tmp-strap-swing">${inner}</g></svg></div>`;
    }

    function phBodyHtml(c, page) {
        const size = TM_PH_SIZE[c.model] || TM_PH_SIZE.iphone;
        const screenInner = bottom => `<div class="tmp-screen"><div class="tmp-screen-inner">${page}${bottom || ''}</div></div>`;
        if (c.model === 'nokia' || c.model === 'brick') {
            const brick = c.model === 'brick';
            return `<div class="tmp-body" style="width:${brick ? 196 : 208}px;padding:${brick ? '16px 12px 0' : '14px 12px 0'}">
                ${brick ? '<div class="tmp-antenna" aria-hidden="true"></div><div class="tmp-grille" aria-hidden="true"></div>' : '<div class="tmp-earpiece"></div>'}
                <div style="margin-top:10px">${screenInner('')}</div>
                ${phKeypadHtml()}
            </div>`;
        }
        if (c.model === 'flip') {
            return `<div class="tmp-body" style="width:214px">
                <div class="tmp-flip-top"><div class="tmp-earpiece"></div><div style="margin-top:8px">${screenInner('')}</div></div>
                <div class="tmp-hinge"></div>
                <div class="tmp-flip-bottom">${phKeypadHtml()}</div>
            </div>`;
        }
        const dims = c.model === 'fold' ? { w: 340, h: 404 } : c.model === 'flipz' ? { w: 250, h: 584 } : { w: 272, h: 560 };
        const island = c.model === 'iphone' ? '<div class="tmp-island"></div>' : '<div class="tmp-punch"></div>';
        const keys = c.model === 'flipz'
            ? '<span class="tmp-sidekey tmp-hinge-bump" style="left:-3px;top:48%;height:30px"></span><span class="tmp-sidekey tmp-hinge-bump" style="right:-3px;top:48%;height:30px"></span>'
            : '<span class="tmp-sidekey" style="left:-2px;top:96px;height:26px"></span><span class="tmp-sidekey" style="left:-2px;top:130px;height:40px"></span><span class="tmp-sidekey" style="right:-2px;top:120px;height:52px"></span>';
        const bottom = c.model === 'android'
            ? `<div class="tmp-navbar"><button type="button" data-phact="back" aria-label="返回">◁</button><button type="button" data-phact="home" aria-label="主页">○</button><button type="button" data-phact="decor" aria-label="装扮">▢</button></div>`
            : '<div class="tmp-homebar" data-phact="home" role="button" aria-label="主页"></div>';
        const crease = c.model === 'fold' ? '<div class="tmp-crease-v"></div>' : c.model === 'flipz' ? '<div class="tmp-crease-h"></div>' : '';
        return `<div class="tmp-body" style="width:${dims.w}px;height:${dims.h}px">${keys}
            ${screenInner(bottom)}
            ${island}${crease}
        </div>`;
    }

    function phRender() {
        const el = document.getElementById('tm-phone');
        if (!el) return;
        const c = phCfg();
        const d = new Date();
        const hhmm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        const sc = curScene();
        const ids = (sc && sc.charIds) || [];
        let page = '';

        if (phState.page === 'home') {
            page = `<div class="tm-ph-wall">${phStatusHtml(hhmm)}
                <div class="tm-ph-clock">${hhmm}</div>
                <div class="tm-ph-apps">
                    <button class="tm-ph-app" data-phapp="msgs"><span class="tm-ph-ico">✉</span><span>信息</span></button>
                    <button class="tm-ph-app" data-phapp="decor"><span class="tm-ph-ico">✿</span><span>装扮</span></button>
                </div>
            </div>`;
        } else if (phState.page === 'msgs') {
            page = `${phStatusHtml(hhmm)}${phHeadHtml('信息', 'home')}
                <div class="tm-ph-list tmp-nodrag">${ids.length ? ids.map(id => {
                    const ch = getChar(id); if (!ch) return '';
                    const ms = phMsgs(id); const last = ms[ms.length - 1];
                    const pv = last ? String(last.content || last.text || '') : '还没有线上聊天';
                    return `<button class="tm-ph-row" data-phchat="${id}">
                        <span class="tm-ph-av">${ch.avatar || ch.avatarUrl ? `<img loading="lazy" decoding="async" src="${esc(ch.avatar || ch.avatarUrl)}">` : esc(charName(ch).slice(0, 1))}</span>
                        <span class="tm-ph-rowmain"><b>${esc(charName(ch))}</b><i>${esc(pv.slice(0, 18))}</i></span>
                    </button>`;
                }).join('') : '<div class="tm-ph-empty">这个场景还没有角色</div>'}</div>
                <div class="tm-ph-tip">发出去的消息会直接进线上私聊</div>`;
        } else if (phState.page === 'chat') {
            const ch = getChar(phState.chatId);
            const ms = phMsgs(phState.chatId);
            page = `${phStatusHtml(hhmm)}${phHeadHtml(ch ? charName(ch) : '', 'msgs')}
                <div class="tm-ph-thread tmp-nodrag">${ms.length ? ms.map(m => {
                    const mine = m.role === 'user';
                    const txt = String(m.content || m.text || '').replace(/\[[A-Z_]+(?::[^\]]*)?\]/g, '').trim();
                    return `<div class="tm-ph-bub ${mine ? 'me' : 'ta'}">${esc(txt.slice(0, 220))}</div>`;
                }).join('') : '<div class="tm-ph-empty">还没有消息</div>'}</div>
                <div class="tm-ph-input tmp-nodrag"><input id="tm-ph-in" placeholder="回复 ${esc(ch ? charName(ch) : '')}…" value="${esc(phState.draft)}"><button data-phact="send">发</button></div>`;
        } else if (phState.page === 'decor') {
            page = `${phStatusHtml(hhmm)}${phHeadHtml('装扮', 'home')}
                <div class="tmp-decor tmp-nodrag">
                    ${phDecorGroup('model', '机型', phDecorSummary(TM_PH_MODELS, c.model), phChipsHtml('data-phmodel', TM_PH_MODELS, c.model))}
                    ${phDecorGroup('case', '手机壳', phDecorSummary(TM_PH_CASES, c.caseId), phChipsHtml('data-phcase', TM_PH_CASES, c.caseId))}
                    ${phDecorGroup('color', '壳颜色', c.caseColor.toUpperCase(), `<div class="tmp-colorrow">
                        <label class="tmp-colorpick" style="background:${c.caseColor}"><input type="color" data-phcolor-custom value="${c.caseColor}"></label>
                        ${TM_PH_COLORS.map(col => `<button type="button" class="tmp-colordot${c.caseColor.toLowerCase() === col ? ' on' : ''}" style="background:${col}" data-phcolor="${col}" aria-label="${col}"></button>`).join('')}
                    </div>`)}
                    ${phDecorGroup('ears', '耳朵', phDecorSummary(TM_PH_EARS, c.ears), phChipsHtml('data-ph-ears', TM_PH_EARS, c.ears))}
                    ${phDecorGroup('strap', '挂绳', phDecorSummary(TM_PH_STRAPS, c.strapId), phChipsHtml('data-phstrap', TM_PH_STRAPS, c.strapId))}
                </div>`;
        }

        el.innerHTML = phCaseHtml(c, phBodyHtml(c, page));
        phBindInner();
        phBindDrag();
    }

    function phBindInner() {
        const el = document.getElementById('tm-phone');
        if (!el) return;
        el.querySelectorAll('[data-phapp]').forEach(b => b.onclick = e => {
            e.stopPropagation();
            phState.page = b.dataset.phapp; phState.draft = ''; phRender();
        });
        el.querySelectorAll('[data-phact]').forEach(b => b.onclick = e => {
            e.stopPropagation();
            const a = b.dataset.phact;
            if (a === 'back' || a === 'home') { phState.page = 'home'; phState.draft = ''; phRender(); }
            else if (a === 'msgs') { phState.page = 'msgs'; phState.draft = ''; phRender(); }
            else if (a === 'decor') { phState.page = 'decor'; phState.draft = ''; phRender(); }
            else if (a === 'min') { phMinimize(); }
            else if (a === 'send') { phDoSend(); }
        });
        el.querySelectorAll('[data-phchat]').forEach(b => b.onclick = e => {
            e.stopPropagation();
            phState.page = 'chat'; phState.chatId = b.dataset.phchat; phState.draft = ''; phRender();
        });
        el.querySelectorAll('[data-phfold]').forEach(b => b.onclick = e => {
            e.stopPropagation();
            const key = b.dataset.phfold;
            phFoldUI[key] = !phFoldUI[key];
            phRender();
        });
        el.querySelectorAll('[data-phmodel]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ model: b.dataset.phmodel }); phApplyLook(); phRender(); });
        el.querySelectorAll('[data-phcase]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ caseId: b.dataset.phcase }); phApplyLook(); phRender(); });
        el.querySelectorAll('[data-phcolor]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ caseColor: b.dataset.phcolor }); phApplyLook(); phRender(); });
        const customColor = el.querySelector('[data-phcolor-custom]');
        if (customColor) customColor.oninput = e => {
            e.stopPropagation();
            const color = e.target.value;
            phSave({ caseColor: color });
            phApplyLook();
            const caseEl = el.querySelector('.tmp-case');
            if (caseEl) {
                caseEl.style.setProperty('--tmp-case-c', color);
                caseEl.style.setProperty('--tmp-case-dark', phMix(color, '#000000', .28));
                const bg = phCaseBackground(phCfg().caseId, color);
                if (bg) caseEl.style.background = bg;
            }
        };
        if (customColor) customColor.onchange = e => { e.stopPropagation(); phRender(); };
        el.querySelectorAll('[data-ph-ears]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ ears: b.dataset.phEars }); phApplyLook(); phRender(); });
        el.querySelectorAll('[data-phstrap]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ strapId: b.dataset.phstrap }); phApplyLook(); phRender(); });
        const inp = el.querySelector('#tm-ph-in');
        if (inp) {
            inp.oninput = () => { phState.draft = inp.value; };
            inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); phDoSend(); } };
        }
        const thread = el.querySelector('.tm-ph-thread');
        if (thread) thread.scrollTop = thread.scrollHeight;
    }

    function phDoSend() {
        const t = (phState.draft || '').trim();
        if (!t) return;
        phSend(phState.chatId, t);
        phState.draft = '';
        phRender();
        toast('已发进线上私聊');
    }

    function phMinimize() {
        const el = document.getElementById('tm-phone');
        const fab = document.getElementById('tm-phone-fab');
        if (el) el.classList.add('mini');
        if (fab) fab.classList.add('show');
    }
    function phExpand() {
        const el = document.getElementById('tm-phone');
        const fab = document.getElementById('tm-phone-fab');
        if (el) el.classList.remove('mini');
        if (fab) fab.classList.remove('show');
        phRender();
    }

    function phBindDrag() {
        const el = document.getElementById('tm-phone');
        const fab = document.getElementById('tm-phone-fab');
        if (fab) fab.onclick = () => phExpand();
        if (!el) return;
        const frame = el.querySelector('.tmp-body');
        if (!frame || frame.dataset.dragBound) return;
        frame.dataset.dragBound = '1';
        let drag = null;
        frame.addEventListener('click', e => {
            if (Date.now() - phJustDragged < 300) { e.stopPropagation(); e.preventDefault(); }
        }, true);
        const start = e => {
            if (e.target.closest('button, input, textarea, select, a, .tmp-nodrag, .tmp-keypad, .tm-ph-thread, .tm-ph-list')) return;
            const r = el.getBoundingClientRect();
            drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
            el.classList.add('dragging');
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', end);
        };
        const move = e => {
            if (!drag) return;
            drag.moved = true;
            const w = el.offsetWidth, h = el.offsetHeight;
            let x = Math.max(4, Math.min(window.innerWidth - w - 4, e.clientX - drag.dx));
            let y = Math.max(52, Math.min(window.innerHeight - h - 4, e.clientY - drag.dy));
            el.style.left = x + 'px'; el.style.top = y + 'px';
            el.style.right = 'auto'; el.style.bottom = 'auto';
        };
        const end = e => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            if (!drag) return;
            el.classList.remove('dragging');
            if (drag.moved) {
                const r = el.getBoundingClientRect();
                phJustDragged = Date.now();
                phSave({ x: Math.round(r.left), y: Math.round(r.top) });
            }
            drag = null;
        };
        frame.addEventListener('pointerdown', start);
    }

    function renderShell() {
        const root = screenEl();
        root.innerHTML = `
        <div class="tm-bg-container"><div class="tm-bg-image"></div><div class="tm-bg-overlay"></div></div>
        <header class="tm-header">
            <button class="tm-btn-icon" id="tm-back-btn">${D.chevron}</button>
            <div class="tm-header-center">
                <button class="tm-top-drop-btn" id="tm-char-drop">
                    <span class="tm-header-avatar-wrap" id="tm-top-avatar"></span>
                    <span class="tm-header-name" id="tm-top-name">此時此刻</span>
                </button>
                <span class="tm-top-vs">×</span>
                <button class="tm-top-drop-btn tm-top-drop-btn-user" id="tm-user-drop">
                    <span class="tm-header-name" id="tm-top-user-name">我</span>
                    <span class="tm-user-icon-square" id="tm-top-user-avatar">${D.person}</span>
                </button>
            </div>
            <div class="tm-header-right">
                <button class="tm-btn-icon" id="tm-book-btn" title="分页记录">${D.pages}</button>
                <button class="tm-btn-icon" id="tm-cog-btn" title="故事设定">${D.gear}</button>
            </div>
        </header>
        <div class="tm-story" id="tm-story"></div>
        <div class="tm-history-bar" id="tm-history-bar" style="display:none"></div>
        <div class="tm-jump-nav" id="tm-jump-nav" style="display:none">
            <button class="tm-jump-btn" data-j="top" title="到顶">⤒</button>
            <button class="tm-jump-btn" data-j="prev" title="上一条">↑</button>
            <button class="tm-jump-btn" data-j="next" title="下一条">↓</button>
            <button class="tm-jump-btn" data-j="bottom" title="到底">⤓</button>
        </div>
        <div class="tm-compose">
            <div class="tm-dir-row" id="tm-dir-row" style="display:none"></div>
            <div class="tm-compose-toolbar">
                <button class="tm-round-btn tm-regen-btn" id="tm-regen-btn" title="重写上一段">${D.regen}</button>
                <button class="tm-round-btn tm-regen-btn" id="tm-play-btn" title="继续剧情">${D.play}</button>
                <button class="tm-round-btn tm-regen-btn" id="tm-plus-btn" title="更多" aria-expanded="false">${D.plus}</button>
                <button class="tm-suggestions-btn" id="tm-sugg-btn" style="display:none">建议回应 <svg class="tm-suggestions-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button>
            </div>
            <div class="tm-photo-tray" id="tm-photo-tray" style="display:none"></div>
            <input type="file" id="tm-photo-file" accept="image/*" multiple style="display:none">
            <div class="tm-suggestions-panel" id="tm-sugg-panel" style="display:none"></div>
            <div class="tm-compose-row">
                <textarea class="tm-input" id="tm-input" rows="1"></textarea>
                <button class="tm-send-btn" id="tm-send-btn">${D.send}</button>
            </div>
        </div>
        <div class="tm-session-browser-overlay" id="tm-drawer" style="display:none">
            <div class="tm-session-browser" id="tm-drawer-body"></div>
        </div>
        <div class="tm-settings-fullscreen" id="tm-settings-fs" style="display:none"></div>
        <div class="tm-pane" id="tm-pane" style="display:none"></div>
        `;
        bindShell();
    }

    function bindShell() {
        const $ = id => document.getElementById(id);
        $('tm-back-btn').addEventListener('click', close);
        $('tm-cog-btn').addEventListener('click', openSettings);
        $('tm-book-btn').addEventListener('click', openDrawer);
        $('tm-char-drop').addEventListener('click', () => {
            const p = document.getElementById('tm-pane');
            if (p && p.style.display !== 'none' && paneState.kind === 'char') { closePicker(); return; }
            openCharPicker();
        });
        $('tm-user-drop').addEventListener('click', () => {
            const p = document.getElementById('tm-pane');
            if (p && p.style.display !== 'none' && paneState.kind === 'user') { closePicker(); return; }
            openUserPicker();
        });
        $('tm-drawer').addEventListener('click', e => { if (e.target.id === 'tm-drawer') closeDrawer(); });
        $('tm-jump-nav').addEventListener('click', e => {
            const b = e.target.closest('.tm-jump-btn'); if (!b) return;
            jumpNav(b.dataset.j);
        });
        // 滚到顶就自动往前加载更早的楼层（原版行为）
        $('tm-story').addEventListener('scroll', () => {
            const box = document.getElementById('tm-story');
            if (!box || SET().pageMode || loadingEarlier) return;
            if (box.scrollTop <= 6 && storyHiddenCount() > 0) loadEarlier();
        }, { passive: true });
        $('tm-dir-row').addEventListener('click', e => {
            const b = e.target.closest('.tm-dir-chip'); if (!b) return;
            if (b.dataset.dir === '__add') { openDirAddModal(); return; }
            setS('dir', b.dataset.dir);
            renderDirRow();
        });
        $('tm-regen-btn').addEventListener('click', () => regenerateLast());
        $('tm-play-btn').addEventListener('click', () => continueStory());
        const suggBtn = document.getElementById('tm-sugg-btn');
        if (suggBtn) suggBtn.addEventListener('click', toggleSuggPanel);
        $('tm-plus-btn').addEventListener('click', () => toggleComposePanel());
        $('tm-photo-file').addEventListener('change', e => {
            const files = [...e.target.files].slice(0, 4);
            const tray = $('tm-photo-tray');
            pendingPhotos = [];
            const jobs = files.map(f => new Promise(res => {
                const r = new FileReader();
                r.onload = () => res(r.result);
                r.readAsDataURL(f);
            }));
            Promise.all(jobs).then(urls => {
                pendingPhotos = urls;
                tray.innerHTML = urls.map((u, i) => `<div class="tm-photo-tray-item"><img src="${u}"><button class="tm-photo-tray-remove" data-i="${i}">✕</button></div>`).join('');
                tray.style.display = urls.length ? 'flex' : 'none';
            });
            e.target.value = '';
        });
        $('tm-photo-tray').addEventListener('click', e => {
            const rm = e.target.closest('.tm-photo-tray-remove');
            if (!rm) return;
            pendingPhotos.splice(+rm.dataset.i, 1);
            renderPhotoTray();
        });
        const input = $('tm-input'), send = $('tm-send-btn');
        const upd = () => { send.classList.toggle('ready', !!input.value.trim() && !generating); autoGrow(input); };
        input.addEventListener('input', upd);
        input.addEventListener('focus', () => setTimeout(scrollBottom, 350));
        send.addEventListener('click', () => {
            if (generating) { try { aiAbort && aiAbort.abort(); } catch (e) { } return; }
            generateNext();
        });
        if (!send.dataset.sendIcon) send.dataset.sendIcon = send.innerHTML;
        setSendStop(false);
        upd();
    }

    function renderPhotoTray() {
        const tray = document.getElementById('tm-photo-tray');
        if (!tray) return;
        tray.innerHTML = pendingPhotos.map((u, i) => `<div class="tm-photo-tray-item"><img src="${u}"><button class="tm-photo-tray-remove" data-i="${i}">✕</button></div>`).join('');
        tray.style.display = pendingPhotos.length ? 'flex' : 'none';
    }

    let noiseCtx = null, noiseSrc = null, noiseAudio = null, noiseAudioUrl = null;
    function isNoisePlaying() { return !!(noiseSrc || noiseAudio); }
    function markNoiseButtons(on) {
        document.querySelectorAll('[data-act="noise"]').forEach(b => b.classList.toggle('active', !!on));
    }
    function stopNoiseAll() {
        if (noiseSrc) { try { noiseSrc.stop(); } catch (e) { } noiseSrc = null; }
        if (noiseCtx) { try { noiseCtx.close(); } catch (e) { } noiseCtx = null; }
        if (noiseAudio) { try { noiseAudio.pause(); } catch (e) { } noiseAudio = null; }
        if (noiseAudioUrl) { try { URL.revokeObjectURL(noiseAudioUrl); } catch (e) { } noiseAudioUrl = null; }
        markNoiseButtons(false);
    }
    async function playCustomNoise(id, btn) {
        try {
            const mv = window.MinimaxVoice;
            if (!mv || !mv.listSfx) throw new Error('no db');
            const list = await mv.listSfx('tm-noise');
            const item = list.find(x => x.id === id);
            if (!item) { toast('找不到该音频'); return; }
            const url = URL.createObjectURL(item.blob);
            noiseAudioUrl = url;
            noiseAudio = new Audio(url);
            noiseAudio.loop = true;
            noiseAudio.volume = typeof SET().noiseVol === 'number' ? SET().noiseVol : 0.5;
            await noiseAudio.play();
            markNoiseButtons(true);
        } catch (e) { toast('白噪音开不了'); }
    }
    async function renderCustomNoises(box) {
        if (!box) return;
        const mv = window.MinimaxVoice;
        if (!mv || !mv.listSfx) { box.innerHTML = '<span style="font-size:12px;color:#999">语音库不可用</span>'; return; }
        const items = await mv.listSfx('tm-noise');
        if (!items.length) { box.innerHTML = '<span style="font-size:12px;color:#999">还没有自定义音频</span>'; return; }
        const cur = SET().noiseType || '';
        box.innerHTML = items.map(it => `<div class="tm-preset-row">
            <span class="tm-preset-name">${esc(it.label || '未命名')}</span>
            <button class="tm-pill-btn${cur === 'sfx:' + it.id ? ' active' : ''}" data-nz-use="${it.id}">${cur === 'sfx:' + it.id ? '使用中' : '使用'}</button>
            <button class="tm-pill-btn" data-nz-del="${it.id}">删除</button>
        </div>`).join('');
        box.querySelectorAll('[data-nz-use]').forEach(b => {
            b.onclick = () => {
                setS('noiseType', 'sfx:' + b.dataset.nzUse);
                stopNoiseAll();
                if (SET().noiseOn !== false) playCustomNoise(b.dataset.nzUse, null);
                renderCustomNoises(box);
            };
        });
        box.querySelectorAll('[data-nz-del]').forEach(b => {
            b.onclick = async () => {
                await mv.delSfx(b.dataset.nzDel);
                if (SET().noiseType === 'sfx:' + b.dataset.nzDel) setS('noiseType', 'ocean');
                renderCustomNoises(box);
            };
        });
    }
    function toggleNoise(btn) {
        if (noiseSrc || noiseAudio) {
            stopNoiseAll();
            try { setS('noiseOn', false); } catch (e) { }
            return;
        }
        try { setS('noiseOn', true); } catch (e) { }
        const nt = SET().noiseType || 'ocean';
        if (nt.indexOf('sfx:') === 0) { playCustomNoise(nt.slice(4), btn); return; }
        try {
            noiseCtx = new (window.AudioContext || window.webkitAudioContext)();
            const len = 2 * noiseCtx.sampleRate;
            const buf = noiseCtx.createBuffer(1, len, noiseCtx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
            const src = noiseCtx.createBufferSource();
            src.buffer = buf; src.loop = true;
            const gain = noiseCtx.createGain();
            const nt2 = nt;
            /* 之前增益只有 0.02~0.04，滤完低频后手机上基本听不见；这里按各噪声实际响度重新配平 */
            const NF = {
                ocean: ['lowpass', 620, 0.95],
                cafe: ['bandpass', 1400, 0.85],
                night: ['lowpass', 320, 1.25],
                market: ['bandpass', 900, 0.8],
                birds: ['highpass', 1800, 0.35],
                none: ['lowpass', 900, 0.85]
            };
            const nf = NF[nt2] || NF.ocean;
            const filter = noiseCtx.createBiquadFilter();
            filter.type = nf[0]; filter.frequency.value = nf[1]; filter.Q.value = 0.7;
            const vol = typeof SET().noiseVol === 'number' ? SET().noiseVol : 0.5;
            const target = Math.max(0, Math.min(2, nf[2] * vol * 2));
            const t0 = noiseCtx.currentTime;
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(target, t0 + 0.25); // 淡入，避免爆音
            src.connect(filter); filter.connect(gain); gain.connect(noiseCtx.destination);
            src.start();
            noiseSrc = src;
            // 有些 WebView（iOS WKWebView 等）创建出来是 suspended，不 resume 就没声音
            if (noiseCtx.state === 'suspended') {
                noiseCtx.resume().catch(() => { });
            }
            markNoiseButtons(true);
            noiseCtx.onstatechange = () => { if (noiseCtx && noiseCtx.state === 'running') markNoiseButtons(true); };
        } catch (e) { toast('白噪音开不了'); }
    }

    let speaking = false;
    let tmAudio = null;
    function stopTts() {
        if (tmAudio) { try { tmAudio.pause(); } catch (e) { } tmAudio = null; }
        try { speechSynthesis.cancel(); } catch (e) { }
        speaking = false;
        setPlayIcon(false);
    }
    function ttsText(text, mode) {
        const t = String(text || '');
        if (mode === 'full') return t;
        const dlg = [...t.matchAll(/[「『“"]([^」』”"]+)[」』”"]/g)].map(m => m[1]).join('\n');
        if (mode === 'dialogue') return dlg;
        // smart：对白 + 情感句（感叹/疑问/省略），跳过纯景物描写
        const emo = t.split(/(?<=[。！？…])/).map(x => x.trim()).filter(x =>
            x.length > 2 && /[！？…]|!?/.test(x) && !/[「『“]/.test(x) && (/[！？…]/.test(x)));
        return [dlg, emo.join('\n')].filter(Boolean).join('\n');
    }
    // 旁白单独声线：把一段拆成「台词」与「叙述」，分别用不同声线念
    function splitNarr(text) {
        const t = String(text || '');
        const out = [];
        const re = /「[^」]*」|“[^”]*”|"[^"]*"/g;
        let last = 0, m;
        while ((m = re.exec(t))) {
            if (m.index > last) { const sg = t.slice(last, m.index).trim(); if (sg) out.push({ role: 'narr', text: sg }); }
            const d = m[0].trim();
            if (d.replace(/[「」“”"]/g, '').trim()) out.push({ role: 'char', text: d });
            last = m.index + m[0].length;
        }
        if (last < t.length) { const sg = t.slice(last).trim(); if (sg) out.push({ role: 'narr', text: sg }); }
        return out.length ? out : [{ role: 'char', text: t }];
    }
    async function playTts(text, charId) {
        stopTts();
        if (!text) { toast('没有可朗读的内容'); return; }
        speaking = true;
        setPlayIcon('busy');
        try { await speakCore(text, charId); }
        finally { speaking = false; setPlayIcon(false); }
    }
    // 连续播放：把多段文本依次念完（原版「全部播放」）
    async function playManyTts(list, charId) {
        stopTts();
        if (!list || !list.length) { toast('没有可朗读的内容'); return; }
        speaking = true;
        setPlayIcon('busy');
        try {
            for (const t of list) {
                if (!speaking) return;
                if (t) await speakCore(t, charId);
            }
        } finally { speaking = false; setPlayIcon(false); }
    }
    async function speakCore(text, charId) {
        const mv = window.MinimaxVoice;
        const nv = SET().narrator || {};
        const useNarr = !!nv.enabled && (SET().ttsMode || 'smart') !== 'dialogue';
        if (mv && typeof mv.synthBytes === 'function') {
            try {
                const jobs = [];
                if (useNarr) {
                    splitNarr(text).forEach(sg => {
                        if (sg.role === 'narr') {
                            if (nv.source === 'custom') jobs.push({ text: sg.text, charId, opt: { voiceId: nv.voiceId || '', speed: nv.speed || 1 } });
                            else jobs.push({ text: sg.text, charId: nv.charId || charId, opt: { speed: nv.speed || 1 } });
                        } else jobs.push({ text: sg.text, charId, opt: null });
                    });
                } else {
                    jobs.push({ text, charId, opt: null });
                }
                for (const jb of jobs) {
                    if (!speaking) return;
                    setPlayIcon('busy');
                    const blob = await mv.synthBytes(jb.text, jb.charId, jb.opt || undefined);
                    if (!speaking) return;
                    setPlayIcon(true);
                    await new Promise(res => {
                        const url = URL.createObjectURL(blob);
                        let done = false;
                        const fin = () => { if (done) return; done = true; URL.revokeObjectURL(url); tmAudio = null; res(); };
                        tmAudio = new Audio(url);
                        tmAudio.onended = fin; tmAudio.onerror = fin; tmAudio.onpause = fin;
                        tmAudio.play().catch(fin);
                    });
                }
                return;
            } catch (e) {
                tmLog('MiniMax TTS 失败，回退系统朗读: ' + e.message, 'warn');
            }
        }
        if (!('speechSynthesis' in window)) return;
        const u = new SpeechSynthesisUtterance(text.slice(0, 3000));
        u.lang = 'zh-CN';
        u.onend = () => { };
        u.onerror = () => { };
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
        await new Promise(res => { u.onend = res; u.onerror = res; setTimeout(res, 60000); });
    }
    function togglePlay() {
        if (speaking) { stopTts(); return; }
        if (SET().ttsOn === false) { toast('语音生成已关闭，可在故事设定里打开'); return; }
        const sc = curScene();
        const paras = sc ? (sc.paras || []) : [];
        const lastAi = [...paras].reverse().find(p => p.role === 'ai');
        if (!lastAi) { toast('没有可朗读的内容'); return; }
        const mode = SET().ttsMode || 'smart';
        const text = ttsText(lastAi.text, mode);
        if (!text) { toast('这一回没有符合朗读模式的内容'); return; }
        playTts(text, lastAi.charId || (charsOf(sc)[0] || {}).id);
    }
    function playParaTts(pid) {
        const sc = curScene(); if (!sc) return;
        const p = sc.paras.find(x => x.id === pid);
        if (!p) return;
        if (SET().ttsOn === false) { toast('语音生成已关闭'); return; }
        playTts(ttsText(p.text, SET().ttsMode || 'smart'), p.charId || (charsOf(sc)[0] || {}).id);
    }
    // 保存语音：把这句合成为音频后下载到本机（原版「保存语音 / 下载到本机」）
    async function saveParaVoice(pid) {
        const sc = curScene(); if (!sc) return;
        const p = sc.paras.find(x => x.id === pid);
        if (!p) return;
        if (SET().ttsOn === false) { toast('语音生成已关闭'); return; }
        const mv = window.MinimaxVoice;
        if (!mv || typeof mv.synthBytes !== 'function') { toast('当前环境不支持生成语音文件'); return; }
        const text = ttsText(p.text, SET().ttsMode || 'smart');
        if (!text) { toast('这一句没有符合朗读模式的内容'); return; }
        toast('准备中…');
        try {
            const blob = await mv.synthBytes(text, p.charId || (charsOf(sc)[0] || {}).id);
            if (!blob || !blob.size) throw new Error('空音频');
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const who = charName(getChar(p.charId) || charsOf(sc)[0] || {});
            const d = new Date(p.ts || Date.now());
            const pad = n => String(n).padStart(2, '0');
            a.href = url;
            a.download = `${who || '此时此刻'}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.wav`;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            toast('已保存语音');
        } catch (e) {
            toast('保存失败：' + e.message);
        }
    }
    function setPlayIcon(state) {
        const b = document.getElementById('tm-tts-btn') || document.getElementById('tm-tts-icon');
        if (!b) return;
        if (state === 'busy') { b.innerHTML = D.spin; b.classList.add('busy'); }
        else if (state) { b.innerHTML = D.stop; b.classList.remove('busy'); }
        else { b.innerHTML = D.speak; b.classList.remove('busy'); }
    }

    function panelAct(act) {
        if (act === 'noise') { toggleNoise(document.querySelector('[data-act="noise"]')); return; }
        const sc = curScene();
        if (!sc) { toast('先新建一个分页吧'); openDrawer(); return; }
        if (act === 'photo') { document.getElementById('tm-photo-file').click(); return; }
        if (act === 'jumptime') { openJumpModal(); return; }
        if (act === 'tts') { closePanel(); togglePlay(); return; }
        if (act === 'ttsall') {
            if (SET().ttsOn === false) { toast('语音生成已关闭，可在故事设定里打开'); return; }
            closePanel();
            if (speaking) { stopTts(); return; }
            const list = (sc.paras || []).filter(p => p.role === 'ai')
                .map(p => ttsText(p.text, SET().ttsMode || 'smart')).filter(Boolean);
            if (!list.length) { toast('这一页还没有可朗读的段落'); return; }
            playManyTts(list, (charsOf(sc)[0] || {}).id);
            return;
        }
        const acts = {
            peekphone: { text: '（你低头看了看自己的手机）', hint: '用户看了看手机，请自然描写手机上收到的新消息或通知，以及TA的反应。' },
            handphone: { text: '（你把手机递给TA看）', hint: '用户把手机递给TA，请描写TA看手机屏幕的反应和两人互动。' },
            takenow: { text: '（你举起手机拍下了此刻）', hint: '用户拍了一张照片，请描写这张照片定格的画面，以及TA发现被拍后的互动。' }
        };
        const a = acts[act];
        if (!a) return;
        directiveAct(sc, a.text, a.hint);
        closePanel();
    }

    // 更多菜单面板：照 nuojiji 做法——关闭时 DOM 里不存在，点 + 才挂载（原版主题用 display:grid!important 也不会常开）
    function composePanelHtml() {
        return `<button class="tm-compose-menu-item" data-act="photo"><span class="tm-compose-menu-icon">${D.image}</span><span class="tm-compose-menu-label">给TA看图</span></button>
            <button class="tm-compose-menu-item" data-act="peekphone"><span class="tm-compose-menu-icon">${D.phone}</span><span class="tm-compose-menu-label">看看你手机</span></button>
            <button class="tm-compose-menu-item" data-act="handphone"><span class="tm-compose-menu-icon">${D.hand}</span><span class="tm-compose-menu-label">把手机递给TA</span></button>
            <button class="tm-compose-menu-item" data-act="tts"><span class="tm-compose-menu-icon" id="tm-tts-icon">${D.speak}</span><span class="tm-compose-menu-label">朗读上一段</span></button>
            <button class="tm-compose-menu-item" data-act="ttsall"><span class="tm-compose-menu-icon">${D.speak}</span><span class="tm-compose-menu-label">全部播放</span></button>
            <button class="tm-compose-menu-item${isNoisePlaying() ? ' active' : ''}" data-act="noise"><span class="tm-compose-menu-icon">${D.mute}</span><span class="tm-compose-menu-label">白噪音</span></button>
            <button class="tm-compose-menu-item" data-act="jumptime"><span class="tm-compose-menu-icon">${D.clock}</span><span class="tm-compose-menu-label">跳转时间</span></button>
            <button class="tm-compose-menu-item" data-act="takenow"><span class="tm-compose-menu-icon">${D.camera}</span><span class="tm-compose-menu-label">照下此时此刻</span></button>`;
    }
    function openPanel() {
        const bar = document.querySelector('#tmoment-screen .tm-compose-toolbar');
        const plus = document.getElementById('tm-plus-btn');
        if (!bar || !plus || document.getElementById('tm-panel')) return;
        const p = document.createElement('div');
        p.className = 'tm-compose-menu-panel';
        p.id = 'tm-panel';
        p.innerHTML = composePanelHtml();
        p.addEventListener('click', e => {
            const item = e.target.closest('[data-act]');
            if (!item) return;
            panelAct(item.dataset.act);
        });
        bar.appendChild(p); bar.classList.add('tm-has-panel');
        plus.classList.add('active');
        plus.setAttribute('aria-expanded', 'true');
    }
    function closePanel() {
        const p = document.getElementById('tm-panel');
        if (p) p.remove(); document.querySelectorAll('#tmoment-screen .tm-compose-toolbar.tm-has-panel').forEach(x => x.classList.remove('tm-has-panel'));
        const b = document.getElementById('tm-plus-btn');
        if (b) { b.classList.remove('active'); b.setAttribute('aria-expanded', 'false'); }
    }
    function toggleComposePanel() {
        if (document.getElementById('tm-panel')) closePanel();
        else openPanel();
    }

    function directiveAct(sc, text, hint) {
        sc.paras = sc.paras || [];
        sc.paras.push({ id: uid(), role: 'user', text, hint, ts: Date.now() });
        saveCfg();
        generateNext();
    }

    function openJumpModal() {
        const sc = curScene();
        if (!sc) { toast('先新建一个分页吧'); return; }
        const curClock = tmSceneClock(sc);
        const curMs = tmClockNowMs(sc);
        const baseMs = Number.isFinite(curMs) ? curMs : Date.now();
        const curInput = tmToLocalInput(baseMs);
        const note = curClock.mode === 'custom'
            ? '跳过/回到某个时间后，当前分页使用自己的自定义时间；故事里会留下一段时间标签。'
            : '跳转后当前分页会改用自己的自定义时间，不影响线上；故事里会留下一段时间标签，可点标签上的 × 移除。';
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">跳转到时间</div>
            <div class="tm-sf-note" style="margin-bottom:8px">${esc(note)}</div>
            <div class="tm-field-label">快速跳转</div>
            <div class="tm-chip-row" id="tm-jump-chips">
                ${['半小时后', '1 小时后', '3 小时后', '一整晚', '到第二天早上'].map(v => `<button type="button" class="tm-pick-chip" data-v="${v}">${v}</button>`).join('')}
            </div>
            <div class="tm-field-label">准确时间（可回到过去）</div>
            <input type="datetime-local" class="tm-field-input" id="tm-jump-datetime" value="${esc(curInput)}">
            <div class="tm-sf-note">之后可随时再点「跳转时间」，含回到过去。当前故事时间：${esc(tmCurrentClockLabel(sc))}</div>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="c">取消</button>
                <button class="tm-btn primary" data-a="ok">跳转</button>
            </div></div>`;
        document.body.appendChild(m);
        const dtInput = m.querySelector('#tm-jump-datetime');
        let pick = '';
        const markPick = (btn) => {
            m.querySelectorAll('.tm-pick-chip').forEach(x => x.classList.remove('active'));
            if (btn) btn.classList.add('active');
        };
        const nextMorning = (ms) => {
            const d = new Date(ms);
            d.setDate(d.getDate() + 1);
            d.setHours(8, 0, 0, 0);
            return d.getTime();
        };
        m.querySelector('#tm-jump-chips').addEventListener('click', e => {
            const b = e.target.closest('.tm-pick-chip'); if (!b) return;
            pick = b.dataset.v;
            markPick(b);
            const base = Number.isFinite(tmParseLocalInput(dtInput.value)) ? tmParseLocalInput(dtInput.value) : baseMs;
            let target = base + 30 * 60000;
            if (pick === '1 小时后') target = base + 60 * 60000;
            else if (pick === '3 小时后') target = base + 180 * 60000;
            else if (pick === '一整晚') target = base + 8 * 60 * 60000;
            else if (pick === '到第二天早上') target = nextMorning(base);
            dtInput.value = tmToLocalInput(target);
        });
        dtInput.addEventListener('input', () => { pick = ''; markPick(null); });
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                const target = tmParseLocalInput(dtInput.value);
                if (!Number.isFinite(target)) { toast('请选择要跳转的时间'); return; }
                const jump = tmApplyTimeJump(sc, target, { render: true });
                m.remove();
                closePanel();
                if (jump) {
                    toast(`故事时间已${jump.dir === 'backward' ? '回到' : '跳转到'} ${tmClockLabel(target)}`);
                    setTimeout(() => { continueStory(); }, 60);
                }
            }
        });
    }

    function autoGrow(ta) {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 140) + 'px';
    }

    function meInfo(sc) {
        const c0 = charsOf(sc)[0];
        const name = (sc && sc.myName) || (c0 ? (c0.myName || (c0.me && c0.me.nickname) || '') : '') || (sc ? '' : '');
        const av = (sc && sc.myAvatar) || (c0 ? (c0.myAvatar || (c0.me && c0.me.avatar) || '') : '');
        return { name: name || '我', avatar: av };
    }

    function ticketTime(ts) { const d = new Date(ts); const p = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; }
    function wordCount(sc) { return (sc.paras || []).reduce((a, p) => a + (p.text || '').length, 0); }
    function fmtWords(n) { return n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + ' W' : n + ' 字'; }

    function ticketHtml(sc) {
        const ch = charsOf(sc)[0];
        const station = (sc.name || '初雪').replace(/駅$/, '') + '駅';
        return `<div class="tm-theme-header-winter" id="tm-ticket">
            <div class="tm-winter-left">
                <div class="tm-winter-title-lg">${esc(station)}</div>
                <div class="tm-winter-title-sm">忘れられない<br>冬の記憶</div>
                <div class="tm-winter-season">雪</div>
            </div>
            <div class="tm-winter-center">
                ${avatarHtml(ch, 'tm-char-avatar-img')}
                <div class="tm-winter-center-dec">· ✦ · ✦ ·</div>
            </div>
            <div class="tm-winter-right">
                <div class="tm-stat-row-ticket"><span>始发时间</span><span>${esc(ticketTime(sc.createdAt || Date.now()))}</span></div>
                <div class="tm-stat-row-ticket"><span>车次楼层</span><span class="tm-ticket-sub">RAILWAY NO.1</span></div>
                <div class="tm-stat-row-ticket"><span>耗费字数</span><span>${esc(fmtWords(wordCount(sc)))}</span></div>
                <div class="tm-stat-row-ticket"><span>软席</span></div>
                <div class="tm-ticket-divider"></div>
                <div class="tm-ticket-bearer"><span class="tm-tb-en">PASSENGER</span><span class="tm-tb-zh">持票人 ${esc(ch ? charName(ch) : '—')}</span></div>
            </div>
        </div>`;
    }

    /* 划线高亮渲染 */
    function markHls(plain, hls) {
        if (!hls || !hls.length) return esc(plain);
        let out = esc(plain);
        hls.forEach(h => {
            const he = esc(h);
            if (!he) return;
            out = out.split(he).join('<mark class="tm-hl">' + he + '</mark>');
        });
        return out;
    }

    /* ---------- 讀者劃線評（段评） ---------- */
    function parseParaComments(raw) {
        let text = String(raw || '');
        const key = '<<<TM_PARA_COMMENTS>>>';
        const i = text.indexOf(key);
        if (i < 0) return { body: text, pc: null };
        const tail = text.slice(i + key.length).trim();
        text = text.slice(0, i).trim();
        let pc = null;
        const m = tail.match(/\[[\s\S]*\]/);
        if (m) {
            try {
                const arr = JSON.parse(m[0]);
                const map = {};
                arr.forEach(e => {
                    const idx = parseInt(e && e.para) || 0;
                    if (idx > 0 && Array.isArray(e.c)) {
                        const list = e.c.filter(x => x && x.n && x.t).map(x => ({
                            id: uid(), n: String(x.n).slice(0, 20), t: String(x.t).slice(0, 200),
                            likes: 3 + Math.floor(Math.random() * 90), liked: false
                        }));
                        if (list.length) map[idx] = (map[idx] || []).concat(list);
                    }
                });
                if (Object.keys(map).length) pc = map;
            } catch (e) { tmLog('段评解析失败，已丢弃', 'warn'); }
        }
        return { body: text, pc };
    }

    function pcHtml(p, arr) {
        const items = arr.map(c => `<div class="tm-pc-item">
            <span class="tm-pc-name">${esc(c.n)}</span>
            <span class="tm-pc-text">${esc(c.t)}</span>
            <button class="tm-pc-like${c.liked ? ' on' : ''}" data-pid="${p.id}" data-cid="${c.id}">${c.liked ? '♥' : '♡'} ${(c.likes || 0) + (c.liked ? 1 : 0)}</button>
        </div>`).join('');
        return `<div class="tm-pc-wrap"><button class="tm-pc-chip" data-pid="${p.id}">💬 讀者劃線評 <span class="tm-pc-count">×${arr.length}</span></button><div class="tm-pc-list">${items}</div></div>`;
    }

    function findPara(pid) {
        const c = cfg();
        for (const sc of (c.scenes || [])) {
            const p = (sc.paras || []).find(x => x.id === pid);
            if (p) return { sc, p };
        }
        return null;
    }

    /* 「对话」行 → 灰底圆角引用块；*动作* → 斜体；其余 → 冬雪正文；hls → 划线高亮；pc → 自然段段评 */
    function bodyHtml(text, p) {
        const hls = p && p.hls;
        const mk = s => markHls(s, hls).replace(/\*\*([^*\n]+)\*\*/g, '<strong class="tm-strong tm-bold">$1</strong>');
        const pcs = p && p.pc;
        const segPc = (a, b) => {
            if (!pcs) return '';
            let out = '';
            for (let k = a; k <= b; k++) if (pcs[k] && pcs[k].length) out += pcHtml(p, pcs[k]);
            return out;
        };
        const lines = String(text || '').split(/\n+/);
        let html = '', buf = [], seg = 0, bufStart = 0;
        const flush = () => { if (buf.length) { html += `<div class="tm-para-block"><p>${mk(buf.join('\n'))}</p></div>` + segPc(bufStart, seg); buf = []; } };
        for (const ln of lines) {
            const t = ln.trim();
            if (!t) continue;
            seg++;
            if (/^[「『]/.test(t) || /[」』]$/.test(t)) { flush(); bufStart = seg; html += `<div class="tm-quote-block"><p>${mk(t)}</p></div>` + segPc(seg, seg); }
            else if (/^\*[^*]+\*$/.test(t)) { flush(); bufStart = seg; html += `<div class="tm-para-block"><p class="tm-action">${mk(t.slice(1, -1))}</p></div>` + segPc(seg, seg); }
            else { if (!buf.length) bufStart = seg; buf.push(t.replace(/^\*|\*$/g, '')); }
        }
        flush();
        return html || `<div class="tm-para-block"><p>${mk(text)}</p></div>`;
    }

    function renderTop() {
        const sc = curScene();
        const chars = charsOf(sc);
        const first = chars[0] || (sc ? null : recentChar());
        const me = meInfo(sc || null);
        const avEl = document.getElementById('tm-top-avatar');
        const nameEl = document.getElementById('tm-top-name');
        const userNameEl = document.getElementById('tm-top-user-name');
        const userAvEl = document.getElementById('tm-top-user-avatar');
        if (avEl) avEl.innerHTML = first ? avatarHtml(first, 'tm-header-avatar') : `<div class="tm-header-avatar tm-header-avatar-fallback">${D.person}</div>`;
        if (nameEl) nameEl.textContent = first ? (chars.length > 1 ? chars.map(charName).join(' · ') : charName(first)) : '选择角色';
        if (userNameEl) userNameEl.textContent = sc ? me.name : ((first && first.myName) || '我');
        if (userAvEl) {
            const uav = sc ? me.avatar : ((first && first.myAvatar) || '');
            userAvEl.innerHTML = uav
                ? `<img class="tm-user-avatar-img" src="${esc(uav)}" alt="">`
                : `<span class="tm-user-avatar-fb">${D.person}</span>`;
            const uimg = userAvEl.querySelector('img');
            if (uimg) {
                const fb = () => { userAvEl.innerHTML = `<span class="tm-user-avatar-fb">${D.person}</span>`; };
                uimg.onerror = fb;
                if (uimg.complete && uimg.naturalWidth === 0) fb();
            }
        }
        const input = document.getElementById('tm-input');
        if (input && first) input.placeholder = `对 ${charName(first)} 说些什么，或描述行动……`;
        else if (input) input.placeholder = '留空直接续写，或输入导演提示（如：让他想起小时候的事）……';
    }

    function paraHtml(p) {
        if (p.role === 'user' || p.role === 'me') {
            if (p.openingCard) {
                const me = meInfo(curScene());
                return `<div class="tm-passenger-card" data-pid="${p.id}">
                    <div class="tm-passenger-head">
                        <div class="tm-passenger-label"><span class="tm-psg-en">PASSENGER</span><span class="tm-psg-zh">旅客 ${esc(me.name)}</span></div>
                        <div class="tm-passenger-av">${avatarHtml(null, 'tm-passenger-av-img', me.avatar)}</div>
                    </div>
                    <div class="tm-passenger-body"><p>${esc(p.text)}</p></div>
                </div>`;
            }
            const chip = p.photo ? `<div class="tm-photo-chip">📷 已给TA看了 ${p.photo} 张照片${p.photoDesc ? '' : '（识图失败）'}</div>` : '';
            const trs = (p.translation && p.translation.length)
                ? `<div class="tm-translation-section" data-tpid="${p.id}">
                    <div class="tm-translation-toggle"><span class="tm-translation-label">翻译</span><span class="tm-translation-arrow">▾</span></div>
                    <div class="tm-translation-body" style="display:none">${p.translation.map(t => `<p>${esc(t)}</p>`).join('')}</div>
                </div>` : '';
            // nuojiji 原版用户侧头部（.tc-header-user）：默认隐藏，套用原版格式主题时随 .tm-legacy-head 显示
            const meU = meInfo(curScene());
            const legacyUserHead = `<div class="tc-header-user tm-legacy-head">
                <div class="tc-avatar-area-user">
                    <div class="tc-avatar-frame-user">${meU.avatar ? `<img class="tc-avatar-img-user" src="${esc(meU.avatar)}" alt="">` : ''}</div>
                    <div class="tc-avatar-badge-user">${esc(meU.name || '我')}</div>
                </div>
                <div class="tc-meta-area-user">
                    <div class="tc-meta-title-user">${esc(meU.name || '我')}</div>
                    <div class="tc-meta-subtitle-user"></div>
                    <div class="tc-meta-stats-user"></div>
                    <div class="tc-meta-extra-user"></div>
                </div>
                <div class="tc-avatar-overlay-user"></div>
                <div class="tc-divider-user">· · ·</div>
            </div>`;
            return `<div class="tm-para tm-para-user" data-pid="${p.id}">
                ${legacyUserHead}${chip}<div class="tm-body tm-body-user"><p>${esc(p.text)}</p></div>${trs}
            </div>`;
        }
        const c = p.charId ? getChar(p.charId) : null;
        const name = c ? charName(c) : (p.charName || '旁白');
        const sub = c ? (c.persona || '').slice(0, 30) : '';
        const vers = p.versions || [];
        const vi = (p.vi !== undefined ? p.vi : vers.length - 1);
        const verNav = vers.length > 1 ? `<div class="tm-ver-nav">
            <button class="tm-ver-btn" data-ver="-1">‹</button>
            <span class="tm-ver-ind">${vi + 1}/${vers.length}</span>
            <button class="tm-ver-btn" data-ver="1">›</button>
        </div>` : '';
        const sc0 = curScene();
        const pi = sc0 ? (sc0.paras || []).indexOf(p) : -1;
        const wc = (p.text || '').length;
        const ts = tmParaTs(sc0, p);
        const dd = new Date(ts);
        const pz = n => String(n).padStart(2, '0');
        const dstr = `${dd.getFullYear()}/${pz(dd.getMonth() + 1)}/${pz(dd.getDate())}`;
        const tstr = `${pz(dd.getHours())}:${pz(dd.getMinutes())}`;
        // 「此时此刻」原版皮肤（.tc-header / .tc-meta-* 那套结构）的挂载点：默认隐藏，
        // 套用原版格式自定义 CSS 时由 #tmoment-screen.tm-legacy-head 切到这套结构显示
        const legacyHead = `<div class="tc-header tm-legacy-head"><div class="tc-header-deco-top"></div>
            <div class="tc-header-main">
                <div class="tc-avatar-area">
                    <div class="tc-avatar-frame">${avatarHtml(c, 'tc-avatar-img')}</div>
                    <div class="tc-avatar-badge">${esc(name)}</div>
                </div>
                <div class="tc-meta-area">
                    <div class="tc-meta-title">${esc(name)}</div>
                    ${sub ? `<div class="tc-meta-subtitle">${esc(sub)}</div>` : ''}
                    <div class="tc-meta-stats">
                        <span class="tc-stat" data-label="date">${dstr}</span>
                        <span class="tc-stat" data-label="time">${tstr}</span>
                        <span class="tc-stat" data-label="words">${wc}</span>
                        <span class="tc-stat" data-label="page">${pi >= 0 ? pi + 1 : 1}</span>
                        ${p.fav ? '<span class="tc-stat tc-tag-fav">★ 已收藏</span>' : ''}
                    </div>
                </div>
            </div>
            <div class="tc-divider">· · ·</div>
        </div>`;
        return `<div class="tm-para tm-para-char" data-pid="${p.id}">
            ${legacyHead}
            <div class="tc-head">
                <div class="tc-av-col">
                    <div class="tc-av-box">${avatarHtml(c, 'tc-av-img')}</div>
                    <div class="tc-av-name">${esc(name)}</div>
                </div>
                <div class="tc-right">
                    <div class="tc-name">${esc(name)}</div>
                    <div class="tc-tags">
                        <span class="tc-tag">#${pi >= 0 ? pi + 1 : 1}</span>
                        <span class="tc-tag">${wc}</span>
                        <span class="tc-tag">${dstr}</span>
                        <span class="tc-tag">${tstr}</span>
                        ${p.fav ? '<span class="tc-tag tc-tag-fav">★ 已收藏</span>' : ''}
                    </div>
                </div>
            </div>
            ${verNav}
            <div class="tm-body tm-body-char">${bodyHtml(p.text, p)}</div>
            ${greetSwiperHtml(p)}
            ${cgHtml(p)}
            ${p.think ? `<div class="tm-thinking tm-thinking-wrapper">
                <button type="button" class="tm-thinking-toggle" aria-expanded="false"><span class="tm-thinking-icon"></span><span class="tm-thinking-label"></span><span class="tm-thinking-caret">▾</span></button>
                <div class="tm-thinking-body tm-thinking-content tm-thinking-panel" style="display:none">${esc(p.think)}</div>
            </div>` : ''}
        </div>`;
    }

    // 时间跳转标签（显示在跳转前最后一条消息下方，和糯叽叽一致，点 × 仅移除标签）
    function timeJumpHtml(p) {
        if (!p || !p.timeJumpAfter) return '';
        const j = p.timeJumpAfter;
        const vts = Number(j.vts);
        if (!Number.isFinite(vts)) return '';
        const label = j.label || tmClockLabel(vts);
        const prefix = j.dir === 'backward' ? '时间回到' : '时间跳转到';
        return `<div class="tm-time-jump" data-jump-for="${esc(p.id)}" role="note">
            <span class="tm-time-jump-line"></span>
            <span class="tm-time-jump-pill">
                <span class="tm-time-jump-text">${esc(prefix)} ${esc(label)}</span>
                <button type="button" class="tm-time-jump-x" data-jump-remove="${esc(p.id)}" aria-label="移除时间标签" title="移除时间标签">✕</button>
            </span>
            <span class="tm-time-jump-line"></span>
        </div>`;
    }

    // 只有「整页只剩开场白一条」时，才在正文下方挂左右切换条
    function greetSwiperHtml(p) {
        const gs = greetSwipe;
        if (!gs || gs.pid !== p.id) return '';
        const multi = gs.total > 1;
        return `<div class="tm-greeting-swiper" data-gs="1">
            ${multi ? '<button type="button" class="tm-greeting-swiper-btn tm-greeting-swiper-prev" data-gs-step="-1" aria-label="上一个开场白">‹</button>' : ''}
            <span class="tm-greeting-swiper-label">开场白 ${gs.index + 1}/${gs.total}</span>
            ${multi ? '<button type="button" class="tm-greeting-swiper-btn tm-greeting-swiper-next" data-gs-step="1" aria-label="下一个开场白">›</button>' : ''}
            <button type="button" class="tm-greeting-skip-btn" data-gs-skip="1">不要开场白</button>
        </div>`;
    }

    function cgHtml(p) {
        if (!p || !p.cg || !p.cg.length) return '';
        const one = p.cg[0];
        if (p.cgBusy) return `<div class="tm-cg tm-cg-loading">CG 生成中…</div>`;
        if (one.err) return `<div class="tm-cg tm-cg-err">CG：${esc(one.err)}</div>`;
        if (!one.url) return '';
        return `<div class="tm-cg"><img loading="lazy" decoding="async" class="tm-cg-img" src="${esc(one.url)}" alt="${esc(one.prompt || '')}"></div>`;
    }

    function renderStory() {
        const box = document.getElementById('tm-story');
        if (!box) return;
        if (loadState !== 'ok') {
            const cp0 = document.querySelector('.tm-compose');
            if (cp0) cp0.style.display = 'none';
            renderLoadState(box); updateHistoryBar(); return;
        }
        const cp1 = document.querySelector('.tm-compose');
        if (cp1) cp1.style.display = '';
        ensureActive();
        if (curSceneId !== lastSceneForWindow) { storyWindow = STORY_STEP; lastSceneForWindow = curSceneId; }
        const sc = curScene();
        const s = SET();
        const pm = !!s.pageMode;
        let keepPosition = false;
        updateJumpNavVis();
        renderDirRow();
        updateHistoryBar();
        const loadingHtml = generating ? `<div class="tm-loading-container"><div class="tm-loading-apple-dots"><span class="tm-apple-dot"></span><span class="tm-apple-dot"></span><span class="tm-apple-dot"></span></div><span class="tm-loading-text">正在书写…</span></div>` : '';
        greetSwipe = greetSwipeInfo(sc);
        if (!sc || !(sc.paras || []).length) {
            const restoreHtml = sceneGreetRestorable(sc)
                ? `<div class="tm-greet-restore-wrap"><button class="tm-greeting-restore-btn" id="tm-greet-restore">使用开场白</button></div>` : '';
            box.innerHTML = sc
                ? `<div class="tm-panel-empty">分页已准备好\n发送一句话开始故事</div>` + restoreHtml + loadingHtml
                : `<div class="tm-panel-empty">还没有分页\n点下面新建一个开始</div>
                   <div class="tm-empty-new-wrap"><button class="tm-empty-new" id="tm-empty-new">＋ 新建分页</button></div>` + loadingHtml;
        } else {
            let list = sc.paras;
            let hidden = 0;
            if (pm) {
                if (pageIdx >= list.length) pageIdx = Math.max(0, list.length - 1);
                list = [list[pageIdx]];
            } else {
                hidden = Math.max(0, list.length - storyWindow);
                if (hidden > 0) list = list.slice(hidden);
            }
            const th = SET().theme || 'classic';
            const winter = th === 'winter-snow';
            const dividerText = pm ? '❄ 第 ' + (pageIdx + 1) + ' 页' : (winter ? '雪の特急列車 ❄ 乘车记录' : '');
            const prevH = box.scrollHeight, prevT = box.scrollTop;
            keepPosition = !pm && loadingEarlier;
            box.innerHTML = (winter ? ticketHtml(sc) : '') +
                (dividerText ? `<div class="tm-char-divider"><span class="tm-char-divider-text">${dividerText}</span></div>` : '') +
                (hidden > 0 ? `<div class="tm-load-more" id="tm-load-more">滚到底自动加载更早 ${hidden} 层</div>` : '') +
                list.map(p => paraHtml(p) + timeJumpHtml(p)).join('') +
                (pm ? `<div class="tm-page-bar" id="tm-page-bar"></div>` : '') + loadingHtml;
            if (keepPosition) {
                // 加载更早的楼层后，保持原来的阅读位置
                box.scrollTop = prevT + (box.scrollHeight - prevH);
                loadingEarlier = false;
            }
        }
        box.querySelectorAll('.tm-para').forEach(el => {
            el.addEventListener('click', e => {
                if (e.target.closest('.tm-ver-btn')) return;
                if (e.target.closest('.tm-greeting-swiper')) return;
                if (e.target.closest('.tm-pc-chip, .tm-pc-like')) return;
                if (e.target.closest('.tm-translation-section')) return;
                if (e.target.closest('.tm-thinking')) return;
                e.stopPropagation();
                openParaMenu(el.dataset.pid, e.clientX, e.clientY);
            });
        });
        box.querySelectorAll('.tm-time-jump-x').forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                tmRemoveTimeMark(btn.dataset.jumpRemove);
            });
        });
        // nuojiji 思维链折叠：整块 tm-thinking 可点，切 aria-expanded 控制显示
        box.querySelectorAll('.tm-thinking').forEach(w => {
            w.addEventListener('click', e => {
                e.stopPropagation();
                const tg = w.querySelector('.tm-thinking-toggle');
                const bd = w.querySelector('.tm-thinking-body');
                if (!tg || !bd) return;
                const open = tg.getAttribute('aria-expanded') === 'true';
                tg.setAttribute('aria-expanded', open ? 'false' : 'true');
                tg.classList.toggle('open', !open);
                tg.classList.toggle('active', !open); w.classList.toggle('is-open', !open);
                bd.style.display = open ? 'none' : 'block';
            });
        });
        box.querySelectorAll('.tm-translation-toggle').forEach(tg => {
            tg.addEventListener('click', e => {
                e.stopPropagation();
                const sec = tg.parentElement;
                const body = sec.querySelector('.tm-translation-body');
                const arrow = tg.querySelector('.tm-translation-arrow');
                const open = body.style.display !== 'none';
                body.style.display = open ? 'none' : 'block';
                arrow.classList.toggle('collapsed', open);
            });
        });
        box.querySelectorAll('.tm-pc-chip').forEach(ch => {
            ch.addEventListener('click', e => {
                e.stopPropagation();
                const w = ch.closest('.tm-pc-wrap');
                w.classList.toggle('open');
            });
        });
        box.querySelectorAll('.tm-pc-like').forEach(b => {
            b.addEventListener('click', e => {
                e.stopPropagation();
                const f = findPara(b.dataset.pid); if (!f) return;
                let hit = null;
                Object.values(f.p.pc || {}).forEach(arr => { const x = arr.find(y => y.id === b.dataset.cid); if (x) hit = x; });
                if (!hit) return;
                const c = cfg();
                hit.liked = !hit.liked;
                saveCfg(c);
                b.classList.toggle('on', hit.liked);
                b.textContent = (hit.liked ? '♥' : '♡') + ' ' + ((hit.likes || 0) + (hit.liked ? 1 : 0));
            });
        });
        box.querySelectorAll('.tm-ver-btn[data-ver]').forEach(b => {
            b.addEventListener('click', e => {
                e.stopPropagation();
                const pid = b.closest('.tm-para').dataset.pid;
                cycleVersion(pid, parseInt(b.dataset.ver));
            });
        });
        const bar = box.querySelector('#tm-page-bar');
        if (bar) bar.addEventListener('click', e => {
            const b = e.target.closest('.tm-page-btn'); if (!b) return;
            gotoPage(pageIdx + parseInt(b.dataset.pg));
        });
        const emptyNew = box.querySelector('#tm-empty-new');
        if (emptyNew) emptyNew.addEventListener('click', () => openCreateModal('normal'));
        const gsw = box.querySelector('.tm-greeting-swiper');
        if (gsw) {
            gsw.querySelectorAll('[data-gs-step]').forEach(b => {
                b.addEventListener('click', e => { e.stopPropagation(); swipeGreeting(parseInt(b.dataset.gsStep, 10)); });
            });
            const sk = gsw.querySelector('[data-gs-skip]');
            if (sk) sk.addEventListener('click', e => { e.stopPropagation(); skipGreeting(); });
        }
        const gsr = box.querySelector('#tm-greet-restore');
        if (gsr) gsr.addEventListener('click', () => restoreGreeting());
        renderTop();
        if (pm) { renderPageBar(); bindPageSwipe(); }
        else if (!keepPosition) scrollBottom(false);
        applyAppearance();
        renderSugg();
    }

    // 加载更早楼层 / 显示全部
    function loadEarlier() {
        const sc = curScene();
        const box = document.getElementById('tm-story');
        if (!sc || !box) return;
        if ((sc.paras || []).length - storyWindow <= 0) return;
        loadingEarlier = true;
        storyWindow += STORY_STEP;
        renderStory();
    }
    function revealAllStory() {
        const sc = curScene();
        const box = document.getElementById('tm-story');
        if (!sc || !box) return;
        loadingEarlier = false;
        storyWindow = Number.MAX_SAFE_INTEGER;
        renderStory();
        requestAnimationFrame(() => requestAnimationFrame(() => { box.scrollTop = 0; }));
    }
    function storyHiddenCount() {
        const sc = curScene();
        if (!sc || SET().pageMode) return 0;
        return Math.max(0, (sc.paras || []).length - storyWindow);
    }

    // ---------- 「当前在较早的分页」提示条 ----------
    function updateHistoryBar() {
        const bar = document.getElementById('tm-history-bar');
        if (!bar) return;
        const list = allScenes();
        const idx = list.findIndex(s => s.id === curSceneId);
        if (idx <= 0 || loadState !== 'ok') { bar.style.display = 'none'; bar.innerHTML = ''; return; }
        const sc = list[idx];
        bar.innerHTML = `<span class="tm-history-bar-text">当前在较早的分页（可直接继续聊）${sc.name ? ' — ' + esc(sc.name) : ''}</span>
            <button class="tm-history-bar-btn" id="tm-history-goback">回到最新</button>`;
        bar.style.display = 'flex';
        bar.querySelector('#tm-history-goback').onclick = () => {
            curSceneId = list[0].id;
            storyWindow = STORY_STEP;
            renderStory();
            scrollBottom(true);
        };
    }

    // ---------- 载入态：加载中 / 加载超时 / 读取失败 ----------
    function renderLoadState(box) {
        box.innerHTML = '';
        if (loadState === 'loading') {
            box.innerHTML = `<div class="tm-loadstate">
                <div class="tm-loadstate-spin"></div>
                <div class="tm-loadstate-text">加载中...</div></div>`;
            return;
        }
        const failed = loadState === 'failed';
        box.innerHTML = `<div class="tm-loadstate">
            <div class="tm-loadstate-title">${failed ? '线下记录读取失败' : '加载超时，可能遇到问题'}</div>
            <div class="tm-loadstate-desc">${failed
                ? '记录没有被删除，只是这次没读到。点「重试」再读一次，或返回主画面再进入。'
                : '可尝试重试，或返回主画面再进入一次'}</div>
            <div class="tm-loadstate-acts">
                <button class="tm-loadstate-btn" id="tm-load-retry">重试</button>
                <button class="tm-loadstate-btn primary" id="tm-load-back">返回主画面</button>
            </div></div>`;
        const rt = box.querySelector('#tm-load-retry');
        if (rt) rt.onclick = () => startLoadWatch();
        const bk = box.querySelector('#tm-load-back');
        if (bk) bk.onclick = () => close();
    }

    function dataCheck() {
        try {
            if (typeof db === 'undefined' || !db || typeof db !== 'object') return 'wait';
            if (!Array.isArray(db.characters)) return 'wait';
            if (db.tmoment != null) {
                if (typeof db.tmoment !== 'object' || Array.isArray(db.tmoment)) return 'fail';
                if (db.tmoment.scenes != null && !Array.isArray(db.tmoment.scenes)) return 'fail';
            }
            return 'ok';
        } catch (e) { return 'fail'; }
    }

    function startLoadWatch() {
        loadState = 'loading';
        clearTimeout(loadTimer);
        renderStory();
        const settle = () => {
            const r = dataCheck();
            if (r === 'ok') { loadState = 'ok'; renderStory(); return true; }
            if (r === 'fail') { loadState = 'failed'; renderStory(); return true; }
            return false;
        };
        if (settle()) return;
        // 数据还没就绪：等一会儿，超时就出「加载超时」
        let ticks = 0;
        loadTimer = setInterval(() => {
            if (settle()) { clearInterval(loadTimer); return; }
            if (++ticks >= 20) { clearInterval(loadTimer); loadState = 'stuck'; renderStory(); }
        }, 300);
    }

    function scrollBottom(smooth = true) {
        const box = document.getElementById('tm-story');
        if (box) requestAnimationFrame(() => box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));
    }

    // ---------- 段落菜单 ----------
    let menuEl = null;
    function openParaMenu(pid, x, y) {
        closeParaPop();
        const m = document.createElement('div');
        m.className = 'tm-context-menu';
        m.style.left = Math.max(8, Math.min(x - 70, window.innerWidth - 210)) + 'px';
        m.style.top = Math.min(y + 10, Math.max(80, window.innerHeight - 310)) + 'px';
        m.innerHTML = `<button class="tm-ctx-fav" data-a="fav">收藏</button>
            <button data-a="hl">划线收藏</button>
            <button data-a="cal">收藏到日历影集</button>
            <button data-a="tts">朗读</button>
            <button data-a="ttsdl">保存语音</button>
            <button data-a="copy">复制</button>
            <button data-a="regen">重写</button>
            <button class="tm-ctx-delete" data-a="del">删除</button>`;
        document.body.appendChild(m);
        menuEl = m;
        m.addEventListener('click', e => {
            const a = e.target.dataset.a; if (!a) return;
            closeParaPop();
            const c = cfg(); const sc = curScene(); if (!sc) return;
            const i = sc.paras.findIndex(p => p.id === pid); if (i < 0) return;
            if (a === 'fav') { sc.paras[i].fav = !sc.paras[i].fav; saveCfg(c); renderStory(); }
            else if (a === 'hl') { closeParaPop(); openHighlightModal(pid); }
            else if (a === 'cal') {
                const p2 = sc.paras[i];
                const who = p2.charId ? p2.charId : (charsOf(sc)[0] || {}).id;
                tmCalWrite(who, p2.ts || Date.now(), '📷', '影集：' + (p2.text || '').slice(0, 24));
                toast('已收藏到日曆影集');
            }
            else if (a === 'tts') { playParaTts(pid); }
            else if (a === 'ttsdl') { saveParaVoice(pid); }
            else if (a === 'copy') { navigator.clipboard && navigator.clipboard.writeText(sc.paras[i].text); }
            else if (a === 'regen') { regenerateAt(i); }
            else if (a === 'del') { sc.paras.splice(i, 1); saveCfg(c); renderStory(); }
        });
        setTimeout(() => document.addEventListener('click', closeParaPop, { once: true }), 50);
    }
    function closeParaPop() { if (menuEl) { menuEl.remove(); menuEl = null; } }

    function openDirAddModal() {
        const m = sfModal(`<div class="tm-modal-title">自定义方向</div>
            <input class="tm-field-input" id="tm-dir-name" placeholder="方向名称" maxlength="8">
            <textarea class="tm-textarea" id="tm-dir-desc" rows="3" placeholder="描述这个方向的回復要求"></textarea>
            <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn primary" data-a="ok">保存</button></div>`);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                const label = m.querySelector('#tm-dir-name').value.trim();
                const desc = m.querySelector('#tm-dir-desc').value.trim();
                if (label && desc) {
                    const dirs = SET().dirs || [];
                    dirs.push({ id: 'cd' + Date.now().toString(36), label, desc });
                    setS('dirs', dirs);
                    setS('dir', dirs[dirs.length - 1].id);
                    renderDirRow();
                }
                m.remove();
            }
        });
    }

    // ---------- 快捷跳转键 / 翻页模式 ----------
    function jumpNav(j) {
        const box = document.getElementById('tm-story'); if (!box) return;
        if (SET().pageMode) {
            const total = pageCount();
            if (j === 'top') gotoPage(0);
            else if (j === 'bottom') gotoPage(total - 1);
            else if (j === 'prev') gotoPage(pageIdx - 1);
            else if (j === 'next') gotoPage(pageIdx + 1);
            return;
        }
        const paras = [...box.querySelectorAll('.tm-para')];
        if (!paras.length) return;
        if (j === 'top') {
            if (storyHiddenCount() > 0) revealAllStory();
            else box.scrollTo({ top: 0, behavior: 'smooth' });
        }
        else if (j === 'bottom') box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
        else {
            const top = box.scrollTop;
            if (j === 'prev') {
                const prev = paras.filter(el => el.offsetTop < top - 10).pop();
                if (prev) box.scrollTo({ top: prev.offsetTop - 8, behavior: 'smooth' });
                else if (storyHiddenCount() > 0) loadEarlier();
            } else if (j === 'next') {
                const next = paras.find(el => el.offsetTop > top + 10);
                if (next) box.scrollTo({ top: next.offsetTop - 8, behavior: 'smooth' });
            }
        }
    }
    let pageIdx = 0;
    function pageParas() {
        const sc = curScene();
        return sc ? (sc.paras || []) : [];
    }
    function pageCount() { return Math.max(1, pageParas().length); }
    function gotoPage(i) {
        const total = pageCount();
        pageIdx = Math.max(0, Math.min(total - 1, i));
        renderStory();
    }
    function renderPageBar() {
        const bar = document.getElementById('tm-page-bar');
        if (!bar) return;
        bar.innerHTML = `<button class="tm-page-btn" data-pg="-1">‹</button>
            <span class="tm-page-indicator">${pageIdx + 1} / ${pageCount()}</span>
            <button class="tm-page-btn" data-pg="1">›</button>`;
    }
    function bindPageSwipe() {
        const box = document.getElementById('tm-story');
        if (!box || !SET().pageMode) return;
        let sx = 0, sy = 0;
        box.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
        box.addEventListener('touchend', e => {
            const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) gotoPage(pageIdx + (dx < 0 ? 1 : -1));
        }, { passive: true });
    }

    // ---------- 划线收藏（句子级） ----------
    function splitSentences(text) {
        return String(text || '').split(/(?<=[。！？…；!?;」』”])/).map(s => s.trim()).filter(Boolean);
    }
    function openHighlightModal(pid) {
        const sc = curScene(); if (!sc) return;
        const i = sc.paras.findIndex(p => p.id === pid); if (i < 0) return;
        const p = sc.paras[i];
        const sents = splitSentences(p.text);
        const sel = new Set((p.hls || []));
        const mergedDefault = new Set(p.hls || []);
        sents.forEach(s => { if (mergedDefault.has(s)) sel.add(s); });
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">划线收藏</div>
            <div class="tm-hl-wrap" id="tm-hl-wrap">
                ${sents.map((s, k) => `<span class="tm-hl-sent${sel.has(s) ? ' on' : ''}" data-k="${k}">${esc(s)}</span>`).join('')}
            </div>
            <div style="font-size:11px;color:#999;text-align:center;margin-top:4px">点击想收藏的句子，相邻的句子会并成一条</div>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="c">取消</button>
                ${p.hls && p.hls.length ? '<button class="tm-btn danger" data-a="del">取消收藏</button>' : ''}
                <button class="tm-btn primary" data-a="ok">保存</button>
            </div></div>`;
        document.body.appendChild(m);
        m.querySelector('#tm-hl-wrap').addEventListener('click', e => {
            const sp = e.target.closest('.tm-hl-sent'); if (!sp) return;
            const s = sents[+sp.dataset.k];
            if (sel.has(s)) { sel.delete(s); sp.classList.remove('on'); }
            else { sel.add(s); sp.classList.add('on'); }
        });
        // 相邻合并
        const mergeSel = () => {
            const groups = []; let cur = [];
            sents.forEach(s => {
                if (sel.has(s)) cur.push(s);
                else if (cur.length) { groups.push(cur.join('')); cur = []; }
            });
            if (cur.length) groups.push(cur.join(''));
            return groups;
        };
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="del"]')) {
                const c = cfg(); delete sc.paras[i].hls; saveCfg(c); renderStory(); m.remove(); toast('已取消收藏');
                return;
            }
            if (e.target.closest('[data-a="ok"]')) {
                const c = cfg();
                sc.paras[i].hls = mergeSel();
                sc.paras[i].fav = !!(sc.paras[i].hls.length);
                saveCfg(c); renderStory(); m.remove(); toast('已保存划线');
            }
        });
    }
    function locateHighlight(sid, pid) {
        curSceneId = sid;
        closeDrawer();
        renderStory();
        setTimeout(() => {
            const el = document.querySelector(`.tm-para[data-pid="${pid}"]`);
            if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('tm-hl-flash'); setTimeout(() => el.classList.remove('tm-hl-flash'), 1600); }
        }, 250);
    }

    // ---------- 重 Roll 版本切换 ----------
    function cycleVersion(pid, d) {
        const c = cfg(); const sc = curScene(); if (!sc) return;
        const p = sc.paras.find(x => x.id === pid); if (!p || !p.versions || p.versions.length < 2) return;
        const n = p.versions.length;
        p.vi = ((p.vi !== undefined ? p.vi : n - 1) + d + n) % n;
        p.text = p.versions[p.vi].text;
        p.pc = undefined; // 段评只属于对应版本，切版即清
        saveCfg(c); renderStory();
    }

    // ---------- 主题 / 自定义 CSS ----------
    const TM_THEMES = [['classic', '经典'], ['winter-snow', '雪国列车']];
    // 内置主题也写成一包 CSS，这样它在「自定义 CSS」那栏里和自存预设一样可看、可改、可导出
    const TM_BUILTIN_CSS = {
        'classic': `/* 经典 */
#tmoment-screen .tm-load-more { background: rgba(255,255,255,.72); color: #8a8494; }`,
        'winter-snow': `/* 雪国列车 */
#tmoment-screen .tm-load-more { background: rgba(255,255,255,.7); color: #6b7a8a; }
#tmoment-screen .tm-history-bar { background: rgba(232,242,250,.95); color: #4a6b85; border-top-color: rgba(0,0,0,.05); }
#tmoment-screen .tm-history-bar-btn { border-color: #4a6b85; color: #4a6b85; }
#tmoment-screen .tm-history-bar-btn:hover { background: #4a6b85; color: #fff; }`
    };
    function tmHiddenThemes() {
        const arr = SET().tmHiddenThemes;
        if (Array.isArray(arr)) return arr.slice();
        if (typeof arr === 'string' && arr.trim()) return arr.split(',').map(s => s.trim()).filter(Boolean);
        if (arr && typeof arr === 'object') return Object.values(arr).filter(Boolean);
        return [];
    }
    function tmVisibleThemes() {
        const hidden = tmHiddenThemes();
        return TM_THEMES.filter(([id]) => !hidden.includes(id));
    }
    function applyTheme() {
        const r = screenEl(); if (!r) return;
        TM_THEMES.forEach(([id]) => r.classList.remove('theme-' + id));
        const th = SET().theme;
        const ok = TM_THEMES.some(([id]) => id === th) ? th : 'classic';
        if (SET().theme !== ok) { SET().theme = ok; try { saveCfg(); } catch (e) { } }
        r.classList.add('theme-' + ok);
        // 「经典」主题直接用内置黑底（#tmoment-screen.dark.theme-classic 那套暗色规则）
        r.classList.toggle('dark', ok === 'classic');
        r.classList.toggle('tm-no-anim', !!SET().noAnim);
        applyCustomCss();
        applyAppearance();
        updateJumpNavVis();
    }

    // 画面美化页的展开状态（自定义 CSS 折叠 / 预设面板），重绘后保持
    const tmCssUI = { fold: false };
    // 设置 → 界面 → 特效：折叠状态（重绘后保持）与选项
    const tmFxUI = { open: false };
    const TM_FX_OPTS = [
        ['rain', '细雨'],
        ['drops', '水珠'],
        ['snow', '飘雪'],
        ['stars', '星星'],
        ['off', '关闭']
    ];
    function tmFxModeOf(v) {
        const m = String(v || 'off').trim().toLowerCase();
        return ['rain', 'drops', 'snow', 'stars'].includes(m) ? m : 'off';
    }
    function tmFxLabelOf(v) {
        const m = tmFxModeOf(v);
        return (TM_FX_OPTS.find(x => x[0] === m) || ['off', '关闭'])[1];
    }
    // ---------- 线下专属字体 + 背景壁纸（照原版 tm-appearance） ----------
    // 字体只作用于这一屏：选「默认」就跟随美化主题
    const TM_FONTS = [
        ['default', '默认', ''],
        ['song', '宋体', '"Songti SC","STSong","SimSun",serif'],
        ['kai', '楷体', '"STKaiti","KaiTi","Kaiti SC",serif'],
        ['hei', '黑体', '"PingFang SC","Heiti SC","Microsoft YaHei",sans-serif'],
        ['yuan', '圆体', '"STYuanti","Yuanti SC","YouYuan",sans-serif']
    ];
    // 美化 App 字体库里导入的字体：id 存成 "lib:<预设名>"，跟内置档共用 tmFontId
    function tmFontLibList() {
        const arr = (window.db && Array.isArray(db.fontPresets)) ? db.fontPresets : [];
        return arr.filter(p => p && p.name);
    }
    function tmFontStack(id) {
        const fid = id || 'default';
        if (fid.indexOf('lib:') === 0) {
            const nm = fid.slice(4);
            if (typeof getPresetFontFamily === 'function') {
                const fam = getPresetFontFamily(nm) || '';
                if (fam) return fam;
            }
            return `"${nm}", serif`;
        }
        const f = TM_FONTS.find(x => x[0] === fid) || TM_FONTS[0];
        return f[2];
    }
    function tmFontLabel(id) {
        const fid = id || 'default';
        if (fid.indexOf('lib:') === 0) return fid.slice(4);
        const f = TM_FONTS.find(x => x[0] === fid) || TM_FONTS[0];
        return f[1];
    }
    function clampNum(v, lo, hi, dft) {
        const n = Number(v);
        if (!Number.isFinite(n)) return dft;
        return Math.max(lo, Math.min(hi, n));
    }
    function tmWallpaperFor(sc) {
        const s = SET();
        const cid = sc && (sc.charIds || [])[0];
        const per = cid && s.tmWallpapers ? s.tmWallpapers[cid] : '';
        if (per) return { url: per, scope: 'char' };
        if (s.tmWallpaperGlobal) return { url: s.tmWallpaperGlobal, scope: 'global' };
        return { url: '', scope: 'none' };
    }
    function applyAppearance() {
        const root = screenEl(); if (!root) return;
        const s = SET();
        // 0) 氛围特效（细雨 / 水珠 / 飘雪 / 星星 / 关闭）
        try { if (window.MieTmomentFx) window.MieTmomentFx.apply(tmFxModeOf(s.tmFx)); } catch (e) { }

        // 1) 字体（内置档 / 美化 App 字体库里的导入字体）
        let fs = document.getElementById('tm-own-font-style');
        if (!fs) { fs = document.createElement('style'); fs.id = 'tm-own-font-style'; document.head.appendChild(fs); }
        const stack = tmFontStack(s.tmFontId);
        fs.textContent = stack
            ? `#tmoment-screen, #tmoment-screen *:not(.tm-console-shell):not(.tm-console-shell *){font-family:${stack} !important;}`
            : '';

        // 2) 壁纸
        const img = root.querySelector('.tm-bg-image');
        const ov = root.querySelector('.tm-bg-overlay');
        if (!img) return;
        const sc = curScene();
        const wp = tmWallpaperFor(sc);
        const c = sc ? getChar((sc.charIds || [])[0]) : null;
        const fallback = (c && (c.avatar || c.avatarUrl)) || '';
        const url = wp.url || fallback;
        img.style.backgroundImage = url ? `url("${url}")` : '';
        if (wp.url) {
            // 自定义壁纸：模糊 / 遮罩都按滑杆来（原版用 !important 覆盖主题滤镜）
            const blur = clampNum(s.tmWallpaperBlur, 0, 30, 0);
            const veil = clampNum(s.tmWallpaperVeil, 0, 1, 0.35);
            img.style.setProperty('filter', blur > 0 ? `blur(${blur}px)` : 'none', 'important');
            img.style.setProperty('-webkit-filter', blur > 0 ? `blur(${blur}px)` : 'none', 'important');
            if (ov) ov.style.setProperty('opacity', String(veil), 'important');
            root.setAttribute('data-tm-wp', wp.scope);
        } else {
            img.style.removeProperty('filter');
            img.style.removeProperty('-webkit-filter');
            if (ov) ov.style.removeProperty('opacity');
            root.removeAttribute('data-tm-wp');
        }
    }
    // 选图 → 压到 1440 宽、JPEG 0.82，避免把 db 撑爆
    function pickWallpaperImage(cb) {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = () => {
            const file = inp.files && inp.files[0];
            inp.remove();
            if (!file) return;
            const fr = new FileReader();
            fr.onload = () => {
                const im = new Image();
                im.onload = () => {
                    const maxW = 1440;
                    const scale = Math.min(1, maxW / (im.width || maxW));
                    const w = Math.max(1, Math.round((im.width || maxW) * scale));
                    const h = Math.max(1, Math.round((im.height || maxW) * scale));
                    const cv = document.createElement('canvas');
                    cv.width = w; cv.height = h;
                    const ctx = cv.getContext('2d');
                    ctx.drawImage(im, 0, 0, w, h);
                    let out = '';
                    try { out = cv.toDataURL('image/jpeg', 0.82); } catch (e) { out = String(fr.result || ''); }
                    if (out) cb(out);
                };
                im.onerror = () => { cb(String(fr.result || '')); };
                im.src = String(fr.result || '');
            };
            fr.readAsDataURL(file);
        };
        inp.click();
    }
    // ---------- 自定义 CSS 兼容处理 ----------
    // 原版「此时此刻」的主题 CSS 写的是 #this-moment-screen；本页根节点是 #tmoment-screen，套用时把选择器对上
    function normalizeTmCss(code) {
        return String(code || '').replace(/#this-moment-screen\b/gi, '#tmoment-screen');
    }
    // 原版格式的主题 CSS 会用到 .tc-header / .tc-meta-* / .tc-stat / .tc-divider / .tc-avatar-* 这套头部结构
    function cssUsesLegacySkin(code) {
        return /\.tc-(?:header|avatar|meta|stat|divider)(?![a-z0-9-])/i.test(String(code || ''));
    }
    // 预设名 = 文件名（去掉扩展名）
    function cssPresetNameOfFile(fileName) {
        const base = String(fileName || '').split(/[\\/]/).pop() || '';
        const dot = base.lastIndexOf('.');
        const n = (dot > 0 ? base.slice(0, dot) : base).trim();
        return n || ('未命名预设 ' + ((SET().cssPresets || []).length + 1));
    }
    function applyCustomCss() {
        let st = document.getElementById('tm-custom-css');
        if (!st) { st = document.createElement('style'); st.id = 'tm-custom-css'; document.head.appendChild(st); }
        const raw = (SET().cssOn !== false) ? (SET().cssCode || '') : '';
        const code = normalizeTmCss(raw).replace(/<\/style/gi, '');
        st.textContent = code;
        const rootEl = screenEl();
        if (rootEl) {
            const on = !!code.trim();
            // 主题下拉选「经典 / 雪国列车」时也是写一段内置 CSS，这不是自定义皮肤，仍按主题本身配色
            const builtinCss = on && code.trim() === normalizeTmCss(TM_BUILTIN_CSS[SET().theme] || '').trim();
            rootEl.classList.toggle('tm-custom-on', on);
            rootEl.classList.toggle('tm-legacy-head', on && cssUsesLegacySkin(raw));
            // 经典主题默认黑底；套了自定义 CSS 皮肤时交还给皮肤自己的配色
            if (rootEl.classList.contains('theme-classic')) rootEl.classList.toggle('dark', !on || builtinCss);
        }
        if (!code) return;
        clearTimeout(applyCustomCss._t);
        applyCustomCss._t = setTimeout(() => {
            const r = screenEl();
            if (!r) return;
            const rect = r.getBoundingClientRect();
            const hidden = parseFloat(getComputedStyle(r).opacity) < 0.02 || rect.height < 120;
            const bodyHidden = document.body.style.display === 'none';
            if ((hidden && r.classList.contains('active')) || bodyHidden) {
                st.textContent = '';
                setS('cssOn', false);
                if (typeof toast === 'function') toast('這段 CSS 會讓頁面無法顯示，已自動撤銷');
            }
        }, 140);
    }
    function importCssFile(file, done) {
        const fr = new FileReader();
        fr.onload = () => {
            const txt = String(fr.result || '');
            setS('cssCode', txt); setS('cssOn', true); applyCustomCss();
            if (typeof done === 'function') done(txt);
            if (typeof toast === 'function') toast('已导入 ' + file.name);
        };
        fr.onerror = () => { if (typeof toast === 'function') toast('读取失败，换个文件试试'); };
        fr.readAsText(file);
    }

    // ---------- CSS 工作台：导入（css/txt/docx）、复制、预览 ----------
    function fallbackCopy(text, done) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            if (done) done();
        } catch (e) { if (typeof toast === 'function') toast('复制失败，手动选中吧'); }
    }

    // .docx 就是个 zip：翻中央目录，把 word/document.xml 解出来，再扒段落文本
    function docxToText(buf) {
        try {
            const u8 = new Uint8Array(buf);
            const dv = new DataView(buf);
            let eocd = -1;
            const floor = Math.max(0, u8.length - 66000);
            for (let i = u8.length - 22; i >= floor; i--) {
                if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
            }
            if (eocd < 0) return '';
            const count = dv.getUint16(eocd + 10, true);
            let off = dv.getUint32(eocd + 16, true);
            let xml = '';
            for (let k = 0; k < count; k++) {
                if (off + 46 > u8.length || dv.getUint32(off, true) !== 0x02014b50) break;
                const method = dv.getUint16(off + 10, true);
                const compSize = dv.getUint32(off + 20, true);
                const nameLen = dv.getUint16(off + 28, true);
                const extraLen = dv.getUint16(off + 30, true);
                const cmtLen = dv.getUint16(off + 32, true);
                const localOff = dv.getUint32(off + 42, true);
                const name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nameLen));
                if (name === 'word/document.xml') {
                    const lNameLen = dv.getUint16(localOff + 26, true);
                    const lExtraLen = dv.getUint16(localOff + 28, true);
                    const start = localOff + 30 + lNameLen + lExtraLen;
                    const raw = u8.subarray(start, start + compSize);
                    const out = method === 0 ? raw : window.pako.inflateRaw(raw);
                    xml = new TextDecoder().decode(out);
                    break;
                }
                off += 46 + nameLen + extraLen + cmtLen;
            }
            if (!xml) return '';
            return xml
                .replace(/<w:tab\/>/g, '  ')
                .replace(/<w:br\/>/g, '\n')
                .replace(/<\/w:p>/g, '\n')
                .replace(/<[^>]+>/g, '')
                .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
                .replace(/&amp;/g, '&')
                .replace(/\n{3,}/g, '\n\n')
                .trim();
        } catch (e) { return ''; }
    }

    // 读取待导入的 CSS / TXT / DOCX：原样保留文本（注释里的不可见字符也不动）
    function readCssTextForImport(file) {
        return new Promise(resolve => {
            if (!file) { resolve({ code: null, reason: '未选择文件' }); return; }
            if (file.size > 5 * 1024 * 1024) { resolve({ code: null, reason: '文件过大（上限 5MB）' }); return; }
            const isDocx = /\.docx$/i.test(file.name || '');
            const fr = new FileReader();
            fr.onerror = () => resolve({ code: null, reason: '读取失败' });
            fr.onload = () => {
                if (isDocx) {
                    const txt = docxToText(fr.result);
                    resolve(txt ? { code: txt } : { code: null, reason: '无法解析 .docx 文件' });
                    return;
                }
                const buf = fr.result;
                let txt = '';
                try { txt = new TextDecoder('utf-8').decode(buf); } catch (e) { txt = String(buf || ''); }
                // UTF-8 解出乱码时再试 GB18030（有些 Windows 上存的 CSS 是 GBK）
                if (txt.indexOf('\uFFFD') >= 0) {
                    try {
                        const gb = new TextDecoder('gb18030').decode(buf);
                        if (gb.indexOf('\uFFFD') < 0) txt = gb;
                    } catch (e) { /* 忽略，保留 UTF-8 结果 */ }
                }
                if (txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
                resolve({ code: txt });
            };
            fr.readAsArrayBuffer(file);
        });
    }

    // 批量导入 CSS：可一次选多个文件，每个文件存成一个预设（预设名 = 文件名去掉扩展名）
    // 同名预设直接覆盖更新；全部导入完后自动启用最后一个
    function importCssFiles(fileList, done) {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        Promise.all(files.map(file => readCssTextForImport(file).then(r => Object.assign({
            file, name: cssPresetNameOfFile(file && file.name)
        }, r)))).then(results => {
            const ps = SET().cssPresets || [];
            const okNames = [], fails = [];
            let last = null;
            results.forEach(r => {
                const fname = (r.file && r.file.name) || '文件';
                if (r.code == null) { fails.push(fname + '：' + (r.reason || '读取失败')); return; }
                if (!r.code.trim()) { fails.push(fname + '：内容为空'); return; }
                const preset = { name: r.name, code: r.code };
                const k = ps.findIndex(p => p && p.name === r.name);
                if (k >= 0) ps[k] = preset; else ps.push(preset);
                okNames.push(r.name);
                last = preset;
            });
            if (last) {
                setS('cssPresets', ps);
                setS('cssCode', last.code);
                setS('cssOn', true);
                applyCustomCss();
            }
            if (typeof done === 'function') done({ ok: okNames, fail: fails, last });
            if (typeof toast === 'function') {
                if (okNames.length && !fails.length) {
                    toast(okNames.length > 1
                        ? ('已导入 ' + okNames.length + ' 个预设，已启用：' + last.name)
                        : ('已导入预设：' + okNames[0]));
                } else if (okNames.length) {
                    toast('已导入 ' + okNames.length + ' 个，' + fails.length + ' 个失败');
                } else {
                    toast('导入失败：' + (fails[0] || '文件无法读取'));
                }
            }
        });
    }

    function readCssFileAny(file, cb) {
        readCssTextForImport(file).then(r => {
            if (r.code == null) { if (typeof toast === 'function') toast(r.reason || '读取失败，换个文件试试'); return; }
            cb(r.code);
        });
    }

    // 预览：iframe 里装一套迷你「此时此刻」，套的正是上面草稿里的 CSS
    function buildCssPreviewDoc(draft) {
        const th = SET().theme || 'classic';
        const legacy = cssUsesLegacySkin(draft);
        const code = normalizeTmCss(draft).replace(/<\/style/gi, '<\\/style');
        const charHead = legacy
            ? `<div class="tc-header tm-legacy-head">
        <div class="tc-header-main">
          <div class="tc-avatar-area"><div class="tc-avatar-frame"><span class="tc-avatar-img tm-avatar-clip"></span></div><div class="tc-avatar-badge">角色</div></div>
          <div class="tc-meta-area"><div class="tc-meta-title">角色</div><div class="tc-meta-subtitle">你的角色</div>
            <div class="tc-meta-stats"><span class="tc-stat" data-label="date">2026/12/15</span><span class="tc-stat" data-label="time">20:30</span><span class="tc-stat" data-label="words">27</span><span class="tc-stat" data-label="page">1</span></div>
          </div>
        </div>
        <div class="tc-divider">· · ·</div>
      </div>`
            : `<div class="tc-head"><div class="tc-av-col"><div class="tc-av-box"><span class="tc-av-img"></span></div><div class="tc-av-name">角色</div></div>
        <div class="tc-right"><div class="tc-name">角色</div><div class="tc-tags"><span class="tc-tag">#1</span><span class="tc-tag">27</span><span class="tc-tag">2026/12/15</span></div></div></div>`;
        return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="css/modules/tmoment.css">
<link rel="stylesheet" href="css/modules/tmoment_nuo.css">
<link rel="stylesheet" href="css/modules/tmoment_extra.css">
<style>html,body{margin:0;padding:0;height:100%;}#tmoment-screen{display:flex;position:relative;height:auto;min-height:100vh;overflow:visible;}</style>
<style>${code}</style>
</head><body>
<div id="tmoment-screen" class="active theme-${th}${legacy ? ' tm-legacy-head' : ''}">
  <div class="tm-bg-container"><div class="tm-bg-image"></div><div class="tm-bg-overlay"></div></div>
  <header class="tm-header">
    <button class="tm-btn-icon">‹</button>
    <div class="tm-header-center">
      <button class="tm-top-drop-btn"><span class="tm-header-avatar-wrap"><span class="tm-header-avatar tm-avatar-clip tm-header-avatar-fallback"></span></span><span class="tm-header-name">角色</span></button>
      <span class="tm-top-vs">×</span>
      <button class="tm-top-drop-btn"><span class="tm-header-name">我</span></button>
    </div>
    <div class="tm-header-right"><button class="tm-btn-icon">☰</button></div>
  </header>
  <div class="tm-story">
    <div class="tm-para tm-para-char">
      ${charHead}
      <div class="tm-body tm-body-char"><div class="tm-quote-block"><p>「我看着窗外的风景，思绪飘向了远方。」</p></div><div class="tm-para-block"><p>你的<strong class="tm-strong tm-bold">加粗文字</strong>会像这样呈现。</p></div></div>
    </div>
    <div class="tm-para tm-para-user"><div class="tm-body tm-body-user"><div class="tm-para-block"><p>你的文字会像这样呈现。</p></div></div></div>
  </div>
  <div class="tm-compose"><div class="tm-compose-row"><textarea class="tm-input" placeholder="输入你的故事..."></textarea><button class="tm-send-btn">发送</button></div></div>
</div>
</body></html>`;
    }
    function updateJumpNavVis() {
        const nav = document.getElementById('tm-jump-nav');
        if (!nav) return;
        const on = !!SET().jumpNav;
        nav.style.display = on ? 'flex' : 'none';
        nav.classList.toggle('on', on);
        const pm = !!SET().pageMode;
        const labels = pm ? ['⇤ 首页', '← 上一页', '下一页 →', '末页 ⇥'] : ['⤒', '↑', '↓', '⤓'];
        nav.querySelectorAll('.tm-jump-btn').forEach((b, k) => { b.textContent = labels[k]; b.title = pm ? ['首页', '上一页', '下一页', '末页'][k] : ['到顶', '上一条', '下一条', '到底'][k]; });
    }

    // ---------- 方向选择条 ----------
    function renderDirRow() {
        const row = document.getElementById('tm-dir-row');
        if (!row) return;
        const gu = SET().genUser || 'off';
        if (gu === 'off' || gu === 'hint') { row.style.display = 'none'; return; }
        row.style.display = 'flex';
        const dirs = DIR_PRESETS();
        const cur = SET().dir || 'free';
        row.innerHTML = dirs.map(d => `<button class="tm-dir-chip${d.id === cur ? ' active' : ''}" data-dir="${d.id}"${d.custom ? ' data-custom="1"' : ''}>${esc(d.label)}</button>`).join('') +
            `<button class="tm-dir-chip tm-dir-add" data-dir="__add">＋</button>`;
    }

    // ---------- user 回应解析 ----------
    function splitUserResponse(text) {
        const out = { body: text, userResp: null, hint: null };
        const ur = text.match(/\[user回应[：:]\s*([\s\S]*?)\]\s*(?=\n|$)/);
        const hd = text.match(/\[user建议[：:]\s*([\s\S]*?)\]\s*(?=\n|$)/);
        if (ur) { out.userResp = ur[1].trim(); out.body = text.replace(ur[0], '').trim(); }
        if (hd) { out.hint = hd[1].trim(); out.body = out.body.replace(hd[0], '').trim(); }
        return out;
    }
    async function genSeparateUser(sc) {
        const dirs = DIR_PRESETS();
        const dir = dirs.find(d => d.id === (SET().dir || 'free'));
        const userName = meInfo(sc).name;
        const c0 = charsOf(sc)[0];
        const sys = `你是${userName}（用户扮演的角色）的扮演引擎。根据最近剧情，以${userName}的第一人称写一句回应（一到两句，口语自然，可直接发送）。回应方向：${dir ? dir.desc : '自由发挥'}。只输出回应本身。`;
        const recent = (sc.paras || []).slice(-4).map(p => (p.role === 'user' ? '[用户] ' : '[AI] ') + (p.text || '').slice(0, 200)).join('\n');
        const resp = await callAI(sys, recent + '\n\n[请给出' + userName + '的一句回应]');
        if (resp) {
            sc.paras.push({ id: uid(), role: 'user', text: resp.slice(0, 120), auto: true, ts: Date.now() });
            sc.updatedAt = Date.now();
        }
    }

    // ---------- 生成 ----------
    async function continueStory() {
        const sc = curScene();
        if (!sc) { toast('先新建一个分页吧'); openDrawer(); return; }
        if (generating) { toast('正在写，稍等'); return; }
        suggOpen = false;
        renderSugg();
        await generateNext({ cont: true });
    }

    async function generateNext(opts) {
        opts = opts || {};
        const cont = !!opts.cont;
        const sc = curScene();
        const input = document.getElementById('tm-input');
        if (!sc) { toast('先新建一个分页吧'); openDrawer(); return; }
        if (generating) return;
        if (SET().autoDatePage === 'on' && (sc.paras || []).length && tmSceneClock(sc).mode !== 'custom') {
            const lastP = sc.paras[sc.paras.length - 1];
            const d0 = new Date(lastP.ts || sc.createdAt || Date.now());
            if (d0.toDateString() !== new Date().toDateString()) {
                const ns = {
                    id: uid(), name: sc.name, kind: sc.kind || 'normal',
                    charIds: (sc.charIds || []).slice(),
                    myName: sc.myName || '', myAvatar: sc.myAvatar || '', myPersona: sc.myPersona || '',
                    opening: '', paras: [],
                    createdAt: Date.now(), updatedAt: Date.now(),
                    shareMemory: sc.shareMemory !== false, sumUntil: 0
                };
                cfg().scenes.push(ns);
                curSceneId = ns.id;
                saveCfg();
                renderStory();
                toast('跨天了，已自动开新分页');
                return generateNext();
            }
        }
        const userInput = input ? input.value.trim() : '';
        const hasPhotos = pendingPhotos.length > 0;
        if (!userInput && !hasPhotos && !cont) return;
        continueMode = cont;
        if (userInput && input) input.value = '';
        const inputEl = document.getElementById('tm-input');
        if (inputEl) { inputEl.style.height = 'auto'; document.getElementById('tm-send-btn').classList.remove('ready'); }

        if (userInput || hasPhotos) {
            let sendText = userInput || '（你把照片递到TA面前）';
            let origText = '';
            // 翻译（送出去）：AI 看到外语，原文存进 translation 折叠区
            if (userInput && SET().translateOut) {
                const lg = tmLang();
                try {
                    toast('翻译中…');
                    const out = await callAI(`把下面这句话翻译成${lg[1]}（${lg[2]}）。保留说话人的语气、口头禅和动作描写的写法，只输出译文本身，不要解释、不要加引号。`, userInput, { temp: 0.2 });
                    const t = String(out || '').trim().replace(/^["“「]|["”」]$/g, '');
                    if (t) { sendText = t; origText = userInput; }
                } catch (e) {
                    tmLog('翻译失败，按原文发送: ' + e.message, 'warn');
                    toast('翻译失败，已按原文发送');
                }
            }
            sc.paras = sc.paras || [];
            sc.paras.push({
                id: uid(), role: 'user', text: sendText,
                translation: origText ? [origText] : undefined,
                photo: hasPhotos ? pendingPhotos.length : undefined, ts: Date.now()
            });
        }
        generating = true;
        setSendStop(true);
        renderStory();

        // 识图：先转客观描述再喂主模型（失败则回退旧占位文案，不阻断生成）
        if (hasPhotos) {
            try {
                const desc = await describePhotos(pendingPhotos);
                sc.paras[sc.paras.length - 1].photoDesc = desc;
                tmLog('识图完成：' + desc.slice(0, 60) + '…');
            } catch (e) {
                tmLog('识图失败: ' + e.message, 'warn');
            }
        }

        try {
            try { await tmPrepareVector(sc); } catch (e) { tmLog('向量记忆准备失败: ' + e.message, 'warn'); }
            let raw = await callAI(sysPrompt(sc), buildUserMsg(sc));
            let comboSugg = null;
            if (suggOn() && suggMode() === 'combined') {
                const sb = splitCombinedSugg(raw);
                raw = sb.body;
                comboSugg = sb.items;
            }
            const pcRes = parseParaComments(raw);
            const split = splitUserResponse(pcRes.body);
            let cgPrompts = [];
            if (SET().cgOn === true && (SET().cgMode || 'combined') === 'combined') {
                const ex = extractCG(split.body);
                split.body = ex.body;
                cgPrompts = ex.list.slice(0, SET().cgMulti ? 3 : 1);
            }
            const c = cfg();
            sc.paras.push({ id: uid(), role: 'ai', charId: charsOf(sc)[0] ? charsOf(sc)[0].id : '', text: split.body, pc: pcRes.pc || undefined, think: (SET().showThinking && lastThink) ? lastThink : undefined, ts: Date.now() });
            const aiP = sc.paras[sc.paras.length - 1];
            if (cgPrompts.length) {
                aiP.cg = cgPrompts.map(t => ({ prompt: t }));
                setTimeout(() => { genCGForPara(sc, aiP); }, 120);
            } else if (SET().cgOn === true && SET().cgMode === 'separate') {
                setTimeout(() => { genCGForPara(sc, aiP, true); }, 120);
            }
            sc.updatedAt = Date.now();
            if (split.userResp && SET().genUser === 'together') {
                sc.paras.push({ id: uid(), role: 'user', text: split.userResp, auto: true, ts: Date.now() });
            }
            saveCfg(c);
            // 单独生成 user 回应（第二次调用）
            if (SET().genUser === 'separate') {
                try { await genSeparateUser(sc); saveCfg(c); }
                catch (e2) { tmLog('单独生成 user 回应失败: ' + e2.message, 'warn'); }
            }
            if (split.hint) showHintChip(split.hint);
            // 建议回应：一起生成（主请求内） / 单独生成（额外调用）
            if (suggOn()) {
                if (suggMode() === 'combined' && comboSugg && comboSugg.length) {
                    applySuggestions(aiP, suggDirs(), comboSugg);
                    saveCfg(c);
                } else if (suggMode() === 'separate') {
                    try { await genSuggestions(sc, aiP); saveCfg(c); }
                    catch (e3) { tmLog('建议回应生成失败: ' + e3.message, 'warn'); }
                }
            }
            // 自动播放 TTS
            if (SET().ttsOn !== false && SET().ttsAuto) {
                const lastAi2 = [...sc.paras].reverse().find(p => p.role === 'ai');
                if (lastAi2) { try { playTts(ttsText(lastAi2.text, SET().ttsMode || 'smart'), lastAi2.charId || (charsOf(sc)[0] || {}).id); } catch (e) { } }
            }
            if (SET().pageMode) pageIdx = Math.max(0, (sc.paras || []).length - 1);
            await maybeAutoSummary(sc);
            try { await maybeBigSummary(sc); } catch (e) { tmLog('自动大总结检查失败: ' + e.message, 'warn'); }
        } catch (err) {
            if (err && (err.name === 'AbortError' || /aborted/i.test(err.message || ''))) {
                toast('已终止生成');
            } else {
                tmLog('生成失败: ' + err.message, 'error');
                try { console.error('[tm] 生成失败', err); } catch (e) { }
                toast('生成失败：' + err.message);
            }
        }
        pendingPhotos = [];
        renderPhotoTray();
        generating = false;
        continueMode = false;
        setSendStop(false);
        renderStory();
        if (suggOn()) suggOpen = false;
        renderSugg();
        setTimeout(() => { judgeOfflineBlock(sc); }, 500);
    }

    /* 当面聊够两句，就让 TA 按当面聊的内容决定要不要把拉黑解了 */
    async function judgeOfflineBlock(sc) {
        if (!sc) return;
        const blocked = charsOf(sc).filter(c => c && c.blockedByChar);
        if (!blocked.length) return;
        if (!window.MieBlockOutreach || typeof window.MieBlockOutreach.pleadOffline !== 'function') return;
        sc.blkState = sc.blkState || {};
        for (const char of blocked) {
            const since = Number(char.blockedByCharAt) || 0;
            const users = (sc.paras || []).filter(p => p.role === 'user' && (Number(p.ts) || 0) >= since);
            const st = sc.blkState[char.id] || (sc.blkState[char.id] = { n: 0, at: 0 });
            if (users.length - (st.n || 0) < 2) continue;      // 当面至少聊够两句
            if (st.at && Date.now() - st.at < 6 * 60 * 1000) continue;  // 别连着调
            st.n = users.length;
            st.at = Date.now();
            let v = null;
            try { v = await window.MieBlockOutreach.pleadOffline(char, sc); } catch (e) { v = null; }
            if (!v) continue;
            const nm = charName(char);
            if (v.forgive) {
                char.blockedByChar = false;
                delete char.blockedByCharAt;
                char.blockedByCharReason = '';
                char.blockedByCharPleadAt = 0;
                char.blockedByCharJustFreed = true;
                st.n = 0; st.at = 0;
                try { if (typeof saveData === 'function') saveData(); } catch (e) { }
                try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
            }
            showBlockVerdictChip(nm, v);
            break;   // 一次只判一个人，别一口气把所有角色都过了
        }
    }

    /* 判定结果只在底部弹一句，两三秒自己消失，不占页面 */
    let blkTipEl = null, blkTipTimer = null;
    function showBlockVerdictChip(name, v) {
        if (blkTipEl) { blkTipEl.remove(); blkTipEl = null; }
        if (blkTipTimer) { clearTimeout(blkTipTimer); blkTipTimer = null; }
        blkTipEl = document.createElement('div');
        blkTipEl.className = 'tm-block-tip' + (v.forgive ? ' freed' : '');
        blkTipEl.textContent = v.forgive ? '对方已把你加回好友' : '好友还没消气';
        document.body.appendChild(blkTipEl);
        blkTipTimer = setTimeout(() => {
            if (blkTipEl) { blkTipEl.remove(); blkTipEl = null; }
            blkTipTimer = null;
        }, 2200);
    }

    let hintEl = null;
    function showHintChip(text) {
        if (hintEl) hintEl.remove();
        const compose = document.querySelector('#tmoment-screen .tm-compose');
        if (!compose) return;
        hintEl = document.createElement('div');
        hintEl.className = 'tm-hint-chip';
        hintEl.innerHTML = `<span class="tm-hint-text">💡 ${esc(text)}</span><button class="tm-hint-use">填入</button><button class="tm-hint-x">✕</button>`;
        compose.insertBefore(hintEl, compose.firstChild);
        hintEl.querySelector('.tm-hint-use').onclick = () => {
            const inp = document.getElementById('tm-input');
            if (inp) { inp.value = text; inp.dispatchEvent(new Event('input')); }
            hintEl.remove(); hintEl = null;
        };
        hintEl.querySelector('.tm-hint-x').onclick = () => { hintEl.remove(); hintEl = null; };
    }

// ---------- 建议回应（对应原版「生成 user 回應選擇」） ----------
    let suggOpen = false, continueMode = false, suggBusy = false;
    const SUGG_MARK = '<<<TM_USER_SUGG>>>';

    function suggOn() {
        const st = SET();
        if (st.genUserOn !== undefined) return !!st.genUserOn;
        return st.genUser === 'hint' || st.genUser === 'together' || st.genUser === 'separate';
    }
    function suggMode() {
        const st = SET();
        // 多人分页是剧本式 narration，切不出 user 回覆段 → 只能单独生成（照原版提示）
        const sc = curScene();
        if (sc && (sc.charIds || []).length > 1) return 'separate';
        if (st.genUserMode === 'combined' || st.genUserMode === 'separate') return st.genUserMode;
        return st.genUser === 'together' ? 'combined' : 'separate';
    }
    function suggCount() {
        const n = parseInt(SET().genCount, 10);
        return Math.max(1, Math.min(3, Number.isFinite(n) ? n : 1));
    }
    function suggDirs() {
        const all = DIR_PRESETS();
        const ids = Array.isArray(SET().sugDirs) && SET().sugDirs.length ? SET().sugDirs : ['plot', 'talk'];
        return ids.map(id => all.find(d => d.id === id)).filter(Boolean).slice(0, 4);
    }
    function lastAiPara() {
        const sc = curScene();
        if (!sc || !(sc.paras || []).length) return null;
        for (let i = sc.paras.length - 1; i >= 0; i--) if (sc.paras[i].role === 'ai') return sc.paras[i];
        return null;
    }
    function parsSuggLines(text) {
        return String(text || '').split(/\n+/)
            .map(l => l.match(/^\s*[[【(（]?\s*(\d+)\s*[\]】)）]?\s*[.、:：]?\s*(.+)$/))
            .filter(Boolean).map(m => m[2].trim()).filter(Boolean);
    }
    function splitCombinedSugg(raw) {
        const i = String(raw || '').indexOf(SUGG_MARK);
        if (i < 0) return { body: raw, items: null };
        const body = String(raw).slice(0, i).trim();
        const items = parsSuggLines(String(raw).slice(i + SUGG_MARK.length));
        return { body, items };
    }
    function cleanSuggText(t) {
        let s = String(t || '').split(SUGG_MARK)[0].trim();
        const lines = parsSuggLines(s);
        if (lines.length) s = lines[0];
        return s.replace(/^\s*\[[0-9]+\]\s*/, '').trim();
    }
    function suggPromptLine() {
        const dirs = suggDirs();
        const n = suggCount();
        const list = dirs.map((d, k) => `第 ${k + 1} 个方向 ${d.label}：${d.desc}`).join('\n');
        const total = dirs.length * n;
        return `\n【重要】正文完全写完之后，另起一行输出这个分隔符：\n${SUGG_MARK}\n`
            + `然后以${meInfo(curScene() || {}).name}（用户）的口吻写 ${total} 条短回应，每条 10~50 个汉字，每条都要不一样（角度、语气、动作都可以变）。\n`
            + `顺序固定：先写第 1 个方向的 ${n} 条，再写第 2 个方向的 ${n} 条，依次往下。\n`
            + `格式严格为每行一条，按顺序编号：\n[1] 回应正文\n[2] 回应正文\n…\n`
            + `方向：\n${list}\n`;
    }
    function applySuggestions(para, dirs, texts) {
        const n = suggCount();
        para.sugg = texts.map((t, k) => ({
            label: (dirs[Math.floor(k / n)] || dirs[0] || {}).label || '',
            text: String(t || '').trim(),
            status: 'done'
        })).filter(x => x.text);
    }
    async function genSuggestions(sc, para) {
        const dirs = suggDirs();
        const n = suggCount();
        para.sugg = [];
        dirs.forEach(d => { for (let i = 0; i < n; i++) para.sugg.push({ label: d.label, text: '', status: 'loading' }); });
        suggBusy = true;
        renderSugg();
        const userName = meInfo(sc).name;
        const recent = (sc.paras || []).slice(-5).map(p => (p.role === 'user' ? '[用户] ' : '[角色] ') + (p.text || '').slice(0, 260)).join('\n');
        await Promise.all(dirs.map(async (d, di) => {
            const sys = `你扮演${userName}（用户本人）。结合下面的最近剧情，以${userName}的口吻写 ${n} 条可以直接发出去的短回应，方向是${d.label}——${d.desc}。`
                + `每条 10~50 个汉字，彼此不要重复，语气性格要像${userName}。只输出这 ${n} 条本身，每行一条，用 [1] [2] 开头编号，不要方向名、不要解释。`;
            try {
                const txt = await callAI(sys, (recent ? recent + '\n\n' : '') + `[请给出 ${n} 条回应]`, { temp: 0.95 });
                const lines = parsSuggLines(txt);
                for (let i = 0; i < n; i++) {
                    const slot = para.sugg[di * n + i];
                    if (!slot) continue;
                    const val = (lines[i] || (n === 1 ? cleanSuggText(txt) : '') || '').trim();
                    slot.text = val;
                    slot.status = 'done';
                }
            } catch (e) {
                for (let i = 0; i < n; i++) { const slot = para.sugg[di * n + i]; if (slot) slot.status = 'done'; }
                tmLog('建议回应失败: ' + e.message, 'warn');
            }
            saveCfg();
            renderSugg();
        }));
        para.sugg = (para.sugg || []).filter(x => x.text);
        saveCfg();
        suggBusy = false;
        renderSugg();
    }
    function renderSugg() {
        const btn = document.getElementById('tm-sugg-btn');
        const panel = document.getElementById('tm-sugg-panel');
        if (!btn || !panel) return;
        const p = lastAiPara();
        const items = (p && p.sugg) || [];
        const loading = items.some(x => x.status === 'loading');
        btn.style.display = (suggOn() && p) ? 'inline-flex' : 'none';
        btn.classList.toggle('open', suggOpen);
        btn.classList.toggle('active', suggOpen);
        btn.innerHTML = (loading || suggBusy)
            ? '生成中…'
            : `建议回应 <svg class="tm-suggestions-chevron${suggOpen ? ' flipped' : ''}" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>`;
        if (!suggOpen || !items.length) { panel.style.display = 'none'; panel.innerHTML = ''; return; }
        panel.style.display = 'flex';
        panel.innerHTML = items.map((it, k) => `<div class="tm-suggestion-item${it.status === 'loading' ? ' busy' : ''}" data-k="${k}">
            <div class="tm-suggestion-header">
                <span class="tm-suggestion-direction">${esc(it.label)}</span>
                <span class="tm-suggestion-actions">
                    <button class="tm-suggestion-reroll tm-suggestion-edit" data-a="edit" data-k="${k}" title="填入输入框编辑后再发送">${D.pen}</button>
                    <button class="tm-suggestion-reroll" data-a="re" data-k="${k}" title="重新生成此回应">${D.regen}</button>
                </span>
            </div>
            <button class="tm-suggestion-text-btn" data-a="use" data-k="${k}"><span class="tm-suggestion-text">${it.status === 'loading' ? '生成中…' : esc(it.text)}</span></button>
        </div>`).join('');
        panel.onclick = async e => {
            const a = e.target.closest('[data-a]');
            if (a) {
                e.stopPropagation();
                if (a.dataset.a === 'edit') useSugg(+a.dataset.k);
                else if (a.dataset.a === 're') await refreshSugg(+a.dataset.k);
                else if (a.dataset.a === 'use') useSugg(+a.dataset.k);
                return;
            }
            const card = e.target.closest('.tm-suggestion-item');
            if (card) useSugg(+card.dataset.k);
        };
    }
    function useSugg(k) {
        const p = lastAiPara();
        const it = p && p.sugg && p.sugg[k];
        if (!it || !it.text) return;
        const inp = document.getElementById('tm-input');
        if (inp) {
            inp.value = it.text;
            inp.style.height = 'auto';
            inp.style.height = Math.min(inp.scrollHeight, 140) + 'px';
            inp.focus();
            inp.dispatchEvent(new Event('input'));
        }
        suggOpen = false;
        renderSugg();
    }
    async function refreshSugg(k) {
        const sc = curScene();
        const p = lastAiPara();
        if (!sc || !p || !p.sugg || !p.sugg[k] || suggBusy) return;
        const dir = DIR_PRESETS().find(d => d.label === p.sugg[k].label) || suggDirs()[k] || suggDirs()[0];
        if (!dir) return;
        p.sugg[k].status = 'loading';
        suggBusy = true; renderSugg();
        const userName = meInfo(sc).name;
        const recent = (sc.paras || []).slice(-5).map(x => (x.role === 'user' ? '[用户] ' : '[角色] ') + (x.text || '').slice(0, 260)).join('\n');
        const sys = `你在帮${userName}想下一步怎么回应。结合最近剧情，写一条${userName}可以直接发出去的回应：${dir.label}——${dir.desc}。10~50 字，动作写在 *星号* 里，台词写在「」里。只输出这一条本身。`;
        try {
            const txt = await callAI(sys, (recent ? recent + '\n\n' : '') + '[请给出这一条回应]', { temp: 0.95 });
            p.sugg[k].text = String(txt || '').trim();
            p.sugg[k].status = 'done';
            saveCfg();
        } catch (e) { p.sugg[k].status = 'done'; toast('换一条失败：' + e.message); }
        suggBusy = false;
        renderSugg();
    }
    async function toggleSuggPanel() {
        if (suggBusy) return;
        const p = lastAiPara();
        if (!p) return;
        if (!(p.sugg || []).length) { await genSuggestions(curScene(), p); return; }
        suggOpen = !suggOpen;
        renderSugg();
        if (suggOpen) scrollBottom(false);
    }
    async function regenerateLast() {
        const sc = curScene();
        if (!sc || generating) return;
        const paras = sc.paras || [];
        // 找最后一条 ai 段落
        for (let i = paras.length - 1; i >= 0; i--) {
            if (paras[i].role === 'ai') { await regenerateAt(i); return; }
        }
        generateNext();
    }

    async function regenerateAt(i) {
        const sc = curScene(); if (!sc || generating) return;
        const c = cfg();
        generating = true; renderStory();
        const paras = sc.paras;
        const old = paras[i];
        const context = paras.slice(Math.max(0, i - 5), i).map(p => (p.role === 'user' ? '[用户行动] ' : '[上一回] ') + p.text).join('\n\n');
        try {
            try { await tmPrepareVector(sc); } catch (e) { }
            const raw = await callAI(sysPrompt(sc), (context ? context + '\n\n' : '') + '[重写要求] 请重写接下来的一回，换一个写法，保持剧情连贯。');
            const pcRes = parseParaComments(raw);
            const versions = (old.versions && old.versions.length) ? old.versions.slice() : [{ text: old.text, ts: old.ts }];
            versions.push({ text: pcRes.body, ts: Date.now() });
            paras[i] = Object.assign({}, old, { text: pcRes.body, pc: pcRes.pc || undefined, versions, vi: versions.length - 1, ts: Date.now() });
            saveCfg(c);
        } catch (err) { tmLog('重写失败: ' + err.message, 'error'); toast('生成失败：' + err.message); }
        generating = false; renderStory();
    }

    // ---------- 总结引擎（任务二全量版） ----------
    function sceneSummaries(sc) {
        if (!sc) return [];
        return (cfg().memories || []).filter(m => m.sceneId === sc.id && !m.excluded)
            .sort((a, b) => (a.ts || 0) - (b.ts || 0));
    }
    /* 真正应该进入提示词/前情的总结：若小总结（或旧大总结）已经并入一个仍存在的父级大总结，就不重复带 */
    function activeSceneSummaries(sc) {
        const list = sceneSummaries(sc);
        const ids = new Set(list.map(m => m.id));
        return list.filter(m => !m.merged || !ids.has(m.merged));
    }
    function tmDayStartHour(s) {
        const raw = s && s.dayStart;
        if (raw === undefined || raw === null || raw === '') return 0;
        const n = parseInt(raw, 10);
        return Number.isFinite(n) ? Math.max(0, Math.min(23, n)) : 0;
    }
    function tmSummaryBucketStart(ts, dayStartHour, periodHours) {
        const d = new Date(ts);
        if (isNaN(d.getTime())) return 0;
        const h = Math.max(0, Math.min(23, parseInt(dayStartHour, 10) || 0));
        let base = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0, 0).getTime();
        if (ts < base) base -= 24 * 3600 * 1000;
        const period = periodHours === 12 ? 12 : 24;
        if (period === 24) return base;
        const slot = Math.floor((ts - base) / (12 * 3600 * 1000));
        return base + Math.max(0, Math.min(1, slot)) * 12 * 3600 * 1000;
    }
    function tmSummaryRoundCount(paras, fromIndex, toIndex) {
        const list = Array.isArray(paras) ? paras : [];
        const start = Math.max(0, fromIndex || 0);
        const end = (toIndex === undefined || toIndex === null) ? list.length : Math.min(list.length, toIndex);
        let rounds = 0, waitingUser = false;
        for (let i = start; i < end; i++) {
            const p = list[i];
            if (!p || p.excluded) continue;
            if (p.role === 'user') {
                waitingUser = true;
            } else if (p.role === 'ai') {
                if (waitingUser) { rounds++; waitingUser = false; }
                else rounds++;
            }
        }
        return rounds;
    }
    function tmFirstUnsummarizedTs(paras, fromIndex) {
        const list = Array.isArray(paras) ? paras : [];
        for (let i = Math.max(0, fromIndex || 0); i < list.length; i++) {
            const p = list[i];
            if (!p || p.excluded) continue;
            const ts = Number(p.ts);
            if (Number.isFinite(ts) && ts > 0) return ts;
        }
        return 0;
    }
    function tmSummaryLevelOf(memId, memById, seen) {
        const m = memById && memById.get(memId);
        if (!m || m.kind !== 'big') return 0;
        seen = seen || {};
        if (seen[memId]) return 1;
        seen[memId] = 1;
        let maxChild = 0;
        memById.forEach(x => {
            if (x && x.id !== memId && x.merged === memId) {
                maxChild = Math.max(maxChild, tmSummaryLevelOf(x.id, memById, seen));
            }
        });
        return 1 + maxChild;
    }
    /* 把本分页的总结按当前有效状态同步到所有登场角色的线上记忆里：
       - 多人分页每个角色都能拿到，不再只写第一个角色；
       - 大总结和它下面的小总结挂上 parentId / childIds / level，线上注入时自动去重；
       - 修改/删除/拆开总结后重建，不会留下重复旧条目。 */
    function tmSyncSceneJournals(sc) {
        if (!sc) return;
        sc.tmNuoState = tmComputeLongState(sc);
        if (sc.shareMemory === false) return;
        const chars = charsOf(sc);
        if (!chars.length) return;
        const all = (cfg().memories || []).filter(m => m && m.sceneId === sc.id && !m.excluded && String(m.text || '').trim());
        const memById = new Map(all.map(m => [m.id, m]));
        const title = '此时此刻 · ' + (sc.name || dateShort());
        chars.forEach(c0 => {
            const ch = getChar(c0.id);
            if (!ch) return;
            ch.memoryJournals = Array.isArray(ch.memoryJournals) ? ch.memoryJournals : [];
            const existing = ch.memoryJournals.filter(j => j && j.tmScene === sc.id);
            const byMemId = new Map(), byText = new Map();
            existing.forEach(j => {
                if (j.tmSummaryId) byMemId.set(j.tmSummaryId, j);
                const k = String(j.content || '').trim();
                if (k && !byText.has(k)) byText.set(k, j);
            });
            const keepOther = ch.memoryJournals.filter(j => !j || j.tmScene !== sc.id);
            const built = all.map(m => {
                const oldJ = byMemId.get(m.id) || byText.get(String(m.text || '').trim()) || null;
                const j = oldJ ? Object.assign({}, oldJ) : {};
                const jid = j.id || ('tmj_' + m.id);
                delete j.parentId;
                delete j.childIds;
                j.id = jid;
                j.title = (j.title && String(j.title).trim()) || title;
                j.content = String(m.text || '');
                j.ts = m.ts || j.ts || Date.now();
                j.createdAt = m.ts || j.createdAt || Date.now();
                j.tmScene = sc.id;
                j.tmSummaryId = m.id;
                j.tmKind = m.kind === 'big' ? 'big' : 'small';
                j.kw = Array.isArray(m.keywords) ? m.keywords.slice() : (Array.isArray(j.kw) ? j.kw : []);
                if (m.importance) j.imp = Math.max(1, Math.min(5, parseInt(m.importance, 10) || 0)) || j.imp;
                if (m.emotion) j.emo = String(m.emotion).slice(0, 20);
                if (Array.isArray(m.topics) && m.topics.length) j.topics = m.topics.slice(0, 12);
                if (Array.isArray(m.threads) && m.threads.length) j.tmThreads = m.threads.slice(0, 8);
                if (m.threadType) j.tmThreadType = String(m.threadType); else delete j.tmThreadType;
                if (m.pov) j.tmPov = String(m.pov); else delete j.tmPov;
                if (m.stance) j.tmStance = String(m.stance).slice(0, 400);
                if (m.relGrowth) j.tmRelGrowth = String(m.relGrowth).slice(0, 400);
                if (m.selfGrowth) j.tmSelfGrowth = String(m.selfGrowth).slice(0, 400);
                if (Array.isArray(m.facts) && m.facts.length) j.tmFacts = m.facts.slice(0, 10);
                if (Array.isArray(m.obsoleteFacts) && m.obsoleteFacts.length) j.tmObsoleteFacts = m.obsoleteFacts.slice(0, 10);
                if (Array.isArray(m.timeline) && m.timeline.length) j.tmTimeline = m.timeline.slice(0, 12);
                j.level = m.kind === 'big' ? tmSummaryLevelOf(m.id, memById) : 0;
                return { j: j, m: m };
            });
            const builtByMem = new Map(built.map(x => [x.m.id, x.j]));
            built.forEach(x => {
                if (x.m.kind !== 'big') return;
                const kids = [];
                all.forEach(k => {
                    if (k && k.id !== x.m.id && k.merged === x.m.id) {
                        const kj = builtByMem.get(k.id);
                        if (kj) kids.push(kj);
                    }
                });
                x.j.childIds = kids.map(kj => kj.id);
                kids.forEach(kj => { kj.parentId = x.j.id; });
            });
            ch.memoryJournals = keepOther.concat(built.map(x => x.j));
        });
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
    }
    // ---------- 向量记忆（复用线上 MemoryCore 的总结/原文召回） ----------
    function tmSceneBook(sc) {
        const mode = SET().memMode || 'traditional';
        const book = (sc.memBook && typeof sc.memBook === 'object') ? sc.memBook : (sc.memBook = {});
        book.id = 'tm_' + sc.id;
        book.memoryMeta = (book.memoryMeta && typeof book.memoryMeta === 'object') ? book.memoryMeta : {};
        if (typeof MemoryCore !== 'undefined' && typeof MemoryCore.ensure === 'function') MemoryCore.ensure(book);
        book.memoryMeta.mode = mode;
        const paras = (sc.paras || []).filter(p => p && String(p.text || '').trim() && !p.excluded);
        const userName = meInfo(sc).name || '玩家';
        const firstChar = charsOf(sc)[0] || null;
        book.history = paras.map(p => {
            let nm = '';
            if (p.role === 'user') nm = userName;
            else if (p.role === 'system' || p.role === 'narrator') nm = '旁白';
            else {
                const ch = p.charId ? getChar(p.charId) : null;
                nm = (ch && charName(ch)) || p.charName || (firstChar ? charName(firstChar) : 'AI角色');
            }
            return {
                id: p.id, role: p.role === 'user' ? 'user' : 'assistant',
                senderName: nm, content: String(p.text || ''), timestamp: p.ts || 0
            };
        });
        const sums = activeSceneSummaries(sc);
        book.memoryJournals = sums.map(m => {
            const meta = tmMemoryMetaText(m);
            const j = {
                id: 'tmj_' + m.id, title: '此时此刻 · ' + (sc.name || dateShort()),
                content: String(m.text || '') + (meta ? '\n结构化信息：' + meta : ''),
                ts: m.ts || Date.now(), tmScene: sc.id, tmSummaryId: m.id,
                tmKind: m.kind === 'big' ? 'big' : 'small',
                kw: Array.isArray(m.keywords) ? m.keywords.slice() : [],
                imp: m.importance || 0, emo: m.emotion || '',
                topics: Array.isArray(m.topics) ? m.topics.slice() : [],
                level: m.kind === 'big' ? Math.max(1, parseInt(m.level, 10) || 1) : 0
            };
            if (m.kind === 'big') {
                const kids = sums.filter(x => x.merged === m.id || (Array.isArray(m.sources) && m.sources.indexOf(x.id) >= 0)).map(x => 'tmj_' + x.id);
                if (kids.length) j.childIds = kids;
            }
            return j;
        });
        if (mode === 'vector') {
            const frags = [];
            const CHUNK = 4;
            for (let s = 1; s <= paras.length; s += CHUNK) {
                const e = Math.min(paras.length, s + CHUNK - 1);
                frags.push({ id: 'tmf_' + s + '_' + e, jid: 'tmfrag_' + s + '_' + e, start: s, end: e });
            }
            book.memoryMeta.fragments = frags;
        } else {
            book.memoryMeta.fragments = [];
        }
        return book;
    }
    async function tmPrepareVector(sc) {
        if (!sc || typeof MemoryCore === 'undefined') return;
        const mode = SET().memMode || 'traditional';
        if (mode !== 'summary' && mode !== 'vector') return;
        const book = tmSceneBook(sc);
        let changed = false;
        try {
            const st = MemoryCore.vectorStatus(book);
            if (st.configured) {
                const res = await MemoryCore.vectorizeChat(book, { mode: mode });
                if (res && res.total) changed = true;
            }
        } catch (e) { tmLog('向量化失败（仍可用关键词检索）: ' + e.message, 'warn'); }
        const paras = sc.paras || [];
        let q = '';
        for (let i = paras.length - 1; i >= 0; i--) {
            if (paras[i] && paras[i].role === 'user' && String(paras[i].text || '').trim()) { q = String(paras[i].text || '').trim(); break; }
        }
        if (q) { try { await MemoryCore.warmRecall(book, q); } catch (e) { } }
        if (changed) { try { saveCfg(cfg()); } catch (e) { } }
    }
    /* 此时此刻里，登场角色各自在其他场景（线上私聊 / 群聊 / 别的此时此刻）的记忆。
       只读角色自己的共享记忆，排除当前场景自己的总结（本场景的在上面的剧情记忆里）。 */
    function tmSharedMemoryPromptBlock(sc, query) {
        if (!sc || typeof buildSharedMemoryBlock !== 'function') return '';
        const chars = charsOf(sc);
        if (!chars.length) return '';
        const parts = [];
        let total = 0;
        const TOTAL_LIMIT = 3200;
        chars.forEach(ch => {
            if (!ch) return;
            const block = buildSharedMemoryBlock(ch, {
                query: query || '',
                excludeTmScene: sc.id,
                maxEntries: 3,
                maxChars: 1200
            });
            if (!block) return;
            const nm = charName(ch) || '角色';
            const text = `【${nm} 自己的共享记忆（只属于TA，不是其他在场角色都知道的事）】\n${block}`;
            if (parts.length && total + text.length > TOTAL_LIMIT) return;
            parts.push(text);
            total += text.length;
        });
        if (!parts.length) return '';
        return `\n【跨场景共享记忆（来自线上私聊、其他此时此刻和群聊；只在自然相关时想起，不要生硬提起，也不要让一个角色说出另一个角色的记忆）】\n`
            + parts.join('\n\n') + '\n';
    }

    function tmMemoryPromptBlock(sc, query) {
        const mode = SET().memMode || 'traditional';
        if (mode === 'off') return '';
        const shared = tmSharedMemoryPromptBlock(sc, query);
        const sums = activeSceneSummaries(sc);
        let own = '';
        if ((mode === 'summary' || mode === 'vector') && typeof MemoryCore !== 'undefined') {
            const book = tmSceneBook(sc);
            const qs = [];
            const addQ = q => { const t = String(q || '').trim(); if (t && qs.indexOf(t) < 0 && qs.length < 6) qs.push(t); };
            if (query) {
                addQ(query);
                String(query).split(/[，。！？!?,.；;：:\s\n…~～、]+/).filter(x => x.length >= 2 && x.length <= 14).forEach(addQ);
                const cleanQ = String(query).replace(/[\s，。！？!?,.；;：:…~～、"'“”‘’「」]/g, '');
                for (let i = 0; i + 1 < cleanQ.length && qs.length < 6; i += 2) addQ(cleanQ.slice(i, i + 2));
            }
            const recentSum = sums.length ? sums[sums.length - 1] : null;
            if (recentSum && Array.isArray(recentSum.keywords)) recentSum.keywords.slice(0, 4).forEach(addQ);
            const hits = [], seen = new Set();
            qs.forEach(q => {
                let hs = [];
                try { hs = MemoryCore.retrieve(book, q, { maxHits: 6, budget: 2200, trace: false }) || []; } catch (e) { }
                hs.forEach(h => { if (h && h.jid && !seen.has(h.jid)) { seen.add(h.jid); hits.push(h); } });
            });
            if (hits.length) {
                own = `\n【剧情记忆（按当前话题从${mode === 'vector' ? '原文片段和总结' : '总结'}中召回）】\n`
                    + hits.slice(0, 6).map(h => (h.tag ? '【' + h.tag + '】' : '') + h.text).join('\n---\n').slice(0, 5000) + '\n';
            }
        }
        if (!own && sums.length) {
            own = `\n【剧情总结（这些总结之前的剧情不再重发，凭此保持连贯）】\n`
                + sums.slice(-10).map(x => tmMemoryForPrev(x)).join('\n---\n').slice(0, 9000) + '\n';
        }
        return own + shared;
    }

    function writeBackForScene(sc, events) {
        if (!sc || sc.shareMemory === false) return;
        tmSyncSceneJournals(sc);
    }
    function tmWithdrawMemory(sceneId) {
        if (typeof db === 'undefined') return;
        let n = 0;
        (db.characters || []).forEach(ch => {
            const before = (ch.memoryJournals || []).length;
            ch.memoryJournals = (ch.memoryJournals || []).filter(j => j.tmScene !== sceneId);
            n += before - ch.memoryJournals.length;
        });
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        return n;
    }

    // ---------- 日历联动（剧情成就 🏆 / 恋爱路程 💑 / 影集收藏 📷） ----------
    function tmCalWrite(charId, ts, emoji, title) {
        try {
            if (!charId || typeof calUpsertItem !== 'function' || typeof calGetWeekStartIso !== 'function') return;
            const d = new Date(ts);
            const pad = n => String(n).padStart(2, '0');
            const iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
            calUpsertItem('character', String(charId), calGetWeekStartIso(d), {
                date: iso, startTime: '21:00', endTime: '21:30',
                location: '', title: String(title).slice(0, 40), emoji,
                source: 'manual', type: ''
            });
        } catch (e) { tmLog('日历写入失败: ' + e.message, 'warn'); }
    }

    function parseCalEntries(raw) {
        let text = String(raw || '');
        const key = '<<<TM_CALENDAR>>>';
        const i = text.indexOf(key);
        const out = { body: text, ach: [], love: [] };
        if (i < 0) return out;
        const tail = text.slice(i + key.length).trim();
        out.body = text.slice(0, i).trim();
        const m = tail.match(/\{[\s\S]*\}/);
        if (m) {
            try {
                const o = JSON.parse(m[0]);
                (o.ach || []).slice(0, 3).forEach(t => { if (t && String(t).trim()) out.ach.push(String(t).trim().slice(0, 40)); });
                (o.love || []).slice(0, 3).forEach(t => { if (t && String(t).trim()) out.love.push(String(t).trim().slice(0, 40)); });
            } catch (e) { tmLog('日历条目解析失败，已丢弃', 'warn'); }
        }
        return out;
    }

    function SUM_PRESETS(s) {
        const base = [
            { name: '情感向（第一人称）', text: '使用第一人称叙述，重点记录情感变化，以小说风格描写。' },
            { name: '事件向（第三人称）', text: '第三人称，按事件记录关键情节与人物关系变化。' },
            { name: '精简速记', text: '尽量简短，只记关键事实与关系变化，200 字以内。' }
        ];
        return base.concat((s.sumPresets || []).map(x => ({ name: x.name + '（我的）', text: x.text })));
    }

    // 总结字数：留空＝按这段剧情的条数自动决定（条数越多给的字数越多）
    function sumWordSpec(n, div) {
        const raw = String(SET().sumWords || '').trim();
        const k = Math.max(1, div || 1);
        const m = raw.match(/^(\d+)\s*[-~～到]\s*(\d+)$/);
        if (m) {
            const lo = Math.max(20, Math.round(parseInt(m[1], 10) / k));
            const hi = Math.max(lo + 10, Math.round(parseInt(m[2], 10) / k));
            return `${lo}~${hi} 字`;
        }
        const one = parseInt(raw, 10);
        if (Number.isFinite(one) && one > 0) return `约 ${Math.max(20, Math.round(one / k))} 字`;
        const auto = Math.max(80, Math.min(320, 60 + Math.round((n || 0) * 8)));
        return `约 ${Math.max(60, Math.round(auto / k))} 字`;
    }

    // ---------- 总结输入上下文（对齐糯叽叽：人设 / 世界书 / 用户设定 / 时间 / 前情） ----------
    async function tmEnsureSummaryWorldBooks() {
        try {
            if (typeof window.mieEnsureTablesLoaded === 'function') await window.mieEnsureTablesLoaded(['worldBooks']);
        } catch (e) { /* 世界书读取失败不影响总结 */ }
    }

    function tmSummaryWorldBookText(c) {
        try {
            var ids = (c && Array.isArray(c.worldBookIds)) ? c.worldBookIds : [];
            if (!ids.length) return '';
            var entries = [];
            if (typeof wbCollectEntries === 'function') entries = wbCollectEntries(c) || [];
            if (!entries.length) {
                entries = ids.map(function (id) {
                    return ((typeof db !== 'undefined' && db.worldBooks) || []).find(function (w) { return w && w.id === id; });
                }).filter(Boolean).filter(function (w) {
                    return w.disable !== true && w.enabled !== false && w.type !== 'folder' && String(w.content || '').trim();
                });
            }
            var seen = {}, blocks = [];
            entries.forEach(function (e) {
                if (!e || e.disable === true || e.enabled === false) return;
                var text = String(e.content || '').trim();
                if (!text) return;
                var key = String(e.id || '') + '|' + text;
                if (seen[key]) return;
                seen[key] = 1;
                blocks.push((e.name ? ('【' + e.name + '】\n') : '') + text);
            });
            return blocks.join('\n\n');
        } catch (e) {
            return '';
        }
    }

    function tmFmtSummaryDate(ts, withTime) {
        var d = new Date(ts);
        if (isNaN(d.getTime())) return '';
        var p = function (n) { return String(n).padStart(2, '0'); };
        var out = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
        if (withTime !== false) out += ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
        return out;
    }

    function tmSummaryTimeText(sc, paras) {
        var clock = tmSceneClock(sc);
        if (clock.mode === 'off') {
            return '【时间规则】\n本剧情不使用具体日期或现实时间。保留原文里的相对时间（如“那天晚上”“第二天”“三天后”）与故事自身的时间顺序，不要编造现实日历日期或钟点。';
        }
        if (clock.mode === 'manual') {
            var st = String(clock.storyTime || '').trim();
            var sp = String(clock.storyPeriod || '').trim();
            var t = '【时间规则】\n本剧情使用故事自己的时间线，不使用现实时间。';
            if (st || sp) t += '故事当前时间：' + (st || '（未指定）') + (sp ? '【' + sp + '】' : '') + '。';
            t += '保留原文中的相对时间与故事时间，不要换算成现实日期，也不要编造原文没有的日期。';
            return t;
        }
        var list = (paras || []).filter(function (p) { return p && (p.ts || Number.isFinite(Number(p.storyTs))); });
        if (clock.mode === 'custom') {
            var curMs = tmClockNowMs(sc);
            var ct = '【时间规则】\n本剧情使用故事自己的时间线（自定义故事时钟），不使用现实时间。';
            if (list.length) {
                var ca = tmFmtSummaryDate(tmParaTs(sc, list[0]), true);
                var cb = tmFmtSummaryDate(tmParaTs(sc, list[list.length - 1]), true);
                ct += '本批对话发生的故事时间：' + ca + (cb && cb !== ca ? ' ～ ' + cb : '') + '。';
            }
            ct += '故事当前时间：' + tmClockLabel(curMs) + '。';
            ct += '剧情里提到的“今天/昨天/明天/下周”等相对时间，要结合上面的故事时间换算成明确日期再写进总结（无法确定的保留原词）；具体钟点、星期、日期、期限、约定时间必须忠实保留，不能压缩掉，也不能换算成现实日期。';
            return ct;
        }
        var t2 = '【时间规则】\n时间感知已开启。';
        if (list.length) {
            var fa = tmFmtSummaryDate(list[0].ts, true);
            var fb = tmFmtSummaryDate(list[list.length - 1].ts, true);
            t2 += '本批对话发生的时间：' + fa + (fb && fb !== fa ? ' ～ ' + fb : '') + '。';
        }
        var now = new Date();
        t2 += '当前现实时间：' + now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + tmPad2(now.getHours()) + ':' + tmPad2(now.getMinutes()) + '（' + tmWeekday(now.getTime()) + '）。';
        t2 += '剧情里提到的“今天/昨天/明天/下周”等相对时间，要结合对应消息的发生时间换算成明确日期再写进总结（无法确定的保留原词）；具体钟点、星期、日期、期限、约定时间必须忠实保留，不能压缩掉。';
        return t2;
    }

    function tmScenePrevMemories(sc, beforeStart) {
        var valid = sceneSummaries(sc);
        if (beforeStart && valid.some(function (m) { return Array.isArray(m.range); })) {
            var prior = valid.filter(function (m) { return !Array.isArray(m.range) || m.range[0] < beforeStart; });
            if (prior.length) valid = prior;
        }
        return valid;
    }
    function tmSceneLatestStance(sc, beforeStart) {
        var list = tmScenePrevMemories(sc, beforeStart), ans = '';
        list.forEach(function (m) { if (m && m.stance && String(m.stance).trim()) ans = String(m.stance).trim(); });
        return ans;
    }
    function tmNormFactCompare(t) { return String(t || '').replace(/[\s，。,.、；;：:"'「」]/g, '').toLowerCase(); }
    function tmSceneActiveFacts(sc, beforeStart) {
        var list = tmScenePrevMemories(sc, beforeStart), active = [], seen = {};
        var add = function (t) {
            var k = tmNormFactCompare(t);
            if (!k || k.length < 2 || seen[k]) return;
            seen[k] = 1; active.push(String(t).trim());
        };
        var remove = function (o) {
            var ok = tmNormFactCompare(o);
            if (ok.length < 2) return;
            for (var i = active.length - 1; i >= 0; i--) {
                var ak = tmNormFactCompare(active[i]);
                if (ak.indexOf(ok) >= 0 || ok.indexOf(ak) >= 0) { delete seen[ak]; active.splice(i, 1); }
            }
        };
        list.forEach(function (m) {
            if (Array.isArray(m.facts)) m.facts.forEach(add);
            if (Array.isArray(m.obsoleteFacts)) m.obsoleteFacts.forEach(remove);
        });
        return active;
    }

    // ---------- 总结参考输入：未兑现约定台账 / 角色当下情绪状态 ----------
    var TM_PROMISE_TEXT_RE = /(约定|约好|说好|答应|承诺|保证|发誓|下次|改天|回头|等你|记得|别忘|一起.{0,8}(?:去|看|吃|玩|过)|(?:明天|后天|周末|下周|下个月|寒假|暑假).{0,12}(?:去|来|见面|一起|陪|看|吃|找))/;
    function tmPromiseIsCandidate(text, cat) {
        var t = String(text || '').trim();
        if (t.length < 2) return false;
        if (TM_PROMISE_TEXT_RE.test(t)) return true;
        return /bond/i.test(String(cat || '')) && /(约定|约好|说好|答应|承诺|保证|下次|明天|后天|周末|见面|等你|一起)/.test(t);
    }
    function tmPromiseSimilar(a, b) {
        var x = tmNormFactCompare(a), y = tmNormFactCompare(b);
        if (!x || !y) return false;
        if (x === y) return true;
        return x.length >= 6 && y.length >= 6 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0);
    }
    function tmPromiseFind(ledger, text) {
        for (var i = 0; i < (ledger || []).length; i++) if (ledger[i] && tmPromiseSimilar(ledger[i].text, text)) return ledger[i];
        return null;
    }
    function tmNextPromiseKey(ledger) {
        var mx = 0;
        (ledger || []).forEach(function (p) {
            var m = String((p && p.key) || '').match(/^p(\d+)$/i);
            if (m) mx = Math.max(mx, parseInt(m[1], 10) || 0);
        });
        return 'p' + (mx + 1);
    }
    function tmClonePromiseLedger(sc) {
        var arr = Array.isArray(sc && sc.promises) ? sc.promises : [];
        return arr.filter(function (p) { return p && p.text; }).map(function (p) {
            return {
                key: String(p.key || ''), text: String(p.text || ''), status: p.status || 'open',
                kind: p.kind || 'fact', due: p.due || '', sourceMemoryId: p.sourceMemoryId || '',
                createdAt: p.createdAt || 0, closedAt: p.closedAt || 0, closedBy: p.closedBy || ''
            };
        });
    }
    function tmSyncPromiseLedger(sc, beforeStart) {
        var ledger = tmClonePromiseLedger(sc);
        var addOpen = function (text, meta) {
            var t = String(text || '').trim();
            if (t.length < 2) return null;
            var hit = tmPromiseFind(ledger, t);
            if (hit) return hit;
            var p = {
                key: tmNextPromiseKey(ledger), text: t.slice(0, 180), status: 'open',
                kind: meta.kind || 'fact', due: meta.due || '', sourceMemoryId: meta.sourceMemoryId || '',
                createdAt: meta.createdAt || 0, closedAt: 0, closedBy: ''
            };
            ledger.push(p);
            return p;
        };
        var markCancelled = function (obsolete, when) {
            (ledger || []).forEach(function (p) {
                if (p && p.status === 'open' && tmPromiseSimilar(p.text, obsolete)) {
                    p.status = 'cancelled'; p.closedAt = when || Date.now(); p.closedBy = 'obsoleteFact';
                }
            });
        };
        var factsOn = SET().sumFactsOn !== false;
        tmScenePrevMemories(sc, beforeStart).forEach(function (m) {
            if (!m) return;
            if (factsOn && Array.isArray(m.facts)) {
                m.facts.forEach(function (f, idx) {
                    var cat = (m.factCats && m.factCats[idx]) || '';
                    if (tmPromiseIsCandidate(f, cat)) addOpen(f, { kind: 'fact', sourceMemoryId: m.id || '', createdAt: m.ts || 0 });
                });
            }
            if (Array.isArray(m.obsoleteFacts)) m.obsoleteFacts.forEach(function (o) { markCancelled(o, m.ts || Date.now()); });
        });
        return ledger;
    }
    function tmParsePromiseClosures(raw) {
        var s = String(raw || '');
        var m = s.match(/\[\s*(?:约定核销|約定核銷|promises?)\s*[:：]\s*([^\]]*)\]/i);
        if (!m) return { closures: [], cleaned: s };
        var cleaned = s.replace(m[0], '').replace(/\n{3,}/g, '\n\n').trim();
        var closures = [];
        String(m[1] || '').split(/[;；,，、\n]+/).forEach(function (seg) {
            var t = String(seg || '').trim();
            if (!t || /^(无|無|none|null|n\/a)$/i.test(t)) return;
            var mm = t.match(/^(p\d+)\s*[=:：\s]\s*(.+)$/i);
            if (!mm) return;
            var v = mm[2].trim(), st = '';
            if (/^(?:kept|done|兑现|兌現|完成|做到|已兑现|已兌現|实现|實現|完成了|兑现了)$/i.test(v)) st = 'kept';
            else if (/^(?:missed|broken|落空|未兑现|未兌現|没做到|沒做到|爽约|爽約|失约|失約|过期|過期|没兑现|沒兌現)$/i.test(v)) st = 'missed';
            else if (/^(?:cancel+ed|取消|作废|作廢|改期|取消了)$/i.test(v)) st = 'cancelled';
            if (st) closures.push({ key: mm[1].toLowerCase(), status: st });
        });
        return { closures: closures, cleaned: cleaned || s };
    }
    function tmApplyPromiseUpdate(sc, beforeStart, closures, events) {
        var ledger = tmSyncPromiseLedger(sc, beforeStart);
        var byKey = {};
        ledger.forEach(function (p) { if (p && p.key) byKey[String(p.key).toLowerCase()] = p; });
        (closures || []).forEach(function (c) {
            var p = byKey[String((c && c.key) || '').toLowerCase()];
            if (p && p.status === 'open') { p.status = c.status; p.closedAt = Date.now(); p.closedBy = 'closure'; }
        });
        var now = Date.now();
        (events || []).forEach(function (m) {
            if (!m) return;
            (m.obsoleteFacts || []).forEach(function (o) {
                ledger.forEach(function (p) {
                    if (p && p.status === 'open' && tmPromiseSimilar(p.text, o)) {
                        p.status = 'cancelled'; p.closedAt = now; p.closedBy = 'obsoleteFact';
                    }
                });
            });
            (m.facts || []).forEach(function (f, idx) {
                var cat = (m.factCats && m.factCats[idx]) || '';
                if (!tmPromiseIsCandidate(f, cat) || tmPromiseFind(ledger, f)) return;
                ledger.push({
                    key: tmNextPromiseKey(ledger), text: String(f).trim().slice(0, 180), status: 'open',
                    kind: 'fact', due: '', sourceMemoryId: m.id || '', createdAt: m.ts || now, closedAt: 0, closedBy: ''
                });
            });
        });
        if (ledger.length > 80) {
            var open = ledger.filter(function (p) { return p.status === 'open'; });
            var closed = ledger.filter(function (p) { return p.status !== 'open'; }).slice(-40);
            ledger = closed.concat(open);
        }
        sc.promises = ledger;
        return ledger;
    }
    function tmSummaryActingBlock(sc, beforeStart) {
        var list = activeSceneSummaries(sc);
        if (beforeStart && list.some(function (m) { return Array.isArray(m.range); })) {
            var prior = list.filter(function (m) { return !Array.isArray(m.range) || m.range[0] < beforeStart; });
            if (prior.length) list = prior;
        }
        if (!list.length) return '';
        list = list.slice().sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        var moodM = null;
        for (var i = list.length - 1; i >= 0; i--) { if (list[i] && list[i].emotion) { moodM = list[i]; break; } }
        var unresolved = [], seen = {};
        for (var j = list.length - 1; j >= 0 && j >= list.length - 5; j--) {
            var m = list[j];
            if (!m) continue;
            if (m.threadType && m.threadType !== 'event') continue;
            (m.threads || []).forEach(function (t) {
                var k = tmNormFactCompare(t);
                if (!k || seen[k]) return;
                seen[k] = 1; unresolved.unshift(String(t).trim());
            });
        }
        unresolved = unresolved.slice(-5);
        if (!moodM && !unresolved.length) return '';
        var c0 = charsOf(sc)[0];
        var who = (sc && Array.isArray(sc.charIds) && sc.charIds.length > 1) ? '在场角色们' : ((c0 && charName(c0)) || '角色');
        var lines = ['【' + who + '当下情绪状态（只作判断依据，不是本段发生的事件）】'];
        if (moodM) {
            var mood = tmEmotionDisplay(moodM.emotion) || '平静';
            var inten = Math.max(1, Math.min(5, parseInt(moodM.importance, 10) || 3));
            var cause = String(moodM.text || '').replace(/\s+/g, ' ').replace(/[。！？!?].*$/, '').slice(0, 60);
            lines.push('- 心情：' + mood + '（强度约 ' + inten + '/5）' + (cause ? ' —— 大致因为：' + cause : ''));
        }
        if (unresolved.length) {
            lines.push('- 还没解决的事：');
            unresolved.forEach(function (t) { lines.push('  · ' + t.slice(0, 80)); });
        }
        lines.push('用法：把这里的情绪和未解决事项当作本段 [属性] 情绪和 [立场] 的判断背景；如果某件事在本段被提起且仍未解决，可以作为 [悬念]；如果本段已经解决，就不要再当作悬念。绝不要把这段情绪状态当成事件写进总结正文。');
        return '\n\n' + lines.join('\n');
    }
    function tmSummaryPromiseBlock(sc, beforeStart) {
        var ledger = tmSyncPromiseLedger(sc, beforeStart);
        var open = ledger.filter(function (p) { return p && p.status === 'open'; }).slice(-8);
        if (!open.length) return '';
        var lines = ['【还没兑现的约定 / 待解决的事（只用于核对，不要重复记成新事实）】', '<open_promises>'];
        open.forEach(function (p) { lines.push(p.key + ' | ' + String(p.text || '').slice(0, 90) + (p.due ? ' | ' + p.due : '')); });
        lines.push('</open_promises>');
        lines.push('核销规则：在本批所有结构化字段（以及所有事件区块）的最后，单独一行输出 [约定核销: ...]，整批只输出一次。本批明确兑现/落空/取消的约定，按 p1=兑现 / p1=落空 / p1=取消 写，多条用分号分隔；本批没有明确结果、或这些约定本批没有变化，就写 [约定核销: 无]。不能确定的不写或写无；没有结算的约定会继续保留，不要把它们当成本批新发生的事写进正文。');
        return '\n\n' + lines.join('\n');
    }
    function tmCleanGrowthText(t) {
        var s = String(t || '').trim();
        if (!s || /^(无|無|none|null|n\/a|没有变化|沒有變化|无变化)$/i.test(s)) return '';
        return s.replace(/\s+/g, ' ').slice(0, 240);
    }
    function tmComputeLongState(sc, beforeStart) {
        var all = sceneSummaries(sc);
        if (beforeStart) {
            var prior = all.filter(function (m) { return !Array.isArray(m.range) || m.range[0] < beforeStart; });
            if (prior.length) all = prior;
        }
        all = all.slice().sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        var stance = '', relTrail = [], selfTrail = [], seenRel = {}, seenSelf = {};
        all.forEach(function (m) {
            if (!m) return;
            if (m.stance && String(m.stance).trim()) stance = String(m.stance).trim().slice(0, 300);
            var rg = tmCleanGrowthText(m.relGrowth), rk = tmNormFactCompare(rg);
            if (rg && rk && !seenRel[rk]) { seenRel[rk] = 1; relTrail.push(rg); }
            var sg = tmCleanGrowthText(m.selfGrowth), sk = tmNormFactCompare(sg);
            if (sg && sk && !seenSelf[sk]) { seenSelf[sk] = 1; selfTrail.push(sg); }
        });
        relTrail = relTrail.slice(-8);
        selfTrail = selfTrail.slice(-8);
        var known = tmSceneActiveFacts(sc, beforeStart).slice(-6);
        var openPromises = [];
        if (sc && Array.isArray(sc.promises)) {
            openPromises = sc.promises.filter(function (p) { return p && p.status === 'open'; }).slice(-5).map(function (p) {
                return { key: p.key, text: String(p.text || '').slice(0, 120) };
            });
        }
        var bits = [];
        if (stance) bits.push('对你的长期态度：' + stance.slice(0, 160));
        if (relTrail.length) bits.push('关系变化轨迹：' + relTrail.slice(-3).join(' → '));
        if (selfTrail.length) bits.push('角色自身变化：' + selfTrail.slice(-2).join(' → '));
        if (known.length) bits.push('一直记得的事：' + known.join('；'));
        if (openPromises.length) bits.push('还没兑现的约定：' + openPromises.map(function (p) { return p.text; }).join('；'));
        return {
            stance: stance, relGrowth: relTrail, selfGrowth: selfTrail,
            keyFacts: known, openPromises: openPromises,
            portrait: bits.map(function (x) { return String(x || '').replace(/[。；\s]+$/, ''); }).join('。\n').slice(0, 1200),
            summaryCount: all.length, updatedAt: Date.now()
        };
    }
    function tmSummaryLongBlock(sc, beforeStart) {
        var st = tmComputeLongState(sc, beforeStart);
        if (!st.stance && !st.relGrowth.length && !st.selfGrowth.length && !st.portrait) return '';
        var lines = ['【角色长期状态（由历次总结自动累积，不是本段发生的事件）】'];
        if (st.stance) lines.push('- 持续立场：' + st.stance);
        if (st.relGrowth.length) {
            lines.push('- 关系成长轨迹：');
            st.relGrowth.slice(-5).forEach(function (x, i) { lines.push('  ' + (i + 1) + '. ' + x); });
        }
        if (st.selfGrowth.length) {
            lines.push('- 自我成长轨迹：');
            st.selfGrowth.slice(-5).forEach(function (x, i) { lines.push('  ' + (i + 1) + '. ' + x); });
        }
        if (st.portrait) lines.push('- 长期画像：' + st.portrait);
        lines.push('用法：这是之前总结累积出的既有状态，只作衔接参考；本段的 [立场]/[成长-关系]/[成长-自我] 要在这基础上渐进更新，只写真正的新变化；没有变化写无，不要退回旧状态，也不要重复旧成长。');
        return '\n\n' + lines.join('\n');
    }
    function tmCharGenderOf(c) {
        if (!c) return '';
        var g = String(c.gender || c.sex || '').trim();
        if (/女|female|^f$|♀/i.test(g)) return '女';
        if (/男|male|^m$|♂/i.test(g)) return '男';
        var text = [c.name, c.realName, c.persona, c.status, c.relationship].filter(Boolean).join(' ');
        var fw = (text.match(/女生|女性|女孩|少女|姐姐|妹妹|妈妈|女友|老婆|女儿|闺蜜|她/g) || []).length;
        var mw = (text.match(/男生|男性|男孩|少年|哥哥|弟弟|爸爸|男友|老公|儿子|兄弟|他/g) || []).length;
        if (fw > mw) return '女';
        if (mw > fw) return '男';
        return '';
    }
    function tmUserGenderOf(sc, c0) {
        var g = String((sc && (sc.myGender || sc.userGender)) || (c0 && (c0.myGender || c0.userGender)) || (typeof db !== 'undefined' && (db.userGender || db.myGender || (db.userProfile && db.userProfile.gender) || (db.settings && db.settings.userGender))) || '').trim();
        if (/女|female|^f$|♀/i.test(g)) return '女';
        if (/男|male|^m$|♂/i.test(g)) return '男';
        return '';
    }
    function tmPronounHint(name, gender, isUser) {
        if (gender === '女') return name + '（女）→ 用「她」';
        if (gender === '男') return name + '（男）→ 用「他」';
        return name + '（未标明性别）→ 直接用名字' + (isUser ? '或「你」' : '或「TA」') + '，不要臆造性别';
    }
    function tmWantsFirstPerson(custom) {
        var t = String(custom || '').trim();
        if (!t) return false;
        if (!/第一人称|第一视角|first[\s-]*(?:person|1st)/i.test(t)) return false;
        if (/(?:角色|char(?:acter)?|ta|他|她|对方|對方|ai)\s*(?:的|'s)?\s*(?:视角|視角|视角|口吻)?\s*(?:的)?\s*(?:第一人称|第一人稱|first[\s-]*(?:person|1st))/i.test(t)) return false;
        return true;
    }
    function tmSummaryPrevBlock(sc, beforeStart) {
        var valid = activeSceneSummaries(sc);
        if (beforeStart && valid.some(function (m) { return Array.isArray(m.range); })) {
            var prior = valid.filter(function (m) { return !Array.isArray(m.range) || m.range[0] < beforeStart; });
            if (prior.length) valid = prior;
        }
        var count = sceneSummaries(sc).length;
        var recent = valid.slice().sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }).slice(-3).reverse();
        var out = '【前情与总结进度】\n这是本分页的第 ' + (count + 1) + ' 次总结（之前已有 ' + count + ' 条记录）。';
        if (!recent.length) {
            out += '\n之前还没有总结记录，请为后续剧情打下准确的记忆基础。';
        } else {
            out += '\n最近几条已有总结（只用来衔接前情，不要重复总结它们已经写过的内容，也不要总结总结本身）：\n';
            var acc = '';
            recent.forEach(function (m) {
                var txt = String(m.text || '').trim();
                if (!txt) return;
                var seg = '- ' + tmMemoryForPrev(m) + '\n';
                if (acc.length + seg.length <= 4200) acc += seg;
            });
            out += acc ? acc.trimEnd() : '（已有总结较长，本批只写新剧情，不要重复旧内容。）';
        }
        var prevStance = tmSceneLatestStance(sc, beforeStart);
        if (prevStance) {
            out += '\n角色上一次的【立场】：' + prevStance.slice(0, 300)
                + '\n（本次的 [立场: ...] 要在这条基础上渐进更新：保留仍然成立的部分，只补充这段剧情真正改变的内容；如果立场没有实质变化，写 [立场: 无]，系统会自动沿用上一次立场。）';
        }
        return out;
    }

    function tmSummaryContext(sc, opts) {
        opts = opts || {};
        var chars = charsOf(sc);
        var c0 = chars[0] || null;
        var userName = meInfo(sc).name || '用户';
        var userPersona = String((sc && sc.myPersona) || (c0 && c0.myPersona) || '').trim();
        if (!userPersona && typeof db !== 'undefined' && Array.isArray(db.myPersonaPresets)) {
            var hit = db.myPersonaPresets.find(function (p) { return p && p.name === userName; });
            if (hit) userPersona = String(hit.persona || '').trim();
        }
        var names = chars.map(function (c) { return charName(c); }).filter(Boolean);
        var out = '【身份映射｜绝对不可混淆】\n- 玩家（真实用户）：' + userName + '\n- AI角色：' + (names.length ? names.map(function (n) { return '「' + n + '」'; }).join('、') : '（未指定）') + '\n'
            + '对话里的「玩家」标签代表真实用户，「AI角色」标签代表角色本人；双方的言行、经历、位置、承诺绝对不能互换或写反。\n\n';
        var ug = tmUserGenderOf(sc, c0);
        var proLines = ['- ' + tmPronounHint('玩家「' + userName + '」', ug, true)];
        chars.slice(0, 4).forEach(function (c) { proLines.push('- ' + tmPronounHint('AI角色「' + (charName(c) || '角色') + '」', tmCharGenderOf(c), false)); });
        out += '【性别与代词｜严格】\n' + proLines.join('\n') + '\n绝不能互换双方性别或代词；性别未标明时宁可直接写名字，不要猜。\n\n';
        var charBlock = '';
        chars.slice(0, 4).forEach(function (c) {
            var nm = charName(c) || '角色';
            var lines = ['【角色：' + nm + '】'];
            if (c.remarkName && c.remarkName !== nm) lines.push('备注名：' + c.remarkName);
            var cg = tmCharGenderOf(c);
            if (cg) lines.push('性别：' + cg);
            lines.push('人设：' + String(c.persona || '（未提供）').trim().slice(0, 2500));
            if (c.tmPrompt) lines.push('角色专属提示词：' + String(c.tmPrompt).trim().slice(0, 800));
            if (c.userRelation && String(c.userRelation).trim()) lines.push('玩家对角色：' + String(c.userRelation).trim());
            if (c.charToUserRelationship && String(c.charToUserRelationship).trim()) lines.push('角色对玩家：' + String(c.charToUserRelationship).trim());
            else if (c.charToUserRelation && String(c.charToUserRelation).trim()) lines.push('角色对玩家：' + String(c.charToUserRelation).trim());
            var rel = [];
            ['relationship', 'relation', 'relationToUser', 'relationshipStage', 'relationStage'].forEach(function (k) {
                var v = c[k];
                if (typeof v === 'string' && v.trim() && rel.indexOf(v.trim()) < 0) rel.push(v.trim());
            });
            if (rel.length) lines.push('关系设定：' + rel.join('；'));
            if (c.status && String(c.status).trim()) lines.push('当前状态：' + String(c.status).trim());
            var wb = tmSummaryWorldBookText(c);
            if (wb) {
                lines.push('绑定世界书（必须参考其中的身世、经历、关系、地点与世界观设定，不能与世界书冲突）：\n'
                    + wb.slice(0, 4500) + (wb.length > 4500 ? '\n……（世界书较长，已截取前面部分）' : ''));
            }
            charBlock += lines.join('\n') + '\n\n';
        });
        if (charBlock) {
            if (charBlock.length > 14000) charBlock = charBlock.slice(0, 14000) + '\n……（角色设定与世界书过长，已截取前面部分）\n\n';
            out += charBlock;
        }
        if (userPersona) out += '【用户设定】\n用户「' + userName + '」的人设 / 身份：' + userPersona.slice(0, 2500) + '\n\n';
        out += tmSummaryTimeText(sc, opts.paras || []);
        if (!opts.noPrev) {
            out += '\n\n' + tmSummaryPrevBlock(sc, opts.start);
            out += tmSummaryLongBlock(sc, opts.start);
            out += tmSummaryActingBlock(sc, opts.start);
            out += tmSummaryPromiseBlock(sc, opts.start);
        }
        var fo = tmSummaryFieldOpts();
        if (fo.writeFacts && !opts.noFacts) {
            var known = tmSceneActiveFacts(sc, opts.start);
            if (known.length) {
                out += '\n\n【已经记住的事实（去重依据）】\n'
                    + known.slice(-40).map(function (x) { return '- ' + x; }).join('\n')
                    + '\n不要换个说法重复记录上面已有的事实；只有本段剧情明确推翻、取消或改变其中某条时，才把旧的被推翻内容写进 [事实失效]。';
            }
        }
        return out;
    }

    function tmFormatSummaryDialogue(sc, paras, start) {
        var chars = charsOf(sc);
        var first = chars[0] || null;
        var userName = meInfo(sc).name || '用户';
        return paras.map(function (p, i) {
            if (!p) return '';
            var text = String(p.text || '').trim();
            if (!text) return '';
            var n = start + i;
            if (p.role === 'user') return '[#' + n + '] 玩家「' + userName + '」：' + text;
            if (p.role === 'system' || p.role === 'narrator') return '[#' + n + '] 旁白：' + text;
            var c = p.charId ? getChar(p.charId) : null;
            var nm = (c && charName(c)) || p.charName || (first && charName(first)) || 'AI角色';
            return '[#' + n + '] AI角色「' + nm + '」：' + text;
        }).filter(Boolean).join('\n');
    }

    // ---------- 结构化总结：字段解析 / 格式化 ----------
    function tmCleanSummaryScalar(v) {
        var t = Array.isArray(v) ? v.join('；') : String(v == null ? '' : v);
        t = t.replace(/^[\s\-*•·\d.、)）]+/, '').replace(/\s+/g, ' ').trim();
        if (/^(无|暂无|没有|无特别|无变化|none|n\/a|na|nil|null|无。|无；|（无）|\(无\))$/i.test(t)) return '';
        return t;
    }
    function tmSummaryList(v, inline) {
        if (v == null) return [];
        var arr = Array.isArray(v) ? v : String(v).split(/\r?\n/);
        var out = [];
        arr.forEach(function (item) {
            var raw = item && typeof item === 'object'
                ? (item.text || item.what || item.content || item.summary || item.desc || '')
                : item;
            var t = String(raw == null ? '' : raw).replace(/^[\s\-*•·\d.、)）]+/, '').trim();
            if (!t || /^(无|暂无|没有|none|n\/a|na|nil|null|（无）|\(无\))$/i.test(t)) return;
            var pieces = inline ? t.split(/[,，、;；]+/) : [t];
            pieces.forEach(function (p) {
                var q = p.replace(/^[\s\-*•·\d.、)）]+/, '').trim();
                if (q && !/^(无|暂无|没有|none|n\/a|（无）)$/i.test(q) && out.indexOf(q) < 0) out.push(q.slice(0, 300));
            });
        });
        return out.slice(0, 14);
    }
    function tmNormImportance(v) {
        if (Array.isArray(v)) v = v[0];
        var m = String(v == null ? '' : v).match(/([1-5])|([一二两三四五])/);
        if (!m) return 0;
        if (m[1]) return parseInt(m[1], 10);
        return ({ '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5 })[m[2]] || 0;
    }
    function tmNormSummaryFields(src) {
        src = (src && typeof src === 'object') ? src : {};
        var pick = function () {
            for (var i = 0; i < arguments.length; i++) if (src[arguments[i]] !== undefined && src[arguments[i]] !== null) return src[arguments[i]];
            return undefined;
        };
        return {
            keywords: tmSummaryList(pick('keywords', 'kw', '关键词'), true).slice(0, 10),
            timeline: tmSummaryList(pick('timeline', '时间线'), false),
            importance: tmNormImportance(pick('importance', 'imp', '重要度', '重要程度')),
            emotion: tmCleanSummaryScalar(pick('emotion', 'emo', '情绪', '心情')).slice(0, 80),
            topics: tmSummaryList(pick('topics', '主题', '标签'), true).slice(0, 10),
            threads: tmSummaryList(pick('threads', 'openThreads', '悬念', '未解'), false).slice(0, 10),
            stance: tmCleanSummaryScalar(pick('stance', '立场', '角色立场')).slice(0, 400),
            relGrowth: tmCleanSummaryScalar(pick('relGrowth', 'relationshipGrowth', 'relationGrowth', '关系成长')).slice(0, 400),
            selfGrowth: tmCleanSummaryScalar(pick('selfGrowth', 'self_growth', '自我成长')).slice(0, 400),
            facts: tmSummaryList(pick('facts', 'keyFacts', '关键事实'), false).slice(0, 10),
            obsoleteFacts: tmSummaryList(pick('obsoleteFacts', 'obsolete_facts', 'invalidFacts', '失效事实'), false).slice(0, 10)
        };
    }

    // ---------- 糯叽叽同款结构化字段：方括号标记 / 固定枚举 / 严格校验 ----------
    var TM_SUM_EMOTIONS = ['neutral', 'happy', 'sad', 'tender', 'excited', 'anxious', 'angry', 'bittersweet', 'vulnerable', 'playful', 'tense', 'peaceful'];
    var TM_SUM_EMOTION_CN = { neutral: '平静', happy: '开心', sad: '难过', tender: '温柔', excited: '兴奋', anxious: '不安', angry: '生气', bittersweet: '苦甜', vulnerable: '脆弱', playful: '俏皮', tense: '紧张', peaceful: '安宁' };
    var TM_SUM_TOPICS = ['工作', '感情', '家庭', '友情', '学业', '健康', '情绪', '日常', '计划', '回忆', '冲突', '和好', '成长', '兴趣', '金钱', '旅行', '节日'];
    var TM_SUM_TOPIC_ALIAS = {
        '學業': '学业', '計畫': '计划', '計劃': '计划', '回憶': '回忆', '衝突': '冲突', '興趣': '兴趣', '金錢': '金钱', '節日': '节日', '情緒': '情绪',
        '学习': '学业', '學習': '学业', '工作': '工作', '感情': '感情', '恋爱': '感情', '戀愛': '感情', '爱情': '感情', '愛情': '感情',
        '家庭': '家庭', '亲情': '家庭', '親情': '家庭', '友情': '友情', '朋友': '友情', '健康': '健康', '日常': '日常', '计划': '计划',
        '回忆': '回忆', '冲突': '冲突', '和好': '和好', '成长': '成长', '成長': '成长', '兴趣': '兴趣', '金钱': '金钱', '旅行': '旅行', '节日': '节日', '约會': '感情'
    };
    function tmSumFocusTopics() {
        var out = [];
        String((SET().sumFocusTopics) || '').split(/[,，、;；\n]+/).forEach(function (t) {
            t = String(t || '').trim().slice(0, 12);
            if (t && out.indexOf(t) < 0) out.push(t);
        });
        return out;
    }
    function tmNormTopicList(v, strict) {
        var raw = Array.isArray(v) ? v.join(',') : String(v == null ? '' : v);
        var extra = tmSumFocusTopics();
        var out = [];
        raw.split(/[,，、;；|｜]+/).forEach(function (item) {
            var t = String(item || '').replace(/^["'「」《》]+|["'「」《》]+$/g, '').trim();
            if (!t) return;
            t = TM_SUM_TOPIC_ALIAS[t] || t;
            if (TM_SUM_TOPICS.indexOf(t) < 0 && extra.indexOf(t) < 0) {
                if (strict) return;
            }
            if (out.indexOf(t) < 0) out.push(t.slice(0, 12));
        });
        return out;
    }
    function tmNormEmotionStrict(v) {
        var t = String(v == null ? '' : v).replace(/^["'「」]+|["'「」]+$/g, '').trim().toLowerCase();
        return TM_SUM_EMOTIONS.indexOf(t) >= 0 ? t : 'neutral';
    }
    function tmEmotionDisplay(v) {
        var t = String(v == null ? '' : v).trim();
        return TM_SUM_EMOTION_CN[t.toLowerCase()] || t;
    }
    function tmNuoKeyOf(label) {
        var t = String(label || '').replace(/\s+/g, '');
        if (/^(事实失效|事實失效|obsolete|obsoletefacts?|expired)$/i.test(t)) return 'obsoleteFacts';
        if (/^(关键词|關鍵詞|关键字|關鍵字|keywords?)$/i.test(t)) return 'keywords';
        if (/^(属性|屬性|props?|properties)$/i.test(t)) return 'attributes';
        if (/^(悬念|懸念|掛念|挂念|follow-?up|thread)$/i.test(t)) return 'thread';
        if (/^(立场|立場|stance)$/i.test(t)) return 'stance';
        if (/^(成长[-_：:\s]*(关系|關係|relational|rel)|關係成長|关系成长|成長[-_]?關係)$/i.test(t)) return 'relGrowth';
        if (/^(成长[-_：:\s]*(自我|self)|自我成長|自我成长|成長[-_]?自我)$/i.test(t)) return 'selfGrowth';
        if (/^(成长|成長|growth)$/i.test(t)) return 'relGrowth';
        if (/^(事实|事實|facts?|evidenced?|evidence)$/i.test(t)) return 'facts';
        if (/^(约定核销|約定核銷|事件范围|事件範圍|事件)$/i.test(t)) return '_ignore';
        return '';
    }
    function tmCleanFactText(t) {
        return String(t == null ? '' : t).replace(/^\s*[-*•·]\s*/, '').replace(/^\d+\s*[.、)）]\s*/, '').replace(/^["'「」《》]+|["'「」《》]+$/g, '').replace(/\s+/g, ' ').trim();
    }
    function tmParseFactList(lines, minLen, maxLen, maxCount) {
        var out = [], cats = [];
        (Array.isArray(lines) ? lines : [lines]).join('\n').split(/[\n;；]+/).forEach(function (seg) {
            var t = String(seg || '').trim();
            if (!t || /^(无|無|none|null|n\/a|-|—)$/i.test(t)) return;
            var cat = '';
            var cm = t.match(/[|｜]\s*cat\s*[:：]\s*(user|bond|people|self|event)\s*$/i);
            if (cm) { cat = cm[1].toLowerCase(); t = t.slice(0, cm.index); }
            t = tmCleanFactText(t);
            if (t.length < minLen || t.length > maxLen) return;
            if (out.indexOf(t) < 0) { out.push(t); cats.push(cat); }
        });
        return { items: out.slice(0, maxCount), cats: cats.slice(0, maxCount) };
    }
    function tmParseNuoSummary(raw) {
        var text0 = String(raw || '').replace(/^\s*```[a-z]*\s*/i, '').replace(/\s*```\s*$/i, '').trim();
        var timeline = [];
        text0 = text0.replace(/^[ \t]*\[时间线\][ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*\[\/时间线\][ \t]*$/m, function (_, inner) {
            String(inner || '').split(/\r?\n/).forEach(function (line) {
                var t = String(line || '').replace(/^\s*[-*•·]\s*/, '').trim();
                if (!t) return;
                var m = t.match(/^#?\s*(\d+)\s*[|｜]\s*(.+?)\s*[|｜]\s*(.+)$/);
                if (m) timeline.push('#' + m[1] + ' | ' + m[2].trim() + ' | ' + m[3].trim());
                else timeline.push(t.slice(0, 160));
            });
            return '';
        });
        var fields = { keywords: [], attributes: [], thread: [], stance: [], relGrowth: [], selfGrowth: [], facts: [], obsoleteFacts: [] };
        var bodyLines = [];
        var reLine = /^\s*\[\s*([^\[\]:：\n]{1,24}?)\s*[:：]\s*([^\]]*)\]\s*$/;
        text0.split(/\r?\n/).forEach(function (line) {
            var clean = String(line || '').replace(/^\s*[-*•·]\s*/, '').trim();
            var m = clean.match(reLine);
            if (m) {
                var key = tmNuoKeyOf(m[1]);
                if (key && key !== '_ignore') { fields[key].push(String(m[2] || '').trim()); return; }
                if (key === '_ignore') return;
            }
            if (/^\s*\[\/?\s*(时间线|時間線)\s*\]\s*$/.test(line)) return;
            bodyLines.push(line);
        });
        var body = bodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        var kw = [];
        fields.keywords.join('\n').split(/[,，、;；\n]+/).forEach(function (k) {
            var t = String(k || '').replace(/^["'「」《》]+|["'「」《》]+$/g, '').trim();
            if (t.length >= 1 && t.length <= 15 && kw.indexOf(t) < 0) kw.push(t);
        });
        kw = kw.slice(0, 10);
        if (!kw.length) {
            var lk = String(raw || '').match(/\[(?:关键词|關鍵詞|关键字|關鍵字)\s*[:：]\s*([^\]]+)\]/);
            if (lk) {
                lk[1].split(/[,，、;；]+/).forEach(function (k) {
                    var t = String(k || '').replace(/^["'「」《》]+|["'「」《》]+$/g, '').trim();
                    if (t.length >= 1 && t.length <= 15 && kw.indexOf(t) < 0) kw.push(t);
                });
                kw = kw.slice(0, 10);
                body = body.replace(lk[0], '').trim();
            }
        }
        var importance = 2, emotion = 'neutral', topics = [];
        var attrLine = fields.attributes.filter(Boolean).slice(-1)[0] || '';
        if (attrLine) {
            var ap = attrLine.split(/[|｜]/).map(function (x) { return String(x || '').trim(); });
            var iv = parseInt(ap[0], 10);
            if (Number.isFinite(iv)) importance = Math.max(1, Math.min(5, iv));
            emotion = tmNormEmotionStrict(ap[1]);
            topics = tmNormTopicList(ap[2] || '', true).slice(0, 3);
        }
        var threadText = '', threadType = '';
        fields.thread.forEach(function (line) {
            if (threadText) return;
            var t = String(line || '').trim();
            if (!t || /^(无|無|none|null|n\/a|\[\])$/i.test(t)) return;
            var tm = t.match(/^(事件|感受|event|feeling)\s*[|｜]\s*(.+)$/i);
            var ty = 'feeling', tx = t;
            if (tm) { ty = /事件|event/i.test(tm[1]) ? 'event' : 'feeling'; tx = tm[2].trim(); }
            if (tx.length < 3 || tx.length > 80) return;
            threadType = ty; threadText = tx;
        });
        var stance = '';
        var stanceRaw = fields.stance.filter(Boolean).slice(-1)[0] || '';
        stanceRaw = String(stanceRaw || '').replace(/^["'「」]+|["'「」]+$/g, '').trim();
        if (stanceRaw && !/^(无|無|none|null|n\/a)$/i.test(stanceRaw) && stanceRaw.length <= 300) stance = stanceRaw;
        var growthOf = function (arr) {
            var t = String(arr.filter(Boolean).slice(-1)[0] || '').replace(/^["'「」]+|["'「」]+$/g, '').trim();
            if (!t || /^(无|無|none|null|n\/a|nothing)$/i.test(t) || t.length < 8) return '';
            return t.slice(0, 400);
        };
        var relGrowth = growthOf(fields.relGrowth), selfGrowth = growthOf(fields.selfGrowth);
        var factRes = tmParseFactList(fields.facts, 2, 30, 4);
        var obsRes = tmParseFactList(fields.obsoleteFacts, 2, 40, 5);
        var openThread = threadText ? { type: threadType, text: threadText, status: 'active', shownCount: 0, maxShown: threadType === 'event' ? 2 : 1, createdAt: Date.now() } : null;
        return {
            text: body || text0, keywords: kw, timeline: timeline, importance: importance, emotion: emotion, topics: topics,
            threads: threadText ? [threadText] : [], threadType: threadText ? threadType : '', openThread: openThread,
            stance: stance, relGrowth: relGrowth, selfGrowth: selfGrowth,
            facts: factRes.items, factCats: factRes.cats, obsoleteFacts: obsRes.items, _nuoFormat: true
        };
    }
    function tmParseSummaryText(raw) {
        var t = String(raw || '').replace(/^\s*```[a-z]*\s*/i, '').replace(/\s*```\s*$/i, '').trim();
        if (/^\s*【\s*(?:总结|小结|时间线|关键词|属性|立场|关系成长|自我成长|关键事实|失效事实)\s*】/m.test(t)) return tmParseTaggedSummary(t);
        return tmParseNuoSummary(t);
    }
    function tmTagKeyOf(label) {
        var t = String(label || '').replace(/\s+/g, '').replace(/[：:]\s*$/, '');
        if (/^(总结|小结|正文|剧情总结|总结正文)$/.test(t)) return 'summary';
        if (/^(时间线|时间轴)$/.test(t)) return 'timeline';
        if (/^(关键词|关键字)$/.test(t)) return 'keywords';
        if (/^(属性|状态|元数据)$/.test(t)) return 'attributes';
        if (/^(立场|角色立场)$/.test(t)) return 'stance';
        if (/^(关系成长|关系变化|关系进展)$/.test(t)) return 'relGrowth';
        if (/^(自我成长|角色成长|个人成长)$/.test(t)) return 'selfGrowth';
        if (/^(关键事实|重要事实|事实)$/.test(t)) return 'facts';
        if (/^(失效事实|过时事实|作废事实)$/.test(t)) return 'obsoleteFacts';
        return '';
    }
    function tmParseTaggedSummary(raw) {
        var text0 = String(raw || '').replace(/^\s*```[a-z]*\s*/i, '').replace(/\s*```\s*$/i, '').trim();
        var lines = text0.split(/\r?\n/);
        var map = { summary: [], timeline: [], keywords: [], attributes: [], stance: [], relGrowth: [], selfGrowth: [], facts: [], obsoleteFacts: [] };
        var cur = 'summary', saw = false;
        var labelRe = /^\s*(?:【\s*([^】]{1,16}?)\s*】|\[\s*([^\]]{1,16}?)\s*\])\s*[:：]?\s*(.*)$/;
        var plainRe = /^\s*(总结|小结|时间线|时间轴|关键词|关键字|属性|立场|关系成长|自我成长|关键事实|失效事实)\s*[:：]\s*(.*)$/;
        lines.forEach(function (line) {
            var probe = line.replace(/^\s*[#>*_\-]+\s*/, '').replace(/\*\*/g, '').trim();
            var m = probe.match(labelRe);
            var key = '', rest = '';
            if (m && (key = tmTagKeyOf(m[1] || m[2] || ''))) rest = m[3] || '';
            else {
                var pm = probe.match(plainRe);
                if (pm && (key = tmTagKeyOf(pm[1]))) rest = pm[2] || '';
            }
            if (key) {
                cur = key; saw = true;
                if (String(rest).trim()) map[key].push(String(rest).trim());
                return;
            }
            if (/^\s*```/.test(line)) return;
            map[cur].push(line);
        });
        var attrs = {};
        var attrStr = map.attributes.join(' | ');
        var attrRe = /(重要度|重要程度|重要性|权重|情绪|心情|主题|标签|悬念|未解|开放线索)\s*[:：]\s*([^|\n；;]+?)(?=\s*(?:\||[；;]|$))/g;
        var am;
        while ((am = attrRe.exec(attrStr))) {
            var ak = am[1], av = am[2].trim();
            if (/重要度|重要程度|重要性|权重/.test(ak)) attrs.importance = tmNormImportance(av);
            else if (/情绪|心情/.test(ak)) attrs.emotion = av;
            else if (/主题|标签/.test(ak)) attrs.topics = av;
            else if (/悬念|未解|开放线索/.test(ak)) attrs.threads = av;
        }
        var kwFromMap = tmSummaryList(map.keywords, true);
        var textBody = map.summary.join('\n').trim();
        var legacyKwMatch = null;
        if (!kwFromMap.length) {
            var lk = textBody.match(/\[关键词[：:]\s*([^\]]+)\]/);
            if (!lk) lk = text0.match(/\[关键词[：:]\s*([^\]]+)\]/);
            if (lk) {
                legacyKwMatch = lk[0];
                kwFromMap = tmSummaryList(lk[1], true);
                if (map.summary.length) textBody = map.summary.join('\n').replace(lk[0], '').trim();
            }
        }
        if (legacyKwMatch && !saw) textBody = textBody.replace(legacyKwMatch, '').trim();
        if (!textBody) {
            textBody = text0.replace(legacyKwMatch || '', '').replace(/(^|\n)\s*(?:【[^】]{1,16}】|\[[^\]]{1,16}\])\s*[:：]?\s*/g, '$1').trim();
        }
        if (!textBody) textBody = text0;
        var f = tmNormSummaryFields({
            keywords: kwFromMap,
            timeline: map.timeline.join('\n'),
            importance: attrs.importance,
            emotion: attrs.emotion || '',
            topics: attrs.topics || '',
            threads: attrs.threads || '',
            stance: map.stance.join('\n'),
            relGrowth: map.relGrowth.join('\n'),
            selfGrowth: map.selfGrowth.join('\n'),
            facts: map.facts.join('\n'),
            obsoleteFacts: map.obsoleteFacts.join('\n')
        });
        f.text = textBody || text0;
        if (!f.keywords.length) {
            var lastK = text0.match(/\[关键词[：:]\s*([^\]]+)\]/);
            if (lastK) f.keywords = tmSummaryList(lastK[1], true).slice(0, 10);
        }
        f._legacyFormat = true;
        return f;
    }
    function tmParseEventRange(v, start, end) {
        var full = [start, end];
        if (v == null) return full;
        var a = 0, b = 0;
        if (Array.isArray(v)) {
            a = parseInt(v[0], 10); b = parseInt(v[1] != null ? v[1] : v[0], 10);
        } else if (typeof v === 'object') {
            return tmParseEventRange(v.range || v.msgRange || v.scope, start, end);
        } else {
            var s = String(v).replace(/[#＃条]/g, '');
            var m = s.match(/(\d+)\s*[-~－—–到至]+\s*(\d+)/);
            if (m) { a = parseInt(m[1], 10); b = parseInt(m[2], 10); }
            else { var one = s.match(/\d+/); if (one) { a = parseInt(one[0], 10); b = a; } }
        }
        if (!a || !b) return full;
        if (a > b) { var t = a; a = b; b = t; }
        if (a >= start && b <= end) return [a, b];
        var span = end - start + 1;
        if (a >= 1 && b <= span) return [start + a - 1, start + b - 1];
        return full;
    }
    function tmParseEventSummaries(raw, start, end, maxEvents) {
        var txt = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
        var limit = Math.max(1, parseInt(maxEvents, 10) || 5);
        var one = function (body) {
            var f = tmParseSummaryText(body != null ? body : raw);
            f.range = [start, end];
            return f;
        };
        // 1) 兼容旧版 JSON 数组事件格式
        var arr = null;
        if (/^\[/.test(txt)) {
            try {
                var g = JSON.parse(txt);
                if (Array.isArray(g) && g.length) arr = g;
            } catch (e) { arr = null; }
        }
        if (arr) {
            var outJ = [];
            arr.slice(0, limit).forEach(function (item) {
                if (typeof item === 'string') item = { text: item };
                if (!item || typeof item !== 'object') return;
                var f = tmNormSummaryFields(item);
                var body = String(item.text || item.summary || item.content || '').trim();
                if (!body) return;
                f.text = body;
                f.range = tmParseEventRange(item.range !== undefined ? item.range : (item.msgRange || item.scope), start, end);
                outJ.push(f);
            });
            if (outJ.length) return outJ;
        }
        // 2) 糯叽叽同款：===EVENT=== 分隔块 + 每块 [事件范围: a-b]
        var blocks = txt.split(/^\s*={2,}\s*EVENT\s*={2,}\s*$/im).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
        if (blocks.length <= 1) {
            var cntR = (txt.match(/\[事件(?:范围|範圍)\s*[:：]/g) || []).length;
            if (cntR > 1) blocks = txt.split(/\n(?=\s*\[事件(?:范围|範圍)\s*[:：])/).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
        }
        if (blocks.length <= 1) return [one()];
        var rangeRe = /^\s*\[事件(?:范围|範圍)\s*[:：]\s*#?(\d+)\s*[-~–—到至]\s*#?(\d+)\s*\]\s*/;
        var parsed = blocks.map(function (b) {
            var m = b.match(rangeRe);
            return { body: m ? b.replace(m[0], '').trim() : b, from: m ? parseInt(m[1], 10) : NaN, to: m ? parseInt(m[2], 10) : NaN };
        }).filter(function (b) { return b.body; });
        if (parsed.length <= 1) return [one()];
        if (parsed.some(function (b) { return !Number.isFinite(b.from) || !Number.isFinite(b.to); })) {
            tmLog('按事件拆分：有事件块缺少 [事件范围]，退回单条总结', 'warn');
            return [one()];
        }
        parsed.sort(function (a, b) { return a.from - b.from; });
        var cursor = start, out = [];
        for (var i = 0; i < parsed.length; i++) {
            var b = parsed[i], last = i === parsed.length - 1;
            var from = cursor;
            var to = Math.max(from, Math.min(end, b.to));
            if (last) to = end;
            if (to < from) continue;
            var item = tmParseSummaryText(b.body);
            item.range = [from, to];
            out.push(item);
            cursor = to + 1;
            if (cursor > end) break;
        }
        if (out.length <= 1) return [one()];
        if (out.length > limit) {
            tmLog('按事件拆分：模型拆了 ' + out.length + ' 块，超过上限 ' + limit + '，退回单条总结', 'warn');
            return [one()];
        }
        out[0].range[0] = start;
        return out;
    }
    function tmSummaryFieldOpts() {
        var s = SET();
        return {
            growRel: s.sumGrowRel !== false,
            selfGrow: s.sumSelfGrow !== false,
            writeFacts: s.sumFactsOn !== false,
            focus: tmSumFocusTopics(),
            eventSplitMax: Math.max(1, Math.min(5, parseInt(s.eventSplitMax, 10) || 5))
        };
    }
    // 与糯叽叽一致的方括号标记输出格式（每个 [xxx: ...] 单独一行、顶格、不要加 emoji/编号）
    function tmStructuredFormatHint(word, lead, opt) {
        opt = opt || tmSummaryFieldOpts();
        var lines = [];
        if (lead) lines.push(lead);
        if (opt.eventSplit) {
            lines.push('按事件拆分输出。每件真正独立、值得长期记住的事输出一个完整区块，按时间先后排列；最多 ' + (opt.eventSplitMax || 5) + ' 块；连续区块之间用单独一行 `===EVENT===` 分隔。大多数批次只有一件事，不要为了拆而拆；同一件事的延续/余波/情绪后续不拆，寒暄和无关紧要的碎话并进相邻事件。每个区块必须以自己的范围行开头。');
            lines.push('请严格按下面的顺序和标记格式输出；每个 [xxx: ...] 标记必须单独占一行、从行首开始，不要加 emoji、编号或反引号。尖括号/示例文字要替换成真实内容，不要原样照抄。');
        } else {
            lines.push('请严格按下面的顺序和标记格式输出；每个 [xxx: ...] 标记必须单独占一行、从行首开始，不要加 emoji、编号或反引号。尖括号/示例文字要替换成真实内容，不要原样照抄。');
        }
        lines.push('```');
        if (opt.eventSplit) lines.push('[事件范围: 起始编号-结束编号]');
        var wordTxt = String(word || '').replace(/\s+/g, ' ').trim();
        if (wordTxt && !/^约/.test(wordTxt) && !/^[0-9０-９]/.test(wordTxt)) wordTxt = '约 ' + wordTxt;
        if (wordTxt && /^[0-9０-９]/.test(wordTxt) && !/字|词/.test(wordTxt)) wordTxt = '约 ' + wordTxt + ' 字';
        lines.push('<这段剧情的总结正文 — 纯文本，不要包任何括号，不要写日期范围标题，' + (wordTxt || '约 80 字') + '，用与对话相同的语言>');
        lines.push('');
        lines.push('[时间线]');
        lines.push('#N | 谁 | 发生了什么（按时间顺序 1~4 条，N 用上面的 [#N] 绝对编号）');
        lines.push('[/时间线]');
        lines.push('[关键词: 词1, 词2, ...（5~8 个，每个 2~6 字）]');
        lines.push('[属性: importance|emotion|topic1,topic2]');
        lines.push('[悬念: type|content]  OR  [悬念: 无]');
        lines.push('[立场: ...]');
        if (opt.growRel) lines.push('[成长-关系: ...]  OR  [成长-关系: 无]');
        if (opt.selfGrow) lines.push('[成长-自我: ...]  OR  [成长-自我: 无]');
        if (opt.writeFacts) {
            lines.push('[事实: ...]  OR  [事实: 无]');
            lines.push('[事实失效: ...]  OR  [事实失效: 无]');
        }
        lines.push('```');
        if (opt.eventSplit) {
            lines.push('范围规则（严格）：范围编号用上面对话 [#N] 的绝对编号，本批是 #起始～#结束；各块范围必须升序、不重叠、合起来刚好盖满整批：第一块从起始编号开始，最后一块到结束编号结束，后一块紧接着前一块；每个区块里的 [关键词]/[属性]/[悬念]/[立场]/[成长]/[事实] 只描述它自己这件事，不概括整批；整批只有一件事就只输出一个区块（范围覆盖整批），这是很常见的正确答案。');
        }
        lines.push('字段说明：');
        lines.push('1) 正文：只写剧情总结正文，不要写「【总结】」「总结：」之类的标签，不要以单独一行日期范围开头；日期要自然融进句子里。');
        lines.push('2) [时间线]：每行严格用 `#N | 谁 | 发生了什么`，N 是对应消息的绝对编号，谁 写清是「角色名」还是「玩家名」。');
        lines.push('3) [关键词: ...]：5~8 个，每个 2~6 字，覆盖核心人物/事件/地点；双方特有称呼、口头禅、拟声词、共同暗号/物件保留原词；时间感知开启时要把对话里的具体日期写进关键词。');
        lines.push('4) [属性: importance|emotion|topic]: importance 是 1~5（1 纯闲聊，2 有具体话题但无关系影响，3 个人分享/情感交流，4 关系变化/重要约定/冲突，5 里程碑；大多数日常是 1~3，不要虚高）；emotion 只能选一个小写英文：' + TM_SUM_EMOTIONS.join(', ') + '；topics 从固定集合里选 1~3 个中文标签（逗号分隔，不要空格）：' + TM_SUM_TOPICS.join(', ') + (opt.focus.length ? '；另外可用用户指定主题：' + opt.focus.join(', ') : '') + '。中文标签统一用简体（如 学业、计划、回忆、冲突、兴趣、金钱、节日）。');
        lines.push('5) [悬念: type|content]：最多 1 条，默认 [悬念: 无]（大部分剧情都该写「无」）。只有出现具体未解决的问题/未兑现的约定/值得追问的事件时才写；type 只能是「事件」（具体结果要追问）或「感受」（具体未说开的心情），content 3~30 字、第三人称。泛泛的情感余波、想知道对方怎么看/怎么评价这类不要写。');
        lines.push('6) [立场: ...]：角色在这段剧情结束当下对玩家的内心立场，1~2 句、第一人称（「我」=角色本人）。如果前面已给出上一次立场，要渐进更新：保留仍成立的部分，只补这段剧情真正改变的内容；如果立场没有实质变化就写 [立场: 无]，系统会沿用上一次立场，不要写占位话。群聊多位角色时用 `角色A: 内容 || 角色B: 内容`。');
        if (opt.growRel) lines.push('7) [成长-关系: ...]：最多 1 条，25~60 字、第一人称（角色口吻），只写角色对玩家露出的一个很小、可观察的「关系层面行为变化」（例如「依然话少，但开始主动回消息」），必须先承认核心性格不变，不能写成人设崩塌或性格大变；大多数剧情写 [成长-关系: 无]。');
        if (opt.selfGrow) lines.push('8) [成长-自我: ...]：最多 1 条，25~60 字、第一人称；只写角色自己生活/内心柔软表层的小变化（兴趣、日常习惯、近期小压力、小事件），不能涉及玩家，也不能写换工作/搬家/分手/结婚/性格洗白等重大人生或身份改变；没有就写 [成长-自我: 无]。');
        if (opt.writeFacts) lines.push('9) [事实: ...]：只写这段剧情明确说出的、长期有效且具体的客观事实（生日、工作、家人、过敏、真实经历、技能、偏好、带日期的约定），用分号 `;` 分隔，最多 4 条，每条 ≤20 字且在事实里写明主语（user… / 角色名… / 某人的名字，不能只写「他/她」），每条结尾带类别标签 `|cat:user`（关于玩家）、`|cat:bond`（玩家与角色之间：约定、称呼、纪念日、关系里程碑）、`|cat:people`（玩家或角色身边的家人朋友同事宠物等）、`|cat:self`（角色自己说出或做出、以后要保持一致的细节）、`|cat:event`（某天发生的具体事件，必须带日期）。时间感知开启时凡涉及时间都要写绝对日期，不能写「今天/昨天/明天/下周」；时间感知关闭时不要编造日历日期。不要记录游戏身份/角色扮演假设/临时状态/主观感受/正文里已经写过的一次性小事；没有就写 [事实: 无]。如果提供了「已经记住的事实」，不要换个说法重复写；只有本段剧情明确推翻/取消/改变其中某条时，把旧的被推翻事实写进 [事实失效]。');
        if (opt.writeFacts) lines.push('10) [事实失效: ...]：只写被这段剧情明确推翻、取消或替代的旧事实，用分号分隔，最多 3 条，每条 ≤40 字；没有就写 [事实失效: 无]。');
        return lines.join('\n');
    }
    function tmStructuredJsonHint() { return ''; }
    function tmSummarySignature(pov) { return pov ? '（第一人称「我」=玩家；角色用名字或按性别的他/她，绝不混淆）' : '（第三人称：用角色名与玩家名叙述）'; }
    function tmMemoryMetaText(m) {
        if (!m || typeof m !== 'object') return '';
        var parts = [];
        if (m.importance) parts.push('重要度：' + m.importance + '/5');
        if (m.emotion) parts.push('情绪：' + tmEmotionDisplay(m.emotion));
        if (Array.isArray(m.topics) && m.topics.length) parts.push('主题：' + m.topics.join('、'));
        if (Array.isArray(m.threads) && m.threads.length) parts.push('悬念' + (m.threadType ? '（' + (m.threadType === 'event' ? '事件' : '感受') + '）' : '') + '：' + m.threads.join('；'));
        if (Array.isArray(m.timeline) && m.timeline.length) parts.push('时间线：' + m.timeline.join('；'));
        if (m.stance) parts.push('立场：' + m.stance);
        if (m.relGrowth) parts.push('关系成长：' + m.relGrowth);
        if (m.selfGrowth) parts.push('自我成长：' + m.selfGrowth);
        if (Array.isArray(m.facts) && m.facts.length) parts.push('关键事实：' + m.facts.join('；'));
        if (Array.isArray(m.obsoleteFacts) && m.obsoleteFacts.length) parts.push('失效事实：' + m.obsoleteFacts.join('；'));
        return parts.join(' | ');
    }
    function tmMemoryMetaShort(m) {
        if (!m || typeof m !== 'object') return '';
        var bits = [];
        if (m.importance) bits.push('重要度 ' + m.importance + '/5');
        if (m.emotion) bits.push('情绪：' + tmEmotionDisplay(m.emotion));
        if (Array.isArray(m.topics) && m.topics.length) bits.push('主题：' + m.topics.join('、'));
        if (Array.isArray(m.threads) && m.threads.length) bits.push('悬念：' + m.threads.slice(0, 3).join('、'));
        if (m.stance) bits.push('立场 ' + String(m.stance).slice(0, 12) + (String(m.stance).length > 12 ? '…' : ''));
        if (Array.isArray(m.facts) && m.facts.length) bits.push('关键事实 ' + m.facts.length + ' 条');
        if (Array.isArray(m.obsoleteFacts) && m.obsoleteFacts.length) bits.push('失效事实 ' + m.obsoleteFacts.length + ' 条');
        if (m.relGrowth) bits.push('关系成长');
        if (m.selfGrowth) bits.push('自我成长');
        return bits.join(' · ');
    }
    function tmMemoryForPrev(m) {
        var txt = String(m.text || '').trim();
        var meta = tmMemoryMetaText(m);
        var out = (m.kind === 'big' ? '【大总结】' : '【总结】') + txt.slice(0, 650) + (txt.length > 650 ? '……' : '');
        if (meta) out += '\n  结构化信息：' + meta.slice(0, 700);
        if (Array.isArray(m.keywords) && m.keywords.length) out += '\n  关键词：' + m.keywords.slice(0, 10).join('、');
        return out;
    }

    function tmSummaryDateRangeOf(sc, m) {
        try {
            if (Array.isArray(m.range) && sc && Array.isArray(sc.paras) && sc.paras.length) {
                var a = sc.paras[m.range[0] - 1], b = sc.paras[m.range[1] - 1];
                var ta = a && a.ts, tb = b && b.ts;
                if (ta || tb) {
                    var d1 = tmFmtSummaryDate(ta || tb, false), d2 = tmFmtSummaryDate(tb || ta, false);
                    return d1 === d2 ? d1 : (d1 + '→' + d2);
                }
            }
            if (m.ts) return tmFmtSummaryDate(m.ts, false);
        } catch (e) { }
        return '';
    }
    function tmUniqList(arr, cap) {
        var out = [];
        (arr || []).forEach(function (x) {
            var t = String(x == null ? '' : x).trim();
            if (t && out.indexOf(t) < 0) out.push(t);
        });
        return (cap && out.length > cap) ? out.slice(0, cap) : out;
    }
    function tmBuildBigSummaryRequest(sc, items) {
        var s = SET();
        var extra = String(s.sumPromptText || s.sumPromptGlobal || '').trim();
        var ctx = tmSummaryContext(sc, { noPrev: true, noFacts: true });
        var firstPerson = tmWantsFirstPerson(extra);
        var fo = tmSummaryFieldOpts();
        var sys = ctx + '\n\n';
        if (extra) {
            sys += '【用户自定义总结要求｜最高优先级】\n' + extra + '\n（以上要求优先于下面的默认文风与字数要求；但不能改写身份映射、说话人归属、时间事实与结构化字段格式。）\n\n';
        }
        sys += '【大总结任务】\n'
            + '把下面按时间顺序排列的剧情片段（小总结或更早层级的大总结）重组成一篇更凝练、层级更高的大总结（' + (firstPerson ? '正文用第一人称「我」=玩家，角色用名字或按性别的他/她，绝不混淆' : '第三人称：用角色名与玩家名叙述') + '，正文' + sumWordSpec(items.length * 4).replace(/^约\s*/, '约 ') + '）。\n'
            + '组织方式：按「线程 / 主题」组织，而不是按日期流水账罗列——先判断哪些片段属于同一条故事线或主题，同一条线索合并到一起、按时间顺序展开，各线程按首次出现的先后排列；其他零散但值得保留的事可以放在最后的简短段落。\n'
            + '必须保留：关键转折、重要承诺、关系与情感变化、仍然有效的关键事实、未解悬念；删除重复和已被推翻的旧信息，不要只保留最近一段，不要编造未发生的事，不能与世界书或角色人设冲突。\n'
            + '事件状态保真：每个事件、计划、约定、邀请的状态必须与片段一致——片段没说已经发生的计划/约定/邀请仍然是计划，已取消的仍然取消，假设、梦和玩笑不算真实发生；绝不能把不同日期的事并成同一天。\n'
            + '时间保真：片段里提到的具体钟点、星期、日期、期限、约定时间要原文保留并绑定到对应事件；不要以单独一行日期范围标题开头，日期要自然融进叙事。\n'
            + '说话人归属：保留称呼、口头禅、拟声词、共同暗号/物件等原词时写清是谁说的。\n'
            + '输出语言：正文和 [关键词] 使用与对话相同的语言；中文对话统一用简体中文，禁止输出繁体字；英文对话正文用英文；[属性] 和方括号标记本身保持原样（topics 仍用固定中文标签）。\n'
            + '输出格式（严格按此顺序；每个 [xxx: ...] 标记必须单独一行、从行首开始，不要加 emoji 或编号；正文纯文本、不要包任何括号）：\n'
            + '```\n<大总结正文 — 纯文本，用与对话相同的语言>\n\n[关键词: 词1, 词2, ...（5~8 个，每个 2~15 字）]\n[属性: importance|emotion|topic1,topic2]\n```\n'
            + '大总结只输出正文 + [关键词] + [属性]，不要输出 [时间线]/[悬念]/[立场]/[成长]/[事实] 等其他标记。\n'
            + '大总结 [属性]：importance 3~5（体现长期变化，里程碑用 5）；emotion 只能选一个小写英文：' + TM_SUM_EMOTIONS.join(', ') + '；topics 从固定集合选 1~3 个中文标签（逗号分隔、不要空格）：' + TM_SUM_TOPICS.join(', ') + (fo.focus.length ? '；另可用用户指定主题：' + fo.focus.join(', ') : '') + '。\n'
            + '直接按上述格式输出，不要解释，不要输出日历标记。';
        var body = items.map(function (m, i) {
            var lv = m.kind === 'big' ? Math.max(1, parseInt(m.level, 10) || 1) : 0;
            var label = m.kind === 'big' ? ('大总结（第' + lv + '层）') : '小总结';
            var when = tmSummaryDateRangeOf(sc, m);
            var head = '【第 ' + (i + 1) + ' 条 · ' + label + (when ? ' · 日期：' + when : '') + (Array.isArray(m.range) ? ' · 原文第 ' + m.range[0] + '-' + m.range[1] + ' 条' : '') + '】';
            var rich = String(m.text || '').trim();
            if (Array.isArray(m.topics) && m.topics.length) rich += '\n主题：' + m.topics.join(', ');
            if (Array.isArray(m.timeline) && m.timeline.length) rich += '\n时间线：' + m.timeline.join('；');
            if (Array.isArray(m.keywords) && m.keywords.length) rich += '\n关键词：' + m.keywords.join('、');
            if (m.pov === 'user') rich += '\n视角：第一人称（我=玩家）';
            var st = tmMemoryMetaText(m);
            if (st) rich += '\n结构化信息：' + st.slice(0, 700);
            return head + '\n' + rich;
        }).join('\n\n');
        return { sys: sys, body: body };
    }

    async function summarizeRange(sc, start, end) {
        const s = SET();
        const paras = (sc.paras || []).slice(start - 1, end);
        if (!paras.length) { toast('尚无内容可总结'); return 0; }
        const userName = meInfo(sc).name;
        const wordOne = sumWordSpec(paras.length);
        await tmEnsureSummaryWorldBooks();
        sc.promises = tmSyncPromiseLedger(sc, start);
        const ctx = tmSummaryContext(sc, { paras, start, end });
        const extra = String(s.sumPromptText || s.sumPromptGlobal || '').trim();
        const firstPerson = tmWantsFirstPerson(extra);
        const fieldOpts = tmSummaryFieldOpts();
        const fmtOpts = Object.assign({}, fieldOpts, { eventSplit: !!s.eventSplit });
        const perspective = firstPerson
            ? `1. 视角：第一人称，「我」= 玩家「${userName}」；「${(charsOf(sc)[0] && charName(charsOf(sc)[0])) || '角色'}」等 AI 角色用名字或按上面性别的他/她，绝不能把「我」写成角色或互换身份。`
            : `1. 视角：第三人称，用角色名与玩家名叙述，每一句的主语都要清楚，不要用指向不明的「对方/他/她」。`;
        let taskLine;
        if (s.eventSplit) {
            taskLine = `把下面编号 #${start}～#${end} 的线下剧情总结为记忆，并按事件拆分。先通读这段剧情，判断有几件真正独立、值得长期记住的事（1~${fieldOpts.eventSplitMax} 件），分别总结；只有确实是不同的事才拆分，不要为了拆分而硬拆。\n` + tmStructuredFormatHint(sumWordSpec(paras.length, 2), '', fmtOpts);
        } else {
            taskLine = `把下面编号 #${start}～#${end} 的线下剧情压缩成${wordOne}的小结（${firstPerson ? '第一人称「我」= 玩家' : '第三人称'}），并按统一结构提取字段。\n` + tmStructuredFormatHint(wordOne, '', fmtOpts);
        }
        let sys = ctx + '\n\n';
        if (extra) {
            sys += `【用户自定义总结要求｜最高优先级】\n${extra}\n（以上要求优先于下面的默认文风与字数要求；但不能改写身份映射、说话人归属、时间保真、结构化标记格式和日历标记。）\n\n`;
        }
        const focusLine = fieldOpts.focus.length ? '\n- 用户额外关注的主题：' + fieldOpts.focus.join(', ') + '（在 [属性] 的 topics 里可用）。' : '';
        sys += `【总结任务】\n${taskLine}\n\n【通用硬规则】\n`
            + perspective + '\n'
            + `2. 只总结下面编号 #${start}～#${end} 的新剧情；之前的总结已经覆盖前面的消息，绝对不要重复旧总结，也不要总结总结本身；涉及前情时自然承接。\n`
            + `3. 身份绝对不能混淆：玩家「${userName}」是真实用户，AI 角色是角色本人；对话里的「玩家」「AI角色」标签是唯一可靠依据，双方的言行、经历、位置、承诺不要写反，提到时要写清是谁做的。\n`
            + `4. 只保留核心信息、关键话题、情绪转折、重要决定、值得纪念的事件；在字数限制内大胆压缩或省略无关紧要的细节，不要流水账。\n`
            + `5. 保真原声：双方特有的称呼、昵称、口头禅、拟声词（哈哈哈、啵啵啵、嗯嗯等）、共同暗号/玩笑/物件/食物/地点、强调语气（如「老婆老婆老婆」「！！！」）和标记情绪的表情，尽量保留原词并写清是谁说的；压缩的是场景描述和剧情推进，不是双方台词用词。\n`
            + `6. 时间保真（强制，不能压缩掉）：剧情提到的具体钟点（3点/15:00）、星期（周五）、日期（6月20日/明天/后天/下周）、时长、期限、纪念日，必须原词保留并绑定到对应的约定/计划/事件，绝不能把「周五下午3点打给你」压成「约好联系」。时间感知开启时，把「明天/后天」等相对词按对应消息的发生时间换算成明确日期；无法确定就保留原词。时间感知关闭时保留故事自己的时间表述，绝不编造日历日期/年份/钟点。\n`
            + `7. 总结必须与世界书和角色人设一致，不能编造没有发生的事或设定冲突的内容。\n`
            + `8. 结构化字段同样必须来自这段剧情：字段按上面字段说明严格填写；没有的内容写「无」或空，不要编造；已经是「无」的提示词示例不要原样照抄。${focusLine}\n`
            + `9. 正文绝对不要包任何括号；[关键词]/[属性] 等标记必须顶格单独一行，不要加 emoji、序号、加粗或代码围栏。\n`
            + `10. 输出语言：正文、[立场]、[悬念 content]、[事实] 使用与对话相同的语言。中文对话统一用简体中文，禁止输出繁体字；英文对话正文用英文，方括号标记本身保持原样。\n`;
        if (s.eventSplit) {
            sys += `11. 按事件拆分时：每个区块以 [事件范围: 起始-结束] 开头，范围用对话 [#N] 的绝对编号（本批 #${start}～#${end}）；各块范围升序、不重叠、盖满整批（第一块从 #${start} 开始，最后一块到 #${end} 结束，后一块紧接着前一块）；块之间单独一行 ===EVENT===；每块的属性/关键词/立场等只描述它自己那件事。整批只有一件事时只输出一个区块。\n`;
        }
        sys += `\n输出结束后，在所有结构化字段（包括最后的 [事实失效]）之后，最后一行严格按此格式给出剧情成就与恋爱路程（没有就空数组）：\n<<<TM_CALENDAR>>>{"ach":["成就标题"],"love":["恋爱路程事件"]}\nach=这段剧情里值得纪念的剧情成就（如"第一次一起看雪""解开身世之谜"），love=两人关系的关键进展节点（如"第一次告白""确定同居"）。每类最多 3 条，每条 20 字以内。`;
        const body = tmFormatSummaryDialogue(sc, paras, start);
        tmLog(`总结范围 ${start}-${end}（${paras.length} 条 · ${firstPerson ? '第一人称' : '第三人称'}）`);
        const calRes = parseCalEntries(await callAI(sys, body, { temp: 0.3 }));
        const promiseRes = tmParsePromiseClosures(calRes.body);
        const raw = promiseRes.cleaned;
        let events = [];
        if (s.eventSplit) {
            events = tmParseEventSummaries(raw, start, end, fieldOpts.eventSplitMax);
        } else {
            const one = tmParseSummaryText(raw);
            one.range = [start, end];
            events = [one];
        }
        if (!events.length) { toast('摘要生成失败或无新内容'); return 0; }
        const prevStance = tmSceneLatestStance(sc, start);
        if (prevStance) {
            for (let i = events.length - 1; i >= 0; i--) {
                if (!events[i].stance && !events[i]._legacyFormat) {
                    if (i === events.length - 1) events[i].stance = prevStance;
                    break;
                }
                if (events[i].stance) break;
            }
        }
        events.forEach(ev => { if (firstPerson && !ev.pov) ev.pov = 'user'; });
        const c = cfg();
        c.memories = c.memories || [];
        const nowTs = Date.now();
        events.forEach(ev => {
            ev.id = uid(); ev.ts = nowTs;
            c.memories.push({
                id: ev.id, sceneId: sc.id, text: ev.text, keywords: ev.keywords || [],
                timeline: ev.timeline || [], importance: ev.importance || 0, emotion: ev.emotion || '',
                topics: ev.topics || [], threads: ev.threads || [], threadType: ev.threadType || '',
                openThread: ev.openThread || null, stance: ev.stance || '',
                relGrowth: ev.relGrowth || '', selfGrowth: ev.selfGrowth || '',
                facts: ev.facts || [], factCats: ev.factCats || [], obsoleteFacts: ev.obsoleteFacts || [],
                pov: ev.pov || '',
                ts: ev.ts, range: ev.range || [start, end], kind: 'small'
            });
        });
        tmApplyPromiseUpdate(sc, start, promiseRes.closures, events);
        sc.tmNuoState = tmComputeLongState(sc);
        if (promiseRes.closures.length) tmLog('约定核销：' + promiseRes.closures.map(x => x.key + '=' + x.status).join(' / '));
        sc.sumUntil = Math.max(sc.sumUntil || 0, end);
        sc.lastSumTs = Date.now();
        saveCfg(c);
        tmLog(`总结字段：重要度 ${events[0].importance} · 情绪 ${events[0].emotion || '-'} · 主题 ${(events[0].topics || []).join('/') || '-'} · 关键词 ${(events[0].keywords || []).length} 个`);
        toast(`已总结 ${paras.length} 条故事${events.length > 1 ? '，拆成 ' + events.length + ' 条记忆' : ''}`);
        if (sc.shareMemory !== false) writeBackForScene(sc, events);
        // 剧情成就 / 恋爱路程 → 日历（与总结同一次生成，不额外花 API）
        const c0 = charsOf(sc)[0];
        if (c0) {
            if (s.calAchOn !== false) calRes.ach.forEach(t => tmCalWrite(c0.id, Date.now(), '🏆', t));
            if (s.calLoveOn !== false) calRes.love.forEach(t => tmCalWrite(c0.id, Date.now(), '💑', t));
            if (calRes.ach.length || calRes.love.length) tmLog(`日历联动：成就 ${calRes.ach.length} 条 · 路程 ${calRes.love.length} 条`);
        }
        try { await maybeBigSummary(sc); } catch (e) { tmLog('大总结失败: ' + e.message, 'warn'); }
        return events.length;
    }

    function tmFinalizeBigSummary(sc, picks, raw) {
        const c = cfg();
        c.memories = c.memories || [];
        const cleanRaw = parseCalEntries(raw).body;
        const parsed = tmParseSummaryText(cleanRaw);
        const childLevel = picks.reduce((mx, m) => Math.max(mx, m.kind === 'big' ? Math.max(1, parseInt(m.level, 10) || 1) : 0), 0);
        let rStart = 0, rEnd = 0;
        picks.forEach(m => {
            if (!Array.isArray(m.range)) return;
            if (!rStart || m.range[0] < rStart) rStart = m.range[0];
            if (m.range[1] > rEnd) rEnd = m.range[1];
        });
        let big;
        if (parsed._legacyFormat) {
            big = Object.assign({}, parsed, {
                id: uid(), sceneId: sc.id, text: parsed.text || cleanRaw, ts: Date.now(), kind: 'big',
                level: childLevel + 1, sources: picks.map(m => m.id)
            });
            delete big._legacyFormat;
        } else {
            // 糯叽叽同款：大总结只输出正文 + 关键词 + 属性；关键词/主题/时间线/重要度/情绪与子总结聚合
            const kwAll = [], tpAll = [], tlAll = [];
            picks.forEach(m => {
                (m.keywords || []).forEach(x => kwAll.push(x));
                (m.topics || []).forEach(x => tpAll.push(TM_SUM_TOPIC_ALIAS[x] || x));
                (m.timeline || []).forEach(x => tlAll.push(x));
            });
            const bigTopics = tmUniqList((parsed.topics || []).concat(tpAll), 8);
            const maxImp = Math.max(3, Math.min(5, picks.reduce((mx, m) => Math.max(mx, parseInt(m.importance, 10) || 0), parseInt(parsed.importance, 10) || 0)));
            const subEmo = picks.map(m => m.emotion).find(x => x && x !== 'neutral') || '';
            const bigEmo = (parsed.emotion && parsed.emotion !== 'neutral') ? parsed.emotion : (subEmo || parsed.emotion || 'neutral');
            const pov = parsed.pov || (picks.map(m => m.pov).find(x => x === 'user') || '');
            big = Object.assign({}, parsed, {
                id: uid(), sceneId: sc.id, text: parsed.text || cleanRaw, ts: Date.now(), kind: 'big',
                level: childLevel + 1, sources: picks.map(m => m.id),
                keywords: tmUniqList((parsed.keywords || []).concat(kwAll), 16),
                topics: bigTopics, importance: maxImp, emotion: bigEmo,
                timeline: tmUniqList(tlAll, 20),
                threads: [], threadType: '', openThread: null,
                stance: '', relGrowth: '', selfGrowth: '', facts: [], factCats: [], obsoleteFacts: []
            });
            if (pov) big.pov = pov; else delete big.pov;
            delete big._nuoFormat;
        }
        if (rStart && rEnd) big.range = [rStart, rEnd];
        c.memories.push(big);
        picks.forEach(m => { m.merged = big.id; });
        saveCfg(c);
        sc.shareMemory = sc.shareMemory !== false;
        if (sc.shareMemory) writeBackForScene(sc, [{ text: big.text }]);
        return big;
    }
    async function maybeBigSummary(sc) {
        const s = SET();
        if (!s.bigAuto) return;
        const basis = s.bigBasis || 'count';
        const every = Math.max(2, parseInt(s.bigEvery) || 5);
        const mem = cfg().memories || [];
        const all = mem.filter(m => m && m.sceneId === sc.id && !m.excluded && String(m.text || '').trim());
        const idSet = new Set(all.map(m => m.id));
        /* 可参与二次总结的条目：没有被并入其他现存大总结的顶层总结（包含旧的大总结，所以支持多层递归） */
        const top = all.filter(m => !m.merged || !idSet.has(m.merged))
            .sort((a, b) => {
                const ra = Array.isArray(a.range) ? (a.range[0] || 0) : 0;
                const rb = Array.isArray(b.range) ? (b.range[0] || 0) : 0;
                return (ra - rb) || ((a.ts || 0) - (b.ts || 0));
            });
        let picks = [];
        if (basis === 'count') {
            if (top.length < every) { tmLog('未达二次总结条数：' + top.length + '/' + every); return; }
            picks = top;
        } else if (basis === 'day' || basis === '12h') {
            const period = basis === 'day' ? 24 : 12;
            const dayStart = tmDayStartHour(s);
            const nowBucket = tmSummaryBucketStart(Date.now(), dayStart, period);
            picks = top.filter(m => m.ts && tmSummaryBucketStart(m.ts, dayStart, period) < nowBucket);
            if (picks.length < 2) { tmLog('未达二次总结时间条件：可合并 ' + picks.length + ' 条'); return; }
            tmLog('二次总结按' + (basis === 'day' ? '天' : '12小时') + '合并 ' + picks.length + ' 条');
        } else {
            return;
        }
        tmLog('自动合成大总结（' + picks.length + ' 条）');
        await tmEnsureSummaryWorldBooks();
        const req = tmBuildBigSummaryRequest(sc, picks);
        const raw = String(await callAI(req.sys, req.body, { temp: 0.3 }) || '').trim();
        if (!raw) return;
        const big = tmFinalizeBigSummary(sc, picks, raw);
        tmLog('大总结完成（第' + big.level + '层 · 关键词 ' + (big.keywords || []).length + ' 个 · 主题 ' + (big.topics || []).join('/') + '）');
    }

    async function maybeAutoSummary(sc) {
        const s = SET();
        if (!sc || generating) return;
        if (s.memMode === 'off' || s.autoSummaryOn === false) return;
        const total = (sc.paras || []).length;
        const basis = s.sumBasis || 'count';
        const start = (sc.sumUntil || 0) + 1;
        const end = total;
        try {
            if (basis === 'count') {
                const every = Math.max(2, parseInt(s.autoSummaryEvery) || 12);
                const rounds = tmSummaryRoundCount(sc.paras, sc.sumUntil || 0, total);
                if (rounds < every) { tmLog('未达自动总结轮数：' + rounds + '/' + every); return; }
                await summarizeRange(sc, start, end);
            } else if (basis === 'day' || basis === '12h') {
                const period = basis === 'day' ? 24 : 12;
                const dayStart = tmDayStartHour(s);
                const firstTs = tmFirstUnsummarizedTs(sc.paras, sc.sumUntil || 0);
                if (!firstTs || end < start) return;
                const firstBucket = tmSummaryBucketStart(firstTs, dayStart, period);
                const nowBucket = tmSummaryBucketStart(Date.now(), dayStart, period);
                if (firstBucket >= nowBucket) return;
                await summarizeRange(sc, start, end);
            }
        } catch (e) {
            tmLog('自动总结失败: ' + e.message, 'warn');
        }
    }

    // ---------- 总结：范围 / 记录 / 排除 ----------
    function openRangeSumModal() {
        const sc = curScene();
        if (!sc) { toast('请先选择分页'); return; }
        const total = (sc.paras || []).length;
        const last = sc.sumUntil || 0;
        const m = sfModal(`<div class="tm-modal-title">选择范围</div>
            <div style="font-size:12px;color:#888;text-align:center;margin-bottom:6px">格式：起始-结束 · 当前共 ${total} 条${last ? ' · 上次总结到：第 ' + last + ' 条' : ''}</div>
            <input class="tm-field-input" id="tm-sum-range" placeholder="例如：${Math.min(last + 1, Math.max(1, total))}-${total}">
            <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn primary" data-a="ok">总结</button></div>`);
        m.addEventListener('click', async e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                const v = (m.querySelector('#tm-sum-range').value || '').trim();
                const mm = v.match(/^(\d+)\s*-\s*(\d+)$/);
                if (!mm) { toast('格式错误，请使用「起始-结束」格式'); return; }
                let st = parseInt(mm[1]), ed = parseInt(mm[2]);
                if (!(st >= 1 && ed <= total && st < ed)) { toast('范围无效（起始 ≥ 1，结束 ≤ ' + total + '，起始 < 结束）'); return; }
                m.remove();
                toast('总结中...');
                try { await summarizeRange(sc, st, ed); }
                catch (err) { tmLog('手动总结失败: ' + err.message, 'error'); toast('总结失败: ' + err.message); }
            }
        });
        setTimeout(() => { const inp = m.querySelector('#tm-sum-range'); if (inp && !inp.value) inp.value = `${Math.min(last + 1, Math.max(1, total))}-${total}`; }, 50);
    }

    let recSel = new Set();
    function openSummaryRecords() {
        const sc = curScene();
        if (!sc) { toast('请先选择分页'); return; }
        const list = sceneSummaries(sc);
        recSel = new Set();
        const m = document.createElement('div');
        m.className = 'tm-modal';
        let manage = false;
        const render = () => {
            const longSt = tmComputeLongState(sc);
            const stateHtml = (longSt.stance || longSt.relGrowth.length || longSt.selfGrowth.length)
                ? `<div class="tm-long-card" style="margin:0 0 8px;padding:8px 10px;border:1px solid #e6e8ec;border-radius:10px;background:#fafafa">
                    <div style="font-size:12px;font-weight:600;color:#555;margin-bottom:4px">角色长期状态（每次总结后自动更新）</div>
                    ${longSt.stance ? `<div class="tm-rec-kw">当前立场：${esc(longSt.stance)}</div>` : ''}
                    ${longSt.relGrowth.length ? `<div class="tm-rec-kw">关系成长：${esc(longSt.relGrowth.slice(-3).join(' → '))}</div>` : ''}
                    ${longSt.selfGrowth.length ? `<div class="tm-rec-kw">自我成长：${esc(longSt.selfGrowth.slice(-3).join(' → '))}</div>` : ''}
                </div>` : '';
            const rows = list.map(x => {
                const mergedTag = x.kind === 'big' ? '<span class="tm-rec-tag big">大总结</span>' : (x.merged ? '<span class="tm-rec-tag">已合併</span>' : '');
                const metaLine = tmMemoryMetaShort(x);
                return `<div class="tm-rec-row${recSel.has(x.id) ? ' sel' : ''}${x.merged ? ' merged' : ''}" data-rid="${x.id}">
                    ${manage ? '<span class="tm-page-check"></span>' : ''}
                    <div class="tm-rec-text">${esc(x.text)}${x.keywords && x.keywords.length ? `<div class="tm-rec-kw">${x.keywords.map(k => '#' + esc(k)).join(' ')}</div>` : ''}${metaLine ? `<div class="tm-rec-kw">${esc(metaLine)}</div>` : ''}${x.timeline && x.timeline.length ? `<div class="tm-rec-kw">时间线：${x.timeline.map(t => esc(t)).join('；')}</div>` : ''}${x.stance ? `<div class="tm-rec-kw">立场：${esc(x.stance)}</div>` : ''}${x.relGrowth ? `<div class="tm-rec-kw">关系成长：${esc(x.relGrowth)}</div>` : ''}${x.selfGrowth ? `<div class="tm-rec-kw">自我成长：${esc(x.selfGrowth)}</div>` : ''}${x.threads && x.threads.length ? `<div class="tm-rec-kw">悬念${x.threadType ? '（' + (x.threadType === 'event' ? '事件' : '感受') + '）' : ''}：${x.threads.map(t => esc(t)).join('；')}</div>` : ''}${x.facts && x.facts.length ? `<div class="tm-rec-kw">关键事实：${x.facts.map(t => esc(t)).join('；')}</div>` : ''}${x.obsoleteFacts && x.obsoleteFacts.length ? `<div class="tm-rec-kw">失效事实：${x.obsoleteFacts.map(t => esc(t)).join('；')}</div>` : ''}</div>
                    <div class="tm-page-meta">${mergedTag} ${x.range ? '第 ' + x.range[0] + '-' + x.range[1] + ' 条 · ' : ''}${dateShort()}</div>
                    ${!manage ? `<div class="tm-rec-actions"><button data-edit="${x.id}">编辑</button><button data-del="${x.id}" class="danger">删除</button></div>` : ''}
                </div>`;
            }).join('');
            m.querySelector('.tm-rec-body').innerHTML = stateHtml + (rows || '<div class="tm-session-empty">尚无总结记录</div>');
            m.querySelector('#tm-rec-title').textContent = '总结记录';
            const cntEl = m.querySelector('#tm-rec-count');
            if (cntEl) cntEl.textContent = `共 ${list.length} 条总结`;
            m.querySelector('#tm-rec-manage').textContent = manage ? '取消多选' : '多选';
            m.querySelector('#tm-rec-batch').style.display = manage ? 'flex' : 'none';
            bind();
        };
        const bind = () => {
            const body = m.querySelector('.tm-rec-body');
            body.querySelectorAll('.tm-rec-row').forEach(r => {
                r.onclick = e => {
                    const id = r.dataset.rid;
                    if (e.target.closest('[data-edit]')) {
                        const item = list.find(x => x.id === id);
                        const em = sfModal(`<div class="tm-modal-title">编辑总结</div>
                            <textarea class="tm-textarea" id="tm-rec-edit" rows="5">${esc(item.text)}</textarea>
                            <input class="tm-field-input" id="tm-rec-kw" placeholder="关键词1, 关键词2, ..." value="${esc((item.keywords || []).join(', '))}" style="margin-top:6px">
                            <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn primary" data-a="ok">保存</button></div>`);
                        em.addEventListener('click', ev => {
                            if (ev.target.closest('[data-a="c"]') || ev.target === em) { em.remove(); return; }
                            if (ev.target.closest('[data-a="ok"]')) {
                                const c = cfg();
                                const item2 = c.memories.find(x => x.id === id);
                                if (item2) {
                                    item2.text = em.querySelector('#tm-rec-edit').value.trim();
                                    item2.keywords = em.querySelector('#tm-rec-kw').value.split(/[,，、]/).map(x => x.trim()).filter(Boolean);
                                    saveCfg(c);
                                    if (sc.shareMemory !== false) writeBackForScene(sc);
                                }
                                em.remove(); render();
                            }
                        });
                        return;
                    }
                    if (e.target.closest('[data-del]')) {
                        const c = cfg();
                        const item = c.memories.find(x => x.id === id);
                        if (item && item.kind === 'big' && item.sources) {
                            item.sources.forEach(sid => { const sm = c.memories.find(x => x.id === sid); if (sm) delete sm.merged; });
                        }
                        c.memories.forEach(x => {
                            if (x && x.kind === 'big' && Array.isArray(x.sources)) x.sources = x.sources.filter(sid => sid !== id);
                        });
                        c.memories = c.memories.filter(x => x.id !== id);
                        saveCfg(c);
                        if (sc.shareMemory !== false) writeBackForScene(sc);
                        const idx = list.findIndex(x => x.id === id);
                        if (idx >= 0) list.splice(idx, 1);
                        render();
                        return;
                    }
                    if (manage) {
                        if (recSel.has(id)) recSel.delete(id); else recSel.add(id);
                        r.classList.toggle('sel', recSel.has(id));
                        m.querySelector('#tm-rec-batch-merge').textContent = '合并 (' + recSel.size + ')';
                        m.querySelector('#tm-rec-batch-del').textContent = '删除 (' + recSel.size + ')';
                    }
                };
            });
        };
        m.innerHTML = `<div class="tm-modal-sheet" style="max-height:82vh;display:flex;flex-direction:column">
            <div class="tm-modal-title" id="tm-rec-title">总结记录</div>
            <div id="tm-rec-count" style="font-size:12px;color:#8a8f98;text-align:center;margin:-2px 0 8px">共 0 条总结</div>
            <div style="display:flex;gap:8px;justify-content:center;margin-bottom:6px">
                <button class="tm-pill-btn" id="tm-rec-add">手动添加</button>
                <button class="tm-pill-btn" id="tm-rec-manage">多选</button>
            </div>
            <div class="tm-rec-body" style="overflow-y:auto;flex:1"></div>
            <div class="tm-modal-actions" id="tm-rec-batch" style="display:none">
                <button class="tm-btn plain" id="tm-rec-batch-merge">合并 (0)</button>
                <button class="tm-btn danger" id="tm-rec-batch-del">删除 (0)</button>
            </div>
            <div class="tm-modal-actions"><button class="tm-btn plain" data-a="close">关闭</button></div>
        </div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="close"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('#tm-rec-manage')) { manage = !manage; recSel.clear(); render(); return; }
            if (e.target.closest('#tm-rec-add')) {
                const am = sfModal(`<div class="tm-modal-title">手动添加总结</div>
                    <textarea class="tm-textarea" id="tm-rec-add-text" rows="5" placeholder="输入这条记忆的内容…"></textarea>
                    <input class="tm-field-input" id="tm-rec-add-kw" placeholder="关键词1, 关键词2, ..." style="margin-top:6px">
                    <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn primary" data-a="ok">保存</button></div>`);
                am.addEventListener('click', ev => {
                    if (ev.target.closest('[data-a="c"]') || ev.target === am) { am.remove(); return; }
                    if (ev.target.closest('[data-a="ok"]')) {
                        const txt = am.querySelector('#tm-rec-add-text').value.trim();
                        if (!txt) { am.remove(); return; }
                        const c = cfg();
                        c.memories = c.memories || [];
                        c.memories.push({
                            id: uid(), sceneId: sc.id, text: txt, kind: 'small', manual: true,
                            keywords: am.querySelector('#tm-rec-add-kw').value.split(/[,，、]/).map(x => x.trim()).filter(Boolean),
                            ts: Date.now()
                        });
                        saveCfg(c);
                        list.push(c.memories[c.memories.length - 1]);
                        am.remove(); render();
                        if (sc.shareMemory !== false) writeBackForScene(sc, [{ text: txt }]);
                    }
                });
                return;
            }
            if (e.target.closest('#tm-rec-batch-del')) {
                if (!recSel.size) return;
                const c = cfg();
                const delIds = new Set(recSel);
                c.memories.forEach(x => {
                    if (!x || x.kind !== 'big' || !Array.isArray(x.sources)) return;
                    if (delIds.has(x.id)) {
                        x.sources.forEach(sid => { const sm = c.memories.find(y => y.id === sid); if (sm) delete sm.merged; });
                    } else {
                        x.sources = x.sources.filter(sid => !delIds.has(sid));
                    }
                });
                c.memories = c.memories.filter(x => !recSel.has(x.id));
                saveCfg(c);
                if (sc.shareMemory !== false) writeBackForScene(sc);
                recSel.forEach(id => { const i = list.findIndex(x => x.id === id); if (i >= 0) list.splice(i, 1); });
                recSel.clear(); render(); toast('已删除');
                return;
            }
            if (e.target.closest('#tm-rec-batch-merge')) {
                if (recSel.size < 2) { toast('至少需要 2 条总结才能合并'); return; }
                const selAll = list.filter(x => recSel.has(x.id));
                const selIds = new Set(selAll.map(x => x.id));
                /* 如果同时选了一个大总结和它下面的子总结，只把大总结带到上一层，避免同一个子总结挂两个父级 */
                const selItems = selAll.filter(x => {
                    let p = x.merged;
                    while (p) {
                        if (selIds.has(p)) return false;
                        const pm = (cfg().memories || []).find(y => y.id === p);
                        p = pm && pm.merged;
                    }
                    return true;
                });
                if (selItems.length < 2) { toast('至少需要 2 条互不包含的总结才能合并'); return; }
                toast('合并中...');
                tmEnsureSummaryWorldBooks().then(() => {
                    const req = tmBuildBigSummaryRequest(sc, selItems);
                    return callAI(req.sys, req.body, { temp: 0.3 });
                }).then(raw => {
                    raw = String(raw || '').trim();
                    if (!raw) { toast('合併生成為空'); return; }
                    tmFinalizeBigSummary(sc, selItems, raw);
                    recSel.clear();
                    list.splice(0, list.length, ...sceneSummaries(sc));
                    render();
                    toast('已合并');
                }).catch(err => toast('合并失败: ' + err.message));
                return;
            }
        });
        render();
    }

    function openExcludeMgr() {
        const sc = curScene();
        if (!sc) { toast('请先选择分页'); return; }
        const paras = sc.paras || [];
        const sel = new Set();
        const m = document.createElement('div');
        m.className = 'tm-modal tm-exc-modal';
        const render = () => {
            m.querySelector('.tm-exc-body').innerHTML = paras.length ? paras.map((p, i) => `
                <div class="tm-rec-row${p.excluded ? ' merged' : ''}${sel.has(p.id) ? ' sel' : ''}" data-pid="${p.id}">
                    <span class="tm-page-check"></span>
                    <div class="tm-rec-text">${esc((p.text || '').slice(0, 90))}${(p.text || '').length > 90 ? '…' : ''}</div>
                    <div class="tm-page-meta">第 ${i + 1} 条 · ${p.role === 'user' ? '用户' : 'AI'}${p.excluded ? ' · 已排除' : ''}</div>
                </div>`).join('') : '<div class="tm-session-empty">此分页没有内容</div>';
            m.querySelector('#tm-exc-count').textContent = '已选 ' + sel.size + ' 项';
        };
        m.innerHTML = `<div class="tm-modal-sheet" style="max-height:82vh;display:flex;flex-direction:column">
            <div class="tm-modal-title">批量排除旧剧情 <span id="tm-exc-count" style="font-size:12px;color:#999"></span></div>
            <div style="font-size:11px;color:#999;text-align:center">勾选的整段旧剧情不再送给 AI，可随时还原</div>
            <div class="tm-exc-body" style="overflow-y:auto;flex:1;margin:8px 0"></div>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="restore">还原所选</button>
                <button class="tm-btn primary" data-a="exclude">排除所选</button>
                <button class="tm-btn plain" data-a="close">关闭</button>
            </div>
        </div>`;
        document.body.appendChild(m);
        m.querySelector('.tm-exc-body').addEventListener('click', e => {
            const r = e.target.closest('.tm-rec-row');
            if (!r) return;
            const pid = r.dataset.pid;
            if (sel.has(pid)) sel.delete(pid); else sel.add(pid);
            r.classList.toggle('sel', sel.has(pid));
            m.querySelector('#tm-exc-count').textContent = '已选 ' + sel.size + ' 项';
        });
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="close"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="exclude"]') || e.target.closest('[data-a="restore"]')) {
                const exclude = !!e.target.closest('[data-a="exclude"]');
                if (!sel.size) return;
                const c = cfg();
                const sc2 = c.scenes.find(x => x.id === sc.id);
                let n = 0;
                (sc2.paras || []).forEach(p => { if (sel.has(p.id)) { p.excluded = exclude; n++; } });
                saveCfg(c);
                render();
                toast(exclude ? '已排除 ' + n + ' 条剧情' : '已还原 ' + n + ' 条剧情');
            }
        });
        render();
    }

    // ---------- 分页记录抽屉（复刻 tm-session-browser） ----------
    function openDrawer() {
        drawerState.manage = false; manageSel.clear();
        renderDrawer();
        document.getElementById('tm-drawer').style.display = 'flex';
    }
    function closeDrawer() { document.getElementById('tm-drawer').style.display = 'none'; }

    const DKIND = {
        normal: { label: '分页', chip: '' },
        observe: { label: '旁观分页', chip: D.moon },
        story: { label: '剧情分页', chip: D.leaf }
    };

// ---------- 顶栏：角色 / 身份 选择（从顶栏下方展开的面板，不弹窗） ----------
    const TM_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>';
    let paneItems = [], paneOnOk = null;
    let paneState = { kind: 'char', mode: 'solo', q: '', cur: new Set() };

    function closePicker() {
        const p = document.getElementById('tm-pane');
        if (p) { p.style.display = 'none'; p.innerHTML = ''; }
        paneOnOk = null;
    }

    function paneRowHtml(it) {
        const on = paneState.cur.has(String(it.id));
        const av = it.avatar
            ? `<img loading="lazy" decoding="async" class="tm-pane-av" src="${esc(it.avatar)}" alt="">`
            : `<span class="tm-pane-av tm-pane-av-fb">${esc(((it.name || '?').slice(0, 1)))}</span>`;
        return `<button class="tm-pane-row${on ? ' on' : ''}" data-id="${esc(it.id)}">
            <span class="tm-pane-bar"></span>
            ${av}
            <span class="tm-pane-info">
                <span class="tm-pane-name">${esc(it.name)}</span>
                <span class="tm-pane-sub">${esc(it.sub || '')}</span>
            </span>
            <span class="tm-pane-check">${on ? TM_CHECK : ''}</span>
        </button>`;
    }

    function renderPane() {
        const p = document.getElementById('tm-pane');
        if (!p) return;
        const isChar = paneState.kind === 'char';
        const q = paneState.q.trim();
        const items = paneItems.filter(it => !q || (it.name || '').includes(q) || (it.sub || '').includes(q));
        p.innerHTML = `
            ${isChar ? `<div class="tm-pane-segwrap">
                <div class="tm-seg${paneState.mode === 'multi' ? ' multi' : ''}">
                    <span class="tm-seg-thumb"></span>
                    <button class="tm-seg-btn${paneState.mode === 'solo' ? ' on' : ''}" data-a="seg" data-m="solo">单人</button>
                    <button class="tm-seg-btn${paneState.mode === 'multi' ? ' on' : ''}" data-a="seg" data-m="multi">多人</button>
                </div>
            </div>` : `<div class="tm-pane-topgap"></div>`}
            <div class="tm-pane-search">
                <span class="tm-pane-mag"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg></span>
                <input id="tm-pane-q" placeholder="${isChar ? '搜索角色...' : '搜索身份...'}" value="${esc(paneState.q)}">
            </div>
            <div class="tm-pane-list">${items.map(paneRowHtml).join('') || `<div class="tm-pane-empty">没有匹配的${isChar ? '角色' : '身份'}</div>`}</div>
            ${isChar && paneState.mode === 'multi' ? `<div class="tm-pane-foot">
                <button class="tm-pane-ok" data-a="ok"${paneState.cur.size ? '' : ' disabled style="opacity:.35"'}>完成${paneState.cur.size ? '（' + paneState.cur.size + '）' : ''}</button>
            </div>` : ''}`;
        p.style.display = 'flex';
        const qEl = p.querySelector('#tm-pane-q');
        if (qEl) {
            qEl.addEventListener('input', () => {
                paneState.q = qEl.value;
                const kw = qEl.value.trim();
                p.querySelectorAll('.tm-pane-row').forEach(r => {
                    const it = paneItems.find(x => String(x.id) === r.dataset.id) || {};
                    const hit = !kw || (it.name || '').includes(kw) || (it.sub || '').includes(kw);
                    r.style.display = hit ? '' : 'none';
                });
            });
        }
        p.onclick = e => {
            const a = e.target.closest('[data-a]');
            if (a) {
                if (a.dataset.a === 'close') { closePicker(); return; }
                if (a.dataset.a === 'seg') {
                    const mode = a.dataset.m;
                    if (mode === paneState.mode) return;
                    paneState.mode = mode;
                    if (mode === 'solo' && paneState.cur.size > 1) paneState.cur = new Set([[...paneState.cur][0]]);
                    renderPane();
                    return;
                }
                if (a.dataset.a === 'ok') {
                    if (paneState.cur.size && paneOnOk) paneOnOk([...paneState.cur]);
                    return;
                }
            }
            const row = e.target.closest('.tm-pane-row');
            if (!row) return;
            const id = row.dataset.id;
            if (paneState.kind === 'char' && paneState.mode === 'multi') {
                if (paneState.cur.has(id)) paneState.cur.delete(id); else paneState.cur.add(id);
                renderPane();
                return;
            }
            if (paneOnOk) paneOnOk([id]);
        };
    }

    function openPane(kind, items, curIds, onOk) {
        const p = document.getElementById('tm-pane');
        if (!p) return;
        const header = document.querySelector('#tmoment-screen .tm-header');
        p.style.top = (header ? Math.round(header.getBoundingClientRect().height) : 64) + 'px';
        paneItems = items || [];
        paneOnOk = onOk;
        paneState = {
            kind,
            mode: kind === 'char' && (curIds || []).length > 1 ? 'multi' : 'solo',
            q: '',
            cur: new Set((curIds || []).map(String))
        };
        renderPane();
    }

    function recentChar() {
        const cs = (typeof db !== 'undefined' && db.characters ? db.characters : []).filter(c => !c.altOf);
        if (!cs.length) return null;
        let best = cs[0], bestT = -1;
        cs.forEach(c => {
            const h = c.history || [];
            const last = h[h.length - 1];
            let t = (last && (last.timestamp || last.time)) || c.lastUserMessageTimestamp || 0;
            if (!t && c.archives && c.archives.length) {
                t = c.archives.reduce((m, a) => Math.max(m, a.updatedAt || 0), 0);
            }
            if (t >= bestT) { bestT = t; best = c; }
        });
        return best;
    }

    // ---------- 单人分页自动完结 ----------
    function tmSoloAutoMode() {
        const v = SET().soloAutoComplete;
        return (v === 'multi' || v === 'leave') ? v : 'off';
    }
    function tmIsCompletableSolo(sc) {
        if (!sc) return false;
        const ids = (sc.charIds || []).filter(Boolean);
        if (ids.length !== 1) return false;
        if (sc.finished) return false;
        if (sceneKind(sc) === 'observe' || sceneKind(sc) === 'story') return false;
        return true;
    }
    /* 完结一个单页：先总结还没总结的部分并写进记忆，再标记完结。失败时不阻断切换。 */
    async function tmCompleteSoloScene(sc, opt) {
        if (!tmIsCompletableSolo(sc)) return false;
        opt = opt || {};
        const total = (sc.paras || []).length;
        const start = (sc.sumUntil || 0) + 1;
        if (total >= start && total > 0) {
            if (opt.toast !== false) toast('正在总结并完结本页…');
            try { await summarizeRange(sc, start, total); }
            catch (e) { tmLog('自动完结总结失败: ' + e.message, 'warn'); if (opt.toast !== false) toast('总结失败，仅完结本页：' + e.message); }
        }
        sc.finished = true;
        sc.finishedAt = Date.now();
        sc.autoCompleted = true;
        sc.updatedAt = Date.now();
        saveCfg(cfg());
        try { if (sc.shareMemory !== false) tmSyncSceneJournals(sc); } catch (e) { }
        return true;
    }
    function tmNewSoloPageAfter(oldScene) {
        const c = cfg();
        const ch = getChar(((oldScene && oldScene.charIds) || [])[0]);
        const nm = (ch && charName(ch)) || (oldScene && oldScene.name) || '新分页';
        const ns = {
            id: uid(), name: nm + ' · ' + dateShort(), kind: 'normal', mode: 'solo',
            charIds: (oldScene.charIds || []).slice(), opening: '', paras: [],
            myName: oldScene.myName || '', myAvatar: oldScene.myAvatar || '', myPersona: oldScene.myPersona || '',
            createdAt: Date.now(), updatedAt: Date.now(), shareMemory: true, sumUntil: 0
        };
        c.scenes = c.scenes || [];
        c.scenes.push(ns);
        c.lastSceneId = ns.id;
        saveCfg(c);
        curSceneId = ns.id;
        return ns;
    }

    function openCharPicker() {
        const cs = (typeof db !== 'undefined' && db.characters ? db.characters : []).filter(c => !c.altOf);
        if (!cs.length) { toast('还没有角色'); return; }
        const sc = curScene();
        const curIds = sc && (sc.charIds || []).length ? sc.charIds.slice() : [(recentChar() || {}).id].filter(Boolean);
        openPane('char', cs.map(c => ({
            id: c.id,
            name: charName(c),
            sub: (c.persona || c.remarkName || '').replace(/\s+/g, ' ').slice(0, 60),
            avatar: c.avatar || c.avatarUrl || ''
        })), curIds, ids => {
            if (paneState.mode === 'multi') applyChars(ids);
            else switchChar(ids[0]);
        });
    }

    async function applyChars(ids) {
        const cs = (ids || []).map(getChar).filter(Boolean);
        const sc = curScene();
        closePicker();
        if (!cs.length) return;
        const autoMode = tmSoloAutoMode();
        if (sc && (sc.charIds || []).length === 1 && cs.length > 1 && (autoMode === 'multi' || autoMode === 'leave') && tmIsCompletableSolo(sc) && (sc.paras || []).length) {
            const done = await tmCompleteSoloScene(sc);
            if (done) {
                const c = cfg();
                const old = sc;
                const nm = cs.map(charName).join('、') + ' 的线下';
                const ns = {
                    id: uid(), name: nm, kind: 'normal', mode: 'solo',
                    charIds: cs.map(x => x.id), opening: '', paras: [],
                    myName: old.myName || '', myAvatar: old.myAvatar || '', myPersona: old.myPersona || '',
                    createdAt: Date.now(), updatedAt: Date.now(), shareMemory: true, sumUntil: 0
                };
                c.scenes = c.scenes || [];
                c.scenes.push(ns);
                c.lastSceneId = ns.id;
                saveCfg(c);
                curSceneId = ns.id;
                renderTop(); renderStory();
                toast('已完结上一页，新开多人分页');
                return;
            }
        }
        if (sc && (sc.charIds || []).length === 1 && cs.length === 1 && sc.charIds[0] !== cs[0].id && autoMode === 'leave' && tmIsCompletableSolo(sc) && (sc.paras || []).length) {
            await tmCompleteSoloScene(sc);
            await switchChar(cs[0].id);
            return;
        }
        if (sc && (sc.charIds || []).length > 1 && cs.length === 1) {
            const nm = charName(cs[0]);
            if (!confirm(`移除后只剩「${nm}」，要转为和 TA 的单人线下吗？\n（多人剧情不会自动总结，需要的话先去总结页手动总结一次）`)) return;
            toast(`已转为和 ${nm} 的单人线下`);
        }
        if (!sc) {
            createScene({ name: charName(cs[0]) + ' 的线下', kind: 'normal', charIds: cs.map(c => c.id), opening: '' });
            renderTop();
            return;
        }
        sc.charIds = cs.map(c => c.id);
        sc.updatedAt = Date.now();
        saveCfg();
        renderTop(); renderStory();
        toast(cs.length > 1 ? '已切到多人：' + cs.map(charName).join('、') : '已切换到 ' + charName(cs[0]));
    }

    async function switchChar(id) {
        const c = getChar(id);
        if (!c) return;
        closePicker();
        const cur = curScene();
        const curIds = cur ? (cur.charIds || []) : [];
        if (cur && curIds.length === 1 && curIds[0] === id && !cur.finished) {
            renderTop(); renderStory();
            toast('已切换到 ' + charName(c));
            return;
        }
        if (cur && curIds.length === 1 && curIds[0] !== id && tmSoloAutoMode() === 'leave' && tmIsCompletableSolo(cur) && (cur.paras || []).length) {
            await tmCompleteSoloScene(cur);
        }
        const scenes = (cfg().scenes || []).slice();
        const solo = scenes.filter(s => (s.charIds || []).length === 1 && s.charIds[0] === id && s.kind !== 'observe' && !s.finished)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        const any = scenes.filter(s => (s.charIds || []).includes(id) && s.kind !== 'observe' && !s.finished)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        const target = solo[0] || any[0];
        if (target) {
            if (target.id === curSceneId) { renderTop(); renderStory(); toast('已切换到 ' + charName(c)); return; }
            curSceneId = target.id;
            renderTop(); renderStory();
            toast('已切换到 ' + charName(c));
            return;
        }
        const d = new Date();
        createScene({
            name: `${d.getMonth() + 1}/${d.getDate()} ${charName(c)}`,
            kind: 'normal', charIds: [id], opening: '', seed: true
        });
        renderTop();
        toast('已为 ' + charName(c) + ' 新建分页');
    }

    function autoOpeningText(c) {
        const nm = c ? charName(c) : 'TA';
        const raw = String((c && (c.firstMessage || c.greeting)) || '').trim();
        const line = (raw ? raw.split('\n')[0] : '……你来了。').replace(/^「|」$/g, '').slice(0, 60);
        return `${nm} 抬起头，目光在你身上停了片刻。\n「${line}」`;
    }

    function openUserPicker() {
        const sc = curScene();
        const c0 = sc ? charsOf(sc)[0] : recentChar();
        const items = [];
        if (c0) items.push({ id: '__char', name: c0.myName || '我', sub: c0.myRemarkName || '当前角色下的你', avatar: c0.myAvatar || '' });
        (db.myPersonaPresets || []).forEach(p => items.push({
            id: p.id, name: p.name || '未命名',
            sub: (p.persona || '').replace(/\s+/g, ' ').slice(0, 60) || '人设面具',
            avatar: p.avatar || '', persona: p.persona || ''
        }));
        if (!items.length) items.push({ id: '__self', name: '我', sub: '默认身份', avatar: '' });
        const curName = (sc && sc.myName) || '';
        let hit = curName ? items.find(i => i.name === curName) : null;
        if (!hit && db.activePersonaId) hit = items.find(i => i.id === db.activePersonaId);
        hit = hit || items[0];
        openPane('user', items, [hit.id], ids => switchPersona(ids[0]));
    }

    function switchPersona(id) {
        const it = paneItems.find(x => x.id === id) || null;
        const sc = curScene();
        closePicker();
        if (!sc) { toast('先建一个分页再换身份'); return; }
        if (it) {
            sc.myName = it.name;
            sc.myAvatar = it.avatar || '';
            sc.myPersona = it.persona || '';
        }
        sc.updatedAt = Date.now();
        saveCfg();
        renderTop();
        toast('身份已切换：' + (it ? it.name : '我'));
    }
    function renderDrawer() {
        const body = document.getElementById('tm-drawer-body');
        if (!body) return;
        const st = drawerState;
        const tools = `
            <span class="tm-pager-guard" hidden></span><button class="tm-btn-icon" id="tm-pd-star" title="划线收藏" style="${st.view === 'favs' ? 'opacity:1;color:#e6a000' : ''}"><svg width="18" height="18" viewBox="0 0 24 24" fill="${st.view === 'favs' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-2.9L6.6 19.7l1.1-6L3.2 9.4l6.1-.8z"/></svg></button>
            <button class="tm-btn-icon" id="tm-pd-cal" title="跳到日期" aria-label="日期"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg></button>
            <button class="tm-btn-icon tm-session-close-btn" id="tm-drawer-close" title="返回" aria-label="返回">${D.close}</button>`;
        body.innerHTML = `
            <div class="tm-session-browser-header">
                <span class="tm-session-browser-title">分页记录</span>
                <span class="tm-pager-tools">${tools}</span>
                ${st.view === 'favs' ? '' : `<div class="tm-drawer-grid">
                    <button id="tm-pd-new" title="新建分页" class="tm-session-new-btn">${D.plus} 新建分页</button>
                    <button id="tm-pd-observe" title="旁观分页" class="tm-session-observe-btn">${D.moon} 旁观分页</button>
                    <button id="tm-pd-story" title="剧情分页" class="tm-session-story-btn">${D.leaf} 剧情分页</button>
                    <button id="tm-pd-manage" title="管理分页" class="tm-session-manage-btn">${D.sliders.replace('width="20" height="20"', 'width="16" height="16"')} 管理</button>
                </div>
                <input class="tm-page-search tm-session-search-input" id="tm-pd-search-input" placeholder="搜分页名或正文…" value="${esc(st.search)}">`}
            </div>
            ${st.view === 'favs' ? `<div class="tm-fav-list" id="tm-fav-list"></div>` : `
            <div class="tm-drawer-list" id="tm-page-list"></div>
            ${st.manage ? `<div class="tm-manage-bar">
                <button class="tm-btn plain" id="tm-pd-cancel">取消</button>
                <button class="tm-btn plain" id="tm-pd-merge" ${manageSel.size >= 2 ? '' : 'disabled style="opacity:.4"'}>合并（${manageSel.size}）</button>
                <button class="tm-btn plain" id="tm-pd-export" ${manageSel.size >= 1 ? '' : 'disabled style="opacity:.4"'}>导出（${manageSel.size}）</button>
                <button class="tm-btn danger" id="tm-pd-del" ${manageSel.size ? '' : 'disabled style="opacity:.4"'}>删除（${manageSel.size}）</button>
            </div>` : ''}`}`;
        bindDrawer(body);

        if (st.view === 'favs') renderFavList();
        else renderPageList();
    }

    function bindDrawer(body) {
        const $ = id => body.querySelector(id.startsWith('#') ? id : '#' + id);
        if ($('#tm-drawer-close')) $('#tm-drawer-close').addEventListener('click', closeDrawer);
        if ($('#tm-pd-star')) $('#tm-pd-star').addEventListener('click', () => { closeDrawer(); openFavSearch('fav'); });
        if ($('#tm-pd-search')) $('#tm-pd-search').addEventListener('click', () => { closeDrawer(); openFavSearch('search'); });
        if ($('#tm-pd-cal')) $('#tm-pd-cal').addEventListener('click', () => { closeDrawer(); openFavSearch('calendar'); });
        if ($('#tm-pd-new')) $('#tm-pd-new').addEventListener('click', () => { closeDrawer(); openCreateModal('normal'); });
        if ($('#tm-pd-observe')) $('#tm-pd-observe').addEventListener('click', () => { closeDrawer(); openCreateModal('observe'); });
        if ($('#tm-pd-story')) $('#tm-pd-story').addEventListener('click', () => { closeDrawer(); openCreateModal('story'); });
        if ($('#tm-pd-manage')) $('#tm-pd-manage').addEventListener('click', () => { drawerState.manage = true; manageSel.clear(); renderDrawer(); });
        if ($('#tm-pd-cancel')) $('#tm-pd-cancel').addEventListener('click', () => { drawerState.manage = false; manageSel.clear(); renderDrawer(); });
        if ($('#tm-pd-del')) $('#tm-pd-del').addEventListener('click', deleteSelectedPages);
        if ($('#tm-pd-merge')) $('#tm-pd-merge').addEventListener('click', mergeSelectedPages);
        if ($('#tm-pd-export')) $('#tm-pd-export').addEventListener('click', exportSelectedPages);
        const si = $('#tm-pd-search-input');
        if (si) si.addEventListener('input', () => { drawerState.search = si.value.trim(); renderPageList(); });
    }

    function renderPageList() {
        const list = document.getElementById('tm-page-list');
        if (!list) return;
        let items = allScenes();
        if (drawerState.date) {
            const d = drawerState.date; // YYYY-MM-DD
            items = items.filter(s => {
                const t = new Date(s.updatedAt || s.createdAt || Date.now());
                const key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
                return key === d;
            });
        }
        if (drawerState.search) {
            const q = drawerState.search;
            items = items.filter(s => (s.name || '').includes(q) || (s.paras || []).some(p => (p.text || '').includes(q)));
        }
        if (!items.length) {
            list.innerHTML = `<div class="tm-session-empty">${drawerState.date || drawerState.search ? '没有匹配的分页' : '还没有分页\n点上方「新建分页」开始'}</div>`;
            return;
        }
        list.innerHTML = items.map(s => {
            const kind = sceneKind(s);
            const n = (s.paras || []).filter(p => p.role === 'ai').length;
            const d = new Date(s.updatedAt || s.createdAt || Date.now());
            const key = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
            const chip = DKIND[kind].chip ? `<span class="tm-dk-ico">${DKIND[kind].chip}</span>` : '';
            return `<div class="tm-page-card${s.id === curSceneId ? ' active' : ''}${drawerState.manage && manageSel.has(s.id) ? ' manage-selected' : ''}" data-sid="${s.id}">
                ${drawerState.manage ? '<span class="tm-page-check"></span>' : ''}
                <div class="tm-page-main">
                    <div class="tm-page-name">${chip}${esc(s.name || key)}</div>
                    <div class="tm-page-meta">${n} 条 · ${esc(key)}${s.finished ? ' · 已完结' : ''}</div>
                </div>
                ${drawerState.manage ? '' : `<div class="tm-page-actions">
                    <button class="tm-session-action-btn" data-a="fin" title="${s.finished ? '重新打开' : '完结故事（总结未总结部分并存进记忆）'}">${s.finished ? '↺' : '✓'}</button>
                    <button class="tm-session-action-btn" data-a="dl" title="下载">${D.download}</button>
                    <button class="tm-session-action-btn" data-a="ren" title="重命名">${D.pen}</button>
                    <button class="tm-session-action-btn tm-session-delete-btn" data-a="del" title="删除">${D.trash}</button>
                </div>`}
            </div>`;
        }).join('');
        list.querySelectorAll('.tm-page-card').forEach(el => {
            el.addEventListener('click', async e => {
                const a = e.target.closest('[data-a]');
                if (a) {
                    e.stopPropagation();
                    const sid = el.dataset.sid;
                    if (a.dataset.a === 'dl') downloadScene(cfg().scenes.find(x => x.id === sid));
                    else if (a.dataset.a === 'ren') renameScene(sid);
                    else if (a.dataset.a === 'del') deleteScene(sid);
                    else if (a.dataset.a === 'fin') {
                        const sc = cfg().scenes.find(x => x.id === sid);
                        if (!sc) return;
                        if (sc.finished) {
                            sc.finished = false;
                            delete sc.finishedAt;
                            sc.updatedAt = Date.now();
                            saveCfg();
                            renderPageList();
                            toast('已重新打开这段故事');
                            return;
                        }
                        if (tmIsCompletableSolo(sc)) {
                            const done = await tmCompleteSoloScene(sc);
                            if (done) { renderPageList(); toast('已完结：未总结部分已存进记忆'); }
                            return;
                        }
                        sc.finished = true;
                        sc.updatedAt = Date.now();
                        saveCfg();
                        renderPageList();
                        toast('已完结，随时可以回来续写');
                    }
                    return;
                }
                const sid = el.dataset.sid;
                if (drawerState.manage) {
                    if (manageSel.has(sid)) manageSel.delete(sid); else manageSel.add(sid);
                    renderDrawer();
                    return;
                }
                if (sid === curSceneId) { closeDrawer(); return; }
                const prev = curScene();
                if (prev && (prev.paras || []).length && tmSoloAutoMode() === 'leave' && tmIsCompletableSolo(prev)) {
                    await tmCompleteSoloScene(prev);
                }
                curSceneId = sid;
                closeDrawer();
                renderStory();
            });
        });
    }

    function renderFavList() {
        const box = document.getElementById('tm-fav-list');
        if (!box) return;
        const items = [];
        (cfg().scenes || []).forEach(sc => (sc.paras || []).forEach(p => {
            if (p.hls && p.hls.length) items.push({ sc, p, kind: 'hl' });
            else if (p.fav) items.push({ sc, p, kind: 'para' });
        }));
        if (!items.length) { box.innerHTML = `<div class="tm-session-empty">还没有收藏的楼层\n长按任意楼层即可收藏</div>`; return; }
        box.innerHTML = `<div style="padding:12px 14px 4px">` + items.map((f, k) => `
            <div class="tm-fav-quote" data-k="${k}">
                ${f.kind === 'hl' ? (f.p.hls.map(h => `<mark class="tm-hl">「${esc(h.slice(0, 80))}${h.length > 80 ? '…' : ''}」</mark>`).join(' ')) : `「${esc(f.p.text.slice(0, 60))}${f.p.text.length > 60 ? '…' : ''}」`}
                <div class="tm-page-meta">${esc(f.sc.name)} · ${f.kind === 'hl' ? '划线' : '楼层'} <button class="tm-fav-locate" data-locate="${k}">定位到原文</button><button class="tm-fav-locate" data-unfav="${k}">取消收藏</button></div>
            </div>`).join('') + `</div>`;
        box.querySelectorAll('.tm-fav-quote').forEach(el => {
            el.addEventListener('click', e => {
                const f = items[+el.dataset.k];
                if (e.target.closest('[data-locate]')) { drawerState.view = 'list'; locateHighlight(f.sc.id, f.p.id); return; }
                if (e.target.closest('[data-unfav]')) {
                    const c = cfg();
                    const pp = c.scenes.find(x => x.id === f.sc.id)?.paras.find(y => y.id === f.p.id);
                    if (pp) { delete pp.hls; pp.fav = false; saveCfg(c); }
                    renderFavList(); renderStory();
                    return;
                }
                if (e.target.closest('button')) return;
                drawerState.view = 'list';
                locateHighlight(f.sc.id, f.p.id);
            });
        });
    }

    function deleteSelectedPages() {
        if (!manageSel.size) return;
        const m = document.createElement('div'); m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet"><div class="tm-modal-title">删除所选 ${manageSel.size} 个分页？</div>
            <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn danger" data-a="d">删除</button></div></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="d"]')) {
                const c = cfg();
                c.scenes = c.scenes.filter(s => !manageSel.has(s.id));
                saveCfg(c);
                manageSel.clear(); drawerState.manage = false;
                ensureActive();
                renderDrawer(); renderStory();
                m.remove();
            }
        });
    }

    function sceneToText(sc) {
        if (!sc) return '';
        const cs = charsOf(sc);
        const head = `【${sc.name || '未命名'}】` + (cs.length ? `\n${cs.map(charName).join('、')}` : '') +
            (sc.createdAt ? ` · ${fmtStamp(sc.createdAt)}` : '') + '\n';
        const body = (sc.paras || []).map(p => (p.role === 'user' ? '【用户】' : '【AI】') + p.text).join('\n\n');
        return head + '\n' + body;
    }
    function saveTextFile(name, text) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    function downloadScene(sc) {
        if (!sc) return;
        saveTextFile(`${(sc.name || '分页').replace(/[\\/:*?"<>|]/g, '_')}.txt`, sceneToText(sc));
    }

    // 批量导出一个「合集」文件（照原版）
    function exportSelectedPages() {
        if (!manageSel.size) return;
        const pages = allScenes().filter(s => manageSel.has(s.id)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        if (!pages.some(p => (p.paras || []).length)) { toast('所选分页没有内容'); return; }
        const sep = '\n\n' + '─'.repeat(24) + '\n\n';
        saveTextFile('合集.txt', pages.map(sceneToText).join(sep));
        toast(`已导出 ${pages.length} 个分页`);
    }

    // 合并分页（照原版：至少两个、按创建时间排序、后面的并进最早那个）
    function mergeSelectedPages() {
        if (manageSel.size < 2) { toast('请至少选择两个分页进行合并'); return; }
        const pages = allScenes().filter(s => manageSel.has(s.id)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        const sig = s => (s.charIds || []).join('+') + '|' + sceneKind(s);
        if (new Set(pages.map(sig)).size > 1) { toast('只能合并角色组合与模式（在场/旁观）相同的分页'); return; }
        const c = cfg();
        const target = c.scenes.find(s => s.id === pages[0].id);
        if (!target) return;
        const others = pages.slice(1).map(p => c.scenes.find(s => s.id === p.id)).filter(Boolean);
        const name = prompt('合并后的分页名称', target.name || '未命名');
        if (name === null) return;
        const merged = (target.paras || []).slice();
        others.forEach(o => merged.push(...(o.paras || [])));
        merged.sort((a, b) => (a.ts || 0) - (b.ts || 0));
        target.paras = merged;
        target.name = (name || '').trim() || target.name || '未命名';
        target.createdAt = Math.min(...pages.map(s => s.createdAt || Date.now()));
        target.updatedAt = Date.now();
        target.sumUntil = 0;   // 合并后条数变了，总结游标从第 1 条重算
        const gone = new Set(others.map(o => o.id));
        c.scenes = c.scenes.filter(s => !gone.has(s.id));
        (c.memories || []).forEach(m => { if (gone.has(m.sceneId)) m.sceneId = target.id; });
        if (gone.has(curSceneId)) curSceneId = target.id;
        saveCfg(c);
        manageSel.clear(); drawerState.manage = false;
        ensureActive();
        renderDrawer(); renderStory();
        toast(`已将 ${pages.length} 个分页合并为「${target.name}」`);
    }

    function openJumpDateModal() {
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">跳到日期</div>
            <input type="date" class="tm-field-input" id="tm-jump-date">
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="c">取消</button>
                <button class="tm-btn primary" data-a="ok">跳转</button>
            </div></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                const v = m.querySelector('#tm-jump-date').value;
                if (v) { drawerState.date = v; drawerState.view = 'list'; renderDrawer(); }
                m.remove();
            }
        });
    }

// ---------- 新建 / 重命名 / 删除 ----------
    function openCreateModal(kind) {
        kind = kind || 'normal';
        const curSc = curScene();
        const chars = curSc ? charsOf(curSc) : [];
        const me = meInfo(curSc || null);
        const titles = { normal: '新建分页', observe: '旁观分页', story: '剧情分页' };
        const hints = {
            normal: '你和TA线下相处的普通分页',
            observe: '你只旁观，AI 描写角色们自己的互动',
            story: 'AI 大胆推进剧情，你随时可以插手'
        };
        const who = chars.length
            ? chars.map(c => charName(c)).join('、') + '　×　' + (me.name || '我')
            : '还没选角色，先在顶部选一个';
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">${titles[kind]}</div>
            <div class="tm-kind-chips">
                ${['normal', 'observe', 'story'].map(k => `<button class="tm-kind-chip${k === kind ? ' active' : ''}" data-kind="${k}">${k === 'normal' ? '普通分页' : titles[k]}</button>`).join('')}
            </div>
            <div class="tm-set-hint" style="text-align:center" id="tm-new-hint">${hints[kind]}</div>
            <div class="tm-new-who">${esc(who)}</div>
            <div class="tm-field-label">分页名</div>
            <input class="tm-field-input" id="tm-new-name" placeholder="例如：初雪" maxlength="16">
            <div class="tm-field-label">开场设定（可选）</div>
            <textarea class="tm-textarea" id="tm-new-open" placeholder="故事在哪里、发生什么…"></textarea>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="cancel">取消</button>
                <button class="tm-btn primary" data-a="ok">创建</button>
            </div>
        </div>`;
        document.body.appendChild(m);
        m.querySelectorAll('[data-kind]').forEach(b => {
            b.onclick = () => {
                kind = b.dataset.kind;
                m.querySelector('.tm-modal-title').textContent = titles[kind];
                m.querySelector('#tm-new-hint').textContent = hints[kind];
                m.querySelectorAll('[data-kind]').forEach(x => x.classList.toggle('active', x === b));
            };
        });
        const nameEl = m.querySelector('#tm-new-name');
        if (nameEl) setTimeout(() => { try { nameEl.focus(); } catch (e) { } }, 60);
        m.addEventListener('click', e => {
            const a = e.target.closest('[data-a]');
            if (a && a.dataset.a === 'cancel') { m.remove(); return; }
            if (a && a.dataset.a === 'ok') {
                if (!chars.length) { toast('先在顶部选好角色'); return; }
                const name = m.querySelector('#tm-new-name').value.trim() || (DKIND[kind].chip ? DKIND[kind].chip + ' ' : '') + '新分页 · ' + dateShort();
                const open = m.querySelector('#tm-new-open').value.trim();
                createScene({ name, kind, charIds: chars.map(c => c.id), opening: open });
                m.remove();
            }
            if (e.target === m) m.remove();
        });
    }
    function createScene(o) {
        const c = cfg();
        const kind = o.kind || 'normal';
        const prev = curScene();
        const me = prev ? meInfo(prev) : { name: '', avatar: '', persona: '' };
        const myPersona = prev ? (prev.myPersona || '') : (((charsOf(null)[0] || {}).myPersona) || '');
        const sc = {
            id: uid(), name: o.name, kind,
            mode: kind === 'story' ? 'story' : (kind === 'observe' ? 'observe' : 'solo'),
            charIds: o.charIds || [], opening: o.opening || '',
            myName: me.name || '', myAvatar: me.avatar || '', myPersona: myPersona,
            paras: [], createdAt: Date.now(), updatedAt: Date.now(),
            shareMemory: true, sumUntil: 0
        };
        c.scenes = c.scenes || [];
        if (o.seed && sc.charIds.length) {
            const c0 = getChar(sc.charIds[0]);
            const gt = SET().greetingOn !== false ? String(SET().greetingText || '').trim() : '';
            const seedText = o.seedText
                || (gt ? gt.replace(/\{name\}/g, charName(c0)).replace(/\{char\}/g, charName(c0)).replace(/\{user\}/g, meInfo(sc).name || '我') : autoOpeningText(c0));
            sc.paras.push({ id: uid(), role: 'ai', charId: sc.charIds[0], text: seedText, ts: Date.now() });
        }
        c.scenes.push(sc);
        saveCfg(c);
        curSceneId = sc.id;
        closeDrawer();
        renderStory();
        renderTop();
        toast('分页已创建');
    }

    function renameScene(sid) {
        const c = cfg();
        const sc = c.scenes.find(s => s.id === sid); if (!sc) return;
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">重命名场景</div>
            <input class="tm-field-input" id="tm-ren-name" value="${esc(sc.name)}" maxlength="16">
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="cancel">取消</button>
                <button class="tm-btn primary" data-a="ok">确定</button>
            </div></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="cancel"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                const v = m.querySelector('#tm-ren-name').value.trim();
                if (v) { sc.name = v; saveCfg(c); renderDrawer(); renderStory(); }
                m.remove();
            }
        });
    }

    function deleteScene(sid) {
        const c = cfg();
        const sc = c.scenes.find(s => s.id === sid); if (!sc) return;
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">删除场景</div>
            <p style="font-size:14px;text-align:center;color:#555;margin:6px 0 4px">确定删除「${esc(sc.name)}」？聊天记录一起删掉。</p>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="cancel">取消</button>
                <button class="tm-btn danger" data-a="ok">删除</button>
            </div></div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="cancel"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                c.scenes = c.scenes.filter(s => s.id !== sid);
                c.memories = (c.memories || []).filter(mo => mo.sceneId !== sid);
                tmWithdrawMemory(sid);
                if (curSceneId === sid) ensureActive();
                saveCfg(c);
                renderDrawer(); renderStory();
                m.remove();
            }
        });
    }

    // ---------- 故事设定（原版复刻） ----------
    function pill(id, label, key, cur) {
        return `<button class="tm-pill-btn${String(cur) === String(id) ? ' active' : ''}" data-set="${key}" data-v="${id}">${label}</button>`;
    }
    function sfRow(key, grad, label, ico, danger) {
        return `<button class="tm-sf-row" data-sub="${key}">
            <span class="tm-sf-ico ${grad}">${ico}</span>
            <span class="tm-sf-label${danger ? ' danger' : ''}">${label}</span>
            <svg class="tm-sf-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c0c4cc" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
        </button>`;
    }
    function sfCard(title, rows) {
        return `<section class="tm-sf-group"><div class="tm-sf-grouplabel">${title}</div><div class="tm-sf-card">${rows.join('')}</div></section>`;
    }
    function sfPills(key, opts, cur, cls) {
        return `<div class="tm-options-row${cls ? ' ' + cls : ''}">${opts.map(([v, l]) => pill(v, l, key, cur)).join('')}</div>`;
    }
    function sfSwitch(id, label, hint, checked, ico, grad) {
        return `<div class="tm-set-row${ico ? ' tm-set-row-has-ico' : ''}">${ico ? `<span class="tm-sf-ico ${grad || 'bg-gray'}">${ico}</span>` : ''}<div class="tm-set-label">${label}${hint ? `<div class="tm-set-hint">${hint}</div>` : ''}</div>
        <label class="tm-switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span class="slider"></span></label></div>`;
    }
    function sfTextarea(id, val, ph, rows) {
        return `<textarea class="tm-sf-textarea" id="${id}" rows="${rows || 4}" placeholder="${esc(ph || '')}">${esc(val || '')}</textarea>`;
    }
    function sfModal(inner) {
        const m = document.createElement('div'); m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">${inner}</div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => { if (e.target === m) m.remove(); });
        return m;
    }
    function subHead(title) {
        return `<div class="tm-sf-subhead"><button class="tm-btn-icon" id="tm-sub-back">${D.chevron}</button><span class="tm-sf-subhead-title">${title}</span><span style="width:30px"></span></div>`;
    }

    // 设置页里的说明文字总开关（默认开）
    function applyHintVis() {
        const box = document.getElementById('tm-settings-fs');
        if (!box) return;
        box.classList.toggle('tm-hint-off', SET().hintOn === false);
    }

    function openSettings() {
        const s = SET();
        const box = document.getElementById('tm-settings-fs');
        const ICO = {
            people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="9" cy="7" r="3"/><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5"/><circle cx="17" cy="8.4" r="2.3"/><path d="M16.4 14.4c3 0 4.8 1.8 4.8 4.8"/></svg>',
            book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5A2.5 2.5 0 0 1 20 21.5z"/></svg>',
            globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M3.8 12h16.4M12 3.6c2.4 2.6 3.6 5.4 3.6 8.4s-1.2 5.8-3.6 8.4c-2.4-2.6-3.6-5.4-3.6-8.4S9.6 6.2 12 3.6z"/></svg>',
            star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 3.2l2.5 5.6 6 .6-4.6 4.1 1.4 6-5.3-3.1-5.3 3.1 1.4-6-4.6-4.1 6-.6z"/></svg>',
            splash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="3.2"/><path d="M12 7.6l1.25 2.45 2.65.38-1.95 1.86.46 2.66L12 13.68l-2.41 1.27.46-2.66-1.95-1.86 2.65-.38z"/></svg>',
            brain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9.2 3.6A3 3 0 0 0 6 6.6a3 3 0 0 0-1.2 5.5A3 3 0 0 0 6.5 16a3 3 0 0 0 2.7 4.4V3.6z"/><path d="M14.8 3.6A3 3 0 0 1 18 6.6a3 3 0 0 1 1.2 5.5A3 3 0 0 1 17.5 16a3 3 0 0 1-2.7 4.4V3.6z"/></svg>',
            lines: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 6h16M4 10.5h16M4 15h10.5M4 19.5h6.5"/></svg>',
            chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M20.5 11.6a8 8 0 0 1-8 8H9l-4.2 2.8v-5.1A8 8 0 0 1 8 4.1h4.5a8 8 0 0 1 8 7.5z"/></svg>',
            db: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7.6" ry="2.9"/><path d="M4.4 6v6c0 1.6 3.4 2.9 7.6 2.9s7.6-1.3 7.6-2.9V6M4.4 12v6c0 1.6 3.4 2.9 7.6 2.9s7.6-1.3 7.6-2.9v-6"/></svg>',
            doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="5" y="3" width="14" height="18" rx="2.2"/><path d="M8.4 8h7.2M8.4 12h7.2M8.4 16h4.8"/></svg>',
            mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9.2" y="3" width="5.6" height="10.6" rx="2.8"/><path d="M5.2 11a6.8 6.8 0 0 0 13.6 0M12 17.8V21"/></svg>',
            music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9 17.4V6.2l10-2v11"/><circle cx="6" cy="17.4" r="3"/><circle cx="16" cy="14.6" r="3"/></svg>',
            palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="3" y="4.4" width="18" height="15.2" rx="2.2"/><circle cx="8.2" cy="9.6" r="1.5"/><path d="M3.6 17.4l4.9-4.9 3.7 3.7 2.9-2.2 5.5 5.2"/></svg>',
            page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6.2 3h7.6l4 4v14H6.2z"/><path d="M13.6 3v4.2h4.2"/></svg>',
            term: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="3" y="4.4" width="18" height="15.2" rx="2"/><path d="M7 10l2.9 2.6L7 15.2M12.6 15.6h4"/></svg>',
            io: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 3.2v9.6M8.2 9.2L12 13l3.8-3.8"/><path d="M4.2 16.4v2.2A2.2 2.2 0 0 0 6.4 21h11.2a2.2 2.2 0 0 0 2.2-2.2v-2.2"/></svg>',
            gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.82-.33 1.7 1.7 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .33-1.82 1.7 1.7 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.82.33H9a1.7 1.7 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.33 1.82V9a1.7 1.7 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>',
            trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>'
        };
        box.innerHTML = `
        <div class="tm-sf-head">
            <button class="tm-btn-icon" id="tm-set-back">${D.chevron}</button>
            <span class="tm-sf-title">故事设定</span>
            <button class="tm-sf-preset" id="tm-sf-preset">预设</button>
            <button class="tm-sf-save" id="tm-sf-save">保存</button>
        </div>
        <div class="tm-sf-body" id="tm-sf-body">
            ${sfCard('故事', [
                sfRow('scene', 'bg-orange', '剧情与开场', ICO.book),
                sfRow('style', 'bg-orange', '叙事风格', ICO.lines),
                sfRow('worldbook', 'bg-orange', '世界书开关', ICO.globe),
                sfRow('prompt', 'bg-orange', '专属提示词预设', ICO.star),
                sfRow('co', 'bg-orange', '自定义思维链风格', ICO.brain),
                sfRow('tmapi', 'bg-orange', '此时此刻 专属 API', ICO.gear)
            ])}
            ${sfCard('图像', [
                sfRow('cg', 'bg-pink', 'CG 插图', ICO.palette)
            ])}
            ${sfCard('回应', [
                sfRow('words', 'bg-blue', '回应字数', ICO.lines),
                sfRow('genuser', 'bg-blue', '生成 user 回应选择', ICO.chat)
            ])}
            ${sfCard('记忆', [
                sfRow('mem', 'bg-purple', '记忆方式', ICO.db),
                sfRow('summary', 'bg-purple', '对话总结', ICO.doc),
                sfRow('records', 'bg-purple', '总结记录', ICO.doc),
                sfRow('exclude', 'bg-purple', '批量排除旧剧情', ICO.lines)
            ])}
            ${sfCard('语音', [
                sfRow('tts', 'bg-teal', '语音生成', ICO.mic),
                sfRow('noise', 'bg-green', '背景白噪音', ICO.music)
            ])}
            ${sfCard('界面', [
                sfRow('beauty', 'bg-pink', '画面美化', ICO.palette),
                `<div class="tm-fx-box">
                    <button type="button" class="tm-sf-row tm-fx-toggle" id="tm-fx-toggle" aria-expanded="${tmFxUI.open ? 'true' : 'false'}">
                        <span class="tm-sf-ico bg-pink">${ICO.star}</span>
                        <span class="tm-sf-label">特效</span>
                        <span class="tm-fx-cur" id="tm-fx-cur">${tmFxLabelOf(s.tmFx)}</span>
                        <svg class="tm-sf-arrow tm-fx-arrow${tmFxUI.open ? ' open' : ''}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c0c4cc" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
                    </button>
                    <div class="tm-fx-opts" id="tm-fx-opts" style="display:${tmFxUI.open ? 'flex' : 'none'}">
                        ${TM_FX_OPTS.map(([id, label]) => `<button type="button" class="tm-pill-btn${tmFxModeOf(s.tmFx) === id ? ' active' : ''}" data-tm-fx="${id}">${label}</button>`).join('')}
                    </div>
                </div>`,
                sfSwitch('tm-sw-splash', '开屏', null, s.splashOn === true, ICO.splash, 'bg-pink')
            ])}
            ${sfCard('其他', [
                sfRow('pages', 'bg-gray', '分页管理', ICO.page),
                sfRow('console', 'bg-gray', '查看控制台和 token', ICO.term),
                sfRow('backup', 'bg-gray', '记录备份', ICO.io),
                sfRow('wipe', 'bg-red', '删除全部线下记录', ICO.trash, true)
            ])}
            ${sfCard('提示词', [
                sfSwitch('tm-sw-hint', '显示设置提示', '关掉后，各个设置页里的说明文字都不再显示', s.hintOn !== false)
            ])}
        </div>`;
        box.style.display = 'flex';
        box.querySelector('#tm-set-back').onclick = () => { box.style.display = 'none'; renderStory(); };
        box.querySelector('#tm-sf-save').onclick = () => { saveCfg(); toast('已保存'); };
        box.querySelector('#tm-sf-preset').onclick = openPresetModal;
        const hintSw = box.querySelector('#tm-sw-hint');
        if (hintSw) hintSw.onchange = e => { setS('hintOn', !!e.target.checked); applyHintVis(); };
        const splashSw = box.querySelector('#tm-sw-splash');
        if (splashSw) splashSw.onchange = e => { setS('splashOn', !!e.target.checked); };
        applyHintVis();
        box.querySelectorAll('.tm-sf-row[data-sub]').forEach(r => { r.onclick = () => openSub(r.dataset.sub); });
        // 特效：点一下展开选项，再点一下折叠；选中即生效并记住
        const fxToggle = box.querySelector('#tm-fx-toggle');
        const fxOpts = box.querySelector('#tm-fx-opts');
        if (fxToggle && fxOpts) {
            fxToggle.onclick = () => {
                tmFxUI.open = !tmFxUI.open;
                fxOpts.style.display = tmFxUI.open ? 'flex' : 'none';
                fxToggle.setAttribute('aria-expanded', tmFxUI.open ? 'true' : 'false');
                const ar = fxToggle.querySelector('.tm-fx-arrow');
                if (ar) ar.classList.toggle('open', tmFxUI.open);
            };
            fxOpts.querySelectorAll('[data-tm-fx]').forEach(b => {
                b.onclick = () => {
                    const mode = tmFxModeOf(b.dataset.tmFx);
                    setS('tmFx', mode);
                    try { if (window.MieTmomentFx) window.MieTmomentFx.apply(mode); } catch (e) { }
                    fxOpts.querySelectorAll('[data-tm-fx]').forEach(x => x.classList.toggle('active', x === b));
                    const cur = box.querySelector('#tm-fx-cur');
                    if (cur) cur.textContent = tmFxLabelOf(mode);
                };
            });
        }
        screenEl().style.setProperty('--tm-font-scale', ((s.fontSize || 17) / 14).toFixed(3));
    }
    // ---------- 故事设定预设：分组保存 / 分组套用（照原版 tm-preset） ----------
    const TM_PRESET_GROUPS = [
        { id: 'story', label: '剧情与开场', desc: '剧情大纲、润色、开场白开关与全局开场白、角色开场白、故事时钟', fields: ['scenario', 'scnAuto', 'greetingOn', 'greetingText', 'timeAware', 'storyTime', 'storyPeriod'] },
        { id: 'writing', label: '文风与回应', desc: '叙事风格与视角、回应字数、重写版本、读者划线评', fields: ['style', 'stylePresets', 'narrator', 'words', 'wordsMin', 'wordsMax', 'rerollVariants', 'pcOn', 'pcDensity'] },
        { id: 'userOptions', label: 'user 回应选项', desc: '生成 user 回应选择、数量与方向', fields: ['genUserOn', 'genUser', 'genUserMode', 'genCount', 'sugDirs', 'dir', 'dirs'] },
        { id: 'visual', label: '画面美化', desc: '主题、专属字体、背景壁纸、氛围特效、自定义 CSS、CG 插图、开屏', fields: ['theme', 'tmFontId', 'tmWallpaperGlobal', 'tmWallpapers', 'tmWallpaperBlur', 'tmWallpaperVeil', 'tmFx', 'cssCode', 'cssOn', 'cssPresets', 'tmHiddenThemes', 'cgOn', 'cgMode', 'cgMulti', 'splashOn'] },
        { id: 'voice', label: '语音与白噪音', desc: '语音生成开关、自动播放、音色模式、背景噪音', fields: ['ttsOn', 'ttsAuto', 'ttsMode', 'noiseOn', 'noiseType', 'noiseVol'] },
        { id: 'memory', label: '记忆与总结', desc: '记忆方式、上下文深度、自动总结频率、事件切分、总结提示词、自动分页', fields: ['memMode', 'ctxDepth', 'ctxMustRead', 'autoSummaryOn', 'autoSummaryEvery', 'bigAuto', 'eventSplit', 'sumPromptGlobal', 'sumPromptText', 'sumPresets', 'sumWords', 'memInjectDepth', 'onlineContent', 'autoDatePage', 'soloAutoComplete'] },
        { id: 'ai', label: 'AI 与提示词', desc: '专属 API、专属提示词、思维链风格、控制台与思维链显示、世界书', fields: ['api', 'customPrompt', 'coStyle', 'showThinking', 'consoleOn', 'worldbookOn', 'temperature'] },
        { id: 'behavior', label: '行为与互动', desc: 'AI 邀请新角色、惊喜上门、纪念日提醒、翻页模式、跳转键、动效、字号', fields: ['soloUpgradeMode', 'autoInvite', 'surprise', 'calAchOn', 'calLoveOn', 'pageMode', 'jumpNav', 'noAnim', 'fontSize', 'fontLock'] }
    ];
    const PRESET_ALL_GROUPS = TM_PRESET_GROUPS.map(g => g.id);
    function presetPick(settings, gids) {
        const out = {};
        if (!settings) return out;
        TM_PRESET_GROUPS.forEach(g => {
            if (!gids.includes(g.id)) return;
            g.fields.forEach(f => { if (settings[f] !== undefined) out[f] = JSON.parse(JSON.stringify(settings[f] === undefined ? null : settings[f])); });
        });
        return out;
    }
    function presetGroupsOf(data) {
        return TM_PRESET_GROUPS
            .filter(g => g.fields.some(f => data && Object.prototype.hasOwnProperty.call(data, f)))
            .map(g => g.id);
    }
    function presetGroupLabel(id) {
        const g = TM_PRESET_GROUPS.find(x => x.id === id);
        return g ? g.label : id;
    }

    function openPresetModal() {
        let view = 'list';          // list | save | apply
        let saveGroups = PRESET_ALL_GROUPS.slice();
        let editing = null;         // 正在覆盖的预设
        let saveName = '';
        let applyTarget = null;     // 正在套用的预设
        let applyGroups = [];

        const m = document.createElement('div');
        m.className = 'tm-preset-mask';
        m.innerHTML = '<div class="tm-preset-modal"></div>';
        document.body.appendChild(m);
        const card = m.querySelector('.tm-preset-modal');
        const list = () => (cfg().presets || []);
        const close = () => m.remove();

        const groupRows = (ids, picked) => `<div class="tm-preset-groups">${TM_PRESET_GROUPS.filter(g => ids.includes(g.id)).map(g => `
            <label class="tm-preset-row">
                <input type="checkbox" data-g="${g.id}"${picked.includes(g.id) ? ' checked' : ''}>
                <span><span class="tm-preset-row-title">${g.label}</span><span class="tm-preset-row-desc">${g.desc}</span></span>
            </label>`).join('')}</div>`;

        const render = () => {
            const ps = list();
            if (view === 'list') {
                card.innerHTML = `<div class="tm-preset-title">故事设定预设</div>
                    <div class="tm-preset-body">
                        ${ps.length ? ps.map((p, i) => `<div class="tm-preset-item">
                            <div class="tm-preset-item-name">${esc(p.name)}</div>
                            <div class="tm-preset-item-groups">${presetGroupsOf(p.settings).map(presetGroupLabel).join(' · ') || '（空预设）'}</div>
                            <div class="tm-preset-item-actions">
                                <button type="button" class="tm-preset-btn primary" data-apply="${i}">套用</button>
                                <button type="button" class="tm-preset-btn outline-warn" data-over="${i}">更新</button>
                                <button type="button" class="tm-preset-btn outline-danger" data-del="${i}">删除</button>
                            </div>
                        </div>`).join('') : '<div class="tm-preset-hint">还没有预设。把当前调好的线下设定整套存起来，换角色或开新场景时一键套用。</div>'}
                    </div>
                    <div class="tm-preset-footer">
                        <button type="button" class="tm-preset-btn primary grow" data-a="new">保存当前设定为预设</button>
                        <button type="button" class="tm-preset-btn plain" data-a="close">关闭</button>
                    </div>`;
            } else if (view === 'save') {
                card.innerHTML = `<div class="tm-preset-title">${editing ? '更新预设' : '保存预设'}</div>
                    <div class="tm-preset-body">
                        <input class="tm-preset-input" id="tm-ps-name" placeholder="预设名称" value="${esc(saveName)}">
                        <div class="tm-preset-hint">要保存哪几组？没勾的组不会写进预设。</div>
                        ${groupRows(TM_PRESET_GROUPS.map(g => g.id), saveGroups)}
                    </div>
                    <div class="tm-preset-footer">
                        <button type="button" class="tm-preset-btn success grow" data-a="save-do"${(!saveName.trim() || !saveGroups.length) ? ' disabled' : ''}>${editing ? '覆盖保存' : '保存'}</button>
                        <button type="button" class="tm-preset-btn plain" data-a="back">返回</button>
                    </div>`;
                const inp = card.querySelector('#tm-ps-name');
                inp.oninput = () => {
                    saveName = inp.value;
                    const b = card.querySelector('[data-a="save-do"]');
                    if (b) b.disabled = !saveName.trim() || !saveGroups.length;
                };
            } else if (view === 'apply' && applyTarget) {
                const avail = presetGroupsOf(applyTarget.settings);
                card.innerHTML = `<div class="tm-preset-title">套用预设</div>
                    <div class="tm-preset-body">
                        <div class="tm-preset-hint">要套用哪几组？没勾的组不会动。剧情大纲与开场白默认不勾。</div>
                        ${groupRows(avail, applyGroups)}
                        <label class="tm-preset-row" style="margin-top:8px">
                            <input type="checkbox" id="tm-ps-here" checked>
                            <span><span class="tm-preset-row-title">套用到当前设定</span><span class="tm-preset-row-desc">此时此刻的设定只有一份（所有角色、所有分页共用），套用直接改这一份。</span></span>
                        </label>
                    </div>
                    <div class="tm-preset-footer">
                        <button type="button" class="tm-preset-btn primary grow" data-a="apply-do"${applyGroups.length ? '' : ' disabled'}>套用到 1 个对象</button>
                        <button type="button" class="tm-preset-btn plain" data-a="back">返回</button>
                    </div>`;
            }
            card.querySelectorAll('[data-g]').forEach(cb => {
                cb.onchange = () => {
                    const id = cb.dataset.g;
                    if (view === 'save') {
                        saveGroups = cb.checked ? Array.from(new Set([...saveGroups, id])) : saveGroups.filter(x => x !== id);
                    } else {
                        applyGroups = cb.checked ? Array.from(new Set([...applyGroups, id])) : applyGroups.filter(x => x !== id);
                    }
                    render();
                };
            });
        };

        m.addEventListener('click', e => {
            if (e.target === m) { close(); return; }
            const a = e.target.closest('[data-a]');
            if (a) {
                const act = a.dataset.a;
                if (act === 'close') { close(); return; }
                if (act === 'new') {
                    view = 'save'; editing = null; saveName = ''; saveGroups = PRESET_ALL_GROUPS.slice();
                    render(); return;
                }
                if (act === 'back') { view = 'list'; render(); return; }
                if (act === 'save-do') {
                    const name = saveName.trim();
                    if (!name || !saveGroups.length) return;
                    const isEdit = !!editing;
                    const c = cfg();
                    c.presets = c.presets || [];
                    const data = presetPick(SET(), saveGroups);
                    if (isEdit) {
                        const p = c.presets.find(x => x.id === editing.id);
                        if (p) { p.name = name; p.settings = data; p.groups = saveGroups.slice(); p.updatedAt = Date.now(); }
                    } else {
                        c.presets.push({ id: uid(), name, settings: data, groups: saveGroups.slice(), createdAt: Date.now(), updatedAt: Date.now() });
                    }
                    saveCfg(c);
                    view = 'list'; editing = null;
                    render();
                    toast((isEdit ? '已更新预设「' : '已保存预设「') + name + '」');
                    return;
                }
                if (act === 'apply-do') {
                    if (!applyGroups.length || !applyTarget) return;
                    const c = cfg();
                    const patch = presetPick(applyTarget.settings, applyGroups);
                    c.settings = Object.assign({}, c.settings, patch);
                    saveCfg(c);
                    close();
                    applyTheme();
                    renderStory();
                    try { openSettings(); } catch (e) { }
                    toast('已套用「' + applyTarget.name + '」');
                    return;
                }
            }
            const ap = e.target.closest('[data-apply]');
            if (ap) {
                const p = list()[+ap.dataset.apply];
                if (!p) return;
                applyTarget = p;
                const avail = presetGroupsOf(p.settings);
                applyGroups = avail.filter(id => id !== 'story');
                view = 'apply';
                render();
                return;
            }
            const ov = e.target.closest('[data-over]');
            if (ov) {
                const p = list()[+ov.dataset.over];
                if (!p) return;
                editing = p;
                saveName = p.name;
                saveGroups = presetGroupsOf(p.settings);
                view = 'save';
                render();
                return;
            }
            const dl = e.target.closest('[data-del]');
            if (dl) {
                const p = list()[+dl.dataset.del];
                if (!p) return;
                if (!confirm('删除预设「' + p.name + '」？')) return;
                const c = cfg();
                c.presets = (c.presets || []).filter(x => x.id !== p.id);
                saveCfg(c);
                render();
                toast('已删除预设');
            }
        });
        render();
    }

    // 设置页「其他开场白」列表：折叠预览 / 展开编辑 / 删除 / 添加
    function bindAltGreetEditor(body, cid) {
        const listEl = body.querySelector('#tm-alt-list');
        if (!listEl) return;
        if (!cid) {
            listEl.innerHTML = '';
            return;
        }
        const openSet = new Set();
        let saveTimer = null;
        let pending = null;
        const flush = () => {
            if (pending) { setAltGreetings(cid, pending); pending = null; }
            saveTimer = null;
        };
        const renderList = () => {
            const arr = altGreetingsOf(cid).slice();
            if (!arr.length) {
                listEl.innerHTML = '';
                return;
            }
            listEl.innerHTML = arr.map((raw, i) => {
                const t = String(raw == null ? '' : raw);
                const open = openSet.has(i);
                return `<div class="tm-alt-row" data-i="${i}">
                    <div class="tm-alt-rowhead">
                        <button type="button" class="tm-alt-toggle" data-t="${i}">
                            <span class="tm-alt-caret">${open ? '▾' : '▸'}</span>
                            <span class="tm-alt-num">#${i + 2}</span>
                            <span class="tm-alt-prev">${t.trim() ? esc(t.replace(/\s+/g, ' ')) : ''}</span>
                            <span class="tm-alt-len">${t.length} 字</span>
                        </button>
                        <button type="button" class="tm-alt-del" data-d="${i}">删除</button>
                    </div>
                    <textarea class="tm-alt-ta" data-ta="${i}" style="display:${open ? 'block' : 'none'}" maxlength="4000">${esc(t)}</textarea>
                </div>`;
            }).join('');
            listEl.querySelectorAll('[data-t]').forEach(b => {
                b.onclick = () => {
                    const i = +b.dataset.t;
                    const row = listEl.querySelector(`.tm-alt-row[data-i="${i}"]`);
                    if (!row) return;
                    const ta = row.querySelector('.tm-alt-ta');
                    const nowOpen = ta.style.display === 'none';
                    ta.style.display = nowOpen ? 'block' : 'none';
                    row.querySelector('.tm-alt-caret').textContent = nowOpen ? '▾' : '▸';
                    if (nowOpen) { openSet.add(i); try { ta.focus(); } catch (e) { } } else openSet.delete(i);
                };
            });
            listEl.querySelectorAll('[data-ta]').forEach(ta => {
                ta.oninput = () => {
                    const i = +ta.dataset.ta;
                    const arr2 = altGreetingsOf(cid).slice();
                    while (arr2.length <= i) arr2.push('');
                    arr2[i] = ta.value;
                    pending = arr2;
                    if (saveTimer) clearTimeout(saveTimer);
                    saveTimer = setTimeout(flush, 400);
                    const row = ta.closest('.tm-alt-row');
                    if (!row) return;
                    row.querySelector('.tm-alt-len').textContent = ta.value.length + ' 字';
                    row.querySelector('.tm-alt-prev').textContent = ta.value.trim() ? ta.value.replace(/\s+/g, ' ') : '';
                };
                ta.onblur = () => { if (saveTimer) { clearTimeout(saveTimer); flush(); } };
            });
            listEl.querySelectorAll('[data-d]').forEach(b => {
                b.onclick = () => {
                    const i = +b.dataset.d;
                    if (saveTimer) { clearTimeout(saveTimer); flush(); }
                    const arr2 = altGreetingsOf(cid).slice();
                    arr2.splice(i, 1);
                    setAltGreetings(cid, arr2);
                    openSet.clear();
                    renderList();
                    toast('已删除这条开场白');
                };
            });
        };
        const addBtn = body.querySelector('#tm-greet-add');
        if (addBtn) addBtn.onclick = () => {
            if (saveTimer) { clearTimeout(saveTimer); flush(); }
            const arr2 = altGreetingsOf(cid).slice();
            arr2.push('');
            setAltGreetings(cid, arr2);
            openSet.clear();
            openSet.add(arr2.length - 1);
            renderList();
        };
        renderList();
    }

    function openSub(key) {
        const s = SET();
        const box = document.getElementById('tm-settings-fs');
        const body = box.querySelector('#tm-sf-body');
        let html = '';
        const bind = [];
        switch (key) {
            case 'scene': {
                const gSc = curScene();
                const gCharId = (gSc && (gSc.charIds || [])[0]) || ((db.characters || [])[0] || {}).id || '';
                html = subHead('剧情与开场') + `<div class="tm-sf-card">
                    <div class="tm-field-label">当前剧情大纲</div>
                    ${sfTextarea('tm-sf-scn', s.scenario || s.plotOutline, '', 5)}
                    ${sfSwitch('tm-sf-scn-auto', '润色', '', s.scnAuto !== false)}
                    <div class="tm-field-label">邀请新角色</div>
                    ${sfPills('soloUpgradeMode', [['off', '关闭'], ['suggest', '建议（需确认）'], ['auto', '全自动']], s.soloUpgradeMode || 'off')}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">全局开场白</div>
                    ${sfSwitch('tm-sf-greet', '新分页自动出现开场白', '', s.greetingOn !== false)}
                    ${sfTextarea('tm-sf-greet-text', s.greetingText, '', 4)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-alt-head">
                        <span class="tm-field-label" style="padding:0">该角色开场白</span>
                        <button type="button" class="tm-greet-add" id="tm-greet-add">＋ 添加</button>
                    </div>
                    <div class="tm-alt-list" id="tm-alt-list"></div>
                </div>
                ${s.timeMode === 'custom' || s.timeMode === 'off' ? '' : `<div class="tm-sf-card">
                    <div class="tm-field-label">故事时钟</div>
                    ${sfSwitch('tm-sf-timeaware', '时间感知', '', s.timeAware !== false)}
                    ${s.timeAware === false ? `<div class="tm-field-label">故事时间</div>
                    <input class="tm-field-input" id="tm-sf-stime" placeholder="" value="${esc(s.storyTime || '')}">
                    <div class="tm-field-label">时段</div>
                    <input class="tm-field-input" id="tm-sf-speriod" placeholder="" value="${esc(s.storyPeriod || '')}">` : ''}
                </div>`}
                <div class="tm-sf-card">
                    <div class="tm-field-label">📱 小手机</div>
                    ${sfSwitch('tm-sf-phone', '小手机', '', !!phCfg().enabled)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">翻译（送出去）</div>
                    ${sfSwitch('tm-sf-trout', '翻译', '', !!s.translateOut)}
                    ${s.translateOut ? `<div class="tm-set-row">
                        <div class="tm-set-label">目标语言</div>
                        <select class="tm-sf-sel" id="tm-trout-lang">${TM_LANGS.map(l => `<option value="${l[0]}"${(s.translateLang || 'en') === l[0] ? ' selected' : ''}>${l[1]} ${l[2]}</option>`).join('')}</select>
                    </div>` : ''}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">💬 读者划线评</div>
                    ${sfSwitch('tm-sf-pc', '读者划线评', '', s.pcOn !== false)}
                    <div class="tm-field-label">热闹程度</div>
                    ${sfPills('pcDensity', [['low', '保底（2 段 × 5 人）'], ['normal', '适中（2~3 段 × 5~7 人）'], ['high', '热闹（4~5 段 × 6~9 人）']], s.pcDensity || 'low')}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-scn').onchange = e => setS('scenario', e.target.value.trim());
                    body.querySelector('#tm-sf-scn-auto').onchange = e => setS('scnAuto', e.target.checked);
                    body.querySelector('#tm-sf-greet').onchange = e => setS('greetingOn', e.target.checked);
                    body.querySelector('#tm-sf-greet-text').onchange = e => setS('greetingText', e.target.value);
                    body.querySelector('#tm-sf-pc').onchange = e => setS('pcOn', e.target.checked);
                    const taEl = body.querySelector('#tm-sf-timeaware');
                    if (taEl) taEl.onchange = e => { setS('timeAware', e.target.checked); openSub('scene'); };
                    body.querySelector('#tm-sf-phone').onchange = e => {
                        phSave({ enabled: e.target.checked });
                        phMount();
                        toast(e.target.checked ? '小手机已放进来' : '小手机收起来了');
                        openSub('scene');
                    };
                    body.querySelector('#tm-sf-trout').onchange = e => { setS('translateOut', e.target.checked); openSub('scene'); };
                    const trLang = body.querySelector('#tm-trout-lang');
                    if (trLang) trLang.onchange = e => { setS('translateLang', e.target.value); toast('以后发出去的话会先译成' + (TM_LANGS.find(l => l[0] === e.target.value) || ['', '目标语言'])[1]); };
                    const stime = body.querySelector('#tm-sf-stime');
                    if (stime) stime.onchange = e => setS('storyTime', e.target.value.trim());
                    const speriod = body.querySelector('#tm-sf-speriod');
                    if (speriod) speriod.onchange = e => setS('storyPeriod', e.target.value.trim());
                    bindAltGreetEditor(body, gCharId);
                });
                break;
            }
            case 'style': {
                const STYLE_OPTS = [
                    { key: 'novel', label: '小说体', desc: '细腻描写；第三人称全知视角，深入角色内心独白与感官细节。善用比喻与意象，节奏张弛有度。注重氛围营造、场景转换与情绪递进。对话与叙事自然交织，留白与节制并重。' },
                    { key: 'script', label: '剧本', desc: '剧本体；场景描述开头（时间/地点/氛围），角色动作以简短叙述穿插，对话直接呈现。节奏明快，注重动作性与画面感，如电影分镜。少用内心独白，用行为暗示情绪。' },
                    { key: 'immerse', label: '第一人称', desc: '第一人称沉浸；角色用「我」书写，对方称「你」——禁止用她/他/名字等第三人称指代对方。大量内心活动、感官体验与情绪波动。语言带有角色个人口癖与说话习惯。主观、私密，思绪可以跳跃、矛盾、不完整。' },
                    { key: 'translate', label: '翻译腔', desc: '翻译文学风；模仿欧美/日本文学翻译的中文语感。句式偏长，善用「——」破折号与省略号。意识流描写，抽象比喻，冷冽而诗意。带有轻微翻译体的生硬与距离感。' }
                ];
                const normPresets = arr => (Array.isArray(arr) ? arr : []).map(sp => {
                    if (typeof sp === 'string') return { name: sp, style: '' };
                    return { name: (sp && (sp.name || sp.label)) || '未命名预设', style: (sp && sp.style != null) ? sp.style : ((sp && sp.desc) || '') };
                });
                const stylePresets = normPresets(s.stylePresets);
                const rawStyle = s.style || 'novel';
                const builtinHit = STYLE_OPTS.find(o => o.key === rawStyle);
                const activeBuiltinKey = builtinHit ? builtinHit.key : '';
                const activePresetIdx = builtinHit ? -1 : stylePresets.findIndex(sp => sp.style === rawStyle);
                const styleText = builtinHit ? builtinHit.desc : (s.style || '');
                html = subHead('叙事风格') + `<div class="tm-sf-card">
                    <div class="tm-field-label">叙事人称</div>
                    ${sfPills('person', [['follow', '跟随文风'], ['first', '第一人称'], ['second', '第二人称'], ['third', '第三人称']], s.person || 'follow', 'tm-options-row-person')}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">文风预设</div>
                    <div class="tm-options-row" id="tm-style-row">
                        ${STYLE_OPTS.map(o => `<button type="button" class="tm-pill-btn${activeBuiltinKey === o.key ? ' active' : ''}" data-style="${o.key}">${o.label}</button>`).join('')}
                        ${stylePresets.map((sp, k) => `<span class="tm-pill-custom-wrap"><button type="button" class="tm-pill-btn tm-pill-custom${activePresetIdx === k ? ' active' : ''}" data-sp="${k}">${esc(sp.name)}</button><button type="button" class="tm-pill-delete" data-sp-del="${k}" aria-label="删除预设">×</button></span>`).join('')}
                        <button type="button" class="tm-pill-btn tm-pill-add" id="tm-style-add" aria-label="新增文风预设">+</button>
                    </div>
                    <div class="tm-style-text-wrap">
                        <textarea class="tm-sf-textarea tm-style-text" id="tm-style-text" rows="4" placeholder="输入自定义文风...">${esc(styleText)}</textarea>
                        <button type="button" class="tm-style-expand" id="tm-style-expand" title="放大编辑" aria-label="放大编辑">⤢</button>
                    </div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">时间模式</div>
                    ${sfPills('timeMode', [['real', '现实'], ['off', '关闭'], ['custom', '自定义']], s.timeMode === 'off' || s.timeMode === 'custom' ? s.timeMode : 'real')}
                    ${s.timeMode === 'custom' ? `
                    <div class="tm-field-label" style="margin-top:10px">时间流速</div>
                    ${sfPills('customTimeFlow', [['flow', '保留流动'], ['frozen', '完全静止']], s.customTimeFlow || 'flow')}
                    <div class="tm-field-label" style="margin-top:10px">起始时间</div>
                    <input type="datetime-local" class="tm-field-input" id="tm-sf-custom-start" value="${esc(tmToLocalInput(Number.isFinite(Number(s.customAnchorVirtualMs)) ? Number(s.customAnchorVirtualMs) : Date.now()))}">` : ''}
                </div>
                <div class="tm-sf-card">
                    ${sfSwitch('tm-sf-reroll', '重 Roll 版本选择器', '', s.rerollVariants !== false)}
                    <div class="tm-field-label">上下文深度</div>
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">回顾 ${s.ctxDepth || 20} 条</span><input type="range" min="4" max="40" step="2" value="${s.ctxDepth || 20}" id="tm-ctx-slider"></div>
                    ${sfSwitch('tm-sf-mustread', '上下文深度必读（无视已总结）', '', !!s.ctxMustRead)}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-ctx-slider').onchange = e => setS('ctxDepth', parseInt(e.target.value));
                    body.querySelector('#tm-sf-mustread').onchange = e => setS('ctxMustRead', e.target.checked);
                    body.querySelector('#tm-sf-reroll').onchange = e => setS('rerollVariants', e.target.checked);
                    const styleTA = body.querySelector('#tm-style-text');
                    let curBuiltin = activeBuiltinKey;
                    let curPresetIdx = activePresetIdx;
                    const syncStylePills = () => {
                        body.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('active', b.dataset.style === curBuiltin));
                        body.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('active', +b.dataset.sp === curPresetIdx));
                    };
                    const applyStyleText = v => {
                        if (curPresetIdx >= 0) {
                            const ps = normPresets(SET().stylePresets);
                            if (ps[curPresetIdx]) {
                                ps[curPresetIdx].style = v;
                                setS('stylePresets', ps);
                            }
                        }
                        setS('style', v);
                    };
                    styleTA.oninput = e => {
                        const v = e.target.value;
                        if (curPresetIdx < 0) curBuiltin = '';
                        syncStylePills();
                        applyStyleText(v);
                    };
                    body.querySelectorAll('[data-style]').forEach(b => {
                        b.onclick = () => { setS('style', b.dataset.style); openSub('style'); };
                    });
                    body.querySelectorAll('[data-sp]').forEach(b => {
                        b.onclick = () => { const sp = normPresets(SET().stylePresets)[+b.dataset.sp]; if (!sp) return; setS('style', sp.style); openSub('style'); };
                    });
                    body.querySelectorAll('[data-sp-del]').forEach(b => {
                        b.onclick = e => {
                            e.stopPropagation();
                            const idx = +b.dataset.spDel;
                            const ps = normPresets(SET().stylePresets).filter((_, i) => i !== idx);
                            setS('stylePresets', ps);
                            openSub('style');
                        };
                    });
                    body.querySelector('#tm-style-add').onclick = () => {
                        const text = styleTA.value.trim();
                        if (!text) { toast('先写文风内容'); return; }
                        const ps = normPresets(SET().stylePresets);
                        const m = sfModal(`<div class="tm-modal-title">文风预设名称</div>
                            <input class="tm-field-input" id="tm-style-name" maxlength="20" placeholder="预设名称" value="${esc('我的文风 ' + (ps.length + 1))}">
                            <div class="tm-modal-actions"><button type="button" class="tm-btn plain" data-a="c">取消</button><button type="button" class="tm-btn primary" data-a="ok">保存</button></div>`);
                        const inp = m.querySelector('#tm-style-name');
                        setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) { } }, 30);
                        const savePreset = () => {
                            const name = inp.value.trim();
                            if (!name) { try { inp.focus(); } catch (e) { } return; }
                            ps.push({ name, style: text });
                            setS('stylePresets', ps);
                            setS('style', text);
                            m.remove();
                            openSub('style');
                        };
                        m.addEventListener('click', e => {
                            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
                            if (e.target.closest('[data-a="ok"]')) savePreset();
                        });
                        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); savePreset(); } });
                    };
                    body.querySelector('#tm-style-expand').onclick = () => {
                        const m = sfModal(`<div class="tm-modal-title">文风预设</div>
                            <textarea class="tm-sf-textarea" id="tm-style-full" style="width:100%;min-height:46vh;box-sizing:border-box;line-height:1.7;font-size:14px">${esc(styleTA.value)}</textarea>
                            <div class="tm-modal-actions"><button type="button" class="tm-btn primary" data-a="ok" style="flex:1">完成</button></div>`);
                        const fullTA = m.querySelector('#tm-style-full');
                        fullTA.oninput = () => {
                            const v = fullTA.value;
                            styleTA.value = v;
                            if (curPresetIdx < 0) curBuiltin = '';
                            syncStylePills();
                            applyStyleText(v);
                        };
                        setTimeout(() => { try { fullTA.focus(); } catch (e) { } }, 30);
                        m.addEventListener('click', e => {
                            if (e.target.closest('[data-a="ok"]') || e.target === m) m.remove();
                        });
                    };
                    const cst = body.querySelector('#tm-sf-custom-start');
                    if (cst) cst.onchange = e => {
                        const v = tmParseLocalInput(e.target.value);
                        if (!Number.isFinite(v)) { toast('请选择有效的起始时间'); return; }
                        tmFreezeAllSceneTimes();
                        setS('customAnchorRealMs', Date.now());
                        setS('customAnchorVirtualMs', v);
                        openSub('style');
                        toast('自定义时间起点已更新');
                    };
                });
                break;
            }
            case 'worldbook':
                html = subHead('世界书开关') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-wb', '启用世界书', '生成时参考角色绑定的世界书设定', s.worldbookOn !== false)}
                </div>`;
                bind.push(() => { body.querySelector('#tm-sf-wb').onchange = e => setS('worldbookOn', e.target.checked); });
                break;
            case 'prompt': {
                const cs = (db.characters || []).filter(c => !c.altOf);
                const curId = s.promptCharId || (curScene() && (curScene().charIds || [])[0]) || (cs[0] || {}).id || '';
                const cc = cs.find(c => c.id === curId);
                const pSc = curScene();
                const pChars = pSc ? charsOf(pSc) : [];
                const pScope = tmPresetScope(pSc);
                const pIsMulti = pScope === 'offline_multi';
                const pTarget = pIsMulti ? pSc : (pChars[0] || null);
                const pCurBind = (pTarget && pTarget.exclusiveChatPresetByScope && pTarget.exclusiveChatPresetByScope[pScope]) || '';
                const allChatPresets = (typeof _getChatPresets === 'function') ? _getChatPresets() : ((db && db.chatPresets) || []);
                const pUserPresets = allChatPresets.filter(x => x && (x.scope || 'online_solo') === pScope && !x.isDefault);
                html = subHead('专属提示词预设') + `<div class="tm-sf-card">
                    <div class="tm-field-label">专属提示词预设</div>
                    <select class="tm-field-input" id="tm-sf-preset-bind"${pTarget ? '' : ' disabled'}>
                        <option value=""${pCurBind ? '' : ' selected'}>跟随全局</option>
                        <option value="__default__"${pCurBind === '__default__' ? ' selected' : ''}>内置默认</option>
                        ${pUserPresets.length ? `<optgroup label="我的预设">${pUserPresets.map(x => `<option value="${esc(x.id)}"${pCurBind === x.id ? ' selected' : ''}>${esc(x.name || '未命名预设')}</option>`).join('')}</optgroup>` : ''}
                    </select>
                    <div class="tm-sf-note">${!pTarget ? '先打开一个分页再设置。' : (pIsMulti
                        ? '本场景专用哪套「预设」App 的线下多人预设（不设则跟随全局启用的那套）。'
                        : '本角色专用哪套「预设」App 的线下单人预设（不设则跟随全局启用的那套）。')}</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">全局补充提示词（每次生成都会附加给 AI）</div>
                    ${sfTextarea('tm-sf-prompt', s.customPrompt, '例如：角色说话时带一点口癖；多用天气描写烘托情绪……', 6)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">角色专属补充提示词（不设则跟随全局）</div>
                    <div class="tm-options-row" id="tm-prompt-chars">${cs.map(c => `<button class="tm-pill-btn${c.id === curId ? ' active' : ''}" data-pc="${esc(c.id)}">${esc(charName(c))}</button>`).join('') || '<span class="tm-sf-note">还没有角色</span>'}</div>
                    ${cc ? `<div class="tm-field-label" style="margin-top:12px">角色补充提示词</div>
                    <select class="tm-field-input" id="tm-cprompt-mode">
                        <option value="global"${cc.tmPrompt ? '' : ' selected'}>跟随全局</option>
                        <option value="custom"${cc.tmPrompt ? ' selected' : ''}>自定义</option>
                    </select>
                    <div id="tm-cprompt-wrap" style="display:${cc.tmPrompt ? 'block' : 'none'};margin-top:10px">
                        ${sfTextarea('tm-sf-cprompt', cc.tmPrompt, '只对这个角色生效，留空则用上面的全局补充……', 5)}
                    </div>
                    <div class="tm-sf-note">只有这个角色额外附加的一段文字，和上面的预设 App 绑定不冲突。</div>` : ''}
                </div>`;
                bind.push(() => {
                    const bindSel = body.querySelector('#tm-sf-preset-bind');
                    if (bindSel && pTarget) {
                        bindSel.onchange = e => {
                            const val = e.target.value;
                            pTarget.exclusiveChatPresetByScope = pTarget.exclusiveChatPresetByScope || {};
                            if (val) pTarget.exclusiveChatPresetByScope[pScope] = val;
                            else delete pTarget.exclusiveChatPresetByScope[pScope];
                            if (typeof saveData === 'function') saveData();
                            toast(val ? (val === '__default__' ? '已绑定：内置默认预设' : '已绑定专属提示词预设') : '已跟随全局启用的预设');
                        };
                    }
                    body.querySelector('#tm-sf-prompt').onchange = e => setS('customPrompt', e.target.value.trim());
                    body.querySelectorAll('[data-pc]').forEach(b => {
                        b.onclick = () => { setS('promptCharId', b.dataset.pc); openSub('prompt'); };
                    });
                    const md = body.querySelector('#tm-cprompt-mode');
                    const cp = body.querySelector('#tm-sf-cprompt');
                    if (md && cp) {
                        md.onchange = e => {
                            const wrap = body.querySelector('#tm-cprompt-wrap');
                            if (wrap) wrap.style.display = e.target.value === 'custom' ? 'block' : 'none';
                            if (e.target.value === 'global') {
                                const ch = (db.characters || []).find(c => c.id === curId);
                                if (ch) { ch.tmPrompt = ''; if (typeof saveData === 'function') saveData(); }
                                cp.value = '';
                                toast('已跟随全局预设');
                            }
                        };
                        cp.onchange = e => {
                            const ch = (db.characters || []).find(c => c.id === curId);
                            if (!ch) return;
                            ch.tmPrompt = e.target.value.trim();
                            if (typeof saveData === 'function') saveData();
                            toast('已保存 ' + charName(ch) + ' 的专属提示词');
                        };
                    }
                });
                break;
            }
            case 'cg': {
                const api = s.cgApi || {};
                html = subHead('CG 插图') + `<div class="tm-sf-card">
                    <div class="tm-sf-switch-row">${sfSwitch('tm-sw-cg', 'CG 插图', '线下剧情里自动配插图', s.cgOn === true)}</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">CG 提示词模式</div>
                    <div class="tm-kind-chips" id="tm-cg-mode">
                        <button class="tm-kind-chip${(s.cgMode || 'combined') === 'combined' ? ' active' : ''}" data-m="combined">合并</button>
                        <button class="tm-kind-chip${s.cgMode === 'separate' ? ' active' : ''}" data-m="separate">额外请求</button>
                    </div>
                    <div class="tm-sf-note">合并：直接用主回复中的 [CG:] 文字（节省一次 API）。额外请求：另开 API 精修提示词，品质更高。</div>
                    <div class="tm-sf-switch-row" style="margin-top:10px">${sfSwitch('tm-sw-cgmulti', '一次回复多张 CG', '开启后同一段回复可生成多张插图，各自插在所描写的段落下方（更耗生图额度）', s.cgMulti === true)}</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">图片提示词 AI（独立 API）</div>
                    <div class="tm-sf-note" style="margin-bottom:8px">为「拍下此时此刻」与 CG 额外请求指定独立 LLM API（全局共用）。留空则跟随线下专属 API。</div>
                    <div class="tm-field-label">API URL</div>
                    <input class="tm-field-input" id="tm-cg-url" placeholder="https://api.openai.com/v1" value="${esc(api.url || '')}">
                    <div class="tm-field-label" style="margin-top:10px">API Key</div>
                    <input class="tm-field-input" id="tm-cg-key" placeholder="sk-..." value="${esc(api.key || '')}">
                    <div class="tm-field-label" style="margin-top:10px">Model</div>
                    <input class="tm-field-input" id="tm-cg-model" placeholder="gpt-4o-mini" value="${esc(api.model || '')}">
                    <div class="tm-field-label" style="margin-top:10px">生图 API</div>
                    <div class="tm-sf-note">CG 出图沿用「工坊 → 生图 API」那一份配置。${(typeof getWorkshopImageApi === 'function' && getWorkshopImageApi().url) ? '已就绪' : '未配置生图 API'}</div>
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sw-cg').onchange = e => { setS('cgOn', e.target.checked); };
                    body.querySelector('#tm-sw-cgmulti').onchange = e => { setS('cgMulti', e.target.checked); };
                    body.querySelectorAll('#tm-cg-mode .tm-kind-chip').forEach(b => {
                        b.onclick = () => {
                            body.querySelectorAll('#tm-cg-mode .tm-kind-chip').forEach(x => x.classList.toggle('active', x === b));
                            setS('cgMode', b.dataset.m);
                        };
                    });
                    const commit = () => {
                        const a = SET().cgApi || {};
                        SET().cgApi = Object.assign({}, a, {
                            url: body.querySelector('#tm-cg-url').value.trim(),
                            key: body.querySelector('#tm-cg-key').value.trim(),
                            model: body.querySelector('#tm-cg-model').value.trim()
                        });
                    };
                    ['#tm-cg-url', '#tm-cg-key', '#tm-cg-model'].forEach(sel => { body.querySelector(sel).onchange = commit; });
                });
                break;
            }
            case 'co':
                html = subHead('自定义思维链风格') + `<div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">描写角色心理活动的风格</div>
                    ${sfTextarea('tm-sf-co', s.coStyle, '例如：内心独白用第一人称，句子短促、带犹豫……', 5)}
                </div>`;
                bind.push(() => { body.querySelector('#tm-sf-co').onchange = e => setS('coStyle', e.target.value.trim()); });
                break;
            case 'words': {
                const wMin = s.wordsMin !== undefined ? s.wordsMin : 100;
                const wMax = s.wordsMax !== undefined ? s.wordsMax : (s.words || 500);
                html = subHead('回应字数') + `<div class="tm-sf-card">
                    <div class="tm-word-row tm-word-range">
                        <input class="tm-field-input" id="tm-word-min" type="number" inputmode="numeric" min="20" max="2000" value="${wMin}" aria-label="最少字数">
                        <span class="tm-word-sep">到</span>
                        <input class="tm-field-input" id="tm-word-max" type="number" inputmode="numeric" min="20" max="4000" value="${wMax}" aria-label="最多字数">
                        <span class="tm-word-unit">字</span>
                    </div>
                </div>`;
                bind.push(() => {
                    const commit = () => {
                        let a = parseInt(body.querySelector('#tm-word-min').value) || 100;
                        let b = parseInt(body.querySelector('#tm-word-max').value) || 500;
                        if (b <= a) b = a + 100;
                        body.querySelector('#tm-word-min').value = a;
                        body.querySelector('#tm-word-max').value = b;
                        setS('wordsMin', a); setS('wordsMax', b); setS('words', b);
                    };
                    body.querySelector('#tm-word-min').onchange = commit;
                    body.querySelector('#tm-word-max').onchange = commit;
                });
                break;
            }
            case 'comments':
                html = subHead('💬 讀者劃線評') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-pc', '讀者劃線評', null, s.pcOn !== false)}
                    <div class="tm-field-label">熱鬧程度</div>
                    ${sfPills('pcDensity', [['low', '保底（2 段 × 5 人）'], ['normal', '適中（2~3 段 × 5~7 人）'], ['high', '熱鬧（4~5 段 × 6~9 人）']], s.pcDensity || 'low')}
                </div>`;
                bind.push(() => { body.querySelector('#tm-sf-pc').onchange = e => setS('pcOn', e.target.checked); });
                break;
            case 'genuser': {
                const on = suggOn();
                const mode = suggMode();
                const picked = suggDirs().map(d => d.id);
                const gsc0 = curScene();
                const isMulti = !!(gsc0 && (gsc0.charIds || []).length > 1);
                const gcount = suggCount();
                html = subHead('回应') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-sug', '生成用户回应选择', '打开后每回写完会给几张「建议回应」卡，点一条填进输入框，改完再发', on)}
                    ${on ? `<div class="tm-field-label">生成方式</div>
                    ${sfPills('genUserMode', [['combined', '一起生成'], ['separate', '单独生成']], mode)}
                    <div class="tm-sf-note">${isMulti ? '多人模式仅支持「单独」生成（剧本式旁白切不出 user 回应段）' : (mode === 'combined' ? '与角色回应一起生成，节省一次 API 呼叫' : '角色回应后单独 API 生成，品质较稳定')}</div>
                    <div class="tm-field-label">生成数量</div>
                    <div class="tm-options-row" id="tm-gen-count">${[1, 2, 3].map(n => `<button class="tm-pill-btn${gcount === n ? ' active' : ''}" data-gencount="${n}">${n} 个选项</button>`).join('')}</div>
                    <div class="tm-sf-note">每个方向各生成 ${gcount} 条，共 ${suggDirs().length * gcount} 条</div>
                    <div class="tm-field-label">方向（每个方向一组卡）</div>
                    <div class="tm-options-row" id="tm-sub-dirs">${DIR_PRESETS().map(d => `<button class="tm-pill-btn${picked.includes(d.id) ? ' active' : ''}" data-sugdir="${d.id}">${esc(d.label)}</button>`).join('')}<button class="tm-pill-btn" id="tm-dir-add">＋ 自定义方向</button></div>
                    <div class="tm-sf-note">点一下选中或取消，至少留一个方向</div>` : ''}
                </div>`;
                bind.push(() => {
                    const sw = body.querySelector('#tm-sf-sug');
                    if (sw) sw.onchange = e => {
                        const v = e.target.checked;
                        setS('genUserOn', v);
                        setS('genUser', v ? (suggMode() === 'combined' ? 'together' : 'separate') : 'off');
                        openSub('genuser'); renderSugg();
                    };
                    body.querySelectorAll('[data-gencount]').forEach(b => {
                        b.onclick = () => { setS('genCount', parseInt(b.dataset.gencount, 10)); openSub('genuser'); };
                    });
                    body.querySelectorAll('.tm-pill-btn[data-sugdir]').forEach(b => {
                        b.onclick = () => {
                            const id = b.dataset.sugdir;
                            let ids = suggDirs().map(d => d.id);
                            if (ids.includes(id)) ids = ids.filter(x => x !== id); else ids.push(id);
                            if (!ids.length) { toast('至少留一个方向'); return; }
                            setS('sugDirs', ids);
                            b.classList.toggle('active');
                            renderSugg();
                        };
                    });
                    const add = body.querySelector('#tm-dir-add');
                    if (add) add.onclick = openDirAddModal;
                });
                break;
            }
            case 'tmapi': {
                const ta = s.api || {};
                html = subHead('此時此刻 專屬 API') + `<div class="tm-sf-card">
                    <div class="tm-field-label">API URL</div>
                    <input class="tm-field-input" id="tm-api-url" placeholder="https://api.openai.com/v1" value="${esc(ta.url || '')}">
                    <div class="tm-field-label">Key</div>
                    <input class="tm-field-input" id="tm-api-key" type="password" placeholder="sk-..." value="${esc(ta.key || '')}">
                    <div class="tm-field-label">Model</div>
                    <div style="display:flex;gap:6px"><input class="tm-field-input" id="tm-api-model" style="flex:1" placeholder="gpt-4o-mini" value="${esc(ta.model || '')}"><button class="tm-pill-btn" id="tm-api-fetch">选择模型</button></div>
                    <div class="tm-field-label" style="margin-top:10px">此時此刻 專屬溫度</div>
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">温度 ${s.temperature !== undefined ? s.temperature : '默认 0.85'}</span><input type="range" min="0" max="2" step="0.05" value="${s.temperature !== undefined ? s.temperature : 0.85}" id="tm-temp-slider"></div>
                    <div class="tm-field-label" style="margin-top:10px">流式模式</div>
                    ${sfPills('streamMode', [['follow', '跟随全局'], ['auto', '自动（推荐）'], ['on', '强制流式'], ['off', '强制非流式']], s.streamMode || 'follow')}
                    <div style="margin-top:10px"><button class="tm-pill-btn" id="tm-api-clear">清除（回退全局 API）</button></div>
                </div>`;
                bind.push(() => {
                    const saveApi = () => {
                        const cur = SET().api || {};
                        cur.url = body.querySelector('#tm-api-url').value.trim();
                        cur.key = body.querySelector('#tm-api-key').value.trim();
                        cur.model = body.querySelector('#tm-api-model').value.trim();
                        cur.provider = cur.provider || '';
                        setS('api', cur);
                    };
                    body.querySelector('#tm-api-url').onchange = saveApi;
                    body.querySelector('#tm-api-key').onchange = saveApi;
                    body.querySelector('#tm-api-model').onchange = saveApi;
                    body.querySelector('#tm-temp-slider').oninput = e => {
                        const v = parseFloat(e.target.value);
                        setS('temperature', v);
                        e.target.previousElementSibling.textContent = '温度 ' + v;
                    };
                    body.querySelector('#tm-api-fetch').onclick = async () => {
                        saveApi();
                        const a = SET().api || {};
                        if (!a.url || !a.key) { toast('请先填写 API URL 与 Key'); return; }
                        try {
                            const r = await fetch(a.url.replace(/\/$/, '') + '/models', { headers: { 'Authorization': 'Bearer ' + a.key } });
                            const j = await r.json();
                            const ids = (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean);
                            if (!ids.length) { toast('未取得任何模型'); return; }
                            const mm = sfModal(`<div class="tm-modal-title">选择模型</div><div style="max-height:50vh;overflow:auto">${ids.map(id => `<button class="tm-pill-btn" data-model="${esc(id)}" style="display:block;width:100%;margin:4px 0">${esc(id)}</button>`).join('')}</div>`);
                            mm.addEventListener('click', e => {
                                const b = e.target.closest('[data-model]');
                                if (!b) return;
                                const cur = SET().api || {}; cur.model = b.dataset.model; setS('api', cur);
                                body.querySelector('#tm-api-model').value = cur.model;
                                mm.remove(); toast('已选择 ' + cur.model);
                            });
                        } catch (e) { toast('拉取失败'); }
                    };
                    body.querySelector('#tm-api-clear').onclick = () => { setS('api', null); openSub('tmapi'); toast('已回退全局 API'); };
                });
                break;
            }
            case 'mem': {
                const mm = SET().memMode || 'traditional';
                const MEM_HINT = {
                    traditional: '<b>传统总结</b>：按设定频率把聊过的剧情自动总结成文字记忆，之后的聊天会直接带上这些总结。',
                    summary: '<b>总结向量</b>：先总结成总结卡，再按当前话题做向量召回，聊到相关内容时才带回来；需要配好 Embedding API。',
                    vector: '<b>向量记忆</b>：不写总结，直接把聊天原文切块入库，聊到相关话题时把当时的原话带回来；需要配好 Embedding API。'
                };
                html = subHead('记忆方式') + `<div class="tm-sf-card">
                    <div class="tm-options-row" style="padding:14px 16px 4px">
                        ${pill('traditional', '传统总结', 'memMode', mm)}
                        ${pill('summary', '总结向量', 'memMode', mm)}
                        ${pill('vector', '向量记忆', 'memMode', mm)}
                    </div>
                    <div class="tm-sf-note">${MEM_HINT[mm] || ''}${mm === 'traditional' ? '' : '<br>没配 Embedding API 或调用失败时，自动用关键词/最近总结兜底。'}</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">总结剧情</div>
                    <div class="tm-set-row" id="tm-mem-sumcfg" style="cursor:pointer">
                        <div class="tm-set-label">对话总结设置
                            <div class="tm-set-hint">自动总结开关、频率、按事件拆分、总结字数、自定义总结要求</div>
                        </div>
                        <svg class="tm-sf-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c0c4cc" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
                    </div>
                    <div class="tm-set-row" id="tm-mem-recs" style="cursor:pointer">
                        <div class="tm-set-label">总结记录
                            <div class="tm-set-hint">查看、编辑、删除已经生成的总结</div>
                        </div>
                        <svg class="tm-sf-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c0c4cc" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
                    </div>
                    <div class="tm-options-row" style="padding:14px 16px 4px">
                        <button class="tm-pill-btn" id="tm-mem-now">立即总结</button>
                    </div>
                    <div class="tm-sf-note">自动总结会按设定频率自己运行；想现在生成，点「立即总结」选择要总结的起止段落。</div>
                </div>`;
                bind.push(() => {
                    body.querySelectorAll('.tm-pill-btn[data-set="memMode"]').forEach(b => {
                        b.onclick = () => {
                            const v = b.dataset.v;
                            setS('memMode', v);
                            if (v !== 'traditional') toast('已切换；配好 Embedding API 后语义召回更准');
                            openSub('mem');
                        };
                    });
                    const sumCfgRow = body.querySelector('#tm-mem-sumcfg');
                    if (sumCfgRow) sumCfgRow.onclick = () => openSub('summary');
                    const recsRow = body.querySelector('#tm-mem-recs');
                    if (recsRow) recsRow.onclick = () => openSub('records');
                    const sumNowBtn = body.querySelector('#tm-mem-now');
                    if (sumNowBtn) sumNowBtn.onclick = () => openRangeSumModal();
                });
                break;
            }
                        case 'summary': {
                const basis = s.sumBasis || 'count';
                const bigBasis = s.bigBasis || 'count';
                html = subHead('对话总结') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-sum', '自动总结', null, s.autoSummaryOn !== false)}
                    <div class="tm-field-label">总结依据</div>
                    ${sfPills('sumBasis', [['count', '按条数'], ['day', '按天'], ['12h', '每12小时']], basis)}
                    <div class="tm-sf-note">按天＝一天过完总结一条；每12小时＝聊得多时更早总结</div>
                    ${basis === 'count' ? `<div class="tm-field-label">每几轮自动总结</div>
                    <div class="tm-word-row"><input class="tm-field-input" id="tm-sum-every" type="number" min="2" max="100" value="${s.autoSummaryEvery || 12}"><span>轮</span></div>` : `<div class="tm-field-label">一天从几点算起</div>
                    ${sfPills('dayStart', [['0', '0 点'], ['4', '4 点'], ['5', '5 点'], ['6', '6 点']], String(tmDayStartHour(s)))}
                    <div class="tm-sf-note">设 5 点＝凌晨的剧情仍算前一天，不会被切成两条；每12小时也按这个起点划分。</div>`}
                    ${sfSwitch('tm-sf-split', '按事件拆分记忆', '开启后 AI 先判断这段剧情有几件独立的事，按糯叽叽同款事件块分别存成 1~5 条记忆，并记录每件事对应的消息范围', !!s.eventSplit)}
                    <div class="tm-field-label">每次最多拆几件事</div>
                    ${sfPills('eventSplitMax', [['3', '3 件'], ['5', '5 件']], String(s.eventSplitMax || 5))}
                    ${sfSwitch('tm-sf-growrel', '记录关系成长', '关闭后总结不再提取 [成长-关系]（角色对玩家的细微行为变化）', s.sumGrowRel !== false)}
                    ${sfSwitch('tm-sf-growself', '记录自我成长', '关闭后总结不再提取 [成长-自我]（角色自己生活/内心的小变化）', s.sumSelfGrow !== false)}
                    ${sfSwitch('tm-sf-facts', '记录关键事实', '开启后提取 [事实]/[事实失效]，并在下次总结时自动去重、沿用仍有效的事实', s.sumFactsOn !== false)}
                    <div class="tm-field-label">额外关注主题</div>
                    <input class="tm-field-input" id="tm-sum-focus" placeholder="用逗号分隔" value="${esc(s.sumFocusTopics || '')}">
                    <div class="tm-sf-note">固定主题：工作、感情、家庭、友情、学业、健康、情绪、日常、计划、回忆、冲突、和好、成长、兴趣、金钱、旅行、节日。写在这里的主题会追加给 AI 选用。</div>
                    ${sfSwitch('tm-sf-big', '自动二次总结', '小总结攒够指定数量、或每过完一天，就自动合成大总结', !!s.bigAuto)}
                    ${s.bigAuto ? `<div class="tm-field-label">合并依据</div>
                    ${sfPills('bigBasis', [['count', '按条数'], ['day', '按天'], ['12h', '每12小时']], bigBasis)}
                    <div class="tm-sf-note">按天＝一天过完合成一条；每12小时＝聊得多时更早合成</div>
                    ${bigBasis === 'count' ? `<div class="tm-field-label">每几条小总结合成一次</div>
                    ${sfPills('bigEvery', [['3', '3 条'], ['5', '5 条'], ['8', '8 条']], s.bigEvery || 5)}` : (basis === 'count' ? `<div class="tm-field-label">一天从几点算起</div>
                    ${sfPills('dayStart', [['0', '0 点'], ['4', '4 点'], ['5', '5 点'], ['6', '6 点']], String(tmDayStartHour(s)))}
                    <div class="tm-sf-note">设 5 点＝凌晨的剧情仍算前一天，不会被切成两条</div>` : `<div class="tm-sf-note">使用上方的「一天从几点算起」。</div>`)}` : ''}
                    <div class="tm-field-label">上次总结到第几条</div>
                    <div class="tm-word-row">
                        <input class="tm-field-input" id="tm-sum-cursor" type="number" min="0" value="${curScene() ? (curScene().sumUntil || 0) : 0}">
                        <span>/ ${curScene() ? (curScene().paras || []).length : 0}</span>
                        <button class="tm-pill-btn" id="tm-sum-cursor-save">保存</button>
                    </div>
                    <div class="tm-sf-note">出现重复总结或从头重总结时，改成正确条数；填 0 从第 1 条重来。</div>
                    <div class="tm-field-label">总结字数</div>
                    <div class="tm-word-row">
                        <input class="tm-field-input" id="tm-sum-words" style="flex:1;min-width:0;text-align:left;padding-left:14px" placeholder="100-150" value="${esc(s.sumWords || '')}">
                        <button class="tm-pill-btn" id="tm-sum-words-auto">自动</button>
                    </div>
                    <div class="tm-sf-note">条数越多给的字数越多；填「100-150」这种区间也行，留空＝按这次总结的条数自动决定。</div>
                    <div class="tm-field-label">自定义总结要求</div>
                    ${sfTextarea('tm-sf-sumprompt', s.sumPromptText, '自定义总结要求', 4)}
                    <div class="tm-options-row">
                        <button class="tm-pill-btn" id="tm-sum-preset-pick">选用预设</button>
                        <button class="tm-pill-btn" id="tm-sum-preset-save">存为预设</button>
                        <button class="tm-pill-btn" id="tm-sum-preset-global">设为全局预设</button>
                    </div>
                    <div class="tm-sf-note">不影响结构化字段、关键词、日期等格式规则；留空则用默认。总结会自动参考角色人设、绑定的世界书、用户设定、时间信息和前情总结，并提取时间线、关键词、重要度、情绪、主题、悬念、立场、成长、关键事实与失效事实。</div>
                    <div class="tm-set-row" id="tm-sum-exclude" style="cursor:pointer">
                        <div class="tm-set-label">批量排除聊天记录
                            <div class="tm-set-hint">整段旧剧情不再送给 AI，可随时还原</div>
                        </div>
                        <svg class="tm-sf-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c0c4cc" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
                    </div>
                    <div class="tm-options-row" style="padding:14px 16px 4px">
                        <button class="tm-pill-btn" id="tm-sum-now">立即总结</button>
                        <button class="tm-pill-btn" id="tm-sum-records">查看总结记录</button>
                    </div>
                    <div class="tm-sf-note">总结会写入共享记忆，在线上聊天和群聊中也能看到。</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">与线上联动</div>
                    ${sfSwitch('tm-sf-share', '让名单上的人知道这条线', '关掉会撤回已经写进角色记忆的条数', curScene() ? curScene().shareMemory !== false : true)}
                    <div class="tm-field-label">线上记忆注入深度</div>
                    ${sfPills('memInjectDepth', [['0', '全部'], ['4', '4 条'], ['8', '8 条'], ['12', '12 条'], ['20', '20 条']], String(s.memInjectDepth || 0))}
                    <div class="tm-sf-note">线下写的总结注入线上聊天时带几篇（收藏过的总会带）。条数多会更连贯，但更吃上下文。</div>
                    ${sfSwitch('tm-sf-calach', '🏆 剧情成就入日历', null, s.calAchOn !== false)}
                    ${sfSwitch('tm-sf-callove', '💑 恋爱路程入日历', null, s.calLoveOn !== false)}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-sum').onchange = e => setS('autoSummaryOn', e.target.checked);
                    body.querySelector('#tm-sf-split').onchange = e => setS('eventSplit', e.target.checked);
                    body.querySelector('#tm-sf-growrel').onchange = e => setS('sumGrowRel', e.target.checked);
                    body.querySelector('#tm-sf-growself').onchange = e => setS('sumSelfGrow', e.target.checked);
                    body.querySelector('#tm-sf-facts').onchange = e => setS('sumFactsOn', e.target.checked);
                    const focusInp = body.querySelector('#tm-sum-focus');
                    if (focusInp) focusInp.onchange = e => setS('sumFocusTopics', e.target.value.trim());
                    body.querySelector('#tm-sf-big').onchange = e => setS('bigAuto', e.target.checked);
                    body.querySelector('#tm-sf-calach').onchange = e => setS('calAchOn', e.target.checked);
                    body.querySelector('#tm-sf-callove').onchange = e => setS('calLoveOn', e.target.checked);
                    const shareSw = body.querySelector('#tm-sf-share');
                    if (shareSw) shareSw.onchange = e => {
                        const sc = curScene(); if (!sc) return;
                        sc.shareMemory = e.target.checked;
                        if (!e.target.checked) {
                            const n = tmWithdrawMemory(sc.id);
                            if (n) toast('已撤回 ' + n + ' 条写入角色的记忆');
                        } else {
                            writeBackForScene(sc);
                        }
                        saveCfg();
                    };
                    body.querySelector('#tm-sum-now').onclick = () => openRangeSumModal();
                    body.querySelector('#tm-sum-records').onclick = () => openSummaryRecords();
                    body.querySelector('#tm-sum-exclude').onclick = () => openExcludeMgr();
                    const sp = body.querySelector('#tm-sf-sumprompt');
                    if (sp) sp.onchange = e => setS('sumPromptText', e.target.value);
                    const sw2 = body.querySelector('#tm-sum-words');
                    if (sw2) sw2.onchange = e => setS('sumWords', e.target.value.trim());
                    const swAuto = body.querySelector('#tm-sum-words-auto');
                    if (swAuto) swAuto.onclick = () => { setS('sumWords', ''); openSub('summary'); toast('总结字数已设为自动'); };
                    const ev = body.querySelector('#tm-sum-every');
                    if (ev) ev.onchange = e => {
                        const v = Math.max(2, Math.min(100, parseInt(e.target.value) || 12));
                        e.target.value = v;
                        setS('autoSummaryEvery', v);
                    };
                    const cs = body.querySelector('#tm-sum-cursor-save');
                    if (cs) cs.onclick = () => {
                        const sc = curScene(); if (!sc) return;
                        const v = Math.max(0, parseInt(body.querySelector('#tm-sum-cursor').value) || 0);
                        sc.sumUntil = Math.min(v, (sc.paras || []).length);
                        saveCfg();
                        toast('已校正：上次总结到第 ' + sc.sumUntil + ' 条');
                    };
                    const pick = body.querySelector('#tm-sum-preset-pick');
                    if (pick) pick.onclick = () => {
                        const list = SUM_PRESETS(s);
                        const m = sfModal(`<div class="tm-modal-title">选用总结预设</div>
                            <div style="display:flex;flex-direction:column;gap:8px;padding:6px 0">
                                ${list.map((x, i) => `<button class="tm-pill-btn" data-sumpre="${i}" style="text-align:left;white-space:normal">${esc(x.name)}</button>`).join('')}
                            </div>`);
                        m.querySelectorAll('[data-sumpre]').forEach(b => {
                            b.onclick = () => {
                                const it = list[+b.dataset.sumpre];
                                setS('sumPromptText', it.text || '');
                                m.remove(); openSub('summary'); toast('已套用「' + it.name + '」');
                            };
                        });
                    };
                    const sv = body.querySelector('#tm-sum-preset-save');
                    if (sv) sv.onclick = () => {
                        const v = body.querySelector('#tm-sf-sumprompt').value.trim();
                        if (!v) { toast('先写总结要求'); return; }
                        const name = prompt('预设名称：', '我的总结预设 ' + ((s.sumPresets || []).length + 1));
                        if (!name) return;
                        const ps = (s.sumPresets || []).slice();
                        ps.push({ name, text: v });
                        setS('sumPresets', ps);
                        setS('sumPromptText', v);
                        toast('已保存预设「' + name + '」');
                    };
                    const gl = body.querySelector('#tm-sum-preset-global');
                    if (gl) gl.onclick = () => {
                        const v = body.querySelector('#tm-sf-sumprompt').value.trim();
                        if (!v) { toast('先写总结要求'); return; }
                        setS('sumPromptText', v);
                        setS('sumPromptGlobal', v);
                        toast('已设为全局预设，之后新分页默认用它');
                    };
                });
                break;
            }
                        case 'records': {
                openSummaryRecords();
                return;
            }
            case 'exclude': {
                openExcludeMgr();
                return;
            }
            case 'tts': {
                const nv = s.narrator || {};
                const nvOn = !!nv.enabled;
                const nvSrc = nv.source || 'char';
                const nvSpeed = typeof nv.speed === 'number' ? nv.speed : 1;
                const tChars = (db.characters || []).filter(c => !c.altOf);
                const tMode = s.ttsMode || 'smart';
                const MODE_HINT = {
                    smart: '对白＋情感句：选读引号内的对白与感叹句，跳过纯景物描写',
                    dialogue: '仅朗读引号内的对白；整段都没有引号时改读“”或 "" 内的对白',
                    full: '朗读角色的完整输出'
                };
                const setNv = patch => {
                    const cur = Object.assign({ enabled: false, source: 'char', charId: '', voiceId: '', speed: 1 }, SET().narrator || {});
                    setS('narrator', Object.assign(cur, patch));
                };
                html = subHead('语音生成') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-tts', '启用语音', '角色段落可播放 TTS 语音（需设定 MiniMax API）', s.ttsOn !== false)}
                    ${sfSwitch('tm-sf-ttsauto', '自动播放', 'AI 生成完成后自动朗读对话', !!s.ttsAuto)}
                    <div class="tm-field-label">朗读模式</div>
                    ${sfPills('ttsMode', [['smart', '智能模式'], ['dialogue', '仅对话'], ['full', '全文']], tMode)}
                    <div class="tm-sf-note">${MODE_HINT[tMode] || ''}</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">旁白</div>
                    ${sfSwitch('tm-sf-nv', '旁白单独声线', '台词用角色自己的声音，台词以外的叙述换另一个声线来念', nvOn)}
                    ${nvOn ? `<div class="tm-field-label">旁白用谁的声线</div>
                    ${sfPills('nvSrc', [['char', '借用角色声线'], ['custom', '自填音色 ID']], nvSrc)}
                    ${nvSrc === 'char' ? `<div class="tm-set-row">
                        <div class="tm-set-label">选择一个角色的声线</div>
                        <select class="tm-sf-sel" id="tm-nv-char">${tChars.map(c => `<option value="${c.id}"${nv.charId === c.id ? ' selected' : ''}>${esc(charName(c))}</option>`).join('')}</select>
                    </div>
                    <div class="tm-sf-note">旁白会用这个角色在聊天设置 / 名册里配好的声线念（供应商、音色、语速都跟它走）。想在名册建一个专属旁白角色也可以。</div>`
                        : `<div class="tm-field-label">音色 ID</div>
                    <input class="tm-field-input" id="tm-nv-id" placeholder="旁白音色 ID" value="${esc(nv.voiceId || '')}" style="margin:0 16px;width:calc(100% - 32px);box-sizing:border-box">
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">语速 ${nvSpeed.toFixed(2)}</span><input type="range" min="0.6" max="1.6" step="0.05" value="${nvSpeed}" id="tm-nv-speed"></div>
                    <div class="tm-sf-note">填你在语音供应商那边的音色 ID，需要先在 API 设定里配好这家的 Key。</div>`}
                    ${tMode === 'dialogue' ? `<div class="tm-sf-note" style="color:#c47a3a">「仅对话」模式不念旁白，切到「智能模式」或「全文」才会听到旁白声线</div>` : ''}` : ''}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-tts').onchange = e => { setS('ttsOn', e.target.checked); openSub('tts'); };
                    body.querySelector('#tm-sf-ttsauto').onchange = e => setS('ttsAuto', e.target.checked);
                    body.querySelector('#tm-sf-nv').onchange = e => { setNv({ enabled: e.target.checked }); openSub('tts'); };
                    body.querySelectorAll('.tm-pill-btn[data-set="ttsMode"]').forEach(b => {
                        b.onclick = () => { setS('ttsMode', b.dataset.v); openSub('tts'); };
                    });
                    body.querySelectorAll('.tm-pill-btn[data-set="nvSrc"]').forEach(b => {
                        b.onclick = () => { setNv({ source: b.dataset.v }); openSub('tts'); };
                    });
                    const nvc = body.querySelector('#tm-nv-char');
                    if (nvc) nvc.onchange = e => setNv({ charId: e.target.value });
                    const nvi = body.querySelector('#tm-nv-id');
                    if (nvi) nvi.onchange = e => setNv({ voiceId: e.target.value.trim() });
                    const nvs = body.querySelector('#tm-nv-speed');
                    if (nvs) nvs.oninput = e => {
                        const v = parseFloat(e.target.value);
                        setNv({ speed: v });
                        e.target.previousElementSibling.textContent = '语速 ' + v.toFixed(2);
                    };
                });
                break;
            }
                        case 'noise': {
                const nType = SET().noiseType || 'ocean';
                const vol = typeof s.noiseVol === 'number' ? s.noiseVol : 0.5;
                html = subHead('背景白噪音') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-noise', '背景白噪音', null, s.noiseOn !== false)}
                    <div class="tm-field-label">预设</div>
                    ${sfPills('noiseType', [['ocean', '海浪'], ['cafe', '翻书'], ['night', '夜晚'], ['market', '市集'], ['birds', '鸟叫'], ['none', '无']], nType.indexOf('sfx:') === 0 ? '' : nType)}
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">音量 ${Math.round(vol * 100)}%</span><input type="range" min="0" max="100" step="1" value="${Math.round(vol * 100)}" id="tm-noise-vol"></div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">自定义白噪音</div>
                    <div id="tm-noise-custom" style="padding:6px 16px"></div>
                    <div class="tm-field-label">名称</div>
                    <input class="tm-field-input" id="tm-noise-name" placeholder="名称" maxlength="12" style="margin:0 16px;width:calc(100% - 32px);box-sizing:border-box">
                    <div class="tm-field-label">音频 URL（可选，或上传文件）</div>
                    <input class="tm-field-input" id="tm-noise-url" placeholder="https://…" style="margin:0 16px;width:calc(100% - 32px);box-sizing:border-box">
                    <div class="tm-options-row" style="padding:14px 16px 16px">
                        <button class="tm-pill-btn" id="tm-noise-url-add">添加</button>
                        <button class="tm-pill-btn" id="tm-noise-up">上传文件</button>
                    </div>
                    <input type="file" id="tm-noise-file" accept="audio/*" style="display:none">
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-noise').onchange = e => {
                        setS('noiseOn', e.target.checked);
                        if (e.target.checked) { if (!noiseSrc && !noiseAudio) toggleNoise(null); }
                        else stopNoiseAll();
                    };
                    body.querySelectorAll('.tm-pill-btn[data-set="noiseType"]').forEach(b => {
                        b.onclick = () => {
                            setS('noiseType', b.dataset.v);
                            stopNoiseAll();
                            if (SET().noiseOn !== false) toggleNoise(null);
                            openSub('noise');
                        };
                    });
                    const volEl = body.querySelector('#tm-noise-vol');
                    volEl.oninput = e => {
                        e.target.previousElementSibling.textContent = '音量 ' + e.target.value + '%';
                    };
                    volEl.onchange = e => {
                        setS('noiseVol', parseInt(e.target.value) / 100);
                        if (noiseSrc || noiseAudio) { stopNoiseAll(); if (SET().noiseOn !== false) toggleNoise(null); }
                    };
                    renderCustomNoises(body.querySelector('#tm-noise-custom'));
                    body.querySelector('#tm-noise-url-add').onclick = () => {
                        const url = body.querySelector('#tm-noise-url').value.trim();
                        const name = body.querySelector('#tm-noise-name').value.trim() || '自定义';
                        if (!url) { toast('先填音频 URL'); return; }
                        fetch(url).then(r => r.blob()).then(b => {
                            if (b.size > 8 * 1024 * 1024) { toast('音效档案过大（上限 8MB）'); return Promise.reject(); }
                            return window.MinimaxVoice.addSfx('tm-noise', b, { label: name });
                        }).then(() => { renderCustomNoises(body.querySelector('#tm-noise-custom')); toast('已添加'); }).catch(() => { });
                    };
                    body.querySelector('#tm-noise-up').onclick = () => body.querySelector('#tm-noise-file').click();
                    body.querySelector('#tm-noise-file').onchange = e => {
                        const f = e.target.files[0];
                        if (!f) return;
                        if (f.size > 8 * 1024 * 1024) { toast('音效档案过大（' + Math.round(f.size / 1024 / 1024) + 'MB），请使用小于 8MB 的档案'); e.target.value = ''; return; }
                        const name = body.querySelector('#tm-noise-name').value.trim() || f.name.replace(/\.[^.]+$/, '');
                        window.MinimaxVoice.addSfx('tm-noise', f, { label: name }).then(() => {
                            renderCustomNoises(body.querySelector('#tm-noise-custom'));
                            toast('已添加「' + name + '」');
                        });
                        e.target.value = '';
                    };
                });
                break;
            }
                        case 'beauty':
            case 'appearance': {
                const sTheme = s.theme || 'classic';
                const gSc = curScene();
                const wpCharId = gSc ? (gSc.charIds || [])[0] : '';
                const wpChar = wpCharId ? getChar(wpCharId) : null;
                const wpNow = tmWallpaperFor(gSc);
                const hasCharWp = !!(wpCharId && s.tmWallpapers && s.tmWallpapers[wpCharId]);
                const hasGlobalWp = !!s.tmWallpaperGlobal;
                const wpBlur = clampNum(s.tmWallpaperBlur, 0, 30, 0);
                const wpVeil = clampNum(s.tmWallpaperVeil, 0, 1, 0.35);
                const wpPrev = wpNow.url || ((wpChar && (wpChar.avatar || wpChar.avatarUrl)) || '');
                html = subHead('画面美化') + `<div class="tm-sf-card">
                    <div class="tm-field-label">线下专属字体</div>
                    <div class="tm-ap-select-wrap">
                        <select class="tm-ap-select" id="tm-font-select"${tmFontStack(s.tmFontId) ? ` style="font-family:${tmFontStack(s.tmFontId)}"` : ''}>
                            <option value="default"${(s.tmFontId || 'default') === 'default' ? ' selected' : ''}>默认（跟随美化主题）</option>
                            ${tmFontLibList().map(p => `<option value="lib:${esc(p.name)}"${(s.tmFontId === ('lib:' + p.name)) ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
                        </select>
                    </div>
                    ${tmFontLibList().length ? '' : '<div class="tm-sf-note" style="padding:8px 16px 16px">字体库里还没有导入的字体，先去美化 App 里导入</div>'}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">背景壁纸</div>
                    <div class="tm-sf-note">不设定时用角色头像做模糊背景；单角色壁纸优先于所有角色共用壁纸</div>
                    <div class="tm-ap-wp-row">
                        <div class="tm-ap-wp-actions">
                            ${wpCharId ? `<div class="tm-ap-wp-line">
                                <button class="tm-ap-btn" id="tm-wp-char">${hasCharWp ? '更换此角色壁纸' : '设为此角色壁纸'}</button>
                                ${hasCharWp ? '<button class="tm-ap-icon-btn" id="tm-wp-char-clear" aria-label="清除壁纸">✕</button>' : ''}
                            </div>` : '<div class="tm-sf-note" style="padding:0">先选好角色，再设这个角色的壁纸</div>'}
                            <div class="tm-ap-wp-line">
                                <button class="tm-ap-btn" id="tm-wp-all">${hasGlobalWp ? '更换所有角色壁纸' : '设为所有角色壁纸'}</button>
                                ${hasGlobalWp ? '<button class="tm-ap-icon-btn" id="tm-wp-all-clear" aria-label="清除壁纸">✕</button>' : ''}
                            </div>
                        </div>
                        <div class="tm-ap-wp-preview" id="tm-wp-preview" style="${wpPrev ? `background-image:url(&quot;${esc(wpPrev)}&quot;)` : ''}">${wpPrev ? '' : '跟随角色头像'}</div>
                    </div>
                    ${wpNow.url ? `<div class="tm-ap-slider"><span class="tm-ap-slider-label">模糊</span><input type="range" min="0" max="30" step="1" value="${wpBlur}" id="tm-wp-blur"><span class="tm-ap-slider-val">${wpBlur}px</span></div>
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">遮罩浓度</span><input type="range" min="0" max="1" step="0.05" value="${wpVeil}" id="tm-wp-veil"><span class="tm-ap-slider-val">${Math.round(wpVeil * 100)}%</span></div>` : ''}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-css-headrow" id="tm-css-fold">
                        <div class="tm-css-headlabel">自定义 CSS</div>
                        <div class="tm-css-headctl">
                            <span class="tm-css-fold-meta" id="tm-css-meta">${(s.cssCode || '').length} 字符${s.cssCode ? ' · 已启用' : ' · 未使用'}</span>
                            <span class="tm-css-arrow${tmCssUI.fold ? ' open' : ''}" id="tm-css-arrow">›</span>
                        </div>
                    </div>
                    <div class="tm-css-fold-body" id="tm-css-fold-body" style="display:${tmCssUI.fold ? 'block' : 'none'}">
                        <textarea class="tm-bubble-css" id="tm-sf-css" rows="10" spellcheck="false" placeholder="CSS代码...">${esc(s.cssCode || '')}</textarea>
                        ${(() => {
                            const cps = s.cssPresets || [];
                            const curTheme = s.theme || 'classic';
                            const cssOn = !!(s.cssOn && s.cssCode);
                            let sel = '';
                            if (cssOn) {
                                if ((TM_BUILTIN_CSS[curTheme] || '') === s.cssCode) sel = 'theme:' + curTheme;
                                else {
                                    const k = cps.findIndex(pr => pr.code === s.cssCode);
                                    if (k >= 0) sel = 'css:' + k;
                                }
                            }
                            return `<div class="tm-ap-select-wrap">
                            <select class="tm-ap-select" id="tm-css-preset-select">
                                <option value=""${sel ? '' : ' selected'}>${cssOn ? '当前是手写的 CSS' : '选择预设…'}</option>
                                ${tmVisibleThemes().map(([id, l]) => `<option value="theme:${id}"${sel === 'theme:' + id ? ' selected' : ''}>${l}</option>`).join('')}
                                ${cps.map((pr, k) => `<option value="css:${k}"${sel === 'css:' + k ? ' selected' : ''}>${esc(pr.name)}</option>`).join('')}
                            </select>
                        </div>`;
                        })()}
                        <div class="tm-bubble-btns">
                            <button type="button" class="tm-bubble-btn" id="tm-css-apply">应用</button>
                            <button type="button" class="tm-bubble-btn" id="tm-css-save">存为预设</button>
                            <button type="button" class="tm-bubble-btn" id="tm-css-manage">管理</button>
                            <button type="button" class="tm-bubble-btn" id="tm-css-export">导出</button>
                            <label class="tm-bubble-btn" for="tm-css-file-a" title="可一次选择多个文件，每个文件存为一个以文件名命名的预设">导入<input type="file" id="tm-css-file-a" accept=".css,.txt,.docx,text/css,text/plain,text/*" multiple hidden></label>
                            <button type="button" class="tm-bubble-btn" id="tm-css-reset">重置</button>
                        </div>
                        </div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">阅读</div>
                    ${sfSwitch('tm-sw-page', '翻页模式', null, !!s.pageMode)}
                    ${sfSwitch('tm-sw-jump', '快捷跳转键', null, !!s.jumpNav)}
                    ${sfSwitch('tm-sw-anim', '关闭所有动效', null, !!s.noAnim)}
                    <div class="tm-field-label">正文文字大小</div>
                    <div class="tm-font-size-box${s.fontLock ? ' is-locked' : ''}">
                        <div class="tm-font-size-head">
                            <span class="tm-ap-slider-label" id="tm-font-size-label">字号 ${s.fontSize || 17}px</span>
                            <button type="button" class="tm-pill-btn${s.fontLock ? ' active' : ''}" id="tm-font-lock">${s.fontLock ? '解锁字级' : '锁定字级'}</button>
                        </div>
                        <div class="tm-ap-slider tm-font-size-slider">
                            <input type="range" min="14" max="24" step="1" value="${s.fontSize || 17}" id="tm-font-slider" ${s.fontLock ? 'disabled' : ''}>
                        </div>
                    </div>
                </div>`;
                bind.push(() => {
                    body.querySelectorAll('[data-theme-tile]').forEach(b => {
                        b.onclick = () => {
                            setS('theme', b.dataset.themeTile);
                            setS('cssOn', false);
                            applyCustomCss(); applyTheme(); applyAppearance();
                            openSub('appearance');
                            toast('已换成「' + ((TM_THEMES.find(t => t[0] === b.dataset.themeTile) || ['', '主题'])[1]) + '」');
                        };
                    });
                    body.querySelectorAll('.tm-pill-btn[data-set="__theme"]').forEach(b => {
                        b.onclick = () => { setS('theme', b.dataset.v); openSub('appearance'); };
                    });
                    // 自定义 CSS：点标题就地展开，不跳页
                    const fold = body.querySelector('#tm-css-fold');
                    const foldBody = body.querySelector('#tm-css-fold-body');
                    const arrow = body.querySelector('#tm-css-arrow');
                    if (fold) fold.onclick = () => {
                        tmCssUI.fold = foldBody.style.display === 'none';
                        foldBody.style.display = tmCssUI.fold ? 'block' : 'none';
                        arrow.classList.toggle('open', tmCssUI.fold);
                    };
                    const ta = body.querySelector('#tm-sf-css');
                    const meta = body.querySelector('#tm-css-meta');
                    const lenEl = body.querySelector('#tm-code-len');
                    const sync = () => {
                        const dirty = (ta.value || '') !== (SET().cssCode || '');
                        if (meta) meta.textContent = (ta.value || '').length + ' 字符' + (SET().cssCode && SET().cssOn !== false ? ' · 已启用' : ' · 未使用') + (dirty ? ' · 未套用' : '');
                        if (lenEl) lenEl.textContent = (ta.value || '').length + ' 字符';
                    };
                    if (ta) ta.oninput = sync;
                    body.querySelectorAll('[data-css-use]').forEach(b => {
                        b.onclick = e => {
                            if (e.target.closest('[data-css-del]')) return;
                            const pr = (SET().cssPresets || [])[+b.dataset.cssUse]; if (!pr) return;
                            setS('cssCode', pr.code); setS('cssOn', true);
                            applyCustomCss(); openSub('appearance');
                            toast('已套用预设「' + pr.name + '」');
                        };
                    });
                    body.querySelectorAll('[data-css-del]').forEach(b => {
                        b.onclick = e => {
                            e.stopPropagation();
                            const ps = SET().cssPresets || [];
                            if (!confirm('删除预设「' + (ps[+b.dataset.cssDel] || {}).name + '」？')) return;
                            ps.splice(+b.dataset.cssDel, 1);
                            setS('cssPresets', ps); openSub('appearance');
                        };
                    });
                    const expBtn = body.querySelector('#tm-css-export');
                    if (expBtn) expBtn.onclick = () => {
                        const code = (ta.value || '');
                        if (!code.trim()) { toast('还没有 CSS 可以导出'); return; }
                        const blob = new Blob([code], { type: 'text/css;charset=utf-8' });
                        const a = document.createElement('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = '此时此刻-自定义CSS.css';
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
                        toast('已导出 CSS 文件');
                    };
                    const apBtn = body.querySelector('#tm-css-apply');
                    if (apBtn) apBtn.onclick = () => {
                        const v = ta.value || '';
                        setS('cssCode', v); setS('cssOn', !!v.trim());
                        applyCustomCss();
                        sync();
                        toast(v.trim() ? '已套用自定义 CSS' : 'CSS 为空，已回到预设主题');
                    };
                    const rsBtn = body.querySelector('#tm-css-reset');
                    if (rsBtn) rsBtn.onclick = () => {
                        if (!confirm('重置 CSS')) return;
                        setS('cssCode', ''); setS('cssOn', false); setS('theme', 'classic');
                        applyTheme();
                        openSub('appearance');
                        toast('已恢复默认预设');
                    };
                    const svBtn = body.querySelector('#tm-css-save');
                    // 预设下拉框：选中即套用
                    const psSel = body.querySelector('#tm-css-preset-select');
                    if (psSel) psSel.onchange = () => {
                        const v = psSel.value || '';
                        if (!v) return;
                        if (v.indexOf('theme:') === 0) {
                            const id = v.slice(6);
                            const code = TM_BUILTIN_CSS[id] || '';
                            setS('theme', id);
                            setS('cssCode', code);
                            setS('cssOn', !!code.trim());
                            applyCustomCss(); applyTheme(); applyAppearance();
                            openSub('appearance');
                            toast('已换成「' + ((TM_THEMES.find(t => t[0] === id) || ['', '主题'])[1]) + '」');
                            return;
                        }
                        const pr = (SET().cssPresets || [])[+v.slice(4)];
                        if (!pr) return;
                        setS('cssCode', pr.code); setS('cssOn', true);
                        applyCustomCss(); openSub('appearance');
                        toast('已套用预设「' + pr.name + '」');
                    };
                    // 「管理」才走底部弹层（要删除按钮）
                    const mgBtn = body.querySelector('#tm-css-manage');
                    if (mgBtn) mgBtn.onclick = () => tmPresetManager(() => openSub('appearance'));
                    if (svBtn) svBtn.onclick = () => {
                        const code = (ta.value || '').trim();
                        if (!code) { toast('先写点 CSS'); return; }
                        if (code.length > 5 * 1024 * 1024) { toast('文件过大（上限 5MB）'); return; }
                        const name = prompt('预设名称：', '我的主题 ' + ((SET().cssPresets || []).length + 1));
                        if (!name) return;
                        const ps = SET().cssPresets || [];
                        ps.push({ name, code });
                        setS('cssPresets', ps); setS('cssCode', code); setS('cssOn', true);
                        applyCustomCss(); openSub('appearance');
                        toast('已存为预设「' + name + '」');
                    };
                    const fa = body.querySelector('#tm-css-file-a');
                    if (fa) fa.onchange = e => {
                        const fs = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (!fs.length) return;
                        importCssFiles(fs, () => { openSub('appearance'); });
                    };
                    body.querySelector('#tm-sw-page').onchange = e => { setS('pageMode', e.target.checked); pageIdx = 0; renderStory(); openSub('appearance'); };
                    body.querySelector('#tm-sw-jump').onchange = e => { setS('jumpNav', e.target.checked); updateJumpNavVis(); };
                    body.querySelector('#tm-sw-anim').onchange = e => { setS('noAnim', e.target.checked); applyTheme(); };
                    body.querySelector('#tm-font-slider').oninput = e => {
                        if (SET().fontLock) return;
                        const v = parseInt(e.target.value) || 17;
                        setS('fontSize', v);
                        screenEl().style.setProperty('--tm-font-scale', (v / 14).toFixed(3));
                        const lb = body.querySelector('#tm-font-size-label');
                        if (lb) lb.textContent = '字号 ' + v + 'px';
                    };
                    body.querySelector('#tm-font-lock').onclick = () => { setS('fontLock', !SET().fontLock); openSub('appearance'); };

                    // 线下专属字体：下拉框直接选字体库里的字体
                    const fontSel = body.querySelector('#tm-font-select');
                    if (fontSel) fontSel.onchange = () => {
                        setS('tmFontId', fontSel.value || 'default');
                        applyAppearance(); openSub('appearance');
                        toast('已换成「' + tmFontLabel(fontSel.value) + '」');
                    };
                    // 背景壁纸：设为此角色 / 所有角色
                    const setChar = body.querySelector('#tm-wp-char');
                    if (setChar) setChar.onclick = () => {
                        pickWallpaperImage(url => {
                            const map = SET().tmWallpapers = SET().tmWallpapers || {};
                            map[wpCharId] = url;
                            saveCfg(); applyAppearance(); openSub('appearance');
                            toast('已设为此角色壁纸');
                        });
                    };
                    const clrChar = body.querySelector('#tm-wp-char-clear');
                    if (clrChar) clrChar.onclick = () => {
                        const map = SET().tmWallpapers = SET().tmWallpapers || {};
                        delete map[wpCharId];
                        saveCfg(); applyAppearance(); openSub('appearance');
                        toast('已清除这个角色的壁纸');
                    };
                    body.querySelector('#tm-wp-all').onclick = () => {
                        pickWallpaperImage(url => {
                            setS('tmWallpaperGlobal', url);
                            applyAppearance(); openSub('appearance');
                            toast('已设为所有角色壁纸');
                        });
                    };
                    const clrAll = body.querySelector('#tm-wp-all-clear');
                    if (clrAll) clrAll.onclick = () => {
                        setS('tmWallpaperGlobal', '');
                        applyAppearance(); openSub('appearance');
                        toast('已清除共用壁纸');
                    };
                    const blurSl = body.querySelector('#tm-wp-blur');
                    if (blurSl) blurSl.oninput = e => {
                        setS('tmWallpaperBlur', clampNum(e.target.value, 0, 30, 0));
                        applyAppearance();
                        e.target.nextElementSibling.textContent = e.target.value + 'px';
                    };
                    const veilSl = body.querySelector('#tm-wp-veil');
                    if (veilSl) veilSl.oninput = e => {
                        setS('tmWallpaperVeil', clampNum(e.target.value, 0, 1, 0.35));
                        applyAppearance();
                        e.target.nextElementSibling.textContent = Math.round(Number(e.target.value) * 100) + '%';
                    };
                });
                break;
            }
            case 'css': {
                const presets = SET().cssPresets || [];
                const cs = s.cssCode || '';
                const cssRefGroups = [
                    ['页面布局', ['#tmoment-screen', '.tm-bg-container', '.tm-story', '.tm-para', '.tm-para-char', '.tm-para-user', '.tm-body', '.tm-body-char', '.tm-compose', '.tm-input', '.tm-send-btn']],
                    ['Header 骨架', ['.tm-header', '.tm-header-center', '.tm-top-drop-btn', '.tm-header-name', '.tm-btn-icon', '.tm-header-avatar']],
                    ['装饰层', ['.tm-bg-image', '.tm-bg-overlay', '.tm-greeting-swiper', '.tm-load-more', '.tm-history-bar', '.tm-jump-nav', '.tm-page-bar']]
                ];
                html = subHead('自定义 CSS') + `<div class="tm-sf-card">
                    <div class="tm-css-top">
                        <div>
                            <div class="tm-css-name">CSS 代码<span class="tm-css-badge" id="tm-css-badge" style="display:none">未套用</span></div>
                            <div class="tm-css-meta" id="tm-css-meta2">${cs.length} 字符${cs ? ' · 已启用' : ''}</div>
                        </div>
                        <div class="tm-css-acts">
                            <button class="tm-css-mini" id="tm-css-preview-btn">预览</button>
                            <label class="tm-css-import" for="tm-css-file-b">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 15.2V3.6M7.6 8L12 3.6l4.4 4.4"/><path d="M4.2 14.6v4.2A2.2 2.2 0 0 0 6.4 21h11.2a2.2 2.2 0 0 0 2.2-2.2v-4.2"/></svg>
                                <span>导入</span>
                                <input type="file" id="tm-css-file-b" accept=".css,.txt,.docx,text/css,text/plain,text/*" multiple hidden>
                            </label>
                            <button class="tm-css-mini" id="tm-css-export">导出</button>
                        </div>
                    </div>
                    <textarea class="tm-css-area" id="tm-sf-css" placeholder="在此输入 CSS...&#10;&#10;:root {  --tm-accent: #f06292; }">${esc(cs)}</textarea>
                    <div class="tm-css-hint">修改 :root 变量即可自定义主题外观；支持 url()、SVG、渐变等</div>
                    <div class="tm-options-row">
                        <button class="tm-pill-btn" id="tm-css-apply">套用</button>
                        <button class="tm-pill-btn" id="tm-css-clear">清空</button>
                        <button class="tm-pill-btn" id="tm-css-save">保存为预设</button>
                        <button class="tm-pill-btn" id="tm-css-reset">恢复预设主题</button>
                    </div>
                </div>
                <div class="tm-sf-card" style="padding-bottom:8px">
                    <div class="tm-css-ref-group">
                        <div class="tm-field-label" style="padding:14px 0 0">选择器参考</div>
                        <div class="tm-sf-note" style="padding:2px 0 0">点一下复制，粘到上面的框里就能改</div>
                        ${cssRefGroups.map(([g, list]) => `<div class="tm-css-ref-title">${g}</div>
                            <div class="tm-css-ref-chips">${list.map(x => `<button type="button" class="tm-css-ref-chip" data-css-ref="${esc(x)}">${esc(x)}</button>`).join('')}</div>`).join('')}
                    </div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">我的预设</div>
                    ${presets.length ? presets.map((pr, k) => `
                        <div class="tm-preset-row"><span class="tm-preset-name">${esc(pr.name)}</span>
                            <button class="tm-pill-btn" data-css-use="${k}">${cs === pr.code ? '使用中' : '启用'}</button>
                            <button class="tm-pill-btn" data-css-del="${k}">删除</button>
                        </div>`).join('') : '<div class="tm-sf-note">还没有预设<br>写点 CSS 后可保存为预设</div>'}
                </div>
                <div class="tm-css-preview-mask" id="tm-css-preview" style="display:none">
                    <div class="tm-css-preview-bar"><span>效果预览</span><button class="tm-css-preview-close" id="tm-css-preview-close">关闭</button></div>
                    <iframe class="tm-css-preview-frame" id="tm-css-preview-frame"></iframe>
                </div>`;
                bind.push(() => {
                    const ta = body.querySelector('#tm-sf-css');
                    const badge = body.querySelector('#tm-css-badge');
                    const meta = body.querySelector('#tm-css-meta2');
                    const sync = () => {
                        const dirty = (ta.value || '') !== (SET().cssCode || '');
                        badge.style.display = dirty ? 'inline-block' : 'none';
                        meta.textContent = (ta.value || '').length + ' 字符' + (SET().cssCode ? ' · 已启用' : '') + (dirty ? ' · 未套用' : '');
                    };
                    ta.oninput = sync;
                    const fb = body.querySelector('#tm-css-file-b');
                    if (fb) fb.onchange = e => {
                        const fs = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (!fs.length) return;
                        importCssFiles(fs, () => { openSub('css'); });
                    };
                    const expBtn = body.querySelector('#tm-css-export');
                    if (expBtn) expBtn.onclick = () => {
                        const code = ta.value || '';
                        if (!code.trim()) { toast('还没有 CSS 可以导出'); return; }
                        const blob = new Blob([code], { type: 'text/css;charset=utf-8' });
                        const a = document.createElement('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = '此时此刻-自定义CSS.css';
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
                        toast('已导出 CSS 文件');
                    };
                    body.querySelectorAll('[data-css-ref]').forEach(b => {
                        b.onclick = () => {
                            const sel = b.dataset.cssRef;
                            const copy = () => toast('已复制 ' + sel);
                            if (navigator.clipboard && navigator.clipboard.writeText) {
                                navigator.clipboard.writeText(sel).then(copy).catch(() => fallbackCopy(sel, copy));
                            } else fallbackCopy(sel, copy);
                        };
                    });
                    const pv = body.querySelector('#tm-css-preview');
                    const pvBtn = body.querySelector('#tm-css-preview-btn');
                    if (pvBtn) pvBtn.onclick = () => {
                        const f = body.querySelector('#tm-css-preview-frame');
                        f.srcdoc = buildCssPreviewDoc(ta.value || '');
                        pv.style.display = 'flex';
                    };
                    body.querySelector('#tm-css-preview-close').onclick = () => {
                        pv.style.display = 'none';
                        body.querySelector('#tm-css-preview-frame').srcdoc = '';
                    };
                    body.querySelector('#tm-css-apply').onclick = () => {
                        const v = ta.value || '';
                        setS('cssCode', v); setS('cssOn', true); applyCustomCss();
                        sync(); openSub('css');
                        toast('已套用自定义 CSS');
                    };
                    body.querySelector('#tm-css-clear').onclick = () => {
                        ta.value = ''; sync();
                        toast('已清空，点「套用」生效');
                    };
                    body.querySelector('#tm-css-reset').onclick = () => {
                        if (!confirm('重置 CSS')) return;
                        setS('cssCode', ''); setS('cssOn', false); setS('theme', 'classic');
                        applyTheme();
                        openSub('css');
                        toast('CSS 已重置');
                    };
                    body.querySelector('#tm-css-save').onclick = () => {
                        const code = (ta.value || '').trim();
                        if (!code) { toast('先写点 CSS'); return; }
                        if (code.length > 5 * 1024 * 1024) { toast('文件过大（上限 5MB）'); return; }
                        const name = prompt('预设名称：', '我的主题 ' + ((SET().cssPresets || []).length + 1));
                        if (!name) return;
                        const ps = SET().cssPresets || [];
                        ps.push({ name, code });
                        setS('cssPresets', ps); setS('cssCode', code); setS('cssOn', true);
                        applyCustomCss(); openSub('css'); toast('已保存预设「' + name + '」');
                    };
                    body.querySelectorAll('[data-css-use]').forEach(b => {
                        b.onclick = () => { const pr = (SET().cssPresets || [])[+b.dataset.cssUse]; if (!pr) return; setS('cssCode', pr.code); setS('cssOn', true); applyCustomCss(); openSub('css'); };
                    });
                    body.querySelectorAll('[data-css-del]').forEach(b => {
                        b.onclick = () => {
                            const ps = SET().cssPresets || [];
                            ps.splice(+b.dataset.cssDel, 1);
                            setS('cssPresets', ps); openSub('css');
                        };
                    });
                });
                break;
            }
            case 'pages': {
                const autoPage = SET().autoDatePage === 'on';
                const autoClose = SET().soloAutoComplete || 'off';
                html = subHead('分页管理') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-autopage', '按日期自动分页', '开启后，跨天发送消息时会自动创建新分页', autoPage)}
                    <div class="tm-set-row">
                        <div class="tm-set-label">自动完结单人分页</div>
                        <select class="tm-sf-sel" id="tm-sf-autoclose">
                            <option value="off"${autoClose === 'off' ? ' selected' : ''}>不自动</option>
                            <option value="multi"${autoClose === 'multi' ? ' selected' : ''}>转多人时</option>
                            <option value="leave"${autoClose === 'leave' ? ' selected' : ''}>转多人 / 退出 / 换角色时</option>
                        </select>
                    </div>
                    <div class="tm-sf-note">时机一到就像按了「完结故事」：总结还没总结的部分、存进记忆，下次进来是新分页。会用一次总结 API。</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-options-row" style="padding:14px 16px">
                        <button class="tm-pill-btn" id="tm-open-drawer">打开分页记录</button>
                    </div>
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-autopage').onchange = e => setS('autoDatePage', e.target.checked ? 'on' : 'off');
                    body.querySelector('#tm-sf-autoclose').onchange = e => { setS('soloAutoComplete', e.target.value); toast('已保存'); };
                    body.querySelector('#tm-open-drawer').onclick = () => { box.style.display = 'none'; openDrawer(); };
                });
                break;
            }
                        case 'console': {
                const scs = (cfg().scenes || []);
                const paras = scs.flatMap(x => x.paras || []);
                const chars = paras.reduce((a, p) => a + (p.text || '').length, 0);
                html = subHead('控制台') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-console', '控制台上报', '开启后可在输入栏上方查看警告与错误，便于手机端回报问题', s.consoleOn !== false)}
                    ${sfSwitch('tm-sf-thinking', '显示思维链', 'AI 段落上方显示「思维链」下拉，可查看推理模型的思考过程', !!s.showThinking)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">占用</div>
                    <div class="tm-sf-note" style="padding-top:0">分页 ${scs.length} 个 · 正文 ${paras.length} 条 · 共 ${chars} 字 · 估算 token ≈ ${Math.round(chars / 1.5)}</div>
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-console').onchange = e => setS('consoleOn', e.target.checked);
                    body.querySelector('#tm-sf-thinking').onchange = e => setS('showThinking', e.target.checked);
                });
                break;
            }
                        case 'backup': {
                html = subHead('记录备份') + `<div class="tm-sf-card">
                    <div class="tm-sf-note">导出当前角色的全部分页与条目为 JSON 文件；导入会作为新分页追加，不会覆盖已有记录。</div>
                    <div class="tm-options-row" style="padding:0 16px 18px">
                        <button class="tm-pill-btn" id="tm-exp-rec">导出记录</button>
                        <button class="tm-pill-btn" id="tm-imp-rec">导入记录</button>
                    </div>
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-exp-rec').onclick = () => {
                        const data = JSON.stringify(cfg(), null, 2);
                        const blob = new Blob([data], { type: 'application/json' });
                        const a = document.createElement('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = '此时此刻备份.json';
                        a.click();
                        toast('备份已导出');
                    };
                    body.querySelector('#tm-imp-rec').onclick = () => {
                        const fi = document.createElement('input');
                        fi.type = 'file'; fi.accept = '.json,application/json';
                        fi.onchange = () => {
                            const f = fi.files && fi.files[0]; if (!f) return;
                            const rd = new FileReader();
                            rd.onload = () => {
                                try {
                                    const data = JSON.parse(rd.result);
                                    if (!(data.scenes || []).length) { toast('文件中没有可导入的记录'); return; }
                                    const c = cfg();
                                    const known = new Set((db.characters || []).map(x => x.id));
                                    let added = 0, skipped = 0;
                                    (data.scenes || []).forEach(nsc => {
                                        const bad = (nsc.charIds || []).filter(id => !known.has(id)).length;
                                        if (bad) { skipped++; return; }
                                        nsc.id = uid();
                                        nsc.updatedAt = Date.now();
                                        (nsc.paras || []).forEach(pp => { pp.id = pp.id || uid(); });
                                        c.scenes.push(nsc);
                                        added++;
                                    });
                                    if (data.memories) c.memories = (c.memories || []).concat(data.memories.map(x => Object.assign({}, x, { id: uid() })));
                                    saveCfg(c);
                                    ensureActive(); renderStory();
                                    toast(`已导入 ${added} 个分页` + (skipped ? `（跳过 ${skipped} 个：找不到匹配的角色）` : ''));
                                } catch (err) { toast('文件格式无效'); }
                            };
                            rd.readAsText(f);
                        };
                        fi.click();
                    };
                });
                break;
            }
                        case 'chatlink':
                html = subHead('聊天联动') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sw-invite', '自动邀请', '聊天出现邀约时生成邀请函', s.autoInvite !== false)}
                    ${sfSwitch('tm-sw-surprise', '惊喜上门', '聊天中随机触发敲门卡片', s.surprise !== false)}
                    ${sfSwitch('tm-sw-online', '线下生成线上内容', '关闭时，线下场景不会发朋友圈、便签、评论等线上行为，只专注散文叙事', s.onlineContent !== false)}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sw-invite').onchange = e => setS('autoInvite', e.target.checked);
                    body.querySelector('#tm-sw-surprise').onchange = e => setS('surprise', e.target.checked);
                    body.querySelector('#tm-sw-online').onchange = e => setS('onlineContent', e.target.checked);
                });
                break;
            case 'wipe': {
                const m = sfModal(`<div class="tm-modal-title">删除全部线下记录？</div>
                    <p style="font-size:14px;color:#555;text-align:center">所有分页、剧情与总结都会清空，<b>不影响线上聊天记录</b>。</p>
                    <div class="tm-modal-actions"><button class="tm-btn plain" data-a="c">取消</button><button class="tm-btn danger" data-a="d">删除</button></div>`);
                m.addEventListener('click', e => {
                    if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
                    if (e.target.closest('[data-a="d"]')) {
                        const c = cfg(); c.scenes = []; c.memories = []; c.invites = []; saveCfg(c);
                        ensureActive(); box.style.display = 'none'; renderStory(); m.remove(); toast('已清空');
                    }
                });
                return;
            }
            default: return;
        }
        body.innerHTML = html;
        applyHintVis();
        body.querySelectorAll('.tm-pill-btn[data-set]').forEach(b => {
            b.onclick = () => {
                if (b.dataset.set === 'genUserMode') {
                    const sc0 = curScene();
                    if (sc0 && (sc0.charIds || []).length > 1 && b.dataset.v === 'combined') { toast('多人模式仅支持单独生成'); return; }
                }
                if (b.dataset.set === 'timeMode') {
                    const nextMode = b.dataset.v;
                    const prevRaw = SET().timeMode || 'real';
                    const prevMode = (prevRaw === 'off' || prevRaw === 'custom') ? prevRaw : 'real';
                    if (nextMode !== prevMode) tmFreezeAllSceneTimes();
                    if (nextMode === 'custom') {
                        if (!Number.isFinite(Number(SET().customAnchorVirtualMs))) {
                            setS('customAnchorRealMs', Date.now());
                            setS('customAnchorVirtualMs', Date.now());
                        }
                        if (!Number.isFinite(Number(SET().customAnchorRealMs))) setS('customAnchorRealMs', Date.now());
                        if (SET().customTimeFlow !== 'flow' && SET().customTimeFlow !== 'frozen') setS('customTimeFlow', 'flow');
                    }
                    setS('timeMode', nextMode);
                    openSub('style');
                    return;
                }
                if (b.dataset.set === 'customTimeFlow') {
                    tmSetCustomTimeFlow(b.dataset.v);
                    openSub('style');
                    return;
                }
                const val = (b.dataset.set === 'words' || b.dataset.set === 'autoSummaryEvery') ? parseInt(b.dataset.v) : b.dataset.v;
                setS(b.dataset.set, val);
                if (['sumBasis', 'bigAuto', 'bigBasis', 'dayStart', 'bigDayStart', 'bigEvery', 'autoSummaryEvery'].indexOf(b.dataset.set) >= 0) { openSub('summary'); return; }
                b.parentElement.querySelectorAll('.tm-pill-btn').forEach(x => x.classList.remove('active'));
                b.classList.add('active');
            };
        });
        bind.forEach(fn => fn());
        const subTit = body.querySelector('.tm-sf-subhead-title');
        if (subTit) { const hd = box.querySelector('.tm-sf-title'); if (hd) hd.textContent = subTit.textContent; const sh = body.querySelector('.tm-sf-subhead'); if (sh) sh.style.display = 'none'; }
        const sbk = body.querySelector('#tm-sub-back'); if (sbk) sbk.onclick = () => openSettings();
        const mbk = box.querySelector('#tm-set-back'); if (mbk) mbk.onclick = () => openSettings();
        body.onclick = e => { if (e.target === body) openSettings(); };
    }

    // ---------- 收藏弹层 ----------
    function renderFavPop() { /* 预留：收藏在设置中查看 */ }

    // ---------- 聊天联动 ----------
    // 契约：extractMarkers → {invite, surprise, clean}
    //       ensureInviteForMessage(charId, message, text, kind) → invite 记录
    //       acceptInviteFromChat(inviteId) / ignoreInviteFromChat(inviteId)
    //       openSurprise(charId, text)
    function extractMarkers(text) {
        const out = { invite: null, surprise: null, clean: text || '' };
        if (!text) return out;
        let clean = text;
        const im = clean.match(/[【\[]?(?:线下邀请|邀约|线下邀约)[：:]\s*([^【】\[\n]+)[】\]]?/);
        if (im) { out.invite = im[1].trim(); clean = clean.replace(im[0], '').trim(); }
        const sm = clean.match(/[【\[]?(?:惊喜上门|突然上门|敲门)[：:]\s*([^【】\[\n]+)[】\]]?/);
        if (sm) { out.surprise = sm[1].trim(); clean = clean.replace(sm[0], '').trim(); }
        out.clean = clean;
        return out;
    }

    function getInvites(c) { c.invites = c.invites || []; return c.invites; }

    function ensureInviteForMessage(charId, message, text, kind) {
        const c = cfg();
        const list = getInvites(c);
        const key = message && message.id;
        let inv = list.find(x => (!key || x.msgId === key) && x.text === text && x.kind === kind);
        if (!inv) {
            inv = {
                id: uid(), msgId: key || null, charId: charId || '',
                text: text || '', kind: kind || 'invite',
                accepted: false, ignored: false, ts: Date.now()
            };
            list.push(inv);
            saveCfg(c);
        }
        return inv;
    }

    function buildSceneFromInvite(inv) {
        const nameChar = inv.charId ? getChar(inv.charId) : null;
        const sc = {
            id: uid(),
            name: `${nameChar ? charName(nameChar) : '线下'} · ${dateShort()}`,
            kind: 'normal', mode: 'solo', charIds: inv.charId ? [inv.charId] : [],
            opening: inv.text || '', paras: [],
            createdAt: Date.now(), updatedAt: Date.now(),
            shareMemory: true, sumUntil: 0
        };
        const c = cfg();
        c.scenes = c.scenes || [];
        c.scenes.push(sc);
        saveCfg(c);
        return sc;
    }

    function acceptInviteFromChat(inviteId) {
        const c = cfg();
        const inv = getInvites(c).find(x => x.id === inviteId);
        if (!inv) return;
        inv.accepted = true;
        saveCfg(c);
        const sc = buildSceneFromInvite(inv);
        mode = 'solo';
        curSceneId = sc.id;
        open();
    }

    function ignoreInviteFromChat(inviteId) {
        const c = cfg();
        const inv = getInvites(c).find(x => x.id === inviteId);
        if (inv) { inv.ignored = true; saveCfg(c); }
    }

    function openSurprise(charId, text) {
        const inv = { charId, text: text || '惊喜上门' };
        const sc = buildSceneFromInvite(inv);
        mode = 'solo';
        curSceneId = sc.id;
        open();
    }

    // ---------- 聊天里「发邀请函」 ----------
    function openInviteModal() {
        const charId = window.currentChatId || '';
        const ch = charId ? getChar(charId) : null;
        const nm = ch ? charName(ch) : 'TA';
        let mode = 'moment';
        const m = document.createElement('div');
        m.className = 'tm-modal tm-invite-modal';
        m.innerHTML = `<div class="tm-modal-sheet tm-inv-sheet">
            <div class="tm-inv-title">发送邀请函</div>
            <div class="tm-inv-sub">邀请 ${esc(nm)} 进入线下此时此刻</div>
            <div class="tm-inv-label">大纲</div>
            <textarea class="tm-inv-ta" id="tm-inv-outline" placeholder="描述这次见面的场景、地点、情境..."></textarea>
            <div class="tm-inv-label">开场白</div>
            <textarea class="tm-inv-ta" id="tm-inv-opening" placeholder="见面时你想说的第一句话..."></textarea>
            <div class="tm-inv-actions">
                <button type="button" class="tm-btn plain" data-a="cancel">取消</button>
                <button type="button" class="tm-btn primary" data-a="send">发送邀请</button>
            </div>
        </div>`;
        document.body.appendChild(m);
        m.addEventListener('click', e => {
            if (e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="cancel"]')) { m.remove(); return; }
            if (e.target.closest('[data-a="send"]')) {
                const outline = (m.querySelector('#tm-inv-outline').value || '').trim();
                const opening = (m.querySelector('#tm-inv-opening').value || '').trim();
                if (!outline && !opening) { toast('先写点大纲或开场白'); return; }
                m.remove();
                sendInviteCard(charId, outline, opening);
            }
        });
    }

    /* 发出去后聊天里落一张邀请函卡片，等角色回复；角色答应后卡片下方出现「欣然赴约」 */
    function sendInviteCard(charId, outline, opening) {
        const ch = charId ? getChar(charId) : null;
        if (!ch || !Array.isArray(ch.history)) { toast('当前不在角色聊天里'); return; }
        ch.history.push({
            id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
            role: 'user',
            content: '',
            timestamp: Date.now(),
            tmInvite: { outline: outline || '', opening: opening || '', accepted: false, declined: false }
        });
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        if (typeof renderMessages === 'function') renderMessages();
        toast('邀请函已发出');
    }

    /* 角色答应赴约 → 点「欣然赴约」：开新分页，最上面是我的开场白，接着按大纲写第一幕 */
    function acceptInviteCard(msgId) {
        const chatId = window.currentChatId || '';
        const ch = chatId ? getChar(chatId) : null;
        if (!ch || !Array.isArray(ch.history)) return;
        const msg = ch.history.find(m => m.id === msgId);
        if (!msg || !msg.tmInvite) return;
        msg.tmInvite.accepted = true;
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        const inv = msg.tmInvite;
        const nm = charName(ch) || 'TA';
        const c = cfg();
        c.invites = c.invites || [];
        c.invites.push({ id: uid(), msgId: msgId, charId: ch.id, text: inv.outline, opening: inv.opening, kind: 'invite', accepted: true, ignored: false, ts: Date.now() });
        const sc = {
            id: uid(), name: `${nm} · ${dateShort()}`, kind: 'normal', mode: 'solo',
            charIds: [ch.id], opening: inv.opening || '', outline: inv.outline || '',
            paras: [],
            createdAt: Date.now(), updatedAt: Date.now(), shareMemory: true, sumUntil: 0
        };
        if (inv.opening) sc.paras.push({ id: uid(), role: 'user', openingCard: true, text: inv.opening, ts: Date.now() });
        c.scenes = c.scenes || [];
        c.scenes.push(sc);
        saveCfg(c);
        if (typeof renderMessages === 'function') renderMessages();
        mode = 'solo';
        curSceneId = sc.id;
        open();
        setTimeout(() => {
            try {
                const a = SET().api || {};
                const g = (typeof db !== 'undefined' && db.apiSettings) ? db.apiSettings : {};
                if ((a.url && a.key) || (g.url && g.key)) generateNext({ cont: true });
            } catch (e) { console.error('[tm] 开幕生成失败', e); }
        }, 420);
    }

    /* 角色回复里带 [赴约接受] / [赴约婉拒] 时，落到最近一张待回复的邀请函上 */
    function markInviteReply(charId, accepted) {
        const ch = charId ? getChar(charId) : null;
        if (!ch || !Array.isArray(ch.history)) return false;
        for (let i = ch.history.length - 1; i >= 0; i--) {
            const m = ch.history[i];
            if (m && m.tmInvite && !m.tmInvite.accepted && !m.tmInvite.declined) {
                if (accepted) m.tmInvite.accepted = true; else m.tmInvite.declined = true;
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
                if (typeof renderMessages === 'function') setTimeout(() => { try { renderMessages(); } catch (e) { } }, 120);
                return true;
            }
        }
        return false;
    }

    function makeInviteScene(charId, nm, outline, opening) {
        const c = cfg();
        c.invites = c.invites || [];
        c.invites.push({ id: uid(), msgId: null, charId: charId || '', text: outline, opening, kind: 'invite', accepted: true, ignored: false, ts: Date.now() });
        saveCfg(c);
        const sc = {
            id: uid(), name: `${nm} · ${dateShort()}`, kind: 'normal', mode: 'solo',
            charIds: charId ? [charId] : [], opening: opening || outline || '',
            outline: outline || '', paras: [],
            createdAt: Date.now(), updatedAt: Date.now(), shareMemory: true, sumUntil: 0
        };
        const c2 = cfg();
        c2.scenes = c2.scenes || [];
        c2.scenes.push(sc);
        saveCfg(c2);
        mode = 'solo';
        curSceneId = sc.id;
        open();
        toast('赴约成功 · 进入此时此刻');
        // 开场白就是见面时说的第一句话：写进输入框直接续写
        if (opening) {
            setTimeout(() => {
                const inp = document.getElementById('tm-input');
                if (inp) {
                    inp.value = opening;
                    inp.dispatchEvent(new Event('input', { bubbles: true }));
                }
                try {
                    const a = SET().api || {};
                    const g = (typeof db !== 'undefined' && db.apiSettings) ? db.apiSettings : {};
                    if ((a.url && a.key) || (g.url && g.key)) generateNext();
                } catch (e) { console.error('[tm] 开幕生成失败', e); }
            }, 360);
        }
    }

    // ---------- 开屏（#preloader / #load-spinner 沿用原版酒馆皮肤的选择器，主题 CSS 可直接接管） ----------
    let splashTimer = null;
    function hideSplash(instant) {
        clearTimeout(splashTimer);
        const el = document.getElementById('preloader');
        if (!el) return;
        if (instant) { el.remove(); return; }
        el.classList.add('tm-splash-out');
        splashTimer = setTimeout(() => { const cur = document.getElementById('preloader'); if (cur && cur.classList.contains('tm-splash-out')) cur.remove(); }, 300);
    }
    function showSplash() {
        const root = screenEl();
        if (!root) return;
        clearTimeout(splashTimer);
        let el = document.getElementById('preloader');
        if (!el || !root.contains(el)) {
            el = document.createElement('div');
            el.id = 'preloader';
            el.className = 'tm-splash';
            el.setAttribute('role', 'dialog');
            el.setAttribute('aria-label', '开屏');
            el.innerHTML = `<button id="load-spinner" class="tm-splash-icon" type="button" aria-label="点击进入此时此刻"><span class="tm-splash-ico" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none"><path d="M14 48 Q24 43 32 48 Q40 53 50 48 L50 21 Q40 16 32 21 Q24 26 14 21 Z" fill="#fffdf8" stroke="#e9c9b8" stroke-width="1.5"/><path d="M32 21 V48" stroke="#d8c3ae" stroke-width="1.2"/><path d="M20 27 H28 M20 31 H28 M36 27 H44 M36 31 H44" stroke="#c9b39a" stroke-width="1.6" stroke-linecap="round"/></svg></span></button>`;
            root.appendChild(el);
            const sp = el.querySelector('#load-spinner');
            sp.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); hideSplash(false); });
        } else {
            el.classList.remove('tm-splash-out');
        }
    }
    // 从桌面/其它页面切进此时此刻时调用：只有开启开屏且从外部进入才盖开屏
    function onScreenEnter(prevId) {
        const fromOutside = !prevId || prevId === 'home-screen';
        if (fromOutside && SET().splashOn === true) showSplash();
        else hideSplash(true);
    }

    // ---------- 开关 ----------
    // 只负责把内容画出来，不切屏：switchScreen 进入本屏时的钩子会调用它
    function mount() {
        if (!document.getElementById('tm-story')) renderShell();
        const sc0 = cfg().scenes;
        if (sc0 && sc0.length && !curSceneId) { ensureActive(); }
        screenEl().style.setProperty('--tm-font-scale', ((SET().fontSize || 17) / 14).toFixed(3));
        applyTheme();
        try { phMount(); } catch (e) { tmLog('小手机挂载失败: ' + e.message, 'warn'); }
        startLoadWatch();
    }

    function open() {
        mount();
        if (typeof switchScreen === 'function') switchScreen('tmoment-screen');
    }

    let tmClosing = false;
    async function close() {
        if (tmClosing) return;
        tmClosing = true;
        try {
            const sc = curScene();
            if (sc && (sc.paras || []).length && tmSoloAutoMode() === 'leave' && tmIsCompletableSolo(sc)) {
                const done = await tmCompleteSoloScene(sc);
                if (done) {
                    tmNewSoloPageAfter(sc);
                    toast('已完结上一页，下次进来是新分页');
                }
            }
            if (curSceneId) { cfg().lastSceneId = curSceneId; saveCfg(); }
            if (typeof switchScreen === 'function') switchScreen('home-screen');
        } finally { tmClosing = false; }
    }

    function openReader(sceneId) {
        if (sceneId) curSceneId = sceneId;
        open();
    }

    // ---------- toast ----------
    function toast(msg) {
        if (typeof showToast === 'function') { showToast(msg); return; }
        const t = document.createElement('div');
        t.textContent = msg;
        t.style.cssText = 'position:fixed;left:50%;top:12%;transform:translateX(-50%);background:#282828f2;color:#fff;font-size:13px;padding:10px 20px;border-radius:10px;z-index:99999;max-width:80vw;text-align:center;';
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 2200);
    }

    // ---------- 预设选择 / 管理弹层（照自定义气泡那套「选择预设」） ----------
    function tmPresetSheet(mode, after) {
        const old = document.getElementById('tm-psheet');
        if (old) old.remove();
        const ps = SET().cssPresets || [];
        const curTheme = SET().theme || 'classic';
        const cssOn = SET().cssOn && SET().cssCode;
        const rows = [];
        tmVisibleThemes().forEach(([id, label]) => {
            const on = curTheme === id && !cssOn;
            rows.push(`<button class="tm-psheet-row${on ? ' on' : ''}" data-ps-theme="${id}">
                <span class="tm-psheet-main"><span class="tm-psheet-name">${label}</span><span class="tm-psheet-tag">默认预设${on ? ' · 使用中' : ''}</span></span>
            </button>`);
        });
        ps.forEach((pr, k) => {
            const on = !!cssOn && SET().cssCode === pr.code;
            rows.push(`<button class="tm-psheet-row${on ? ' on' : ''}" data-ps-css="${k}">
                <span class="tm-psheet-main"><span class="tm-psheet-name">${esc(pr.name)}</span><span class="tm-psheet-tag">我的预设${on ? ' · 使用中' : ''}</span></span>
                ${mode === 'manage' ? `<span class="tm-psheet-del" data-ps-del="${k}">✕</span>` : ''}
            </button>`);
        });
        const mask = document.createElement('div');
        mask.id = 'tm-psheet';
        mask.className = 'tm-psheet-mask';
        mask.innerHTML = `<div class="tm-psheet-card">
            <div class="tm-psheet-head"><b>${mode === 'manage' ? '管理预设' : '选择预设'}</b><button class="tm-psheet-close" data-ps-close>关闭</button></div>
            <div class="tm-psheet-list">${rows.length ? rows.join('') : '<div class="tm-psheet-empty">还没有预设</div>'}</div>
            ${mode === 'manage' ? '<div class="tm-psheet-note">点右边的 ✕ 删除，删掉就找不回来了</div>' : '<div class="tm-psheet-note">默认预设换的是主题，我的预设套的是你存的 CSS</div>'}
        </div>`;
        document.body.appendChild(mask);
        const close = () => mask.remove();
        mask.querySelector('[data-ps-close]').onclick = close;
        mask.onclick = e => { if (e.target === mask) close(); };
        mask.querySelectorAll('[data-ps-theme]').forEach(b => b.onclick = () => {
            setS('theme', b.dataset.psTheme);
            setS('cssOn', false);
            applyCustomCss(); applyTheme(); applyAppearance();
            close();
            if (after) after();
            toast('已换成「' + ((TM_THEMES.find(t => t[0] === b.dataset.psTheme) || ['', '主题'])[1]) + '」');
        });
        mask.querySelectorAll('[data-ps-css]').forEach(b => b.onclick = e => {
            if (e.target.closest('[data-ps-del]')) return;
            const pr = (SET().cssPresets || [])[+b.dataset.psCss]; if (!pr) return;
            setS('cssCode', pr.code); setS('cssOn', true);
            applyCustomCss(); close();
            if (after) after();
            toast('已套用预设「' + pr.name + '」');
        });
        mask.querySelectorAll('[data-ps-del]').forEach(b => b.onclick = e => {
            e.stopPropagation();
            const ps2 = SET().cssPresets || [];
            const name = (ps2[+b.dataset.psDel] || {}).name || '';
            if (!confirm('删除预设「' + name + '」？')) return;
            ps2.splice(+b.dataset.psDel, 1);
            setS('cssPresets', ps2);
            tmPresetSheet(mode, after);
        });
    }


    // ---------- 管理预设：全屏页面 · 每行三个 · 长按多选删除 ----------
    function tmPresetManager(after) {
        const old = document.getElementById('tm-psheet');
        if (old) old.remove();
        const mask = document.createElement('div');
        mask.id = 'tm-psheet';
        mask.className = 'tm-pm-screen';
        mask.innerHTML = `<div class="tm-pm-head">
            <button type="button" class="tm-pm-back" data-ps-close aria-label="返回"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
            <button type="button" class="tm-pm-cancel" data-pm-cancel style="display:none">取消</button>
            <div class="tm-pm-title">管理预设</div>
            <button type="button" class="tm-pm-selall" data-pm-selall style="display:none">全选</button>
        </div>
        <div class="tm-pm-scroll"><div class="tm-pm-grid"></div></div>
        <div class="tm-pm-bottom"><button type="button" class="tm-pm-del" data-pm-del disabled>删除</button></div>`;
        document.body.appendChild(mask);

        let selecting = false;
        const sel = new Set();
        let pressTimer = null, pressKey = null, pressStart = null, suppressClick = false;

        const allItems = () => {
            const out = [];
            tmVisibleThemes().forEach(([id, label]) => {
                const on = (SET().theme || 'classic') === id && !(SET().cssOn && SET().cssCode);
                out.push({ key: 'theme:' + id, kind: 'theme', id, name: label, tag: '默认预设' + (on ? ' · 使用中' : ''), on });
            });
            (SET().cssPresets || []).forEach((pr, k) => {
                const on = !!(SET().cssOn && SET().cssCode) && SET().cssCode === pr.code;
                out.push({ key: 'css:' + k, kind: 'css', name: pr.name || '未命名', tag: '我的预设' + (on ? ' · 使用中' : ''), on });
            });
            return out;
        };

        const syncUI = () => {
            const list = allItems();
            const n = sel.size;
            mask.classList.toggle('is-selecting', selecting);
            mask.querySelector('.tm-pm-title').textContent = selecting ? '已选 ' + n + ' 项' : '管理预设';
            mask.querySelector('[data-ps-close]').style.display = selecting ? 'none' : '';
            mask.querySelector('[data-pm-cancel]').style.display = selecting ? '' : 'none';
            const sa = mask.querySelector('[data-pm-selall]');
            sa.style.display = selecting ? '' : 'none';
            sa.textContent = list.length && n >= list.length ? '取消全选' : '全选';
            const del = mask.querySelector('[data-pm-del]');
            del.disabled = !n;
            del.textContent = n ? '删除（' + n + '）' : '删除';
            mask.querySelectorAll('.tm-pm-item').forEach(el => {
                el.classList.toggle('is-selected', selecting && sel.has(el.dataset.pmKey));
            });
        };

        const renderGrid = () => {
            const grid = mask.querySelector('.tm-pm-grid');
            const list = allItems();
            if (!list.length) {
                grid.innerHTML = '<div class="tm-pm-empty">还没有预设</div>';
                syncUI();
                return;
            }
            grid.innerHTML = list.map(it => `<button type="button" class="tm-pm-item${it.on ? ' is-on' : ''}" data-pm-key="${esc(it.key)}">
                <span class="tm-pm-name">${esc(it.name)}</span>
                <span class="tm-pm-check" aria-hidden="true">✓</span>
            </button>`).join('');
            syncUI();
        };

        const close = () => mask.remove();
        const grid = mask.querySelector('.tm-pm-grid');
        mask.querySelector('[data-ps-close]').onclick = close;
        mask.querySelector('[data-pm-cancel]').onclick = () => { selecting = false; sel.clear(); syncUI(); };
        mask.querySelector('[data-pm-selall]').onclick = () => {
            const keys = allItems().map(x => x.key);
            if (keys.length && sel.size >= keys.length) sel.clear();
            else keys.forEach(k => sel.add(k));
            syncUI();
        };
        mask.querySelector('[data-pm-del]').onclick = () => {
            const keys = Array.from(sel);
            if (!keys.length) return;
            if (!confirm('删除所选 ' + keys.length + ' 个预设？')) return;
            const hidden = tmHiddenThemes().slice();
            const delCss = new Set();
            keys.forEach(k => {
                if (k.indexOf('theme:') === 0) {
                    const id = k.slice(6);
                    if (!hidden.includes(id)) hidden.push(id);
                } else if (k.indexOf('css:') === 0) delCss.add(+k.slice(4));
            });
            const curTh = SET().theme || 'classic';
            const curBuiltinCss = TM_BUILTIN_CSS[curTh] || '';
            const wasBuiltinActive = !(SET().cssOn && SET().cssCode) ||
                !!(SET().cssCode && curBuiltinCss && normalizeTmCss(SET().cssCode) === normalizeTmCss(curBuiltinCss));
            setS('tmHiddenThemes', hidden.join(','));
            if (delCss.size) {
                const ps = (SET().cssPresets || []).slice();
                setS('cssPresets', ps.filter((_, i) => !delCss.has(i)));
            }
            if (hidden.includes(curTh)) {
                const vis = tmVisibleThemes();
                const fb = vis.length ? vis[0][0] : 'classic';
                setS('theme', fb);
                if (wasBuiltinActive) {
                    const fbCode = TM_BUILTIN_CSS[fb] || '';
                    setS('cssCode', fbCode);
                    setS('cssOn', !!fbCode.trim());
                    applyCustomCss(); applyTheme(); applyAppearance();
                }
            }
            sel.clear();
            selecting = false;
            renderGrid();
            if (after) after();
        };

        // 长按进入多选；轻微移动就取消长按，不影响页面滚动。
        grid.addEventListener('pointerdown', e => {
            const el = e.target.closest('.tm-pm-item');
            if (!el) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            clearTimeout(pressTimer);
            pressKey = el.dataset.pmKey;
            pressStart = { x: e.clientX, y: e.clientY };
            pressTimer = setTimeout(() => {
                pressTimer = null;
                suppressClick = true;
                if (!selecting) { selecting = true; sel.clear(); }
                if (pressKey) sel.add(pressKey);
                syncUI();
                try { if (navigator.vibrate) navigator.vibrate(12); } catch (_) {}
                setTimeout(() => { suppressClick = false; }, 450);
            }, 480);
        });
        grid.addEventListener('pointermove', e => {
            if (pressTimer && pressStart && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) {
                clearTimeout(pressTimer); pressTimer = null;
            }
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => grid.addEventListener(ev, () => {
            if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        }));
        grid.addEventListener('contextmenu', e => { if (e.target.closest('.tm-pm-item')) e.preventDefault(); });

        grid.addEventListener('click', e => {
            const el = e.target.closest('.tm-pm-item');
            if (!el) return;
            const key = el.dataset.pmKey;
            if (suppressClick) { suppressClick = false; return; }
            if (selecting) {
                if (sel.has(key)) sel.delete(key); else sel.add(key);
                syncUI();
                return;
            }
            if (key.indexOf('theme:') === 0) {
                const id = key.slice(6);
                const code = TM_BUILTIN_CSS[id] || '';
                setS('theme', id);
                setS('cssCode', code);
                setS('cssOn', !!code.trim());
                applyCustomCss(); applyTheme(); applyAppearance();
                close();
                if (after) after();
                toast('已换成「' + ((TM_THEMES.find(t => t[0] === id) || ['', '主题'])[1]) + '」');
            } else {
                const pr = (SET().cssPresets || [])[+key.slice(4)];
                if (!pr) return;
                setS('cssCode', pr.code); setS('cssOn', true);
                applyCustomCss(); close();
                if (after) after();
                toast('已套用预设「' + pr.name + '」');
            }
        });

        renderGrid();
    }


    // ---------- 收藏 / 搜索 / 日历（三合一页，照原版） ----------
    const fsState = { tab: 'fav', q: '', reader: null, month: null, day: null };

    function fmtStamp(ts) {
        if (!ts) return '';
        const d = new Date(ts), p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    function dayKeyOf(ts) {
        const d = new Date(ts || Date.now()), p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }
    function hhmm(ts) {
        const d = new Date(ts), p = n => String(n).padStart(2, '0');
        return `${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    function favOfScene(sc) {
        return (sc.paras || []).map(p => ({ sc, p }))
            .filter(x => (x.p.hls && x.p.hls.length) || x.p.fav);
    }
    function allFavItems() {
        const out = [];
        (cfg().scenes || []).forEach(sc => out.push(...favOfScene(sc)));
        return out.sort((a, b) => (b.p.ts || b.sc.updatedAt || 0) - (a.p.ts || a.sc.updatedAt || 0));
    }
    function roleLabelOf(item) {
        if (item.p.role === 'user') return '我';
        const cs = charsOf(item.sc);
        return cs.length ? charName(cs[0]) : 'TA';
    }
    function snippet(text, q, before, after) {
        const s = String(text || '').replace(/\s+/g, ' ').trim();
        const ql = String(q || '').trim().toLowerCase();
        if (!ql) return { text: s.length > 120 ? s.slice(0, 120) + '…' : s, count: 0 };
        const sl = s.toLowerCase();
        let count = 0;
        for (let i = sl.indexOf(ql); i >= 0; i = sl.indexOf(ql, i + ql.length)) count++;
        const hit = sl.indexOf(ql);
        if (hit < 0) return { text: s.length > 120 ? s.slice(0, 120) + '…' : s, count: 0 };
        const a = Math.max(0, hit - (before || 40)), b = Math.min(s.length, hit + ql.length + (after || 90));
        return { text: (a > 0 ? '…' : '') + s.slice(a, b) + (b < s.length ? '…' : ''), count };
    }
    function markHit(text, q) {
        const s = String(text || '');
        const ql = String(q || '').trim();
        if (!ql) return esc(s);
        const re = new RegExp(ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
        return esc(s).replace(new RegExp(esc(ql).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), m => `<mark class="tm-fs-hit">${esc(m)}</mark>`);
    }

    function openFavSearch(tab) {
        fsState.tab = tab || 'fav';
        fsState.day = null;
        if (tab !== 'search') fsState.q = '';
        let ov = document.getElementById('tm-fs-overlay');
        if (!ov) {
            ov = document.createElement('div');
            ov.className = 'tm-fs-overlay';
            ov.id = 'tm-fs-overlay';
            document.body.appendChild(ov);
        }
        renderFavSearch();
    }
    function closeFavSearch() {
        const ov = document.getElementById('tm-fs-overlay');
        if (ov) ov.remove();
    }
    function renderFavSearch() {
        const ov = document.getElementById('tm-fs-overlay');
        if (!ov) return;
        fsState.reader = null;
        const ICO = {
            star: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3.2l2.5 5.6 6 .6-4.6 4.1 1.4 6-5.3-3.1-5.3 3.1 1.4-6-4.6-4.1 6-.6z"/></svg>',
            search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
            cal: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>'
        };
        const tabBtn = (id, label, ico) => `<button class="tm-fs-tab${fsState.tab === id ? ' active' : ''}" data-tab="${id}">${ico} ${label}</button>`;
        ov.innerHTML = `<div class="tm-fs-header">
                <button class="tm-fs-back" id="tm-fs-close" aria-label="返回">${D.chevron}</button>
                <div class="tm-fs-tabs">
                    ${tabBtn('fav', '收藏', ICO.star)}
                    ${tabBtn('search', '搜索', ICO.search)}
                    ${tabBtn('calendar', '日历', ICO.cal)}
                </div>
                <div class="tm-fs-header-spacer"></div>
            </div>
            <div class="tm-fs-body" id="tm-fs-body"></div>`;
        ov.querySelector('#tm-fs-close').onclick = closeFavSearch;
        ov.querySelectorAll('.tm-fs-tab').forEach(b => { b.onclick = () => { fsState.tab = b.dataset.tab; fsState.day = null; renderFavSearch(); }; });
        renderFsBody();
    }
    function renderFsBody() {
        const body = document.getElementById('tm-fs-body');
        if (!body) return;
        if (fsState.tab === 'fav') return renderFavTab(body);
        if (fsState.tab === 'search') return renderSearchTab(body);
        return renderCalendarTab(body);
    }

    // 收藏
    function renderFavTab(body) {
        const items = allFavItems();
        if (!items.length) {
            body.innerHTML = `<div class="tm-fs-empty">还没有收藏的楼层。长按任意楼层可以整层收藏，或「划线收藏」只收一两句。收藏会单独保存，清除线下记录也不会消失。</div>`;
            return;
        }
        // 按角色分组（同一角色多个分页也归一组，行里带分页名）
        const groups = [];
        const map = new Map();
        items.forEach(it => {
            const cs = charsOf(it.sc);
            const key = cs.length ? cs.map(c => c.id).join('+') : '__none';
            let g = map.get(key);
            if (!g) { g = { key, chars: cs, items: [] }; map.set(key, g); groups.push(g); }
            g.items.push(it);
        });
        body.innerHTML = groups.map(g => {
            const nm = g.chars.length ? g.chars.map(charName).join('、') : '未知角色';
            return `<div class="tm-fs-group">
                <div class="tm-fs-group-head">
                    ${g.chars[0] ? avatarHtml(g.chars[0], 'tm-fs-group-avatar') : `<span class="tm-fs-group-avatar tm-fs-group-avatar-fallback">?</span>`}
                    <span class="tm-fs-group-name">${esc(nm)}</span>
                    <span class="tm-fs-group-count">${g.items.length} 条</span>
                </div>
                ${g.items.map((it, k) => `<button class="tm-fs-row tm-fs-diary-card${it.p.hls && it.p.hls.length ? ' tm-fs-row-quote' : ''}" data-g="${groups.indexOf(g)}" data-k="${k}">
                    <div class="tm-fs-row-meta">
                        <span class="tm-fs-role">${esc(roleLabelOf(it))}</span>
                        ${it.p.hls && it.p.hls.length ? '<span class="tm-fs-sess">划线收藏</span>' : ''}
                        <span class="tm-fs-sess">${esc(it.sc.name || '未命名')}</span>
                        <span class="tm-fs-time">${esc(fmtStamp(it.p.ts || it.sc.updatedAt))}</span>
                    </div>
                    <div class="tm-fs-diary-preview">${esc(it.p.hls && it.p.hls.length ? it.p.hls.join(' ') : it.p.text)}</div>
                </button>`).join('')}
            </div>`;
        }).join('');
        body.querySelectorAll('.tm-fs-row').forEach(el => {
            el.onclick = () => {
                const g = groups[+el.dataset.g];
                fsState.reader = g.items[+el.dataset.k];
                renderFsReader();
            };
        });
    }

    // 收藏整页阅读
    function renderFsReader() {
        const ov = document.getElementById('tm-fs-overlay');
        const it = fsState.reader;
        if (!ov || !it) return;
        const isQ = !!(it.p.hls && it.p.hls.length);
        ov.innerHTML = `<div class="tm-fs-reader">
            <header class="tm-fs-header">
                <button class="tm-fs-back" id="tm-fs-rback" aria-label="返回">${D.chevron}</button>
                <div class="tm-fs-reader-title">${esc(it.sc.name || '未命名')}</div>
                <div class="tm-fs-header-spacer"></div>
            </header>
            <div class="tm-fs-body">
                <article class="tm-fs-diary-page${isQ ? ' is-quotes' : ''}">
                    <div class="tm-fs-row-meta">
                        <span class="tm-fs-role">${esc(roleLabelOf(it))}</span>
                        ${isQ ? '<span class="tm-fs-sess">划线收藏</span>' : ''}
                        <span class="tm-fs-sess">${esc(it.sc.name || '未命名')}</span>
                        <span class="tm-fs-time">${esc(fmtStamp(it.p.ts || it.sc.updatedAt))}</span>
                    </div>
                    ${isQ
                        ? it.p.hls.map(h => `<div class="tm-fs-diary-quote">${esc(h)}</div>`).join('')
                        : `<p class="tm-fs-diary-text">${esc(it.p.text)}</p>`}
                </article>
                <div class="tm-fs-reader-actions">
                    <button class="tm-fs-reader-btn is-primary" id="tm-fs-locate">定位到原文</button>
                    <button class="tm-fs-reader-btn" id="tm-fs-unfav">取消收藏</button>
                </div>
            </div></div>`;
        ov.querySelector('#tm-fs-rback').onclick = () => { fsState.reader = null; renderFavSearch(); };
        ov.querySelector('#tm-fs-locate').onclick = () => {
            const sid = it.sc.id, pid = it.p.id;
            closeFavSearch();
            locateHighlight(sid, pid);
        };
        ov.querySelector('#tm-fs-unfav').onclick = () => {
            const c = cfg();
            const sc = c.scenes.find(x => x.id === it.sc.id);
            const p = sc && (sc.paras || []).find(x => x.id === it.p.id);
            if (!p) { toast('原文已清除'); return; }
            if (p.hls && p.hls.length) delete p.hls; else p.fav = false;
            saveCfg(c);
            toast('已取消收藏');
            fsState.reader = null;
            renderFavSearch();
        };
    }

    // 搜索
    function renderSearchTab(body) {
        body.innerHTML = `<div class="tm-fs-searchbar">
                <span class="tm-fs-searchbar-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span>
                <input class="tm-fs-searchbar-input" id="tm-fs-q" placeholder="搜索所有线下剧情（含多人场景）…" value="${esc(fsState.q)}">
                ${fsState.q ? `<button class="tm-fs-searchbar-clear" id="tm-fs-qclear">✕</button>` : ''}
            </div>
            <div id="tm-fs-results"></div>`;
        const inp = body.querySelector('#tm-fs-q');
        inp.oninput = () => { fsState.q = inp.value; renderSearchResults(); };
        inp.oncompositionend = () => { fsState.q = inp.value; renderSearchResults(); };
        const cl = body.querySelector('#tm-fs-qclear');
        if (cl) cl.onclick = () => { fsState.q = ''; renderSearchTab(body); const i2 = body.querySelector('#tm-fs-q'); if (i2) i2.focus(); };
        renderSearchResults();
        if (!fsState.q) setTimeout(() => inp.focus(), 60);
    }
    function searchRows(q) {
        const rows = [];
        (cfg().scenes || []).forEach(sc => {
            (sc.paras || []).forEach(p => {
                if (!p.text) return;
                const r = snippet(p.text, q);
                if (r.count > 0) rows.push({ sc, p, snip: r.text, hits: r.count });
            });
        });
        return rows.sort((a, b) => (b.p.ts || 0) - (a.p.ts || 0));
    }
    function renderSearchResults() {
        const box = document.getElementById('tm-fs-results');
        if (!box) return;
        const q = fsState.q.trim();
        if (!q) { box.innerHTML = `<div class="tm-fs-empty">输入关键字搜索所有线下剧情。</div>`; return; }
        const rows = searchRows(q);
        if (!rows.length) { box.innerHTML = `<div class="tm-fs-empty">没有符合的结果。</div>`; return; }
        box.innerHTML = `<div class="tm-fs-result-count">${rows.length} 条结果</div>` + rows.map((r, k) => `
            <button class="tm-fs-row" data-k="${k}">
                <div class="tm-fs-row-meta">
                    <span class="tm-fs-role">${esc(r.p.role === 'user' ? '我' : ((charsOf(r.sc)[0] && charName(charsOf(r.sc)[0])) || 'TA'))}</span>
                    <span class="tm-fs-sess">${esc(r.sc.name || '未命名')}</span>
                    ${r.hits > 1 ? `<span class="tm-fs-hitcount">${r.hits} 处</span>` : ''}
                    <span class="tm-fs-time">${esc(fmtStamp(r.p.ts || r.sc.updatedAt))}</span>
                </div>
                <div class="tm-fs-row-text">${markHit(r.snip, q)}</div>
            </button>`).join('');
        box.querySelectorAll('.tm-fs-row').forEach(el => {
            el.onclick = () => {
                const r = rows[+el.dataset.k];
                const sid = r.sc.id, pid = r.p.id;
                closeFavSearch();
                locateHighlight(sid, pid);
            };
        });
    }

    // 日历
    function calSubject() {
        const sc = curScene();
        if (!sc) return null;
        const cs = charsOf(sc);
        const multi = (sc.charIds || []).length > 1 || sceneKind(sc) === 'observe';
        if (multi) return { mode: 'scene', sc, name: sc.name || '未命名' };
        if (!cs[0]) return null;
        return { mode: 'char', char: cs[0], name: charName(cs[0]) };
    }
    function calEntries(sub) {
        const list = (cfg().scenes || []).filter(s => sub.mode === 'scene'
            ? s.id === sub.sc.id
            : (s.charIds || []).includes(sub.char.id));
        const rows = [];
        list.forEach(s => (s.paras || []).forEach(p => rows.push({ sc: s, p, ts: p.ts || s.createdAt || Date.now() })));
        return rows.sort((a, b) => a.ts - b.ts);
    }
    function renderCalendarTab(body) {
        const sub = calSubject();
        if (!sub) { body.innerHTML = `<div class="tm-fs-empty">先选一个角色或场景，再来看日历</div>`; return; }
        const rows = calEntries(sub);
        const title = sub.mode === 'scene' ? `场景「${sub.name}」的全部记录` : `和 ${sub.name} 的全部分页`;
        if (!rows.length) {
            body.innerHTML = `<div class="tm-hcal-wrap"><div class="tm-hcal-char">${esc(title)}</div></div>
                <div class="tm-fs-empty">${sub.mode === 'scene' ? '这个场景还没有记录' : '和 TA 还没有线下记录'}</div>`;
            return;
        }
        const byDay = new Map();
        rows.forEach(r => {
            const k = dayKeyOf(r.ts);
            if (!byDay.has(k)) byDay.set(k, []);
            byDay.get(k).push(r);
        });
        const dayKeys = [...byDay.keys()].sort();
        if (fsState.day) return renderCalDay(body, sub, title, byDay, dayKeys);
        const month = fsState.month || dayKeys[dayKeys.length - 1].slice(0, 7);
        const [yy, mm] = month.split('-').map(Number);
        const first = new Date(yy, mm - 1, 1);
        const daysInMonth = new Date(yy, mm, 0).getDate();
        const lead = first.getDay();
        const cells = [];
        for (let i = 0; i < lead; i++) cells.push('');
        for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
        while (cells.length % 7) cells.push('');
        const monthCount = dayKeys.filter(k => k.startsWith(month)).length;
        body.innerHTML = `<div class="tm-hcal-wrap">
            <div class="tm-hcal-char">${esc(title)}<span class="tm-hcal-sub">${monthCount} 天有记录</span></div>
            <div class="tm-hcal-bar">
                <button class="tm-hcal-nav" data-mv="-1">‹</button>
                <span class="tm-hcal-month">${yy} 年 ${mm} 月</span>
                <button class="tm-hcal-nav" data-mv="1">›</button>
            </div>
            <div class="tm-hcal-grid">
                ${['日', '一', '二', '三', '四', '五', '六'].map(w => `<div class="tm-hcal-w">${w}</div>`).join('')}
                ${cells.map(k => {
                    if (!k) return '<div class="tm-hcal-cell empty"></div>';
                    const n = (byDay.get(k) || []).length;
                    return `<div class="tm-hcal-cell${n ? ' has' : ''}${k === dayKeyOf(Date.now()) ? ' today' : ''}" data-day="${k}">
                        <span class="tm-hcal-d">${Number(k.slice(-2))}</span>
                        ${n ? `<span class="tm-hcal-dot"></span>` : ''}
                    </div>`;
                }).join('')}
            </div></div>
            <div class="tm-hcal-tip">点有圆点的日子看当天的楼层</div>`;
        body.querySelectorAll('.tm-hcal-nav').forEach(b => {
            b.onclick = () => {
                const [y2, m2] = month.split('-').map(Number);
                const d2 = new Date(y2, m2 - 1 + Number(b.dataset.mv), 1);
                fsState.month = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}`;
                renderCalendarTab(body);
            };
        });
        body.querySelectorAll('.tm-hcal-cell.has').forEach(el => {
            el.onclick = () => { fsState.day = el.dataset.day; fsState.month = el.dataset.day.slice(0, 7); renderCalendarTab(body); };
        });
    }
    function renderCalDay(body, sub, title, byDay, dayKeys) {
        const k = fsState.day;
        const list = byDay.get(k) || [];
        body.innerHTML = `<div class="tm-hcal-dayhead">
                <button class="tm-fs-back" id="tm-hcal-back">${D.chevron}</button>
                <span class="tm-hcal-daytitle">${esc(k.replace(/-/g, '/'))}</span>
                <span class="tm-hcal-daycount">${list.length} 条</span>
            </div>
            ${list.map((r, i) => `<button class="tm-fs-row" data-k="${i}">
                <div class="tm-fs-row-meta">
                    <span class="tm-fs-role">${esc(r.p.role === 'user' ? (meInfo(r.sc).name || '我') : 'TA')}</span>
                    <span class="tm-fs-sess">${esc(r.sc.name || '未命名')}</span>
                    <span class="tm-fs-time">${esc(hhmm(r.ts))}</span>
                </div>
                <div class="tm-fs-row-text">${esc(String(r.p.text || '').replace(/\s+/g, ' ').slice(0, 80))}${(r.p.text || '').length > 80 ? '…' : ''}</div>
            </button>`).join('')}`;
        body.querySelector('#tm-hcal-back').onclick = () => { fsState.day = null; renderCalendarTab(body); };
        body.querySelectorAll('.tm-fs-row').forEach(el => {
            el.onclick = () => {
                const r = list[+el.dataset.k];
                const sid = r.sc.id, pid = r.p.id;
                closeFavSearch();
                locateHighlight(sid, pid);
            };
        });
    }

    // ---------- 导出 ----------
    window.MieTmoment = {
        extractMarkers, ensureInviteForMessage, openSurprise, createScene, deleteScene, openReader, renameScene,
        toggleFav: pid => openParaMenu(pid, window.innerWidth / 2, window.innerHeight / 2),
        generateNext, regenerateLast, completeScene: openSettings, closeParaPop,
        open, close, mount, onScreenEnter, openInviteModal, acceptInviteCard, markInviteReply, openFavSearch, closeFavSearch,
        swipeGreeting, skipGreeting, restoreGreeting, altGreetingsOf, setAltGreetings,
        applyAppearance, pickWallpaperImage,
        docxToText, readCssFileAny, buildCssPreviewDoc,
        debugJudgeBlock: sid => judgeOfflineBlock(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugLoadState: st => { loadState = st; renderStory(); },
        debugAutoSummary: sid => maybeAutoSummary(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugBigSummary: sid => maybeBigSummary(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugParseSummary: raw => tmParseSummaryText(raw),
        debugParseEvents: (raw, a, b, m) => tmParseEventSummaries(raw, a, b, m || 5),
        debugParseClosures: raw => tmParsePromiseClosures(raw),
        debugScenePromises: sid => (cfg().scenes.find(s => s.id === (sid || curSceneId)) || {}).promises || [],
        debugSceneLongState: sid => { const sc = cfg().scenes.find(s => s.id === (sid || curSceneId)); return sc ? tmComputeLongState(sc) : null; },
        debugOpenRecords: () => openSummaryRecords(),
        debugBuildPrompt: sid => sysPrompt(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugSceneClock: sid => tmSceneClock(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugClockNow: sid => tmClockNowMs(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugClockLabel: ms => tmClockLabel(ms),
        debugApplyTimeJump: (sid, targetMs) => {
            const sc = cfg().scenes.find(s => s.id === (sid || curSceneId));
            const j = tmApplyTimeJump(sc, targetMs, { generate: false });
            renderStory();
            return j;
        },
        debugRemoveTimeMark: pid => tmRemoveTimeMark(pid),
        debugBuildUserMsg: sid => {
            const sc = cfg().scenes.find(s => s.id === (sid || curSceneId));
            return sc ? buildUserMsg(sc) : '';
        },
        debugTimeRule: (sid, paras) => {
            const sc = cfg().scenes.find(s => s.id === (sid || curSceneId));
            return tmSummaryTimeText(sc, paras || (sc && sc.paras) || []);
        },
        debugOpenJumpModal: () => openJumpModal(),
        debugSyncScene: sid => tmSyncSceneJournals(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugCompleteSolo: sid => tmCompleteSoloScene(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugPrepareVector: sid => tmPrepareVector(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugMemoryBlock: (sid, q) => tmMemoryPromptBlock(cfg().scenes.find(s => s.id === (sid || curSceneId)), q || ''),
        debugSharedMemoryBlock: (sid, q) => tmSharedMemoryPromptBlock(cfg().scenes.find(s => s.id === (sid || curSceneId)), q || ''),
        debugAutoLeave: sid => (async () => {
            const sc = cfg().scenes.find(s => s.id === (sid || curSceneId));
            if (!sc || tmSoloAutoMode() !== 'leave' || !tmIsCompletableSolo(sc) || !(sc.paras || []).length) return false;
            const done = await tmCompleteSoloScene(sc);
            if (done) tmNewSoloPageAfter(sc);
            return done;
        })(),
        debugApplyChars: ids => applyChars(ids),
        debugSwitchChar: id => switchChar(id)
    };
    window.MieTmomentUI = {
        acceptInviteFromChat, ignoreInviteFromChat
    };

    // 聊天「+」功能栏里的「发邀请函」：点击弹出发送邀请函
    document.addEventListener('click', function (e) {
        const item = e.target && e.target.closest ? e.target.closest('#chat-invite-btn') : null;
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        openInviteModal();
    }, true);
})();
