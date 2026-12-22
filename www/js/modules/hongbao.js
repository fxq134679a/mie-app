// --- 红包样式 / 私聊红包（发红包页 · 红包卡片 · 拆红包详情） ---
// 6 套竖版红包样式；角色设置「专属 → 红包样式」里分别配置 对方 / 好友 / 用户 三种红包样式。
// 私聊里：用户发红包 → 全屏红包页（金额 → 回车 → 密码 → 扣款 → 发出竖版红包卡片）；
// 角色只有在领取（隐藏指令）后才看到金额并显示在卡片上；角色也可以主动发 [hb:金额:留言]。
(function () {
    const STYLES = {
        classic: { id: 'classic', name: '经典红金' },
        dragon:  { id: 'dragon',  name: '鎏金龙纹' },
        guochao: { id: 'guochao', name: '国潮祥云' },
        night:   { id: 'night',   name: '暗夜黑金' },
        cute:    { id: 'cute',    name: '软萌奶油' }
    };
    const STYLE_LIST = [STYLES.classic, STYLES.dragon, STYLES.guochao, STYLES.night, STYLES.cute];
    const DEFAULT_REMARK = '恭喜发财，大吉大利';

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }
    function normStyle(id) { return STYLES[id] ? id : 'classic'; }

    /** 读取样式：按角色设置 → 全局兜底 → 经典红金（user=用户发出的；其余=好友/对方角色发来的） */
    function resolveStyle(chat, kind) {
        let id = '';
        if (chat) {
            if (kind === 'user') id = chat.hbStyleUser || '';
            else id = chat.hbStyleFriend || '';
        }
        if (!STYLES[id]) {
            if (kind === 'user' && db && STYLES[db.hbStyleUserGlobal]) id = db.hbStyleUserGlobal;
            else if (db && STYLES[db.hbStyleFriendGlobal]) id = db.hbStyleFriendGlobal;
        }
        return normStyle(id);
    }

    /* ============ 装饰 SVG ============ */
    let _uid = 0;
    function decorHTML(styleId) {
        const uid = 'hb' + (++_uid);
        if (styleId === 'dragon') {
            return `
            <svg class="hb-bg-art" viewBox="0 0 172 214" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                    <pattern id="${uid}sc" width="22" height="17" patternUnits="userSpaceOnUse">
                        <path d="M0 17 Q11 0 22 17" fill="none" stroke="#e6bb69" stroke-opacity=".2" stroke-width=".9"/>
                        <path d="M-11 8.5 Q0 -8.5 11 8.5" fill="none" stroke="#e6bb69" stroke-opacity=".15" stroke-width=".9"/>
                        <path d="M11 8.5 Q22 -8.5 33 8.5" fill="none" stroke="#e6bb69" stroke-opacity=".15" stroke-width=".9"/>
                    </pattern>
                </defs>
                <rect width="172" height="214" fill="url(#${uid}sc)"/>
                <rect x="5" y="5" width="162" height="204" rx="10" fill="none" stroke="#e6bd6a" stroke-opacity=".55" stroke-width="1"/>
                <rect x="8.5" y="8.5" width="155" height="197" rx="8" fill="none" stroke="#e6bd6a" stroke-opacity=".22" stroke-width=".7"/>
            </svg>`;
        }
        if (styleId === 'night') {
            return `
            <svg class="hb-bg-art" viewBox="0 0 172 214" preserveAspectRatio="none" aria-hidden="true">
                <rect x="5.5" y="5.5" width="161" height="203" rx="10" fill="none" stroke="#e8c77d" stroke-opacity=".5" stroke-width=".9"/>
                <rect x="9" y="9" width="154" height="196" rx="8" fill="none" stroke="#e8c77d" stroke-opacity=".16" stroke-width=".6"/>
            </svg>`;
        }
        return '';
    }
    function flapArtHTML(styleId) {
        const uid = 'hb' + (++_uid);
        if (styleId === 'classic') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <g fill="none" stroke="#ffe1a0" stroke-opacity=".42">
                    <circle cx="86" cy="108" r="72" stroke-width="1"/>
                    <circle cx="86" cy="108" r="54" stroke-width=".8"/>
                    <circle cx="86" cy="108" r="38" stroke-width=".7" stroke-opacity=".28"/>
                </g>
                <g fill="#ffe2a0" fill-opacity=".62">
                    <circle cx="16" cy="16" r="1.6"/><circle cx="156" cy="18" r="1.4"/>
                    <circle cx="34" cy="34" r="1" fill-opacity=".5"/><circle cx="140" cy="36" r="1.1" fill-opacity=".5"/>
                </g>
            </svg>`;
        }
        if (styleId === 'dragon') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <g fill="none" stroke="#e6bd6a" stroke-opacity=".34">
                    <circle cx="86" cy="108" r="68"/>
                    <circle cx="86" cy="108" r="50" stroke-opacity=".2"/>
                </g>
                <g fill="none" stroke="#e6bd6a" stroke-opacity=".72" stroke-width="1">
                    <path d="M7 28 V7 H28"/><path d="M12 22 V12 H22" stroke-opacity=".4"/>
                    <path d="M165 28 V7 H144"/><path d="M160 22 V12 H150" stroke-opacity=".4"/>
                </g>
            </svg>`;
        }
        if (styleId === 'guochao') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <circle cx="86" cy="38" r="28" fill="rgba(255,241,205,.2)" stroke="rgba(250,233,190,.75)" stroke-width="1.1"/>
                <circle cx="86" cy="38" r="23.5" fill="none" stroke="rgba(250,233,190,.28)" stroke-width=".7"/>
                <g transform="translate(86 39)" stroke-linecap="round" stroke-linejoin="round">
                    <!-- 如意祥云：三瓣云头 + 内卷云纹 -->
                    <path d="M-17 9 H17 C22 9 22 2.2 17.4 1.4 C18.5 -4 13.5 -7.6 9 -4.4 C8.2 -11.2 2.8 -13.4 0 -11.8 C-2.8 -13.4 -8.2 -11.2 -9 -4.4 C-13.5 -7.6 -18.5 -4 -17.4 1.4 C-22 2.2 -22 9 -17 9 Z" fill="rgba(252,236,196,.3)" stroke="#fbe9c4" stroke-width="1.7"/>
                    <g fill="none" stroke="#fbe9c4" stroke-width="1.35">
                        <path d="M-14.6 3.4 c-0.6 -4.6 5.4 -5.8 6.2 -1.9 c0.5 2.4 -2.4 3.2 -3.3 1.4 c-0.6 -1.2 0.8 -2.1 1.8 -1.3"/>
                        <path d="M14.6 3.4 c0.6 -4.6 -5.4 -5.8 -6.2 -1.9 c-0.5 2.4 2.4 3.2 3.3 1.4 c0.6 -1.2 -0.8 -2.1 -1.8 -1.3"/>
                        <path d="M-4.4 -4.2 c-0.2 -3.6 4.4 -4.6 4.8 -1.6 c0.3 2 -2 2.6 -2.7 1.2"/>
                    </g>
                    <g fill="#fbe9c4" fill-opacity=".85">
                        <circle cx="-19.5" cy="5.4" r=".8"/><circle cx="19.5" cy="5.4" r=".8"/>
                    </g>
                </g>
                <g fill="none" stroke="#f9e8bd" stroke-opacity=".85" stroke-width="1.5" stroke-linecap="round">
                    <path d="M13 34 h30 c5 0 5 -7 0 -7 c1 -6 -8 -8 -10 -3 c-3 -5 -11 -4 -12 0 c-5 -2 -10 2 -9 6 c-5 0 -6 4 -3 4z" fill="rgba(249,232,189,.1)"/>
                    <path d="M128 62 h24 c4 0 4 -6 0 -6 c1 -5 -7 -6 -8 -2 c-3 -4 -9 -3 -10 0 c-4 -2 -8 2 -7 5 c-4 0 -5 3 -3 3z" fill="rgba(249,232,189,.08)"/>
                </g>
                <g fill="#f8e5b8" fill-opacity=".55">
                    <circle cx="20" cy="16" r="1.4"/><circle cx="152" cy="16" r="1.4"/>
                    <circle cx="32" cy="25" r=".9" fill-opacity=".4"/><circle cx="140" cy="25" r=".9" fill-opacity=".4"/>
                </g>
            </svg>`;
        }
        if (styleId === 'night') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <g>
                    <path d="M136 18 a13 13 0 1 0 7 21 a10.5 10.5 0 0 1 -7 -21z" fill="#e8c77d" fill-opacity=".9"/>
                    <circle cx="22" cy="20" r="1.7" fill="#f3d794"/>
                    <circle cx="42" cy="38" r="1.1" fill="#f3d794" opacity=".6"/>
                    <circle cx="30" cy="62" r="1.1" fill="#f3d794" opacity=".5"/>
                    <circle cx="152" cy="56" r="1" fill="#f3d794" opacity=".5"/>
                    <circle cx="62" cy="15" r=".9" fill="#f3d794" opacity=".55"/>
                </g>
                <g fill="none" stroke="#e8c77d" stroke-opacity=".26">
                    <circle cx="86" cy="108" r="68"/>
                    <circle cx="86" cy="108" r="50" stroke-opacity=".15"/>
                </g>
            </svg>`;
        }
        if (styleId === 'cute') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <g fill="#fff3f6" opacity=".92" transform="translate(20 42) rotate(-14) scale(.72)">
                    <path d="M8 14.2C4 11 1.2 8.8 1.2 5.8 1.2 3.7 2.8 2.2 4.8 2.2c1.3 0 2.5.7 3.2 1.8.7-1.1 1.9-1.8 3.2-1.8 2 0 3.6 1.5 3.6 3.6 0 3-2.8 5.2-6.8 8.4z"/>
                </g>
                <g fill="none" stroke="#fff" stroke-opacity=".5">
                    <circle cx="86" cy="108" r="68"/>
                    <circle cx="86" cy="108" r="50" stroke-opacity=".3" stroke-dasharray="1.5 5" stroke-linecap="round"/>
                </g>
                <g fill="#fff7f9" opacity=".85">
                    <circle cx="30" cy="64" r="1.6"/><circle cx="144" cy="26" r="1.4"/>
                </g>
                <g fill="#fff3f6" opacity=".8">
                    <path d="M140 66c-3-2.4-5-4.2-5-6.6 0-1.6 1.2-2.8 2.8-2.8 1 0 1.9.5 2.2 1.3.4-.8 1.2-1.3 2.2-1.3 1.6 0 2.8 1.2 2.8 2.8 0 2.4-2 4.2-5 6.6z" opacity=".7"/>
                </g>
            </svg>`;
        }
        if (styleId === 'mint') {
            return `<svg viewBox="0 0 172 108" preserveAspectRatio="none" aria-hidden="true">
                <circle cx="86" cy="38" r="28" fill="none" stroke="rgba(245,253,248,.5)" stroke-width="1"/>
                <circle cx="86" cy="38" r="20" fill="none" stroke="rgba(245,253,248,.3)" stroke-width=".8"/>
                <g fill="none" stroke="#f2fdf7" stroke-opacity=".7" stroke-width="1.3" stroke-linecap="round">
                    <path d="M19 44 C19 32 29 24 44 24 c0 14 -8 24 -21 24" fill="none"/>
                    <path d="M23 39 C28 33 33 29 39 26"/>
                    <path d="M148 70 C148 61 141 55 130 55 c0 10 6 17 16 17" transform="scale(-1,1) translate(-296,0)" opacity=".7"/>
                </g>
                <g fill="none" stroke="#f4fdf8" stroke-opacity=".4" stroke-width="1.1" stroke-linecap="round">
                    <path d="M20 18 q6 -6 12 0 t12 0"/>
                    <path d="M132 20 q6 -6 12 0 t12 0" stroke-opacity=".28"/>
                </g>
            </svg>`;
        }
        return '';
    }
    function bodyArtHTML(styleId) {
        if (styleId === 'classic') {
            return `<svg class="hb-body-art" viewBox="0 0 172 110" preserveAspectRatio="none" aria-hidden="true">
                <g fill="none" stroke="#ffd88f" stroke-opacity=".2">
                    <path d="M-8 110 A100 100 0 0 1 180 110"/>
                    <path d="M16 110 A68 68 0 0 1 156 110"/>
                    <path d="M40 110 A44 44 0 0 1 132 110"/>
                </g>
            </svg>`;
        }
        if (styleId === 'guochao') {
            return `<svg class="hb-body-art" viewBox="0 0 172 46" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 24 Q21 10 42 24 T86 24 T128 24 T172 22 V46 H0Z" fill="#0d7068" fill-opacity=".92"/>
                <path d="M0 34 Q24 22 47 34 T92 33 T138 35 T172 28 V46 H0Z" fill="#0a5d57" fill-opacity=".96"/>
                <path d="M0 24 Q21 10 42 24 T86 24 T128 24 T172 22" fill="none" stroke="#f9e8bd" stroke-opacity=".65" stroke-width="1.1"/>
            </svg>`;
        }
        if (styleId === 'dragon') {
            return `<svg class="hb-body-art" viewBox="0 0 172 54" preserveAspectRatio="none" aria-hidden="true">
                <g fill="none" stroke="#e6bd6a" stroke-opacity=".18">
                    <path d="M-6 54 C22 38 46 44 70 34 C94 24 116 38 142 30 C156 26 166 30 178 26"/>
                    <path d="M-6 54 C20 44 44 46 72 42 C100 38 124 46 152 40 C164 38 170 40 178 38" stroke-opacity=".12"/>
                </g>
            </svg>`;
        }
        if (styleId === 'mint') {
            return `<svg class="hb-body-art" viewBox="0 0 172 44" preserveAspectRatio="none" aria-hidden="true">
                <g fill="none" stroke="#f4fdf8" stroke-linecap="round">
                    <path d="M-4 16 Q15 6 34 16 T72 16 T110 16 T148 16 T186 16" stroke-opacity=".42" stroke-width="1.2"/>
                    <path d="M-4 28 Q16 18 36 28 T76 28 T116 28 T156 28 T190 28" stroke-opacity=".28" stroke-width="1"/>
                    <path d="M-4 38 Q15 29 34 38 T72 38 T110 38 T148 38 T186 38" stroke-opacity=".16" stroke-width=".9"/>
                    <path d="M86 22 q-8 -9 0 -17 q8 8 0 17z" fill="rgba(244,253,248,.14)" stroke-opacity=".5" stroke-width="1"/>
                </g>
            </svg>`;
        }
        if (styleId === 'cute') {
            return `<svg class="hb-body-art" viewBox="0 0 172 30" preserveAspectRatio="none" aria-hidden="true">
                <path d="M40 24 h60 c4 0 4 -7 0 -7 c1 -5 -7 -7 -9 -2 c-3 -4 -9 -3 -11 0 c-5 -2 -8 2 -7 5 c-4 0 -5 4 -2 4z" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-opacity=".7" stroke-width="1.2" stroke-linecap="round"/>
            </svg>`;
        }
        return '';
    }

    /** 生成竖版红包 DOM（卡片 / 发送页预览 / 详情大图共用） */
    function buildPktEl(styleId, opts) {
        opts = opts || {};
        const sid = normStyle(styleId);
        const el = document.createElement('div');
        el.className = `hb-pkt hb-s-${sid}` + (opts.open ? ' hb-open' : '') + (opts.extraClass ? ' ' + opts.extraClass : '');
        const remark = esc(opts.remark || DEFAULT_REMARK);
        const from = esc(opts.from || '微信红包');
        const amt = opts.open && opts.amount != null ? `<div class="hb-amt"><span class="y">¥</span>${Number(opts.amount).toFixed(2)}</div>` : '';
        let calliHTML = '';
        if (sid === 'classic' || sid === 'dragon') {
            // 毛笔楷书 + 金描边 + 飞白墨迹（对联金字的感觉）
            const ch = sid === 'classic' ? '福' : '龍';
            const fid = 'hbInk' + (++_uid);
            const dy = sid === 'classic' ? 96 : 98;
            const fs = sid === 'classic' ? 86 : 88;
            calliHTML = `<svg class="hb-deco-svg" viewBox="0 0 130 120" aria-hidden="true">
                <defs>
                    <filter id="${fid}" x="-20%" y="-20%" width="140%" height="140%">
                        <feTurbulence type="fractalNoise" baseFrequency="0.038" numOctaves="2" seed="6" result="n"/>
                        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
                    </filter>
                </defs>
                <text x="65" y="${dy}" text-anchor="middle" class="hb-deco-text" font-size="${fs}" filter="url(#${fid})">${ch}</text>
            </svg>`;
        }
        el.innerHTML = `
            ${decorHTML(sid)}
            <div class="hb-flap">
                ${sid === 'cute' ? `<div class="hb-bow"><svg viewBox="0 0 70 40" aria-hidden="true">
                    <g fill="#fff7f4" stroke="rgba(255,150,175,.55)" stroke-width="1.3" stroke-linejoin="round">
                        <path d="M33 18 C22 4 3 4 3 17 C3 30 22 30 33 21 Z"/>
                        <path d="M37 18 C48 4 67 4 67 17 C67 30 48 30 37 21 Z"/>
                        <path d="M32 22 L23 37 L33 33 Z"/><path d="M38 22 L47 37 L37 33 Z"/>
                        <path d="M14 11 C10 14 10 20 14 23" fill="none" stroke-opacity=".45"/>
                        <path d="M56 11 C60 14 60 20 56 23" fill="none" stroke-opacity=".45"/>
                    </g>
                    <ellipse cx="35" cy="19.5" rx="6.4" ry="7" fill="#fff" stroke="rgba(255,150,175,.6)" stroke-width="1.3"/>
                </svg></div>` : ''}
                ${calliHTML}
                <div class="hb-flap-art">${flapArtHTML(sid)}</div>
            </div>
            <div class="hb-body">
                ${bodyArtHTML(sid)}
                <div class="hb-cover">
                    <div class="hb-from">${from}</div>
                    <div class="hb-wish">${remark}</div>
                </div>
                <div class="hb-openview">
                    <div class="hb-from">${from}</div>
                    ${amt}
                    <div class="hb-wish">${remark}</div>
                </div>
            </div>
            <div class="hb-seal"><span>開</span></div>
            <div class="hb-foot">${esc(opts.foot || '微信红包')}</div>`;
        return el;
    }

    /* ============ 私聊红包卡片 ============ */
    function claimReceived(message, chat) {
        if (message.isRevealed && message.distributions && message.distributions.user_me > 0) return message.distributions.user_me;
        let amt = 0;
        if (Array.isArray(message.pool) && message.pool.length) {
            const idx = Math.floor(Math.random() * message.pool.length);
            amt = message.pool.splice(idx, 1)[0];
        } else if (message.totalAmount) {
            amt = Number(message.totalAmount) || 0;
        }
        if (!message.distributions) message.distributions = {};
        message.distributions['user_me'] = amt;
        message.isRevealed = true;
        if (amt > 0 && window.Wallet) {
            Wallet.income(amt, {
                type: 'redpacket_in',
                title: `收到${chat.realName || chat.name || 'TA'}的红包`,
                subtitle: message.remark || '微信红包'
            });
        }
        return amt;
    }

    function buildPrivateCard(message, chat, opts) {
        opts = opts || {};
        const isSent = !!opts.isSent;
        const styleId = resolveStyle(chat, isSent ? 'user' : 'other');
        const claimed = isSent
            ? !!(message.hbClaimed || (message.distributions && Object.keys(message.distributions).length))
            : !!(message.isRevealed && message.distributions && message.distributions.user_me > 0);
        const amount = claimed ? (isSent ? message.totalAmount : (message.distributions.user_me ?? message.totalAmount)) : null;
        const remark = (opts.remark || message.remark || '').trim() || DEFAULT_REMARK;
        const fromName = chat.remarkName || chat.name || 'TA';
        const el = buildPktEl(styleId, {
            from: isSent ? '来自 我 的红包' : `来自 ${fromName} 的红包`,
            remark,
            amount,
            open: claimed,
            foot: isSent ? (claimed ? '已领取' : '待对方领取') : (claimed ? '已领取' : '微信红包'),
            extraClass: 'hb-card ' + (isSent ? 'hb-card-sent' : 'hb-card-recv')
        });
        el.dataset.hbMsgId = message.id || '';
        el.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            if (isSent) {
                openDetail(message, chat, { isSent: true });
                return;
            }
            if (!message.isRevealed) {
                claimReceived(message, chat);
                if (typeof saveData === 'function') { try { await saveData(); } catch (e) {} }
                const fresh = buildPrivateCard(message, chat, { isSent: false, remark });
                if (el.parentNode) el.replaceWith(fresh);
            }
            openDetail(message, chat, { isSent: false });
        });
        return el;
    }

    /** 群聊红包卡片（沿用群红包领取逻辑，仅套上好友 / 用户样式） */
    function buildGroupCard(message, chat, opts) {
        opts = opts || {};
        const isSent = !!opts.isSent;
        let styleId;
        if (isSent) {
            styleId = (db && STYLES[db.hbStyleUserGlobal]) ? db.hbStyleUserGlobal : 'classic';
            const first = db && db.characters && db.characters[0];
            if (first && STYLES[first.hbStyleUser]) styleId = first.hbStyleUser;
        } else {
            styleId = (db && STYLES[db.hbStyleFriendGlobal]) ? db.hbStyleFriendGlobal : 'classic';
            const first = db && db.characters && db.characters[0];
            if (first && STYLES[first.hbStyleFriend]) styleId = first.hbStyleFriend;
        }
        const remark = (opts.remark || '').trim() || DEFAULT_REMARK;
        const el = buildPktEl(styleId, {
            from: isSent ? '来自 我 的红包' : `来自 ${opts.senderName || '好友'} 的红包`,
            remark,
            open: false,
            foot: '拼手气红包',
            extraClass: 'hb-card hb-card-group ' + (isSent ? 'hb-card-sent' : 'hb-card-recv')
        });
        return el;
    }

    /* ============ 拆红包 / 红包详情 全屏页 ============ */
    function closeDetail() {
        const old = document.getElementById('hb-detail-overlay');
        if (old) old.remove();
    }
    function openDetail(message, chat, opts) {
        opts = opts || {};
        const isSent = !!opts.isSent;
        const styleId = resolveStyle(chat, isSent ? 'user' : 'other');
        const claimed = isSent
            ? !!(message.hbClaimed || (message.distributions && Object.keys(message.distributions).length))
            : !!(message.distributions && message.distributions.user_me > 0);
        const amount = claimed ? (isSent ? message.totalAmount : message.distributions.user_me) : null;
        const remark = message.remark || DEFAULT_REMARK;
        closeDetail();
        const overlay = document.createElement('div');
        overlay.id = 'hb-detail-overlay';
        overlay.className = `hb-detail-overlay hb-bg-${styleId}`;
        overlay.innerHTML = `<button type="button" class="hb-detail-close" aria-label="关闭">×</button>`;
        const stage = document.createElement('div');
        stage.className = 'hb-detail-stage';
        const el = buildPktEl(styleId, {
            from: isSent ? '来自 我 的红包' : `来自 ${chat.remarkName || chat.name || 'TA'} 的红包`,
            remark,
            amount,
            open: claimed,
            foot: claimed ? '已领取' : '微信红包',
            extraClass: 'hb-detail-pkt'
        });
        el.style.cursor = 'default';
        stage.appendChild(el);
        overlay.appendChild(stage);
        const status = document.createElement('div');
        status.className = 'hb-detail-status';
        status.textContent = (!claimed && isSent) ? '等待对方领取' : '';
        if (status.textContent) overlay.appendChild(status);
        overlay.addEventListener('click', (ev) => { if (ev.target === overlay || ev.target.closest('.hb-detail-close')) closeDetail(); });
        document.body.appendChild(overlay);
    }

    /* ============ 发红包全屏页（私聊） ============ */
    function closeSendPage() {
        const old = document.getElementById('hb-send-overlay');
        if (old) old.remove();
    }

    function openSendPage() {
        if (typeof currentChatType !== 'undefined' && currentChatType !== 'private') return;
        const chat = (db.characters || []).find(c => c.id === currentChatId);
        if (!chat) return;
        closeSendPage();
        const styleId = resolveStyle(chat, 'user');
        const overlay = document.createElement('div');
        overlay.id = 'hb-send-overlay';
        overlay.className = `hb-send-overlay hb-bg-${styleId}`;
        overlay.innerHTML = `
            <div class="hb-send-top">
                <button type="button" class="hb-back-btn" id="hb-send-back" aria-label="返回">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <div class="hb-send-title">红包</div>
                <div class="hb-send-top-space"></div>
            </div>
            <div class="hb-send-stage" id="hb-send-stage"></div>
            <form class="hb-send-form" id="hb-send-form" autocomplete="off">
                <div class="hb-send-amount-row">
                    <span class="hb-send-yen">¥</span>
                    <input id="hb-send-amount" class="hb-send-amount" type="text" inputmode="decimal" placeholder="0.00" maxlength="9" aria-label="金额">
                </div>
                <div class="hb-send-remark-row">
                    <input id="hb-send-remark" class="hb-send-remark" type="text" maxlength="20" placeholder="${DEFAULT_REMARK}" aria-label="留言">
                </div>
                <button type="submit" class="hb-send-btn" id="hb-send-submit">塞钱进红包</button>
            </form>`;
        document.body.appendChild(overlay);

        const stage = overlay.querySelector('#hb-send-stage');
        const remarkInput = overlay.querySelector('#hb-send-remark');
        const amountInput = overlay.querySelector('#hb-send-amount');
        const form = overlay.querySelector('#hb-send-form');
        const fromName = chat.myRemarkName || chat.myName || '我';

        function renderPreview() {
            stage.innerHTML = '';
            const pkt = buildPktEl(styleId, {
                from: `来自 ${fromName} 的红包`,
                remark: (remarkInput.value || '').trim() || DEFAULT_REMARK,
                open: false,
                foot: '微信红包',
                extraClass: 'hb-send-pkt'
            });
            pkt.style.cursor = 'default';
            stage.appendChild(pkt);
        }
        renderPreview();

        overlay.querySelector('#hb-send-back').addEventListener('click', closeSendPage);
        remarkInput.addEventListener('input', renderPreview);
        amountInput.addEventListener('input', () => {
            let v = amountInput.value.replace(/[^\d.]/g, '');
            const i = v.indexOf('.');
            if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 2);
            if (v.startsWith('.')) v = '0' + v;
            if (v.length > 9) v = v.slice(0, 9);
            amountInput.value = v;
        });
        // 回车 = 提交
        amountInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }
        });
        remarkInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }
        });
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const value = round2(amountInput.value);
            if (!(value > 0)) { if (typeof showToast === 'function') showToast('请输入有效的金额'); amountInput.focus(); return; }
            const remark = (remarkInput.value || '').trim() || DEFAULT_REMARK;
            const toName = chat.remarkName || chat.name || 'TA';
            const canPayAny = (window.Wallet && typeof Wallet.canAffordAny === 'function') ? Wallet.canAffordAny(value) : (window.Wallet && Wallet.canAfford(value));
            if (window.Wallet && !canPayAny) {
                if (typeof showToast === 'function') showToast(`钱包余额不足，还差 ¥${(value - Wallet.balance()).toFixed(2)}`);
                return;
            }
            const pay = () => sendUserRedPacket(chat, value, remark);
            // 发红包也走带钱包的支付密码弹层：点钱包扇开 → 点哪张卡就用哪张卡的钱（没有 showPayPassword 时退回极简密码层）
            if (typeof showPayPassword === 'function') {
                showPayPassword({ amount: value, title: '红包', subtitle: '', onSuccess: pay });
            } else {
                openHbPaySheet(value, pay);
            }
        });
        setTimeout(() => amountInput.focus(), 120);
    }

    function sendUserRedPacket(chat, value, remark) {
        if (window.Wallet) {
            if (!Wallet.canAfford(value)) {
                if (typeof showToast === 'function') showToast('钱包余额不足');
                return;
            }
            Wallet.spend(value, {
                type: 'redpacket_out',
                title: `给${chat.realName || chat.name || 'TA'}发红包`,
                subtitle: remark || '微信红包'
            });
        }
        const myName = chat.myName || '我';
        const content = `[${myName}发出了一个红包：留言：${remark}]`;
        const message = {
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            role: 'user',
            type: 'red-packet',
            hbPrivate: true,
            hbDirection: 'sent',
            content,
            parts: [{ type: 'text', text: content }],
            totalAmount: value,
            count: 1,
            remark,
            pool: [value],
            distributions: {},
            isRevealed: false,
            keepUnrevealed: true,
            timestamp: Date.now()
        };
        if (!Array.isArray(chat.history)) chat.history = [];
        chat.history.push(message);
        if (typeof addMessageBubble === 'function') addMessageBubble(message, chat.id, 'private');
        closeSendPage();
        if (typeof saveData === 'function') { try { saveData(); } catch (e) {} }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) {} }
        if (typeof showToast === 'function') showToast('红包已发出');
    }

    /* ============ 极简支付密码弹层（只有：请输入支付密码 + 6 格 + 数字键盘） ============ */
    function hbPayPassword() {
        return (window.db && db.walletPassword) ? String(db.walletPassword) : '134679';
    }
    function openHbPaySheet(amount, onSuccess) {
        document.querySelectorAll('.hb-pwd-mask').forEach(n => n.remove());
        const mask = document.createElement('div');
        mask.className = 'hb-pwd-mask';
        mask.innerHTML = `
            <div class="hb-pwd-sheet">
                <div class="hb-pwd-title">请输入支付密码</div>
                <div class="hb-pwd-boxes">${[0, 1, 2, 3, 4, 5].map(i => `<div class="hb-pwd-box" data-i="${i}"></div>`).join('')}</div>
                <div class="hb-pwd-error" id="hb-pwd-error">密码错误，请重试</div>
                <div class="hb-pwd-keys">
                    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button type="button" class="hb-pwd-key" data-k="${k}">${k}</button>`).join('')}
                    <span class="hb-pwd-key hb-pwd-blank"></span>
                    <button type="button" class="hb-pwd-key" data-k="0">0</button>
                    <button type="button" class="hb-pwd-key hb-pwd-del" data-k="del" aria-label="删除">
                        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12a1.5 1.5 0 0 0 1.5-1.5v-11A1.5 1.5 0 0 0 21 5z"/><line x1="17" y1="9.5" x2="12" y2="14.5"/><line x1="12" y1="9.5" x2="17" y2="14.5"/></svg>
                    </button>
                </div>
            </div>`;
        document.body.appendChild(mask);
        requestAnimationFrame(() => requestAnimationFrame(() => mask.classList.add('show')));
        let input = '', tries = 0;
        const sheet = mask.querySelector('.hb-pwd-sheet');
        const boxes = mask.querySelectorAll('.hb-pwd-box');
        const err = mask.querySelector('#hb-pwd-error');
        const render = () => {
            boxes.forEach((b, i) => { b.textContent = input[i] ? '●' : ''; b.classList.toggle('filled', !!input[i]); });
            err.style.display = 'none';
        };
        const close = () => { mask.classList.remove('show'); setTimeout(() => mask.remove(), 260); };
        const shake = () => { sheet.classList.remove('shake'); void sheet.offsetWidth; sheet.classList.add('shake'); };
        const submit = () => {
            if (input.length < 6) return;
            if (input !== hbPayPassword()) {
                err.style.display = 'block'; shake(); input = ''; render();
                if (++tries >= 3) setTimeout(close, 650);
                return;
            }
            close();
            if (typeof onSuccess === 'function') onSuccess();
        };
        mask.querySelectorAll('.hb-pwd-key[data-k]').forEach(k => {
            k.addEventListener('click', () => {
                const key = k.dataset.k;
                if (key === 'del') { input = input.slice(0, -1); render(); return; }
                if (input.length < 6) { input += key; render(); }
                if (input.length === 6) setTimeout(submit, 120);
            });
        });
        mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    }

    /** 角色领取用户红包后的提示词注入（发送前调用，金额绝不出现在提示词里） */
    function buildPendingPrompt(chat) {
        if (!chat || !Array.isArray(chat.history)) return '';
        const pending = [...chat.history].reverse().find(m => m && m.type === 'red-packet' && m.hbDirection === 'sent' && !m.isRevealed && !m.hbClaimed);
        if (!pending) return '';
        const charName = chat.realName || '你';
        const myName = chat.myName || '对方';
        const remark = pending.remark ? `，留言是“${pending.remark}”` : '';
        return `\n\n[system: ${myName}给你发来了一个红包${remark}。红包里的金额你现在看不到，只有你领取之后系统才会告诉你。你可以根据你们的聊天内容、你的人设和当下心情决定要不要领取：\n· 想领：在回复里输出隐藏指令 [${charName}领取了${myName}的红包]，系统会把红包拆开，并把实际金额记进聊天记录；\n· 不想领（吵架、不想收、觉得不合适等）：不要输出这条指令，像平常一样用你自己的话回应，红包会一直留在那里。\n不要编造红包金额，不要在文字里提“隐藏指令”“系统”这类词。]`;
    }

    /** 角色领取红包（chat_render 解析隐藏指令后调用），返回领取金额 */
    function claimByAssistant(message, character) {
        if (!character || !Array.isArray(character.history)) return null;
        const pending = [...character.history].reverse().find(m => m && m.type === 'red-packet' && m.hbDirection === 'sent' && !m.isRevealed && !m.hbClaimed);
        if (!pending) return null;
        const amt = round2(pending.totalAmount || (Array.isArray(pending.pool) && pending.pool[0]) || 0);
        pending.isRevealed = true;
        pending.hbClaimed = true;
        pending.claimedBy = character.realName || 'TA';
        pending.claimedAt = Date.now();
        pending.distributions = { assistant: amt };
        pending.pool = [];
        return amt;
    }

    window.Hongbao = {
        STYLES,
        STYLE_LIST,
        DEFAULT_REMARK,
        resolveStyle,
        buildPktEl,
        buildPrivateCard,
        buildGroupCard,
        openDetail,
        openSendPage,
        closeSendPage,
        claimByAssistant,
        buildPendingPrompt,
        sendUserRedPacket
    };

    /* ============ 样式（幂等注入一次） ============ */
    function injectCss() {
        if (document.getElementById('hongbao-style-css')) return;
        const st = document.createElement('style');
        st.id = 'hongbao-style-css';
        st.textContent = `
/* ================= 红包基础 ================= */
.hb-pkt{position:relative;width:172px;height:214px;border-radius:14px;overflow:hidden;isolation:isolate;cursor:pointer;flex:none;color:#fff;-webkit-tap-highlight-color:transparent;transition:transform .25s ease;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;user-select:none;-webkit-user-select:none;}
.hb-pkt *{box-sizing:border-box;}
.hb-pkt:active{transform:scale(.985);}
.hb-pkt::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:6;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 0 0 .5px rgba(255,255,255,.08);}
.hb-bg-art{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;}
.hb-flap{position:absolute;left:0;right:0;top:0;height:108px;z-index:3;border-radius:14px 14px 50% 50% / 14px 14px 22px 22px;overflow:hidden;transform-origin:top center;transition:transform .65s cubic-bezier(.34,.04,.2,1);}
.hb-flap-art{position:absolute;inset:0;pointer-events:none;}
.hb-flap-art svg{width:100%;height:100%;display:block;}
.hb-deco-svg{position:absolute;left:50%;top:1px;transform:translateX(-50%);width:78px;height:72px;pointer-events:none;z-index:1;overflow:visible;}
.hb-deco-text{font-family:"STXingkai","华文行楷","STLiti","华文隶书","KaiTi","楷体","STKaiti","Kaiti SC","serif";font-weight:700;letter-spacing:0;paint-order:stroke fill;stroke-linejoin:round;stroke-linecap:round;}
.hb-seal{position:absolute;left:50%;top:103px;transform:translate(-50%,-50%);width:46px;height:46px;border-radius:50%;z-index:5;display:flex;align-items:center;justify-content:center;transition:transform .25s ease,opacity .3s ease;pointer-events:none;}
.hb-pkt:active .hb-seal{transform:translate(-50%,-50%) scale(.94);}
.hb-seal span{font-family:"Songti SC","STSong","Noto Serif SC",serif;font-weight:900;font-size:20px;line-height:1;transform:translateY(-1px);}
.hb-body{position:absolute;inset:0;z-index:2;pointer-events:none;}
.hb-body-art{position:absolute;left:0;right:0;bottom:0;width:100%;height:46px;display:block;}
.hb-cover{position:absolute;left:0;right:0;top:141px;text-align:center;padding:0 10px;transition:opacity .3s ease,transform .3s ease;}
.hb-from{font-size:10px;letter-spacing:.03em;opacity:.94;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hb-wish{margin-top:4px;font-size:11px;font-weight:600;letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hb-openview{position:absolute;left:0;right:0;top:22px;text-align:center;padding:0 8px;opacity:0;transform:translateY(8px);transition:opacity .45s ease,transform .45s ease;}
.hb-amt{margin-top:2px;font-family:Georgia,"Songti SC","STSong",serif;font-weight:800;font-size:26px;line-height:1.12;white-space:nowrap;}
.hb-amt .y{font-size:13px;margin-right:1px;vertical-align:3px;}
.hb-foot{position:absolute;left:0;right:0;bottom:7px;text-align:center;font-size:8px;letter-spacing:.14em;opacity:.62;z-index:4;pointer-events:none;}
.hb-pkt.hb-open .hb-flap{transform:translateY(-108%);}
.hb-pkt.hb-open .hb-seal{opacity:0;transform:translate(-50%,-50%) scale(.7);}
.hb-pkt.hb-open .hb-cover{opacity:0;transform:translateY(6px);}
.hb-pkt.hb-open .hb-openview{opacity:1;transform:none;transition-delay:.22s;}

/* 01 经典红金 */
.hb-s-classic{background:radial-gradient(125% 95% at 50% 0%,#f35a47 0%,#dd3530 38%,#b81e22 72%,#921218 100%);box-shadow:0 10px 22px rgba(130,20,22,.28);}
.hb-s-classic .hb-flap{background:linear-gradient(180deg,#f15c4a 0%,#dc3833 56%,#bf2326 100%);box-shadow:0 5px 12px rgba(96,8,12,.36),inset 0 1px 0 rgba(255,255,255,.25);border-bottom:1.5px solid rgba(255,221,150,.6);}
.hb-s-classic .hb-deco-text{fill:rgba(255,224,158,.2);stroke:#ffe0a0;stroke-opacity:.62;stroke-width:1.9;}
.hb-s-classic .hb-seal{background:radial-gradient(circle at 34% 28%,#fff3c8 0%,#f5d486 36%,#d8a746 72%,#b17d25 100%);color:#8d191b;box-shadow:0 4px 10px rgba(66,4,6,.48),inset 0 0 0 2.5px rgba(255,248,222,.44),inset 0 0 0 3.5px rgba(140,84,18,.26);}
.hb-s-classic .hb-from{color:#ffe9c2;}.hb-s-classic .hb-wish{color:#ffd98f;}
.hb-s-classic .hb-amt{color:#ffedc2;text-shadow:0 1px 6px rgba(90,8,8,.4);}.hb-s-classic .hb-amt .y{color:#ffd98f;}
.hb-s-classic .hb-foot{color:#ffe3b5;}

/* 02 鎏金龙纹 */
.hb-s-dragon{background:linear-gradient(165deg,#48101b 0%,#6f131d 46%,#3a0a12 100%);box-shadow:0 10px 22px rgba(0,0,0,.42);}
.hb-s-dragon .hb-flap{background:linear-gradient(180deg,#7f1722 0%,#5d1019 58%,#4a0b13 100%);box-shadow:0 5px 12px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,222,158,.2);border-bottom:1.5px solid rgba(230,187,104,.7);}
.hb-s-dragon .hb-deco-text{fill:rgba(236,197,118,.18);stroke:#ecc77e;stroke-opacity:.68;stroke-width:1.9;}
.hb-s-dragon .hb-seal{background:radial-gradient(circle at 34% 28%,#fff1c3 0%,#e8bd67 40%,#b9872f 74%,#8f6520 100%);color:#5d0c14;box-shadow:0 4px 10px rgba(0,0,0,.55),0 0 0 2px rgba(236,195,110,.55);}
.hb-s-dragon .hb-from{color:#f5e0b2;}.hb-s-dragon .hb-wish{color:#eac680;font-family:"Songti SC","STSong",serif;letter-spacing:.1em;}
.hb-s-dragon .hb-amt{color:#f7e3b7;text-shadow:0 1px 8px rgba(0,0,0,.45);}.hb-s-dragon .hb-amt .y{color:#eac680;}
.hb-s-dragon .hb-foot{color:#e2c489;}

/* 03 国潮祥云 */
.hb-s-guochao{background:linear-gradient(170deg,#eb4a34 0%,#cf2c22 55%,#ae1d1c 100%);box-shadow:0 10px 22px rgba(150,45,25,.26);}
.hb-s-guochao .hb-flap{background:linear-gradient(180deg,#12887e 0%,#0c7068 60%,#0a5f59 100%);box-shadow:0 5px 12px rgba(90,30,15,.34),inset 0 1px 0 rgba(255,255,255,.2);border-bottom:1.5px solid rgba(249,230,184,.7);}
.hb-s-guochao .hb-seal{background:radial-gradient(circle at 35% 30%,#fffbf0 0%,#f8e9c6 58%,#e7d1a0 100%);color:#c1251f;box-shadow:0 4px 10px rgba(70,20,10,.4),0 0 0 2px #0c6e66,0 0 0 3.5px rgba(247,228,184,.84);}
.hb-s-guochao .hb-from{color:#fff1d4;}.hb-s-guochao .hb-wish{color:#fbe7b8;letter-spacing:.08em;}
.hb-s-guochao .hb-amt{color:#fff3d6;text-shadow:0 1px 6px rgba(100,20,8,.4);}.hb-s-guochao .hb-amt .y{color:#fbe2a9;}
.hb-s-guochao .hb-foot{color:#ffe7ba;}
.hb-s-guochao .hb-body-art{height:44px;}

/* 04 暗夜黑金 */
.hb-s-night{background:linear-gradient(165deg,#26232f 0%,#17161d 55%,#0f0e13 100%);box-shadow:0 10px 22px rgba(0,0,0,.5);}
.hb-s-night .hb-flap{background:linear-gradient(180deg,#312d3b 0%,#1e1c25 60%,#17161d 100%);box-shadow:0 5px 12px rgba(0,0,0,.58),inset 0 1px 0 rgba(240,210,140,.14);border-bottom:1.2px solid rgba(230,195,120,.6);}
.hb-s-night .hb-seal{background:radial-gradient(circle at 35% 30%,#3d3847 0%,#1c1a22 72%);color:#f0cf86;box-shadow:0 4px 10px rgba(0,0,0,.66),inset 0 0 0 1.2px rgba(240,207,134,.86),0 0 0 2.5px rgba(240,207,134,.22);}
.hb-s-night .hb-from{color:#d6ccb8;}.hb-s-night .hb-wish{color:#e9c97f;letter-spacing:.1em;}
.hb-s-night .hb-amt{color:#f4d897;text-shadow:0 1px 8px rgba(0,0,0,.6);}.hb-s-night .hb-amt .y{color:#dcb96c;}
.hb-s-night .hb-foot{color:#c7b28a;}

/* 05 软萌奶油 */
.hb-s-cute{background:linear-gradient(165deg,#ffa1b2 0%,#ff8098 55%,#f56d88 100%);box-shadow:0 10px 22px rgba(220,100,130,.28);}
.hb-s-cute .hb-flap{background:linear-gradient(180deg,#ffe1e8 0%,#ffc8d5 62%,#ffb8c8 100%);box-shadow:0 5px 12px rgba(190,70,105,.28),inset 0 1px 0 rgba(255,255,255,.7);border-bottom:1.5px solid rgba(255,255,255,.85);}
.hb-s-cute .hb-body{background-image:radial-gradient(rgba(255,255,255,.42) 1.4px,transparent 1.8px);background-size:19px 19px;}
.hb-s-cute .hb-bow{position:absolute;left:50%;top:5px;transform:translateX(-50%);width:62px;height:36px;z-index:2;pointer-events:none;}
.hb-s-cute .hb-bow svg{width:100%;height:100%;display:block;filter:drop-shadow(0 2px 3px rgba(210,110,135,.18));}
.hb-s-cute .hb-seal{background:radial-gradient(circle at 35% 30%,#ffffff 0%,#fff6f7 62%,#ffe5ea 100%);color:#e8557a;box-shadow:0 4px 10px rgba(205,90,115,.32),0 0 0 2px rgba(255,255,255,.9),inset 0 0 0 1px rgba(255,170,190,.55);}
.hb-s-cute .hb-seal span{font-family:"PingFang SC","Hiragino Sans GB",sans-serif;font-weight:800;font-size:19px;}
.hb-s-cute .hb-from{color:#fffafb;}.hb-s-cute .hb-wish{color:#fff3f6;}
.hb-s-cute .hb-amt{color:#fff;text-shadow:0 1px 6px rgba(200,80,110,.32);}.hb-s-cute .hb-amt .y{color:#fff0f4;}
.hb-s-cute .hb-foot{color:#fff7f9;}

/* 06 青瓷薄荷 */
.hb-s-mint{background:linear-gradient(165deg,#3bbca9 0%,#18948e 56%,#0c7278 100%);box-shadow:0 10px 22px rgba(20,115,110,.28);}
.hb-s-mint .hb-flap{background:linear-gradient(180deg,#58d0bc 0%,#22a49a 60%,#129089 100%);box-shadow:0 5px 12px rgba(8,85,82,.34),inset 0 1px 0 rgba(255,255,255,.3);border-bottom:1.5px solid rgba(244,252,246,.78);}
.hb-s-mint .hb-seal{background:radial-gradient(circle at 35% 30%,#fffef8 0%,#f3f7e8 60%,#e2ecce 100%);color:#0e7674;box-shadow:0 4px 10px rgba(6,78,76,.4),0 0 0 2px rgba(255,247,224,.92),inset 0 0 0 2px rgba(226,202,140,.5);}
.hb-s-mint .hb-from{color:#f2fdf8;}.hb-s-mint .hb-wish{color:#fff4d4;letter-spacing:.08em;}
.hb-s-mint .hb-amt{color:#fffbe9;text-shadow:0 1px 6px rgba(5,70,70,.4);}.hb-s-mint .hb-amt .y{color:#f7edc8;}
.hb-s-mint .hb-foot{color:#eefbf6;}

/* 软萌奶油底部装饰在卡片里会压字：隐藏 */
.hb-s-cute .hb-body-art{display:none;}

/* ================= 拆红包 / 详情 全屏页 ================= */
.hb-detail-overlay{position:fixed;inset:0;z-index:9600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;animation:hbFadeIn .22s ease both;}
@keyframes hbFadeIn{from{opacity:0}to{opacity:1}}
@keyframes hbPopIn{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
.hb-detail-close{position:absolute;top:calc(14px + env(safe-area-inset-top,0px));left:16px;width:38px;height:38px;border-radius:50%;border:none;background:rgba(255,255,255,.24);color:var(--hb-ink,#2a211b);font-size:24px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);}
.hb-detail-stage{animation:hbPopIn .32s cubic-bezier(.22,.9,.3,1.06) both;}
.hb-detail-stage .hb-pkt{zoom:1.46;cursor:default;box-shadow:0 26px 50px rgba(30,12,10,.3),0 6px 14px rgba(30,12,10,.18);}
.hb-detail-status{font-size:calc(13px * var(--app-font-scale,1));letter-spacing:.14em;color:var(--hb-sub,#6d5a4a);}

/* 全屏背景主题（发送页 / 详情页共用） */
.hb-bg-classic{--hb-ink:#3a2418;--hb-sub:#8a6a52;--hb-accent:#c92a24;--hb-line:rgba(160,60,40,.24);--hb-input:rgba(255,255,255,.62);--hb-btn-bg:linear-gradient(135deg,#e84a3c,#c2251f);--hb-btn-fg:#fff3d6;background:radial-gradient(120% 90% at 50% 10%,#fff6ea 0%,#f6e0dc 58%,#ecd2cf 100%);}
.hb-bg-guochao{--hb-ink:#3a2418;--hb-sub:#8a6a52;--hb-accent:#c1251f;--hb-line:rgba(160,60,40,.24);--hb-input:rgba(255,255,255,.6);--hb-btn-bg:linear-gradient(135deg,#e64a33,#c1251f);--hb-btn-fg:#fff3d6;background:linear-gradient(160deg,#fff5e2 0%,#ffe4c5 58%,#f8d6b4 100%);}
.hb-bg-cute{--hb-ink:#5a2a38;--hb-sub:#b06a80;--hb-accent:#e8557a;--hb-line:rgba(220,110,140,.3);--hb-input:rgba(255,255,255,.62);--hb-btn-bg:linear-gradient(135deg,#ff8fa6,#ef6a8a);--hb-btn-fg:#fff;background:linear-gradient(160deg,#fff1f4 0%,#ffe0e8 58%,#ffd5e0 100%);}
.hb-bg-mint{--hb-ink:#12403f;--hb-sub:#4d8480;--hb-accent:#0e7674;--hb-line:rgba(20,120,115,.26);--hb-input:rgba(255,255,255,.6);--hb-btn-bg:linear-gradient(135deg,#2bb3a2,#0f807e);--hb-btn-fg:#fffbe9;background:linear-gradient(160deg,#e9fbf7 0%,#d5f2ed 58%,#c5eae4 100%);}
.hb-bg-dragon{--hb-ink:#f5e0b2;--hb-sub:#c9a56a;--hb-accent:#e6bd6a;--hb-line:rgba(230,189,106,.4);--hb-input:rgba(0,0,0,.26);--hb-btn-bg:linear-gradient(135deg,#e8bd67,#b9872f);--hb-btn-fg:#48101b;background:radial-gradient(110% 85% at 50% 14%,#5b242c 0%,#2b1218 62%,#1c0c11 100%);}
.hb-bg-night{--hb-ink:#f4d897;--hb-sub:#c9b993;--hb-accent:#e8c77d;--hb-line:rgba(232,199,125,.36);--hb-input:rgba(0,0,0,.3);--hb-btn-bg:linear-gradient(135deg,#f0cf86,#c79f55);--hb-btn-fg:#1c1a22;background:radial-gradient(110% 85% at 50% 18%,#302d3f 0%,#15141c 62%,#0c0b10 100%);}
.hb-detail-overlay.hb-bg-dragon,.hb-detail-overlay.hb-bg-night{z-index:9600;}

/* ================= 发红包全屏页 ================= */
.hb-send-overlay{position:fixed;inset:0;z-index:9500;display:flex;flex-direction:column;align-items:center;color:var(--hb-ink,#2a211b);overflow:hidden;animation:hbFadeIn .22s ease both;padding-bottom:env(safe-area-inset-bottom,0px);}
.hb-send-top{width:100%;max-width:560px;display:flex;align-items:center;justify-content:space-between;padding:calc(12px + env(safe-area-inset-top,0px)) 16px 4px;}
.hb-back-btn{width:40px;height:40px;border-radius:50%;border:none;background:var(--hb-input,rgba(255,255,255,.6));color:var(--hb-ink,#2a211b);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}
.hb-back-btn:active{transform:scale(.92);}
.hb-send-title{font-size:17px;font-weight:700;letter-spacing:.08em;color:var(--hb-ink,#2a211b);}
.hb-send-top-space{width:40px;height:40px;}
.hb-send-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:10px 0 6px;}
.hb-send-stage .hb-pkt{zoom:1.5;cursor:default;box-shadow:0 26px 50px rgba(30,12,10,.3),0 6px 14px rgba(30,12,10,.18);animation:hbPopIn .4s cubic-bezier(.22,.9,.3,1.06) both;}
.hb-send-form{width:100%;max-width:560px;padding:0 26px 26px;display:flex;flex-direction:column;align-items:center;gap:12px;}
.hb-send-amount-row{display:flex;align-items:baseline;justify-content:center;gap:4px;width:100%;border-bottom:1px solid var(--hb-line,rgba(0,0,0,.18));padding:2px 0 6px;}
.hb-send-yen{font-size:24px;font-weight:700;color:var(--hb-accent,#c92a24);}
.hb-send-amount{flex:1;min-width:0;max-width:220px;border:none;outline:none;background:transparent;text-align:left;font-family:Georgia,"Songti SC",serif;font-weight:800;font-size:38px;line-height:1.15;color:var(--hb-ink,#2a211b);padding:0 4px;}
.hb-send-amount::placeholder{color:var(--hb-sub,#8a6a52);opacity:.5;}
.hb-send-remark-row{width:100%;max-width:300px;}
.hb-send-remark{width:100%;border:none;outline:none;background:transparent;text-align:center;font:inherit;font-size:calc(14px * var(--app-font-scale,1));color:var(--hb-ink,#2a211b);letter-spacing:.05em;padding:6px 4px;}
.hb-send-remark::placeholder{color:var(--hb-sub,#8a6a52);opacity:.65;}
.hb-send-btn{width:100%;max-width:320px;height:48px;border:none;border-radius:24px;background:var(--hb-btn-bg,linear-gradient(135deg,#e84a3c,#c2251f));color:var(--hb-btn-fg,#fff);font:inherit;font-size:calc(16px * var(--app-font-scale,1));font-weight:700;letter-spacing:.1em;cursor:pointer;box-shadow:0 10px 22px rgba(0,0,0,.16);transition:transform .15s ease,opacity .15s ease;}
.hb-send-btn:active{transform:scale(.97);}
@media (min-width:600px){.hb-send-stage .hb-pkt{zoom:1.62;}}

/* ================= 极简支付密码弹层 ================= */
.hb-pwd-mask{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);opacity:0;transition:opacity .2s ease;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;}
.hb-pwd-mask.show{opacity:1;}
.hb-pwd-sheet{position:absolute;left:0;right:0;bottom:0;background:#f7f7f7;border-radius:16px 16px 0 0;padding-bottom:env(safe-area-inset-bottom,0px);transform:translateY(100%);transition:transform .3s cubic-bezier(.22,.8,.24,1);}
.hb-pwd-mask.show .hb-pwd-sheet{transform:translateY(0);}
.hb-pwd-sheet.shake{animation:hbPwdShake .4s ease;}
@keyframes hbPwdShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(4px)}}
.hb-pwd-title{text-align:center;font-size:16px;font-weight:600;color:#111;letter-spacing:.02em;padding:22px 16px 18px;}
.hb-pwd-boxes{display:flex;justify-content:center;gap:7px;padding:0 22px 4px;}
.hb-pwd-box{width:43px;height:46px;border-radius:6px;background:#fff;border:1px solid #d9d9de;display:flex;align-items:center;justify-content:center;font-size:11px;color:#111;box-shadow:0 1px 0 rgba(0,0,0,.03);}
.hb-pwd-box.filled{border-color:#b9b9c0;background:#fff;}
.hb-pwd-error{height:20px;line-height:20px;text-align:center;font-size:12px;color:#fa5151;display:none;margin-top:8px;padding:0 16px;}
.hb-pwd-keys{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:55px;margin-top:16px;background:#e2e2e6;gap:1px;border-top:1px solid #e2e2e6;}
.hb-pwd-key{border:none;background:#fff;font-family:inherit;font-size:24px;font-weight:500;color:#111;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;}
.hb-pwd-key:active{background:#e9e9ec;}
.hb-pwd-blank{background:#f7f7f7;pointer-events:none;}
.hb-pwd-blank:active{background:#f7f7f7;}
.hb-pwd-del svg{display:block;color:#111;}
`;
        document.head.appendChild(st);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectCss);
    } else {
        injectCss();
    }
})();