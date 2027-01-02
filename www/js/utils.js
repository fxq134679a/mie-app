// --- 工具函数库 (js/utils.js) ---

// 电池状态更新
async function updateBatteryStatus() {
    if ('getBattery' in navigator) {
        try {
            const battery = await navigator.getBattery();
            const batteryLevelText = document.getElementById('battery-level');
            const batteryFillRect = document.getElementById('battery-fill-rect');

            const updateDisplay = () => {
                if (!batteryLevelText || !batteryFillRect) return;
                const level = Math.floor(battery.level * 100);
                batteryLevelText.textContent = `${level}%`;
                batteryFillRect.setAttribute('width', 18 * battery.level);
                let fillColor = "#666"; 
                if (battery.charging) {
                    fillColor = "#4CAF50"; 
                } else if (level <= 20) {
                    fillColor = "#f44336"; 
                }
                batteryFillRect.setAttribute('fill', fillColor);
            };

            updateDisplay();
            battery.addEventListener('levelchange', updateDisplay);
            battery.addEventListener('chargingchange', updateDisplay);

        } catch (error) {
            console.error('无法获取电池信息:', error);
            const batteryWidget = document.querySelector('.widget-battery');
            if (batteryWidget) batteryWidget.style.display = 'none';
        }
    } else {
        const batteryWidget = document.querySelector('.widget-battery');
        if (batteryWidget) batteryWidget.style.display = 'none';
    }
}

// 随机获取 API Key
function getRandomValue(str) {
    if (str && str.includes(',')) {
        const arr = str.split(',').map(item => item.trim());
        const randomIndex = Math.floor(Math.random() * arr.length);
        return arr[randomIndex];
    }
    return str;
}

// 图片压缩工具
async function compressImage(file, options = {}) {
    const { quality = 0.8, maxWidth = 800, maxHeight = 800 } = options;

    if (file.type === 'image/gif') {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result);
            reader.onerror = error => reject(error);
        });
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onerror = reject;
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onerror = reject;
            img.onload = () => {
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > maxWidth) {
                        height = Math.round(height * (maxWidth / width));
                        width = maxWidth;
                    }
                } else {
                    if (height > maxHeight) {
                        width = Math.round(width * (maxHeight / height));
                        height = maxHeight;
                    }
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');

                if (file.type === 'image/png') {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, width, height);
                }

                ctx.drawImage(img, 0, 0, width, height);
                const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve(compressedDataUrl);
            };
        };
    });
}

// 数字补零
const pad = (num) => num.toString().padStart(2, '0');

// UUID 生成器
function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

// Toast 通知系统
let notificationQueue = [];
let isToastVisible = false;
let toastHideTimer = null;

function finishToastShow(toastElement) {
    clearTimeout(toastHideTimer);
    toastHideTimer = null;
    toastElement.classList.remove('show');
    setTimeout(() => {
        isToastVisible = false;
        processToastQueue();
    }, 500);
}

function autoHideToast(toastElement, ms) {
    clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => finishToastShow(toastElement), ms);
}

// 点通知栏跳回对应的聊天页（chatId/chatType 由弹通知的那条消息带进来）
function openChatFromToast(toastElement) {
    const chatId = toastElement.dataset.chatId;
    if (!chatId || typeof db === 'undefined' || typeof openChatRoom !== 'function') return false;
    const chatType = toastElement.dataset.chatType === 'group' ? 'group' : 'private';
    const chat = chatType === 'private'
        ? db.characters.find(c => c.id === chatId)
        : db.groups.find(g => g.id === chatId);
    if (!chat) return false;
    currentChatId = chatId;
    currentChatType = chatType;
    if (typeof updateCustomBubbleStyle === 'function') {
        updateCustomBubbleStyle(chatId, chat.customBubbleCss, chat.useCustomBubbleCss);
    }
    // 从通知点进来的会话先静音：后续消息不再弹这个角色的顶栏通知，
    // 直到用户在会话里回复过、或下次手动（非通知）进入该会话才恢复
    window.__muteNotifyNextOpen = true;
    openChatRoom(chatId, chatType);
    window.__muteNotifyNextOpen = false;
    if (document.body.classList.contains('c-mode')) {
        const cPage = document.getElementById('c-page');
        if (cPage) cPage.classList.remove('on');
        if (window.CMode && typeof window.CMode.showCPage === 'function') window.CMode.showCPage('chat');
    }
    return true;
}

// 上滑超过阈值松手：继续飞出屏幕并结束这一条
function flickToastAway(toastElement) {
    clearTimeout(toastHideTimer);
    toastHideTimer = null;
    toastElement.style.transition = 'transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.26s ease';
    toastElement.style.transform = 'translateX(-50%) translateY(-150px)';
    toastElement.style.opacity = '0';
    setTimeout(() => {
        toastElement.style.transition = '';
        toastElement.style.transform = '';
        toastElement.style.opacity = '';
        finishToastShow(toastElement);
    }, 260);
}

// 通知栏手势：上滑收起 + 点击进聊天；纯文字小提示（simple）不接管
function setupToastGestures(toastElement) {
    if (toastElement.dataset.mieGestures) return;
    toastElement.dataset.mieGestures = '1';
    let start = null;
    let dy = 0;

    toastElement.addEventListener('pointerdown', (e) => {
        if (!toastElement.classList.contains('actionable')) return;
        start = { y: e.clientY };
        dy = 0;
        clearTimeout(toastHideTimer);
        toastHideTimer = null;
        toastElement.style.transition = 'none';
        try { toastElement.setPointerCapture(e.pointerId); } catch (err) {}
    });

    toastElement.addEventListener('pointermove', (e) => {
        if (!start) return;
        dy = Math.min(0, e.clientY - start.y);
        toastElement.style.transform = 'translateX(-50%) translateY(' + dy + 'px)';
        toastElement.style.opacity = String(Math.max(0, 1 + dy / 150));
    });

    function end(e) {
        if (!start) return;
        const moved = Math.abs(dy);
        const dismissed = dy <= -46;
        start = null;
        try { toastElement.releasePointerCapture(e.pointerId); } catch (err) {}
        if (dismissed) {
            flickToastAway(toastElement);
            return;
        }
        if (moved < 8) {
            toastElement.style.transition = '';
            toastElement.style.transform = '';
            toastElement.style.opacity = '';
            if (openChatFromToast(toastElement)) {
                finishToastShow(toastElement);
                return;
            }
            autoHideToast(toastElement, 1800);
            return;
        }
        // 没到收起阈值：弹回原位重新计时
        toastElement.style.transition = 'transform 0.22s ease-out, opacity 0.22s ease-out';
        toastElement.style.transform = 'translateX(-50%)';
        toastElement.style.opacity = '1';
        setTimeout(() => {
            toastElement.style.transition = '';
            toastElement.style.transform = '';
            toastElement.style.opacity = '';
        }, 240);
        autoHideToast(toastElement, 1800);
    }

    toastElement.addEventListener('pointerup', end);
    toastElement.addEventListener('pointercancel', end);
}

function processToastQueue() {
    if (isToastVisible || notificationQueue.length === 0) {
        return;
    }

    isToastVisible = true;
    const notification = notificationQueue.shift();

    const toastElement = document.getElementById('toast-notification');
    // 商城/信箱等页面直接挂在 body 下，会盖住 .phone-screen 里的 toast，这里把提示提到 body 层
    if (toastElement.parentElement !== document.body) document.body.appendChild(toastElement);
    const avatarEl = toastElement.querySelector('.toast-avatar');
    const nameEl = toastElement.querySelector('.toast-name');
    const messageEl = toastElement.querySelector('.toast-message');

    toastElement.style.transition = '';
    toastElement.style.transform = '';
    toastElement.style.opacity = '';

    const isRichNotification = typeof notification === 'object' && notification !== null && notification.name;
    const isDetailToast = !isRichNotification && typeof notification === 'string' && (notification.indexOf('\n') >= 0 || notification.length > 48);
    toastElement.classList.toggle('detail', isDetailToast);

    if (isRichNotification) {
        toastElement.classList.remove('simple');
        toastElement.classList.add('actionable');
        setupToastGestures(toastElement);
        toastElement.dataset.chatId = notification.chatId ? String(notification.chatId) : '';
        toastElement.dataset.chatType = notification.chatType === 'group' ? 'group' : 'private';
        avatarEl.style.display = 'block';
        nameEl.style.display = 'block';
        messageEl.style.textAlign = 'left';
        avatarEl.src = notification.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        nameEl.textContent = notification.name;
        messageEl.textContent = notification.message;
    } else {
        toastElement.classList.add('simple');
        toastElement.classList.remove('actionable');
        toastElement.dataset.chatId = '';
        avatarEl.style.display = 'none';
        nameEl.style.display = 'none';
        messageEl.style.textAlign = isDetailToast ? 'left' : 'center';
        messageEl.textContent = notification;
    }

    if (typeof syncNotificationToastSkin === 'function') syncNotificationToastSkin(isRichNotification);
    toastElement.classList.add('show');

    const showMs = (typeof notificationQueue._customDuration === 'number' && notificationQueue._customDuration > 0)
        ? notificationQueue._customDuration : (isDetailToast ? 9000 : 3000);
    notificationQueue._customDuration = null;

    autoHideToast(toastElement, showMs);
}

const showToast = (notification, duration) => {
    notificationQueue.push(notification);
    if (typeof duration === 'number' && duration > 0) {
        notificationQueue._customDuration = duration; // 最近一条自定义时长，供 processToastQueue 使用
    }
    processToastQueue();
};

// 触感反馈工具
let hasUserInteracted = false;
['click', 'touchstart', 'mousedown'].forEach(evt => {
    document.addEventListener(evt, () => { hasUserInteracted = true; }, { once: true });
});

function triggerHapticFeedback(type = 'light') {
    if (!navigator.vibrate || !hasUserInteracted) return;

    try {
        switch (type) {
            case 'light':
                navigator.vibrate(5); // 极轻微震动
                break;
            case 'medium':
                navigator.vibrate(15); // 中等震动
                break;
            case 'heavy':
                navigator.vibrate(30); // 重度震动
                break;
            case 'success':
                navigator.vibrate([10, 30, 10]); // 成功震动模式
                break;
            case 'error':
                navigator.vibrate([50, 30, 50, 30, 50]); // 错误震动模式
                break;
            case 'selection':
                navigator.vibrate(10); // 选择震动
                break;
            default:
                navigator.vibrate(5);
        }
    } catch (e) {
        // 忽略不支持或被禁用的情况
    }
}

/* 删除类确认弹窗的触感：只有点「删除 / 确定」那一下才重震，取消不震。
   iOS App 里 WKWebView 没有 navigator.vibrate，直接走原生 TouchBridge（UIImpactFeedbackGenerator）；
   安卓 / 浏览器退回 triggerHapticFeedback('heavy')。一次点击只调用一次，不碰滚动和渲染。 */
function mieDeleteConfirmHaptic() {
    try {
        const bridge = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TouchBridge;
        if (bridge && typeof bridge.vibrate === 'function') {
            const ret = bridge.vibrate({ duration: 30 });
            if (ret && typeof ret.catch === 'function') ret.catch(function () {});
            return;
        }
    } catch (e) { /* 退回网页震动 */ }
    try {
        if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('heavy');
        else if (navigator.vibrate) navigator.vibrate(30);
    } catch (e) { /* 忽略 */ }
}
window.mieDeleteConfirmHaptic = mieDeleteConfirmHaptic;

(function setupDeleteConfirmHaptic() {
    function isDeleteWording(text) { return /删除|删掉|清空|移除|抹掉/.test(String(text || '')); }

    /* 液态玻璃确认框（ui.js 兜底 / worldbook.js）以及各删除弹窗的确认按钮 */
    document.addEventListener('click', function (e) {
        const t = e.target;
        if (!t || !t.closest) return;

        /* 明确是“删除”确认的固定按钮，点下去直接震 */
        if (t.closest('.ks-confirm-overlay .ks-ok, #community-delete-confirm-btn, #confirm-delete-chunk-btn')) {
            mieDeleteConfirmHaptic();
            return;
        }

        /* 通用液态玻璃确认框 / X 确认框：标题、按钮或正文带删除/清空字样才震 */
        const btn = t.closest('.wb-prompt-overlay .wb-prompt-ok, #x-confirm-overlay .xc-ok');
        if (!btn) return;
        const box = btn.closest('.wb-prompt-overlay, #x-confirm-overlay');
        const wording = [
            btn.textContent || '',
            box && box.querySelector('.wb-prompt-title, .xc-msg') ? box.querySelector('.wb-prompt-title, .xc-msg').textContent : '',
            box && box.querySelector('.wb-prompt-msg, .xc-sub') ? box.querySelector('.wb-prompt-msg, .xc-sub').textContent : ''
        ].join(' ');
        if (isDeleteWording(wording)) mieDeleteConfirmHaptic();
    }, true);

    /* 原生 confirm 的删除文案：确认返回 true 后再补一次震动 */
    try {
        const nativeConfirm = window.confirm;
        if (typeof nativeConfirm === 'function' && !nativeConfirm.__mieHapticWrapped) {
            const wrapped = function (message) {
                const ok = nativeConfirm.apply(window, arguments);
                if (ok && isDeleteWording(message)) mieDeleteConfirmHaptic();
                return ok;
            };
            wrapped.__mieHapticWrapped = true;
            window.confirm = wrapped;
        }
    } catch (e) { /* 忽略 */ }
})();

