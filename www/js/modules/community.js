/**
 * Community Moments (js/modules/community.js)
 * 动态页面：用户和角色互相发动态、评论、点赞
 */

function getCommunityUserInfo() {
    let myName = '我';
    let myAvatar = 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';

    let activePersona = null;
    if (db.activePersonaId) {
        activePersona = (db.myPersonaPresets || []).find(p => p.id === db.activePersonaId);
    }
    if (!activePersona && db.myPersonaPresets && db.myPersonaPresets.length > 0) {
        activePersona = db.myPersonaPresets[0];
    }

    if (activePersona) {
        myName = activePersona.name || '我';
        myAvatar = activePersona.avatar || myAvatar;
    } else if (db.characters && db.characters.length > 0) {
        const firstChar = db.characters[0];
        myName = firstChar.myName || '我';
        myAvatar = firstChar.myAvatar || myAvatar;
    }

    return { name: myName, avatar: myAvatar };
}

/* ===== 外来备份（其他项目转换格式）的动态提示迁移 =====
   转换备份会把动态相关提示以系统消息塞进角色聊天记录，共 4 种形状：
   ① [系统提示：用户刚刚发布了一条动态(ID: 5)，内容摘要是："xxx"。请你...发表评论。]  → 用户动态（广播给所有角色）
   ② [系统提示：'咩咩' 在你的动态(ID: 13, 内容摘要: "我是猪。")下发送了一个表情评论，意思是："x"。]  → 表情评论（广播；ID 无广播时兜底还原动态）
   ③ [系统提示：用户'咩咩'刚刚评论了你的动态"周末。"，内容是："和谁"。]  → 只发给动态主人 = 角色自己的动态！
   ④ [系统提示：用户'咩咩'刚刚在你的动态"x"下，回复了'C'的评论...]  → 回复通知（只清理，不还原）
   本项目角色动态的 authorType 是 'character'（按 authorId 解析头像名称）。 */

const FOREIGN_MOMENT_RE = /用户刚刚发布了一条动态\s*[(（]\s*ID\s*[:：]\s*(\d+)\s*[)）][\s\S]*?内容摘要是[:：]\s*[“"]([\s\S]*?)[”"]/;

function foreignMomentHash(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h).toString(36);
}

function migrateForeignMomentPrompts() {
    if (typeof db === 'undefined' || !db) return 0;
    if (!db.communityMoments) db.communityMoments = [];
    const userInfo = getCommunityUserInfo();
    let added = 0, removed = 0, fixed = 0, commentsAdded = 0;

    const userMoments = new Map();    // ID -> {content, timestamp}
    const charMoments = [];           // {charId, content, timestamp, userComment}
    const emojiComments = new Map();  // ID -> [{content, timestamp}] 用户表情评论

    // 外来动态垃圾提示判定（只清外来格式，不碰本项目消息）
    const isForeignJunk = (s) => {
        if (!s.startsWith('[系统提示') || !s.endsWith(']')) return false;
        return FOREIGN_MOMENT_RE.test(s) || /在你的动态/.test(s) || /刚刚评论了你的动态/.test(s);
    };

    [db.characters, db.groups].forEach(list => (list || []).forEach(chat => {
        if (!Array.isArray(chat.history)) return;
        const isCharChat = list === db.characters;
        chat.history.forEach(m => {
            const s = String(m.content == null ? '' : m.content);
            let mm = s.match(FOREIGN_MOMENT_RE);
            if (mm) {
                const id = mm[1];
                if (!userMoments.has(id)) userMoments.set(id, { content: mm[2].trim(), timestamp: m.timestamp || Date.now() });
                return;
            }
            // ② 表情评论（带 ID）
            mm = s.match(/在你的动态\s*[(（]\s*ID\s*[:：]\s*(\d+)\s*[,，]\s*内容摘要\s*[:：]\s*[“"]([^”"]*)[”"]\s*[)）][\s\S]*?表情评论\s*[，,]\s*意思是\s*[:：]\s*[“"]([^”"]*)[”"]/);
            if (mm) {
                const id = mm[1];
                if (!userMoments.has(id)) userMoments.set(id, { content: mm[2].trim(), timestamp: m.timestamp || Date.now() });
                const c = (mm[3] || '').trim();
                if (c) {
                    if (!emojiComments.has(id)) emojiComments.set(id, []);
                    const arr = emojiComments.get(id);
                    if (!arr.some(x => x.content === c)) arr.push({ content: c, timestamp: m.timestamp || Date.now() });
                }
                return;
            }
            // ③ 角色自己的动态（"评论了你的动态"只发给主人）
            mm = s.match(/刚刚评论了你的动态\s*[“"]([^”"]+)[”"]\s*[，,]\s*内容是\s*[:：]\s*[“"]([^”"]*)[”"]/);
            if (mm && isCharChat) {
                const title = mm[1].trim();
                if (title && !charMoments.some(x => x.charId === chat.id && x.content === title)) {
                    charMoments.push({ charId: chat.id, content: title, timestamp: m.timestamp || Date.now(), userComment: (mm[2] || '').trim() });
                }
            }
        });
    }));

    // ── 旧版迁移修正：已导入的用户动态（cm_import_m*）无条件刷新为当前用户身份 ──
    // （旧版迁移已删掉广播提示，仅靠扫描无法命中它们）
    db.communityMoments.forEach(m => {
        if (m && m.authorType === 'user' && String(m.id || '').startsWith('cm_import_m') &&
            (m.authorName !== userInfo.name || m.authorAvatar !== userInfo.avatar)) {
            m.authorName = userInfo.name;
            m.authorAvatar = userInfo.avatar;
            fixed++;
        }
    });

    // ── 用户动态：新增 / 刷新作者信息 / 还原表情评论 ──
    userMoments.forEach((v, id) => {
        const mid = 'cm_import_m' + id;
        let moment = db.communityMoments.find(x => x.id === mid);
        if (!moment) {
            moment = {
                id: mid,
                authorType: 'user',
                authorId: 'user',
                authorName: userInfo.name,
                authorAvatar: userInfo.avatar,
                content: v.content,
                images: [],
                likes: [],
                comments: [],
                timestamp: v.timestamp,
                visibility: 'public',
                partialChars: []
            };
            db.communityMoments.push(moment);
            added++;
        } else if (moment.authorType === 'user' && (moment.authorName !== userInfo.name || moment.authorAvatar !== userInfo.avatar)) {
            // 修正旧版迁移写死的头像名称 → 用当前用户身份
            moment.authorName = userInfo.name;
            moment.authorAvatar = userInfo.avatar;
            fixed++;
        }
        if (!Array.isArray(moment.comments)) moment.comments = [];
        (emojiComments.get(id) || []).forEach(ec => {
            if (moment.comments.some(c => c.author === userInfo.name && c.content === ec.content)) return;
            moment.comments.push({
                id: 'cmt_imp_' + foreignMomentHash(mid + ec.content),
                author: userInfo.name,
                content: ec.content,
                timestamp: ec.timestamp,
                replyTo: null
            });
            commentsAdded++;
        });
    });

    // ── 角色动态：作者=收到"评论了你的动态"提示的角色 ──
    charMoments.forEach(v => {
        const char = (db.characters || []).find(c => c.id === v.charId);
        if (!char) return;
        const mid = 'cm_import_c' + foreignMomentHash(v.charId + '|' + v.content);
        let moment = db.communityMoments.find(x => x.id === mid);
        if (!moment) {
            moment = {
                id: mid,
                authorType: 'character',
                authorId: char.id,
                authorName: char.remarkName || char.realName || char.name,
                authorAvatar: char.avatar || '',
                content: v.content,
                images: [],
                likes: [],
                comments: [],
                timestamp: v.timestamp,
                visibility: 'public',
                partialChars: []
            };
            db.communityMoments.push(moment);
            added++;
        }
        if (!Array.isArray(moment.comments)) moment.comments = [];
        if (v.userComment && !moment.comments.some(c => c.author === userInfo.name && c.content === v.userComment)) {
            moment.comments.push({
                id: 'cmt_imp_' + foreignMomentHash(mid + v.userComment),
                author: userInfo.name,
                content: v.userComment,
                timestamp: v.timestamp,
                replyTo: null
            });
            commentsAdded++;
        }
    });

    // ── 清理所有外来动态提示消息 ──
    [db.characters, db.groups].forEach(list => (list || []).forEach(chat => {
        if (!Array.isArray(chat.history)) return;
        const before = chat.history.length;
        chat.history = chat.history.filter(m => !isForeignJunk(String(m.content == null ? '' : m.content)));
        removed += before - chat.history.length;
    }));

    if (added || removed || fixed || commentsAdded) {
        console.log('[moment-migrate] 外来动态迁移：动态 +' + added + ' 作者修正 ' + fixed + ' 评论 +' + commentsAdded + '，清理提示 ' + removed + ' 条');
        if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
    }
    return added;
}
window.migrateForeignMomentPrompts = migrateForeignMomentPrompts;


function formatCommunityTime(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
    if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';
    const d = new Date(timestamp);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/* 洋桔梗主题：动态页可点击编辑的个性签名。
   默认隐藏（由主题 CSS 显示），保存在 db.communitySettings.profileBio，不影响其它主题布局。 */
const COMMUNITY_DEFAULT_PROFILE_BIO = '女孩不要流泪';
function renderCommunityProfileBio(userInfoEl) {
    if (!userInfoEl) return;
    let bioEl = document.getElementById('community-profile-bio');
    if (!bioEl) {
        bioEl = document.createElement('span');
        bioEl.id = 'community-profile-bio';
        bioEl.className = 'community-profile-bio';
        bioEl.setAttribute('role', 'button');
        bioEl.setAttribute('tabindex', '0');
        bioEl.setAttribute('title', '点击修改签名');
        bioEl.style.display = 'none';
        userInfoEl.appendChild(bioEl);

        const getSavedBio = () => {
            const v = db.communitySettings && db.communitySettings.profileBio;
            return (typeof v === 'string' && v.trim()) ? v : COMMUNITY_DEFAULT_PROFILE_BIO;
        };
        const finishEdit = (save) => {
            if (!bioEl.isContentEditable) return;
            bioEl.contentEditable = 'false';
            bioEl.classList.remove('editing');
            const next = (bioEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
            if (save && next) {
                if (!db.communitySettings) db.communitySettings = {};
                db.communitySettings.profileBio = next;
                try { if (typeof saveData === 'function') saveData(); } catch (e) { }
                bioEl.textContent = next;
            } else {
                bioEl.textContent = getSavedBio();
            }
        };
        const startEdit = () => {
            if (bioEl.isContentEditable) return;
            bioEl.textContent = getSavedBio();
            bioEl.contentEditable = 'true';
            bioEl.classList.add('editing');
            try {
                bioEl.focus();
                const range = document.createRange();
                range.selectNodeContents(bioEl);
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
            } catch (e) { }
        };
        bioEl.addEventListener('click', (e) => {
            if (!bioEl.isContentEditable) {
                e.stopPropagation();
                startEdit();
            }
        });
        bioEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); bioEl.blur(); }
            else if (e.key === 'Escape') { e.preventDefault(); finishEdit(false); bioEl.blur(); }
        });
        bioEl.addEventListener('blur', () => finishEdit(true));
        bioEl.addEventListener('paste', (e) => {
            if (!bioEl.isContentEditable) return;
            e.preventDefault();
            const text = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/\s+/g, ' ').slice(0, 40);
            document.execCommand('insertText', false, text);
        });
    }
    if (!bioEl.isContentEditable) {
        const saved = db.communitySettings && db.communitySettings.profileBio;
        bioEl.textContent = (typeof saved === 'string' && saved.trim()) ? saved : COMMUNITY_DEFAULT_PROFILE_BIO;
    }
}

function _communityEscHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* 没拿到真实图片、只有画面描述时：按描述判断图幅——自拍/人物 3:4 竖图，风景 16:9 横图，物品/合照/其它 4:3 横图 */
function communityGuessDescRatio(text) {
    const s = String(text || '').toLowerCase();
    if (/(?:^|[^0-9])9\s*[:：]\s*16/.test(s) || /(?:^|[^0-9])3\s*[:：]\s*4/.test(s) || /(?:^|[^0-9])4\s*[:：]\s*5/.test(s)) return 'portrait';
    if (/(?:^|[^0-9])16\s*[:：]\s*9/.test(s)) return 'wide';
    if (/(?:^|[^0-9])4\s*[:：]\s*3/.test(s)) return 'landscape';
    if (/(?:^|[^0-9])1\s*[:：]\s*1/.test(s)) return 'square';
    const portrait = /自拍|自画像|对镜|镜前|镜子|人像|肖像|半身|全身|竖屏|竖图|竖着|竖版|竖构图|写真|大头照|正脸|侧脸|脸部特写|回头|托腮|比耶|剪刀手|穿搭|ootd|selfie|portrait|headshot|vertical|\b1girl\b|\b1boy\b|\bsolo\b|upper body|cowboy shot/;
    if (portrait.test(s)) return 'portrait';
    if (/风景|景色|风光|山景|海景|海边|海滩|沙滩|日落|日出|夕阳|晚霞|朝霞|天空|云海|云朵|蓝天|星空|夜景|城市|街景|街道|马路|公路|全景|远景|俯瞰|航拍|田野|草原|树林|森林|花海|湖边|湖面|瀑布|雪山|岛屿|海岸|窗外|阳台|屋顶|天台|车窗外|风景照|scenery|landscape|panorama|sunset|sunrise|\bsky\b|ocean|mountain|skyline/.test(s)) return 'wide';
    return 'landscape';
}

