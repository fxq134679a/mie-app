// --- 角色导入与创建模块 ---

/* 新建角色没设头像时的默认头像：白灰底 + 白色人形剪影（和角色小号/叽里叽里/X 默认头像同款），内联 SVG 不依赖网络 */
const DEFAULT_CHAR_AVATAR = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
    + '<rect width="100" height="100" fill="#eef0f3"/>'
    + '<circle cx="50" cy="35" r="19" fill="#ffffff"/>'
    + '<path d="M50 61C28 61 14 76 11 100h78c-3-24-17-39-39-39z" fill="#ffffff"/>'
    + '</svg>'
);
/* 旧版默认的蓝底小人头像：启动时把仍用它的角色迁移成新的灰白默认头像 */
const LEGACY_DEFAULT_CHAR_AVATAR = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PGNpcmNsZSBjeD0iNTAiIGN5PSI1MCIgcj0iNTAiIGZpbGw9IiM0QTkwRTIiLz48Y2lyY2xlIGN4PSI1MCIgY3k9IjQwIiByPSIxNSIgZmlsbD0iI0ZGRiIvPjxwYXRoIGQ9Ik01MCA2NSBRMzUgNzUgNTAgODUgUTY1IDc1IDUwIDY1WiIgZmlsbD0iI0ZGRiIvPjwvc3ZnPg==';
/* 旧版用户默认头像（网络图）：启动时把仍是它的「我」头像也迁移成灰白默认头像 */
const LEGACY_DEFAULT_MY_AVATAR = 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg';
function defaultCharAvatar() { return DEFAULT_CHAR_AVATAR; }
window.defaultCharAvatar = defaultCharAvatar;
function repairDefaultCharAvatars() {
    if (typeof db === 'undefined' || !db) return 0;
    let fixed = 0;
    for (const c of (Array.isArray(db.characters) ? db.characters : [])) {
        if (!c || c.altOf) continue;
        if (c.avatar === LEGACY_DEFAULT_CHAR_AVATAR) { c.avatar = DEFAULT_CHAR_AVATAR; fixed++; }
        if (c.myAvatar === LEGACY_DEFAULT_MY_AVATAR) { c.myAvatar = DEFAULT_CHAR_AVATAR; fixed++; }
    }
    for (const g of (Array.isArray(db.groups) ? db.groups : [])) {
        if (g && g.me && g.me.avatar === LEGACY_DEFAULT_MY_AVATAR) { g.me.avatar = DEFAULT_CHAR_AVATAR; fixed++; }
    }
    if (fixed && typeof saveData === 'function') { try { saveData(); } catch (e) { } }
    return fixed;
}
window.repairDefaultCharAvatars = repairDefaultCharAvatars;

let pendingImportData = null;
/* 手动创建：右上角上传的 TXT 正文，创建时直接写进角色人设 */
let pendingManualPersona = '';
let pendingManualPersonaFile = '';

function resetManualPersonaStaging() {
    pendingManualPersona = '';
    pendingManualPersonaFile = '';
    const state = document.getElementById('addchar-txt-state');
    if (state) state.style.display = 'none';
    const myName = document.getElementById('my-name-for-char');
    if (myName) myName.required = true;
}

function renderManualPersonaState() {
    const state = document.getElementById('addchar-txt-state');
    if (!state) return;
    if (!pendingManualPersona) { state.style.display = 'none'; return; }
    document.getElementById('addchar-txt-name').textContent = pendingManualPersonaFile || '人设.txt';
    document.getElementById('addchar-txt-sub').textContent = `已作为人设 · ${pendingManualPersona.length.toLocaleString()} 字`;
    state.style.display = '';
}

function readTxtFile(file) {
    return file.arrayBuffer().then(buf => {
        try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
        catch (e) {
            /* 中文 TXT 常见 GBK/GB18030 编码，UTF-8 解不动时退回 */
            try { return new TextDecoder('gb18030').decode(buf); }
            catch (e2) { return new TextDecoder('utf-8').decode(buf); }
        }
    });
}