// 从 error.message 里提取服务商返回的原始错误摘要（去掉 HTML 标签，截断）
function extractUpstreamDetail(error) {
    let t = (error && error.message) || '';
    t = t.replace(/^API Error:\s*\d+\s*/, '');
    t = t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return t.slice(0, 140);
}

// 错误处理翻译
function getFriendlyErrorMessage(error) {
    if (error.name === 'AbortError') return '请求超时了，请检查您的网络或稍后再试。';
    if (error instanceof SyntaxError) return '服务器返回的数据格式不对，建议您重试一次。';

    if (error.response) {
        const status = error.response.status;
        const detail = extractUpstreamDetail(error);
        const suffix = detail ? `\n服务商返回：${detail}` : '';
        switch (status) {
            case 400: return '请求参数有误 (400)，通常是模型版本不对或发送内容过长。' + suffix;
            case 401: return 'API密钥无效 (401)，请检查API设置中的Key是否正确。' + suffix;
            case 403: return '访问被拒绝 (403)：' + (detail || '可能是密钥权限不足、账号被封禁，或 API 地址路径不对。');
            case 404: return 'API地址错误 (404)，找不到请求的接口，请检查Base URL。' + suffix;
            case 429: return '请求太频繁啦 (429)，触发了速率限制，请稍等一会再试。';
            case 500: return '服务器内部错误 (500)，服务商那边出问题了。';
            case 502: return '网关错误 (502)，服务商网络异常。';
            case 503: return '服务暂时不可用 (503)，服务器可能正在维护或过载。';
            case 504: return '网关超时 (504)，服务器响应太慢了，请检查网络。';
            default: return `服务器返回了一个错误 (状态码: ${status})，请稍后再试。`;
        }
    }

    if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        return '无法连接到服务器，请检查您的网络连接或API地址是否正确。';
    }

    return `发生了一个未知错误：${error.message}`;
}

// 显示错误弹窗
function showErrorModal(friendlyMessage, fullError) {
    const oldModal = document.getElementById('error-modal-overlay');
    if (oldModal) oldModal.remove();

    let logContent = `Error: ${fullError.name}: ${fullError.message}\n`;
    if (fullError.stack) logContent += `\nStack:\n${fullError.stack}\n`;
    if (fullError.response) {
        logContent += `\nResponse Status: ${fullError.response.status}\n`;
    }

    const modalHtml = `
    <div id="error-modal-overlay" class="modal-overlay visible" style="z-index: 9999; align-items: center; justify-content: center; display: flex; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.4); backdrop-filter: blur(4px);">
        <div class="modal-window" style="max-width: 85%; width: 320px; padding: 0; overflow: hidden; display: flex; flex-direction: column; border-radius: 20px; background: #fff; box-shadow: 0 10px 40px rgba(0,0,0,0.2); position: relative;">
            <div style="padding: 30px 20px 20px; text-align: center;">
                <div style="width: 60px; height: 60px; background: #ffebee; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 15px;">
                    <svg style="width: 32px; height: 32px; color: #d32f2f;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </div>
                <h3 style="margin: 0 0 10px; color: #333; font-size: calc(18px * var(--app-font-scale, 1)); font-weight: 700;">出错了</h3>
                <p style="margin: 0; color: #666; font-size: calc(15px * var(--app-font-scale, 1)); line-height: 1.5;">${friendlyMessage}</p>
            </div>
            <div style="padding: 0 20px 25px; display: flex; flex-direction: column; gap: 10px;">
                <button id="copy-error-btn" style="width: 100%; border-radius: 12px; font-weight: 600; font-size: calc(15px * var(--app-font-scale, 1)); padding: 12px; background: #f5f5f5; color: #555; border: none; display: flex; justify-content: center; align-items: center; cursor: pointer; transition: all 0.2s;">
                    <svg style="width: 16px; height: 16px; margin-right: 6px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    一键复制完整日志
                </button>
                <button id="close-error-modal-btn" style="width: 100%; border-radius: 12px; font-weight: 600; font-size: calc(16px * var(--app-font-scale, 1)); padding: 12px; background: #007aff; color: #fff; border: none; cursor: pointer;">
                    我知道了
                </button>
            </div>
        </div>
    </div>
    `;

    // 使用 DOMParser 或临时元素来确保我们能直接操作生成的 DOM
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = modalHtml;
    const modalOverlay = tempDiv.firstElementChild;
    document.body.appendChild(modalOverlay);

    // 绑定关闭按钮
    const closeBtn = document.getElementById('close-error-modal-btn');
    if (closeBtn) {
        closeBtn.addEventListener('click', function() {
            modalOverlay.remove();
        });
    }

    document.getElementById('copy-error-btn').addEventListener('click', function() {
        navigator.clipboard.writeText(logContent).then(() => {
            this.innerHTML = `<svg style="width: 16px; height: 16px; margin-right: 6px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"></path></svg>已复制`;
            this.style.background = '#e8f5e9';
            this.style.color = '#2e7d32';
            setTimeout(() => {
                this.innerHTML = `<svg style="width: 16px; height: 16px; margin-right: 6px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>一键复制完整日志`;
                this.style.background = '#f5f5f5';
                this.style.color = '#555';
            }, 2000);
        });
    });
}

function showApiError(error) {
    console.error("API Error Detected:", error);
    const friendlyMessage = getFriendlyErrorMessage(error);
    showErrorModal(friendlyMessage, error);
}

// 格式化时间分割线
function formatTimeDivider(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = date.toDateString() === yesterday.toDateString();
    
    const isSameYear = date.getFullYear() === now.getFullYear();
    
    const timeStr = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    
    if (isToday) {
        return timeStr;
    } else if (isYesterday) {
        return `昨天 ${timeStr}`;
    } else if (isSameYear) {
        return `${date.getMonth() + 1}月${date.getDate()}日 ${timeStr}`;
    } else {
        return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${timeStr}`;
    }
}

// 格式化时间戳 YYYY-MM-DD HH:MM:SS
function getFormattedTimestamp(date) {
    const Y = date.getFullYear();
    const M = String(date.getMonth() + 1).padStart(2, '0');
    const D = String(date.getDate()).padStart(2, '0');
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    return `${Y}-${M}-${D} ${h}:${m}:${s}`;
}

// 格式化时间差
function formatTimeGap(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}天${hours % 24}小时`;
    if (hours > 0) return `${hours}小时${minutes % 60}分钟`;
    if (minutes > 0) return `${minutes}分钟`;
    return `${seconds}秒`;
}

/* 该角色的自定义气泡 CSS 是否写了查手机图标（peek）相关的选择器。
   是的话，右上角这个位置归自定义 CSS 管（见 applyPeekBtnVisibility）：
   壳子 #peek-btn 原样留给用户 CSS（不套 mie-peek-hidden 清除规则，开关关掉也不会抹掉用户写的样式），
   内置手机图形加 mie-peek-css-takeover 隐藏 —— 开关开着时也必须被该位置的自定义样式覆盖掉。 */
function chatCustomCssCoversPeek(chat) {
    if (!chat) return false;
    let css = '';
    let enabled = false;
    if (typeof isAClaudeUI === 'function' && isAClaudeUI()) {
        enabled = !!chat.aUseCustomBubbleCss;
        css = chat.aCustomBubbleCss || '';
    } else {
        enabled = !!chat.useCustomBubbleCss;
        css = chat.customBubbleCss || '';
    }
    // peek：#peek-btn / .mie-peek-* 系列；mie-st-：手机样式类（mie-st-emu/ape/kang）；另兼容中文「查手机」写法
    return enabled && /peek|mie-st-|查手机/i.test(css);
}

function calculateVoiceDuration(text) {
    return Math.max(1, Math.min(60, Math.ceil(text.length / 3.5)));
}

/* 双语聊天模式下语音条念什么：「外文原句（中文翻译）」只说外文那句，翻译不念。
   译文只认「挂在句子末尾」的那一段（「」优先，回退 ()（）），括号里必须有汉字，
   免得把语气补充、韩语学习括号之类误当译文砍掉。 */
function stripBilingualTranslationForSpeech(text) {
    const s = String(text || '').trim();
    if (!s) return s;
    const tail = '[\\s。．.!！?？~～…]*$';
    const curve = s.match(new RegExp('^([\\s\\S]*?)「([^「」]+)」' + tail));
    if (curve && curve[1].trim() && /[\u4e00-\u9fa5]/.test(curve[2])) return curve[1].trim();
    const paren = s.match(new RegExp('^([\\s\\S]*?)[（(]([^（）()]+)[)）]' + tail));
    if (paren && paren[1].trim() && /[\u4e00-\u9fa5]/.test(paren[2])) return paren[1].trim();
    return s;
}
if (typeof window !== 'undefined') window.stripBilingualTranslationForSpeech = stripBilingualTranslationForSpeech;

// 状态栏「随机状态」：开关打开后，每次生成状态从用户维护的「状态预设」里随机取一条来用
function getStatusPresetList() {
    const presets = (typeof db !== 'undefined' && Array.isArray(db.statusBarPresets)) ? db.statusBarPresets : [];
    return presets.filter(p => p && (p.promptSuffix || p.regexPattern || p.replacePattern));
}

// 每轮生成状态前调用：随机挑一条预设，保证本轮的提示词和解析用的是同一条（不会和上一轮重复）
function pickRandomStatusPreset(char) {
    const sp = char && char.statusPanel;
    if (!sp || sp.randomEnabled !== true) return null;
    const list = getStatusPresetList();
    if (!list.length) { sp.activePresetId = ''; return null; }

    /* 最近用过的几条先排除：预设少的时候「只排除上一条」容易来回横跳，
       记忆 2~3 条能让连续几轮都不会撞上同一张卡。 */
    let recent = Array.isArray(sp.recentPresetIds) ? sp.recentPresetIds.filter(Boolean).slice() : [];
    if (!recent.length && sp.activePresetId) recent = [sp.activePresetId];
    let pool = list.filter(p => recent.indexOf(p.id) < 0);
    if (!pool.length) pool = list.filter(p => p.id !== recent[0]);
    if (!pool.length) pool = list;

    const preset = pool[Math.floor(Math.random() * pool.length)];
    sp.activePresetId = preset.id;
    sp.presetId = preset.id;
    recent.unshift(preset.id);
    /* 只记上一条：既保证不会连着两轮同一张卡，又不会因为记得太多让顺序变得死板 */
    sp.recentPresetIds = recent.slice(0, 1);
    // 落盘：刷新页面、重进聊天后仍记得上一轮用的是哪条
    if (typeof saveData === 'function') { try { saveData(); } catch (e) { /* ignore */ } }
    // 同步写回角色设置里的「选择预设」，让设置页能看出本轮随机到的是哪条预设
    if (typeof window !== 'undefined' && typeof window.syncStatusPresetSelectUI === 'function') {
        window.syncStatusPresetSelectUI(char);
    }
    return preset;
}

// 当前生效的状态栏配置：随机状态开启时用挑中的预设，否则用角色自己的配置
function getStatusConfig(char) {
    const sp = (char && char.statusPanel) || {};
    const own = {
        promptSuffix: sp.promptSuffix || '',
        regexPattern: sp.regexPattern || '',
        replacePattern: sp.replacePattern || ''
    };
    if (sp.randomEnabled !== true) return own;
    const list = getStatusPresetList();
    if (!list.length) return own;
    /* 以 presetId 为准（设置页下拉、落盘都用它），activePresetId 只作兼容兜底。
       两个字段在这里始终写成同一个值，界面显示的名字才不会和实际用的卡对不上。 */
    let preset = list.find(p => p.id === sp.presetId) || list.find(p => p.id === sp.activePresetId);
    if (!preset) {
        const recent = Array.isArray(sp.recentPresetIds) ? sp.recentPresetIds : [];
        const pool = list.filter(p => recent.indexOf(p.id) < 0);
        preset = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length ? pool.length : list.length))];
    }
    sp.activePresetId = preset.id;
    sp.presetId = preset.id;
    return {
        promptSuffix: preset.promptSuffix || own.promptSuffix,
        regexPattern: preset.regexPattern || own.regexPattern,
        replacePattern: preset.replacePattern || own.replacePattern
    };
}

function renderStatusTemplate(template, match) {
    let html = String(template || '');
    html = html.replace(/\{\{js:\$(\d+)\}\}/g, (fullMatch, groupIndex) => {
        const value = match[Number(groupIndex)];
        if (value === undefined) return fullMatch;
        return JSON.stringify(String(value))
            .replace(/</g, '\\u003c')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
    });
    return html.replace(/\$(\d+)/g, (fullMatch, groupIndex) => {
        const value = match[Number(groupIndex)];
        return value === undefined ? fullMatch : value;
    });
}

