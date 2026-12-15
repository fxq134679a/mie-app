/* 预设 App · 触发器规则（对应 nuojiji 的「⚡ 触发器规则」）
   纯数据，挂在每套预设的 p.triggers 上，随备份一起走。

   一条规则：
   {
     id, name, enabled,
     event: 'beforeSend' | 'afterReply',
     logic: 'all' | 'any',          // 条件之间「全部满足 / 任一满足」
     conditions: [],
     actions: [],
     stopOnMatch: false             // 勾上 = 这条命中后不再往下跑
   }

   条件：
   { type:'var', name, scope:'chat'|'global', op:'empty'|'notEmpty'|'contains'|'eq'|'ne'|'gt'|'lt'|'gte'|'lte', value }
   { type:'text', source:'userMessage'|'aiReply', op:'contains'|'notContains'|'startsWith'|'regex', value }
   { type:'messageCount', op:'eq'|...|'lte', value }
   { type:'random', chance: 0-100 }

   动作：
   { type:'setVar', name, value, scope:'chat'|'global' }
   { type:'addVar', name, value, scope }
   { type:'injectPrompt', content, position:'system'|'depth', depth, role:'system'|'user'|'assistant' }
*/
(function () {
    'use strict';

    function num(v) {
        const n = Number(String(v == null ? '' : v).trim());
        return Number.isFinite(n) ? n : 0;
    }

    function cmp(a, op, b) {
        switch (op) {
            case 'eq': return a === b;
            case 'ne': return a !== b;
            case 'gt': return a > b;
            case 'lt': return a < b;
            case 'gte': return a >= b;
            case 'lte': return a <= b;
            default: return false;
        }
    }

    /* 变量仓库：本聊天 / 全局各一层，读写都走这里，方便注入时一起带过去 */
    function makeStore(chat) {
        const ensureChat = () => {
            if (!chat) return {};
            if (!chat.presetVars || typeof chat.presetVars !== 'object') chat.presetVars = {};
            return chat.presetVars;
        };
        const ensureGlobal = () => {
            if (typeof db === 'undefined') return {};
            if (!db.presetGlobalVars || typeof db.presetGlobalVars !== 'object') db.presetGlobalVars = {};
            return db.presetGlobalVars;
        };
        return {
            get(name, isGlobal) {
                if (!name) return '';
                const bag = isGlobal ? ensureGlobal() : ensureChat();
                return bag[name] === undefined ? '' : String(bag[name]);
            },
            set(name, value, isGlobal) {
                if (!name) return;
                const bag = isGlobal ? ensureGlobal() : ensureChat();
                bag[name] = String(value == null ? '' : value);
                if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* 忽略 */ } }
            }
        };
    }

    function evalCondition(c, ctx, store, rand) {
        if (!c || typeof c !== 'object') return false;
        rand = rand || Math.random;
        switch (c.type) {
            case 'var': {
                const cur = store.get(c.name, c.scope === 'global');
                const want = String(c.value == null ? '' : c.value);
                switch (c.op) {
                    case 'empty': return cur === '';
                    case 'notEmpty': return cur !== '';
                    case 'contains': return cur.indexOf(want) >= 0;
                    case 'eq': return cur === want;
                    case 'ne': return cur !== want;
                    case 'gt': case 'lt': case 'gte': case 'lte':
                        return cmp(num(cur), c.op, num(want));
                    default: return false;
                }
            }
            case 'text': {
                const src = c.source === 'aiReply' ? (ctx.aiReply || '') : (ctx.userMessage || '');
                const want = String(c.value == null ? '' : c.value);
                if (!want) return false;
                switch (c.op) {
                    case 'contains': return src.indexOf(want) >= 0;
                    case 'notContains': return src.indexOf(want) < 0;
                    case 'startsWith': return src.replace(/^\s+/, '').indexOf(want) === 0;
                    case 'regex':
                        try { return new RegExp(want, 'i').test(src); } catch (e) { return false; }
                    default: return false;
                }
            }
            case 'messageCount':
                return cmp(Number(ctx.messageCount) || 0, c.op, num(c.value));
            case 'random':
                return rand() * 100 < num(c.chance);
            default:
                return false;
        }
    }

    function evalRule(rule, ctx, store, rand) {
        const conds = Array.isArray(rule.conditions) ? rule.conditions : [];
        if (!conds.length) return true;      // 没有条件 = 每次都执行
        const results = conds.map(c => evalCondition(c, ctx, store, rand));
        return rule.logic === 'any' ? results.some(Boolean) : results.every(Boolean);
    }

    function runActions(rule, store, out) {
        const acts = Array.isArray(rule.actions) ? rule.actions : [];
        acts.forEach(a => {
            if (!a || typeof a !== 'object') return;
            const isGlobal = a.scope === 'global';
            if (a.type === 'setVar') {
                if (a.name) store.set(a.name, a.value == null ? '' : a.value, isGlobal);
            } else if (a.type === 'addVar') {
                if (a.name) store.set(a.name, num(store.get(a.name, isGlobal)) + num(a.value), isGlobal);
            } else if (a.type === 'injectPrompt') {
                const text = String(a.content == null ? '' : a.content).trim();
                if (!text) return;
                if (a.position === 'depth') {
                    out.depthInserts.push({
                        content: text,
                        depth: Math.max(0, num(a.depth)),
                        role: (a.role === 'user' || a.role === 'assistant') ? a.role : 'system'
                    });
                } else {
                    out.systemInjections.push(text);
                }
            }
        });
    }

    /* 跑一组规则，返回 { systemInjections, depthInserts, fired } */
    function run(rules, ctx, store, rand) {
        const out = { systemInjections: [], depthInserts: [], fired: [] };
        if (!Array.isArray(rules) || !rules.length) return out;
        for (let i = 0; i < rules.length; i++) {
            const rule = rules[i];
            if (!rule || rule.enabled === false) continue;
            if (rule.event !== ctx.event) continue;
            let ok = false;
            try { ok = evalRule(rule, ctx, store, rand); }
            catch (e) { console.warn('[触发器] 条件评估失败，已跳过:', rule.name || rule.id, e && e.message); continue; }
            if (!ok) continue;
            try { runActions(rule, store, out); }
            catch (e) { console.warn('[触发器] 动作执行失败:', rule.name || rule.id, e && e.message); continue; }
            out.fired.push(rule.name || rule.id || '(未命名)');
            if (rule.stopOnMatch) break;
        }
        return out;
    }

    /* 深度插入：把内容塞进聊天记录倒数第 depth 条前面（0 = 最后一条之后） */
    function spliceDepth(list, inserts) {
        if (!Array.isArray(list) || !Array.isArray(inserts) || !inserts.length) return list;
        inserts.slice().sort((a, b) => num(b.depth) - num(a.depth)).forEach(ins => {
            const d = Math.max(0, num(ins.depth));
            const at = Math.max(0, list.length - d);
            list.splice(at, 0, { role: ins.role || 'system', content: ins.content, _triggerInject: true });
        });
        return list;
    }

    /* 当前生效预设的触发器（多套叠加，按 App 里的启用状态来） */
    function rulesFor(character, scope) {
        if (typeof _collectActiveChatPresets !== 'function') return [];
        const presets = _collectActiveChatPresets(character, scope) || [];
        const all = [];
        presets.forEach(p => {
            (p && Array.isArray(p.triggers) ? p.triggers : []).forEach(r => all.push(r));
        });
        return all;
    }

    /* 给聊天链路用：跑完返回注入结果；没有规则或没命中就返回 null */
    function fire(chat, character, scope, event, ctx) {
        const rules = rulesFor(character, scope);
        if (!rules.length) return null;
        const store = makeStore(chat);
        const out = run(rules, Object.assign({ event: event }, ctx || {}), store);
        if (!out.systemInjections.length && !out.depthInserts.length) return null;
        return out;
    }

    /* 变量初值：让 {{getvar::}} 读到触发器写进去的值（本聊天优先，其次全局） */
    function initialVars(chat) {
        const out = {};
        if (typeof db !== 'undefined' && db.presetGlobalVars && typeof db.presetGlobalVars === 'object') {
            Object.keys(db.presetGlobalVars).forEach(k => { out[k] = String(db.presetGlobalVars[k]); });
        }
        if (chat && chat.presetVars && typeof chat.presetVars === 'object') {
            Object.keys(chat.presetVars).forEach(k => { out[k] = String(chat.presetVars[k]); });
        }
        return out;
    }

    window.PresetTriggers = {
        run,
        fire,
        rulesFor,
        makeStore,
        spliceDepth,
        initialVars,
        evalCondition
    };
})();