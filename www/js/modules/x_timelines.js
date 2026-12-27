/* ============================================================
 * X 社交 APP「时间线」自定义分类（2026-12-06）
 * ------------------------------------------------------------
 * pp.js 不可改，且它的主页推文数组是模块私有的（运行时已验证 window 上取不到
 * forYouTweets），所以自定义时间线自带一套：存储 / 标签 / 管理页 / 渲染 / 生成。
 * 存储走 XSocialDB.xSettings（keyPath: id），两条记录：
 *   xCustomTimelines      {id, list:[{id,name,worldview,pinned,pinnedAt,createdAt,updatedAt}]}
 *   xCustomTimelineFeeds  {id, feeds:{[tlId]:{tweets:[],updatedAt}}}
 * 自定义标签刻意不带 .x-tab 类名：pp.js 的 switchHomeTab 用 querySelectorAll('.x-tab')
 * 的硬索引 [0]/[1] 定位原生标签，混进去就会把「为你推荐/正在关注」切坏。
 * ============================================================ */
(function () {
    if (window.__xTimelines) return;
    window.__xTimelines = true;

    const DB_NAME = 'XSocialDB', STORE = 'xSettings';
    const K_TL = 'xCustomTimelines', K_FEED = 'xCustomTimelineFeeds';
    const GREEN = '#00ba7c', MUTED = '#71767b', TEXT = '#e7e9ea', LINE = '#2f3336';
    const NATURAL_CONTENT = ['for-you-content', 'following-content'];

    // ---------- 存储 ----------
    let _dbp = null;
    const dbp = () => _dbp || (_dbp = new Promise((res, rej) => {
        const r = indexedDB.open(DB_NAME);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    }));
    const idbGet = async (key) => {
        try {
            const d = await dbp();
            return await new Promise((res) => {
                const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
                r.onsuccess = () => res(r.result || null);
                r.onerror = () => res(null);
            });
        } catch (e) { return null; }
    };
    const idbPut = async (val) => {
        try {
            const d = await dbp();
            return await new Promise((res) => {
                const r = d.transaction(STORE, 'readwrite').objectStore(STORE).put(val);
                r.onsuccess = () => res(true); r.onerror = () => res(false);
            });
        } catch (e) { return false; }
    };

    // ---------- 状态 ----------
    let timelines = [];
    let feeds = {};
    let activeTl = null;   // 当前打开的时间线标签
    let loaded = false;
    let pageOpen = false;
    let folded = false;
    let query = '';
    let fabOpen = false;

    const screen = () => document.getElementById('x-social-screen');
    const homeTabs = () => {
        const s = screen();
        if (!s) return null;
        return s.querySelector('#x-home-page > .x-home-tabs') || s.querySelector('.x-home-tabs');
    };
    const uid = () => 'tl' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const byId = (id) => timelines.find(t => t.id === id) || null;
    const pinnedList = () => timelines.filter(t => t.pinned).sort((a, b) => (a.pinnedAt || 0) - (b.pinnedAt || 0));
    const fmt = (n) => {
        const v = Number(n) || 0;
        if (v >= 1e8) return (v / 1e8).toFixed(1) + '亿';
        if (v >= 1e4) return (v / 1e4).toFixed(1) + '万';
        if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
        return String(v);
    };
    // 话题图标：按名称关键词挑一个线稿图标，配色统一成深色方块 + 浅色描边
    const stroke = (inner, size) => '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22)
        + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
    const SI = {
        ball: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4 8.1 10.2 9.6 14.7h4.8l1.5-4.5z"/><path d="M12 3.4v4M4 9.6l4.1.6M7.3 18.7l2.3-4M16.7 18.7l-2.3-4M20 9.6l-4.1.6"/>',
        chart: '<rect x="3.6" y="4.6" width="16.8" height="14.8" rx="3"/><path d="M6.8 14.4 10 10.8l2.6 2.2 4.6-4.6"/><path d="M13.9 8.4h3.3v3.3"/>',
        podium: '<path d="M8.6 4.6h6.8l-1.1 4.6H9.7z"/><path d="M12 9.2v6.4"/><path d="M8.2 15.6h7.6L17.4 20H6.6z"/>',
        flag: '<path d="M6.4 3.6v17"/><path d="M6.4 4.8h11l-2 3.4 2 3.4h-11z"/>',
        globe: '<circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8"/><path d="M12 3.6c2.5 2.4 2.5 14.4 0 16.8-2.5-2.4-2.5-14.4 0-16.8z"/>',
        case: '<rect x="3.6" y="7.4" width="16.8" height="12" rx="2.4"/><path d="M9 7.4V6.2A1.7 1.7 0 0 1 10.7 4.5h2.6A1.7 1.7 0 0 1 15 6.2v1.2"/><path d="M3.6 12.4h16.8"/>',
        atom: '<circle cx="12" cy="12" r="1.9"/><ellipse cx="12" cy="12" rx="8.8" ry="3.9"/><ellipse cx="12" cy="12" rx="8.8" ry="3.9" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="8.8" ry="3.9" transform="rotate(120 12 12)"/>',
        chip: '<rect x="6.6" y="6.6" width="10.8" height="10.8" rx="2"/><path d="M10 3.6v3M14 3.6v3M10 17.4v3M14 17.4v3M3.6 10h3M3.6 14h3M17.4 10h3M17.4 14h3"/>',
        art: '<path d="M12 3.6c4.6 0 8.4 3.3 8.4 7.5 0 2.4-2 3.3-3.7 3.3h-1.9c-1.2 0-2.1 1-2.1 2.1 0 .6.2 1 .5 1.4.3.5.5.9.5 1.4 0 1.1-.9 2-2 2-4.7 0-8.5-3.8-8.5-8.5s3.9-9.2 8.8-9.2z"/><circle cx="8.4" cy="9.2" r=".9"/><circle cx="11.9" cy="7.6" r=".9"/><circle cx="15.4" cy="9.2" r=".9"/>',
        paw: '<ellipse cx="8.2" cy="7.6" rx="1.9" ry="2.5"/><ellipse cx="15.8" cy="7.6" rx="1.9" ry="2.5"/><ellipse cx="5" cy="12.4" rx="1.7" ry="2.2"/><ellipse cx="19" cy="12.4" rx="1.7" ry="2.2"/><path d="M12 12.2c2.9 0 5.2 2.2 5.2 4.6 0 2-1.7 3.2-3.6 2.7a3.4 3.4 0 0 0-3.2 0c-1.9.5-3.6-.7-3.6-2.7 0-2.4 2.3-4.6 5.2-4.6z"/>',
        rocket: '<path d="M12 3.2c3.2 2.4 4.6 6 4.2 10.2L14 15.6V19l-2 1.6L10 19v-3.4l-2.2-2.4C7.4 9.2 8.8 5.6 12 3.2z"/><path d="M8 13.6 5.4 16l.8 3M16 13.6 18.6 16l-.8 3"/><circle cx="12" cy="9.4" r="1.6"/>',
        cam: '<path d="M3.6 8.6h3l1.5-2.1h7.8l1.5 2.1h3v10.8h-16.8z"/><circle cx="12" cy="14" r="3.4"/>',
        music: '<path d="M9 17.4V5.2l10-1.6v12"/><ellipse cx="6.6" cy="17.8" rx="2.5" ry="2.2"/><ellipse cx="16.6" cy="16.2" rx="2.5" ry="2.2"/>',
        film: '<rect x="3.6" y="5.6" width="16.8" height="12.8" rx="2.4"/><path d="M8 5.6v12.8M16 5.6v12.8M3.6 12h16.8"/>',
        book: '<path d="M4.2 5.6A2 2 0 0 1 6.2 3.6h4.8v16.8H6.2a2 2 0 0 1-2-2z"/><path d="M19.8 5.6a2 2 0 0 0-2-2h-4.8v16.8h4.8a2 2 0 0 0 2-2z"/>',
        code: '<path d="M8.6 8 4.6 12l4 4M15.4 8l4 4-4 4M13.4 5.6l-2.8 12.8"/>',
        pad: '<path d="M8 9h8a5 5 0 0 1 4.6 7c-.6 1.4-2.4 1.6-3.2.4L16 14.6H8l-1.4 1.8c-.8 1.2-2.6 1-3.2-.4A5 5 0 0 1 8 9z"/><path d="M6.6 12.4h2.4M7.8 11.2v2.4"/><circle cx="15.6" cy="11.8" r=".8"/><circle cx="17.4" cy="13.4" r=".8"/>',
        car: '<path d="M4.2 14.4 6 9.2a2 2 0 0 1 1.9-1.3h8.2A2 2 0 0 1 18 9.2l1.8 5.2"/><path d="M3.6 14.4h16.8V18H3.6z"/><circle cx="7.2" cy="18" r="1.6"/><circle cx="16.8" cy="18" r="1.6"/>',
        plane: '<path d="M20.6 3.4 3.2 10.8l7.2 2.6L13 20.8z"/><path d="M10.4 13.4 20.6 3.4"/>',
        food: '<path d="M6.8 3.6v5.8a2.5 2.5 0 0 0 5 0V3.6"/><path d="M9.3 11.9V20.4"/><path d="M17.2 3.6c1.6 1 2.3 2.6 2.3 4.6 0 1.7-.8 2.7-2.3 3v9.2"/>',
        heart: '<path d="M12 20.2S4.2 15.6 4.2 10.1A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.8 3c0 5.5-7.8 10.1-7.8 10.1z"/>',
        cloud: '<path d="M7.6 18h9a3.8 3.8 0 0 0 .4-7.5 5.4 5.4 0 0 0-10.4-1A3.5 3.5 0 0 0 7.6 18z"/>',
        news: '<path d="M4.2 5.6h12.8v12.8H4.2z"/><path d="M17 9.2h3v9.2a1.5 1.5 0 0 1-3 0"/><path d="M6.6 8.6h8M6.6 11.6h8M6.6 14.6h5"/>',
        mic: '<rect x="9.6" y="3.6" width="4.8" height="9.6" rx="2.4"/><path d="M6.2 11.4a5.8 5.8 0 0 0 11.6 0"/><path d="M12 17.2v3.2M9.2 20.4h5.6"/>',
        tag: '<path d="M9 3.6 7.5 20.4M16.5 3.6 15 20.4M4.2 8.6h15.6M3.6 15.4h15.6"/>'
    };
    const TOPIC_ICON = [
        [['猫', '狗', '宠物', '萌宠', '养', '喵', '汪'], 'paw'],
        [['面包', '美食', '餐', '吃', '料理', '咖啡', '厨', '烘焙', '零食'], 'food'],
        [['足球', '篮球', '球', '体育', '运动', '比赛', '奥运', 'nba', 'f1'], 'ball'],
        [['股', '股票', '经济', '金融', '基金', '投资', '币', '行情', '财报', '货币'], 'chart'],
        [['政治', '选举', '政府', '议会', '总统', '党派', '政策'], 'podium'],
        [['冲突', '战争', '局势', '军事', '袭击', '制裁', '谈判', '外交'], 'flag'],
        [['国际', '世界', '全球', '海外'], 'globe'],
        [['商业', '公司', '企业', '职场', '工作', '办公', '创业', '市场', '品牌'], 'case'],
        [['科学', '物理', '化学', '生物', '研究', '实验', '实验室', '科研'], 'atom'],
        [['科技', 'ai', '人工智能', '芯片', '数码', '机器人', '互联网', '软件', '硬件', '电子'], 'chip'],
        [['艺术', '绘画', '设计', '美术', '画', '书法', '手工'], 'art'],
        [['太空', '深空', '宇宙', '航天', '火星', '登月', '星', '天文', '卫星', '火箭'], 'rocket'],
        [['摄影', '照片', '相机', '影像', '街拍'], 'cam'],
        [['音乐', '歌', '乐队', '专辑', '演唱会', 'rap', '摇滚'], 'music'],
        [['电影', '影视', '剧', '动画', '动漫', '综艺', '院线'], 'film'],
        [['学习', '教育', '读书', '书', '文学', '考试', '课程', '学校'], 'book'],
        [['编程', '代码', '开发', '开源', '程序', '前端', '后端', 'github'], 'code'],
        [['游戏', '电竞', '主机', '网游', '手游'], 'pad'],
        [['汽车', '赛车', '车', '交通', '地铁', '骑行'], 'car'],
        [['旅行', '旅游', '航班', '飞机', '自驾', '露营', '景点'], 'plane'],
        [['健康', '医疗', '医生', '健身', '心理', '病', '养生'], 'heart'],
        [['天气', '气候', '环境', '气象', '自然'], 'cloud'],
        [['新闻', '时事', '媒体', '报道', '热点'], 'news'],
        [['播客', '访谈', '直播', '演讲', '电台'], 'mic']
    ];
    function topicIcon(name) {
        const s = String(name || '').toLowerCase();
        for (let i = 0; i < TOPIC_ICON.length; i++) {
            const keys = TOPIC_ICON[i][0];
            for (let j = 0; j < keys.length; j++) if (s.indexOf(keys[j]) !== -1) return stroke(SI[TOPIC_ICON[i][1]]);
        }
        return stroke(SI.tag);
    }

    async function load() {
        if (loaded) return;
        loaded = true;
        const [a, b] = await Promise.all([idbGet(K_TL), idbGet(K_FEED)]);
        timelines = (a && Array.isArray(a.list)) ? a.list : [];
        feeds = (b && b.feeds && typeof b.feeds === 'object') ? b.feeds : {};
        syncTabRow();
    }
    const saveTL = () => idbPut({ id: K_TL, list: timelines, updatedAt: Date.now() });
    const saveFeeds = () => idbPut({ id: K_FEED, feeds: feeds, updatedAt: Date.now() });
    // 推特设置里的「世界观设定」：pp.js 存在同一张表的 xSettings_main.worldSetting
    async function globalWorldview() {
        const r = await idbGet('xSettings_main');
        return (r && typeof r.worldSetting === 'string') ? r.worldSetting.trim() : '';
    }

    // ---------- 图标 ----------
    const svg = (d, size, extra) => '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="currentColor" aria-hidden="true"'
        + (extra ? ' class="' + extra + '"' : '') + '><path d="' + d + '"></path></svg>';
    const IC = {
        close: svg('M13.41 12l4.3-4.3a1 1 0 0 0-1.42-1.42L12 10.59l-4.3-4.3a1 1 0 1 0-1.41 1.42L10.59 12l-4.3 4.3a1 1 0 1 0 1.41 1.42l4.3-4.3 4.3 4.3a1 1 0 0 0 1.42-1.42z', 15),
        back: svg('M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L9.2 12z', 20),
        search: svg('M10.5 3a7.5 7.5 0 1 0 4.55 13.46l3.72 3.73 1.42-1.42-3.73-3.72A7.5 7.5 0 0 0 10.5 3Zm0 1.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z', 17),
        plus: svg('M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z', 17),
        chev: svg('M12 15.4 5.3 8.7 6.7 7.3 12 12.6l5.3-5.3 1.4 1.4z', 18),
        refresh: svg('M12 4a8 8 0 1 0 7.75 10h-2.1A6 6 0 1 1 12 6c1.66 0 3.17.67 4.27 1.76L14 10h6V4l-2.1 2.1A7.96 7.96 0 0 0 12 4Z', 17)
    };
    IC.plusThin = stroke('<path d="M12 5.4v13.2M5.4 12h13.2"/>', 17);
    IC.pencil = stroke('<path d="M4.4 19.6h3.3L19.5 7.8a2.3 2.3 0 0 0-3.3-3.3L4.4 16.3z"/><path d="M14.5 6.4l3.3 3.3"/>', 18);
    const VERIFIED = '<svg class="tweet-verified" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="#1d9bf0" d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34Zm-11.71 4.2L6.8 12.46l1.34-1.38 2.4 2.42 5.02-5.3 1.38 1.34-6.4 6.66Z"></path></svg>';
    const A_CMT = svg('M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.07 4.42c-1.29.71-2.78-.66-2.78-2.1v-.52c0 .29-.12.57-.33.77l-3.67 3.67c-.44.44-1.15.28-1.39-.29a7.5 7.5 0 0 1-1-3.73c0-.55.45-1 1-1h.25Z', 20);
    const A_RT = svg('M4.5 3.88l4.432 4.146-1.364 1.46L5.5 7.55v7.1c0 1.35 1.05 2.35 2.5 2.35H15v2.1H7.98c-2.712 0-4.48-2.04-4.48-4.45v-7.1L1.4 9.48 0 8.02l4.5-4.14ZM16.5 21v-7.1l2.57 2.94 1.36-1.46L24 11.24 19.5 7.1l-1.36 1.46L20.5 11.5V4.4c0-1.35-1.05-2.35-2.5-2.35H9v2.1h9.02c2.712 0 4.48 2.04 4.48 4.45v7.1l2.57-2.94 1.36 1.46L24 16.76 19.5 20.9l-1.36-1.46L20.5 21h-4Z', 20);
    const A_VIEW = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">'
        + '<path d="M8.75 21V3h2v18h-2Z"></path><path d="M13.75 21V9h2v12h-2Z"></path>'
        + '<path d="M3.75 21v-4h2v4h-2Z"></path><path d="M18.75 21v-7h2v7h-2Z"></path></svg>';
    const A_MARK = svg('M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5Zm2 .5v13.56l6-4.286 6 4.286V5a.5.5 0 0 0-.5-.5h-11A.5.5 0 0 0 6 5Z', 20);
    const A_MORE = svg('M3 12c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2Zm9 0c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2Zm7 0c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2Z', 18);
    const HEART = '<span class="heart-container"><span class="svg-container">'
        + '<svg class="svg-outline" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"></path></svg>'
        + '<svg class="svg-filled" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"></path></svg>'
        + '</span></span>';

    // ---------- 样式 ----------
    const style = document.createElement('style');
    style.id = 'x-timelines-style';
    style.textContent = `
      /* ① 选中指示线：居中 + 缩短到文字宽度 */
      #x-social-screen .x-home-tabs .tab-indicator {
        left: 50% !important;
        transform: translateX(-50%) !important;
        transition: width .22s ease !important;
      }
      /* ② 标签行横向滚动 */
      #x-social-screen .x-home-tabs {
        overflow-x: auto; overflow-y: hidden;
        scrollbar-width: none; -webkit-overflow-scrolling: touch;
        align-items: stretch;
      }
      #x-social-screen .x-home-tabs::-webkit-scrollbar { display: none; }
      #x-social-screen .x-home-tabs.x-tl-scroll .x-tab {
        flex: 0 0 auto !important;
        padding-left: 14px !important; padding-right: 14px !important;
      }
      #x-social-screen .x-tl-tab {
        flex: 0 0 auto; display: flex; align-items: center; justify-content: center;
        padding: 10px 14px; font-weight: 600; font-size: calc(16px * var(--app-font-scale, 1)); line-height: 1.2;
        color: ${MUTED}; cursor: pointer; position: relative; white-space: nowrap;
        -webkit-tap-highlight-color: transparent;
      }
      #x-social-screen .x-tl-tab.active { color: ${TEXT}; }
      #x-social-screen .x-tl-tab:active { background: rgba(231,233,234,.07); }
      #x-social-screen .x-tl-add {
        flex: 0 0 auto; width: 42px; display: flex; align-items: center; justify-content: center;
        color: ${TEXT}; cursor: pointer; position: sticky; right: 0; z-index: 2;
        background: #000; -webkit-tap-highlight-color: transparent;
      }
      #x-social-screen .x-tl-add:active { background: #16181c; }

      /* 全站去掉横线/竖线分界线 */
      #x-social-screen .x-home-tabs,
      #x-social-screen .x-bottom-nav,
      #x-social-screen .x-top-bar,
      #x-social-screen .x-search-top-bar,
      #x-social-screen .notifications-tabs,
      #x-social-screen .tweet-item,
      #x-social-screen .x-page-header,
      #x-social-screen .x-drawer-bottom-group {
        border-top: none !important; border-bottom: none !important;
      }

      /* ③ 时间线管理页 */
      #x-timeline-page {
        position: absolute; inset: 0; z-index: 500; background: #000; color: ${TEXT};
        display: none; flex-direction: column;
        font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      #x-timeline-page.open { display: flex; animation: xtlIn .22s ease; }
      @keyframes xtlIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
      #x-timeline-page .xtl-head {
        flex: 0 0 auto; display: flex; align-items: center; gap: 12px;
        padding: 44px 12px 10px;
      }
      #x-timeline-page .xtl-title { flex: 1; font-size: calc(20px * var(--app-font-scale, 1)); font-weight: 800; }
      #x-timeline-page .xtl-round {
        width: 34px; height: 34px; border-radius: 50%; flex: 0 0 auto; border: none; cursor: pointer;
        background: #16181c; color: ${TEXT}; display: flex; align-items: center; justify-content: center;
      }
      #x-timeline-page .xtl-round:active { background: #202327; }
      #x-timeline-page .xtl-body { flex: 1 1 auto; overflow-y: auto; padding: 12px 16px 22px; }
      #x-timeline-page .xtl-search {
        display: flex; align-items: center; gap: 8px; background: #16181c; color: ${MUTED};
        border: 1px solid transparent; border-radius: 999px; padding: 9px 14px;
      }
      #x-timeline-page .xtl-search:focus-within { border-color: #1d9bf0; }
      #x-timeline-page .xtl-search input {
        flex: 1; min-width: 0; background: transparent; border: none; outline: none;
        color: ${TEXT}; font-size: calc(15px * var(--app-font-scale, 1)); font-family: inherit;
      }
      #x-timeline-page .xtl-sec {
        display: flex; align-items: center; justify-content: space-between;
        margin: 22px 0 4px; font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 700; letter-spacing: .04em; color: ${MUTED};
      }
      #x-timeline-page .xtl-sec .chev { transition: transform .2s ease; display: flex; }
      #x-timeline-page .xtl-sec.folded .chev { transform: rotate(-90deg); }
      #x-timeline-page .xtl-sec.foldable { cursor: pointer; }
      #x-timeline-page .xtl-row { display: flex; align-items: center; gap: 16px; padding: 12px 2px; }
      #x-social-screen .xtl-tile {
        width: 42px; height: 42px; border-radius: 12px; flex: 0 0 auto;
        background: #16181c; color: ${TEXT}; display: flex; align-items: center; justify-content: center;
      }
      #x-timeline-page .xtl-name { flex: 1; min-width: 0; font-size: calc(16px * var(--app-font-scale, 1)); color: ${TEXT}; cursor: pointer; }
      #x-timeline-page .xtl-name:active { opacity: .55; }
      #x-timeline-page .xtl-pin {
        width: 32px; height: 32px; border-radius: 50%; border: none; flex: 0 0 auto; cursor: pointer;
        background: ${GREEN}; color: #fff; display: flex; align-items: center; justify-content: center;
      }
      #x-timeline-page .xtl-pin:active { transform: scale(.88); }
      #x-timeline-page .xtl-pin.unpin { background: #16181c; color: ${GREEN}; }
      #x-timeline-page .xtl-pin.unpin svg { transform: rotate(45deg); }
      #x-timeline-page .xtl-empty { padding: 12px 2px 6px; font-size: calc(14.5px * var(--app-font-scale, 1)); color: ${MUTED}; }
      /* 右下角加号：点开左侧两个动作 */
      #x-timeline-page .xtl-fab { position: absolute; right: 16px; bottom: 26px; display: flex; align-items: center; gap: 10px; }
      #x-timeline-page .xtl-fab-menu {
        display: flex; align-items: center; gap: 4px; padding: 5px 8px; border-radius: 999px;
        background: rgba(32,35,40,.72); -webkit-backdrop-filter: blur(14px) saturate(1.4); backdrop-filter: blur(14px) saturate(1.4);
        opacity: 0; transform: translateX(12px) scale(.8); pointer-events: none;
        transition: opacity .18s ease, transform .24s cubic-bezier(.32,.72,0,1);
      }
      #x-timeline-page .xtl-fab.open .xtl-fab-menu { opacity: 1; transform: none; pointer-events: auto; }
      #x-timeline-page .xtl-fab-btn {
        width: 38px; height: 38px; border-radius: 50%; border: none; background: transparent; color: ${TEXT};
        display: flex; align-items: center; justify-content: center; cursor: pointer;
      }
      #x-timeline-page .xtl-fab-btn:active { background: rgba(231,233,234,.14); }
      #x-timeline-page .xtl-fab-main {
        width: 46px; height: 46px; border-radius: 50%; border: none; flex: 0 0 auto; cursor: pointer;
        background: #16181c; color: ${TEXT}; display: flex; align-items: center; justify-content: center;
        transition: transform .22s cubic-bezier(.32,.72,0,1), background .18s ease;
      }
      #x-timeline-page .xtl-fab-main:active { background: #202327; }
      #x-timeline-page .xtl-fab.open .xtl-fab-main { transform: rotate(45deg); }

      /* ④ 新建 / 编辑弹层 */
      #x-tl-sheet-mask {
        position: absolute; inset: 0; z-index: 600; background: rgba(91,112,131,.55);
        display: none; align-items: flex-end;
      }
      #x-tl-sheet-mask.open { display: flex; }
      #x-tl-sheet {
        width: 100%; box-sizing: border-box; background: #000; border-radius: 16px 16px 0 0;
        padding: 18px 18px 22px;
        animation: xtlUp .24s cubic-bezier(.32,.72,0,1);
      }
      @keyframes xtlUp { from { transform: translateY(45%); } to { transform: none; } }
      #x-tl-sheet h3 { margin: 0 0 4px; font-size: calc(17px * var(--app-font-scale, 1)); font-weight: 800; color: ${TEXT}; }
      #x-tl-sheet label { display: block; font-size: calc(12.5px * var(--app-font-scale, 1)); font-weight: 700; color: ${MUTED}; margin: 14px 0 6px; letter-spacing: .04em; }
      #x-tl-sheet input, #x-tl-sheet textarea {
        width: 100%; box-sizing: border-box; background: #16181c; color: ${TEXT};
        border: 1px solid ${LINE}; border-radius: 10px; padding: 11px 12px; font-size: calc(15px * var(--app-font-scale, 1));
        outline: none; font-family: inherit; resize: none;
      }
      #x-tl-sheet input:focus, #x-tl-sheet textarea:focus { border-color: #1d9bf0; }
      #x-tl-sheet textarea { min-height: 138px; line-height: 1.55; font-size: calc(14px * var(--app-font-scale, 1)); }
      #x-tl-sheet .btns { display: flex; gap: 10px; margin-top: 18px; }
      #x-tl-sheet .btns button {
        flex: 1; padding: 12px 0; border-radius: 999px; border: none; cursor: pointer;
        font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; font-family: inherit; background: #16181c; color: ${TEXT};
      }
      #x-tl-sheet .btns .primary { background: #1d9bf0; color: #fff; flex: 1.5; }
      #x-tl-sheet .btns .danger { flex: 0 0 72px; color: #f4212e; }

      /* ④b 编辑时选择话题 */
      #x-tl-pick-mask {
        position: absolute; inset: 0; z-index: 600; background: rgba(91,112,131,.55);
        display: none; align-items: flex-end;
      }
      #x-tl-pick-mask.open { display: flex; }
      #x-tl-pick {
        width: 100%; max-height: 72%; box-sizing: border-box; background: #000;
        border-radius: 16px 16px 0 0; padding: 18px 18px 22px; overflow-y: auto;
        animation: xtlUp .24s cubic-bezier(.32,.72,0,1);
      }
      #x-tl-pick h3 { margin: 0 0 8px; font-size: calc(17px * var(--app-font-scale, 1)); font-weight: 800; color: ${TEXT}; }
      #x-tl-pick .pick-row {
        display: flex; align-items: center; gap: 14px; padding: 10px 2px; cursor: pointer;
        font-size: calc(16px * var(--app-font-scale, 1)); color: ${TEXT};
      }
      #x-tl-pick .pick-row:active { opacity: .55; }
      #x-tl-pick .pick-row .xtl-tile { width: 36px; height: 36px; border-radius: 10px; }
      #x-tl-pick .xtl-empty { padding: 10px 2px 4px; font-size: calc(14.5px * var(--app-font-scale, 1)); color: ${MUTED}; }

      /* ⑤ 时间线推文流 */
      #x-social-screen .x-tl-content { padding-bottom: 88px; }
      #x-social-screen .x-tl-tools { display: flex; justify-content: center; padding: 6px 16px 18px; }
      #x-social-screen .x-tl-regen {
        display: inline-flex; align-items: center; gap: 6px; padding: 9px 17px; border-radius: 999px;
        border: 1px solid ${LINE}; background: #16181c; color: ${TEXT}; font-size: calc(13.5px * var(--app-font-scale, 1)); font-weight: 600;
        cursor: pointer; font-family: inherit;
      }
      #x-social-screen .x-tl-regen:active { background: #202327; }
      #x-social-screen .x-tl-blank { padding: 62px 30px; text-align: center; color: ${MUTED}; }
      #x-social-screen .x-tl-loading { padding: 22px 0; text-align: center; font-size: calc(13px * var(--app-font-scale, 1)); color: ${MUTED}; }
      #x-social-screen .x-tl-blank .big { font-size: calc(18px * var(--app-font-scale, 1)); font-weight: 800; color: ${TEXT}; margin-bottom: 10px; }
      #x-social-screen .x-tl-blank p { font-size: calc(14px * var(--app-font-scale, 1)); line-height: 1.75; margin: 0 0 22px; }
      #x-social-screen .tweet-action.bookmarked { color: #1d9bf0; }
      #x-tl-toast {
        position: absolute; left: 50%; bottom: 132px; transform: translateX(-50%); z-index: 700;
        max-width: 80%; background: rgba(231,233,234,.95); color: #0f1419; padding: 10px 16px;
        border-radius: 999px; font-size: calc(13.5px * var(--app-font-scale, 1)); font-weight: 600; text-align: center;
        opacity: 0; transition: opacity .2s ease; pointer-events: none;
      }
      #x-tl-toast.show { opacity: 1; }
/* ⑥ 首页下拉刷新（替代顶部 X 图标点击刷新）：无任何提示文字/图标，纯内容跟手下拉 */
#x-home-page { position: relative; }
#x-home-page > .tab-content.x-pull-dragging { position: relative; z-index: 1; will-change: transform; backface-visibility: hidden; }
#x-home-page > .tab-content.x-pull-spring { position: relative; z-index: 1; transition: transform .52s cubic-bezier(.22, 1.45, .36, 1); }
    `;
    document.head.appendChild(style);

    // ---------- 指示线宽度贴住文字 ----------
    function sizeIndicator(tab) {
        const ind = tab.querySelector('.tab-indicator');
        if (!ind) return;
        const label = tab.querySelector('span');
        const w = Math.max(18, Math.round(label ? label.getBoundingClientRect().width : tab.getBoundingClientRect().width * 0.4));
        if (ind.style.getPropertyValue('width') !== w + 'px') ind.style.setProperty('width', w + 'px', 'important');
    }
    function sizeAllIndicators() {
        const row = homeTabs();
        if (!row) return;
        row.querySelectorAll('.tab-indicator').forEach(ind => {
            if (ind.parentElement && getComputedStyle(ind).display !== 'none') sizeIndicator(ind.parentElement);
        });
    }
    // pp.js 后注入的样式会盖掉我们的 !important 规则，分界线改用行内 !important 清除
    function killDividers() {
        const s = screen();
        if (!s) return;
        const off = (el, prop) => { if (el && el.style.getPropertyValue(prop) !== 'none') el.style.setProperty(prop, 'none', 'important'); };
        ['.x-home-tabs', '.x-bottom-nav', '.x-top-bar'].forEach(sel => {
            s.querySelectorAll(sel).forEach(el => { off(el, 'border-bottom'); off(el, 'border-top'); });
        });
    }

    // ---------- 标签行 ----------
    function ensureAddBtn(row) {
        let add = row.querySelector(':scope > .x-tl-add');
        if (add) return add;
        add = document.createElement('div');
        add.className = 'x-tl-add';
        add.title = '时间线';
        add.innerHTML = IC.plus;
        add.onclick = (e) => { e.stopPropagation(); openPage(); };
        row.appendChild(add);
        return add;
    }
    function syncTabRow() {
        const row = homeTabs();
        if (!row) return;
        const list = pinnedList();
        row.querySelectorAll(':scope > .x-tl-tab').forEach(el => {
            if (list.some(t => t.id === el.dataset.tl)) return;
            if (activeTl === el.dataset.tl) leaveTimeline();
            el.remove();
        });
        list.forEach((t, i) => {
            let el = row.querySelector(':scope > .x-tl-tab[data-tl="' + t.id + '"]');
            if (el) {
                const label = el.querySelector('span');
                if (label && label.textContent !== t.name) label.textContent = t.name;
            } else {
                el = document.createElement('div');
                el.className = 'x-tl-tab';
                el.dataset.tl = t.id;
                el.innerHTML = '<span>' + esc(t.name) + '</span>'
                    + '<div class="tab-indicator" style="position:absolute;bottom:0;height:2px;background-color:var(--x-accent);border-radius:2px;display:none"></div>';
                el.onclick = () => activate(t.id);
                const anchor = [...row.children].filter(c => !c.classList.contains('x-tl-add'))[i + 2];
                if (anchor) row.insertBefore(el, anchor); else ensureAddBtn(row).before(el);
            }
        });
        ensureAddBtn(row);
        row.classList.toggle('x-tl-scroll', list.length > 0);
        row.querySelectorAll(':scope > .x-tl-tab').forEach(el => {
            const on = el.dataset.tl === activeTl;
            el.classList.toggle('active', on);
            const ind = el.querySelector('.tab-indicator');
            if (ind) ind.style.display = on ? 'flex' : 'none';
        });
        sizeAllIndicators();
    }

    // ---------- 内容容器 ----------
    function ensureContainer(tl) {
        const home = document.getElementById('x-home-page');
        if (!home) return null;
        let box = document.getElementById('x-tl-box-' + tl.id);
        if (box) return box;
        box = document.createElement('div');
        box.className = 'tab-content x-tl-content';
        box.id = 'x-tl-box-' + tl.id;
        box.style.cssText = 'flex:1 1 0%;min-height:0;overflow-y:auto;display:none;flex-direction:column';
        box.innerHTML = '<div class="tweets-container" style="min-height:100%"></div>';
        const contents = [...home.querySelectorAll(':scope > .tab-content')];
        if (contents.length) contents[contents.length - 1].after(box); else home.appendChild(box);
        return box;
    }
    function renderFeed(tl) {
        const box = ensureContainer(tl);
        if (!box) return;
        const wrap = box.querySelector('.tweets-container');
        const data = feeds[tl.id];
        if (!data || data.loading) {
            renderLoading(tl, wrap);
        } else if (!data.tweets || !data.tweets.length) {
            wrap.innerHTML = '<div class="x-tl-blank"><div class="big">' + esc(tl.name) + '</div>'
                + (data.error ? '<p>' + esc(data.error) + '</p>' : '')
                + '<button class="x-tl-regen" data-act="gen">' + IC.refresh + '生成</button></div>';
        } else {
            wrap.innerHTML = data.tweets.map((t, i) => tweetHTML(t, tl, i)).join('')
                + '<div class="x-tl-tools"><button class="x-tl-regen" data-act="gen">' + IC.refresh + '重新生成</button></div>';
        }
        wrap.onclick = (e) => {
            const gen = e.target.closest('[data-act="gen"]');
            if (gen) { generate(tl); return; }
            const like = e.target.closest('.tweet-action.like');
            if (like) { toggleTlLike(tl, like); return; }
            const mark = e.target.closest('.tweet-action.bookmark');
            if (mark) { toggleTlMark(tl, mark); return; }
            if (e.target.closest('.tweet-action.comment, .tweet-action.retweet, .tweet-more')) {
                toast('不支持');
            }
        };
    }
    function tweetHTML(t, tl, i) {
        const liked = !!t.liked, marked = !!t.marked;
        const handle = String(t.handle || t.name || 'user').replace(/^@/, '');
        return '<div class="tweet-item x-tl-tweet" data-tl="' + tl.id + '" data-idx="' + i + '">'
            + '<img class="tweet-avatar" src="' + esc(window.__getXRandomAvatar ? window.__getXRandomAvatar(handle) : '') + '" alt="' + esc(t.name) + '">'
            + '<div class="tweet-main">'
            + '<div class="tweet-user-info">'
            + '<span class="tweet-user-name">' + esc(t.name) + '</span>'
            + (t.verified ? VERIFIED : '')
            + '<span class="tweet-user-handle">@' + esc(handle) + '</span>'
            + '<span class="tweet-time">·' + esc(t.time || '刚刚') + '</span>'
            + '<div class="tweet-more">' + A_MORE + '</div>'
            + '</div>'
            + '<div class="tweet-content">' + linkify(t.content) + '</div>'
            + '<div class="tweet-actions">'
            + '<div class="tweet-action comment">' + A_CMT + '<span>' + fmt(t.comments) + '</span></div>'
            + '<div class="tweet-action retweet">' + A_RT + '<span>' + fmt(t.retweets) + '</span></div>'
            + '<div class="tweet-action like' + (liked ? ' liked' : '') + '" data-liked="' + liked + '" data-likes="' + (Number(t.likes) || 0) + '">'
            + HEART + '<span class="x-tl-count">' + fmt(t.likes) + '</span></div>'
            + '<div class="tweet-action views">' + A_VIEW + '<span>' + fmt(t.views) + '</span></div>'
            + '<div class="tweet-action bookmark' + (marked ? ' bookmarked' : '') + '">' + A_MARK + '</div>'
            + '</div></div></div>';
    }
    function linkify(raw) {
        return String(raw || '')
            .replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
            .replace(/#([^#\s<]{1,24})/g, '<span class="hashtag" style="color:var(--x-accent);font-weight:600">#$1</span>')
            .replace(/(^|[\s(])@([\w\u4e00-\u9fa5]{1,20})/g, '$1<span style="color:var(--x-accent)">@$2</span>')
            .replace(/\n/g, '<br>');
    }
    function toggleTlLike(tl, btn) {
        const item = btn.closest('.tweet-item');
        const t = feeds[tl.id] && feeds[tl.id].tweets[+item.dataset.idx];
        if (!t) return;
        t.liked = !t.liked;
        t.likes = Math.max(0, (Number(t.likes) || 0) + (t.liked ? 1 : -1));
        btn.dataset.liked = String(t.liked);
        btn.classList.toggle('liked', t.liked);
        const hc = btn.querySelector('.heart-container');
        if (hc) hc.classList.toggle('liked', t.liked);
        const sp = btn.querySelector('.x-tl-count');
        if (sp) sp.textContent = fmt(t.likes);
        saveFeeds();
    }
    function toggleTlMark(tl, btn) {
        const item = btn.closest('.tweet-item');
        const t = feeds[tl.id] && feeds[tl.id].tweets[+item.dataset.idx];
        if (!t) return;
        t.marked = !t.marked;
        btn.classList.toggle('bookmarked', t.marked);
        saveFeeds();
    }
    function renderLoading(tl) {
        const box = ensureContainer(tl);
        if (!box) return;
        box.querySelector('.tweets-container').innerHTML = Array.from({ length: 4 }, () =>
            '<div class="tweet-item x-tl-tweet" style="opacity:.5">'
            + '<div class="tweet-avatar" style="width:48px;height:48px;border-radius:50%;background:#16181c"></div>'
            + '<div class="tweet-main"><div style="height:14px;width:34%;background:#16181c;border-radius:4px;margin-bottom:12px"></div>'
            + '<div style="height:12px;width:90%;background:#16181c;border-radius:4px;margin-bottom:8px"></div>'
            + '<div style="height:12px;width:58%;background:#16181c;border-radius:4px"></div></div></div>').join('')
            + '<div class="x-tl-loading">生成中…</div>';
    }

    // ---------- 标签切换 ----------
    // pp.js 的 switchHomeTab 只负责 display，.active 归位要自己补一次（实测会被后续渲染冲掉）
    function syncNativeActive(attempt) {
        const s = screen();
        if (!s) return;
        const tabs = [...s.querySelectorAll('.x-home-tabs .x-tab')];
        const i = Math.max(0, tabs.findIndex(t => t.classList.contains('active')));
        const el = document.getElementById(NATURAL_CONTENT[i]);
        if (el && getComputedStyle(el).display !== 'none') el.classList.add('active');
        if (attempt < 2) setTimeout(() => syncNativeActive(attempt + 1), 220);
    }
    function backToNative() {
        leaveTimeline();
        syncTabRow();
        try {
            if (typeof window.switchHomeTab === 'function') window.switchHomeTab('for-you');
        } catch (err) {
            console.warn('[X时间线] switchHomeTab 调用失败，改用兜底复位', err);
        }
        // pp.js 的切换偶尔不生效（首页还没渲染完），这里自己核对一次
        const s = screen();
        const tabs = s ? [...s.querySelectorAll('.x-home-tabs .x-tab')] : [];
        const fy = document.getElementById('for-you-content');
        if (s && tabs.length && !tabs.some(t => t.classList.contains('active')) && fy) {
            tabs.forEach((t, i) => {
                t.classList.toggle('active', i === 0);
                t.style.color = i === 0 ? TEXT : MUTED;
                const ind = t.querySelector('.tab-indicator');
                if (ind) ind.style.display = i === 0 ? 'flex' : 'none';
            });
            NATURAL_CONTENT.forEach((cid, i) => {
                const el = document.getElementById(cid);
                if (!el) return;
                el.style.display = i === 0 ? 'flex' : 'none';
                el.classList.toggle('active', i === 0);
            });
        }
        syncNativeActive(0);
    }
    function leaveTimeline() {
        const s = screen();
        if (s) s.querySelectorAll('.x-tl-content').forEach(b => { b.style.display = 'none'; b.classList.remove('active'); });
        activeTl = null;
    }
    function activate(id) {
        const tl = byId(id);
        if (!tl) return;
        activeTl = id;
        const s = screen();
        if (s) s.querySelectorAll('.x-home-tabs .x-tab').forEach(t => {
            t.classList.remove('active');
            t.style.color = MUTED;
            const ind = t.querySelector('.tab-indicator');
            if (ind) ind.style.display = 'none';
        });
        NATURAL_CONTENT.forEach(cid => {
            const el = document.getElementById(cid);
            if (el) { el.style.display = 'none'; el.classList.remove('active'); }
        });
        s.querySelectorAll('.x-tl-content').forEach(b => { b.style.display = 'none'; b.classList.remove('active'); });
        const box = ensureContainer(tl);
        if (box) { box.style.display = 'flex'; box.classList.add('active'); }
        syncTabRow();
        renderFeed(tl);
        if (!feeds[id]) generate(tl);
    }

    // ---------- 生成 ----------
    async function generate(tl) {
        const cfg = (window.db && window.db.apiSettings) || {};
        if (!cfg.url || !cfg.key || !cfg.model) {
            feeds[tl.id] = { tweets: [], error: '未配置 API', updatedAt: Date.now() };
            if (activeTl === tl.id) renderFeed(tl);
            return;
        }
        const st = (feeds[tl.id] = feeds[tl.id] || {});
        if (st.loading) return;
        const prev = Array.isArray(st.tweets) && st.tweets.length ? st.tweets : null;
        st.loading = true;
        if (activeTl === tl.id) renderLoading(tl);
        const gw = await globalWorldview();
        const sys = '你是 X（推特）社交平台里一条自定义时间线「' + tl.name + '」的中文推文生成器。\n\n'
            + '【这条时间线的世界观设定】（用户手写，是你唯一的内容依据）\n'
            + (tl.worldview || '（用户未填写世界观，请自行确立一个自洽主题并保持一致）') + '\n\n'
            + (gw ? '【全局世界观设定】（用户在推特设置里写的，作为背景参考；与上面这条时间线的设定冲突时，以这条时间线的设定为准）\n' + gw + '\n\n' : '')
            + '要求：\n'
            + '1. 只写世界观范围内的内容，不要引入设定之外的主要人物或主线事件；\n'
            + (gw ? '1b. 人物、地点、机构、科技水平等背景要与全局世界观同源，但话题严格限定在这条时间线的分类设定内；\n' : '')
            + '2. 共 8 条互相独立的简体中文推文，作者各不相同，视角多样（角色本人、旁观网友、媒体账号等）；\n'
            + '3. 正文 20-140 字，口语化，可带 #话题# 与 @提及，允许情绪与具体细节；\n'
            + '4. 相对时间从几分钟到几天不等，互动量与该话题热度相称。\n\n'
            + '严格只输出 JSON 数组，禁止解释文字与代码块围栏。每项字段：\n'
            + '{"name":"作者昵称","handle":"不带@的用户名","verified":true或false,"time":"3小时","content":"推文正文","likes":数字,"comments":数字,"retweets":数字,"views":数字}';
        try {
            const res = await fetch(String(cfg.url).replace(/\/$/, '') + '/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
                body: JSON.stringify({
                    model: cfg.model,
                    temperature: cfg.temperatureEnabled ? (cfg.temperature || 0.9) : 0.9,
                    messages: [{ role: 'system', content: sys }, { role: 'user', content: '请生成这条时间线的推文。' }]
                })
            });
            if (!res.ok) throw new Error('接口返回 HTTP ' + res.status);
            const j = await res.json();
            const msg = j && j.choices && j.choices[0];
            const txt = (msg && (msg.message && msg.message.content) || (msg.delta && msg.delta.content)) || '';
            const arr = parseTweets(txt);
            if (!arr.length) throw new Error('返回内容无法解析为推文');
            feeds[tl.id] = { tweets: arr.map((t, i) => Object.assign({ id: tl.id + '_' + i, liked: false, marked: false }, t)), updatedAt: Date.now() };
            saveFeeds();
            _notifyXCharacterTweetsAuto(arr);
        } catch (e) {
            const why = (e && e.message) || String(e);
            if (prev) { feeds[tl.id] = { tweets: prev, updatedAt: st.updatedAt || Date.now() }; toast('生成失败：' + why); }
            else feeds[tl.id] = { tweets: [], error: '生成失败：' + why, updatedAt: Date.now() };
        }
        if (activeTl === tl.id) renderFeed(tl);
    }
    function parseTweets(txt) {
        const raw = String(txt || '').replace(/```json/gi, '').replace(/```/g, '').trim();
        const a = raw.indexOf('['), b = raw.lastIndexOf(']');
        const cand = (a !== -1 && b > a) ? raw.slice(a, b + 1) : raw;
        try { const j = JSON.parse(cand); if (Array.isArray(j)) return j.filter(t => t && t.content); } catch (e) { }
        const out = [];
        let depth = 0, start = -1;
        for (let i = 0; i < raw.length; i++) {
            const c = raw[i];
            if (c === '{') { if (depth++ === 0) start = i; }
            else if (c === '}' && depth > 0 && --depth === 0 && start >= 0) {
                try { const o = JSON.parse(raw.slice(start, i + 1)); if (o && o.content) out.push(o); } catch (e) { }
                start = -1;
            }
        }
        return out;
    }

    // ---------- 管理页 ----------
    function ensurePage() {
        const s = screen();
        if (!s) return null;
        let page = document.getElementById('x-timeline-page');
        if (page) return page;
        page = document.createElement('div');
        page.id = 'x-timeline-page';
        page.innerHTML = '<div class="xtl-head">'
            + '<button class="xtl-round" data-act="close" aria-label="返回">' + IC.back + '</button>'
            + '<div class="xtl-title">时间线</div>'
            + '<button class="xtl-round" data-act="close" aria-label="关闭">' + IC.close + '</button>'
            + '</div>'
            + '<div class="xtl-body">'
            + '<div class="xtl-search">' + IC.search + '<input type="search" placeholder="搜索" spellcheck="false"></div>'
            + '<div class="xtl-sec">已置顶</div><div class="xtl-pinned"></div>'
            + '<div class="xtl-sec foldable"><span>关注</span><span class="chev">' + IC.chev + '</span></div>'
            + '<div class="xtl-follow"></div>'
            + '</div>'
            + '<div class="xtl-fab">'
            + '<div class="xtl-fab-menu">'
            + '<button class="xtl-fab-btn" data-fab="new" aria-label="创建">' + IC.plusThin + '</button>'
            + '<button class="xtl-fab-btn" data-fab="edit" aria-label="编辑">' + IC.pencil + '</button>'
            + '</div>'
            + '<button class="xtl-fab-main" aria-label="添加">' + IC.plusThin + '</button>'
            + '</div>';
        s.appendChild(page);
        page.querySelector('.xtl-search input').addEventListener('input', e => { query = e.target.value.trim(); paintRows(); });
        page.querySelector('.xtl-sec.foldable').onclick = () => { folded = !folded; paintRows(); };
        page.querySelector('.xtl-fab-main').onclick = () => {
            fabOpen = !fabOpen;
            page.querySelector('.xtl-fab').classList.toggle('open', fabOpen);
        };
        page.addEventListener('click', (e) => {
            const inFab = e.target.closest('.xtl-fab');
            if (inFab) {
                const btn = e.target.closest('.xtl-fab-btn');
                if (btn) { collapseFab(); if (btn.dataset.fab === 'new') openEditor(null); else openPicker(); }
                return;
            }
            collapseFab();
            const closer = e.target.closest('[data-act="close"]');
            if (closer) { closePage(); return; }
            const pin = e.target.closest('.xtl-pin');
            if (pin) { setPinned(pin.dataset.tl, pin.dataset.pin === '1'); return; }
            const nm = e.target.closest('.xtl-name');
            if (nm) openEditor(nm.dataset.tl);
        });
        return page;
    }
    function collapseFab() {
        const page = document.getElementById('x-timeline-page');
        if (!page) return;
        fabOpen = false;
        const fab = page.querySelector('.xtl-fab');
        if (fab) fab.classList.remove('open');
    }
    function rowHTML(t, isPinned) {
        return '<div class="xtl-row">'
            + '<div class="xtl-tile">' + topicIcon(t.name) + '</div>'
            + '<div class="xtl-name" data-tl="' + t.id + '">' + esc(t.name) + '</div>'
            + '<button class="xtl-pin' + (isPinned ? ' unpin' : '') + '" data-tl="' + t.id + '" data-pin="' + (isPinned ? '0' : '1') + '" title="' + (isPinned ? '取消置顶' : '置顶') + '">'
            + IC.plusThin + '</button>'
            + '</div>';
    }
    function paintRows() {
        const page = document.getElementById('x-timeline-page');
        if (!page) return;
        const q = query.toLowerCase();
        const hit = (t) => !q || (t.name || '').toLowerCase().includes(q) || (t.worldview || '').toLowerCase().includes(q);
        const pin = pinnedList().filter(hit);
        const fol = timelines.filter(t => !t.pinned && hit(t));
        page.querySelector('.xtl-pinned').innerHTML = pin.length ? pin.map(t => rowHTML(t, true)).join('') : '<div class="xtl-empty">当前无置顶话题</div>';
        const sec = page.querySelectorAll('.xtl-sec')[1];
        sec.classList.toggle('folded', folded);
        page.querySelector('.xtl-follow').style.display = folded ? 'none' : '';
        page.querySelector('.xtl-follow').innerHTML = fol.length ? fol.map(t => rowHTML(t, false)).join('')
            : '<div class="xtl-empty">' + (q ? '没有匹配的时间线' : '当前无关注话题') + '</div>';
    }
    function openPage() {
        const page = ensurePage();
        if (!page) return;
        pageOpen = true; query = ''; folded = false;
        collapseFab();
        page.querySelector('.xtl-search input').value = '';
        paintRows();
        page.classList.add('open');
    }
    function closePage() {
        const page = document.getElementById('x-timeline-page');
        if (page) page.classList.remove('open');
        collapseFab();
        pageOpen = false;
    }
    async function setPinned(id, on) {
        const t = byId(id);
        if (!t) return;
        // 先记下激活态再改数据：写 pinned 会触发观察器重建标签，晚读会被误判成未激活
        const wasActive = (activeTl === id);
        t.pinned = !!on;
        t.pinnedAt = on ? Date.now() : 0;
        t.updatedAt = Date.now();
        if (!on && wasActive) backToNative();
        else syncTabRow();
        paintRows();
        toast(on ? '已置顶 ' + t.name : '已取消置顶 ' + t.name);
        saveTL();
        if (on && !feeds[id]) generate(t);
    }

    // ---------- 编辑器 ----------
    function openPicker() {
        const s = screen();
        if (!s) return;
        if (!timelines.length) { toast('还没有时间线'); return; }
        let mask = document.getElementById('x-tl-pick-mask');
        if (!mask) {
            mask = document.createElement('div');
            mask.id = 'x-tl-pick-mask';
            mask.innerHTML = '<div id="x-tl-pick"><h3>编辑</h3><div class="pick-list"></div></div>';
            s.appendChild(mask);
            mask.addEventListener('click', (e) => {
                if (e.target === mask) { mask.classList.remove('open'); return; }
                const row = e.target.closest('[data-pick]');
                if (row) { mask.classList.remove('open'); openEditor(row.dataset.pick); }
            });
        }
        mask.querySelector('.pick-list').innerHTML = timelines.map(t => '<div class="pick-row" data-pick="' + t.id + '">'
            + '<div class="xtl-tile">' + topicIcon(t.name) + '</div><span>' + esc(t.name) + '</span></div>').join('');
        mask.classList.add('open');
    }
    function openEditor(id) {
        const s = screen();
        if (!s) return;
        const t = id ? byId(id) : null;
        let mask = document.getElementById('x-tl-sheet-mask');
        if (!mask) {
            mask = document.createElement('div');
            mask.id = 'x-tl-sheet-mask';
            mask.innerHTML = '<div id="x-tl-sheet"><h3></h3>'
                + '<label>名称</label><input maxlength="16" placeholder="分类名称">'
                + '<label>世界观</label><textarea placeholder="这个分类里的世界是什么样的"></textarea>'
                + '<div class="btns"><button data-act="del" class="danger">删除</button>'
                + '<button data-act="cancel">取消</button>'
                + '<button data-act="save" class="primary">保存</button></div></div>';
            s.appendChild(mask);
            mask.addEventListener('click', (e) => {
                if (e.target === mask || e.target.closest('[data-act="cancel"]')) { mask.classList.remove('open'); return; }
                const b = e.target.closest('[data-act]');
                if (!b) return;
                if (b.dataset.act === 'save') commitEditor(mask, b.dataset.tl);
                if (b.dataset.act === 'del') removeTimeline(mask, b.dataset.tl);
            });
        }
        mask.querySelector('h3').textContent = t ? '编辑时间线' : '创建时间线';
        mask.querySelector('input').value = t ? t.name : '';
        mask.querySelector('textarea').value = t ? (t.worldview || '') : '';
        mask.querySelector('[data-act="save"]').dataset.tl = id || '';
        mask.querySelector('[data-act="del"]').dataset.tl = id || '';
        mask.querySelector('[data-act="del"]').style.display = t ? '' : 'none';
        mask.classList.add('open');
        setTimeout(() => { try { mask.querySelector('input').focus(); } catch (e) { } }, 80);
    }
    async function commitEditor(mask, id) {
        const name = mask.querySelector('input').value.trim();
        const wv = mask.querySelector('textarea').value.trim();
        if (!name) { toast('请填写分类名称'); return; }
        const old = id ? byId(id) : null;
        const wasActive = !!old && activeTl === old.id;
        let regen = false;
        if (old) {
            regen = (old.worldview || '') !== wv;
            old.name = name; old.worldview = wv; old.updatedAt = Date.now();
            if (regen) delete feeds[old.id];
            if (wasActive) renderFeed(old);
        } else {
            timelines.push({ id: uid(), name: name, worldview: wv, pinned: false, pinnedAt: 0, createdAt: Date.now(), updatedAt: Date.now() });
        }
        mask.classList.remove('open');
        syncTabRow();
        paintRows();
        saveTL();
        if (regen && wasActive) generate(old);
        toast(old ? '已保存' : '已创建 ' + name);
    }
    async function removeTimeline(mask, id) {
        const t = byId(id);
        if (!t) return;
        const wasActive = (activeTl === id);
        const doRemove = async () => {
            timelines = timelines.filter(x => x.id !== id);
            delete feeds[id];
            const box = document.getElementById('x-tl-box-' + id);
            if (box) box.remove();
            if (wasActive) backToNative();
            if (mask) mask.classList.remove('open');
            syncTabRow();
            paintRows();
            saveTL();
            saveFeeds();
            toast('已删除 ' + t.name);
        };
        if (typeof window.__showXConfirm === 'function') {
            window.__showXConfirm({ message: '删除「' + t.name + '」？', okText: '删除', onOk: doRemove });
        } else if (window.confirm('删除时间线「' + t.name + '」？')) {
            doRemove();
        }
    }

    // ---------- 轻提示 ----------
    let toastTimer = null;
    function toast(msg) {
        const s = screen();
        if (!s) return;
        let el = document.getElementById('x-tl-toast');
        if (!el) { el = document.createElement('div'); el.id = 'x-tl-toast'; s.appendChild(el); }
        el.textContent = msg;
        el.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
    }

    // ---------- 挂载 ----------
    let observed = null, mo = null, queued = false;
    const queueSync = () => {
        if (queued) return;
        queued = true;
        (window.requestAnimationFrame || setTimeout)(() => {
            queued = false;
            syncTabRow();
            killDividers();
            if (pageOpen) paintRows();
        }, 16);
    };
    // ---------- 顶部刷新图标：先确认，再按当前分类生成 ----------
    let refreshGuarded = false;
    function installRefreshGuard() {
        if (refreshGuarded) return;
        const s = screen();
        if (!s) return;
        refreshGuarded = true;
        // 捕获阶段拦下 .x-refresh-btn 的 inline onclick="refreshXTweets()"，非首页时不拦
        s.addEventListener('click', (e) => {
            const btn = e.target.closest && e.target.closest('.x-refresh-btn');
            if (!btn || !s.contains(btn)) return;
            const home = document.getElementById('x-home-page');
            if (!home || getComputedStyle(home).display === 'none') return;
            e.preventDefault();
            e.stopPropagation();
            openRefreshConfirm();
        }, true);
    }

    // 当前分类（原生「为你推荐/正在关注」或自定义话题时间线）的刷新确认文案与执行逻辑
    function resolveRefreshTarget() {
        const s = screen();
        const tl = activeTl ? byId(activeTl) : null;
        let label = tl ? tl.name : '';
        if (!label && s) {
            const tab = [...s.querySelectorAll('.x-home-tabs .x-tab')].find(t => t.classList.contains('active'));
            label = ((tab && tab.textContent) || '为你推荐').trim();
        }
        const msg = '是否刷新「' + label + '」话题帖子';
        const run = tl ? () => generate(tl) : () => refreshNative(label);
        return { msg: msg, run: run, label: label };
    }
    function openRefreshConfirm() {
        const t = resolveRefreshTarget();
        if (typeof window.__showXConfirm === 'function') window.__showXConfirm({ message: t.msg, okText: '刷新', onOk: t.run });
        else if (window.confirm(t.msg)) t.run();
    }

    // ---------- 首页下拉刷新（替代顶部 X 图标刷新）----------
    // 按住分类下面的内容往下拉：跟手阻尼、没有任何文字/图标提示 → 松手直接弹回原位 → 弹「是否刷新「xxx」话题帖子」确认框
    let pullBound = false;
    function installPullRefresh() {
        if (pullBound) return;
        const s = screen();
        if (!s) return;
        pullBound = true;

        const MAX_PULL = 92, THRESHOLD = 56, DAMP = 0.52;
        const SPRING_MS = 520, SWALLOW_MS = 420;

        let startY = 0, startX = 0, tracking = false, axis = '', pulling = false, pull = 0, refreshing = false;
        let springTimer = 0, swallowTimer = 0;
        let cur = null;

        const home = () => document.getElementById('x-home-page');
        const activeContent = () => {
            const h = home();
            if (!h) return null;
            return [...h.children].find(c => c.classList && c.classList.contains('tab-content') && getComputedStyle(c).display !== 'none') || null;
        };
        // 列表真正的滚动位置：可能是 tab-content 自己，也可能是里面的 .tweets-container
        const scrollTopOf = (content) => {
            if (!content) return 0;
            const inner = content.querySelector('.tweets-container');
            if (inner && inner.scrollHeight > inner.clientHeight + 4) return inner.scrollTop;
            return content.scrollTop;
        };
        const paint = (p) => {
            pull = p;
            if (cur) cur.style.transform = p > 0 ? 'translate3d(0,' + p.toFixed(2) + 'px,0)' : '';
        };
        const resetIdle = () => {
            clearTimeout(springTimer); springTimer = 0;
            refreshing = false; pulling = false; tracking = false; axis = ''; pull = 0;
            if (cur) {
                cur.classList.remove('x-pull-dragging', 'x-pull-spring');
                cur.style.transform = '';
                cur = null;
            }
        };
        const springBack = () => {
            clearTimeout(springTimer); springTimer = 0;
            if (cur) { cur.classList.remove('x-pull-dragging'); cur.classList.add('x-pull-spring'); cur.style.transform = ''; }
            pull = 0;
            springTimer = setTimeout(() => {
                if (cur) { cur.classList.remove('x-pull-spring'); cur.style.transform = ''; }
            }, SPRING_MS + 40);
        };
        const swallowClick = () => {
            const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
            s.addEventListener('click', swallow, true);
            clearTimeout(swallowTimer);
            swallowTimer = setTimeout(() => s.removeEventListener('click', swallow, true), SWALLOW_MS);
        };
        const endPull = (cancelled) => {
            tracking = false;
            if (!pulling || refreshing) { pulling = false; return; }
            pulling = false;
            swallowClick();
            if (!cancelled && pull >= THRESHOLD) {
                refreshing = true;
                springBack();
                setTimeout(() => { refreshing = false; openRefreshConfirm(); }, 90);
            } else {
                springBack();
            }
        };

        s.addEventListener('touchstart', (e) => {
            if (!e.touches || e.touches.length !== 1) return;
            if (!s.classList.contains('active') || !s.classList.contains('x-on-home')) return;
            if (refreshing) return;
            const tgt = e.target;
            if (!tgt || !tgt.closest) return;
            // 下拉刷新手势热区放大：首页顶栏 + 分类栏 + 内容区都能按住往下拖；只排除悬浮发帖按钮
            if (!tgt.closest('#x-home-page, #x-social-screen > .x-top-bar')) return;
            if (tgt.closest('.compose-btn')) return;
            const h = home();
            if (!h || getComputedStyle(h).display === 'none') return;
            const content = activeContent();
            if (!content) return;
            if (cur) resetIdle();
            cur = content;
            cur.classList.remove('x-pull-spring');
            startY = e.touches[0].clientY;
            startX = e.touches[0].clientX;
            tracking = true; axis = ''; pulling = false; pull = 0;
        }, { passive: true });

        s.addEventListener('touchmove', (e) => {
            if (!tracking) return;
            if (!e.touches || e.touches.length !== 1) { if (pulling) endPull(true); tracking = false; return; }
            const dy = e.touches[0].clientY - startY;
            const dx = e.touches[0].clientX - startX;
            if (!axis) {
                if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
                if (dy > 0 && Math.abs(dy) > Math.abs(dx) && cur && scrollTopOf(cur) <= 0) {
                    cur.classList.remove('x-pull-spring');
                    cur.classList.add('x-pull-dragging');
                    axis = 'v';
                } else {
                    tracking = false;
                    return;
                }
            }
            if (!cur) { tracking = false; return; }
            if (scrollTopOf(cur) > 0) { endPull(true); return; }
            if (dy <= 0) { if (pulling) paint(0); return; }
            if (e.cancelable) e.preventDefault();
            pulling = true;
            paint(Math.min(MAX_PULL, dy * DAMP));
        }, { passive: false });

        s.addEventListener('touchend', () => endPull(false), { passive: true });
        s.addEventListener('touchcancel', () => endPull(true), { passive: true });

        // 离开首页时把没走完的动画复位
        // 改成事件驱动：切屏或首页 class 变化时才检查（不再每 400ms 空转轮询）
        const pullResetCheck = () => {
            if (!cur && !pulling && !refreshing) return;
            if (!s.classList.contains('active') || !s.classList.contains('x-on-home')) resetIdle();
        };
        document.addEventListener('mie:screen-changed', pullResetCheck);
        if (typeof MutationObserver !== 'undefined') {
            new MutationObserver(pullResetCheck).observe(s, { attributes: true, attributeFilter: ['class'] });
        }

        window.__xPullRefresh = { MAX_PULL: MAX_PULL, THRESHOLD: THRESHOLD, openRefreshConfirm: openRefreshConfirm, resolveRefreshTarget: resolveRefreshTarget };
    }

    // ---------- 「正在关注」只让设置里勾选的授权角色发帖（屏蔽路人/未绑定角色） ----------
    const _normKey = (s) => String(s == null ? '' : s).trim().replace(/^@+/, '').replace(/\s+/g, '').toLowerCase();
    const _cleanHandle = (h) => String(h == null ? '' : h).trim().replace(/^@+/, '');
    const DEF_AVATAR = 'https://i.postimg.cc/4xmx7V4R/mmexport1759081128356.jpg';
    async function _readXSettings() {
        const keys = ['xSettings_' + (window.currentAccountId || 'main'), 'xSettings_main'];
        // 优先返回带 boundCharacters 的记录；其次任意可用设置
        for (let i = 0; i < keys.length; i++) {
            const r = await idbGet(keys[i]);
            if (r && Array.isArray(r.boundCharacters)) return r;
        }
        for (let i = 0; i < keys.length; i++) {
            const r = await idbGet(keys[i]);
            if (r) return r;
        }
        return null;
    }
    async function _loadCharacterMap() {
        const map = new Map();
        const add = (c) => {
            if (!c || c.id == null) return;
            const k = String(c.id);
            const prev = map.get(k);
            if (!prev) { map.set(k, c); return; }
            // 合并两份来源，保留更完整的字段（如 xName/xHandle/头像）
            const merged = Object.assign({}, prev, c);
            Object.keys(prev).forEach((key) => {
                if ((merged[key] == null || merged[key] === '') && prev[key] != null && prev[key] !== '') merged[key] = prev[key];
            });
            map.set(k, merged);
        };
        // 先读聊天表，再让主应用内存里的角色数组覆盖（后者通常字段更全）
        try {
            if (window.db && window.db.chats && typeof window.db.chats.toArray === 'function') {
                (await window.db.chats.toArray()).forEach(add);
            }
        } catch (e) { }
        try { ((window.db && Array.isArray(window.db.characters)) ? window.db.characters : []).forEach(add); } catch (e) { }
        return map;
    }
    async function _loadXProfiles() {
        const map = {};
        try {
            const d = await dbp();
            if (!d || !d.objectStoreNames.contains('xCharacterProfiles')) return map;
            const all = await new Promise((resolve) => {
                try {
                    const r = d.transaction('xCharacterProfiles', 'readonly').objectStore('xCharacterProfiles').getAll();
                    r.onsuccess = () => resolve(r.result || []);
                    r.onerror = () => resolve([]);
                } catch (e) { resolve([]); }
            });
            all.forEach((p) => { if (p && (p.characterId != null || p.id != null)) map[String(p.characterId != null ? p.characterId : p.id)] = p; });
        } catch (e) { }
        return map;
    }
    async function allowedPosters() {
        const r = await _readXSettings();
        if (!r || r.characterBinding === false) return [];
        const ids = Array.isArray(r.boundCharacters) ? r.boundCharacters.map(String) : [];
        if (!ids.length) return [];
        const [cmap, pmap] = await Promise.all([_loadCharacterMap(), _loadXProfiles()]);
        const out = [];
        const seen = new Set();
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            if (seen.has(id)) continue;
            seen.add(id);
            const c = cmap.get(id) || {};
            const p = pmap[id] || {};
            const name = p.xName || c.xName || c.name || c.remarkName || '';
            const handle = _cleanHandle(p.xHandle || c.xHandle || c.handle || '');
            if (!name && !handle) continue;
            const canonName = name || handle;
            const canonHandle = handle || canonName;
            const keys = [canonName, canonHandle, p.xName, p.xHandle, c.name, c.remarkName, c.xName, c.xHandle]
                .map(_normKey).filter(Boolean);
            out.push({
                id: id,
                name: canonName,
                handle: canonHandle,
                avatar: p.xAvatar || c.xAvatar || c.xAvatarUrl || (c.settings && c.settings.aiAvatar) || c.avatar || '',
                bio: p.xBio || c.xBio || '',
                verified: !!(p.xVerified != null ? p.xVerified : (c.xVerified != null ? c.xVerified : c.verified)),
                keys: [...new Set(keys)]
            });
        }
        return out;
    }
    function _posterPrompt(posters) {
        if (!posters.length) {
            return '\n\n【「正在关注」作者强制限制（最高优先级）】\n用户没有在设置里授权任何角色在「正在关注」发帖，因此 followingTweets 必须是空数组 []，绝对不要生成路人、网友、媒体或任何虚构账号的推文。forYouTweets 正常生成。';
        }
        const lines = posters.map((p, i) => (i + 1) + '. ' + p.name + (p.handle ? ' (@' + p.handle + ')' : '') + (p.bio ? ' — ' + String(p.bio).slice(0, 100) : '') + (p.avatar ? ' [avatar:' + p.avatar + ']' : '')).join('\n');
        return '\n\n【「正在关注」作者强制限制（最高优先级，必须严格遵守）】\n「followingTweets」数组里的每一条推文，作者必须是且只能是下面这些已在设置里授权发帖的绑定角色：\n'
            + lines + '\n'
            + '要求：\n'
            + '- 每条推文的 user.name 必须与上面角色名完全一致，user.handle 必须是上面给出的 @handle，user.avatar 使用上面给出的头像；\n'
            + '- 「followingTweets」里绝对禁止出现路人、网友、媒体、匿名用户、NPC、未列出的角色或自创账号，也不要写“网友评论”式作者；\n'
            + '- 每位授权角色可以发 1-5 条推文（若只有 1 位授权角色，可由该角色发 5 条），总条数 5-10 条，内容要贴合各自人设、口吻和近况；\n'
            + '- 「forYouTweets」不受此限制，可以包含路人和其他账号。';
    }
    function _parseModelObj(txt) {
        const raw = String(txt || '').replace(/```json/gi, '').replace(/```/g, '').trim();
        const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
        if (a === -1 || b <= a) return null;
        try { return JSON.parse(raw.slice(a, b + 1)); } catch (e) { return null; }
    }
    function _filterFollowingText(txt, posters) {
        const obj = _parseModelObj(txt);
        if (!obj || !Array.isArray(obj.followingTweets)) return null;
        const map = new Map();
        posters.forEach((p) => p.keys.forEach((k) => { if (!map.has(k)) map.set(k, p); }));
        const out = [];
        obj.followingTweets.forEach((t) => {
            if (!t || typeof t !== 'object') return;
            const u = (t.user && typeof t.user === 'object') ? t.user : {};
            const p = map.get(_normKey(u.name)) || map.get(_normKey(u.handle));
            if (!p) return;
            t.user = Object.assign({}, u, {
                name: p.name,
                handle: '@' + _cleanHandle(p.handle),
                avatar: p.avatar || u.avatar || DEF_AVATAR,
                verified: !!p.verified
            });
            out.push(t);
        });
        obj.followingTweets = out;
        return JSON.stringify(obj);
    }
    // ---------- 社交 APP 通知栏：绑定角色发帖 → 顶部 iOS 横幅 ----------
    function _xSocialCut(text, max) {
        var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
        if (s.length > max) s = s.slice(0, max).replace(/[，。！？,.!?;；：:\s]+$/, '') + '…';
        return s;
    }
    function _notifyXCharacterTweets(tweets, posters) {
        try {
            if (!window.MieSocialNotify || !Array.isArray(tweets) || !tweets.length || !Array.isArray(posters) || !posters.length) return;
            var map = new Map();
            posters.forEach(function (p) { (p.keys || []).forEach(function (k) { if (k && !map.has(k)) map.set(k, p); }); });
            var seenAuthors = Object.create(null);
            var shown = 0;
            for (var i = 0; i < tweets.length && shown < 2; i++) {
                var t = tweets[i];
                if (!t || typeof t !== 'object') continue;
                var u = (t.user && typeof t.user === 'object') ? t.user : t;
                var name = u.name || t.name || '';
                var handle = u.handle || t.handle || '';
                var p = map.get(_normKey(name)) || map.get(_normKey(handle)) || null;
                if (!p) continue;
                var authorKey = String(p.id || p.name);
                if (seenAuthors[authorKey]) continue;
                seenAuthors[authorKey] = true;
                var content = _xSocialCut(t.content || t.text || t.full_text || t.body || '', 38);
                window.MieSocialNotify.show({
                    app: 'x',
                    lead: p.name || name,
                    body: '发布了新帖子' + (content ? '：' + content : ''),
                    dedupeKey: 'x-post-' + authorKey + '-' + _normKey(content).slice(0, 36)
                });
                shown++;
            }
        } catch (e) { /* 横幅异常不影响时间线 */ }
    }
    function _notifyXCharacterTweetsAuto(tweets) {
        if (!window.MieSocialNotify || !Array.isArray(tweets) || !tweets.length) return;
        allowedPosters().then(function (posters) { _notifyXCharacterTweets(tweets, posters); }).catch(function () { });
    }
    function _isXTweetGenBody(raw) {
        if (typeof raw !== 'string') return null;
        if (raw.indexOf('forYouTweets') === -1 || raw.indexOf('followingTweets') === -1) return null;
        try {
            const j = JSON.parse(raw);
            if (!j || typeof j !== 'object') return null;
            if (Array.isArray(j.messages)) {
                const sys = j.messages.find((m) => m && m.role === 'system') || j.messages[0];
                if (sys && typeof sys.content === 'string' && sys.content.indexOf('正在关注') !== -1 && sys.content.indexOf('为你推荐') !== -1) return j;
            }
        } catch (e) { }
        return null;
    }
    async function refreshNative(label) {
        // 兼容旧入口：真正的限制在 fetch 层统一拦截（包含自动生成与手动刷新）
        if (typeof window.refreshXTweets !== 'function') return;
        await window.refreshXTweets();
    }
    function installFetchClause() {
        if (window.__xTlFetchWrapped) return;
        window.__xTlFetchWrapped = true;
        const orig = window.fetch;
        window.fetch = function (input, init) {
            const reqObj = (init && typeof init.body === 'string') ? _isXTweetGenBody(init.body) : null;
            if (!reqObj) return orig.call(this, input, init);
            return allowedPosters().catch(() => []).then((posters) => {
                try {
                    const msgs = Array.isArray(reqObj.messages) ? reqObj.messages : null;
                    const sys = msgs ? (msgs.find((m) => m && m.role === 'system') || msgs[0]) : null;
                    if (sys && typeof sys.content === 'string' && sys.content.indexOf('【「正在关注」作者强制限制') === -1) {
                        sys.content += _posterPrompt(posters);
                    }
                } catch (e) { }
                const newInit = Object.assign({}, init, { body: JSON.stringify(reqObj) });
                return orig.call(this, input, newInit).then((res) => {
                    if (!res || !res.ok) return res;
                    const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
                    if (ct && ct.indexOf('json') === -1 && ct.indexOf('event-stream') !== -1) return res;
                    return res.clone().json().then((j) => {
                        try {
                            const ch = j && j.choices && j.choices[0];
                            const msg = ch && (ch.message || ch.delta);
                            if (msg && typeof msg.content === 'string' && msg.content.indexOf('followingTweets') !== -1) {
                                const fixed = _filterFollowingText(msg.content, posters);
                                if (fixed != null) {
                                    msg.content = fixed;
                                    try {
                                        const fx = JSON.parse(fixed);
                                        if (fx && Array.isArray(fx.followingTweets)) _notifyXCharacterTweets(fx.followingTweets, posters);
                                    } catch (e) { /* 忽略 */ }
                                    const h = new Headers(res.headers);
                                    h.delete('content-length'); h.delete('content-encoding'); h.delete('transfer-encoding');
                                    return new Response(JSON.stringify(j), { status: res.status, statusText: res.statusText, headers: h });
                                }
                            }
                        } catch (e) { }
                        return res;
                    }).catch(() => res);
                });
            });
        };
    }

    function boot() {
        const s = screen();
        if (!s) return false;
        if (observed === s) return true;
        observed = s;
        load();
        installRefreshGuard();
        installFetchClause();
        installPullRefresh();
        // 点原生标签：等 pp.js 把切换做完，再退出自定义时间线并把 .active 归位
        s.addEventListener('click', (e) => {
            const tab = e.target.closest && e.target.closest('.x-home-tabs .x-tab');
            if (!tab || !activeTl) return;
            setTimeout(() => { leaveTimeline(); syncTabRow(); syncNativeActive(0); }, 0);
        }, true);
        if (mo) mo.disconnect();
        mo = new MutationObserver(queueSync);
        mo.observe(s, { childList: true, subtree: true });
        return true;
    }
    const ready = () => {
        if (!boot()) return;
        sizeAllIndicators();
        killDividers();
        if (pageOpen) paintRows();
    };
    if (!boot()) {
        const t = setInterval(() => { if (boot()) clearInterval(t); }, 500);
    }
    window.addEventListener('resize', () => { if (screen()) sizeAllIndicators(); });
    // 只在 X 页面开着时才轮询补排版；退出 X 自动停（不再从打开过一次就永远 1.5s 空转）
    if (window.__xLoopWhenActive) window.__xLoopWhenActive(ready, 1500);
    else setInterval(ready, 1500);
    window.__xTimelinesApi = { open: openPage, close: closePage, list: () => timelines, activate, generate, load, sizeAllIndicators };
    window.__xAllowedPosters = () => allowedPosters();
})();
