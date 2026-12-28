// js/modules/video_call.js

const CAMERA_ON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="bi bi-camera-video" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M0 5a2 2 0 0 1 2-2h7.5a2 2 0 0 1 1.983 1.738l3.11-1.382A1 1 0 0 1 16 4.269v7.462a1 1 0 0 1-1.406.913l-3.111-1.382A2 2 0 0 1 9.5 13H2a2 2 0 0 1-2-2V5zm11.5 5.175 3.5 1.556V4.269l-3.5 1.556v4.35zM2 4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H2z"/></svg>`;
const CAMERA_OFF_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="bi bi-camera-video-off" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M10.961 12.365a1.99 1.99 0 0 0 .522-1.103l3.11 1.382A1 1 0 0 0 16 11.731V4.269a1 1 0 0 0-1.406-.913l-3.111 1.382A2 2 0 0 0 9.5 3H4.272l.714 1H9.5a1 1 0 0 1 1 1v6a1 1 0 0 1-.144.518l.605.847zM1.428 4.18A.999.999 0 0 0 1 5v6a1 1 0 0 0 1 1h5.014l.714 1H2a2 2 0 0 1-2-2V5c0-.675.334-1.272.847-1.634l.58.814zM15 11.73l-3.5-1.555v-4.35L15 4.269v7.462zm-4.407 3.56-10-14 .814-.58 10 14-.814.58z"/></svg>`;

/* 视频通话先下线：入口已移除，这里再兜一层，防止历史记录/角色来电把界面拉起来。
   要做回来时把这里改成 true，并把 showCallTypeModal 里的视频按钮加回去。 */
const VIDEO_CALL_ENABLED = false;