/* 2026-12-26：人设文件读取 —— 支持 TXT / Word .docx（mammoth 优先，失败回退 JSZip 解 word/document.xml） */
function cleanPersonaText(text) {
    return String(text || '')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
async function readDocxPersonaText(file) {
    const arrayBuffer = await file.arrayBuffer();
    /* 1) mammoth（本地 libs/mammoth.browser.min.js，懒加载） */
    try {
        if (typeof mammoth === 'undefined' && typeof window.ensureMammothLoaded === 'function') {
            await window.ensureMammothLoaded();
        }
        if (typeof mammoth !== 'undefined' && mammoth && typeof mammoth.extractRawText === 'function') {
            const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer.slice(0) });
            const text = cleanPersonaText(result && result.value);
            if (text) return text;
        }
    } catch (e) {
        console.warn('[Persona] mammoth 解析 docx 失败，尝试回退:', e);
    }
    /* 2) 回退：JSZip 解包读 word/document.xml */
    try {
        let JSZipLib = (typeof JSZip !== 'undefined') ? JSZip : null;
        if (!JSZipLib && typeof window.wbEnsureJSZipLoaded === 'function') JSZipLib = await window.wbEnsureJSZipLoaded();
        if (JSZipLib) {
            const zip = await JSZipLib.loadAsync(arrayBuffer);
            const doc = zip.file('word/document.xml');
            if (doc) {
                const xml = await doc.async('string');
                const paras = xml.match(/<w:p[\s\S]*?<\/w:p>|<w:p[^>]*\/>/g) || [];
                const plain = paras.map(p => {
                    const runs = p.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || [];
                    return runs.map(r => r.replace(/<[^>]+>/g, '')).join('');
                }).join('\n');
                const text = cleanPersonaText(plain.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
                if (text) return text;
            }
        }
    } catch (e2) {
        console.warn('[Persona] ZIP 回退解析 docx 失败:', e2);
    }
    throw new Error('Word 文档解析失败，请确认是 .docx 文件（旧版 .doc 请另存为 .docx）');
}
/* 统一入口：.txt（UTF-8 / GBK）与 .docx */
async function readPersonaFileText(file) {
    const name = (file && file.name) || '';
    if (/\.docx$/i.test(name)) return cleanPersonaText(await readDocxPersonaText(file));
    const text = (typeof readTxtFile === 'function') ? await readTxtFile(file) : await file.text();
    return cleanPersonaText(text);
}
window.readPersonaFileText = readPersonaFileText;
window.readDocxPersonaText = readDocxPersonaText;

async function handleManualPersonaTxt(file) {
    if (!file) return;
    if (!/\.(txt|docx)$/i.test(file.name || '')) return showToast('只支持 .txt / .docx 文件');
    try {
        const text = await readPersonaFileText(file);
        if (!text.trim()) return showToast('这个文件没有内容');
        pendingManualPersona = text;
        pendingManualPersonaFile = file.name;
        renderManualPersonaState();
        /* 名字默认 char，用户仍可改 */
        ['char-real-name', 'char-remark-name'].forEach(id => {
            const el = document.getElementById(id);
            if (el && !el.value.trim()) el.value = 'char';
        });
        const myName = document.getElementById('my-name-for-char');
        if (myName) myName.required = false;
        showToast('人设已载入，创建后自动写入');
    } catch (e) {
        console.error('人设文件读取失败', e);
        showToast('人设文件读取失败（' + String(e && e.message || '请重试') + '）');
    }
}

// 分段切换逻辑（模块级，供启动绑定与打开时补绑共用）
function addcharSwitchTab(mode) {
    const segManual = document.getElementById('addchar-tab-manual');
    const segImport = document.getElementById('addchar-tab-import');
    const paneManual = document.getElementById('addchar-manual-pane');
    const paneImport = document.getElementById('addchar-import-pane');
    if (!segManual || !segImport || !paneManual || !paneImport) return;
    const manual = mode === 'manual';
    segManual.classList.toggle('on', manual);
    segImport.classList.toggle('on', !manual);
    paneManual.style.display = manual ? '' : 'none';
    paneImport.style.display = manual ? 'none' : '';
    const txtBtn = document.getElementById('addchar-txt-btn');
    if (txtBtn) txtBtn.style.display = manual ? '' : 'none';
    // 切到导入时，手动输入框不再参与校验（已载入 TXT 人设时「我的姓名」可留空）
    paneManual.querySelectorAll('input').forEach(i => {
        i.required = manual && !(pendingManualPersona && i.id === 'my-name-for-char');
    });
}

