// --- 隔空投送 (AirDrop) 生图逻辑 ---
// zk8：生图统一走「绘图工坊 → 当前角色」的专属配置（正面/负面提示词 + 参考图 + 画面比例）；
//      人物/非人物分类机制已随全局提示词页一起移除。

async function receiveAirDropPhoto(messageId, isAuto = false) {
    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    if (!chat) return;

    // --- 冷却时间校验 ---
    const settings = db.workshopSettings || {};
    const rateLimit = settings.rateLimit !== undefined ? Number(settings.rateLimit) : 45;
    const lastGenTime = settings.lastGenerationTime || 0;
    const now = Date.now();
    
    if (now - lastGenTime < rateLimit * 1000) {
        const remaining = Math.ceil((rateLimit * 1000 - (now - lastGenTime)) / 1000);
        showToast(`生图冷却中，请等待 ${remaining} 秒`);
        return;
    }
    // -------------------

    const message = chat.history.find(m => m.id === messageId);
    if (!message) return;

    const charName = chat.remarkName || chat.name;

    // 1. 显示 AirDrop 弹窗
    const modal = document.getElementById('airdrop-modal');
    const subtitle = document.getElementById('airdrop-subtitle');
    const actions = document.getElementById('airdrop-actions');
    const loading = document.getElementById('airdrop-loading');
    const loadingText = document.getElementById('airdrop-loading-text');
    const errorDiv = document.getElementById('airdrop-error');
    const errorText = document.getElementById('airdrop-error-text');

    subtitle.textContent = `${charName} 想要共享1张照片`;
    actions.style.display = 'flex';
    loading.style.display = 'none';
    errorDiv.style.display = 'none';
    modal.classList.add('visible');

    // 绑定拒绝按钮
    const rejectBtn = document.getElementById('airdrop-reject-btn');
    rejectBtn.onclick = () => {
        modal.classList.remove('visible');
    };

    // 绑定关闭按钮 (错误时显示)
    const closeBtn = document.getElementById('airdrop-close-btn');
    closeBtn.onclick = () => {
        modal.classList.remove('visible');
    };

    // 绑定头部点击折叠/展开
    const header = document.getElementById('airdrop-header');
    const windowEl = document.getElementById('airdrop-window');
    header.onclick = () => {
        // 只有在接收中状态才允许折叠
        if (loading.style.display === 'block') {
            windowEl.classList.toggle('collapsed');
        }
    };

    // 绑定接受按钮
    const acceptBtn = document.getElementById('airdrop-accept-btn');
    acceptBtn.onclick = async () => {
        actions.style.display = 'none';
        loading.style.display = 'flex';
        errorDiv.style.display = 'none';
        
        // 自动折叠
        windowEl.classList.add('collapsed');

        try {
            // 阶段 1: LLM 扩写（顺带判断画面类型：人物/非人物）
            loadingText.textContent = '正在建立连接';
            const genResult = await generateTagsFromDescription(chat, messageId);
            const tags = genResult.tags;

            if (!tags || tags.trim() === '') {
                throw new Error("LLM 未返回有效的提示词，已取消生图");
            }

            // 阶段 2: 生图（使用该角色的工坊专属配置）
            loadingText.textContent = '正在接收中';
            const base64Image = await generateImageFromTags(tags, chat, genResult);

            // 阶段 3: 保存并展示
            await saveAirDropPhoto(chat.id, base64Image, tags);
            
            // 更新最后生图时间
            if (!db.workshopSettings) db.workshopSettings = {};
            db.workshopSettings.lastGenerationTime = Date.now();
            await saveData();
            
            // 检查是否还在当前聊天室
            if (currentChatId === chat.id && document.getElementById('chat-room-screen').classList.contains('active')) {
                // 自动展开并显示结果
                windowEl.classList.remove('collapsed');
                loading.style.display = 'none';
                
                // 获取刚保存的记录（为了拿到 ID）
                const latestPhotos = await dexieDB.characterPhotos.where('charId').equals(chat.id).reverse().sortBy('timestamp');
                if (latestPhotos.length > 0) {
                    showAirDropPreview(latestPhotos[0], chat);
                }
            } else {
                // 不在当前聊天室，隐藏 modal 并显示 Toast
                modal.classList.remove('visible');
                windowEl.classList.remove('collapsed');
                loading.style.display = 'none';
                showToast(`已收到 ${charName} 的隔空投送照片，已存入TA相册`);
            }

        } catch (error) {
            console.error("AirDrop Error:", error);
            windowEl.classList.remove('collapsed');
            loading.style.display = 'none';
            
            // 检查是否还在当前聊天室
            if (currentChatId === chat.id && document.getElementById('chat-room-screen').classList.contains('active')) {
                errorDiv.style.display = 'block';
                errorText.textContent = `接收失败: ${error.message}`;
            } else {
                // 不在当前聊天室，隐藏 modal 并显示 Toast 报错
                modal.classList.remove('visible');
                showToast(`隔空投送失败: ${error.message}`);
            }
        }
    };

    // 如果是自动触发，直接调用接受按钮的点击事件
    if (isAuto) {
        acceptBtn.onclick();
    }
}

