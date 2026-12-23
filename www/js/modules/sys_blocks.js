/* ===== 系统板块库 =====
   把 app 自己拼进提示词的那些内置段落（人设 / 世界书 / 记忆 / 格式 / 行为），
   也变成「板块」：每套预设可以单独决定这些段落开不开。

   数据放在预设对象上，只存和库默认不一样的那几个 key：
       preset.sysBlocks = { worldbook: false, memory: false }

   生效顺序（后面的盖前面的）：
       库默认（全开） → 同场景内置默认预设的 sysBlocks → 当前激活 / 角色绑定那套的 sysBlocks

   两种接法：
       1. SysBlocks.apply(text, character, scope)   按标记把整段删掉（用于成对的 <段落> 包起来的块）
       2. SysBlocks.on(character, scope, key)       单独问一个开关（给源码里的 if 用）
   没接入的地方调用 on() 一律返回 true，等于「不关」。

   注意：本文件只负责开关和删除；各场景的提示词要在自己的构建函数里调用才算接上。
   已接入：线上私聊（chat_ai_prompt）、线上群聊（group_chat）、电话（chat_ai_call，群电话走群聊那套）、
           线下单人 / 多人（tmoment_html 的 sysPrompt）。 */

(function () {
    'use strict';

    const CAT_ORDER = ['人设', '世界', '时间', '记忆', '格式', '通话', '行为'];

    /* 老版 10 大类 key：现在拆成了细板块，旧预设里存的粗 key 仍当「父开关」兼容：
       比如旧预设的 worldbook:false 会让四档世界书都默认关掉；单独再开某档会在预设里写显式 true。
       这些 key 不再出现在界面列表里，只在读写开关时做兜底。 */
    const LEGACY_KEYS = { worldbook: 1, memory: 1, guideline: 1 };

    /* defaultOn: 库默认开不开
       legacy: 旧版粗开关 key 列表（当前细板块没显式设置时看它们）
       pairs: 成对标记，[开头, 结尾]，成对删（找不到结尾就不动，宁可不删）
       gate: 'source' 表示这段由提示词构建函数里的 if 直接跳过，这里不做文本处理 */
    const LIB = [
        { key: 'persona', name: '角色设定', cat: '人设', defaultOn: true,
          desc: '角色名、当前状态、人设正文、关系阶段提醒',
          pairs: [['<角色设定>', '</角色设定>'], ['<char_settings>', '</char_settings>']] },
        { key: 'userPersona', name: '用户人设', cat: '人设', defaultOn: true,
          desc: '你（用户）的人设和硬性要求',
          pairs: [['<用户人设>', '</用户人设>'], ['<user_settings>', '</user_settings>']] },
        { key: 'worldbookJailbreak', name: '世界书 · 最高优先级', cat: '世界', defaultOn: true, legacy: ['worldbook'],
          desc: '世界书里最高优先级 / 破限档的条目', gate: 'source' },
        { key: 'worldbookHigh', name: '世界书 · 高优先级', cat: '世界', defaultOn: true, legacy: ['worldbook'],
          desc: '关键词/常驻触发的高优先级世界书条目', gate: 'source' },
        { key: 'worldbookMedium', name: '世界书 · 背景设定', cat: '世界', defaultOn: true, legacy: ['worldbook'],
          desc: '背景设定档的世界书条目', gate: 'source' },
        { key: 'worldbookLow', name: '世界书 · 补充细节', cat: '世界', defaultOn: true, legacy: ['worldbook'],
          desc: '低优先级/补充细节档的世界书条目', gate: 'source' },
        { key: 'time', name: '当前时间', cat: '时间', defaultOn: true,
          desc: '现实时间、昼夜与作息提示（关掉等于让 TA 不强调时间）', gate: 'source' },
        { key: 'memoryLong', name: '长期记忆（事实 / 自我认知）', cat: '记忆', defaultOn: true, legacy: ['memory'],
          desc: 'MemoryCore 里的长期事实和角色自我认知', gate: 'source' },
        { key: 'bridge', name: '牵绊记忆（从前 / 挂念 / 约定）', cat: '记忆', defaultOn: true, legacy: ['memory'],
          desc: '从前一起经历过的事、TA 还挂念的事、还没兑现的约定', gate: 'source' },
        { key: 'memoryRecap', name: '剧情总结（原文 / 重点 / 提要）', cat: '记忆', defaultOn: true, legacy: ['memory'],
          desc: '日记、总结沉淀下来的往事背景：相关原文、重点总结、近期提要', gate: 'source' },
        { key: 'keepsake', name: '收藏库（ta 的手）', cat: '记忆', defaultOn: true,
          desc: '纪念物和每轮事实提示', gate: 'source' },
        { key: 'format', name: '消息格式 / 指令说明', cat: '格式', defaultOn: true,
          desc: '输出格式清单和各种隐藏指令',
          pairs: [['<消息格式库>', '</消息格式库>'], ['<logic_rules>', '</logic_rules>'], ['<output_formats>', '</output_formats>']] },
        { key: 'status', name: '状态栏格式', cat: '格式', defaultOn: true,
          desc: '状态栏写法、更新节奏、总结记录', gate: 'source' },
        { key: 'callRules', name: '通话规则', cat: '通话', defaultOn: true, legacy: ['guideline'],
          desc: '电话里的实时互动要求、输出格式与通话准则', gate: 'source' },
        { key: 'callLog', name: '通话前的文字聊天记录', cat: '通话', defaultOn: true,
          desc: '拨号前最近一段文字聊天作为通话背景（recent_chat_context）', gate: 'source' },
        { key: 'humanlike', name: '丰富剧情 / 真人节奏', cat: '行为', defaultOn: true, legacy: ['guideline'],
          desc: '丰富生活细节、模拟真人的聊天节奏和群聊氛围', gate: 'source' },
        { key: 'discipline', name: '破开套路 / 防复读', cat: '行为', defaultOn: true, legacy: ['guideline'],
          desc: '避免重复套路、特殊消息不滥用、防复读', gate: 'source' },
        { key: 'moments', name: '朋友圈须知', cat: '行为', defaultOn: true,
          desc: '发动态、评论、私密动态的规则', gate: 'source' }
    ];

    const BY_KEY = {};
    LIB.forEach(b => { BY_KEY[b.key] = b; });

    function libOf(key) { return BY_KEY[key] || null; }

    function isKnownKey(key) {
        return !!(BY_KEY[key] || LEGACY_KEYS[key]);
    }

    /* 旧预设粗开关里有没有显式关掉（只影响「设回默认开」时要不要保留显式覆盖） */
    function legacyOff(preset, lib) {
        if (!preset || !preset.sysBlocks || !lib || !lib.legacy) return false;
        return lib.legacy.some(lk => preset.sysBlocks[lk] === false);
    }

    /* 这套预设自己的开关值（编辑器用，不看当前聊天对象） */
    function stateOf(preset, key) {
        const lib = libOf(key);
        const def = !lib || lib.defaultOn !== false;
        if (!preset || !preset.sysBlocks) return def;
        const map = preset.sysBlocks;
        if (typeof map[key] !== 'undefined') return !!map[key];
        if (lib && lib.legacy) {
            for (let i = 0; i < lib.legacy.length; i++) {
                const lk = lib.legacy[i];
                if (typeof map[lk] !== 'undefined') return !!map[lk];
            }
        }
        return def;
    }

    /* 写开关：和库默认一样就把 key 删掉，保持数据干净；
       但如果旧粗开关是关着的，细板块要显式写 true 才能盖过旧开关 */
    function setState(preset, key, val) {
        if (!preset) return;
        const lib = libOf(key);
        const def = !lib || lib.defaultOn !== false;
        preset.sysBlocks = preset.sysBlocks || {};
        const map = preset.sysBlocks;
        if (!!val === def) {
            if (legacyOff(preset, lib)) map[key] = !!val;
            else delete map[key];
        } else {
            if (legacyOff(preset, lib)) delete map[key];
            else map[key] = !!val;
        }
        if (!Object.keys(map).length) delete preset.sysBlocks;
    }

    /* 某个角色（或群）在当前场景下，这个板块开不开 */
    function on(character, scope, key) {
        const lib = libOf(key);
        if (!lib) return true;
        const sc = scope || 'online_solo';
        let list = [];
        try {
            if (typeof _collectActiveChatPresets === 'function') list = _collectActiveChatPresets(character, sc) || [];
        } catch (e) { list = []; }
        for (let i = list.length - 1; i >= 0; i--) {
            const map = list[i] && list[i].sysBlocks;
            if (!map) continue;
            if (typeof map[key] !== 'undefined') return !!map[key];
            if (lib.legacy) {
                for (let j = 0; j < lib.legacy.length; j++) {
                    const lk = lib.legacy[j];
                    if (typeof map[lk] !== 'undefined') return !!map[lk];
                }
            }
        }
        return lib.defaultOn !== false;
    }

    function removePair(text, start, end) {
        let out = text;
        let idx = out.indexOf(start);
        let guard = 0;
        while (idx >= 0 && guard < 20) {
            guard++;
            const stop = out.indexOf(end, idx + start.length);
            if (stop < 0) break;                       // 只有开头没有结尾：不动，免得删坏
            out = out.slice(0, idx) + out.slice(stop + end.length);
            idx = out.indexOf(start);
        }
        return out;
    }

    /* 按当前场景的开关，把成对包裹的段落整段删掉 */
    function apply(text, character, scope) {
        if (!text || typeof text !== 'string') return text;
        let out = text;
        LIB.forEach(b => {
            if (!b.pairs || !b.pairs.length) return;
            if (on(character, scope, b.key)) return;
            b.pairs.forEach(pair => { out = removePair(out, pair[0], pair[1]); });
        });
        return out;
    }

    /* ===== 每套预设的思维链选择 =====
       数据：preset.thinking = { mode, presetId, callPresetId, custom }
         mode: 'follow' 跟随全局 | 'off' 这套不让 AI 思考 | 'preset' 指定某套思维链预设 | 'custom' 自己写一段
       生效顺序和上面一样：后面的盖前面的（同场景内置默认预设 → 绑定 / 启用那套）。
       优先级：预设级 > 全局；但角色自己在聊天设置里关掉了思维链（thinkingPanelMode='off'）时以角色为准。*/
    const THINK_MODES = [
        { id: 'follow', name: '跟随全局', desc: '和「思维链设置」里当时选的那套一致，这里什么都不改' },
        { id: 'off', name: '不思考', desc: '这套预设不让 AI 想，不出 <thinking>，直接回正文' },
        { id: 'preset', name: '用指定的一套', desc: '聊天用一套、电话可以另选一套（留空就跟随全局）' },
        { id: 'custom', name: '自己写一段', desc: '用这段文字替换整套思维链，聊天和电话都用它' }
    ];

    function isCallScope(sc) { return String(sc || '').indexOf('call') === 0; }

    /* 这套预设有没有自己的思维链设置；没有就返回 null */
    function thinkOf(preset) {
        const t = preset && preset.thinking;
        if (!t || typeof t !== 'object') return null;
        const mode = ['off', 'preset', 'custom'].indexOf(t.mode) >= 0 ? t.mode : 'follow';
        if (mode === 'follow') return null;
        return {
            mode: mode,
            presetId: String(t.presetId || ''),
            callPresetId: String(t.callPresetId || ''),
            custom: String(t.custom || ''),
            from: preset.name || ''
        };
    }

    /* 编辑器用：读这套预设自己的设置（始终有四个字段） */
    function thinkState(preset) {
        return thinkOf(preset) || { mode: 'follow', presetId: '', callPresetId: '', custom: '', from: '' };
    }

    /* 编辑器用：改一步（mode 选择 / 换预设 / 改文字），空值不落库 */
    function setThink(preset, patch) {
        if (!preset) return;
        const cur = thinkState(preset);
        const next = {
            mode: (patch && patch.mode) || cur.mode,
            presetId: (typeof patch.presetId === 'string') ? patch.presetId : cur.presetId,
            callPresetId: (typeof patch.callPresetId === 'string') ? patch.callPresetId : cur.callPresetId,
            custom: (typeof patch.custom === 'string') ? patch.custom : cur.custom
        };
        if (next.mode === 'follow') { delete preset.thinking; return; }
        const out = { mode: next.mode };
        if (next.presetId) out.presetId = next.presetId;
        if (next.callPresetId) out.callPresetId = next.callPresetId;
        if (next.custom) out.custom = next.custom;
        preset.thinking = out;
    }

    /* 导入时只收认识的字段，别把脏数据带进来 */
    function pickThinking(src) {
        if (!src || typeof src !== 'object') return null;
        if (['off', 'preset', 'custom'].indexOf(src.mode) < 0) return null;
        const out = { mode: src.mode };
        if (src.presetId) out.presetId = String(src.presetId).slice(0, 60);
        if (src.callPresetId) out.callPresetId = String(src.callPresetId).slice(0, 60);
        if (src.custom) out.custom = String(src.custom).slice(0, 20000);
        return out;
    }

    /* 当前角色 / 群在这个场景下该用哪套思维链
       返回 { mode, presetId, custom, scope, from }；mode='follow' 表示照旧走全局 */
    function thinking(character, scope) {
        const sc = scope || 'online_solo';
        let list = [];
        try {
            if (typeof _collectActiveChatPresets === 'function') list = _collectActiveChatPresets(character, sc) || [];
        } catch (e) { list = []; }
        for (let i = list.length - 1; i >= 0; i--) {
            const t = thinkOf(list[i]);
            if (!t) continue;
            t.scope = sc;
            t.presetId = isCallScope(sc) ? t.callPresetId : t.presetId;
            return t;
        }
        return { mode: 'follow', presetId: '', custom: '', scope: sc, from: '' };
    }

    /* 这套设置自己说了算、并且真的能给出内容（用于「选了就强制开」的判断） */
    function thinkForced(t) {
        if (!t) return false;
        if (t.mode === 'off') return false;
        if (t.mode === 'custom') return !!String(t.custom || '').trim();
        if (t.mode === 'preset') return !!t.presetId;
        return false;
    }

    /* 组装本轮真正要发的思维链正文
       opts: { fallbackId, exclusiveId（角色专属）, globalId（全局选的那套） }
       返回 { mode, text, from, id, presetName }；text 为空 = 这一次不插思维链 */
    function cotText(character, scope, opts) {
        const o = opts || {};
        let t = thinking(character, scope);
        // 角色聊天设置里明确选了「思维链预设」时，以角色选择为准（不再被聊天预设级设置或全局盖掉）
        if (o.preferExclusive && o.exclusiveId) {
            t = { mode: 'preset', presetId: String(o.exclusiveId), custom: '', scope: (t && t.scope) || scope || '', from: (t && t.from) || '' };
        }
        const all = (typeof db !== 'undefined' && db && Array.isArray(db.cotPresets)) ? db.cotPresets : [];
        if (t.mode === 'off') return { mode: 'off', text: '', from: t.from || '', id: '' };
        if (t.mode === 'custom') {
            return { mode: 'custom', text: String(t.custom || '').trim(), from: t.from || '', id: '' };
        }
        const id = (t.mode === 'preset' && t.presetId)
            ? t.presetId
            : (o.exclusiveId || o.globalId || o.fallbackId || '');
        let preset = all.find(p => p && p.id === id);
        // 旧版默认预设 ID（default / default_call）兼容：迁移后找不到时回退到新默认预设
        if (!preset && (id === 'default' || id === 'default_call' || id === 'default_uwu' || id === 'default_call_uwu')) {
            preset = all.find(p => p && p.id === 'default_uwu') || all.find(p => p && p.id === 'default')
                || all.find(p => p && p.id === 'default_call_uwu') || all.find(p => p && p.id === 'default_call');
        }
        // 角色/全局选中的预设被删或 ID 失效：兜底用第一套有启用内容的预设，避免「开了思维链但指令为空」
        if (!preset) {
            preset = all.find(p => p && Array.isArray(p.items) && p.items.some(it => it && it.enabled && String(it.content || '').trim()))
                || all.find(p => p && Array.isArray(p.items));
        }
        if (!preset || !Array.isArray(preset.items)) {
            return { mode: t.mode, text: '', from: t.from || '', id: id, presetName: '' };
        }
        const text = preset.items
            .filter(item => item && item.enabled)
            .map(item => String(item.content || ''))
            .join('\n\n');
        return { mode: t.mode, text: text, from: t.from || '', id: preset.id, presetName: preset.name || '' };
    }

    /* 分组给编辑器用 */
    function grouped() {
        return CAT_ORDER
            .map(cat => ({ cat: cat, items: LIB.filter(b => b.cat === cat) }))
            .filter(g => g.items.length);
    }

    window.SysBlocks = {
        LIB: LIB,
        CATS: CAT_ORDER,
        grouped: grouped,
        stateOf: stateOf,
        setState: setState,
        isKnownKey: isKnownKey,
        on: on,
        apply: apply,
        /* 思维链：每套预设四选一 */
        THINK_MODES: THINK_MODES,
        thinkState: thinkState,
        setThink: setThink,
        pickThinking: pickThinking,
        thinking: thinking,
        thinkForced: thinkForced,
        cotText: cotText,
        /* 给提示词构建函数用的小糖：const sbOn = SysBlocks.scopeOn(character, 'online_solo') */
        scopeOn: function (character, scope) {
            return function (key) { return on(character, scope, key); };
        }
    };
})();