// --- 全局点击特效 (js/modules/click_effect.js) ---
// 配置存 db.clickEffect = { on, type, scale }，美化 App 里选样式，全 App 任意点击生效。
(function () {
    'use strict';

    var LAYER_ID = 'mie-click-fx-layer';
    var MAX_LIVE = 160;
    var live = 0;
    var actives = [];   /* { d: 节点, anim: Animation }，切换页面时统一收尾用 */
    var preserveUntil = 0;   /* 某些立即切页的按钮（如角色设置返回）要把本次点击特效用在新页面上播完 */

    var HEART_PATH = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';

    var CSS = [
        '#' + LAYER_ID + '{position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;overflow:hidden;transform:translateZ(0);will-change:transform;contain:layout style paint;}',
        /* 每颗粒子单独提到合成层：切页卡顿、主线程被占住时，动画仍在合成器上继续跑，不会停在半路 */
        '#' + LAYER_ID + ' .mcf{position:absolute;pointer-events:none;transform:translateZ(0);backface-visibility:hidden;will-change:transform,opacity;}',
        '#' + LAYER_ID + ' .mcf-star{clip-path:polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%);-webkit-clip-path:polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%);}',
        '#' + LAYER_ID + ' .mcf-heart{' + maskRule(HEART_PATH) + '}',
        '#' + LAYER_ID + ' .mcf-petal{border-radius:62% 8% 62% 8%;}',
        '#' + LAYER_ID + ' .mcf-ring{border-radius:50%;border-style:solid;box-sizing:border-box;}',
        /* 真实水面涟漪：同心环由宽亮带 + 灰暗槽交替构成，越往外越宽越淡（贴参考图） */
        '#' + LAYER_ID + ' .mcf-wave{border-radius:50%;background:' + waterBg() + ';filter:blur(.5px);}',
        '#' + LAYER_ID + ' .mcf-drop{border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.95) 0%,rgba(255,255,255,.62) 38%,rgba(255,255,255,.20) 62%,rgba(255,255,255,0) 82%);}',
        '#' + LAYER_ID + ' .mcf-droplet{border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.98) 0%,rgba(255,255,255,.55) 52%,rgba(255,255,255,0) 82%);}',
        '#' + LAYER_ID + ' .mcf-bubble{border-radius:50%;border:1px solid rgba(255,255,255,.75);background:radial-gradient(circle at 32% 30%,rgba(255,255,255,.9),rgba(255,255,255,.12) 46%,rgba(180,215,255,.22) 72%,rgba(255,255,255,0));}',
        '#' + LAYER_ID + ' .mcf-confetti{border-radius:1px;}',
        '#' + LAYER_ID + ' .mcf-glow{border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.95) 0%,rgba(255,244,214,.55) 32%,rgba(255,255,255,0) 70%);}',
        '#' + LAYER_ID + ' .mcf-spark{border-radius:50%;}',
        '#' + LAYER_ID + ' .mcf-cspark{position:absolute;display:block;pointer-events:none;}'
    ].join('');

    /* 水面涟漪的环纹：宽厚的水波带交错排布（近乎铺满圆面），靠"提亮 + 压暗"的明暗起伏折射底色 */
    function waterBg() {
        var rings = [0.16, 0.34, 0.53, 0.72, 0.90];
        var parts = [
            'rgba(255,255,255,.42) 0%',
            'rgba(255,255,255,.5) 3.5%',
            'rgba(255,255,255,.06) 7.5%'
        ];
        for (var i = 0; i < rings.length; i++) {
            var p = rings[i] * 100;
            var q = rings[i];
            var w = 8.2 + 2.6 * q;                          // 半宽（% 半径）
            var aD = Number((0.21 - 0.17 * q).toFixed(3));   // 波谷：压暗，越外越浅
            var aL = (0.55 - 0.42 * q).toFixed(3);           // 波峰：提亮，越外越弱
            parts.push(
                'rgba(255,255,255,0) ' + (p - w).toFixed(2) + '%',
                'rgba(0,0,0,' + aD.toFixed(3) + ') ' + (p - w * 0.66).toFixed(2) + '%',
                'rgba(0,0,0,' + (aD * 0.72).toFixed(3) + ') ' + (p - w * 0.3).toFixed(2) + '%',
                'rgba(255,255,255,' + aL + ') ' + (p - w * 0.08).toFixed(2) + '%',
                'rgba(255,255,255,' + (aL * 0.85).toFixed(3) + ') ' + (p + w * 0.12).toFixed(2) + '%',
                'rgba(0,0,0,' + (aD * 0.66).toFixed(3) + ') ' + (p + w * 0.48).toFixed(2) + '%',
                'rgba(255,255,255,0) ' + (p + w).toFixed(2) + '%'
            );
        }
        parts.push('rgba(255,255,255,0) 100%');
        /* 上面再压一层左上偏光的柔光，水面才有"被光打亮"的立体感 */
        var sheen = 'radial-gradient(ellipse 100% 100% at 32% 22%,rgba(255,255,255,.30) 0%,rgba(255,255,255,.10) 32%,rgba(255,255,255,0) 64%)';
        return sheen + ',' + 'radial-gradient(circle closest-side at 50% 50%,' + parts.join(',') + ')';
    }

    function maskRule(svg) {
        var url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
        return '-webkit-mask:' + url + ' center/contain no-repeat;mask:' + url + ' center/contain no-repeat;';
    }

    function layer() {
        var el = document.getElementById(LAYER_ID);
        if (!el) {
            if (!document.getElementById('mie-click-fx-style')) {
                var st = document.createElement('style');
                st.id = 'mie-click-fx-style';
                st.textContent = CSS;
                (document.head || document.documentElement).appendChild(st);
            }
            el = document.createElement('div');
            el.id = LAYER_ID;
            document.body.appendChild(el);
        }
        return el;
    }

    function rnd(min, max) { return min + Math.random() * (max - min); }
    function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

    function node(root, cls, x, y) {
        var d = document.createElement('div');
        d.className = 'mcf ' + cls;
        d.style.left = x + 'px';
        d.style.top = y + 'px';
        return d;
    }

    function play(root, d, frames, opts) {
        if (live > MAX_LIVE) return;
        live++;
        root.appendChild(d);
        /* 每一帧的 transform 末尾补一个 translateZ(0)：让粒子真的落在独立合成层上。
           合成层的 transform/opacity 动画由合成器线程推进，主线程被切页渲染占住时也不会停在半路。 */
        var fr = [];
        for (var i = 0; i < frames.length; i++) {
            var f = frames[i] || {};
            if (f.transform && f.transform.indexOf('translateZ(') < 0) {
                var kf = { transform: f.transform + ' translateZ(0)' };
                if (typeof f.opacity === 'number') kf.opacity = f.opacity;
                if (typeof f.offset === 'number') kf.offset = f.offset;
                fr.push(kf);
            } else {
                fr.push(f);
            }
        }
        var removed = false;
        var record = { d: d, anim: null };
        var done = function () {
            if (removed) return;
            removed = true;
            if (d.parentNode) d.parentNode.removeChild(d);
            live = Math.max(0, live - 1);
            var k = actives.indexOf(record);
            if (k >= 0) actives.splice(k, 1);
        };
        // 页面被挂起时动画不会 finish（后台保活场景），兜底定时清理防粒子堆积
        setTimeout(done, (opts.duration || 800) + (opts.delay || 0) + 200);
        if (typeof d.animate !== 'function') return;
        var anim = d.animate(fr, opts);
        record.anim = anim;
        actives.push(record);
        anim.onfinish = done;
        anim.oncancel = done;
    }

    function _nowMs() {
        return (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') ? performance.now() : Date.now();
    }

    /* 切换页面 / 切后台时把这些粒子一次收干净：
       否则点「返回」「保存」这类会立刻重排页面的按钮时，动画合成层被丢弃，
       粒子会卡在按钮上那一帧，等兜底 timeout 才消失（看起来就是"卡住几片"）。 */
    function clearAll(force) {
        if (!force && _nowMs() < preserveUntil) return;
        var list = actives.slice();
        actives.length = 0;
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            /* 整层在下面会被藏一帧并清空，这里不需要再逐颗 finish()：
               少一次强制样式重算，切页那一帧的开销能省一点。 */
            try {
                if (it.anim) { it.anim.onfinish = null; it.anim.oncancel = null; }
            } catch (e) { /* ignore */ }
            try { if (it.d && it.d.parentNode) it.d.parentNode.removeChild(it.d); } catch (e) { /* ignore */ }
        }
        // 兜底：把 layer 里可能残留的节点也清掉，并重置计数
        var el = document.getElementById(LAYER_ID);
        if (el) {
            /* 关键：删节点和"切页重排"是同一帧发生的，浏览器可能先把旧的粒子帧画出来，
               再重排新页面 —— 那一帧就是用户看到的"花瓣定格在图标上"。
               这里先把整层藏起来，等新页面这一帧渲染完再放开，定格帧就不会出现。 */
            el.style.visibility = 'hidden';
            while (el.firstChild) el.removeChild(el.firstChild);
            var raf = (typeof requestAnimationFrame === 'function') ? requestAnimationFrame : function (fn) { setTimeout(fn, 16); };
            raf(function () {
                raf(function () {
                    if (el && el.parentNode) el.style.visibility = '';
                });
            });
            /* 兜底：页面被切到后台导致 rAF 不跑时，别让整层永久隐身 */
            setTimeout(function () {
                if (el && el.parentNode && el.style.visibility === 'hidden') el.style.visibility = '';
            }, 600);
        }
        live = 0;
    }

    var makers = {
        /* 移植自参考项目：星形粒子向四周迸散 */
        star: function (root, x, y, s) {
            var colors = ['#ffffff', '#ffd700', '#ffb6c1', '#aaddff'];
            for (var i = 0; i < 12; i++) {
                var c = pick(colors);
                var d = node(root, 'mcf-star', x, y);
                var size = rnd(7, 12) * s;
                d.style.width = size + 'px';
                d.style.height = size + 'px';
                d.style.backgroundColor = c;
                d.style.boxShadow = '0 0 4px ' + c;
                var a = Math.random() * Math.PI * 2;
                var r = rnd(24, 58) * s;
                play(root, d, [
                    { transform: 'translate(-50%,-50%) scale(.4) rotate(0deg)', opacity: 1 },
                    { transform: 'translate(calc(-50% + ' + (Math.cos(a) * r) + 'px),calc(-50% + ' + (Math.sin(a) * r) + 'px)) scale(1.2) rotate(' + rnd(180, 360) + 'deg)', opacity: 0 }
                ], { duration: rnd(600, 1000), easing: 'cubic-bezier(.25,1,.5,1)' });
            }
        },

        heart: function (root, x, y, s) {
            var colors = ['#ff7a90', '#ff9fb2', '#ffd0d8', '#ff5c7c', '#fff0f3'];
            for (var i = 0; i < 8; i++) {
                var d = node(root, 'mcf-heart', x, y);
                var size = rnd(9, 16) * s;
                d.style.width = size + 'px';
                d.style.height = size + 'px';
                d.style.backgroundColor = pick(colors);
                var dx = rnd(-30, 30) * s;
                var dy = -rnd(46, 96) * s;
                play(root, d, [
                    { transform: 'translate(-50%,-50%) scale(.2) rotate(' + rnd(-25, 25) + 'deg)', opacity: 0 },
                    { transform: 'translate(calc(-50% + ' + (dx * .3) + 'px),calc(-50% + ' + (dy * .35) + 'px)) scale(1) rotate(0deg)', opacity: 1, offset: .28 },
                    { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(' + rnd(.7, 1) + ') rotate(' + rnd(-30, 30) + 'deg)', opacity: 0 }
                ], { duration: rnd(900, 1400), delay: i * 22, easing: 'cubic-bezier(.3,.8,.4,1)' });
            }
        },

        /* 水面涟漪：一层实心水波盘（同心环纹自带亮带/暗槽）从落点整片荡开 + 中心水冠 + 几粒反光 */
        ripple: function (root, x, y, s) {
            var base = 336 * s;   // 涟漪盘直径（放大到 100% 时铺满）
            var layers = [
                { delay: 0, to: 1, o: .95, dur: 1180 },
                { delay: 130, to: .84, o: .55, dur: 1320 }
            ];
            for (var i = 0; i < layers.length; i++) {
                var w = layers[i];
                var d = node(root, 'mcf-wave', x, y);
                d.style.width = base + 'px';
                d.style.height = base + 'px';
                play(root, d, [
                    { transform: 'translate(-50%,-50%) scale(.10)', opacity: 0 },
                    { transform: 'translate(-50%,-50%) scale(.30)', opacity: w.o, offset: .16 },
                    { transform: 'translate(-50%,-50%) scale(' + w.to + ')', opacity: 0 }
                ], { duration: w.dur, delay: w.delay, easing: 'cubic-bezier(.16,.66,.36,1)', fill: 'backwards' });
            }

            /* 落点：被顶起的小水冠，一戳就亮、很快摊平 */
            var drop = node(root, 'mcf-drop', x, y);
            var ds = 78 * s;
            drop.style.width = ds + 'px';
            drop.style.height = ds + 'px';
            play(root, drop, [
                { transform: 'translate(-50%,-50%) scale(.55)', opacity: 0 },
                { transform: 'translate(-50%,-50%) scale(1)', opacity: .85, offset: .28 },
                { transform: 'translate(-50%,-50%) scale(1.7)', opacity: 0 }
            ], { duration: 640, easing: 'cubic-bezier(.2,.7,.35,1)' });

            /* 几粒反光碎光：贴着水波往外漂一点就化掉 */
            for (var j = 0; j < 5; j++) {
                var p = node(root, 'mcf-droplet', x, y);
                var ps = rnd(2, 4.5) * s;
                p.style.width = ps + 'px';
                p.style.height = ps + 'px';
                var a = rnd(0, Math.PI * 2);
                var r = rnd(30, 90) * s;
                var mx = Math.cos(a) * r;
                var my = Math.sin(a) * r * .86;
                play(root, p, [
                    { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
                    { transform: 'translate(calc(-50% + ' + (mx * .45).toFixed(1) + 'px),calc(-50% + ' + (my * .45).toFixed(1) + 'px)) scale(1)', opacity: .8, offset: .3 },
                    { transform: 'translate(calc(-50% + ' + mx.toFixed(1) + 'px),calc(-50% + ' + my.toFixed(1) + 'px)) scale(.6)', opacity: 0 }
                ], { duration: rnd(520, 820), delay: rnd(0, 90), easing: 'cubic-bezier(.25,.7,.4,1)' });
            }
        },

        spark: function (root, x, y, s) {
            var colors = ['#fff3b0', '#ffd166', '#ff8fa3', '#8ec5ff', '#ffffff'];
            for (var i = 0; i < 20; i++) {
                var c = pick(colors);
                var d = node(root, 'mcf-spark', x, y);
                var size = rnd(2.5, 4.5) * s;
                d.style.width = size + 'px';
                d.style.height = size + 'px';
                d.style.backgroundColor = c;
                d.style.boxShadow = '0 0 6px 1px ' + c;
                var a = -Math.PI / 2 + rnd(-1.15, 1.15);
                var r = rnd(38, 86) * s;
                var mx = Math.cos(a) * r;
                var my = Math.sin(a) * r;
                play(root, d, [
                    { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
                    { transform: 'translate(calc(-50% + ' + (mx * .55) + 'px),calc(-50% + ' + (my * .8) + 'px)) scale(1.1)', opacity: 1, offset: .3 },
                    { transform: 'translate(calc(-50% + ' + mx + 'px),calc(-50% + ' + (my + 34 * s) + 'px)) scale(.25)', opacity: 0 }
                ], { duration: rnd(760, 1150), easing: 'cubic-bezier(.15,.75,.35,1)' });
            }
        },

        bubble: function (root, x, y, s) {
            for (var i = 0; i < 7; i++) {
                var d = node(root, 'mcf-bubble', x, y);
                var size = rnd(7, 17) * s;
                d.style.width = size + 'px';
                d.style.height = size + 'px';
                var dx = rnd(-26, 26) * s;
                var dy = -rnd(60, 130) * s;
                play(root, d, [
                    { transform: 'translate(-50%,-50%) scale(.35)', opacity: 0 },
                    { transform: 'translate(calc(-50% + ' + (dx * .45) + 'px),calc(-50% + ' + (dy * .4) + 'px)) scale(1)', opacity: .95, offset: .35 },
                    { transform: 'translate(calc(-50% + ' + (dx * .8) + 'px),calc(-50% + ' + (dy * .72) + 'px)) scale(1)', opacity: .7, offset: .7 },
                    { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(1.15)', opacity: 0 }
                ], { duration: rnd(1000, 1500), delay: i * 30, easing: 'cubic-bezier(.3,.7,.4,1)' });
            }
        },

        confetti: function (root, x, y, s) {
            var colors = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#ff9f68', '#c084fc'];
            for (var i = 0; i < 14; i++) {
                var d = node(root, 'mcf-confetti', x, y);
                var w = rnd(5, 9) * s;
                var h = rnd(8, 14) * s;
                d.style.width = w + 'px';
                d.style.height = h + 'px';
                d.style.backgroundColor = pick(colors);
                var dx = rnd(-70, 70) * s;
                var dy = rnd(45, 130) * s;
                play(root, d, [
                    { transform: 'translate(-50%,-50%) rotate(0deg) rotateY(0deg)', opacity: 1 },
                    { transform: 'translate(calc(-50% + ' + (dx * .5) + 'px),calc(-50% + ' + (dy * .3) + 'px)) rotate(' + rnd(180, 420) + 'deg) rotateY(' + rnd(120, 300) + 'deg)', opacity: 1, offset: .5 },
                    { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) rotate(' + rnd(520, 900) + 'deg) rotateY(' + rnd(500, 800) + 'deg)', opacity: 0 }
                ], { duration: rnd(1000, 1500), delay: i * 12, easing: 'cubic-bezier(.3,.6,.5,1)' });
            }
        },

        sakura: function (root, x, y, s) {
            var colors = ['#ffc7dd', '#ffb3cf', '#ffd9e6', '#f9a8c8', '#fff0f6'];
            for (var i = 0; i < 8; i++) {
                var d = node(root, 'mcf-petal', x, y);
                var size = rnd(9, 15) * s;
                d.style.width = size + 'px';
                d.style.height = size * rnd(.8, 1.1) + 'px';
                d.style.backgroundColor = pick(colors);
                var dx = rnd(-60, 60) * s;
                var dy = rnd(40, 110) * s;
                play(root, d, [
                    { transform: 'translate(-50%,-50%) scale(.4) rotate(0deg)', opacity: 0 },
                    { transform: 'translate(calc(-50% + ' + (dx * .35) + 'px),calc(-50% + ' + (dy * .3) + 'px)) scale(1) rotate(' + rnd(90, 200) + 'deg)', opacity: 1, offset: .3 },
                    { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(.85) rotate(' + rnd(320, 560) + 'deg)', opacity: 0 }
                ], { duration: rnd(1100, 1650), delay: i * 26, easing: 'cubic-bezier(.25,.7,.4,1)' });
            }
        },

        glow: function (root, x, y, s) {
            var d = node(root, 'mcf-glow', x, y);
            var size = 26 * s;
            d.style.width = size + 'px';
            d.style.height = size + 'px';
            play(root, d, [
                { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
                { transform: 'translate(-50%,-50%) scale(1)', opacity: .95, offset: .25 },
                { transform: 'translate(-50%,-50%) scale(' + rnd(2.6, 3.4) + ')', opacity: 0 }
            ], { duration: 620, easing: 'cubic-bezier(.2,.8,.3,1)' });

            for (var i = 0; i < 4; i++) {
                var c = '#ffffff';
                var p = node(root, 'mcf-star', x, y);
                var ps = rnd(8, 14) * s;
                p.style.width = ps + 'px';
                p.style.height = ps + 'px';
                p.style.backgroundColor = c;
                p.style.boxShadow = '0 0 5px ' + c;
                var a = Math.random() * Math.PI * 2;
                var r = rnd(16, 40) * s;
                play(root, p, [
                    { transform: 'translate(-50%,-50%) scale(0) rotate(0deg)', opacity: 0 },
                    { transform: 'translate(calc(-50% + ' + (Math.cos(a) * r * .5) + 'px),calc(-50% + ' + (Math.sin(a) * r * .5) + 'px)) scale(1) rotate(90deg)', opacity: 1, offset: .45 },
                    { transform: 'translate(calc(-50% + ' + (Math.cos(a) * r) + 'px),calc(-50% + ' + (Math.sin(a) * r) + 'px)) scale(0) rotate(180deg)', opacity: 0 }
                ], { duration: 700, delay: i * 45, easing: 'cubic-bezier(.3,.9,.4,1)' });
            }
        },

        /* 移植自 ReactBits「Click Spark」(reactbits.dev/animations/click-spark)：
           点击处 8 条圆头白色短线呈放射星芒向外飞出，边飞边缩短、ease-out 收尾 */
        clickspark: function (root, x, y, s) {
            if (live > MAX_LIVE) return;
            s = s || 1;
            var size = 14 * s, radius = 30 * s, count = 8, width = 2 * s;
            var duration = 500, randomness = 0.2;
            var step = Math.PI * 2 / count;
            var heading = -Math.PI / 2;
            var sparks = [];
            for (var i = 0; i < count; i++) {
                var jitter = (Math.random() - 0.5) * randomness;
                sparks.push({
                    angle: heading + step * i + jitter * step * 0.9,
                    reach: 1 + (Math.random() - 0.5) * 0.7 * randomness,
                    scale: 1 + (Math.random() - 0.5) * 0.8 * randomness,
                    life: 1 + (Math.random() - 0.5) * 0.5 * randomness
                });
            }
            var reach = radius * (1 + 0.35 * randomness) + size * (1 + 0.4 * randomness) + width * 2 + 6;
            var vw = window.innerWidth || document.documentElement.clientWidth || 360;
            var vh = window.innerHeight || document.documentElement.clientHeight || 640;
            var left = Math.max(x - reach, 0), top = Math.max(y - reach, 0);
            var right = Math.min(x + reach, vw), bottom = Math.min(y + reach, vh);
            var bw = right - left, bh = bottom - top;
            if (bw < 1 || bh < 1) return;
            var ratio = Math.min(window.devicePixelRatio || 1, 2);
            var cv = document.createElement('canvas');
            cv.className = 'mcf mcf-cspark';
            cv.width = Math.ceil(bw * ratio);
            cv.height = Math.ceil(bh * ratio);
            cv.style.left = left + 'px';
            cv.style.top = top + 'px';
            cv.style.width = bw + 'px';
            cv.style.height = bh + 'px';
            root.appendChild(cv);
            var ctx = cv.getContext('2d');
            if (!ctx) { if (cv.parentNode) cv.parentNode.removeChild(cv); return; }
            var nowFn = function () {
                return (window.performance && typeof performance.now === 'function') ? performance.now() : Date.now();
            };
            var start = nowFn();
            var ease = function (t) { return 1 - Math.pow(1 - t, 3); };
            var smooth = function (a, b, v) {
                var t = Math.min(1, Math.max(0, (v - a) / (b - a)));
                return t * t * (3 - 2 * t);
            };
            live += sparks.length;
            var finished = false;
            var finish = function () {
                if (finished) return;
                finished = true;
                if (cv.parentNode) cv.parentNode.removeChild(cv);
                live = Math.max(0, live - sparks.length);
            };
            var frame = function () {
                if (finished) return;
                if (!cv.parentNode) { finish(); return; }   // clearAll 收走整层了
                var elapsed = nowFn() - start;
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, cv.width, cv.height);
                ctx.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio);
                ctx.lineCap = 'round';
                var alive = false;
                for (var k = 0; k < sparks.length; k++) {
                    var sp = sparks[k];
                    var p = elapsed / (duration * sp.life);
                    if (p >= 1) continue;
                    alive = true;
                    var fade = 1 - smooth(0.55, 1, p);
                    if (fade <= 0) continue;
                    var e = ease(p);
                    var dist = radius * sp.reach * e;
                    var len = Math.max(0.01, size * sp.scale * Math.pow(1 - p, 1.6));
                    var cos = Math.cos(sp.angle), sin = Math.sin(sp.angle);
                    var x1 = x + cos * dist, y1 = y + sin * dist;
                    var x2 = x + cos * (dist + len), y2 = y + sin * (dist + len);
                    ctx.globalAlpha = fade;
                    ctx.lineWidth = width * sp.scale;
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineCap = 'round';
                    /* 纯白火花本体（与 ReactBits 默认 sparkColor='#fff' 一致）。
                       只垫一圈很淡的中性灰投影，让白线在浅色界面上也能看清，不改变颜色观感 */
                    ctx.shadowColor = 'rgba(34, 40, 56, .42)';
                    ctx.shadowBlur = 3.2 * s;
                    ctx.shadowOffsetY = 0.5 * s;
                    ctx.beginPath();
                    ctx.moveTo(x1, y1);
                    ctx.lineTo(x2, y2);
                    ctx.stroke();
                }
                ctx.globalAlpha = 1;
                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
                if (alive) {
                    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
                    else setTimeout(frame, 16);
                } else {
                    finish();
                }
            };
            setTimeout(finish, duration * 1.25 + 300);   // 后台挂起兜底
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
            else setTimeout(frame, 16);
        }
    };

    var EFFECTS = [
        { id: 'star', name: '星光迸溅' },
        { id: 'heart', name: '爱心飘散' },
        { id: 'spark', name: '焰火四起' },
        { id: 'ripple', name: '水波涟漪' },
        { id: 'bubble', name: '气泡上浮' },
        { id: 'confetti', name: '彩纸飘落' },
        { id: 'sakura', name: '花瓣飞舞' },
        { id: 'glow', name: '柔光闪现' },
        { id: 'clickspark', name: '星芒火花' }
    ];

    function state() {
        var root = (typeof db !== 'undefined' && db) ? db : null;
        if (!root) return null;
        if (!root.clickEffect || typeof root.clickEffect !== 'object') {
            root.clickEffect = { on: false, type: 'star', scale: 1 };
        }
        if (!makers[root.clickEffect.type]) root.clickEffect.type = 'star';
        if (typeof root.clickEffect.scale !== 'number' || !isFinite(root.clickEffect.scale)) root.clickEffect.scale = 1;
        return root.clickEffect;
    }

    function burst(type, x, y, scale) {
        var maker = makers[type];
        if (!maker || typeof document === 'undefined' || !document.body) return;
        maker(layer(), x, y, scale || 1);
    }

    function onPointerDown(e) {
        if (!e) return;
        var cfg = state();
        if (!cfg || !cfg.on) return;
        var x = typeof e.clientX === 'number' ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
        var y = typeof e.clientY === 'number' ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
        burst(cfg.type, x, y, cfg.scale);
    }

    var bound = false;
    function boot() {
        if (bound) return;
        bound = true;
        var opts = { capture: true, passive: true };
        if ('onpointerdown' in window) {
            document.addEventListener('pointerdown', onPointerDown, opts);
        } else {
            document.addEventListener('touchstart', onPointerDown, opts);
            document.addEventListener('mousedown', onPointerDown, opts);
        }
        // 切到后台/锁屏：动画会被系统挂起，回来时残留一帧，直接收掉
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') clearAll(true);
        });
        /* 兜底：任何"换页"（含不走 switchScreen 的路径，如进聊天室、返回桌面）
           都把当时屏幕上的粒子立刻收干净，不让它跟着页面渲染停在半路。
           只观察各个 .screen 的 class，开销很小。 */
        try {
            if (typeof MutationObserver === 'function') {
                var last = activeScreenId();
                var mo = new MutationObserver(function () {
                    var cur = activeScreenId();
                    if (cur !== last) { last = cur; clearAll(); }
                });
                var sc = document.querySelectorAll('.screen');
                for (var i = 0; i < sc.length; i++) {
                    mo.observe(sc[i], { attributes: true, attributeFilter: ['class'] });
                }
            }
        } catch (e) { /* ignore */ }
    }

    function activeScreenId() {
        var el = document.querySelector('.screen.active');
        return el ? el.id : '';
    }

    window.ClickEffect = {
        EFFECTS: EFFECTS,
        names: EFFECTS.map(function (e) { return e.name; }),
        state: state,
        boot: boot,
        clear: clearAll,
        /* 让紧接着的一次切页保留当前点击特效，在新页面上继续自然播完 */
        keepThroughSwitch: function (ms) {
            preserveUntil = Math.max(preserveUntil, _nowMs() + (Number(ms) || 900));
        },
        set: function (patch) {
            var cfg = state();
            if (!cfg) return cfg;
            if (patch && typeof patch === 'object') {
                if (typeof patch.on === 'boolean') cfg.on = patch.on;
                if (patch.type && makers[patch.type]) cfg.type = patch.type;
                if (typeof patch.scale === 'number' && isFinite(patch.scale)) cfg.scale = Math.min(2, Math.max(.6, patch.scale));
            }
            if (typeof saveData === 'function') { try { saveData(); } catch (err) { /* ignore */ } }
            return cfg;
        },
        /* 在美化页里点一下试效果：屏幕中部随机位置放一发 */
        preview: function (type) {
            var cfg = state();
            var t = type || (cfg ? cfg.type : 'star');
            var w = window.innerWidth || document.documentElement.clientWidth || 360;
            var h = window.innerHeight || document.documentElement.clientHeight || 640;
            burst(t, w / 2, h * 0.42, (cfg && cfg.scale) || 1);
        }
    };
})();
