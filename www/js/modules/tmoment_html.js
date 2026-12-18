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
        const sbOn = (window.SysBlocks && typeof SysBlocks.scopeOn === 'function')
            ? SysBlocks.scopeOn(c0, sbScope)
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
        if (!sbOn('time') || s.timeMode === 'off') p += `不要强调具体日期和时间。\n`;
        // —— 时间：时间感知 / 故事时钟（照原版 tmStoryClock） ——
        else if (s.timeAware === false) {
            const st = String(s.storyTime || '').trim();
            const sp = String(s.storyPeriod || '').trim();
            if (st || sp) p += `[CURRENT_STATUS]\n[STORY_TIME:${st || '（未指定）'}${sp ? `【${sp}】` : ''}] 这是故事当前的时间，请按这个时间叙事（季节、昼夜、作息都以此为准），不要用现实时间。\n`;
            else p += `不要强调具体日期和时间。\n`;
        } else {
            const d = new Date();
            const P = n => String(n).padStart(2, '0');
            p += `[CURRENT_STATUS]\n现在是真实时间：${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${P(d.getHours())}:${P(d.getMinutes())}（周${'日一二三四五六'[d.getDay()]}），请据此把握季节、昼夜与作息。\n`;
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
        if (s.worldbookOn !== false && sbOn('worldbook') && typeof wbRunForChat === 'function') {
            /* 以前这里 messages 传的是空数组，结果只有常驻条目能进来，关键词条目永远匹配不到。
               现在把最近几段剧情喂进去当扫描文本，关键词/递归才能正常触发。 */
            const recentForWb = (sc && Array.isArray(sc.paras) ? sc.paras : [])
                .slice(-6)
                .map(x => ({ role: x.role === 'user' ? 'user' : 'assistant', content: String(x.text || '') }))
                .filter(m => m.content.trim());
            chars.slice(0, 3).forEach(c => {
                try {
                    const wb = wbRunForChat(c, 'private', recentForWb, 0, { static: true, channel: 'offline' });
                    const txt = (typeof wbBlocksText === 'function') ? wbBlocksText(wb) : [wb && wb.jailbreak, wb && wb.high, wb && wb.medium, wb && wb.low].filter(Boolean).join('\n\n');
                    if (txt) p += `\n【${charName(c)} 的世界书设定】\n${txt.slice(0, 4000)}\n`;
                } catch (e) { tmLog('世界书加载失败: ' + e.message, 'warn'); }
            });
        }
        // —— 剧情总结注入（更早剧情靠总结保持连贯） ——
        const sums = sceneSummaries(sc);
        if (sums.length && sbOn('memory')) {
            p += `\n【剧情总结（这些总结之前的剧情不再重发，凭此保持连贯）】\n${sums.slice(-10).map(x => x.text).join('\n---\n').slice(0, 6000)}\n`;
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
        // —— 聊天预设（线下场景：一个人登场算单人，多人登场算多人） ——
        if (typeof buildChatPresetPromptSection === 'function' && c0) {
            p += buildChatPresetPromptSection(Object.assign({}, c0, { myName: c0.myName || userName }), sbScope);
        }
        // —— 系统板块：把这套预设关掉的内置段落整段删掉 ——
        if (window.SysBlocks && typeof SysBlocks.apply === 'function') {
            p = SysBlocks.apply(p, c0, sbScope);
        }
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
        paras.forEach((p, i) => {
            if (p.excluded) return; // 批量排除：整段不再送给 AI
            const inDepth = i >= paras.length - depth;
            if ((i + 1) <= sumUntil && !(s.ctxMustRead && inDepth)) return; // 已总结 → 只靠摘要（必读除外）
            lines.push(p.role === 'user' ? `[用户行动] ${p.text}${p.hint ? '（' + p.hint + '）' : ''}${p.photoDesc ? '（TA递来的照片内容：' + p.photoDesc + '）' : ''}` : `[上一回] ${p.text}`);
        });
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
        if (av) return `<img class="${cls} tm-avatar-clip" src="${esc(av)}" alt="">`;
        return `<div class="${cls} tm-avatar-clip tm-header-avatar-fallback">${D.person}</div>`;
    }

    function screenEl() { return document.getElementById('tmoment-screen'); }

    /* ================= 小手机（线下场景里可拖动、可装扮的手机） ================= */
    const TM_PHONE_KEY = 'mieTmPhone';
    const TM_PH_MODELS = [['iphone', 'iPhone 风'], ['android', '安卓风'], ['nokia', '诺基亚风直板机'], ['flip', '翻盖机'], ['fold', '大折叠'], ['flipz', '小折叠'], ['brick', '大哥大']];
    const TM_PH_CASES = [['', '裸机'], ['basic', '普通壳'], ['clear', '透明壳'], ['frosted', '磨砂糖霜'], ['ripple', '水波壳'], ['quilted', '软菱格'], ['dots', '波点'], ['gingham', '格纹'], ['fluffy', '毛绒绒'], ['folio', '翻盖皮套']];
    const TM_PH_COLORS = ['#f3a6c4', '#ffc9dc', '#c7b6f2', '#a8dcc6', '#a9cdf0', '#f1dcbc', '#ffe08a', '#e8e4dc', '#2a2830'];
    const TM_PH_EARS = [['', '不要'], ['cat', '猫耳'], ['bear', '熊耳'], ['bunny', '兔耳']];
    const TM_PH_STRAPS = [['', '不挂'], ['beads', '糖果串珠'], ['pearl', '珍珠蝴蝶结'], ['star', '星星'], ['cherry', '樱桃'], ['bear', '小熊'], ['bell', '铃铛'], ['wristPink', '粉色手腕绳'], ['wristSilver', '银灰手腕绳'], ['wristLavender', '薰衣草手腕绳']];
    const TM_PH_DEF = { enabled: false, model: 'iphone', caseId: 'basic', caseColor: '#f3a6c4', ears: '', strapId: 'beads', x: null, y: null };

    function phCfg() {
        try { return Object.assign({}, TM_PH_DEF, JSON.parse(localStorage.getItem(TM_PHONE_KEY) || '{}') || {}); }
        catch (e) { return Object.assign({}, TM_PH_DEF); }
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
        el.className = 'tm-ph model-' + c.model + (c.caseId ? ' case-' + c.caseId : ' case-none') + ' strap-' + (c.strapId || 'none') + ' ears-' + (c.ears || 'none') + (c.caseId === 'fluffy' ? ' is-fluffy' : '');
        el.style.setProperty('--ph-case', c.caseColor);
        const fab = document.getElementById('tm-phone-fab');
        if (fab) fab.style.setProperty('--ph-case', c.caseColor);
        if (c.x != null && c.y != null) {
            el.style.left = c.x + 'px'; el.style.top = c.y + 'px';
            el.style.right = 'auto'; el.style.bottom = 'auto';
        }
    }

    function phRender() {
        const el = document.getElementById('tm-phone');
        if (!el) return;
        const c = phCfg();
        const d = new Date();
        const hhmm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        const sc = curScene();
        const ids = (sc && sc.charIds) || [];
        let inner = '';

        if (phState.page === 'home') {
            inner = `<div class="tm-ph-wall"><div class="tm-ph-status"><span>${hhmm}</span><span>▮▮▮ ⌁</span></div>
                <div class="tm-ph-clock">${hhmm}</div>
                <div class="tm-ph-apps">
                    <button class="tm-ph-app" data-phapp="msgs"><span class="tm-ph-ico">✉</span><span>信息</span></button>
                    <button class="tm-ph-app" data-phapp="decor"><span class="tm-ph-ico">✿</span><span>装扮</span></button>
                </div>
                <div class="tm-ph-dock-hint">按住手机边框就能拖着走</div></div>`;
        } else if (phState.page === 'msgs') {
            inner = `<div class="tm-ph-wall"><div class="tm-ph-status"><span>${hhmm}</span><span>▮▮▮ ⌁</span></div>
                <div class="tm-ph-bar"><button class="tm-ph-back" data-phact="back">‹</button><b>信息</b></div>
                <div class="tm-ph-list">${ids.length ? ids.map(id => {
                    const ch = getChar(id); if (!ch) return '';
                    const ms = phMsgs(id); const last = ms[ms.length - 1];
                    const pv = last ? String(last.content || last.text || '') : '还没有线上聊天';
                    return `<button class="tm-ph-row" data-phchat="${id}">
                        <span class="tm-ph-av">${ch.avatar || ch.avatarUrl ? `<img src="${esc(ch.avatar || ch.avatarUrl)}">` : esc(charName(ch).slice(0, 1))}</span>
                        <span class="tm-ph-rowmain"><b>${esc(charName(ch))}</b><i>${esc(pv.slice(0, 7))}</i></span>
                    </button>`;
                }).join('') : '<div class="tm-ph-empty">这个场景还没有角色</div>'}</div>
                <div class="tm-ph-tip">发出去的消息会直接进线上私聊</div></div>`;
        } else if (phState.page === 'chat') {
            const ch = getChar(phState.chatId);
            const ms = phMsgs(phState.chatId);
            inner = `<div class="tm-ph-wall"><div class="tm-ph-status"><span>${hhmm}</span><span>▮▮▮ ⌁</span></div>
                <div class="tm-ph-bar"><button class="tm-ph-back" data-phact="msgs">‹</button><b>${esc(ch ? charName(ch) : '')}</b></div>
                <div class="tm-ph-thread">${ms.length ? ms.map(m => {
                    const mine = m.role === 'user';
                    const txt = String(m.content || m.text || '').replace(/\[[A-Z_]+(?::[^\]]*)?\]/g, '').trim();
                    return `<div class="tm-ph-bub ${mine ? 'me' : 'ta'}">${esc(txt.slice(0, 220))}</div>`;
                }).join('') : '<div class="tm-ph-empty">还没有消息</div>'}</div>
                <div class="tm-ph-input"><input id="tm-ph-in" placeholder="回复 ${esc(ch ? charName(ch) : '')}…" value="${esc(phState.draft)}"><button data-phact="send">发</button></div></div>`;
        } else if (phState.page === 'decor') {
            inner = `<div class="tm-ph-wall"><div class="tm-ph-status"><span>${hhmm}</span><span>▮▮▮ ⌁</span></div>
                <div class="tm-ph-bar"><button class="tm-ph-back" data-phact="back">‹</button><b>装扮</b></div>
                <div class="tm-ph-decor">
                    <div class="tm-ph-grp"><em>机型</em><div class="tm-ph-chips">${TM_PH_MODELS.map(m => `<button class="tm-ph-chip${c.model === m[0] ? ' on' : ''}" data-phmodel="${m[0]}">${m[1]}</button>`).join('')}</div></div>
                    <div class="tm-ph-grp"><em>手机壳</em><div class="tm-ph-chips">${TM_PH_CASES.map(m => `<button class="tm-ph-chip${c.caseId === m[0] ? ' on' : ''}" data-phcase="${m[0]}">${m[1]}</button>`).join('')}</div></div>
                    <div class="tm-ph-grp"><em>壳颜色</em><div class="tm-ph-colors">${TM_PH_COLORS.map(col => `<button class="tm-ph-color${c.caseColor.toLowerCase() === col ? ' on' : ''}" style="background:${col}" data-phcolor="${col}"></button>`).join('')}</div></div>
                    <div class="tm-ph-grp"><em>耳朵</em><div class="tm-ph-chips">${TM_PH_EARS.map(m => `<button class="tm-ph-chip${c.ears === m[0] ? ' on' : ''}" data-ph-ears="${m[0]}">${m[1]}</button>`).join('')}</div></div>
                    <div class="tm-ph-grp"><em>手机绳</em><div class="tm-ph-chips">${TM_PH_STRAPS.map(m => `<button class="tm-ph-chip${c.strapId === m[0] ? ' on' : ''}" data-phstrap="${m[0]}">${m[1]}</button>`).join('')}</div></div>
                </div></div>`;
        }

        el.innerHTML = `${phStrapHtml(c)}${phEarsHtml(c)}
            <div class="tm-ph-frame"><div class="tm-ph-notch"></div><div class="tm-ph-screen">${inner}</div>
            <button class="tm-ph-min" data-phact="min" title="收起">×</button></div>`;
        phBindInner();
        phBindDrag();
    }

    function phStrapHtml(c) {
        if (!c.strapId) return '';
        const wrist = c.strapId.indexOf('wrist') === 0;
        const beads = { beads: 4, pearl: 5, star: 3, cherry: 2, bear: 3, bell: 2 }[c.strapId] || 0;
        let dots = '';
        for (let i = 0; i < beads; i++) dots += '<i style="--i:' + i + '"></i>';
        const charm = { beads: 'heart', pearl: 'bow', star: 'star', cherry: 'cherry', bear: 'bear', bell: 'bell', wristPink: 'heart', wristSilver: 'star', wristLavender: 'heart' }[c.strapId] || 'heart';
        return `<div class="tm-ph-strap${wrist ? ' wrist' : ''} strap-${c.strapId}">
            <div class="tm-ph-cord">${dots}</div>
            <div class="tm-ph-charm charm-${charm}"><i></i><i></i><b></b><em></em></div>
        </div>`;
    }
    function phEarsHtml(c) {
        if (!c.ears) return '';
        return `<div class="tm-ph-ears ears-${c.ears}"><i class="l"></i><i class="r"></i></div>`;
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
            if (a === 'back') { phState.page = 'home'; phState.draft = ''; phRender(); }
            else if (a === 'msgs') { phState.page = 'msgs'; phState.draft = ''; phRender(); }
            else if (a === 'min') { phMinimize(); }
            else if (a === 'send') { phDoSend(); }
        });
        el.querySelectorAll('[data-phchat]').forEach(b => b.onclick = e => {
            e.stopPropagation();
            phState.page = 'chat'; phState.chatId = b.dataset.phchat; phState.draft = ''; phRender();
        });
        el.querySelectorAll('[data-phmodel]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ model: b.dataset.phmodel }); phApplyLook(); phRender(); });
        el.querySelectorAll('[data-phcase]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ caseId: b.dataset.phcase }); phApplyLook(); phRender(); });
        el.querySelectorAll('[data-phcolor]').forEach(b => b.onclick = e => { e.stopPropagation(); phSave({ caseColor: b.dataset.phcolor }); phApplyLook(); phRender(); });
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
        const frame = el.querySelector('.tm-ph-frame');
        if (!frame || frame.dataset.dragBound) return;
        frame.dataset.dragBound = '1';
        let drag = null;
        frame.addEventListener('click', e => {
            if (Date.now() - phJustDragged < 300) { e.stopPropagation(); e.preventDefault(); }
        }, true);
        const start = e => {
            if (e.target.closest('.tm-ph-input, input, .tm-ph-decor, .tm-ph-thread')) return;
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
                    <span class="tm-user-icon-square tm-header-avatar" id="tm-top-user-avatar">${D.person}</span>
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

    let noiseCtx = null, noiseSrc = null, noiseAudio = null;
    function stopNoiseAll() {
        if (noiseSrc) { try { noiseSrc.stop(); } catch (e) { } noiseSrc = null; }
        if (noiseCtx) { try { noiseCtx.close(); } catch (e) { } noiseCtx = null; }
        if (noiseAudio) { try { noiseAudio.pause(); } catch (e) { } noiseAudio = null; }
        const b = document.querySelector('[data-act="noise"]');
        if (b) b.classList.remove('active');
    }
    async function playCustomNoise(id, btn) {
        try {
            const mv = window.MinimaxVoice;
            if (!mv || !mv.listSfx) throw new Error('no db');
            const list = await mv.listSfx('tm-noise');
            const item = list.find(x => x.id === id);
            if (!item) { toast('找不到该音频'); return; }
            const url = URL.createObjectURL(item.blob);
            noiseAudio = new Audio(url);
            noiseAudio.loop = true;
            noiseAudio.volume = typeof SET().noiseVol === 'number' ? SET().noiseVol : 0.5;
            await noiseAudio.play();
            if (btn) btn.classList.add('active');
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
        if (noiseSrc || noiseAudio) { stopNoiseAll(); return; }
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
            const NF = { ocean: ['lowpass', 620, 0.042], cafe: ['bandpass', 1400, 0.03], night: ['lowpass', 320, 0.03], market: ['bandpass', 800, 0.035], birds: ['highpass', 1800, 0.025], none: ['lowpass', 900, 0.02] }; const nf = NF[nt2] || NF.ocean; const filter = noiseCtx.createBiquadFilter(); filter.type = nf[0]; filter.frequency.value = nf[1]; gain.gain.value = nf[2] * ((typeof SET().noiseVol === 'number' ? SET().noiseVol : 0.5) * 2);
            src.connect(filter); filter.connect(gain); gain.connect(noiseCtx.destination);
            src.start();
            noiseSrc = src;
            if (btn) btn.classList.add('active');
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
        const sc = curScene();
        if (!sc) { toast('先新建一个分页吧'); openDrawer(); return; }
        if (act === 'noise') { toggleNoise(document.querySelector('[data-act="noise"]')); return; }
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
            <button class="tm-compose-menu-item" data-act="noise"><span class="tm-compose-menu-icon">${D.mute}</span><span class="tm-compose-menu-label">白噪音</span></button>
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
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">跳转时间</div>
            <div class="tm-field-label">跳过多少时间</div>
            <div class="tm-chip-row" id="tm-jump-chips">
                ${['半小时', '一小时', '一整晚', '到第二天早上'].map(v => `<button class="tm-pick-chip" data-v="${v}">${v}</button>`).join('')}
            </div>
            <div class="tm-modal-actions">
                <button class="tm-btn plain" data-a="c">取消</button>
                <button class="tm-btn primary" data-a="ok">跳转</button>
            </div></div>`;
        document.body.appendChild(m);
        let pick = '';
        m.querySelector('#tm-jump-chips').addEventListener('click', e => {
            const b = e.target.closest('.tm-pick-chip'); if (!b) return;
            pick = b.dataset.v;
            m.querySelectorAll('.tm-pick-chip').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
        });
        m.addEventListener('click', e => {
            if (e.target.closest('[data-a="c"]') || e.target === m) { m.remove(); return; }
            if (e.target.closest('[data-a="ok"]')) {
                if (pick) {
                    directiveAct(curScene(), `（时间悄悄跳过了——${pick}）`, `时间跳转：${pick}。请描写跳转后两人身在何处、正在做什么。`);
                    closePanel();
                }
                m.remove();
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
        const ts = p.ts || p.timestamp || (sc0 && (sc0.createdAt || sc0.updatedAt)) || Date.now();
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
        return `<div class="tm-cg"><img class="tm-cg-img" src="${esc(one.url)}" alt="${esc(one.prompt || '')}"></div>`;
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
                list.map(paraHtml).join('') +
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
    function applyTheme() {
        const r = screenEl(); if (!r) return;
        TM_THEMES.forEach(([id]) => r.classList.remove('theme-' + id));
        const th = SET().theme;
        const ok = TM_THEMES.some(([id]) => id === th) ? th : 'classic';
        if (SET().theme !== ok) { SET().theme = ok; try { saveCfg(); } catch (e) { } }
        r.classList.add('theme-' + ok);
        r.classList.toggle('tm-no-anim', !!SET().noAnim);
        applyCustomCss();
        applyAppearance();
        updateJumpNavVis();
    }

    // 画面美化页的展开状态（自定义 CSS 折叠 / 预设面板），重绘后保持
    const tmCssUI = { fold: false };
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
            rootEl.classList.toggle('tm-custom-on', on);
            rootEl.classList.toggle('tm-legacy-head', on && cssUsesLegacySkin(raw));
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
            if (file.size > 100 * 1024) { resolve({ code: null, reason: '文件过大（上限 100KB）' }); return; }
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
        if (SET().autoDatePage === 'on' && (sc.paras || []).length) {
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
    function dayKeyOf(ts, dayStart) {
        const d = new Date(ts - (dayStart || 5) * 3600 * 1000);
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }
    function writeBackForScene(sc, events) {
        if (!sc || sc.shareMemory === false) return;
        const c0 = charsOf(sc)[0];
        if (!c0) return;
        const ch = getChar(c0.id);
        if (!ch) return;
        ch.memoryJournals = ch.memoryJournals || [];
        events.forEach(ev => ch.memoryJournals.push({
            title: '此时此刻 · ' + (sc.name || dateShort()),
            content: ev.text, ts: Date.now(), tmScene: sc.id
        }));
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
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

    async function summarizeRange(sc, start, end) {
        const s = SET();
        const paras = (sc.paras || []).slice(start - 1, end);
        if (!paras.length) { toast('尚无内容可总结'); return 0; }
        const userName = meInfo(sc).name;
        const wordOne = sumWordSpec(paras.length);
        let sys;
        if (s.eventSplit) {
            sys = `你是剧情总结引擎。把下面的线下剧情总结为记忆。先判断这段剧情包含几件独立的事（1~5 件），分别总结，每条 ${sumWordSpec(paras.length, 2)}。输出 JSON 数组：[{"text":"第一件事的总结（第三人称）","keywords":["关键词1","关键词2"]}]。只输出 JSON，不要其他内容。`;
        } else {
            sys = `你是剧情总结助手，把下面的剧情压缩成 ${wordOne}的第三人称小结。最后一行输出 [关键词: 词1, 词2]。直接输出，不要解释。`;
        }
        sys += `\n输出结束后，最后一行严格按此格式给出剧情成就与恋爱路程（没有就空数组）：\n<<<TM_CALENDAR>>>{"ach":["成就标题"],"love":["恋爱路程事件"]}\nach=这段剧情里值得纪念的剧情成就（如"第一次一起看雪""解开身世之谜"），love=两人关系的关键进展节点（如"第一次告白""确定同居"）。每类最多 3 条，每条 20 字以内。`;
        const extra = String(s.sumPromptText || s.sumPromptGlobal || '').trim();
        if (extra) sys += `\n额外要求（优先遵守）：${extra}`;
        const body = paras.map(p => (p.role === 'user' ? '[用户] ' : '') + (p.text || '')).join('\n');
        tmLog(`总结范围 ${start}-${end}（${paras.length} 条）`);
        const calRes = parseCalEntries(await callAI(sys, body));
        const raw = calRes.body;
        let events = [];
        if (s.eventSplit) {
            try {
                const m = raw.match(/\[[\s\S]*\]/);
                const arr = JSON.parse(m ? m[0] : raw);
                if (!Array.isArray(arr) || !arr.length) throw new Error('bad');
                events = arr.slice(0, 5).map(e => ({ text: String(e.text || ''), keywords: Array.isArray(e.keywords) ? e.keywords.map(String) : [] })).filter(e => e.text);
            } catch (e) {
                tmLog('事件拆分解析失败，按单条保存', 'warn');
                events = [{ text: raw, keywords: [] }];
            }
        } else {
            let kw = [];
            const km = raw.match(/\[关键词[：:]\s*([^\]]+)\]/);
            if (km) kw = km[1].split(/[,，、]/).map(x => x.trim()).filter(Boolean);
            events = [{ text: raw.replace(km ? km[0] : '', '').trim() || raw.trim(), keywords: kw }];
        }
        if (!events.length) { toast('摘要生成失败或无新内容'); return 0; }
        const c = cfg();
        c.memories = c.memories || [];
        events.forEach(ev => c.memories.push({
            id: uid(), sceneId: sc.id, text: ev.text, keywords: ev.keywords || [],
            ts: Date.now(), range: [start, end], kind: 'small'
        }));
        sc.sumUntil = Math.max(sc.sumUntil || 0, end);
        sc.lastSumTs = Date.now();
        saveCfg(c);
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

    async function maybeBigSummary(sc) {
        const s = SET();
        if (!s.bigAuto) return;
        const every = Math.max(2, parseInt(s.bigEvery) || 5);
        const mem = cfg().memories || [];
        const smalls = mem.filter(m => m.sceneId === sc.id && m.kind !== 'big' && !m.merged && !m.excluded);
        if (smalls.length < every) { tmLog('未达标：可合并小总结 ' + smalls.length + '/' + every); return; }
        tmLog('自动合成大总结（' + smalls.length + ' 条）');
        const raw = await callAI(`把下面多条剧情小结合并成一条大总结（第三人称，${sumWordSpec(smalls.length * 4)}），保留关键转折、时间线与情感变化。直接输出。`, smalls.map(m => '- ' + m.text).join('\n'));
        if (!raw) return;
        const c = cfg();
        const big = { id: uid(), sceneId: sc.id, text: raw, ts: Date.now(), kind: 'big', sources: smalls.map(m => m.id) };
        c.memories.push(big);
        smalls.forEach(m => { m.merged = big.id; });
        saveCfg(c);
        sc.shareMemory = sc.shareMemory !== false;
        if (sc.shareMemory) writeBackForScene(sc, [{ text: raw }]);
        tmLog('大总结完成');
    }

    async function maybeAutoSummary(sc) {
        const s = SET();
        if (!sc || generating) return;
        if (s.memMode === 'off' || !s.autoSummaryOn) return;
        const total = (sc.paras || []).length;
        const basis = s.sumBasis || 'count';
        const start = (sc.sumUntil || 0) + 1;
        const end = total;
        try {
            if (basis === 'count') {
                const every = parseInt(s.autoSummaryEvery) || 12;
                if (end - (sc.sumUntil || 0) < every) return;
                await summarizeRange(sc, start, end);
            } else if (basis === '12h') {
                if (sc.lastSumTs && Date.now() - sc.lastSumTs < 12 * 3600 * 1000) return;
                if (end < start) return;
                await summarizeRange(sc, start, end);
            } else if (basis === 'day') {
                const dayStart = parseInt(s.dayStart) || 5;
                const key = dayKeyOf(Date.now(), dayStart);
                if (sc.lastSumDay === key) return;
                const prevKey = sc.lastSumDay;
                sc.lastSumDay = key;
                if (!prevKey || end < start) return; // 第一天不总结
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
            const rows = list.map(x => {
                const mergedTag = x.kind === 'big' ? '<span class="tm-rec-tag big">大总结</span>' : (x.merged ? '<span class="tm-rec-tag">已合併</span>' : '');
                return `<div class="tm-rec-row${recSel.has(x.id) ? ' sel' : ''}${x.merged ? ' merged' : ''}" data-rid="${x.id}">
                    ${manage ? '<span class="tm-page-check"></span>' : ''}
                    <div class="tm-rec-text">${esc(x.text)}${x.keywords && x.keywords.length ? `<div class="tm-rec-kw">${x.keywords.map(k => '#' + esc(k)).join(' ')}</div>` : ''}</div>
                    <div class="tm-page-meta">${mergedTag} ${x.range ? '第 ' + x.range[0] + '-' + x.range[1] + ' 条 · ' : ''}${dateShort()}</div>
                    ${!manage ? `<div class="tm-rec-actions"><button data-edit="${x.id}">编辑</button><button data-del="${x.id}" class="danger">删除</button></div>` : ''}
                </div>`;
            }).join('');
            m.querySelector('.tm-rec-body').innerHTML = rows || '<div class="tm-session-empty">尚无总结记录</div>';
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
                        c.memories = c.memories.filter(x => x.id !== id);
                        saveCfg(c);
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
                c.memories = c.memories.filter(x => !recSel.has(x.id));
                saveCfg(c);
                recSel.forEach(id => { const i = list.findIndex(x => x.id === id); if (i >= 0) list.splice(i, 1); });
                recSel.clear(); render(); toast('已删除');
                return;
            }
            if (e.target.closest('#tm-rec-batch-merge')) {
                if (recSel.size < 2) { toast('至少需要 2 条总结才能合并'); return; }
                const selItems = list.filter(x => recSel.has(x.id));
                toast('合并中...');
                callAI(`把下面几条剧情小结合并成一条总结（第三人称，${sumWordSpec(selItems.length * 4)}），保留关键信息。直接输出。`, selItems.map(x => '- ' + x.text).join('\n')).then(raw => {
                    if (!raw) { toast('合併生成為空'); return; }
                    const c = cfg();
                    const big = { id: uid(), sceneId: sc.id, text: raw, ts: Date.now(), kind: 'big', sources: selItems.map(x => x.id) };
                    c.memories.push(big);
                    selItems.forEach(x => { const it = c.memories.find(y => y.id === x.id); if (it) it.merged = big.id; });
                    saveCfg(c);
                    recSel.clear();
                    const old = list.splice(0, list.length, ...sceneSummaries(sc));
                    render();
                    toast('已合并');
                    if (sc.shareMemory !== false) writeBackForScene(sc, [{ text: raw }]);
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
            ? `<img class="tm-pane-av" src="${esc(it.avatar)}" alt="">`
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

    function applyChars(ids) {
        const cs = (ids || []).map(getChar).filter(Boolean);
        const sc = curScene();
        closePicker();
        if (!cs.length) return;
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

    function switchChar(id) {
        const c = getChar(id);
        if (!c) return;
        closePicker();
        const scenes = (cfg().scenes || []).slice();
        const solo = scenes.filter(s => (s.charIds || []).length === 1 && s.charIds[0] === id && s.kind !== 'observe')
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        const any = scenes.filter(s => (s.charIds || []).includes(id))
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
                    <div class="tm-page-meta">${n} 条 · ${esc(key)}</div>
                </div>
                ${drawerState.manage ? '' : `<div class="tm-page-actions">
                    <button class="tm-session-action-btn" data-a="dl" title="下载">${D.download}</button>
                    <button class="tm-session-action-btn" data-a="ren" title="重命名">${D.pen}</button>
                    <button class="tm-session-action-btn tm-session-delete-btn" data-a="del" title="删除">${D.trash}</button>
                </div>`}
            </div>`;
        }).join('');
        list.querySelectorAll('.tm-page-card').forEach(el => {
            el.addEventListener('click', e => {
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
                        sc.finished = !sc.finished;
                        sc.updatedAt = Date.now();
                        saveCfg();
                        renderPageList();
                        toast(sc.finished ? '已完结，随时可以回来续写' : '已重新打开这段故事');
                    }
                    return;
                }
                const sid = el.dataset.sid;
                if (drawerState.manage) {
                    if (manageSel.has(sid)) manageSel.delete(sid); else manageSel.add(sid);
                    renderDrawer();
                    return;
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
    function sfPills(key, opts, cur) {
        return `<div class="tm-options-row">${opts.map(([v, l]) => pill(v, l, key, cur)).join('')}</div>`;
    }
    function sfSwitch(id, label, hint, checked) {
        return `<div class="tm-set-row"><div class="tm-set-label">${label}${hint ? `<div class="tm-set-hint">${hint}</div>` : ''}</div>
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
                sfRow('beauty', 'bg-pink', '画面美化', ICO.palette)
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
        applyHintVis();
        box.querySelectorAll('.tm-sf-row').forEach(r => { r.onclick = () => openSub(r.dataset.sub); });
        screenEl().style.setProperty('--tm-font-scale', ((s.fontSize || 17) / 14).toFixed(3));
    }
    // ---------- 故事设定预设：分组保存 / 分组套用（照原版 tm-preset） ----------
    const TM_PRESET_GROUPS = [
        { id: 'story', label: '剧情与开场', desc: '剧情大纲、AI 自动更新大纲、开场白开关与自定义开场白、故事时钟', fields: ['scenario', 'scnAuto', 'greetingOn', 'greetingText', 'timeAware', 'storyTime', 'storyPeriod'] },
        { id: 'writing', label: '文风与回应', desc: '叙事风格与视角、回应字数、重写版本、读者划线评', fields: ['style', 'stylePresets', 'narrator', 'words', 'wordsMin', 'wordsMax', 'rerollVariants', 'pcOn', 'pcDensity'] },
        { id: 'userOptions', label: 'user 回应选项', desc: '生成 user 回应选择、数量与方向', fields: ['genUserOn', 'genUser', 'genUserMode', 'genCount', 'sugDirs', 'dir', 'dirs'] },
        { id: 'visual', label: '画面美化', desc: '主题、专属字体、背景壁纸、自定义 CSS、CG 插图', fields: ['theme', 'tmFontId', 'tmWallpaperGlobal', 'tmWallpapers', 'tmWallpaperBlur', 'tmWallpaperVeil', 'cssCode', 'cssOn', 'cssPresets', 'cgOn', 'cgMode', 'cgMulti'] },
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
            listEl.innerHTML = '<div class="tm-sf-note" style="padding:0 0 6px">先在顶栏选一个角色，再编辑它的其他开场白。</div>';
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
                listEl.innerHTML = '<div class="tm-sf-note" style="padding:0 0 6px">还没有其他开场白，点右上「＋ 添加」写一条。</div>';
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
                            <span class="tm-alt-prev">${t.trim() ? esc(t.replace(/\s+/g, ' ')) : '输入自定义开场白...'}</span>
                            <span class="tm-alt-len">${t.length} 字</span>
                        </button>
                        <button type="button" class="tm-alt-del" data-d="${i}">删除</button>
                    </div>
                    <textarea class="tm-alt-ta" data-ta="${i}" style="display:${open ? 'block' : 'none'}" placeholder="输入自定义开场白..." maxlength="4000">${esc(t)}</textarea>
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
                    row.querySelector('.tm-alt-prev').textContent = ta.value.trim() ? ta.value.replace(/\s+/g, ' ') : '输入自定义开场白...';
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
                const gChar = gCharId ? getChar(gCharId) : null;
                const gCardN = gChar && Array.isArray(gChar.tmCardGreetings)
                    ? gChar.tmCardGreetings.filter(x => typeof x === 'string' && x.trim()).length : 0;
                html = subHead('剧情与开场') + `<div class="tm-sf-card">
                    <div class="tm-field-label">当前剧情大纲</div>
                    ${sfTextarea('tm-sf-scn', s.scenario || s.plotOutline, '描述目前的场景或强制环境……（例如：这是暴风雪山庄，你正在替我包扎）', 5)}
                    ${sfSwitch('tm-sf-scn-auto', 'AI 自动更新大纲', '关闭后 AI 不会修改大纲，避免破坏你定好的剧情', s.scnAuto !== false)}
                    <div class="tm-field-label">🎬 AI 邀请新角色加入</div>
                    ${sfPills('soloUpgradeMode', [['off', '关闭'], ['suggest', '建议（需确认）'], ['auto', '全自动']], s.soloUpgradeMode || 'off')}
                    <div class="tm-sf-note">AI 认为剧情需要另一个角色出场时，会邀请进场并自动升级为多人场景。候选池：本角色绑定的 NPC、跟本角色同组的主角色。</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">角色开场白</div>
                    ${sfSwitch('tm-sf-greet', '新分页自动出现开场白', '关闭后新分页不会自动出现预设开场白；下面可以写自定义开场白', s.greetingOn !== false)}
                    ${sfTextarea('tm-sf-greet-text', s.greetingText, '输入自定义开场白…（{char} 会替换成角色名，{user} 会替换成你）', 4)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-alt-head">
                        <span class="tm-field-label" style="padding:0">其他开场白</span>
                        <button type="button" class="tm-greet-add" id="tm-greet-add">＋ 添加</button>
                    </div>
                    <div class="tm-sf-note">新分页先出现上面的主开场白，可在正文下方左右切换到这些（只剩开场白一条时才能切）。${gCardN > 1 ? ` 已从酒馆角色卡读入 ${gCardN} 条开场白。` : ''}</div>
                    <div class="tm-alt-list" id="tm-alt-list"></div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">故事时钟</div>
                    ${sfSwitch('tm-sf-timeaware', '时间感知', '开启：AI 以真实当前时间叙事。关闭：用下方的故事时钟', s.timeAware !== false)}
                    ${s.timeAware === false ? `<div class="tm-field-label">故事时间</div>
                    <input class="tm-field-input" id="tm-sf-stime" placeholder="例：14:30 / 凌晨三点" value="${esc(s.storyTime || '')}">
                    <div class="tm-field-label">时段</div>
                    <input class="tm-field-input" id="tm-sf-speriod" placeholder="例：午后 / 深夜" value="${esc(s.storyPeriod || '')}">
                    <div class="tm-sf-note">时间感知关闭时 AI 会以下方时间叙事</div>` : `<div class="tm-sf-note">当前按现实时间叙事，AI 会知道今天是几号几点。</div>`}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">📱 小手机</div>
                    ${sfSwitch('tm-sf-phone', '小手机', (gSc && (gSc.charIds || []).length > 0)
                        ? ((gSc.charIds || []).length > 1
                            ? '在多人线下场景里放一部可拖动、可装扮的小手机，能直接回复线上私聊；正文里在场角色发来的短信会进到各自的线上聊天'
                            : '在线下场景里放一部可拖动、可装扮的小手机，能直接回复线上私聊；正文里角色发来的短信也会进到线上聊天')
                        : '在线下场景里放一部可拖动、可装扮的小手机，能直接回复线上私聊', !!phCfg().enabled)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">翻译（送出去）</div>
                    ${sfSwitch('tm-sf-trout', '翻译', (gSc && (gSc.charIds || []).length > 1)
                        ? '发送前把你的话译成目标语言再交给 AI（AI 看到的是外语），你的原文以「翻译」折叠区显示在你那段下方。只对这个场景生效'
                        : '发送前把你的话译成目标语言再交给 AI（AI 看到的是外语），你的原文以「翻译」折叠区显示在你那段下方。只对这个角色的线下生效', !!s.translateOut)}
                    ${s.translateOut ? `<div class="tm-set-row">
                        <div class="tm-set-label">目标语言</div>
                        <select class="tm-sf-sel" id="tm-trout-lang">${TM_LANGS.map(l => `<option value="${l[0]}"${(s.translateLang || 'en') === l[0] ? ' selected' : ''}>${l[1]} ${l[2]}</option>`).join('')}</select>
                    </div>
                    <div class="tm-sf-note">翻译会多走一次 API；翻不出来就按原文发，不会卡住。</div>` : ''}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">💬 读者划线评</div>
                    ${sfSwitch('tm-sf-pc', '读者划线评', '像看网文一样，段落底下会冒出一串陌生读者的划线评论，跟正文同一次生成，不额外花 API', s.pcOn !== false)}
                    <div class="tm-field-label">热闹程度</div>
                    ${sfPills('pcDensity', [['low', '保底（2 段 × 5 人）'], ['normal', '适中（2~3 段 × 5~7 人）'], ['high', '热闹（4~5 段 × 6~9 人）']], s.pcDensity || 'low')}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-scn').onchange = e => setS('scenario', e.target.value.trim());
                    body.querySelector('#tm-sf-scn-auto').onchange = e => setS('scnAuto', e.target.checked);
                    body.querySelector('#tm-sf-greet').onchange = e => setS('greetingOn', e.target.checked);
                    body.querySelector('#tm-sf-greet-text').onchange = e => setS('greetingText', e.target.value);
                    body.querySelector('#tm-sf-pc').onchange = e => setS('pcOn', e.target.checked);
                    body.querySelector('#tm-sf-timeaware').onchange = e => { setS('timeAware', e.target.checked); openSub('scene'); };
                    body.querySelector('#tm-sf-phone').onchange = e => {
                        phSave({ enabled: e.target.checked });
                        phMount();
                        toast(e.target.checked ? '小手机已放进来，按住边框能拖' : '小手机收起来了');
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
                const STYLE_OPTS = [['novel', '小说体'], ['script', '剧本'], ['immerse', '第一人称'], ['translate', '翻译腔']];
                const isCustomStyle = !STYLE_OPTS.some(([v]) => v === (s.style || 'novel'));
                const stylePresets = s.stylePresets || [];
                html = subHead('叙事风格') + `<div class="tm-sf-card">
                    <div class="tm-field-label">叙事人称</div>
                    ${sfPills('person', [['follow', '跟随文风'], ['first', '第一人称'], ['second', '第二人称'], ['third', '第三人称']], s.person || 'follow')}
                    <div class="tm-sf-note">以最高优先级约束叙述人称。</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">文风预设</div>
                    ${sfPills('style', STYLE_OPTS, isCustomStyle ? '' : (s.style || 'novel'))}
                    <div style="margin-top:8px;display:flex;gap:6px"><span class="tm-pill-custom-wrap" style="flex:1"><input class="tm-pill-custom-input" id="tm-style-custom" placeholder="自定义文风" value="${esc(isCustomStyle ? (s.style || '') : '')}"></span><button class="tm-pill-btn" id="tm-style-save">＋</button></div>
                    ${stylePresets.length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px">${stylePresets.map((sp, k) => `<button class="tm-pill-btn" data-sp="${k}">${esc(sp.name)}</button>`).join('')}</div>` : ''}
                    <div class="tm-sf-note">点一下切换，也能直接改下面的文字；「＋」把当前文字存成新预设。</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-field-label">时间模式</div>
                    ${sfPills('timeMode', [['follow', '跟随线上'], ['real', '真实'], ['off', '关闭']], s.timeMode || 'follow')}
                    <div class="tm-sf-note">角色如何感知「现在」的时间。跟随线上＝跟线上聊天的时间设定同步，在聊天设定里修改即可两边同步。</div>
                </div>
                <div class="tm-sf-card">
                    ${sfSwitch('tm-sf-reroll', '重 Roll 版本选择器', '重 Roll 时保留所有版本，可来回比较后确认', s.rerollVariants !== false)}
                    <div class="tm-field-label">上下文深度</div>
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">回顾 ${s.ctxDepth || 20} 条</span><input type="range" min="4" max="40" step="2" value="${s.ctxDepth || 20}" id="tm-ctx-slider"></div>
                    ${sfSwitch('tm-sf-mustread', '上下文深度必读（无视已总结）', '开启后，上下文深度范围内的历史即使已被总结也照原文一起发送（更连贯但更耗 token）；关闭则已总结的段落只靠摘要', !!s.ctxMustRead)}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-ctx-slider').onchange = e => setS('ctxDepth', parseInt(e.target.value));
                    body.querySelector('#tm-sf-mustread').onchange = e => setS('ctxMustRead', e.target.checked);
                    body.querySelector('#tm-sf-reroll').onchange = e => setS('rerollVariants', e.target.checked);
                    body.querySelector('#tm-style-custom').onchange = e => { const v = e.target.value.trim(); if (v) setS('style', v); };
                    body.querySelector('#tm-style-save').onclick = () => {
                        const v = body.querySelector('#tm-style-custom').value.trim();
                        if (!v) { toast('先填自定义文风'); return; }
                        const name = prompt('文风预设名称：', '我的文风 ' + ((SET().stylePresets || []).length + 1));
                        if (!name) return;
                        const ps = SET().stylePresets || [];
                        ps.push({ name, style: v });
                        setS('stylePresets', ps);
                        openSub('style'); toast('已保存预设「' + name + '」');
                    };
                    body.querySelectorAll('[data-sp]').forEach(b => {
                        b.onclick = () => { const sp = (SET().stylePresets || [])[+b.dataset.sp]; if (!sp) return; setS('style', sp.style); openSub('style'); };
                    });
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
                html = subHead('专属提示词预设') + `<div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">全局预设（每次生成都会附加给 AI）</div>
                    ${sfTextarea('tm-sf-prompt', s.customPrompt, '例如：角色说话时带一点口癖；多用天气描写烘托情绪……', 6)}
                </div>
                <div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">角色专属预设（不设则跟随全局）</div>
                    <div class="tm-options-row" id="tm-prompt-chars">${cs.map(c => `<button class="tm-pill-btn${c.id === curId ? ' active' : ''}" data-pc="${esc(c.id)}">${esc(charName(c))}</button>`).join('') || '<span class="tm-sf-note">还没有角色</span>'}</div>
                    ${cc ? `<div class="tm-field-label" style="margin-top:12px">专属提示词预设</div>
                    <select class="tm-field-input" id="tm-cprompt-mode">
                        <option value="global"${cc.tmPrompt ? '' : ' selected'}>跟随全局</option>
                        <option value="custom"${cc.tmPrompt ? ' selected' : ''}>自定义</option>
                    </select>
                    <div id="tm-cprompt-wrap" style="display:${cc.tmPrompt ? 'block' : 'none'};margin-top:10px">
                        ${sfTextarea('tm-sf-cprompt', cc.tmPrompt, '只对这个角色生效，留空则用上面的全局预设……', 5)}
                    </div>
                    <div class="tm-sf-note">角色专属哪套【预设】App 的线下单人预设（不设则跟随全局启用的那套）</div>` : ''}
                </div>`;
                bind.push(() => {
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
                    <div class="tm-field-label">每回正文的字数范围</div>
                    <div class="tm-word-row">
                        <span>最少字数：</span><input class="tm-field-input" id="tm-word-min" type="number" min="20" max="2000" value="${wMin}">
                        <span>最多字数：</span><input class="tm-field-input" id="tm-word-max" type="number" min="20" max="4000" value="${wMax}">
                    </div>
                    <div class="tm-sf-note">AI 会照这个范围写正文，太短会接着写，太长会收住。</div>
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
                    <input class="tm-field-input" id="tm-api-url" placeholder="API URL（如 https://api.openai.com/v1）" value="${esc(ta.url || '')}">
                    <div class="tm-field-label">Key</div>
                    <input class="tm-field-input" id="tm-api-key" type="password" placeholder="sk-..." value="${esc(ta.key || '')}">
                    <div class="tm-field-label">Model</div>
                    <div style="display:flex;gap:6px"><input class="tm-field-input" id="tm-api-model" style="flex:1" placeholder="Model（如 gpt-4o-mini）" value="${esc(ta.model || '')}"><button class="tm-pill-btn" id="tm-api-fetch">选择模型</button></div>
                    <div class="tm-field-label" style="margin-top:10px">此時此刻 專屬溫度</div>
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">温度 ${s.temperature !== undefined ? s.temperature : '默认 0.85'}</span><input type="range" min="0" max="2" step="0.05" value="${s.temperature !== undefined ? s.temperature : 0.85}" id="tm-temp-slider"></div>
                    <div class="tm-sf-note">覆盖线下剧情生成的温度（不影响线上聊天），建议 0.7~0.9。</div>
                    <div class="tm-field-label" style="margin-top:10px">流式模式</div>
                    ${sfPills('streamMode', [['follow', '跟随全局'], ['auto', '自动（推荐）'], ['on', '强制流式'], ['off', '强制非流式']], s.streamMode || 'follow')}
                    <div class="tm-sf-note">只影响线下生成。强制流式会让正文一点点冒出来，网络不稳时可以改非流式。</div>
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
                    traditional: '',
                    summary: '先总结、再向量：照下面的总结频率定期总结，只把总结卡嵌入向量做语义召回；聊天原文不切块入库。',
                    vector: '向量记忆：原文切块入库，聊到相关话题时把当时的原话带回来。'
                };
                html = subHead('记忆方式') + `<div class="tm-sf-card">
                    <div class="tm-options-row" style="padding:14px 16px 4px">
                        ${pill('traditional', '传统总结', 'memMode', mm)}
                        ${pill('summary', '总结向量', 'memMode', mm)}
                        ${pill('vector', '向量记忆', 'memMode', mm)}
                    </div>
                    <div class="tm-sf-note">${MEM_HINT[mm] || ''}${mm === 'traditional' ? '' : (MEM_HINT[mm] ? '<br>' : '') + '需先在「设置 · API」配好 Embedding API 才生效'}</div>
                </div>`;
                bind.push(() => {
                    body.querySelectorAll('.tm-pill-btn[data-set="memMode"]').forEach(b => {
                        b.onclick = () => {
                            const v = b.dataset.v;
                            setS('memMode', v);
                            if (v !== 'traditional') toast('需先在「设置 · API」配好 Embedding API 才生效');
                            openSub('mem');
                        };
                    });
                });
                break;
            }
                        case 'summary': {
                const basis = s.sumBasis || 'count';
                const bigBasis = s.bigBasis || 'count';
                html = subHead('对话总结') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-sum', '自动总结', null, !!s.autoSummaryOn)}
                    <div class="tm-field-label">总结依据</div>
                    ${sfPills('sumBasis', [['count', '按条数'], ['day', '按天'], ['12h', '每12小时']], basis)}
                    <div class="tm-sf-note">按天＝一天过完总结一条；每12小时＝聊得多时更早总结</div>
                    ${basis === 'count' ? `<div class="tm-field-label">每几轮自动总结</div>
                    <div class="tm-word-row"><input class="tm-field-input" id="tm-sum-every" type="number" min="2" max="100" value="${s.autoSummaryEvery || 12}"><span>轮</span></div>` : ''}
                    ${sfSwitch('tm-sf-split', '按事件拆分记忆', '开启后 AI 先判断这段剧情有几件独立的事，再分别存成 1~5 条记忆', !!s.eventSplit)}
                    ${sfSwitch('tm-sf-big', '自动二次总结', '小总结攒够指定数量、或每过完一天，就自动合成大总结', !!s.bigAuto)}
                    ${s.bigAuto ? `<div class="tm-field-label">合并依据</div>
                    ${sfPills('bigBasis', [['count', '按条数'], ['day', '按天'], ['12h', '每12小时']], bigBasis)}
                    <div class="tm-sf-note">按天＝一天过完合成一条；每12小时＝聊得多时更早合成</div>
                    ${bigBasis === 'count' ? `<div class="tm-field-label">每几条小总结合成一次</div>
                    ${sfPills('bigEvery', [['3', '3 条'], ['5', '5 条'], ['8', '8 条']], s.bigEvery || 5)}` : `<div class="tm-field-label">一天从几点算起</div>
                    ${sfPills('dayStart', [['0', '0 点'], ['4', '4 点'], ['5', '5 点'], ['6', '6 点']], s.dayStart || 5)}
                    <div class="tm-sf-note">设 5 点＝凌晨的剧情仍算前一天，不会被切成两条</div>`}` : ''}
                    <div class="tm-field-label">上次总结到第几条</div>
                    <div class="tm-word-row">
                        <input class="tm-field-input" id="tm-sum-cursor" type="number" min="0" value="${curScene() ? (curScene().sumUntil || 0) : 0}">
                        <span>/ ${curScene() ? (curScene().paras || []).length : 0}</span>
                        <button class="tm-pill-btn" id="tm-sum-cursor-save">保存</button>
                    </div>
                    <div class="tm-sf-note">出现重复总结或从头重总结时，改成正确条数；填 0 从第 1 条重来。</div>
                    <div class="tm-field-label">总结字数</div>
                    <div class="tm-word-row">
                        <input class="tm-field-input" id="tm-sum-words" style="flex:1;min-width:0;text-align:left;padding-left:14px" placeholder="例如 100-150，留空按条数自动" value="${esc(s.sumWords || '')}">
                        <button class="tm-pill-btn" id="tm-sum-words-auto">自动</button>
                    </div>
                    <div class="tm-sf-note">条数越多给的字数越多；填「100-150」这种区间也行，留空＝按这次总结的条数自动决定。</div>
                    <div class="tm-field-label">自定义总结要求</div>
                    ${sfTextarea('tm-sf-sumprompt', s.sumPromptText, '例如：使用第一人称叙述，重点记录情感变化，以小说风格描写……', 4)}
                    <div class="tm-options-row">
                        <button class="tm-pill-btn" id="tm-sum-preset-pick">选用预设</button>
                        <button class="tm-pill-btn" id="tm-sum-preset-save">存为预设</button>
                        <button class="tm-pill-btn" id="tm-sum-preset-global">设为全局预设</button>
                    </div>
                    <div class="tm-sf-note">不影响关键词、日期等格式规则；留空则用默认。</div>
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
                    <div class="tm-sf-note">只换线下这一页的字体，小手机和其他地方不受影响；字体来自美化 App 字体库</div>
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
                        <div class="tm-ap-wp-preview" id="tm-wp-preview" style="${wpPrev ? `background-image:url(&quot;${esc(wpPrev)}&quot;)` : ''}">${wpPrev ? '' : '跟随角色头像'}</div>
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
                                ${TM_THEMES.map(([id, l]) => `<option value="theme:${id}"${sel === 'theme:' + id ? ' selected' : ''}>${l}</option>`).join('')}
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
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">字号 ${s.fontSize || 17}px</span><input type="range" min="14" max="24" value="${s.fontSize || 17}" id="tm-font-slider" ${s.fontLock ? 'disabled' : ''}><button class="tm-pill-btn" id="tm-font-lock">${s.fontLock ? '解锁字级' : '锁定字级'}</button></div>
                    ${s.fontLock ? '<div style="font-size:11px;color:#999">已锁定字级</div>' : ''}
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
                        if (!confirm('恢复默认预设？会清掉当前自定义 CSS，回到「经典」主题。')) return;
                        setS('cssCode', ''); setS('cssOn', false); setS('theme', 'classic');
                        applyCustomCss(); applyTheme(); applyAppearance();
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
                    if (mgBtn) mgBtn.onclick = () => tmPresetSheet('manage', () => openSub('appearance'));
                    if (svBtn) svBtn.onclick = () => {
                        const code = (ta.value || '').trim();
                        if (!code) { toast('先写点 CSS'); return; }
                        if (code.length > 100 * 1024) { toast('文件过大（上限 100KB）'); return; }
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
                        setS('fontSize', parseInt(e.target.value));
                        screenEl().style.setProperty('--tm-font-scale', (parseInt(e.target.value) / 14).toFixed(3));
                        e.target.previousElementSibling.textContent = '字号 ' + e.target.value + 'px';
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
                        if (!confirm('确定要重置自定义 CSS 吗？重置后页面将恢复默认样式。')) return;
                        setS('cssCode', ''); setS('cssOn', false); applyCustomCss();
                        openSub('css'); toast('CSS 已重置');
                    };
                    body.querySelector('#tm-css-save').onclick = () => {
                        const code = (ta.value || '').trim();
                        if (!code) { toast('先写点 CSS'); return; }
                        if (code.length > 100 * 1024) { toast('文件过大（上限 100KB）'); return; }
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

    function close() {
        if (curSceneId) { cfg().lastSceneId = curSceneId; saveCfg(); }
        if (typeof switchScreen === 'function') switchScreen('home-screen');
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
        TM_THEMES.forEach(([id, label]) => {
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
        open, close, mount, openInviteModal, acceptInviteCard, markInviteReply, openFavSearch, closeFavSearch,
        swipeGreeting, skipGreeting, restoreGreeting, altGreetingsOf, setAltGreetings,
        applyAppearance, pickWallpaperImage,
        docxToText, readCssFileAny, buildCssPreviewDoc,
        debugJudgeBlock: sid => judgeOfflineBlock(cfg().scenes.find(s => s.id === (sid || curSceneId))),
        debugLoadState: st => { loadState = st; renderStory(); }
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