const VideoCallModule = {
    state: {
        isCallActive: false,
        callType: 'video', // 'video' or 'voice'
        timerInterval: null,
        seconds: 0,
        currentChat: null,
        currentCallContext: [], // 存储当前通话的消息记录
        startTime: 0,
        isAiSpeaking: false, // 防止用户连续输入
        isGenerating: false, // 标记是否正在请求AI生成
        initialAiResponse: null, // 存储开场白
        incomingChat: null, // 暂存来电对象
        isMinimized: false, // 是否处于悬浮窗模式
        callRecordId: null, // 本次通话记录ID（音频以此键入 IndexedDB）
        speechRec: null, // SpeechRecognition 实例
        isListening: false, // 是否正在聆听用户说话
        speechFinal: '', // 已识别的最终文字
        pendingSendAfterStop: false, // 停止后待发送
        pendingUserAudio: null, // 本次说话的录音 blob
        userMediaRecorder: null,
        userAudioStream: null,
        recordedChunks: [],
        ttsQueue: Promise.resolve(), // 通话中角色语音串行播放队列
        callMicStream: null, // 整个通话共用的麦克风流（环境音识别 + 录音共用）
        ttsBusy: 0, // 正在生成/播放角色语音的数量（期间暂停环境音识别）
        soundCount: 0, // 本轮（AI上次开口后）已插入的环境音提示数
        soundReplyTimer: null, // 环境音触发AI回复的防抖计时器
        realtimeMode: localStorage.getItem('mie_call_realtime') === '1', // 实时通话设置（主题弹窗开关，localStorage 持久化）
        recordEnabled: localStorage.getItem('mie_call_record') === '1', // 通话录音开关（开启后把双方声音存进通话记录）
        realtimeActive: false, // 实时会话进行中（麦克风处于打开状态）
        realtimeSilenceTimer: null, // 实时模式静音检测计时器
        realtimeAutoReply: false, // 本次发送由实时静音触发，发完自动请求回复
        speechInterim: '', // 实时识别中的临时文字（未定稿）
        nightWatch: false, // 守夜中（实时会话双方安静后的状态：只听不说）
        nightWatchTimer: null, // 进入守夜的倒计时
        soundEvents: [], // 本通电话记录到的声音事件 [{t, name, audioId}]
        pendingClipSaves: 0, // 尚未写完 IndexedDB 的原声片段数
        soundClipRec: null, // 正在录制的守夜原声片段
        pendingStartListening: false, // 上一次识别还没完全停掉、等它停完再重新开始
        userRecStarting: null, // startUserRecording 的进行中 Promise（避免录音还没开好就被停）
        aiTimers: [], // 通话中角色分段消息的定时器（挂断时统一清掉）
        pendingAiTimers: 0, // 还没登场的角色分段消息数（期间不要抢麦）
        streamTurnId: 0, // 流式语音轮次号：挂断/重来后旧轮的迟到回调一律作废
        streamSession: null, // 当前轮流式语音播放器
        wxVoice: false, // 微信模式（C 模式）语音通话：改用真实微信通话皮肤
        wxSpeakerOn: false, // 微信通话页：扬声器开关（仅样式状态）
        wxMicOn: true, // 微信通话页：麦克风开关（默认显示麦克风已开，贴合真实微信）
        wxWaitMicOn: true, // 微信通话等待页：麦克风开关（仅样式状态）
        minimizedFromLoading: false // 是否从等待页收起为悬浮窗
        },
    _endingCall: false,

    init: function() {
        // 绑定悬浮窗点击恢复
        const floatWindow = document.getElementById('vc-floating-window');
        if (floatWindow) {
            floatWindow.addEventListener('click', (e) => {
                // 如果是拖拽结束的点击，不触发恢复
                if (floatWindow.dataset.isDragging === 'true') return;
                this.maximizeCall();
            });
            
            // 初始化拖拽
            this.initDraggable(floatWindow);
        }

        // 绑定弹窗关闭按钮
        const closeBtn = document.getElementById('vc-type-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => this.hideCallTypeModal());
        }

        // 绑定发起通话按钮
        const videoBtn = document.getElementById('vc-start-video-btn');
        if (videoBtn) {
            videoBtn.addEventListener('click', () => this.startCall('video'));
        }

        const voiceBtn = document.getElementById('vc-start-voice-btn');
        if (voiceBtn) {
            voiceBtn.addEventListener('click', () => this.startCall('voice'));
        }
        
        const historyBtn = document.getElementById('vc-history-btn');
        if (historyBtn) {
            historyBtn.addEventListener('click', () => {
                this.hideCallTypeModal();
                this.showHistoryModal();
            });
        }

        // 绑定挂断按钮
        const loadingHangupBtn = document.getElementById('vc-loading-hangup-btn');
        if (loadingHangupBtn) {
            loadingHangupBtn.addEventListener('click', () => this.endCall(true));
        }

        const callHangupBtn = document.getElementById('vc-call-hangup-btn');
        if (callHangupBtn) {
            callHangupBtn.addEventListener('click', () => this.endCall());
        }

        // 绑定摄像头开关：真实开启摄像头，画面显示到右上角自视图
        const cameraBtn = document.getElementById('vc-camera-toggle-btn');
        if (cameraBtn) {
            cameraBtn.addEventListener('click', async () => {
                const icon = cameraBtn.querySelector('.vc-c-icon-box');
                const camOn = icon.innerHTML.includes('bi-camera-video-off');
                if (!camOn) {
                    const ok = await this.toggleSelfCamera(true);
                    if (!ok) return;
                    icon.innerHTML = CAMERA_OFF_SVG;
                    showToast('摄像头已开启');
                } else {
                    await this.toggleSelfCamera(false);
                    icon.innerHTML = CAMERA_ON_SVG;
                    showToast('摄像头已关闭');
                }
            });
        }

        // 绑定说话按钮：点击开始/停止语音识别，长按打开文字输入
        const actionVoiceBtn = document.getElementById('vc-action-voice-btn');
        if (actionVoiceBtn) {
            let pressTimer = null;
            let longPressed = false;
            const openTextInput = () => {
                const overlay = document.getElementById('vc-input-overlay');
                const input = document.getElementById('vc-input-text');
                const chatArea = document.getElementById('vc-chat-container');
                overlay.style.display = 'flex';
                if (chatArea) {
                    setTimeout(() => {
                        chatArea.scrollTo({ top: chatArea.scrollHeight, behavior: 'smooth' });
                    }, 50);
                }
                input.focus();
            };
            actionVoiceBtn.addEventListener('click', () => {
                if (longPressed) { longPressed = false; return; }
                this.toggleListening();
            });
            const startPress = () => {
                longPressed = false;
                pressTimer = setTimeout(() => { longPressed = true; openTextInput(); }, 600);
            };
            const cancelPress = () => { if (pressTimer) clearTimeout(pressTimer); };
            actionVoiceBtn.addEventListener('touchstart', startPress, { passive: true });
            actionVoiceBtn.addEventListener('mousedown', startPress);
            actionVoiceBtn.addEventListener('touchend', cancelPress);
            actionVoiceBtn.addEventListener('touchmove', cancelPress);
            actionVoiceBtn.addEventListener('mouseup', cancelPress);
            actionVoiceBtn.addEventListener('mouseleave', cancelPress);
        }

        // 绑定输入框发送 (仅回车) 和 帮助按钮
        const helpBtn = document.getElementById('vc-input-help-btn');
        const inputText = document.getElementById('vc-input-text');
        
        // 独立绑定帮助按钮
        if (helpBtn) {
            helpBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                showToast('括号()用来描述画面/环境音、点击头像触发回复');
            });
        }

        if (inputText) {
            const sendHandler = () => {
                const text = inputText.value.trim();
                if (text) {
                    this.sendUserAction(text);
                    inputText.value = '';
                    inputText.focus(); // 发送后保持聚焦
                }
            };

            // 绑定回车发送
            inputText.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') sendHandler();
            });
            
            // 点击遮罩层关闭
            document.getElementById('vc-input-overlay').addEventListener('click', (e) => {
                if (e.target.id === 'vc-input-overlay') {
                    e.target.style.display = 'none';
                }
            });
        }

        // 绑定历史记录弹窗关闭按钮
        const historyCloseBtn = document.getElementById('vc-history-close-btn');
        if (historyCloseBtn) {
            historyCloseBtn.addEventListener('click', () => {
                document.getElementById('vc-history-modal').classList.remove('visible');
                setTimeout(() => {
                    document.getElementById('vc-history-modal').style.display = 'none';
                }, 300);
            });
        }

        // 绑定头像点击触发回复
        const avatarBtn = document.getElementById('vc-call-avatar');
        if (avatarBtn) {
            avatarBtn.addEventListener('click', () => this.triggerAiReply());
        }

        // 绑定来电弹窗按钮
        const incomingAcceptBtn = document.getElementById('vc-incoming-accept-btn');
        if (incomingAcceptBtn) {
            incomingAcceptBtn.addEventListener('click', () => this.acceptCall());
        }

        const incomingRejectBtn = document.getElementById('vc-incoming-reject-btn');
        if (incomingRejectBtn) {
            incomingRejectBtn.addEventListener('click', () => this.rejectCall());
        }

        // 连线界面：历史记录（左上角时钟）
        const loadHistoryBtn = document.getElementById('vc-load-history-btn');
        if (loadHistoryBtn) {
            loadHistoryBtn.addEventListener('click', () => this.showHistoryModal());
        }

        // 连线界面：视讯开关
        const loadCameraBtn = document.getElementById('vc-load-camera-btn');
        if (loadCameraBtn) {
            loadCameraBtn.addEventListener('click', () => {
                const icon = loadCameraBtn.querySelector('.vc-c-icon-box');
                const isOff = icon.innerHTML.includes('bi-camera-video-off');
                icon.innerHTML = isOff ? CAMERA_ON_SVG : CAMERA_OFF_SVG;
                showToast(isOff ? '摄像头已开启' : '摄像头已关闭');
            });
        }

        // 翻转按钮：图标旋转动画
        const bindFlip = (btnId) => {
            const btn = document.getElementById(btnId);
            if (!btn) return;
            btn.addEventListener('click', () => {
                const svg = btn.querySelector('.vc-c-icon-box svg');
                if (!svg) return;
                svg.style.transition = 'transform 0.4s';
                svg.style.transform = 'rotate(360deg)';
                setTimeout(() => {
                    svg.style.transition = 'none';
                    svg.style.transform = 'none';
                }, 420);
            });
        };
        bindFlip('vc-load-flip-btn');
        bindFlip('vc-call-flip-btn');

        // --- 语音通话可爱风界面绑定 ---
        const vClose = document.getElementById('vc-voice-close-btn');
        if (vClose) vClose.addEventListener('click', () => this.endCall());

        const vMin = document.getElementById('vc-voice-min-btn');
        if (vMin) vMin.addEventListener('click', () => this.minimizeCall());

        // 微信模式等待页左上角收起按钮
        const wxLoadMinBtn = document.getElementById('vc-wx-load-min-btn');
        if (wxLoadMinBtn) wxLoadMinBtn.addEventListener('click', () => this.minimizeCall());

        const vMore = document.getElementById('vc-voice-more-btn');
        if (vMore) vMore.addEventListener('click', () => this.showVoiceBgModal());

        const vEnd = document.getElementById('vc-voice-end-btn');
        if (vEnd) vEnd.addEventListener('click', () => this.endCall());

        const vDone = document.getElementById('vc-voice-done-btn');
        if (vDone) vDone.addEventListener('click', () => {
        if (this.state.wxVoice) {
        this.state.wxSpeakerOn = !this.state.wxSpeakerOn;
        this.updateWechatVoiceButtons();
        return;
        }
        this.openVoiceInput();
        });

        const vMute = document.getElementById('vc-voice-mute-btn');
        if (vMute) {
        let vLongPressed = false;
        let vPress = null;
        const vStartPress = () => {
        vLongPressed = false;
        vPress = setTimeout(() => { vLongPressed = true; this.openVoiceInput(); }, 600);
        };
        const vCancelPress = () => {
        if (vPress) { clearTimeout(vPress); vPress = null; }
        };
        vMute.addEventListener('click', () => {
        if (vLongPressed) { vLongPressed = false; return; }
        if (this.state.wxVoice) {
        const wasOpen = this.state.realtimeMode ? !!this.state.realtimeActive : !!this.state.isListening;
        this.state.wxMicOn = !wasOpen;
        this.toggleListening();
        this.updateWechatVoiceButtons();
        return;
        }
        this.toggleListening();
        });
        // 长按打开文字输入（与视频通话按钮一致，兼容触摸与鼠标）
        vMute.addEventListener('touchstart', vStartPress, { passive: true });
        vMute.addEventListener('touchend', vCancelPress, { passive: true });
        vMute.addEventListener('touchmove', vCancelPress, { passive: true });
        vMute.addEventListener('mousedown', vStartPress);
        vMute.addEventListener('mouseup', vCancelPress);
        vMute.addEventListener('mouseleave', vCancelPress);
        }

        // 微信模式（C 模式）语音通话：等待接听页按钮
        const wxLoadMicBtn = document.getElementById('vc-wx-load-mic');
        if (wxLoadMicBtn) {
        wxLoadMicBtn.addEventListener('click', () => {
        const next = !(this.state.wxWaitMicOn !== false);
        this.state.wxWaitMicOn = next;
        this.state.wxMicOn = next;
        this.updateWechatLoadingButtons();
        });
        }
        const wxLoadCancelBtn = document.getElementById('vc-wx-load-cancel');
        if (wxLoadCancelBtn) {
        wxLoadCancelBtn.addEventListener('click', () => this.endCall(true));
        }
        const wxLoadSpkBtn = document.getElementById('vc-wx-load-spk');
        if (wxLoadSpkBtn) {
        wxLoadSpkBtn.addEventListener('click', () => {
        this.state.wxSpeakerOn = !this.state.wxSpeakerOn;
        this.updateWechatLoadingButtons();
        });
        }

        const vInput = document.getElementById('vc-voice-input-text');
        const vSend = document.getElementById('vc-voice-input-send');
        const vOverlay = document.getElementById('vc-voice-input-overlay');
        if (vInput && vSend && vOverlay) {
            const sendVoiceText = () => {
                const text = vInput.value.trim();
                if (text) {
                    this.sendUserAction(text);
                }
                vInput.value = '';
                vOverlay.style.display = 'none';
            };
            vSend.addEventListener('click', sendVoiceText);
            vInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendVoiceText(); });
            vOverlay.addEventListener('click', (e) => {
                if (e.target === vOverlay) vOverlay.style.display = 'none';
            });
        }

        const vBgClose = document.getElementById('vc-voice-bg-close-btn');
        if (vBgClose) {
            vBgClose.addEventListener('click', () => {
                const m = document.getElementById('vc-voice-bg-modal');
                m.classList.remove('visible');
                setTimeout(() => { m.style.display = 'none'; }, 300);
            });
        }

        // 通话背景弹窗：点空白处（蒙层）关闭
        const vBgModal = document.getElementById('vc-voice-bg-modal');
        if (vBgModal) {
            vBgModal.addEventListener('click', (e) => {
                if (e.target === vBgModal) {
                    vBgModal.classList.remove('visible');
                    setTimeout(() => { vBgModal.style.display = 'none'; }, 300);
                }
            });
        }

        // iOS 键盘顶起：键盘弹出时把输入栏垫到键盘上方，否则会被盖住
        this.bindKeyboardShield();
    },

    /* visualViewport 监听：键盘高度 = innerHeight - 可视高度，垫进浮层 padding-bottom */
    bindKeyboardShield: function() {
        if (this._kbBound) return;
        this._kbBound = true;
        const vv = window.visualViewport;
        if (!vv) return;
        const OVERLAYS = ['vc-voice-input-overlay', 'vc-input-overlay'];
        const bases = {};
        const adjust = () => {
            const kbH = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
            OVERLAYS.forEach(id => {
                const ov = document.getElementById(id);
                if (!ov) return;
                if (bases[id] === undefined) bases[id] = parseFloat(getComputedStyle(ov).paddingBottom) || 0;
                if (kbH > 0 && ov.style.display !== 'none') {
                    ov.style.paddingBottom = (bases[id] + kbH) + 'px';
                } else {
                    ov.style.paddingBottom = '';
                }
            });
        };
        vv.addEventListener('resize', adjust);
        vv.addEventListener('scroll', adjust);
        window.addEventListener('orientationchange', adjust);
    },

    // --- 悬浮窗逻辑 ---

    minimizeCall: function() {
        if (!this.state.isCallActive) return;

        this.state.isMinimized = true;

        // 记录是否在等待接听页点收起
        const loadingScene = document.getElementById('vc-scene-loading');
        const loadingVisible = !!(loadingScene && loadingScene.style.display !== 'none' && !loadingScene.classList.contains('vc-hidden'));
        this.state.minimizedFromLoading = this.state.callType === 'voice' && loadingVisible;

        // 隐藏全屏界面（语音用可爱风场景，视频用原场景）
        const callScene = this.state.callType === 'voice'
            ? document.getElementById('vc-voice-scene')
            : document.getElementById('vc-scene-call');
        if (callScene) {
            callScene.classList.add('vc-hidden');
            callScene.style.display = 'none';
        }
        if (loadingScene && this.state.callType === 'voice') {
            loadingScene.classList.add('vc-hidden');
            loadingScene.style.display = 'none';
        }
        
        // 显示悬浮窗
        const floatWindow = document.getElementById('vc-floating-window');
        const floatAvatar = document.getElementById('vc-float-avatar');
        
        // 同步头像
        if (this.state.currentChat) {
            const avatarUrl = this.state.currentChat.avatar || 'https://i.postimg.cc/1zsGZ85M/Camera_1040g3k831o3b7f1bkq105oaltnigkev8gp3kia8.jpg';
            floatAvatar.style.backgroundImage = `url('${avatarUrl}')`;
        }
        
        floatWindow.style.display = 'block';
        
        // 恢复到底层页面 (如果需要的话，其实隐藏了全屏层自然就漏出底下的了)
    },

    maximizeCall: function() {
        if (!this.state.isCallActive) return;
        
        // 检查是否需要切换回聊天室
        if (this.state.currentChat && typeof currentChatId !== 'undefined') {
            if (currentChatId !== this.state.currentChat.id) {
                // 需要切换
                if (typeof openChatRoom === 'function') {
                    // 假设 currentChatType 可以从 currentChat 对象推断，或者在 startCall 时记录
                    // 这里简单尝试推断：如果有 members 则是群聊，否则是私聊
                    let type = 'private';
                    if (this.state.currentChat.members) type = 'group';
                    
                    openChatRoom(this.state.currentChat.id, type);
                }
            }
        }

        this.state.isMinimized = false;

        // 隐藏悬浮窗
        const floatWindow = document.getElementById('vc-floating-window');
        floatWindow.style.display = 'none';

        // 显示全屏界面（语音用可爱风场景）
        if (this.state.callType === 'voice') {
            const loadingScene = document.getElementById('vc-scene-loading');
            if (this.state.minimizedFromLoading && loadingScene) {
                loadingScene.style.display = 'flex';
                loadingScene.classList.remove('vc-hidden');
                loadingScene.style.opacity = 1;
                this.state.minimizedFromLoading = false;
                return;
            }
            const voiceScene = document.getElementById('vc-voice-scene');
            if (voiceScene) {
                voiceScene.style.display = 'flex';
                voiceScene.classList.remove('vc-hidden');
                voiceScene.style.opacity = 1;
            }
            return;
        }

        // 显示全屏界面
        const callScene = document.getElementById('vc-scene-call');
        callScene.style.display = 'flex';
        callScene.classList.remove('vc-hidden');
        callScene.style.opacity = 1;
    },

    initDraggable: function(el) {
        let isDragging = false;
        let startX, startY, initialLeft, initialTop;
        let hasMoved = false;

        const onStart = (e) => {
            if (e.target.closest('.vc-minimize-btn')) return; // 忽略按钮点击
            
            isDragging = true;
            hasMoved = false;
            el.style.transition = 'none';
            
            const clientX = e.type === 'touchstart' ? e.touches[0].clientX : e.clientX;
            const clientY = e.type === 'touchstart' ? e.touches[0].clientY : e.clientY;
            
            startX = clientX;
            startY = clientY;
            
            const rect = el.getBoundingClientRect();
            initialLeft = rect.left;
            initialTop = rect.top;
            
            // 转换为 fixed 定位的 left/top (移除 right/bottom 影响)
            el.style.right = 'auto';
            el.style.bottom = 'auto';
            el.style.left = initialLeft + 'px';
            el.style.top = initialTop + 'px';
        };

        const onMove = (e) => {
            if (!isDragging) return;
            e.preventDefault();
            
            const clientX = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
            const clientY = e.type === 'touchmove' ? e.touches[0].clientY : e.clientY;
            
            const dx = clientX - startX;
            const dy = clientY - startY;
            
            if (Math.abs(dx) > 5 || Math.abs(dy) > 5) hasMoved = true;
            
            el.style.left = (initialLeft + dx) + 'px';
            el.style.top = (initialTop + dy) + 'px';
        };

        const onEnd = () => {
            if (!isDragging) return;
            isDragging = false;
            el.style.transition = 'all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1)';
            
            // 标记是否发生了拖拽，用于区分点击事件
            el.dataset.isDragging = hasMoved ? 'true' : 'false';
            setTimeout(() => el.dataset.isDragging = 'false', 100);

            // 吸附边缘逻辑
            const rect = el.getBoundingClientRect();
            const winWidth = window.innerWidth;
            const winHeight = window.innerHeight;
            
            let targetLeft = rect.left;
            let targetTop = rect.top;
            
            // 左右吸附
            if (rect.left + rect.width / 2 < winWidth / 2) {
                targetLeft = 10; // 左边距
            } else {
                targetLeft = winWidth - rect.width - 10; // 右边距
            }
            
            // 上下限制
            if (targetTop < 60) targetTop = 60; // 避开顶栏
            if (targetTop > winHeight - rect.height - 80) targetTop = winHeight - rect.height - 80; // 避开底栏
            
            el.style.left = targetLeft + 'px';
            el.style.top = targetTop + 'px';
        };

        el.addEventListener('mousedown', onStart);
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onEnd);
        
        el.addEventListener('touchstart', onStart, {passive: false});
        document.addEventListener('touchmove', onMove, {passive: false});
        document.addEventListener('touchend', onEnd);
    },

    showCallTypeModal: function() {
        if (!currentChatId) {
            showToast('请先进入一个聊天室');
            return;
        }
        
        // 动态构建极简菜单（视频通话已下线，只留语音通话/通话记录）
        const modal = document.getElementById('vc-type-modal');
        const sheet = modal.querySelector('.vc-type-sheet');
        
        sheet.innerHTML = `
            <div class="vc-type-group">
                <button class="vc-type-btn" id="vc-start-voice-btn-new">语音通话</button>
                <button class="vc-type-btn" id="vc-history-btn-new">通话记录</button>
            </div>
            <button class="vc-type-cancel" id="vc-type-cancel-btn">取消</button>
        `;
        
        // 重新绑定事件
        document.getElementById('vc-start-voice-btn-new').addEventListener('click', () => this.startCall('voice'));
        document.getElementById('vc-history-btn-new').addEventListener('click', () => {
            this.hideCallTypeModal();
            this.showHistoryModal();
        });
        document.getElementById('vc-type-cancel-btn').addEventListener('click', () => this.hideCallTypeModal());

        modal.style.display = 'flex';
        modal.offsetHeight; 
        modal.classList.add('visible');
    },

    hideCallTypeModal: function() {
        const modal = document.getElementById('vc-type-modal');
        modal.classList.remove('visible');
        setTimeout(() => {
            modal.style.display = 'none';
        }, 300);
    },

    // 接收来电
    receiveCall: function(type, chatId) {
        let chat;
        if (chatId) {
            chat = db.characters.find(c => c.id === chatId);
            if (!chat) {
                chat = db.groups.find(g => g.id === chatId);
            }
        }
        
        if (!chat && typeof currentChatId !== 'undefined' && currentChatId) {
            if (currentChatType === 'private') {
                chat = db.characters.find(c => c.id === currentChatId);
            } else if (currentChatType === 'group') {
                chat = db.groups.find(g => g.id === currentChatId);
            }
        }

        if (!chat) return;
        
        this.state.incomingChat = chat;
        this.state.callType = type;

        const isWxC = type === 'voice' && document.body.classList.contains('c-mode');
        const avatarUrl = chat.avatar || (isWxC ? '' : 'https://i.postimg.cc/1zsGZ85M/Camera_1040g3k831o3b7f1bkq105oaltnigkev8gp3kia8.jpg');
        const name = chat.remarkName || chat.name;

        const incomingAv = document.getElementById('vc-incoming-avatar');
        incomingAv.style.backgroundImage = avatarUrl ? `url('${avatarUrl}')` : 'linear-gradient(135deg,#7b583c,#3d2b21)';
        document.getElementById('vc-incoming-name').textContent = name;
        document.getElementById('vc-incoming-type').textContent = isWxC ? '邀请你语音通话...' : (type === 'video' ? '邀请你进行视频通话...' : '邀请你进行语音通话...');

        const modal = document.getElementById('vc-incoming-modal');
        if (isWxC) {
        modal.classList.add('vc-wx');
        modal.style.removeProperty('--vcc-avatar');
        try { document.body.classList.add('c-voice-front'); } catch (e) { }
        } else {
        modal.classList.remove('vc-wx');
        modal.style.removeProperty('--vcc-avatar');
        }
        modal.style.display = 'flex';
        modal.offsetHeight;
        modal.classList.add('visible');

        const receiveSound = (chat.charSoundEnabled && chat.charReceiveSound) ? chat.charReceiveSound : db.globalReceiveSound;
        if (typeof playSound === 'function' && receiveSound) {
            playSound(receiveSound);
        }
    },

    acceptCall: function() {
        const modal = document.getElementById('vc-incoming-modal');
        modal.classList.remove('visible');
        setTimeout(() => {
            modal.style.display = 'none';
        }, 300);

        const chat = this.state.incomingChat || this.state.currentChat;
        if (!chat) return;

        this.startCall(this.state.callType, true, chat);
        
        if (typeof currentChatId === 'undefined' || currentChatId !== chat.id) {
            if (typeof loadChat === 'function') {
                loadChat(chat.id);
            }
        }
    },

    rejectCall: async function() {
    try { document.body.classList.remove('c-voice-front'); } catch (e) { }
    const modal = document.getElementById('vc-incoming-modal');
    modal.classList.remove('visible');
        setTimeout(() => {
            modal.style.display = 'none';
        }, 300);

        const chat = this.state.incomingChat || this.state.currentChat;

        if (chat) {
            const myName = chat.myName || (chat.me ? chat.me.nickname : '我');
            const targetName = chat.realName || chat.name;
            const typeText = this.state.callType === 'video' ? '视频' : '语音';

            const msg = {
                id: `msg_${Date.now()}`,
                role: 'system',
                content: `[${myName}拒绝了${targetName}的${typeText}通话]`,
                timestamp: Date.now()
            };
            chat.history.push(msg);
            await saveData();
            
            if (typeof renderMessages === 'function' && typeof currentChatId !== 'undefined' && currentChatId === chat.id) {
                renderMessages(false, true);
            }
        }
        
        this.state.incomingChat = null;
    },

    startCall: async function(type, isIncoming = false, chatObject = null) {
        if (type === 'video' && !VIDEO_CALL_ENABLED) {
            showToast('视频通话还没开放，先用语音通话吧');
            this.hideCallTypeModal();
            return;
        }
        this.hideCallTypeModal();
        this._endingCall = false;
        // 新一轮通话：清掉上一轮可能残留的流式语音，并趁点击手势解锁 WebAudio 播放
        if (this.state.streamSession) {
            try { this.state.streamSession.cancel(); } catch (e) {}
            this.state.streamSession = null;
        }
        this.state.streamTurnId++;
        if (window.MinimaxVoice && window.MinimaxVoice.unlockStreamAudio) window.MinimaxVoice.unlockStreamAudio();
        this.state.callType = type;
        this.state.wxVoice = (type === 'voice' && document.body.classList.contains('c-mode'));
        this.state.wxSpeakerOn = false;
        this.state.wxMicOn = true;
        this.state.wxWaitMicOn = true;
        this.state.minimizedFromLoading = false;
        // C 模式下 .phone-screen 是独立层叠上下文，通话时临时抬到 #c-app 之上才看得见
        try { document.body.classList.toggle('c-voice-front', !!this.state.wxVoice); } catch (e) { }
        this.state.isCallActive = true;
        this.state.seconds = 0;
        this.state.currentCallContext = [];
        this.state.startTime = Date.now();
        this.state.isAiSpeaking = false;
        this.state.initialAiResponse = null;
        this.state.callRecordId = 'call_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
        this.state.isListening = false;
        this.state.speechFinal = '';
        this.state.pendingSendAfterStop = false;
        this.state.pendingUserAudio = null;
        this.state.recordedChunks = [];
        this.state.ttsQueue = Promise.resolve();
        this.state.callMicStream = null;
        this.state.ttsBusy = 0;
        this.state.soundCount = 0;
        this.state.nightWatch = false;
        if (this.state.nightWatchTimer) { clearTimeout(this.state.nightWatchTimer); this.state.nightWatchTimer = null; }
        this.state.soundEvents = [];
        this.state.pendingClipSaves = 0;
        this.state.soundClipRec = null;
        this.state.realtimeActive = false;
        this.state.realtimeAutoReply = false;
        this.state.nightWatch = false;
        this.state.speechInterim = '';
        this.state.pendingStartListening = false;
        this.state.userRecStarting = null;
        this.state.pendingAiTimers = 0;
        this.state.aiTimers = [];
        if (this.state.realtimeSilenceTimer) { clearTimeout(this.state.realtimeSilenceTimer); this.state.realtimeSilenceTimer = null; }
        if (this.state.soundReplyTimer) { clearTimeout(this.state.soundReplyTimer); this.state.soundReplyTimer = null; }
        const liveEl = document.getElementById('vc-speech-live');
        if (liveEl) liveEl.style.display = 'none';
        const micBtn = document.getElementById('vc-action-voice-btn');
        if (micBtn) micBtn.classList.remove('recording');

        let chat = chatObject;
        if (!chat) {
            if (currentChatType === 'private') {
                chat = db.characters.find(c => c.id === currentChatId);
            } else if (currentChatType === 'group') {
                chat = db.groups.find(g => g.id === currentChatId);
            }
        }

        if (!chat) {
            this.state.isCallActive = false;
            showToast('无法获取聊天对象信息');
            return;
        }
        this.state.currentChat = chat;

        // 环境音识别（按角色开关），不阻塞通话流程
        this.startAmbientWatch();

        if (!isIncoming) {
            const myName = chat.myName || (chat.me ? chat.me.nickname : '我');
            const targetName = chat.realName || chat.name; 
            const typeText = type === 'video' ? '视频' : '语音';
            const inviteMsg = {
                id: `msg_${Date.now()}_${Math.random()}`,
                role: 'user', 
                content: `[${myName}向${targetName}发起了${typeText}通话]`,
                timestamp: Date.now()
            };
            chat.history.push(inviteMsg);
            await saveData();
            if (typeof renderMessages === 'function') {
                renderMessages(false, true);
            }
        }

        const chatAvatarUrl = chat.avatar || '';
        const fallbackAvatar = this.state.wxVoice ? 'linear-gradient(135deg,#7b583c,#3d2b21)' : `url('https://i.postimg.cc/1zsGZ85M/Camera_1040g3k831o3b7f1bkq105oaltnigkev8gp3kia8.jpg')`;
        const avatarBg = chatAvatarUrl ? `url('${chatAvatarUrl}')` : fallbackAvatar;

        document.getElementById('vc-loading-char-avatar').style.backgroundImage = avatarBg;
        const loadBg = document.getElementById('vc-load-bg');
        if (loadBg) loadBg.style.backgroundImage = this.state.wxVoice ? 'none' : avatarBg;
        const callBg = document.getElementById('vc-call-bg');
        if (callBg) callBg.style.backgroundImage = avatarBg;
        
        // 更新加载界面名称
        const loadingNameEl = document.getElementById('vc-loading-char-name');
        if (loadingNameEl) {
            loadingNameEl.textContent = currentChatType === 'private' ? (chat.remarkName || chat.realName || chat.name) : chat.name;
        }

        document.getElementById('vc-call-avatar').style.backgroundImage = avatarBg;
        document.getElementById('vc-call-name').textContent = currentChatType === 'private' ? chat.remarkName : chat.name;

        // 插入缩小按钮 (如果不存在)
        const header = document.querySelector('.vc-call-header');
        if (header && !document.getElementById('vc-minimize-btn')) {
            const minBtn = document.createElement('button');
            minBtn.id = 'vc-minimize-btn';
            minBtn.className = 'vc-minimize-btn';
            minBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-1 9h-6c-.55 0-1-.45-1-1V5h7v7z"/></svg>`; // 简单的画中画图标
            minBtn.addEventListener('click', () => this.minimizeCall());
            header.appendChild(minBtn);
        }

        const loadingScene = document.getElementById('vc-scene-loading');
        loadingScene.classList.toggle('vc-wx-loading', !!this.state.wxVoice);
        const voiceSceneEl = document.getElementById('vc-voice-scene');
        if (voiceSceneEl) voiceSceneEl.classList.toggle('vc-wx', !!this.state.wxVoice);
        if (this.state.wxVoice) {
        const mainText = document.getElementById('vc-status-main');
        if (mainText) {
        mainText.textContent = isIncoming ? '正在接通...' : '等待对方接受邀请...';
        mainText.style.color = '#fff';
        mainText.style.opacity = 1;
        }
        this.updateWechatLoadingButtons();
        }
        loadingScene.classList.remove('vc-hidden');
        loadingScene.style.display = 'flex';
        loadingScene.style.opacity = 1;

        // 接通后角色不先开口：跳过开场白获取（不再浪费一次 AI 调用），
        // 连接动画按固定节奏走完；等用户先说话/打字后才触发回复
        await this.runConnectionSequence(Promise.resolve(null), isIncoming);
    },

    fetchInitialAiResponse: async function(chat, type, isIncoming) {
        if (typeof getCallReply !== 'function') return null;
        
        let content = '';
        if (isIncoming) {
            content = type === 'video' ? '(我接通了你的视频通话请求。)' : '(我接通了你的语音通话请求。)';
        } else {
            content = type === 'video' ? '(我向你发起了视频通话，通话已接通。)' : '(我向你发起了语音通话，通话已接通。)';
        }

        const tempContext = [{
            role: 'user',
            content: content
        }];
        
        try {
            const response = await getCallReply(chat, type, tempContext, () => {});
            return response;
        } catch (e) {
            console.error("获取AI开场白失败:", e);
            return null;
        }
    },

    runConnectionSequence: async function(aiPromise, isIncoming) {
    const mainText = document.getElementById('vc-status-main');
    const subText = document.getElementById('vc-status-sub');

    // 微信模式（C 模式）语音通话：真实微信「等待对方接受邀请...」等待页
    if (this.state.wxVoice) {
    if (!this.state.isCallActive) return;
    mainText.style.color = '#fff';
    mainText.style.opacity = 1;
    mainText.textContent = isIncoming ? '正在接通...' : '等待对方接受邀请...';
    subText.textContent = '';
    await new Promise(r => setTimeout(r, isIncoming ? 700 : 2200));
    if (!this.state.isCallActive) return;
    try {
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 300000));
    const aiResponse = await Promise.race([aiPromise, timeoutPromise]);
    this.state.initialAiResponse = aiResponse;
    } catch (e) {
    console.warn("AI开场白等待超时或失败，将使用默认开场白", e);
    }
    if (!this.state.isCallActive) return;
    this.transitionToCallScene();
    return;
    }

    if (!isIncoming) {
            if (!this.state.isCallActive) return;
            mainText.textContent = "接通中...";
            subText.textContent = "HANDSHAKE_INIT";
            mainText.style.opacity = 1;
            await new Promise(r => setTimeout(r, 1500));

            if (!this.state.isCallActive) return;
            mainText.style.opacity = 0;
            await new Promise(r => setTimeout(r, 200));
            mainText.textContent = "对方已收到邀请";
            subText.textContent = "WAITING_RESPONSE";
            mainText.style.opacity = 1;
            await new Promise(r => setTimeout(r, 1500));
        } else {
            mainText.textContent = "接通中...";
            subText.textContent = "CONNECTING...";
        }

        if (!this.state.isCallActive) return;
        mainText.style.opacity = 0;
        await new Promise(r => setTimeout(r, 200));
        mainText.textContent = "信号接通中...";
        subText.textContent = "SYNCING_PACKETS";
        mainText.style.opacity = 1;

        try {
            const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 300000));
            const aiResponse = await Promise.race([aiPromise, timeoutPromise]);
            this.state.initialAiResponse = aiResponse;
        } catch (e) {
            console.warn("AI开场白等待超时或失败，将使用默认开场白", e);
        }

        if (!this.state.isCallActive) return;
        mainText.style.opacity = 0;
        await new Promise(r => setTimeout(r, 200));
        mainText.textContent = "连接成功";
        subText.textContent = "LINK_ESTABLISHED";
        mainText.style.color = "#34c759";
        mainText.style.opacity = 1;
        
        setTimeout(() => this.transitionToCallScene(), 800);
    },

    transitionToCallScene: function() {
        if (!this.state.isCallActive) return;

        const loadingScene = document.getElementById('vc-scene-loading');
        const callScene = document.getElementById('vc-scene-call');

        // --- 语音通话：进入可爱风专属场景 ---
        if (this.state.callType === 'voice') {
            const voiceScene = document.getElementById('vc-voice-scene');
            const voiceChat = document.getElementById('vc-voice-chat');
            if (voiceChat) voiceChat.innerHTML = '';
            this.setupVoiceScene();

            // 如果在等待页点了收起，接通后继续保持悬浮窗，不自动弹出全屏
            if (this.state.isMinimized) {
                loadingScene.classList.add('vc-hidden');
                loadingScene.style.display = 'none';
                loadingScene.style.opacity = 0;
                voiceScene.classList.add('vc-hidden');
                voiceScene.style.display = 'none';
                voiceScene.style.opacity = 0;
                this.state.minimizedFromLoading = false;
                this.startTimer();
                return;
            }

            voiceScene.style.display = 'flex';
            voiceScene.classList.remove('vc-hidden');
            voiceScene.style.opacity = 1;

            requestAnimationFrame(() => {
                loadingScene.style.opacity = 0;
                setTimeout(() => {
                    loadingScene.classList.add('vc-hidden');
                    loadingScene.style.display = 'none';
                    this.startTimer();
                    // 接通后不主动说话：等用户先开口（语音或打字）
                }, 500);
            });
            return;
        }

        // 1. 先显示通话界面 (位于 loading 界面之下)
        document.getElementById('vc-chat-container').innerHTML = '';
        callScene.style.display = 'flex';
        callScene.classList.remove('vc-hidden');
        callScene.style.opacity = 1;

        // 2. 淡出 loading 界面
        // 稍微延迟以确保 DOM 更新
        requestAnimationFrame(() => {
            loadingScene.style.opacity = 0;
            
            // 3. 动画结束后清理
            setTimeout(() => {
                loadingScene.classList.add('vc-hidden');
                loadingScene.style.display = 'none';

                this.setupLivlivStage();
                this.ensureSelfView();
                this.bindSelfViewUnlock();
                this.startTimer();
                // 接通后不主动说话：等用户先开口（语音或打字）
            }, 500); // CSS transition 是 0.3s，这里给 0.5s 缓冲
        });
    },

    // --- 语音通话可爱风场景 ---

    /* 语音通话背景预设（id 存 localStorage，默认纯白） */
    VOICE_BGS: [
        { id: 'white',    label: '纯白', css: '#ffffff',  dots: 'rgba(0, 0, 0, 0.045)' },
        { id: 'pink',     label: '樱粉', css: '#fdeef4',  dots: 'rgba(214, 140, 170, 0.12)' },
        { id: 'mint',     label: '薄荷', css: '#eaf7f0',  dots: 'rgba(90, 180, 140, 0.12)' },
        { id: 'blue',     label: '雾蓝', css: '#edf3fb',  dots: 'rgba(110, 150, 200, 0.12)' },
        { id: 'lavender', label: '香芋', css: '#f3eefb',  dots: 'rgba(150, 120, 200, 0.12)' },
        { id: 'cream',    label: '奶黄', css: '#fdf6e8',  dots: 'rgba(200, 160, 90, 0.12)' },
        { id: 'dark',     label: '暗夜', css: '#2b2b31',  dots: 'rgba(255, 255, 255, 0.06)' },
        { id: 'plain',    label: '无波点', css: '#ffffff', dots: 'transparent' }
    ],

    setupVoiceScene: function() {
    const chat = this.state.currentChat;
    if (!chat) return;
    const voiceScene = document.getElementById('vc-voice-scene');
    if (voiceScene) voiceScene.classList.toggle('vc-wx', !!this.state.wxVoice);
    const minBtn = document.getElementById('vc-voice-min-btn');
    if (minBtn) {
    if (!minBtn.dataset.origHtml) minBtn.dataset.origHtml = minBtn.innerHTML;
    minBtn.innerHTML = this.state.wxVoice
    ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>'
    : minBtn.dataset.origHtml;
    }
    const bgModal = document.getElementById('vc-voice-bg-modal');
    if (bgModal) {
    bgModal.classList.toggle('vc-wx', !!this.state.wxVoice);
    const title = bgModal.querySelector('.vc-type-title');
    if (title) {
    if (!title.dataset.origText) title.dataset.origText = title.textContent;
    title.textContent = this.state.wxVoice ? '通话设置' : title.dataset.origText;
    }
    }
        const charAvatarUrl = chat.avatar || '';
        const charAvatar = document.getElementById('vc-voice-char-avatar');
        if (charAvatar) charAvatar.style.backgroundImage = charAvatarUrl ? `url('${charAvatarUrl}')` : (this.state.wxVoice ? 'linear-gradient(135deg,#7b583c,#3d2b21)' : `url('https://i.postimg.cc/1zsGZ85M/Camera_1040g3k831o3b7f1bkq105oaltnigkev8gp3kia8.jpg')`);
        const myAvatar = document.getElementById('vc-voice-my-avatar');
        if (myAvatar) myAvatar.style.backgroundImage = chat.myAvatar ? `url('${chat.myAvatar}')` : 'none';
        const nameEl = document.getElementById('vc-voice-name');
        if (nameEl) nameEl.textContent = currentChatType === 'private' ? (chat.remarkName || chat.realName || chat.name) : chat.name;
        if (this.state.wxVoice) this.applyWechatVoiceBg();
        else this.applyVoiceBg(localStorage.getItem('mie_voice_call_bg') || 'white');
        this.updateVoiceStatus();
        this.updateWechatVoiceButtons();
        },

    applyVoiceBg: function(id) {
    const bg = this.VOICE_BGS.find(b => b.id === id) || this.VOICE_BGS[0];
    if (this.state.wxVoice) {
    this.applyWechatVoiceBg();
    this.state.voiceBg = bg.id;
    return;
    }
    const el = document.getElementById('vc-voice-bg');
        if (el) {
            el.style.backgroundColor = bg.css;
            el.style.backgroundImage = `radial-gradient(${bg.dots} 1.3px, transparent 1.3px)`;
        }
        this.state.voiceBg = bg.id;
        },

        // 微信模式语音通话：纯 CSS 渐变深色背景（不使用图片素材）
        applyWechatVoiceBg: function() {
        const el = document.getElementById('vc-voice-bg');
        if (el) {
        el.style.backgroundColor = '#141114';
        el.style.backgroundImage = 'none';
        }
        },

        // 微信模式语音通话：底部 麦克风 / 挂断 / 扬声器 文案与图标状态
        updateWechatVoiceButtons: function() {
        const scene = document.getElementById('vc-voice-scene');
        if (!scene || !scene.classList.contains('vc-wx')) return;
        const micBtn = document.getElementById('vc-voice-mute-btn');
        if (micBtn) {
        const on = this.state.wxMicOn !== false;
        micBtn.classList.toggle('vcv-mic-off', !on);
        const lbl = micBtn.querySelector('.vcv-wx-label');
        if (lbl) lbl.textContent = on ? '麦克风已开' : '麦克风已关';
        }
        const spkBtn = document.getElementById('vc-voice-done-btn');
        if (spkBtn) {
        const on = !!this.state.wxSpeakerOn;
        spkBtn.classList.toggle('vcv-spk-on', on);
        const lbl = spkBtn.querySelector('.vcv-wx-label');
        if (lbl) lbl.textContent = on ? '扬声器已开' : '扬声器已关';
        }
        },

        // 微信模式语音通话：等待页底部 麦克风 / 取消 / 扬声器 状态
        updateWechatLoadingButtons: function() {
        const loadScene = document.getElementById('vc-scene-loading');
        if (!loadScene || !loadScene.classList.contains('vc-wx-loading')) return;
        const micBtn = document.getElementById('vc-wx-load-mic');
        if (micBtn) {
        const on = this.state.wxWaitMicOn !== false;
        micBtn.classList.toggle('is-off', !on);
        const lbl = micBtn.querySelector('.vc-wx-ctl-label');
        if (lbl) lbl.textContent = on ? '麦克风已开' : '麦克风已关';
        }
        const spkBtn = document.getElementById('vc-wx-load-spk');
        if (spkBtn) {
        const on = !!this.state.wxSpeakerOn;
        spkBtn.classList.toggle('is-on', on);
        spkBtn.classList.toggle('is-off', !on);
        const lbl = spkBtn.querySelector('.vc-wx-ctl-label');
        if (lbl) lbl.textContent = on ? '扬声器已开' : '扬声器已关';
        }
        },

        showVoiceBgModal: function() {
        const modal = document.getElementById('vc-voice-bg-modal');
        const list = document.getElementById('vc-voice-bg-list');
        if (!modal || !list) return;
        // 实时通话开关
        const rtToggle = document.getElementById('vcv-realtime-toggle');
        if (rtToggle) {
            rtToggle.classList.toggle('on', !!this.state.realtimeMode);
            rtToggle.onclick = () => {
                this.state.realtimeMode = !this.state.realtimeMode;
                localStorage.setItem('mie_call_realtime', this.state.realtimeMode ? '1' : '0');
                rtToggle.classList.toggle('on', this.state.realtimeMode);
                if (!this.state.realtimeMode) {
                    // 关闭设置：本轮说完不再自动续听/自动回复
                    this.state.realtimeActive = false;
                    this.state.realtimeAutoReply = false;
                    this.clearRealtimeSilence();
                    this.exitNightWatch();
                } else if (this.state.isCallActive && this.state.isListening) {
                    // 正在听的时候打开实时：立刻进入实时会话，别等用户再按一次麦
                    this.state.realtimeActive = true;
                    this.armRealtimeSilence();
                    this.armNightWatch();
                }
            };
        }
        // 通话录音开关：开启后把用户麦克风录音 + 角色语音存进通话记录
        const recToggle = document.getElementById('vcv-record-toggle');
        if (recToggle) {
            recToggle.classList.toggle('on', !!this.state.recordEnabled);
            recToggle.onclick = () => {
                this.state.recordEnabled = !this.state.recordEnabled;
                localStorage.setItem('mie_call_record', this.state.recordEnabled ? '1' : '0');
                recToggle.classList.toggle('on', this.state.recordEnabled);
                showToast(this.state.recordEnabled ? '通话录音已开启' : '通话录音已关闭');
            };
        }
        list.innerHTML = '';
        this.VOICE_BGS.forEach(bg => {
            const item = document.createElement('div');
            item.className = 'vcv-bg-item' + (this.state.voiceBg === bg.id ? ' active' : '');
            item.title = bg.label;
            item.style.backgroundColor = bg.css;
            if (bg.dots !== 'transparent') {
                item.style.backgroundImage = `radial-gradient(${bg.dots} 1.3px, transparent 1.3px)`;
                item.style.backgroundSize = '8px 8px';
            }
            item.addEventListener('click', () => {
                this.applyVoiceBg(bg.id);
                localStorage.setItem('mie_voice_call_bg', bg.id);
                list.querySelectorAll('.vcv-bg-item').forEach(x => x.classList.remove('active'));
                item.classList.add('active');
            });
            list.appendChild(item);
        });
        modal.style.display = 'flex';
        modal.offsetHeight;
        modal.classList.add('visible');
    },

    openVoiceInput: function() {
        const overlay = document.getElementById('vc-voice-input-overlay');
        const input = document.getElementById('vc-voice-input-text');
        if (!overlay || !input) return;
        overlay.style.display = 'flex';
        const chatArea = document.getElementById('vc-voice-chat');
        if (chatArea) setTimeout(() => chatArea.scrollTo({ top: chatArea.scrollHeight, behavior: 'smooth' }), 50);
        input.focus();
    },

    /* 状态行：listening to you / listening... / night watch... / speaking... */
    updateVoiceStatus: function() {
        const el = document.getElementById('vc-voice-status');
        if (!el || this.state.callType !== 'voice') return;
        if (this.state.isListening) el.textContent = this.state.nightWatch ? 'night watch...' : 'listening...';
        else if (this.state.isGenerating || this.state.isAiSpeaking || this.state.ttsBusy > 0) el.textContent = 'speaking...';
        else if (this.state.realtimeActive || this.state.pendingAiTimers > 0) el.textContent = 'listening...';
        else el.textContent = this.state.realtimeMode ? 'mic off' : 'tap mic to talk';
        this.updateWechatVoiceButtons();
        },

    // --- LivLiv 形象与自视图（语音通话） ---

    setupLivlivStage: function() {
        const stage = document.getElementById('vc-livliv-stage');
        if (!stage) return;
        // 平时保持原样：舞台默认隐藏，只在 AI 说话时由 LivlivCall.showStage() 显示
        stage.style.display = 'none';
        stage.classList.remove('on');
        // 人物显示只在视频通话启用（语音通话走可爱风专属场景，只说话）
        if (this.state.callType !== 'video') return;
        const chat = this.state.currentChat;
        const modelId = (chat && chat.livlivCharacter) || 'k01';
        const canvas = document.getElementById('vc-livliv-canvas');
        if (window.LivlivCall && canvas) {
            window.LivlivCall.mount(canvas, modelId).then((ok) => {
                if (!ok) return;
                // TTS 播放接管：角色开口 + 口型同步
                if (window.MinimaxVoice) window.MinimaxVoice.setPlaybackHook((blob) => window.LivlivCall.playBlobHook(blob));
            });
        }
    },

    ensureSelfView: function() {
        // 恢复原样：默认不显示右上角小窗；只在用户开启摄像头时才出现（见 toggleSelfCamera）
        const selfView = document.getElementById('vc-self-view');
        if (selfView) {
            const video = selfView.querySelector('video');
            if (video) { const s = video.srcObject; if (s) s.getTracks().forEach(t => t.stop()); video.srcObject = null; }
            selfView.remove();
        }
        window.LivlivCall && window.LivlivCall.stopCamera();
    },

    /* 首次点击通话页时解锁 WebAudio（TTS 口型播放需要 AudioContext 处于 running） */
    bindSelfViewUnlock: function() {
        if (this._unlockBound) return;
        this._unlockBound = true;
        const callScene = document.getElementById('vc-scene-call');
        if (callScene && window.LivlivCall) {
            callScene.addEventListener('pointerdown', () => window.LivlivCall.unlock(), { passive: true });
        }
        if (callScene && window.MinimaxVoice && window.MinimaxVoice.unlockStreamAudio) {
            callScene.addEventListener('pointerdown', () => window.MinimaxVoice.unlockStreamAudio(), { passive: true });
        }
    },

    toggleSelfCamera: async function(on) {
        let selfView = document.getElementById('vc-self-view');
        const callScene = document.getElementById('vc-scene-call');
        if (on) {
            if (!window.LivlivCall || !callScene) return false;
            const stream = await window.LivlivCall.startCamera();
            if (!stream) { showToast('无法访问摄像头'); return false; }
            if (!selfView) {
                selfView = document.createElement('div');
                selfView.id = 'vc-self-view';
                selfView.innerHTML = '<video autoplay playsinline muted></video>';
                callScene.appendChild(selfView);
            }
            const video = selfView.querySelector('video');
            video.srcObject = stream;
            video.style.display = 'block';
            selfView.classList.add('vc-cam-on');
            video.play().catch(() => {});
            return true;
        } else {
            window.LivlivCall && window.LivlivCall.stopCamera();
            if (selfView) {
                const video = selfView.querySelector('video');
                if (video) { const s = video.srcObject; if (s) s.getTracks().forEach(t => t.stop()); video.srcObject = null; }
                selfView.remove();
            }
            return true;
        }
    },

    startTimer: function() {
        const timerEl = document.getElementById('vc-call-timer');
        const floatTimerEl = document.getElementById('vc-float-timer');
        const voiceTimerEl = document.getElementById('vc-voice-timer');

        this.state.seconds = 0;
        const updateTime = () => {
            const h = Math.floor(this.state.seconds / 3600).toString().padStart(2, '0');
            const m = Math.floor((this.state.seconds % 3600) / 60).toString().padStart(2, '0');
            const s = (this.state.seconds % 60).toString().padStart(2, '0');
            const timeStr = `${h}:${m}:${s}`;

            if (timerEl) timerEl.textContent = timeStr;
            if (floatTimerEl) floatTimerEl.textContent = `${m}:${s}`; // 悬浮窗只显示分秒，节省空间
            if (voiceTimerEl) voiceTimerEl.textContent = `${m}:${s}`; // 语音通话可爱风计时胶囊
        };
        
        updateTime();
        
        this.state.timerInterval = setInterval(() => {
            this.state.seconds++;
            updateTime();
        }, 1000);
    },

    sendInitialMessage: function() {
        const chat = this.state.currentChat;
        const name = currentChatType === 'private' ? chat.remarkName : chat.name;
        
        if (this.state.initialAiResponse) {
            this.parseAndAddAiResponse(this.state.initialAiResponse);
        } else {
            if (this.state.callType === 'video') {
                setTimeout(() => {
                    this.addMessage('ai', 'visual', `[ 镜头微微晃动，${name} 似乎正在调整角度 ]`);
                }, 500);
                setTimeout(() => {
                    this.addMessage('ai', 'voice', `“……信号这下稳定了吗？让我看看你。”`);
                }, 1500);
            } else {
                setTimeout(() => {
                    this.addMessage('ai', 'voice', `“喂？听得到吗？”`);
                }, 1000);
            }
        }
    },

    parseAndAddAiResponse: function(fullText) {
        const regex = /\[(.*?)[：:]([\s\S]+?)\]/g;
        let match;
        let delay = 500;

        while ((match = regex.exec(fullText)) !== null) {
            const tag = match[1];
            const content = match[2].trim();
            const msgType = (tag.includes('画面') || tag.includes('环境') || tag.includes('动作')) ? 'visual' : 'voice';

            this.state.pendingAiTimers++;
            const timerId = setTimeout(() => {
                this.state.aiTimers = (this.state.aiTimers || []).filter(id => id !== timerId);
                if (!this.state.isCallActive) {
                    this.state.pendingAiTimers = Math.max(0, this.state.pendingAiTimers - 1);
                    return;
                }
                const idx = this.addMessage('ai', msgType, content);
                this.maybeSpeakAiMessage(idx, msgType, content);
                this.state.pendingAiTimers = Math.max(0, this.state.pendingAiTimers - 1);
                if (this.state.pendingAiTimers === 0) this.maybeResumeRealtime();
                this.updateVoiceStatus();
            }, delay);
            this.state.aiTimers.push(timerId);

            delay += 2000;
        }
    },

    addMessage: function(who, type, content) {
        const index = this.state.currentCallContext.length;

        // --- 语音通话：可爱风气泡（独立场景） ---
        if (this.state.callType === 'voice') {
            const container = document.getElementById('vc-voice-chat');
            if (container) {
                const msgDiv = document.createElement('div');
                if (type === 'sound') {
                    msgDiv.className = 'vcv-msg sound';
                    msgDiv.innerHTML = `<svg viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="6" width="2.5" height="4" rx="1"/><rect x="6.75" y="3" width="2.5" height="10" rx="1"/><rect x="11.5" y="6" width="2.5" height="4" rx="1"/></svg><span>${content}</span>`;
                } else if (who === 'user') {
                    msgDiv.className = 'vcv-msg user';
                    msgDiv.textContent = content;
                } else {
                    msgDiv.className = 'vcv-msg ai';
                    // 双语解析：原文「译文」 / 原文(译文)
                    let display = content, trans = null;
                    const bm = content.match(/^(.+?)「(.+?)」$/);
                    const pm = bm ? null : content.match(/^(.+?)[\(（](.+?)[\)）]$/);
                    if (bm) { display = bm[1]; trans = bm[2]; }
                    else if (pm) { display = pm[1]; trans = pm[2]; }
                    msgDiv.innerHTML = display + (trans ? `<div class="vcv-msg-trans">${trans}</div>` : '');
                }
                container.appendChild(msgDiv);
                container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }
            if (who === 'ai') this.state.soundCount = 0;
            this.state.currentCallContext.push({
                role: who, type: type, content: content, timestamp: Date.now()
            });
            this.updateVoiceStatus();
            if (who === 'ai' && !this.state.isListening) this.maybeResumeRealtime();
            return index;
        }

        const container = document.getElementById('vc-chat-container');
        const msgDiv = document.createElement('div');
        msgDiv.className = `vc-msg-row ${who}`;

        // 存储索引以便后续操作
        msgDiv.dataset.index = index;

        if (type === 'sound') {
            // 环境音提示：只做展示，永远不进入语音合成
            msgDiv.className = 'vc-msg-row sound';
            msgDiv.innerHTML = `
                <div class="vc-sound-hint">
                    <svg viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="6" width="2.5" height="4" rx="1"/><rect x="6.75" y="3" width="2.5" height="10" rx="1"/><rect x="11.5" y="6" width="2.5" height="4" rx="1"/></svg>
                    <span>${content}</span>
                </div>
            `;
        } else if (type === 'visual') {
            msgDiv.innerHTML = `
                <div class="vc-deco-line"></div>
                <div class="vc-text-visual ${who}">${content}</div>
            `;
        } else {
            // AI 台词 → LivLiv 角色表情/动作联动
            if (who === 'ai' && window.LivlivCall) window.LivlivCall.react(content);
            // --- 双语解析逻辑 ---
            let displayContent = content;
            let translation = null;
            
            // 尝试匹配双语格式：原文「译文」 或 原文(译文)
            // 优先匹配「」
            const bracketMatch = content.match(/^(.+?)「(.+?)」$/);
            if (bracketMatch) {
                displayContent = bracketMatch[1];
                translation = bracketMatch[2];
            } else {
                // 尝试匹配 () 或 （）
                const parenMatch = content.match(/^(.+?)[\(（](.+?)[\)）]$/);
                if (parenMatch) {
                    displayContent = parenMatch[1];
                    translation = parenMatch[2];
                }
            }

            if (translation) {
                msgDiv.innerHTML = `
                    <div class="vc-text-voice ${who}">
                        <span class="vc-voice-origin">${displayContent}</span>
                        <div class="vc-voice-trans">${translation}</div>
                    </div>
                `;
            } else {
                msgDiv.innerHTML = `
                    <div class="vc-text-voice ${who}">${content}</div>
                `;
            }
        }
        
        // 绑定长按事件
        let pressTimer;
        const startPress = (e) => {
            // 忽略多点触控
            if (e.touches && e.touches.length > 1) return;
            
            pressTimer = setTimeout(() => {
                if (typeof navigator.vibrate === 'function') navigator.vibrate(50);
                const clientX = e.touches ? e.touches[0].clientX : e.clientX;
                const clientY = e.touches ? e.touches[0].clientY : e.clientY;
                this.showContextMenu(clientX, clientY, index);
            }, 1000); // 1秒长按
        };

        const cancelPress = () => {
            if (pressTimer) clearTimeout(pressTimer);
        };

        msgDiv.addEventListener('mousedown', startPress);
        msgDiv.addEventListener('touchstart', startPress, { passive: true });
        
        msgDiv.addEventListener('mouseup', cancelPress);
        msgDiv.addEventListener('mouseleave', cancelPress);
        msgDiv.addEventListener('touchend', cancelPress);
        msgDiv.addEventListener('touchmove', cancelPress);

        container.appendChild(msgDiv);
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });

        if (who === 'ai') this.state.soundCount = 0; // AI开口即开启新一轮提示额度

        this.state.currentCallContext.push({
            role: who,
            type: type,
            content: content,
            timestamp: Date.now()
        });
        return index;
    },

    showContextMenu: function(x, y, messageIndex) {
        // 移除已存在的菜单
        const existingMenu = document.getElementById('vc-context-menu');
        if (existingMenu) existingMenu.remove();

        const menu = document.createElement('div');
        menu.id = 'vc-context-menu';
        menu.className = 'vc-context-menu';
        
        const regenerateBtn = document.createElement('div');
        regenerateBtn.className = 'vc-context-item';
        regenerateBtn.textContent = '重回';
        regenerateBtn.onclick = () => {
            this.handleRegenerate();
            menu.remove();
        };
        
        menu.appendChild(regenerateBtn);
        document.body.appendChild(menu);

        // 计算位置 (确保不溢出屏幕)
        const rect = menu.getBoundingClientRect();
        let top = y - rect.height - 10;
        let left = x - rect.width / 2;
        
        if (top < 10) top = y + 10;
        if (left < 10) left = 10;
        if (left + rect.width > window.innerWidth - 10) left = window.innerWidth - rect.width - 10;
        
        menu.style.top = top + 'px';
        menu.style.left = left + 'px';
        menu.classList.add('visible');

        // 点击外部关闭
        const closeMenu = (e) => {
            if (!menu.contains(e.target)) {
                menu.remove();
                document.removeEventListener('click', closeMenu);
            }
        };
        // 延迟绑定以避免立即触发
        setTimeout(() => document.addEventListener('click', closeMenu), 0);
    },

    handleRegenerate: function() {
        if (this.state.isGenerating) {
            showToast("正在生成中，请稍候...");
            return;
        }

        // 1. 找到最后一条 User 消息的索引
        let lastUserIndex = -1;
        for (let i = this.state.currentCallContext.length - 1; i >= 0; i--) {
            if (this.state.currentCallContext[i].role === 'user') {
                lastUserIndex = i;
                break;
            }
        }

        // 如果没有 User 消息（例如刚开始），或者最后一条就是 User 消息（还没 AI 回复），
        // 这种情况下“重回”可能意味着重新触发 AI 对开场白的回复，或者对最后一条 User 消息的回复。
        // 逻辑：删除 lastUserIndex 之后的所有 AI 消息。
        
        // 如果 lastUserIndex 是 -1 (全是 AI 消息，比如开场白)，则删除所有 AI 消息并重新获取开场白？
        // 或者保留开场白？通常“重回”是针对交互。
        // 假设至少有一条 User 消息或者我们想重生成开场白。
        
        let startIndexToDelete = lastUserIndex + 1;
        
        // 如果最后一条就是 User 消息，说明没有 AI 回复可撤回，直接触发生成即可
        if (startIndexToDelete >= this.state.currentCallContext.length) {
            this.triggerAiReply();
            return;
        }

        // 2. 删除数据
        this.state.currentCallContext.splice(startIndexToDelete);

        // 3. 删除 DOM
        const container = document.getElementById('vc-chat-container');
        const msgs = container.querySelectorAll('.vc-msg-row');
        for (let i = startIndexToDelete; i < msgs.length; i++) {
            if (msgs[i]) msgs[i].remove();
        }

        // 4. 重新触发生成
        this.triggerAiReply();
    },

    /* 把流式生成的台词按 [画面/环境/动作/声音：内容] 实时切成块；括号、冒号被网络切成两半也能等齐再发 */
    createCallReplyParser: function(onBlock) {
        let buf = '';
        let emittedAny = false;
        const emitBlock = (tag, content) => {
            const t = String(tag || '').trim();
            const c = String(content || '').trim();
            if (!c) return;
            emittedAny = true;
            onBlock(t, c);
        };
        const drain = (final) => {
            while (true) {
                const start = buf.indexOf('[');
                if (start === -1) {
                    if (final) {
                        const leftover = buf.trim();
                        buf = '';
                        if (leftover && !emittedAny) emitBlock('声音', leftover);
                    } else if (buf.length > 400) {
                        buf = buf.slice(-1); // 括号外的散字不缓存太多
                    }
                    return;
                }
                if (start > 0) buf = buf.slice(start);
                const rest = buf.slice(1);
                const sepM = rest.match(/[：:]/);
                if (!sepM) {
                    if (final) { const t = rest.trim(); buf = ''; if (t && !emittedAny) emitBlock('声音', t); }
                    return;
                }
                const sep = sepM.index;
                const close = rest.indexOf(']', sep + 1);
                if (close === -1) {
                    if (final) {
                        const tag = rest.slice(0, sep);
                        const content = rest.slice(sep + 1);
                        buf = '';
                        emitBlock(tag, content);
                    }
                    return;
                }
                const tag = rest.slice(0, sep);
                const content = rest.slice(sep + 1, close);
                buf = rest.slice(close + 1);
                emitBlock(tag, content);
            }
        };
        return {
            feed: (delta) => { if (delta) { buf += String(delta); drain(false); } },
            finish: () => { drain(true); }
        };
    },

    queueStreamSpeech: function(index, msgType, content) {
        const chat = this.state.currentChat;
        if (!chat || msgType !== 'voice' || !content) return;
        const session = this.state.streamSession;
        if (!session) { this.maybeSpeakAiMessage(index, msgType, content); return; }
        if (chat.charCallVoice && window.MinimaxVoice) {
            this.state.ttsBusy++;
            this.updateVoiceStatus();
            if (window.AmbientSoundWatch) AmbientSoundWatch.pause(true);
            const k = session.enqueue(content, {
                index: index,
                capture: !!(this.state.recordEnabled && this.state.callRecordId)
            });
            if (k == null) {
                this.state.ttsBusy = Math.max(0, this.state.ttsBusy - 1);
                this.updateVoiceStatus();
            }
        } else if (this.state.recordEnabled && this.state.callRecordId && window.MinimaxVoice) {
            // 角色不开口但开了录音：静默合成，只存进通话记录（和旧逻辑一致）
            window.MinimaxVoice.synthBytes(content, chat.id)
                .then(blob => this.saveAiAudio(index, blob))
                .catch(e => console.warn('通话录音合成失败:', e));
        }
    },

    handleStreamVoiceEvent: function(ev, turnId) {
        if (turnId !== this.state.streamTurnId) return;
        const unit = ev.unit || {};
        if (ev.type === 'end') {
            if (unit.meta && typeof unit.meta.index === 'number') {
                if (ev.blob) { try { this.saveAiAudio(unit.meta.index, ev.blob); } catch (e) {} }
                this.state.ttsBusy = Math.max(0, this.state.ttsBusy - 1);
                this.updateVoiceStatus();
                if (this.state.ttsBusy <= 0 && this.state.isCallActive && window.AmbientSoundWatch) AmbientSoundWatch.pause(false);
                if (this.state.ttsBusy <= 0) this.maybeResumeRealtime();
            }
        } else if (ev.type === 'error') {
            console.warn('流式语音生成失败:', ev.error);
            if (this._streamErrTurn !== turnId) {
                this._streamErrTurn = turnId;
                showToast('语音生成失败：' + ((ev.error && ev.error.message) || '未知错误'));
            }
        }
    },

    triggerAiReply: async function() {
        if (!this.state.isCallActive) return;
        // 1. 检查是否正在生成 (优先提示)
        if (this.state.isGenerating) {
            showToast("信号正在传输中...");
            return;
        }

        // 2. 检查是否正在说话
        if (this.state.isAiSpeaking) {
            showToast("对方正在说话...");
            return;
        }

        // 角色开口 = 离开守夜
        this.exitNightWatch();

        this.state.isGenerating = true;
        this.state.isAiSpeaking = true; // 同时也标记为 speaking 以防其他操作干扰
        
        const avatar = document.getElementById('vc-call-avatar');
        
        // 点击反馈动画
        avatar.style.transform = "scale(0.95)";
        setTimeout(() => avatar.style.transform = "scale(1)", 150);
        
        // 添加处理中状态样式 (视觉反馈)
        avatar.classList.add('processing');

        let activeSession = null;
        let streamTurn = 0;
        try {
            if (typeof getCallReply === 'function') {
                const chat = this.state.currentChat;
                const canStream = this.state.callType === 'voice' && !!chat &&
                    window.MinimaxVoice && typeof window.MinimaxVoice.createStreamPlayer === 'function' &&
                    typeof window.MinimaxVoice.canStreamVoice === 'function' &&
                    window.MinimaxVoice.canStreamVoice(chat.id);
                if (canStream) {
                    streamTurn = ++this.state.streamTurnId;
                    if (this._streamErrTurn !== streamTurn) this._streamErrTurn = null;
                    let gotChunk = false;
                    const parser = this.createCallReplyParser((tag, content) => {
                        if (streamTurn !== this.state.streamTurnId || !this.state.isCallActive) return;
                        const msgType = (tag.includes('画面') || tag.includes('环境') || tag.includes('动作')) ? 'visual' : 'voice';
                        const idx = this.addMessage('ai', msgType, content);
                        this.queueStreamSpeech(idx, msgType, content);
                    });
                    const session = window.MinimaxVoice.createStreamPlayer({
                        characterId: chat.id,
                        onEvent: (ev) => this.handleStreamVoiceEvent(ev, streamTurn)
                    });
                    activeSession = session;
                    this.state.streamSession = session;
                    const returned = await getCallReply(chat, this.state.callType, this.state.currentCallContext, (chunk) => {
                        if (streamTurn !== this.state.streamTurnId || !this.state.isCallActive) return;
                        if (chunk) { gotChunk = true; parser.feed(chunk); }
                    });
                    if (streamTurn === this.state.streamTurnId && this.state.isCallActive) {
                        if (!gotChunk && returned) parser.feed(returned);
                        parser.finish();
                        await session.finish(); // 等最后一句真正播完，才允许继续听/进入守夜
                    }
                } else {
                    let fullText = "";
                    await getCallReply(chat, this.state.callType, this.state.currentCallContext, (chunk) => {
                        fullText += chunk;
                    });
                    if (fullText) {
                        this.parseAndAddAiResponse(fullText);
                    }
                }
            }
        } catch (e) {
            console.error("AI Reply Error:", e);
            if (activeSession) {
                try { activeSession.cancel(); } catch (_) {}
                if (this.state.streamSession === activeSession) this.state.streamSession = null;
                this.state.ttsBusy = 0;
                if (this.state.isCallActive && window.AmbientSoundWatch) AmbientSoundWatch.pause(false);
            }
            showToast("信号连接失败");
        } finally {
            // 移除处理中状态样式
            if (avatar) avatar.classList.remove('processing');
            if (activeSession && this.state.streamSession === activeSession) {
                this.state.streamSession = null;
            }
            this.state.isGenerating = false;
            this.state.isAiSpeaking = false;
            this.updateVoiceStatus();
            this.maybeResumeRealtime();
        }
    },

    sendUserAction: async function(text, audioBlob = null) {
        if (!text) return;

        const parts = text.split(/([（\(].*?[）\)])/g);
        let lastVoiceIndex = -1;

        for (const part of parts) {
            if (!part.trim()) continue;

            const visualMatch = part.match(/^[（\(](.*?)[）\)]$/);

            if (visualMatch) {
                this.addMessage('user', 'visual', visualMatch[1].trim());
            } else {
                lastVoiceIndex = this.addMessage('user', 'voice', part.trim());
            }
        }

        // 通话录音开着时，把本次说话录音挂到最后一条语音消息，随通话记录保存
        if (audioBlob && lastVoiceIndex >= 0 && this.state.recordEnabled && this.state.callRecordId && window.CallAudioStore) {
            const audioId = this.state.callRecordId + ':' + lastVoiceIndex;
            await window.CallAudioStore.put(audioId, audioBlob, this.state.callRecordId);
            this.state.currentCallContext[lastVoiceIndex].audioId = audioId;
        }
    },

    // --- 点击说话（语音识别 + 录音） ---

    initCallSpeech: function() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) return null;
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = localStorage.getItem('voice_lang') || 'zh-CN';
        rec.onresult = (event) => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const t = event.results[i][0].transcript;
                if (event.results[i].isFinal) this.state.speechFinal += t;
                else interim += t;
            }
            const liveText = document.getElementById('vc-speech-live-text');
            if (liveText) liveText.textContent = (this.state.speechFinal + interim) || '聆听中...';
            this.state.speechInterim = interim;
            if (this.state.realtimeActive) this.armRealtimeSilence();
            // 守夜里听到你说话 = 唤回
            if ((this.state.speechFinal || interim).trim()) this.exitNightWatch();
        };
        rec.onerror = (event) => {
            console.warn('通话语音识别错误:', event.error);
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                showToast('麦克风不可用，试试打字吧');
                this.stopListening(false);
                this.openVoiceInput();
            }
        };
        rec.onend = () => {
            if (this.state.isListening) {
                // iOS 说完一段会自动断开，仍在聆听则重启
                try {
                    rec.start();
                } catch (e) {
                    // 上一次 stop 还没彻底结束，稍等一下再试，别把麦克风静默卡死
                    setTimeout(() => {
                        if (this.state.isListening && this.state.isCallActive) {
                            try { rec.start(); } catch (e2) {}
                        }
                    }, 200);
                }
                return;
            }
            if (this.state.pendingSendAfterStop) {
                this.state.pendingSendAfterStop = false;
                this.finalizeUserUtterance();
            }
            if (this.state.pendingStartListening) {
                this.state.pendingStartListening = false;
                if (this.state.isCallActive && !this.state.isListening) this.startListening();
            }
        };
        return rec;
    },

    toggleListening: function() {
        if (this.state.realtimeMode) {
            // 实时模式：判断「会话是否开着」而不是「此刻识别是否在跑」。
            // 角色说话期间 isListening 是 false，但会话还开着——这时按麦克风应该是「暂停/关麦」，不能再开一轮识别。
            if (this.state.realtimeActive) {
                this.state.realtimeActive = false;
                this.state.realtimeAutoReply = false;
                this.clearRealtimeSilence();
                this.exitNightWatch();
                if (this.state.isListening) this.stopListening(true);
                else this.stopListening(false);
            } else {
                this.state.realtimeActive = true;
                this.startListening();
            }
            return;
        }
        if (this.state.isListening) {
            // 普通模式：手动说完，发送并让角色回复
            this.state.realtimeAutoReply = true;
            this.stopListening(true);
        } else {
            this.startListening();
        }
    },

    // --- 实时通话：说完停顿自动回复，角色说完自动续听，关麦克风暂停 ---

    armRealtimeSilence: function() {
        this.clearRealtimeSilence();
        this.state.realtimeSilenceTimer = setTimeout(() => this.realtimeFlush(), 1700);
    },

    clearRealtimeSilence: function() {
        if (this.state.realtimeSilenceTimer) {
            clearTimeout(this.state.realtimeSilenceTimer);
            this.state.realtimeSilenceTimer = null;
        }
    },

    // 静音超时：把这段话发出去并让角色回复
    realtimeFlush: function() {
        this.state.realtimeSilenceTimer = null;
        if (!this.state.isCallActive || !this.state.realtimeActive || !this.state.isListening) return;
        if (this.state.isGenerating || this.state.isAiSpeaking || this.state.ttsBusy > 0 || this.state.pendingAiTimers > 0) {
            // 角色还在说：先别抢话，等它说完再检查（不重新计时会把这段话永远晾着）
            this.armRealtimeSilence();
            return;
        }
        const text = ((this.state.speechFinal || '') + (this.state.speechInterim || '')).trim();
        if (!text) {
            // 还没说话，继续等
            this.armRealtimeSilence();
            return;
        }
        this.state.realtimeAutoReply = true;
        this.stopListening(true);
    },

    // 角色说完（生成+语音播放都结束）后，实时会话自动重新开始聆听
    maybeResumeRealtime: function() {
        if (!this.state.isCallActive || !this.state.realtimeActive || this.state.isListening) return;
        if (this.state.isGenerating || this.state.isAiSpeaking || this.state.ttsBusy > 0 || this.state.pendingAiTimers > 0) return;
        if (this._resumeTimer) clearTimeout(this._resumeTimer);
        this._resumeTimer = setTimeout(() => {
            this._resumeTimer = null;
            if (this.state.isCallActive && this.state.realtimeActive &&
                !this.state.isListening && !this.state.isGenerating &&
                !this.state.isAiSpeaking && this.state.ttsBusy <= 0 && this.state.pendingAiTimers <= 0) {
                this.startListening();
            }
        }, 600);
    },

    startListening: function() {
        if (this.state.isListening) return;
        // 角色正在说话/生成：别开麦（会把自己的声音当用户输入），实时模式等它说完会自动续听
        if (this.state.isGenerating || this.state.isAiSpeaking || this.state.ttsBusy > 0 || this.state.pendingAiTimers > 0) {
            this.updateVoiceStatus();
            if (!this.state.realtimeMode) showToast('对方正在说话...');
            return;
        }
        // 上一句话还在等最终识别结果就要重新开麦：先把它发出去，别把上一句吞了
        if (this.state.pendingSendAfterStop) {
            this.state.pendingSendAfterStop = false;
            this.finalizeUserUtterance();
        }
        if (!this.state.speechRec) {
            this.state.speechRec = this.initCallSpeech();
            if (!this.state.speechRec) {
                // IPA（WKWebView file://）等环境没有语音识别 API：引导打字，别让用户卡死
                this.state.realtimeActive = false;
                showToast('这个环境用不了麦克风说话，试试打字吧');
                this.openVoiceInput();
                return;
            }
        }
        this.state.speechFinal = '';
        this.state.pendingStartListening = false;
        const live = document.getElementById('vc-speech-live');
        const liveText = document.getElementById('vc-speech-live-text');
        if (live) live.style.display = 'flex';
        if (liveText) liveText.textContent = '聆听中...';
        const btn = document.getElementById('vc-action-voice-btn');
        if (btn) btn.classList.add('recording');
        const vMuteBtn = document.getElementById('vc-voice-mute-btn');
        if (vMuteBtn) vMuteBtn.querySelector('.vcv-ctl-btn').classList.add('vcv-recording');
        this.state.isListening = true;
        this.state.speechInterim = '';
        this.updateVoiceStatus();
        if (this.state.recordEnabled) this.startUserRecording();
        try {
            this.state.speechRec.start();
        } catch (e) {
            // 上一次识别还没彻底停下：等 onend 后再自动补一次 start
            this.state.pendingStartListening = true;
        }
        if (this.state.realtimeActive) {
            this.armRealtimeSilence();
            this.armNightWatch();
        }
    },

    stopListening: function(send) {
        this.clearRealtimeSilence();
        this.exitNightWatch();
        const vMuteBtn0 = document.getElementById('vc-voice-mute-btn');
        if (!this.state.isListening && !this.state.pendingSendAfterStop) {
            const btn = document.getElementById('vc-action-voice-btn');
            if (btn) btn.classList.remove('recording');
            if (vMuteBtn0) vMuteBtn0.querySelector('.vcv-ctl-btn').classList.remove('vcv-recording');
            this.updateVoiceStatus();
            return;
        }
        this.state.isListening = false;
        const btn = document.getElementById('vc-action-voice-btn');
        if (btn) btn.classList.remove('recording');
        if (vMuteBtn0) vMuteBtn0.querySelector('.vcv-ctl-btn').classList.remove('vcv-recording');
        this.updateVoiceStatus();
        if (send) {
            // 等最终识别结果（onend）再发送，800ms 兜底
            this.state.pendingSendAfterStop = true;
            try { this.state.speechRec && this.state.speechRec.stop(); } catch (e) {}
            setTimeout(() => {
                if (this.state.pendingSendAfterStop) {
                    this.state.pendingSendAfterStop = false;
                    this.finalizeUserUtterance();
                }
            }, 800);
        } else {
            this.state.pendingSendAfterStop = false;
            try { this.state.speechRec && this.state.speechRec.stop(); } catch (e) {}
            this.stopUserRecording();
            const live = document.getElementById('vc-speech-live');
            if (live) live.style.display = 'none';
        }
    },

    finalizeUserUtterance: async function() {
        const live = document.getElementById('vc-speech-live');
        if (live) live.style.display = 'none';
        if (!this.state.isCallActive) {
            this.state.pendingSendAfterStop = false;
            this.stopUserRecording();
            return;
        }
        const text = (this.state.speechFinal || '').trim();
        this.state.speechFinal = '';
        const audioBlob = await this.stopUserRecording();
        if (!text) {
            showToast('没有听到说话内容');
            this.updateVoiceStatus();
            // 实时会话还在开着：别因为这次没识别到字就再也不听了
            if (this.state.realtimeActive && !this.state.isListening) this.maybeResumeRealtime();
            return;
        }
        const shouldReply = this.state.realtimeAutoReply;
        this.state.realtimeAutoReply = false;
        await this.sendUserAction(text, audioBlob);
        this.updateVoiceStatus();
        if (shouldReply) {
            this.triggerAiReply();
        } else if (this.state.realtimeActive && !this.state.isListening) {
            this.maybeResumeRealtime();
        }
    },

    startUserRecording: function() {
        const p = (async () => {
            try {
                if (!navigator.mediaDevices || !window.MediaRecorder) return;
                let stream = this.state.callMicStream;
                const sharedLive = stream && stream.getAudioTracks().some(t => t.readyState === 'live');
                if (!sharedLive) {
                    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                    if (!this.state.isCallActive || !this.state.isListening) {
                        stream.getTracks().forEach(t => t.stop());
                        return;
                    }
                    this.state.userAudioStream = stream;
                }
                this.state.recordedChunks = [];
                const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m));
                const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
                rec.ondataavailable = (e) => { if (e.data && e.data.size) this.state.recordedChunks.push(e.data); };
                rec.start(250);
                this.state.userMediaRecorder = rec;
            } catch (e) {
                console.warn('通话录音不可用:', e);
            }
        })();
        this.state.userRecStarting = p;
        return p;
    },

    stopUserRecording: async function() {
        const startP = this.state.userRecStarting;
        this.state.userRecStarting = null;
        if (startP) { try { await startP; } catch (e) {} }
        const releaseOwnStream = () => {
            if (this.state.userAudioStream) {
                this.state.userAudioStream.getTracks().forEach(t => t.stop());
                this.state.userAudioStream = null;
            }
        };
        return new Promise((resolve) => {
            const rec = this.state.userMediaRecorder;
            this.state.userMediaRecorder = null;
            if (!rec || rec.state === 'inactive') {
                // 没真正开始录也要把自己额外申请的那路麦克风关掉，否则一直亮着
                this.state.recordedChunks = [];
                releaseOwnStream();
                resolve(null);
                return;
            }
            rec.onstop = () => {
                const blob = new Blob(this.state.recordedChunks, { type: rec.mimeType || 'audio/webm' });
                this.state.recordedChunks = [];
                releaseOwnStream();
                resolve(blob && blob.size ? blob : null);
            };
            try { rec.stop(); } catch (e) { this.state.recordedChunks = []; releaseOwnStream(); resolve(null); }
        });
    },

    // --- 通话中角色语音自动播放（按角色开关） ---

    maybeSpeakAiMessage: function(index, msgType, content) {
        const chat = this.state.currentChat;
        if (!chat || msgType !== 'voice' || !content) return;
        if (chat.charCallVoice && window.MinimaxVoice) {
            this.state.ttsBusy++;
            this.updateVoiceStatus();
            if (window.AmbientSoundWatch) AmbientSoundWatch.pause(true);
            this.state.ttsQueue = (this.state.ttsQueue || Promise.resolve())
                .then(() => this.playAiVoice(index, content))
                .catch(() => {});
        } else if (this.state.recordEnabled && this.state.callRecordId && window.MinimaxVoice) {
            // 通话录音开着但角色不开口：静默合成语音，只存进通话记录，不播放
            window.MinimaxVoice.synthBytes(content, chat.id)
                .then(blob => this.saveAiAudio(index, blob))
                .catch(e => console.warn('通话录音合成失败:', e));
        }
    },

    saveAiAudio: async function(index, blob) {
        if (blob && blob.size && this.state.callRecordId && window.CallAudioStore && this.state.currentCallContext[index]) {
            const audioId = this.state.callRecordId + ':' + index;
            await window.CallAudioStore.put(audioId, blob, this.state.callRecordId);
            this.state.currentCallContext[index].audioId = audioId;
        }
    },

    playAiVoice: async function(index, content) {
        try {
            if (!this.state.isCallActive) return;
            const blobs = [];
            window.MinimaxVoice.setCaptureHook((blob) => { if (blob && blob.size) blobs.push(blob); });
            try {
                await window.MinimaxVoice.speakSequence(content, this.state.currentChat.id);
            } catch (e) {
                console.warn('通话语音合成失败:', e);
                showToast('语音生成失败：' + (e.message || '未知错误'));
            } finally {
                window.MinimaxVoice.setCaptureHook(null);
            }
            if (this.state.recordEnabled && this.state.isCallActive && blobs.length && this.state.callRecordId && window.CallAudioStore) {
                const merged = blobs.length === 1 ? blobs[0] : new Blob(blobs, { type: blobs[0].type });
                try { await this.saveAiAudio(index, merged); } catch (e) { console.warn('角色语音保存失败:', e); }
            }
        } finally {
            this.state.ttsBusy = Math.max(0, this.state.ttsBusy - 1);
            this.updateVoiceStatus();
            if (this.state.ttsBusy <= 0 && this.state.isCallActive && window.AmbientSoundWatch) AmbientSoundWatch.pause(false);
            if (this.state.ttsBusy <= 0) this.maybeResumeRealtime();
        }
    },

    // --- 通话环境音识别 ---

    startAmbientWatch: async function() {
        // IPA（file://）里 getUserMedia 拿不到麦克风权限，别每次接通都弹「权限被拒绝」
        if (location.protocol === 'file:') return;
        const chat = this.state.currentChat;
        if (!chat) return;
        // 实时通话模式下守夜拾音需要环境音识别：忽略角色开关
        if (!chat.charCallSoundWatch && !this.state.realtimeMode) return;
        if (!window.AmbientSoundWatch || !AmbientSoundWatch.supported()) {
            showToast('此浏览器不支持环境音识别');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (!this.state.isCallActive) {
                stream.getTracks().forEach(t => t.stop());
                return;
            }
            this.state.callMicStream = stream;
            const ok = await AmbientSoundWatch.start(stream, (name, continuing) => this.onAmbientSound(name, continuing));
            if (ok && this.state.isCallActive) {
                showToast('环境音识别已开启');
            } else if (!ok) {
                stream.getTracks().forEach(t => t.stop());
                this.state.callMicStream = null;
                showToast('环境音识别启动失败');
            }
        } catch (e) {
            console.warn('环境音麦克风获取失败:', e);
            showToast('麦克风权限被拒绝，环境音识别未开启');
        }
    },

    onAmbientSound: function(name, continuing) {
        if (!this.state.isCallActive) return;
        // 实时模式但麦克风已暂停（会话关着）：环境音只当没听见，不记录也不触发回复
        if (this.state.realtimeMode && !this.state.realtimeActive) return;
        // 实时通话（守夜拾音）：记录声音事件时间点，并留几秒原声（不受提示条数限制）
        if (this.state.realtimeMode && this.state.callRecordId) {
            this.state.soundEvents.push({ t: this.state.seconds || 0, name });
            this.recordSoundClip(name);
        }
        // 守夜中保持安静：只记录，不插入提示、不触发回复
        if (this.state.nightWatch) return;
        // 正在听用户说话时别插环境音提示、更别抢着触发回复
        if (this.state.isListening) return;
        // 每轮（AI上次开口后）最多提示2条，防止刷屏
        if (this.state.soundCount >= 2) return;
        this.state.soundCount++;
        const text = continuing ? `听到了${name}，还在继续` : `听到了${name}`;
        // 只插入提示消息（不合成语音），随后防抖触发AI回应
        this.addMessage('system', 'sound', text);
        if (this.state.soundReplyTimer) clearTimeout(this.state.soundReplyTimer);
        this.state.soundReplyTimer = setTimeout(() => {
            if (!this.state.isCallActive) return;
            if (this.state.isGenerating || this.state.isAiSpeaking || this.state.ttsBusy > 0) return;
            if (this.state.realtimeMode && (!this.state.realtimeActive || this.state.isListening)) return;
            this.triggerAiReply();
        }, 1800);
    },

    // --- 守夜拾音：声音事件的原声片段（录 3 秒，存进 CallAudioStore） ---

    recordSoundClip: function(name) {
        try {
            if (!window.MediaRecorder || !this.state.callMicStream) return;
            // 上一段还没录完就不叠加，保证同时只有一段在录
            if (this.state.soundClipRec && this.state.soundClipRec.state !== 'inactive') return;
            const stream = this.state.callMicStream;
            const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m));
            const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
            const chunks = [];
            const ev = this.state.soundEvents[this.state.soundEvents.length - 1];
            const audioId = this.state.callRecordId + ':snd:' + this.state.soundEvents.length;
            rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
            rec.onstop = async () => {
                this.state.soundClipRec = null;
                try {
                    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
                    if (blob.size && window.CallAudioStore && ev) {
                        await window.CallAudioStore.put(audioId, blob, this.state.callRecordId);
                        ev.audioId = audioId;
                    }
                } catch (e) { console.warn('守夜原声保存失败:', e); }
                finally { this.state.pendingClipSaves = Math.max(0, this.state.pendingClipSaves - 1); }
            };
            this.state.soundClipRec = rec;
            this.state.pendingClipSaves++;
            rec.start();
            setTimeout(() => { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {} }, 3000);
        } catch (e) {
            console.warn('守夜原声录制不可用:', e);
        }
    },

    // 挂断前等待未写完的原声片段落盘（最多 3.5 秒）
    waitForSoundClips: async function() {
        for (let i = 0; i < 35 && this.state.pendingClipSaves > 0; i++) {
            await new Promise(r => setTimeout(r, 100));
        }
    },

    // --- 守夜状态机：实时会话双方安静 90 秒进入守夜，一说话即唤回 ---

    armNightWatch: function() {
        if (this.state.nightWatchTimer) clearTimeout(this.state.nightWatchTimer);
        this.state.nightWatchTimer = setTimeout(() => {
            this.state.nightWatchTimer = null;
            if (!this.state.isCallActive || !this.state.realtimeActive) return;
            if (this.state.isGenerating || this.state.isAiSpeaking || this.state.ttsBusy > 0) return;
            if (this.state.nightWatch) return;
            this.state.nightWatch = true;
            this.updateVoiceStatus();
            showToast('进入守夜');
        }, 90000);
    },

    exitNightWatch: function() {
        if (this.state.nightWatchTimer) { clearTimeout(this.state.nightWatchTimer); this.state.nightWatchTimer = null; }
        if (this.state.nightWatch) {
            this.state.nightWatch = false;
            this.updateVoiceStatus();
        }
    },

    endCall: async function(isLoading = false) {
        if (this._endingCall) return; // 连点挂断/关闭别重复结算出两条通话记录
        this._endingCall = true;
        try { document.body.classList.remove('c-voice-front'); } catch (e) { }
        this.state.isCallActive = false;
        this.state.isMinimized = false;
        this.state.realtimeActive = false;
        this.state.realtimeAutoReply = false;
        this.state.pendingSendAfterStop = false;
        this.state.pendingStartListening = false;
        this.state.speechFinal = '';
        this.state.speechInterim = '';
        this.clearRealtimeSilence();
        this.exitNightWatch();
        if (this._resumeTimer) { clearTimeout(this._resumeTimer); this._resumeTimer = null; }
        if (this.state.nightWatchTimer) { clearTimeout(this.state.nightWatchTimer); this.state.nightWatchTimer = null; }
        // 挂断后角色还没登场的分段消息全部取消，别在挂断后继续往记录/气泡里塞
        (this.state.aiTimers || []).forEach(id => clearTimeout(id));
        this.state.aiTimers = [];
        this.state.pendingAiTimers = 0;
        // 流式语音：停掉合成请求、已排程的音频块和迟到回调
        this.state.streamTurnId++;
        if (this.state.streamSession) {
            try { this.state.streamSession.cancel(); } catch (e) {}
            this.state.streamSession = null;
        }

        // 等守夜原声片段写完盘（最多 3.5 秒），再停麦克风
        if (this.state.pendingClipSaves > 0) await this.waitForSoundClips();

        // 停止语音识别/录音、环境音识别与角色语音播放
        this.stopListening(false);
        if (this.state.speechRec) {
            try {
                this.state.speechRec.onend = null;
                this.state.speechRec.onresult = null;
                this.state.speechRec.onerror = null;
                if (this.state.speechRec.abort) this.state.speechRec.abort();
            } catch (e) { /* ignore */ }
            this.state.speechRec = null;
        }
        const liveEl0 = document.getElementById('vc-speech-live');
        if (liveEl0) liveEl0.style.display = 'none';
        ['vc-voice-input-overlay', 'vc-input-overlay'].forEach(id => {
            const ov = document.getElementById(id);
            if (ov) ov.style.display = 'none';
        });
        this.state.ttsBusy = 0;
        if (window.MinimaxVoice) { window.MinimaxVoice.setPlaybackHook(null); window.MinimaxVoice.stop(); }
        if (window.LivlivCall) window.LivlivCall.destroy();
        if (this.state.soundReplyTimer) { clearTimeout(this.state.soundReplyTimer); this.state.soundReplyTimer = null; }
        if (window.AmbientSoundWatch) AmbientSoundWatch.stop();
        if (this.state.callMicStream) {
            this.state.callMicStream.getTracks().forEach(t => t.stop());
            this.state.callMicStream = null;
        }

        if (this.state.timerInterval) {
            clearInterval(this.state.timerInterval);
            this.state.timerInterval = null;
        }

        const loadingScene = document.getElementById('vc-scene-loading');
        const callScene = document.getElementById('vc-scene-call');
        const floatWindow = document.getElementById('vc-floating-window');

        // 隐藏悬浮窗
        if (floatWindow) floatWindow.style.display = 'none';

        if (isLoading) {
            loadingScene.style.opacity = 0;
            setTimeout(() => {
                loadingScene.classList.add('vc-hidden');
                loadingScene.style.display = 'none';
            }, 500);
        } else if (this.state.callType === 'voice') {
            const voiceScene = document.getElementById('vc-voice-scene');
            if (voiceScene) {
                voiceScene.style.opacity = 0;
                setTimeout(() => {
                    voiceScene.classList.add('vc-hidden');
                    voiceScene.style.display = 'none';
                    voiceScene.style.opacity = 1;
                }, 500);
            }
        } else {
            callScene.style.opacity = 0;
            setTimeout(() => {
                callScene.classList.add('vc-hidden');
                callScene.style.display = 'none';
                callScene.style.opacity = 1;
            }, 500);
        }
        
        document.getElementById('vc-status-main').style.color = "rgba(255,255,255,0.9)";

        if (this.state.currentCallContext.length > 0) {
            const startTimeDate = new Date(this.state.startTime);
            const dateStr = `${startTimeDate.getFullYear()}/${startTimeDate.getMonth()+1}/${startTimeDate.getDate()} ${startTimeDate.getHours().toString().padStart(2,'0')}:${startTimeDate.getMinutes().toString().padStart(2,'0')}`;
            const durationStr = this.formatDuration(this.state.seconds);
            // 记录标题跟着通话类型走（视频已下线，现在基本都是语音通话）
            const callRecordLabel = this.state.callType === 'video' ? '视频通话' : '语音通话';

            const callRecord = {
                id: this.state.callRecordId || (Date.now().toString() + Math.random().toString(36).substr(2, 5)),
                startTime: this.state.startTime,
                duration: this.state.seconds,
                type: this.state.callType,
                context: [...this.state.currentCallContext],
                summary: ""
            };
            // 守夜拾音：声音事件随通话记录保存
            if (this.state.soundEvents && this.state.soundEvents.length) {
                callRecord.soundEvents = this.state.soundEvents;
            }

            if (!this.state.currentChat.callHistory) {
                this.state.currentChat.callHistory = [];
            }
            this.state.currentChat.callHistory.push(callRecord);

            // 实时通话守夜：角色挑一段昨夜原声，做成拾音卡发进聊天
            if (this.state.soundEvents && this.state.soundEvents.length && window.CallAudioStore) {
                const clips = this.state.soundEvents.filter(ev => ev.audioId);
                if (clips.length) {
                    const ev = clips[Math.floor(Math.random() * clips.length)];
                    const t = ev.t || 0;
                    const timeStr = `${Math.floor(t / 60).toString().padStart(2, '0')}:${Math.round(t % 60).toString().padStart(2, '0')}`;
                    try {
                        const blob = await window.CallAudioStore.get(ev.audioId);
                        const dataUrl = blob ? await new Promise((res) => {
                            const fr = new FileReader();
                            fr.onload = () => res(fr.result);
                            fr.onerror = () => res(null);
                            fr.readAsDataURL(blob);
                        }) : null;
                        if (dataUrl) {
                            this.state.currentChat.history.push({
                                id: `msg_${Date.now()}_${Math.random()}`,
                                role: 'assistant',
                                content: `[昨夜拾音：${timeStr} ${ev.name}]`,
                                timestamp: Date.now(),
                                pickupCard: { audioData: dataUrl, time: timeStr, name: ev.name, duration: 3 }
                            });
                        }
                    } catch (e) { console.warn('拾音卡生成失败:', e); }
                }
            }
            
            // 通话记录消息不在聊天页显示（renderMessages / cSync 已过滤），
            // 但保留在 history 里：角色由此知道刚通过话、聊了什么、打了多久
            const summaryMsg = {
                id: `msg_${Date.now()}_${Math.random()}`,
                role: 'assistant',
                content: `[${callRecordLabel}记录：${dateStr}；${durationStr}；]`,
                timestamp: Date.now(),
                callRecordId: callRecord.id
            };
            this.state.currentChat.history.push(summaryMsg);

            await saveData();

            if (typeof renderMessages === 'function' && currentChatId === this.state.currentChat.id) {
                renderMessages(false, true);
            }

            // 总结静默生成：只进通话记录详情和角色记忆，不再弹提示
            if (typeof generateCallSummary === 'function') {
                generateCallSummary(this.state.currentChat, this.state.currentCallContext).then(async (summary) => {
                    if (summary) {
                        callRecord.summary = summary;
                        summaryMsg.content = `[${callRecordLabel}记录：${dateStr}；${durationStr}；${summary}]`;

                        await saveData();

                        if (typeof renderMessages === 'function' && currentChatId === this.state.currentChat.id) {
                            renderMessages(false, false);
                        }
                    }
                });
            }
        }
    },

    // --- 历史记录相关 (重构版 - iOS 风格 + 长按删除) ---

    showHistoryModal: function() {
        if (!currentChatId) return;
        
        let chat;
        if (currentChatType === 'private') {
            chat = db.characters.find(c => c.id === currentChatId);
        } else if (currentChatType === 'group') {
            chat = db.groups.find(g => g.id === currentChatId);
        }

        if (!chat) return;
        this.state.currentChat = chat;

        const modal = document.getElementById('vc-history-modal');
        const listContainer = document.getElementById('vc-history-list');
        listContainer.innerHTML = '';

        const history = chat.callHistory || [];

        if (history.length === 0) {
            listContainer.innerHTML = '<div class="vc-history-empty">暂无通话记录</div>';
        } else {
            const sortedHistory = [...history].sort((a, b) => b.startTime - a.startTime);
            
            sortedHistory.forEach((record, index) => {
                const date = new Date(record.startTime);
                const now = new Date();
                let dateStr;
                if (date.toDateString() === now.toDateString()) {
                    dateStr = `${date.getHours().toString().padStart(2,'0')}:${date.getMinutes().toString().padStart(2,'0')}`;
                } else {
                    dateStr = `${date.getMonth()+1}/${date.getDate()}`;
                }
                
                const durationStr = this.formatDuration(record.duration);
                const typeIcon = record.type === 'video' ? 
                    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path d="M0 5a2 2 0 0 1 2-2h7.5a2 2 0 0 1 1.983 1.738l3.11-1.382A1 1 0 0 1 16 4.269v7.462a1 1 0 0 1-1.406.913l-3.111-1.382A2 2 0 0 1 9.5 13H2a2 2 0 0 1-2-2V5z"/></svg>` : 
                    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path d="M3.654 1.328a.678.678 0 0 0-1.015-.063L1.605 2.3c-.483.484-.661 1.169-.45 1.77a17.568 17.568 0 0 0 4.168 6.608 17.569 17.569 0 0 0 6.608 4.168c.601.211 1.286.033 1.77-.45l1.034-1.034a.678.678 0 0 0-.063-1.015l-2.307-1.794a.678.678 0 0 0-.58-.122l-2.19.547a1.745 1.745 0 0 1-1.657-.459L5.482 8.062a1.745 1.745 0 0 1-.46-1.657l.548-2.19a.678.678 0 0 0-.122-.58L3.654 1.328z"/></svg>`;
                
                const typeTitle = record.type === 'video' ? '视频通话' : '语音通话';
                const typeClass = record.type;

                // 创建容器
                const container = document.createElement('div');
                container.className = `vc-history-item-container ${typeClass}`;

                // 内容包裹层
                const contentWrapper = document.createElement('div');
                contentWrapper.className = 'vc-history-content-wrapper';

                // 头部 (点击区域)
                const header = document.createElement('div');
                header.className = 'vc-history-header';
                header.innerHTML = `
                    <div class="vc-history-icon">${typeIcon}</div>
                    <div class="vc-history-info">
                        <div class="vc-history-title">${typeTitle}</div>
                        <div class="vc-history-subtitle">${durationStr}</div>
                    </div>
                    <div class="vc-history-right">
                        <div class="vc-history-date">${dateStr}</div>
                        <div class="vc-history-info-icon">i</div>
                    </div>
                `;

                // 详情区域 (默认折叠)
                const detail = document.createElement('div');
                detail.className = 'vc-history-detail';
                
                // 预先生成详情内容
                const detailContent = document.createElement('div');
                detailContent.className = 'vc-detail-content';
                
                // 1. 总结
                if (record.summary) {
                    detailContent.innerHTML += `
                        <div class="vc-detail-summary">
                            <div class="vc-summary-label">通话总结</div>
                            <div class="vc-summary-text">${record.summary}</div>
                        </div>
                    `;
                } else {
                    // 如果没有总结，显示生成按钮
                    const generateBtnId = `vc-gen-summary-${record.id}`;
                    detailContent.innerHTML += `
                        <div class="vc-detail-summary" id="vc-summary-container-${record.id}">
                            <div class="vc-summary-label">通话总结</div>
                            <div class="vc-summary-empty-action">
                                <button class="vc-type-btn small" id="${generateBtnId}" style="margin: 0; width: auto; padding: 4px 12px; font-size: calc(12px * var(--app-font-scale, 1));">生成总结</button>
                            </div>
                        </div>
                    `;
                    
                    // 绑定生成事件 (使用 setTimeout 确保 DOM 已插入)
                    setTimeout(() => {
                        const genBtn = document.getElementById(generateBtnId);
                        if (genBtn) {
                            genBtn.addEventListener('click', async (e) => {
                                e.stopPropagation(); // 防止触发折叠
                                
                                if (genBtn.disabled) return;
                                genBtn.disabled = true;
                                genBtn.textContent = "生成中...";
                                
                                try {
                                    if (typeof generateCallSummary === 'function') {
                                        const summary = await generateCallSummary(this.state.currentChat, record.context);
                                        
                                        if (summary) {
                                            // 1. 更新数据
                                            record.summary = summary;
                                            
                                            // 2. 更新聊天记录中的消息
                                            const chat = this.state.currentChat;
                                            const summaryMsg = chat.history.find(m => m.callRecordId === record.id);
                                            if (summaryMsg) {
                                                const date = new Date(record.startTime);
                                                const dateStr = `${date.getFullYear()}/${date.getMonth()+1}/${date.getDate()} ${date.getHours().toString().padStart(2,'0')}:${date.getMinutes().toString().padStart(2,'0')}`;
                                                const durationStr = this.formatDuration(record.duration);
                                                const recLabel = record.type === 'video' ? '视频通话' : '语音通话';
                                                summaryMsg.content = `[${recLabel}记录：${dateStr}；${durationStr}；${summary}]`;
                                            }
                                            
                                            await saveData();
                                            
                                            // 3. 更新界面
                                            const container = document.getElementById(`vc-summary-container-${record.id}`);
                                            if (container) {
                                                container.innerHTML = `
                                                    <div class="vc-summary-label">通话总结</div>
                                                    <div class="vc-summary-text">${summary}</div>
                                                `;
                                                // 重新计算高度以适应新内容
                                                const detail = container.closest('.vc-history-detail');
                                                if (detail) {
                                                    detail.style.height = 'auto';
                                                }
                                            }
                                            
                                            showToast('通话总结已生成');
                                            
                                            // 4. 刷新聊天界面 (如果当前在同一个聊天)
                                            if (typeof renderMessages === 'function' && currentChatId === chat.id) {
                                                renderMessages(false, false);
                                            }
                                        } else {
                                            showToast('生成失败，请重试');
                                            genBtn.disabled = false;
                                            genBtn.textContent = "生成总结";
                                        }
                                    } else {
                                        showToast('生成功能不可用');
                                        genBtn.disabled = false;
                                        genBtn.textContent = "生成总结";
                                    }
                                } catch (err) {
                                    console.error(err);
                                    showToast('发生错误');
                                    genBtn.disabled = false;
                                    genBtn.textContent = "生成总结";
                                }
                            });
                        }
                    }, 0);
                }

                // 2. 对话记录 (合并显示)
                let logHtml = '<div class="vc-detail-log">';
                if (record.context && record.context.length > 0) {
                    record.context.forEach(msg => {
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

                // 3. 守夜拾音（实时通话记录的声音事件与原声回放）
                if (record.soundEvents && record.soundEvents.length) {
                    let sndHtml = '<div class="vc-detail-sounds"><div class="vc-summary-label">守夜拾音</div>';
                    record.soundEvents.forEach(ev => {
                        const t = ev.t || 0;
                        const mm = Math.floor(t / 60).toString().padStart(2, '0');
                        const ss = Math.round(t % 60).toString().padStart(2, '0');
                        sndHtml += `<div class="vc-sound-line${ev.audioId ? ' has-clip' : ''}" data-aid="${ev.audioId || ''}"><span class="vc-sound-time">${mm}:${ss}</span><span class="vc-sound-name">${ev.name}</span>${ev.audioId ? '<span class="vc-sound-play">▶</span>' : ''}</div>`;
                    });
                    sndHtml += '</div>';
                    detailContent.innerHTML += sndHtml;
                    detailContent.querySelectorAll('.vc-sound-line.has-clip').forEach(line => {
                        line.addEventListener('click', async (e) => {
                            e.stopPropagation();
                            const aid = line.dataset.aid;
                            if (!aid || !window.CallAudioStore) return;
                            if (this._sndAudio) {
                                this._sndAudio.pause();
                                this._sndAudio = null;
                                document.querySelectorAll('.vc-sound-line.playing').forEach(x => x.classList.remove('playing'));
                                if (line.classList.contains('playing')) return;
                            }
                            const blob = await window.CallAudioStore.get(aid);
                            if (!blob) { showToast('原声已失效'); return; }
                            const au = new Audio(URL.createObjectURL(blob));
                            this._sndAudio = au;
                            au.addEventListener('ended', () => { line.classList.remove('playing'); URL.revokeObjectURL(au.src); });
                            au.addEventListener('error', () => line.classList.remove('playing'));
                            au.addEventListener('pause', () => line.classList.remove('playing'));
                            line.classList.add('playing');
                            au.play().catch(() => line.classList.remove('playing'));
                        });
                    });
                }

                detail.appendChild(detailContent);

                // 绑定点击事件 (展开/收起)
                header.addEventListener('click', () => {
                    const isExpanded = container.classList.contains('expanded');
                    if (isExpanded) {
                        // 收起
                        detail.style.height = detail.scrollHeight + 'px'; // 先设为具体高度
                        detail.offsetHeight; // 强制重绘
                        container.classList.remove('expanded');
                        detail.style.height = '0';
                        detail.style.overflow = 'hidden';
                    } else {
                        // 展开
                        container.classList.add('expanded');
                        detail.style.height = detailContent.scrollHeight + 'px';
                        
                        // 动画结束后设为 auto
                        const transitionEndHandler = () => {
                            if (container.classList.contains('expanded')) {
                                detail.style.height = 'auto';
                                detail.style.overflow = 'visible';
                            }
                            detail.removeEventListener('transitionend', transitionEndHandler);
                        };
                        detail.addEventListener('transitionend', transitionEndHandler);
                        // 兜底
                        setTimeout(() => {
                             if (container.classList.contains('expanded')) {
                                detail.style.height = 'auto';
                                detail.style.overflow = 'visible';
                            }
                        }, 350);
                    }
                });

                // 长按删除逻辑
                let pressTimer;
                const startPress = (e) => {
                    // 如果已展开，不触发长按（或者也可以触发，看需求，这里暂定不触发以免混淆）
                    // if (container.classList.contains('expanded')) return;
                    
                    pressTimer = setTimeout(() => {
                        if (typeof navigator.vibrate === 'function') navigator.vibrate(50);
                        this.showDeleteConfirm(record.id, container);
                    }, 600);
                };
                
                const cancelPress = () => {
                    if (pressTimer) clearTimeout(pressTimer);
                };

                header.addEventListener('touchstart', startPress, { passive: true });
                header.addEventListener('touchend', cancelPress);
                header.addEventListener('touchmove', cancelPress); // 滚动时取消长按

                contentWrapper.appendChild(header);
                contentWrapper.appendChild(detail);
                
                container.appendChild(contentWrapper);
                listContainer.appendChild(container);
            });
        }

        modal.style.display = 'flex';
        modal.offsetHeight;
        modal.classList.add('visible');
    },

    showDeleteConfirm: function(recordId, domElement) {
        // 复用 vc-type-modal 结构，但临时修改内容
        const modal = document.getElementById('vc-type-modal');
        const sheet = modal.querySelector('.vc-type-sheet');
        
        // 备份原始内容（虽然每次 showCallTypeModal 都会重写，但为了安全）
        // 这里直接重写即可，因为 showCallTypeModal 会再次重写
        
        sheet.innerHTML = `
            <div class="vc-type-group">
                <div class="vc-type-label" style="padding: 16px; text-align: center; font-size: calc(13px * var(--app-font-scale, 1)); color: #8e8e93; border-bottom: 1px solid rgba(0,0,0,0.1);">
                    确定要删除这条通话记录吗？
                </div>
                <button class="vc-type-btn" id="vc-confirm-delete-btn" style="color: #ff3b30; font-weight: 600;">删除记录</button>
            </div>
            <button class="vc-type-cancel" id="vc-cancel-delete-btn">取消</button>
        `;
        
        const deleteBtn = document.getElementById('vc-confirm-delete-btn');
        const cancelBtn = document.getElementById('vc-cancel-delete-btn');
        
        // 绑定事件
        const handleDelete = () => {
            this.deleteCallRecord(recordId, domElement);
            this.hideCallTypeModal(); // 关闭确认弹窗
        };
        
        const handleCancel = () => {
            this.hideCallTypeModal();
        };
        
        deleteBtn.onclick = handleDelete;
        cancelBtn.onclick = handleCancel;

        modal.style.display = 'flex';
        modal.offsetHeight; 
        modal.classList.add('visible');
    },

    deleteCallRecord: async function(recordId, domElement) {
        if (!this.state.currentChat) return;

        // 1. 从数据中移除
        const index = this.state.currentChat.callHistory.findIndex(r => r.id === recordId);
        if (index !== -1) {
            this.state.currentChat.callHistory.splice(index, 1);
            
            // 2. 尝试删除对应的聊天消息
            const msgIndex = this.state.currentChat.history.findIndex(m => m.callRecordId === recordId);
            if (msgIndex !== -1) {
                this.state.currentChat.history.splice(msgIndex, 1);
            }

            await saveData();
            
            // 3. 移除 DOM
            domElement.style.height = domElement.offsetHeight + 'px';
            domElement.style.transition = 'height 0.3s ease, opacity 0.3s ease';
            requestAnimationFrame(() => {
                domElement.style.height = '0';
                domElement.style.opacity = '0';
            });
            setTimeout(() => {
                domElement.remove();
                // 如果列表空了，显示提示
                const listContainer = document.getElementById('vc-history-list');
                if (listContainer.children.length === 0) {
                    listContainer.innerHTML = '<div class="vc-history-empty">暂无通话记录</div>';
                }
            }, 300);

            // 刷新聊天界面
            if (typeof renderMessages === 'function' && currentChatId === this.state.currentChat.id) {
                renderMessages(false, false);
            }
        }
    },

    formatDuration: function(seconds) {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        if (m === 0) return `${s}秒`;
        return `${m}分${s}秒`;
    }
};

// 导出全局变量
window.VideoCallModule = VideoCallModule;
