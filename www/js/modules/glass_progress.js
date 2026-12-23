// --- iOS 液态玻璃进度条（聊天页右侧）---
// 默认完全隐藏；从屏幕右边缘向左滑滑入，反方向滑出。
// 液态玻璃材质配方对齐 liquid-glass-ui（85% 白 tint / 3px frost / 胶囊圆角 / 双层柔影）。
// 进度 ≥100 时条身轻抖；此时点击 → 平滑放大到屏幕中央 + 背景高斯模糊，
// 上下快速滑动/拖拽搅拌（液体抖动特效），达到次数/距离后爆发：
// 粒子喷射 + 进度归零 + 缩回右侧隐藏 + 模糊取消，并给角色发一条「释放完成」回执触发回复。
// API：window.GlassBar = { set, show, hide, sync, onReply, buildPromptSection }

(function () {
    const BAR_ID = 'glass-progress-bar';
    const EDGE_ZONE = 28;      // 右边缘触发区宽度
    const TRIGGER = 40;        // 触发滑动的最小横移
    const BURST_STROKES = 6;   // 爆发需要的滑动次数
    const BURST_DIST = 1800;   // 或累计滑动距离（px）

    let expanded = false;

    function ensureBar() {
        const host = document.getElementById('chat-room-screen');
        if (!host) return null;
        let bar = document.getElementById(BAR_ID);
        if (bar && bar.parentElement !== host) { bar.remove(); bar = null; }
        if (!bar) {
            bar = document.createElement('div');
            bar.id = BAR_ID;
            bar.className = 'gpb';
            // gooey 滤镜：史莱姆质感
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '0');
            svg.setAttribute('height', '0');
            svg.style.position = 'absolute';
            svg.innerHTML = '<filter id="gpb-goo"><feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur"/><feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" result="goo"/><feBlend in="SourceGraphic" in2="goo"/></filter>';
            bar.appendChild(svg);
            const fill = document.createElement('div');
            fill.className = 'gpb-fill';
            fill.innerHTML = '<div class="gpb-liquid"></div><div class="gpb-blob b1"></div><div class="gpb-blob b2"></div><div class="gpb-blob b3"></div><div class="gpb-surface"></div><div class="gpb-sheen"></div>';
            bar.appendChild(fill);
            // 点按判定：用 pointer 起止算 tap（click 在抖动/滤镜下可能被吞）
            let tap = null;
            bar.addEventListener('pointerdown', (e) => { tap = { x: e.clientX, y: e.clientY, moved: false }; });
            bar.addEventListener('pointermove', (e) => {
                if (tap && (Math.abs(e.clientX - tap.x) > 6 || Math.abs(e.clientY - tap.y) > 6)) tap.moved = true;
            });
            bar.addEventListener('pointerup', () => {
                if (!tap) return;
                const wasTap = !tap.moved;
                tap = null;
                if (!wasTap || expanded) return; // 拖拽交给搅拌逻辑
                // 临界的液体点一下 → 放大到屏幕中央准备释放
                if (bar.classList.contains('trembling')) { expand(); return; }
                bar.classList.remove('jiggle');
                void bar.offsetWidth; // 重启动画
                bar.classList.add('jiggle');
                splash(bar);
            });
            bar.addEventListener('animationend', (e) => {
                // 鼓包抖完就恢复日常流动（slosh 会冒泡上来，按名字过滤）
                if (e.animationName === 'gpb-slosh') bar.classList.remove('jiggle');
            });
            host.appendChild(bar);
            bindGestures(host);
            bindChurn(bar);
        }
        return bar;
    }

    function currentChat() {
        if (typeof window === 'undefined' || !window.currentChatId) return null;
        if (typeof db === 'undefined' || !db.characters) return null;
        return db.characters.find(c => c.id === window.currentChatId) || null;
    }

    function setFill(bar, pct) {
        const v = Math.max(0, Math.min(100, Number(pct) || 0));
        bar.querySelector('.gpb-fill').style.height = v + '%';
    }

    // raw 允许超过 100（过载蓄力）：显示封顶 100，tremble 幅度随 raw-100 增大
    function applyRaw(bar, pct, chat, save) {
        const raw = Math.max(0, Number(pct) || 0);
        setFill(bar, Math.min(100, raw));
        bar.classList.toggle('trembling', raw >= 100);
        bar.dataset.milk = raw >= 90 ? '1' : '0'; // 临界乳白
        bar.style.setProperty('--gpb-amp', Math.min(1.6, .5 + (raw - 100) * .035).toFixed(2) + 'px');
        if (chat) {
            chat.glassProgress = raw;
            if (save !== false && typeof saveData === 'function') saveData();
        }
    }

    function set(pct, save) {
        const bar = ensureBar();
        if (!bar) return;
        applyRaw(bar, pct, currentChat(), save);
    }

    // 开关没打开时进度条不允许出现（默认隐藏不占空间）
    function enabled() {
        const chat = currentChat();
        return !!(chat && chat.liquidBarEnabled === true);
    }

    function show() {
        if (!enabled()) return;
        const bar = ensureBar();
        if (bar) {
            refreshTheme(bar);
            bar.style.visibility = '';   // 清掉 sync() 留下的行内隐藏
            bar.style.opacity = '';
            bar.classList.add('show');
        }
    }
    function hide() { const bar = ensureBar(); if (bar) bar.classList.remove('show'); }

    // ---- 背景亮度检测：无壁纸看背景色，有壁纸则缩略图取平均亮度 ----
    const __gpbLumCache = {};
    function chatIsDark() {
        const el = document.getElementById('chat-room-screen');
        if (!el) return false;
        const cs = getComputedStyle(el);
        const m = (cs.backgroundColor || '').match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
        const transparent = /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor);
        if (!transparent && m) {
            return (.299 * m[1] + .587 * m[2] + .114 * m[3]) < 120;
        }
        let url = '';
        try { url = (getComputedStyle(el, '::before').backgroundImage || '').match(/url\(["']?([^"']+)["']?\)/); } catch (e) {}
        url = url ? url[1] : '';
        if (!url || url === 'none') return false;
        if (__gpbLumCache[url] !== undefined) return __gpbLumCache[url] < 120;
        try {
            const img = new Image();
            img.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = 8; cv.height = 8;
                    const cx = cv.getContext('2d');
                    cx.drawImage(img, 0, 0, 8, 8);
                    const d = cx.getImageData(0, 0, 8, 8).data;
                    let lum = 0;
                    for (let i = 0; i < d.length; i += 4) lum += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
                    __gpbLumCache[url] = lum / (d.length / 4);
                    const bar = document.getElementById(BAR_ID);
                    if (bar) bar.classList.toggle('on-dark', __gpbLumCache[url] < 120);
                } catch (e) { /* 跨域画布，保持浅色 */ }
            };
            img.src = url;
        } catch (e) { /* 忽略 */ }
        return false;
    }

    function refreshTheme(bar) {
        bar.classList.toggle('on-dark', chatIsDark());
    }

    // 进聊天室时调用：同步该角色的进度，条保持隐藏（开关没开则连填充都不显示）
    function sync(chat) {
        const bar = ensureBar();
        if (!bar) return;
        collapseNow(); // 换会话时若还停在放大态，直接复位
        refreshTheme(bar);
        bar.classList.remove('show');
        applyRaw(bar, chat && chat.glassProgress ? chat.glassProgress : 0, null, false);
        if (!chat || chat.liquidBarEnabled !== true) {
            bar.style.visibility = 'hidden';
            bar.style.opacity = '0';
        } else {
            bar.style.visibility = '';
            bar.style.opacity = '';
        }
    }

    // ---- 点击抖动：只抖液体，外壳尺寸不变；顺带溅起小水花 ----
    function splash(bar) {
        const fill = bar.querySelector('.gpb-fill');
        if (!fill) return;
        const fh = fill.getBoundingClientRect().height;
        if (fh < 14) return; // 没液体就没水花
        for (let i = 0; i < 2; i++) {
            const d = document.createElement('span');
            d.className = 'gpb-drop';
            d.style.right = (3 + Math.random() * 9) + 'px';
            d.style.bottom = Math.max(4, fh - 10 - Math.random() * 8) + 'px';
            d.style.animationDelay = (i * 70) + 'ms';
            d.addEventListener('animationend', () => d.remove());
            bar.appendChild(d);
        }
    }

    // ---- 临界释放：放大到屏幕中央 + 背景高斯模糊 ----
    function expand() {
        const bar = ensureBar();
        if (!bar || expanded) return;
        const host = document.getElementById('chat-room-screen');
        if (!host) return;
        expanded = true;
        resetChurn();
        const veil = document.createElement('div');
        veil.className = 'gpb-veil';
        veil.addEventListener('click', () => collapse(false)); // 点空白处取消释放
        host.appendChild(veil);
        requestAnimationFrame(() => veil.classList.add('on'));
        bar.classList.add('expanded');
    }

    // burstDone=true 表示刚完成释放，缩回后顺带隐藏；veilDelay 让背景模糊多留一会儿给飞沫
    function collapse(burstDone, veilDelay) {
        const bar = document.getElementById(BAR_ID);
        if (bar) bar.classList.remove('expanded', 'churn');
        expanded = false;
        const veil = document.querySelector('#chat-room-screen .gpb-veil');
        if (veil) {
            const drop = () => {
                veil.classList.remove('on');
                setTimeout(() => veil.remove(), 420);
            };
            if (veilDelay) setTimeout(drop, veilDelay); else drop();
        }
        if (burstDone && bar) setTimeout(() => bar.classList.remove('show'), 350);
    }

    // 换会话/异常复位：立刻还原，不播动画
    function collapseNow() {
        const bar = document.getElementById(BAR_ID);
        if (bar) bar.classList.remove('expanded', 'churn');
        expanded = false;
        document.querySelectorAll('#chat-room-screen .gpb-veil').forEach(v => v.remove());
    }

    // ---- 搅拌：上下快速滑动/拖拽，足够次数或距离后爆发（跨手势累计） ----
    const churn = { active: false, lastY: 0, dir: 0, dist: 0, strokes: 0, done: false };

    function resetChurn() { churn.active = false; churn.dir = 0; churn.dist = 0; churn.strokes = 0; churn.done = false; }

    function bindChurn(bar) {
        if (bar.dataset.churnBound) return;
        bar.dataset.churnBound = '1';
        bar.addEventListener('pointerdown', (e) => {
            if (!expanded || churn.done) return;
            churn.active = true;
            churn.lastY = e.clientY;
            try { bar.setPointerCapture(e.pointerId); } catch (err) { }
            bar.classList.add('churn');
        });
        bar.addEventListener('pointermove', (e) => {
            if (!churn.active || churn.done) return;
            const dy = e.clientY - churn.lastY;
            churn.lastY = e.clientY;
            churn.dist += Math.abs(dy);
            const d = dy > 2 ? 1 : (dy < -2 ? -1 : 0);
            if (d && churn.dir && d !== churn.dir) { churn.strokes++; splash(bar); }
            if (d) churn.dir = d;
            if (churn.strokes >= BURST_STROKES || churn.dist >= BURST_DIST) finishBurst(bar);
        });
        const up = () => { churn.active = false; bar.classList.remove('churn'); };
        bar.addEventListener('pointerup', up);
        bar.addEventListener('pointercancel', up);
    }

    function finishBurst(bar) {
        if (bar.dataset.bursting || churn.done) return;
        bar.dataset.bursting = '1';
        churn.done = true;
        bar.classList.remove('churn');
        bar.classList.add('bursting');          // 液体本体涌动一下
        setTimeout(() => bar.classList.remove('bursting'), 600);
        burstSparks(bar);
        const chat = currentChat();
        applyRaw(bar, 0, chat, true);           // 进度归零
        if (chat) chat.liquidBurstPending = true; // 释放回执：下一轮带给角色
        if (typeof saveData === 'function') saveData();
        setTimeout(() => {
            delete bar.dataset.bursting;
            collapse(true, 600);                 // 缩回右侧并隐藏；模糊再留 600ms 让飞沫坠落
            // 触发角色回复：TA 从回执里知道刚刚发生了什么（按用户提示词理解）
            try {
                if (typeof getAiReply === 'function' && typeof currentChatId !== 'undefined' && currentChatId) {
                    setTimeout(() => getAiReply(currentChatId, (typeof currentChatType !== 'undefined' ? currentChatType : 'private')), 400);
                }
            } catch (e) { }
        }, 950);
    }

    // 爆发飞沫：浓稠液体（gooey 融合 + 重力下坠 + 大小分层 + 挂壁滴流）
    function burstSparks(bar) {
        const host = document.getElementById('chat-room-screen');
        if (!host) return;
        const r = bar.getBoundingClientRect();
        const hr = host.getBoundingClientRect();
        const cx = r.left + r.width / 2 - hr.left;
        const cy = r.top + r.height / 2 - hr.top;
        // 飞沫层带自己的 goo 滤镜：水滴靠近时会黏在一起，像一团浓液被甩开
        let layer = host.querySelector('.gpb-sparks');
        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'gpb-sparks';
            layer.innerHTML = '<svg width="0" height="0" style="position:absolute"><filter id="gpb-goo-spark" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11" result="g"/><feBlend in="SourceGraphic" in2="g"/></filter></svg>';
            host.appendChild(layer);
        }
        const spawn = (w, rad, fall, dur) => {
            const ang = Math.random() * Math.PI * 2;
            const s = document.createElement('span');
            s.className = 'gpb-spark';
            s.style.width = w.toFixed(1) + 'px';
            s.style.height = (w * (1.02 + Math.random() * .2)).toFixed(1) + 'px';
            s.style.left = cx + 'px';
            s.style.top = cy + 'px';
            s.style.marginLeft = (-w / 2).toFixed(1) + 'px';
            s.style.marginTop = (-w / 2).toFixed(1) + 'px';
            s.style.setProperty('--dx', (Math.cos(ang) * rad).toFixed(1) + 'px');
            s.style.setProperty('--dy', (Math.sin(ang) * rad * .22 + 2).toFixed(1) + 'px'); // 几乎平抛，靠重力坠落
            s.style.setProperty('--fall', fall.toFixed(0) + 'px');                          // 重力下坠量
            s.style.setProperty('--dur', dur.toFixed(2) + 's');
            s.addEventListener('animationend', () => s.remove());
            layer.appendChild(s);
        };
        // 大块浓液少而沉、飞得近坠得狠；中滴次之；细雾最轻
        for (let i = 0; i < 6; i++) spawn(15 + Math.random() * 11, 24 + Math.random() * 38, 170 + Math.random() * 110, 1.75 + Math.random() * .35);
        for (let i = 0; i < 8; i++) spawn(8 + Math.random() * 5, 46 + Math.random() * 50, 140 + Math.random() * 100, 1.6 + Math.random() * .35);
        for (let i = 0; i < 6; i++) spawn(3 + Math.random() * 2.5, 68 + Math.random() * 70, 110 + Math.random() * 90, 1.45 + Math.random() * .4);

        // 挂壁滴流：玻璃内壁往下淌，增强浓稠感
        const barH = bar.getBoundingClientRect().height;
        for (let i = 0; i < 3; i++) {
            const d = document.createElement('span');
            d.className = 'gpb-drip';
            const dw = 4 + Math.random() * 3;
            d.style.width = dw.toFixed(1) + 'px';
            d.style.height = (dw * 1.9).toFixed(1) + 'px';
            d.style.left = (4 + Math.random() * 12).toFixed(1) + 'px';
            d.style.top = Math.max(10, barH - 24 - i * 12) + 'px';
            d.style.animationDelay = (i * 90) + 'ms';
            d.addEventListener('animationend', () => d.remove());
            bar.appendChild(d);
        }
    }

    // ---- AI 联动：提示词注入（每轮带当前进度）+ 回复标记解析 ----
    // 开关打开且写了提示词才注入；规则完全由用户在设置里写
    function buildPromptSection(chat) {
        if (!chat || chat.liquidBarEnabled !== true) return '';
        const rule = (chat.liquidPrompt || '').trim();
        if (!rule) return '';
        const pct = Math.round(Number(chat.glassProgress) || 0);
        let sec = '\n\n【不明液体 - 进度机制】\n';
        sec += '以下是进度条的涨跌规则，你必须把它作为进度上升或下降的唯一依据，并根据它决定本轮进度：\n' + rule + '\n';
        sec += '\n当前进度：' + pct + '%' + (pct >= 100 ? '（已达临界，液体正在抖动蓄力）' : '');
        sec += '\n请结合对话内容与上面的规则判断：符合上涨条件就调高进度，符合下降条件就调低进度，都不符合则保持不变。';
        sec += '\n\n输出格式：在你每次回复的最末尾单独输出一行【不明液体:数值】（0-100 的整数，超过 100 表示过载蓄力）。除这个标记外，不要用任何文字描述进度或液体。';
        // 释放回执：一次性，告知角色刚刚发生了爆发（含义按用户写的规则理解）
        if (chat.liquidBurstPending) {
            sec += '\n\n【液体释放:完成】刚刚液体完成了一次释放，进度已从 100 归零。请按上面的规则理解这次爆发的含义（例如彻底笑出来、彻底释放后的状态），在本次回复中把角色此刻的状态表现出来，之后从新的进度继续。';
            delete chat.liquidBurstPending;
            if (typeof saveData === 'function') { try { saveData(); } catch (e) { } }
        }
        return sec;
    }

    // 解析 AI 回复里的【不明液体:数值】，驱动进度条并从展示文本剔除
    function onReply(fullResponse, chat) {
        if (!fullResponse) return fullResponse;
        const re = /【不明液体\s*[:：]\s*(-?\d+(?:\.\d+)?)\s*】/g;
        let m, last = null;
        while ((m = re.exec(fullResponse)) !== null) last = parseFloat(m[1]);
        if (last === null) return fullResponse;
        fullResponse = fullResponse.replace(re, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        const bar = ensureBar();
        if (bar) applyRaw(bar, last, chat || null, true);
        return fullResponse;
    }

    // ---- 右缘滑动 ----
    function bindGestures(host) {
        if (host.dataset.gpbBound) return;
        host.dataset.gpbBound = '1';
        const HIDE_TRIGGER = 16; // 收起阈值：进度条贴在右缘，向右可移动空间很小，给短距离判定
        let startX = 0, startY = 0, minX = 0, tracking = false, edgeStart = false;

        host.addEventListener('pointerdown', (e) => {
            const bar = document.getElementById(BAR_ID);
            const shown = !!(bar && bar.classList.contains('show'));
            const rect = host.getBoundingClientRect();
            const nearEdge = e.clientX >= rect.right - EDGE_ZONE;
            // 未显示时只能从右缘触发滑入；已显示时屏幕任意位置向右滑都能收起
            if (!nearEdge && !shown) return;
            startX = e.clientX;
            startY = e.clientY;
            minX = e.clientX;
            tracking = true;
            edgeStart = nearEdge;
        }, { passive: true });

        host.addEventListener('pointermove', (e) => {
            if (!tracking) return;
            const bar = document.getElementById(BAR_ID);
            if (!bar) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.abs(dy) > Math.abs(dx) * 1.35) return; // 竖向滚动优先
            if (e.clientX < minX) minX = e.clientX;         // 记录左滑最远点，支持同一手势反向右滑收起
            if (bar.classList.contains('show')) {
                if (e.clientX - minX > HIDE_TRIGGER) {
                    hide();
                    tracking = false;
                }
            } else if (edgeStart && dx < -TRIGGER) {
                show();
                minX = e.clientX;
            }
        }, { passive: true });

        const end = () => { tracking = false; edgeStart = false; };
        host.addEventListener('pointerup', end, { passive: true });
        host.addEventListener('pointercancel', end, { passive: true });
    }

    if (typeof window !== 'undefined') {
        window.GlassBar = { set, show, hide, sync, onReply, buildPromptSection };
    }
})();