// 双保险绑定：部分 iOS WKWebView 环境下启动期绑定会失效（同 more_menu 问题），
// 打开弹窗时补绑一次，且用「容器事件委托 + 按钮直绑」两条路同时兜住
function ensureAddCharTabsBound() {
    const seg = document.getElementById('addchar-segment');
    if (!seg) return;
    if (seg.dataset.tabsBound === '1') return;
    seg.dataset.tabsBound = '1';
    // 路线1：容器委托
    seg.addEventListener('click', (e) => {
        const btn = e.target.closest('.addchar-seg-btn');
        if (!btn) return;
        addcharSwitchTab(btn.id === 'addchar-tab-import' ? 'import' : 'manual');
    });
    // 路线2：逐钮直绑（iOS 兼容）
    const segManual = document.getElementById('addchar-tab-manual');
    const segImport = document.getElementById('addchar-tab-import');
    if (segManual) segManual.addEventListener('click', () => addcharSwitchTab('manual'));
    if (segImport) segImport.addEventListener('click', () => addcharSwitchTab('import'));
}

function setupAddCharModal() {
    // 手动创建 / 导入酒馆卡 分段切换
    const segManual = document.getElementById('addchar-tab-manual');
    const segImport = document.getElementById('addchar-tab-import');
    const paneManual = document.getElementById('addchar-manual-pane');
    const paneImport = document.getElementById('addchar-import-pane');
    if (segManual && segImport && paneManual && paneImport) {
        ensureAddCharTabsBound();

        // 右上角「上传 TXT 人设」
        const txtBtn = document.getElementById('addchar-txt-btn');
        const txtInput = document.getElementById('addchar-txt-input');
        if (txtBtn && txtInput) {
            txtBtn.addEventListener('click', () => txtInput.click());
            txtInput.addEventListener('change', async () => {
                const file = txtInput.files && txtInput.files[0];
                await handleManualPersonaTxt(file);
                txtInput.value = '';
            });
        }
        document.getElementById('addchar-txt-clear')?.addEventListener('click', resetManualPersonaStaging);

        // 每次打开弹窗都丢掉上一次没创建的暂存，避免下次手动创建误带人设
        const modalEl = document.getElementById('add-char-modal');
        if (modalEl && !modalEl.__personaStagingWatched) {
            modalEl.__personaStagingWatched = true;
            new MutationObserver(() => {
                if (modalEl.classList.contains('visible')) resetManualPersonaStaging();
            }).observe(modalEl, { attributes: true, attributeFilter: ['class'] });
        }

        // 导入酒馆卡：复用聊天页设置图标的同一套认证 + 导入管线
        const importZone = document.getElementById('addchar-import-zone');
        if (importZone) {
            importZone.addEventListener('click', () => {
                const cardInput = document.getElementById('character-card-input');
                if (!cardInput) { showToast('导入组件未加载，请刷新页面'); return; }
                if (db.stUnlocked) {
                    document.getElementById('add-char-modal').classList.remove('visible');
                    cardInput.click();
                } else {
                    // 未认证：叠开认证弹窗（DOM 顺序在 add-char-modal 之后，自然盖在上面）
                    const unlockModal = document.getElementById('st-unlock-modal');
                    if (unlockModal) {
                        unlockModal.classList.add('visible');
                    } else {
                        document.getElementById('add-char-modal').classList.remove('visible');
                        cardInput.click();
                    }
                }
            });
        }
    }

    document.getElementById('add-char-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const newChar = {
            peekData: {}, 
            id: `char_${Date.now()}`,
            realName: document.getElementById('char-real-name').value,
            remarkName: document.getElementById('char-remark-name').value,
            persona: pendingManualPersona,
            avatar: DEFAULT_CHAR_AVATAR,
            myName: document.getElementById('my-name-for-char').value || 'user',
            myRemarkName: '',
            myPersona: '',
            myAvatar: DEFAULT_CHAR_AVATAR,
            theme: 'white_pink',
            maxMemory: 100,
            chatBg: '',
            history: [],
            isPinned: false,
            status: '在线',
            worldBookIds: [],
            useCustomBubbleCss: false,
            customBubbleCss: '',
            bilingualBubbleStyle: 'under',
            koreanModeEnabled: false,
            unreadCount: 0,
            memoryJournals: [],
            journalWorldBookIds: [],
            peekScreenSettings: { wallpaper: '', customIcons: {}, unlockAvatar: '' },
            lastUserMessageTimestamp: null,
            statusPanel: {
                enabled: false,
                promptSuffix: '',
                regexPattern: '',
                replacePattern: '',
                historyLimit: 3,
                currentStatusRaw: '',
                currentStatusHtml: '',
                history: []
            },
            autoReply: {
                enabled: false,
                interval: 60,
                lastTriggerTime: 0
            },
            /* 新建角色默认可发动态（总开关默认关闭） */
            communitySettings: { enabled: true, allowComment: true }
       };
        db.characters.push(newChar);
        await saveData();
        renderChatList();
        // 联系人页同步刷新：新创建的角色立刻出现在联系人卡片里（不等下次重启）
        if (typeof renderContactList === 'function') { try { renderContactList(); } catch (e) { /* 忽略 */ } }
        document.getElementById('add-char-modal').classList.remove('visible');
        resetManualPersonaStaging();
        showToast(`角色“${newChar.remarkName}”创建成功！`);
        promptForBackupIfNeeded('new_char');
    });
}

