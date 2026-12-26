/* ============================================================
 * X 社交 APP：发推涨粉机制（2026-12-26 xf3）
 * ------------------------------------------------------------
 * 发帖时全流程只调用一次 AI：复用 pp.js 原生发帖互动生成的那一次请求，
 * 只给它的系统提示词追加受众评分 audience 要求，再从同一份响应里读取
 * 热度 / 转粉倾向 / 擦边度 / 明星八卦度 / 争议度 / 爆款潜质 / 爆款上限；
 * 本模块不额外发任何网络请求，也不用写死的关键词表和固定爆款档位。
 * 1. 浏览 / 点赞 / 转推 / 评论 / 书签：发布成功时一次性到账
 * 2. 粉丝：发布时先到第一批，其余批次在几秒到 30 秒内陆续到账；
 *    分批到账完全走本地计算与持久化（xSettings.xFanPending_<账号>），
 *    不会再调用第二次 AI；刷新 / 重进后只补发本地待发批次
 * 3. 涨粉与爆款倍率由 AI 分数 + 每条推文独立随机值换算：
 *    - 擦边 / 颜值内容通常曝光和转粉更高
 *    - 明星八卦 / 争议爆料爆款概率与倍率更高，偶尔突然爆掉
 *    - 普通内容偶尔也会被算法小推流
 * 不修改 pp.js，只包装 window.publishTweet。
 * ============================================================ */