/* ── 总结（日记）→ 提示词 ─────────────────────────────
   三层结构，按预算装：
   ① 相关原文：拿这次说的话去检索碎片，命中的「当时原话」优先塞（步骤二新增）
   ② 收藏：标了重点的给全文
   ③ 近期提要：剩下预算给最近 N 篇的标题 + 开头几句（兜底，保证知道发生过什么） */
function buildJournalMemoryBlock(char, opts) {
    const list = (char && Array.isArray(char.memoryJournals)) ? char.memoryJournals : [];
    if (!list.length) return '';
    const o = opts || {};
    const skipLong = !!o.skipLong;       // 关掉「长期记忆（事实 / 自我认知）」
    const skipBridge = !!o.skipBridge;   // 关掉「牵绊记忆（从前 / 挂念 / 约定）」
    const skipRecap = !!o.skipRecap;     // 关掉「剧情总结（相关原文 / 重点 / 提要）」
    if (skipLong && skipBridge && skipRecap) return '';
    let recentN = o.recentN || 8;       // 未收藏的最多带几篇提要
    // 此时此刻的「线上记忆注入深度」：0/空＝全部，N＝只带最近 N 篇
    try {
        const tmSet = (typeof db !== 'undefined' && db.tmoment && db.tmoment.settings) || null;
        const depth = tmSet ? parseInt(tmSet.memInjectDepth, 10) : 0;
        if (Number.isFinite(depth) && depth > 0) recentN = depth;
        else if (depth === 0 && tmSet && tmSet.memInjectDepth !== undefined) recentN = 999;
    } catch (e) { }
    const briefChars = o.briefChars || 80; // 每篇提要最多几个字
    const maxChars = o.maxChars || 2600;   // 整块记忆的字符上限

    // ① 相关原文（检索当前话题）
    let relevant = [];
    let recallQuery = '';
    if (!skipRecap) {
        try {
            const q = String(o.query || '').trim() ||
                ((window.MemoryCore && window.MemoryCore.lastUserText) ? window.MemoryCore.lastUserText(char, 120) : '');
            recallQuery = q;
            if (q && window.MemoryCore && typeof window.MemoryCore.retrieve === 'function') {
                // 条数交给 MemoryCore 的「每次带 N 条」决定，这里只在调用方明确指定时才覆盖
                const ro = { perChars: o.perChars || 220, budget: o.retrieveBudget || 900 };
                if (o.maxHits) ro.maxHits = o.maxHits;
                relevant = window.MemoryCore.retrieve(char, q, ro);
            }
        } catch (e) { /* 检索失败就退回纯提要，不影响聊天 */ }
    }
    const relIds = new Set(relevant.map(r => r.jid));

    // ② 收藏全文 + ③ 近期提要
    const fav = [], brief = [];
    if (!skipRecap) {
        const idSet = new Set(list.filter(Boolean).map(j => j.id));
        list.forEach(j => {
            if (!j) return;
            const title = String(j.title || '无题').trim() || '无题';
            const content = String(j.content || '').trim();
            if (!content && !title) return;
            /* 子总结的父级大总结也在的话，提要里只留大总结，免得同一段讲两遍 */
            if (j.parentId && idSet.has(j.parentId)) return;
            if (j.isFavorited) {
                fav.push('标题：' + title + '\n内容：' + content);
            } else if (!relIds.has(j.id)) {
                const cut = content.length > briefChars ? content.slice(0, briefChars) + '…' : content;
                brief.push('《' + title + '》' + (cut || '（暂无正文）'));
            }
        });
    }

    let out = '';
    // ⓿ 长期事实 + 角色自我认知：最稳的一层，先占位
    let head = '';
    try {
        if (char && window.MemoryCore) {
            if (!skipLong) {
                if (typeof window.MemoryCore.factsForPrompt === 'function') {
                    const facts = window.MemoryCore.factsForPrompt(char, { max: o.factMax || 10, minConf: o.factMinConf || 0.3 });
                    if (facts.length) {
                        head += '【长期记忆（事实，别记错）】\n' +
                            facts.map(f => '- ' + String(f.text || '').trim() + (f.pinned ? '（重点）' : '')).join('\n') + '\n\n';
                    }
                }
                if (typeof window.MemoryCore.selfBlock === 'function') {
                    const sb = window.MemoryCore.selfBlock(char);
                    if (sb) head += sb + '\n\n';
                }
            }
            if (!skipBridge) {
                // 从前：聊天之前/之外一起经历过的事，按故事时间排（先讲底子）
                if (typeof window.MemoryCore.bygonesBlock === 'function') {
                    const bb = window.MemoryCore.bygonesBlock(char, o.bygoneMax || 6);
                    if (bb) head += bb + '\n\n';
                }
                // 挂念：TA 还惦记着的事。注入了就算「提过」，同一天只计一次
                if (typeof window.MemoryCore.followupsForPrompt === 'function') {
                    const fu = window.MemoryCore.followupsForPrompt(char, o.followMax || 4);
                    if (fu.length) {
                        head += window.MemoryCore.followupsBlock(char, o.followMax || 4) + '\n\n';
                        try { window.MemoryCore.noteFollowupMentioned(char, fu.map(x => x.id)); } catch (e2) { }
                    }
                }
                // 约定：还没兑现的约定，提醒角色别忘（只在有未兑现的时候才出现）
                if (typeof window.MemoryCore.promisesBlock === 'function') {
                    const pb = window.MemoryCore.promisesBlock(char, o.promiseMax || 4);
                    if (pb) head += pb + '\n\n';
                }
            }
        }
    } catch (e) { /* 没有事实层也不影响 */ }
    if (!skipRecap) {
        if (relevant.length) {
            out = '【和这次话题相关的记忆（当时的原话摘录）】\n' +
                relevant.map(r => '《' + r.title + '》' + (r.tag || '') + (r.start > 0 ? ('〔第 ' + r.start + '-' + r.end + ' 条〕') : '') + '\n' + r.text).join('\n\n');
        }
        if (fav.length) {
            out += (out ? '\n\n' : '') + '【重点总结（已标重点，给全文）】\n' + fav.join('\n\n---\n\n');
        }
        if (brief.length) {
            let picked = brief.slice(-recentN);
            const headText = head + out;
            const headAll = headText ? headText + '\n\n' : '';
            // 预算不够就从头砍提要（越早的越先丢）
            let body = '（以下是要点提要，只作背景，细节以正篇和聊天记录为准）\n' + picked.join('\n');
            while (headAll && (headAll.length + body.length) > maxChars && picked.length > 1) {
                picked = picked.slice(1);
                body = '（以下是要点提要，只作背景，细节以正篇和聊天记录为准）\n' + picked.join('\n');
            }
            if (!headAll || headAll.length + body.length <= maxChars) out = (out ? out + '\n\n' : '') + body;
        }
    }
    const result = (head + out).trim();
    try {
        const lr = char && char.memoryMeta && char.memoryMeta.lastRecall;
        if (lr && lr.query === recallQuery) {
            lr.block = { chars: result.length, relevant: relevant.length, fav: fav.length, brief: brief.length, hasHead: !!head, at: Date.now() };
        }
    } catch (e) { }
    if (result.length > maxChars * 1.6) return result.slice(0, Math.floor(maxChars * 1.6)) + '…';
    return result;
}
/* 按预设里的系统板块开关（memoryLong / bridge / memoryRecap）拼记忆块。
   传进来的 sbOn 是 SysBlocks.scopeOn(...) 的小函数；没装 SysBlocks 时调用方传 true 兜底也可。 */
function buildPresetMemoryBlock(char, sbOn, opts) {
    const sysOn = (typeof sbOn === 'function') ? sbOn : function () { return true; };
    const o = Object.assign({}, opts || {});
    o.skipLong = !sysOn('memoryLong');
    o.skipBridge = !sysOn('bridge');
    o.skipRecap = !sysOn('memoryRecap');
    if (o.skipLong && o.skipBridge && o.skipRecap) return '';
    return buildJournalMemoryBlock(char, o);
}
/* ── 跨场景共享记忆 → 提示词 ─────────────────────────────
   一个角色的记忆里除了线上私聊总结，还会挂着群聊总结副本（sharedGroupId）
   和此时此刻总结（tmScene）。群聊 / 此时此刻读TA的共享记忆时排除当前场景，
   只取星标 + 相关检索 + 最近提要，条数和字数都有硬上限。 */
function buildSharedMemoryBlock(char, opts) {
    const o = opts || {};
    const list = (char && Array.isArray(char.memoryJournals)) ? char.memoryJournals : [];
    if (!list.length) return '';
    const excludeTm = o.excludeTmScene ? String(o.excludeTmScene) : '';
    const excludeGroup = o.excludeGroupId ? String(o.excludeGroupId) : '';
    let pool = list.filter(j => {
        if (!j || j.excluded || j.isContextDisabled) return false;
        if (!String(j.title || '').trim() && !String(j.content || '').trim()) return false;
        if (excludeTm && j.tmScene === excludeTm) return false;
        if (excludeGroup && j.sharedGroupId === excludeGroup) return false;
        return true;
    });
    if (!pool.length) return '';
    const ids = new Set(pool.map(j => j.id));
    pool = pool.filter(j => !(j.parentId && ids.has(j.parentId)));
    if (!pool.length) return '';

    const maxEntries = Math.max(1, parseInt(o.maxEntries, 10) || 3);
    const maxChars = Math.max(240, parseInt(o.maxChars, 10) || 1200);
    const sourceOf = j => {
        if (j.sharedGroupId || j.sharedGroup) return '群聊《' + (j.sharedGroupName || '群聊') + '》';
        if (j.tmScene) return '此时此刻';
        return '线上私聊';
    };
    const picked = [], seen = new Set();
    let used = 0;

    const add = (j, mode, hitText) => {
        if (!j || seen.has(j.id) || picked.length >= maxEntries) return false;
        const title = String(j.title || '无题').trim() || '无题';
        const src = sourceOf(j);
        const star = !!j.isFavorited;
        const head = '【' + src + ' · ' + title + (star ? ' · 重点' : '') + '】';
        let raw = '';
        if (mode === 'full') {
            raw = String(j.content || '').trim();
        } else if (mode === 'hit') {
            let ht = String(hitText || '').trim();
            if (ht.indexOf(title + '\n') === 0) ht = ht.slice(title.length + 1).trim();
            raw = ht;
        } else {
            const c = String(j.content || '').trim();
            raw = c.length > 90 ? c.slice(0, 90) + '…' : c;
        }
        const sep = raw ? '\n' : '';
        const gap = picked.length ? 2 : 0;
        const room = maxChars - used - gap - head.length - sep.length;
        if (room < 24) return false;
        let body = raw;
        if (body.length > room) body = body.slice(0, Math.max(1, room - 1)) + '…';
        const item = head + (body ? sep + body : '');
        picked.push(item);
        seen.add(j.id);
        used += item.length + gap;
        return true;
    };

    // ① 星标优先：全文给，但照样受总字数限制
    const starred = pool.filter(j => j.isFavorited)
        .sort((a, b) => (b.createdAt || b.ts || 0) - (a.createdAt || a.ts || 0));
    for (const j of starred) { if (!add(j, 'full')) break; }

    // ② 相关检索：拿当前话题召回；星标已经加过的不再重复
    const q = String(o.query || '').trim();
    const mc = (typeof window !== 'undefined') ? window.MemoryCore : null;
    if (q && picked.length < maxEntries && mc && typeof mc.retrieve === 'function') {
        try {
            const rest = pool.filter(j => !seen.has(j.id));
            if (rest.length) {
                const book = {
                    id: 'shared_' + String((char && char.id) || ''),
                    name: (char && char.name) || '',
                    memoryJournals: rest,
                    memoryMeta: {}
                };
                const hits = mc.retrieve(book, q, {
                    maxHits: maxEntries,
                    perChars: 220,
                    budget: Math.max(240, Math.min(640, maxChars - used)),
                    trace: false
                }) || [];
                for (const h of hits) {
                    const j = rest.find(x => x && x.id === h.jid) || (h.journal && rest.find(x => x && x.id === h.journal.id));
                    if (j) add(j, 'hit', h.text);
                    if (picked.length >= maxEntries) break;
                }
            }
        } catch (e) { /* 检索失败就退回最近提要 */ }
    }

    // ③ 最近提要：还没装满时补最近的，只带开头一小段
    if (picked.length < maxEntries) {
        const recent = pool.filter(j => !seen.has(j.id))
            .sort((a, b) => (b.createdAt || b.ts || 0) - (a.createdAt || a.ts || 0));
        for (const j of recent) {
            if (picked.length >= maxEntries) break;
            add(j, 'brief');
        }
    }
    return picked.join('\n\n');
}
if (typeof window !== 'undefined') {
    window.buildJournalMemoryBlock = buildJournalMemoryBlock;
    window.buildPresetMemoryBlock = buildPresetMemoryBlock;
    window.buildSharedMemoryBlock = buildSharedMemoryBlock;
}

