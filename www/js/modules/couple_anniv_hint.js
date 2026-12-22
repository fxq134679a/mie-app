/* 情侣空间 · 聊天里的纪念日提示
   在私聊里识别「第一次见面」「第一次旅行」这类话，在对应消息下方显示「加入纪念日」，
   点击后按消息日期直接写进当前情侣空间的纪念日清单，不需要手动选日期。
   同一件事只提示一次；已加入或手动忽略的不再出现。
   暴露：window.CoupleAnnivHint = { paint }
*/
(function () {
    'use strict';

    var MUTE_KEY = 'mie_couple_anniv_hint_muted_v1';
    var SCHEDULED = false;

    var RULES = [
        { re: /第一次(?:一起|两个人)?(?:去|出去)?旅行|第一次旅游|初次旅行/, title: '第一次旅行' },
        { re: /第一次(?:见面|见你)|初次见面/, title: '第一次见面' },
        { re: /第一次约会|初次约会/, title: '第一次约会' },
        { re: /第一次牵手|初次牵手/, title: '第一次牵手' },
        { re: /第一次拥抱|初次拥抱/, title: '第一次拥抱' },
        { re: /第一次接吻|初吻/, title: '第一次接吻' },
        { re: /第一次看电影|初次看电影/, title: '第一次看电影' },
        { re: /第一次(?:一起)?吃饭|初次一起吃饭/, title: '第一次一起吃饭' },
        { re: /第一次(?:一起)?看海/, title: '第一次看海' },
        { re: /第一次(?:一起)?看日出/, title: '第一次看日出' },
        { re: /第一次(?:一起)?看雪/, title: '第一次看雪' },
        { re: /第一次(?:一起)?跨年/, title: '第一次跨年' },
        { re: /第一次(?:一起)?过生日/, title: '第一次过生日' },
        { re: /第一次(?:一起)?过情人节/, title: '第一次过情人节' },
        { re: /第一次(?:一起)?做饭/, title: '第一次一起做饭' },
        { re: /第一次(?:一起)?做蛋糕/, title: '第一次做蛋糕' },
        { re: /第一次(?:一起)?逛超市/, title: '第一次逛超市' },
        { re: /第一次(?:一起)?回家/, title: '第一次一起回家' },
        { re: /第一次同居/, title: '第一次同居' },
        { re: /第一次通宵聊天/, title: '第一次通宵聊天' }
    ];

    var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
        'stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="3.8" y="5.5" width="16.4" height="14.5" rx="2.6"/>' +
        '<path d="M7.8 3.5v4M16.2 3.5v4M3.8 9.8h16.4"/>' +
        '<path d="M12 17.1s-3.1-1.9-3.1-4a1.9 1.9 0 0 1 3.1-1.4 1.9 1.9 0 0 1 3.1 1.4c0 2.1-3.1 4-3.1 4z"/>' +
        '</svg>';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
        });
    }
    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function chatOf() {
        try {
            if (window.currentChatType !== 'private') return null;
            return (db.characters || []).filter(function (c) { return c && c.id === window.currentChatId; })[0] || null;
        } catch (e) { return null; }
    }
    function boundSpace(charId) {
        try {
            var cs = db.coupleSpace || {};
            if (!cs || !charId) return null;
            if (cs.spaces && typeof cs.spaces === 'object' && cs.spaces[charId]) return cs.spaces[charId];
            if (cs.charId === charId) return cs;
        } catch (e) { /* ignore */ }
        return null;
    }
    function mutedMap() {
        try {
            var raw = localStorage.getItem(MUTE_KEY);
            var m = raw ? JSON.parse(raw) : {};
            return m && typeof m === 'object' ? m : {};
        } catch (e) { return {}; }
    }
    function isMuted(charId, title) {
        var m = mutedMap();
        return !!(m[charId] && m[charId][title]);
    }
    function mute(charId, title) {
        var m = mutedMap();
        if (!m[charId] || typeof m[charId] !== 'object') m[charId] = {};
        m[charId][title] = 1;
        try { localStorage.setItem(MUTE_KEY, JSON.stringify(m)); } catch (e) { /* ignore */ }
    }

    function msgText(m) {
        if (!m || (m.role !== 'user' && m.role !== 'assistant')) return '';
        if (m.callRecordId || m.couponCard || m.coupleInvite || m.tmInvite) return '';
        var raw = '';
        if (typeof m.content === 'string') raw = m.content;
        else if (Array.isArray(m.parts)) {
            raw = m.parts.map(function (p) { return p && p.type === 'text' ? String(p.text || '') : ''; }).join('');
        }
        return String(raw).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    function msgTs(m) {
        var n = Number((m && (m.timestamp || m.time)) || 0);
        if (n > 0 && n < 1e12) n *= 1000;
        return n > 0 ? n : Date.now();
    }
    function dateKey(ts) {
        var d = new Date(Number(ts) || Date.now());
        if (isNaN(d.getTime())) d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
    function dateLabel(ts) {
        var k = dateKey(ts);
        return k.replace(/-/g, '.');
    }
    function existingTitles(charId) {
        var sp = boundSpace(charId);
        var list = sp && Array.isArray(sp.anniversaries) ? sp.anniversaries : [];
        var map = {};
        list.forEach(function (it) { if (it && it.title) map[String(it.title)] = 1; });
        return map;
    }

    function latestMatches(c) {
        var latest = {};
        if (!c || !Array.isArray(c.history)) return latest;
        c.history.forEach(function (m) {
            if (!m || !m.id) return;
            var text = msgText(m);
            if (!text) return;
            RULES.forEach(function (rule) {
                if (rule.re.test(text)) latest[rule.title] = { msg: m, ts: msgTs(m) };
            });
        });
        return latest;
    }

    function makeHint(title, ts, charId) {
        var wrap = document.createElement('div');
        wrap.className = 'cps-anniv-hint';
        wrap.setAttribute('data-anniv-hint', '1');
        wrap.setAttribute('data-title', title);
        wrap.setAttribute('data-char', charId);
        wrap.innerHTML =
            '<span class="cps-anniv-hint-ico" aria-hidden="true">' + ICON + '</span>' +
            '<span class="cps-anniv-hint-tx"><b>' + esc(title) + '</b><i>' + esc(dateLabel(ts)) + '</i></span>' +
            '<button type="button" class="cps-anniv-hint-add" data-act="anniv-hint-add">加入纪念日</button>' +
            '<button type="button" class="cps-anniv-hint-x" data-act="anniv-hint-mute" aria-label="忽略">×</button>';
        ['pointerdown', 'mousedown', 'touchstart', 'contextmenu'].forEach(function (evt) {
            wrap.addEventListener(evt, function (ev) { ev.stopPropagation(); }, { passive: evt !== 'contextmenu' });
        });
        var add = wrap.querySelector('[data-act="anniv-hint-add"]');
        var skip = wrap.querySelector('[data-act="anniv-hint-mute"]');
        if (add) add.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            var saved = null;
            try {
                if (window.CoupleSpace && typeof window.CoupleSpace.addAnnivFromChat === 'function') {
                    saved = window.CoupleSpace.addAnnivFromChat(title, ts, charId);
                }
            } catch (e) { /* ignore */ }
            if (!saved) {
                if (typeof window.showToast === 'function') window.showToast('还没开通情侣空间');
                return;
            }
            removeAll(title, charId);
            if (typeof window.showToast === 'function') window.showToast('已加入纪念日');
            schedule();
        });
        if (skip) skip.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            mute(charId, title);
            removeAll(title, charId);
        });
        return wrap;
    }
    function removeAll(title, charId) {
        var nodes = document.querySelectorAll('#message-area .cps-anniv-hint');
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if ((!title || n.getAttribute('data-title') === title) && (!charId || n.getAttribute('data-char') === charId)) {
                if (n.parentNode) n.parentNode.removeChild(n);
            }
        }
    }

    function paint() {
        var area = document.getElementById('message-area');
        if (!area) return;
        ensureObserver(area);
        var c = chatOf();
        if (!c) return;
        var charId = c.id;
        if (!boundSpace(charId)) return;
        var latest = latestMatches(c);
        var have = existingTitles(charId);
        var muted = mutedMap()[charId] || {};

        var wanted = {};
        Object.keys(latest).forEach(function (title) {
            if (have[title] || muted[title]) return;
            var hit = latest[title];
            var wrapper = area.querySelector('.message-wrapper[data-id="' + String(hit.msg.id).replace(/"/g, '\\"') + '"]');
            if (!wrapper) return;
            wanted[title] = { wrapper: wrapper, ts: hit.ts };
        });

        // 已经不再需要的提示（已加入、已忽略、换会话或消息被删除）顺手清掉
        var old = area.querySelectorAll('.cps-anniv-hint');
        for (var i = 0; i < old.length; i++) {
            var n = old[i];
            var t = n.getAttribute('data-title') || '';
            var ch = n.getAttribute('data-char') || '';
            if (ch !== charId || !wanted[t]) {
                if (n.parentNode) n.parentNode.removeChild(n);
            }
        }

        Object.keys(wanted).forEach(function (title) {
            var w = wanted[title].wrapper;
            if (w.querySelector('.cps-anniv-hint[data-title="' + title.replace(/"/g, '\\"') + '"]')) return;
            w.appendChild(makeHint(title, wanted[title].ts, charId));
        });
    }

    function schedule() {
        if (SCHEDULED) return;
        SCHEDULED = true;
        var run = function () { SCHEDULED = false; paint(); };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
        else setTimeout(run, 16);
    }
    function ensureObserver(area) {
        if (!area || area.__cpsAnnivHintObs) return;
        area.__cpsAnnivHintObs = true;
        try {
            new MutationObserver(function () { schedule(); }).observe(area, { childList: true, subtree: true });
        } catch (e) { /* ignore */ }
    }
    function watchArea() {
        var area = document.getElementById('message-area');
        if (area) { ensureObserver(area); schedule(); return; }
        var obs = new MutationObserver(function () {
            var a = document.getElementById('message-area');
            if (!a) return;
            obs.disconnect();
            ensureObserver(a);
            schedule();
        });
        try { obs.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    }

    function start() { watchArea(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    window.CoupleAnnivHint = { paint: paint };
})();