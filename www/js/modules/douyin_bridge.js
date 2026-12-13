/* 抖音 App 桥接：把 MIE 的微信角色、世界书与 API 配置送进 iframe */
(function () {
    var FRAME = 'douyin-iframe';

    function worldTextFor(char) {
        var ids = char.worldBookIds || [];
        var text = '';
        (db.worldBooks || []).forEach(function (book) {
            if (ids.indexOf(book.id) < 0) return;
            (book.entries || []).forEach(function (e) {
                if (!e || e.active === false || e.disable === true || e.enabled === false) return;
                text += (e.name || '') + ':' + (e.content || '') + '\n';
            });
        });
        return text;
    }

    function activePersona() {
        var list = db.myPersonaPresets || [];
        if (db.activePersonaId) {
            var hit = list.find(function (p) { return p.id === db.activePersonaId; });
            if (hit) return hit;
        }
        return list[0] || null;
    }

    function send() {
        var frame = document.getElementById(FRAME);
        if (!frame || !frame.contentWindow || typeof db === 'undefined') return;
        var persona = activePersona();
        var first = (db.characters || [])[0];
        var chars = (db.characters || []).map(function (c) {
            return {
                id: c.id,
                name: c.remarkName || c.name,
                avatar: c.avatar,
                bg: c.bg || c.avatar,
                persona: c.persona || '',
                wbText: worldTextFor(c)
            };
        });
        var payload = {
            api: db.apiSettings || null,
            chars: chars,
            me: {
                name: (persona && persona.name) || first && first.myName || '我',
                avatar: (persona && persona.avatar) || first && first.myAvatar || '',
                bg: db.moreProfileCardBg || '',
                desc: (persona && persona.persona) || first && first.myPersona || ''
            },
            myPersona: (persona && persona.persona) || first && first.myPersona || ''
        };
        try { frame.contentWindow.postMessage({ type: 'mie-douyin-init', payload: payload }, '*'); } catch (e) {}
    }

    function ensureFrame() {
        var frame = document.getElementById(FRAME);
        if (!frame) return;
        if (frame.src.indexOf('douyin.html') < 0) {
            frame.src = 'douyin.html?v=20261208dy4';
        } else {
            send();
        }
    }

    document.addEventListener('click', function (e) {
        if (!e.target.closest('[data-target="douyin-screen"]')) return;
        ensureFrame();
        setTimeout(send, 200);
    }, true);

    window.addEventListener('message', function (e) {
        if (e.data && e.data.type === 'mie-douyin-home' && typeof switchScreen === 'function') {
            switchScreen('home-screen');
        }
    });

    var frame = document.getElementById(FRAME);
    if (frame) frame.addEventListener('load', send);
})();