// --- 自动生图（角色设置里的「自动生图」开关）---
// 角色发来的照片不再停在文字描述：直接走工坊的生图接口，出图后就地换进气泡。
// 图片存进隔空投送用的同一张表，消息上只记 genPhotoId，避免大图把聊天记录撑爆。
async function autoGenerateChatPhoto(chat, messageId) {
    if (!chat || !messageId) return;
    const message = (chat.history || []).find(m => m.id === messageId);
    if (!message || message.genPhotoId || message.genPhotoCleared) return;

    const pvMatch = String(message.content || '').match(/\[(?:.+?)发来的照片\/视频[：:]([\s\S]+?)\]/);
    if (!pvMatch) return;
    const desc = pvMatch[1].trim();

    const settings = db.workshopSettings || {};
    const rateLimit = settings.rateLimit !== undefined ? Number(settings.rateLimit) : 45;
    const cooldownLeft = Math.ceil((rateLimit * 1000 - (Date.now() - (settings.lastGenerationTime || 0))) / 1000);
    if (cooldownLeft > 0) {
        showToast(`生图冷却中，这张图先保持文字`);
        return;
    }

    swapChatPhotoCard(messageId, buildPvPhotoCardElement(desc, null));

    try {
        const genResult = await generateTagsFromDescription(chat, messageId);
        const tags = genResult && genResult.tags;
        if (!tags || !String(tags).trim()) throw new Error('没有拿到可用的画面提示词');

        const base64Image = await generateImageFromTags(tags, chat, genResult);
        const photoId = await dexieDB.characterPhotos.add({
            charId: chat.id,
            timestamp: Date.now(),
            image: base64Image,
            prompt: tags
        });

        message.genPhotoId = photoId;
        if (!db.workshopSettings) db.workshopSettings = {};
        db.workshopSettings.lastGenerationTime = Date.now();
        await saveData();

        swapChatPhotoCard(messageId, buildPvPhotoCardElement(desc, photoId));
    } catch (error) {
        console.error('[自动生图] 失败:', error);
        swapChatPhotoCard(messageId, buildPvTextCardElement(desc, false));
        showToast(`自动生图失败：${error.message}`);
    }
}

function _mieWalkGenPhotoMessages(fn) {
    const visit = (list) => {
        (list || []).forEach(chat => {
            if (!chat || !Array.isArray(chat.history)) return;
            chat.history.forEach(msg => {
                if (msg && msg.genPhotoId !== undefined && msg.genPhotoId !== null && msg.genPhotoId !== '') fn(msg);
            });
        });
    };
    try { visit(typeof db !== 'undefined' && db ? db.characters : null); } catch (e) { }
    try { visit(typeof db !== 'undefined' && db ? db.groups : null); } catch (e) { }
}

function clearGenPhotoRefsForIds(ids) {
    const idSet = new Set();
    (ids || []).forEach(id => { const n = Number(id); if (Number.isFinite(n)) idSet.add(n); });
    if (!idSet.size) return 0;
    let changed = 0;
    _mieWalkGenPhotoMessages(msg => {
        if (!idSet.has(Number(msg.genPhotoId))) return;
        delete msg.genPhotoId;
        msg.genPhotoCleared = true;
        changed++;
    });
    return changed;
}