function applyCommunityWallpaper() {
    const screen = document.getElementById('phone-screen');
    if (!screen) return;
    const url = db && db.communityWallpaper ? String(db.communityWallpaper) : '';
    if (url) {
        screen.style.backgroundImage = `url("${url.replace(/["\\\n\r]/g, '')}")`;
        screen.style.backgroundSize = 'cover';
        screen.style.backgroundPosition = 'center center';
        screen.style.backgroundRepeat = 'no-repeat';
        screen.classList.add('community-has-wallpaper');
    } else {
        screen.style.backgroundImage = '';
        screen.style.backgroundSize = '';
        screen.style.backgroundPosition = '';
        screen.style.backgroundRepeat = '';
        screen.classList.remove('community-has-wallpaper');
    }
}

window.MieCommunityBg = { apply: applyCommunityWallpaper };

function renderCommunityFeed() {
    const feedContainer = document.getElementById('community-feed-container');
    if (!feedContainer) return;
    applyCommunityWallpaper();

    const userInfo = getCommunityUserInfo();
    const coverImg = document.getElementById('community-cover-img');
    const userNameEl = document.getElementById('community-user-name');
    const userAvatarEl = document.getElementById('community-user-avatar');

    if (coverImg) coverImg.src = db.wallpaper || 'https://i.postimg.cc/W4Z9R9x4/ins-1.jpg';
    if (userNameEl) userNameEl.textContent = userInfo.name;
    if (userAvatarEl) userAvatarEl.src = userInfo.avatar;

    if (!db.communityMoments) db.communityMoments = [];
    const moments = db.communityMoments;

    /* 拉黑关系：互相看不到对方的朋友圈动态 */
    const blockedAuthors = new Set((db.characters || [])
        .filter(c => c.blockedByMe || c.blockedByChar)
        .map(c => c.remarkName || c.name));
    const visibleMoments = moments.filter(m => !(m.author && blockedAuthors.has(m.author)));

    /* QQ 空间主题：资料栏的「总量 N」跟随真实可见动态数 */
    const communityUserInfoEl = document.querySelector('.community-user-info');
    if (communityUserInfoEl) {
        communityUserInfoEl.setAttribute('data-qz-count', String(visibleMoments.length));
        renderCommunityProfileBio(communityUserInfoEl);
    }

    if (visibleMoments.length === 0) {
        feedContainer.innerHTML = '<div class="community-feed-empty">暂无动态</div>';
        if (window.CommunityGlass) window.CommunityGlass.refresh();
        return;
    }

    const sorted = [...visibleMoments].sort((a, b) => b.timestamp - a.timestamp);
    let html = '';
    const _cuName = (getCommunityUserInfo() || {}).name || '';
    const HEART_PATH = 'M12,21.35L10.55,20.03C5.4,15.36,2,12.27,2,8.5C2,5.42,4.42,3,7.5,3c1.74,0,3.41,0.81,4.5,2.09C13.09,3.81,14.76,3,16.5,3C19.58,3,22,5.42,22,8.5c0,3.78-3.4,6.86-8.55,11.54L12,21.35z';
    const COMMENT_PATH = 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z';

    function actionPopupHtml(isLiked) {
        return `
            <button type="button" class="community-moment-action-btn ce-dots-btn" aria-label="更多">···</button>
            <div class="community-moment-action-popup">
                <label class="like-wrapper community-moment-action-item like ${isLiked ? 'liked' : ''}">
                    <input type="checkbox" class="check" ${isLiked ? 'checked' : ''} aria-hidden="true" data-ios-cb-skip>
                    <span class="container">
                        <svg class="icon active" viewBox="0 0 24 24"><path d="${HEART_PATH}"/></svg>
                        <svg class="icon inactive" viewBox="0 0 24 24"><path d="${HEART_PATH}"/></svg>
                        <span class="like-text">赞</span>
                    </span>
                </label>
                <div class="community-moment-action-item comment">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M9,22A1,1 0 0,1 8,21V18H4A2,2 0 0,1 2,16V4C2,2.89 2.9,2 4,2H20A2,2 0 0,1 22,4V16A2,2 0 0,1 20,18H13.9L10.2,21.71C10,21.9 9.75,22 9.5,22V22H9Z"></path></svg>
                    评论
                </div>
            </div>`;
    }

    function commentHtml(comment) {
        if (comment.replyTo) {
            return `<div class="community-moment-comment ce-reply"><span class="community-moment-comment-name">${comment.author}</span> 回复 <span class="community-moment-comment-name">${comment.replyTo}</span>: <span class="community-moment-comment-text">${comment.content}</span></div>`;
        }
        return `<div class="community-moment-comment"><span class="community-moment-comment-name">${comment.author}</span>: <span class="community-moment-comment-text">${comment.content}</span></div>`;
    }

    sorted.forEach((moment, index) => {
        const isHero = index === 0;
        const showProfile = db.communitySettings?.showProfile !== false;
        const likesCount = Array.isArray(moment.likes) ? moment.likes.length : 0;
        const commentsCount = Array.isArray(moment.comments) ? moment.comments.length : 0;
        const isLiked = !!(moment.likes && _cuName && moment.likes.includes(_cuName));

        let imagesHtml = '';
        const descImgText = String(moment.imageDescription || moment.imageDesc || '').trim();
        if (moment.images && moment.images.length > 0) {
            const isSingle = moment.images.length === 1;
            imagesHtml = `<div class="community-moment-images ${isSingle ? 'single' : 'multi'} n${Math.min(moment.images.length, 9)}">`;
            moment.images.forEach(img => {
                imagesHtml += `<img loading="lazy" decoding="async" src="${img}" class="community-moment-img" alt="配图">`;
            });
            imagesHtml += '</div>';
        } else if (descImgText) {
            const descRatio = communityGuessDescRatio(descImgText);
            imagesHtml = `<div class="community-moment-images single ce-desc-images" data-ratio="${descRatio}">
                <div class="ce-desc-photo" role="img" aria-label="${_communityEscHtml(descImgText)}">
                    <div class="ce-desc-photo-text">${_communityEscHtml(descImgText)}</div>
                </div>
            </div>`;
        }

        let likesHtml = '';
        if (likesCount > 0) {
            likesHtml = `
                <div class="community-moment-likes">
                    <svg viewBox="0 0 24 24"><path d="${HEART_PATH}"></path></svg>
                    <span>${moment.likes.join(', ')}</span>
                </div>`;
        }

        let commentsHtml = '';
        if (commentsCount > 0) {
            commentsHtml = `<div class="community-moment-comments">${moment.comments.map(commentHtml).join('')}</div>`;
        }

        const timeStr = formatCommunityTime(moment.timestamp);
        const lockHtml = moment.visibility === 'private'
            ? '<span class="community-moment-lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>'
            : '';
        const contentHtml = String(moment.content || '').replace(/\n/g, '<br>');
        const avatarHtml = `<img loading="lazy" decoding="async" src="${moment.authorAvatar}" class="community-moment-avatar" alt="">`;
        const nameHtml = `<span class="community-moment-name">${moment.authorName}</span>`;
        const popupHtml = actionPopupHtml(isLiked);

        if (isHero) {
            const interactionHtml = (likesHtml || commentsHtml)
                ? `<div class="community-moment-interaction">${likesHtml}${commentsHtml}</div>`
                : '';
            html += `
            <article class="community-moment-item ce-hero" data-id="${moment.id}">
                <div class="ce-head">
                    ${showProfile ? avatarHtml : ''}
                    <div class="ce-hmain community-moment-header">
                        ${showProfile ? nameHtml : ''}
                        <div class="ce-sub">
                            <span class="community-moment-time">${timeStr}</span>
                            ${lockHtml}
                        </div>
                    </div>
                    <div class="ce-head-right">${popupHtml}</div>
                </div>
                <div class="community-moment-text">${contentHtml}</div>
                ${imagesHtml}
                <div class="ce-actions">
                    <button type="button" class="community-moment-action-item like ce-like-pill ${isLiked ? 'liked' : ''}">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}"/></svg>
                        <span>${likesCount > 0 ? likesCount : '赞'}</span>
                    </button>
                    <button type="button" class="community-moment-action-item comment ce-cmt-pill">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${COMMENT_PATH}"/></svg>
                        <span>${commentsCount > 0 ? commentsCount : '评论'}</span>
                    </button>
                </div>
                ${interactionHtml}
            </article>`;
        } else {
            html += `
            <article class="community-moment-item ce-plain" data-id="${moment.id}">
                <div class="ce-phead">
                    ${showProfile ? avatarHtml : ''}
                    <div class="ce-phmain">
                        ${showProfile ? nameHtml : ''}
                        <span class="community-moment-time">${timeStr}</span>
                        ${lockHtml}
                    </div>
                    <div class="ce-head-right">${popupHtml}</div>
                </div>
                <div class="ce-pcontent community-moment-main">
                    <div class="community-moment-text">${contentHtml}</div>
                    ${imagesHtml}
                    <div class="ce-pactions">
                        <button type="button" class="community-moment-action-item like ce-plike ${isLiked ? 'liked' : ''}">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}"/></svg>
                            <span>${likesCount > 0 ? likesCount : '赞'}</span>
                        </button>
                        <button type="button" class="community-moment-action-item comment ce-pcmt">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${COMMENT_PATH}"/></svg>
                            <span>${commentsCount > 0 ? commentsCount : '评论'}</span>
                        </button>
                    </div>
                    ${likesHtml}
                    ${commentsHtml}
                </div>
            </article>`;
        }
    });

    feedContainer.innerHTML = html;

    // 单图按真实图幅排：自拍/竖图用窄竖幅，风景/横图用宽横幅，不再统一裁成固定横条
    const applySingleRatio = (img) => {
        if (!img || !img.naturalWidth || !img.naturalHeight) return;
        const box = img.closest('.community-moment-images.single');
        if (!box) return;
        const r = img.naturalWidth / img.naturalHeight;
        box.dataset.ratio = r <= 0.85 ? 'portrait' : r >= 1.45 ? 'wide' : r >= 1.05 ? 'landscape' : 'square';
        box.style.setProperty('--ce-img-ratio', img.naturalWidth + ' / ' + img.naturalHeight);
    };
    feedContainer.querySelectorAll('.community-moment-images.single img').forEach(img => {
        if (img.complete && img.naturalWidth) applySingleRatio(img);
        else img.addEventListener('load', () => applySingleRatio(img), { once: true });
    });

    const phoneScreenEl = document.getElementById('phone-screen');
    if (phoneScreenEl) phoneScreenEl.classList.add('ce-has-moments');
    if (window.CommunityGlass) window.CommunityGlass.refresh();
}

/* ===== 长按动态 → 删除确认（角色和用户的动态都可删）===== */
let momentDeleteTargetId = null;

function openMomentDeleteConfirm(momentId) {
    const moment = (db.communityMoments || []).find(m => m.id === momentId);
    if (!moment) return;
    momentDeleteTargetId = momentId;
    const modal = document.getElementById('community-delete-modal');
    const preview = document.getElementById('community-delete-preview');
    const nameEl = document.getElementById('community-delete-name');
    if (preview) preview.textContent = String(moment.content || '').replace(/\s+/g, ' ').slice(0, 60);
    if (nameEl) nameEl.textContent = (moment.authorType === 'character' ? (moment.authorName || '角色') : '我') + ' 发布的动态';
    if (modal) modal.classList.add('visible');
    try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* ignore */ }
}

function closeMomentDeleteConfirm() {
    momentDeleteTargetId = null;
    const modal = document.getElementById('community-delete-modal');
    if (modal) modal.classList.remove('visible');
}

function performMomentDelete() {
    if (!momentDeleteTargetId) { closeMomentDeleteConfirm(); return; }
    db.communityMoments = (db.communityMoments || []).filter(m => m.id !== momentDeleteTargetId);
    closeMomentDeleteConfirm();
    if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
    renderCommunityFeed();
    if (typeof showToast === 'function') showToast('动态已删除');
}

