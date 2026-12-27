/* 抖音 App 桥接：把 MIE 的微信角色、世界书、总结记忆、微信近况与 API 配置送进 iframe，并把抖音聊天/总结写回主应用 */
(function () {
    var FRAME = 'douyin-iframe';

    function worldTextFor(char) {
        // 优先复用微信同一套世界书引擎，保证抖音与微信拿到的一致性（含启用/禁用、分组、频道、排序）
        try {
            if (typeof wbRunForChat === 'function') {
                var scanMsgs = [];
                (char.history || []).slice(-5).forEach(function (m) {
                    var t = cleanWechatText(m);
                    if (t) scanMsgs.push({ content: t });
                });
                var dyList = (char.douyinChannel && Array.isArray(char.douyinChannel.messages)) ? char.douyinChannel.messages : [];
                dyList.slice(-5).forEach(function (m) {
                    if (m && m.text) scanMsgs.push({ content: String(m.text) });
                });
                // static 只读不写时序状态；同时把微信/抖音近期内容作为扫描文本，让关键词世界书也能命中
                var res = wbRunForChat(char, 'private', scanMsgs, (char.history || []).length, { static: true });
                var txt = '';
                if (res) {
                    if (typeof wbBlocksText === 'function') txt = wbBlocksText(res);
                    else txt = [res.jailbreak, res.high, res.medium, res.low].filter(Boolean).join('\n\n');
                    if (res.depthEntries && res.depthEntries.length) {
                        txt += (txt ? '\n' : '') + res.depthEntries.map(function (d) { return d.content || ''; }).filter(Boolean).join('\n');
                    }
                }
                if (txt && txt.trim()) return txt.trim();
            }
        } catch (e) { }
        // 兜底：直接读取角色绑定的世界书（真实结构为顶层 content；兼容旧 entries 结构）
        var ids = char.worldBookIds || [];
        var text = '';
        (db.worldBooks || []).forEach(function (book) {
            if (!book || ids.indexOf(book.id) < 0) return;
            if (book.disable === true || book.enabled === false || book.type === 'folder') return;
            if (book.content && String(book.content).trim()) {
                text += String(book.content).trim() + '\n\n';
                return;
            }
            (book.entries || []).forEach(function (e) {
                if (!e || e.active === false || e.disable === true || e.enabled === false) return;
                text += (e.name || '') + ':' + (e.content || '') + '\n';
            });
        });
        return text.trim();
    }

    function activePersona() {
        var list = db.myPersonaPresets || [];
        if (db.activePersonaId) {
            var hit = list.find(function (p) { return p.id === db.activePersonaId; });
            if (hit) return hit;
        }
        return list[0] || null;
    }

    function profileNicknameOf(c) {
        var p = c && c.profile && c.profile.nickname;
        return p ? String(p).replace(/^[\s@＠]+|[\s]+$/g, '') : '';
    }

    function douyinNameOf(c) {
        return profileNicknameOf(c) || c.remarkName || c.realName || c.name || '好友';
    }

    function pad2(n) { return n < 10 ? '0' + n : '' + n; }

    function shortTime(ts) {
        if (!ts) return '';
        var d = new Date(ts);
        if (isNaN(d.getTime())) return '';
        return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function cleanWechatText(m) {
        var raw = '';
        if (m && Array.isArray(m.parts)) {
            raw = m.parts.map(function (p) {
                if (!p) return '';
                if (p.type === 'text' || p.type === 'html') return p.text || '';
                if (p.type === 'image') return '[图片]';
                return '';
            }).join(' ');
        } else if (m && typeof m.content === 'string') {
            raw = m.content;
        }
        raw = String(raw || '')
            .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        // 去掉微信消息的 [某某的消息：……] 外壳，摘要更干净
        var wrap = raw.match(/^\[[^\[\]]{1,24}的消息：([\s\S]*)\]$/);
        if (wrap) raw = wrap[1].trim();
        return raw;
    }

    /* 微信里最近的聊天 → 给抖音角色当“同一角色在另一个平台的近况” */
    function buildWechatDigest(c) {
        var list = (c && Array.isArray(c.history)) ? c.history : [];
        var lines = [];
        list.forEach(function (m) {
            if (!m || m.isThinking || m.isContextDisabled) return;
            var txt = cleanWechatText(m);
            if (!txt) return;
            var who = (m.role === 'user') ? '我' : (c.realName || c.name || 'TA');
            var t = shortTime(m.timestamp || m.ts);
            lines.push((t ? t + ' ' : '') + who + '：' + txt.slice(0, 240));
        });
        return lines.slice(-24).join('\n');
    }

    /* 角色在微信里的总结记忆（“总结”页 memoryJournals，含微信+抖音汇总） */
    function buildSummaryBlock(c) {
        try {
            if (typeof buildJournalMemoryBlock === 'function') {
                var block = buildJournalMemoryBlock(c);
                if (block) return block;
            }
        } catch (e) { }
        var list = (c && Array.isArray(c.memoryJournals)) ? c.memoryJournals : [];
        if (!list.length) return '';
        return list.slice(-8).map(function (j) {
            return '《' + (j.title || '无题') + '》\n' + String(j.content || '').slice(0, 500);
        }).join('\n\n');
    }

    function summaryApiConfig() {
        try {
            if (typeof resolveAuxiliaryApiConfig === 'function') return resolveAuxiliaryApiConfig('journal') || null;
        } catch (e) { }
        return db.apiSettings || null;
    }

    /* 给微信回复提示词用：同一角色最近在抖音私信里的经历 */
    function buildDouyinChannelPromptBlock(char) {
        var list = (char && char.douyinChannel && Array.isArray(char.douyinChannel.messages)) ? char.douyinChannel.messages : [];
        if (!list.length) return '';
        var name = char.realName || char.name || 'TA';
        var lines = list.slice(-24).map(function (m) {
            if (!m) return '';
            var who = (m.sender === 'me') ? '我' : name;
            var t = shortTime(m.ts);
            var txt = String(m.text || '').replace(/\s+/g, ' ').trim();
            if (txt.length > 240) txt = txt.slice(0, 240) + '…';
            return (t ? t + ' ' : '') + who + '：' + txt;
        }).filter(Boolean);
        if (!lines.length) return '';
        return '【同一角色最近在抖音私信里的经历】\n'
            + '这是你本人（同一个角色）最近在抖音 APP 和用户私信聊过的内容。你当然记得这些事，可以在合适的时候自然接上或提起；但不要主动汇报“同步”，也不用逐条复述。\n'
            + lines.join('\n') + '\n\n';
    }
    if (typeof window !== 'undefined') window.buildDouyinChannelPromptBlock = buildDouyinChannelPromptBlock;

    function send() {
        var frame = document.getElementById(FRAME);
        if (!frame || !frame.contentWindow || typeof db === 'undefined') return;
        var persona = activePersona();
        var first = (db.characters || [])[0];
        var chars = (db.characters || []).filter(function (c) { return c && !c.altOf; }).map(function (c) {
            var dname = douyinNameOf(c);
            return {
                id: c.id,
                name: dname,
                realName: c.realName || dname,
                myName: c.myName || (persona && persona.name) || first && first.myName || '我',
                remarkName: c.remarkName || '',
                profileNickname: profileNicknameOf(c),
                avatar: c.avatar,
                bg: c.bg || c.avatar,
                status: c.status || '',
                persona: c.persona || '',
                profileQuote: (c.profile && c.profile.quote) || '',
                myPersona: c.myPersona || (persona && persona.persona) || first && first.myPersona || '',
                wbText: worldTextFor(c),
                memoryBlock: buildSummaryBlock(c),
                journalCount: Array.isArray(c.memoryJournals) ? c.memoryJournals.length : 0,
                wechatDigest: buildWechatDigest(c)
            };
        });
        var payload = {
            api: db.apiSettings || null,
            summaryApi: summaryApiConfig(),
            chars: chars,
            me: {
                name: (persona && persona.name) || first && first.myName || '我',
                avatar: (persona && persona.avatar) || first && first.myAvatar || '',
                bg: db.moreProfileCardBg || '',
                desc: (persona && persona.persona) || first && first.myPersona || ''
            },
            myPersona: (persona && persona.persona) || first && first.myPersona || ''
        };
        try { payload = JSON.parse(JSON.stringify(payload)); } catch (e) {}
        try { frame.contentWindow.postMessage({ type: 'mie-douyin-init', payload: payload }, '*'); } catch (e) {}
    }

    function findCharById(charId) {
        if (!charId || typeof db === 'undefined') return null;
        return (db.characters || []).find(function (c) { return c && c.id === charId; }) || null;
    }

    function persistCharacters() {
        try { if (typeof saveData === 'function') { var r = saveData(); if (r && r.catch) r.catch(function () {}); } } catch (e) { }
    }

    /* 抖音 → 主应用：同步聊天事件，供微信角色回复时读取 */
    function onDouyinMessages(data) {
        var c = findCharById(data.charId);
        if (!c) return;
        if (!c.douyinChannel || typeof c.douyinChannel !== 'object') c.douyinChannel = { messages: [] };
        if (!Array.isArray(c.douyinChannel.messages)) c.douyinChannel.messages = [];
        var list = c.douyinChannel.messages;
        var seen = {};
        list.forEach(function (m) { if (m) seen[(m.ts || 0) + '|' + (m.sender || '') + '|' + String(m.text || '').slice(0, 80)] = true; });
        (Array.isArray(data.messages) ? data.messages : []).forEach(function (m) {
            if (!m || !m.text) return;
            var key = (m.ts || 0) + '|' + (m.sender || '') + '|' + String(m.text || '').slice(0, 80);
            if (seen[key]) return;
            seen[key] = true;
            list.push({
                sender: m.sender === 'me' ? 'me' : 'char',
                text: String(m.text || ''),
                ts: Number(m.ts) || Date.now(),
                type: m.type || 'text'
            });
        });
        // 只保留最近 300 条，避免角色存档无限膨胀
        if (list.length > 300) list.splice(0, list.length - 300);
        c.douyinChannel.updatedAt = Date.now();
        persistCharacters();
    }

    /* 抖音 → 主应用：抖音聊天生成的总结写进角色共享的 memoryJournals */
    function onDouyinSummary(data) {
        var c = findCharById(data.charId);
        if (!c) return;
        var s = data.summary || {};
        if (!s.title && !s.content) return;
        if (!Array.isArray(c.memoryJournals)) c.memoryJournals = [];
        var id = s.id || ('journal_douyin_' + Date.now());
        if (c.memoryJournals.some(function (j) { return j && j.id === id; })) return;
        var meta = s.meta || null;
        var entry = Object.assign({}, s, { id: id, source: 'douyin', chatId: c.id, chatType: 'private', createdAt: s.createdAt || Date.now() });
        delete entry.meta;
        c.memoryJournals.push(entry);
        try {
            if (meta && window.MemoryCore && typeof window.MemoryCore.ingestMeta === 'function') window.MemoryCore.ingestMeta(c, meta, id);
            if (meta && window.MemoryCore && typeof window.MemoryCore.noteSummaryMood === 'function') window.MemoryCore.noteSummaryMood(c, meta.mood || '');
        } catch (e) { }
        persistCharacters();
        // 把更新后的“总结记忆”立刻下发回抖音
        send();
    }

    function ensureWorldBooksThenSend() {
        // 世界书在 MIE 里是懒加载表，进入抖音前确保已加载，否则上下文会缺世界书
        try {
            if (typeof window.mieEnsureTableLoaded === 'function') {
                Promise.resolve(window.mieEnsureTableLoaded('worldBooks')).then(send).catch(send);
                return;
            }
        } catch (e) { }
        send();
    }

    function ensureFrame() {
        var frame = document.getElementById(FRAME);
        if (!frame) return;
        if (frame.src.indexOf('douyin.html') < 0) {
            frame.src = 'douyin.html?v=20261227ptr2';
        } else {
            send();
        }
    }

    document.addEventListener('click', function (e) {
        if (!e.target.closest('[data-target="douyin-screen"]')) return;
        ensureFrame();
        setTimeout(ensureWorldBooksThenSend, 200);
    }, true);

    window.addEventListener('message', function (e) {
        if (!e.data) return;
        if (e.data.type === 'mie-douyin-home' && typeof switchScreen === 'function') {
            switchScreen('home-screen');
        } else if (e.data.type === 'mie-douyin-event') {
            onDouyinMessages(e.data);
        } else if (e.data.type === 'mie-douyin-summary-created') {
            onDouyinSummary(e.data);
        } else if (e.data.type === 'mie-douyin-request-context') {
            ensureWorldBooksThenSend();
        } else if (e.data.type === 'mie-douyin-social-notify') {
            var fr = document.getElementById(FRAME);
            if (fr && e.source && e.source !== fr.contentWindow) return;
            var socialPayload = e.data.payload || {};
            if (window.MieSocialNotify && socialPayload && socialPayload.app === 'douyin') {
                window.MieSocialNotify.show(socialPayload);
            }
        }
    });

    var frame = document.getElementById(FRAME);
    if (frame) frame.addEventListener('load', send);
})();