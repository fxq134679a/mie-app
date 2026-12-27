/* ============================================================
 * X 帖子详情（评论区）：虚拟评论生成（2026-12-26）
 * ------------------------------------------------------------
 * 帖子评论区为空 / 很稀疏时，按帖子内容本地虚拟生成一批仿真评论 +
 * 楼中楼回复（头像、昵称、认证、时间、点赞/转推/浏览数、回复输入框）。
 * DOM 结构、类名、内联交互完全照搬 pp.js 的评论渲染，同时写回
 * sessionStorage.currentTweetData.comments，保证后续点赞 / 回复能接上。
 * ============================================================ */
(() => {
  if (window.__xMockComments) return;
  window.__xMockComments = true;

  const TARGET = 6;   // 一级评论至少凑到 6 条
  const YOUR_AVATAR = 'https://i.postimg.cc/pXxk1JXk/IMG-6442.jpg';

  const VERIFIED_SVG = '<svg class="tweet-verified" viewBox="0 0 24 24"><g><path d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.27 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.46 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z"></path></g></svg>';

  const P = {
    reply: 'M1.751 10c0-4.42 3.584-8.005 8.005-8.005h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.005zm8.005-6.005c-3.317 0-6.005 2.69-6.005 6.005 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z',
    rt: 'M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.791-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.791 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z',
    like: 'M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z',
    views: 'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10H6v10H4zm9.248 0v-7h2v7h-2z',
    mark: 'M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z',
    share: 'M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41l-3.29 3.3-1.42-1.42L12 2.59zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z',
    more: '<g><circle cx="12" cy="5" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="12" cy="19" r="2"></circle></g>',
    img: 'M3 5.5C3 4.119 4.119 3 5.5 3h13C19.881 3 21 4.119 21 5.5v13c0 1.381-1.119 2.5-2.5 2.5h-13C4.119 21 3 19.881 3 18.5v-13zM5.5 5c-.276 0-.5.224-.5.5v9.086l3-3 3 3 5-5 3 3V5.5c0-.276-.224-.5-.5-.5h-13zM19 15.414l-3-3-5 5-3-3-3 3V18.5c0 .276.224.5.5.5h13c.276 0 .5-.224.5-.5v-3.086zM9.75 7C8.784 7 8 7.784 8 8.75s.784 1.75 1.75 1.75 1.75-.784 1.75-1.75S10.716 7 9.75 7z',
    gif: 'M8 9.5C8 8.119 8.672 7 9.5 7S11 8.119 11 9.5 10.328 12 9.5 12 8 10.881 8 9.5zm6.5 2.5c.828 0 1.5-1.119 1.5-2.5S15.328 7 14.5 7 13 8.119 13 9.5s.672 2.5 1.5 2.5zM12 16c-2.224 0-3.021-2.227-3.051-2.316l-1.897.633c.05.15 1.271 3.684 4.949 3.684s4.898-3.533 4.949-3.684l-1.896-.638c-.033.095-.83 2.322-3.053 2.322zm10.25-4.001c0 5.652-4.598 10.25-10.25 10.25S1.75 17.652 1.75 12 6.348 1.75 12 1.75 22.25 6.348 22.25 12zm-2 0c0-4.549-3.701-8.25-8.25-8.25S3.75 7.451 3.75 12s3.701 8.25 8.25 8.25 8.25-3.701 8.25-8.25z'
  };

  // ---------- 虚拟用户池（头像 = 同款浅色底占位头像） ----------
  const USERS = [
    { name: '夜猫子阿哲', handle: 'night_owl_zhe', verified: false, color: '#d1e7ff' },
    { name: '奶茶三分糖', handle: 'milktea_3sugar', verified: false, color: '#ffe0cc' },
    { name: '打工人小陈', handle: 'chen_at_work', verified: false, color: '#d7f2d9' },
    { name: '数码测评君', handle: 'digital_review', verified: true, color: '#e3d4f4' },
    { name: '摄影阿Lin', handle: 'lin_shoots', verified: false, color: '#ffe3ec' },
    { name: '不吃香菜', handle: 'no_cilantro', verified: false, color: '#dff5f0' },
    { name: '周周不熬夜', handle: 'zhou_sleeps', verified: false, color: '#fff1c9' },
    { name: '前端阿凯', handle: 'kai_frontend', verified: true, color: '#dce3ff' },
    { name: 'Momo酱', handle: 'momo_daily', verified: false, color: '#f6dcff' },
    { name: '咖啡因依赖', handle: 'caffeine_dep', verified: false, color: '#e8e4d8' },
    { name: '摸鱼达人', handle: 'moyu_master', verified: false, color: '#cfe9ff' },
    { name: '产品汪小吴', handle: 'wu_product', verified: false, color: '#ffe6d6' },
    { name: '追光的风', handle: 'chasing_light', verified: false, color: '#d9f1ff' },
    { name: '橘子汽水', handle: 'orange_soda', verified: false, color: '#ffe9c7' }
  ];

  // ---------- 评论 / 回复话术 ----------
  const TEMPLATES = [
    '说到点子上了，{kw}这块确实值得好好聊聊',
    '终于有人把我想说的说出来了 👏',
    '这个角度挺新颖的，之前还真没这么想过',
    '蹲一个后续，有新进展记得更新！',
    '已收藏，回头慢慢看',
    '{kw}确实是今年的关键词之一，感觉才刚开始',
    '哈哈哈看完笑出声，太真实了',
    '不太同意最上面那条，不过{kw}这个方向我还是看好的',
    '每天都在刷这个话题，真的停不下来',
    '讲得挺清楚的，转给朋友看了',
    '有被启发到，谢谢分享 🙏',
    '这波我站楼主，说得没毛病',
    '希望多一些这样的内容，比那些水文强多了',
    '路过留个脚印，{kw}加油！',
    '刚想搜这个就看到这条了，巧了',
    '看完顺手点了个赞，值得更多人看到'
  ];
  const REPLY_TEMPLATES = [
    '同感，说到我心坎里了',
    '哈哈哈确实',
    '+1，我也是这么觉得的',
    '后来怎么样了？蹲个答案',
    '同意，尤其是最后一点',
    '真的，试过就知道有多香',
    '收藏了，谢谢分享～',
    '这也太真实了吧 😂',
    '能不能展开说说？想了解',
    '笑死，评论区比正文还精彩'
  ];
  const AUTHOR_REPLIES = [
    '谢谢支持～',
    '感谢关注 🙏',
    '说得对，欢迎一起讨论',
    '哈哈哈被你说中了',
    '后续会继续更新的！'
  ];
  const TIMES_TOP = ['刚刚', '4分钟', '11分钟', '23分钟', '37分钟', '52分钟', '1小时', '2小时', '3小时', '5小时', '8小时', '昨天'];
  const TIMES_REPLY = ['刚刚', '2分钟', '9分钟', '18分钟', '31分钟', '46分钟', '1小时', '2小时'];

  // ---------- 小工具 ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 放进 inline onclick 的 JS 字符串字面量（单引号包裹）
  const jsq = (s) => esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]+/g, ' '));

  const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const mulberry = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const avatarOf = (color) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="' + color + '"/><circle cx="50" cy="38" r="17" fill="#f2f2f2"/><path d="M50 60 C 27 60 14 74 11 100 L 89 100 C 86 74 73 60 50 60 Z" fill="#f2f2f2"/></svg>');

  // 从帖子正文里抠一个话题词（#标签 优先）
  const topicOf = (tweet) => {
    const text = String((tweet && tweet.content) || '');
    const tags = text.match(/#[^\s#＃]+/g) || [];
    if (tags.length) return tags[0].replace(/^[#＃]+/, '').slice(0, 10);
    const clean = text.replace(/https?:\/\/\S+/g, ' ')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
      .replace(/[，。！？!?,.、~～\s"'“”‘’()（）【】\[\]]+/g, ' ').trim();
    const first = clean.split(' ').filter(Boolean)[0] || '';
    return (first.length >= 2 && first.length <= 8) ? first : '这个话题';
  };

  // ---------- 生成虚拟评论数据 ----------
  function buildMock(tweet, need, startIdx) {
    const seed = hashStr(String(tweet.id == null ? '' : tweet.id) + '|' + String(tweet.content || ''));
    const rnd = mulberry(seed);
    const kw = topicOf(tweet);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const uid = String(tweet.id == null ? 'p' : tweet.id).replace(/[^\w-]/g, '');
    const author = (tweet.user && tweet.user.name && tweet.user.handle) ? tweet.user : null;
    const out = [];
    const usedTop = new Set();
    // 话术不重复：抽过的就从池子里拿掉，避免同一屏里出现两条一模一样的评论
    const topPool = TEMPLATES.slice(), replyPool = REPLY_TEMPLATES.slice(), authorPool = AUTHOR_REPLIES.slice();
    const takeFrom = (pool, fallback) => pool.length ? pool.splice(Math.floor(rnd() * pool.length), 1)[0] : fallback[Math.floor(rnd() * fallback.length)];
    for (let i = 0; i < need; i++) {
      let u = pick(USERS), g = 0;
      while (usedTop.has(u.handle) && g++ < 30) u = pick(USERS);
      usedTop.add(u.handle);
      const content = takeFrom(topPool, TEMPLATES).replace(/\{kw\}/g, kw);
      const cid = 'mc' + uid + '-' + (startIdx + i + 1);
      const nRep = rnd() < 0.32 ? 0 : (rnd() < 0.6 ? 1 : 2);
      const replies = [];
      const usedRep = new Set([u.handle]);
      for (let j = 0; j < nRep; j++) {
        let ru = null;
        if (author && rnd() < 0.32) ru = author;
        else {
          ru = pick(USERS);
          let gr = 0;
          while (usedRep.has(ru.handle) && gr++ < 30) ru = pick(USERS);
          usedRep.add(ru.handle);
        }
        const isAuthor = !!(author && ru === author);
        replies.push({
          id: cid + '-' + (j + 1),
          user: {
            name: ru.name,
            handle: ru.handle.indexOf('@') === 0 ? ru.handle : '@' + ru.handle,
            avatar: isAuthor && ru.avatar ? ru.avatar : avatarOf(ru.color || '#dce3ff'),
            verified: !!ru.verified
          },
          content: isAuthor ? takeFrom(authorPool, AUTHOR_REPLIES) : takeFrom(replyPool, REPLY_TEMPLATES),
          time: TIMES_REPLY[Math.floor(rnd() * TIMES_REPLY.length)],
          replyTo: '@' + u.handle,
          mock: true,
          stats: {
            likes: Math.floor(rnd() * 68),
            retweets: Math.floor(rnd() * 7),
            views: 15 + Math.floor(rnd() * 520)
          }
        });
      }
      out.push({
        id: cid,
        user: { name: u.name, handle: '@' + u.handle, avatar: avatarOf(u.color), verified: !!u.verified },
        content: content,
        time: TIMES_TOP[Math.floor(rnd() * TIMES_TOP.length)],
        mock: true,
        stats: {
          likes: 3 + Math.floor(rnd() * rnd() * 600),
          retweets: Math.floor(rnd() * rnd() * 70),
          views: 60 + Math.floor(rnd() * rnd() * 4200)
        },
        replies: replies
      });
    }
    return out;
  }

  // ---------- 单条评论 DOM（结构/类名/内联交互与 pp.js 渲染保持一致） ----------
  function commentHTML(c, isReply) {
    const id = String(c.id || '');
    const u = c.user || {};
    const name = u.name || '用户';
    const handle = u.handle || '@user';
    const avatar = u.avatar || '';
    const content = String(c.content == null ? '' : c.content);
    const time = c.time || '刚刚';
    const st = c.stats || {};
    const likes = Number(st.likes) || 0;
    const rts = Number(st.retweets) || 0;
    const views = Number(st.views) || 0;
    const nRep = Array.isArray(c.replies) ? c.replies.length : 0;
    const prof = "openAccountProfile('" + jsq(name) + "', '" + jsq(handle) + "', '" + jsq(avatar) + "', {source: 'tweetDetail', commentContent: '" + jsq(content) + "'});event.stopPropagation();";
    const replyTo = c.replyTo ? '<span class="reply-to">' + esc(c.replyTo) + '</span>' : '';
    const actStyle = 'display: flex; align-items: center; gap: 2px; cursor: pointer; color: #71767b; transition: color 0.2s; flex: 0 1 auto; min-width: 0;';
    const iconStyle = 'width: 16px; height: 16px; flex-shrink: 0;';
    const cntStyle = 'font-size: 12px; white-space: nowrap;';
    const btnStyle = 'background-color: #1d9bf0; color: #fff; border: none; border-radius: 16px; padding: 4px 12px; font-size: 13px; cursor: pointer; opacity: 0.5;';
    return '<div class="comment-item' + (isReply ? ' reply-item' : '') + '" data-comment-id="' + esc(id) + '">\n'
      + ' <img class="tweet-avatar" src="' + esc(avatar) + '" alt="' + esc(name) + '" onclick="' + prof + '" style="cursor: pointer; transition: opacity 0.2s;" onmouseover="this.style.opacity=\'0.8\'" onmouseout="this.style.opacity=\'1\'" data-x-stranger="1">\n'
      + ' <div class="comment-main">\n'
      + ' <div class="comment-user-info">\n'
      + ' <span class="tweet-user-name" onclick="' + prof + '" style="cursor: pointer;">' + esc(name) + '</span>\n'
      + (u.verified ? ' ' + VERIFIED_SVG + '\n' : '\n')
      + ' <span class="tweet-user-handle">' + esc(handle) + '</span>\n'
      + ' <span class="tweet-time">·' + esc(time) + '</span>\n'
      + ' <div style="margin-left: auto; cursor: pointer; padding: 4px; border-radius: 50%; transition: background-color: 0.2s; display: flex; align-items: center;" onmouseover="this.style.backgroundColor=\'color-mix(in srgb, #1d9bf0 , 0.1)\'" onmouseout="this.style.backgroundColor=\'transparent\'" onclick="event.stopPropagation(); showXToast(\'更多选项开发中\', \'info\')">\n'
      + ' <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #71767b;">' + P.more + '</svg>\n'
      + ' </div>\n'
      + ' </div>\n'
      + ' <div class="comment-content">' + (replyTo ? replyTo + ' ' : '') + esc(content) + '</div>\n'
      + ' <div class="comment-actions" style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px; gap: 2px; max-width: 100%; overflow-x: hidden;">\n'
      + ' <div class="comment-action reply-action" onclick="showReplyInput(\'' + jsq(id) + '\', \'' + jsq(handle) + '\')" style="' + actStyle + '">\n'
      + ' <svg class="action-icon" viewBox="0 0 24 24" fill="currentColor" style="' + iconStyle + '"><g><path d="' + P.reply + '"></path></g></svg>\n'
      + ' <span style="' + cntStyle + '">' + nRep + '</span>\n'
      + ' </div>\n'
      + ' <div class="comment-action" onclick="handleQuoteRetweetFromData(\'comment\', \'' + jsq(id) + '\')" style="' + actStyle + '">\n'
      + ' <svg class="action-icon" viewBox="0 0 24 24" fill="currentColor" style="' + iconStyle + '"><g><path d="' + P.rt + '"></path></g></svg>\n'
      + ' <span style="' + cntStyle + '">' + rts + '</span>\n'
      + ' </div>\n'
      + ' <div class="comment-action like" onclick="toggleCommentLike(\'' + jsq(id) + '\', this)" data-liked="false" data-likes="' + likes + '" style="' + actStyle + '">\n'
      + ' <svg class="action-icon like-icon" viewBox="0 0 24 24" fill="currentColor" style="' + iconStyle + '"><g><path d="' + P.like + '"></path></g></svg>\n'
      + ' <span class="like-count" style="' + cntStyle + '">' + likes + '</span>\n'
      + ' </div>\n'
      + ' <div class="comment-action" style="' + actStyle + '">\n'
      + ' <svg class="action-icon" viewBox="0 0 24 24" fill="currentColor" style="' + iconStyle + '"><g><path d="' + P.views + '"></path></g></svg>\n'
      + ' <span style="' + cntStyle + '">' + views + '</span>\n'
      + ' </div>\n'
      + ' <div class="comment-action bookmark" style="display: flex; align-items: center; cursor: pointer; color: #71767b; transition: color 0.2s; flex: 0 0 auto; min-width: 16px;">\n'
      + ' <svg class="action-icon" viewBox="0 0 24 24" fill="currentColor" style="' + iconStyle + '"><g><path d="' + P.mark + '"></path></g></svg>\n'
      + ' </div>\n'
      + ' <div class="comment-action share comment-share-btn" data-comment-id="' + esc(id) + '" style="display: flex; align-items: center; cursor: pointer; color: #71767b; transition: color 0.2s; flex: 0 0 auto; min-width: 16px;">\n'
      + ' <svg class="action-icon" viewBox="0 0 24 24" fill="currentColor" style="' + iconStyle + '"><g><path d="' + P.share + '"></path></g></svg>\n'
      + ' </div>\n'
      + ' </div>\n'
      + '\n'
      + ' <div id="reply-input-' + esc(id) + '" class="reply-input-container" style="display: none; margin-top: 12px; padding-left: 48px;">\n'
      + ' <div style="display: flex; align-items: flex-start; gap: 12px;">\n'
      + ' <img src="' + YOUR_AVATAR + '" alt="Your avatar" style="width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;" class="reply-user-avatar">\n'
      + ' <div style="flex: 1;">\n'
      + ' <textarea placeholder="发布你的回复" style="width: 100%; min-height: 20px; max-height: 80px; background: transparent; border: none; color: #fff; font-size: 15px; resize: none; outline: none; font-family: inherit; line-height: 1.3; border-bottom: 1px solid #333; padding-bottom: 8px;" oninput="autoResizeReply(this, \'' + jsq(id) + '\')" onkeydown="handleReplyInput(event, \'' + jsq(id) + '\', \'' + jsq(handle) + '\')"></textarea>\n'
      + ' <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px;">\n'
      + ' <div style="display: flex; gap: 12px;">\n'
      + ' <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #1d9bf0; cursor: pointer;"><g><path d="' + P.img + '"></path></g></svg>\n'
      + ' <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #1d9bf0; cursor: pointer;"><g><path d="' + P.gif + '"></path></g></svg>\n'
      + ' </div>\n'
      + ' <div style="display: flex; gap: 8px;">\n'
      + ' <button onclick="cancelReply(\'' + jsq(id) + '\')" style="background: transparent; color: #71767b; border: 1px solid #333; border-radius: 16px; padding: 4px 12px; font-size: 13px; cursor: pointer;">取消</button>\n'
      + ' <button id="reply-btn-' + esc(id) + '" onclick="submitReply(\'' + jsq(id) + '\', \'' + jsq(handle) + '\')" style="' + btnStyle + '" disabled="">回复</button>\n'
      + ' </div>\n'
      + ' </div>\n'
      + ' </div>\n'
      + ' </div>\n'
      + ' </div>\n'
      + ' </div>\n'
      + '</div>';
  }

  // ---------- 主流程：补齐评论并挂进 DOM（幂等） ----------
  function detailPage() {
    const scr = document.getElementById('x-social-screen');
    if (!scr || !scr.classList.contains('active')) return null;
    const pg = document.getElementById('x-tweet-detail-page');
    if (!pg || getComputedStyle(pg).display === 'none') return null;
    return pg;
  }

  function run() {
    if (!detailPage()) return;
    const cont = document.getElementById('detail-comments-container');
    if (!cont) return;
    let tweet = null;
    try { tweet = JSON.parse(sessionStorage.getItem('currentTweetData') || 'null'); } catch (e) { tweet = null; }
    if (!tweet || tweet.id == null) return;
    if (!Array.isArray(tweet.comments)) tweet.comments = [];

    // 1) 一级评论不够 TARGET 条 → 虚拟生成补足，写回 sessionStorage
    if (tweet.comments.length < TARGET) {
      const need = TARGET - tweet.comments.length;
      const added = buildMock(tweet, need, tweet.comments.length);
      tweet.comments = tweet.comments.concat(added);
      try { sessionStorage.setItem('currentTweetData', JSON.stringify(tweet)); } catch (e) { }
    }

    // 2) DOM 里缺哪些虚拟评论就补哪些（pp.js 重渲染后也能自动补回）
    let html = '';
    tweet.comments.forEach(c => {
      if (!c || !c.mock) return;
      if (!cont.querySelector(':scope > .comment-item[data-comment-id="' + String(c.id).replace(/"/g, '\\"') + '"]')) {
        html += commentHTML(c, false);
        (c.replies || []).forEach(r => { html += commentHTML(r, true); });
      }
    });
    if (html) cont.insertAdjacentHTML('beforeend', html);
  }

  // 不再每 700ms 轮询扫评论区：改成看推文详情页（出现 / 显示 / 重渲染）时才补一次，离开就什么都不做
  (function watchDetail() {
    var timer = 0;
    function schedule() {
      if (timer) return;
      timer = setTimeout(function () { timer = 0; try { run(); } catch (e) { } }, 120);
    }
    function attachPage(pg, scree) {
      if (!pg || pg.__xMockWatched) return;
      pg.__xMockWatched = true;
      new MutationObserver(schedule).observe(pg, { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true });
      if (scree) new MutationObserver(schedule).observe(scree, { attributes: true, attributeFilter: ['class'] });
      schedule();
    }
    function attachScreen(scree) {
      if (scree.__xMockScreenObs) return;
      scree.__xMockScreenObs = true;
      new MutationObserver(function () {
        var pg = document.getElementById('x-tweet-detail-page');
        if (pg && !pg.__xMockWatched) attachPage(pg, scree);
      }).observe(scree, { childList: true });
    }
    function tryAttach() {
      var scree = document.getElementById('x-social-screen');
      if (!scree) return false;
      attachScreen(scree);
      var pg = document.getElementById('x-tweet-detail-page');
      if (pg) attachPage(pg, scree);
      return true;
    }
    if (!tryAttach()) {
      var t0 = setInterval(function () { if (tryAttach()) clearInterval(t0); }, 600);
    }
  })();
})();