/* ── 状态栏卡片 → 顶栏「简短状态」 ─────────────────────────────
   状态栏卡片格式是用户自定义的（JSON / 一行竖线分隔 / 带样式的 HTML 都有人写），
   这里只负责从最新一张卡里尽量抽一个能看的短标签：心情 > 状态/此刻/动作 > 地点+心情。
   抽不出来就返回空，保持原文字不动，绝不把 JSON 原文糊到顶栏上。 */
function statusPanelPlainText(html) {
    let s = String(html || '');
    if (!s) return '';
    s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ');
    s = s.replace(/<(br|hr)\s*\/?>/gi, '\n');
    s = s.replace(/<\/(div|p|li|tr|td|th|h[1-6]|section|article|ul|ol)>/gi, '\n');
    s = s.replace(/<[^>]+>/g, '');
    try {
        const ta = document.createElement('textarea');
        ta.innerHTML = s;
        s = ta.value;
    } catch (e) { /* 非浏览器环境跳过解码 */ }
    return s.replace(/\u00a0/g, ' ');
}

const STATUS_SHORT_LABELS = [
    ['心情', '情绪', '心里', '心思', '想法', '念头', '感受', '感觉', '心境', '内心', '神态', '表情'],
    ['状态', '此刻', '现在', '当前', '动作', '正在', '姿态', '行为', '举止'],
    ['地点', '位置', '场景', '所在', '去处', '环境']
];
const STATUS_SHORT_SKIP = ['好感', '关系', '进度', '时间', '日期', '轮次', '回合', '姓名', '名字', '身高', '体重', '天气'];
/* 没有「心情：」这种标签时，靠这些词认出"这段是在说他心里怎么想" */
const STATUS_EMO_WORDS = ['心疼', '心动', '心慌', '心软', '心虚', '心酸', '心累', '安心', '开心', '难过', '生气', '害羞',
    '紧张', '害怕', '担心', '委屈', '得意', '失落', '期待', '犹豫', '愧疚', '烦躁', '吃醋', '不甘', '满足', '平静',
    '温柔', '冷淡', '无奈', '疲惫', '困', '累', '饿', '想', '念', '在意', '纠结', '兴奋', '愉快', '低落', '寂寞',
    '孤独', '感动', '释然', '不安', '焦躁', '雀跃', '怅然', '沉默', '发呆', '走神'];

