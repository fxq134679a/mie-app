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

function renderCommunityFeed() {
    const feedContainer = document.getElementById('community-feed-container');
    if (!feedContainer) return;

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
        feedContainer.innerHTML = '<div style="text-align: center; padding: 50px; color: #999;">暂无动态</div>';
        return;
    }

    const sorted = [...visibleMoments].sort((a, b) => b.timestamp - a.timestamp);
    let html = '';
    const _cuName = (getCommunityUserInfo() || {}).name || '';

    sorted.forEach(moment => {
        const showProfile = db.communitySettings?.showProfile !== false;
        const isLiked = !!(moment.likes && _cuName && moment.likes.includes(_cuName));

        let imagesHtml = '';
        if (moment.images && moment.images.length > 0) {
            const isSingle = moment.images.length === 1;
            imagesHtml = `<div class="community-moment-images ${isSingle ? 'single' : ''}">`;
            moment.images.forEach(img => {
                imagesHtml += `<img loading="lazy" decoding="async" src="${img}" class="community-moment-img" alt="配图">`;
            });
            imagesHtml += '</div>';
        }

        let likesHtml = '';
        if (moment.likes && moment.likes.length > 0) {
            likesHtml = `
                <div class="community-moment-likes">
                    <svg viewBox="0 0 24 24"><path d="M12,21.35L10.55,20.03C5.4,15.36,2,12.27,2,8.5C2,5.42,4.42,3,7.5,3c1.74,0,3.41,0.81,4.5,2.09C13.09,3.81,14.76,3,16.5,3C19.58,3,22,5.42,22,8.5c0,3.78-3.4,6.86-8.55,11.54L12,21.35z"></path></svg>
                    ${moment.likes.join(', ')}
                </div>`;
        }

        let commentsHtml = '';
        if (moment.comments && moment.comments.length > 0) {
            commentsHtml = '<div class="community-moment-comments">';
            moment.comments.forEach(c => {
                if (c.replyTo) {
                    commentsHtml += `<div class="community-moment-comment"><span class="community-moment-comment-name">${c.author}</span> 回复 <span class="community-moment-comment-name">${c.replyTo}</span>: <span class="community-moment-comment-text">${c.content}</span></div>`;
                } else {
                    commentsHtml += `<div class="community-moment-comment"><span class="community-moment-comment-name">${c.author}</span>: <span class="community-moment-comment-text">${c.content}</span></div>`;
                }
            });
            commentsHtml += '</div>';
        }

        let interactionHtml = '';
        if (likesHtml || commentsHtml) {
            interactionHtml = `<div class="community-moment-interaction">${likesHtml}${commentsHtml}</div>`;
        }

        const timeStr = formatCommunityTime(moment.timestamp);
        const lockHtml = moment.visibility === 'private'
            ? '<span class="community-moment-lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>'
            : '';

        html += `
            <div class="community-moment-item" data-id="${moment.id}">
                ${showProfile ? `<img loading="lazy" decoding="async" src="${moment.authorAvatar}" class="community-moment-avatar" alt="">` : ''}
                <div class="community-moment-main">
                    ${showProfile ? `<div class="community-moment-header"><span class="community-moment-name">${moment.authorName}</span></div>` : ''}
                    <div class="community-moment-text">${moment.content.replace(/\n/g, '<br>')}</div>
                    ${imagesHtml}
                    <div class="community-moment-footer">
                        <div class="community-moment-foot-left">
                            <span class="community-moment-time">${timeStr}</span>
                            ${lockHtml}
                        </div>
                        <div style="position: relative;">
                            <button class="community-moment-action-btn">···</button>
                            <div class="community-moment-action-popup">
                                <label class="like-wrapper community-moment-action-item like ${isLiked ? 'liked' : ''}">
                                    <input type="checkbox" class="check" ${isLiked ? 'checked' : ''} aria-hidden="true" data-ios-cb-skip>
                                    <span class="container">
                                        <svg class="icon active" viewBox="0 0 24 24"><path d="M12,21.35L10.55,20.03C5.4,15.36,2,12.27,2,8.5C2,5.42,4.42,3,7.5,3c1.74,0,3.41,0.81,4.5,2.09C13.09,3.81,14.76,3,16.5,3C19.58,3,22,5.42,22,8.5c0,3.78-3.4,6.86-8.55,11.54L12,21.35z"/></svg>
                                        <svg class="icon inactive" viewBox="0 0 24 24"><path d="M12,21.35L10.55,20.03C5.4,15.36,2,12.27,2,8.5C2,5.42,4.42,3,7.5,3c1.74,0,3.41,0.81,4.5,2.09C13.09,3.81,14.76,3,16.5,3C19.58,3,22,5.42,22,8.5c0,3.78-3.4,6.86-8.55,11.54L12,21.35z"/></svg>
                                        <span class="like-text">赞</span>
                                    </span>
                                </label>
                                <div class="community-moment-action-item comment">
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M9,22A1,1 0 0,1 8,21V18H4A2,2 0 0,1 2,16V4C2,2.89 2.9,2 4,2H20A2,2 0 0,1 22,4V16A2,2 0 0,1 20,18H13.9L10.2,21.71C10,21.9 9.75,22 9.5,22V22H9Z"></path></svg>
                                    评论
                                </div>
                            </div>
                        </div>
                    </div>
                    ${interactionHtml}
                </div>
            </div>`;
    });

    feedContainer.innerHTML = html;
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
    ['community-interval-min', 'community-interval-max'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            if (typeof updateCommunityIntervalSummary === 'function') updateCommunityIntervalSummary();
        });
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
            header.style.background = 'rgba(237,237,237,0.95)';
            header.style.borderBottom = '1px solid #d9d9d9';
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
        const intervalMin = document.getElementById('community-interval-min');
        const intervalMax = document.getElementById('community-interval-max');
        if (intervalMin) db.communitySettings.autoPostIntervalMin = parseInt(intervalMin.value) || 30;
        if (intervalMax) db.communitySettings.autoPostIntervalMax = parseInt(intervalMax.value) || 120;

        await saveData();
        settingsModal.classList.remove('visible');
        showToast('设置已保存');
        startAutoPostTimer();
        renderGroupsList();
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
    const minEl = document.getElementById('community-interval-min');
    const maxEl = document.getElementById('community-interval-max');
    const sum = document.getElementById('community-interval-summary');
    if (!sum) return;
    const min = parseInt(minEl?.value, 10) || 30;
    const max = parseInt(maxEl?.value, 10) || 120;
    sum.textContent = `${min} ~ ${max} 分钟`;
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

    const intervalMin = document.getElementById('community-interval-min');
    const intervalMax = document.getElementById('community-interval-max');
    if (intervalMin) intervalMin.value = db.communitySettings?.autoPostIntervalMin || 30;
    if (intervalMax) intervalMax.value = db.communitySettings?.autoPostIntervalMax || 120;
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
async function generateCharacterMoment(options = {}) {
    const { specificCharId = null, silent = false } = options;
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
    let { url, key, model } = apiConfig;
    if (!url || !key || !model) {
        if (!silent) showToast('请先在"api"应用中完成设置！');
        return;
    }

    if (url.endsWith('/')) url = url.slice(0, -1);

    const charName = (targetChar.remarkName && targetChar.remarkName.trim()) || targetChar.realName || targetChar.name || '角色';
    const recentHistory = (targetChar.history || []).slice(-20).map(m => m.content).join('\n');

    const systemPrompt = `你是一个角色扮演助手。请为角色"${charName}"写一条朋友圈动态。
角色设定：${targetChar.persona || targetChar.description || '无'}
最近的聊天内容：
${recentHistory}

要求：
1. 写一条符合角色性格的朋友圈动态（20-100字）
2. 内容要自然、生活化，像真人发的朋友圈
3. 可以包含心情、日常、感悟等
4. 只输出动态内容本身，不要加任何格式标记或前缀`;

    try {
        const { requestBody, endpoint, headers } = buildChatApiRequest(
            apiConfig,
            [{ role: 'user', content: systemPrompt }],
            { temperature: 0.9, topP: 0.95 }
        );

        const contentStr = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
        const cleanContent = contentStr.replace(/^["'「『\s]+|["'」』\s]+$/g, '').trim();

        if (!db.communityMoments) db.communityMoments = [];

        const moment = {
            id: `cm_${Date.now()}`,
            authorType: 'character',
            authorId: targetChar.id,
            authorName: charName,
            authorAvatar: targetChar.avatar || '',
            content: cleanContent,
            images: [],
            likes: [],
            comments: [],
            timestamp: Date.now()
        };

        db.communityMoments.push(moment);
        await saveData();
        renderCommunityFeed();
        showToast(`${charName} 发了一条动态`);
        scheduleCharacterReactions(moment);
    } catch (err) {
        console.error('Generate character moment error:', err);
        if (!silent) showToast('动态生成失败');
    }
}

let autoPostTimerId = null;

/* 开着自动发动态的角色 */
function communityAutoPostEligible() {
    return (db.characters || []).filter(c => (c.communitySettings || {}).enabled !== false);
}

/* 自动发动态的闹钟：页面一打开就排上，划掉网页再进来也会接着跑 */
function startAutoPostTimer() {
    if (autoPostTimerId) {
        clearTimeout(autoPostTimerId);
        autoPostTimerId = null;
    }

    const settings = db.communitySettings || {};
    const minMin = settings.autoPostIntervalMin || 30;
    const maxMin = settings.autoPostIntervalMax || 120;

    const delay = (minMin + Math.random() * (maxMin - minMin)) * 60 * 1000;

    autoPostTimerId = setTimeout(async () => {
        /* 没人开着就静默跳过，不弹提示 */
        if (communityAutoPostEligible().length > 0) await generateCharacterMoment({ silent: true });
        startAutoPostTimer();
    }, delay);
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
