// --- 回忆日记功能 (js/modules/journal.js) ---

let generatingChatId = null;

/* ---- 总结页搜索（步骤二）：只筛「总结」，日记视图不放搜索条 ---- */
let jrQuery = '';
let jrRange = 'all';
let jrSearchChatId = null;

/* ---- 数据分家：总结（memoryJournals）和日记（roleDiaries）是两个独立功能 ----
   · 总结：客观总结聊天内容，每轮生成、会被角色读取注入上下文 → chat.memoryJournals
   · 日记：角色以自己的口吻写给自己的私人日记，不进入 AI 上下文 → chat.roleDiaries
   书架/月份视图/日记 App 一律走 roleDiaries；总结列表页走 memoryJournals。 */
function odDiaryStore(chat) {
    if (!chat) return [];
    if (!Array.isArray(chat.roleDiaries)) chat.roleDiaries = [];
    return chat.roleDiaries;
}

/* ---- 日记手绘小表情（铅笔涂鸦小图标）：只有角色开了开关才在写日记时使用 ----
   正文里存 {{生气}} / {{黑线}} / {{困}} / {{感叹号}} / {{问号}}，
   阅读时替换成手绘小图标。 */
const OD_DIARY_EMOTE_ICONS = {
    '生气': {
        tone: 'anger', tilt: '-4.2deg',
        body: `<path class="lobe" d="M38.2 10.8 C37.4 15.8 37.4 20.4 41.2 22.8 C44.4 24.8 48.4 23.6 52.4 23.2"/>
               <path class="lobe" d="M8.6 16.2 C14.6 15.8 19.2 20.2 18.0 25.8 C16.8 31.2 12.8 33.4 8.2 37.4"/>
               <path class="lobe" d="M56.8 38.2 C52.2 38.0 48.0 41.2 48.0 46.8 C48.0 49.2 48.2 51.2 47.8 52.6"/>
               <path class="lobe" d="M15.0 51.2 C17.2 45.8 20.6 43.1 24.6 43.4 C28.8 43.7 31.8 46.8 33.6 53.0"/>`
    },
    '黑线': {
        tone: 'default', tilt: '2.4deg',
        body: `<path class="main" d="M12 11 C11 24 13 35 12 47"/>
               <path class="main" d="M20 9 C21 26 19 40 20 53"/>
               <path class="main" d="M28 12 C27 22 29 32 28 43"/>
               <path class="main" d="M36 10 C35 27 37 39 36 51"/>
               <path class="main" d="M44 13 C45 24 43 34 44 45"/>
               <path class="main" d="M52 11 C51 20 53 29 52 39"/>`
    },
    '困': {
        tone: 'default', tilt: '2.4deg',
        body: `<path class="thin" d="M12.6 46.2 C14.6 45.9 16.8 46.1 18.9 45.8 C17.2 48.1 15.5 50.3 13.8 52.6 C15.8 52.4 17.8 52.7 19.8 52.4"/>
               <path class="main" d="M22.4 31.1 C25.5 30.4 29.1 30.9 32.4 30.3 C29.9 33.5 27.2 36.5 24.5 39.8 C27.8 40.1 31.3 39.5 34.6 40.2"/>
               <path class="thick" d="M35.2 8.6 C40.1 7.6 45.3 8.4 50.9 7.5 C46.5 13.1 41.7 18.8 37.2 24.4 C42.3 25 47.7 24.2 53 25"/>`
    },
    '感叹号': {
        tone: 'default', tilt: '-3deg',
        body: `<path class="mark" d="M32.8 6.2 C35.2 14.6 34.4 27.6 31.4 41.0 C30.6 43.0 28.2 43.0 27.4 41.0 C26.6 29.8 28.2 17.0 29.6 7.4 C30.1 5.4 32.0 5.2 32.8 6.2 Z"/>
               <ellipse class="dot" cx="30.2" cy="49.2" rx="3.4" ry="3.8"/>`
    },
    '问号': {
        tone: 'default', tilt: '3deg',
        body: `<path class="bold" d="M16.4 18.0 C17.6 10.4 24.4 6.0 32.2 7.0 C40.4 8.0 45.6 13.8 44.2 20.8 C42.8 27.2 36.0 30.0 32.6 34.8 C31.4 36.8 30.8 39.0 30.6 41.4"/>
               <circle class="dot" cx="30.0" cy="49.0" r="3.3"/>`
    }
};
const OD_DIARY_EMOTE_RE = /\{\{\s*(生气|黑线|困|感叹号|问号)\s*\}\}/g;

function odDiaryEmoteNameOfUnit(unit) {
    const m = /^\{\{\s*(生气|黑线|困|感叹号|问号)\s*\}\}$/.exec(String(unit || ''));
    return m ? m[1] : '';
}

function odEnsureDiaryEmoteDefs() {
    if (document.getElementById('od-diary-emote-defs')) return;
    const wrap = document.createElement('div');
    wrap.id = 'od-diary-emote-defs';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
    wrap.innerHTML = '<svg width="0" height="0" aria-hidden="true"><defs><filter id="odDiaryEmoteRough" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.74" numOctaves="2" seed="19" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.8" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>';
    document.body.appendChild(wrap);
}