function _statusSegClean(t) {
    return String(t || '')
        .replace(/^[\s\[【(（<「『"'*#·•\-—]+/, '')
        .replace(/[\s\]】)）」』"'*>]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();
}
function _statusClamp(t, max) {
    const s = String(t || '').trim();
    const lim = max || 14;
    return s.length <= lim ? s : s.slice(0, lim) + '…';
}

/* 顶栏那行字不点名：把「他/她」和角色名、用户昵称都换成「某人」，
   因为顶栏是挂在角色头像旁的第三人称小字，写「心疼他」会让人分不清心疼谁。 */
function _statusDeperson(t, char) {
    let s = String(t || '');
    if (!s) return s;
    const names = [];
    if (char) {
        [char.realName, char.name, char.remarkName, char.myName, char.myRemarkName].forEach(n => {
            const v = String(n || '').trim();
            if (v.length >= 2) names.push(v);
        });
    }
    // 长名字先换，避免「小明」把「小明的名字」切成两半
    names.sort((a, b) => b.length - a.length).forEach(n => {
        s = s.split(n).join('某人');
    });
    // 先护住「其他/他们」这类词，别被误换成「某人」
    s = s.replace(/其他/g, '\u0001').replace(/他们|她们|它们/g, '\u0002');
    s = s.replace(/[他她祂它]/g, '某人');
    s = s.replace(/\u0001/g, '其他').replace(/\u0002/g, '他们');
    s = s.replace(/某人+/g, '某人');
    s = s.replace(/^某人/, '');          // 「某人心疼某人」→「心疼某人」
    s = s.replace(/\s+/g, '');
    return s;
}
/* 把一段状态文本压成"一句话短句"：
   只要第一句、不要逗号顿号句号引号任何标点、去空格、超长直接截断。
   例：「他心疼她，却装作没事。」→「他心疼她」 */
function _statusSentence(t, max) {
    let s = String(t || '').trim();
    if (!s) return '';
    s = s.split(/[。！？!?；;\n\r]+/)[0] || s;
    const parts = s.split(/[，,、]+/).map(x => x.trim()).filter(Boolean);
    if (parts.length > 1 && parts[0].length >= 3) s = parts[0];
    s = s.replace(/[，,、.．·:：；;！!？?…~～\-—_\|\/\\()（）\[\]【】{}｛｝<>《》「」『』"'“”‘’*#@&%+^=`]/g, '');
    s = s.replace(/\s+/g, '');
    const lim = max || 12;
    if (s.length > lim) s = s.slice(0, lim);
    return s;
}

// 从角色最新的状态栏卡片里抽一句简短状态（抽不到返回 ''）
function statusPanelShortLabel(char) {
    const sp = (char && char.statusPanel) || {};
    const html = (sp.history && sp.history[0] && sp.history[0].html) || sp.currentStatusHtml || '';
    const raw = statusPanelPlainText(html);
    if (!raw.trim()) return '';

    const name = String((char && (char.realName || char.name)) || '').trim();
    let segs = raw.split(/[\n|｜]+/).map(_statusSegClean).filter(Boolean);

    // JSON 卡片：{"地点":"卧室","心情":"平静"}
    const jsonSrc = raw.trim();
    if (/^[[{]/.test(jsonSrc)) {
        try {
            const walk = (v, out) => {
                if (!v || typeof v !== 'object') return;
                Object.keys(v).forEach(k => {
                    const val = v[k];
                    if (val && typeof val === 'object') walk(val, out);
                    else if (val !== null && val !== undefined && String(val).trim()) out.push(k + '：' + val);
                });
            };
            const flat = [];
            walk(JSON.parse(jsonSrc), flat);
            if (flat.length) segs = flat.map(_statusSegClean).filter(Boolean);
        } catch (e) { /* 不是合法 JSON 就当普通文本处理 */ }
    }

    const pairs = segs.map(s => {
        const m = s.match(/^([^：:]{1,10})[：:]\s*([\s\S]+)$/);
        // 「23:10」这种不是“标签：值”，别把时间拆成心情
        const timeLike = m && /^[\d\s年月日/.+-]+$/.test(m[1]);
        return (m && !timeLike) ? { label: _statusSegClean(m[1]), value: _statusSegClean(m[2]) } : { label: '', value: s };
    }).filter(p => p.value && p.value !== name);
    const isTimeOrNumber = v => /^[\d\s:：/.+-]+$/.test(v) || /^\d{1,2}\s*[:：]\s*\d{2}$/.test(v);

    const pick = words => {
        for (const label of words) {
            const hit = pairs.find(p => p.label && p.label.indexOf(label) >= 0);
            if (hit) return hit.value;
        }
        return '';
    };

    const mood = pick(STATUS_SHORT_LABELS[0]);
    const doing = pick(STATUS_SHORT_LABELS[1]);
    const place = pick(STATUS_SHORT_LABELS[2]);

    /* 一句话、不带标点、不点名：心情 > 动作 > 地点，取到第一个能看的就停，不拼接 */
    const finish = v => {
        const t = _statusSentence(v);
        return t ? _statusDeperson(t, char) : '';
    };
    const cand = [mood, doing, place];
    for (let i = 0; i < cand.length; i++) {
        const out = finish(cand[i]);
        if (out) return out;
    }

    /* 没有标签：先看哪一段在写"心里怎么想"（心疼、在意、走神…），这类最像角色此刻的状态 */
    const emo = pairs.find(p => p.value.length <= 20 && STATUS_EMO_WORDS.some(w => p.value.indexOf(w) >= 0));
    if (emo) { const out = finish(emo.value); if (out) return out; }

    // 再兜底：第一段不是数字/进度的短文本
    const fallback = pairs.find(p =>
        !p.label && p.value.length <= 20 && !isTimeOrNumber(p.value) && !STATUS_SHORT_SKIP.some(w => p.value.indexOf(w) >= 0)
    );
    if (fallback) { const out = finish(fallback.value); if (out) return out; }
    const labeled = pairs.find(p =>
        !isTimeOrNumber(p.value) && !STATUS_SHORT_SKIP.some(w => (p.label || '').indexOf(w) >= 0) && p.value.length <= 20
    );
    return labeled ? finish(labeled.value) : '';
}

// 已废弃：状态栏卡片是完整的 HTML 模板，静态文本里通常是模板自己的标题（如「微博正文」「iCloud」），
// 不能拿来反推顶栏状态；顶栏只认聊天记录里的 [角色更新状态为：…] 标记。保留空实现兼容旧调用。
function syncChatStatusShortText() {
    return '';
}
if (typeof window !== 'undefined') {
    window.statusPanelShortLabel = statusPanelShortLabel;
    window.syncChatStatusShortText = syncChatStatusShortText;
}
/* ===== 顶栏状态标记解析（顶栏状态字 / 状态栏共用的唯一解析口） =====
   角色更新状态写在聊天记录里：[角色名更新状态为：新状态]
   模型偶尔会写成 [角色名 更新状态为: 新状态]、【角色名更新状态为：新状态】、或者漏写名字。
   以前各处用死正则 `\[真名更新状态为：(.*?)\]` 硬匹配：格式差一个空格/冒号/括号，
   或真名为空、带正则符号，就整条匹配不到 —— 顶栏状态会永远停在旧值。
   这里统一放宽：名字（真名/名字/备注名）含正则符号也安全；名字对不上时私聊再兜底认「任意名字」。 */
function parseChatStatusUpdate(text, chat) {
    if (!text || typeof text !== 'string') return '';
    if (text.indexOf('更新状态为') < 0) return '';
    const raw = String(text).replace(/\r/g, '');
    const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const isGroupLike = !!(chat && Array.isArray(chat.members));
    const names = [];
    if (chat) {
        [chat.realName, chat.name, chat.remarkName].forEach(n => {
            const s = clean(n);
            if (s && names.indexOf(s) < 0) names.push(s);
        });
    }
    const TAIL = '\\s*更新状态为\\s*[：:]\\s*([^\\[\\]【】]{0,60}?)[\\]】]';
    // 1) 按这个角色的名字匹配（[] 和 【】 都认，名字两边、冒号两边的空格都认）
    for (let i = 0; i < names.length; i++) {
        const nm = names[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        let m = null;
        try { m = raw.match(new RegExp('[\\[【]\\s*' + nm + TAIL)); } catch (e) { m = null; }
        if (m && clean(m[1])) return clean(m[1]);
    }
    // 2) 名字对不上（模型叫了昵称 / 角色没填真名 / 真名写法不同）：私聊兜底认「任意名字」
    if (!isGroupLike) {
        const m = raw.match(/[\[【]\s*[^\[\]【】\r\n:：]{0,30}?更新状态为\s*[：:]\s*([^\[\]【】]{0,60}?)[\]】]/);
        if (m && clean(m[1])) return clean(m[1]);
    }
    return '';
}

/* 从聊天记录里倒着找最近一条（未撤回的）状态标记，找不到返回 '' */
function findLastChatStatusUpdate(chat) {
    if (!chat || !Array.isArray(chat.history)) return '';
    for (let i = chat.history.length - 1; i >= 0; i--) {
        const msg = chat.history[i];
        if (!msg || msg.isWithdrawn) continue;
        if (typeof msg.content !== 'string') continue;
        if (msg.content.indexOf('更新状态为') < 0) continue;
        const st = parseChatStatusUpdate(msg.content, chat);
        if (st) return st;
    }
    return '';
}
if (typeof window !== 'undefined') {
    window.parseChatStatusUpdate = parseChatStatusUpdate;
    window.findLastChatStatusUpdate = findLastChatStatusUpdate;
}

// 预设里的正则可能写成 "/xxx/gs"，也可能直接写 xxx
function toStatusRegex(pattern, defFlags) {
    const raw = String(pattern || '').trim();
    if (!raw) return null;
    let body = raw, flags = defFlags || 'gs';
    const m = raw.match(/^\/([\s\S]*)\/([a-z]*)$/);
    if (m) { body = m[1]; flags = m[2] || flags; }
    if (!flags.includes('s')) flags += 's';
    return new RegExp(body, flags);
}

// 把整段状态栏块从回复里摘出来单独成条。
// JSON 值里带中括号（如 {"rows":[...]}）时，getMixedContent 会把块当成气泡边界切碎，
// 既解析不到状态，还会把片段当成聊天气泡上屏。
function holdStatusBlocks(char, text) {
    const out = { text: String(text || ''), blocks: [] };
    if (!out.text || !char || !char.statusPanel || char.statusPanel.enabled !== true) return out;
    const cfg = (typeof getStatusConfig === 'function') ? getStatusConfig(char) : char.statusPanel;
    if (!cfg || !cfg.regexPattern) return out;
    let re;
    try {
        re = toStatusRegex(cfg.regexPattern, 'gs');
        if (re && !re.flags.includes('g')) re = new RegExp(re.source, re.flags + 'g');
    } catch (e) { return out; }
    if (!re) return out;
    let m;
    while ((m = re.exec(out.text))) {
        out.blocks.push(m[0]);
        if (m.index === re.lastIndex) re.lastIndex++;
    }
    if (!out.blocks.length) return out;
    out.text = out.text.replace(re, ' ').trim();
    return out;
}

// 模板处理函数：替换头像、名字等变量
function processTemplate(html, char) {
    if (!html || !char) return html;
    let processed = html;
    
    // 获取当前上下文中的头像和名字
    // 注意：currentChatType 和 db 是全局变量，确保在此处可用
    const isPrivate = (typeof currentChatType !== 'undefined' && currentChatType === 'private');
    
    let userAvatar, charAvatar, userName, userRemark, charName, charRemark;

    if (isPrivate) {
        userAvatar = char.myAvatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        charAvatar = char.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        userName = char.myName || 'User';
        userRemark = (char.myRemarkName && char.myRemarkName.trim()) || userName;
        charName = char.realName || 'Character';
        charRemark = char.remarkName || charName;
    } else {
        // 群聊逻辑
        userAvatar = (char.me && char.me.avatar) ? char.me.avatar : 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
        charAvatar = char.avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg'; // 群头像
        userName = (char.me && char.me.nickname) ? char.me.nickname : 'User';
        userRemark = userName;
        charName = char.name || 'Group';
        charRemark = charName;
    }

    // 简单变量替换
    const uniqueId = `status-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    processed = processed.replace(/\{\{UNIQUE_ID\}\}/g, uniqueId);
    processed = processed.replace(/{{user_avatar}}/g, userAvatar);
    processed = processed.replace(/{{char_avatar}}/g, charAvatar);
    processed = processed.replace(/{{user_name}}/g, userName);
    processed = processed.replace(/{{char_name}}/g, charName);
    processed = processed.replace(/{{char_remark}}/g, charRemark);
    processed = processed.replace(/{{user_remark}}/g, userRemark);

    // 标签替换 (支持可选的 style 和 class 属性)
    // <user-avatar class="..." style="..."> -> <img src="..." class="uwu-user-avatar ..." style="...">
    processed = processed.replace(/<user-avatar([^>]*)>\s*(?:<\/user-avatar>)?/gi, (match, attrs) => {
        return `<img src="${userAvatar}" class="uwu-user-avatar" ${attrs}>`;
    });

    processed = processed.replace(/<char-avatar([^>]*)>\s*(?:<\/char-avatar>)?/gi, (match, attrs) => {
        return `<img src="${charAvatar}" class="uwu-char-avatar" ${attrs}>`;
    });

    return processed;
}

// 解析混合内容 (文本+HTML)
/* 方括号消息拆分：找到与 start 处 '[' 配对的 ']'。
   支持引用消息里再把被引用原文写成 [某某的消息：...] 的情况，避免在内部 ']' 处被截断。
   配不上时退回原来的“下一个 ']'”，不影响旧的异常输出兼容。 */
function findMixedContentBracketEnd(text, start) {
    let depth = 0;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (ch === '[') depth++;
        else if (ch === ']') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return text.indexOf(']', start);
}

function getMixedContent(responseData) {
    const results = [];
    let i = 0;

    while (i < responseData.length) {
        const nextTagStart = responseData.indexOf('<', i);
        const nextBracketStart = responseData.indexOf('[', i);

        let firstSpecialIndex = -1;
        if (nextTagStart !== -1 && nextBracketStart !== -1) {
            firstSpecialIndex = Math.min(nextTagStart, nextBracketStart);
        } else {
            firstSpecialIndex = Math.max(nextTagStart, nextBracketStart);
        }

        if (firstSpecialIndex === -1) {
            const text = responseData.substring(i).trim();
            if (text) results.push({ type: 'text', content: `[unknown的消息：${text}]` });
            break;
        }

        if (firstSpecialIndex > i) {
            const text = responseData.substring(i, firstSpecialIndex).trim();
            if (text) results.push({ type: 'text', content: `[unknown的消息：${text}]` });
        }

        i = firstSpecialIndex;

        if (responseData[i] === '<') {
            const tagMatch = responseData.substring(i).match(/^<([a-zA-Z0-9\u4e00-\u9fa5_.-]+)/);
            if (tagMatch) {
                const tagName = tagMatch[1];
                let openCount = 0;
                let searchIndex = i;
                let blockEnd = -1;

                while (searchIndex < responseData.length) {
                    const openTagPos = responseData.indexOf('<' + tagName, searchIndex);
                    const closeTagPos = responseData.indexOf('</' + tagName, searchIndex);

                    if (openTagPos !== -1 && (closeTagPos === -1 || openTagPos < closeTagPos)) {
                        openCount++;
                        searchIndex = openTagPos + 1;
                    } else if (closeTagPos !== -1) {
                        openCount--;
                        searchIndex = closeTagPos + 1;
                        if (openCount === 0) {
                            blockEnd = closeTagPos + `</${tagName}>`.length;
                            break;
                        }
                    } else {
                        break; 
                    }
                }

                if (blockEnd !== -1) {
                    const htmlBlock = responseData.substring(i, blockEnd);
                    let char = null;
                    const charMatch = htmlBlock.match(/<[a-z][a-z0-9]*\s+char="([^"]*)"/i);
                    if (charMatch) {
                        char = charMatch[1];
                    } else if (tagName.endsWith('转发的聊天记录')) {
                        char = tagName.replace('转发的聊天记录', '');
                    }
                    results.push({ type: 'html', char: char, content: htmlBlock });
                    i = blockEnd;
                    continue;
                }
            }
        }
        
        if (responseData[i] === '[') {
            const endBracket = findMixedContentBracketEnd(responseData, i);
            if (endBracket !== -1) {
                const text = responseData.substring(i, endBracket + 1);
                results.push({ type: 'text', content: text });
                i = endBracket + 1;
                continue;
            }
        }

        const nextSpecial1 = responseData.indexOf('<', i + 1);
        const nextSpecial2 = responseData.indexOf('[', i + 1);
        let endOfText = -1;
        if (nextSpecial1 !== -1 && nextSpecial2 !== -1) {
            endOfText = Math.min(nextSpecial1, nextSpecial2);
        } else {
            endOfText = Math.max(nextSpecial1, nextSpecial2);
        }
        if (endOfText === -1) {
            endOfText = responseData.length;
        }
        const text = responseData.substring(i, endOfText).trim();
        if (text) results.push({ type: 'text', content: `[unknown的消息：${text}]` });
        i = endOfText;
    }
    return results;
}

// === 角色方括号内心旁白：[[THOUGHT:...]] ===
// 解析角色回复，返回 { thoughts: [...], reply: '...' }：
// 1) 完整的 [[THOUGHT:...]] 按顺序收进 thoughts，正文保留标记前后的内容；
// 2) 未闭合的标记（模型漏闭合/流式截断）直接把剩余内容丢弃，绝不能泄进正文气泡。
function splitThoughtMarkers(raw) {
    const s = String(raw == null ? '' : raw);
    const thoughts = [];
    let reply = '';
    let i = 0;
    const re = /\[\[\s*THOUGHT\s*[:：]\s*/ig;
    while (i < s.length) {
        re.lastIndex = i;
        const m = re.exec(s);
        if (!m) { reply += s.slice(i); break; }
        const start = m.index;
        reply += s.slice(i, start);
        const end = s.indexOf(']]', m.index + m[0].length);
        if (end === -1) break;
        const inner = s.slice(m.index + m[0].length, end).trim();
        if (inner) thoughts.push(inner);
        i = end + 2;
    }
    return { thoughts, reply: reply.trim() };
}

// 只取正文、去掉所有方括号旁白（含未闭合块），用于历史清洗/兜底渲染
function stripThoughtMarkers(raw) {
    if (raw == null) return '';
    return splitThoughtMarkers(raw).reply;
}

if (typeof window !== 'undefined') {
    window.MieThought = { split: splitThoughtMarkers, strip: stripThoughtMarkers };
}

// 过滤聊天记录用于 AI 上下文 (包含状态栏剔除和双语格式化)
function filterHistoryForAI(chat, historySlice, ignoreContextDisabled = false) {
    // 1. 基础过滤：深度克隆并过滤掉被屏蔽上下文的消息
    let filteredHistory = JSON.parse(JSON.stringify(historySlice || chat.history));
    if (!ignoreContextDisabled) {
        filteredHistory = filteredHistory.filter(m => !m.isContextDisabled);
    }
    // 时间感知间隔条只用于界面展示，不进入 AI 上下文（旧版插入的没有 isTimesenseGap 标记，按文本兜底识别）
    filteredHistory = filteredHistory.filter(m => {
        if (!m) return false;
        if (m.isTimesenseGap) return false;
        if (m.role === 'system' && typeof m.content === 'string'
            && /^\[system-display:距离上次聊天已经过去/.test(m.content.trim())) return false;
        return true;
    });
    // 养崽小螃蟹在聊天里的插话：只做展示，不进入角色 AI 上下文
    filteredHistory = filteredHistory.filter(m => !m.isNurseryPet);

    // 【隔离】用户思考（附言）正文/已读状态绝不进入给 AI 的普通上下文、摘要或日志；
    // 只保留本轮请求拼存在标记所需的安全元数据（编号、字数）
    filteredHistory.forEach(msg => {
        if (!msg || typeof msg !== 'object') return;
        delete msg.userThought;
        delete msg.userThoughtSeenAt;
        delete msg.userThoughtCreatedAt;
    });

    // 【三重保险】强制清洗所有消息内容中的 <thinking> / <think> / [[THOUGHT:...]] 标签块
    // 防止思维链内容意外混入普通消息中
    const stripAllThought = (text) => {
        if (!text) return text;
        let out = String(text).replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').replace(/^<thinking>[\s\S]*/i, '');
        out = out.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^<think>[\s\S]*/i, '');
        if (typeof stripThoughtMarkers === 'function') out = stripThoughtMarkers(out);
        return out;
    };
    filteredHistory.forEach(msg => {
        if (msg.content && typeof msg.content === 'string') {
            msg.content = stripAllThought(msg.content).trim();
        }
        if (msg.parts && Array.isArray(msg.parts)) {
            msg.parts.forEach(p => {
                if (p.type === 'text' && p.text) {
                    p.text = stripAllThought(p.text).trim();
                }
            });
        }
    });

    // 抽卡消息：把 HTML 卡片换成文字描述给 AI（对应原版 describe.js）
    if (window.CardDraw && typeof window.CardDraw.describeDrawsForAI === 'function') {
        filteredHistory.forEach(msg => {
            if (msg.isCardDeck && msg.deck && typeof window.CardDraw.describeDeckForAI === 'function') {
                const deckDesc = window.CardDraw.describeDeckForAI(msg.deck, chat);
                if (deckDesc) {
                    msg.content = deckDesc;
                    if (msg.parts && Array.isArray(msg.parts)) msg.parts = [{ type: 'text', text: deckDesc }];
                }
                return;
            }
            if (!msg.isCardDraw || !Array.isArray(msg.draws) || !msg.draws.length) return;
            const desc = window.CardDraw.describeDrawsForAI(msg.draws, chat);
            if (!desc) return;
            msg.content = desc;
            if (msg.parts && Array.isArray(msg.parts)) {
                msg.parts = [{ type: 'text', text: desc }];
            }
        });
    }

    // 小纸条：把揉成纸团的纸条换成 AI 能读到的原文
    if (window.ChatNote && typeof window.ChatNote.describeNoteForAI === 'function') {
        filteredHistory.forEach(msg => {
            if (!msg.isNote || !msg.note) return;
            const desc = window.ChatNote.describeNoteForAI(msg);
            if (!desc) return;
            msg.content = desc;
            if (msg.parts && Array.isArray(msg.parts)) {
                msg.parts = [{ type: 'text', text: desc }];
            }
        });
    }

    // TA视角照片：把打印出来的那张聊天记录换成文字版给模型看
    if (window.PovSnap && typeof window.PovSnap.describeSnapForAI === 'function') {
        filteredHistory.forEach(msg => {
            if (!msg.isPovSnap || !msg.povSnap) return;
            const desc = window.PovSnap.describeSnapForAI(msg);
            if (!desc) return;
            msg.content = desc;
            if (msg.parts && Array.isArray(msg.parts)) {
                msg.parts = [{ type: 'text', text: desc }];
            }
        });
    }

    // 玩具：把摇出来的结果卡换成文字给模型看
    if (window.ChatToy && typeof window.ChatToy.describeToyForAI === 'function') {
        filteredHistory.forEach(msg => {
            if (!msg.isToy || !msg.toy) return;
            const desc = window.ChatToy.describeToyForAI(msg);
            if (!desc) return;
            msg.content = desc;
            if (msg.parts && Array.isArray(msg.parts)) {
                msg.parts = [{ type: 'text', text: desc }];
            }
        });
    }

    // 小小魔法：魔法卡（谁对谁施了什么魔法）换成文字给模型看
    if (window.ChatMagic && typeof window.ChatMagic.describeCardForAI === 'function') {
        filteredHistory.forEach(msg => {
            if (!msg.isMagicCard || !msg.magicCard) return;
            const desc = window.ChatMagic.describeCardForAI(msg);
            if (!desc) return;
            msg.content = desc;
            if (msg.parts && Array.isArray(msg.parts)) {
                msg.parts = [{ type: 'text', text: desc }];
            }
        });
    }

    // 2. 双语模式格式标准化
    if (chat.bilingualModeEnabled) {
        filteredHistory.forEach(msg => {
            if (msg.role === 'assistant') {
                if (msg.content) {
                    msg.content = msg.content.replace(/[\s\n]*[\(（]([^\)）]+)[\)）]([\s\n]*\])$/, '「$1」$2');
                    msg.content = msg.content.replace(/[\s\n]*[\(（]([^\)）]+)[\)）]$/, '「$1」');
                }
                if (msg.parts && Array.isArray(msg.parts)) {
                    msg.parts.forEach(p => {
                        if (p.type === 'text' && p.text) {
                            p.text = p.text.replace(/[\s\n]*[\(（]([^\)）]+)[\)）]([\s\n]*\])$/, '「$1」$2');
                            p.text = p.text.replace(/[\s\n]*[\(（]([^\)）]+)[\)）]$/, '「$1」');
                        }
                    });
                }
            }
        });
    }

    // 3. 状态栏移除逻辑（随机状态开启时，用本轮挑中的预设）
    const statusCfg = (typeof getStatusConfig === 'function') ? getStatusConfig(chat) : ((chat && chat.statusPanel) || {});
    if (chat.statusPanel && chat.statusPanel.enabled && statusCfg.regexPattern) {
        const currentRegexStr = statusCfg.regexPattern;
        const limit = chat.statusPanel.historyLimit !== undefined ? chat.statusPanel.historyLimit : 3;
        const validityDepth = 50;
        let statusCount = 0;
        const totalSliceLength = filteredHistory.length;

        let currentRegexParsed = currentRegexStr;
        const regexMatch = currentRegexStr.match(/^\/(.*?)\/([a-z]*)$/);
        if (regexMatch) {
            currentRegexParsed = regexMatch[1];
        }

        // 3.1 预处理
        const randomStatusOn = chat.statusPanel.randomEnabled === true;
        filteredHistory = filteredHistory.filter((msg, index) => {
            if (msg.isStatusUpdate) {
                const depth = totalSliceLength - 1 - index;
                if (depth >= validityDepth) return false;
                if (!msg.statusSnapshot) return false;
                // 随机状态可能来自不同预设，不按当前正则剔除旧状态
                if (!randomStatusOn && msg.statusSnapshot.regex !== currentRegexParsed) return false;
                return true;
            }
            return true;
        });

        // 3.2 遍历处理
        for (let i = filteredHistory.length - 1; i >= 0; i--) {
            const msg = filteredHistory[i];
            const currentDepth = filteredHistory.length - 1 - i;
            
            if (msg.isStatusUpdate) {
                if (statusCount < limit) {
                    statusCount++;
                } else {
                    msg.content = '';
                    msg.parts = [];
                }
                continue;
            }

            let pattern = statusCfg.regexPattern;
            let flags = 'gs';
            const matchParts = pattern.match(/^\/(.*?)\/([a-z]*)$/);
            if (matchParts) {
                pattern = matchParts[1];
                flags = matchParts[2] || 'gs';
                if (!flags.includes('g')) flags += 'g';
                if (!flags.includes('s')) flags += 's';
            }
            let regex;
            try {
                regex = new RegExp(pattern, flags);
            } catch (e) {
                console.error("Invalid regex in status panel settings:", e);
                continue;
            }

            if (msg.role === 'assistant') {
                const originalContent = msg.content || '';
                const newContent = originalContent.replace(regex, '').trim();
                const contentHasMatch = (newContent !== originalContent);

                let partsHasMatch = false;
                let newParts = undefined;
                
                if (msg.parts && Array.isArray(msg.parts)) {
                    newParts = msg.parts.map(p => {
                        if (p.type === 'text') {
                            try {
                                const partRegex = new RegExp(pattern, flags);
                                const newText = p.text.replace(partRegex, '').trim();
                                if (newText !== p.text) partsHasMatch = true;
                                return { ...p, text: newText };
                            } catch (e) {
                                return p;
                            }
                        }
                        return p;
                    }).filter(p => {
                        if (p.type === 'text') return p.text !== '';
                        return true;
                    });
                }

                if (contentHasMatch || partsHasMatch) {
                    if (currentDepth < validityDepth && statusCount < limit) {
                        statusCount++;
                    } else {
                        if (contentHasMatch) msg.content = newContent;
                        if (partsHasMatch && newParts) msg.parts = newParts;
                        if (!msg.content && (!msg.parts || msg.parts.length === 0)) {
                            msg.content = '';
                        }
                    }
                }
            }
        }

        // 3.3 最终过滤
        filteredHistory = filteredHistory.filter(msg => {
            const hasContent = msg.content && msg.content.trim() !== '';
            const hasParts = msg.parts && msg.parts.length > 0;
            return hasContent || hasParts;
        });
    }

    return filteredHistory;
}

function resolveAuxiliaryApiConfig(featureKey, fallbackConfig = null) {
    const primaryConfig = fallbackConfig || (db.apiSettings || {});
    // 副 API 服务范围：手动/范围总结（journal）、自动总结（autoJournal）、Friends 页角色档案生成（charProfile）、情侣空间行程生成（coupleTrip），其他功能一律走主 API
    if (featureKey !== 'journal' && featureKey !== 'autoJournal' && featureKey !== 'charProfile' && featureKey !== 'coupleTrip') return primaryConfig;
    const secondary = db.apiSettings && db.apiSettings.secondary;
    const shouldUseSecondary = secondary
        && secondary.enabled
        && secondary.routes
        && secondary.routes[featureKey];

    if (!shouldUseSecondary) return primaryConfig;

    return {
        ...primaryConfig,
        provider: secondary.provider || 'newapi',
        url: secondary.url || '',
        key: secondary.key || '',
        model: secondary.model || ''
    };
}

function resolveWorkshopLlmApiConfig() {
    const primaryConfig = db.apiSettings || {};
    const settings = db.workshopSettings || {};
    const independentEnabled = settings.llmIndependentApi;
    const presetId = settings.llmApiPresetId;

    if (!independentEnabled || !presetId) return primaryConfig;

    const presets = Array.isArray(db.apiPresets) ? db.apiPresets : [];
    const preset = presets.find(item => item.id === presetId || item.name === presetId);
    if (!preset || !preset.data) return primaryConfig;

    const independentConfig = {
        ...primaryConfig,
        url: preset.data.apiUrl || '',
        key: preset.data.apiKey || '',
        model: preset.data.model || '',
        provider: preset.data.provider || 'newapi',
        temperatureEnabled: preset.data.temperatureEnabled,
        temperature: preset.data.temperature
    };

    return independentConfig.url && independentConfig.key && independentConfig.model
        ? independentConfig
        : primaryConfig;
}

/* 统一拼接 API endpoint：兼容 Base URL 尾斜杠、已带 /v1、已带完整路径等写法，
   避免拼出 /v1/v1/chat/completions 这类被网关 403/404 的地址 */
function buildApiEndpoint(url, provider, model, key, stream = false) {
    const base = (url || '').replace(/\/+$/, '');
    if (provider === 'gemini') {
        const action = stream ? 'streamGenerateContent' : 'generateContent';
        const root = base.replace(/\/(v1beta|v1)$/, '');
        return `${root}/v1beta/models/${model}:${action}?key=${getRandomValue(key)}`;
    }
    if (base.endsWith('/chat/completions')) return base;
    if (base.endsWith('/v1')) return `${base}/chat/completions`;
    return `${base}/v1/chat/completions`;
}

function buildChatApiRequest(apiConfig, messages, options = {}) {
    const { provider, model } = apiConfig;
    const key = apiConfig.key || '';
    const url = (apiConfig.url || '').replace(/\/$/, '');
    const temperature = options.temperature;

    if (provider === 'gemini') {
        let systemText = '';
        const contents = [];
        messages.forEach(message => {
            if (message.role === 'system') {
                systemText += `${message.content}\n\n`;
                return;
            }
            contents.push({
                role: message.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: message.content }]
            });
        });

        const requestBody = { contents };
        if (systemText.trim()) {
            requestBody.system_instruction = { parts: [{ text: systemText.trim() }] };
        }
        if (temperature !== undefined || options.topP !== undefined) {
            requestBody.generationConfig = {};
            if (temperature !== undefined) requestBody.generationConfig.temperature = temperature;
            if (options.topP !== undefined) requestBody.generationConfig.topP = options.topP;
        }

        return {
            endpoint: `${url}/v1beta/models/${model}:generateContent?key=${getRandomValue(key)}`,
            headers: { 'Content-Type': 'application/json' },
            requestBody
        };
    }

    const endpoint = url.endsWith('/v1/chat/completions')
        ? url
        : url.endsWith('/v1')
            ? `${url}/chat/completions`
            : `${url}/v1/chat/completions`;
    const requestBody = { model, messages };
    if (temperature !== undefined) requestBody.temperature = temperature;
    if (options.topP !== undefined) requestBody.top_p = options.topP;

    return {
        endpoint,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`
        },
        requestBody
    };
}

// 通用 AI 响应获取函数 (支持流式和非流式自动切换)
async function fetchAiResponse(settings, requestBody, headers, endpoint, forceStream = false) {
    const { provider } = settings;
    const streamEnabled = forceStream || settings.streamEnabled;

    // 1. 针对流式传输调整 Request Body 和 Endpoint
    if (streamEnabled) {
        if (provider === 'gemini') {
            if (endpoint.includes(':generateContent')) {
                endpoint = endpoint.replace(':generateContent', ':streamGenerateContent');
            }
        } else {
            requestBody.stream = true;
        }
    }

    // 2. 发送请求
    const response = await fetch(endpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
        const errorText = await response.text();
        const error = new Error(`API Error: ${response.status} ${errorText}`);
        error.response = response;
        throw error;
    }

    // 3. 处理响应
    // 优先检查响应头是否指示流式，或者我们是否显式请求了流式
    const contentType = response.headers.get('content-type') || '';
    const isStreamResponse = streamEnabled || contentType.includes('text/event-stream');

    if (isStreamResponse) {
        return await readStreamResponse(response, provider);
    } else {
        // 普通 JSON 响应 (带容错处理)
        const text = await response.text();
        let data;
        try {
            data = JSON.parse(text);
        } catch (e) {
            // JSON 解析失败。检查是否是 SSE 格式的文本 (针对未设置 header 的流式响应)
            if (text.includes('data: ')) {
                console.warn("Received SSE response without header, parsing as text...");
                let fallbackContent = "";
                const lines = text.split('\n');
                for (const line of lines) {
                    if (line.startsWith('data: ') && !line.includes('[DONE]')) {
                        try {
                            const json = JSON.parse(line.substring(6));
                            fallbackContent += json.choices[0].delta?.content || "";
                        } catch (e2) {}
                    }
                }
                if (fallbackContent) return fallbackContent;
            }
            throw new Error(`Failed to parse JSON response: ${text.substring(0, 100)}...`);
        }

        if (provider === 'gemini') {
            return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
        } else {
            return data.choices[0].message.content;
        }
    }
}

async function readStreamResponse(response, provider) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullResponse = "";
    let accumulatedChunk = "";

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulatedChunk += decoder.decode(value, { stream: true });

        if (provider !== 'gemini') {
            // OpenAI / Standard SSE logic
            const parts = accumulatedChunk.split("\n\n");
            accumulatedChunk = parts.pop();
            for (const part of parts) {
                if (part.startsWith("data: ")) {
                    const data = part.substring(6);
                    if (data.trim() !== "[DONE]") {
                        try {
                            const json = JSON.parse(data);
                            fullResponse += json.choices[0].delta?.content || "";
                        } catch (e) {}
                    }
                }
            }
        }
    }

    // Handle remaining chunk for OpenAI
    if (provider !== 'gemini' && accumulatedChunk && accumulatedChunk.trim().length > 0) {
         if (accumulatedChunk.startsWith("data: ")) {
             const data = accumulatedChunk.substring(6);
             if (data.trim() !== "[DONE]") {
                 try {
                     const json = JSON.parse(data);
                     fullResponse += json.choices[0].delta?.content || "";
                 } catch (e) {}
             }
         }
    }

    // Gemini logic (accumulate all and parse at the end)
    if (provider === 'gemini') {
        try {
            // 尝试解析为 JSON 数组
            const parsedStream = JSON.parse(accumulatedChunk);
            if (Array.isArray(parsedStream)) {
                fullResponse = parsedStream.map(item => item.candidates?.[0]?.content?.parts?.[0]?.text || "").join('');
            }
        } catch (e) {
            console.error("Gemini stream parsing failed", e);
        }
    }

    return fullResponse;
}

// --- 图片查看器 ---
function openImageViewer(src) {
    const modal = document.getElementById('full-image-modal');
    const img = document.getElementById('full-image-view');
    const closeBtn = document.getElementById('close-full-image-btn');
    
    if (!modal || !img) return;
    
    img.src = src;
    modal.classList.add('visible');
    
    // 简单的关闭逻辑
    const closeModal = () => {
        modal.classList.remove('visible');
        setTimeout(() => { img.src = ''; }, 300); // 动画结束后清空
    };
    
    if (closeBtn) closeBtn.onclick = closeModal;
    modal.onclick = (e) => {
        if (e.target === modal || e.target.closest('.modal-window')) {
            // 点击图片本身不关闭，点击背景关闭
            if (e.target !== img) {
                closeModal();
            }
        }
    };
}

// 暴露给全局
window.openImageViewer = openImageViewer;
window.getRandomValue = getRandomValue;
window.pad = pad;
window.formatTimeGap = formatTimeGap;
window.filterHistoryForAI = filterHistoryForAI;
window.showToast = showToast;

/* 底部小弹窗：页面底部短暂浮出一条提示（默认 1 秒），与顶部 toast 互不影响；外观见 css/base.css #bottom-toast */
let _bottomToastTimer = null;
function showBottomToast(text, ms) {
    let el = document.getElementById('bottom-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'bottom-toast';
        el.className = 'bottom-toast';
        el.style.cssText = 'position:fixed;bottom:calc(34px + env(safe-area-inset-bottom,0px));left:50%;z-index:21000;pointer-events:none;opacity:0;transform:translateX(-50%) translateY(14px) scale(.94);';
        document.body.appendChild(el);
    }
    el.textContent = text;
    void el.offsetWidth; // 刚插入时先排版一次，过渡才有隐藏态作为起点
    el.style.opacity = '1';
    el.style.transform = 'translateX(-50%) translateY(0) scale(1)';
    clearTimeout(_bottomToastTimer);
    _bottomToastTimer = setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(-50%) translateY(14px) scale(.94)';
    }, ms || 1000);
}
window.showBottomToast = showBottomToast;
window.playSound = (typeof playSound !== 'undefined') ? playSound : null; // 防止循环依赖

// ============================================================
// 群成员智能匹配：兼容导入备份里 senderId 与成员 id 对不上的情况
// 匹配链：m.id === id → 'member_'+id → m.originalCharId === id
//        → 消息自带 senderName/characterId 兜底
// ============================================================
function findGroupMember(chat, id, msg) {
    if (!chat || !Array.isArray(chat.members)) return null;
    if (id === 'user_me' || id === 'unknown') return null;
    if (id) {
        let m = chat.members.find(m => m.id === id);
        if (m) return m;
        m = chat.members.find(m => m.id === 'member_' + id);
        if (m) return m;
        m = chat.members.find(m => m.originalCharId && m.originalCharId === id);
        if (m) return m;
        if (msg) {
            const cid = msg.characterId || msg.senderId;
            if (cid && cid !== id) {
                m = chat.members.find(m => m.originalCharId === cid || m.id === cid || m.id === 'member_' + cid);
                if (m) return m;
            }
        }
        /* 已被移出群聊的成员：优先查移出时的归档，历史消息里的头像和名字不能跟着消失 */
        const former = chat.formerMembers && typeof chat.formerMembers === 'object' ? chat.formerMembers[id] : null;
        if (former) return former;
        /* 旧数据兜底：以前踢掉的成员没存过快照时，用原角色资料把头像/名字找回来 */
        if (typeof db !== 'undefined' && db && Array.isArray(db.characters)) {
            const rawId = String(id).replace(/^member_/, '');
            const ch = db.characters.find(c => c && (c.id === rawId || c.id === id));
            if (ch && (ch.avatar || ch.realName || ch.name || ch.remarkName)) {
                const nm = (msg && msg.senderName) || ch.remarkName || ch.realName || ch.name || '';
                return {
                    id: id,
                    originalCharId: ch.id,
                    groupNickname: nm,
                    realName: ch.realName || ch.name || nm,
                    name: nm,
                    avatar: ch.avatar || '',
                    _former: true
                };
            }
        }
    }
    // id 缺失或对不上时，按 senderName 兜底（转换备份常只有 senderName 没有 senderId）
    if (msg && msg.senderName && msg.senderName !== '我' && msg.senderName !== '旁白') {
        const sname = msg.senderName;
        const m = chat.members.find(m => m.groupNickname === sname || m.realName === sname || m.originalName === sname);
        if (m) return m;
        const fm = chat.formerMembers && typeof chat.formerMembers === 'object'
            ? Object.keys(chat.formerMembers).map(k => chat.formerMembers[k]).find(x => x && (x.groupNickname === sname || x.realName === sname || x.name === sname || x.originalName === sname))
            : null;
        if (fm) return fm;
    }
    /* 旧数据兜底：消息自己存过的发送者快照 */
    if (msg) {
        const snap = (msg.senderSnapshot && typeof msg.senderSnapshot === 'object') ? msg.senderSnapshot : null;
        const nm = msg.senderName || (snap && (snap.groupNickname || snap.realName || snap.name)) || '';
        const av = msg.senderAvatar || (snap && snap.avatar) || '';
        if (nm || av) {
            return {
                id: (snap && snap.id) || id || 'former_member',
                originalCharId: (snap && snap.originalCharId) || '',
                groupNickname: nm,
                realName: (snap && snap.realName) || nm,
                name: nm,
                avatar: av,
                _former: true
            };
        }
    }
    return null;
}
window.findGroupMember = findGroupMember;

/* 移出群成员前，把该成员的头像/名字快照进群归档和已有历史消息里，
   保证之后无论手机模式还是微信模式重绘，旧消息的头像和名字都还在 */
function snapshotGroupMemberOnRemoval(group, member) {
    if (!group || !member) return;
    const snap = {
        id: member.id || '',
        originalCharId: member.originalCharId || '',
        groupNickname: member.groupNickname || '',
        realName: member.realName || '',
        name: member.name || '',
        originalName: member.originalName || '',
        avatar: member.avatar || ''
    };
    const nm = snap.groupNickname || snap.realName || snap.name || snap.originalName || '';
    if (!group.formerMembers || typeof group.formerMembers !== 'object' || Array.isArray(group.formerMembers)) group.formerMembers = {};
    if (snap.id) group.formerMembers[snap.id] = snap;
    if (snap.originalCharId && !group.formerMembers[snap.originalCharId]) group.formerMembers[snap.originalCharId] = snap;
    const ids = [snap.id, snap.originalCharId, snap.originalCharId ? 'member_' + snap.originalCharId : ''].filter(Boolean);
    const history = Array.isArray(group.history) ? group.history : [];
    history.forEach(msg => {
        if (!msg || msg.role === 'user' || msg.role === 'system') return;
        const mIds = [msg.senderId, msg.characterId].filter(Boolean).map(String);
        if (!mIds.some(x => ids.indexOf(x) >= 0)) return;
        if (!msg.senderName) msg.senderName = nm;
        if (!msg.senderAvatar) msg.senderAvatar = snap.avatar;
        if (!msg.senderSnapshot) msg.senderSnapshot = {
            id: snap.id, originalCharId: snap.originalCharId,
            groupNickname: snap.groupNickname, realName: snap.realName,
            name: snap.name, avatar: snap.avatar
        };
    });
    history.forEach(msg => {
        if (!msg || !msg.quote || typeof msg.quote !== 'object') return;
        const q = msg.quote;
        const qid = q.senderId == null ? '' : String(q.senderId);
        if (qid && ids.indexOf(qid) >= 0) {
            if (!q.senderName) q.senderName = nm;
            if (!q.senderAvatar) q.senderAvatar = snap.avatar;
        }
    });
}
window.snapshotGroupMemberOnRemoval = snapshotGroupMemberOnRemoval;

/* 通用「取名字」液态玻璃弹窗：白底黑字，回车确定，Esc 或点遮罩取消 */
function openGlassNameModal(opts) {
    const o = opts || {};
    const ID = 'glass-name-modal';
    let modal = document.getElementById(ID);
    if (!modal) {
        modal = document.createElement('div');
        modal.id = ID;
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-window gnm-window">
                <div class="gnm-head">
                    <h3 id="gnm-title"></h3>
                    <button type="button" class="icon-btn-simple" id="gnm-close">✕</button>
                </div>
                <div class="gnm-hint" id="gnm-hint"></div>
                <input type="text" id="gnm-input" maxlength="30">
                <div class="gnm-actions">
                    <button type="button" id="gnm-cancel">取消</button>
                    <button type="button" id="gnm-ok">确定</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        let onOk = null;
        const close = () => { modal.classList.remove('visible'); onOk = null; };
        const submit = () => {
            const name = (document.getElementById('gnm-input').value || '').trim();
            if (!name) return showToast('请输入名称');
            const cb = onOk;
            close();
            if (cb) cb(name);
        };
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        modal.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); submit(); }
            else if (e.key === 'Escape') close();
        });
        document.getElementById('gnm-close').addEventListener('click', close);
        document.getElementById('gnm-cancel').addEventListener('click', close);
        document.getElementById('gnm-ok').addEventListener('click', submit);
        modal._open = (title, hint, placeholder, cb, hideHint) => {
            onOk = cb;
            document.getElementById('gnm-title').textContent = title;
            const hintEl = document.getElementById('gnm-hint');
            const hintText = hideHint ? '' : String(hint === undefined || hint === null ? '' : hint);
            hintEl.textContent = hintText;
            hintEl.style.display = hintText ? '' : 'none';
            const input = document.getElementById('gnm-input');
            input.value = '';
            input.placeholder = placeholder;
            modal.classList.add('visible');
            setTimeout(() => { try { input.focus(); } catch (e) { /* 忽略 */ } }, 80);
        };
        modal._cancel = close;
    }
    modal._open(
        o.title || '保存为预设',
        o.hint || '起个名字，同名会覆盖',
        o.placeholder || '名称',
        typeof o.onConfirm === 'function' ? o.onConfirm : null,
        o.hideHint === true
    );
}
window.openGlassNameModal = openGlassNameModal;