const CARD_DEFAULT_AVATAR = DEFAULT_CHAR_AVATAR;

function _readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.onerror = () => reject(new Error('读取文件失败。'));
        reader.readAsArrayBuffer(file);
    });
}

function _readFileAsText(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.onerror = () => reject(new Error('读取JSON文件失败。'));
        reader.readAsText(file, 'UTF-8');
    });
}

function _readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.onerror = () => reject(new Error('读取图片失败。'));
        reader.readAsDataURL(file);
    });
}

/* 酒馆卡文本块：可能是裸 JSON，也可能是 UTF-8 JSON 的 base64（标准 chara/ccv3 写法） */
function _parseCardJsonText(raw) {
    const s = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').trim();
    if (!s) return null;
    try {
        const o = JSON.parse(s);
        if (o && typeof o === 'object') return o;
    } catch (e) { /* 继续按 base64 解 */ }
    let b64 = s.replace(/\s+/g, '');
    if (!b64 || !/^[A-Za-z0-9+/_\-]+=*$/.test(b64)) return null;
    if (/[-_]/.test(b64)) b64 = b64.replace(/-/g, '+').replace(/_/g, '/');
    b64 += '='.repeat((4 - (b64.length % 4)) % 4);
    let bin;
    try { bin = atob(b64); } catch (e) { return null; }
    try {
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const txt = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '').trim();
        const o = JSON.parse(txt);
        if (o && typeof o === 'object') return o;
    } catch (e) { /* 不是有效 JSON */ }
    return null;
}

/* zTXt / 压缩 iTXt 用：PNG 里的压缩流是 zlib 格式，浏览器自带 DecompressionStream 就能解 */
async function _inflateCardBytes(bytes) {
    try {
        if (typeof DecompressionStream !== 'function' || typeof Response !== 'function') return null;
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
        const buf = await new Response(stream).arrayBuffer();
        return new Uint8Array(buf);
    } catch (e) {
        return null;
    }
}

/* 解析 PNG 的 tEXt / zTXt / iTXt 文本块，只取 chara / ccv3 两种关键字 */
async function _parseCardTextChunk(type, chunk) {
    let sep = -1;
    for (let i = 0; i < chunk.length; i++) {
        if (chunk[i] === 0) { sep = i; break; }
    }
    if (sep < 0) return null;
    const keyword = new TextDecoder('utf-8').decode(chunk.slice(0, sep)).trim().toLowerCase();
    if (keyword !== 'chara' && keyword !== 'ccv3') return null;
    let textBytes = null;
    if (type === 'tEXt') {
        textBytes = chunk.slice(sep + 1);
    } else if (type === 'zTXt') {
        // keyword \0 compressionMethod(1) compressedText
        textBytes = await _inflateCardBytes(chunk.slice(sep + 2));
    } else if (type === 'iTXt') {
        // keyword \0 compressionFlag(1) compressionMethod(1) languageTag \0 translatedKeyword \0 text
        const compFlag = chunk[sep + 1];
        let p = sep + 3;
        while (p < chunk.length && chunk[p] !== 0) p++;
        p++;
        while (p < chunk.length && chunk[p] !== 0) p++;
        p++;
        if (p > chunk.length) return null;
        const body = chunk.slice(p);
        textBytes = compFlag === 1 ? await _inflateCardBytes(body) : body;
    }
    if (!textBytes || !textBytes.length) return null;
    const rawText = new TextDecoder('utf-8').decode(textBytes);
    const data = _parseCardJsonText(rawText);
    if (!data) return null;
    return { keyword, data };
}