function odDiaryEmoteHtml(name) {
    const ic = OD_DIARY_EMOTE_ICONS[name];
    if (!ic) return '';
    if (ic.kao) {
        return `<span class="od-emote od-emote-kao od-emote-${ic.tone}" style="--od-emote-tilt:${ic.tilt}" role="img" aria-label="${name}">${odEscapeDiaryHtml(ic.kao)}</span>`;
    }
    const content = `<g filter="url(#odDiaryEmoteRough)" class="ghost">${ic.body}</g><g filter="url(#odDiaryEmoteRough)">${ic.body}</g>`;
    return `<span class="od-emote od-emote-${ic.tone}" style="--od-emote-tilt:${ic.tilt}" role="img" aria-label="${name}"><svg viewBox="6 5 52 52" aria-hidden="true">${content}</svg></span>`;
}
function odEscapeDiaryHtml(text) {
    return String(text == null ? '' : text)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* 把日记正文安全地转成 HTML：普通文字转义，表情标记换成内联手绘图标或手绘颜文字 */
function odRenderDiaryTextHTML(text) {
    const raw = String(text == null ? '' : text);
    if (!raw) return '';
    const re = /\{\{\s*(生气|黑线|困|感叹号|问号)\s*\}\}/g;
    let out = '', last = 0, m, found = false;
    while ((m = re.exec(raw))) {
        found = true;
        if (m.index > last) out += odEscapeDiaryHtml(raw.slice(last, m.index));
        out += odDiaryEmoteHtml(m[1]);
        last = m.index + m[0].length;
    }
    if (!found) return odEscapeDiaryHtml(raw);
    if (last < raw.length) out += odEscapeDiaryHtml(raw.slice(last));
    odEnsureDiaryEmoteDefs();
    return out;
}

/* 去掉表情标记后的纯文字（统计字数用） */
function odDiaryPlainText(text) {
    return String(text == null ? '' : text).replace(/\{\{\s*(?:生气|黑线|困|感叹号|问号)\s*\}\}/g, '');
}

/* 把正文拆成“单字 / 整个表情标记”的单位，分页时不会把一个表情从中间切断 */
function odDiarySplitUnits(text) {
    const raw = String(text == null ? '' : text);
    const re = /\{\{\s*(生气|黑线|困|感叹号|问号)\s*\}\}/g;
    const units = [];
    let last = 0, m;
    while ((m = re.exec(raw))) {
        for (let i = last; i < m.index; i++) units.push(raw[i]);
        units.push(m[0]);
        last = m.index + m[0].length;
    }
    for (let i = last; i < raw.length; i++) units.push(raw[i]);
    return units;
}

/* 卡片预览截断：表情算 1 个字符，不把 {{生气}} 截成半截 */
function odDiarySlicePreview(text, max) {
    const units = odDiarySplitUnits(text);
    let out = '';
    for (let i = 0; i < units.length && i < max; i++) out += units[i];
    return out;
}

/* ---- 总结进度：已总结的条数 / 下一条该从哪开始 ----
   日记的 range 是 1-based 且含端点（slice(start-1, end) 取的是第 start..end 条）。
   手写日记 range={0,0} 不算进度。范围有空洞时从空洞起点接着写，不跳过没总结的部分。 */
function journalProgress(chat, total) {
    total = Math.max(0, total | 0);
    const ranges = ((chat && chat.memoryJournals) || [])
        .map(j => j && j.range)
        .filter(r => r && r.start > 0 && r.end >= r.start)
        .map(r => ({ start: r.start, end: r.end }))
        .sort((a, b) => a.start - b.start);
    /* 已总结条数：合并全部区间（中间有空洞也照算，重叠不重复计） */
    let done = 0, cursor = 1;
    for (const r of ranges) {
        const s = Math.max(r.start, cursor), e = Math.min(r.end, total);
        if (e >= s) { done += e - s + 1; cursor = e + 1; }
    }
    /* 下一条起点：只顺着连续覆盖的区间往后推，遇到空洞就停在空洞开头 */
    let next = 1;
    for (const r of ranges) {
        if (r.start > next) break;
        const e = Math.min(r.end, total);
        if (e + 1 > next) next = e + 1;
    }
    return { done: Math.min(done, total), next: Math.min(next, total + 1) };
}
window.JournalProgress = journalProgress;

/* ================= 总结的「标记」：重要度 / 情绪 / 主题 / 关键词 =================
   只给总结详情页加一块小区域，卡片和列表外观一律不动。
   星级点一下直接存（再点同一颗＝清掉）；情绪/主题/关键词走「标记」里的小表单。 */
let jdTagEdit = false;
const jdEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function jdChatNow() {
    try {
        if (typeof currentChatType !== 'undefined' && currentChatType === 'group') {
            return (typeof db !== 'undefined' ? db.groups || [] : []).find(g => g.id === currentChatId) || null;
        }
        return (typeof db !== 'undefined' ? db.characters || [] : []).find(c => c.id === currentChatId) || null;
    } catch (e) { return null; }
}

function jdJournalNow() {
    const chat = jdChatNow();
    if (!chat || !Array.isArray(chat.memoryJournals)) return null;
    return chat.memoryJournals.find(j => j && j.id === currentJournalDetailId) || null;
}

function jdRenderTags(journal) {
    const el = document.getElementById('journal-detail-tags');
    if (!el) return;
    if (!journal) { el.innerHTML = ''; return; }
    const m = (window.MemoryCore && window.MemoryCore.journalMetaOf)
        ? window.MemoryCore.journalMetaOf(journal)
        : { imp: 0, emo: '', topics: [], kw: [] };
    const stars = [1, 2, 3, 4, 5].map(n =>
        `<button type="button" class="jd-star ${n <= m.imp ? 'on' : ''}" data-jd-star="${n}" aria-label="${n} 星">${n <= m.imp ? '★' : '☆'}</button>`
    ).join('');
    const chips = [];
    if (m.emo) chips.push(`<span class="jd-chip emo">${jdEsc(m.emo)}</span>`);
    m.topics.forEach(t => chips.push(`<span class="jd-chip topic">#${jdEsc(t)}</span>`));
    m.kw.forEach(t => chips.push(`<span class="jd-chip kw">${jdEsc(t)}</span>`));

    let html = `<div class="jd-tags-row"><span class="jd-tags-label">重要</span><span class="jd-stars">${stars}</span>${m.imp ? `<span class="jd-imp">${m.imp}/5</span>` : ''}</div>`;
    if (jdTagEdit) {
        html += `<div class="jd-tags-edit">
            <label>情绪<input id="jd-emo" type="text" maxlength="12" placeholder="开心 / 低落 / 紧张" value="${jdEsc(m.emo)}"></label>
            <label>主题<input id="jd-topics" type="text" maxlength="120" placeholder="旅行，搬家，约定（逗号分隔）" value="${jdEsc(m.topics.join('，'))}"></label>
            <label>关键词<input id="jd-kw" type="text" maxlength="160" placeholder="机场，草莓大福（逗号分隔）" value="${jdEsc(m.kw.join('，'))}"></label>
            <div class="jd-tags-btns"><button type="button" data-jd="save">保存</button><button type="button" data-jd="cancel">取消</button></div>
        </div>`;
    } else {
        html += `<div class="jd-tags-row jd-chips">${chips.join('') || '<span class="jd-chips-empty">还没标情绪和主题</span>'}<button type="button" class="jd-tags-editbtn" data-jd="edit">标记</button></div>`;
    }
    el.innerHTML = html;
}

/* 生成总结时，让 AI 顺手给这段记忆打个标记（星级/情绪/主题/关键词）。
   模型不吐 <meta> 也不算错，就当没标，用户手点补上。 */
function jdParseMetaBlock(text) {
    const raw = String(text || '');
    const m = raw.match(/<meta>([\s\S]*?)<\/meta>/i);
    if (!m) return null;
    let o = null;
    const body = m[1].trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    try { o = JSON.parse(body); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') {
        // 容错：模型偶尔写成一坨 key:value（不带引号、不带大括号）
        const pick = re => { const x = body.match(re); return x ? x[1] : ''; };
        o = {
            imp: parseInt(pick(/["']?imp(?:ortance)?["']?\s*[:：]\s*(\d)/), 10) || 0,
            emo: pick(/["']?emo(?:tion)?["']?\s*[:：]\s*["']?([^"'\n,}\]]{1,12})/),
            topics: (body.match(/["']?topics?["']?\s*[:：]\s*\[([^\]]*)\]/) || [, ''])[1].split(/[,，]/).map(s => s.replace(/["'\s]/g, '')).filter(Boolean),
            keywords: (body.match(/["']?key(?:words?)?["']?\s*[:：]\s*\[([^\]]*)\]/) || [, ''])[1].split(/[,，]/).map(s => s.replace(/["'\s]/g, '')).filter(Boolean),
            threads: (body.match(/["']?(?:threads|openThreads)["']?\s*[:：]\s*\[([^\]]*)\]/) || [, ''])[1].split(/[,，]/).map(s => s.replace(/["'\s]/g, '')).filter(Boolean)
        };
    }
    const imp = Math.max(0, Math.min(5, Number(o.imp || o.importance) || 0));
    const emo = String(o.emo || o.emotion || '').trim().slice(0, 12);
    const mood = String(o.mood || o.heart || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const arr = v => (Array.isArray(v) ? v : String(v || '').split(/[,，、]/))
        .map(s => String(s || '').trim()).filter(Boolean).slice(0, 12);
    const topics = arr(o.topics);
    const kw = arr(o.keywords || o.kw);
    const threads = arr(o.threads || o.openThreads).map(s => s.slice(0, 120)).slice(0, 4);
    /* 时间线：谁·何时·发生了什么；约定：答应过、还没兑现的事。模型不写就空着 */
    const objList = v => (Array.isArray(v) ? v : []).map(x => {
        if (typeof x === 'string') return { text: x.slice(0, 120) };
        if (!x || typeof x !== 'object') return null;
        return x;
    }).filter(Boolean).slice(0, 6);
    const timeline = objList(o.timeline || o.events).map(x => ({
        when: String(x.when || x.time || x.at || '').trim().slice(0, 24),
        who: String(x.who || x.by || '').trim().slice(0, 12),
        what: String(x.what || x.text || x.event || '').trim().slice(0, 100)
    })).filter(x => x.what).slice(0, 4);
    const promises = objList(o.promises || o.deals).map(x => ({
        text: String(x.text || x.what || '').trim().slice(0, 80),
        who: String(x.who || '').trim().slice(0, 12),
        due: String(x.due || x.when || x.time || '').trim().slice(0, 24)
    })).filter(x => x.text).slice(0, 3);
    if (!imp && !emo && !topics.length && !kw.length && !threads.length && !timeline.length && !promises.length && !mood) return null;
    return { imp: imp, emo: emo, topics: topics, kw: kw, threads: threads, timeline: timeline, promises: promises, mood: mood };
}

/* ================= 总结选项（对齐糯叽叽：私聊 / 群聊共用） =================
   存在 chat.summaryOptions 里，按角色 / 按群各自保存，互不影响。 */
function journalSummaryOptions(chat) {
    const s = (chat && chat.summaryOptions) || {};
    const wc = parseInt(s.wordCount, 10);
    return {
        customInstructions: String(s.customInstructions || '').trim().slice(0, 500),
        wordCount: (Number.isFinite(wc) && wc > 0) ? Math.min(2000, wc) : 0,
        eventSplit: !!s.eventSplit,
        useJailbreak: !!s.useJailbreak,
        jailbreakIds: Array.isArray(s.jailbreakIds) ? s.jailbreakIds.map(String) : []
    };
}

function journalJailbreakEntries() {
    const out = [];
    const books = (typeof db !== 'undefined' && db && Array.isArray(db.worldBooks)) ? db.worldBooks : [];
    books.forEach(b => {
        if (!b || b.type === 'folder') return;
        const isJb = b.entryType === 'jailbreak' || b.wbType === 'jailbreak';
        if (!isJb || b.disable === true || b.enabled === false) return;
        const content = String(b.content || '').trim();
        if (!content) return;
        out.push({
            id: String(b.id || ''),
            name: String(b.name || '未命名破限'),
            bookName: String(b.category || '未分类'),
            content: content
        });
    });
    return out;
}

function journalJailbreakText(options) {
    if (!options || !options.useJailbreak) return '';
    const ids = Array.isArray(options.jailbreakIds) ? options.jailbreakIds.map(String) : [];
    if (!ids.length) return '';
    const idSet = new Set(ids);
    return journalJailbreakEntries().filter(e => e.id && idSet.has(e.id)).map(e => e.content).join('\n\n');
}

function journalSummaryOptionExtras(options) {
    const o = options || {};
    let out = '';
    if (o.customInstructions) out += `【用户自定义总结要求】\n${o.customInstructions}\n\n`;
    if (o.wordCount) out += `【字数要求】总结正文${o.eventSplit ? '每篇' : ''}控制在约 ${o.wordCount} 字左右。\n\n`;
    return out;
}

function journalEventSplitBlock(options) {
    if (!options || !options.eventSplit) return '';
    const wordRule = options.wordCount ? `\n每篇总结的正文约 ${options.wordCount} 字。` : '';
    return `【按事件切分输出（重要）】
这段聊天里如果有多件可以分开的事，请拆成 1~5 篇独立的事件总结；如果只有一件事，就输出 1 篇。不要把几件不同的事硬混在同一篇里。
只输出下面的 XML，不要输出其他任何文字：
<events>
<event>
<title>事件标题（日期·核心事件）</title>
<content>这件事的总结正文</content>
<meta>{"imp":3,"emo":"平静","topics":["主题"],"keywords":["关键词"]}</meta>
</event>
</events>
（每个 event 都要有 title、content、meta；meta 至少写 imp、emo、topics、keywords；事件按时间先后排列。）${wordRule}\n\n`;
}

function journalAppendBeforeLog(prompt, block) {
    if (!block) return prompt;
    const text = String(prompt || '');
    const markers = ['聊天记录如下：', '待合并的日记内容如下：', '待整理的总结如下：'];
    for (const marker of markers) {
        const idx = text.indexOf(marker);
        if (idx >= 0) return text.slice(0, idx) + block + text.slice(idx);
    }
    return text + '\n\n' + block;
}

function journalXmlTag(block, tag) {
    const m = String(block || '').match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i'));
    return m ? m[1].trim() : '';
}

function journalParseSummaryEntries(raw, options) {
    const text = String(raw || '');
    const entries = [];
    const cleanContent = b => String(b || '').replace(/<[^>]+>/g, '').trim();

    // 1) 标准事件切分：<events><event>...</event></events>
    const evBlocks = [];
    const evRe = /<event(?:\s[^>]*)?>([\s\S]*?)<\/event>/gi;
    let m;
    while ((m = evRe.exec(text))) evBlocks.push(m[1]);
    if (evBlocks.length) {
        evBlocks.forEach((b, i) => {
            const title = journalXmlTag(b, 'title') || `事件 ${i + 1}`;
            const content = journalXmlTag(b, 'content') || cleanContent(b);
            const meta = jdParseMetaBlock(b);
            if (content) entries.push({ title, content, meta });
        });
        if (entries.length) return entries.slice(0, 5);
    }

    // 2) 模型偶尔不包 <event>，只连续输出多组 <title><content>
    const titleMatches = [];
    const tRe = /<title>([\s\S]*?)<\/title>/gi;
    while ((m = tRe.exec(text))) titleMatches.push({ title: m[1].trim(), start: m.index, end: tRe.lastIndex });
    if (titleMatches.length > 1) {
        titleMatches.forEach((t, i) => {
            const segEnd = (i + 1 < titleMatches.length) ? titleMatches[i + 1].start : text.length;
            const seg = text.slice(t.end, segEnd);
            const content = journalXmlTag(seg, 'content');
            const meta = jdParseMetaBlock(seg);
            if (content) entries.push({ title: t.title || `事件 ${i + 1}`, content, meta });
        });
        if (entries.length) return entries.slice(0, 5);
    }

    // 3) 单篇普通输出
    const tm = text.match(/<title>([\s\S]*?)<\/title>/i);
    const cm = text.match(/<content>([\s\S]*?)<\/content>/i);
    return [{
        title: tm ? tm[1].trim() : '无标题日记',
        content: cm ? cm[1].trim() : '内容为空。',
        meta: jdParseMetaBlock(text)
    }];
}

if (typeof window !== 'undefined') {
    window.JournalSummaryOptions = {
        of: journalSummaryOptions,
        jailbreakEntries: journalJailbreakEntries,
        jailbreakText: journalJailbreakText,
        extras: journalSummaryOptionExtras,
        eventSplitBlock: journalEventSplitBlock,
        parseEntries: journalParseSummaryEntries
    };
}

async function jdSaveTags() {
    const chat = jdChatNow();
    const journal = jdJournalNow();
    if (!chat || !journal || !window.MemoryCore || !window.MemoryCore.setJournalMeta) return;
    const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
    window.MemoryCore.setJournalMeta(chat, journal.id, {
        emo: val('jd-emo'),
        topics: val('jd-topics'),
        kw: val('jd-kw')
    });
    if (Array.isArray(chat.members) && typeof syncGroupSharedMemory === 'function') syncGroupSharedMemory(chat);
    try { await saveData(); } catch (e) { }
    jdTagEdit = false;
    jdRenderTags(journal);
    if (typeof showToast === 'function') showToast('标记已保存');
}

    /* ============ 分层总结：把几篇小总结压成一篇「阶段回顾」 ============
       不改外观：入口在记忆维护面板的「回顾」页签，合成结果仍是普通总结对象，
       多了 level / childIds / period 三个字段，小总结上多一个 parentId。 */
    function bigPeriodLabel(kind) {
        const map = { month: '本月', quarter: '本季度', year: '今年', days30: '最近 30 天', all: '全部' };
        return map[kind] || '这段时期';
    }

    async function generateBigJournal(chat, childIds, opt) {
        const o = opt || {};
        if (!chat) return { ok: false, err: '没找到角色' };
        const core = window.MemoryCore;
        const ids = (childIds || []).filter(Boolean);
        if (ids.length < 2) return { ok: false, err: '至少选两篇才能合成大总结' };
        const kids = (chat.memoryJournals || [])
            .filter(j => j && ids.indexOf(j.id) >= 0)
            .sort((a, b) => ((a.range && a.range.start) || 0) - ((b.range && b.range.start) || 0));
        if (kids.length < 2) return { ok: false, err: '选中的总结太少' };

        const name = chat.realName || chat.name || 'TA';
        const combined = kids.map(j => `【${j.title || '无题'}】\n${j.content || ''}`).join('\n\n---\n\n');
        let prompt = `你在整理「我」和「${name}」的长期记忆档案。下面是一段时期里分开写的 ${kids.length} 篇总结，请把它们压成一篇「阶段回顾」。\n\n`;
        prompt += `【要求】\n`;
        prompt += `1. 按时间顺序讲这段时期发生了什么，关系怎么变化的；不要逐篇复述，也不要重复同一件事。\n`;
        prompt += `2. 保留关键约定、称呼、纪念日、重要的人和没做完的事。\n`;
        prompt += `3. 分 3~6 段，每段 2~4 句，总长 300~600 字；第三人称，冷静克制。\n`;
        prompt += `4. 不升华、不评价、不抒情，只写发生了什么和变化。\n\n`;
        prompt += `输出用 XML 标签包裹：\n<title>概括这段时期的标题，例如「2025 年春·从陌生到习惯彼此」</title>\n<content>正文</content>\n`;
        prompt += `<meta>{"imp":3,"emo":"平静","mood":"翻完这些天，心里踏实了点。","topics":["旅行"],"keywords":["机场","行李"],"threads":["说好一起看海，还没成行"],"timeline":[{"when":"5月1日","who":"一起","what":"第一次去看海"}],"promises":[{"text":"说好一起看海","who":"TA答应我","due":"这个夏天"}]}</meta>\n`;
        prompt += `（timeline 是这段里明确发生的事，谁·何时·什么，0-4 条；promises 是明确答应过、还没兑现的约定，写清谁答应谁、说好的时间，0-2 条；mood 是角色此刻心里的感受，一两句第一人称，会拿去更新「此刻的心情」；没有就写空数组。）\n\n`;
        prompt += `待整理的总结如下：\n\n${combined}`;

        try {
            const apiConfig = resolveAuxiliaryApiConfig('journal');
            let { url, key, model } = apiConfig;
            if (!url || !key || !model) throw new Error('API设置不完整。');
            if (url.endsWith('/')) url = url.slice(0, -1);
            const { requestBody, endpoint, headers } = buildChatApiRequest(apiConfig, [{ role: 'user', content: prompt }], { temperature: 0.6 });
            if (typeof showToast === 'function') showToast('正在合成阶段回顾…');
            const raw = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
            const tm = raw.match(/<title>([\s\S]*?)<\/title>/i);
            const cm = raw.match(/<content>([\s\S]*?)<\/content>/i);
            const meta = jdParseMetaBlock(raw);
            const threads = (meta && Array.isArray(meta.threads)) ? meta.threads : [];
            const range = {
                start: Math.min.apply(null, kids.map(j => (j.range && j.range.start) || 0)),
                end: Math.max.apply(null, kids.map(j => (j.range && j.range.end) || 0))
            };
            const metaCore = meta ? { imp: meta.imp, emo: meta.emo, topics: meta.topics, kw: meta.kw } : null;
            const kid = core.makeBigJournal(chat, {
                title: tm ? tm[1].trim() : '阶段回顾',
                content: cm ? cm[1].trim() : '',
                childIds: kids.map(j => j.id),
                level: 1,
                kind: o.kind || 'custom',
                period: { kind: o.kind || 'custom', label: bigPeriodLabel(o.kind), from: range.start, to: range.end },
                start: range.start,
                end: range.end,
                meta: metaCore,
                chatId: currentChatId,
                chatType: currentChatType
            });
            if (meta && core.ingestMeta) core.ingestMeta(chat, meta, kid.id);
            if (window.MemoryCore && typeof jrMemorySync === 'function') jrMemorySync(chat);
            await saveData();
            return { ok: true, journal: kid, count: kids.length };
        } catch (e) {
            if (typeof showApiError === 'function') showApiError(e);
            return { ok: false, err: String((e && e.message) || e) };
        }
    }
    window.generateBigJournal = generateBigJournal;

function setupMemoryJournalScreen() {
    const generateNewJournalBtn = document.getElementById('generate-new-journal-btn');
    const generateJournalModal = document.getElementById('generate-journal-modal');
    const generateJournalForm = document.getElementById('generate-journal-form');
    const journalListContainer = document.getElementById('journal-list-container');
    const editDetailBtn = document.getElementById('edit-journal-detail-btn');
    const bindWorldBookBtn = document.getElementById('bind-journal-worldbook-btn');
    // 新增元素引用
    const journalStyleModal = document.getElementById('journal-style-selection-modal');
    const saveJournalStyleBtn = document.getElementById('save-journal-style-btn');
    const journalStyleRadios = document.querySelectorAll('input[name="journal-style-mode"]');
    const customStyleContainer = document.getElementById('journal-custom-style-container');
    const journalStyleWorldBookList = document.getElementById('journal-style-worldbook-list');
    const journalStyleLabelDefault = document.getElementById('journal-style-label-default');
    const journalStyleLabelSummary = document.getElementById('journal-style-label-summary');
    const journalCustomInstructionsInput = document.getElementById('journal-custom-instructions');
    const journalWordCountInput = document.getElementById('journal-word-count');
    const journalEventSplitInput = document.getElementById('journal-event-split');
    const journalUseJailbreakInput = document.getElementById('journal-use-jailbreak');
    const journalJailbreakList = document.getElementById('journal-jailbreak-list');
    // 新增：多选管理相关元素
    const manageBtn = document.getElementById('journal-manage-btn');
    const cancelManageBtn = document.getElementById('journal-cancel-manage-btn');
    const multiSelectBar = document.getElementById('journal-multi-select-bar');
    const batchDeleteBtn = document.getElementById('journal-batch-delete-btn');
    const mergeBtn = document.getElementById('journal-merge-btn');
    const selectCountSpan = document.getElementById('journal-select-count');

    // 右下角悬浮加号 + 玻璃菜单
    const journalFab = document.getElementById('journal-fab');
    const journalFabBtn = document.getElementById('journal-fab-btn');
    const journalFabMenu = document.getElementById('journal-fab-menu');

    // --- 手写日记（手动添加） ---
    const manualJournalModal = document.getElementById('manual-journal-modal');
    const manualJournalForm = document.getElementById('manual-journal-form');

    function padManual(n) { return String(n).padStart(2, '0'); }

    function openManualJournalModal() {
        if (!manualJournalModal || !manualJournalForm) return;
        manualJournalForm.reset();
        const dateInput = document.getElementById('manual-journal-date');
        if (dateInput) {
            const now = new Date();
            dateInput.value = `${now.getFullYear()}-${padManual(now.getMonth() + 1)}-${padManual(now.getDate())}`;
        }
        manualJournalModal.classList.add('visible');
    }

    if (manualJournalModal && manualJournalForm) {
        // 点遮罩关闭
        manualJournalModal.addEventListener('click', (e) => {
            if (e.target === manualJournalModal) manualJournalModal.classList.remove('visible');
        });

        manualJournalForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
            if (!chat) return;

            const title = document.getElementById('manual-journal-title').value.trim();
            const content = document.getElementById('manual-journal-content').value.trim();
            if (!title || !content) {
                showToast('标题和正文都要填哦');
                return;
            }

            const dateVal = document.getElementById('manual-journal-date').value;
            const createdAt = dateVal ? new Date(`${dateVal}T12:00:00`).getTime() : Date.now();

            if (!chat.memoryJournals) {
                chat.memoryJournals = [];
            }
            chat.memoryJournals.push({
                id: `journal_${Date.now()}`,
                range: { start: 0, end: 0 },
                startMessageId: null,
                endMessageId: null,
                title,
                content,
                createdAt,
                chatId: currentChatId,
                chatType: currentChatType,
                /* 手动写的总结就是想让 TA 记住的，默认直接进上下文 */
                isFavorited: true,
                manual: true
            });
            if (window.MemoryCore) jrMemorySync(chat);
            await saveData();

            manualJournalModal.classList.remove('visible');
            renderJournalList();
            showToast('总结已保存');
        });
    }

    let isMultiSelectMode = false;
    let selectedJournalIds = new Set();

    // 绑定按钮点击事件（旧星星管理按钮已移除，多选统一从右下角加号进入）
    if (cancelManageBtn) {
        cancelManageBtn.addEventListener('click', () => {
            toggleMultiSelectMode(false);
        });
    }

    // 右下角加号：弹出液态玻璃菜单
    function closeJournalFabMenu() {
        if (journalFabMenu) journalFabMenu.style.display = 'none';
    }
    if (journalFabBtn && journalFabMenu) {
        journalFabBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            journalFabMenu.style.display = (journalFabMenu.style.display === 'none') ? 'block' : 'none';
        });
        const manualItem = document.getElementById('jf-menu-manual-add');
        const deleteItem = document.getElementById('jf-menu-delete');
        const mergeItem = document.getElementById('jf-menu-merge');
        if (manualItem) manualItem.addEventListener('click', () => {
            closeJournalFabMenu();
            openManualJournalModal();
        });
        if (deleteItem) deleteItem.addEventListener('click', () => {
            closeJournalFabMenu();
            toggleMultiSelectMode(true);
        });
        if (mergeItem) mergeItem.addEventListener('click', () => {
            closeJournalFabMenu();
            toggleMultiSelectMode(true);
        });
        document.addEventListener('click', (e) => {
            if (journalFabMenu.style.display !== 'none' && !e.target.closest('#journal-fab')) {
                closeJournalFabMenu();
            }
        });
    }

    if (batchDeleteBtn) {
        batchDeleteBtn.addEventListener('click', async () => {
            if (selectedJournalIds.size === 0) return;
            if (confirm(`确定要删除选中的 ${selectedJournalIds.size} 篇总结吗？此操作不可恢复。`)) {
                const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
                if (!chat) return;

                chat.memoryJournals = (chat.memoryJournals || []).filter(j => !selectedJournalIds.has(j.id));
                if (window.MemoryCore) jrMemorySync(chat);
                await saveData();
                toggleMultiSelectMode(false);
                renderJournalList();
                showToast('已批量删除');
            }
        });
    }

    if (mergeBtn) {
        mergeBtn.addEventListener('click', async () => {
            if (selectedJournalIds.size < 2) {
                showToast('请至少选择 2 篇日记进行合并');
                return;
            }
            await mergeJournals(Array.from(selectedJournalIds));
        });
    }

    function toggleMultiSelectMode(active) {
        isMultiSelectMode = active;
        selectedJournalIds.clear();
        updateSelectCount();

        // 多选入口现在只在总结页（加号菜单），无需书架/平铺视图切换
        const container = document.getElementById('journal-list-container');
        const cards = container.querySelectorAll('.journal-card');
        
        if (active) {
            if (manageBtn) manageBtn.style.display = 'none';
            cancelManageBtn.style.display = 'flex';
            multiSelectBar.style.display = 'flex';
            generateNewJournalBtn.style.display = 'none'; // 隐藏生成按钮避免干扰
            if (bindWorldBookBtn) bindWorldBookBtn.style.display = 'none';
            if (journalFab) journalFab.style.display = 'none';

            cards.forEach(card => {
                card.classList.add('select-mode');
            });
        } else {
            if (manageBtn) manageBtn.style.display = 'flex';
            cancelManageBtn.style.display = 'none';
            multiSelectBar.style.display = 'none';
            generateNewJournalBtn.style.display = 'flex';
            if (bindWorldBookBtn) bindWorldBookBtn.style.display = 'flex';
            if (journalFab) journalFab.style.display = 'block';

            cards.forEach(card => {
                card.classList.remove('select-mode');
                const checkbox = card.querySelector('.journal-checkbox');
                if (checkbox) checkbox.classList.remove('checked');
            });
        }
    }

    function updateSelectCount() {
        if (selectCountSpan) {
            selectCountSpan.textContent = `已选 ${selectedJournalIds.size} 篇`;
        }
    }

    async function mergeJournals(journalIds) {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (!chat) return;

        // 1. 获取选中的总结对象并排序（加号入口在总结页，走 memoryJournals）
        const selectedJournals = (chat.memoryJournals || [])
            .filter(j => journalIds.includes(j.id))
            .sort((a, b) => a.range.start - b.range.start); // 按消息范围起始排序

        if (selectedJournals.length === 0) return;

        // 2. 计算合并后的范围
        const mergedStart = selectedJournals[0].range.start;
        const mergedEnd = selectedJournals[selectedJournals.length - 1].range.end;

        // 3. 拼接内容
        const combinedContent = selectedJournals.map(j => `【${j.title}】\n${j.content}`).join('\n\n---\n\n');

        // 4. 构建 Prompt
        let summaryPrompt = `你是一个专业的档案记录员。请将以下多篇总结合并整理成一篇连贯、精简的“回忆录”。\n\n`;

        summaryPrompt += `【核心要求】\n`;
        summaryPrompt += `1. **体现时间进程**：正文内容必须按时间顺序组织，并明确指出时间点。**格式规范：**请严格按照“x年x月x日，发生了[事件]”的格式进行叙述，确保时间线清晰。\n`;
        summaryPrompt += `2. **客观平实**：使用第三人称视角，客观陈述事实。**绝对禁止使用强烈的情绪词汇**（如“极度愤怒”、“痛彻心扉”、“欣喜若狂”等），保持冷静、克制的叙述风格。\n`;
        summaryPrompt += `3. **抓取重点**：识别对话中的核心事件、重要话题转折、关键决策或信息。忽略无关的闲聊和琐碎细节。\n`;
        summaryPrompt += `4. **关键原话摘录（重要）**：\n`;
        summaryPrompt += `    - 仅当出现具有**极高情感价值**（如表白、郑重承诺、极具感染力的情感宣泄）或**重大剧情价值**（如揭示核心秘密、决定性瞬间）的对话时，请**直接引用角色的原话**。\n`;
        summaryPrompt += `    - **引用格式**：使用引号包裹原话，例如：${chat.realName}说：“我永远不会离开你。”\n`;
        summaryPrompt += `    - **严格控制数量**：只摘录最闪光、最不可替代的那几句。如果聊天记录平淡无奇或全是日常琐事，**请不要摘录任何原话**，以免破坏摘要的精简性。\n`;
        summaryPrompt += `5. **无升华**：不要进行价值升华、感悟或总结性评价，仅记录发生了什么。\n\n`;

        summaryPrompt += `你的输出必须使用XML标签包裹，包含以下两个部分：\n`;
        summaryPrompt += `<title>一个概括性的标题，例如“1月上旬·关于旅行的筹备与出发”</title>\n`;
        summaryPrompt += `<content>合并后的正文内容</content>\n`;
    summaryPrompt += `<meta>{"imp":3,"emo":"平静","mood":"把这些天理了一遍，有点想她。","topics":["旅行"],"keywords":["机场","行李"],"threads":["她说过想去看海，还没去"],"timeline":[{"when":"5月1日","who":"一起","what":"讨论去旅行"}],"promises":[{"text":"说好一起去看海","who":"TA答应我","due":"这个夏天"}]}</meta>\n`;
        summaryPrompt += `（timeline 是明确发生的事，谁·何时·什么，0-4 条；promises 是明确答应过、还没兑现的约定，写清谁答应谁、说好的时间，0-2 条；mood 是角色此刻心里的感受，一两句第一人称，会拿去更新「此刻的心情」；没有就写空数组。）\n\n`;

        summaryPrompt += `请严格按照上述XML标签格式输出，不要输出任何其他多余的文字。\n\n`;
        summaryPrompt += `待合并的日记内容如下：\n\n${combinedContent}`;

        showToast('正在合并精简，请稍候...');
        
        // 退出多选模式并显示加载状态
        toggleMultiSelectMode(false);
        
        // 显示列表占位卡片
        const container = document.getElementById('journal-list-container');
        const loadingCard = document.createElement('li');
        loadingCard.className = 'journal-card generating';
        loadingCard.id = 'journal-generating-card';
        loadingCard.innerHTML = `
            <div class="spinner"></div>
            <div class="text">正在合并回忆...</div>
        `;
        if (container.firstChild) {
            container.insertBefore(loadingCard, container.firstChild);
        } else {
            container.appendChild(loadingCard);
        }
        container.scrollTop = 0;

        isGenerating = true;
        generatingChatId = currentChatId;

        try {
            const apiConfig = resolveAuxiliaryApiConfig('journal');
            let { url, key, model } = apiConfig;
            if (!url || !key || !model) {
                throw new Error("API设置不完整。");
            }

            if (url.endsWith('/')) {
                url = url.slice(0, -1);
            }

            const { requestBody, endpoint, headers } = buildChatApiRequest(
                apiConfig,
                [{ role: 'user', content: summaryPrompt }],
                { temperature: 0.7 }
            );

            const rawContent = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);

            const titleMatch = rawContent.match(/<title>([\s\S]*?)<\/title>/i);
            const contentMatch = rawContent.match(/<content>([\s\S]*?)<\/content>/i);

            const parsedTitle = titleMatch ? titleMatch[1].trim() : "合并总结";
            const parsedContent = contentMatch ? contentMatch[1].trim() : "内容为空。";
            const parsedMeta = jdParseMetaBlock(rawContent);
            const parsedThreads = (parsedMeta && Array.isArray(parsedMeta.threads)) ? parsedMeta.threads : [];

            const newJournal = {
                id: `journal_${Date.now()}`,
                range: { start: mergedStart, end: mergedEnd },
                startMessageId: chat.history[mergedStart - 1]?.id || null,
                endMessageId: chat.history[mergedEnd - 1]?.id || null,
                title: parsedTitle,
                content: parsedContent,
                createdAt: Date.now(),
                chatId: currentChatId,
                chatType: currentChatType,
                isFavorited: false
            };
            if (parsedMeta) {
                const mj = Object.assign({}, parsedMeta);
                delete mj.threads; delete mj.timeline; delete mj.promises; delete mj.mood;
                Object.assign(newJournal, mj);
            }

            if (!chat.memoryJournals) {
                chat.memoryJournals = [];
            }
            chat.memoryJournals.push(newJournal);
            if (parsedMeta && window.MemoryCore && window.MemoryCore.ingestMeta) window.MemoryCore.ingestMeta(chat, parsedMeta, newJournal.id);
            if (window.MemoryCore && typeof window.MemoryCore.noteSummaryMood === 'function') window.MemoryCore.noteSummaryMood(chat, parsedMeta ? parsedMeta.mood : '');
            if (window.MemoryCore) jrMemorySync(chat);
            await saveData();

            // 先清掉加载卡片和生成状态，再重绘列表（否则 renderJournalCards 会把「正在生成总结」卡片重新插回去）
            const gCard = document.getElementById('journal-generating-card');
            if (gCard) gCard.remove();
            isGenerating = false;
            generatingChatId = null;
            renderJournalList();
            showToast('总结合并完成！');

            if (window.MemoryPanel && typeof window.MemoryPanel.maybeAutoReview === 'function') {
                try { window.MemoryPanel.maybeAutoReview(chat); } catch (e) { }
            }

        } catch (error) {
            const card = document.getElementById('journal-generating-card');
            if(card) card.remove();
            showApiError(error);
        } finally {
            isGenerating = false;
            generatingChatId = null;
        }
    }


    function renderJournalStyleWorldBooks(selectedIds) {
        const el = journalStyleWorldBookList;
        if (!el) return;
        const books = (db && db.worldBooks) || [];
        if (typeof renderCategorizedWorldBookList === 'function') {
            renderCategorizedWorldBookList(el, books, selectedIds || [], 'journal-style-wb-select');
            return;
        }
        // worldbook.js 是懒加载的：没加载过时自己渲染一份，避免弹窗打不开
        const entries = books.filter(b => b && b.type !== 'folder' && b.disable !== true && b.enabled !== false && b.content);
        if (!entries.length) {
            el.innerHTML = '<li style="color:#888;text-align:center;padding:12px;list-style:none;">暂无世界书条目</li>';
            return;
        }
        const picked = new Set((selectedIds || []).map(String));
        el.innerHTML = entries.map(b => `
            <li style="list-style:none;margin:0;padding:0;">
                <label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;font-size:calc(13px * var(--app-font-scale, 1));color:#222;">
                    <input type="checkbox" class="item-checkbox" value="${jdEsc(b.id)}" ${picked.has(String(b.id)) ? 'checked' : ''}>
                    <span>${jdEsc(b.name || '未命名')}${b.category ? `<span style="color:#999;"> · ${jdEsc(b.category)}</span>` : ''}</span>
                </label>
            </li>`).join('');
    }

    function renderJournalJailbreakOptions(selectedIds) {
        if (!journalJailbreakList) return;
        const entries = journalJailbreakEntries();
        if (!entries.length) {
            journalJailbreakList.innerHTML = '<div style="color:#999;font-size:calc(12px * var(--app-font-scale, 1));text-align:center;padding:4px 0;">还没有破限类世界书条目</div>';
            return;
        }
        const picked = new Set((selectedIds || []).map(String));
        journalJailbreakList.innerHTML = entries.map(e => `
            <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:calc(12px * var(--app-font-scale, 1));line-height:1.45;color:#333;">
                <input type="checkbox" class="journal-jb-cb" value="${jdEsc(e.id)}" ${picked.has(String(e.id)) ? 'checked' : ''} style="margin-top:2px;">
                <span>${jdEsc(e.name)}<span style="color:#999;"> · ${jdEsc(e.bookName)}</span></span>
            </label>`).join('');
    }

    function fillJournalSummaryModal(chat) {
        const isGroup = currentChatType === 'group';
        if (journalStyleLabelDefault) journalStyleLabelDefault.textContent = isGroup ? '默认风格（群聊客观摘要）' : '默认风格 (第一人称流水账)';
        if (journalStyleLabelSummary) journalStyleLabelSummary.textContent = isGroup ? '摘要总结（按时间顺序客观记录）' : '摘要总结 (第三人称客观记录)';

        const currentMode = (chat.journalStyleSettings && chat.journalStyleSettings.mode) || 'default';
        const radio = document.querySelector(`input[name="journal-style-mode"][value="${currentMode}"]`);
        if (radio) radio.checked = true;
        if (customStyleContainer) customStyleContainer.style.display = (currentMode === 'custom') ? 'flex' : 'none';
        renderJournalStyleWorldBooks((chat.journalStyleSettings && chat.journalStyleSettings.customWorldBookIds) || []);

        const opt = journalSummaryOptions(chat);
        if (journalCustomInstructionsInput) journalCustomInstructionsInput.value = opt.customInstructions;
        if (journalWordCountInput) journalWordCountInput.value = opt.wordCount ? String(opt.wordCount) : '';
        if (journalEventSplitInput) journalEventSplitInput.checked = opt.eventSplit;
        if (journalUseJailbreakInput) journalUseJailbreakInput.checked = opt.useJailbreak;
        if (journalJailbreakList) journalJailbreakList.style.display = opt.useJailbreak ? 'flex' : 'none';
        renderJournalJailbreakOptions(opt.jailbreakIds);
    }

    if (journalUseJailbreakInput && journalJailbreakList) {
        journalUseJailbreakInput.addEventListener('change', () => {
            journalJailbreakList.style.display = journalUseJailbreakInput.checked ? 'flex' : 'none';
        });
    }

    bindWorldBookBtn.addEventListener('click', () => {
        const chat = (currentChatType === 'private')
            ? db.characters.find(c => c.id === currentChatId)
            : db.groups.find(g => g.id === currentChatId);
        if (!chat) return;
        if (currentChatType === 'private') {
            // 智能迁移
            const migrationMsg = migrateJournalSettings(chat);
            if (migrationMsg) {
                showToast(migrationMsg);
            }
        } else if (!chat.journalStyleSettings) {
            chat.journalStyleSettings = { mode: 'default', customWorldBookIds: [] };
        }
        fillJournalSummaryModal(chat);
        journalStyleModal.classList.add('visible');
    });

    const journalStyleCloseBtn = document.getElementById('journal-style-close-btn');
    if (journalStyleCloseBtn && journalStyleModal) {
        journalStyleCloseBtn.addEventListener('click', () => {
            journalStyleModal.classList.remove('visible');
        });
    }

    // Radio 切换事件
    journalStyleRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            customStyleContainer.style.display = (e.target.value === 'custom') ? 'flex' : 'none';
        });
    });

    // 保存按钮点击事件（私聊 / 群聊共用同一套总结设置）
    saveJournalStyleBtn.addEventListener('click', async () => {
        const chat = (currentChatType === 'private')
            ? db.characters.find(c => c.id === currentChatId)
            : db.groups.find(g => g.id === currentChatId);
        if (!chat) return;

        const checkedMode = document.querySelector('input[name="journal-style-mode"]:checked');
        const selectedMode = checkedMode ? checkedMode.value : 'default';
        const selectedIds = Array.from(journalStyleWorldBookList.querySelectorAll('.item-checkbox:checked')).map(input => input.value);
        
        chat.journalStyleSettings = {
            mode: selectedMode,
            customWorldBookIds: selectedIds
        };
        
        // 同步更新旧字段以保持潜在的向后兼容性
        if (currentChatType === 'private') chat.journalWorldBookIds = selectedIds;

        const wcVal = journalWordCountInput ? parseInt(journalWordCountInput.value, 10) : 0;
        const jbIds = journalJailbreakList
            ? Array.from(journalJailbreakList.querySelectorAll('input[type="checkbox"]:checked')).map(el => String(el.value))
            : [];
        chat.summaryOptions = {
            customInstructions: journalCustomInstructionsInput ? String(journalCustomInstructionsInput.value || '').trim().slice(0, 500) : '',
            wordCount: (Number.isFinite(wcVal) && wcVal > 0) ? Math.min(2000, wcVal) : 0,
            eventSplit: !!(journalEventSplitInput && journalEventSplitInput.checked),
            useJailbreak: !!(journalUseJailbreakInput && journalUseJailbreakInput.checked),
            jailbreakIds: jbIds
        };

        await saveData();
        journalStyleModal.classList.remove('visible');
        showToast('总结功能设置已保存');
    });

    /* ---- Our Diaries 角色页：写日记 + 日记设置 ---- */
    const odPenBtn = document.getElementById('od-pen-journal-btn');
    const odSettingsBtn = document.getElementById('od-journal-settings-btn');
    const odAutoModal = document.getElementById('od-auto-journal-modal');
    const odAutoSwitch = document.getElementById('od-auto-switch');
    const odAutoEmojiSwitch = document.getElementById('od-auto-emoji-switch');
    const odAutoFreqArea = document.getElementById('od-auto-freq-area');
    const odDaysGrid = document.getElementById('od-days-grid');
    const odAutoCloseBtn = document.getElementById('od-auto-close-btn');
    const odWriteConfirmModal = document.getElementById('od-write-confirm-modal');
    const odWriteConfirmCancel = document.getElementById('od-write-confirm-cancel');
    const odWriteConfirmOk = document.getElementById('od-write-confirm-ok');
    let odWriteConfirmResolve = null;
    function odAskWriteDiaryConfirm() {
        if (!odWriteConfirmModal) return Promise.resolve(confirm('确定让他写一篇日记吗？'));
        return new Promise(resolve => {
            if (odWriteConfirmResolve) odWriteConfirmResolve(false);
            odWriteConfirmResolve = resolve;
            odWriteConfirmModal.classList.add('visible');
        });
    }
    function odResolveWriteDiaryConfirm(ok) {
        if (odWriteConfirmModal) odWriteConfirmModal.classList.remove('visible');
        const resolve = odWriteConfirmResolve;
        odWriteConfirmResolve = null;
        if (resolve) resolve(!!ok);
    }

    // 日期格子 1~31 只建一次
    if (odDaysGrid && !odDaysGrid.childElementCount) {
        for (let d = 1; d <= 31; d++) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'od-day-chip';
            b.textContent = d;
            b.dataset.day = d;
            odDaysGrid.appendChild(b);
        }
    }

    let odAutoCharId = null;
    function odAutoGet() {
        const c = db.characters.find(x => x.id === odAutoCharId);
        if (!c) return null;
        if (!c.autoJournal) c.autoJournal = { enabled: false, mode: 'daily', days: [] };
        return c.autoJournal;
    }
    function odAutoRender() {
        const s = odAutoGet();
        if (!s) return;
        odAutoSwitch.checked = !!s.enabled;
        const c = db.characters.find(x => x.id === odAutoCharId);
        if (odAutoEmojiSwitch) odAutoEmojiSwitch.checked = !!(c && c.diaryEmojiEnabled);
        odAutoFreqArea.style.display = s.enabled ? 'block' : 'none';
        document.querySelectorAll('.od-freq-pill').forEach(p => p.classList.toggle('on', p.dataset.mode === s.mode));
        odDaysGrid.style.display = s.mode === 'custom' ? 'grid' : 'none';
        odDaysGrid.querySelectorAll('.od-day-chip').forEach(ch => ch.classList.toggle('on', (s.days || []).includes(+ch.dataset.day)));
    }

    // 写日记 / 日记设置：聊天入口与主屏日记 App 顶栏共用
    async function odWriteDiaryNow() {
        if (currentChatType !== 'private' || isGenerating) return;
        const chat = db.characters.find(c => c.id === currentChatId);
        if (!chat) return;
        const total = (chat.history || []).length;
        if (total < 2) { showToast('还没有足够的聊天记录，先和 TA 聊聊天吧'); return; }
        if (!(await odAskWriteDiaryConfirm())) return;
        await generateDiary();
        const ds = document.getElementById('diary-screen');
        if (ds && ds.classList.contains('active') && window.DiaryApp) window.DiaryApp.render();
    }
    function odOpenDiarySettings() {
        if (currentChatType !== 'private') return;
        const chat = db.characters.find(c => c.id === currentChatId);
        if (!chat) return;
        odAutoCharId = chat.id;
        odAutoRender();
        odAutoModal.classList.add('visible');
    }
    [odPenBtn, document.getElementById('diary-pen-journal-btn')].forEach(btn => {
        if (btn) btn.addEventListener('click', odWriteDiaryNow);
    });
    [odSettingsBtn, document.getElementById('diary-journal-settings-btn')].forEach(btn => {
        if (btn) btn.addEventListener('click', odOpenDiarySettings);
    });
    odAutoCloseBtn.addEventListener('click', () => odAutoModal.classList.remove('visible'));
    odAutoModal.addEventListener('click', (e) => {
        if (e.target === odAutoModal) odAutoModal.classList.remove('visible');
    });
    if (odWriteConfirmCancel) odWriteConfirmCancel.addEventListener('click', () => odResolveWriteDiaryConfirm(false));
    if (odWriteConfirmOk) odWriteConfirmOk.addEventListener('click', () => odResolveWriteDiaryConfirm(true));
    if (odWriteConfirmModal) odWriteConfirmModal.addEventListener('click', (e) => {
        if (e.target === odWriteConfirmModal) odResolveWriteDiaryConfirm(false);
    });

    odAutoSwitch.addEventListener('change', async () => {
        const s = odAutoGet();
        if (!s) return;
        s.enabled = odAutoSwitch.checked;
        await saveData();
        odAutoRender();
    });
    if (odAutoEmojiSwitch) odAutoEmojiSwitch.addEventListener('change', async () => {
        const c = db.characters.find(x => x.id === odAutoCharId);
        if (!c) return;
        c.diaryEmojiEnabled = odAutoEmojiSwitch.checked;
        await saveData();
    });
    document.querySelectorAll('.od-freq-pill').forEach(p => p.addEventListener('click', async () => {
        const s = odAutoGet();
        if (!s) return;
        s.mode = p.dataset.mode;
        if (s.mode === 'custom' && !(s.days || []).length) s.days = [1];
        await saveData();
        odAutoRender();
    }));
    odDaysGrid.addEventListener('click', async (e) => {
        const chip = e.target.closest('.od-day-chip');
        if (!chip) return;
        const s = odAutoGet();
        if (!s) return;
        s.days = s.days || [];
        const d = +chip.dataset.day;
        const i = s.days.indexOf(d);
        if (i >= 0) {
            if (s.days.length > 1) s.days.splice(i, 1);   // 至少保留一天
        } else {
            s.days.push(d);
        }
        s.days.sort((a, b) => a - b);
        await saveData();
        odAutoRender();
    });

    generateNewJournalBtn.addEventListener('click', () => {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        const totalMessages = chat ? (chat.history || []).length : 0;
        const prog = journalProgress(chat, totalMessages);

        const rangeInfo = document.getElementById('journal-range-info');
        if (!totalMessages) {
            rangeInfo.textContent = '当前聊天还没有消息';
        } else if (prog.next > totalMessages) {
            rangeInfo.textContent = `共 ${totalMessages} 条 · 已全部总结过（要重总结请自行指定范围）`;
        } else {
            rangeInfo.textContent = `共 ${totalMessages} 条 · 已总结 ${prog.done} 条 · 待总结 ${totalMessages - prog.done} 条（本次从第 ${prog.next} 条开始）`;
        }

        const modalTitle = document.querySelector('#generate-journal-modal h3');
        if (modalTitle) {
            modalTitle.textContent = (currentChatType === 'group') ? '生成群聊总结' : '指定总结范围';
        }

        generateJournalForm.reset();
        /* 默认只圈未总结的部分：起点=第一条没总结的，终点=最新一条 */
        if (totalMessages && prog.next <= totalMessages) {
            document.getElementById('journal-range-start').value = prog.next;
            document.getElementById('journal-range-end').value = totalMessages;
        }
        generateJournalModal.classList.add('visible');
    });

    generateJournalForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const startInput = document.getElementById('journal-range-start');
        const endInput = document.getElementById('journal-range-end');
        const includeFavoritedCheckbox = document.getElementById('journal-include-favorited');

        const start = parseInt(startInput.value);
        const end = parseInt(endInput.value);
        const includeFavorited = includeFavoritedCheckbox.checked;
        
        if (isNaN(start) || isNaN(end) || start <= 0 || end < start) {
            showToast('请输入有效的起止范围');
            return;
        }

        generateJournalModal.classList.remove('visible');
        await generateJournal(start, end, includeFavorited);
    });

    // 聊天功能栏「日记」的月份页：左上角返回先退回书架，而不是直接离开日记页
    const odScreenBack = document.querySelector('#memory-journal-screen .back-btn');
    if (odScreenBack) odScreenBack.addEventListener('click', (e) => {
        if (odDiaryView && !odFromDiaryApp && odCurrentMonth) {
            e.stopPropagation();
            odCurrentMonth = null;
            renderJournalList();
        }
    }, true);

    journalListContainer.addEventListener('click', async (e) => {
        const target = e.target;

        // Our Diaries 书架交互
        const backBtn = target.closest('.od-month-back');
        if (backBtn) {
            odCurrentMonth = null;
            if (odFromDiaryApp) {
                // 从日记 App 书架进入：返回日记 App 的书架页
                odFromDiaryApp = false;
                if (typeof switchScreen === 'function') switchScreen('diary-screen');
                if (window.DiaryApp && typeof window.DiaryApp.render === 'function') window.DiaryApp.render();
            } else {
                renderJournalList();
            }
            return;
        }
        // 长按换封面松手后，吞掉紧跟着的 click（避免误进书）
        if (odSuppressBookClick) { odSuppressBookClick = false; return; }
        const book = target.closest('.od-book');
        if (book) {
            odCurrentMonth = book.dataset.ym;
            renderJournalList();
            return;
        }

        // 月份视图日记卡片点击已直接绑在卡片元素上（buildOdEntryCard），这里不再委托

        const card = target.closest('.journal-card');
        if (!card) return;

        const journalId = card.dataset.id;
        
        // 多选模式逻辑
        if (isMultiSelectMode) {
            if (selectedJournalIds.has(journalId)) {
                selectedJournalIds.delete(journalId);
                card.querySelector('.journal-checkbox').classList.remove('checked');
            } else {
                selectedJournalIds.add(journalId);
                card.querySelector('.journal-checkbox').classList.add('checked');
            }
            updateSelectCount();
            return; // 阻止进入详情页
        }

        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (!chat) return;
        const journal = chat.memoryJournals.find(j => j.id === journalId);
        if (!journal) return;

        if (target.closest('.delete-journal-btn')) {
            if (confirm('确定要删除这篇总结吗？')) {
                chat.memoryJournals = chat.memoryJournals.filter(j => j.id !== journalId);
                if (window.MemoryCore) jrMemorySync(chat);
                await saveData();
                renderJournalList();
                showToast('总结已删除');
            }
            return;
        }

        if (target.closest('.favorite-journal-btn')) {
            journal.isFavorited = !journal.isFavorited;
            await saveData();
            target.closest('.favorite-journal-btn').classList.toggle('favorited', journal.isFavorited);
            showToast(journal.isFavorited ? '已收藏' : '已取消收藏');
            return;
        }
        
        const date = new Date(journal.createdAt);
        const formattedDate = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
        
        currentJournalDetailId = journal.id;

        const titleEl = document.getElementById('journal-detail-title');
        const contentEl = document.getElementById('journal-detail-content');

        titleEl.isContentEditable = false;
        contentEl.isContentEditable = false;
        titleEl.style.border = 'none';
        contentEl.style.border = 'none';
        titleEl.style.padding = '0';
        contentEl.style.padding = '0';
        editDetailBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.13,5.12L18.88,8.87M3,17.25V21H6.75L17.81,9.94L14.06,6.19L3,17.25Z" /></svg>`;

        titleEl.textContent = journal.title;
        document.getElementById('journal-detail-meta').textContent = (journal.manual || !journal.range)
            ? `创建于 ${formattedDate}`
            : `创建于 ${formattedDate} | 消息范围: ${journal.range.start}-${journal.range.end}`;
        document.getElementById('journal-detail-content').textContent = journal.content;
        jdTagEdit = false;
        jdRenderTags(journal);

        switchScreen('memory-journal-detail-screen');
    });

    // 长按书籍换封面：按住 ~0.5s 后松手即切换下一个封面颜色
    let odPressTimer = null;
    let odPressLong = false;
    journalListContainer.addEventListener('pointerdown', (e) => {
        const book = e.target.closest('.od-book');
        if (!book) return;
        odPressLong = false;
        book.classList.add('od-pressing');
        const x0 = e.clientX, y0 = e.clientY;
        const cancelPress = () => {
            if (odPressTimer) { clearTimeout(odPressTimer); odPressTimer = null; }
            book.classList.remove('od-pressing');
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', cancelPress);
        };
        const move = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 12) cancelPress(); };
        const up = async (ev) => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', cancelPress);
            if (odPressTimer) { clearTimeout(odPressTimer); odPressTimer = null; }
            book.classList.remove('od-pressing');
            if (odPressLong && ev.target.closest('.od-book') === book) {
                odSuppressBookClick = true;
                setTimeout(() => { odSuppressBookClick = false; }, 400); // 兜底自动复位
                const chat = db.characters.find(c => c.id === currentChatId);
                if (chat) {
                    await odCycleCover(chat, book.dataset.ym);
                    renderJournalList();
                }
            }
            odPressLong = false;
        };
        odPressTimer = setTimeout(() => { odPressLong = true; }, 480);
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', cancelPress);
    });

    /* 总结标记：星星点了就存；情绪/主题/关键词走小表单 */
    const jdTagsEl = document.getElementById('journal-detail-tags');
    if (jdTagsEl) {
        jdTagsEl.addEventListener('click', async (ev) => {
            const star = ev.target.closest('[data-jd-star]');
            if (star) {
                const chat = jdChatNow(), journal = jdJournalNow();
                if (!chat || !journal || !window.MemoryCore) return;
                const n = parseInt(star.dataset.jdStar, 10) || 0;
                const cur = window.MemoryCore.journalMetaOf(journal).imp;
                window.MemoryCore.setJournalMeta(chat, journal.id, { imp: n === cur ? 0 : n });  // 再点同一颗＝清掉
                if (Array.isArray(chat.members) && typeof syncGroupSharedMemory === 'function') syncGroupSharedMemory(chat);
                try { await saveData(); } catch (e) { }
                jdRenderTags(journal);
                return;
            }
            const act = ev.target.closest('[data-jd]');
            if (!act) return;
            const op = act.dataset.jd;
            if (op === 'edit') { jdTagEdit = true; jdRenderTags(jdJournalNow()); }
            else if (op === 'cancel') { jdTagEdit = false; jdRenderTags(jdJournalNow()); }
            else if (op === 'save') { await jdSaveTags(); }
        });
    }

    editDetailBtn.addEventListener('click', async () => {
        if (!currentJournalDetailId) return;

        const titleEl = document.getElementById('journal-detail-title');
        const contentEl = document.getElementById('journal-detail-content');
        const isEditing = titleEl.isContentEditable;

        if (isEditing) {
            const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
            if (!chat) return;
            const journal = chat.memoryJournals.find(j => j.id === currentJournalDetailId);
            if (!journal) return;

            journal.title = titleEl.textContent.trim();
            journal.content = contentEl.textContent.trim();
            if (Array.isArray(chat.members) && typeof syncGroupSharedMemory === 'function') syncGroupSharedMemory(chat);
            await saveData();

            titleEl.isContentEditable = false;
            contentEl.isContentEditable = false;
            titleEl.style.border = 'none';
            contentEl.style.border = 'none';
            titleEl.style.padding = '0';
            contentEl.style.padding = '0';
            editDetailBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.13,5.12L18.88,8.87M3,17.25V21H6.75L17.81,9.94L14.06,6.19L3,17.25Z" /></svg>`;
            showToast('日记已保存');
            renderJournalList(); 
        } else {
            titleEl.setAttribute('contenteditable', 'true');
            contentEl.setAttribute('contenteditable', 'true');
            titleEl.style.border = '1px dashed #ccc';
            titleEl.style.padding = '5px';
            contentEl.style.border = '1px dashed #ccc';
            contentEl.style.padding = '10px';
            editDetailBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9,16.17L4.83,12L3.41,13.41L9,19L21,7L19.59,5.59L9,16.17Z" /></svg>`; 
            titleEl.focus();
        }
    });
}