/* ============================================================
   全局：保存 / 确认按钮点击弹一下
   匹配常见 id / class / 文案，加 .pop-press 类触发 CSS 动画
   ============================================================ */
document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    /* 液态玻璃按钮（角色设置 / 群聊设置 / 设置 APP 的保存）：按压回弹由玻璃弹簧引擎自己处理，不再叠加弹一下 */
    if (btn.classList.contains('lgb-glass-button')) return;
    const id = btn.id || '';
    const cls = btn.className || '';
    const txt = (btn.textContent || '').trim();
    const isSave = /save|保存/.test(id + ' ' + cls) || /^保存$|^保存并同步|^确认$|^确定$/.test(txt);
    if (!isSave) return;
    btn.classList.remove('pop-press');
    // 强制重排再重加，让连续点也能重播动画
    void btn.offsetWidth;
    btn.classList.add('pop-press');
});

/* ============================================================
   支付密码弹窗（参考图版：白底圆角卡片居中 + ROUTE 路由卡 + 圆角键盘）
   调用：showPayPassword({ amount, title, fromLabel, fromValue, toLabel, toValue, item, date, time, onSuccess })
   - 默认密码：134679
   - 密码错误 shake + 红色提示，连续错误最多 3 次自动关闭
   ============================================================ */
window.showPayPassword = function (options) {
    const defaults = {
        password: '134679',
        title: '确认付款',
        subtitle: null, // null = 没传（其他支付会退回 toValue+金额）；空字符串 = 不要副标题那一行
        fromLabel: 'FROM',
        fromValue: '余额',
        toLabel: 'TO',
        toValue: '转账给 TA',
        item: '',
        date: '',
        time: '',
        onSuccess: null
    };
    const cfg = Object.assign({}, defaults, options || {});

    const today = new Date();
    const hh = String(today.getHours()).padStart(2, '0');
    const mm = String(today.getMinutes()).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const mo = String(today.getMonth() + 1).padStart(2, '0');
    if (!cfg.date) cfg.date = `${today.getFullYear()}-${mo}-${dd}`;
    if (!cfg.time) cfg.time = `${hh}:${mm}`;
    if (!cfg.item && cfg.title) cfg.item = cfg.title.replace('转账', '转账给 TA').replace('商城支付', '商城购物');

    // 标题下面那一行（转账页传空字符串 = 不显示；其他支付没传 subtitle 就退回 toValue + 金额）
    const subtitleHTML = cfg.subtitle !== null ? (cfg.subtitle || '') : ((cfg.amount != null && !isNaN(Number(cfg.amount)) ? `${cfg.toValue || ''} <b>¥${Number(cfg.amount).toFixed(2)}</b>` : (cfg.toValue || '')));
    // 支付密码的 6 个小动物密码位（KakaoTalk「冬季马克杯猫咪」主题 passcode 图标）
    // 顺序同主题展示图：蓝帽猫 / 蓝马克杯 / 粉帽猫 / 蓝帽猫 / 粉马克杯 / 粉帽猫
    // 每个位置两张图：xxx.png = 闭眼未输入，xxx-on.png = 睁眼已输入
    const pwdAnimals = ['cat-blue', 'mug-blue', 'cat-pink', 'cat-blue', 'mug-pink', 'cat-pink'];

    const modal = document.createElement('div');
    modal.className = 'paypwd-modal';
    modal.innerHTML = `
        <div class="paypwd-sheet" id="paypwd-sheet">
            <div class="paypwd-handle"></div>
            <div class="paypwd-card">
                <div class="paypwd-card-head">
                    <div class="paypwd-title">${cfg.title}</div>
                    <button class="paypwd-close" aria-label="关闭">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg>
                    </button>
                </div>
                <div class="paypwd-uw" aria-hidden="true"></div>
                ${subtitleHTML ? `<div class="paypwd-sub">${subtitleHTML}</div>` : ''}
                <div class="paypwd-prompt">输入支付密码</div>
                <div class="paypwd-boxes">${pwdAnimals.map((n, i) => `<div class="paypwd-box" data-i="${i}"><img class="paypwd-pet paypwd-pet-idle" src="assets/paypwd/${n}.png" alt="" draggable="false"><img class="paypwd-pet paypwd-pet-on" src="assets/paypwd/${n}-on.png" alt="" draggable="false"></div>`).join('')}</div>
                <div class="paypwd-error" id="paypwd-error">密码错误，请重试</div>
            </div>
            <div class="paypwd-keypad">
                ${[1,2,3,4,5,6,7,8,9].map(k => `<button class="paypwd-key" data-k="${k}">${k}</button>`).join('')}
                <button class="paypwd-key paypwd-key-del" data-k="del" aria-label="删除">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>
                </button>
                <button class="paypwd-key" data-k="0">0</button>
                <button class="paypwd-key paypwd-key-pay" data-k="pay">付款</button>
            </div>
        </div>`;
    document.body.appendChild(modal);

    // 粉色银行卡：直接把「钱包 APP」里那组卡（银色 / 黑色 / 蓝色三张卡 + 粉色那张 + 虚线 + 余额 / 眼睛）原样克隆过来，
    // 样式走 wallet.css 原来的 .uw-* 类，效果和钱包里一模一样；点一下也像钱包里那样扇开 / 收起。
    // 多卡版（2026-12-23）：扇开后点哪张卡，哪张卡就跑到最前面（用它的钱付款），口袋里显示的是这张卡的余额。
    let picker = null;
    const errorEl = modal.querySelector('#paypwd-error');
    (() => {
        const src = document.querySelector('#wallet-screen .uw-wallet');
        const host = modal.querySelector('.paypwd-uw');
        if (!src || !host) return;
        const clone = src.cloneNode(true);
        clone.removeAttribute('id');
        clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
        clone.classList.remove('uw-open');
        host.appendChild(clone);
        clone.addEventListener('click', () => { const on = clone.classList.toggle('uw-open'); host.classList.toggle('fan', on); });
        if (window.Wallet && typeof Wallet.mountPayPicker === 'function') {
            picker = Wallet.mountPayPicker(clone, host, {
                amount: cfg.amount,
                onPick: () => { if (errorEl) errorEl.style.display = 'none'; }
            });
        }
    })();

    let input = '';
    let tries = 0;
    const sheet = modal.querySelector('.paypwd-sheet');

    // 下一帧触发 open，让 CSS transition 生效
    requestAnimationFrame(() => sheet.classList.add('paypwd-sheet-open'));

    const close = () => {
        sheet.classList.remove('paypwd-sheet-open');
        sheet.classList.add('paypwd-sheet-leave');
        if (picker && typeof picker.destroy === 'function') picker.destroy();
        setTimeout(() => modal.remove(), 260);
    };
    const shake = () => {
        sheet.classList.add('paypwd-shake');
        setTimeout(() => sheet.classList.remove('paypwd-shake'), 420);
    };
    const render = () => {
        modal.querySelectorAll('.paypwd-box').forEach((b, i) => {
            b.classList.toggle('filled', !!input[i]);
        });
        if (errorEl) errorEl.style.display = 'none';
    };
    const submit = () => {
        if (input.length < 6) return;
        if (input !== cfg.password) {
            input = ''; render();
            if (errorEl) { errorEl.textContent = '密码错误，请重试'; errorEl.style.display = 'block'; }
            shake();
            if (++tries >= 3) setTimeout(close, 600);
            return;
        }
        // 选卡付款：密码对了，再看看选中的那张卡够不够；不够就留在弹层里提示换一张卡
        const pickedId = picker ? picker.getCardId() : '';
        const amountNum = Number(cfg.amount);
        if (pickedId && amountNum > 0 && window.Wallet && typeof Wallet.canAffordWith === 'function' && !Wallet.canAffordWith(amountNum, pickedId)) {
            if (errorEl) { errorEl.textContent = '余额不足，换一种付款方式试试'; errorEl.style.display = 'block'; }
            shake();
            return;
        }
        if (window.Wallet && pickedId && typeof Wallet.setPendingPayCard === 'function') Wallet.setPendingPayCard(pickedId);
        close();
        if (typeof cfg.onSuccess === 'function') cfg.onSuccess(pickedId);
        if (window.Wallet && pickedId && typeof Wallet.clearPendingPayCard === 'function') {
            setTimeout(() => Wallet.clearPendingPayCard(pickedId), 0);
        }
    };
    modal.querySelectorAll('.paypwd-key').forEach(k => {
        k.addEventListener('click', () => {
            const key = k.dataset.k;
            if (key === 'del') { input = input.slice(0, -1); render(); return; }
            if (key === 'pay') { submit(); return; }
            if (input.length < 6) { input += key; render(); }
            if (input.length === 6) setTimeout(submit, 120);
        });
    });
    modal.querySelector('.paypwd-close').addEventListener('click', close);
    // 点击遮罩（modal 自身）关闭
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    setTimeout(render, 0);

    // 样式幂等注入
    if (!document.getElementById('paypwd-modal-style')) {
        const st = document.createElement('style');
        st.id = 'paypwd-modal-style';
        st.textContent = `
/* ====== 支付密码弹窗（底部半屏 sheet · 参考图版） ====== */
.paypwd-modal{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:paypwd-fade-in .2s ease both;}
@keyframes paypwd-fade-in{from{opacity:0}to{opacity:1}}
.paypwd-sheet{
    position:absolute;left:0;right:0;bottom:0;
    background:#fff;border-radius:22px 22px 0 0;
    transform:translateY(100%);
    transition:transform .32s cubic-bezier(.22,.8,.24,1);
    padding-bottom:env(safe-area-inset-bottom);
}
.paypwd-sheet.paypwd-sheet-open{transform:translateY(0);}
.paypwd-sheet.paypwd-sheet-leave{transition:transform .24s ease;transform:translateY(100%);}
/* sheet 顶部分隔把手 */
.paypwd-handle{width:40px;height:4px;background:#d1d1d6;border-radius:2px;margin:8px auto 4px;}

/* 卡片内容（sheet 上半部分，不含键盘） */
.paypwd-card{padding:6px 22px 0;}

/* 头部：只有「转账」两个字 + 下面一行「谁转账给谁」 */
.paypwd-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:6px 0 2px;}
.paypwd-title{font-size:calc(22px * var(--app-font-scale, 1));font-weight:800;color:#000;letter-spacing:-.4px;}
.paypwd-close{flex:none;width:34px;height:34px;border:none;background:#f2f2f7;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#6e6e73;transition:background .15s,transform .1s;-webkit-tap-highlight-color:transparent;}
.paypwd-close:active{background:#e5e5ea;transform:scale(.92)}
.paypwd-close svg{width:16px;height:16px;}
.paypwd-sub{font-size:calc(14px * var(--app-font-scale, 1));font-weight:500;color:#8a8a90;line-height:1.5;margin:0 0 12px;letter-spacing:.2px;}
.paypwd-sub b{color:#000;font-weight:700;}
.paypwd-sub em{font-style:normal;color:#8a8a90;}

/* 粉色银行卡：原样克隆钱包 APP 的 .uw-wallet（三张卡 + 粉色口袋卡 + 虚线 + 余额 / 眼睛），样式全走 wallet.css，这里只管摆放 */
.paypwd-uw{display:flex;justify-content:center;margin:2px auto 6px;}
.paypwd-uw .uw-wallet{flex:none;}
.paypwd-uw .uw-wallet::after{display:none;} /* 藏掉钱包页的 "Hover to see Balance" 提示 */
.paypwd-uw.fan{padding-top:76px;} /* 点开扇开时给卡片往上挪的空间，不遮住「转账」标题 */
/* 选卡付款：弹层里的钱包只认「点开 → 点卡」，关掉桌面 hover 的 3D 追踪和单卡弹跳，避免抢掉选中的那张卡 */
.paypwd-uw .uw-tr{pointer-events:none;}
.paypwd-uw .uw-card{cursor:pointer;}
.paypwd-uw .uw-card:hover{z-index:auto!important;}
.paypwd-uw .uw-wallet.uw-slotted:hover .uw-card[data-slot="back"]:hover{transform:translateY(-75px) rotate(-3deg);}
.paypwd-uw .uw-wallet.uw-slotted:hover .uw-card[data-slot="mid"]:hover{transform:translateY(-45px) rotate(2deg);}
.paypwd-uw .uw-wallet.uw-slotted:hover .uw-card[data-slot="front"]:hover{transform:translateY(-10px);}
@media (max-width:350px){.paypwd-uw .uw-wallet{transform:scale(.9);transform-origin:top center;margin-bottom:-23px;}}

/* 密码输入区（Kakao 小动物密码位：没输入=闭眼睡觉，输入=睁眼跳出来；原来的灰色方块已删掉） */
.paypwd-prompt{font-size:calc(13px * var(--app-font-scale, 1));color:#8a8a90;text-align:center;margin:4px 0 8px;}
.paypwd-boxes{display:flex;justify-content:center;align-items:flex-end;gap:6px;margin:0 0 10px;}
.paypwd-box{
    flex:none;width:46px;height:46px;border-radius:0;background:transparent;border:none;
    display:block;position:relative;pointer-events:none;
}
/* 关键：宽高写死正方形 + 图片只给高度、宽度 auto，按原图 1:1 比例显示，不会再被压扁 */
.paypwd-pet{position:absolute;left:0;right:0;bottom:0;margin:0 auto;width:auto;height:100%;max-width:100%;max-height:100%;object-fit:contain;display:block;pointer-events:none;-webkit-user-drag:none;user-select:none;transform-origin:50% 92%;}
.paypwd-pet-idle{opacity:1;}
.paypwd-pet-on{opacity:0;visibility:hidden;}
.paypwd-box.filled .paypwd-pet-idle{opacity:0;visibility:hidden;}
.paypwd-box.filled .paypwd-pet-on{opacity:1;visibility:visible;animation:paypwd-pet-pop .34s cubic-bezier(.34,1.56,.64,1) both;}
@keyframes paypwd-pet-pop{
    0%{transform:translateY(4px) scale(.86);opacity:.35;}
    45%{transform:translateY(-6px) scale(1.1) rotate(-4deg);opacity:1;}
    72%{transform:translateY(1px) scale(.98) rotate(2deg);}
    100%{transform:translateY(0) scale(1) rotate(0);}
}
@media (max-width:350px){.paypwd-box{width:38px;height:38px;}.paypwd-boxes{gap:3px;}}
.paypwd-error{display:none;font-size:calc(12px * var(--app-font-scale, 1));color:#ff3b30;text-align:center;min-height:16px;margin-bottom:6px;}

/* 键盘（直接连在卡片下面，sheet 内） */
.paypwd-keypad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:14px 16px 18px;background:#fff;}
.paypwd-key{
    height:50px;border:none;background:#f2f2f7;border-radius:14px;font-size:calc(22px * var(--app-font-scale, 1));font-weight:600;color:#000;
    cursor:pointer;display:flex;align-items:center;justify-content:center;
    transition:transform .08s,background .1s;-webkit-tap-highlight-color:transparent;
}
.paypwd-key:active{transform:scale(.95);background:#e5e5ea;}
.paypwd-key svg{width:22px;height:22px;color:#000;}
/* 付款按钮：粉嘟嘟的圆头胶囊（跟钱包/小猫一个色系），软阴影 + 高光，按下去像果冻 */
.paypwd-key-pay{background:linear-gradient(135deg,#fbc9d8 0%,#f4b3c9 55%,#f09cbb 100%);color:#fff;font-size:calc(17px * var(--app-font-scale, 1));font-weight:800;letter-spacing:2px;border-radius:26px;box-shadow:0 10px 18px -10px rgba(228,120,160,.85),inset 0 1px 0 rgba(255,255,255,.7),inset 0 -2px 0 rgba(190,110,140,.28);text-shadow:0 1px 1px rgba(190,90,125,.45);}
.paypwd-key-pay:active{background:linear-gradient(135deg,#f7bacd,#ea8db0);transform:scale(.95);}

/* shake */
.paypwd-shake{animation:paypwd-shake .42s cubic-bezier(.36,.07,.19,.97) both;}
@keyframes paypwd-shake{10%,90%{transform:translateX(-3px)}20%,80%{transform:translateX(4px)}30%,50%,70%{transform:translateX(-6px)}40%,60%{transform:translateX(6px)}}
        `;
        document.head.appendChild(st);
    }
};