(() => {
  if (window.__xFollowEngine && window.__xFollowEngine.version === '20261226sn1') return;
  window.__xFollowEngine = { version: '20261226sn1' };

  const DB_NAME = 'XSocialDB';
  const PENDING_PREFIX = 'xFanPending_';
  const BATCH_DELAYS_STRONG = [0, 6000, 15000, 30000];
  const BATCH_DELAYS_NORMAL = [0, 8000, 22000];
  const AI_TIMEOUT_MS = 25000;

  // ---------- IndexedDB 小工具 ----------
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME);
      req.onsuccess = () => {
        const d = req.result;
        d.onversionchange = () => { try { d.close(); } catch (e) { } dbPromise = null; };
        resolve(d);
      };
      req.onerror = () => { dbPromise = null; reject(req.error || new Error('open db failed')); };
    });
    return dbPromise;
  }
  async function idbGet(store, key) {
    const d = await openDB();
    return new Promise((resolve, reject) => {
      try {
        const tx = d.transaction(store, 'readonly');
        const r = tx.objectStore(store).get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      } catch (e) { reject(e); }
    });
  }
  async function idbGetAll(store) {
    const d = await openDB();
    return new Promise((resolve, reject) => {
      try {
        const tx = d.transaction(store, 'readonly');
        const r = tx.objectStore(store).getAll();
        r.onsuccess = () => resolve(r.result || []);
        r.onerror = () => reject(r.error);
      } catch (e) { reject(e); }
    });
  }
  async function idbPut(store, value) {
    const d = await openDB();
    return new Promise((resolve, reject) => {
      try {
        const tx = d.transaction(store, 'readwrite');
        const r = tx.objectStore(store).put(value);
        r.onsuccess = () => resolve(true);
        r.onerror = () => reject(r.error);
      } catch (e) { reject(e); }
    });
  }
  async function idbDelete(store, key) {
    const d = await openDB();
    return new Promise((resolve, reject) => {
      try {
        const tx = d.transaction(store, 'readwrite');
        const r = tx.objectStore(store).delete(key);
        r.onsuccess = () => resolve(true);
        r.onerror = () => reject(r.error);
      } catch (e) { reject(e); }
    });
  }

  // ---------- 账号与数字格式 ----------
  function accId() {
    try {
      if (window.currentAccountId) return String(window.currentAccountId);
    } catch (e) { }
    return 'main';
  }
  function toNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    const s = String(v).trim();
    if (!s) return 0;
    const low = s.toLowerCase();
    if (low.includes('w')) { const n = parseFloat(low.replace('w', '')); return isFinite(n) ? Math.round(n * 10000) : 0; }
    if (low.includes('m')) { const n = parseFloat(low.replace('m', '')); return isFinite(n) ? Math.round(n * 1000000) : 0; }
    if (low.includes('k')) { const n = parseFloat(low.replace('k', '')); return isFinite(n) ? Math.round(n * 1000) : 0; }
    if (low.includes('万')) { const n = parseFloat(low.replace('万', '')); return isFinite(n) ? Math.round(n * 10000) : 0; }
    const n = parseInt(s.replace(/[^\d-]/g, ''), 10);
    return isFinite(n) ? n : 0;
  }
  function trimNum(n) {
    const r = Math.round(n * 10) / 10;
    return (r % 1 === 0) ? String(Math.round(r)) : r.toFixed(1);
  }
  // 与 pp.js 原粉丝数格式保持一致：原值带 w 就继续用 w，带 k/普通数字用 k/m
  function formatFollowerCount(n, original) {
    n = Math.max(0, Math.round(n));
    const low = String(original == null ? '' : original).toLowerCase();
    if (low.includes('w')) {
      if (n >= 10000) return trimNum(n / 10000) + 'w';
      return String(n);
    }
    if (low.includes('m')) {
      if (n >= 1000000) return trimNum(n / 1000000) + 'm';
      if (n >= 1000) return trimNum(n / 1000) + 'k';
      return String(n);
    }
    if (n >= 1000000) return trimNum(n / 1000000) + 'm';
    if (n >= 1000) return trimNum(n / 1000) + 'k';
    return String(n);
  }
  // pp.js 统计数字格式：1万以上 万，1千以上 K
  function fmtStat(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return String(n);
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  // 社交 APP 通知栏：涨粉到账 → 顶部 iOS 横幅（开关在 social_notify.js）
  function notifySocialFans(count, key) {
    try {
      const n = Math.max(0, Math.floor(Number(count) || 0));
      if (n > 0 && window.MieSocialNotify) {
        window.MieSocialNotify.show({ app: 'x', body: n + ' 位新用户关注了你', dedupeKey: key || '' });
      }
    } catch (e) { /* 横幅异常不影响涨粉 */ }
  }

  // ---------- 读取推文文本 / 图片描述 ----------
  function collectAlt(tweet) {
    const parts = [];
    try {
      if (tweet && Array.isArray(tweet.imageDescriptions)) {
        tweet.imageDescriptions.forEach(a => { if (typeof a === 'string') parts.push(a); else if (a && a.alt) parts.push(a.alt); });
      }
      if (tweet && tweet.image && Array.isArray(tweet.image.images)) {
        tweet.image.images.forEach(it => {
          if (typeof it === 'string') return;
          if (it && (it.alt || it.description || it.altText)) parts.push(it.alt || it.description || it.altText);
        });
      }
      if (tweet && Array.isArray(tweet.media)) {
        tweet.media.forEach(it => { if (it && (it.alt || it.description)) parts.push(it.alt || it.description); });
      }
      if (tweet && tweet.alt) parts.push(String(tweet.alt));
    } catch (e) { }
    return parts.filter(Boolean).join('；');
  }
  function hasImage(tweet) {
    try {
      if (!tweet) return false;
      if (tweet.image) {
        if (Array.isArray(tweet.image.images) && tweet.image.images.length) return true;
        if (typeof tweet.image === 'string' && tweet.image) return true;
        if (tweet.image.url || tweet.image.src || tweet.image.type) return true;
      }
      if (Array.isArray(tweet.media) && tweet.media.length) return true;
      if (Array.isArray(tweet.images) && tweet.images.length) return true;
      if (Array.isArray(tweet.imageDescriptions) && tweet.imageDescriptions.some(Boolean)) return true;
      if (tweet.imageUrl) return true;
    } catch (e) { }
    return false;
  }

  // ---------- 朴素随机（按推文 ID 稳定，不同推文不同结果） ----------
  function hashStr(s) {
    let h = 2166136261;
    s = String(s || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

// ---------- 复用发帖原生的那一次 AI 请求 ----------
  // 发帖时 pp.js 本来就会调用一次 AI 生成评论 / 互动 / 通知。
  // 这里不额外发请求，只给那次请求的系统提示词追加 audience 评分要求，
  // 再从同一份响应的克隆里读出评分；粉丝分批到账、刷新补发都不再碰网络。
  const AI_AUDIENCE_INSTRUCTION = [
    '',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    '【额外必须输出：这条推文的受众评分 audience】',
    '除了原有的 stats / comments / mentions 字段外，必须在 JSON 顶层额外增加 "audience" 对象，不要省略，也不要改动原有字段和格式。',
    'audience 内所有分数为 0-100 的整数：{"热度":0,"转粉倾向":0,"擦边度":0,"明星八卦度":0,"争议度":0,"爆款潜质":0,"爆款上限":0,"标签":""}',
    '- 热度：常规传播潜力（话题性、可看性、情绪带动、圈层讨论度）；普通日常偏低，有梗/有信息量/吸睛更高。',
    '- 转粉倾向：路人看完愿意点关注的程度（人设吸引力、持续内容预期、颜值氛围、权威共鸣等）。',
    '- 擦边度：性感、暧昧、擦边、纯欲、身材展示等成人向吸引力；正常内容 0-10。',
    '- 明星八卦度：明星、网红、娱乐圈、恋情、塌房、饭圈等吃瓜相关。',
    '- 争议度：引战、对线、站队、反转、爆料实锤、价值观冲突等。',
    '- 爆款潜质：突然被算法推爆、冲上推荐页/热搜的概率倾向；不要每条都给满分。',
    '- 爆款上限：如果突然爆掉，声量能冲到多大。',
    '- 标签：12 字内概括，如“日常分享”“擦边颜值”“明星恋情”“争议爆料”。',
    '校准：普通日常热度 10-30/转粉 5-20/爆款潜质 5-20/爆款上限 10-30；颜值擦边热度 45-80/转粉 40-80/擦边 55-95/爆款潜质 30-65/上限 35-75；明星八卦 55-95/爆款潜质 35-75/上限 40-85；争议 55-95/爆款潜质 45-85/上限 45-90；叠加可更高但不要默认 90+。按 X 生态：擦边、明星、争议通常互动和涨粉更强，普通内容偶尔被推流。',
    '示例（只示意字段，数值按实际内容判断）："audience":{"热度":55,"转粉倾向":40,"擦边度":0,"明星八卦度":70,"争议度":30,"爆款潜质":50,"爆款上限":60,"标签":"明星恋情"}'
  ].join('\n');

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const nativeEvalEntries = [];

  function extractBodyText(bodyStr) {
    try {
      const j = JSON.parse(bodyStr);
      const out = [];
      if (Array.isArray(j.messages)) {
        j.messages.forEach(m => {
          if (!m) return;
          if (typeof m.content === 'string') out.push(m.content);
          else if (Array.isArray(m.content)) m.content.forEach(p => { if (p && typeof p.text === 'string') out.push(p.text); });
        });
      }
      if (Array.isArray(j.contents)) {
        j.contents.forEach(c => (c && c.parts || []).forEach(p => { if (p && typeof p.text === 'string') out.push(p.text); }));
      }
      return out.join('\n');
    } catch (e) { return ''; }
  }

  function appendAudienceInstruction(bodyStr) {
    try {
      const j = JSON.parse(bodyStr);
      if (Array.isArray(j.messages)) {
        let sys = j.messages.find(m => m && m.role === 'system');
        if (!sys) { sys = { role: 'system', content: '' }; j.messages.unshift(sys); }
        if (typeof sys.content === 'string') sys.content += AI_AUDIENCE_INSTRUCTION;
        else if (Array.isArray(sys.content)) sys.content.push({ type: 'text', text: AI_AUDIENCE_INSTRUCTION });
        else sys.content = AI_AUDIENCE_INSTRUCTION;
      } else if (Array.isArray(j.contents) && j.contents[0] && Array.isArray(j.contents[0].parts)) {
        j.contents[0].parts.push({ text: AI_AUDIENCE_INSTRUCTION });
      } else {
        return bodyStr;
      }
      return JSON.stringify(j);
    } catch (e) { return bodyStr; }
  }

  function extractAIContent(data) {
    const msg = data && data.choices && data.choices[0];
    let txt = (msg && ((msg.message && msg.message.content) || (msg.delta && msg.delta.content))) || '';
    if (!txt && data && data.candidates && data.candidates[0]) {
      txt = ((data.candidates[0].content && data.candidates[0].content.parts) || [])
        .map(p => (p && typeof p.text === 'string' ? p.text : '')).join('\n');
    }
    return String(txt || '');
  }

  function getApiConfig() {
    let cfg = null;
    try { cfg = window.db && window.db.apiSettings; } catch (e) { cfg = null; }
    if (!cfg || !cfg.url || !cfg.key || !cfg.model) return null;
    return {
      url: String(cfg.url).trim(),
      key: String(cfg.key).trim(),
      model: String(cfg.model).trim(),
      provider: cfg.provider || 'newapi'
    };
  }

  function parseNum100(v) {
    if (typeof v === 'number' && isFinite(v)) return clamp(v, 0, 100);
    if (v == null) return null;
    const s = String(v).trim();
    if (!s) return null;
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    return clamp(n, 0, 100);
  }
  function firstField(obj, names) {
    for (let i = 0; i < names.length; i++) {
      if (obj && Object.prototype.hasOwnProperty.call(obj, names[i]) && obj[names[i]] != null && obj[names[i]] !== '') return obj[names[i]];
    }
    return null;
  }
  function normalizeProfile(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const get = names => firstField(raw, names);
    const heat = parseNum100(get(['热度', '传播热度', '热度分', 'heat']));
    const follow = parseNum100(get(['转粉倾向', '涨粉倾向', '吸粉倾向', '转粉', 'follow']));
    const spicy = parseNum100(get(['擦边度', '擦边', '性感度', '黄色程度', 'spicy']));
    const celeb = parseNum100(get(['明星八卦度', '明星度', '娱乐圈度', 'celeb']));
    const drama = parseNum100(get(['争议度', '争议', '引战度', 'drama', 'controversy']));
    const viral = parseNum100(get(['爆款潜质', '爆款概率', '爆款倾向', 'viral']));
    const ceiling = parseNum100(get(['爆款上限', '爆款量级', '爆款声量', 'ceiling']));
    const labelRaw = get(['标签', '内容标签', '类型', 'label']);
    if ([heat, follow, spicy, celeb, drama, viral, ceiling].every(x => x == null)) return null;
    return {
      heat: heat == null ? 15 : heat,
      follow: follow == null ? 10 : follow,
      spicy: spicy == null ? 0 : spicy,
      celeb: celeb == null ? 0 : celeb,
      drama: drama == null ? 0 : drama,
      viral: viral == null ? 10 : viral,
      ceiling: ceiling == null ? 15 : ceiling,
      label: String(labelRaw == null ? '' : labelRaw).slice(0, 20)
    };
  }
  function parseAIProfile(txt) {
    let raw = String(txt || '').trim();
    if (!raw) return null;
    raw = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
    let cand = raw;
    const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
    if (a !== -1 && b > a) cand = raw.slice(a, b + 1);
    let obj = null;
    try { obj = JSON.parse(cand); } catch (e) { obj = null; }
    if (!obj) {
      obj = {};
      const re = /["']?(热度|转粉倾向|擦边度|明星八卦度|争议度|爆款潜质|爆款上限|标签)["']?\s*[:：]\s*("([^"]*)"|'([^']*)'|[^,，\n}]+)/g;
      let m;
      while ((m = re.exec(raw))) {
        let val = m[2] == null ? '' : String(m[2]).trim();
        if ((val[0] === '"' && val[val.length - 1] === '"') || (val[0] === "'" && val[val.length - 1] === "'")) val = val.slice(1, -1);
        obj[m[1]] = val;
      }
    }
    return normalizeProfile(obj);
  }

  function finishNativeEval(entry, txt) {
    try {
      const data = JSON.parse(txt);
      const raw = extractAIContent(data).replace(/```json/gi, '').replace(/```/g, '').trim();
      const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
      const obj = JSON.parse(a !== -1 && b > a ? raw.slice(a, b + 1) : raw);
      const aud = obj.audience || obj['受众评分'] || obj['受众反应'] || obj['audienceScore'] || null;
      let prof = normalizeProfile(aud);
      if (!prof) prof = normalizeProfile(obj);
      entry.profile = prof || null;
      console.log('[x-follow] 复用发帖 AI 评分:', prof ? JSON.stringify(prof) : 'none');
    } catch (e) {
      entry.profile = null;
      console.warn('[x-follow] 解析发帖 AI 评分失败:', (e && e.message) || e);
    }
    entry.done = true;
  }

  // 包装 window.fetch：只给 pp.js 原生发帖互动生成请求追加评分要求，绝不额外发请求
  function installFetchHook() {
    if (window.__xFollowFetchWrapped) return true;
    if (typeof window.fetch !== 'function') return false;
    const orig = window.fetch;
    const wrapped = function (input, init) {
      let entry = null;
      let nextInit = init;
      try {
        const url = typeof input === 'string' ? input : ((input && input.url) || '');
        const method = String((init && init.method) || 'GET').toUpperCase();
        const isAI = url.indexOf('/chat/completions') !== -1 || url.indexOf(':generateContent') !== -1 || url.indexOf(':streamGenerateContent') !== -1;
        const bodyStr = init && typeof init.body === 'string' ? init.body : '';
        const isXGenerator = bodyStr.indexOf('X社交平台的互动生成器') !== -1 || bodyStr.indexOf('请为这条推文生成社交互动数据') !== -1;
        if (method === 'POST' && isAI && isXGenerator) {
          nextInit = Object.assign({}, init, { body: appendAudienceInstruction(bodyStr) });
          entry = { at: Date.now(), prompt: extractBodyText(bodyStr), done: false, profile: null, used: false };
          nativeEvalEntries.push(entry);
          const cut = Date.now() - 10 * 60 * 1000;
          while (nativeEvalEntries.length > 20 && nativeEvalEntries[0].at < cut) nativeEvalEntries.shift();
        }
      } catch (e) { }
      let ret;
      try { ret = orig.call(this, input, nextInit); }
      catch (e) { if (entry) entry.done = true; throw e; }
      if (entry) {
        Promise.resolve(ret).then(res => {
          if (!res || typeof res.clone !== 'function' || res.ok === false) { entry.done = true; return; }
          try {
            res.clone().text().then(txt => finishNativeEval(entry, txt)).catch(() => { entry.done = true; });
          } catch (e) { entry.done = true; }
        }).catch(() => { entry.done = true; });
      }
      return ret;
    };
    wrapped.__xFollowOrig = orig;
    try { window.fetch = wrapped; window.__xFollowFetchWrapped = true; return true; } catch (e) { return false; }
  }

  function findNativeEvalEntry(tweet) {
    const pool = nativeEvalEntries.filter(e => !e.used);
    if (!pool.length) return null;
    const text = String((tweet && tweet.content) || '').trim();
    const snip = text.slice(0, Math.min(40, text.length));
    if (snip) {
      const hit = pool.find(e => e.prompt.indexOf(snip) !== -1);
      if (hit) return hit;
    }
    const alt = collectAlt(tweet);
    if (alt) {
      const s2 = alt.slice(0, 20);
      const h2 = pool.find(e => e.prompt.indexOf(s2) !== -1);
      if (h2) return h2;
    }
    const idTs = Number(String((tweet && tweet.id) || '').replace(/^user_/, ''));
    const recent = pool.filter(e => (isFinite(idTs) && idTs > 0 ? Math.abs(e.at - idTs) < 120000 : Date.now() - e.at < 120000));
    if (recent.length) return recent[0];
    return null;
  }

  async function waitForNativeEvalProfile(tweet) {
    if (!getApiConfig()) return { profile: null, reason: 'no-api' };
    const start = Date.now();
    const deadline = start + 30000;
    let entry = findNativeEvalEntry(tweet);
    while (!entry && Date.now() < start + 4000) {
      await sleep(120);
      entry = findNativeEvalEntry(tweet);
    }
    if (!entry) return { profile: null, reason: 'no-native-call' };
    entry.used = true;
    while (!entry.done && Date.now() < deadline) await sleep(120);
    if (entry.profile) return { profile: entry.profile, reason: 'ai' };
    return { profile: null, reason: 'no-audience' };
  }

  // 未配置 API / 原生发帖 AI 未返回评分 / 中途刷新时的基础兜底：不按关键词写死内容类型，只给普通偏低分
  function fallbackProfile(tweet) {
    const seed = hashStr(String((tweet && tweet.id) || '') + '|' + String((tweet && tweet.content) || '') + '|' + collectAlt(tweet) + '|fallback');
    const r = mulberry(seed);
    return {
      heat: Math.round(12 + r() * 18),
      follow: Math.round(6 + r() * 12),
      spicy: 0,
      celeb: 0,
      drama: 0,
      viral: Math.round(4 + r() * 12),
      ceiling: Math.round(10 + r() * 15),
      label: '普通内容'
    };
  }

  // ---------- 数据生成（全本地，不调用 AI） ----------
  function computeReception(tweet, fans, profileInput) {
    const prof = normalizeProfile(profileInput) || fallbackProfile(tweet);
    const heat = prof.heat / 100;
    const follow = prof.follow / 100;
    const spicy = prof.spicy / 100;
    const celeb = prof.celeb / 100;
    const drama = prof.drama / 100;
    const viral = prof.viral / 100;
    const ceiling = prof.ceiling / 100;
    const notability = clamp(0.45 * celeb + 0.55 * drama, 0, 1);

    const seed = hashStr(String(tweet.id || '') + '|' + String(tweet.content || '') + '|' + collectAlt(tweet) + '|'
      + [prof.heat, prof.follow, prof.spicy, prof.celeb, prof.drama, prof.viral, prof.ceiling].join(','));
    const rnd = mulberry(seed);

    // 基础曝光：粉丝越多，基础曝光越高
    const base = 55 + Math.pow(Math.max(0, fans) + 1, 0.68) * 20;
    // 常规传播倍率：热度 + 擦边吸引力 + 明星/争议关注度，全部来自 AI 评分
    let boost = 0.45 + heat * 1.25 + spicy * 7.0 + notability * 2.8 + (celeb * drama) * 3.2 + (spicy * notability) * 1.8;
    boost = Math.max(0.2, boost);
    let views = base * boost * (0.76 + rnd() * 0.52);

    // 爆款判定：由 AI 的爆款潜质 + 明星/争议关注度决定概率与倍率
    let explodeChance = 0.02 + Math.pow(viral, 1.2) * 0.42 + notability * 0.08 + (spicy * viral) * 0.04;
    explodeChance = clamp(explodeChance, 0.02, 0.5);
    let exploded = false;
    let explodeMul = 1;
    if (rnd() < explodeChance) {
      exploded = true;
      // 明星/争议：爆的时候倍率上限更高；纯擦边/普通：常规倍数
      const hotPart = notability * (5 + ceiling * 10 + viral * 5) * (0.65 + rnd() * 0.7);
      const spicyPart = spicy * (0.4 + rnd() * 0.7);
      explodeMul = clamp(1.65 + rnd() * 1.65 + hotPart + spicyPart, 1.5, 35);
      views *= explodeMul;
    }
    views = Math.max(1, Math.min(200000000, Math.round(views)));

    // 互动率与转粉率
    let likeRate = 0.02 + heat * 0.045 + spicy * 0.075 + notability * 0.02 + rnd() * 0.012;
    let rtRatio = 0.05 + drama * 0.3 + celeb * 0.08 + spicy * 0.06 + rnd() * 0.04;
    let cmtRatio = 0.04 + drama * 0.28 + heat * 0.06 + spicy * 0.05 + rnd() * 0.04;
    let convRate = 0.001 + follow * 0.04 + spicy * 0.024 + notability * 0.004 + rnd() * 0.002;
    likeRate = clamp(likeRate, 0.01, 0.25);
    rtRatio = clamp(rtRatio, 0.03, 0.5);
    cmtRatio = clamp(cmtRatio, 0.03, 0.5);
    convRate = clamp(convRate, 0.0005, 0.06);

    const likes = Math.min(views, Math.round(views * likeRate));
    const retweets = Math.min(likes, Math.round(likes * rtRatio));
    const comments = Math.min(likes, Math.round(likes * cmtRatio));
    const bookmarks = Math.min(likes, Math.round(likes * (0.09 + rnd() * 0.17)));
    let newFans = Math.round(views * convRate);
    if (exploded && notability > 0) newFans = Math.round(newFans * (1 + notability * (0.6 + rnd() * 0.9)));
    newFans = Math.max(0, Math.min(30000, newFans));

    const tier = spicy >= 0.55 ? 'strong' : spicy >= 0.3 ? 'medium' : spicy >= 0.12 ? 'mild' : 'normal';
    const batchStrong = exploded || spicy >= 0.5 || follow >= 0.5 || notability >= 0.45;
    return {
      ai: !!profileInput,
      profile: prof, label: prof.label || '',
      heat: prof.heat, follow: prof.follow, spicy: prof.spicy, celeb: prof.celeb, drama: prof.drama,
      viral: prof.viral, ceiling: prof.ceiling, tier: tier, batchStrong: batchStrong,
      yellow: prof.spicy, controversy: prof.drama, hasImage: hasImage(tweet),
      explodeChance: explodeChance, exploded: exploded, explodeMul: Math.round(explodeMul * 10) / 10,
      views: views, likes: likes, retweets: retweets, comments: comments, bookmarks: bookmarks, newFans: newFans
    };
  }

  // ---------- 粉丝分批方案 ----------
  function splitFans(total, strongOrExploded, tier) {
    total = Math.max(0, Math.round(total));
    if (total <= 5) return [{ fans: total, delay: 0 }];
    const useStrong = strongOrExploded || tier === 'strong';
    const ratios = useStrong ? [0.45, 0.25, 0.18, 0.12] : [0.55, 0.28, 0.17];
    const delays = useStrong ? BATCH_DELAYS_STRONG : BATCH_DELAYS_NORMAL;
    const out = [];
    let remaining = total;
    for (let i = 0; i < ratios.length; i++) {
      let n;
      if (i === ratios.length - 1) n = remaining;
      else {
        n = Math.max(1, Math.floor(total * ratios[i]));
        if (n >= remaining) n = Math.max(1, remaining - 1);
      }
      if (n > 0) out.push({ fans: n, delay: delays[i] || 0 });
      remaining -= n;
    }
    return out;
  }

  // ---------- 写回推文 + 粉丝 ----------
  function maxNum(a, b) { return Math.max(Number(a) || 0, Number(b) || 0); }

  async function savePendingFans(acc, batches, tweetId) {
    if (!batches || !batches.length) return;
    const key = PENDING_PREFIX + acc;
    let rec;
    try { rec = await idbGet('xSettings', key); } catch (e) { rec = null; }
    const list = (rec && Array.isArray(rec.batches)) ? rec.batches.slice() : [];
    batches.forEach(b => { list.push({ fans: b.fans, dueAt: b.dueAt, tweetId: tweetId || '' }); });
    list.sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
    try { await idbPut('xSettings', { id: key, batches: list, updatedAt: Date.now() }); } catch (e) { console.warn('[x-follow] 保存待发粉丝批次失败', e); }
  }

  async function processTweet(tweetId, opts) {
    const acc = accId();
    const listKey = 'userTweets_' + acc;
    let rec, tw;
    try {
      rec = await idbGet('xUserTweets', listKey);
      if (!rec || !Array.isArray(rec.tweets)) return;
      tw = rec.tweets.find(t => t && String(t.id) === String(tweetId));
      if (!tw || tw.xfGrowth) return;
      const interrupted = !!tw.__xFollowDone && !!tw.xfPendingAI;
      if (tw.__xFollowDone && !interrupted) return;

      // 先落盘"已开始处理"，保证同一条推文最多只调用一次 AI；若中途刷新则走兜底补完
      if (!interrupted) {
        tw.__xFollowDone = true;
        tw.xfPendingAI = true;
        try { await idbPut('xUserTweets', rec); } catch (e) { }
      }

      let evalProfile = null;
      let aiSource = 'fallback';
      if (interrupted || (opts && opts.skipAI)) {
        console.warn('[x-follow] 补完中断的推文评估（不再调用 AI）:', String(tweetId));
      } else {
        const captured = await waitForNativeEvalProfile(tw);
        if (captured.profile) {
          evalProfile = captured.profile;
          aiSource = 'ai';
        } else {
          console.warn('[x-follow] 未取到发帖 AI 评分，使用基础兜底:', captured.reason || 'unknown');
        }
      }

      // 重新读取，避免等待 AI 期间覆盖其他变化
      let prof;
      try { prof = await idbGet('xUserProfile', acc); } catch (e) { prof = null; }
      if (!prof) prof = Object.assign({ id: acc }, (window.userProfileData || {}));
      const currentFollowers = toNum(prof.followersCount != null && prof.followersCount !== '' ? prof.followersCount : prof.followers);
      const r = computeReception(tw, currentFollowers, evalProfile);

      // 1) 浏览/点赞/转推/评论/书签：一次性到账
      const oldStats = tw.stats || {};
      const newStats = Object.assign({}, oldStats, {
        views: maxNum(oldStats.views, r.views),
        likes: maxNum(oldStats.likes, r.likes),
        retweets: maxNum(oldStats.retweets, r.retweets),
        comments: maxNum(oldStats.comments, r.comments),
        bookmarks: maxNum(oldStats.bookmarks, r.bookmarks)
      });

      // 2) 粉丝：先到第一批，其余批次持久化；后面只靠本地定时补发
      const batches = splitFans(r.newFans, r.batchStrong, r.tier);
      const now = Date.now();
      const firstFans = batches.length ? batches[0].fans : 0;
      const later = batches.slice(1).map(b => ({ fans: b.fans, dueAt: now + (b.delay || 0) })).filter(b => b.fans > 0 && b.dueAt > now);
      const pendingFans = later.reduce((s, b) => s + b.fans, 0);

      tw.stats = newStats;
      tw.__xFollowDone = true;
      tw.xfPendingAI = false;
      tw.xfGrowth = {
        ai: aiSource === 'ai', label: r.label,
        heat: r.heat, follow: r.follow, spicy: r.spicy, celeb: r.celeb, drama: r.drama, viral: r.viral, ceiling: r.ceiling,
        exploded: r.exploded, explodeChance: Math.round(r.explodeChance * 100) / 100, explodeMul: r.explodeMul,
        newFans: r.newFans, firstFans: firstFans, pendingFans: pendingFans, at: now
      };

      // 写回最新推文记录
      try {
        const latest = await idbGet('xUserTweets', listKey);
        if (latest && Array.isArray(latest.tweets)) {
          const hit = latest.tweets.find(t => t && String(t.id) === String(tweetId));
          if (hit) {
            hit.stats = newStats;
            hit.__xFollowDone = true;
            hit.xfPendingAI = false;
            hit.xfGrowth = tw.xfGrowth;
            rec = latest;
            tw = hit;
          }
        }
        await idbPut('xUserTweets', rec);
      } catch (e) {
        try { await idbPut('xUserTweets', rec); } catch (e2) { console.warn('[x-follow] 保存推文数据失败', e2); }
      }
      if (later.length) await savePendingFans(acc, later, tw.id);

      // 3) 立即到账的粉丝写入资料
      const newTotal = Math.max(0, currentFollowers + firstFans);
      const newStr = formatFollowerCount(newTotal, prof.followers);
      const nowIso = new Date().toISOString();
      prof.followers = newStr;
      prof.followersCount = String(newTotal);
      prof.lastUpdated = nowIso;
      try { await idbPut('xUserProfile', Object.assign({ id: acc }, prof)); } catch (e) { console.warn('[x-follow] 保存粉丝数失败', e); }
      try {
        if (window.userProfileData && typeof window.userProfileData === 'object') {
          window.userProfileData.followers = newStr;
          window.userProfileData.followersCount = String(newTotal);
          window.userProfileData.lastUpdated = nowIso;
        }
      } catch (e) { }

      // 4) 更新界面
      syncSessionTweet(tw);
      patchDetailUI(tw);
      syncFollowerDom(newStr);
      try {
        if (typeof window.showXToast === 'function') {
          if (firstFans > 0) window.showXToast('新增粉丝 ' + firstFans + ' 位', 'success');
          else if (r.newFans <= 0) window.showXToast('这条推文暂未涨粉', 'info');
        }
      } catch (e) { }
      if (firstFans > 0) notifySocialFans(firstFans, 'x-first-' + tw.id);
      console.log('[x-follow] 发推涨粉:', JSON.stringify({
        id: tw.id, ai: aiSource === 'ai', label: r.label,
        heat: r.heat, follow: r.follow, spicy: r.spicy, celeb: r.celeb, drama: r.drama, viral: r.viral, ceiling: r.ceiling,
        hasImage: r.hasImage, tier: r.tier, exploded: r.exploded,
        explodeChance: Math.round(r.explodeChance * 100) / 100, explodeMul: r.explodeMul,
        views: newStats.views, likes: newStats.likes, retweets: newStats.retweets, comments: newStats.comments,
        bookmarks: newStats.bookmarks, newFans: r.newFans, firstFans: firstFans, pendingFans: pendingFans,
        fans: currentFollowers + '→' + newTotal
      }));
    } catch (e) {
      console.warn('[x-follow] 处理新推文失败', e);
    }
  }

  async function recoverInterruptedTweets() {
    try {
      const recs = await idbGetAll('xUserTweets');
      for (let i = 0; i < recs.length; i++) {
        const list = (recs[i] && recs[i].tweets) || [];
        for (let j = 0; j < list.length; j++) {
          const t = list[j];
          if (t && t.__xFollowDone && t.xfPendingAI && !t.xfGrowth) {
            await processTweet(t.id, { skipAI: true });
          }
        }
      }
    } catch (e) { }
  }

  // ---------- 后续批次到账（纯本地，不调用 API） ----------
  let flushing = false;
  async function flushPendingFans() {
    if (flushing) return;
    flushing = true;
    try {
      const acc = accId();
      const key = PENDING_PREFIX + acc;
      let rec;
      try { rec = await idbGet('xSettings', key); } catch (e) { return; }
      if (!rec || !Array.isArray(rec.batches) || !rec.batches.length) return;
      const now = Date.now();
      const due = rec.batches.filter(b => b && Number(b.dueAt) <= now && Number(b.fans) > 0);
      if (!due.length) return;
      const rest = rec.batches.filter(b => !(b && Number(b.dueAt) <= now && Number(b.fans) > 0));
      const add = due.reduce((s, b) => s + (Number(b.fans) || 0), 0);
      const prof = await idbGet('xUserProfile', acc);
      if (!prof) return;
      const curr = toNum(prof.followersCount != null && prof.followersCount !== '' ? prof.followersCount : prof.followers);
      const newTotal = Math.max(0, curr + add);
      const newStr = formatFollowerCount(newTotal, prof.followers);
      const nowIso = new Date().toISOString();
      prof.followers = newStr;
      prof.followersCount = String(newTotal);
      prof.lastUpdated = nowIso;
      await idbPut('xUserProfile', Object.assign({ id: acc }, prof));
      if (rest.length) await idbPut('xSettings', { id: key, batches: rest, updatedAt: Date.now() });
      else { try { await idbDelete('xSettings', key); } catch (e) { } }
      try {
        if (window.userProfileData && typeof window.userProfileData === 'object') {
          window.userProfileData.followers = newStr;
          window.userProfileData.followersCount = String(newTotal);
          window.userProfileData.lastUpdated = nowIso;
        }
      } catch (e) { }
      syncFollowerDom(newStr);
      try { if (typeof window.showXToast === 'function') window.showXToast('新增粉丝 ' + add + ' 位', 'success'); } catch (e) { }
      notifySocialFans(add, 'x-batch-' + Math.floor(Date.now() / 1000));
      console.log('[x-follow] 粉丝批次到账:', JSON.stringify({ add: add, fans: curr + '→' + newTotal, remaining: rest.length }));
    } catch (e) {
      console.warn('[x-follow] 批次到账失败', e);
    } finally {
      flushing = false;
    }
  }

  function syncSessionTweet(tw) {
    try {
      const raw = sessionStorage.getItem('currentTweetData');
      if (!raw) return;
      const cur = JSON.parse(raw);
      if (cur && String(cur.id) === String(tw.id)) {
        cur.stats = Object.assign({}, cur.stats || {}, tw.stats);
        cur.xfGrowth = tw.xfGrowth;
        sessionStorage.setItem('currentTweetData', JSON.stringify(cur));
      }
    } catch (e) { }
  }

  function patchDetailUI(tw) {
    try {
      const curRaw = sessionStorage.getItem('currentTweetData');
      let cur = null;
      try { cur = JSON.parse(curRaw || 'null'); } catch (e) { cur = null; }
      if (cur && cur.id != null && String(cur.id) !== String(tw.id)) return;
      const st = tw.stats || {};
      const viewsEl = document.getElementById('tweet-detail-views');
      if (viewsEl) viewsEl.textContent = fmtStat(st.views);
      const box = document.getElementById('tweet-detail-stats');
      if (box) {
        const rows = box.children;
        const setRow = (i, val) => {
          const row = rows && rows[i];
          if (!row) return;
          const spans = row.querySelectorAll('span');
          if (spans && spans.length) spans[0].textContent = fmtStat(val);
        };
        setRow(0, st.retweets);
        setRow(1, st.likes);
        setRow(2, st.bookmarks);
      }
    } catch (e) { }
  }

  function syncFollowerDom(newStr) {
    try {
      const ids = ['x-profile-followers-count', 'x-drawer-followers', 'message-detail-followers'];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = newStr;
      });
      document.querySelectorAll('#x-profile-page [id*="followers-count"], #x-drawer [id*="followers"]').forEach(el => {
        if (el && !el.children.length) el.textContent = newStr;
      });
    } catch (e) { }
  }

  // ---------- 监听新发布的推文 ----------
  const inFlight = new Set();
  function watchNewTweet(startTs) {
    let tries = 0;
    let stopped = false;
    const timer = setInterval(async () => {
      if (stopped) return;
      tries++;
      if (tries > 45) { stopped = true; clearInterval(timer); return; }
      let rec;
      try { rec = await idbGet('xUserTweets', 'userTweets_' + accId()); } catch (e) { return; }
      if (stopped) return;
      const list = (rec && rec.tweets) || [];
      const fresh = list.filter(t => {
        if (!t || String(t.id || '').indexOf('user_') !== 0 || t.__xFollowDone) return false;
        const idTs = Number(String(t.id).slice(5));
        return isFinite(idTs) ? idTs >= startTs - 2500 : true;
      });
      if (!fresh.length) return;
      stopped = true;
      clearInterval(timer);
      // 留给 x_bridge 的图片/图片描述补丁一点时间，再按最终内容评估
      fresh.forEach(t => {
        const tid = String(t.id);
        if (inFlight.has(tid)) return;
        inFlight.add(tid);
        setTimeout(() => {
          Promise.resolve(processTweet(tid)).catch(() => { }).then(() => { inFlight.delete(tid); });
        }, 600);
      });
    }, 120);
  }

  function wrapPublish() {
    if (window.__xFollowPublishWrapped) return true;
    if (typeof window.publishTweet !== 'function') return false;
    const orig = window.publishTweet;
    const wrapped = function () {
      const startTs = Date.now();
      const ret = orig.apply(this, arguments);
      watchNewTweet(startTs);
      return ret;
    };
    window.__xFollowPublishWrapped = true;
    try { window.publishTweet = wrapped; } catch (e) { }
    return true;
  }

  let tries = 0;
  const boot = setInterval(() => {
    const okHook = installFetchHook();
    const ok = wrapPublish();
    if ((ok && okHook) || ++tries > 80) clearInterval(boot);
  }, 250);
  installFetchHook();

  // 定时补发到期粉丝批次；重进/切回前台也会立即检查（全部本地，不调 API）
  setInterval(flushPendingFans, 2000);
  try { document.addEventListener('visibilitychange', () => { if (!document.hidden) flushPendingFans(); }); } catch (e) { }
  setTimeout(flushPendingFans, 1200);
  setTimeout(recoverInterruptedTweets, 900);

  window.__xFollowApi = {
    version: '20261226sn1',
    hasImage: hasImage,
    collectAlt: collectAlt,
    audienceInstruction: AI_AUDIENCE_INSTRUCTION,
    normalizeProfile: normalizeProfile,
    parseProfile: parseAIProfile,
    compute: computeReception,
    splitFans: splitFans,
    process: processTweet,
    flush: flushPendingFans
  };
})();