function setupCommunityModule() {
    const phoneScreen = document.getElementById('phone-screen');
    if (!phoneScreen) return;

    const composeBtn = document.getElementById('community-compose-btn');
    const composeModal = document.getElementById('community-compose-modal');
    const composeCancel = document.getElementById('community-compose-cancel');
    const composeSubmit = document.getElementById('community-compose-submit');
    const composeTextarea = document.getElementById('community-compose-textarea');
    const composeFileInput = document.getElementById('community-compose-file-input');
    const composeImageArea = document.getElementById('community-compose-image-area');
    const composePreview = document.getElementById('community-compose-preview');
    const composeRemoveImg = document.getElementById('community-compose-remove-img');
    const composeVisibility = document.getElementById('community-compose-visibility');
    const visibilityLabel = document.getElementById('community-visibility-label');
    const visibilityPopup = document.getElementById('community-visibility-popup');
    const partialSelect = document.getElementById('community-partial-select');
    const partialList = document.getElementById('community-partial-list');
    const partialCancel = document.getElementById('community-partial-cancel');
    const partialConfirm = document.getElementById('community-partial-confirm');
    const settingsBtn = document.getElementById('community-settings-btn');
    const settingsModal = document.getElementById('community-settings-modal');
    const settingsClose = document.getElementById('community-settings-close');
    const settingsSave = document.getElementById('community-settings-save');
    const addGroupBtn = document.getElementById('community-add-group-btn');
    const groupModal = document.getElementById('community-group-modal');
    const groupCancel = document.getElementById('community-group-cancel');
    const groupSave = document.getElementById('community-group-save');
    const groupNameInput = document.getElementById('community-group-name');
    const groupCharList = document.getElementById('community-group-char-list');
    const groupsList = document.getElementById('community-groups-list');
    const commentInputArea = document.getElementById('community-comment-input-area');
    const commentInput = document.getElementById('community-comment-input');
    const commentSendBtn = document.getElementById('community-comment-send-btn');
    const feedContent = document.getElementById('community-feed-content');

    let currentCommentMomentId = null;
    let currentCommentReplyTo = null;
    let currentVisibility = 'public';
    let currentPartialChars = [];
    let currentImageData = null;

    if (!db.communityMoments) db.communityMoments = [];

    /* 折叠分类：记住每个分类的展开/收起状态 */
    const CS_FOLD_KEY = 'community_settings_fold_v1';
    let foldState = {};
    try { foldState = JSON.parse(localStorage.getItem(CS_FOLD_KEY) || '{}') || {}; } catch (e) { foldState = {}; }
    settingsModal?.querySelectorAll('details.cs-cat[data-cs-cat]').forEach(sec => {
        const key = sec.dataset.csCat;
        if (Object.prototype.hasOwnProperty.call(foldState, key)) sec.open = !!foldState[key];
        sec.addEventListener('toggle', () => {
            foldState[key] = sec.open;
            try { localStorage.setItem(CS_FOLD_KEY, JSON.stringify(foldState)); } catch (e) { /* ignore */ }
        });
    });

    /* 角色搜索 & 分类筛选 */
    const charSearch = document.getElementById('community-character-search');
    const charFilters = document.getElementById('community-character-filters');
    charSearch?.addEventListener('input', () => { if (typeof applyCommunityCharacterFilter === 'function') applyCommunityCharacterFilter(); });
    charFilters?.querySelectorAll('.cs-filter-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            charFilters.querySelectorAll('.cs-filter-chip').forEach(b => b.classList.toggle('active', b === btn));
            if (typeof applyCommunityCharacterFilter === 'function') applyCommunityCharacterFilter();
        });
    });
    ['community-post-interval'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            if (typeof updateCommunityIntervalSummary === 'function') updateCommunityIntervalSummary();
        });
    });
    document.getElementById('community-auto-post-toggle')?.addEventListener('change', () => {
        if (typeof updateCommunityIntervalSummary === 'function') updateCommunityIntervalSummary();
    });

    renderCommunityFeed();
    /* 上次没跑完的点赞/评论，进来后重新计时接着补 */
    setTimeout(() => communityResumeMomentReactions(), 3000);
    /* 自动发动态的闹钟不靠设置页保存才启动 */
    startAutoPostTimer();

    // ── 长按动态 → 删除确认（触屏 + 鼠标双通道；滚动即取消）──
    const feedContainerEl = document.getElementById('community-feed-container');
    const LP_MS = 500;
    let lpTimer = null, lpStartY = 0;
    const cancelLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
    const startLp = (target, y) => {
        if (!target || !target.dataset || !target.dataset.id) return;
        cancelLp();
        lpStartY = y;
        lpTimer = setTimeout(() => { lpTimer = null; openMomentDeleteConfirm(target.dataset.id); }, LP_MS);
    };
    if (feedContainerEl) {
        feedContainerEl.addEventListener('touchstart', (e) => {
            const item = e.target && e.target.closest ? e.target.closest('.community-moment-item') : null;
            if (!item || !e.touches || !e.touches.length) return;
            startLp(item, e.touches[0].clientY);
        }, { passive: true });
        feedContainerEl.addEventListener('touchmove', (e) => {
            if (!lpTimer || !e.touches || !e.touches.length) return;
            if (Math.abs(e.touches[0].clientY - lpStartY) > 10) cancelLp();
        }, { passive: true });
        ['touchend', 'touchcancel'].forEach(ev => feedContainerEl.addEventListener(ev, cancelLp, { passive: true }));
        feedContainerEl.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            const item = e.target && e.target.closest ? e.target.closest('.community-moment-item') : null;
            if (item) startLp(item, e.clientY);
        });
        feedContainerEl.addEventListener('mousemove', (e) => {
            if (!lpTimer) return;
            if (Math.abs(e.clientY - lpStartY) > 10) cancelLp();
        });
        ['mouseup', 'mouseleave'].forEach(ev => feedContainerEl.addEventListener(ev, cancelLp));
        // 长按期间/弹窗期间阻止系统右键菜单（iOS 长按呼出）
        feedContainerEl.addEventListener('contextmenu', (e) => {
            if (lpTimer || momentDeleteTargetId) e.preventDefault();
        });
    }
    // 删除确认弹窗按钮
    document.getElementById('community-delete-cancel-btn')?.addEventListener('click', closeMomentDeleteConfirm);
    document.getElementById('community-delete-confirm-btn')?.addEventListener('click', performMomentDelete);
    document.getElementById('community-delete-modal')?.querySelector('.community-modal-backdrop')?.addEventListener('click', closeMomentDeleteConfirm);

    const header = document.getElementById('community-header');
    feedContent?.addEventListener('scroll', () => {
        if (!header) return;
        if (feedContent.scrollTop > 200) {
            header.style.background = 'transparent';
            header.style.borderBottom = 'none';
            header.querySelectorAll('.action-btn').forEach(btn => {
                btn.style.background = 'rgba(0,0,0,0.06)';
                btn.style.borderColor = 'rgba(0,0,0,0.1)';
                btn.style.color = '#333';
                btn.style.boxShadow = '0 1px 3px rgba(0,0,0,0.06), inset 0 0.5px 0 rgba(255,255,255,0.6)';
            });
        } else {
            header.style.background = 'transparent';
            header.style.borderBottom = 'none';
            header.querySelectorAll('.action-btn').forEach(btn => {
                btn.style.background = 'rgba(255,255,255,0.18)';
                btn.style.borderColor = 'rgba(255,255,255,0.35)';
                btn.style.color = '#fff';
                btn.style.boxShadow = '0 1px 4px rgba(0,0,0,0.08), inset 0 0.5px 0 rgba(255,255,255,0.4)';
            });
        }
    });

    composeBtn?.addEventListener('click', () => {
        composeModal.classList.add('visible');
        composeTextarea.value = '';
        currentVisibility = 'public';
        currentPartialChars = [];
        currentImageData = null;
        visibilityLabel.textContent = '公开';
        composeImageArea.style.display = 'none';
        composePreview.src = '';
        partialSelect.style.display = 'none';
        visibilityPopup.style.display = 'none';
        composeTextarea.focus();
    });

    composeCancel?.addEventListener('click', () => {
        composeModal.classList.remove('visible');
        partialSelect.style.display = 'none';
        visibilityPopup.style.display = 'none';
    });

    composeModal?.querySelector('.community-modal-backdrop')?.addEventListener('click', () => {
        composeModal.classList.remove('visible');
        partialSelect.style.display = 'none';
        visibilityPopup.style.display = 'none';
    });

    composeFileInput?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            currentImageData = ev.target.result;
            composePreview.src = currentImageData;
            composeImageArea.style.display = 'block';
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    });

    composeRemoveImg?.addEventListener('click', () => {
        currentImageData = null;
        composePreview.src = '';
        composeImageArea.style.display = 'none';
    });

    composeVisibility?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (partialSelect.style.display === 'flex') return;
        visibilityPopup.style.display = visibilityPopup.style.display === 'none' ? 'block' : 'none';
    });

    visibilityPopup?.querySelectorAll('.community-visibility-option').forEach(opt => {
        opt.addEventListener('click', (e) => {
            e.stopPropagation();
            const val = opt.dataset.value;
            currentVisibility = val;
            const labels = { public: '公开', private: '私密', partial: '部分可见' };
            visibilityLabel.textContent = labels[val] || '公开';
            visibilityPopup.style.display = 'none';

            if (val === 'partial') {
                const checkboxes = renderPartialCharList(currentPartialChars);
                if (checkboxes) {
                    checkboxes.forEach(cb => {
                        cb.addEventListener('change', () => {
                            currentPartialChars = Array.from(partialList.querySelectorAll('input:checked')).map(el => el.value);
                        });
                    });
                }
                partialSelect.style.display = 'flex';
            } else {
                partialSelect.style.display = 'none';
            }
        });
    });

    partialCancel?.addEventListener('click', () => {
        partialSelect.style.display = 'none';
    });

    partialConfirm?.addEventListener('click', () => {
        partialSelect.style.display = 'none';
    });

    composeSubmit?.addEventListener('click', async () => {
        const text = composeTextarea.value.trim();
        if (!text && !currentImageData) {
            showToast('请输入动态内容或上传图片');
            return;
        }

        const userInfo = getCommunityUserInfo();
        const moment = {
            id: `cm_${Date.now()}`,
            authorType: 'user',
            authorId: 'user',
            authorName: userInfo.name,
            authorAvatar: userInfo.avatar,
            content: text || '',
            images: currentImageData ? [currentImageData] : [],
            likes: [],
            comments: [],
            timestamp: Date.now(),
            visibility: currentVisibility,
            partialChars: currentVisibility === 'partial' ? [...currentPartialChars] : []
        };

        db.communityMoments.push(moment);
        await saveData();
        composeModal.classList.remove('visible');
        partialSelect.style.display = 'none';
        visibilityPopup.style.display = 'none';
        renderCommunityFeed();
        showToast('动态已发布');

        if (currentVisibility !== 'private') {
            scheduleCharacterReactions(moment);
        }
    });

    const resetCharacterTools = () => {
        if (charSearch) charSearch.value = '';
        charFilters?.querySelectorAll('.cs-filter-chip').forEach(b => b.classList.toggle('active', b.dataset.filter === 'all'));
    };
    settingsBtn?.addEventListener('click', () => {
        resetCharacterTools();
        renderCommunitySettings();
        renderGroupsList();
        settingsModal.classList.add('visible');
    });

    settingsClose?.addEventListener('click', () => {
        settingsModal.classList.remove('visible');
    });

    settingsModal?.querySelector('.community-modal-backdrop')?.addEventListener('click', () => {
        settingsModal.classList.remove('visible');
    });

    settingsSave?.addEventListener('click', async () => {
        if (!db.communitySettings) db.communitySettings = {};
        const showProfileToggle = document.getElementById('community-show-profile-toggle');
        if (showProfileToggle) {
            db.communitySettings.showProfile = showProfileToggle.checked;
        }
        /* 同时评论：所有角色共用一个随机时间点，一次 API 调用出全部评论 */
        const syncCommentToggle = document.getElementById('community-sync-comment-toggle');
        if (syncCommentToggle) {
            db.communitySettings.syncComment = syncCommentToggle.checked;
        }

        const items = document.querySelectorAll('.community-setting-item');
        items.forEach(item => {
            const charId = item.dataset.charId;
            const toggle = item.querySelector('.community-setting-toggle input');
            const commentToggle = item.querySelector('.community-allow-comment-toggle');
            const replyMin = item.querySelector('.community-reply-min');
            const replyMax = item.querySelector('.community-reply-max');
            if (!charId || !toggle) return;
            const char = db.characters.find(c => c.id === charId);
            if (!char) return;
            if (!char.communitySettings) char.communitySettings = {};
            char.communitySettings.enabled = toggle.checked;
            char.communitySettings.allowComment = commentToggle ? commentToggle.checked : true;
            if (replyMin) char.communitySettings.replyIntervalMin = communityIntervalMinutes(replyMin.value, 5);
            if (replyMax) char.communitySettings.replyIntervalMax = communityIntervalMinutes(replyMax.value, 15);
        });

        if (!db.communitySettings) db.communitySettings = {};
        const autoPostToggle = document.getElementById('community-auto-post-toggle');
        if (autoPostToggle) db.communitySettings.autoPostEnabled = autoPostToggle.checked;
        const postIntervalEl = document.getElementById('community-post-interval');
        if (postIntervalEl) {
            const n = parseInt(postIntervalEl.value, 10);
            db.communitySettings.postIntervalMin = Number.isFinite(n) ? Math.min(1440, Math.max(5, n)) : 90;
        }
        const perPulseEl = document.getElementById('community-posts-per-pulse');
        if (perPulseEl) {
            const n = parseInt(perPulseEl.value, 10);
            db.communitySettings.postsPerPulse = Number.isFinite(n) ? Math.min(3, Math.max(1, n)) : 1;
        }
        const requestModeEl = document.getElementById('community-post-request-mode');
        if (requestModeEl) {
            db.communitySettings.postRequestMode = requestModeEl.value === 'separate' ? 'separate' : 'batch';
        }
        const quietStartEl = document.getElementById('community-quiet-start');
        if (quietStartEl) {
            const n = parseInt(quietStartEl.value, 10);
            db.communitySettings.quietStart = Number.isFinite(n) ? Math.min(23, Math.max(0, n)) : 1;
        }
        const quietEndEl = document.getElementById('community-quiet-end');
        if (quietEndEl) {
            const n = parseInt(quietEndEl.value, 10);
            db.communitySettings.quietEnd = Number.isFinite(n) ? Math.min(23, Math.max(0, n)) : 7;
        }
        const catchUpEl = document.getElementById('community-catch-up-toggle');
        if (catchUpEl) db.communitySettings.catchUp = catchUpEl.checked;
        const cloudRelayEl = document.getElementById('community-cloud-relay-toggle');
        if (cloudRelayEl) db.communitySettings.cloudRelay = cloudRelayEl.checked;

        await saveData();
        settingsModal.classList.remove('visible');
        showToast('设置已保存');
        startAutoPostTimer();
        renderGroupsList();
        const ck = window.MieCloudKeepAlive;
        if (ck) {
            if (typeof ck.refreshStatusUI === 'function') {
                try { ck.refreshStatusUI(); } catch (e) { /* ignore */ }
            }
            const cloudOn = db.communitySettings.cloudRelay === true;
            if (typeof ck.sync === 'function' && (cloudOn || (typeof ck.cfg === 'function' && ck.cfg().workerUrl))) {
                setTimeout(() => {
                    try { ck.sync(!cloudOn); } catch (e) { /* ignore */ }
                    if (cloudOn && typeof ck.pullMoments === 'function') {
                        try { ck.pullMoments(true); } catch (e) { /* ignore */ }
                    }
                }, 0);
            }
        }
    });

    addGroupBtn?.addEventListener('click', () => {
        groupNameInput.value = '';
        renderGroupCharList([]);
        groupModal.classList.add('visible');
    });

    groupCancel?.addEventListener('click', () => {
        groupModal.classList.remove('visible');
    });

    groupModal?.querySelector('.community-modal-backdrop')?.addEventListener('click', () => {
        groupModal.classList.remove('visible');
    });

    groupSave?.addEventListener('click', async () => {
        const name = groupNameInput.value.trim();
        if (!name) {
            showToast('请输入群组名称');
            return;
        }

        const selectedChars = Array.from(groupCharList.querySelectorAll('input:checked')).map(cb => cb.value);
        if (selectedChars.length < 2) {
            showToast('请至少选择两个角色');
            return;
        }

        if (!db.communityGroups) db.communityGroups = [];
        db.communityGroups.push({
            id: `grp_${Date.now()}`,
            name,
            charIds: selectedChars
        });

        await saveData();
        groupModal.classList.remove('visible');
        renderGroupsList();
        showToast('群组已创建');
    });

    feedContent?.addEventListener('click', (e) => {
        // <label> 会把点击再转发一次给隐藏的 .check，忽略这次重复 click，避免点赞被切换两次
        if (e.target.matches && e.target.matches('.like-wrapper input.check')) return;
        // 点击外部才关，点在 popup 内部不关
        if (!e.target.closest('.community-moment-action-popup')) {
            document.querySelectorAll('.community-moment-action-popup.show').forEach(p => p.classList.remove('show'));
        }

        const actionBtn = e.target.closest('.community-moment-action-btn');
        if (actionBtn) {
            e.stopPropagation();
            const popup = actionBtn.nextElementSibling;
            if (popup) popup.classList.toggle('show');
            return;
        }

        const likeBtn = e.target.closest('.community-moment-action-item.like, .community-moment-action-popup .like-wrapper, .community-moment-action-popup .container');
        if (likeBtn) {
            e.stopPropagation();
            const popup = e.target.closest('.community-moment-action-popup');
            const momentItem = e.target.closest('.community-moment-item') || popup?.closest('.community-moment-item');
            const momentId = momentItem?.dataset.id;
            if (momentId) toggleCommunityLike(momentId);
            return;
        }

        const commentBtn = e.target.closest('.community-moment-action-item.comment');
        if (commentBtn) {
            e.stopPropagation();
            currentCommentMomentId = commentBtn.closest('.community-moment-item').dataset.id;
            currentCommentReplyTo = null;
            commentInput.placeholder = '评论';
            commentInputArea.style.display = 'flex';
            commentInput.focus();
            return;
        }

        const singleComment = e.target.closest('.community-moment-comment');
        if (singleComment) {
            e.stopPropagation();
            const author = singleComment.querySelector('.community-moment-comment-name')?.textContent;
            const userInfo = getCommunityUserInfo();
            if (author && author !== userInfo.name) {
                currentCommentMomentId = singleComment.closest('.community-moment-item').dataset.id;
                currentCommentReplyTo = author;
                commentInput.placeholder = `回复 ${author}:`;
                commentInputArea.style.display = 'flex';
                commentInput.focus();
            }
            return;
        }
    });

    phoneScreen?.addEventListener('click', (e) => {
        if (!e.target.closest('.community-moment-action-btn') && !e.target.closest('.community-moment-action-popup')) {
            document.querySelectorAll('.community-moment-action-popup.show').forEach(p => p.classList.remove('show'));
        }
        if (!e.target.closest('.community-comment-input-area') && !e.target.closest('.community-moment-action-item.comment')) {
            commentInputArea.style.display = 'none';
        }
    });

    const sendComment = async () => {
        const text = commentInput.value.trim();
        if (text && currentCommentMomentId) {
            const userInfo = getCommunityUserInfo();
            const moment = db.communityMoments.find(m => m.id === currentCommentMomentId);
            if (!moment) return;

            if (!moment.comments) moment.comments = [];
            moment.comments.push({
                id: `cmt_${Date.now()}`,
                author: userInfo.name,
                content: text,
                timestamp: Date.now(),
                replyTo: currentCommentReplyTo || null
            });

            await saveData();
            commentInput.value = '';
            commentInputArea.style.display = 'none';
            currentCommentMomentId = null;
            currentCommentReplyTo = null;
            commentInput.placeholder = '评论';
            renderCommunityFeed();

            scheduleCharacterReply(moment);
        }
    };

    commentSendBtn?.addEventListener('click', sendComment);
    commentInput?.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        sendComment();
    });

    function renderGroupsList() {
        if (!groupsList) return;
        const groups = db.communityGroups || [];
        const groupsSummary = document.getElementById('community-groups-summary');
        if (groupsSummary) groupsSummary.textContent = `${groups.length} 组`;
        if (groups.length === 0) {
            groupsList.innerHTML = '<div class="cs-empty cs-groups-empty">暂无群组</div>';
            return;
        }

        let html = '';
        groups.forEach(group => {
            const charNames = group.charIds.map(id => {
                const char = db.characters.find(c => c.id === id);
                return char ? ((char.remarkName && char.remarkName.trim()) || char.realName || char.name) : '';
            }).filter(Boolean).join('、');

            html += `
                <div class="community-group-item" data-group-id="${group.id}">
                    <span class="community-group-name">${group.name}</span>
                    <span class="community-group-chars">${charNames}</span>
                    <button class="community-group-delete" data-group-id="${group.id}">&times;</button>
                </div>`;
        });
        groupsList.innerHTML = html;

        groupsList.querySelectorAll('.community-group-delete').forEach(btn => {
            btn.addEventListener('click', async () => {
                const groupId = btn.dataset.groupId;
                db.communityGroups = (db.communityGroups || []).filter(g => g.id !== groupId);
                await saveData();
                renderGroupsList();
            });
        });
    }

    function renderGroupCharList(selectedIds = []) {
        if (!groupCharList) return;
        const chars = db.characters || [];
        if (chars.length === 0) {
            groupCharList.innerHTML = '<div style="padding: 20px; text-align: center; color: #999;">暂无角色</div>';
            return;
        }

        let html = '';
        chars.forEach(char => {
            const name = (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
            const checked = selectedIds.includes(char.id) ? 'checked' : '';
            html += `
                <label class="community-group-char-item">
                    <img loading="lazy" decoding="async" src="${char.avatar || ''}" alt="">
                    <span>${name}</span>
                    <input type="checkbox" value="${char.id}" ${checked}>
                </label>`;
        });
        groupCharList.innerHTML = html;
    }
}