// 信封色调池（纸/蜡/墨成套，按日记 id 稳定取色）
const JOURNAL_TONES = [
    { paper: '#f3e6d0', wax: '#8f3545', ink: '#6b4a36' },
    { paper: '#fdf6ec', wax: '#c98a2d', ink: '#8a6a54' },
    { paper: '#e8f0e3', wax: '#426b54', ink: '#3f4a38' },
    { paper: '#fdeef0', wax: '#b5533c', ink: '#5c3a4d' },
    { paper: '#eae4f2', wax: '#7a5c9e', ink: '#5c3a4d' },
    { paper: '#e4eef2', wax: '#3f5b8f', ink: '#33475b' },
];
function journalTone(id) {
    let h = 0;
    const s = String(id || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return JOURNAL_TONES[h % JOURNAL_TONES.length];
}
function shadeColor(hex, pct) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const ch = c => Math.max(0, Math.min(255, Math.round(pct >= 0 ? c + (255 - c) * pct : c * (1 + pct))));
    return '#' + ((1 << 24) + (ch((n >> 16) & 255) << 16) + (ch((n >> 8) & 255) << 8) + ch(n & 255)).toString(16).slice(1);
}
const JOURNAL_WAX_ICON = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.2-4.6-9.5-9C.8 8.6 2.7 5 6.2 5c2.1 0 3.4 1.1 4.3 2.4l1.5 2 1.5-2C14.4 6.1 15.7 5 17.8 5c3.5 0 5.4 3.6 3.7 7-2.3 4.4-9.5 9-9.5 9z"/></svg>';

