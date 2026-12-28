/* ===== 炼金术 App =====
   两类规则，字段沿用糯叽机「炼金术 / HTML 模板」的导出格式，导出的 json 可以原样放回 nuojiji：
   1) HTML 模板：正则从 AI 输出里抓出 <标记>…</标记> 块，把块里的 JSON 填进模板，渲染成卡片（iframe）
   2) 纯文本：正则直接替换字词，可分别作用于「显示前」和「发给 AI 前」
   另有一条提示词通道：规则带 aiPrompt 时，按「常驻 / 触发词命中」把提示词追加进系统提示词。
   全部是渲染期生效，不改历史消息，关掉开关立刻恢复原样。 */
(function () {
    'use strict';

    const SCREEN = 'alchemy-screen';
    const CAT_ALL = '全部';

    /* ---------- 基础工具 ---------- */
    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }
    function toast(msg) { if (typeof showToast === 'function') showToast(msg); }
    function persist() { if (typeof saveData === 'function') saveData(); }
    let idSeq = 0;
    function makeId() { return 'al_' + Date.now().toString(36) + '_' + (++idSeq) + Math.random().toString(36).slice(2, 6); }
    function scale(n) { return 'calc(' + n + 'px * var(--app-font-scale, 1))'; }

    /* ---------- 数据 ---------- */
    function getRules() {
        if (typeof db === 'undefined' || !db) return [];
        if (!Array.isArray(db.alchemyRules)) db.alchemyRules = [];
        return db.alchemyRules;
    }

    function toBool(v, dflt) {
        if (v === undefined || v === null || v === '') return dflt;
        return !(v === false || v === 0 || v === '0' || v === 'false');
    }

    function splitKeywords(str) {
        if (!str) return [];
        return String(str).split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean);
    }

    function normalizeRule(raw, index) {
        const r = raw || {};
        const scenes = Array.isArray(r.scenes)
            ? r.scenes.map(String)
            : (r.scenes ? String(r.scenes).split(/[\s,，]+/).filter(Boolean) : ['chat']);
        return {
            id: r.id || makeId(),
            name: String(r.name || r.title || '未命名规则'),
            category: String(r.category || ''),
            enabled: toBool(r.enabled, true),
            pattern: String(r.pattern || ''),
            flags: (String(r.flags || 'g').replace(/[^gimsuy]/g, '') || 'g'),
            replacement: r.replacement == null ? '' : String(r.replacement),
            isHtmlTemplate: !!r.isHtmlTemplate,
            htmlTemplate: String(r.htmlTemplate || ''),
            parseMode: r.parseMode === 'text' ? 'text' : 'json',
            renderMode: r.renderMode === 'inline' ? 'inline' : 'iframe',
            cssScope: String(r.cssScope || ''),
            aiPrompt: String(r.aiPrompt || ''),
            triggerEnabled: toBool(r.triggerEnabled, false),
            triggerKeywords: Array.isArray(r.triggerKeywords) ? r.triggerKeywords.join('，') : String(r.triggerKeywords || ''),
            scope: r.scope === 'character' ? 'character' : 'global',
            characterIds: Array.isArray(r.characterIds) ? r.characterIds : (r.characterIds ? [r.characterIds] : []),
            scenes: scenes.length ? scenes : ['chat'],
            applyOnDisplay: toBool(r.applyOnDisplay, true),
            applyOnPrompt: toBool(r.applyOnPrompt, false),
            role: (r.role === 'user' || r.role === 'both') ? r.role : 'ai',
            order: Number.isFinite(Number(r.order)) ? Number(r.order) : (index || 0),
            trim: toBool(r.trim, false),
            height: Number(r.height) || 0
        };
    }

    function sceneOk(r) {
        if (!Array.isArray(r.scenes) || !r.scenes.length) return true;
        return r.scenes.indexOf('chat') >= 0 || r.scenes.indexOf('all') >= 0;
    }

    function ruleAppliesTo(r, chat, side) {
        if (!r || r.enabled === false) return false;
        if (side && r.role && r.role !== 'both' && r.role !== side) return false;
        if (r.scope === 'character') {
            const ids = (r.characterIds || []).map(String);
            if (ids.length) {
                const cid = chat && chat.id != null ? String(chat.id) : '';
                if (!cid || ids.indexOf(cid) < 0) return false;
            }
        }
        return true;
    }

    /* ---------- 正则 ---------- */
    const regexCache = new Map();
    function compiled(r) {
        if (!r.pattern) return null;
        const key = r.pattern + '\u0000' + r.flags;
        if (regexCache.has(key)) return regexCache.get(key);
        let re = null;
        try {
            const flags = r.flags.indexOf('g') >= 0 ? r.flags : r.flags + 'g';
            re = new RegExp(r.pattern, flags);
        } catch (e) {
            console.warn('[炼金术] 正则无效：', r.name, e.message);
            re = null;
        }
        regexCache.set(key, re);
        return re;
    }

    function safeJson(str) {
        if (str == null) return null;
        try { return JSON.parse(String(str).trim()); } catch (e) { return null; }
    }

    // 依次按 path 取值；数字段对数组是下标，对字符串是第几个字符
    function resolvePath(root, path) {
        let cur = root;
        const segs = String(path).split('.');
        for (let i = 0; i < segs.length; i++) {
            const seg = segs[i];
            if (cur == null) return '';
            if (Array.isArray(cur)) {
                if (/^\d+$/.test(seg)) { cur = cur[Number(seg)]; continue; }
                return '';
            }
            if (typeof cur === 'object') { cur = cur[seg]; continue; }
            if (/^\d+$/.test(seg)) { cur = String(cur).charAt(Number(seg)); continue; }
            return '';
        }
        return cur;
    }

    function asText(v) {
        if (v == null || typeof v === 'object') return '';
        return String(v);
    }

    function fillTemplate(tpl, payload, match) {
        return String(tpl).replace(/\{\{([^{}]+)\}\}/g, (whole, expr) => {
            const raw = expr.trim();
            if (raw === 'UNIQUE_ID') return 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
            const dot = raw.indexOf('.');
            const head = dot < 0 ? raw : raw.slice(0, dot);
            const rest = dot < 0 ? '' : raw.slice(dot + 1);
            if (/^\d+$/.test(head)) {
                const gi = Number(head);
                const group = match && match[gi] != null ? match[gi] : '';
                if (!rest) return asText(group);
                if (payload && typeof payload === 'object') return asText(resolvePath(payload, rest));
                return '';
            }
            if (payload && typeof payload === 'object') return asText(resolvePath(payload, raw));
            return whole;
        });
    }

    // 往模板里塞一段自动报高度的脚本，聊天里 iframe 就能贴合卡片实际高度
    function injectHeightReporter(html, id) {
        const script = '<script>(function(){var id="' + id + '";function send(){try{' +
            'var h=Math.max(document.documentElement.scrollHeight||0,document.body?document.body.scrollHeight:0);' +
            'parent.postMessage({__alchemyId:id,__alchemyHeight:h},"*");}catch(e){}}' +
            'window.addEventListener("load",send);setTimeout(send,60);setTimeout(send,360);setTimeout(send,1200);' +
            'try{new ResizeObserver(send).observe(document.documentElement);}catch(e){}})();<\/script>';
        if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, script + '</body>');
        return html + script;
    }

    function guessHeight(html) {
        const m = String(html).match(/(?:^|[^-])height\s*:\s*(\d{3,4})px/i);
        const h = m ? Number(m[1]) : 0;
        return (h >= 240 && h <= 1200) ? h : 420;
    }

    /* ---------- 渲染期能力 ---------- */
    function renderBlock(blockText, chat, side) {
        if (!blockText || typeof blockText !== 'string') return null;
        const list = getRules()
            .filter(r => r.enabled && r.isHtmlTemplate && r.htmlTemplate)
            .sort((a, b) => (a.order || 0) - (b.order || 0));
        for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (!ruleAppliesTo(r, chat, side) || !sceneOk(r)) continue;
            const re = compiled(r);
            if (!re) continue;
            re.lastIndex = 0;
            const m = re.exec(blockText);
            if (!m) continue;
            const payload = r.parseMode === 'text' ? null : safeJson(m[1]);
            let html = fillTemplate(r.htmlTemplate, payload, m);
            const id = 'alr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            html = injectHeightReporter(html, id);
            const merged = { html, id, height: r.height || guessHeight(html), rule: r };
            if (r.renderMode === 'inline' && window.DOMPurify) {
                merged.inline = true;
            }
            return merged;
        }
        return null;
    }

    function applyText(text, phase, side, chat) {
        if (!text || typeof text !== 'string') return text;
        const list = getRules();
        let out = text;
        for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (!r.enabled || r.isHtmlTemplate || !r.pattern) continue;
            if (phase === 'display' ? !r.applyOnDisplay : !r.applyOnPrompt) continue;
            if (!ruleAppliesTo(r, chat, side) || !sceneOk(r)) continue;
            const re = compiled(r);
            if (!re) continue;
            re.lastIndex = 0;
            try { out = out.replace(re, r.replacement || ''); } catch (e) { /* 忽略单条 */ }
        }
        return out;
    }

    function lastUserText(history) {
        if (!Array.isArray(history)) return '';
        for (let i = history.length - 1; i >= 0; i--) {
            const m = history[i];
            if (!m || m.role !== 'user') continue;
            const c = m.content;
            if (typeof c === 'string') return c;
            if (Array.isArray(c)) return c.map(x => (x && x.text) || '').join(' ');
            if (Array.isArray(m.parts)) return m.parts.map(p => (p && p.text) || '').join(' ');
        }
        return '';
    }

    function buildPromptSection(chat, chatType, historySlice) {
        const list = getRules().filter(r => r.enabled && String(r.aiPrompt || '').trim());
        if (!list.length) return '';
        const lastUser = lastUserText(historySlice).toLowerCase();
        const parts = [];
        list.sort((a, b) => (a.order || 0) - (b.order || 0)).forEach(r => {
            if (!ruleAppliesTo(r, chat, 'ai') || !sceneOk(r)) return;
            if (r.triggerEnabled) {
                const kws = splitKeywords(r.triggerKeywords);
                if (!kws.length) return;
                const hit = kws.some(k => lastUser.indexOf(k.toLowerCase()) >= 0);
                if (!hit) return;
            }
            parts.push('\n\n【炼金术·' + r.name + '】\n' + String(r.aiPrompt).trim());
        });
        return parts.join('');
    }

    /* ---------- 导入 / 导出 ---------- */
    function collectImportList(raw) {
        if (!raw) return [];
        if (Array.isArray(raw)) return raw;
        const keys = ['rules', 'alchemyRules', 'list', 'data', 'templates', 'items'];
        for (let i = 0; i < keys.length; i++) {
            if (Array.isArray(raw[keys[i]])) return raw[keys[i]];
        }
        if (raw.pattern || raw.htmlTemplate || raw.aiPrompt) return [raw];
        return [];
    }

    function importRules(raw) {
        const list = collectImportList(raw);
        const rules = getRules();
        let added = 0;
        list.forEach((item, i) => {
            if (!item || typeof item !== 'object') return;
            if (!item.pattern && !item.htmlTemplate && !item.aiPrompt) return;
            const rule = normalizeRule(item, rules.length + i);
            rules.push(rule);
            added++;
        });
        if (added) persist();
        return added;
    }

    function serializeRule(r) {
        return {
            aiPrompt: r.aiPrompt || '',
            applyOnDisplay: r.applyOnDisplay ? 1 : 0,
            applyOnPrompt: r.applyOnPrompt ? 1 : 0,
            category: r.category || '',
            characterIds: r.characterIds || [],
            cssScope: r.cssScope || '',
            enabled: r.enabled ? 1 : 0,
            flags: r.flags || 'g',
            htmlTemplate: r.htmlTemplate || '',
            isHtmlTemplate: !!r.isHtmlTemplate,
            maxDepth: null,
            minDepth: null,
            name: r.name || '',
            order: Number(r.order) || 0,
            parseMode: r.parseMode || 'text',
            pattern: r.pattern || '',
            renderMode: r.renderMode || 'iframe',
            replacement: r.replacement || '',
            role: r.role || 'ai',
            scenes: r.scenes || ['chat'],
            scope: r.scope || 'global',
            triggerEnabled: r.triggerEnabled ? 1 : 0,
            triggerKeywords: r.triggerKeywords || '',
            trim: r.trim ? 1 : 0
        };
    }

    function downloadJson(filename, obj) {
        try {
            const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { try { URL.revokeObjectURL(url); a.remove(); } catch (e) { /* 忽略 */ } }, 1500);
            return true;
        } catch (e) { return false; }
    }

    function exportRules() {
        const rules = getRules();
        if (!rules.length) { toast('还没有规则可导出'); return; }
        const payload = rules.map(serializeRule);
        const name = ('炼金术_' + rules.length + '条_' + new Date().toISOString().slice(0, 10) + '.json');
        toast(downloadJson(name, payload) ? '已导出 ' + rules.length + ' 条（nuojiji 可直读）' : '导出失败');
    }

    let importInput = null;
    function pickFile() {
        if (!importInput) {
            importInput = document.createElement('input');
            importInput.type = 'file';
            importInput.accept = '.json,application/json';
            importInput.style.display = 'none';
            document.body.appendChild(importInput);
            importInput.addEventListener('change', () => {
                const file = importInput.files && importInput.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    try {
                        const raw = JSON.parse(String(reader.result || '{}'));
                        const n = importRules(raw);
                        if (!n) { toast('这个文件里没有能导入的规则'); return; }
                        render();
                        toast('已导入 ' + n + ' 条规则');
                    } catch (e) {
                        toast('解析失败：' + e.message);
                    }
                };
                reader.readAsText(file);
                importInput.value = '';
            });
        }
        importInput.click();
    }

    /* ---------- 列表 ---------- */
    let activeCat = CAT_ALL;

    function closeMenu() {
        const root = $('#' + SCREEN);
        const menu = root && $('#al-menu', root);
        const add = root && $('#al-new', root);
        if (menu) menu.hidden = true;
        if (add) { add.classList.remove('is-open'); add.setAttribute('aria-expanded', 'false'); }
    }
    function toggleMenu() {
        const root = $('#' + SCREEN);
        const menu = root && $('#al-menu', root);
        const add = root && $('#al-new', root);
        if (!menu || !add) return;
        const open = menu.hidden;
        menu.hidden = !open;
        add.classList.toggle('is-open', open);
        add.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function categories() {
        const set = [];
        getRules().forEach(r => {
            const c = (r.category || '').trim() || '未分类';
            if (set.indexOf(c) < 0) set.push(c);
        });
        return set;
    }

    function typeTag(r) {
        return r.isHtmlTemplate ? 'HTML' : '文本';
    }

    function metaOf(r) {
        const bits = [];
        if (r.pattern) bits.push('/' + r.pattern + '/' + r.flags);
        if (r.isHtmlTemplate) {
            bits.push(r.parseMode === 'json' ? 'JSON' : '文本');
            bits.push(r.renderMode === 'iframe' ? 'iframe' : '内联');
            bits.push('模板 ' + Math.round((r.htmlTemplate || '').length / 100) / 10 + 'k');
        } else {
            bits.push(r.replacement ? ('→ ' + r.replacement) : '→ 删除匹配');
        }
        if (r.aiPrompt) bits.push(r.triggerEnabled ? ('触发词 ' + (splitKeywords(r.triggerKeywords).length || 0)) : '常驻提示词');
        return bits.join(' · ');
    }

    function cardHtml(r) {
        const tags = ['<span class="al-tag' + (r.isHtmlTemplate ? ' is-on' : '') + '">' + typeTag(r) + '</span>'];
        if (r.category) tags.push('<span class="al-tag">' + esc(r.category) + '</span>');
        if (r.aiPrompt) tags.push('<span class="al-tag">提示词</span>');
        if (!r.enabled) tags.push('<span class="al-tag">已关</span>');
        return '<div class="al-card' + (r.enabled ? '' : ' is-off') + '" data-id="' + esc(r.id) + '">' +
            '<button type="button" class="al-card-main" data-edit="' + esc(r.id) + '">' +
                '<div class="al-card-name"><span class="al-card-name-text">' + esc(r.name) + '</span>' + tags.join('') + '</div>' +
                '<div class="al-card-meta">' + esc(metaOf(r)) + '</div>' +
            '</button>' +
            '<button type="button" class="al-switch' + (r.enabled ? ' is-on' : '') + '" data-toggle="' + esc(r.id) + '" aria-label="开关规则"><i></i></button>' +
        '</div>';
    }

    function render() {
        const root = $('#' + SCREEN);
        if (!root) return;
        closeMenu();
        const listView = $('#al-list-view', root);
        if (listView) listView.style.display = '';
        const editorView = $('#al-editor-view', root);
        if (editorView) { editorView.style.display = 'none'; editorView.innerHTML = ''; }

        const rules = getRules();
        const cats = [CAT_ALL].concat(categories());
        if (cats.indexOf(activeCat) < 0) activeCat = CAT_ALL;
        const catsEl = $('#al-cats', root);
        if (catsEl) {
            catsEl.innerHTML = cats.map(c =>
                '<button type="button" class="al-chip' + (c === activeCat ? ' is-on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>'
            ).join('');
        }

        const enabledCount = rules.filter(r => r.enabled).length;
        const alwaysPrompt = rules.filter(r => r.enabled && r.aiPrompt && !r.triggerEnabled).length;
        const shown = rules.filter(r => activeCat === CAT_ALL || ((r.category || '').trim() || '未分类') === activeCat)
            .sort((a, b) => (a.order || 0) - (b.order || 0));

        const scroll = $('#al-scroll', root);
        if (!scroll) return;
        scroll.innerHTML = shown.length
            ? '<div class="al-list">' + shown.map(cardHtml).join('') + '</div>'
            : '<div class="al-empty">' + (rules.length ? '这个分类下没有规则' : '还没有规则') + '</div>';
    }

    /* ---------- 编辑页 ---------- */
    let editingId = null;

    function seg(name, value, options) {
        return '<div class="al-seg" data-seg="' + name + '">' + options.map(o =>
            '<button type="button" class="al-seg-opt' + (o.v === value ? ' is-on' : '') + '" data-v="' + esc(o.v) + '">' + esc(o.t) + '</button>'
        ).join('') + '</div>';
    }

    function editorHtml(r) {
        const isHtml = r.isHtmlTemplate;
        return '<div class="al-header">' +
                '<button type="button" class="al-back" id="al-ed-back" aria-label="返回">‹</button>' +
                '<input type="text" class="al-ed-name" id="al-ed-name" maxlength="60" value="' + esc(r.name) + '" placeholder="规则名称">' +
                '<button type="button" class="al-ed-done" id="al-ed-save">保存</button>' +
                '<button type="button" class="al-icon-btn" id="al-ed-del" aria-label="删除">删</button>' +
            '</div>' +
            '<div class="al-ed-scroll" id="al-ed-scroll">' +
                '<div class="al-field"><label>分类</label>' +
                    '<input type="text" id="al-ed-cat" value="' + esc(r.category) + '" placeholder="例如：分享 / 小手机 / 八股净化"></div>' +

                '<div class="al-sec-head"><span>格式</span><span class="al-sec-hint">HTML 模板 / 纯文本替换</span></div>' +
                seg('kind', isHtml ? 'html' : 'text', [{ v: 'html', t: 'HTML 模板' }, { v: 'text', t: '纯文本' }]) +

                '<div class="al-field"><label>正则表达式（不带两侧斜杠）</label>' +
                    '<input type="text" class="al-mono" id="al-ed-pattern" value="' + esc(r.pattern) + '" placeholder="&lt;微博&gt;([\\s\\S]*?)&lt;/微博&gt;"></div>' +
                '<div class="al-row">' +
                    '<div class="al-field" style="flex:0 0 96px;"><label>flags</label>' +
                        '<input type="text" class="al-mono" id="al-ed-flags" value="' + esc(r.flags) + '" placeholder="gi"></div>' +
                    '<div class="al-field" style="flex:1;"><label>作用范围</label>' +
                        seg('role', r.role, [{ v: 'ai', t: '只 AI' }, { v: 'user', t: '只我' }, { v: 'both', t: '两边' }]) + '</div>' +
                '</div>' +

                '<div class="al-switch-row"><span>AI 回复显示前生效</span>' +
                    '<button type="button" class="al-switch' + (r.applyOnDisplay ? ' is-on' : '') + '" data-flag="applyOnDisplay" aria-label="显示前生效"><i></i></button></div>' +
                '<div class="al-switch-row"><span>发给 AI 前也处理（改我这边的文本）</span>' +
                    '<button type="button" class="al-switch' + (r.applyOnPrompt ? ' is-on' : '') + '" data-flag="applyOnPrompt" aria-label="发送前处理"><i></i></button></div>' +

                '<div id="al-ed-html" style="display:' + (isHtml ? '' : 'none') + ';">' +
                    '<div class="al-sec-head"><span>模板</span><span class="al-sec-hint">块里的内容按下面方式解析</span></div>' +
                    '<div class="al-row">' +
                        '<div class="al-field" style="flex:1;"><label>块内容</label>' +
                            seg('parseMode', r.parseMode, [{ v: 'json', t: 'JSON' }, { v: 'text', t: '原样文本' }]) + '</div>' +
                        '<div class="al-field" style="flex:1;"><label>渲染</label>' +
                            seg('renderMode', r.renderMode, [{ v: 'iframe', t: 'iframe' }, { v: 'inline', t: '内联' }]) + '</div>' +
                    '</div>' +
                    '<div class="al-field"><label>HTML 模板</label>' +
                        '<textarea class="al-mono al-template" id="al-ed-htmltemplate" rows="8" placeholder="整段 HTML。用 {{1.字段}} 取 JSON 里的值，{{1.名字.0}} 取首字。">' + esc(r.htmlTemplate) + '</textarea></div>' +
                '</div>' +

                '<div id="al-ed-text" style="display:' + (isHtml ? 'none' : '') + ';">' +
                    '<div class="al-sec-head"><span>替换</span><span class="al-sec-hint">命中后换成什么</span></div>' +
                    '<div class="al-field"><label>替换成（留空＝删掉匹配到的内容，可用 $1）</label>' +
                        '<input type="text" class="al-mono" id="al-ed-replacement" value="' + esc(r.replacement) + '" placeholder="留空就删除"></div>' +
                '</div>' +

                '<div class="al-sec-head"><span>提示词</span><span class="al-sec-hint">让 AI 知道该输出什么格式</span></div>' +
                '<div class="al-field"><label>注入的提示词</label>' +
                    '<textarea class="al-mono" id="al-ed-aiprompt" rows="5" placeholder="这段会拼进系统提示词：教 AI 该输出什么格式 / 该避开什么写法。">' + esc(r.aiPrompt) + '</textarea></div>' +
                seg('triggerMode', r.triggerEnabled ? 'keyword' : 'always', [{ v: 'always', t: '每轮都注入' }, { v: 'keyword', t: '触发词命中才注入' }]) +
                '<div class="al-field" id="al-ed-kw-wrap" style="display:' + (r.triggerEnabled ? '' : 'none') + ';"><label>触发词（逗号分隔）</label>' +
                    '<input type="text" id="al-ed-keywords" value="' + esc(r.triggerKeywords) + '" placeholder="微博，热搜，刷微博"></div>' +

                '<div class="al-sec-head"><span>试跑</span><span class="al-sec-hint">粘贴一段带标记的文本</span></div>' +
                '<div class="al-field"><textarea class="al-mono" id="al-test-input" rows="4" placeholder="把要测的一段文本粘进来：纯文本规则测替换效果，HTML 规则测模板渲染。"></textarea></div>' +
                '<div class="al-ed-actions"><button type="button" class="al-btn" id="al-test-run">试跑这条规则</button></div>' +
                '<div class="al-preview" id="al-test-result"><span class="al-preview-empty">结果会显示在这里</span></div>' +
                '<div style="height:26px;"></div>' +
            '</div>';
    }

    function openEditor(id) {
        const r = getRules().find(x => x.id === id);
        if (!r) return;
        editingId = id;
        const root = $('#' + SCREEN);
        const listView = $('#al-list-view', root);
        const editorView = $('#al-editor-view', root);
        if (!root || !editorView) return;
        if (listView) listView.style.display = 'none';
        editorView.style.display = 'flex';
        editorView.innerHTML = editorHtml(r);
        editorView.__draft = {
            isHtmlTemplate: r.isHtmlTemplate,
            parseMode: r.parseMode,
            renderMode: r.renderMode,
            role: r.role,
            applyOnDisplay: r.applyOnDisplay,
            applyOnPrompt: r.applyOnPrompt,
            triggerEnabled: r.triggerEnabled
        };
        const scroll = $('#al-ed-scroll', editorView);
        if (scroll) scroll.scrollTop = 0;
    }

    function readEditor() {
        const view = $('#al-editor-view');
        if (!view) return null;
        const d = view.__draft || {};
        return {
            name: ($('#al-ed-name', view) || {}).value || '未命名规则',
            category: ($('#al-ed-cat', view) || {}).value || '',
            pattern: ($('#al-ed-pattern', view) || {}).value || '',
            flags: ($('#al-ed-flags', view) || {}).value || 'g',
            replacement: ($('#al-ed-replacement', view) || {}).value || '',
            htmlTemplate: ($('#al-ed-htmltemplate', view) || {}).value || '',
            aiPrompt: ($('#al-ed-aiprompt', view) || {}).value || '',
            triggerKeywords: ($('#al-ed-keywords', view) || {}).value || '',
            isHtmlTemplate: !!d.isHtmlTemplate,
            parseMode: d.parseMode || 'json',
            renderMode: d.renderMode || 'iframe',
            role: d.role || 'ai',
            applyOnDisplay: !!d.applyOnDisplay,
            applyOnPrompt: !!d.applyOnPrompt,
            triggerEnabled: !!d.triggerEnabled
        };
    }

    function saveEditor() {
        const data = readEditor();
        if (!data) return;
        if (data.pattern) {
            try { new RegExp(data.pattern, data.flags.indexOf('g') >= 0 ? data.flags : data.flags + 'g'); }
            catch (e) { toast('正则写错了：' + e.message); return; }
        }
        const r = getRules().find(x => x.id === editingId);
        if (!r) return;
        Object.assign(r, data);
        r.flags = (String(r.flags || 'g').replace(/[^gimsuy]/g, '') || 'g');
        persist();
        toast('已保存');
        editingId = null;
        render();
    }

    function runPreview() {
        const data = readEditor();
        const box = $('#al-test-result');
        const input = $('#al-test-input');
        if (!data || !box || !input) return;
        const text = input.value || '';
        if (!text.trim()) { box.innerHTML = '<span class="al-preview-empty">先粘贴一段测试文本</span>'; return; }
        if (!data.pattern) { box.innerHTML = '<span class="al-preview-empty">这条规则没有正则，没法试跑</span>'; return; }
        let re;
        try {
            re = new RegExp(data.pattern, data.flags.indexOf('g') >= 0 ? data.flags : data.flags + 'g');
        } catch (e) {
            box.innerHTML = '<span class="al-preview-empty">正则写错了：' + esc(e.message) + '</span>';
            return;
        }
        re.lastIndex = 0;
        const m = re.exec(text);
        if (!m) { box.innerHTML = '<span class="al-preview-empty">没匹配到</span>'; return; }
        if (!data.isHtmlTemplate) {
            const out = text.replace(re, data.replacement || '');
            box.innerHTML = '<div class="al-preview-label">替换结果</div><pre class="al-pre">' + esc(out) + '</pre>';
            return;
        }
        const payload = data.parseMode === 'text' ? null : safeJson(m[1]);
        if (data.parseMode !== 'text' && !payload) {
            box.innerHTML = '<span class="al-preview-empty">抓到的内容不是合法 JSON，填模板会得到空值</span>';
            return;
        }
        let html = fillTemplate(data.htmlTemplate || '', payload, m);
        if (!html) { box.innerHTML = '<span class="al-preview-empty">模板是空的</span>'; return; }
        const frame = document.createElement('iframe');
        frame.style.cssText = 'width:100%;height:' + (data.height || guessHeight(html)) + 'px;border:none;background:#fff;border-radius:12px;';
        frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms');
        frame.srcdoc = html;
        box.innerHTML = '<div class="al-preview-label">渲染结果</div>';
        box.appendChild(frame);
    }

    /* ---------- 事件 ---------- */
    function bindOnce() {
        const root = $('#' + SCREEN);
        if (!root || root.__alBound) return;
        root.__alBound = true;

        root.addEventListener('click', (ev) => {
            const t = ev.target;

            if (!t.closest('#al-menu') && !t.closest('#al-new')) closeMenu();

            if (t.closest('#al-new')) { toggleMenu(); return; }

            const catBtn = t.closest('[data-cat]');
            if (catBtn) { activeCat = catBtn.dataset.cat; render(); return; }

            if (t.closest('#al-back')) {
                if (typeof switchScreen === 'function') switchScreen('home-screen');
                return;
            }

            const toggle = t.closest('[data-toggle]');
            if (toggle) {
                const r = getRules().find(x => x.id === toggle.dataset.toggle);
                if (r) { r.enabled = !r.enabled; persist(); render(); }
                return;
            }
            const edit = t.closest('[data-edit]');
            if (edit) { openEditor(edit.dataset.edit); return; }

            if (t.closest('#al-import')) { closeMenu(); pickFile(); return; }
            if (t.closest('#al-export')) { closeMenu(); exportRules(); return; }
            if (t.closest('#al-menu-new')) {
                closeMenu();
                const rule = normalizeRule({ name: '新规则', category: activeCat === CAT_ALL ? '' : activeCat, pattern: '', flags: 'g', isHtmlTemplate: false, applyOnDisplay: 1, applyOnPrompt: 0, role: 'ai', order: Date.now() % 100000 }, getRules().length);
                getRules().push(rule);
                persist();
                openEditor(rule.id);
                return;
            }

            /* 编辑页 */
            const segBtn = t.closest('.al-seg-opt');
            if (segBtn) {
                const wrap = segBtn.closest('.al-seg');
                const name = wrap.dataset.seg;
                $$('.al-seg-opt', wrap).forEach(b => b.classList.remove('is-on'));
                segBtn.classList.add('is-on');
                const view = $('#al-editor-view');
                const d = (view && view.__draft) || {};
                const v = segBtn.dataset.v;
                if (name === 'kind') {
                    d.isHtmlTemplate = (v === 'html');
                    const htmlBox = $('#al-ed-html');
                    const textBox = $('#al-ed-text');
                    if (htmlBox) htmlBox.style.display = d.isHtmlTemplate ? '' : 'none';
                    if (textBox) textBox.style.display = d.isHtmlTemplate ? 'none' : '';
                } else if (name === 'triggerMode') {
                    d.triggerEnabled = (v === 'keyword');
                    const kw = $('#al-ed-kw-wrap');
                    if (kw) kw.style.display = d.triggerEnabled ? '' : 'none';
                } else if (name === 'parseMode' || name === 'renderMode' || name === 'role') {
                    d[name] = v;
                }
                if (view) view.__draft = d;
                return;
            }
            const flagBtn = t.closest('[data-flag]');
            if (flagBtn) {
                const view = $('#al-editor-view');
                const d = (view && view.__draft) || {};
                const key = flagBtn.dataset.flag;
                d[key] = !d[key];
                flagBtn.classList.toggle('is-on', d[key]);
                if (view) view.__draft = d;
                return;
            }
            if (t.closest('#al-ed-back')) {
                /* 新建后没填任何东西就退回：别留一条空规则在列表里 */
                const draft = getRules().find(x => x.id === editingId);
                if (draft && !draft.pattern && !draft.htmlTemplate && !draft.aiPrompt && !draft.replacement) {
                    db.alchemyRules = getRules().filter(x => x.id !== editingId);
                    persist();
                }
                editingId = null;
                render();
                return;
            }
            if (t.closest('#al-ed-save')) { saveEditor(); return; }
            if (t.closest('#al-ed-del')) {
                const r = getRules().find(x => x.id === editingId);
                if (!r) return;
                if (!confirm('删除「' + r.name + '」？')) return;
                db.alchemyRules = getRules().filter(x => x.id !== editingId);
                persist();
                editingId = null;
                render();
                toast('已删除');
                return;
            }
            if (t.closest('#al-test-run')) { runPreview(); return; }
        });
    }

    function open() {
        bindOnce();
        if (typeof switchScreen === 'function') switchScreen(SCREEN);
        render();
    }

    /* ---------- 对外 ---------- */
    window.Alchemy = {
        open,
        render,
        renderBlock,
        applyText,
        buildPromptSection,
        importRules,
        exportRules,
        getRules
    };

    /* iframe 自适应高度 */
    window.addEventListener('message', (ev) => {
        const d = ev.data;
        if (!d || !d.__alchemyId || !d.__alchemyHeight) return;
        const id = String(d.__alchemyId).replace(/["\\]/g, '');
        const frame = document.querySelector('iframe[data-alchemy-id="' + id + '"]');
        if (!frame) return;
        const h = Math.max(120, Math.min(Number(d.__alchemyHeight) || 0, 1600));
        frame.style.height = h + 'px';
    });

    document.addEventListener('DOMContentLoaded', () => { try { bindOnce(); } catch (e) { /* 忽略 */ } });
    if (document.readyState !== 'loading') { try { bindOnce(); } catch (e) { /* 忽略 */ } }
})();