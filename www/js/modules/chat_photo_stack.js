/*! chat-photo-stack — MIT License. Copyright (c) 2026 TheSAAADSalmon
 * 由 TheSAAADSalmon/chat-photo-stack 移植，改为全局脚本（挂 window.createPhotoStack），
 * 去掉 ES module 的 import/export 以兼容 file:// / WKWebView。
 * 原项目：https://github.com/TheSAAADSalmon/chat-photo-stack
 */
(function (global) {
    'use strict';
    var CARD_W = 168, CARD_H = 216, CARD_LEFT = 16, CARD_TOP = 6;
    var BOX_MAX_W = 200, BOX_MAX_H = 240, BOX_MIN = 72;
    var PILE = { '0': [0, 0, 1], r1: [13, 3, .95], r2: [22, 5, .9], r3: [22, 5, .86], l1: [-13, -3, .95], l2: [-22, -5, .9], l3: [-22, -5, .86] };
    var SWAP_PX = 110, TUCK_PX = 90, EDGE = [105, 5, .9];
    var DECIDE_PX = 2, FLICK_SPEED = 0.35, FLICK_MIN_PX = 20, FLICK_WINDOW_MS = 100;
    var CLOSE_MS = 440, CLOSE_EASE = 'cubic-bezier(.25,.8,.25,1)';
    var OPEN_MS = 440, OPEN_EASE = 'cubic-bezier(.4,0,.2,1)';
    function pose3(tx, ty, angle, scale) { return 'translate(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px) rotate(' + angle.toFixed(3) + 'deg) scale(' + scale.toFixed(4) + ')'; }
    function pileTransform(pos) { var p = PILE[pos] || PILE['0']; return pose3(p[0], 0, p[1], p[2]); }
    function placeOf(index, current, count) { var d = index - current; var pos = d === 0 ? '0' : ((d < 0 ? 'l' : 'r') + Math.min(Math.abs(d), 3)); return { pos: pos, z: (count - Math.abs(d)) * 2 }; }
    function clampIndex(i, count) { return Math.max(0, Math.min(count - 1, Math.round(i) || 0)); }
    function boxSize(w, h) { if (!(w > 0 && h > 0)) return { w: CARD_W, h: CARD_H }; var s = Math.min(BOX_MAX_W / w, BOX_MAX_H / h); return { w: Math.max(BOX_MIN, Math.round(w * s)), h: Math.max(BOX_MIN, Math.round(h * s)) }; }

    function createPhotoStack(root, options) {
        var images = ((options && options.images) || []).filter(function (im) { return im && im.src; });
        var side = options.side === 'right' ? 'right' : 'left';
        var minCount = Math.max(2, options.minCount || 3);
        var expandLabel = options.expandLabel || function (n) { return '展开 ' + n; };
        var collapseLabel = options.collapseLabel || '收起';
        var count = images.length;
        var open = count < minCount;
        var stackable = count >= minCount;
        var current = clampIndex((options.start || 0), count);
        var busy = false;
        var cleanups = [];
        function listen(el, type, fn, opts) { el.addEventListener(type, fn, opts); cleanups.push(function () { el.removeEventListener(type, fn, opts); }); }
        root.classList.add('cps');
        root.dataset.side = side;

        var sizes = images.map(function (im) { return { w: im.width || 0, h: im.height || 0 }; });
        var imgs = images.map(function (im, i) {
            var img = document.createElement('img');
            img.className = 'cps-img'; img.decoding = 'async'; img.draggable = false;
            img.alt = im.alt || ''; img.src = im.src;
            if (!(sizes[i].w && sizes[i].h)) {
                img.addEventListener('load', function () { sizes[i] = { w: img.naturalWidth, h: img.naturalHeight }; if (open && !busy) render(); }, { once: true });
            }
            return img;
        });
        function photoButton(i, sized) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'cps-photo'; b.dataset.index = String(i);
            b.setAttribute('aria-label', images[i].alt || ('第 ' + (i + 1) + ' 张图'));
            if (sized) { var box = boxSize(sizes[i].w, sizes[i].h); b.style.width = box.w + 'px'; b.style.height = box.h + 'px'; }
            b.appendChild(imgs[i]);
            return b;
        }
        function toggleButton() {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'cps-toggle';
            b.textContent = open ? collapseLabel : expandLabel(count);
            b.setAttribute('aria-expanded', open ? 'true' : 'false');
            return b;
        }
        var cardsEl = null;
        function render() {
            root.textContent = ''; root.classList.toggle('cps-open', open); cardsEl = null;
            if (open) {
                images.forEach(function (_, i) {
                    var item = document.createElement('div'); item.className = 'cps-item';
                    item.appendChild(photoButton(i, true));
                    if (i === 0 && stackable) item.appendChild(toggleButton());
                    root.appendChild(item);
                });
                return;
            }
            cardsEl = document.createElement('div'); cardsEl.className = 'cps-cards';
            cardsEl.setAttribute('aria-label', count + ' 张图，左右拨动翻看');
            images.forEach(function (_, i) {
                var card = document.createElement('div'); card.className = 'cps-card';
                var pl = placeOf(i, current, count);
                card.dataset.pos = pl.pos; card.style.zIndex = String(pl.z);
                card.style.transform = pileTransform(pl.pos);
                card.appendChild(photoButton(i, false));
                cardsEl.appendChild(card);
            });
            root.appendChild(cardsEl);
            root.appendChild(toggleButton());
        }
        function relayout(held) {
            if (!cardsEl) return;
            var cards = Array.prototype.slice.call(cardsEl.children);
            cards.forEach(function (card, i) {
                var pl = placeOf(i, current, count);
                card.dataset.pos = pl.pos; card.style.zIndex = String(pl.z);
                if (card !== held) card.style.transform = pileTransform(pl.pos);
            });
        }
        function posesNow() {
            if (open) return Array.prototype.slice.call(root.querySelectorAll('.cps-item > .cps-photo')).map(function (el) {
                var r = el.getBoundingClientRect();
                return { cx: r.left + r.width / 2, top: r.top, width: r.width, height: r.height, angle: 0 };
            });
            var box = cardsEl.getBoundingClientRect();
            var cx = box.left + CARD_LEFT + CARD_W / 2, top = box.top + CARD_TOP;
            return Array.prototype.slice.call(cardsEl.children).map(function (card) {
                var p = PILE[card.dataset.pos || '0'] || PILE['0'];
                return { cx: cx + p[0], top: top + CARD_H / 2 - CARD_H * p[2] / 2, width: CARD_W * p[2], height: CARD_H * p[2], angle: p[1] };
            });
        }
        function setOpen(next) {
            if (!stackable || next === open || busy) return;
            var reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
            var oldToggle = root.querySelector('.cps-toggle');
            var t = oldToggle && oldToggle.getBoundingClientRect();
            var from = { poses: posesNow(), height: root.getBoundingClientRect().height, chip: t ? { text: oldToggle.textContent, width: t.width, left: t.left, right: t.right, cy: t.top + t.height / 2 } : null };
            open = next; render();
            if (typeof options.onToggle === 'function') options.onToggle(open);
            if (reduce) return;
            busy = true; play(from, function () { busy = false; });
        }
        function play(from, done) {
            var targets = open ? Array.prototype.slice.call(root.querySelectorAll('.cps-item > .cps-photo')) : Array.prototype.slice.call(cardsEl.children);
            var ms = open ? OPEN_MS : CLOSE_MS, ease = open ? OPEN_EASE : CLOSE_EASE;
            var newHeight = root.getBoundingClientRect().height;
            var runs = [];
            targets.forEach(function (el, i) {
                var start = from.poses[i]; if (!start) return;
                var startW = start.width, startH = start.height;
                var a = start.angle * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
                function rotated(x, y) { return [cos * x - sin * y, sin * x + cos * y]; }
                if (open) {
                    var item = el.parentElement; var r = el.getBoundingClientRect();
                    item.style.width = r.width + 'px'; item.style.height = r.height + 'px'; item.style.zIndex = String(targets.length - i);
                    var right = side === 'right'; var ox = right ? r.right : r.left, oy = r.top;
                    var v = rotated((right ? -1 : 1) * startW / 2, startH / 2);
                    var tx = start.cx - ox - v[0], ty = start.top + startH / 2 - oy - v[1];
                    el.style.transformOrigin = right ? '100% 0' : '0 0';
                    if (el.animate) runs.push(el.animate([
                        { width: startW + 'px', height: startH + 'px', transform: pose3(tx, ty, start.angle, 1) },
                        { width: r.width + 'px', height: r.height + 'px', transform: pose3(0, 0, 0, 1) }
                    ], { duration: ms, easing: ease }));
                } else {
                    var box = cardsEl.getBoundingClientRect();
                    var cx0 = box.left + CARD_LEFT + startW / 2, cy0 = box.top + CARD_TOP + startH / 2;
                    el.style.transition = 'none';
                    if (el.animate) runs.push(el.animate([
                        { width: startW + 'px', height: startH + 'px', transform: pose3(start.cx - cx0, start.top + startH / 2 - cy0, 0, 1) },
                        { width: CARD_W + 'px', height: CARD_H + 'px', transform: pileTransform(el.dataset.pos || '0') }
                    ], { duration: ms, easing: ease }));
                }
            });
            root.style.height = from.height + 'px'; void root.offsetHeight;
            var toggle = root.querySelector('.cps-toggle');
            if (toggle && from.chip) slideToggle(toggle, from.chip, ms, ease);
            root.style.transition = 'height ' + ms + 'ms ' + ease;
            root.style.height = newHeight + 'px';
            setTimeout(function () {
                targets.forEach(function (el) {
                    el.style.transition = ''; el.style.transformOrigin = '';
                    if (open) { var item = el.parentElement; item.style.width = ''; item.style.height = ''; item.style.zIndex = ''; }
                });
                root.style.transition = ''; root.style.height = ''; done();
            }, ms + 40);
        }
        function slideToggle(button, old, ms, ease) {
            var r = button.getBoundingClientRect();
            var dx = side === 'right' ? old.right - r.right : old.left - r.left;
            var dy = old.cy - (r.top + r.height / 2);
            if (button.animate && (Math.abs(dx) > .5 || Math.abs(dy) > .5)) {
                button.animate([{ translate: dx + 'px ' + dy + 'px' }, { translate: '0 0' }], { duration: ms, easing: ease });
            }
            if (old.text === button.textContent) return;
            var width = r.width;
            button.style.width = old.width + 'px'; void button.offsetWidth;
            button.style.transition = 'width ' + ms + 'ms ease'; button.style.width = width + 'px';
            setTimeout(function () { button.style.width = ''; button.style.transition = ''; }, ms + 40);
        }
        function followDrag(next, held, finger) {
            var cards = Array.prototype.slice.call(cardsEl.children);
            var dir = finger < 0 ? -1 : 1, d = Math.abs(finger);
            function mix(a, b, t) { return pose3(a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); }
            function pileOf(i, at) { return PILE[placeOf(i, at, count).pos] || PILE['0']; }
            var edge = [dir * EDGE[0], dir * EDGE[1], EDGE[2]];
            var covered = next >= 0 && d >= SWAP_PX;
            var t1 = Math.min(1, d / SWAP_PX);
            var t2 = covered ? Math.min(1, (d - SWAP_PX) / TUCK_PX) : 0;
            cards.forEach(function (card, i) {
                card.classList.add('cps-dragging');
                if (card === held) {
                    if (next < 0) { var shown = Math.max(-40, Math.min(40, finger / 3)); card.style.transform = pose3(shown, 0, shown / 22, 1); }
                    else card.style.transform = covered ? mix(edge, pileOf(i, next), t2) : mix(PILE['0'], edge, t1);
                    card.style.zIndex = String(covered ? placeOf(i, next, count).z : count * 2 + 1);
                    return;
                }
                var p = covered ? null : pileOf(i, current);
                card.style.transform = covered ? mix(pileOf(i, current), pileOf(i, next), t2) : pose3(p[0], 0, p[1], p[2]);
                card.style.zIndex = String(!covered && i === next ? count * 2 : placeOf(i, covered ? next : current, count).z);
            });
            return covered;
        }
        var startX = 0, startY = 0, dx = 0, mode = '', top = null, swapped = false, swapTo = -1, swallowClick = false, trail = [];
        function target() { var n = current + (dx < 0 ? 1 : -1); return n >= 0 && n < count ? n : -1; }
        function begin(x, y) {
            if (open || !cardsEl || busy) { top = null; return; }
            startX = x; startY = y; dx = 0; mode = ''; swapped = false; swapTo = -1;
            top = cardsEl.querySelector('.cps-card[data-pos="0"]');
            trail = [{ x: x, t: performance.now() }];
        }
        function move(x, y) {
            if (!top || mode === 'scroll') return false;
            var mx = x - startX, my = y - startY;
            if (!mode) {
                if (Math.abs(mx) < DECIDE_PX && Math.abs(my) < DECIDE_PX) return false;
                if (Math.abs(mx) >= Math.abs(my) * 0.7) mode = 'drag'; else { mode = 'scroll'; return false; }
            }
            dx = mx; var now = performance.now();
            trail.push({ x: x, t: now });
            while (trail.length > 2 && now - trail[0].t > FLICK_WINDOW_MS) trail.shift();
            var next = target();
            swapped = followDrag(next, top, dx); swapTo = swapped ? next : -1;
            return true;
        }
        function end(cancelled) {
            var card = top; top = null;
            if (mode !== 'drag' || !card) return;
            if (cancelled) swapped = false;
            swallowClick = true; setTimeout(function () { swallowClick = false; }, 350);
            Array.prototype.slice.call(cardsEl.querySelectorAll('.cps-dragging')).forEach(function (el) { el.classList.remove('cps-dragging'); });
            if (!swapped && !cancelled && Math.abs(dx) >= FLICK_MIN_PX) {
                var a = trail[0], b = trail[trail.length - 1];
                var speed = b && a && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
                var next = current + (dx < 0 ? 1 : -1);
                if (Math.abs(speed) >= FLICK_SPEED && Math.sign(speed) === Math.sign(dx) && next >= 0 && next < count) { swapped = true; swapTo = next; }
            }
            if (swapped && swapTo >= 0) current = swapTo;
            relayout(null);
        }
        var finger = -1, pointer = -1;
        listen(root, 'touchstart', function (e) {
            if (finger !== -1 || e.touches.length !== 1 || !e.target.closest('.cps-cards')) return;
            var t = e.touches[0]; finger = t.identifier; begin(t.clientX, t.clientY);
        }, { passive: true });
        listen(root, 'touchmove', function (e) {
            var t = Array.prototype.slice.call(e.touches).filter(function (it) { return it.identifier === finger; })[0];
            if (t && move(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
        }, { passive: false });
        listen(root, 'touchend', function (e) {
            if (!Array.prototype.slice.call(e.changedTouches).some(function (it) { return it.identifier === finger; })) return;
            finger = -1; end(false);
        }, { passive: true });
        listen(root, 'touchcancel', function () { finger = -1; end(true); }, { passive: true });
        listen(root, 'pointerdown', function (e) {
            if (e.pointerType !== 'mouse' || e.button !== 0 || pointer !== -1 || !e.target.closest('.cps-cards')) return;
            pointer = e.pointerId; begin(e.clientX, e.clientY);
        });
        listen(root, 'pointermove', function (e) {
            if (e.pointerId !== pointer) return;
            if (move(e.clientX, e.clientY) && mode === 'drag') { try { root.setPointerCapture(pointer); } catch (_) {} }
        });
        listen(root, 'pointerup', function (e) { if (e.pointerId === pointer) { pointer = -1; end(false); } });
        listen(root, 'pointercancel', function (e) { if (e.pointerId === pointer) { pointer = -1; end(true); } });
        listen(root, 'dragstart', function (e) { e.preventDefault(); });
        listen(root, 'click', function (e) {
            if (swallowClick) { e.preventDefault(); e.stopPropagation(); return; }
            var toggle = e.target.closest('.cps-toggle');
            if (toggle) { setOpen(!open); return; }
            var photo = e.target.closest('.cps-photo');
            if (!photo) return;
            if (!open && photo.parentElement.dataset.pos !== '0') return;
            var i = Number(photo.dataset.index);
            if (typeof options.onPhotoClick === 'function') options.onPhotoClick(i, images[i], e);
        }, true);
        render();
        return {
            open: function () { setOpen(true); },
            close: function () { setOpen(false); },
            toggle: function () { setOpen(!open); },
            isOpen: function () { return open; },
            show: function (index) { if (!open) { current = clampIndex(index, count); relayout(null); } },
            destroy: function () { cleanups.forEach(function (fn) { fn(); }); root.textContent = ''; root.classList.remove('cps', 'cps-open'); delete root.dataset.side; }
        };
    }
    global.createPhotoStack = createPhotoStack;
})(window);
