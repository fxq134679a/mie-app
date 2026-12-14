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
    let pendingPhotos = [];       // 给TA看图：待发送照片 dataURL
    let drawerState = { view: 'list', search: '', date: '', manage: false, showSearch: false };
    let manageSel = new Set();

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

    function sceneKind(sc) { return sc.kind || (sc.mode === 'story' ? 'story' : (sc.mode === 'observe' ? 'observe' : 'normal')); }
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
        return body;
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
        for (let round = 0; round < 3; round++) {
            const res = await fetch(endpoint, {
                method: 'POST', headers,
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
        const kind = sceneKind(sc);
        const c0 = chars[0], userName = meInfo(sc).name;
        const charN = c0 ? charName(c0) : '角色';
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
        p += `本轮正文约 ${words} 字左右，直接输出正文，不要任何解释、标题或选项。\n`;
        if (s.plotOutline) p += `剧情大纲（长期走向，分多次慢慢推进，不要一次写完）：${s.plotOutline}\n`;
        if (s.customPrompt) p += `专属提示词：${s.customPrompt}\n`;
        if (s.coStyle) p += `思维链风格：${s.coStyle}\n`;
        // —— user 回应（原版：与正文一起 / 单独 / 建议 + 方向） ——
        const DIRS = DIR_PRESETS();
        const dir = DIRS.find(d => d.id === (s.dir || 'free'));
        if (s.genUser === 'together') {
            p += `正文结束后，另起一行以「[user回应] …」给出${userName}的回应（一两句以内），此回应必须${dir ? dir.desc : '符合当前情境'}。\n`;
        } else if (s.genUser === 'hint') {
            p += `正文结束后，另起一行以「[user建议] …」给${userName}一句行动建议。\n`;
        }
        if (s.memMode === 'off') p += '无需刻意维持长期记忆。\n';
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
        if (s.onlineContent !== false) p += '若本回中出现手机、聊天、消息等元素，可在叙述中自然提及。\n';
        // —— 世界书真注入（与线上聊天同一引擎） ——
        if (s.worldbookOn !== false && typeof wbRunForChat === 'function') {
            chars.slice(0, 3).forEach(c => {
                try {
                    const wb = wbRunForChat(c, 'private', [], 0, { static: true });
                    const txt = (typeof wbBlocksText === 'function') ? wbBlocksText(wb) : [wb && wb.jailbreak, wb && wb.high, wb && wb.medium, wb && wb.low].filter(Boolean).join('\n\n');
                    if (txt) p += `\n【${charName(c)} 的世界书设定】\n${txt.slice(0, 4000)}\n`;
                } catch (e) { tmLog('世界书加载失败: ' + e.message, 'warn'); }
            });
        }
        // —— 剧情总结注入（更早剧情靠总结保持连贯） ——
        const sums = sceneSummaries(sc);
        if (sums.length) {
            p += `\n【剧情总结（这些总结之前的剧情不再重发，凭此保持连贯）】\n${sums.slice(-10).map(x => x.text).join('\n---\n').slice(0, 6000)}\n`;
        }
        if (kind === 'observe') p += `这是旁观分页：${userName}只是旁观者，不亲自参与剧情。以旁观视角描写角色们之间的互动，${userName}的输入视为旁白或指示。BAN: 「我」作为叙述者的自称；在叙述中把${userName}称为「你」（对白内的引号除外）。`;
        if (kind === 'story') p += `这是剧情分页：请大胆按剧情推进故事，不必等${userName}逐条指示，${userName}的输入是偶尔的介入。\n`;
        const desc = chars.map(c => `【${charName(c)}】${c.persona || c.desc || ''}`.slice(0, 260)).join('\n');
        if (desc) p += '\n登场人物设定：\n' + desc;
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
        const depth = parseInt(s.ctxDepth) || 12;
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
        pages: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5A2.5 2.5 0 0 1 20 21.5z"/></svg>',
        gear: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.82-.33 1.7 1.7 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .33-1.82 1.7 1.7 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.82.33H9a1.7 1.7 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.33 1.82V9a1.7 1.7 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>',
        close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        pen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 3l4 4L8 20l-5 1 1-5z"/></svg>',
        trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
        regen: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/></svg>',
        send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M2 21l21-9L2 3v7l15 2-15 2z"/></svg>',
        book: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 4h6a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H2zM22 4h-6a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H22z"/></svg>',
        sliders: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2"/><circle cx="10" cy="16" r="2"/></svg>',
        play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 5l12 7-12 7z"/></svg>',
        stop: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 5h10v14H7z"/></svg>',
        plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
        image: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>',
        phone: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
        hand: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 7-6 7s-5-2-6-5l-1.5-4.5A1.4 1.4 0 0 1 6 8.6c.8 0 1.4.5 1.7 1.3L8 12"/></svg>',
        mute: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 5L7 9H3v6h4l4 4zM16 9l5 5M21 9l-5 5"/></svg>',
        clock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
        camera: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l1.5-2.5h5L16 7"/></svg>',
        download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>'
    };

    function avatarHtml(c, cls) {
        const av = c && (c.avatar || c.avatarUrl);
        if (av) return `<img class="${cls}" src="${esc(av)}" alt="">`;
        return `<div class="${cls} tm-header-avatar-fallback">${D.person}</div>`;
    }

    function screenEl() { return document.getElementById('tmoment-screen'); }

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
        <div class="tm-jump-nav" id="tm-jump-nav" style="display:none">
            <button class="tm-jump-btn" data-j="top" title="到顶">⤒</button>
            <button class="tm-jump-btn" data-j="prev" title="上一条">↑</button>
            <button class="tm-jump-btn" data-j="next" title="下一条">↓</button>
            <button class="tm-jump-btn" data-j="bottom" title="到底">⤓</button>
        </div>
        <div class="tm-compose">
            <div class="tm-dir-row" id="tm-dir-row" style="display:none"></div>
            <div class="tm-compose-toolbar">
                <button class="tm-round-btn" id="tm-regen-btn" title="重写本回">${D.regen}</button>
                <button class="tm-round-btn" id="tm-play-btn" title="朗读本回">${D.play}</button>
                <button class="tm-round-btn" id="tm-plus-btn" title="更多">${D.plus}</button>
            </div>
            <div class="tm-compose-menu-panel" id="tm-panel" style="display:none">
                <button class="tm-compose-menu-item" data-act="photo"><span class="tm-compose-menu-icon">${D.image}</span><span class="tm-compose-menu-label">给TA看图</span></button>
                <button class="tm-compose-menu-item" data-act="peekphone"><span class="tm-compose-menu-icon">${D.phone}</span><span class="tm-compose-menu-label">看看你手机</span></button>
                <button class="tm-compose-menu-item" data-act="handphone"><span class="tm-compose-menu-icon">${D.hand}</span><span class="tm-compose-menu-label">把手机递给TA</span></button>
                <button class="tm-compose-menu-item" data-act="noise"><span class="tm-compose-menu-icon">${D.mute}</span><span class="tm-compose-menu-label">白噪音</span></button>
                <button class="tm-compose-menu-item" data-act="jumptime"><span class="tm-compose-menu-icon">${D.clock}</span><span class="tm-compose-menu-label">跳转时间</span></button>
                <button class="tm-compose-menu-item" data-act="takenow"><span class="tm-compose-menu-icon">${D.camera}</span><span class="tm-compose-menu-label">照下此时此刻</span></button>
            </div>
            <div class="tm-photo-tray" id="tm-photo-tray" style="display:none"></div>
            <input type="file" id="tm-photo-file" accept="image/*" multiple style="display:none">
            <div class="tm-compose-row">
                <textarea class="tm-input" id="tm-input" rows="1"></textarea>
                <button class="tm-send-btn" id="tm-send-btn">${D.send}</button>
            </div>
        </div>
        <div class="tm-session-browser-overlay" id="tm-drawer" style="display:none">
            <div class="tm-session-browser" id="tm-drawer-body"></div>
        </div>
        <div class="tm-settings-fullscreen" id="tm-settings-fs" style="display:none"></div>
        <div class="tm-picker" id="tm-picker" style="display:none">
            <div class="tm-picker-card">
                <div class="tm-picker-head">
                    <span class="tm-picker-title" id="tm-picker-title">选择角色</span>
                    <button class="tm-picker-x" id="tm-picker-x" aria-label="关闭">${D.close}</button>
                </div>
                <div class="tm-picker-list" id="tm-picker-list"></div>
            </div>
        </div>
        `;
        bindShell();
    }

    function bindShell() {
        const $ = id => document.getElementById(id);
        $('tm-back-btn').addEventListener('click', close);
        $('tm-cog-btn').addEventListener('click', openSettings);
        $('tm-book-btn').addEventListener('click', openDrawer);
        $('tm-char-drop').addEventListener('click', openCharPicker);
        $('tm-user-drop').addEventListener('click', openUserPicker);
        $('tm-drawer').addEventListener('click', e => { if (e.target.id === 'tm-drawer') closeDrawer(); });
        const pk = $('tm-picker');
        if (pk) pk.addEventListener('click', e => { if (e.target.id === 'tm-picker') closePicker(); });
        const pkx = $('tm-picker-x');
        if (pkx) pkx.addEventListener('click', closePicker);
        $('tm-jump-nav').addEventListener('click', e => {
            const b = e.target.closest('.tm-jump-btn'); if (!b) return;
            jumpNav(b.dataset.j);
        });
        $('tm-dir-row').addEventListener('click', e => {
            const b = e.target.closest('.tm-dir-chip'); if (!b) return;
            if (b.dataset.dir === '__add') { openDirAddModal(); return; }
            setS('dir', b.dataset.dir);
            renderDirRow();
        });
        $('tm-regen-btn').addEventListener('click', () => regenerateLast());
        $('tm-play-btn').addEventListener('click', togglePlay);
        $('tm-plus-btn').addEventListener('click', () => {
            const p = $('tm-panel');
            const show = p.style.display === 'none';
            p.style.display = show ? 'grid' : 'none';
            $('tm-plus-btn').classList.toggle('active', show);
        });
        $('tm-panel').addEventListener('click', e => {
            const item = e.target.closest('[data-act]');
            if (!item) return;
            panelAct(item.dataset.act);
        });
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
        send.addEventListener('click', () => generateNext());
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
        setPlayIcon(true);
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
                    const blob = await mv.synthBytes(jb.text, jb.charId, jb.opt || undefined);
                    if (!speaking) return;
                    await new Promise(res => {
                        const url = URL.createObjectURL(blob);
                        let done = false;
                        const fin = () => { if (done) return; done = true; URL.revokeObjectURL(url); tmAudio = null; res(); };
                        tmAudio = new Audio(url);
                        tmAudio.onended = fin; tmAudio.onerror = fin; tmAudio.onpause = fin;
                        tmAudio.play().catch(fin);
                    });
                }
                speaking = false;
                setPlayIcon(false);
                return;
            } catch (e) {
                tmLog('MiniMax TTS 失败，回退系统朗读: ' + e.message, 'warn');
            }
        }
        if (!('speechSynthesis' in window)) { speaking = false; setPlayIcon(false); return; }
        const u = new SpeechSynthesisUtterance(text.slice(0, 3000));
        u.lang = 'zh-CN';
        u.onend = () => { speaking = false; setPlayIcon(false); };
        u.onerror = () => { speaking = false; setPlayIcon(false); };
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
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
    function setPlayIcon(playing) {
        const b = document.getElementById('tm-play-btn');
        if (b) b.innerHTML = playing ? D.stop : D.play;
    }

    function panelAct(act) {
        const sc = curScene();
        if (!sc) { toast('先新建一个分页吧'); openDrawer(); return; }
        if (act === 'noise') { toggleNoise(document.querySelector('[data-act="noise"]')); return; }
        if (act === 'photo') { document.getElementById('tm-photo-file').click(); return; }
        if (act === 'jumptime') { openJumpModal(); return; }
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

    function closePanel() {
        const p = document.getElementById('tm-panel');
        if (p) p.style.display = 'none';
        const b = document.getElementById('tm-plus-btn');
        if (b) b.classList.remove('active');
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
        const mk = s => markHls(s, hls);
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
        if (nameEl) nameEl.textContent = first ? charName(first) : '选择角色';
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
        else if (input) input.placeholder = '写下你想发生的事…';
    }

    function paraHtml(p) {
        if (p.role === 'user') {
            const chip = p.photo ? `<div class="tm-photo-chip">📷 已给TA看了 ${p.photo} 张照片${p.photoDesc ? '' : '（识图失败）'}</div>` : '';
            return `<div class="tm-para tm-para-user" data-pid="${p.id}">
                ${chip}<div class="tm-body tm-body-user"><p>${esc(p.text)}</p></div>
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
        return `<div class="tm-para tm-para-char" data-pid="${p.id}">
            <div class="tc-header">
                <div class="tc-header-main">
                    <div class="tc-avatar-area">
                        <div class="tc-avatar-frame tm-char-avatar-frame">${avatarHtml(c, 'tc-avatar-img tm-char-avatar-img')}</div>
                        <span class="tc-avatar-badge tm-char-avatar-badge">${esc(name)}</span>
                    </div>
                    <div class="tc-meta-area">
                        <div class="tc-meta-title tm-char-meta-title">${esc(name)}</div>
                        ${sub ? `<div class="tc-meta-subtitle tm-char-subname">${esc(sub)}</div>` : ''}
                        ${p.fav ? '<div class="tc-meta-stats"><span class="tc-stat">★ 已收藏</span></div>' : ''}
                    </div>
                </div>
                ${verNav}
                <div class="tc-divider">· ✦ ·</div>
            </div>
            <div class="tm-body tm-body-char">${bodyHtml(p.text, p)}</div>
            ${p.think ? `<details class="tm-think"><summary>思维链</summary><div class="tm-think-body">${esc(p.think)}</div></details>` : ''}
        </div>`;
    }

    function renderStory() {
        const box = document.getElementById('tm-story');
        if (!box) return;
        ensureActive();
        const sc = curScene();
        const s = SET();
        const pm = !!s.pageMode;
        updateJumpNavVis();
        renderDirRow();
        const loadingHtml = generating ? `<div class="tm-loading-container"><div class="tm-loading-apple-dots"><span class="tm-apple-dot"></span><span class="tm-apple-dot"></span><span class="tm-apple-dot"></span></div><span class="tm-loading-text">正在书写…</span></div>` : '';
        if (!sc || !(sc.paras || []).length) {
            box.innerHTML = sc
                ? `<div class="tm-panel-empty">分页已准备好\n发送一句话开始故事</div>` + loadingHtml
                : `<div class="tm-panel-empty">还没有分页\n点下面新建一个开始</div>
                   <div class="tm-empty-new-wrap"><button class="tm-empty-new" id="tm-empty-new">＋ 新建分页</button></div>` + loadingHtml;
        } else {
            let list = sc.paras;
            if (pm) {
                if (pageIdx >= list.length) pageIdx = Math.max(0, list.length - 1);
                list = [list[pageIdx]];
            }
            box.innerHTML = ticketHtml(sc) +
                `<div class="tm-char-divider"><span class="tm-char-divider-text">${pm ? '❄ 第 ' + (pageIdx + 1) + ' 页' : '雪の特急列車 ❄ 乘车记录'}</span></div>` +
                list.map(paraHtml).join('') +
                (pm ? `<div class="tm-page-bar" id="tm-page-bar"></div>` : '') + loadingHtml;
        }
        box.querySelectorAll('.tm-para').forEach(el => {
            el.addEventListener('click', e => {
                if (e.target.closest('.tm-ver-btn')) return;
                if (e.target.closest('.tm-pc-chip, .tm-pc-like')) return;
                e.stopPropagation();
                openParaMenu(el.dataset.pid, e.clientX, e.clientY);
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
        renderTop();
        if (pm) { renderPageBar(); bindPageSwipe(); }
        else scrollBottom(false);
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
        m.style.left = Math.max(10, x - 100) + 'px';
        m.style.top = (y + 10) + 'px';
        m.innerHTML = `<button class="tm-ctx-fav" data-a="fav">收藏</button>
            <button data-a="hl">划线收藏</button>
            <button data-a="cal">收藏到日历影集</button>
            <button data-a="tts">朗读</button>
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
        if (j === 'top') box.scrollTo({ top: 0, behavior: 'smooth' });
        else if (j === 'bottom') box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
        else {
            const top = box.scrollTop;
            if (j === 'prev') {
                const prev = paras.filter(el => el.offsetTop < top - 10).pop();
                if (prev) box.scrollTo({ top: prev.offsetTop - 8, behavior: 'smooth' });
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
    const TM_THEMES = [['classic', '经典'], ['magazine-dark', '旧报纸风'], ['apple-green', '青苹果之丘'], ['winter-snow', '雪国列车']];
    function applyTheme() {
        const r = screenEl(); if (!r) return;
        TM_THEMES.forEach(([id]) => r.classList.remove('theme-' + id));
        r.classList.add('theme-' + (SET().theme || 'classic'));
        r.classList.toggle('tm-no-anim', !!SET().noAnim);
        applyCustomCss();
        updateJumpNavVis();
    }
    function applyCustomCss() {
        let st = document.getElementById('tm-custom-css');
        if (!st) { st = document.createElement('style'); st.id = 'tm-custom-css'; document.head.appendChild(st); }
        let code = (SET().cssOn !== false) ? (SET().cssCode || '') : '';
        code = code.replace(/<\/style/gi, '');
        st.textContent = code;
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
        if (!file) return;
        if (file.size > 100 * 1024) { if (typeof toast === 'function') toast('文件过大（上限 100KB）'); return; }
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
    function updateJumpNavVis() {
        const nav = document.getElementById('tm-jump-nav');
        if (!nav) return;
        const on = !!SET().jumpNav;
        nav.style.display = on ? 'flex' : 'none';
        const pm = !!SET().pageMode;
        const labels = pm ? ['⇤ 首页', '← 上一页', '下一页 →', '末页 ⇥'] : ['⤒', '↑', '↓', '⤓'];
        nav.querySelectorAll('.tm-jump-btn').forEach((b, k) => { b.textContent = labels[k]; b.title = pm ? ['首页', '上一页', '下一页', '末页'][k] : ['到顶', '上一条', '下一条', '到底'][k]; });
    }

    // ---------- 方向选择条 ----------
    function renderDirRow() {
        const row = document.getElementById('tm-dir-row');
        if (!row) return;
        const gu = SET().genUser || 'off';
        if (gu === 'off') { row.style.display = 'none'; return; }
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
    async function generateNext() {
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
        if (!userInput && !hasPhotos) return;
        if (userInput && input) input.value = '';
        const inputEl = document.getElementById('tm-input');
        if (inputEl) { inputEl.style.height = 'auto'; document.getElementById('tm-send-btn').classList.remove('ready'); }

        if (userInput || hasPhotos) {
            sc.paras = sc.paras || [];
            sc.paras.push({ id: uid(), role: 'user', text: userInput || '（你把照片递到TA面前）', photo: hasPhotos ? pendingPhotos.length : undefined, ts: Date.now() });
        }
        generating = true;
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
            const raw = await callAI(sysPrompt(sc), buildUserMsg(sc));
            const pcRes = parseParaComments(raw);
            const split = splitUserResponse(pcRes.body);
            const c = cfg();
            sc.paras.push({ id: uid(), role: 'ai', charId: charsOf(sc)[0] ? charsOf(sc)[0].id : '', text: split.body, pc: pcRes.pc || undefined, think: (SET().showThinking && lastThink) ? lastThink : undefined, ts: Date.now() });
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
            // 自动播放 TTS
            if (SET().ttsOn !== false && SET().ttsAuto) {
                const lastAi2 = [...sc.paras].reverse().find(p => p.role === 'ai');
                if (lastAi2) { try { playTts(ttsText(lastAi2.text, SET().ttsMode || 'smart'), lastAi2.charId || (charsOf(sc)[0] || {}).id); } catch (e) { } }
            }
            if (SET().pageMode) pageIdx = Math.max(0, (sc.paras || []).length - 1);
            await maybeAutoSummary(sc);
        } catch (err) {
            tmLog('生成失败: ' + err.message, 'error');
            toast('生成失败：' + err.message);
        }
        pendingPhotos = [];
        renderPhotoTray();
        generating = false;
        renderStory();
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

    async function summarizeRange(sc, start, end) {
        const s = SET();
        const paras = (sc.paras || []).slice(start - 1, end);
        if (!paras.length) { toast('尚无内容可总结'); return 0; }
        const userName = meInfo(sc).name;
        let sys;
        if (s.eventSplit) {
            sys = `你是剧情总结引擎。把下面的线下剧情总结为记忆。先判断这段剧情包含几件独立的事（1~5 件），分别总结。输出 JSON 数组：[{"text":"第一件事的总结（第三人称，150字内）","keywords":["关键词1","关键词2"]}]。只输出 JSON，不要其他内容。`;
        } else {
            sys = '你是剧情总结助手，把下面的剧情压缩成 150 字以内的第三人称小结。最后一行输出 [关键词: 词1, 词2]。直接输出，不要解释。';
        }
        sys += `\n输出结束后，最后一行严格按此格式给出剧情成就与恋爱路程（没有就空数组）：\n<<<TM_CALENDAR>>>{"ach":["成就标题"],"love":["恋爱路程事件"]}\nach=这段剧情里值得纪念的剧情成就（如"第一次一起看雪""解开身世之谜"），love=两人关系的关键进展节点（如"第一次告白""确定同居"）。每类最多 3 条，每条 20 字以内。`;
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
        const raw = await callAI('把下面多条剧情小结合并成一条大总结（第三人称，300字以内），保留关键转折、时间线与情感变化。直接输出。', smalls.map(m => '- ' + m.text).join('\n'));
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
                const every = parseInt(s.autoSummaryEvery) || 10;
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
            m.querySelector('#tm-rec-title').textContent = `总结记录 · ${list.length} 条`;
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
                callAI('把下面几条剧情小结合并成一条总结（第三人称，300字以内），保留关键信息。直接输出。', selItems.map(x => '- ' + x.text).join('\n')).then(raw => {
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
        m.className = 'tm-modal';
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
        observe: { label: '旁观分页', chip: '🌙' },
        story: { label: '剧情分页', chip: '🌿' }
    };

    // ---------- 顶栏：角色 / 身份 选择 ----------
    let pickerOnPick = null, pickerItems = [];
    function closePicker() {
        const p = document.getElementById('tm-picker');
        if (p) p.style.display = 'none';
        pickerOnPick = null;
    }
    function pickerAvatar(it) {
        if (it && it.avatar) return `<img class="tm-picker-av" src="${esc(it.avatar)}" alt="">`;
        const ch = ((it && it.name) || '?').slice(0, 1);
        return `<span class="tm-picker-av tm-picker-av-fb">${esc(ch)}</span>`;
    }
    function openPicker(title, items, currentKey, onPick) {
        const box = document.getElementById('tm-picker');
        if (!box) return;
        pickerItems = items || [];
        const tEl = document.getElementById('tm-picker-title');
        if (tEl) tEl.textContent = title;
        const list = document.getElementById('tm-picker-list');
        list.innerHTML = pickerItems.map(it => {
            const on = String(it.key) === String(currentKey);
            return `<button class="tm-picker-row${on ? ' active' : ''}" data-id="${esc(it.id)}">
                ${pickerAvatar(it)}
                <span class="tm-picker-info">
                    <span class="tm-picker-name">${esc(it.name)}</span>
                    ${it.sub ? `<span class="tm-picker-sub">${esc(it.sub)}</span>` : ''}
                </span>
                <span class="tm-picker-check">${on ? '✓' : ''}</span>
            </button>`;
        }).join('');
        box.style.display = 'flex';
        pickerOnPick = onPick;
        list.querySelectorAll('.tm-picker-row').forEach(r => {
            r.onclick = () => { if (pickerOnPick) pickerOnPick(r.dataset.id); };
        });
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
        const curId = sc && (sc.charIds || []).length ? sc.charIds[0] : (recentChar() || {}).id;
        openPicker('选择角色', cs.map(c => ({
            id: c.id, key: c.id, name: charName(c),
            sub: c.remarkName || (c.persona || '').replace(/\s+/g, ' ').slice(0, 22),
            avatar: c.avatar
        })), curId, switchChar);
    }
    function switchChar(id) {
        const c = getChar(id);
        if (!c) return;
        const sc = curScene();
        closePicker();
        if (!sc) {
            createScene({ name: charName(c) + ' 的线下', kind: 'normal', charIds: [id], opening: '' });
            renderTop();
            return;
        }
        if ((sc.charIds || []).length === 1 && sc.charIds[0] === id) return;
        sc.charIds = [id];
        sc.myName = ''; sc.myAvatar = ''; sc.myPersona = '';
        sc.updatedAt = Date.now();
        saveCfg();
        renderTop(); renderStory();
        toast('已切换到 ' + charName(c));
    }
    function openUserPicker() {
        const sc = curScene();
        const c0 = sc ? charsOf(sc)[0] : recentChar();
        const items = [];
        if (c0) items.push({ id: '__char', key: '__char', name: c0.myName || '我', sub: c0.myRemarkName || '当前角色下的你', avatar: c0.myAvatar });
        (db.myPersonaPresets || []).forEach(p => items.push({
            id: p.id, key: p.id, name: p.name || '未命名',
            sub: (p.persona || '').replace(/\s+/g, ' ').slice(0, 26) || '人设面具',
            avatar: p.avatar, persona: p.persona || ''
        }));
        if (!items.length) items.push({ id: '__self', key: '__self', name: '我', sub: '默认身份', avatar: '' });
        const curName = (sc && sc.myName) || (c0 && c0.myName) || '';
        const hit = items.find(i => i.name === curName);
        openPicker('选择身份', items, (hit || items[0]).key, id => switchPersona(id));
    }
    function switchPersona(id) {
        const it = pickerItems.find(x => x.id === id) || null;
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
    }    function renderDrawer() {
        const body = document.getElementById('tm-drawer-body');
        if (!body) return;
        const st = drawerState;
        const tools = `
            <button class="tm-btn-icon" id="tm-pd-star" title="划线收藏" style="${st.view === 'favs' ? 'opacity:1;color:#e6a000' : ''}"><svg width="18" height="18" viewBox="0 0 24 24" fill="${st.view === 'favs' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-2.9L6.6 19.7l1.1-6L3.2 9.4l6.1-.8z"/></svg></button>
            <button class="tm-btn-icon" id="tm-pd-search" title="搜索" style="${st.showSearch ? 'opacity:1' : ''}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>
            <button class="tm-btn-icon" id="tm-pd-cal" title="跳到日期"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg></button>
            <button class="tm-btn-icon" id="tm-drawer-close">${D.close}</button>`;
        body.innerHTML = `
            <div class="tm-session-browser-header">
                <span class="tm-session-browser-title">分页记录</span>
                <span class="tm-pager-tools">${tools}</span>
            </div>
            ${st.view === 'favs' ? `<div class="tm-fav-list" id="tm-fav-list"></div>` : `
            <div class="tm-drawer-grid">
                <button id="tm-pd-new">＋ 新建分页</button>
                <button id="tm-pd-observe">🌙 旁观分页</button>
                <button id="tm-pd-story">🌿 剧情分页</button>
                <button id="tm-pd-manage">${D.sliders.replace('width="20" height="20"', 'width="16" height="16"')} 管理</button>
            </div>
            ${st.showSearch ? `<input class="tm-page-search" id="tm-pd-search-input" placeholder="搜分页名或正文…" value="${esc(st.search)}">` : ''}
            <div class="tm-drawer-list" id="tm-page-list"></div>
            ${st.manage ? `<div class="tm-manage-bar">
                <button class="tm-btn plain" id="tm-pd-cancel">取消</button>
                <button class="tm-btn danger" id="tm-pd-del" ${manageSel.size ? '' : 'disabled style="opacity:.4"'}>删除所选（${manageSel.size}）</button>
            </div>` : ''}`}`;
        bindDrawer(body);

        if (st.view === 'favs') renderFavList();
        else renderPageList();
    }

    function bindDrawer(body) {
        const $ = id => body.querySelector(id.startsWith('#') ? id : '#' + id);
        if ($('#tm-drawer-close')) $('#tm-drawer-close').addEventListener('click', closeDrawer);
        if ($('#tm-pd-star')) $('#tm-pd-star').addEventListener('click', () => { drawerState.view = drawerState.view === 'favs' ? 'list' : 'favs'; renderDrawer(); });
        if ($('#tm-pd-search')) $('#tm-pd-search').addEventListener('click', () => { drawerState.showSearch = !drawerState.showSearch; drawerState.search = ''; renderDrawer(); });
        if ($('#tm-pd-cal')) $('#tm-pd-cal').addEventListener('click', openJumpDateModal);
        if ($('#tm-pd-new')) $('#tm-pd-new').addEventListener('click', () => { closeDrawer(); openCreateModal('normal'); });
        if ($('#tm-pd-observe')) $('#tm-pd-observe').addEventListener('click', () => { closeDrawer(); openCreateModal('observe'); });
        if ($('#tm-pd-story')) $('#tm-pd-story').addEventListener('click', () => { closeDrawer(); openCreateModal('story'); });
        if ($('#tm-pd-manage')) $('#tm-pd-manage').addEventListener('click', () => { drawerState.manage = true; manageSel.clear(); renderDrawer(); });
        if ($('#tm-pd-cancel')) $('#tm-pd-cancel').addEventListener('click', () => { drawerState.manage = false; manageSel.clear(); renderDrawer(); });
        if ($('#tm-pd-del')) $('#tm-pd-del').addEventListener('click', deleteSelectedPages);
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
            const chip = DKIND[kind].chip ? DKIND[kind].chip + ' ' : '';
            return `<div class="tm-page-card${s.id === curSceneId ? ' active' : ''}${drawerState.manage && manageSel.has(s.id) ? ' manage-selected' : ''}" data-sid="${s.id}">
                ${drawerState.manage ? '<span class="tm-page-check"></span>' : ''}
                <div class="tm-page-date">${chip}${esc(key)}</div>
                <div class="tm-page-meta">${esc(s.name)} · ${n} 条 · ${esc(key)}</div>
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

    function downloadScene(sc) {
        if (!sc) return;
        const text = `【${sc.name}】\n\n` + (sc.paras || []).map(p => (p.role === 'user' ? '【用户】' : '【AI】') + p.text).join('\n\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        a.download = `${sc.name}.txt`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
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
        const chars = (typeof db !== 'undefined' && db.characters) ? db.characters.filter(c => !c.altOf) : [];
        const sel = new Set();
        const titles = { normal: '新建分页', observe: '🌙 旁观分页', story: '🌿 剧情分页' };
        const hints = {
            normal: '你和TA线下相处的普通分页',
            observe: '你只旁观，AI 描写角色们自己的互动',
            story: 'AI 大胆推进剧情，你随时可以插手'
        };
        const m = document.createElement('div');
        m.className = 'tm-modal';
        m.innerHTML = `<div class="tm-modal-sheet">
            <div class="tm-modal-title">${titles[kind]}</div>
            <div class="tm-set-hint" style="text-align:center">${hints[kind]}</div>
            <div class="tm-field-label">选择角色（可多选）</div>
            <div class="tm-chip-row" data-k="chars">
                ${chars.map(c => `<button class="tm-pick-chip" data-v="${c.id}">${esc(charName(c))}</button>`).join('') || '<span style="font-size:12px;color:#999">还没有角色，先去名册添加</span>'}
            </div>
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
        m.querySelector('[data-k="chars"]').addEventListener('click', e => {
            const b = e.target.closest('.tm-pick-chip'); if (!b) return;
            const v = b.dataset.v;
            if (sel.has(v)) { sel.delete(v); b.classList.remove('active'); }
            else { sel.add(v); b.classList.add('active'); }
        });
        m.addEventListener('click', e => {
            const a = e.target.closest('[data-a]');
            if (a && a.dataset.a === 'cancel') { m.remove(); return; }
            if (a && a.dataset.a === 'ok') {
                const name = m.querySelector('#tm-new-name').value.trim() || (DKIND[kind].chip ? DKIND[kind].chip + ' ' : '') + '新分页 · ' + dateShort();
                const open = m.querySelector('#tm-new-open').value.trim();
                createScene({ name, kind, charIds: [...sel], opening: open });
                m.remove();
            }
            if (e.target === m) m.remove();
        });
    }

    function createScene(o) {
        const c = cfg();
        const kind = o.kind || 'normal';
        const sc = {
            id: uid(), name: o.name, kind,
            mode: kind === 'story' ? 'story' : (kind === 'observe' ? 'observe' : 'solo'),
            charIds: o.charIds || [], opening: o.opening || '',
            paras: [], createdAt: Date.now(), updatedAt: Date.now(),
            shareMemory: true, sumUntil: 0
        };
        c.scenes = c.scenes || [];
        c.scenes.push(sc);
        saveCfg(c);
        curSceneId = sc.id;
        closeDrawer();
        renderStory();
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
            <div class="tm-sf-mode-row"><button class="tm-sf-mode-pill" id="tm-sf-mode">原生</button></div>
            ${sfCard('故事', [
                sfRow('outline', 'bg-orange', '剧情大纲、文风与生成', ICO.book),
                sfRow('worldbook', 'bg-orange', '世界书开关', ICO.globe),
                sfRow('prompt', 'bg-orange', '专属提示词预设', ICO.star),
                sfRow('co', 'bg-orange', '自定义思维链风格', ICO.brain),
                sfRow('comments', 'bg-orange', '读者划线评', ICO.chat),
                sfRow('tmapi', 'bg-orange', '此时此刻 专属 API', ICO.gear)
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
                sfRow('wipe', 'bg-red', '删除全部记录', ICO.trash, true)
            ])}
        </div>`;
        box.style.display = 'flex';
        box.querySelector('#tm-set-back').onclick = () => { box.style.display = 'none'; renderStory(); };
        box.querySelector('#tm-sf-save').onclick = () => { saveCfg(); toast('已保存'); };
        box.querySelector('#tm-sf-preset').onclick = openPresetModal;
        let lay = 'native';
        box.querySelector('#tm-sf-mode').onclick = e => { lay = lay === 'native' ? 'dir' : 'native'; e.target.textContent = lay === 'native' ? '原生' : '分类'; toast(lay === 'native' ? '原生样式' : '分类样式'); };
        box.querySelectorAll('.tm-sf-row').forEach(r => { r.onclick = () => openSub(r.dataset.sub); });
        screenEl().style.setProperty('--tm-font-scale', ((s.fontSize || 17) / 14).toFixed(3));
    }
    function openPresetModal() {
        const presets = [
            { name: '温柔细腻', style: 'novel', person: 'third', words: 600, coStyle: '内心独白轻柔细腻' },
            { name: '快节奏剧情', style: 'script', person: 'third', words: 800, coStyle: '思维链简洁直接' },
            { name: '沉浸独白', style: 'immerse', person: 'follow', words: 500, coStyle: '意象化的思维链' },
            { name: '翻译腔诗意', style: 'translate', person: 'follow', words: 600, coStyle: '冷冽而诗意的思维链' }
        ];
        const m = sfModal(`<div class="tm-modal-title">预设</div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:6px 0">
                ${presets.map((p, i) => `<button class="tm-pill-btn" data-preset="${i}">${p.name}</button>`).join('')}
            </div>`);
        m.querySelectorAll('[data-preset]').forEach(b => {
            b.onclick = () => {
                const p = presets[parseInt(b.dataset.preset)];
                setS('style', p.style); setS('person', p.person); setS('words', p.words); setS('coStyle', p.coStyle);
                m.remove(); openSettings(); toast('预设已应用');
            };
        });
    }

    function openSub(key) {
        const s = SET();
        const box = document.getElementById('tm-settings-fs');
        const body = box.querySelector('#tm-sf-body');
        let html = '';
        const bind = [];
        switch (key) {
            case 'outline': {
                const STYLE_OPTS = [['novel', '小说体'], ['script', '剧本'], ['immerse', '第一人称沉浸'], ['translate', '翻译腔']];
                const isCustomStyle = !STYLE_OPTS.some(([v]) => v === (s.style || 'novel'));
                const stylePresets = s.stylePresets || [];
                html = subHead('剧情大纲、文风与生成') + `<div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">剧情大纲</div>
                    ${sfTextarea('tm-sf-outline', s.plotOutline, '写下这个故事的长期走向，AI 会记住它慢慢推进', 5)}
                    <div class="tm-field-label">文风预设</div>
                    ${sfPills('style', STYLE_OPTS, isCustomStyle ? '' : (s.style || 'novel'))}
                    <div style="margin-top:8px;display:flex;gap:6px"><span class="tm-pill-custom-wrap" style="flex:1"><input class="tm-pill-custom-input" id="tm-style-custom" placeholder="自定义文风" value="${esc(isCustomStyle ? (s.style || '') : '')}"></span><button class="tm-pill-btn" id="tm-style-save">存为预设</button></div>
                    ${stylePresets.length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px">${stylePresets.map((sp, k) => `<button class="tm-pill-btn" data-sp="${k}">${esc(sp.name)}</button>`).join('')}</div>` : ''}
                    <div class="tm-field-label">人称</div>
                    ${sfPills('person', [['follow', '跟随文风'], ['first', '第一人称'], ['second', '第二人称'], ['third', '第三人称']], s.person || 'follow')}
                    <div class="tm-field-label">上下文深度</div>
                    <div class="tm-ap-slider"><span class="tm-ap-slider-label">回顾 ${s.ctxDepth || 12} 回</span><input type="range" min="2" max="24" value="${s.ctxDepth || 12}" id="tm-ctx-slider"></div>
                    ${sfSwitch('tm-sf-mustread', '上下文深度必读（无视已总结）', '开启后，上下文深度范围内的历史即使已被总结也照原文一起发送（更连贯但更耗 token）；关闭则已总结的段落只靠摘要', !!s.ctxMustRead)}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sf-outline').onchange = e => setS('plotOutline', e.target.value.trim());
                    body.querySelector('#tm-ctx-slider').onchange = e => setS('ctxDepth', parseInt(e.target.value));
                    body.querySelector('#tm-sf-mustread').onchange = e => setS('ctxMustRead', e.target.checked);
                    body.querySelector('#tm-style-custom').onchange = e => { const v = e.target.value.trim(); if (v) setS('style', v); };
                    body.querySelector('#tm-style-save').onclick = () => {
                        const v = body.querySelector('#tm-style-custom').value.trim();
                        if (!v) { toast('先填自定义文风'); return; }
                        const name = prompt('文风预设名称：', '我的文风 ' + ((SET().stylePresets || []).length + 1));
                        if (!name) return;
                        const ps = SET().stylePresets || [];
                        ps.push({ name, style: v });
                        setS('stylePresets', ps);
                        openSub('outline'); toast('已保存预设「' + name + '」');
                    };
                    body.querySelectorAll('[data-sp]').forEach(b => {
                        b.onclick = () => { const sp = (SET().stylePresets || [])[+b.dataset.sp]; if (!sp) return; setS('style', sp.style); openSub('outline'); };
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
            case 'prompt':
                html = subHead('專屬提示詞预设') + `<div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">每次生成都会附加给 AI</div>
                    ${sfTextarea('tm-sf-prompt', s.customPrompt, '例如：角色说话时带一点口癖；多用天气描写烘托情绪……', 6)}
                </div>`;
                bind.push(() => { body.querySelector('#tm-sf-prompt').onchange = e => setS('customPrompt', e.target.value.trim()); });
                break;
            case 'co':
                html = subHead('自定义思维链风格') + `<div class="tm-sf-card">
                    <div class="tm-sf-grouplabel">描写角色心理活动的风格</div>
                    ${sfTextarea('tm-sf-co', s.coStyle, '例如：内心独白用第一人称，句子短促、带犹豫……', 5)}
                </div>`;
                bind.push(() => { body.querySelector('#tm-sf-co').onchange = e => setS('coStyle', e.target.value.trim()); });
                break;
            case 'words':
                html = subHead('回应字数') + `<div class="tm-sf-card">
                    <div class="tm-field-label">每回正文的目标字数</div>
                    ${sfPills('words', [[300, '短 300'], [500, '中 500'], [800, '长 800'], [1200, '长 1200']], s.words || 600)}
                </div>`;
                break;
            case 'comments':
                html = subHead('💬 讀者劃線評') + `<div class="tm-sf-card">
                    ${sfSwitch('tm-sf-pc', '讀者劃線評', null, s.pcOn !== false)}
                    <div class="tm-field-label">熱鬧程度</div>
                    ${sfPills('pcDensity', [['low', '保底（2 段 × 5 人）'], ['normal', '適中（2~3 段 × 5~7 人）'], ['high', '熱鬧（4~5 段 × 6~9 人）']], s.pcDensity || 'low')}
                </div>`;
                bind.push(() => { body.querySelector('#tm-sf-pc').onchange = e => setS('pcOn', e.target.checked); });
                break;
            case 'genuser':
                html = subHead('生成 user 回应选择') + `<div class="tm-sf-card">
                    <div class="tm-field-label">生成方式</div>
                    ${sfPills('genUser', [['off', '不生成'], ['together', '一起生成'], ['separate', '单独'], ['hint', '建议']], s.genUser || 'off')}
                    <div class="tm-field-label">方向</div>
                    <div class="tm-options-row" id="tm-sub-dirs">${DIR_PRESETS().map(d => pill(d.id, d.label, '__dir', s.dir || 'free')).join('')}<button class="tm-pill-btn" id="tm-dir-add">＋ 自定义方向</button></div>
                </div>`;
                bind.push(() => {
                    body.querySelectorAll('.tm-pill-btn[data-set="__dir"]').forEach(b => {
                        b.onclick = () => { setS('dir', b.dataset.v); body.querySelectorAll('.tm-pill-btn[data-set="__dir"]').forEach(x => x.classList.remove('active')); b.classList.add('active'); renderDirRow(); };
                    });
                    body.querySelector('#tm-dir-add').onclick = openDirAddModal;
                });
                break;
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
                    ${sfPills('autoSummaryEvery', [['5', '5 轮'], ['10', '10 轮'], ['20', '20 轮']], s.autoSummaryEvery || 20)}` : ''}
                    ${sfSwitch('tm-sf-split', '按事件拆分记忆', '开启后 AI 先判断这段剧情有几件独立的事，再分别存成 1~5 条记忆', !!s.eventSplit)}
                    ${sfSwitch('tm-sf-big', '自动二次总结', '小总结攒够指定数量、或每过完一天，就自动合成大总结', !!s.bigAuto)}
                    ${s.bigAuto ? `<div class="tm-field-label">合并依据</div>
                    ${sfPills('bigBasis', [['count', '按条数'], ['day', '按天'], ['12h', '每12小时']], bigBasis)}
                    <div class="tm-sf-note">按天＝一天过完合成一条；每12小时＝聊得多时更早合成</div>
                    ${bigBasis === 'count' ? `<div class="tm-field-label">每几条小总结合成一次</div>
                    ${sfPills('bigEvery', [['3', '3 条'], ['5', '5 条'], ['8', '8 条']], s.bigEvery || 5)}` : `<div class="tm-field-label">一天从几点算起</div>
                    ${sfPills('dayStart', [['0', '0 点'], ['4', '4 点'], ['5', '5 点'], ['6', '6 点']], s.dayStart || 5)}
                    <div class="tm-sf-note">设 5 点＝凌晨的剧情仍算前一天，不会被切成两条</div>`}` : ''}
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
                html = subHead('画面美化') + `<div class="tm-sf-card">
                    <div class="tm-field-label">主题</div>
                    <div class="tm-options-row">${TM_THEMES.map(([id, l]) => pill(id, l, '__theme', sTheme)).join('')}</div>
                </div>
                <div class="tm-sf-card">
                    <div class="tm-css-top">
                        <div>
                            <div class="tm-css-name">自定义 CSS</div>
                            <div class="tm-css-meta" id="tm-css-meta">${(s.cssCode || '').length} 字符${s.cssCode ? ' · 已启用' : ''}</div>
                        </div>
                        <label class="tm-css-import" for="tm-css-file-a">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 15.2V3.6M7.6 8L12 3.6l4.4 4.4"/><path d="M4.2 14.6v4.2A2.2 2.2 0 0 0 6.4 21h11.2a2.2 2.2 0 0 0 2.2-2.2v-4.2"/></svg>
                            <span>导入</span>
                            <input type="file" id="tm-css-file-a" accept=".css,.txt,text/css" hidden>
                        </label>
                    </div>
                    <button class="tm-pill-btn" id="tm-open-css">編輯 CSS 代码</button>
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
                    body.querySelectorAll('.tm-pill-btn[data-set="__theme"]').forEach(b => {
                        b.onclick = () => { setS('theme', b.dataset.v); openSub('appearance'); };
                    });
                    const oc = body.querySelector('#tm-open-css');
                    if (oc) oc.onclick = () => openSub('css');
                    const fa = body.querySelector('#tm-css-file-a');
                    if (fa) fa.onchange = e => { const f = e.target.files && e.target.files[0]; importCssFile(f, txt => { const m = body.querySelector('#tm-css-meta'); if (m) m.textContent = txt.length + ' 字符 · 已启用'; }); e.target.value = ''; };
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
                });
                break;
            }
            case 'css': {
                const presets = SET().cssPresets || [];
                const cs = s.cssCode || '';
                html = subHead('自定义 CSS') + `<div class="tm-sf-card">
                    <div class="tm-css-top">
                        <div>
                            <div class="tm-css-name">CSS 代码</div>
                            <div class="tm-css-meta" id="tm-css-meta2">${cs.length} 字符${cs ? ' · 已启用' : ''}</div>
                        </div>
                        <label class="tm-css-import" for="tm-css-file-b">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 15.2V3.6M7.6 8L12 3.6l4.4 4.4"/><path d="M4.2 14.6v4.2A2.2 2.2 0 0 0 6.4 21h11.2a2.2 2.2 0 0 0 2.2-2.2v-4.2"/></svg>
                            <span>导入</span>
                            <input type="file" id="tm-css-file-b" accept=".css,.txt,text/css" hidden>
                        </label>
                    </div>
                    <textarea class="tm-css-area" id="tm-sf-css" placeholder="在此输入 CSS...&#10;&#10;:root {  --tm-accent: #f06292; }">${esc(cs)}</textarea>
                    <div class="tm-css-hint">修改 :root 变量即可自定义主题外观；支持 url()、SVG、渐变等</div>
                    <div class="tm-options-row">
                        <button class="tm-pill-btn" id="tm-css-apply">应用</button>
                        <button class="tm-pill-btn" id="tm-css-clear">清空</button>
                        <button class="tm-pill-btn" id="tm-css-save">存为预设</button>
                    </div>
                    ${presets.length ? `<div class="tm-field-label" style="margin-top:14px">我的预设</div>` + presets.map((pr, k) => `
                        <div class="tm-preset-row"><span class="tm-preset-name">${esc(pr.name)}</span>
                            <button class="tm-pill-btn" data-css-use="${k}">${cs === pr.code ? '使用中' : '启用'}</button>
                            <button class="tm-pill-btn" data-css-del="${k}">删除</button>
                        </div>`).join('') : ''}
                </div>`;
                bind.push(() => {
                    const ta = body.querySelector('#tm-sf-css');
                    ta.onchange = e => { setS('cssCode', e.target.value); setS('cssOn', true); applyCustomCss(); };
                    const fb = body.querySelector('#tm-css-file-b');
                    if (fb) fb.onchange = e => {
                        const f = e.target.files && e.target.files[0];
                        importCssFile(f, txt => { const m = body.querySelector('#tm-css-meta2'); if (m) m.textContent = txt.length + ' 字符 · 已启用'; openSub('css'); });
                        e.target.value = '';
                    };
                    body.querySelector('#tm-css-apply').onclick = () => {
                        const v = ta.value || '';
                        setS('cssCode', v); setS('cssOn', true); applyCustomCss();
                        const m = body.querySelector('#tm-css-meta2'); if (m) m.textContent = v.length + ' 字符 · 已启用';
                        toast('已应用自定义 CSS');
                    };
                    body.querySelector('#tm-css-clear').onclick = () => {
                        setS('cssCode', ''); setS('cssOn', false); applyCustomCss(); openSub('css'); toast('CSS 已清空');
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
                    ${sfSwitch('tm-sw-online', '线下生成线上内容', '线下剧情可产出聊天消息', s.onlineContent !== false)}
                </div>`;
                bind.push(() => {
                    body.querySelector('#tm-sw-invite').onchange = e => setS('autoInvite', e.target.checked);
                    body.querySelector('#tm-sw-surprise').onchange = e => setS('surprise', e.target.checked);
                    body.querySelector('#tm-sw-online').onchange = e => setS('onlineContent', e.target.checked);
                });
                break;
            case 'wipe': {
                const m = sfModal(`<div class="tm-modal-title">删除全部记录？</div>
                    <p style="font-size:14px;color:#555;text-align:center">所有分页、剧情与总结都会清空。</p>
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
        body.querySelectorAll('.tm-pill-btn[data-set]').forEach(b => {
            b.onclick = () => {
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

    // ---------- 开关 ----------
    // 只负责把内容画出来，不切屏：switchScreen 进入本屏时的钩子会调用它
    function mount() {
        if (!document.getElementById('tm-story')) renderShell();
        const sc0 = cfg().scenes;
        if (sc0 && sc0.length && !curSceneId) { ensureActive(); }
        screenEl().style.setProperty('--tm-font-scale', ((SET().fontSize || 17) / 14).toFixed(3));
        applyTheme();
        renderStory();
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

    // ---------- 导出 ----------
    window.MieTmoment = {
        extractMarkers, ensureInviteForMessage, openSurprise, createScene, deleteScene, openReader, renameScene,
        toggleFav: pid => openParaMenu(pid, window.innerWidth / 2, window.innerHeight / 2),
        generateNext, regenerateLast, completeScene: openSettings, closeParaPop,
        open, close, mount
    };
    window.MieTmomentUI = {
        acceptInviteFromChat, ignoreInviteFromChat
    };
})();