async function toggleCommunityLike(momentId) {
    const moment = db.communityMoments.find(m => m.id === momentId);
    if (!moment) return;
    if (!moment.likes) moment.likes = [];

    const userInfo = getCommunityUserInfo();
    const idx = moment.likes.indexOf(userInfo.name);
    if (idx >= 0) {
        moment.likes.splice(idx, 1);
    } else {
        moment.likes.push(userInfo.name);
    }

    await saveData();
    renderCommunityFeed();
}

function updateCommunityIntervalSummary() {
    const masterEl = document.getElementById('community-auto-post-toggle');
    const intervalEl = document.getElementById('community-post-interval');
    const sum = document.getElementById('community-interval-summary');
    if (!sum) return;
    if (masterEl && !masterEl.checked) {
        sum.textContent = '已关闭';
        return;
    }
    let intervalMin = parseInt(intervalEl?.value, 10);
    if (!Number.isFinite(intervalMin)) intervalMin = 90;
    intervalMin = Math.min(1440, Math.max(5, intervalMin));
    sum.textContent = `${intervalMin} 分钟`;
}

function updateCommunitySettingsCounts() {
    const chars = db.characters || [];
    const items = document.querySelectorAll('#community-settings-list .community-setting-item');
    let total = chars.length;
    let onCount = 0;
    if (items.length > 0) {
        // 以页面上的开关状态为准（未点保存前也能实时更新分类数量）
        total = items.length;
        items.forEach(item => {
            const cb = item.querySelector('.cs-main > .community-setting-toggle input');
            const enabled = cb ? cb.checked : item.dataset.enabled !== '0';
            if (enabled) onCount++;
        });
    } else {
        chars.forEach(c => { if ((c.communitySettings || {}).enabled !== false) onCount++; });
    }
    const offCount = Math.max(0, total - onCount);
    const labels = { all: `全部 ${total}`, on: `已开启 ${onCount}`, off: `已关闭 ${offCount}` };
    document.querySelectorAll('#community-character-filters .cs-filter-chip').forEach(btn => {
        const k = btn.dataset.filter;
        if (labels[k]) btn.textContent = labels[k];
    });
    const sum = document.getElementById('community-chars-summary');
    if (sum) sum.textContent = `${total} 位 · 开启 ${onCount}`;
}

function applyCommunityCharacterFilter() {
    const list = document.getElementById('community-settings-list');
    if (!list) return;
    const activeBtn = document.querySelector('#community-character-filters .cs-filter-chip.active');
    const filter = activeBtn ? activeBtn.dataset.filter : 'all';
    const keyword = (document.getElementById('community-character-search')?.value || '').trim().toLowerCase();
    let shown = 0;
    const items = list.querySelectorAll('.community-setting-item');
    let firstShown = true;
    items.forEach(item => {
        const name = (item.dataset.name || item.querySelector('.community-setting-name')?.textContent || '').toLowerCase();
        const enabled = item.dataset.enabled !== '0';
        const matchKeyword = !keyword || name.includes(keyword);
        const matchFilter = filter === 'all' || (filter === 'on' && enabled) || (filter === 'off' && !enabled);
        const show = matchKeyword && matchFilter;
        item.style.display = show ? '' : 'none';
        item.classList.toggle('cs-first-visible', show && firstShown);
        if (show) { shown++; firstShown = false; }
    });
    const empty = document.getElementById('community-character-empty');
    if (empty) {
        empty.style.display = (items.length > 0 && shown === 0) ? 'block' : 'none';
    }
}