/* ---------- 总结检索（步骤二）：关键词 + 时间 + 收藏，命中「当时的原话」也认 ---------- */
function jrHasQuery() {
    return !!(String(jrQuery || '').trim() || (jrRange && jrRange !== 'all'));
}

function jrMatchJournals(chat, journals) {
    const list = Array.isArray(journals) ? journals : [];
    const kw = String(jrQuery || '').trim();
    const range = jrRange || 'all';
    const now = Date.now();
    const days = /^\d+$/.test(range) ? parseInt(range, 10) : 0;

    let pool = list.slice();
    if (days > 0) pool = pool.filter(j => Number(j.createdAt || 0) >= now - days * 86400000);
    if (range === 'fav') pool = pool.filter(j => j.isFavorited);

    const hits = new Map();          // jid → 原话摘要
    if (!kw) return { list: pool, hits, total: list.length };

    // 先按碎片（真实原话）命中，再叠加标题/正文命中
    const fragHit = new Map();
    try {
        if (window.MemoryCore && chat) {
            (window.MemoryCore.search(chat, kw) || []).forEach(h => {
                if (h && h.frag && h.frag.jid) fragHit.set(h.frag.jid, h.snippet || '');
            });
        }
    } catch (e) { /* 检索失败不影响列表 */ }

    const terms = kw.split(/[\s,，、]+/).filter(Boolean);
    const out = pool.filter(j => {
        const t = String(j.title || '');
        const c = String(j.content || '');
        const own = terms.some(x => t.indexOf(x) >= 0 || c.indexOf(x) >= 0);
        const hasFrag = fragHit.has(j.id);
        if (hasFrag) hits.set(j.id, fragHit.get(j.id));
        return own || hasFrag;
    });
    return { list: out, hits, total: list.length, fragCount: fragHit.size };
}

function jrShowSearch(show) {
    const bar = document.getElementById('jr-search');
    if (!bar) return;
    bar.style.display = show ? '' : 'none';
    if (!show) {
        jrQuery = '';
        jrRange = 'all';
        const input = document.getElementById('jr-search-input');
        if (input) input.value = '';
        const clear = document.getElementById('jr-search-clear');
        if (clear) clear.classList.remove('show');
        bar.querySelectorAll('.jr-chip').forEach(b => b.classList.toggle('is-on', b.dataset.jrRange === 'all'));
        const meta = document.getElementById('jr-search-meta');
        if (meta) meta.textContent = '';
    }
}

function jrUpdateMeta(res) {
    const meta = document.getElementById('jr-search-meta');
    if (!meta) return;
    if (!jrHasQuery()) { meta.textContent = ''; return; }
    const n = res.list.length;
    const f = res.fragCount || 0;
    meta.innerHTML = n
        ? ('命中 <b>' + n + '</b> 篇' + (f ? ' · 其中 <b>' + f + '</b> 篇翻到了当时的原话' : ''))
        : '没有匹配的总结，换个词试试';
}

function jrBindSearch() {
    const bar = document.getElementById('jr-search');
    const input = document.getElementById('jr-search-input');
    if (!bar || !input || bar.dataset.bound === '1') return;
    bar.dataset.bound = '1';
    let timer = null;
    const fire = () => { if (typeof renderJournalList === 'function') renderJournalList(); };
    input.addEventListener('input', () => {
        jrQuery = input.value || '';
        const clear = document.getElementById('jr-search-clear');
        if (clear) clear.classList.toggle('show', !!jrQuery);
        clearTimeout(timer);
        timer = setTimeout(fire, 180);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    const clearBtn = document.getElementById('jr-search-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => {
        input.value = '';
        jrQuery = '';
        clearBtn.classList.remove('show');
        fire();
        input.focus();
    });
    bar.querySelectorAll('.jr-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            jrRange = btn.dataset.jrRange || 'all';
            bar.querySelectorAll('.jr-chip').forEach(b => b.classList.toggle('is-on', b === btn));
            fire();
        });
    });
}

document.addEventListener('DOMContentLoaded', jrBindSearch);
if (document.readyState !== 'loading') jrBindSearch();

/* 总结有变动 → 同步碎片；群聊总结顺手同步给每个群成员的共享记忆；
   开了向量记忆的角色，再顺手把新增内容在后台补算向量（不阻塞界面） */
function groupSharedCopyId(groupId, journalId) {
    return 'grpj_' + String(groupId) + '_' + String(journalId);
}

/* 群聊总结 → 每个群成员自己的 memoryJournals 副本（跨场景共享记忆）。
   只写副本，不碰角色自己的私聊总结；没有 range，不参与私聊总结进度/自动总结。 */
function syncGroupSharedMemory(group) {
    if (!group || !Array.isArray(group.members) || typeof db === 'undefined' || !db) return 0;
    const chars = Array.isArray(db.characters) ? db.characters : [];
    const memberIds = new Set(group.members.map(m => m && m.originalCharId).filter(Boolean));
    const valid = (group.memoryJournals || []).filter(j => j && j.id && !j.excluded && String(j.content || '').trim());
    const srcIds = new Set(valid.map(j => j.id));
    const prefix = '群聊·' + (group.name || '群聊') + '｜';
    const buildCopies = () => valid.map(j => {
        const copy = {
            id: groupSharedCopyId(group.id, j.id),
            title: prefix + String(j.title || '群聊总结').trim(),
            content: String(j.content || ''),
            createdAt: j.createdAt || j.ts || Date.now(),
            ts: j.ts || j.createdAt || Date.now(),
            chatId: group.id,
            chatType: 'group',
            sharedGroup: true,
            sharedGroupId: group.id,
            sharedGroupName: group.name || '群聊',
            sharedSourceJournalId: j.id,
            isFavorited: !!j.isFavorited
        };
        if (j.imp) copy.imp = Number(j.imp) || 0;
        if (j.emo) copy.emo = String(j.emo).slice(0, 12);
        if (Array.isArray(j.topics) && j.topics.length) copy.topics = j.topics.slice(0, 12);
        if (Array.isArray(j.kw) && j.kw.length) copy.kw = j.kw.slice(0, 12);
        if (j.level) copy.level = Number(j.level) || 0;
        if (j.kind) copy.kind = j.kind;
        if (j.period) copy.period = j.period;
        if (j.parentId && srcIds.has(j.parentId)) copy.parentId = groupSharedCopyId(group.id, j.parentId);
        if (Array.isArray(j.childIds) && j.childIds.length) {
            const kids = j.childIds.filter(x => srcIds.has(x)).map(x => groupSharedCopyId(group.id, x));
            if (kids.length) copy.childIds = kids;
        }
        return copy;
    });
    let changed = 0;

    // 已经不在群里、但还留着这个群副本的角色：清掉
    chars.forEach(ch => {
        if (!ch || !Array.isArray(ch.memoryJournals)) return;
        const has = ch.memoryJournals.some(j => j && j.sharedGroupId === group.id);
        if (!has || memberIds.has(ch.id)) return;
        ch.memoryJournals = ch.memoryJournals.filter(j => !(j && j.sharedGroupId === group.id));
        changed++;
        try { if (window.MemoryCore) window.MemoryCore.syncChat(ch); } catch (e) { }
    });

    // 当前成员：按群聊最新总结重建副本（删总结 / 改总结 / 删群都会跟着变）
    chars.forEach(ch => {
        if (!ch || !memberIds.has(ch.id)) return;
        const arr = Array.isArray(ch.memoryJournals) ? ch.memoryJournals : [];
        const oldCopies = arr.filter(j => j && j.sharedGroupId === group.id);
        const keep = arr.filter(j => !(j && j.sharedGroupId === group.id));
        const built = buildCopies().map(c => {
            const old = oldCopies.find(x => x && x.sharedSourceJournalId === c.sharedSourceJournalId);
            if (!old) return c;
            c.isFavorited = old.isFavorited !== undefined ? !!old.isFavorited : c.isFavorited;
            if (old.impManual || (old.metaUpdatedAt && old.metaUpdatedAt >= (c.createdAt || 0))) {
                c.imp = old.imp || 0;
                c.emo = old.emo || '';
                c.topics = Array.isArray(old.topics) ? old.topics.slice(0, 12) : [];
                c.kw = Array.isArray(old.kw) ? old.kw.slice(0, 12) : [];
                c.metaUpdatedAt = old.metaUpdatedAt;
                if (old.impManual) c.impManual = true;
            }
            return c;
        });
        if (JSON.stringify(oldCopies) === JSON.stringify(built)) return;
        ch.memoryJournals = keep.concat(built);
        changed++;
        try { if (window.MemoryCore) window.MemoryCore.syncChat(ch); } catch (e) { }
    });
    return changed;
}

function syncAllGroupSharedMemory() {
    if (typeof db === 'undefined' || !db) return 0;
    let changed = 0;
    const groups = Array.isArray(db.groups) ? db.groups : [];
    groups.forEach(g => { changed += syncGroupSharedMemory(g); });
    const gids = new Set(groups.map(g => g && g.id).filter(Boolean));
    (db.characters || []).forEach(ch => {
        if (!ch || !Array.isArray(ch.memoryJournals)) return;
        const before = ch.memoryJournals.length;
        ch.memoryJournals = ch.memoryJournals.filter(j => !(j && j.sharedGroupId && !gids.has(j.sharedGroupId)));
        if (ch.memoryJournals.length !== before) {
            changed++;
            try { if (window.MemoryCore) window.MemoryCore.syncChat(ch); } catch (e) { }
        }
    });
    return changed;
}
if (typeof window !== 'undefined') {
    window.syncGroupSharedMemory = syncGroupSharedMemory;
    window.syncAllGroupSharedMemory = syncAllGroupSharedMemory;
}

function jrMemorySync(chat) {
    if (!chat) return;
    if (Array.isArray(chat.members) && typeof syncGroupSharedMemory === 'function') {
        try { syncGroupSharedMemory(chat); } catch (e) { }
    }
    if (!window.MemoryCore) return;
    try { window.MemoryCore.syncChat(chat); } catch (e) { }
    try {
        if (window.MemoryCore.getMode(chat) === 'traditional') return;
        if (typeof window.MemoryCore.embCfg !== 'function' || !window.MemoryCore.embCfg()) return;
        window.MemoryCore.vectorizeChat(chat)
            .then(() => { if (typeof saveData === 'function') saveData(); })
            .catch(() => { });
    } catch (e) { }
}

function renderJournalList() {
    const container = document.getElementById('journal-list-container');
    const placeholder = document.getElementById('no-journals-placeholder');
    container.innerHTML = '';

    // 换了角色/群聊时重置月份视图
    if (odLastChatId !== currentChatId) {
        odLastChatId = currentChatId;
        odCurrentMonth = null;
    }

    // 换角色/换群：搜索条件跟着清空，别把上一个角色的搜索带过来
    const _chatKey = String(currentChatId) + '|' + String(currentChatType);
    if (jrSearchChatId !== _chatKey) {
        jrSearchChatId = _chatKey;
        jrQuery = '';
        jrRange = 'all';
        const _si = document.getElementById('jr-search-input');
        if (_si) _si.value = '';
        const _sc = document.getElementById('jr-search-clear');
        if (_sc) _sc.classList.remove('show');
        const _sb = document.getElementById('jr-search');
        if (_sb) _sb.querySelectorAll('.jr-chip').forEach(b => b.classList.toggle('is-on', b.dataset.jrRange === 'all'));
        const _sm = document.getElementById('jr-search-meta');
        if (_sm) _sm.textContent = '';
    }

    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const journals = chat ? chat.memoryJournals : [];
    const diaries = chat ? odDiaryStore(chat) : []; // 日记（书架）用独立数据，不与总结混用

    // 更新标题和按钮显示
    const bindBtn = document.getElementById('bind-journal-worldbook-btn');
    const title = document.querySelector('#memory-journal-screen .title');

    if (currentChatType === 'group') {
        const screenEl0 = document.getElementById('memory-journal-screen');
        if (screenEl0) screenEl0.classList.toggle('od-mode', false);
        const actionGroup0 = document.querySelector('#memory-journal-screen .action-btn-group');
        if (actionGroup0) actionGroup0.style.display = ''; // 群聊智能总结保留右上角按钮
        const odActions0 = document.getElementById('od-char-actions');
        if (odActions0) odActions0.style.display = 'none';
        const switchBtn0 = document.getElementById('journal-switch-char-btn');
        if (switchBtn0) switchBtn0.style.display = 'none'; // 群聊总结就是本群的，不能切换
        if (bindBtn) bindBtn.style.display = '';
        const fabEl0 = document.getElementById('journal-fab');
        if (fabEl0) fabEl0.style.display = 'block'; // FAB 是总结操作（手动添加/多选/合并），总结页要放
        if (title) { title.style.display = ''; title.textContent = '智能总结'; }
        if (placeholder) {
            placeholder.innerHTML = '<p>还没有总结哦~</p>';
        }
        jrShowSearch(true);
        const resG = jrMatchJournals(chat, journals);
        jrUpdateMeta(resG);
        if (placeholder && jrHasQuery() && !resG.list.length) placeholder.innerHTML = '<p>没找到相关总结</p>';
        renderJournalCards(container, resG.list, placeholder, resG.hits);
        return;
    }

    // 私聊分三路：
    // ① 从聊天功能栏「总结」进来 → 总结/日记卡片页（iOS 液态玻璃风），标题与右上角按钮齐全
    // ② 从聊天功能栏「日记」进来 → 这个角色的 Our Diaries 书架 + 右上角笔（写日记/设置）
    // ③ 从日记 App 进来 → Our Diaries 书架（浅蓝灰底，右上角写日记 + 设置照常显示）
    if (odDiaryView && !odFromDiaryApp) {
        jrShowSearch(false);
        const screenElD = document.getElementById('memory-journal-screen');
        if (screenElD) screenElD.classList.toggle('od-mode', true);
        const actionGroupD = document.querySelector('#memory-journal-screen .action-btn-group');
        if (actionGroupD) actionGroupD.style.display = 'none';
        if (title) title.style.display = 'none';
        if (bindBtn) bindBtn.style.display = 'none';
        const fabElD = document.getElementById('journal-fab');
        if (fabElD) fabElD.style.display = 'none'; // FAB 是总结操作，日记页不放
        const odActionsD = document.getElementById('od-char-actions');
        if (odActionsD) odActionsD.style.display = 'flex'; // CSS 默认 display:none，这里要显式打开
        const switchBtnD = document.getElementById('journal-switch-char-btn');
        if (switchBtnD) switchBtnD.style.display = 'none';
        if (placeholder) {
            placeholder.innerHTML = '<p>还没有日记哦~</p>';
        }
        if (!diaries || diaries.length === 0) {
            odCurrentMonth = null;
            if (placeholder) placeholder.style.display = 'block';
            return;
        }
        if (placeholder) placeholder.style.display = 'none';
        if (odCurrentMonth) renderDiaryMonthView(container, diaries);
        else renderDiaryBookshelf(container, chat, diaries);
        return;
    }

    if (!odFromDiaryApp) {
        odCurrentMonth = null; // 功能栏入口永远从总结列表页开始
        const screenEl1 = document.getElementById('memory-journal-screen');
        if (screenEl1) screenEl1.classList.toggle('od-mode', false);
        const actionGroup1 = document.querySelector('#memory-journal-screen .action-btn-group');
        if (actionGroup1) actionGroup1.style.display = '';
        const odActions1 = document.getElementById('od-char-actions');
        if (odActions1) odActions1.style.display = 'none'; // 总结页不放日记功能（写日记/日记设置不属于总结）
        const switchBtn1 = document.getElementById('journal-switch-char-btn');
        if (switchBtn1) switchBtn1.style.display = 'none'; // 从聊天功能栏进入就是当前角色的总结，不能切换角色
        if (bindBtn) bindBtn.style.display = '';
        const fabEl1 = document.getElementById('journal-fab');
        if (fabEl1) fabEl1.style.display = 'block'; // FAB 是总结操作，总结页要放
        if (title) { title.style.display = ''; title.textContent = '总结'; }
        if (placeholder) {
            placeholder.innerHTML = '<p>还没有总结哦~</p>';
        }
        jrShowSearch(true);
        const resP = jrMatchJournals(chat, journals);
        jrUpdateMeta(resP);
        if (placeholder && jrHasQuery() && !resP.list.length) placeholder.innerHTML = '<p>没找到相关总结</p>';
        renderJournalCards(container, resP.list, placeholder, resP.hits);
        return;
    }

    // Our Diaries 书架（日记 App 入口）：隐藏顶栏标题，换浅蓝灰底；当前角色也显示写日记 + 设置
    jrShowSearch(false);
    const screenEl = document.getElementById('memory-journal-screen');
    if (screenEl) screenEl.classList.toggle('od-mode', true);
    const actionGroup = document.querySelector('#memory-journal-screen .action-btn-group');
    if (actionGroup) actionGroup.style.display = 'none';
    if (title) title.style.display = 'none';
    const odActions = document.getElementById('od-char-actions');
    if (odActions) odActions.style.display = 'flex';
    const fabElA = document.getElementById('journal-fab');
    if (fabElA) fabElA.style.display = 'none'; // FAB 是总结操作，日记 App 书架不放
    if (placeholder) {
        placeholder.innerHTML = '<p>还没有日记哦~</p>';
    }

    if ((!diaries || diaries.length === 0)) {
        if (placeholder) placeholder.style.display = 'block';
        return;
    }
    if (placeholder) placeholder.style.display = 'none';

    if (!odCurrentMonth) {
        renderDiaryBookshelf(container, chat, diaries);
    } else {
        renderDiaryMonthView(container, diaries);
    }
}

/* ---------- Our Diaries 书架 ---------- */
const OD_MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const OD_MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

// 封面配色（换封面循环）：布面底色 / 格纹亮色 / 细线 / 维希格 / 书脊 / 缝线 / 丝带 / 手写小字 / 纹样
const OD_PALETTES = [
    { pattern: 'plaid', base: '#b7b28a', cover: '#b7b28a', light: 'rgba(249,245,218,.52)', line: 'rgba(126,118,80,.28)', spine: '#4f4938', stitch: '#bfa961', ribbon: '#d2ad6d', brand: '#8c7a4a' },
    { pattern: 'gingham', base: '#f2dfe4', cover: '#f2dfe4', gingham: 'rgba(164,118,140,.28)', spine: '#59404f', stitch: '#bfa25f', ribbon: '#a87792', brand: '#86566d' },
    { pattern: 'plaid', base: '#a9c2df', cover: '#a9c2df', light: 'rgba(238,247,255,.50)', line: 'rgba(88,120,160,.28)', spine: '#3f516e', stitch: '#c0a96f', ribbon: '#e6c69c', brand: '#567193' },
    { pattern: 'plaid', base: '#f5d07d', cover: '#f5d07d', light: 'rgba(255,247,213,.52)', line: 'rgba(220,158,84,.26)', spine: '#4b3628', stitch: '#b99c4d', ribbon: '#e8ae5f', brand: '#9b7a3e' },
    { pattern: 'gingham', base: '#f5dfd6', cover: '#f5dfd6', gingham: 'rgba(211,116,134,.33)', spine: '#653641', stitch: '#b89a4c', ribbon: '#f2b6c3', brand: '#8b4b58' },
    { pattern: 'gingham', base: '#dceee6', cover: '#dceee6', gingham: 'rgba(106,166,148,.30)', spine: '#355548', stitch: '#bfa864', ribbon: '#e2a6b7', brand: '#4f7d6d' },
    { pattern: 'leopard', base: '#b98246', cover: '#b98246', spine: '#462525', stitch: '#e7a3b8', ribbon: '#e06ba8', brand: '#fff6ec' }
];