/* 把各种酒馆卡结构统一成一张「卡面对象」：
   - V2/V3：{ spec, data: { name, description, ... } } → 取 data
   - 极少数导出多套了几层 data.data → 往里拆
   - 少数混合卡外层也有 name/description，内层空字段不覆盖外层的非空字段 */
function _resolveCharData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    let inner = raw.data;
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return raw;
    let guard = 0;
    while (guard++ < 3 && inner && typeof inner === 'object' && !Array.isArray(inner) &&
        !('name' in inner) && !('description' in inner) && !('personality' in inner) &&
        inner.data && typeof inner.data === 'object' && !Array.isArray(inner.data)) {
        inner = inner.data;
    }
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return raw;
    const outerLooksLikeCard = ('name' in raw) || ('description' in raw) || ('personality' in raw) || ('first_mes' in raw);
    if (!outerLooksLikeCard) return inner;
    const merged = Object.assign({}, raw);
    Object.keys(inner).forEach(k => {
        const v = inner[k];
        if (v === '' || v == null) { if (merged[k] === undefined) merged[k] = v; return; }
        merged[k] = v;
    });
    return merged;
}

/* 角色人设 = description + personality + scenario 合并（酒馆里这三栏都是角色设定的一部分；
   很多卡 description 是空的，人设写在 personality / scenario 里，之前只读 description 所以是空白的） */
function _extractCardPersona(charData) {
    if (!charData || typeof charData !== 'object') return '';
    const txt = v => (typeof v === 'string' ? v.trim() : '');
    const desc = txt(charData.description) || txt(charData.char_persona) || txt(charData.persona);
    const personality = txt(charData.personality) || txt(charData.char_personality);
    const scenario = txt(charData.scenario) || txt(charData.world_scenario);
    const parts = [];
    if (desc) parts.push(desc);
    if (personality && (!desc || !desc.includes(personality))) parts.push('【性格】\n' + personality);
    if (scenario && (!desc || !desc.includes(scenario))) parts.push('【场景/背景】\n' + scenario);
    return parts.join('\n\n');
}

async function handleCharacterImport(file) {
    if (!file) return;
    showToast('正在解析角色卡...');
    try {
        let result;
        const lowerName = String(file.name || '').toLowerCase();
        if (lowerName.endsWith('.png') || file.type === 'image/png') {
            result = await parseCharPng(file);
        } else if (lowerName.endsWith('.json') || file.type === 'application/json') {
            result = await parseCharJson(file);
        } else {
            throw new Error('不支持的文件格式。请选择 .png 或 .json 文件。');
        }

        if (result) {
            showImportConfirmModal(result.data, result.avatar);
        }
    } catch (error) {
        console.error('角色卡导入失败:', error);
        showToast(`导入失败: ${error.message}`);
    }
}

async function parseCharPng(file) {
    const buffer = await _readFileAsArrayBuffer(file);
    const view = new DataView(buffer);
    if (view.byteLength < 8) throw new Error('文件不是一个有效的PNG。');
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < signature.length; i++) {
        if (view.getUint8(i) !== signature[i]) {
            throw new Error('文件不是一个有效的PNG。');
        }
    }

    let offset = 8;
    const found = {};
    while (offset + 8 <= view.byteLength) {
        const length = view.getUint32(offset);
        if (length > view.byteLength - offset - 12) break; // 坏块保护
        const type = String.fromCharCode(view.getUint8(offset + 4), view.getUint8(offset + 5), view.getUint8(offset + 6), view.getUint8(offset + 7));
        if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
            const chunk = new Uint8Array(buffer, offset + 8, length);
            let parsed = null;
            try { parsed = await _parseCardTextChunk(type, chunk); } catch (e) { parsed = null; }
            if (parsed && !found[parsed.keyword]) found[parsed.keyword] = parsed.data;
        }
        offset += 12 + length;
        if (type === 'IEND') break;
    }

    // V3 卡有的只有 ccv3 块、没有 chara 块；两个都有时优先 ccv3（字段更全）
    const charaData = found.ccv3 || found.chara || null;
    if (!charaData) {
        throw new Error('在PNG中未找到有效的角色数据 (tEXt chunk not found or invalid)。');
    }

    let avatar;
    try {
        avatar = await _readFileAsDataURL(file);
    } catch (e) {
        avatar = CARD_DEFAULT_AVATAR;
    }
    return { data: charaData, avatar };
}

