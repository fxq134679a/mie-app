// --- 角色导入与创建模块 ---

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

async function handleManualPersonaTxt(file) {
    if (!file) return;
    if (!/\.txt$/i.test(file.name || '')) return showToast('只支持 .txt 文本文件');
    try {
        const text = await readTxtFile(file);
        if (!text.trim()) return showToast('这个 TXT 没有内容');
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
        showToast('TXT 已载入，创建后自动写入人设');
    } catch (e) {
        console.error('TXT 读取失败', e);
        showToast('TXT 读取失败，请重试');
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
            avatar: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PGNpcmNsZSBjeD0iNTAiIGN5PSI1MCIgcj0iNTAiIGZpbGw9IiM0QTkwRTIiLz48Y2lyY2xlIGN4PSI1MCIgY3k9IjQwIiByPSIxNSIgZmlsbD0iI0ZGRiIvPjxwYXRoIGQ9Ik01MCA2NSBRMzUgNzUgNTAgODUgUTY1IDc1IDUwIDY1WiIgZmlsbD0iI0ZGRiIvPjwvc3ZnPg==',
            myName: document.getElementById('my-name-for-char').value || 'user',
            myRemarkName: '',
            myPersona: '',
            myAvatar: 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg',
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
            /* 新建角色默认关闭自动发动态（需到角色动态设置手动开启） */
            communitySettings: { enabled: false, allowComment: true }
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

async function handleCharacterImport(file) {
    if (!file) return;
    showToast('正在解析角色卡...');
    try {
        let result;
        if (file.name.endsWith('.png')) {
            result = await parseCharPng(file);
        } else if (file.name.endsWith('.json')) {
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

function parseCharPng(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsArrayBuffer(file);
        reader.onload = (e) => {
            try {
                const buffer = e.target.result;
                const view = new DataView(buffer);
                const signature = [137, 80, 78, 71, 13, 10, 26, 10];
                for (let i = 0; i < signature.length; i++) {
                    if (view.getUint8(i) !== signature[i]) {
                        return reject(new Error('文件不是一个有效的PNG。'));
                    }
                }

                let offset = 8;
                let charaData = null;

                while (offset < view.byteLength) {
                    const length = view.getUint32(offset);
                    const type = String.fromCharCode(view.getUint8(offset + 4), view.getUint8(offset + 5), view.getUint8(offset + 6), view.getUint8(offset + 7));
                    
                    if (type === 'tEXt') {
                        const textChunk = new Uint8Array(buffer, offset + 8, length);
                        let separatorIndex = -1;
                        for(let i = 0; i < textChunk.length; i++) {
                            if (textChunk[i] === 0) {
                                separatorIndex = i;
                                break;
                            }
                        }

                        if (separatorIndex !== -1) {
                            const keyword = new TextDecoder('utf-8').decode(textChunk.slice(0, separatorIndex));
                            if (keyword === 'chara') {
                                const base64Data = new TextDecoder('utf-8').decode(textChunk.slice(separatorIndex + 1));
                                try {
                                    const decodedString = atob(base64Data);
                                    const bytes = new Uint8Array(decodedString.length);
                                    for (let i = 0; i < decodedString.length; i++) {
                                        bytes[i] = decodedString.charCodeAt(i);
                                    }
                                    const utf8Decoder = new TextDecoder('utf-8');
                                    charaData = JSON.parse(utf8Decoder.decode(bytes));
                                    break;
                                } catch (decodeError) {
                                    return reject(new Error(`解析角色数据失败: ${decodeError.message}`));
                                }
                            }
                        }
                    }
                    offset += 12 + length;
                }

                if (charaData) {
                    const imageReader = new FileReader();
                    imageReader.readAsDataURL(file);
                    imageReader.onload = (imgEvent) => {
                        resolve({ data: charaData, avatar: imgEvent.target.result });
                    };
                    imageReader.onerror = () => {
                        resolve({ data: charaData, avatar: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PGNpcmNsZSBjeD0iNTAiIGN5PSI1MCIgcj0iNTAiIGZpbGw9IiM0QTkwRTIiLz48Y2lyY2xlIGN4PSI1MCIgY3k9IjQwIiByPSIxNSIgZmlsbD0iI0ZGRiIvPjxwYXRoIGQ9Ik01MCA2NSBRMzUgNzUgNTAgODUgUTY1IDc1IDUwIDY1WiIgZmlsbD0iI0ZGRiIvPjwvc3ZnPg==' });
                    };
                } else {
                    reject(new Error('在PNG中未找到有效的角色数据 (tEXt chunk not found or invalid)。'));
                }
            } catch (error) {
                reject(new Error(`解析PNG失败: ${error.message}`));
            }
        };
        reader.onerror = () => reject(new Error('读取PNG文件失败。'));
    });
}

function parseCharJson(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsText(file, 'UTF-8');
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                resolve({ data: data, avatar: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PGNpcmNsZSBjeD0iNTAiIGN5PSI1MCIgcj0iNTAiIGZpbGw9IiM0QTkwRTIiLz48Y2lyY2xlIGN4PSI1MCIgY3k9IjQwIiByPSIxNSIgZmlsbD0iI0ZGRiIvPjxwYXRoIGQ9Ik01MCA2NSBRMzUgNzUgNTAgODUgUTY1IDc1IDUwIDY1WiIgZmlsbD0iI0ZGRiIvPjwvc3ZnPg==' });
            } catch (error) {
                reject(new Error(`解析JSON失败: ${error.message}`));
            }
        };
        reader.onerror = () => reject(new Error('读取JSON文件失败。'));
    });
}

async function createCharacterFromData(data, avatar) {
    if (typeof window.mieEnsureTableLoaded === 'function') {
        try { await window.mieEnsureTableLoaded('worldBooks'); } catch (e) { }
    }
    const charData = data.data || data;

    if (!charData || !charData.name) {
        throw new Error('角色卡数据无效，缺少角色名称。');
    }

    const newChar = {
        peekData: {},
        id: `char_${Date.now()}`,
        realName: charData.name || '未命名',
        remarkName: charData.name || '未命名',
        persona: charData.description || charData.persona || '',
        /* 角色卡里带的开场白（第一条主开场白 + alternate_greetings），线下「此时此刻」读它当其他开场白 */
        tmCardGreetings: (() => {
            const src = (charData.data && (charData.data.first_mes || charData.data.alternate_greetings)) ? charData.data : charData;
            const list = [src.first_mes].concat(Array.isArray(src.alternate_greetings) ? src.alternate_greetings : []);
            return list.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
        })(),
        avatar: avatar || 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PGNpcmNsZSBjeD0iNTAiIGN5PSI1MCIgcj0iNTAiIGZpbGw9IiM0QTkwRTIiLz48Y2lyY2xlIGN4PSI1MCIgY3k9IjQwIiByPSIxNSIgZmlsbD0iI0ZGRiIvPjxwYXRoIGQ9Ik01MCA2NSBRMzUgNzUgNTAgODUgUTY1IDc1IDUwIDY1WiIgZmlsbD0iI0ZGRiIvPjwvc3ZnPg==',
        myName: 'user',
        myRemarkName: '',
        myPersona: '',
        myAvatar: 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg',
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
        /* 新导入角色默认关闭自动发动态（需到角色动态设置手动开启） */
        communitySettings: { enabled: false, allowComment: true }
    };

    const importedWorldBookIds = [];
    
    if (charData.character_book && Array.isArray(charData.character_book.entries)) {
        const categoryName = data.name || charData.name;
        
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

        charData.character_book.entries.forEach(entry => {
            const name = entry.comment;
            const content = entry.content;
            if (name && content) {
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
        if (pendingImportData.data.data) {
            // 适配 V2 格式 (data.data.name)
            pendingImportData.data.data.name = newName;
        } else {
            // 适配 V1 格式 (data.name)
            pendingImportData.data.name = newName;
        }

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
    let originalName = '';
    if (data.data && data.data.name) {
        originalName = data.data.name;
    } else if (data.name) {
        originalName = data.name;
    }

    nameInput.value = originalName;
    modal.classList.add('visible');
}
