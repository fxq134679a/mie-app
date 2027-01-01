// --- 聊天颜文字：角色只选情绪标签，程序按绑定的分类/描述挑颜文字 ---
(function (global) {
    const TAG_RE = /\{\{\s*颜文字\s*[:：]\s*([^{}\n]{1,60}?)\s*\}\}/g;
    const lastPicked = new Map();

    function splitList(value) {
        return String(value == null ? '' : value)
            .split(/[,，]+/)
            .map(s => s.trim())
            .filter(Boolean);
    }

    function normalizeTag(value) {
        return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function getVisibleCats() {
        try {
            if (typeof global.kaoVisibleCats === 'function') return global.kaoVisibleCats() || [];
        } catch (e) { /* ignore */ }
        try {
            if (typeof kaoVisibleCats === 'function') return kaoVisibleCats() || [];
        } catch (e) { /* ignore */ }
        const raw = (global.db && Array.isArray(global.db.kaomojiData)) ? global.db.kaomojiData : [];
        return raw.filter(c => c && typeof c === 'object' && !c.hidden);
    }

    function getAllCategories() {
        const names = [];
        getVisibleCats().forEach(cat => {
            const name = String(cat && cat.name != null ? cat.name : '').trim();
            if (name && names.indexOf(name) < 0) names.push(name);
        });
        return names;
    }

    function getCategoryPreview(categoryName, limit) {
        const target = String(categoryName == null ? '' : categoryName).trim();
        if (!target) return [];
        const max = Math.max(1, parseInt(limit, 10) || 3);
        const cat = getVisibleCats().find(c => String(c && c.name != null ? c.name : '').trim() === target);
        if (!cat) return [];
        const out = [];
        const seen = new Set();
        (Array.isArray(cat.items) ? cat.items : []).forEach(item => {
            if (out.length >= max) return;
            const text = textOf(item).trim();
            if (!text || seen.has(text)) return;
            seen.add(text);
            out.push(text);
        });
        return out;
    }

    function textOf(item) {
        try { if (typeof global.kaoText === 'function') return global.kaoText(item); } catch (e) { /* ignore */ }
        if (item && typeof item === 'object') return String(item.t || '');
        return String(item == null ? '' : item);
    }

    function descOf(item) {
        try { if (typeof global.kaoDesc === 'function') return global.kaoDesc(item); } catch (e) { /* ignore */ }
        if (item && typeof item === 'object') return String(item.d || '');
        return '';
    }

    function collectPool(chat) {
        const bound = splitList(chat && chat.kaomojiGroups);
        const boundSet = new Set(bound);
        const tagMap = new Map();
        const order = [];
        const entries = [];
        let total = 0;

        if (!boundSet.size) return { entries, tagMap, tags: [], total };

        getVisibleCats().forEach(cat => {
            const catName = String(cat && cat.name != null ? cat.name : '').trim();
            if (!catName || !boundSet.has(catName)) return;
            const catKey = normalizeTag(catName);
            if (catKey && order.indexOf(catKey) < 0) order.push(catKey);
            const seenText = new Set();
            (Array.isArray(cat.items) ? cat.items : []).forEach(item => {
                const text = textOf(item).trim();
                if (!text || seenText.has(text)) return;
                seenText.add(text);
                total++;
                const tags = new Set();
                if (catKey) tags.add(catKey);
                splitList(descOf(item)).forEach(d => {
                    const k = normalizeTag(d);
                    if (k) tags.add(k);
                });
                const entry = { text, cat: catName, tags };
                entries.push(entry);
                tags.forEach(k => {
                    if (!tagMap.has(k)) tagMap.set(k, []);
                    tagMap.get(k).push(entry);
                    if (order.indexOf(k) < 0) order.push(k);
                });
            });
        });

        return { entries, tagMap, tags: order.slice(0, 40), total };
    }

    function pickForTag(rawTag, chat) {
        const key = normalizeTag(rawTag);
        if (!key) return '';
        const pool = collectPool(chat);
        const list = pool.tagMap.get(key) || [];
        if (!list.length) return '';
        const chatKey = chat && chat.id != null ? String(chat.id) : '';
        let candidates = list;
        if (chatKey && list.length > 1) {
            const last = lastPicked.get(chatKey);
            const filtered = list.filter(item => item.text !== last);
            if (filtered.length) candidates = filtered;
        }
        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        if (chatKey && chosen) lastPicked.set(chatKey, chosen.text);
        return chosen ? chosen.text : '';
    }

    function resolveMarkers(text, chat) {
        const src = String(text == null ? '' : text);
        if (src.indexOf('颜文字') < 0) return src;
        let changed = false;
        let out = src.replace(TAG_RE, (m, tag) => {
            changed = true;
            return pickForTag(tag, chat) || '';
        });
        if (!changed) return src;
        out = out.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([，。！？、,.!?~～])/g, '$1').trim();
        return out;
    }

    function buildPromptSection(chat) {
        const pool = collectPool(chat);
        if (!pool.entries.length || !pool.tags.length) return '';
        return `\n[颜文字]\n你可以在普通消息文字里偶尔用颜文字表达情绪，但不要自己写颜文字符号，只写情绪标签，系统会按标签从你绑定的颜文字分类里挑一个替换显示。\n写法：在普通消息文字里加 {{颜文字:标签}}，例如：今天好累呀 {{颜文字:困}}\n可用标签：[${pool.tags.join('、')}]\n规则：\n- 标签只能从可用标签里选，不要编造列表外的标签；标签只表示你此刻的情绪、语气或状态。\n- 只在情绪明显、想卖萌或缓和语气时偶尔用，一条消息最多 1 个，不要每条都加，不要连续两条都用。\n- 不要直接写颜文字符号，也不要在标记里写别的内容；没有合适的标签就不用。\n`;
    }

    global.ChatKaomoji = {
        splitList,
        normalizeTag,
        getAllCategories,
        getCategoryPreview,
        collectPool,
        pickForTag,
        resolveMarkers,
        buildPromptSection
    };
})(typeof window !== 'undefined' ? window : globalThis);