async function parseCharJson(file) {
    const text = await _readFileAsText(file);
    const data = _parseCardJsonText(text);
    if (!data) throw new Error('解析JSON失败: 内容不是有效的角色卡 JSON。');
    return { data: data, avatar: CARD_DEFAULT_AVATAR };
}

async function createCharacterFromData(data, avatar) {
    if (typeof window.mieEnsureTableLoaded === 'function') {
        try { await window.mieEnsureTableLoaded('worldBooks'); } catch (e) { }
    }
    const charData = _resolveCharData(data);

    if (!charData || !charData.name) {
        throw new Error('角色卡数据无效，缺少角色名称。');
    }

    const newChar = {
        peekData: {},
        id: `char_${Date.now()}`,
        realName: charData.name || '未命名',
        remarkName: charData.name || '未命名',
        /* 人设：description / personality / scenario 合并（兼容 V1 的 char_persona / world_scenario） */
        persona: _extractCardPersona(charData),
        /* 角色卡里带的开场白（第一条主开场白 + alternate_greetings），线下「此时此刻」读它当其他开场白 */
        tmCardGreetings: (() => {
            const src = (charData.data && typeof charData.data === 'object' && (charData.data.first_mes || charData.data.alternate_greetings || charData.data.char_greeting)) ? charData.data : charData;
            const list = [src.first_mes || src.char_greeting].concat(Array.isArray(src.alternate_greetings) ? src.alternate_greetings : []);
            return list.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
        })(),
        avatar: avatar || DEFAULT_CHAR_AVATAR,
        myName: 'user',
        myRemarkName: '',
        myPersona: '',
        myAvatar: DEFAULT_CHAR_AVATAR,
        theme: 'white_pink',
        maxMemory: 100,
        chatBg: '',
        history: [],
        isPinned: false,
        status: '在线',
            worldBookIds: [],
            useCustomBubbleCss: false,
            customBubbleCss: '',
            bilingualBubbleStyle: 'under',
            koreanModeEnabled: false,
            unreadCount: 0,
        memoryJournals: [],
        journalWorldBookIds: [],
        peekScreenSettings: { wallpaper: '', customIcons: {}, unlockAvatar: '' },
        lastUserMessageTimestamp: null,
        statusPanel: {
            enabled: false,
            promptSuffix: '',
            regexPattern: '',
            replacePattern: '',
            historyLimit: 3,
            currentStatusRaw: '',
            currentStatusHtml: '',
            history: []
        },
        autoReply: {
            enabled: false,
            interval: 60,
            lastTriggerTime: 0
        },
        /* 新导入角色默认可发动态（总开关默认关闭） */
        communitySettings: { enabled: true, allowComment: true }
    };

    const importedWorldBookIds = [];
    
    const rawBook = charData.character_book || (data && data.character_book) || (data && data.data && data.data.character_book);
    // character_book.entries 标准是数组，少数导出是 { uid: entry } 的对象
    const bookEntries = rawBook ? (Array.isArray(rawBook.entries) ? rawBook.entries
        : (rawBook.entries && typeof rawBook.entries === 'object' ? Object.values(rawBook.entries) : null)) : null;
    if (bookEntries && bookEntries.length) {
        const categoryName = charData.name || (data && data.name) || '导入的角色设定';
        
        let folderId = null;
        let folder = db.worldBooks.find(item => item.type === 'folder' && item.name === categoryName && !item.parentId);
        if (folder) {
            folderId = folder.id;
        } else {
            folderId = `wb_f_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
            db.worldBooks.push({
                id: folderId,
                parentId: null,
                type: 'folder',
                name: categoryName
            });
        }

        bookEntries.forEach((entry, entryIdx) => {
            if (!entry || typeof entry !== 'object') return;
            const content = typeof entry.content === 'string' ? entry.content : '';
            // 有些卡条目标题(comment)是空的：用第一个关键词/序号兜底，别把整条设定丢掉
            const _keysRaw = Array.isArray(entry.keys) ? entry.keys.join(',') : (typeof entry.keys === 'string' ? entry.keys : '');
            const name = String(entry.comment || entry.name || entry.memo || '').trim()
                || (_keysRaw ? String(_keysRaw).split(',')[0].trim() : '')
                || ('设定条目' + (entryIdx + 1));
            if (name && content && content.trim()) {
                // 策略：内容相同则复用，内容不同则重命名导入
                const exactMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase() && wb.content === content);
                if (exactMatch) {
                    if (!importedWorldBookIds.includes(exactMatch.id)) importedWorldBookIds.push(exactMatch.id);
                } else {
                    // 检查是否已经导入过重命名版本
                    const renamedName = `${name} (${categoryName})`;
                    const renamedMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === renamedName.toLowerCase() && wb.content === content);
                    
                    if (renamedMatch) {
                        if (!importedWorldBookIds.includes(renamedMatch.id)) importedWorldBookIds.push(renamedMatch.id);
                    } else {
                        // 需要新建
                        let newBookName = name;
                        const nameConflict = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase());
                        if (nameConflict) {
                            newBookName = renamedName;
                            // 二次冲突检查
                            if (db.worldBooks.some(wb => wb.name.toLowerCase() === newBookName.toLowerCase())) {
                                newBookName = `${newBookName}_${Math.random().toString(36).substr(2, 4)}`;
                            }
                        }
                        
                        // 酒馆式字段映射：关键词/次键/常驻/优先级/注入位置
                        const stKeys = Array.isArray(entry.keys) ? entry.keys.join(',') : (typeof entry.keys === 'string' ? entry.keys : '');
                        const stSecKeys = Array.isArray(entry.secondary_keys) ? entry.secondary_keys.join(',')
                            : (Array.isArray(entry.keysecondary) ? entry.keysecondary.join(',') : '');
                        let stOrder = 100;
                        if (entry.insertion_order !== undefined) {
                            const io = parseInt(entry.insertion_order);
                            if (Number.isFinite(io)) stOrder = Math.max(1, Math.min(999, 200 - io));
                        }
                        let stPriority = 'medium';
                        if (entry.insertion_order !== undefined) {
                            const io = parseInt(entry.insertion_order);
                            if (Number.isFinite(io)) {
                                if (io >= 998) stPriority = 'high';
                                else if (io <= 992) stPriority = 'low';
                            }
                        }
                        // ST 的 at_depth / extensions.position === 4 → 插入聊天记录
                        let stPosition = 0;
                        let stDepth = 4;
                        if (entry.position === 'at_depth' || (entry.extensions && entry.extensions.position === 4)) {
                            stPosition = 4;
                            const ed = entry.extensions && entry.extensions.depth !== undefined ? parseInt(entry.extensions.depth) : NaN;
                            stDepth = Number.isFinite(ed) ? Math.max(0, ed) : 4;
                        }

                        const newBook = {
                            id: `wb_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                            parentId: folderId,
                            type: 'entry',
                            name: newBookName,
                            content: content,
                            entryType: 'normal',
                            keys: stKeys,
                            keysSecondary: stSecKeys,
                            selectiveLogic: 0,
                            constant: entry.constant === true || !stKeys,
                            priority: stPriority,
                            position: stPosition,
                            depth: stDepth,
                            role: 0,
                            order: stOrder,
                            scanDepth: '',
                            caseSensitive: entry.case_sensitive === true,
                            matchWholeWords: true,
                            useProbability: false,
                            probability: 100,
                            group: '',
                            groupWeight: 100,
                            groupOverride: false,
                            sticky: 0,
                            cooldown: 0,
                            delay: 0,
                            excludeRecursion: false,
                            preventRecursion: false,
                            delayUntilRecursion: false,
                            disable: false,
                            category: categoryName,
                            _wbV2: true
                        };
                        db.worldBooks.push(newBook);
                        importedWorldBookIds.push(newBook.id);
                    }
                }
            }
        });
    }
    else {
        const worldInfo = charData.world_info || charData.wi || '';
        if (worldInfo && typeof worldInfo === 'string' && worldInfo.trim() !== '') {
            const entries = worldInfo.split(/\n\s*\n/).filter(entry => entry.trim() !== '');
            
            if (entries.length > 0) {
                const categoryName = charData.name || '导入的角色设定';
                
                let folderId = null;
                let folder = db.worldBooks.find(item => item.type === 'folder' && item.name === categoryName && !item.parentId);
                if (folder) {
                    folderId = folder.id;
                } else {
                    folderId = `wb_f_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
                    db.worldBooks.push({
                        id: folderId,
                        parentId: null,
                        type: 'folder',
                        name: categoryName
                    });
                }

                entries.forEach(entryText => {
                    const lines = entryText.trim().split('\n');
                    if (lines.length > 0) {
                        const name = lines[0].trim();
                        const content = lines.slice(1).join('\n').trim();
                        if (name && content) {
                        // 策略：内容相同则复用，内容不同则重命名导入
                        const exactMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase() && wb.content === content);
                        if (exactMatch) {
                            if (!importedWorldBookIds.includes(exactMatch.id)) importedWorldBookIds.push(exactMatch.id);
                        } else {
                            // 检查是否已经导入过重命名版本
                            const renamedName = `${name} (${charData.name || '未命名'})`;
                            const renamedMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === renamedName.toLowerCase() && wb.content === content);
                            
                            if (renamedMatch) {
                                if (!importedWorldBookIds.includes(renamedMatch.id)) importedWorldBookIds.push(renamedMatch.id);
                            } else {
                                // 需要新建
                                let newBookName = name;
                                const nameConflict = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase());
                                if (nameConflict) {
                                    newBookName = renamedName;
                                    // 二次冲突检查
                                    if (db.worldBooks.some(wb => wb.name.toLowerCase() === newBookName.toLowerCase())) {
                                        newBookName = `${newBookName}_${Math.random().toString(36).substr(2, 4)}`;
                                    }
                                }
                                
                                const newBook = {
                                    id: `wb_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                                    parentId: folderId,
                                    type: 'entry',
                                    name: newBookName,
                                    content: content,
                                    position: 'after',
                                    category: categoryName
                                };
                                db.worldBooks.push(newBook);
                                importedWorldBookIds.push(newBook.id);
                            }
                        }
                    }
                }
                });
            }
        }
    }
    
    if (importedWorldBookIds.length > 0) {
        newChar.worldBookIds = importedWorldBookIds;
        setTimeout(() => {
            showToast(`同时导入了 ${importedWorldBookIds.length} 条世界书设定。`);
        }, 1600);
    }

    db.characters.push(newChar);
    await saveData();
    renderChatList();
    // 联系人页同步刷新：酒馆卡导入的角色立刻出现在联系人卡片里
    if (typeof renderContactList === 'function') { try { renderContactList(); } catch (e) { /* 忽略 */ } }
    showToast(`角色“${newChar.remarkName}”导入成功！`);
    if (!newChar.persona) {
        setTimeout(() => { showToast('提示：这张卡里没写人设文字（description / personality / scenario 都为空），需要到聊天设置里手动补一下'); }, 2400);
    }
}