function odCoverIdx(chat, ym) {
    if (!chat.diaryCovers) chat.diaryCovers = {};
    const idx = parseInt(chat.diaryCovers[ym], 10);
    return isNaN(idx) ? 0 : idx % OD_PALETTES.length;
}

function odBookHTML(ym, paletteIdx) {
    const [y, m] = ym.split('-').map(n => parseInt(n, 10));
    const p = OD_PALETTES[paletteIdx % OD_PALETTES.length];
    const leoHTML = p.pattern === 'leopard' ? `
                <span class="od-bk-leo-stitch"></span>
                <span class="od-bk-daily"><i>DAILY</i></span>
                <span class="od-book-elastics"><i></i><i></i></span>
                <svg class="od-book-heart" viewBox="0 0 32 28" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <defs>
                        <linearGradient id="odHeartG-${ym}" x1="0" y1="0" x2=".9" y2="1">
                            <stop offset="0" stop-color="#ffe4ed"/><stop offset=".45" stop-color="#fcc0d1"/><stop offset="1" stop-color="#ee9bb3"/>
                        </linearGradient>
                        <linearGradient id="odHeartIn-${ym}" x1="0" y1="0" x2=".9" y2="1">
                            <stop offset="0" stop-color="#ffd2de"/><stop offset="1" stop-color="#f5a9be"/>
                        </linearGradient>
                    </defs>
                    <path d="M16 26 C12.5 23 2 16.8 2 9.4 C2 5 5.3 2.2 9.3 2.2 C12.2 2.2 14.7 3.8 16 5.8 C17.3 3.8 19.8 2.2 22.7 2.2 C26.7 2.2 30 5 30 9.4 C30 16.8 19.5 23 16 26 Z" fill="url(#odHeartG-${ym})" stroke="#e58fa8" stroke-width=".55"/>
                    <path d="M4.6 9.6 C4.4 6.6 6.8 4 9.6 3.8" fill="none" stroke="#fff" stroke-width="1.15" stroke-linecap="round" opacity=".42"/>
                    <path d="M21.6 3.8 C24.2 4 26.5 5.8 27.3 8.3" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity=".3"/>
                    <path d="M16 26 C12.5 23 2 16.8 2 9.4 C2 5 5.3 2.2 9.3 2.2 C12.2 2.2 14.7 3.8 16 5.8 C17.3 3.8 19.8 2.2 22.7 2.2 C26.7 2.2 30 5 30 9.4 C30 16.8 19.5 23 16 26 Z" fill="none" stroke="#a94a63" stroke-width=".95" stroke-linecap="round" stroke-dasharray="0.01 3.9" transform="translate(16 14.4) scale(.9) translate(-16 -14.4)" opacity=".85"/>
                    <path d="M16 23.2 C13 20.6 5.3 15.6 5.3 10.3 C5.3 7 7.6 5.1 10.3 5.1 C12.7 5.1 14.7 6.5 16 8.3 C17.3 6.5 19.3 5.1 21.7 5.1 C24.4 5.1 26.7 7 26.7 10.3 C26.7 15.6 19 20.6 16 23.2 Z" fill="url(#odHeartIn-${ym})" stroke="#dd8fa6" stroke-width=".75"/>
                    <path d="M16 23.2 C13 20.6 5.3 15.6 5.3 10.3 C5.3 7 7.6 5.1 10.3 5.1 C12.7 5.1 14.7 6.5 16 8.3 C17.3 6.5 19.3 5.1 21.7 5.1 C24.4 5.1 26.7 7 26.7 10.3 C26.7 15.6 19 20.6 16 23.2 Z" fill="none" stroke="#a94a63" stroke-width=".9" stroke-linecap="round" stroke-dasharray="0.01 3.25" transform="translate(16 14) scale(.9) translate(-16 -14)" opacity=".85"/>
                    <g transform="rotate(-6 16 10.8)">
                        <rect x="10.6" y="8.6" width="10.4" height="4.4" rx="2.2" fill="#5a2d26" stroke="#3a1914" stroke-width=".5"/>
                        <rect x="12.4" y="9.9" width="6.8" height="1.9" rx=".95" fill="#7fc76c" stroke="#44843f" stroke-width=".35"/>
                        <path d="M13 10.2 H18.6" stroke="#b8e8a8" stroke-width=".5" stroke-linecap="round" opacity=".85"/>
                    </g>
                    <g transform="rotate(6 16 17.2)">
                        <rect x="10.8" y="15" width="10.4" height="4.4" rx="2.2" fill="#5a2d26" stroke="#3a1914" stroke-width=".5"/>
                        <rect x="12.6" y="16.3" width="6.8" height="1.9" rx=".95" fill="#7fc76c" stroke="#44843f" stroke-width=".35"/>
                        <path d="M13.2 16.6 H18.8" stroke="#b8e8a8" stroke-width=".5" stroke-linecap="round" opacity=".85"/>
                    </g>
                </svg>` : '';
    return `
        <div class="od-book" data-ym="${ym}" data-od-pattern="${p.pattern}" aria-label="${y}年${m}月" style="--od-c:${p.cover}; --od-base:${p.base}; --od-light:${p.light || 'rgba(255,255,255,.6)'}; --od-line:${p.line || 'rgba(0,0,0,.2)'}; --od-gingham:${p.gingham || 'rgba(0,0,0,0)'}; --od-spine:${p.spine}; --od-stitch:${p.stitch}; --od-ribbon:${p.ribbon}; --od-brand:${p.brand};">
            <div class="od-book-cover">
                <span class="od-bk-grain"></span>${leoHTML}
                <div class="od-book-label">
                    <div class="od-bk-en">${OD_MONTH_CN[m - 1]}</div>
                    <div class="od-bk-lines"><i></i><i></i><i></i></div>
                </div>
                <div class="od-book-strap"><span class="od-bk-grain"></span><span class="od-book-btndot"></span></div>
                <div class="od-bk-brand">tinytype</div>
            </div>
            <div class="od-book-pages"></div>
            <div class="od-book-ribbon"></div>
        </div>`;
}

function renderDiaryBookshelf(container, chat, journals) {
    // 按年-月分组
    const byMonth = {};
    journals.forEach(j => {
        const d = new Date(j.createdAt);
        if (isNaN(d.getTime())) return;
        const ym = `${d.getFullYear()}-${d.getMonth() + 1}`;
        (byMonth[ym] = byMonth[ym] || []).push(j);
    });

    const ymKeys = Object.keys(byMonth).sort((a, b) => {
        const [ay, am] = a.split('-').map(Number), [by2, bm] = b.split('-').map(Number);
        return (by2 - ay) || (bm - am); // 年月均倒序
    });
    if (!ymKeys.length) return;

    const years = {};
    ymKeys.forEach(ym => { const y = ym.split('-')[0]; (years[y] = years[y] || []).push(ym); });

    const page = document.createElement('div');
    page.className = 'od-page';
    let html = '';

    Object.keys(years).sort((a, b) => b - a).forEach(y => {
        html += `
        <div class="od-tl">
            <div class="od-year">${y}</div>
            <div class="od-months">`;
        years[y].forEach(ym => {
            const items = byMonth[ym];
            const m = parseInt(ym.split('-')[1], 10);
            const latest = items.reduce((acc, j) => j.createdAt > acc ? j.createdAt : acc, 0);
            const ld = new Date(latest);
            const pIdx = odCoverIdx(chat, ym);
            html += `
            <div class="od-month-row">
                <div class="od-month-label">${OD_MONTH_CN[m - 1]}</div>
                <div class="od-book-col">${odBookHTML(ym, pIdx)}</div>
                <div class="od-info">
                    <div class="od-info-count">${items.length} 篇日记</div>
                </div>
            </div>`;
        });
        html += `</div></div>`;
    });

    page.innerHTML = html;
    container.appendChild(page);
}

/* 平铺卡片列表（群聊「智能总结」/ 多选模式共用） */
function renderJournalCards(container, journals, placeholder, hits) {
    let isShowingLoading = false;
    // 恢复生成状态卡片
    if (typeof isGenerating !== 'undefined' && isGenerating && generatingChatId === currentChatId) {
        const loadingCard = document.createElement('li');
        loadingCard.className = 'journal-card generating';
        loadingCard.id = 'journal-generating-card';
        loadingCard.innerHTML = `
            <div class="spinner"></div>
            <div class="text">正在${currentChatType === 'group' ? '总结群聊' : '生成总结'}...</div>
        `;
        container.appendChild(loadingCard);
        isShowingLoading = true;
    }

    // 只渲染「聊天区间总结」；线下「此时此刻」写进来的条目没有 range，留给记忆 App 的全域搜索看
    const list = [...(journals || [])].filter(j => j && j.range);

    if ((!list.length) && !isShowingLoading) {
        if (placeholder) placeholder.style.display = 'block';
        return;
    }
    if (placeholder) placeholder.style.display = 'none';

    const sortedJournals = list.sort((a, b) => a.createdAt - b.createdAt);
    sortedJournals.forEach(j => container.appendChild(buildJournalCard(j, {
        hit: (hits && hits.get) ? hits.get(j.id) : ''
    })));
}

function renderDiaryMonthView(container, journals) {
    // 全部日记（多选管理模式）沿用旧卡片列表，勾选框才有卡片可挂
    if (odCurrentMonth === 'ALL') {
        const barOld = document.createElement('div');
        barOld.className = 'od-month-view';
        barOld.innerHTML = `
            <div class="od-month-caption">全部日记</div>`;
        const listOld = document.createElement('ul');
        listOld.className = 'list-container';
        listOld.style.cssText = 'padding:0;margin:0;background:none;';
        [...journals].sort((a, b) => a.createdAt - b.createdAt).forEach(j => listOld.appendChild(buildJournalCard(j, { hideFavorite: true })));
        barOld.appendChild(listOld);
        container.appendChild(barOld);
        return;
    }

    const [y, m] = odCurrentMonth.split('-').map(Number);
    const items = journals.filter(j => {
        const d = new Date(j.createdAt);
        return d.getFullYear() === y && d.getMonth() + 1 === m;
    }).sort((a, b) => a.createdAt - b.createdAt); // 旧 → 新，时间流自上而下

    const bar = document.createElement('div');
    bar.className = 'od-month-view';
    // 左上角已有返回箭头，不再放「返回书架」按钮
    bar.innerHTML = `
        <div class="od-month-caption">${OD_MONTH_CN[m - 1]} · ${y}</div>`;

    const tl = document.createElement('div');
    tl.className = 'od-timeline';
    items.forEach(j => {
        const d = new Date(j.createdAt);
        const styleIdx = odEntryStyle(j.id);
        const row = document.createElement('div');
        row.className = 'od-entry-row';
        row.innerHTML = `
            <div class="od-entry-date">
                <div class="ode-day">${pad(d.getDate())}</div>
                <div class="ode-mon">${OD_MONTH_CN[m - 1]}</div>
            </div>`;
        row.appendChild(buildOdEntryCard(j, styleIdx, false));
        tl.appendChild(row);
    });

    bar.appendChild(tl);
    container.appendChild(bar);
}

/* ---------- 三种 uiverse 卡片样式（按日记 id 稳定随机） ---------- */
function odEntryStyle(id) {
    let h = 0;
    const s = String(id || '');
    for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
    return h % 3; // 0=横线信纸 1=灰底硬影 2=白卡三彩点
}

function buildOdEntryCard(journal, styleIdx, full) {
    const card = document.createElement('li');
    const cls = ['odc-note', 'odc-gray', 'odc-dots'][styleIdx % 3];
    card.className = 'od-entry-card ' + cls + (full ? ' od-full' : '');
    card.dataset.id = journal.id;
    card.dataset.style = styleIdx % 3;

    const d = new Date(journal.createdAt);
    const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const rawContent = String(journal.content || '');
    const preview = full ? rawContent : odDiarySlicePreview(rawContent, 120);

    card.innerHTML = `
        <div class="odc-toprow">
            <span class="odc-date-chip">${dateStr}</span>
        </div>
        <div class="odc-title"></div>
        <div class="odc-body"></div>`;
    // 防注入：正文转义后渲染，三个表情标记显示成手绘小图标
    card.querySelector('.odc-title').textContent = journal.title || '无标题';
    card.querySelector('.odc-body').innerHTML = odRenderDiaryTextHTML(preview);

    // 点击直接绑在卡片元素上（iOS WKWebView 对纯 li/div 的事件委托不可靠）
    if (!full) {
        card.setAttribute('role', 'button');
        card.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const chat2 = (currentChatType === 'private')
                ? db.characters.find(c => c.id === currentChatId)
                : db.groups.find(g => g.id === currentChatId);
            const journal2 = chat2 ? odDiaryStore(chat2).find(j => j.id === card.dataset.id) : null;
            if (journal2) {
                odOpenEntryModal(journal2, styleIdx % 3, card);
            }
        });
    }
    return card;
}

/* ---------- 每篇日记的信纸壁纸：预设库 + 应用 ---------- */
function odPaperPresets() {
    if (!Array.isArray(db.diaryPaperPresets)) db.diaryPaperPresets = [];
    return db.diaryPaperPresets;
}

/* 详情卡背景：有壁纸就整卡铺图（文字照常印在上面），没有就保持原样（默认白信纸） */
function applyOdPaperBackground(card, journal) {
    if (!card) return;
    if (journal && journal.paperImg) {
        card.style.backgroundImage = 'url("' + journal.paperImg + '")';
        card.style.backgroundSize = 'cover';
        card.style.backgroundPosition = 'center';
        card.style.backgroundRepeat = 'no-repeat';
    } else {
        card.style.backgroundImage = '';
        card.style.backgroundSize = '';
        card.style.backgroundPosition = '';
        card.style.backgroundRepeat = '';
    }
}

/* CSS 样式预设库 */
function odPaperCssPresets() {
    if (!Array.isArray(db.diaryPaperCssPresets)) db.diaryPaperCssPresets = [];
    return db.diaryPaperCssPresets;
}

/* 日记详情卡的 CSS 美化代码：打开弹层时注入，关闭时移除 */
let odPaperCssStyleEl = null;
function applyOdPaperCss(css) {
    if (!odPaperCssStyleEl || !odPaperCssStyleEl.isConnected) {
        odPaperCssStyleEl = document.createElement('style');
        odPaperCssStyleEl.id = 'od-paper-css-style';
        document.head.appendChild(odPaperCssStyleEl);
    }
    odPaperCssStyleEl.textContent = css || '';
}
function clearOdPaperCss() {
    if (odPaperCssStyleEl) { odPaperCssStyleEl.remove(); odPaperCssStyleEl = null; }
}

/* 日记正文文字大小（px）：db.journalFontSize 全局生效，只作用于阅读视图 */
let odFontSizeStyleEl = null;
function applyJournalFontSize(px) {
    const size = Math.min(24, Math.max(12, Number(px) || 14));
    if (!odFontSizeStyleEl || !odFontSizeStyleEl.isConnected) {
        odFontSizeStyleEl = document.createElement('style');
        odFontSizeStyleEl.id = 'od-font-size-style';
        document.head.appendChild(odFontSizeStyleEl);
    }
    // 标题按默认 16.5/14 的比例跟随正文缩放
    odFontSizeStyleEl.textContent =
        '.od-entry-zoom .odc-title { font-size: ' + (size * 1.18).toFixed(1) + 'px; }' +
        '.od-entry-zoom .odc-body { font-size: ' + size + 'px; }';
}

/* 日记阅读翻页方式：'scroll' 上滑查看 / 'page' 左右翻页（右下角下一页，左下角上一页）。
   翻页模式把正文按卡片可视高度量成若干页，用隐藏溢出 + 翻页按钮切换 */
function odSetupPageMode(zoomCard, journal) {
    if (!zoomCard) return;
    const body = zoomCard.querySelector('.odc-body');
    if (!body) return;
    zoomCard.querySelectorAll('.od-page-nav, .od-page-indicator').forEach(el => el.remove());
    zoomCard.classList.remove('od-paged');
    const fullText = String((journal && journal.content) || '');
    if (db.journalPageMode !== 'page' || !fullText) {
        body.innerHTML = odRenderDiaryTextHTML(fullText);
        return;
    }
    zoomCard.classList.add('od-paged');

    // 量页：二分找当前页能放下的最大单位数。表情标记算一个单位，不把一个表情从中间切断
    const units = odDiarySplitUnits(fullText);
    const hasEmote = /\{\{\s*(生气|黑线|困|感叹号|问号)\s*\}\}/.test(fullText);
    const pages = [];
    let start = 0;
    while (start < units.length) {
        const restLen = units.length - start;
        let lo = 1, hi = restLen, fit = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const chunk = units.slice(start, start + mid).join('');
            if (hasEmote) body.innerHTML = odRenderDiaryTextHTML(chunk);
            else body.textContent = chunk;
            if (body.scrollHeight <= body.clientHeight + 1) { fit = mid; lo = mid + 1; }
            else hi = mid - 1;
        }
        if (!fit) fit = 1; // 单个字符都放不下时兜底，防死循环
        pages.push(units.slice(start, start + fit).join(''));
        start += fit;
    }

    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'od-page-nav od-page-prev';
    prev.setAttribute('aria-label', '上一页');
    prev.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'od-page-nav od-page-next';
    next.setAttribute('aria-label', '下一页');
    next.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
    const indicator = document.createElement('div');
    indicator.className = 'od-page-indicator';
    let idx = 0;
    const show = (i) => {
        idx = Math.max(0, Math.min(pages.length - 1, i));
        body.innerHTML = odRenderDiaryTextHTML(pages[idx]);
        indicator.textContent = (idx + 1) + ' / ' + pages.length;
        prev.classList.toggle('disabled', idx === 0);
        next.classList.toggle('disabled', idx === pages.length - 1);
    };
    prev.addEventListener('click', (ev) => { ev.stopPropagation(); show(idx - 1); });
    next.addEventListener('click', (ev) => { ev.stopPropagation(); show(idx + 1); });
    zoomCard.appendChild(prev);
    zoomCard.appendChild(next);
    zoomCard.appendChild(indicator);
    if (pages.length <= 1) {
        prev.classList.add('od-page-hide');
        next.classList.add('od-page-hide');
    }
    show(0);
}

/* 保存预设时弹出的命名输入弹窗：确认返回名字（空串用默认名），取消返回 null */
function odPaperNamePrompt(defaultName) {
    return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'od-paper-confirm-overlay';
        overlay.innerHTML = `
            <div class="od-paper-confirm" role="dialog" aria-modal="true">
                <p class="odpc-msg">给这个预设起个名字</p>
                <input type="text" class="odpn-input" maxlength="12" placeholder="预设名">
                <div class="odpc-btns">
                    <button type="button" class="odpc-cancel">取消</button>
                    <button type="button" class="odpc-del odpc-save">保存</button>
                </div>
            </div>`;
        const input = overlay.querySelector('.odpn-input');
        input.value = defaultName || '';
        document.body.appendChild(overlay);
        const done = (val) => {
            overlay.classList.remove('open');
            setTimeout(() => overlay.remove(), 180);
            resolve(val);
        };
        overlay.querySelector('.odpc-cancel').addEventListener('click', () => done(null));
        overlay.querySelector('.odpc-save').addEventListener('click', () => done((input.value || '').trim()));
        overlay.addEventListener('click', (e) => { if (e.target === overlay) done(null); });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done((input.value || '').trim()); });
        requestAnimationFrame(() => {
            overlay.classList.add('open');
            input.focus();
            input.select();
        });
    });
}

/* 自定义确认弹窗：iOS WebView 会吞掉原生 confirm，预设删除走自定义弹层 */
function odPaperConfirm(message) {
    return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'od-paper-confirm-overlay';
        overlay.innerHTML = `
            <div class="od-paper-confirm" role="alertdialog" aria-modal="true">
                <p class="odpc-msg"></p>
                <div class="odpc-btns">
                    <button type="button" class="odpc-cancel">取消</button>
                    <button type="button" class="odpc-del">删除</button>
                </div>
            </div>`;
        overlay.querySelector('.odpc-msg').textContent = message;
        document.body.appendChild(overlay);
        const done = (val) => {
            overlay.classList.remove('open');
            setTimeout(() => overlay.remove(), 180);
            resolve(val);
        };
        overlay.querySelector('.odpc-cancel').addEventListener('click', () => done(false));
        overlay.querySelector('.odpc-del').addEventListener('click', () => done(true));
        overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
        requestAnimationFrame(() => overlay.classList.add('open'));
    });
}

