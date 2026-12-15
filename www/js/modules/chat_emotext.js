/* 情绪文字特效：角色消息里的情绪词加动画——「冷」发抖、「伤心/难过/哭」扭动。
   在气泡渲染完之后对 DOM 文本节点做一次包裹，不碰墨水（.mie-dust）和已包裹的部分。
   每条规则可按角色单独开关（chat.emotextRules[key] = false 关闭）；
   触发词全局可编辑（设置页点击规则名修改，逗号分隔），存 localStorage。 */
(function () {
    const DEFAULT_RULES = [
        { key: 'shiver', cls: 'emo-shiver', label: '发抖', words: ['好冷', '冷'] },
        { key: 'wobble', cls: 'emo-wobble', label: '扭动', words: ['伤心', '难过', '想哭', '哭'] },
        { key: 'bounce', cls: 'emo-bounce', label: '蹦跳', words: ['开心', '高兴', '哈哈'] },
        { key: 'heartbeat', cls: 'emo-heartbeat', label: '心跳', words: ['心动', '害羞', '喜欢', '想你'] },
        { key: 'angry', cls: 'emo-shake', label: '怒抖', words: ['生气', '气死', '哼'] },
        { key: 'sleepy', cls: 'emo-sway', label: '犯困', words: ['困', '累'] }
    ];
    const WORDS_KEY = 'mieEmotextWords';
    const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'IFRAME']);

    let wordOverrides = {};
    try { wordOverrides = JSON.parse(localStorage.getItem(WORDS_KEY) || '{}') || {}; } catch (e) { wordOverrides = {}; }

    function rulesFor(state) {
        state = state || {};
        return DEFAULT_RULES
            .filter(r => state[r.key] !== false)
            .map(r => {
                const w = (wordOverrides[r.key] && wordOverrides[r.key].length) ? wordOverrides[r.key] : r.words;
                return { cls: r.cls, words: w };
            })
            .filter(r => r.words.length)
            .map(r => ({ cls: r.cls, re: new RegExp(r.words.slice().sort((a, b) => b.length - a.length).join('|'), 'g') }));
    }

    function saveWords() {
        try { localStorage.setItem(WORDS_KEY, JSON.stringify(wordOverrides)); } catch (e) { /* 忽略 */ }
    }

    function wrapNode(node, re, cls) {
        const text = node.textContent;
        re.lastIndex = 0;
        if (!re.test(text)) return;
        re.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0, m;
        while ((m = re.exec(text))) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            const span = document.createElement('span');
            span.className = cls;
            span.textContent = m[0];
            frag.appendChild(span);
            last = m.index + m[0].length;
            if (m[0].length === 0) re.lastIndex++;
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        node.parentNode.replaceChild(frag, node);
    }

    /* root：一个 .bubble-content 或整个气泡；chat：角色数据（emotextEnabled 总开关 + emotextRules 各规则开关） */
    function apply(root, chat) {
        if (!root) return;
        if (!chat || chat.emotextEnabled === false) return;
        const patterns = rulesFor(chat.emotextRules);
        for (const { re, cls } of patterns) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
                acceptNode(n) {
                    const p = n.parentElement;
                    if (!p || SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
                    if (p.closest('.mie-dust, [class*="emo-"], .eg-root')) return NodeFilter.FILTER_REJECT;
                    return NodeFilter.FILTER_ACCEPT;
                }
            });
            const hits = [];
            let n;
            while ((n = walker.nextNode())) hits.push(n);
            for (const t of hits) wrapNode(t, re, cls);
        }
    }

    /* 设置页：规则列表（点击规则名可编辑触发词，逗号分隔） */
    function renderSettings(chat) {
        const list = document.getElementById('emotext-rules-list');
        if (!list) return;
        const state = (chat && chat.emotextRules) || {};
        list.innerHTML = '';
        DEFAULT_RULES.forEach((r, i) => {
            const words = (wordOverrides[r.key] && wordOverrides[r.key].length) ? wordOverrides[r.key] : r.words;
            const item = document.createElement('div');
            item.className = 'kkt-item';
            if (i === DEFAULT_RULES.length - 1) item.style.borderBottom = 'none';
            item.innerHTML = '<div class="kkt-item-label" data-emotext-edit="' + r.key + '" style="cursor:pointer;">' + r.label +
                '<span style="color:#999; font-size:calc(12px * var(--app-font-scale, 1)); margin-left:8px;">' + words.join('、') + '</span></div>' +
                '<div class="kkt-item-control"><label class="kkt-switch"><input type="checkbox" data-emotext-rule="' + r.key + '"' +
                (state[r.key] === false ? '' : ' checked') + '><span class="kkt-slider"></span></label></div>';
            list.appendChild(item);
        });
        list.querySelectorAll('[data-emotext-edit]').forEach(label => {
            label.addEventListener('click', () => startEdit(list, label));
        });
    }

    function startEdit(list, label) {
        if (list.querySelector('.emotext-word-input')) return;
        const key = label.dataset.emotextEdit;
        const rule = DEFAULT_RULES.find(r => r.key === key);
        const current = (wordOverrides[key] && wordOverrides[key].length) ? wordOverrides[key] : rule.words;
        const editor = document.createElement('div');
        editor.style.cssText = 'flex:1; min-width:0; display:flex; align-items:center; gap:8px;';
        editor.innerHTML = '<input class="emotext-word-input" style="flex:1; min-width:0; border:1px solid #ddd; border-radius:8px; padding:6px 10px; font-size:calc(13px * var(--app-font-scale, 1)); color:#333; background:#fff;" value="' + current.join('，') + '">' +
            '<button type="button" class="emotext-word-save" style="border:none; background:rgba(0,0,0,0.07); color:#666; font-size:calc(12px * var(--app-font-scale, 1)); padding:5px 12px; border-radius:999px; cursor:pointer; flex-shrink:0;">保存</button>';
        label.replaceWith(editor);
        const input = editor.querySelector('input');
        input.focus();
        input.select();
        const commit = () => {
            const parsed = input.value.split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean);
            if (parsed.length) { wordOverrides[key] = parsed; saveWords(); }
            renderSettings(window.__emotextChatForRender || null);
        };
        editor.querySelector('.emotext-word-save').addEventListener('click', commit);
        input.addEventListener('keydown', ev => { if (ev.key === 'Enter') commit(); });
        input.addEventListener('blur', () => setTimeout(() => { if (document.body.contains(input)) commit(); }, 120));
    }

    function saveSettings(chat) {
        if (!chat) return;
        const state = {};
        document.querySelectorAll('#emotext-rules-list input[data-emotext-rule]').forEach(sw => {
            state[sw.dataset.emotextRule] = sw.checked;
        });
        chat.emotextRules = state;
    }

    window.MieEmoText = { apply, renderSettings, saveSettings };
})();