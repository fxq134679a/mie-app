// X社交 APP：侧边栏「关注的人」
// ① 绑定角色列表里取消「长按头像设置X资料」，点头像只参与打勾绑定
// ② 全屏「关注的人」页：普通点角色 → 该角色的X主页；开启右上角编辑 → 点角色 → 改X资料
(() => {
    const DB_NAME = 'XSocialDB';
    const DEF_AVATAR = 'https://i.postimg.cc/4xmx7V4R/mmexport1759081128356.jpg';

    let _dbp = null;
    const dbp = () => _dbp || (_dbp = new Promise((res) => {
        const r = indexedDB.open(DB_NAME);
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
    }));
    const idbGet = async (store, key) => {
        const d = await dbp();
        if (!d) return null;
        try {
            return await new Promise((res) => {
                const q = d.transaction(store, 'readonly').objectStore(store).get(key);
                q.onsuccess = () => res(q.result || null);
                q.onerror = () => res(null);
            });
        } catch (e) { return null; }
    };
    const idbAll = async (store) => {
        const d = await dbp();
        if (!d) return [];
        try {
            return await new Promise((res) => {
                const q = d.transaction(store, 'readonly').objectStore(store).getAll();
                q.onsuccess = () => res(q.result || []);
                q.onerror = () => res([]);
            });
        } catch (e) { return []; }
    };
    const idbPut = async (store, value) => {
        const d = await dbp();
        if (!d) return false;
        try {
            if (!d.objectStoreNames.contains(store)) return false;
            return await new Promise((res) => {
                const t = d.transaction(store, 'readwrite');
                t.objectStore(store).put(value);
                t.oncomplete = () => res(true);
                t.onerror = () => res(false);
                t.onabort = () => res(false);
            });
        } catch (e) { return false; }
    };

    const screen = () => document.getElementById('x-social-screen');
    const settingKey = () => 'xSettings_' + (window.currentAccountId || 'main');
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const svg = (d, size) => '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="currentColor" aria-hidden="true"><path d="' + d + '"></path></svg>';
    const IC = {
        back: svg('M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L9.2 12z', 20),
        pencil: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="true" aria-hidden="true"><path d="M4.4 19.6h3.3L19.5 7.8a2.3 2.3 0 0 0-3.3-3.3L4.4 16.3z"></path><path d="M14.5 6.4l3.3 3.3"></path></svg>',
        chev: svg('M8.6 5.6 15.4 12l-6.8 6.4 1.4 1.4 8-7.8-8-7.8z', 16)
    };
    const BADGE = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" style="flex:0 0 auto"><path fill="#1d9bf0" d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34Zm-11.71 4.2L6.8 12.46l1.34-1.38 2.4 2.42 5.02-5.3 1.38 1.34-6.4 6.66Z"></path></svg>';

    // ---------- 样式 ----------
    const style = document.createElement('style');
    style.id = 'x-following-style';
    style.textContent = `
      #x-following-page {
        position: absolute; inset: 0; z-index: 520; background: #000; color: #e7e9ea; display: none;
        flex-direction: column; font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      #x-following-page.open { display: flex; animation: xfIn .22s ease; }
      @keyframes xfIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
      #x-following-page .xf-head { flex: 0 0 auto; display: flex; align-items: center; gap: 12px; padding: 44px 12px 10px; }
      #x-following-page .xf-round {
        width: 34px; height: 34px; border-radius: 50%; flex: 0 0 auto; border: none; cursor: pointer;
        background: #16181c; color: #e7e9ea; display: flex; align-items: center; justify-content: center;
      }
      #x-following-page .xf-round:active { background: #202327; }
      #x-following-page .xf-edit.on { background: rgba(29,155,240,.16); color: #1d9bf0; }
      #x-following-page .xf-title { flex: 1; font-size: calc(20px * var(--app-font-scale, 1)); font-weight: 800; }
      #x-following-page .xf-body { flex: 1 1 auto; overflow-y: auto; padding: 6px 16px 24px; }
      #x-following-page .xf-row { display: flex; align-items: center; gap: 12px; padding: 12px 2px; cursor: pointer; }
      #x-following-page .xf-row:active { background: rgba(231,233,234,.06); }
      #x-following-page .xf-avatar { width: 44px; height: 44px; border-radius: 50%; object-fit: cover; flex: 0 0 auto; background: #16181c; }
      #x-following-page .xf-info { flex: 1; min-width: 0; }
      #x-following-page .xf-name {
        display: flex; align-items: center; gap: 4px; font-size: calc(15.5px * var(--app-font-scale, 1)); font-weight: 700; color: #e7e9ea;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      #x-following-page .xf-handle { font-size: calc(13.5px * var(--app-font-scale, 1)); color: #71767b; margin-top: 2px; }
      #x-following-page .xf-mark { color: #71767b; flex: 0 0 auto; display: flex; opacity: 0; transition: opacity .18s ease; }
      #x-following-page.editing .xf-mark { opacity: 1; }
      #x-following-page .xf-empty { padding: 60px 20px; text-align: center; color: #71767b; font-size: calc(14.5px * var(--app-font-scale, 1)); }
      /* 跟随 X 自身主题类 .x-theme-light（夜间模式不挂该类）；不要用全局 .day-mode，否则 X 夜间模式时会串成白底 */
      #x-social-screen.x-theme-light #x-following-page { background: #fff; color: #0f1419; }
      #x-social-screen.x-theme-light #x-following-page .xf-round { background: #eff3f4; color: #0f1419; }
      #x-social-screen.x-theme-light #x-following-page .xf-round:active { background: #d6d9db; }
      #x-social-screen.x-theme-light #x-following-page .xf-row:active { background: rgba(15,20,25,.05); }
      #x-social-screen.x-theme-light #x-following-page .xf-avatar { background: #eff3f4; }
      #x-social-screen.x-theme-light #x-following-page .xf-name { color: #0f1419; }
      #x-social-screen.x-theme-light #x-following-page .xf-handle,
      #x-social-screen.x-theme-light #x-following-page .xf-mark { color: #536471; }
    `;
    document.head.appendChild(style);

    // ---------- ① 绑定角色列表：头像不再触发X资料，去掉长按提示 ----------
    let guarded = false;
    function installBindingGuard() {
        if (guarded) return;
        const s = screen();
        if (!s) return;
        guarded = true;
        ['contextmenu', 'mousedown', 'touchstart'].forEach((type) => {
            s.addEventListener(type, (e) => {
                const t = e.target;
                if (!t || !t.closest) return;
                if (t.closest('#characters-list img[id^="character-avatar-"]')) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            }, true);
        });
    }
    let listMo = null;
    function stripHints() {
        const list = document.getElementById('characters-list');
        if (!list) return;
        if (!listMo || listMo.__host !== list) {
            if (listMo) listMo.disconnect();
            listMo = new MutationObserver(() => { stripHintsNow(list); });
            listMo.__host = list;
            listMo.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
        }
        stripHintsNow(list);
    }
    function stripHintsNow(list) {
        list.querySelectorAll('img').forEach((im) => { if (im.getAttribute('title')) im.removeAttribute('title'); });
        list.querySelectorAll('div').forEach((d) => {
            if (d.children.length) return;
            const t = (d.textContent || '').trim();
            if (/长按.{0,6}设置X资料/.test(t) || t === 'undefined' || t === 'null') d.style.display = 'none';
        });
    }

    // ---------- 数据 ----------
    async function loadList() {
        const st = await idbGet('xSettings', settingKey());
        const ids = (st && Array.isArray(st.boundCharacters)) ? st.boundCharacters : [];
        if (!ids.length) return [];
        let chats = [];
        try { chats = (window.db && window.db.chats) ? await window.db.chats.toArray() : []; } catch (e) { chats = []; }
        const profs = {};
        (await idbAll('xCharacterProfiles')).forEach(p => { if (p && p.characterId) profs[p.characterId] = p; });
        return ids.map((id) => {
            const c = chats.find(x => x.id === id);
            if (!c) return null;
            const p = profs[id] || {};
            const handle = String(p.xHandle || c.name || '').replace(/^@/, '');
            return {
                id: id,
                name: p.xName || c.name || '角色',
                handle: handle || 'user',
                avatar: p.xAvatar || (c.settings && c.settings.aiAvatar) || DEF_AVATAR,
                cover: p.xCover || '',
                bio: p.xBio || '',
                followingCount: p.followingCount || '',
                followersCount: p.followersCount || '',
                verified: !!p.xVerified,
                edited: !!profs[id]
            };
        }).filter(Boolean);
    }

    // ---------- ② 关注的人页面 ----------
    let editMode = false;
    let pageOpen = false;

    function ensurePage() {
        const s = screen();
        if (!s) return null;
        let page = document.getElementById('x-following-page');
        if (page) return page;
        page = document.createElement('div');
        page.id = 'x-following-page';
        page.innerHTML = '<div class="xf-head">'
            + '<button class="xf-round" data-act="close" aria-label="返回">' + IC.back + '</button>'
            + '<div class="xf-title">关注的人</div>'
            + '<button class="xf-round xf-edit" data-act="edit" aria-label="编辑">' + IC.pencil + '</button>'
            + '</div><div class="xf-body"></div>';
        s.appendChild(page);
        page.addEventListener('click', (e) => {
            if (e.target.closest('[data-act="close"]')) { closePage(); return; }
            if (e.target.closest('[data-act="edit"]')) { setEdit(!editMode); return; }
            const row = e.target.closest('.xf-row');
            if (row) pick(row.dataset.id);
        });
        return page;
    }
    function setEdit(on) {
        editMode = !!on;
        const page = document.getElementById('x-following-page');
        if (!page) return;
        page.classList.toggle('editing', editMode);
        page.querySelector('.xf-edit').classList.toggle('on', editMode);
    }
    function paint(rows) {
        const page = document.getElementById('x-following-page');
        if (!page) return;
        page.querySelector('.xf-body').innerHTML = rows.length ? rows.map(r => '<div class="xf-row" data-id="' + esc(r.id) + '">'
            + '<img class="xf-avatar" src="' + esc(r.avatar) + '" alt="" onerror="this.src=\'' + DEF_AVATAR + '\'">'
            + '<div class="xf-info"><div class="xf-name">' + esc(r.name) + (r.verified ? BADGE : '') + '</div>'
            + '<div class="xf-handle">@' + esc(r.handle) + '</div></div>'
            + '<span class="xf-mark">' + IC.pencil + '</span>'
            + '</div>').join('') : '<div class="xf-empty">还没有绑定角色</div>';
    }
    async function refresh() {
        paint(await loadList());
    }
    async function openPage() {
        const page = ensurePage();
        if (!page) return;
        pageOpen = true;
        setEdit(false);
        page.classList.add('open');
        paint([]);
        refresh();
    }
    function closePage() {
        const page = document.getElementById('x-following-page');
        if (page) page.classList.remove('open');
        pageOpen = false;
    }

    // 交给 pp.js 的全屏页面/弹层，结束后再回到本页
    function handOff(elId, run, after) {
        const page = document.getElementById('x-following-page');
        if (page) page.style.display = 'none';
        const t0 = Date.now();
        let opened = false;
        try { run(); } catch (e) { }
        const iv = setInterval(() => {
            const el = document.getElementById(elId);
            const vis = !!el && getComputedStyle(el).display !== 'none';
            if (vis) {
                opened = true;
                if (page && pageOpen) page.style.display = 'none';
                return;
            }
            if (opened) {
                clearInterval(iv);
                if (page && pageOpen) page.style.display = '';
                if (after) after();
            } else if (Date.now() - t0 > 1600) {
                clearInterval(iv);
                if (page && pageOpen) page.style.display = '';
            }
        }, 140);
    }

    // 打开角色 X 主页：关注列表先继续盖在上面，等主页真正显示出来的同一帧再隐藏，避免中间露出首页
    function handOffProfile(elId, run, after) {
        const page = document.getElementById('x-following-page');
        const el = document.getElementById(elId);
        if (!el) { try { run(); } catch (e) { } if (after) after(); return; }
        // 底部「已加载 xx 的主页」提示在打开期间拦掉
        const killToast = () => {
            document.querySelectorAll('.x-toast').forEach((t) => {
                const txt = (t.textContent || '').replace(/\s+/g, ' ').trim();
                if (txt.indexOf('已加载') > -1 && txt.indexOf('的主页') > -1) t.remove();
            });
        };
        if (window.__xFollowToastMo) window.__xFollowToastMo.disconnect();
        const toastMo = new MutationObserver(killToast);
        toastMo.observe(document.body, { childList: true, subtree: true });
        window.__xFollowToastMo = toastMo;
        killToast();
        let opened = false;
        let done = false;
        const t0 = Date.now();
        let mo = null;
        let iv = null;
        const finish = () => {
            if (done) return;
            done = true;
            if (mo) mo.disconnect();
            if (iv) clearInterval(iv);
            if (window.__xFollowToastMo === toastMo) {
                toastMo.disconnect();
                window.__xFollowToastMo = null;
            }
            if (page && pageOpen) page.style.display = '';
            if (after) after();
        };
        const check = () => {
            if (done) return;
            const vis = getComputedStyle(el).display !== 'none';
            if (!opened) {
                if (vis) {
                    opened = true;
                    if (page && pageOpen) page.style.display = 'none';
                } else if (Date.now() - t0 > 1600) {
                    finish();
                }
            } else if (!vis) {
                finish();
            }
        };
        mo = new MutationObserver(check);
        mo.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
        iv = setInterval(check, 60);
        try { run(); } catch (e) { }
        check();
    }

    // pp.js 的账户主页只认 xAccountProfiles 记录，缺了就会去走生成流程；先补一条空主页，
    // 角色的X资料由 pp.js 打开时自行从 xCharacterProfiles 同步
    async function ensureAccountRow(r) {
        if (!r.handle) return;
        if (await idbGet('xAccountProfiles', r.handle)) return;
        await idbPut('xAccountProfiles', {
            handle: r.handle,
            accountInfo: {
                name: r.name,
                handle: '@' + r.handle,
                avatar: r.avatar,
                cover: r.cover || '',
                bio: r.bio || '',
                verified: r.verified,
                verificationType: r.verified ? 'blue' : 'none',
                publicIdentity: '',
                customTag1: null,
                customTag2: null,
                followingCount: r.followingCount || '',
                followersCount: r.followersCount || ''
            },
            tweets: [],
            replies: [],
            likes: [],
            lastUpdated: Date.now()
        });
    }

    async function pick(id) {
        const rows = await loadList();
        const r = rows.find(x => x.id === id);
        if (!r) return;
        if (editMode) {
            if (typeof window.openCharacterXProfile !== 'function') return;
            handOff('character-x-profile-modal', () => window.openCharacterXProfile(id), refresh);
            return;
        }
        if (typeof window.openAccountProfile !== 'function') return;
        await ensureAccountRow(r);
        handOffProfile('account-profile-page', () => window.openAccountProfile(r.name, '@' + r.handle, r.avatar, { source: 'following', characterId: id }), refresh);
    }

    function boot() {
        const s = screen();
        if (!s) return false;
        installBindingGuard();
        stripHints();
        return true;
    }
    if (!boot()) {
        const t = setInterval(() => { if (boot()) clearInterval(t); }, 500);
    }
    // 只在 X 页面开着时守「正在关注」页；退出 X 自动停
    if (window.__xLoopWhenActive) window.__xLoopWhenActive(function () { installBindingGuard(); stripHints(); }, 1200);
    else setInterval(() => { if (screen()) { installBindingGuard(); stripHints(); } }, 1200);

    window.__xOpenFollowingPage = openPage;
    window.__xFollowingApi = { open: openPage, close: closePage, refresh, loadList };
})();