/* 换背景弹窗：加号添加图片壁纸 / CSS 预设 + 预设列表 + 文字大小 */
function odOpenPaperModal(journal, zoomCard) {
    if (document.querySelector('.od-paper-overlay')) return;

    const overlay = document.createElement('div');
    overlay.className = 'od-paper-overlay';
    const sheet = document.createElement('div');
    sheet.className = 'od-paper-sheet';
    sheet.innerHTML = `
        <div class="odp-grabber"></div>
        <div class="odp-head">
            <button type="button" class="odp-add-btn" aria-label="添加设置">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            </button>
            <h3 class="odp-title">日记背景</h3>
            <button type="button" class="odp-manage">管理</button>
            <div class="odp-add-menu" hidden>
                <button type="button" class="odp-add-opt" data-type="img">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                    图片壁纸
                </button>
                <button type="button" class="odp-add-opt" data-type="css">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/></svg>
                    CSS 样式
                </button>
            </div>
        </div>
        <div class="odp-panel odp-panel-img" hidden>
            <div class="odp-preset-row">
                <span class="odp-preset-label">预设</span>
                <button type="button" class="odp-dd-btn" data-dd="img"></button>
                <button type="button" class="odp-preset-save" data-save="img">保存为预设</button>
            </div>
            <div class="odp-dd-list" data-list="img" hidden></div>
            <div class="odp-img-preview" hidden><img alt=""></div>
        </div>
        <div class="odp-panel odp-panel-css" hidden>
            <div class="odp-preset-row">
                <span class="odp-preset-label">预设</span>
                <button type="button" class="odp-dd-btn" data-dd="css"></button>
                <button type="button" class="odp-preset-save" data-save="css">保存为预设</button>
            </div>
            <div class="odp-dd-list" data-list="css" hidden></div>
            <textarea class="odp-css-input" rows="5" placeholder="输入 CSS 美化代码。可用选择器：.od-entry-zoom（卡片）、.odc-title（标题）、.odc-body（正文）"></textarea>
        </div>
        <div class="odp-size-row">
            <span class="odp-size-label">文字大小</span>
            <input type="range" class="odp-size-slider" min="12" max="24" step="1">
            <span class="odp-size-val"></span>
        </div>
        <div class="odp-page-row">
            <span class="odp-size-label">翻页方式</span>
            <div class="odp-page-opts">
                <button type="button" class="odp-page-opt" data-mode="scroll">上滑查看</button>
                <button type="button" class="odp-page-opt" data-mode="page">左右翻页</button>
            </div>
        </div>
        <div class="odp-foot">
            <button type="button" class="odp-cancel">取消</button>
            <button type="button" class="odp-ok">确定</button>
        </div>
        <input type="file" accept="image/*" class="odp-file" hidden>`;
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);

    const fileInput = sheet.querySelector('.odp-file');
    const cssInput = sheet.querySelector('.odp-css-input');
    const panelImg = sheet.querySelector('.odp-panel-img');
    const panelCss = sheet.querySelector('.odp-panel-css');
    const addBtn = sheet.querySelector('.odp-add-btn');
    const addMenu = sheet.querySelector('.odp-add-menu');
    const sizeSlider = sheet.querySelector('.odp-size-slider');
    const sizeVal = sheet.querySelector('.odp-size-val');
    const imgPreview = sheet.querySelector('.odp-img-preview');

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    let manageMode = false;
    let activePanel = null; // 'img' | 'css' | null
    let sizeValNum = Math.min(24, Math.max(12, Number(db.journalFontSize) || 14));

    // 图片选中项：默认 / 预设 id / ''（用了不在库里的图）
    let selImgId = 'default';
    if (journal.paperImg) {
        const hit = odPaperPresets().find(p => p.img === journal.paperImg);
        selImgId = hit ? hit.id : '';
    }
    // CSS 选中项：''（无 CSS）/ 预设 id / 'custom'（当前用了不在库里的 CSS）
    let selCssId = '';
    if (journal.paperCss) {
        const hit = odPaperCssPresets().find(p => p.css === journal.paperCss);
        selCssId = hit ? hit.id : 'custom';
    }

    /* ---------- 预设下拉（图片壁纸 / CSS 样式共用） ---------- */
    function ddItems(type) {
        if (type === 'img') {
            const items = [{ id: 'default', name: '默认' }];
            odPaperPresets().forEach(p => items.push({ id: p.id, name: p.name || '壁纸' }));
            if (selImgId === '' && journal.paperImg) items.push({ id: 'custom', name: '当前图片' });
            return items;
        }
        const items = [{ id: 'none', name: '无 CSS' }];
        odPaperCssPresets().forEach(p => items.push({ id: p.id, name: p.name || '样式' }));
        if (selCssId === '' && journal.paperCss) items.push({ id: 'custom', name: '当前 CSS' });
        return items;
    }

    // ''（用了不在库里的图/CSS）在下拉里映射成「当前」项，否则落在默认/无 CSS
    function ddSelectedId(type) {
        const sel = type === 'img' ? selImgId : selCssId;
        if (sel) return sel;
        if (type === 'img') return journal.paperImg ? 'custom' : 'default';
        return journal.paperCss ? 'custom' : 'none';
    }

    function renderDd(type) {
        const btn = sheet.querySelector('.odp-dd-btn[data-dd="' + type + '"]');
        const list = sheet.querySelector('.odp-dd-list[data-list="' + type + '"]');
        if (!btn || !list) return;
        const items = ddItems(type);
        const selId = ddSelectedId(type);
        const cur = items.find(i => i.id === selId) || items[0];
        btn.innerHTML = '<span class="odp-dd-name">' + esc(cur.name) + '</span>' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
        list.innerHTML = items.map(i => {
            const del = manageMode && i.id !== 'default' && i.id !== 'none' && i.id !== 'custom';
            const isSel = i.id === selId;
            const check = (!del && isSel)
                ? '<svg class="odp-dd-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
                : '';
            const badge = del ? '<span class="odp-del-badge">×</span>' : '';
            return '<button type="button" class="odp-dd-item' + (isSel ? ' sel' : '') + '" data-id="' + esc(i.id) + '">' +
                '<span class="odp-dd-item-name">' + esc(i.name) + '</span>' + check + badge + '</button>';
        }).join('');
    }

    function closeDdLists() {
        sheet.querySelectorAll('.odp-dd-list').forEach(l => { l.hidden = true; });
    }

    function updateImgPreview() {
        const cur = ddItems('img').find(i => i.id === ddSelectedId('img'));
        let img = null;
        if (cur && cur.id === 'custom') img = journal.paperImg;
        if (cur && cur.id !== 'default' && cur.id !== 'custom') {
            const p = odPaperPresets().find(x => x.id === cur.id);
            img = p ? p.img : null;
        }
        if (img) {
            imgPreview.hidden = false;
            imgPreview.querySelector('img').src = img;
        } else {
            imgPreview.hidden = true;
        }
    }

    sheet.querySelectorAll('.odp-dd-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const type = btn.dataset.dd;
            const list = sheet.querySelector('.odp-dd-list[data-list="' + type + '"]');
            const willOpen = list.hidden;
            closeDdLists();
            addMenu.hidden = true;
            if (willOpen) renderDd(type);
            list.hidden = !willOpen;
        });
    });

    sheet.querySelectorAll('.odp-dd-list').forEach(list => {
        list.addEventListener('click', async (e) => {
            const badge = e.target.closest('.odp-del-badge');
            const item = e.target.closest('.odp-dd-item');
            if (!item) return;
            const type = list.dataset.list;
            const id = item.dataset.id;
            if (badge) {
                if (!(await odPaperConfirm(type === 'img' ? '删除这个壁纸预设？已设置该壁纸的日记不受影响。' : '删除这个 CSS 预设？已设置该样式的日记不受影响。'))) return;
                const presetList = type === 'img' ? odPaperPresets() : odPaperCssPresets();
                const idx = presetList.findIndex(p => p.id === id);
                if (idx >= 0) presetList.splice(idx, 1);
                await saveData();
                if (type === 'img') {
                    if (selImgId === id) selImgId = 'default';
                    renderDd('img');
                    updateImgPreview();
                } else {
                    if (selCssId === id) selCssId = 'none';
                    renderDd('css');
                }
                if (typeof showToast === 'function') showToast((type === 'img' ? '壁纸' : 'CSS') + '预设已删除');
                return;
            }
            if (type === 'img') {
                selImgId = id === 'custom' ? '' : id;
                updateImgPreview();
            } else {
                selCssId = id === 'custom' ? '' : id;
                if (id !== 'none' && id !== 'custom') {
                    const preset = odPaperCssPresets().find(p => p.id === id);
                    if (preset) cssInput.value = preset.css; // 选中预设时把代码带回输入框方便改
                }
            }
            renderDd(type);
            list.hidden = true;
        });
    });

    /* ---------- 保存为预设 ---------- */
    // 图片壁纸：选图 → 弹出命名 → 存预设
    sheet.querySelector('.odp-preset-save[data-save="img"]').addEventListener('click', () => {
        closeDdLists();
        fileInput.click();
    });
    fileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        e.target.value = '';
        try {
            const img = await compressImage(file, { maxWidth: 1280, maxHeight: 1280, quality: 0.82 });
            const name = await odPaperNamePrompt('壁纸' + (odPaperPresets().length + 1));
            if (name === null) return; // 用户取消
            const preset = {
                id: 'odpp_' + Date.now(),
                name: name || ('壁纸' + (odPaperPresets().length + 1)),
                img,
            };
            odPaperPresets().push(preset);
            await saveData();
            selImgId = preset.id;
            renderDd('img');
            updateImgPreview();
            if (typeof showToast === 'function') showToast('壁纸预设已保存');
        } catch (err) {
            if (typeof showToast === 'function') showToast('图片读取失败');
        }
    });

    // CSS 样式：填代码 → 弹出命名 → 存预设
    async function saveCssPreset() {
        const css = (cssInput.value || '').trim();
        if (!css) {
            if (typeof showToast === 'function') showToast('请先填写 CSS 代码');
            return;
        }
        const name = await odPaperNamePrompt('样式' + (odPaperCssPresets().length + 1));
        if (name === null) return; // 用户取消
        const preset = {
            id: 'odpc_' + Date.now(),
            name: name || ('样式' + (odPaperCssPresets().length + 1)),
            css,
        };
        odPaperCssPresets().push(preset);
        await saveData();
        selCssId = preset.id;
        renderDd('css');
        if (typeof showToast === 'function') showToast('CSS 预设已保存');
    }
    sheet.querySelector('.odp-preset-save[data-save="css"]').addEventListener('click', saveCssPreset);

    /* ---------- 左上角加号：展开选项，选中后面板显示对应设置 ---------- */
    function showPanel(type) {
        activePanel = (activePanel === type) ? null : type; // 再点一次同一个选项收起面板
        panelImg.hidden = activePanel !== 'img';
        panelCss.hidden = activePanel !== 'css';
        closeDdLists();
        addMenu.hidden = true;
    }
    addBtn.addEventListener('click', () => {
        addMenu.hidden = !addMenu.hidden;
        closeDdLists();
    });
    addMenu.addEventListener('click', (e) => {
        const opt = e.target.closest('.odp-add-opt');
        if (!opt) return;
        showPanel(opt.dataset.type);
        if (activePanel === 'css') setTimeout(() => cssInput.focus(), 60);
    });

    /* ---------- 文字大小：滑动实时预览 ---------- */
    sizeSlider.value = String(sizeValNum);
    sizeVal.textContent = sizeValNum + 'px';
    sizeSlider.addEventListener('input', () => {
        sizeValNum = Number(sizeSlider.value);
        sizeVal.textContent = sizeValNum + 'px';
        applyJournalFontSize(sizeValNum);
    });

    /* ---------- 翻页方式：上滑查看 / 左右翻页 ---------- */
    const pageOptBtns = [...sheet.querySelectorAll('.odp-page-opt')];
    let pageModeVal = db.journalPageMode === 'page' ? 'page' : 'scroll';
    const renderPageOpts = () => pageOptBtns.forEach(b => b.classList.toggle('on', b.dataset.mode === pageModeVal));
    renderPageOpts();
    pageOptBtns.forEach(b => b.addEventListener('click', () => {
        pageModeVal = b.dataset.mode;
        renderPageOpts();
    }));

    renderDd('img');
    renderDd('css');
    updateImgPreview();

    /* ---------- 管理：显示/隐藏删除角标 ---------- */
    const manageBtn = sheet.querySelector('.odp-manage');
    manageBtn.addEventListener('click', () => {
        manageMode = !manageMode;
        manageBtn.textContent = manageMode ? '完成' : '管理';
        manageBtn.classList.toggle('on', manageMode);
        renderDd('img');
        renderDd('css');
    });

    function close() {
        overlay.classList.remove('open');
        // 取消时还原预览（字号/翻页重排）；确定时 db 已是新值，等于按新配置重排
        applyJournalFontSize(Number(db.journalFontSize) || 14);
        odSetupPageMode(zoomCard, journal);
        setTimeout(() => { overlay.remove(); }, 220);
    }
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    sheet.querySelector('.odp-cancel').addEventListener('click', close);
    sheet.querySelector('.odp-ok').addEventListener('click', async () => {
        // 图片壁纸
        if (selImgId === 'default' || selImgId === '') {
            delete journal.paperImg;
        } else {
            const preset = odPaperPresets().find(p => p.id === selImgId);
            if (preset) journal.paperImg = preset.img;
        }
        // CSS 样式
        if (selCssId && selCssId !== 'none') {
            const cssPreset = odPaperCssPresets().find(p => p.id === selCssId);
            if (cssPreset) journal.paperCss = cssPreset.css;
        } else {
            delete journal.paperCss;
        }
        db.journalFontSize = sizeValNum;
        db.journalPageMode = pageModeVal;
        try { await saveData(); } catch (err) { /* 忽略保存失败，界面照常反馈 */ }
        applyOdPaperBackground(zoomCard, journal);
        applyOdPaperCss(journal.paperCss || '');
        close();
        if (typeof showToast === 'function') showToast('日记背景已更新');
    });

    requestAnimationFrame(() => overlay.classList.add('open'));
}

/* ---------- 放大查看弹层：卡片飞到屏幕中间 + 背景虚化 ---------- */
let odModalOpenedAt = 0; // 防抖：同一张卡 600ms 内只开一次
function odOpenEntryModal(journal, styleIdx, fromCard) {
    if (Date.now() - odModalOpenedAt < 600) return;
    if (document.querySelector('.od-entry-overlay')) return; // 已有弹层
    odModalOpenedAt = Date.now();

    // 日记阅读视图套用日记字体（字体设置只作用于日记，不影响总结页）
    if (typeof applyJournalFont === 'function') applyJournalFont(currentChatId);
    applyJournalFontSize(db.journalFontSize);

    const overlay = document.createElement('div');
    overlay.className = 'od-entry-overlay';

    const zoomCard = buildOdEntryCard(journal, styleIdx, true);
    zoomCard.classList.add('od-entry-zoom');
    zoomCard.classList.remove('od-entry-card');
    // 保留类名供样式命中（odc-*），od-entry-card 已被移除避免 :active 缩放

    // 每篇日记的信纸壁纸：详情卡背景直接铺上图片，文字印在壁纸上
    applyOdPaperBackground(zoomCard, journal);
    // 每篇日记的 CSS 美化代码：注入全局 style，关闭弹层时移除
    if (journal.paperCss) applyOdPaperCss(journal.paperCss);

    // 编辑键悬浮在卡片外面右上角，点开向左展开「换背景 / 删除」
    const editWrap = document.createElement('div');
    editWrap.className = 'od-entry-edit-wrap';
    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'od-entry-actions';

    const paperBtn = document.createElement('button');
    paperBtn.type = 'button';
    paperBtn.className = 'od-entry-action';
    paperBtn.setAttribute('aria-label', '更换日记背景');
    paperBtn.title = '更换日记背景';
    paperBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
    paperBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        odOpenPaperModal(journal, zoomCard);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'od-entry-action od-action-del';
    delBtn.setAttribute('aria-label', '删除这篇日记');
    delBtn.title = '删除';
    delBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
    delBtn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        const chat2 = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (!chat2) return;
        if (!confirm('删除这篇日记？删除后无法恢复。')) return;
        chat2.roleDiaries = odDiaryStore(chat2).filter(j => j.id !== journal.id);
        await saveData();
        closed = true;              // 防止 close() 重复执行
        editWrap.remove();
        overlay.classList.remove('open');
        overlay.remove();
        zoomCard.remove();
        clearOdPaperCss();
        renderJournalList();
        showToast('日记已删除');
    });

    const editToggle = document.createElement('button');
    editToggle.type = 'button';
    editToggle.className = 'od-entry-edit';
    editToggle.setAttribute('aria-label', '日记操作');
    editToggle.title = '更多操作';
    editToggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
    editToggle.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        actionsWrap.classList.toggle('expanded');
    });

    actionsWrap.appendChild(paperBtn);
    actionsWrap.appendChild(delBtn);
    editWrap.appendChild(actionsWrap);
    editWrap.appendChild(editToggle);
    document.body.appendChild(editWrap);

    document.body.appendChild(overlay);
    document.body.appendChild(zoomCard);

    const r = fromCard ? fromCard.getBoundingClientRect() : null;
    if (fromCard) fromCard.style.visibility = 'hidden';

    const startRect = r || (() => {
        const w = Math.min(300, window.innerWidth - 56);
        return { left: (window.innerWidth - w) / 2, top: window.innerHeight / 2 - 100, width: w, height: 180 };
    })();

    // 目标：屏幕居中的竖长方形（信纸放大：两侧各留 8px 窄边距不贴边，高约宽的 1.5 倍，不超屏高 78%）
    const targetW = Math.min(340, window.innerWidth - 16);
    const targetH = Math.min(Math.round(window.innerHeight * 0.78), Math.round(targetW * 1.55));
    const tx = (window.innerWidth - targetW) / 2;
    const ty = (window.innerHeight - targetH) / 2;

    // 编辑键贴在卡片右上角外侧（顶部空间不够时贴屏幕顶）
    editWrap.style.right = Math.max(8, window.innerWidth - (tx + targetW) - 2) + 'px';
    editWrap.style.top = Math.max(8, ty - 42) + 'px';

    // 卡片直接摆到最终位置，飞入/飞出全用 transform。
    // 不要动画 left/top/width/height：那是布局属性，手机上每帧都重排整篇文字，展开卡顿、关闭闪烁都出在这。
    zoomCard.style.left = tx + 'px';
    zoomCard.style.top = ty + 'px';
    zoomCard.style.width = targetW + 'px';
    zoomCard.style.height = targetH + 'px';
    zoomCard.style.transformOrigin = 'top left';
    const flyTransform = `translate(${startRect.left - tx}px, ${startRect.top - ty}px) scale(${startRect.width / targetW}, ${(startRect.height || targetH) / targetH})`;
    zoomCard.style.transform = flyTransform;

    // 翻页方式（上滑 / 左右翻页）在卡片定尺寸后应用，翻页要按最终高度量页
    odSetupPageMode(zoomCard, journal);

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        clearOdPaperCss(); // 移除这篇日记的 CSS 美化代码，不污染其他页面
        editWrap.remove();
        overlay.classList.remove('open');
        // 飞回原位
        zoomCard.style.transition = 'transform .34s cubic-bezier(.4, 0, .68, 1), opacity .28s ease';
        zoomCard.style.transform = flyTransform;
        zoomCard.style.opacity = '0';
        setTimeout(() => {
            overlay.remove();
            zoomCard.remove();
            if (fromCard) fromCard.style.visibility = '';
        }, 380);
    };

    overlay.addEventListener('click', close);
    // iOS Safari 兜底：touchstart 在遮罩上也关闭
    overlay.addEventListener('touchstart', (ev) => {
        if (ev.target === overlay) { ev.preventDefault(); close(); }
    }, { passive: false });

    overlay.classList.add('open');
    // 强制回流让初始 transform 先入样式快照，再改到 none 才会平滑起飞。
    // 不用双 rAF：页面不可见时 rAF 会被节流，卡片会一直停在下层初始位置不动。
    void zoomCard.offsetHeight;
    zoomCard.style.transition = 'transform .42s cubic-bezier(.32, .9, .34, 1)';
    zoomCard.style.transform = 'none';
    // 卡片飞入到位后再淡入编辑键
    setTimeout(() => { if (!closed) editWrap.classList.add('in'); }, 430);
}

// 点顶栏返回箭头离开回忆日记页时，重置 Our Diaries 视图状态，
// 保证下次进入（尤其从聊天功能集进来）先看到书架而不是上次的月份视图
document.addEventListener('click', (e) => {
    const backBtn = e.target.closest('#memory-journal-screen .back-btn');
    if (backBtn) {
        odCurrentMonth = null;
        odFromDiaryApp = false;
    }
});

// Our Diaries 视图状态：null=书架，'YYYY-M'=某月，'ALL'=全部
let odCurrentMonth = null;
let odLastChatId = null;
let odFromDiaryApp = false; // 从日记 App 书架点书进入时为 true，「返回书架」回 diary-screen
let odDiaryView = false;    // 从聊天功能栏「日记」进入时为 true，显示书架 + 写日记/设置
let odSuppressBookClick = false; // 长按换封面松手后，吞掉紧跟着的 click

/* 长按换封面：切换到下一个配色并保存 */
async function odCycleCover(chat, ym) {
    if (!chat || !ym) return;
    chat.diaryCovers = chat.diaryCovers || {};
    chat.diaryCovers[ym] = (odCoverIdx(chat, ym) + 1) % OD_PALETTES.length;
    await saveData();
    if (typeof showToast === 'function') showToast('已换封面');
}

