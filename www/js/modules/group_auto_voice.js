/* 群聊「自动生成语音」：开启后，角色在群里发文字消息会自动调用 MiniMax 合成语音，
   只有填了「角色音色」（MiniMax charVoices）的成员才生成；没填的成员保持纯文字。
   生成好的音频放进 TTS 缓存，消息上只存一个轻量标记；点气泡上的小喇叭即可播放。 */
(function () {
    'use strict';

    var VOICE_KEY = 'uwu_minimax_voice';
    var pendingIds = new Set();
    var queue = Promise.resolve();

    function ensureStyle() {
        if (document.getElementById('gav-style')) return;
        var st = document.createElement('style');
        st.id = 'gav-style';
        st.textContent = [
            '.msg-auto-voice-btn{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin-left:6px;vertical-align:middle;position:relative;top:-1px;flex:none;border:none;border-radius:50%;background:rgba(0,0,0,.06);color:inherit;opacity:.62;cursor:pointer;transition:opacity .15s,background .15s;}',
            '.msg-auto-voice-btn:hover{opacity:.95;}',
            '.msg-auto-voice-btn svg{width:12px;height:12px;display:block;pointer-events:none;}',
            '.msg-auto-voice-btn.pending{cursor:default;background:transparent;opacity:.45;}',
            '.msg-auto-voice-btn.pending svg{display:none;}',
            '.msg-auto-voice-btn.pending::after{content:"";width:10px;height:10px;border-radius:50%;border:1.6px solid currentColor;border-top-color:transparent;animation:gav-spin .8s linear infinite;}',
            '.msg-auto-voice-btn.playing{opacity:1;background:rgba(0,0,0,.11);animation:gav-pulse 1.1s ease-in-out infinite;}',
            '@keyframes gav-spin{to{transform:rotate(360deg)}}',
            '@keyframes gav-pulse{0%,100%{box-shadow:0 0 0 0 rgba(0,0,0,.10)}50%{box-shadow:0 0 0 4px rgba(0,0,0,0)}}'
        ].join('\n');
        document.head.appendChild(st);
    }

    function loadCfg() {
        try { return JSON.parse(localStorage.getItem(VOICE_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function cleanVoiceId(v) {
        var s = String(v == null ? '' : v).trim();
        return s.replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, '');
    }
    function hasKey(cfg) {
        return !!(cfg && typeof cfg.apiKey === 'string' && cfg.apiKey.trim());
    }
    /* 只认「角色音色」里明确填过的 MiniMax 音色；没填就返回空，不拿默认音色顶替 */
    function explicitVoiceOf(charId) {
        if (!charId) return '';
        var cfg = loadCfg();
        if (!hasKey(cfg)) return '';
        var els = cfg.charElVoices || {};
        var eng = (cfg.charEngines || {})[charId];
        if (eng === 'elevenlabs' && els[charId]) return '';
        return cleanVoiceId((cfg.charVoices || {})[charId]);
    }
    function charIdForMessage(group, message) {
        if (!group || !message || message.role !== 'assistant' || !Array.isArray(group.members)) return '';
        var m = group.members.find(function (x) { return x && x.id === message.senderId; });
        return (m && m.originalCharId) ? m.originalCharId : '';
    }
    function extractPlainText(content) {
        var c = String(content == null ? '' : content).trim();
        if (!c) return '';
        var m = c.match(/^\[([^：:\[\]]{1,30}?)的消息[：:]\s*([\s\S]*)\]$/);
        if (m) return String(m[2] || '').trim();
        /* 方括号开头的基本都是语音、表情包、照片、转账、系统提示等特殊消息，不重复生成 */
        if (c.charAt(0) === '[') return '';
        if (/^https?:\/\//i.test(c)) return '';
        return c;
    }

    function cssEscape(s) {
        if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(s));
        return String(s).replace(/["\\]/g, '\\$&');
    }
    function playIconSvg() {
        return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
            '<path d="M4 9.2v5.6h3.6l4.6 3.6V5.6L7.6 9.2H4z"/>' +
            '<path d="M15.4 9.1a4.1 4.1 0 0 1 0 5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
            '<path d="M17.8 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
            '</svg>';
    }

    function togglePlay(group, message, btn) {
        if (!window.MinimaxVoice || typeof window.MinimaxVoice.playAutoVoice !== 'function') {
            if (typeof showToast === 'function') showToast('这里暂时放不了语音');
            return;
        }
        if (pendingIds.has(message.id)) return;
        if (btn.classList.contains('playing')) {
            try { window.MinimaxVoice.stop(); } catch (e) { /* 忽略 */ }
            btn.classList.remove('playing');
            return;
        }
        var text = (message.autoVoiceAudio && message.autoVoiceAudio.text) || extractPlainText(message.content);
        var charId = charIdForMessage(group, message);
        var voiceId = explicitVoiceOf(charId);
        if (!text || !voiceId) {
            if (typeof showToast === 'function') showToast(voiceId ? '没有可播放的内容' : '该角色还没有填写角色音色');
            return;
        }
        document.querySelectorAll('.msg-auto-voice-btn.playing').forEach(function (b) { b.classList.remove('playing'); });
        btn.classList.add('playing');
        Promise.resolve(window.MinimaxVoice.playAutoVoice(text, voiceId)).then(function (audio) {
            if (!audio) { btn.classList.remove('playing'); return; }
            var clear = function () { btn.classList.remove('playing'); };
            ['ended', 'error', 'pause'].forEach(function (ev) { audio.addEventListener(ev, clear); });
        }).catch(function (e) {
            btn.classList.remove('playing');
            if (typeof showToast === 'function') showToast((e && e.message) ? e.message : '语音生成失败');
        });
    }

    function decorateBubble(wrapper, chat, message) {
        if (!wrapper || !message || !chat || !Array.isArray(chat.members)) return;
        if (message.role !== 'assistant' || message.groupVoiceLog) return;
        var isReady = !!message.autoVoiceAudio;
        var isPending = pendingIds.has(message.id);
        if (!isReady && !isPending) return;
        var charId = charIdForMessage(chat, message);
        if (!charId || !explicitVoiceOf(charId)) return;
        var bubble = wrapper.querySelector('.message-bubble');
        if (!bubble || bubble.classList.contains('voice-bubble')) return;
        /* 自定义 HTML 气泡不硬塞按钮 */
        if (bubble.querySelector('.bubble-html, .bubble-custom-html')) return;
        var oldBtn = bubble.querySelector('.msg-auto-voice-btn');
        if (oldBtn) {
            if (oldBtn.classList.contains('pending') && isReady) oldBtn.remove();
            else return;
        }
        ensureStyle();
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'msg-auto-voice-btn' + (isPending ? ' pending' : '');
        btn.setAttribute('data-auto-voice', String(message.id));
        btn.setAttribute('aria-label', isPending ? '正在生成语音' : '播放语音');
        btn.title = isPending ? '正在生成语音' : '播放语音';
        btn.innerHTML = playIconSvg();
        if (isPending) {
            btn.disabled = true;
        } else {
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                togglePlay(chat, message, btn);
            });
        }
        bubble.appendChild(btn);
    }

    function updateMessageDom(groupId, message) {
        if (!message || !message.id) return;
        var group = null;
        try { group = (db.groups || []).find(function (g) { return g.id === groupId; }); } catch (e) { group = null; }
        if (!group) return;
        var nodes = document.querySelectorAll('.message-wrapper[data-id="' + cssEscape(message.id) + '"]');
        nodes.forEach(function (w) { decorateBubble(w, group, message); });
    }

    function onMessage(group, message) {
        if (!group || group.autoGenerateVoice !== true) return;
        if (!message || message.role !== 'assistant' || message.groupVoiceLog || !message.id) return;
        if (message.autoVoiceAudio) return;
        if (pendingIds.has(message.id)) return;
        var text = extractPlainText(message.content);
        if (!text) return;
        var charId = charIdForMessage(group, message);
        if (!charId) return;
        var voiceId = explicitVoiceOf(charId);
        if (!voiceId) return;
        var cfg = loadCfg();
        if (!hasKey(cfg)) return;
        if (!window.MinimaxVoice || typeof window.MinimaxVoice.prepareAutoVoice !== 'function') return;
        ensureStyle();
        pendingIds.add(message.id);
        updateMessageDom(group.id, message);
        var groupId = group.id;
        var msgId = message.id;
        queue = queue.then(function () {
            if (!group.autoGenerateVoice) {
                pendingIds.delete(msgId);
                updateMessageDom(groupId, message);
                return;
            }
            return window.MinimaxVoice.prepareAutoVoice(text, voiceId).then(function (ok) {
                if (!ok) throw new Error('生成结果为空');
                message.autoVoiceAudio = { voiceId: voiceId, text: text, createdAt: Date.now() };
                pendingIds.delete(msgId);
                try {
                    var p = saveData();
                    if (p && typeof p.catch === 'function') p.catch(function () {});
                } catch (e) { /* 忽略保存失败 */ }
                updateMessageDom(groupId, message);
            }).catch(function (e) {
                pendingIds.delete(msgId);
                updateMessageDom(groupId, message);
                try { console.warn('[自动生成语音] 生成失败：', e && e.message ? e.message : e); } catch (err) { /* 忽略 */ }
            });
        });
    }

    window.GroupAutoVoice = {
        onMessage: onMessage,
        decorateBubble: decorateBubble,
        explicitVoiceOf: explicitVoiceOf,
        isPending: function (id) { return pendingIds.has(id); }
    };
})();