// 把聊天消息里指向已删除/不存在照片的 genPhotoId 标记为「图片已清理」
async function pruneMissingGenPhotoRefs() {
    if (typeof db === 'undefined' || !db) return 0;
    if (typeof dexieDB === 'undefined' || !dexieDB || !dexieDB.characterPhotos) return 0;
    const refs = new Set();
    _mieWalkGenPhotoMessages(msg => {
        const id = Number(msg.genPhotoId);
        if (Number.isFinite(id)) refs.add(id);
    });
    if (!refs.size) return 0;
    const existing = new Set();
    const ids = Array.from(refs);
    const table = dexieDB.characterPhotos;
    if (typeof table.toCollection === 'function' && typeof table.where === 'function') {
        for (let i = 0; i < ids.length; i += 200) {
            const chunk = ids.slice(i, i + 200);
            try {
                const keys = await table.where(':id').anyOf(chunk).primaryKeys();
                (keys || []).forEach(k => { const n = Number(k); if (Number.isFinite(n)) existing.add(n); });
            } catch (e) {
                for (const id of chunk) {
                    try { const row = await table.get(id); if (row) existing.add(id); } catch (_) { }
                }
            }
        }
    } else {
        for (const id of ids) {
            try { const row = await table.get(id); if (row) existing.add(id); } catch (_) { }
        }
    }
    let changed = 0;
    _mieWalkGenPhotoMessages(msg => {
        const id = Number(msg.genPhotoId);
        if (Number.isFinite(id) && existing.has(id)) return;
        delete msg.genPhotoId;
        msg.genPhotoCleared = true;
        changed++;
    });
    return changed;
}

window.MieChatPhotos = window.MieChatPhotos || {};
window.MieChatPhotos.pruneMissingGenPhotoRefs = pruneMissingGenPhotoRefs;
window.MieChatPhotos.clearRefsForDeletedIds = clearGenPhotoRefsForIds;

// 聊天页里就地替换这条消息的卡片；用户不在这一页时什么都不做，进页时由渲染分支读表补齐
function swapChatPhotoCard(messageId, cardEl) {
    const area = document.getElementById('message-area');
    if (!area || !cardEl) return;
    const oldCard = area.querySelector(`.message-wrapper[data-id="${messageId}"] .pv-card`);
    if (oldCard) oldCard.replaceWith(cardEl);
}