function buildJournalCard(journal, opts = {}) {
    const card = document.createElement('li');
    card.className = 'journal-card';
    card.dataset.id = journal.id;

    const date = new Date(journal.createdAt);
    const formattedDate = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

    card.innerHTML = `
        <div class="journal-checkbox"></div>
        <div class="journal-card-header">
            <div class="journal-card-title">${journal.title}</div>
        </div>
        <div class="journal-card-actions">
            ${opts.hideFavorite ? '' : `<button class="action-icon-btn favorite-journal-btn" title="收藏">
                <svg viewBox="0 0 24 24">
                    <path class="star-outline" d="M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z" fill="currentColor"/>
                    <path class="star-solid" d="M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z"/>
                </svg>
            </button>`}
            <button class="action-icon-btn delete-journal-btn" title="删除">
                <svg viewBox="0 0 24 24"><path d="M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z" /></svg>
            </button>
        </div>
        <div class="journal-card-footer" style="justify-content: space-between; height: auto; opacity: 1; margin-top: 10px;">
            <span class="journal-card-date">${formattedDate}</span>
            <span class="journal-card-range">范围: ${(journal.range && journal.range.start != null) ? (journal.range.start + '-' + journal.range.end) : '—'}</span>
        </div>
    `;

    if (!opts.hideFavorite && journal.isFavorited) {
        card.querySelector('.favorite-journal-btn').classList.add('favorited');
    }

    const tone = journalTone(journal.id);
    card.style.setProperty('--j-paper', tone.paper);
    card.style.setProperty('--j-paper-dark', shadeColor(tone.paper, -0.08));
    card.style.setProperty('--j-wax', tone.wax);
    card.style.setProperty('--j-ink', tone.ink);
    card.insertAdjacentHTML('beforeend',
        '<div class="journal-paper-tex"></div>'
        + '<div class="journal-wax">' + JOURNAL_WAX_ICON + '</div>');

    // 搜索命中「当时的原话」：在卡片里贴一小段原文（只加不改，样式沿用纸卡墨色）
    if (opts && opts.hit) {
        card.classList.add('jr-hit');
        const note = document.createElement('div');
        note.className = 'jr-hit-note';
        note.innerHTML = '<b>原话</b>' + String(opts.hit).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        card.appendChild(note);
    }
    return card;
}

// Our Diaries 视图状态（odCurrentMonth / odLastChatId / odFromDiaryApp / odSuppressBookClick）
// 已在 renderDiaryMonthView 上方声明

async function generateJournal(start, end, includeFavorited = false, summaryMode = 'manual') {
    showToast('正在总结，请稍候...');
    
    // 显示列表占位卡片
    const container = document.getElementById('journal-list-container');
    const placeholder = document.getElementById('no-journals-placeholder');
    if (placeholder) placeholder.style.display = 'none';

    const loadingCard = document.createElement('li');
    loadingCard.className = 'journal-card generating';
    loadingCard.id = 'journal-generating-card';
    loadingCard.innerHTML = `
        <div class="spinner"></div>
        <div class="text">正在${currentChatType === 'group' ? '总结群聊' : '生成总结'}...</div>
    `;
    
    if (container.firstChild) {
        container.insertBefore(loadingCard, container.firstChild);
    } else {
        container.appendChild(loadingCard);
    }
    container.scrollTop = 0;

    isGenerating = true; 
    generatingChatId = currentChatId;

    try {
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (!chat) {
            throw new Error("未找到当前聊天。");
        }

        const startIndex = start - 1;
        const endIndex = end;
        
        if (startIndex < 0 || endIndex > chat.history.length || startIndex >= endIndex) {
            throw new Error("无效的消息范围。");
        }

        // ...
        let messagesToSummarize = chat.history.slice(startIndex, endIndex);
        
        // 1. 保持原样：第三个参数设为 true，确保你想要的“高权重”隐藏消息能被读进来
        messagesToSummarize = filterHistoryForAI(chat, messagesToSummarize, true);

        // 2. 【新增】精准剔除 thinking 消息
        // 你的 chat_ai.js 中生成的思考消息带有 isThinking: true 属性
        // 即使它们包含在上下文里，我们也在生成日记前把它们扔掉
        messagesToSummarize = messagesToSummarize.filter(m => !m.isThinking && !m.isStatusUpdate);

        // 3. 【可选保险】防止只有标签没有属性的情况（针对旧历史记录）
        // 如果你担心以前的历史记录里有 thinking 标签但没有 isThinking 属性，可以加一步正则清洗
        // 同时把回复里残留的状态栏块也清掉：总结只读取真正的聊天对话内容
        const _summaryStatusPatterns = [];
        const _summaryStatusCfg = (typeof getStatusConfig === 'function') ? getStatusConfig(chat) : ((chat && chat.statusPanel) || {});
        if (_summaryStatusCfg && _summaryStatusCfg.regexPattern) _summaryStatusPatterns.push(_summaryStatusCfg.regexPattern);
        if (chat && chat.statusPanel && chat.statusPanel.regexPattern && !_summaryStatusPatterns.includes(chat.statusPanel.regexPattern)) {
            _summaryStatusPatterns.push(chat.statusPanel.regexPattern);
        }
        const _stripSummaryStatusBlocks = (text) => {
            let out = String(text || '');
            _summaryStatusPatterns.forEach(rawPattern => {
                try {
                    let pattern = rawPattern;
                    let flags = 'gs';
                    const matchParts = pattern.match(/^\/(.*?)\/([a-z]*)$/);
                    if (matchParts) {
                        pattern = matchParts[1];
                        flags = matchParts[2] || 'gs';
                        if (!flags.includes('g')) flags += 'g';
                        if (!flags.includes('s')) flags += 's';
                    }
                    out = out.replace(new RegExp(pattern, flags), '');
                } catch (e) { /* 状态栏正则无效时跳过，不影响总结 */ }
            });
            return out.trim();
        };
        messagesToSummarize.forEach(m => {
            if (m.content && typeof m.content === 'string') {
                let cleaned = m.content.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/<think>[\s\S]*?<\/think>/gi, '');
                cleaned = _stripSummaryStatusBlocks(cleaned);
                m.content = cleaned;
            }
        });
        // 清掉状态栏后变空的消息不再塞进总结提示词
        messagesToSummarize = messagesToSummarize.filter(m => m && (m.content === undefined || String(m.content).trim() !== ''));

        let worldBooksContent = '';
        let summaryPrompt = '';
        let favoritedJournalsPrompt = '';

        // 新增：读取已收藏的日记 (通用逻辑)
        if (includeFavorited) {
            const favoritedJournals = (chat.memoryJournals || [])
                .filter(j => j.isFavorited)
                .map(j => `标题：${j.title}\n内容：${j.content}`)
                .join('\n\n---\n\n');
            
            if (favoritedJournals) {
                favoritedJournalsPrompt = `【过往回顾】\n这是你之前已经写下的内容，请参考它们，以确保新内容的连续性，并避免重复记录已经记录过的事件。\n\n${favoritedJournals}\n\n`;
            }
        }

        const journalOpts = journalSummaryOptions(chat);
        if (currentChatType === 'group') {
            // 群聊逻辑（与私聊共用总结选项：风格 / 世界书 / 自定义要求 / 字数 / 事件切分 / 破限）
            const groupStyleSettings = chat.journalStyleSettings || { mode: 'default', customWorldBookIds: [] };
            // 世界书（酒馆式引擎：扫描待总结消息 → 关键词/范围/优先级分块）
            const _wbJournalRes = (typeof wbRunForChat === 'function')
                ? wbRunForChat(chat, 'group', messagesToSummarize || [], (messagesToSummarize || []).length, { static: true })
                : null;
            worldBooksContent = _wbJournalRes ? wbBlocksText(_wbJournalRes) : '';

            if (groupStyleSettings.mode === 'summary') {
                summaryPrompt = `你是一个专业的群聊记录总结助手。请以第三人称客观视角，按时间顺序总结以下群聊记录。\n\n`;
            } else {
                summaryPrompt = `你是一个群聊记录总结助手。请以完全客观的第三视角，对以下群聊记录进行精简总结。\n\n`;
            }
            
            if (favoritedJournalsPrompt) {
                summaryPrompt += favoritedJournalsPrompt;
            }

            // 注入群聊基础信息
            const groupMembers = Array.isArray(chat.members) ? chat.members : [];
            summaryPrompt += `群聊名称: ${chat.name}\n`;
            summaryPrompt += `群成员列表: ${groupMembers.map(m => `${m.groupNickname || m.realName || ''}(${m.realName || ''})`).join(', ')}\n\n`;

            // 注入群聊关联的世界书
            if (worldBooksContent) {
                summaryPrompt += `背景设定参考:\n${worldBooksContent}\n\n`;
            }

            // 自定义风格：使用选中的世界书作为群聊总结风格指南
            if (groupStyleSettings.mode === 'custom') {
                const customWorldBooks = (groupStyleSettings.customWorldBookIds || [])
                    .map(id => (db.worldBooks || []).find(wb => wb.id === id))
                    .filter(Boolean)
                    .filter(wb => wb.disable !== true && wb.enabled !== false)
                    .sort((a, b) => (a.depth || 100) - (b.depth || 100));
                const customStyleContent = customWorldBooks.map(wb => wb.content).filter(Boolean).join('\n\n');
                if (customStyleContent) {
                    summaryPrompt += `**特别总结格式/风格要求**：\n请优先严格遵循以下风格指南来写群聊总结：\n${customStyleContent}\n\n`;
                }
            }

            summaryPrompt += `总结要求：\n`;
            if (groupStyleSettings.mode === 'summary') {
                summaryPrompt += `1. **体现时间进程**：正文按时间顺序组织，并明确指出时间点，例如“x年x月x日，发生了[事件]”。\n`;
                summaryPrompt += `2. **客观平实**：使用第三人称视角，客观陈述事实，不使用强烈的情绪词汇。\n`;
                summaryPrompt += `3. **抓取重点**：识别对话中的核心事件、重要话题转折、关键决定或信息，忽略无关闲聊。\n`;
                summaryPrompt += `4. **关键原话摘录**：只在表白、承诺、揭示秘密等重大时刻引用角色原话，格式用引号，例如：角色名说：“……”。\n`;
                summaryPrompt += `5. **无升华**：不要进行价值升华、感悟或总结性评价，仅记录发生了什么。\n\n`;
            } else {
                summaryPrompt += `1. **客观中立**：使用第三人称视角，不带个人情感色彩，不使用强烈的情绪词汇。\n`;
                summaryPrompt += `2. **精简准确**：只陈述事实，概括主要话题和事件，去除无关的闲聊细节。\n`;
                summaryPrompt += `3. **无升华**：不要进行价值升华、感悟或总结性评价，仅记录发生了什么。\n\n`;
            }

            summaryPrompt += `你的输出必须使用XML标签包裹，包含以下三个部分：\n`;
            summaryPrompt += `<title>格式为“日期·核心事件”，例如“1月20日·讨论周末计划”</title>\n`;
            summaryPrompt += `<content>总结正文。分条列出主要讨论点或事件。</content>\n`;
            summaryPrompt += `<meta>{"imp":3,"emo":"平静","mood":"群里这阵子挺热闹，心里有点暖。","topics":["话题"],"keywords":["关键词"],"threads":["还没说完的事"],"timeline":[{"when":"5月1日","who":"成员名","what":"发生了什么"}],"promises":[{"text":"说好的事","who":"谁答应谁","due":"什么时候"}]}</meta>\n\n`;
            summaryPrompt += `关于 <meta>：imp 是这段记忆的重要度（1 最低 ~ 5 最高）；emo 是两个字的当时情绪；topics 2-3 个主题；keywords 3-6 个具体关键词；threads 是还没答案的事（0-2 条）；timeline 是明确发生的事（0-4 条）；promises 是还没兑现的约定（0-2 条）；没有就写空数组。\n\n`;

            summaryPrompt += `请严格按照上述XML标签格式输出，不要输出任何其他多余的文字。\n\n`;
            summaryPrompt += `聊天记录如下：\n\n---\n${(() => {
                let lastTime = 0;
                return messagesToSummarize.map(m => {
                    let prefix = '';
                    const currentTime = m.timestamp;
                    const timeDiff = currentTime - lastTime;
                    const isSameDay = new Date(currentTime).toDateString() === new Date(lastTime).toDateString();
                    
                    if (lastTime === 0 || timeDiff > 20 * 60 * 1000 || !isSameDay) {
                        const d = new Date(currentTime);
                        const timeStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
                        prefix = `\n[系统时间: ${timeStr}]\n`;
                    }
                    lastTime = currentTime;
                    return `${prefix}${m.content}`;
                }).join('\n');
            })()}\n---`;

        } else {
            // 私聊逻辑
            // 0. 确保迁移
            migrateJournalSettings(chat);

            // 1. 自动获取通用世界书 (Context)
            // 世界书（酒馆式引擎：扫描待总结消息 → 关键词/范围/优先级分块）
            const _wbJournalRes = (typeof wbRunForChat === 'function')
                ? wbRunForChat(chat, currentChatType === 'group' ? 'group' : 'private', messagesToSummarize || [], (messagesToSummarize || []).length, { static: true })
                : null;
            worldBooksContent = _wbJournalRes ? wbBlocksText(_wbJournalRes) : '';

            // 2. 获取风格设置
            const styleSettings = chat.journalStyleSettings || { mode: 'default', customWorldBookIds: [] };
            
            // 3. 构建 Prompt
            if (styleSettings.mode === 'summary') {
                // 摘要总结风格
                summaryPrompt = `你是一个专业的对话记录总结助手。请根据提供的聊天记录，生成一份精简的摘要总结。\n\n`;
                
                if (favoritedJournalsPrompt) {
                    summaryPrompt += favoritedJournalsPrompt;
                }

                summaryPrompt += `要求：
1. **体现时间进程**：正文内容必须按时间顺序组织，并明确指出时间点。**格式规范：**请严格按照“x年x月x日，发生了[事件]”的格式进行叙述，确保时间线清晰。
2. **客观平实**：使用第三人称视角，客观陈述事实。**绝对禁止使用强烈的情绪词汇**（如“极度愤怒”、“痛彻心扉”、“欣喜若狂”等），保持冷静、克制的叙述风格。
3. **抓取重点**：识别对话中的核心事件、重要话题转折、关键决策或信息。忽略无关的闲聊和琐碎细节。
4. **关键原话摘录（重要）**：
    - 仅当出现具有**极高情感价值**（如表白、郑重承诺、极具感染力的情感宣泄）或**重大剧情价值**（如揭示核心秘密、决定性瞬间）的对话时，请**直接引用角色的原话**。
    - **引用格式**：使用引号包裹原话，例如：${chat.realName}说：“我永远不会离开你。”
    - **严格控制数量**：只摘录最闪光、最不可替代的那几句。如果聊天记录平淡无奇或全是日常琐事，**请不要摘录任何原话**，以免破坏摘要的精简性。
5. **无升华**：不要进行价值升华、感悟或总结性评价，仅记录发生了什么。

你的输出必须使用XML标签包裹，包含以下两个部分：
<title>格式为“日期范围·核心事件”，例如“1月20日-1月22日·关于旅行计划的讨论”</title>
<content>总结正文</content>
<meta>{"imp":3,"emo":"平静","mood":"把这些天记下来，心里有点暖。","topics":["旅行"],"keywords":["机场","行李"],"threads":["她说过想去看海，还没去"],"timeline":[{"when":"5月1日","who":"一起","what":"讨论去旅行"}],"promises":[{"text":"说好一起去看海","who":"TA答应我","due":"这个夏天"}]}</meta>

关于 <meta>：imp 是这段记忆的重要度（1 最低 ~ 5 最高，日常闲聊给 1-2，重要约定/秘密/转折给 4-5）；emo 是两个字的当时情绪；topics 2-3 个大致主题；keywords 3-6 个以后可能被提起的具体词（人名、地点、物品、约定）。threads 是这段里出现、但还没答案的事（0-2 条：没兑现的约定、没说完的话、想问没问出口的），没有就写空数组。timeline 是这段里明确发生的事（0-4 条，写清 时间/谁/做了什么）；promises 是明确答应过、还没兑现的约定（0-2 条，写清 内容/谁答应谁/说好什么时候）；没有就写空数组。mood 是 TA 此刻心里的感受（一两句第一人称，用来更新「此刻的心情」）；拿不准就省略这一整行。

请严格按照上述XML标签格式输出，不要输出任何其他多余的文字。

聊天记录如下：\n\n---\n${(() => {
                let lastTime = 0;
                return messagesToSummarize.map(m => {
                    let prefix = '';
                    const currentTime = m.timestamp;
                    const timeDiff = currentTime - lastTime;
                    const isSameDay = new Date(currentTime).toDateString() === new Date(lastTime).toDateString();
                    
                    if (lastTime === 0 || timeDiff > 20 * 60 * 1000 || !isSameDay) {
                        const d = new Date(currentTime);
                        const timeStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
                        prefix = `\n[系统时间: ${timeStr}]\n`;
                    }
                    lastTime = currentTime;
                    return `${prefix}${m.content}`;
                }).join('\n');
            })()}\n---`;

            } else {
                // 默认风格 (流水账) 或 自定义风格
                // 基础 Prompt (第一人称)
                summaryPrompt = `你是一个日记整理助手。请以角色 "${chat.remarkName || chat.name}" 的第一人称视角，总结以下聊天记录。请专注于重要的情绪、事件和细节。\n\n`;
                
                if (favoritedJournalsPrompt) {
                    summaryPrompt += favoritedJournalsPrompt;
                }

                summaryPrompt += "为了更好地理解角色和背景，请参考以下信息：\n";
                summaryPrompt += "=====\n";

                if (worldBooksContent) {
                    summaryPrompt += `世界观设定:\n${worldBooksContent}\n\n`;
                }

                summaryPrompt += `你的角色设定:\n- 角色名: ${chat.realName}\n- 人设: ${chat.persona || "一个友好、乐于助人的伙伴。"}\n\n`;
                summaryPrompt += `我的角色设定:\n- 我的称呼: ${chat.myName}\n- 我的人设: ${chat.myPersona || "无特定人设。"}\n\n`;
                summaryPrompt += "=====\n";

                // 如果是自定义风格，注入额外要求
                if (styleSettings.mode === 'custom') {
                    const customWorldBooks = (styleSettings.customWorldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id)).filter(Boolean).filter(wb => wb.disable !== true && wb.enabled !== false).sort((a, b) => (a.depth || 100) - (b.depth || 100));
                    const customStyleContent = customWorldBooks.map(wb => wb.content).join('\n\n');
                    
                    if (customStyleContent) {
                        summaryPrompt += `\n**特别日记格式/风格要求**：\n请优先严格遵循以下风格指南或格式要求来撰写日记：\n${customStyleContent}\n\n`;
                    }
                }

                summaryPrompt += `请基于以上所有背景信息，总结以下聊天记录。你的输出必须使用XML标签包裹，包含 <title>年月日·一个简洁的标题</title>、<content>完整的日记正文</content> 和 <meta>{"imp":3,"emo":"平静","topics":["旅行"],"keywords":["机场","行李"],"threads":["她说过想去看海，还没去"],"timeline":[{"when":"5月1日","who":"一起","what":"讨论去旅行"}],"promises":[{"text":"说好一起去看海","who":"TA答应我","due":"这个夏天"}]}</meta> 三个部分，请严格按照XML标签格式输出，不要输出任何其他多余的文字。\n关于 <meta>：imp 是这段记忆的重要度（1 最低 ~ 5 最高，日常闲聊给 1-2，重要约定/秘密/转折给 4-5）；emo 是两个字的当时情绪；topics 2-3 个大致主题；keywords 3-6 个以后可能被提起的具体词（人名、地点、物品、约定）。threads 是这段里出现、但还没答案的事（0-2 条：没兑现的约定、没说完的话、想问没问出口的），没有就写空数组。timeline 是这段里明确发生的事（0-4 条，写清 时间/谁/做了什么）；promises 是明确答应过、还没兑现的约定（0-2 条，写清 内容/谁答应谁/说好什么时候）；没有就写空数组。拿不准就省略这一整行。聊天记录如下：\n\n---\n${(() => {
                let lastTime = 0;
                return messagesToSummarize.map(m => {
                    let prefix = '';
                    const currentTime = m.timestamp;
                    const timeDiff = currentTime - lastTime;
                    const isSameDay = new Date(currentTime).toDateString() === new Date(lastTime).toDateString();
                    
                    if (lastTime === 0 || timeDiff > 20 * 60 * 1000 || !isSameDay) {
                        const d = new Date(currentTime);
                        const timeStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
                        prefix = `\n[系统时间: ${timeStr}]\n`;
                    }
                    lastTime = currentTime;
                    return `${prefix}${m.content}`;
                }).join('\n');
            })()}\n---`;
            }
        }

        // 总结选项（私聊 / 群聊共用）：自定义要求、字数、按事件切分、破限/提示词预设
        const _summaryExtraBlock = journalSummaryOptionExtras(journalOpts) + journalEventSplitBlock(journalOpts);
        if (_summaryExtraBlock) summaryPrompt = journalAppendBeforeLog(summaryPrompt, _summaryExtraBlock);
        const _summaryJailbreak = journalJailbreakText(journalOpts);
        if (_summaryJailbreak) summaryPrompt = `【破限/提示词预设（优先遵守）】\n${_summaryJailbreak}\n\n` + summaryPrompt;

        const apiConfig = resolveAuxiliaryApiConfig(summaryMode === 'auto' ? 'autoJournal' : 'journal');
        let { url, key, model } = apiConfig;
        if (!url || !key || !model) {
            throw new Error("API设置不完整。");
        }

        if (url.endsWith('/')) {
            url = url.slice(0, -1);
        }

        const { requestBody, endpoint, headers } = buildChatApiRequest(
            apiConfig,
            [{ role: 'user', content: summaryPrompt }],
            { temperature: 0.7 }
        );

        const rawContent = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);

        const summaryEntries = journalParseSummaryEntries(rawContent, journalOpts);
        const nowTs = Date.now();
        const batchId = nowTs;
        const createdJournals = [];
        let lastMetaWithMood = null;
        if (!chat.memoryJournals) {
            chat.memoryJournals = [];
        }
        summaryEntries.forEach((entry, idx) => {
            const isMulti = summaryEntries.length > 1;
            const parsedMeta = entry.meta || null;
            const newJournal = {
                id: isMulti ? `journal_${batchId}_${idx + 1}` : `journal_${batchId}`,
                range: { start, end },
                startMessageId: chat.history[start - 1]?.id || null,
                endMessageId: chat.history[end - 1]?.id || null,
                title: entry.title || "无标题日记",
                content: entry.content || "内容为空。",
                createdAt: nowTs + idx,
                chatId: currentChatId,
                chatType: currentChatType,
                isFavorited: false 
            };
            if (isMulti) {
                newJournal.eventSplit = true;
                newJournal.eventSplitBatchId = batchId;
                newJournal.eventSplitIndex = idx + 1;
                newJournal.eventSplitTotal = summaryEntries.length;
            }
            if (parsedMeta) {
                const mj = Object.assign({}, parsedMeta);
                delete mj.threads; delete mj.timeline; delete mj.promises; delete mj.mood;
                Object.assign(newJournal, mj);
                if (parsedMeta.mood) lastMetaWithMood = parsedMeta;
            }
            chat.memoryJournals.push(newJournal);
            if (parsedMeta && window.MemoryCore && window.MemoryCore.ingestMeta) window.MemoryCore.ingestMeta(chat, parsedMeta, newJournal.id);
            createdJournals.push(newJournal);
        });
        if (currentChatType !== 'group' && window.MemoryCore && typeof window.MemoryCore.noteSummaryMood === 'function') window.MemoryCore.noteSummaryMood(chat, lastMetaWithMood ? lastMetaWithMood.mood : '');
        if (window.MemoryCore) jrMemorySync(chat);
        await saveData();

        // 开了「生成总结后自动提炼」：后台抽一次长期事实（失败静默，不影响总结）
        if (window.MemoryPanel && chat.memoryMeta && chat.memoryMeta.autoDistill) {
            try { window.MemoryPanel.distillFacts(chat, createdJournals, { silent: true }); } catch (e) { }
        }

        // 开了「累积够记忆后自动更新长期理解」：攒够 N 篇才重建一次（失败静默）
        if (window.MemoryPanel && typeof window.MemoryPanel.maybeAutoSelf === 'function') {
            try { window.MemoryPanel.maybeAutoSelf(chat); } catch (e) { }
        }

        // 开了「自动做梦」：攒够 N 篇在后台整理一次（失败静默）
        if (window.MemoryPanel && typeof window.MemoryPanel.maybeDream === 'function') {
            try { window.MemoryPanel.maybeDream(chat); } catch (e) { }
        }

        // 开了「每周/每月自动回顾」：这段时间攒够篇数就合成一篇阶段回顾（失败静默）
        if (window.MemoryPanel && typeof window.MemoryPanel.maybeAutoReview === 'function') {
            try { window.MemoryPanel.maybeAutoReview(chat); } catch (e) { }
        }

        // 先清掉加载卡片和生成状态，再重绘列表（否则 renderJournalCards 会把「正在生成总结」卡片重新插回去）
        const gCard = document.getElementById('journal-generating-card');
        if (gCard) gCard.remove();
        isGenerating = false;
        generatingChatId = null;
        renderJournalList();
        showToast('新总结已生成！');

    } catch (error) {
        // 移除生成卡片
        const card = document.getElementById('journal-generating-card');
        if(card) card.remove();
        
        // 如果列表为空，恢复显示 placeholder
        const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        if (!chat || !chat.memoryJournals || chat.memoryJournals.length === 0) {
             const placeholder = document.getElementById('no-journals-placeholder');
             if (placeholder) placeholder.style.display = 'block';
        }

        showApiError(error);
    } finally {
        isGenerating = false; 
        generatingChatId = null;
    }
}