/* 把用户确认后的名字写回卡片数据（兼容 V1 扁平 / V2、V3 data 嵌套 / 多层 data.data） */
function _setCardName(raw, newName) {
    if (!raw || typeof raw !== 'object') return;
    if (raw.name !== undefined) raw.name = newName;
    let inner = raw.data;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
        let guard = 0;
        while (guard++ < 5 && inner && typeof inner === 'object' && !Array.isArray(inner)) {
            if (inner.name !== undefined || inner.description !== undefined || inner.personality !== undefined || !inner.data) {
                inner.name = newName;
                break;
            }
            inner = inner.data;
        }
    }
    if (raw.name === undefined && !raw.data) raw.name = newName;
}

function setupImportConfirmModal() {
    const modal = document.getElementById('import-confirm-modal');
    const form = document.getElementById('import-confirm-form');
    const cancelBtn = document.getElementById('cancel-import-btn');
    const nameInput = document.getElementById('import-char-name');

    if (!modal || !form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!pendingImportData) return;

        const newName = nameInput.value.trim();
        if (!newName) return showToast('请输入角色真名');

        // 更新名字
        _setCardName(pendingImportData.data, newName);

        try {
            await createCharacterFromData(pendingImportData.data, pendingImportData.avatar);
            modal.classList.remove('visible');
            pendingImportData = null;
        } catch (error) {
            console.error(error);
            showToast('创建角色失败: ' + error.message);
        }
    });

    cancelBtn.addEventListener('click', () => {
        modal.classList.remove('visible');
        pendingImportData = null;
    });
}

function showImportConfirmModal(data, avatar) {
    const modal = document.getElementById('import-confirm-modal');
    const nameInput = document.getElementById('import-char-name');
    
    if (!modal) return;

    pendingImportData = { data, avatar };
    
    // 获取原始名字
    const resolved = _resolveCharData(data) || {};
    const originalName = resolved.name || (data && data.name) || '';

    nameInput.value = originalName;
    modal.classList.add('visible');
}