async function generateTagsFromDescription(chat, messageId) {
    // 1. 只取目标照片/视频消息里自带的画面描述，不再读取最近聊天记录
    const targetIndex = chat.history.findIndex(m => m.id === messageId);
    if (targetIndex === -1) throw new Error("未找到触发消息");
    const targetMessage = chat.history[targetIndex];
    const targetRawContent = targetMessage
        ? (String(targetMessage.content || '') || (targetMessage.parts || []).map(p => p.text || '').join(''))
        : '';
    const targetDescMatch = targetRawContent.match(/\[(?:.+?)发来的(?:照片\/视频|照片|视频)[：:]([\s\S]+?)\]/);
    const targetDesc = targetDescMatch ? targetDescMatch[1].trim() : '';

    // 未开启提示词扩写：直接把画面描述当作生图提示词，角色生图配置会在 generateImageFromTags 里套用
    if (!db.workshopSettings || db.workshopSettings.llmExpansionEnabled !== true) {
        if (!targetDesc) throw new Error("未找到照片的画面描述");
        return { tags: targetDesc, subject: '', outfitName: '' };
    }

    const apiConfig = resolveWorkshopLlmApiConfig();

    let {url, key, model, provider} = apiConfig;
    if (!url || !key || !model) {
        throw new Error("未配置聊天 API，无法进行提示词扩写");
    }
    if (url.endsWith('/')) url = url.slice(0, -1);

    // 确定当前主要角色名字（只取名字，不读角色人设）
    let currentMainCharacter = chat.realName; // 默认
    if (targetMessage) {
        if (targetMessage.role === 'user') {
            currentMainCharacter = chat.myName;
            if (chat.type === 'group' && targetMessage.senderId === 'user_me') {
                currentMainCharacter = chat.me.nickname;
            }
        } else {
            if (chat.type === 'group' && targetMessage.senderId) {
                const sender = (window.findGroupMember || function(c, i) { return c.members.find(m => m.id === i); })(chat, targetMessage.senderId, targetMessage);
                if (sender) currentMainCharacter = sender.realName || sender.groupNickname;
            }
        }
    }

    // 2. 读取这个角色的生图设置（工坊 → 当前角色）
    const bcForTags = (db.workshopSettings?.boundCharacters || []).find(b => String(b.charId) === String(chat.id));
    const charOutfits = ((bcForTags && bcForTags.imgGenOutfits) || [])
        .map((o, idx) => ({ id: o && o.id, name: String((o && o.name) || '').trim() || '未命名', prompt: String((o && o.prompt) || '').trim() }))
        .filter(o => o.name !== '未命名' || o.prompt);
    const outfitNames = charOutfits.map(o => o.name).filter(Boolean);
    const charSettingsLines = [];
    if (bcForTags) {
        if (bcForTags.imgGenPositive) charSettingsLines.push('正面提示词：' + bcForTags.imgGenPositive);
        if (bcForTags.imgGenNegative) charSettingsLines.push('负面提示词：' + bcForTags.imgGenNegative);
        if (bcForTags.imgGenAspectRatio) charSettingsLines.push('画面比例：' + bcForTags.imgGenAspectRatio);
        if (charOutfits.length) {
            charSettingsLines.push('造型列表：\n' + charOutfits.map(o => '- ' + o.name + (o.prompt ? '：' + o.prompt : '')).join('\n'));
            if (bcForTags.imgGenOutfitAuto) {
                charSettingsLines.push('造型选择：按画面剧情从造型列表里自动挑一套');
            } else {
                const selectedIds = Array.isArray(bcForTags.imgGenOutfitIds) ? bcForTags.imgGenOutfitIds.map(String) : [];
                const selectedNames = charOutfits.filter(o => selectedIds.includes(String(o.id))).map(o => o.name);
                if (selectedNames.length) charSettingsLines.push('当前选中的造型：' + selectedNames.join('、'));
            }
        }
        const refList = Array.isArray(bcForTags.imgGenRefs) ? bcForTags.imgGenRefs.filter(r => r && r.src) : [];
        if (refList.length) {
            const faceCount = refList.filter(r => r.kind !== 'scene').length;
            const sceneCount = refList.filter(r => r.kind === 'scene').length;
            const refParts = [];
            if (faceCount) refParts.push('锁脸参考图 ' + faceCount + ' 张');
            if (sceneCount) refParts.push('画面参考图 ' + sceneCount + ' 张');
            if (refParts.length) charSettingsLines.push('参考图：' + refParts.join('、'));
        }
        if (bcForTags.imgGenStyleId) {
            const styleList = Array.isArray(db.workshopSettings?.stylePresets) ? db.workshopSettings.stylePresets : [];
            const style = styleList.find(s => s && String(s.id) === String(bcForTags.imgGenStyleId));
            if (style && style.name) charSettingsLines.push('风格预设：' + style.name + (style.positive ? '（' + style.positive + '）' : ''));
        }
    }
    const charSettingsText = charSettingsLines.join('\n') || '无';

    // 扩写只读这张照片的画面描述 + 角色生图设置
    const contextText = targetDesc || '无';

    // 3. 构建 Messages
    let messages = [];
    
    // 扩写统一用工坊里的「提示词扩写」预设组（生图接口形态由地址推断，不再分流）
    let presetGroups = db.workshopSettings?.llmPresetGroups || [];
    let activeGroupId = db.workshopSettings?.activeLlmPresetGroupId;

    if (presetGroups.length > 0 && activeGroupId) {
        const activeGroup = presetGroups.find(g => g.id === activeGroupId);
        if (activeGroup && activeGroup.prompts) {
            // 风格标签列表
            let tagsListStr = (db.workshopSettings?.gptTags || [])
                .filter(t => t.enabled !== false).map(t => t.name).join(', ');

            activeGroup.prompts.filter(p => p.enabled).forEach(p => {
                let content = p.content;
                content = content.replace(/\{\{context\}\}/g, contextText);
                content = content.replace(/\{\{角色设定\}\}/g, charSettingsText);
                content = content.replace(/\{\{当前主要角色\}\}/g, currentMainCharacter);
                content = content.replace(/\{\{角色真名\}\}/g, chat.realName);
                
                // 替换标签列表
                if (content.includes('{{标签列表}}')) {
                    content = content.replace(/\{\{标签列表\}\}/g, tagsListStr || '无可用标签');
                }
                
                // 合并相邻的同 role 条目
                if (messages.length > 0 && messages[messages.length - 1].role === p.role) {
                    messages[messages.length - 1].content += '\n\n' + content;
                } else {
                    messages.push({ role: p.role, content: content });
                }
            });
        }
    }
    
    // 兜底：如果没有配置预设，使用默认的
    if (messages.length === 0) {
        messages = [
            {role: 'system', content: '你是一个专业的AI绘画提示词（Prompt）生成专家，精通 Danbooru 标签语法。\n你的任务是将用户输入的【画面描述】翻译并扩写为高质量的英文提示词标签，用于 NovelAI 图像生成。\n\n【扩写与输出规则】\n1. 格式限制：仅输出英文标签，全部小写，用英文逗号和空格分隔。绝对不要输出任何中文、解释性文字、前言后语或多余的标点。\n2. 结构顺序：按照“主体特征, 服装, 动作/姿势, 表情, 背景环境, 光影/视角”的顺序排列。\n3. 细节脑补：如果用户的描述较简略，请根据语境合理脑补细节（例如：补充 cinematic lighting, detailed background, depth of field 等增强画质的词汇）。\n4. 视角与构图：根据描述自动推断合适的构图词（如 selfie, cowboy shot, looking at viewer, from above 等）。\n5. 参考角色生图设置里的正面提示词、造型和风格，生成的标签要和它们保持一致；不要输出负面提示词里的内容。\n6. 风格词：自动在末尾加上 masterpiece, best quality, highly detailed, ultra-detailed。'},
            {role: 'user', content: `【画面描述】\n${contextText}\n\n【角色生图设置】\n${charSettingsText}\n\n请根据画面描述，结合角色生图设置，生成英文提示词标签。直接输出转换后的英文标签。`}
        ];
    }

    // 让同一次请求顺手判断「画面主体」和「该穿哪套造型」，不额外花一次请求
    const wantOutfitPick = !!(bcForTags && bcForTags.imgGenOutfitAuto && outfitNames.length);
    const extraAsk = '\n\n【附加输出】标签写完后另起两行，只输出下面两项，不要解释：' +
        '\n<subject>人物</subject>（从 人物 / 双人 / 物品 / 风景 里选一个，判断这张画面主要是谁或什么）' +
        (wantOutfitPick ? '\n<outfit>造型名</outfit>（从这些里挑最贴画面的一套：' + outfitNames.join('、') + '；画面里没有人物就留空）' : '');
    if (messages.length) {
        const last = messages[messages.length - 1];
        messages[messages.length - 1] = { role: last.role, content: last.content + extraAsk };
    }

        console.log('【生图 LLM 预设请求参数】:\n' + messages.map(m => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n------------------------\n\n'));

    const requestOpts = {};
    if (apiConfig.temperatureEnabled !== false && Number.isFinite(Number(apiConfig.temperature))) {
        requestOpts.temperature = Number(apiConfig.temperature);
    }

    // 复用主聊天统一的请求构造：Gemini 只传 contents/system_instruction/generationConfig，
    // 不再把 model/stream/temperature 这些 OpenAI 字段一起塞进 Gemini 请求导致 400；
    // 关闭温度设置时也不再强行带 temperature。
    const requestTagsOnce = async (reqMessages, opts) => {
        const req = buildChatApiRequest(apiConfig, reqMessages, opts);
        const response = await fetch(req.endpoint, {
            method: 'POST',
            headers: req.headers,
            body: JSON.stringify(req.requestBody)
        });
        if (!response.ok) {
            let detail = '';
            try {
                const raw = await response.text();
                try {
                    const errJson = JSON.parse(raw);
                    detail = (errJson && (errJson.error?.message || errJson.message || errJson.msg)) || raw;
                } catch (_) {
                    detail = raw;
                }
            } catch (_) { }
            detail = String(detail || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
            const err = new Error(`LLM API 请求失败 (${response.status})${detail ? '：' + detail : ''}`);
            err.status = response.status;
            throw err;
        }
        const data = await response.json();
        let content = '';
        if (provider === 'gemini') {
            content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
        } else {
            content = data.choices?.[0]?.message?.content || "";
        }
        return content;
    };

    let text = '';
    let lastErr = null;
    try {
        text = await requestTagsOnce(messages, requestOpts);
    } catch (err) {
        lastErr = err;
        const retriable = err && (err.status === 400 || err.status === 422);
        if (!retriable) throw err;
        console.warn('[隔空投送] 提示词扩写被接口拒绝，尝试去掉可选参数重试:', err.message);

        // 重试 1：去掉 temperature 等可选参数（部分推理模型 / 新模型不支持自定义温度）
        if (Object.prototype.hasOwnProperty.call(requestOpts, 'temperature')) {
            try {
                text = await requestTagsOnce(messages, {});
                lastErr = null;
            } catch (err2) {
                lastErr = err2;
                if (!(err2 && (err2.status === 400 || err2.status === 422))) throw err2;
            }
        }

        // 重试 2：只带画面描述和角色生图设置，不带自定义扩写预设，避开预设触发内容安全
        if (lastErr && targetDesc) {
            console.warn('[隔空投送] 精简上下文后重试提示词扩写:', lastErr.message);
            const minimalMessages = [
                { role: 'system', content: '你是一个专业的AI绘画提示词（Prompt）生成专家，精通 Danbooru 标签语法。把用户给出的画面描述翻译并扩写为高质量的英文提示词标签。仅输出英文标签，全部小写，用英文逗号和空格分隔，不要输出任何中文或解释文字。按“主体特征, 服装, 动作/姿势, 表情, 背景环境, 光影/视角”的顺序排列，末尾加上 masterpiece, best quality, highly detailed, ultra-detailed。生成的标签要和角色生图设置保持一致，不要输出负面提示词里的内容。' },
                { role: 'user', content: `【画面描述】\n${targetDesc}\n\n【角色生图设置】\n${charSettingsText}\n\n请把上面的画面描述扩写成英文提示词标签。` + extraAsk }
            ];
            try {
                text = await requestTagsOnce(minimalMessages, {});
                lastErr = null;
            } catch (err3) {
                lastErr = err3;
                if (!(err3 && (err3.status === 400 || err3.status === 422))) throw err3;
            }
        }

        // 重试 3：接口仍因内容安全拒绝，直接用目标消息自带的画面描述去生图
        if (lastErr && targetDesc) {
            console.warn('[隔空投送] 提示词扩写仍失败，改用原画面描述直接生图:', lastErr.message);
            return { tags: targetDesc, subject: '', outfitName: '' };
        }
        if (lastErr) throw lastErr;
    }
    
    console.log('【生图 LLM 原始返回内容】:', text);
    
    // 尝试提取 <image> 标签内的内容
    const imageTagMatch = text.match(/<image>([\s\S]*?)<\/image>/i);
    if (imageTagMatch && imageTagMatch[1]) {
        text = imageTagMatch[1];
    }
    
    // 清理可能包含的 markdown 代码块标记
    text = text.replace(/```[\s\S]*?\n/g, '').replace(/```/g, '').trim();

    // 取出附加输出：画面主体 / 造型，并从标签里抹掉
    let subjectKey = '';
    let outfitName = '';
    const subjMatch = text.match(/<subject>\s*([\s\S]*?)\s*<\/subject>/i);
    if (subjMatch) {
        const raw = subjMatch[1];
        subjectKey = /双/.test(raw) ? 'two' : /景/.test(raw) ? 'scenery' : /人/.test(raw) ? 'person' : /物/.test(raw) ? 'object' : '';
    }
    const outfitMatch = text.match(/<outfit>\s*([\s\S]*?)\s*<\/outfit>/i);
    if (outfitMatch) outfitName = outfitMatch[1].trim();
    if (subjMatch || outfitMatch) {
        text = text
            .replace(/<subject>[\s\S]*?<\/subject>/ig, ' ')
            .replace(/<outfit>[\s\S]*?<\/outfit>/ig, ' ')
            .replace(/\s{2,}/g, ' ')
            .replace(/,\s*,/g, ',')
            .replace(/^\s*,\s*|\s*,\s*$/g, '')
            .trim();
    }

    return { tags: text, subject: subjectKey, outfitName: outfitName };
}

async function generateImageFromTags(llmTags, chat, genMeta) {
    const settings = db.workshopSettings;
    if (!settings) {
        throw new Error("未配置绘图工坊 API，请先在工坊中完成设置");
    }

    if (typeof window.executeImageGeneration !== 'function') {
        throw new Error("未找到统一生图函数 window.executeImageGeneration");
    }

    // zk8：基础配置 = 角色的工坊专属生图配置（正面/负面提示词 + 比例 + 参考图）
    let finalSettings = { ...settings };

    // 旧数据兼容：角色此前选过的专属提示词预设仍然生效
    const boundChar = (db.workshopSettings?.boundCharacters || []).find(bc => bc.charId === chat.id);
    const charPresetId = (boundChar && boundChar.exclusivePresetId) || chat.exclusiveWorkshopPromptPreset;
    if (charPresetId) {
        const preset = (db.workshopPromptPresets || []).find(p => p.id === charPresetId);
        if (preset) {
            if (preset.people || preset.nonPeople) {
                const presetCat = preset.people || {};
                finalSettings.positivePrompt = presetCat.positive || '';
                finalSettings.characterPrompt = preset.character || '';
                finalSettings.negativePrompt = presetCat.negative || '';
            } else {
                finalSettings.positivePrompt = preset.positive || '';
                finalSettings.characterPrompt = preset.character || '';
                finalSettings.negativePrompt = preset.negative || '';
            }
        }
    }

    // 角色配方：正面提示词 + 造型 + 风格 + 主体。
    // 主体优先用 LLM 顺手判的，没判出来就按描述猜；物品/风景会自动跳过角色外观。
    const subject = (genMeta && genMeta.subject) ? genMeta.subject : ((typeof wsGuessSubject === 'function') ? wsGuessSubject(llmTags) : 'person');
    if (typeof wsApplyCharRecipe === 'function') {
        finalSettings = wsApplyCharRecipe(finalSettings, boundChar, {
            subject: subject,
            outfitName: genMeta && genMeta.outfitName
        });
    } else if (boundChar) {
        if (boundChar.imgGenPositive) finalSettings.positivePrompt = boundChar.imgGenPositive;
        if (boundChar.imgGenNegative) finalSettings.negativePrompt = boundChar.imgGenNegative;
        if (boundChar.imgGenAspectRatio) finalSettings.aspectRatio = boundChar.imgGenAspectRatio;
    }

    // 按画面内容决定出图尺寸：自拍/人物竖图 3:4，风景横图 16:9，物品/合照横图 4:3
    if (typeof wsAspectRatioForSubject === 'function') {
        const autoRatio = wsAspectRatioForSubject(subject, llmTags);
        if (autoRatio) finalSettings.aspectRatio = autoRatio;
    }

    // 本次扩写出的画面提示词作为「角色提示词」追加到正面提示词之后
    finalSettings.characterPrompt = llmTags;

    // 参考图注入（原生接口走 vibe / 锁脸，OpenAI 兼容接口走 edits 多图上传）
    // 物品/风景图不送角色参考图，否则容易在画面里硬塞一个人
    if (typeof workshopRefsToVibeSettings === 'function' && !finalSettings.skipCharTags) {
        finalSettings = await workshopRefsToVibeSettings(finalSettings, boundChar && boundChar.imgGenRefs, boundChar && {
            mode: boundChar.imgGenRefMode,
            strength: boundChar.imgGenRefStrength
        });
    }

    const { imageData } = await window.executeImageGeneration(finalSettings, llmTags);
    return imageData;
}

async function saveAirDropPhoto(charId, base64Image, prompt = '') {
    if (!dexieDB) return;
    const photoItem = {
        charId: charId,
        timestamp: Date.now(),
        image: base64Image,
        prompt: prompt
    };
    await dexieDB.characterPhotos.add(photoItem);
}

// 统一的 AirDrop 预览窗口逻辑
function showAirDropPreview(photoItem, chat) {
    const modal = document.getElementById('airdrop-modal');
    const subtitle = document.getElementById('airdrop-subtitle');
    const actions = document.getElementById('airdrop-actions');
    const loading = document.getElementById('airdrop-loading');
    const errorDiv = document.getElementById('airdrop-error');
    const resultArea = document.getElementById('airdrop-result-area');
    const previewImg = document.getElementById('airdrop-preview-img');
    const windowEl = document.getElementById('airdrop-window');

    const charName = chat.remarkName || chat.name;
    subtitle.textContent = `${charName} 的隔空投送记录`;
    
    actions.style.display = 'none';
    loading.style.display = 'none';
    errorDiv.style.display = 'none';
    windowEl.classList.remove('collapsed');
    
    const src = `data:image/png;base64,${photoItem.image}`;
    previewImg.src = src;
    resultArea.style.display = 'flex';
    modal.classList.add('visible');

    // 绑定预览图点击事件，打开全屏查看器
    const previewContainer = document.getElementById('airdrop-preview-container');
    previewContainer.onclick = () => {
        const fullModal = document.getElementById('full-image-modal');
        const fullImg = document.getElementById('full-image-view');
        fullImg.src = src;
        fullModal.classList.add('visible');
        
        const fullModalCloseBtn = document.getElementById('close-full-image-btn');
        if (fullModalCloseBtn) {
            fullModalCloseBtn.onclick = () => {
                fullModal.classList.remove('visible');
            };
        }
    };

    // 绑定保存按钮
    const saveBtn = document.getElementById('airdrop-save-btn');
    saveBtn.onclick = () => {
        const a = document.createElement('a');
        a.href = src;
        a.download = `airdrop_${photoItem.timestamp}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showToast('已保存到本地');
    };

    // 绑定重新生成按钮
    const regenerateBtn = document.getElementById('airdrop-regenerate-btn');
    regenerateBtn.onclick = async () => {
        resultArea.style.display = 'none';
        loading.style.display = 'flex';
        windowEl.classList.add('collapsed');
        const loadingText = document.getElementById('airdrop-loading-text');
        
        try {
            loadingText.textContent = '正在重新生成';
            const currentPrompt = photoItem.prompt || '';
            if (!currentPrompt) throw new Error("缺少提示词，无法重新生成");

            // 重新生成时直接用已存的提示词标签 + 该角色当前配置
            const base64Image = await generateImageFromTags(currentPrompt, chat);
            await saveAirDropPhoto(chat.id, base64Image, currentPrompt);
            
            const latestPhotos = await dexieDB.characterPhotos.where('charId').equals(chat.id).reverse().sortBy('timestamp');
            if (latestPhotos.length > 0) {
                showAirDropPreview(latestPhotos[0], chat);
            }
        } catch (error) {
            console.error("Regenerate Error:", error);
            windowEl.classList.remove('collapsed');
            loading.style.display = 'none';
            errorDiv.style.display = 'block';
            document.getElementById('airdrop-error-text').textContent = `生成失败: ${error.message}`;
        }
    };

    // 绑定详情按钮
    const detailsBtn = document.getElementById('airdrop-details-btn');
    detailsBtn.onclick = () => {
        const detailsModal = document.getElementById('airdrop-details-modal');
        const textarea = document.getElementById('airdrop-prompt-textarea');
        textarea.value = photoItem.prompt || '';
        detailsModal.classList.add('visible');

        document.getElementById('airdrop-prompt-close-btn').onclick = () => {
            detailsModal.classList.remove('visible');
        };

        document.getElementById('airdrop-prompt-save-btn').onclick = async () => {
            const newPrompt = textarea.value.trim();
            photoItem.prompt = newPrompt;
            await dexieDB.characterPhotos.put(photoItem);
            detailsModal.classList.remove('visible');
            showToast('提示词已保存');
        };
    };

    // 绑定相册按钮
    const galleryBtn = document.getElementById('airdrop-gallery-btn');
    galleryBtn.onclick = () => {
        modal.classList.remove('visible');
        resultArea.style.display = 'none';
        openAirDropHistory(chat.id);
    };

    // 绑定结果关闭按钮
    const resultCloseBtn = document.getElementById('airdrop-result-close-btn');
    resultCloseBtn.onclick = () => {
        modal.classList.remove('visible');
        resultArea.style.display = 'none';
    };
}

async function openAirDropHistory(charId) {
    const modal = document.getElementById('airdrop-history-modal');
    const grid = document.getElementById('airdrop-history-grid');
    const closeBtn = document.getElementById('airdrop-history-close-btn');

    closeBtn.onclick = () => modal.classList.remove('visible');

    grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: #999;">加载中...</div>';
    modal.classList.add('visible');

    if (!dexieDB) return;

    try {
        const photos = await dexieDB.characterPhotos.where('charId').equals(charId).reverse().sortBy('timestamp');
        
        grid.innerHTML = '';
        if (photos.length === 0) {
            grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: #999;">相册空空如也</div>';
            return;
        }

        photos.forEach(photo => {
            const wrapper = document.createElement('div');
            wrapper.style.position = 'relative';
            wrapper.style.aspectRatio = '1';
            wrapper.style.borderRadius = '8px';
            wrapper.style.overflow = 'hidden';
            wrapper.style.backgroundColor = '#eee';

            const src = `data:image/png;base64,${photo.image}`;
            
            const img = document.createElement('div');
            img.style.width = '100%';
            img.style.height = '100%';
            img.style.backgroundImage = `url(${src})`;
            img.style.backgroundSize = 'cover';
            img.style.backgroundPosition = 'center';
            img.style.cursor = 'pointer';
            img.onclick = () => {
                modal.classList.remove('visible');
                const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === charId) : db.groups.find(g => g.id === charId);
                if (chat) {
                    showAirDropPreview(photo, chat);
                }
            };

            const delBtn = document.createElement('button');
            delBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="white"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
            delBtn.style.position = 'absolute';
            delBtn.style.top = '4px';
            delBtn.style.right = '4px';
            delBtn.style.background = 'rgba(0,0,0,0.5)';
            delBtn.style.border = 'none';
            delBtn.style.borderRadius = '50%';
            delBtn.style.width = '24px';
            delBtn.style.height = '24px';
            delBtn.style.display = 'flex';
            delBtn.style.alignItems = 'center';
            delBtn.style.justifyContent = 'center';
            delBtn.style.cursor = 'pointer';
            
            delBtn.onclick = async (e) => {
                e.stopPropagation();
                if (confirm('确定要删除这张照片吗？')) {
                    await dexieDB.characterPhotos.delete(photo.id);
                    try {
                        const cleared = (window.MieChatPhotos && typeof window.MieChatPhotos.clearRefsForDeletedIds === 'function')
                            ? window.MieChatPhotos.clearRefsForDeletedIds([photo.id]) : 0;
                        if (cleared > 0 && typeof saveData === 'function') await saveData();
                    } catch (e) { }
                    wrapper.remove();
                    if (grid.children.length === 0) {
                        grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: #999;">相册空空如也</div>';
                    }
                }
            };

            wrapper.appendChild(img);
            wrapper.appendChild(delBtn);
            grid.appendChild(wrapper);
        });

    } catch (error) {
        console.error("Load AirDrop History Error:", error);
        grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: #ff4d4f;">加载失败</div>';
    }
}