/* ================= 角色日记（与总结完全独立） =================
   角色以自己的口吻写给自己的私人日记（不是写给用户的信），不进入 AI 上下文，存 chat.roleDiaries。
   取材按天：今天聊过 → 写今天的；今天没聊 → 写最后聊天的那天；
   那天条数特别少（<5 条）→ 往前合并最多两天（合计最多 3 天），素材够（≥8 条）就提前停。 */
function odLocalDayStr(ts) {
    const d = new Date(ts || Date.now());
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/* 日记当天是不是节日：给生成日记的提示词补上节日背景，让角色知道那天是什么节 */
const OD_DIARY_EXTRA_FESTIVALS = {
    '01-01': '元旦', '02-14': '情人节', '03-08': '妇女节', '03-12': '植树节',
    '04-01': '愚人节', '05-01': '劳动节', '05-04': '青年节', '05-20': '520',
    '06-01': '儿童节', '07-01': '建党节', '08-01': '建军节', '09-10': '教师节',
    '10-01': '国庆节', '10-31': '万圣夜', '12-24': '平安夜', '12-25': '圣诞节', '12-31': '跨年'
};
function odDiaryNthWeekday(year, monthIndex, weekday, nth) {
    const first = new Date(year, monthIndex, 1);
    const offset = (weekday - first.getDay() + 7) % 7;
    return 1 + offset + (nth - 1) * 7;
}
function odDiaryFestivalsOn(dayStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dayStr || ''));
    if (!m) return [];
    const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    const d = new Date(y, mo - 1, da, 12, 0, 0);
    const names = [];
    const push = (n) => {
        n = String(n || '').trim();
        if (!n) return;
        if (!names.some(x => x === n || x.includes(n) || n.includes(x))) names.push(n);
    };
    try {
        const info = (typeof getFestivalGreetingInfo === 'function') ? getFestivalGreetingInfo(d) : null;
        if (info) push(info.name || info.label);
    } catch (e) { /* ignore */ }
    try { if (typeof calFestivalOf === 'function') push(calFestivalOf(d)); } catch (e) { /* ignore */ }
    push(OD_DIARY_EXTRA_FESTIVALS[m[2] + '-' + m[3]]);
    if (mo === 5 && da === odDiaryNthWeekday(y, 4, 0, 2)) push('母亲节');
    if (mo === 6 && da === odDiaryNthWeekday(y, 5, 0, 3)) push('父亲节');
    if (mo === 11 && da === odDiaryNthWeekday(y, 10, 4, 4)) push('感恩节');
    try {
        if (typeof calSolarTermsOfMonth === 'function') {
            const term = calSolarTermsOfMonth(y, mo)[da];
            if (term === '清明') push('清明节');
            else if (term === '冬至') push('冬至');
        }
    } catch (e) { /* ignore */ }
    return names;
}

async function generateDiary() {
    if (currentChatType !== 'private') return;
    const chat = db.characters.find(c => c.id === currentChatId);
    if (!chat) return;
    if (!Array.isArray(chat.history) || chat.history.length < 2) {
        showToast('还没有足够的聊天记录，先和 TA 聊聊天吧');
        return;
    }

    /* 1. 按本地日期给消息分天（range 为 1-based 含端点） */
    const days = [];
    chat.history.forEach((m, i) => {
        const day = odLocalDayStr(m.timestamp);
        const last = days[days.length - 1];
        if (last && last.day === day) { last.end = i + 1; last.count++; }
        else days.push({ day, start: i + 1, end: i + 1, count: 1 });
    });

    /* 2. 选材：今天优先，否则最后聊天的那天；条数少就往前并最多 3 天 */
    const today = odTodayStr(new Date());
    let baseIdx = -1;
    for (let i = days.length - 1; i >= 0; i--) { if (days[i].day === today) { baseIdx = i; break; } }
    if (baseIdx < 0) baseIdx = days.length - 1;
    const base = days[baseIdx];
    const picked = [base];
    if (base.count < 5) {
        for (let i = baseIdx - 1; i >= 0 && picked.length < 3; i--) {
            picked.unshift(days[i]);
            if (picked.reduce((s, d) => s + d.count, 0) >= 8) break;
        }
    }
    const start = picked[0].start;
    const end = base.end;

    /* 3. 取出消息并清洗 thinking */
    let messages = chat.history.slice(start - 1, end).filter(m => !m.isThinking);
    messages.forEach(m => {
        if (m.content && typeof m.content === 'string') {
            m.content = m.content.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/<think>[\s\S]*?<\/think>/gi, '');
        }
    });

    const container = document.getElementById('journal-list-container');
    const placeholder = document.getElementById('no-journals-placeholder');
    if (placeholder) placeholder.style.display = 'none';
    const loadingCard = document.createElement('li');
    loadingCard.className = 'journal-card generating';
    loadingCard.id = 'journal-generating-card';
    loadingCard.innerHTML = `<div class="spinner"></div><div class="text">正在写日记...</div>`;
    if (container.firstChild) container.insertBefore(loadingCard, container.firstChild);
    else container.appendChild(loadingCard);
    container.scrollTop = 0;

    isGenerating = true;
    generatingChatId = currentChatId;

    try {
        /* 4. 组装日记 Prompt（角色口吻，写真正的日记，不是摘要） */
        migrateJournalSettings(chat);
        const _wbRes = (typeof wbRunForChat === 'function')
            ? wbRunForChat(chat, 'private', messages, messages.length, { static: true })
            : null;
        const worldBooksContent = _wbRes ? wbBlocksText(_wbRes) : '';

        let prompt = `现在请你完全以 "${chat.remarkName || chat.name}" 的身份，用第一人称写一篇属于自己的私人日记。\n\n`;
        prompt += `【这是写给自己看的日记，不是信件，也不是总结】\n- 用日记的格式和口吻写给自己看，不要写成给${chat.myName}的信：不要出现“亲爱的”“To XX”“见字如面”之类的称呼和问候，不要写“此致敬礼”、落款署名或日期落款，正文直接像日记一样开始（例如“今天……”）。\n- 不要用“今天我们聊了什么”这种汇报腔，也不要分条罗列。像真的在写日记一样：有当天的时间、地点、小事、情绪和心里话，可以碎碎念、自言自语，语言风格要符合你的人设。\n- 字数不限，想写多少就写多少：有话说就自然写长，不用压缩，也不要为了凑字数硬写。\n\n`;
        if (worldBooksContent) prompt += `世界观设定（写的时候自然遵守，不要照抄）：\n${worldBooksContent}\n\n`;
        prompt += `你的角色设定:\n- 角色名: ${chat.realName}\n- 人设: ${chat.persona || "一个友好、乐于助人的伙伴。"}\n\n`;
        prompt += `日记里提到“我”时，对“我”的称呼: ${chat.myName}\n- 我的人设: ${chat.myPersona || "无特定人设。"}\n\n`;

        const styleSettings = chat.journalStyleSettings || { mode: 'default' };
        if (styleSettings.mode === 'custom') {
            const customWorldBooks = (styleSettings.customWorldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id)).filter(Boolean).filter(wb => wb.disable !== true && wb.enabled !== false).sort((a, b) => (a.depth || 100) - (b.depth || 100));
            const customStyleContent = customWorldBooks.map(wb => wb.content).join('\n\n');
            if (customStyleContent) {
                prompt += `**日记格式/风格要求**（优先严格遵守）：\n${customStyleContent}\n\n`;
            }
        }

        const dayLabel = picked.map(d => d.day).join(' 至 ');
        if (chat.diaryEmojiEnabled && typeof diaryEmotePromptRule === 'function') {
            prompt += `【日记小表情】${diaryEmotePromptRule()}\n\n`;
        }
        prompt += `这篇日记写的日子是：${base.day}${picked.length > 1 ? `（素材跨 ${dayLabel}，按时间顺序自然融合进日记里）` : ''}。\n\n`;
        // 节日背景：那天是什么节日要明确告诉角色，避免写出来的日记和日期对不上
        const festByDay = picked.map(d => ({ day: d.day, names: odDiaryFestivalsOn(d.day) })).filter(x => x.names.length);
        if (festByDay.length) {
            const mainFest = (festByDay.find(x => x.day === base.day) || {}).names || [];
            const festDesc = festByDay.map(x => `${Number(x.day.slice(5, 7))}月${Number(x.day.slice(8, 10))}日是${x.names.join('、')}`).join('；');
            const who = chat.remarkName || chat.name || '你';
            const toMe = chat.myName || '对方';
            prompt += `【节日背景】${festDesc}。${mainFest.length ? `这篇日记写的那天正好是${mainFest.join('、')}，` : ''}你是知道这个日子的。写日记时请把这个节日自然地带进当天的生活里：可以写节日的氛围、自己怎么过节、有没有想到${toMe}、你们当天聊到的相关话题或你的心情；如果聊天记录里没什么过节的内容，也可以淡淡提一句今天是什么日子或自己的小感慨。不要生硬地科普节日，也不要编造聊天记录里没有发生的大事，更不要写成和当天无关的祝福模板。\n\n`;
        }
        prompt += `以下是这些天的聊天记录（日记内容要从这里面取材：当天发生的事、你和我聊了什么、你的感受）：\n\n---\n${(() => {
            let lastTime = 0;
            return messages.map(m => {
                let prefix = '';
                const currentTime = m.timestamp;
                const isSameDay = new Date(currentTime).toDateString() === new Date(lastTime).toDateString();
                if (lastTime === 0 || currentTime - lastTime > 20 * 60 * 1000 || !isSameDay) {
                    const d = new Date(currentTime);
                    prefix = `\n[${odLocalDayStr(currentTime)} ${pad(d.getHours())}:${pad(d.getMinutes())}]\n`;
                }
                lastTime = currentTime;
                return `${prefix}${m.content}`;
            }).join('\n');
        })()}\n---\n\n`;
        prompt += `输出必须使用XML标签包裹，包含 <title>MM月DD日·一个日记风格的标题</title> 和 <content>完整的日记正文</content> 两个部分，不要输出任何其他多余的文字。正文必须是写给自己看的日记格式，不要写称呼、问候或落款，篇幅不限。`;

        const apiConfig = resolveAuxiliaryApiConfig('journal');
        let { url, key, model } = apiConfig;
        if (!url || !key || !model) throw new Error("API设置不完整。");
        if (url.endsWith('/')) url = url.slice(0, -1);

        const { requestBody, endpoint, headers } = buildChatApiRequest(
            apiConfig,
            [{ role: 'user', content: prompt }],
            { temperature: 0.9 }
        );

        const rawContent = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        const titleMatch = rawContent.match(/<title>([\s\S]*?)<\/title>/i);
        const contentMatch = rawContent.match(/<content>([\s\S]*?)<\/content>/i);
        const parsedTitle = titleMatch ? titleMatch[1].trim() : `${base.day.slice(5).replace('-', '月')}日`;
        const parsedContent = contentMatch ? contentMatch[1].trim() : "内容为空。";

        odDiaryStore(chat).push({
            id: `journal_${Date.now()}`,
            range: { start, end },
            startMessageId: chat.history[start - 1]?.id || null,
            endMessageId: chat.history[end - 1]?.id || null,
            title: parsedTitle,
            content: parsedContent,
            createdAt: Date.now(),
            chatId: currentChatId,
            chatType: 'private',
            isFavorited: false,
            day: base.day,
            sourceDays: picked.map(d => d.day)
        });
        await saveData();

        // 先清掉加载卡片和生成状态，再重绘列表
        const gCard = document.getElementById('journal-generating-card');
        if (gCard) gCard.remove();
        isGenerating = false;
        generatingChatId = null;
        renderJournalList();
        showToast('日记写好啦！');
    } catch (error) {
        const card = document.getElementById('journal-generating-card');
        if (card) card.remove();
        showApiError(error);
    } finally {
        isGenerating = false;
        generatingChatId = null;
    }
}

function migrateJournalSettings(chat) {
    if (!chat.journalStyleSettings) {
        const oldJournalIds = chat.journalWorldBookIds || [];
        const chatCommonIds = chat.worldBookIds || [];
        
        // 1. 剔除重复项 (在通用里已存在的)
        const uniqueCustomIds = oldJournalIds.filter(id => !chatCommonIds.includes(id));
        
        // 2. 决定模式
        let newMode = 'default';
        let migrationMsg = '';

        if (oldJournalIds.length > 0) {
            if (uniqueCustomIds.length === 0) {
                // 情况 A: 旧关联全是通用背景 -> 迁移到默认模式
                newMode = 'default';
                migrationMsg = '日记功能升级：已自动关联聊天室背景，您的旧设置已合并到“默认风格”。';
            } else {
                // 情况 B: 有额外的世界书 -> 迁移到自定义模式，保留额外项
                newMode = 'custom';
                migrationMsg = `日记功能升级：已自动关联聊天室背景，剩余 ${uniqueCustomIds.length} 个特殊设定已保留在“自定义风格”中。`;
            }
        } else {
            // 情况 C: 无旧关联 -> 默认
            newMode = 'default';
        }

        // 3. 应用设置
        chat.journalStyleSettings = { 
            mode: newMode, 
            customWorldBookIds: uniqueCustomIds 
        };
        
        return migrationMsg;
    }
    return null;
}

/* ================= 主动写日记（自动调度） =================
   设置存在 char.autoJournal = { enabled, mode:'daily'|'every2'|'custom', days:[1..31] }
   上次自动写作日期存 char.autoJournalLast = 'YYYY-MM-DD' */
function odTodayStr(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function odAutoDue(char, now) {
    const s = char.autoJournal;
    if (!s || !s.enabled) return false;
    if (!char.history || char.history.length < 2) return false;
    const today = odTodayStr(now);
    if (char.autoJournalLast === today) return false;   // 今天已经写过
    if (s.mode === 'daily') return true;
    if (s.mode === 'every2') {
        if (!char.autoJournalLast) return true;
        const last = new Date(char.autoJournalLast + 'T00:00:00');
        if (isNaN(last.getTime())) return true;
        return Math.floor((now - last) / 86400000) >= 2;
    }
    if (s.mode === 'custom') return Array.isArray(s.days) && s.days.includes(now.getDate());
    return false;
}

async function runAutoJournalCheck() {
    if (typeof db === 'undefined' || !db || !Array.isArray(db.characters)) return;
    if (isGenerating) return;
    const now = new Date();
    for (const c of db.characters) {
        if (!odAutoDue(c, now)) continue;
        if (isGenerating) break;
        const prevId = currentChatId, prevType = currentChatType, prevMonth = odCurrentMonth;
        currentChatId = c.id;
        currentChatType = 'private';
        odCurrentMonth = null;
        try {
            if (typeof showToast === 'function') showToast(`✍️ ${c.remarkName || c.name} 正在写日记…`);
            await generateDiary();
            c.autoJournalLast = odTodayStr(now);
            await saveData();
        } catch (err) {
            console.warn('[OdAutoJournal] 自动写日记失败：', err);
            break;   // API 出问题时别连续轰其他角色
        } finally {
            currentChatId = prevId;
            currentChatType = prevType;
            odCurrentMonth = prevMonth;
        }
        await new Promise(r => setTimeout(r, 1500));
    }
}

function startAutoJournalScheduler() {
    setTimeout(runAutoJournalCheck, 8000);                  // 启动后检查一次
    setInterval(runAutoJournalCheck, 30 * 60 * 1000);       // 之后每 30 分钟检查
}
window.OdAutoJournal = { start: startAutoJournalScheduler, check: runAutoJournalCheck };


/* ================= 自动总结（按条数 / 按天 / 每 12 小时） =================
   支持当前打开的私聊角色和群聊（generateJournal 认 currentChatId/currentChatType）。
   待总结 = 还没被任何一篇总结覆盖的新消息；到点了就复用「生成总结」整条流程，外观不动。 */
let autoSumBusy = false;
async function runAutoSummaryCheck() {
    try {
        if (autoSumBusy) return false;
        if (typeof isGenerating !== 'undefined' && isGenerating) return false;
        if (typeof currentChatType === 'undefined' || (currentChatType !== 'private' && currentChatType !== 'group')) return false;
        if (typeof db === 'undefined' || !db) return false;
        let chat = null;
        if (currentChatType === 'private') {
            if (!Array.isArray(db.characters)) return false;
            chat = db.characters.find(c => c.id === currentChatId);
        } else {
            if (!Array.isArray(db.groups)) return false;
            chat = db.groups.find(g => g.id === currentChatId);
        }
        if (!chat || !Array.isArray(chat.history) || chat.history.length < 2) return false;
        const mc = window.MemoryCore;
        if (!mc || typeof mc.autoSumDue !== 'function') return false;
        let cfg = null;
        try { cfg = (typeof resolveAuxiliaryApiConfig === 'function') ? resolveAuxiliaryApiConfig('autoJournal') : null; } catch (e) { cfg = null; }
        if (!cfg || !cfg.url || !cfg.key || !cfg.model) return false;
        const due = mc.autoSumDue(chat);
        if (!due.due || due.pending < 2) return false;
        autoSumBusy = true;
        try {
            if (typeof showToast === 'function') showToast('自动总结：正在整理 ' + due.pending + ' 条新消息…');
            await generateJournal(due.start, due.end, false, 'auto');
            mc.setAutoSumCfg(chat, { lastAt: Date.now() });
            try { if (typeof saveData === 'function') await saveData(); } catch (e) { }
            return true;
        } finally { autoSumBusy = false; }
    } catch (e) { autoSumBusy = false; return false; }
}
window.AutoSummary = { check: runAutoSummaryCheck };
setTimeout(runAutoSummaryCheck, 15000);
setInterval(runAutoSummaryCheck, 3 * 60 * 1000);
