// 角色点外卖消息卡片：A / C 两套样式按消息稳定随机，纯 HTML/CSS/SVG 实现
// 供 PHONE（chat_render）、WECHAT（c_mode）、A 模式（a_mode）共用
(function () {
    'use strict';

    var ORDER_RE = /\[(.*?)为(.*?)下单了[：:](.*?)\|(.*?)\|(.*?)\]/;
    var SPRITE_ID = 'swm-shop-sprite';

    var SPRITE_HTML = '' +
        '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<symbol id="swm-i-bag" viewBox="0 0 24 24">' +
            '<path d="M5.6 8.2h12.8l1.25 11.4a1.7 1.7 0 0 1-1.7 1.9H6.05a1.7 1.7 0 0 1-1.7-1.9L5.6 8.2Z" fill="currentColor"/>' +
            '<path d="M8.4 8.2V6.4a3.6 3.6 0 0 1 7.2 0v1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
            '<circle cx="9.4" cy="14" r="1" fill="#FFD100"/><circle cx="14.6" cy="14" r="1" fill="#FFD100"/>' +
        '</symbol>' +
        '<symbol id="swm-i-bag-plain" viewBox="0 0 24 24">' +
            '<path d="M5.6 8.2h12.8l1.25 11.4a1.7 1.7 0 0 1-1.7 1.9H6.05a1.7 1.7 0 0 1-1.7-1.9L5.6 8.2Z" fill="currentColor"/>' +
            '<path d="M8.4 8.2V6.4a3.6 3.6 0 0 1 7.2 0v1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
        '</symbol>' +
        '<symbol id="swm-i-scooter" viewBox="0 0 32 32">' +
            '<circle cx="8" cy="24" r="4" fill="none" stroke="currentColor" stroke-width="2.7"/>' +
            '<circle cx="24.5" cy="24" r="4" fill="none" stroke="currentColor" stroke-width="2.7"/>' +
            '<path d="M8.5 23.5h8.2l4.5-8.5h2.2" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>' +
            '<path d="M24 22.5 27 9.5" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>' +
            '<path d="M23.6 9.6h6" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>' +
            '<rect x="3" y="9.4" width="9.6" height="8.2" rx="2" fill="currentColor"/>' +
            '<path d="M7.8 17.6v2.8" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
        '</symbol>' +
        '<symbol id="swm-i-store" viewBox="0 0 24 24">' +
            '<path d="M4 10.5h16v8.8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.3v-8.8Z" fill="currentColor" opacity=".28"/>' +
            '<path d="M4.2 10.2 5.6 4h12.8l1.4 6.2H4.2Z" fill="currentColor"/>' +
            '<path d="M4.2 10.2c0 1.4 1.1 2.3 2.5 2.3s2.5-.9 2.5-2.3c0 1.4 1.1 2.3 2.5 2.3s2.5-.9 2.5-2.3c0 1.4 1.1 2.3 2.5 2.3s2.5-.9 2.5-2.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>' +
            '<rect x="10.2" y="14.2" width="4.2" height="6.6" rx="1" fill="currentColor"/>' +
        '</symbol>' +
        '<symbol id="swm-i-pin" viewBox="0 0 24 24">' +
            '<path d="M12 21.5s7-6.1 7-11.5a7 7 0 1 0-14 0c0 5.4 7 11.5 7 11.5Z" fill="currentColor"/>' +
            '<circle cx="12" cy="10" r="2.7" fill="#fff"/>' +
        '</symbol>' +
        '<symbol id="swm-i-key" viewBox="0 0 24 24">' +
            '<circle cx="7.5" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/>' +
            '<path d="M11.5 12H21M17.5 12v3.5M21 12v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
        '</symbol>' +
        '<symbol id="swm-i-cup" viewBox="0 0 32 32">' +
            '<path d="M8 9.5h16l-1.9 17.2a2.8 2.8 0 0 1-2.8 2.5h-6.6a2.8 2.8 0 0 1-2.8-2.5L8 9.5Z" fill="#F6C177" stroke="#3A2618" stroke-width="1.6" stroke-linejoin="round"/>' +
            '<rect x="6.6" y="7" width="18.8" height="3.5" rx="1.75" fill="#3A2618"/>' +
            '<path d="M17.6 7 20.4 1.6" stroke="#3A2618" stroke-width="2" stroke-linecap="round"/>' +
            '<circle cx="13" cy="24.2" r="1.5" fill="#3A2618"/><circle cx="17.1" cy="25.7" r="1.5" fill="#3A2618"/><circle cx="20.4" cy="23.3" r="1.5" fill="#3A2618"/>' +
        '</symbol>' +
        '<symbol id="swm-i-burger" viewBox="0 0 32 32">' +
            '<path d="M5 14c0-5.8 4.9-9.2 11-9.2S27 8.2 27 14H5Z" fill="#E9A756" stroke="#3A2618" stroke-width="1.6" stroke-linejoin="round"/>' +
            '<circle cx="12" cy="9.6" r=".9" fill="#FFF2D6"/><circle cx="17" cy="8.2" r=".9" fill="#FFF2D6"/><circle cx="21" cy="11" r=".9" fill="#FFF2D6"/>' +
            '<rect x="4.5" y="14" width="23" height="3.3" rx="1.65" fill="#6DAA5B" stroke="#3A2618" stroke-width="1.4"/>' +
            '<rect x="5.5" y="17.3" width="21" height="4.3" rx="2.1" fill="#8A4B2A" stroke="#3A2618" stroke-width="1.4"/>' +
            '<path d="M5.5 21.6h21c0 2.8-2.2 4.4-5 4.4H10.5c-2.8 0-5-1.6-5-4.4Z" fill="#E9A756" stroke="#3A2618" stroke-width="1.6" stroke-linejoin="round"/>' +
        '</symbol>' +
        '<symbol id="swm-i-fries" viewBox="0 0 32 32">' +
            '<path d="M10 12.5 11.8 4l3.6 1-1 7.5M15.2 12.5l1.2-9 3.8.4-1 8.6M20.2 13.2l2.2-8.3 3.4 1.2-2.6 7.1" fill="#F7C948" stroke="#3A2618" stroke-width="1.5" stroke-linejoin="round"/>' +
            '<path d="M8.5 13h17l-1.6 13.2a2 2 0 0 1-2 1.8h-9.8a2 2 0 0 1-2-1.8L8.5 13Z" fill="#E4573D" stroke="#3A2618" stroke-width="1.6" stroke-linejoin="round"/>' +
            '<path d="M12.4 17.8c2.6.9 5 .9 7.2 0" stroke="#FFE3BC" stroke-width="2" stroke-linecap="round" fill="none"/>' +
        '</symbol>' +
        '<symbol id="swm-i-bowl" viewBox="0 0 40 40">' +
            '<path d="M6 19.5h28c0 8-5.7 13.3-14 13.3S6 27.5 6 19.5Z" fill="#F2B168" stroke="#3A2618" stroke-width="1.8" stroke-linejoin="round"/>' +
            '<ellipse cx="20" cy="19.5" rx="14" ry="4.2" fill="#FFF3DC" stroke="#3A2618" stroke-width="1.8"/>' +
            '<path d="M11.5 17c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" stroke="#D99A55" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
            '<path d="M16 10c-1.6-2 1.6-3.2 0-5.4M22 10c-1.6-2 1.6-3.2 0-5.4" stroke="#B8A58C" stroke-width="1.7" fill="none" stroke-linecap="round"/>' +
        '</symbol>' +
        '<symbol id="swm-i-dumpling" viewBox="0 0 32 32">' +
            '<path d="M4.5 22c0-7 5-12 11.5-12S27.5 15 27.5 22c0 3-2.4 4.6-5.6 4.6H10.1C6.9 26.6 4.5 25 4.5 22Z" fill="#FFF1D2" stroke="#3A2618" stroke-width="1.7" stroke-linejoin="round"/>' +
            '<path d="M9 16.8c1.2 1.3 2.4 1.3 3.6 0s2.4-1.3 3.6 0 2.4 1.3 3.6 0 2.4-1.3 3.6 0" fill="none" stroke="#3A2618" stroke-width="1.5" stroke-linecap="round"/>' +
        '</symbol>' +
        '<symbol id="swm-i-soy" viewBox="0 0 32 32">' +
            '<path d="M9 10h14l-1.6 16a2.6 2.6 0 0 1-2.6 2.4h-5.6A2.6 2.6 0 0 1 10.6 26L9 10Z" fill="#FFF5E2" stroke="#3A2618" stroke-width="1.7" stroke-linejoin="round"/>' +
            '<rect x="7.8" y="7.5" width="16.4" height="3.8" rx="1.9" fill="#E9C78A" stroke="#3A2618" stroke-width="1.5"/>' +
            '<path d="M14 17.5c1.3 1 2.7 1 4 0" stroke="#D49C57" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
        '</symbol>' +
        '</svg>';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    }

    function ensureSprite() {
        if (!document || !document.body) return;
        if (document.getElementById(SPRITE_ID)) return;
        var host = document.createElement('div');
        host.id = SPRITE_ID;
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
        host.innerHTML = SPRITE_HTML;
        document.body.appendChild(host);
    }

    function hashStr(s) {
        var str = String(s == null ? '' : s);
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function parseItems(itemsStr) {
        return String(itemsStr == null ? '' : itemsStr).split(/[,，]/).map(function (s) {
            var t = String(s || '').trim();
            if (!t) return null;
            var m = t.match(/^(.+?)\s*[xX×*]\s*(\d+)\s*$/);
            if (m) return { name: m[1].trim(), qty: m[2] };
            return { name: t, qty: '1' };
        }).filter(Boolean);
    }

    function parse(input, msg) {
        var raw = (input && typeof input === 'object')
            ? String(input.content == null ? '' : input.content)
            : String(input == null ? '' : input);
        var m = raw.match(ORDER_RE);
        if (!m) return null;
        var deliveryType = String(m[3] || '').trim();
        var totalPrice = String(m[4] || '').trim();
        var itemsStr = String(m[5] || '').trim();
        var pickupMatch = deliveryType.match(/自提口令\s*[:：]\s*(.*)$/);
        var isPickup = !!pickupMatch;
        return {
            raw: raw,
            sender: String(m[1] || '').trim(),
            target: String(m[2] || '').trim(),
            deliveryType: deliveryType,
            totalPrice: totalPrice,
            itemsStr: itemsStr,
            items: parseItems(itemsStr),
            isPickup: isPickup,
            pickupCode: pickupMatch ? String(pickupMatch[1] || '').trim() : '',
            isPickedUp: !!(msg && msg.isPickedUp)
        };
    }

    function styleFor(parsed, opts) {
        opts = opts || {};
        if (opts.style === 'a' || opts.style === 'c') return opts.style;
        var msg = opts.msg || {};
        var key = String(msg.id || '') + '|' + String(msg.timestamp || '') + '|' + String(parsed && parsed.raw || '');
        return (hashStr(key) & 1) ? 'c' : 'a';
    }

    function iconFor(name) {
        var n = String(name || '');
        if (/豆浆/.test(n)) return 'soy';
        if (/奶茶|咖啡|饮|茶|可乐|汽水|果汁|柠檬|奶|水/.test(n)) return 'cup';
        if (/汉堡|堡|三文治|三明治|肉夹馍|卷/.test(n)) return 'burger';
        if (/薯条|薯|鸡米花|小食|炸/.test(n)) return 'fries';
        if (/粥|汤|面|粉|饭|煲|锅|米线|麻辣烫|馄饨/.test(n)) return 'bowl';
        if (/包|饺|烧麦|馒头|小笼/.test(n)) return 'dumpling';
        return 'bag-plain';
    }

    function pad2(n) { return (n < 10 ? '0' : '') + n; }

    function avatarCharOf(name) {
        var s = String(name || '').replace(/\s+/g, '');
        if (!s) return 'TA';
        if (/^[\u3400-\u9fff]+$/.test(s)) return s.charAt(s.length - 1);
        return s.charAt(0).toUpperCase();
    }

    function ctxOf(p, o) {
        o = o || {};
        var chat = o.chat || {};
        var sent = !!o.isSent;
        var sender = p.sender || chat.realName || chat.name || 'TA';
        var target = p.target || chat.myName || '你';
        var delivery = p.deliveryType || '外卖配送';
        var deliveryLabel = p.isPickup ? '门店自提' : delivery;
        var price = String(p.totalPrice == null ? '' : p.totalPrice).replace(/^[¥￥]\s*/, '') || '0.00';
        return {
            sent: sent,
            sender: sender,
            target: target,
            delivery: delivery,
            deliveryLabel: deliveryLabel,
            price: price,
            whoLine: sent ? ('你给 ' + target + ' 点了外卖') : (sender + ' 给你点了外卖'),
            whoLineA: sent ? ('你给 ' + target + ' 点了一份外卖') : (sender + ' 给你点了一份外卖'),
            avatarChar: sent ? '我' : avatarCharOf(sender)
        };
    }

    function buildA(p, o) {
        var c = ctxOf(p, o);
        var hideItems = p.isPickup && !p.isPickedUp && !c.sent;
        var itemsHtml = '';
        if (hideItems) {
            itemsHtml = '<div class="wma-item">' +
                '<span class="wma-fico"><svg><use href="#swm-i-bag-plain"/></svg></span>' +
                '<span class="nm">神秘商品</span><span class="qt">x?</span>' +
                '</div>';
        } else {
            itemsHtml = (p.items || []).map(function (it) {
                var ic = iconFor(it.name);
                return '<div class="wma-item">' +
                    '<span class="wma-fico"><svg><use href="#swm-i-' + ic + '"/></svg></span>' +
                    '<span class="nm">' + esc(it.name) + '</span><span class="qt">x' + esc(it.qty) + '</span>' +
                    '</div>';
            }).join('');
        }

        var badgeHtml;
        if (p.isPickup) {
            badgeHtml = '<span class="wma-star' + (p.isPickedUp ? ' wma-done' : '') + '">' + (p.isPickedUp ? '已提取 ✓' : '待自提') + '</span>';
        } else {
            badgeHtml = '<span class="wma-star">★ 4.8</span>';
        }

        var pickupHtml = '';
        if (p.isPickup && !p.isPickedUp) {
            pickupHtml = '<div class="wma-pickup">' +
                '<svg><use href="#swm-i-key"/></svg><span>自提口令</span>' +
                '<b>' + esc(p.pickupCode || '到店取餐') + '</b>' +
                '</div>';
        }

        var etaMain, etaSub;
        if (p.isPickup) {
            etaMain = p.isPickedUp ? '已到店提取' : '凭口令到店自提';
            etaSub = '门店自提 · ' + (p.isPickedUp ? '已完成' : '待取餐');
        } else {
            etaMain = c.delivery === '即时送达' ? '即时送达'
                : (/送达/.test(c.delivery) ? c.delivery : '预计 25 分钟送达');
            etaSub = (c.delivery && c.delivery !== '即时送达' && !/送达/.test(c.delivery) ? c.delivery : '外卖配送') + ' · 骑手已接单';
        }

        return '<div class="shop-wm wma" data-oc-style="a">' +
            '<div class="wma-head">' +
                '<div class="wma-bag"><svg><use href="#swm-i-bag"/></svg></div>' +
                '<div class="wma-htext">' +
                    '<div class="wma-h1">外卖已下单<em>已支付</em></div>' +
                    '<div class="wma-sub">' + esc(c.whoLineA) + '</div>' +
                '</div>' +
            '</div>' +
            '<div class="wma-store">' +
                '<svg><use href="#swm-i-store"/></svg><b>附近美食外卖</b><span>· ' + esc(c.deliveryLabel) + '</span>' + badgeHtml +
            '</div>' +
            '<div class="wma-items">' + itemsHtml + '</div>' +
            pickupHtml +
            '<div class="wma-foot">' +
                '<div class="wma-eta">' +
                    '<span class="wma-eta-ic"><svg><use href="#swm-i-scooter"/></svg></span>' +
                    '<div><b>' + esc(etaMain) + '</b><small>' + esc(etaSub) + '</small></div>' +
                '</div>' +
                '<div class="wma-total"><small>实付</small><b><i>¥</i>' + esc(c.price) + '</b></div>' +
            '</div>' +
        '</div>';
    }

    function buildC(p, o) {
        var c = ctxOf(p, o);
        var hideItems = p.isPickup && !p.isPickedUp && !c.sent;
        var chipsHtml = '';
        if (hideItems) {
            chipsHtml += '<span class="wmc-chip">神秘商品<i>x?</i></span>';
        } else {
            chipsHtml += (p.items || []).map(function (it) {
                return '<span class="wmc-chip">' + esc(it.name) + '<i>x' + esc(it.qty) + '</i></span>';
            }).join('');
        }
        if (p.isPickup && !p.isPickedUp) {
            chipsHtml += '<span class="wmc-chip wmc-code"><svg><use href="#swm-i-key"/></svg>自提口令 <b>' + esc(p.pickupCode || '到店取餐') + '</b></span>';
        }

        var statusText = p.isPickup ? (p.isPickedUp ? '已完成' : '等待自提') : '外卖配送中';
        var etaText;
        if (p.isPickup) {
            etaText = p.isPickedUp ? '已提取' : '到店自提';
        } else {
            var ts = Number(o && o.msg && o.msg.timestamp);
            if (ts > 0) {
                var d = new Date(ts + 25 * 60 * 1000);
                etaText = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' 前送达';
            } else {
                etaText = '预计 25 分钟送达';
            }
        }

        var subLine;
        if (p.isPickup) {
            subLine = c.sent ? '已支付 · 门店自提' : '已为你付款 · 门店自提';
        } else {
            subLine = c.sent ? '已支付 · 预计 18 分钟送达' : '已为你付款 · 预计 18 分钟送达';
        }

        var pillText = p.isPickup ? (p.isPickedUp ? '已提取' : '待自提') : '已支付';
        var homeLabel = p.isPickup ? '自提点' : (c.sent ? 'TA 的位置' : '你的位置');

        var footTitle, footSub;
        if (p.isPickup) {
            footTitle = p.isPickedUp ? '已到店提取' : '凭口令到门店自提';
            footSub = '门店自提 · 配送费 ¥0';
        } else {
            footTitle = c.sent ? '骑手正在配送' : '骑手距你 1.2km';
            footSub = (c.delivery && c.delivery !== '即时送达' && !/送达/.test(c.delivery) ? c.delivery : '外卖配送') + ' · 配送费 ¥0';
        }

        return '<div class="shop-wm wmc" data-oc-style="c">' +
            '<div class="wmc-map">' +
                '<svg class="wmc-roads" viewBox="0 0 256 136" preserveAspectRatio="none" aria-hidden="true">' +
                    '<path d="M-12 100 C40 86 62 110 110 88 S190 44 268 62" fill="none" stroke="#fff" stroke-width="13"/>' +
                    '<path d="M-12 100 C40 86 62 110 110 88 S190 44 268 62" fill="none" stroke="#DCEFE4" stroke-width="1.5" stroke-dasharray="1 7" stroke-linecap="round"/>' +
                    '<path d="M46 24 C70 52 92 64 128 72 C160 78 184 72 214 68" fill="none" stroke="#F2A61C" stroke-width="2.8" stroke-dasharray="5 5" stroke-linecap="round"/>' +
                    '<path d="M44 78 C72 96 94 96 118 86" fill="none" stroke="#0E9F6E" stroke-width="2.8" stroke-linecap="round"/>' +
                    '<circle cx="44" cy="78" r="4" fill="#0E9F6E"/><circle cx="214" cy="68" r="4" fill="#0E9F6E"/><circle cx="214" cy="68" r="8" fill="#0E9F6E" opacity=".18"/>' +
                '</svg>' +
                '<div class="wmc-maphead">' +
                    '<span class="wmc-status"><i></i>' + esc(statusText) + '</span>' +
                    '<span class="wmc-eta">' + esc(etaText) + '</span>' +
                '</div>' +
                '<div class="wmc-pin store"><span class="dot"><svg><use href="#swm-i-store"/></svg></span><span>附近美食外卖</span></div>' +
                '<div class="wmc-pin home"><span class="dot"><svg><use href="#swm-i-pin"/></svg></span><span>' + esc(homeLabel) + '</span></div>' +
                '<div class="wmc-scooter"><svg><use href="#swm-i-scooter"/></svg></div>' +
            '</div>' +
            '<div class="wmc-sheet">' +
                '<div class="wmc-sender">' +
                    '<span class="wmc-av">' + esc(c.avatarChar) + '</span>' +
                    '<div class="wmc-sender-txt"><b>' + esc(c.whoLine) + '</b><small>' + esc(subLine) + '</small></div>' +
                    '<span class="wmc-paid">' + esc(pillText) + '</span>' +
                '</div>' +
                '<div class="wmc-chips">' + chipsHtml + '</div>' +
                '<div class="wmc-foot">' +
                    '<div class="wmc-rider"><b>' + esc(footTitle) + '</b>' + esc(footSub) + '</div>' +
                    '<div class="wmc-price"><small>合计</small><b><i>¥</i>' + esc(c.price) + '</b></div>' +
                '</div>' +
            '</div>' +
        '</div>';
    }

    function buildHTML(parsed, opts) {
        ensureSprite();
        opts = opts || {};
        var style = styleFor(parsed, opts);
        return style === 'c' ? buildC(parsed, opts) : buildA(parsed, opts);
    }

    function buildElement(parsed, opts) {
        ensureSprite();
        var wrap = document.createElement('div');
        wrap.innerHTML = buildHTML(parsed, opts);
        return wrap.firstElementChild;
    }

    window.ShopOrderCard = {
        parse: parse,
        parseItems: parseItems,
        styleFor: styleFor,
        buildHTML: buildHTML,
        buildElement: buildElement,
        iconFor: iconFor,
        hashStr: hashStr,
        ensureSprite: ensureSprite
    };
})();