// --- 通话记录模块（跨角色聚合 + 语音回放） ---
// 音频存储：IndexedDB uwu_call_db / callAudio，键为 audioId（callRecordId:msgIndex）

const CALL_DB = 'uwu_call_db';
const CALL_STORE = 'callAudio';

function openCallDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(CALL_DB, 1);
        req.onupgradeneeded = () => {
            const d = req.result;
            if (!d.objectStoreNames.contains(CALL_STORE)) {
                const s = d.createObjectStore(CALL_STORE, { keyPath: 'id' });
                s.createIndex('recordId', 'recordId');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

window.CallAudioStore = {
    async put(id, blob, recordId) {
        try {
            const d = await openCallDb();
            await new Promise((resolve, reject) => {
                const tx = d.transaction(CALL_STORE, 'readwrite');
                tx.objectStore(CALL_STORE).put({ id, recordId, blob, createdAt: Date.now() });
                tx.oncomplete = resolve;
                tx.onerror = () => reject(tx.error);
            });
        } catch (e) { console.warn('通话音频保存失败:', e); }
    },
    async get(id) {
        try {
            const d = await openCallDb();
            return await new Promise((resolve) => {
                const r = d.transaction(CALL_STORE).objectStore(CALL_STORE).get(id);
                r.onsuccess = () => resolve(r.result ? r.result.blob : null);
                r.onerror = () => resolve(null);
            });
        } catch (e) { return null; }
    },
    async deleteByRecord(recordId) {
        try {
            const d = await openCallDb();
            await new Promise((resolve) => {
                const tx = d.transaction(CALL_STORE, 'readwrite');
                const idx = tx.objectStore(CALL_STORE).index('recordId');
                const req = idx.openCursor(IDBKeyRange.only(recordId));
                req.onsuccess = (ev) => {
                    const cursor = ev.target.result;
                    if (cursor) { cursor.delete(); cursor.continue(); }
                };
                tx.oncomplete = resolve;
                tx.onerror = resolve;
            });
        } catch (e) { /* 忽略 */ }
    }
};

const CallRecordsModule = {
    open: function() {
        this.render();
        switchScreen('call-records-screen');
    },

    _fmtDuration: function(seconds) {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        if (m === 0) return `${s}秒`;
        return `${m}分${s}秒`;
    },

    render: function() {
        const list = document.getElementById('cr-list');
        if (!list) return;
        list.innerHTML = '';

        const entries = [];
        const collect = (chats) => {
            (chats || []).forEach(chat => {
                (chat.callHistory || []).forEach(rec => {
                    entries.push({ rec, chat });
                });
            });
        };
        collect(db.characters);
        collect(db.groups);

        if (!entries.length) {
            list.innerHTML = '<div class="vc-history-empty">暂无通话记录</div>';
            return;
        }

        entries.sort((a, b) => b.rec.startTime - a.rec.startTime);

        entries.forEach(({ rec, chat }) => {
            const name = chat.remarkName || chat.name;
            const avatar = chat.avatar || 'https://i.postimg.cc/1zsGZ85M/Camera_1040g3k831o3b7f1bkq105oaltnigkev8gp3kia8.jpg';
            const date = new Date(rec.startTime);
            const now = new Date();
            let dateStr;
            if (date.toDateString() === now.toDateString()) {
                dateStr = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
            } else {
                dateStr = `${date.getMonth() + 1}/${date.getDate()}`;
            }
            const durationStr = this._fmtDuration(rec.duration);
            const typeTitle = rec.groupVoice ? '群语音通话' : (rec.type === 'video' ? '视频通话' : '语音通话');
            const typeIcon = rec.type === 'video'
                ? `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path d="M0 5a2 2 0 0 1 2-2h7.5a2 2 0 0 1 1.983 1.738l3.11-1.382A1 1 0 0 1 16 4.269v7.462a1 1 0 0 1-1.406.913l-3.111-1.382A2 2 0 0 1 9.5 13H2a2 2 0 0 1-2-2V5z"/></svg>`
                : `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path d="M3.654 1.328a.678.678 0 0 0-1.015-.063L1.605 2.3c-.483.484-.661 1.169-.45 1.77a17.568 17.568 0 0 0 4.168 6.608 17.569 17.569 0 0 0 6.608 4.168c.601.211 1.286.033 1.77-.45l1.034-1.034a.678.678 0 0 0-.063-1.015l-2.307-1.794a.678.678 0 0 0-.58-.122l-2.19.547a1.745 1.745 0 0 1-1.657-.459L5.482 8.062a1.745 1.745 0 0 1-.46-1.657l.548-2.19a.678.678 0 0 0-.122-.58L3.654 1.328z"/></svg>`;

            const container = document.createElement('div');
            container.className = `vc-history-item-container ${rec.type}`;

            const contentWrapper = document.createElement('div');
            contentWrapper.className = 'vc-history-content-wrapper';

            const header = document.createElement('div');
            header.className = 'vc-history-header';
            header.innerHTML = `
                <div class="vc-history-avatar" style="background-image:url('${avatar}')"></div>
                <div class="vc-history-icon">${typeIcon}</div>
                <div class="vc-history-info">
                    <div class="vc-history-title">${name}</div>
                    <div class="vc-history-subtitle">${typeTitle} ${durationStr}</div>
                </div>
                <div class="vc-history-right">
                    <div class="vc-history-date">${dateStr}</div>
                    <div class="vc-history-info-icon">i</div>
                </div>
            `;

            const detail = document.createElement('div');
            detail.className = 'vc-history-detail';

            const detailContent = document.createElement('div');
            detailContent.className = 'vc-detail-content';

            // 1. 总结（无总结时显示生成按钮）
            if (rec.summary) {
                detailContent.innerHTML += `
                    <div class="vc-detail-summary">
                        <div class="vc-summary-label">通话总结</div>
                        <div class="vc-summary-text">${rec.summary}</div>
                    </div>
                `;
            } else {
                const generateBtnId = `cr-gen-summary-${rec.id}`;
                detailContent.innerHTML += `
                    <div class="vc-detail-summary" id="cr-summary-container-${rec.id}">
                        <div class="vc-summary-label">通话总结</div>
                        <div class="vc-summary-empty-action">
                            <button class="vc-type-btn small" id="${generateBtnId}" style="margin: 0; width: auto; padding: 4px 12px; font-size: calc(12px * var(--app-font-scale, 1));">生成总结</button>
                        </div>
                    </div>
                `;

                setTimeout(() => {
                    const genBtn = document.getElementById(generateBtnId);
                    if (genBtn) {
                        genBtn.addEventListener('click', async (e) => {
                            e.stopPropagation();
                            if (genBtn.disabled) return;
                            genBtn.disabled = true;
                            genBtn.textContent = '生成中...';
                            try {
                                if (typeof generateCallSummary === 'function' || typeof generateGroupCallSummary === 'function') {
                                    let summary = null;
                                    if (rec.groupVoice && typeof generateGroupCallSummary === 'function') {
                                        summary = await generateGroupCallSummary(chat, rec.context);
                                    } else if (typeof generateCallSummary === 'function') {
                                        summary = await generateCallSummary(chat, rec.context);
                                    }
                                    if (summary) {
                                        rec.summary = summary;
                                        if (rec.groupVoice) rec.summaryStatus = 'done';
                                        const summaryMsg = chat.history.find(m => m.callRecordId === rec.id);
                                        if (summaryMsg) {
                                            const d = new Date(rec.startTime);
                                            const ds = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
                                            const recLabel = rec.groupVoice ? '群语音通话记录' : (rec.type === 'video' ? '视频通话记录' : '语音通话记录');
                                            summaryMsg.content = `[${recLabel}：${ds}；${this._fmtDuration(rec.duration)}；${summary}]`;
                                        }
                                        await saveData();
                                        const sc = document.getElementById(`cr-summary-container-${rec.id}`);
                                        if (sc) {
                                            sc.innerHTML = `
                                                <div class="vc-summary-label">通话总结</div>
                                                <div class="vc-summary-text">${summary}</div>
                                            `;
                                            const dt = sc.closest('.vc-history-detail');
                                            if (dt) dt.style.height = 'auto';
                                        }
                                        showToast('通话总结已生成');
                                        if (typeof renderMessages === 'function' && currentChatId === chat.id) {
                                            renderMessages(false, false);
                                        }
                                    } else {
                                        showToast('生成失败，请重试');
                                        genBtn.disabled = false;
                                        genBtn.textContent = '生成总结';
                                    }
                                } else {
                                    showToast('生成功能不可用');
                                    genBtn.disabled = false;
                                    genBtn.textContent = '生成总结';
                                }
                            } catch (err) {
                                console.error(err);
                                showToast('发生错误');
                                genBtn.disabled = false;
                                genBtn.textContent = '生成总结';
                            }
                        });
                    }
                }, 0);
            }

            // 2. 对话记录（合并显示，与聊天页通话记录一致）
            let logHtml = '<div class="vc-detail-log">';
            if (rec.context && rec.context.length > 0) {
                rec.context.forEach(msg => {
                    const roleName = msg.role === 'ai' ? 'TA' : 'YOU';
                    const roleClass = msg.role;
                    if (msg.type === 'visual') {
                        logHtml += `<span class="vc-log-line"><span class="vc-log-role ${roleClass}">${roleName}</span><span class="vc-log-visual">${msg.content}</span></span>`;
                    } else {
                        logHtml += `<span class="vc-log-line"><span class="vc-log-role ${roleClass}">${roleName}</span><span class="vc-log-text">${msg.content}</span></span>`;
                    }
                });
            } else {
                logHtml += '<span style="color:#999; font-style:italic;">无详细记录</span>';
            }
            logHtml += '</div>';
            detailContent.innerHTML += logHtml;
            detail.appendChild(detailContent);

            // 点击展开/收起（与聊天页通话记录相同的动画逻辑）
            header.addEventListener('click', () => {
                const isExpanded = container.classList.contains('expanded');
                if (isExpanded) {
                    detail.style.height = detail.scrollHeight + 'px';
                    detail.offsetHeight;
                    container.classList.remove('expanded');
                    detail.style.height = '0';
                    detail.style.overflow = 'hidden';
                } else {
                    container.classList.add('expanded');
                    detail.style.height = detailContent.scrollHeight + 'px';
                    const transitionEndHandler = () => {
                        if (container.classList.contains('expanded')) {
                            detail.style.height = 'auto';
                            detail.style.overflow = 'visible';
                        }
                        detail.removeEventListener('transitionend', transitionEndHandler);
                    };
                    detail.addEventListener('transitionend', transitionEndHandler);
                    setTimeout(() => {
                        if (container.classList.contains('expanded')) {
                            detail.style.height = 'auto';
                            detail.style.overflow = 'visible';
                        }
                    }, 350);
                }
            });

            // 长按删除（与聊天页通话记录一致）
            let pressTimer;
            const startPress = () => {
                pressTimer = setTimeout(() => {
                    if (typeof navigator.vibrate === 'function') navigator.vibrate(50);
                    this._showDeleteConfirm(rec.id, chat, container);
                }, 600);
            };
            const cancelPress = () => {
                if (pressTimer) clearTimeout(pressTimer);
            };
            header.addEventListener('touchstart', startPress, { passive: true });
            header.addEventListener('touchend', cancelPress);
            header.addEventListener('touchmove', cancelPress);

            contentWrapper.appendChild(header);
            contentWrapper.appendChild(detail);
            container.appendChild(contentWrapper);
            list.appendChild(container);
        });
    },

    _showDeleteConfirm: function(recordId, chat, domElement) {
        const modal = document.getElementById('vc-type-modal');
        const sheet = modal.querySelector('.vc-type-sheet');

        sheet.innerHTML = `
            <div class="vc-type-group">
                <div class="vc-type-label" style="padding: 16px; text-align: center; font-size: calc(13px * var(--app-font-scale, 1)); color: #8e8e93; border-bottom: 1px solid rgba(0,0,0,0.1);">
                    确定要删除这条通话记录吗？
                </div>
                <button class="vc-type-btn" id="cr-confirm-delete-btn" style="color: #ff3b30; font-weight: 600;">删除记录</button>
            </div>
            <button class="vc-type-cancel" id="cr-cancel-delete-btn">取消</button>
        `;

        document.getElementById('cr-confirm-delete-btn').onclick = () => {
            this._deleteRecord(recordId, chat, domElement);
            modal.classList.remove('visible');
            setTimeout(() => { modal.style.display = 'none'; }, 300);
        };
        document.getElementById('cr-cancel-delete-btn').onclick = () => {
            modal.classList.remove('visible');
            setTimeout(() => { modal.style.display = 'none'; }, 300);
        };

        modal.style.display = 'flex';
        modal.offsetHeight;
        modal.classList.add('visible');
    },

    _deleteRecord: async function(recordId, chat, domElement) {
        const index = (chat.callHistory || []).findIndex(r => r.id === recordId);
        if (index === -1) return;

        chat.callHistory.splice(index, 1);
        const msgIndex = (chat.history || []).findIndex(m => m.callRecordId === recordId);
        if (msgIndex !== -1) chat.history.splice(msgIndex, 1);

        await saveData();

        domElement.style.height = domElement.offsetHeight + 'px';
        domElement.style.transition = 'height 0.3s ease, opacity 0.3s ease';
        requestAnimationFrame(() => {
            domElement.style.height = '0';
            domElement.style.opacity = '0';
        });
        setTimeout(() => {
            domElement.remove();
            const list = document.getElementById('cr-list');
            if (list && list.children.length === 0) {
                list.innerHTML = '<div class="vc-history-empty">暂无通话记录</div>';
            }
        }, 300);

        if (typeof renderMessages === 'function' && currentChatId === chat.id) {
            renderMessages(false, false);
        }
    }
};

window.CallRecordsModule = CallRecordsModule;