function renderCommunitySettings() {
    const list = document.getElementById('community-settings-list');
    if (!list) return;

    const showProfileToggle = document.getElementById('community-show-profile-toggle');
    if (showProfileToggle) {
        showProfileToggle.checked = db.communitySettings?.showProfile !== false;
    }

    const syncCommentToggle = document.getElementById('community-sync-comment-toggle');
    if (syncCommentToggle) {
        syncCommentToggle.checked = db.communitySettings?.syncComment === true;
    }

    const autoPostToggle = document.getElementById('community-auto-post-toggle');
    if (autoPostToggle) autoPostToggle.checked = db.communitySettings?.autoPostEnabled === true;
    const postIntervalEl = document.getElementById('community-post-interval');
    if (postIntervalEl) postIntervalEl.value = communityIntInRange(db.communitySettings?.postIntervalMin, 90, 5, 1440);
    const perPulseEl = document.getElementById('community-posts-per-pulse');
    if (perPulseEl) perPulseEl.value = communityIntInRange(db.communitySettings?.postsPerPulse, 1, 1, 3);
    const requestModeEl = document.getElementById('community-post-request-mode');
    if (requestModeEl) requestModeEl.value = db.communitySettings?.postRequestMode === 'separate' ? 'separate' : 'batch';
    const quietStartEl = document.getElementById('community-quiet-start');
    if (quietStartEl) quietStartEl.value = communityIntInRange(db.communitySettings?.quietStart, 1, 0, 23);
    const quietEndEl = document.getElementById('community-quiet-end');
    if (quietEndEl) quietEndEl.value = communityIntInRange(db.communitySettings?.quietEnd, 7, 0, 23);
    const catchUpEl = document.getElementById('community-catch-up-toggle');
    if (catchUpEl) catchUpEl.checked = db.communitySettings?.catchUp === true;
    const cloudRelayEl = document.getElementById('community-cloud-relay-toggle');
    if (cloudRelayEl) cloudRelayEl.checked = db.communitySettings?.cloudRelay === true;
    updateCommunityIntervalSummary();
    updateCommunitySettingsCounts();

    const chars = db.characters || [];
    if (chars.length === 0) {
        list.innerHTML = '<div class="cs-empty">暂无角色</div>';
        applyCommunityCharacterFilter();
        return;
    }

    let html = '';
    chars.forEach(char => {
        const name = (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
        const safeName = String(name).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const settings = char.communitySettings || {};
        const enabled = settings.enabled !== false;
        const allowComment = settings.allowComment !== false;
        const replyMin = communityIntervalMinutes(settings.replyIntervalMin, 5);
        const replyMax = communityIntervalMinutes(settings.replyIntervalMax, 15);
        
        html += `
            <div class="community-setting-item ${enabled ? '' : 'is-off'}" data-char-id="${char.id}" data-name="${safeName}" data-enabled="${enabled ? '1' : '0'}">
                <div class="cs-main">
                    <img loading="lazy" decoding="async" src="${char.avatar || ''}" class="community-setting-avatar" alt="">
                    <div class="community-setting-info">
                        <div class="community-setting-name">${name}</div>
                    </div>
                    <label class="community-setting-toggle">
                        <input type="checkbox" ${enabled ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                    <button type="button" class="cs-expand-btn" aria-label="展开角色设置" aria-expanded="false"><span></span></button>
                </div>

                <div class="cs-sub">
                    <div class="cs-row">
                        <span class="cs-row-label">允许评论</span>
                        <label class="community-setting-toggle mini">
                            <input type="checkbox" class="community-allow-comment-toggle" ${allowComment ? 'checked' : ''}>
                            <span class="toggle-slider"></span>
                        </label>
                    </div>
                    <div class="cs-row">
                        <span class="cs-row-label">回复间隔（分钟）</span>
                        <div class="community-reply-timing">
                            <input type="number" class="community-reply-min" min="0" max="60" value="${replyMin}" placeholder="最小">
                            <span>~</span>
                            <input type="number" class="community-reply-max" min="0" max="60" value="${replyMax}" placeholder="最大">
                        </div>
                    </div>
                </div>
            </div>`;
    });

    list.innerHTML = html;

    // 点击角色卡（开关以外区域）或右侧箭头展开 / 收起详细设置
    list.querySelectorAll('.community-setting-item').forEach(item => {
        const main = item.querySelector('.cs-main');
        const btn = item.querySelector('.cs-expand-btn');
        const setOpen = (open) => {
            item.classList.toggle('is-open', open);
            if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        main?.addEventListener('click', (e) => {
            if (e.target.closest('.community-setting-toggle') || e.target.closest('.cs-expand-btn')) return;
            setOpen(!item.classList.contains('is-open'));
        });
        btn?.addEventListener('click', (e) => {
            e.stopPropagation();
            setOpen(!item.classList.contains('is-open'));
        });
    });

    // 只有总开关（cs-main 里的）才更新状态文案、启用计数和筛选结果
    list.querySelectorAll('.cs-main > .community-setting-toggle input').forEach(toggle => {
        toggle.addEventListener('change', () => {
            const item = toggle.closest('.community-setting-item');
            const statusEl = item.querySelector('.community-setting-status');
            if (statusEl) statusEl.textContent = toggle.checked ? '已开启自动发动态' : '已关闭';
            item.classList.toggle('is-off', !toggle.checked);
            item.dataset.enabled = toggle.checked ? '1' : '0';
            updateCommunitySettingsCounts();
            applyCommunityCharacterFilter();
        });
    });

    applyCommunityCharacterFilter();
}
function communityCharDisplayName(char) {
    return (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
}

function communityClipText(raw, maxLen) {
    const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!s) return '';
    return s.length > maxLen ? s.slice(0, maxLen) + '…' : s;
}

function communityPostAgoLabel(ts, now) {
    const diff = Math.max(0, now - ts);
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
    if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';
    const d = new Date(ts);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function communityPostNowLabel(ts) {
    const d = new Date(ts);
    const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const h = d.getHours();
    const period = h < 5 ? '凌晨' : h < 9 ? '早上' : h < 12 ? '上午' : h < 14 ? '中午' : h < 18 ? '下午' : h < 23 ? '晚上' : '深夜';
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${week} ${hh}:${mm}（${period}）`;
}

function communityHistoryText(m) {
    if (!m || m.isContextDisabled) return '';
    if (m.role !== 'user' && m.role !== 'assistant') return '';
    const text = String(m.content == null ? '' : m.content).trim();
    if (!text || text.startsWith('[system-display:')) return '';
    return text;
}

function communityBuildMomentBlock(char, userInfo, targetTs) {
    const charName = communityCharDisplayName(char);
    const persona = communityClipText(char.persona || char.description || '无', 2200);
    let world = '';
    try {
        if (typeof wbRunForChat === 'function' && typeof wbBlocksText === 'function') {
            world = communityClipText(wbBlocksText(wbRunForChat(char, 'all', [], 0, { static: true })), 1800);
        }
    } catch (e) { world = ''; }

    const history = Array.isArray(char.history) ? char.history.slice(-40) : [];
    const textMsgs = history.map(m => ({ m, text: communityHistoryText(m) })).filter(x => x.text);
    const recentMsgs = textMsgs.slice(-12);
    const chatTail = recentMsgs.map(x => `${x.m.role === 'assistant' ? charName : userInfo.name}：${communityClipText(x.text, 160)}`).join('\n');
    const voice = recentMsgs.filter(x => x.m.role === 'assistant').slice(-8)
        .map(x => '- ' + communityClipText(x.text, 100)).join('\n');

    const allPosts = (db.communityMoments || [])
        .filter(m => m && m.authorType === 'character' && m.authorId === char.id && String(m.content || '').trim() && Number(m.timestamp) <= targetTs)
        .sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
    const recentPosts = allPosts.slice(0, 5)
        .map(m => `- (${communityPostAgoLabel(Number(m.timestamp), targetTs)}${m.visibility === 'private' ? `，仅${userInfo.name}可见` : ''}) ${communityClipText(m.content, 140)}`)
        .join('\n');

    const lastPostAt = allPosts.length ? Number(allPosts[0].timestamp) : 0;
    const lastMsg = textMsgs.length ? textMsgs[textMsgs.length - 1] : null;
    const lastMsgAt = lastMsg && Number(lastMsg.m.timestamp) > 0 ? Number(lastMsg.m.timestamp) : 0;
    let chatStatus = '';
    if (!recentMsgs.length) {
        chatStatus = `还没有和${userInfo.name}的聊天记录。这条完全写你自己的生活。`;
    } else if (lastPostAt && lastMsgAt) {
        if (lastMsgAt > lastPostAt) {
            chatStatus = `上次发动态后你又和${userInfo.name}聊过（最近一条 ${communityPostAgoLabel(lastMsgAt, targetTs)}）。可以自然接之前没说完的小事，也可以写你自己的生活。`;
        } else {
            chatStatus = `上次发动态后没再和${userInfo.name}聊过（最近一条 ${communityPostAgoLabel(lastMsgAt, targetTs)}）。这条写你自己的生活，不要写成回复${userInfo.name}的话。`;
        }
    } else if (lastMsgAt) {
        chatStatus = `最近和${userInfo.name}聊过（最近一条 ${communityPostAgoLabel(lastMsgAt, targetTs)}）。`;
    } else if (lastPostAt) {
        chatStatus = `上次发动态后没再和${userInfo.name}聊过。这条写你自己的生活。`;
    } else {
        chatStatus = `最近和${userInfo.name}有过聊天。`;
    }

    return {
        charName,
        persona,
        world,
        voice,
        chatTail,
        chatStatus,
        recentPosts,
        nowLabel: communityPostNowLabel(targetTs)
    };
}

function communityBuildMomentPrompt(targets, userInfo) {
    const single = targets.length === 1;
    let p = single
        ? `你是「${targets[0].charName}」本人。你刚拿起手机，准备在自己的动态里发一条——不是写角色台词，你就是这个人在打字。\n\n`
        : `请生成 ${targets.length} 条动态。每个角色都各写各的，语气、题材和角度不要互相串味。每个角色都当作自己本人刚拿起手机发动态，不是替角色写台词。\n\n`;

    p += `# 每个角色的资料\n`;
    targets.forEach((t, i) => {
        p += `=== #${i + 1}: ${t.charName} ===\n`;
        p += `[角色设定]\n${t.block.persona}\n`;
        if (t.block.world) p += `[世界观设定]\n${t.block.world}\n`;
        if (t.block.voice) {
            p += `[${t.charName}平时聊天的真实语气]\n下面是你最近真正发过的话，只用来说明你的口吻、口头禅和用词习惯，不是拿来照抄的素材：\n${t.block.voice}\n`;
        }
        if (t.block.chatTail) p += `[最近聊天片段（只作背景和语气）]\n${t.block.chatTail}\n`;
        p += `[最近聊天状态]\n${t.block.chatStatus}\n`;
        if (t.block.recentPosts) p += `[你最近发过的动态（最新在前，已经发过）]\n${t.block.recentPosts}\n`;
        p += `[现在]\n${t.block.nowLabel}\n\n`;
    });

    p += `# 任务\n写每个角色接下来的那条动态，就当他们的生活正进行到这一刻。不要重置他们的世界，接着他们现在的生活写。\n\n`;
    p += `# 连续性（最重要）\n`;
    p += `- 动态是角色真实生活的下一个片段，顺着最近的聊天、情绪和近况往前走；角色的生活比和${userInfo.name}的聊天大得多。\n`;
    p += `- 上次发动态后没再聊过时，这条写角色自己的日常，不要写成回复${userInfo.name}的话。\n`;
    p += `- 只写资料和上下文里立得住的东西，不要凭空编造大事件或没出现过的亲友。\n`;
    p += `- 角色设定决定口吻：语速、用词、口头禅、说话习惯都要像本人在打字。\n`;
    if (!single) p += `- 批量里的角色各写各的，题材、角度、语气都不要互相串味，不能像同一个人写的。\n`;

    p += `\n# 文风\n`;
    p += `- 第一人称、现在时，像角色拿着手机随手打出来的动态。可以碎片化，可以有省略号和语气词。\n`;
    p += `- 长度像真实动态：经常就一句短话，有时两三句，偶尔只有几个字或一个表情。不要每条都凑成 20~100 字的小作文，不要总结腔、鸡汤、排比、文案腔，也不要解释自己在发动态。\n`;
    p += `- 每条都要有新话题、新角度、新措辞，不能和最近发过的动态撞题、撞句、重复同一个梗；要接旧动态也得是事情真的有了新变化。\n`;
    p += `- 话题标签、表情、标点习惯只有角色本来就会用才用。\n\n`;

    p += `# 关于${userInfo.name}\n`;
    p += `- ${userInfo.name}可以偶尔自然出现（一个“某人”、一个代词、一句只有你们懂的梗），但别每条都围着TA转、每条都硬提TA。\n`;
    p += `- audience 只能是 "public" 或 "user_only"：\n`;
    p += `  · 大部分动态是 "public"，给所有人看。\n`;
    p += `  · 只有大约 10~20% 才适合 "user_only"——只敢让${userInfo.name}一个人看到、绝对不会公开发出来的真心话、吃醋、想念、脆弱或占有欲，并且要直接提到或对TA说。\n`;
    p += `  · 普通的天气、吃饭、累了、泛泛的心情不算 user_only，一律写 "public"。\n\n`;

    p += `# 输出\n只输出 JSON 数组，不要任何解释或 markdown 代码块。\n格式：\n[{"name":"角色名","text":"动态正文","audience":"public|user_only"}]\n每个角色恰好一条，name 必须和上面的角色名一致。`;
    return p;
}

function communityParseMomentItems(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    const fence = s.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/i);
    if (fence) s = fence[1].trim();
    const unwrap = (v) => {
        if (Array.isArray(v)) return v;
        if (v && typeof v === 'object') {
            if (Array.isArray(v.posts)) return v.posts;
            if (Array.isArray(v.moments)) return v.moments;
            if (v.text || v.content) return [v];
        }
        return null;
    };
    try {
        const parsed = unwrap(JSON.parse(s));
        if (parsed) return parsed;
    } catch (e) { /* fall through */ }
    try {
        const arr = s.match(/\[[\s\S]*\]/);
        if (arr) {
            const parsed = unwrap(JSON.parse(arr[0]));
            if (parsed) return parsed;
        }
    } catch (e) { /* fall through */ }
    const objs = s.match(/\{[\s\S]*?"(?:text|content)"\s*:\s*"[\s\S]*?"\s*[\s\S]*?\}/g);
    if (objs) {
        const out = [];
        objs.forEach(o => { try { out.push(JSON.parse(o)); } catch (e) { /* ignore */ } });
        if (out.length) return out;
    }
    return null;
}

function communityMapMomentItems(targets, items) {
    const out = [];
    const used = new Set();
    (items || []).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const text = String(item.text ?? item.content ?? '').trim();
        if (!text) return;
        const nm = String(item.name == null ? '' : item.name).trim();
        let idx = -1;
        if (nm) {
            idx = targets.findIndex((t, i) => !used.has(i) && t.charName === nm);
            if (idx < 0) idx = targets.findIndex((t, i) => !used.has(i) && t.charName.toLowerCase() === nm.toLowerCase());
        }
        if (idx < 0) idx = targets.findIndex((t, i) => !used.has(i));
        if (idx < 0) return;
        used.add(idx);
        const aud = String(item.audience == null ? '' : item.audience).trim().toLowerCase();
        out.push({
            target: targets[idx],
            text: text.replace(/^["'「『\s]+|["'」』\s]+$/g, '').trim().slice(0, 600),
            audience: (aud === 'user_only' || aud === 'private' || aud === 'useronly') ? 'user_only' : 'public'
        });
    });
    return out.filter(x => x.text);
}

async function communityGenerateMomentsForTargets(targets, options = {}) {
    if (!targets || !targets.length) return [];
    const apiConfig = options.apiConfig || resolveAuxiliaryApiConfig('peek');
    if (!apiConfig || !apiConfig.url || !apiConfig.key || !apiConfig.model) {
        if (!options.silent) showToast('请先在"api"应用中完成设置！');
        return [];
    }
    const userInfo = getCommunityUserInfo();
    const mode = (db.communitySettings || {}).postRequestMode === 'separate' ? 'separate' : 'batch';
    const enriched = targets.map(t => {
        const ts = Number.isFinite(Number(t.timestamp)) && Number(t.timestamp) > 0 ? Number(t.timestamp) : Date.now();
        const charName = communityCharDisplayName(t.char);
        return {
            char: t.char,
            charName,
            timestamp: ts,
            block: communityBuildMomentBlock(t.char, userInfo, ts)
        };
    });
    const groups = mode === 'separate' ? enriched.map(t => [t]) : [enriched];
    const allAdded = [];

    for (const group of groups) {
        try {
            const prompt = communityBuildMomentPrompt(group, userInfo);
            const userMsg = group.length === 1 ? '写这条动态。只输出 JSON 数组。' : `写这 ${group.length} 条动态。只输出 JSON 数组。`;
            const { requestBody, endpoint, headers } = buildChatApiRequest(
                apiConfig,
                [{ role: 'system', content: prompt }, { role: 'user', content: userMsg }],
                { temperature: 0.92, topP: 0.95 }
            );
            const raw = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
            const items = communityParseMomentItems(raw);
            const mapped = communityMapMomentItems(group, items);
            if (!mapped.length) throw new Error('invalid moment JSON');

            if (!db.communityMoments) db.communityMoments = [];
            const added = [];
            mapped.forEach(entry => {
                const target = entry.target;
                const moment = {
                    id: `cm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    authorType: 'character',
                    authorId: target.char.id,
                    authorName: target.charName,
                    authorAvatar: target.char.avatar || '',
                    content: entry.text,
                    images: [],
                    likes: [],
                    comments: [],
                    timestamp: target.timestamp,
                    visibility: entry.audience === 'user_only' ? 'private' : 'public',
                    partialChars: []
                };
                db.communityMoments.push(moment);
                added.push(moment);
            });
            if (!added.length) continue;
            await saveData();
            renderCommunityFeed();
            added.forEach(m => showToast(`${m.authorName} 发了一条动态`));
            added.forEach(m => {
                if (m.visibility !== 'private') {
                    try { scheduleCharacterReactions(m); } catch (e) { /* ignore */ }
                }
            });
            allAdded.push(...added);
        } catch (err) {
            console.error('Generate character moment error:', err);
            if (!options.silent) showToast('动态生成失败');
        }
    }
    return allAdded;
}

async function generateCharacterMoment(options = {}) {
    const { specificCharId = null, silent = false, timestamp = null } = options;
    const chars = db.characters || [];
    if (chars.length === 0) {
        if (!silent) showToast('暂无角色');
        return;
    }

    let targetChar;
    if (specificCharId) {
        targetChar = chars.find(c => c.id === specificCharId);
    } else {
        const eligible = chars.filter(c => {
            const s = c.communitySettings || {};
            return s.enabled !== false;
        });
        if (eligible.length === 0) {
            if (!silent) showToast('没有开启自动发动态的角色');
            return;
        }
        targetChar = eligible[Math.floor(Math.random() * eligible.length)];
    }

    if (!targetChar) {
        if (!silent) showToast('找不到角色');
        return;
    }

    const apiConfig = resolveAuxiliaryApiConfig('peek');
    if (!apiConfig.url || !apiConfig.key || !apiConfig.model) {
        if (!silent) showToast('请先在"api"应用中完成设置！');
        return;
    }

    const momentTime = Number.isFinite(Number(timestamp)) && Number(timestamp) > 0 ? Number(timestamp) : Date.now();
    await communityGenerateMomentsForTargets([{ char: targetChar, timestamp: momentTime }], { silent, apiConfig });
}

const COMMUNITY_AUTO_POST_INITIAL_DELAY_MS = 20 * 1000;
const COMMUNITY_AUTO_POST_TICK_MS = 60 * 1000;

function communityIntInRange(raw, fallback, min, max) {
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function communityAutoPostIntervalMinutes(settings) {
    return Math.max(5, Number(settings?.postIntervalMin) || 90);
}

/* 平均间隔上下浮动 40%：90 分钟 → 约 54~126 分钟 */
function communityAutoPostDelayMs(intervalMs) {
    return Math.round(intervalMs * (0.6 + 0.8 * Math.random()));
}

function communityIsQuietHour(settings, now) {
    const hour = new Date(now).getHours();
    const start = Number(settings?.quietStart ?? 1);
    const end = Number(settings?.quietEnd ?? 7);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    const s = ((Math.trunc(start) % 24) + 24) % 24;
    const e = ((Math.trunc(end) % 24) + 24) % 24;
    if (s === e) return false;
    return s < e ? (hour >= s && hour < e) : (hour >= s || hour < e);
}

let autoPostTimerId = null;
let autoPostTimerSeq = 0;
let autoPostPulseBusy = false;

/* 开着自动发动态的角色 */
function communityAutoPostEligible() {
    return (db.characters || []).filter(c => (c.communitySettings || {}).enabled !== false);
}

/* 自动发动态心跳：查静默时段 / 到期 / 补课，一次最多发 N 条，时间戳自动散开 */
async function communityAutoPostPulse(now = Date.now()) {
    const settings = db.communitySettings || {};
    if (settings.autoPostEnabled !== true) return null;
    if (settings.cloudRelay === true) return null;
    if (communityIsQuietHour(settings, now)) return null;
    const eligible = communityAutoPostEligible();
    if (eligible.length === 0) return null;

    const intervalMs = communityAutoPostIntervalMinutes(settings) * 60 * 1000;
    const lastPostAt = Number(settings.autoPostLastAt) || 0;
    const elapsed = now - lastPostAt;
    if (lastPostAt !== 0 && elapsed < communityAutoPostDelayMs(intervalMs)) return null;

    const perPulse = communityIntInRange(settings.postsPerPulse, 1, 1, 3);
    const catchUp = settings.catchUp === true;
    const backlog = lastPostAt === 0 ? 1 : Math.floor(elapsed / intervalMs);
    const count = Math.min(perPulse, Math.max(1, catchUp ? backlog : 1), 3, eligible.length);
    if (count <= 0) return null;

    const chosen = [...eligible].sort(() => Math.random() - 0.5).slice(0, count);
    const spreadStepMs = lastPostAt === 0
        ? 15 * 60 * 1000
        : Math.min(3 * 60 * 60 * 1000, Math.max(5 * 60 * 1000, Math.floor(elapsed / Math.max(1, count))));

    settings.autoPostLastAt = now;
    await saveData();

    const targets = chosen.map((char, i) => ({
        char,
        timestamp: lastPostAt === 0 ? now : now - (chosen.length - 1 - i) * spreadStepMs
    }));
    await communityGenerateMomentsForTargets(targets, { silent: true });
    return { count: chosen.length, charIds: chosen.map(c => c.id), spreadStepMs };
}

/* 云端后台发动态：把当前自动发动态设置和角色上下文同步给 Cloudflare Worker；
   Worker 按同样节律生成并推 Bark，App 下次打开再把云端动态拉回来入库。 */
function communityCloudRelayActive() {
    const s = db.communitySettings || {};
    return s.autoPostEnabled === true && s.cloudRelay === true;
}

function communityBuildCloudMomentsSnapshot() {
    if (typeof db === 'undefined' || !db) return null;
    const s = db.communitySettings || {};
    const userInfo = getCommunityUserInfo();
    const now = Date.now();
    const chars = communityAutoPostEligible().map(char => {
        const block = communityBuildMomentBlock(char, userInfo, now);
        const recentPosts = (db.communityMoments || [])
            .filter(m => m && m.authorType === 'character' && m.authorId === char.id && String(m.content || '').trim())
            .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
            .slice(0, 5)
            .map(m => ({
                text: communityClipText(m.content, 140),
                timestamp: Number(m.timestamp) || 0,
                visibility: m.visibility === 'private' ? 'user_only' : 'public'
            }));
        return {
            id: char.id,
            name: block.charName,
            persona: block.persona,
            world: block.world,
            voice: block.voice,
            chatTail: block.chatTail,
            chatStatus: block.chatStatus,
            recentPosts
        };
    });
    return {
        enabled: s.autoPostEnabled === true && s.cloudRelay === true,
        intervalMin: communityAutoPostIntervalMinutes(s),
        postsPerPulse: communityIntInRange(s.postsPerPulse, 1, 1, 3),
        requestMode: s.postRequestMode === 'separate' ? 'separate' : 'batch',
        quietStart: communityIntInRange(s.quietStart, 1, 0, 23),
        quietEnd: communityIntInRange(s.quietEnd, 7, 0, 23),
        catchUp: s.catchUp === true,
        lastPostAt: Number(s.autoPostLastAt) || 0,
        userInfo: { name: userInfo.name || '我' },
        chars
    };
}

function communityApplyCloudMoments(items) {
    if (!Array.isArray(items) || !items.length) return 0;
    if (!db.communityMoments) db.communityMoments = [];
    const existingIds = new Set(db.communityMoments.map(m => m && m.id).filter(Boolean));
    const existingCloudIds = new Set(db.communityMoments.map(m => m && m.cloudId).filter(Boolean));
    const added = [];
    items.forEach(item => {
        if (!item || typeof item !== 'object') return;
        const cloudId = String(item.id || '').trim();
        const text = String(item.text ?? item.content ?? '').trim();
        if (!cloudId || !text) return;
        const momentId = 'cm_' + cloudId;
        if (existingIds.has(momentId) || existingCloudIds.has(cloudId)) return;
        const char = (db.characters || []).find(c => c.id === item.charId);
        const authorName = char ? communityCharDisplayName(char) : (String(item.charName || '').trim() || '角色');
        const aud = String(item.audience || '').trim().toLowerCase();
        const moment = {
            id: momentId,
            cloudId,
            authorType: 'character',
            authorId: item.charId || (char && char.id) || '',
            authorName,
            authorAvatar: (char && char.avatar) || '',
            content: text.slice(0, 600),
            images: [],
            likes: [],
            comments: [],
            timestamp: Number(item.timestamp) || Date.now(),
            visibility: (aud === 'user_only' || aud === 'private' || aud === 'useronly') ? 'private' : 'public',
            partialChars: [],
            cloudOffline: true
        };
        db.communityMoments.push(moment);
        existingIds.add(momentId);
        existingCloudIds.add(cloudId);
        added.push(moment);
    });
    if (!added.length) return 0;
    if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
    if (typeof renderCommunityFeed === 'function') renderCommunityFeed();
    added.forEach(m => {
        if (typeof showToast === 'function') showToast(`${m.authorName} 发了一条动态`);
    });
    added.forEach(m => {
        if (m.visibility !== 'private') {
            try { scheduleCharacterReactions(m); } catch (e) { /* ignore */ }
        }
    });
    return added.length;
}

/* 自动发动态的闹钟：启动约 20 秒后先查一次，之后每 60 秒查一次；关掉网页也不影响，重开接着算 */
function startAutoPostTimer() {
    const seq = ++autoPostTimerSeq;
    if (autoPostTimerId) {
        clearTimeout(autoPostTimerId);
        autoPostTimerId = null;
    }

    const settings = db.communitySettings || {};
    if (settings.autoPostEnabled !== true) return;
    if (settings.cloudRelay === true) return;

    const arm = (delay) => {
        autoPostTimerId = setTimeout(async () => {
            if (seq !== autoPostTimerSeq) return;
            autoPostTimerId = null;
            if ((db.communitySettings || {}).autoPostEnabled !== true) return;
            if (!autoPostPulseBusy) {
                autoPostPulseBusy = true;
                try {
                    await communityAutoPostPulse(Date.now());
                } catch (err) {
                    console.error('Auto post pulse error:', err);
                } finally {
                    autoPostPulseBusy = false;
                }
            }
            if (seq !== autoPostTimerSeq) return;
            if ((db.communitySettings || {}).autoPostEnabled === true) arm(COMMUNITY_AUTO_POST_TICK_MS);
        }, delay);
    };

    arm(COMMUNITY_AUTO_POST_INITIAL_DELAY_MS);
}

async function scheduleCharacterReply(originalMoment) {
    if (!originalMoment) return;

    const apiConfig = resolveAuxiliaryApiConfig('peek');
    let { url, key, model } = apiConfig;
    if (!url || !key || !model) return;
    if (url.endsWith('/')) url = url.slice(0, -1);

    let responders = [];

    if (originalMoment.authorType === 'character') {
        const authorChar = db.characters.find(c => c.id === originalMoment.authorId);
        if (authorChar) responders.push(authorChar);
    } else {
        const eligible = getEligibleCharsForMoment(originalMoment);
        responders = eligible.filter(c => {
            const s = c.communitySettings || {};
            return s.allowComment !== false;
        });
    }

    if (responders.length === 0) return;

    const delay = (5 + Math.random() * 10) * 1000;

    setTimeout(async () => {
        try {
            const fresh = db.communityMoments.find(m => m.id === originalMoment.id);
            if (!fresh) return;

            const lastComment = fresh.comments[fresh.comments.length - 1];
            if (!lastComment || lastComment.author !== getCommunityUserInfo().name) return;

            const responder = responders[Math.floor(Math.random() * responders.length)];
            const responderName = (responder.remarkName && responder.remarkName.trim()) || responder.realName || responder.name;
            const persona = responder.persona || responder.description || '无';

            const worldBookContent = (typeof wbRunForChat === 'function') ? wbBlocksText(wbRunForChat(responder, 'all', [], 0, { static: true })) : '';

            const replyToName = lastComment.replyTo || originalMoment.authorName;

            const prompt = `你是一个角色扮演助手。角色"${responderName}"看到一条朋友圈互动：

动态内容："${fresh.content}"
动态作者：${originalMoment.authorName}
最新评论：${lastComment.author} 说："${lastComment.content}"${lastComment.replyTo ? `（回复 ${lastComment.replyTo}）` : ''}

角色"${responderName}"的设定：${persona}
${worldBookContent ? `世界观设定：${worldBookContent}` : ''}

请以"${responderName}"的身份写一条简短的回复评论（10-30字），要符合角色性格和世界观设定。只输出评论内容本身。`;

            const cfg = resolveAuxiliaryApiConfig('peek');
            const { requestBody, endpoint, headers } = buildChatApiRequest(
                cfg,
                [{ role: 'user', content: prompt }],
                { temperature: 0.85 }
            );

            const contentStr = await fetchAiResponse(cfg, requestBody, headers, endpoint);
            const cleanComment = contentStr.replace(/^["'「『\s]+|["'」』\s]+$/g, '').trim();

            if (!fresh.comments) fresh.comments = [];
            fresh.comments.push({
                id: `cmt_${Date.now()}`,
                author: responderName,
                content: cleanComment,
                timestamp: Date.now(),
                replyTo: lastComment.author
            });

            await saveData();
            renderCommunityFeed();
        } catch (err) {
            console.error('Character reply error:', err);
        }
    }, delay);
}

function renderPartialCharList(selectedIds) {
    const partialList = document.getElementById('community-partial-list');
    if (!partialList) return;

    const chars = db.characters || [];
    if (chars.length === 0) {
        partialList.innerHTML = '<div style="padding: 20px; text-align: center; color: #999;">暂无角色</div>';
        return;
    }

    let html = '';
    chars.forEach(char => {
        const name = (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
        const checked = (selectedIds || []).includes(char.id) ? 'checked' : '';
        html += `
            <label class="community-partial-item">
                <input type="checkbox" value="${char.id}" ${checked}>
                <img loading="lazy" decoding="async" src="${char.avatar || ''}" alt="">
                <span>${name}</span>
            </label>`;
    });
    partialList.innerHTML = html;

    return partialList.querySelectorAll('input[type="checkbox"]');
}

function getEligibleCharsForMoment(moment) {
    const chars = db.characters || [];
    if (moment.visibility === 'private') return [];
    if (moment.visibility === 'partial') {
        return chars.filter(c => (moment.partialChars || []).includes(c.id));
    }
    return chars;
}

/* 与作者同处至少一个群组的角色 id 集合（不含作者自己） */
function communitySameGroupCharIds(authorId) {
    const ids = new Set();
    if (!authorId) return ids;
    (db.communityGroups || []).forEach(g => {
        const members = g.charIds || [];
        if (members.includes(authorId)) members.forEach(id => ids.add(id));
    });
    ids.delete(authorId);
    return ids;
}

/* 评论间隔（分钟）。0 是合法值 = 发完动态立刻评论，不能用 || 兜成默认值 */
function communityIntervalMinutes(raw, fallback) {
    if (raw === null || raw === undefined || String(raw).trim() === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/* 某角色在这条动态上是否已经赞过/评过（按显示名或角色 id 命中都算） */
function communityMomentActed(moment, charId) {
    const char = (db.characters || []).find(c => c.id === charId);
    /* 角色已经删掉了就当作互动过，避免每次都重试 */
    if (!char) return { liked: true, commented: true };
    const name = (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
    return {
        liked: (moment.likes || []).includes(name),
        commented: (moment.comments || []).some(c => c && (c.charId === charId || c.author === name))
    };
}

/* 本页已经排过队的动态，避免恢复时和还在跑的计时器撞车 */
const communityReactLive = new Set();

/* 网页中途被划掉再进来：把还欠着的赞和评论重新计时补上 */
function communityResumeMomentReactions() {
    (db.communityMoments || []).forEach(m => {
        const plan = m.autoReact;
        if (!plan || !Array.isArray(plan.commentIds)) return;
        if (communityReactLive.has(m.id)) return;
        const pendingLike = (plan.likeIds || []).some(id => !communityMomentActed(m, id).liked);
        const pendingComment = plan.commentIds.some(id => !communityMomentActed(m, id).commented);
        if (!pendingLike && !pendingComment) return;
        scheduleCharacterReactions(m, { resume: true });
    });
}

async function scheduleCharacterReactions(moment, options) {
    const opts = options || {};
    /* 角色发的动态：只有和作者同在一个群组的角色才会来点赞评论 */
    const fromCharacter = moment.authorType === 'character';
    const charOf = id => (db.characters || []).find(c => c.id === id);
    const nameOf = c => (c.remarkName && c.remarkName.trim()) || c.realName || c.name || '角色';
    /* 间隔上下限都填 0 = 发完动态立刻互动 */
    const isZeroGap = c => {
        const s = c.communitySettings || {};
        return communityIntervalMinutes(s.replyIntervalMin, 5) === 0 && communityIntervalMinutes(s.replyIntervalMax, 15) === 0;
    };

    let likeChars = [];
    let commentChars = [];

    if (opts.resume && moment.autoReact && Array.isArray(moment.autoReact.commentIds)) {
        /* 接着上次没跑完的计划走，不重新摇人 */
        const plan = moment.autoReact;
        likeChars = (plan.likeIds || []).map(charOf).filter(Boolean)
            .filter(c => !communityMomentActed(moment, c.id).liked);
        commentChars = (plan.commentIds || []).map(charOf).filter(Boolean)
            .filter(c => !communityMomentActed(moment, c.id).commented);
    } else {
        let eligible = getEligibleCharsForMoment(moment);
        if (fromCharacter) {
            const mates = communitySameGroupCharIds(moment.authorId);
            eligible = eligible.filter(c => mates.has(c.id));
        }
        if (eligible.length === 0) return;

        /* 大部分角色点赞，留几个可以不点；不给评论的角色照样会点赞 */
        const likers = [];
        eligible.forEach(c => { if (Math.random() < 0.8) likers.push(c); });
        if (likers.length === 0) likers.push(eligible[Math.floor(Math.random() * eligible.length)]);
        likeChars = likers;
        commentChars = eligible.filter(c => (c.communitySettings || {}).allowComment !== false);

        moment.autoReact = {
            v: 1,
            likeIds: likeChars.map(c => c.id),
            commentIds: commentChars.map(c => c.id),
            plannedAt: Date.now()
        };
        saveData();
    }

    communityReactLive.add(moment.id);

    /* 已经落地的评论仍然参与后面的群内互相回复 */
    const commenters = [];
    (opts.resume && moment.autoReact ? moment.autoReact.commentIds : []).forEach(id => {
        const c = charOf(id);
        if (c && communityMomentActed(moment, id).commented) commenters.push({ char: c, charName: nameOf(c) });
    });

    /* 点赞只排时间，一次接口都不调 */
    likeChars.forEach(char => {
        const likeDelay = isZeroGap(char) ? 0 : (3 + Math.random() * 10) * 1000;
        setTimeout(async () => {
            const fresh = db.communityMoments.find(m => m.id === moment.id);
            if (!fresh) return;
            if (!fresh.likes) fresh.likes = [];
            const charName = nameOf(char);
            if (!fresh.likes.includes(charName)) {
                fresh.likes.push(charName);
                await saveData();
                renderCommunityFeed();
            }
        }, likeDelay);
    });

    if (commentChars.length === 0) return;

    /* 评论才需要调接口；没配好就先把赞点完，计划留在动态上，下次进来接着补 */
    const apiConfig = resolveAuxiliaryApiConfig('peek');
    if (!apiConfig.url || !apiConfig.key || !apiConfig.model) return;

    /* 单角色评论：独立 API 调用（关闭同时评论时用；批量解析失败时作兜底） */
    const postSingleComment = async (char) => {
        try {
            const fresh = db.communityMoments.find(m => m.id === moment.id);
            if (!fresh) return;

            const charName = (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
            const persona = char.persona || char.description || '无';

            const worldBookContent = (typeof wbRunForChat === 'function') ? wbBlocksText(wbRunForChat(char, 'all', [], 0, { static: true })) : '';

            let promptContent = `"${fresh.content}"`;
            if (fresh.images && fresh.images.length > 0) {
                promptContent += '\n（这条动态附带了图片）';
            }

            const prompt = `你是一个角色扮演助手。角色"${charName}"看到"${moment.authorName}"发了一条朋友圈：
${promptContent}

角色"${charName}"的设定：${persona}
${worldBookContent ? `世界观设定：${worldBookContent}` : ''}

请以"${charName}"的身份写一条简短的评论（10-30字），要符合角色性格和世界观设定。只输出评论内容本身。`;

            const cfg = resolveAuxiliaryApiConfig('peek');
            const { requestBody, endpoint, headers } = buildChatApiRequest(
                cfg,
                [{ role: 'user', content: prompt }],
                { temperature: 0.85 }
            );

            const contentStr = await fetchAiResponse(cfg, requestBody, headers, endpoint);
            const cleanComment = contentStr.replace(/^["'「『\s]+|["'」』\s]+$/g, '').trim();

            if (!fresh.comments) fresh.comments = [];
            if (!fresh.comments.some(c => c.author === charName)) {
                fresh.comments.push({
                    id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    author: charName,
                    content: cleanComment,
                    timestamp: Date.now(),
                    replyTo: null,
                    charId: char.id
                });
                await saveData();
                renderCommunityFeed();
                commenters.push({ char, charName });
            }
        } catch (err) {
            console.error('Character reaction comment error:', err);
        }
    };

    /* 同时评论：所有角色共用同一个随机时间点，一次 API 调用生成全部评论（省调用次数）
       角色动态强制走这条路：一批只调一次，且不逐角色回退 */
    const syncComment = (db.communitySettings && db.communitySettings.syncComment === true) || fromCharacter;

    if (syncComment && commentChars.length > 0) {
        /* 间隔填 0 的角色单独成批立刻发，其余仍共用一个随机时间点；两批各只调一次 API。
           角色动态不分批，所有人挤到同一个时间点，只发一次请求 */
        const nowChars = fromCharacter ? [] : commentChars.filter(isZeroGap);
        const laterChars = fromCharacter ? commentChars : commentChars.filter(c => !isZeroGap(c));

        const runSyncBatch = async (list) => {
            try {
                const fresh = db.communityMoments.find(m => m.id === moment.id);
                if (!fresh) return;

                let contentDesc = `"${fresh.content}"`;
                if (fresh.images && fresh.images.length > 0) {
                    contentDesc += '\n（这条动态附带了图片）';
                }

                const charBlocks = list.map((char, i) => {
                    const charName = (char.remarkName && char.remarkName.trim()) || char.realName || char.name || '角色';
                    const persona = char.persona || char.description || '无';
                    const worldBookContent = (typeof wbRunForChat === 'function') ? wbBlocksText(wbRunForChat(char, 'all', [], 0, { static: true })).slice(0, 600) : '';
                    return `${i + 1}. 角色名：${charName}\n角色设定：${persona}${worldBookContent ? `\n世界观设定：${worldBookContent}` : ''}`;
                }).join('\n\n');

                const prompt = `你是一个角色扮演助手。以下所有角色在同一时刻看到了"${moment.authorName}"发的朋友圈：
${contentDesc}

${charBlocks}

请分别以每个角色的身份各写一条简短评论（每条10-30字），要符合各自的角色性格和世界观设定。
严格按照下面的 JSON 格式输出，不要输出任何其他内容：
{"comments":[{"char":"角色名","content":"评论内容"},...]}`;

                const cfg = resolveAuxiliaryApiConfig('peek');
                const { requestBody, endpoint, headers } = buildChatApiRequest(
                    cfg,
                    [{ role: 'user', content: prompt }],
                    { temperature: 0.85 }
                );

                const contentStr = await fetchAiResponse(cfg, requestBody, headers, endpoint);

                /* 解析批量 JSON；失败则退回逐角色单独调用，保证评论不丢 */
                let batch = null;
                try {
                    const m = contentStr.match(/\{[\s\S]*\}/);
                    if (m) {
                        const obj = JSON.parse(m[0]);
                        if (obj && Array.isArray(obj.comments)) batch = obj.comments.filter(c => c && c.char && c.content);
                    }
                } catch (e) { batch = null; }

                if (!batch || batch.length === 0) {
                    if (!fromCharacter) list.forEach(char => { postSingleComment(char); });
                    return;
                }

                if (!fresh.comments) fresh.comments = [];
                let added = false;
                batch.forEach(item => {
                    const target = list.find(c => {
                        const n = (c.remarkName && c.remarkName.trim()) || c.realName || c.name || '角色';
                        return n === String(item.char).trim();
                    });
                    if (!target) return;
                    const charName = (target.remarkName && target.remarkName.trim()) || target.realName || target.name || '角色';
                    if (fresh.comments.some(c => c.author === charName)) return;
                    fresh.comments.push({
                        id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        author: charName,
                        content: String(item.content).replace(/^["'「『\s]+|["'」』\s]+$/g, '').trim(),
                        timestamp: Date.now(),
                        replyTo: null,
                        charId: target.id
                    });
                    commenters.push({ char: target, charName });
                    added = true;
                });
                if (added) {
                    await saveData();
                    renderCommunityFeed();
                }
            } catch (err) {
                console.error('Sync comment error:', err);
                if (!fromCharacter) list.forEach(char => { postSingleComment(char); });
            }
        };

        if (nowChars.length > 0) setTimeout(() => { runSyncBatch(nowChars); }, 0);
        if (laterChars.length > 0) {
            const mins = laterChars.map(c => communityIntervalMinutes((c.communitySettings || {}).replyIntervalMin, 5));
            const maxs = laterChars.map(c => communityIntervalMinutes((c.communitySettings || {}).replyIntervalMax, 15));
            const lo = Math.min(...mins), hi = Math.max(...maxs);
            setTimeout(() => { runSyncBatch(laterChars); }, (lo + Math.random() * Math.max(0, hi - lo)) * 60 * 1000);
        }
    } else {
        /* 关闭同时评论：每个角色按自己的间隔随机挑时间，各自单独调用 API */
        commentChars.forEach(char => {
            const charSettings = char.communitySettings || {};
            const replyMin = communityIntervalMinutes(charSettings.replyIntervalMin, 5);
            const replyMax = communityIntervalMinutes(charSettings.replyIntervalMax, 15);
            const commentDelay = (replyMin + Math.random() * (replyMax - replyMin)) * 60 * 1000;
            setTimeout(() => { postSingleComment(char); }, commentDelay);
        });
    }

    /* 群内互相回复：一条动态只跑一次；中途划掉网页、还没跑过的下次进来重新排上 */
    if (!(moment.autoReact && moment.autoReact.replied)) {
        setTimeout(runMomentGroupReplies, 60 * 60 * 1000);
    }

    async function runMomentGroupReplies() {
        const fresh = db.communityMoments.find(m => m.id === moment.id);
        if (!fresh || !fresh.comments) return;
        if (moment.autoReact) {
            moment.autoReact.replied = true;
            await saveData();
        }

        const groups = db.communityGroups || [];
        for (const group of groups) {
            const groupCommenters = commenters.filter(c => group.charIds.includes(c.char.id));
            if (groupCommenters.length < 2) continue;

            for (let i = 0; i < groupCommenters.length; i++) {
                for (let j = i + 1; j < groupCommenters.length; j++) {
                    if (Math.random() > 0.5) continue;

                    const commenter1 = groupCommenters[i];
                    const commenter2 = groupCommenters[j];
                    const replyDelay = isZeroGap(commenter1.char) ? (2 + Math.random() * 4) * 1000 : (1 + Math.random() * 3) * 60 * 1000;

                    setTimeout(async () => {
                        try {
                            const latest = db.communityMoments.find(m => m.id === moment.id);
                            if (!latest) return;

                            const otherComment = latest.comments.find(c => c.author === commenter2.charName);
                            if (!otherComment) return;

                            const persona = commenter1.char.persona || commenter1.char.description || '无';
                            const worldBookContent = (typeof wbRunForChat === 'function') ? wbBlocksText(wbRunForChat(commenter1.char, 'all', [], 0, { static: true })) : '';

                            const prompt = `你是一个角色扮演助手。角色"${commenter1.charName}"看到"${commenter2.charName}"在"${moment.authorName}"的朋友圈下评论：
"${otherComment.content}"

角色"${commenter1.charName}"的设定：${persona}
${worldBookContent ? `世界观设定：${worldBookContent}` : ''}

请以"${commenter1.charName}"的身份回复"${commenter2.charName}"的评论（10-30字），要符合角色性格和世界观设定。只输出回复内容本身。`;

                            const cfg = resolveAuxiliaryApiConfig('peek');
                            const { requestBody, endpoint, headers } = buildChatApiRequest(
                                cfg,
                                [{ role: 'user', content: prompt }],
                                { temperature: 0.85 }
                            );

                            const contentStr = await fetchAiResponse(cfg, requestBody, headers, endpoint);
                            const cleanReply = contentStr.replace(/^["'「『\s]+|["'」』\s]+$/g, '').trim();

                            if (!latest.comments) latest.comments = [];
                            latest.comments.push({
                                id: `cmt_${Date.now()}`,
                                author: commenter1.charName,
                                content: cleanReply,
                                timestamp: Date.now(),
                                replyTo: commenter2.charName,
                                charId: commenter1.char.id
                            });
                            await saveData();
                            renderCommunityFeed();
                        } catch (err) {
                            console.error('Group reply error:', err);
                        }
                    }, replyDelay);
                }
            }
        }
    }
}

/* =========================================
   聊天指令 → 真实动态互动
   角色在聊天里说“我去评论你那条动态”，要真的写进朋友圈，而不是只在文字里演一下
   ========================================= */

function communityMomentTimeAgo(ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    if (diff < 60 * 60 * 1000) return Math.max(1, Math.round(diff / 60000)) + '分钟前';
    if (diff < 24 * 60 * 60 * 1000) return Math.round(diff / (60 * 60 * 1000)) + '小时前';
    return Math.round(diff / (24 * 60 * 60 * 1000)) + '天前';
}

/* 某个角色能否在这条动态下留言：看不到就不能评；角色动态只有同群组的其他角色能评 */
function communityCharCanComment(moment, charId) {
    if (!moment || !charId) return true;
    if (moment.visibility === 'private') return false;
    if (moment.visibility === 'partial' && !(moment.partialChars || []).includes(charId)) return false;
    if (moment.authorType === 'character' && moment.authorId !== charId) {
        return communitySameGroupCharIds(moment.authorId).has(charId);
    }
    return true;
}

// 按“动态内容缩略”或“被评论者姓名”在真实动态里定位一条；定位不到返回 null（回退旧逻辑）
function communityFindMoment(snippet, targetName, charId) {
    const list = (db.communityMoments || []).filter(m => communityCharCanComment(m, charId));
    if (list.length === 0) return null;
    const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

    const snap = norm(snippet);
    if (snap.length >= 2) {
        // 给了缩略却没匹配上 = 角色在编造动态，不再退回到“该作者最近一条”，避免评错地方
        const hit = list
            .filter(m => {
                const body = norm(m.content);
                return body.includes(snap) || (body.length >= 4 && snap.includes(body.slice(0, 6)));
            })
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0];
        return hit || null;
    }

    const name = norm(targetName);
    if (name) {
        const mine = list
            .filter(m => {
                const who = norm(m.authorName);
                return who === name || who.includes(name) || name.includes(who);
            })
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0];
        if (mine) return mine;
    }
    return null;
}

async function communityAddMomentComment(moment, authorName, content, replyTo) {
    if (!moment || !content) return false;
    const fresh = (db.communityMoments || []).find(m => m.id === moment.id) || moment;
    if (!Array.isArray(fresh.comments)) fresh.comments = [];
    fresh.comments.push({
        id: `cmt_${Date.now()}`,
        author: authorName,
        content: content,
        timestamp: Date.now(),
        replyTo: replyTo || null
    });
    await saveData();
    if (typeof renderCommunityFeed === 'function') renderCommunityFeed();
    return true;
}

// 给提示词用的真实动态清单：只有列在这里的动态是真实存在的，评论指令的缩略必须从中摘
function communityBuildMomentsPromptBlock(character) {
    const visible = (db.communityMoments || []).filter(m => {
        if (m.visibility === 'private') return false;
        if (m.visibility === 'partial') return (m.partialChars || []).includes(character.id);
        return true;
    });
    const list = visible.slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (list.length === 0) return '';
    const userInfo = getCommunityUserInfo();
    const meLabel = userInfo.name || '我';

    const rows = list.slice(0, 8).map(m => {
        const who = m.authorType === 'user' ? meLabel : (m.authorName || '某人');
        const body = String(m.content || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        const pics = (m.images || []).length ? `（配图${(m.images || []).length}张）` : '';
        const cmts = (m.comments || []).slice(-2).map(c => `${c.author}：${String(c.content || '').slice(0, 16)}`).join('；');
        return `- ${who}·${communityMomentTimeAgo(m.timestamp)}：${body || '(只有图)'}${pics}${cmts ? `｜评论：${cmts}` : ''}`;
    });

    return `<真实动态列表>\n手机里「动态/朋友圈」真实存在这些动态（我=用户 ${meLabel}）：\n${rows.join('\n')}\n` +
        `- 当${meLabel}让你去评论某条动态，或你自己想评论时，用评论互动指令；“{动态内容缩略}”必须从上面这些真实动态里摘几个字，系统会把评论真的写进那条动态，${meLabel}在动态APP里能直接看到。\n` +
        `- 评论正文就是你要显示出来的那句话，10-30字，符合你的人设，不要在正文里再套方括号或尖括号。\n` +
        `- 上面没有的动态不要假装评论，也不要为了用指令编造动态。\n` +
        `- 角色发布的动态，只有和作者同在一个群组的角色才会去点赞评论；用户发布的动态大家都能看到。模拟评论区时不要把圈外的角色写进去。\n</真实动态列表>`;
}

window.setupCommunityModule = setupCommunityModule;
window.MieCommunityCloud = {
    buildSnapshot: communityBuildCloudMomentsSnapshot,
    applyCloudMoments: communityApplyCloudMoments,
    isActive: communityCloudRelayActive
};
