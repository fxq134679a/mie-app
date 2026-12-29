const chatRoomHtml = `
        <header class="app-header" id="chat-room-header-default">
            <button class="back-btn" data-target="chat-list-screen">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
            </button>
            <div class="title-container">
                <div style="display: flex; align-items: center; justify-content: center; gap: 6px;">
                    <h1 class="title" id="chat-room-title">...</h1>
                    <button id="char-status-btn" title="状态" style="display: none; background: none; border: none; padding: 0; cursor: pointer; color: #a5c1d6; display: flex; align-items: center;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" class="bi bi-reception-3" viewBox="0 0 16 16">
                            <path d="M0 11.5a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1-.5-.5v-2zm4-3a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1-.5-.5v-5zm4-3a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1-.5-.5v-8zm4 8a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 0 1h-2a.5.5 0 0 1-.5-.5z"/>
                          </svg>
                    </button>
                </div>
                <!-- 在线状态暂时隐藏或移到标题旁，根据KKT风格通常只显示名字 -->
                <div class="subtitle" id="chat-room-subtitle" style="display:none;">
                    <div class="online-indicator"></div>
                    <span id="chat-room-status-text">在线</span>
                </div>
            </div>
            <div class="action-btn-group">
                <button class="action-btn" id="peek-btn" title="偷看" style="position: relative;">
                    <!-- 手机图标 (Uiverse witty-emu-98 原版还原；具体样式由角色「专属→手机样式」决定，openChatRoom 时替换) -->
                    <span class="mie-peek-phone mie-st-emu" aria-hidden="true">
                        <span class="mie-peek-body">
                            <span class="mie-peek-cam"></span>
                            <span class="mie-peek-side">
                                <span class="mie-peek-sbtn"></span>
                                <span class="mie-peek-sbtn bottom"></span>
                            </span>
                            <span class="mie-peek-screen"></span>
                        </span>
                    </span>
                    <span class="nav-badge" id="gossip-badge" style="display: none; top: -2px; right: -2px; width: 8px; height: 8px; padding: 0;"></span>
                </button>
                <button class="action-btn" id="chat-settings-btn" title="设置">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                </button>
            </div>
        </header>
        <div class="char-block-banner" id="char-block-banner" style="display:none;"></div>
        <!-- 小小魔法：生效中的魔法胶囊（魔法名 · 剩余 N 轮 · 解除魔法），由 chat_magic.js 控制显示 -->
        <div class="mg-pill" id="mg-pill-b" style="display:none;"></div>
        <!-- 群公告：聊天页顶部展示，点开看全文并清除未读红点 -->
        <div class="group-notice-banner" id="group-notice-banner" style="display:none;">
            <button type="button" class="group-notice-head" id="group-notice-toggle">
                <span class="group-notice-dot"></span>
                <span class="group-notice-label">群公告</span>
                <span class="group-notice-preview" id="group-notice-preview"></span>
                <svg class="group-notice-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="group-notice-body" id="group-notice-body"></div>
        </div>
        <header class="app-header" id="chat-room-header-select" style="display: none;">
            <button class="action-btn" id="cancel-multi-select-btn">取消</button>
            <div class="title-container">
                <h1 class="title" id="multi-select-title">选择消息</h1>
            </div>
            <button class="action-btn" id="select-all-msg-btn">全选</button>
        </header>
        <main class="content">
            <div class="message-area" id="message-area"></div>
            <div class="typing-indicator" id="typing-indicator"></div>
            <!-- 上翻历史时浮出：点一下跳到第一条新消息（角色「专属→上翻历史时显示未读」开启） -->
            <button type="button" id="jump-latest-btn" aria-label="回到最新">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>
                <span class="unseen-count"></span>
            </button>
        </main>
        
        <!-- 角色状态栏覆盖层 -->
        <div id="char-status-overlay" class="status-panel-overlay">
            <div class="status-panel-content" id="char-status-content">
                <!-- JS 动态注入 -->
            </div>
            <button class="close-status-panel" id="favorite-status-btn" aria-label="收藏这页状态">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 17.3l-5.9 3.2 1.3-6.5L2.5 9.4l6.6-.8L12 2.5z"/></svg>
            </button>
        </div>

        <div class="chat-input-wrapper">
            <!-- 群聊 @ 提及选择面板：输入 @ 时浮在输入栏上方 -->
            <div id="mention-picker" hidden></div>
            <div id="reply-preview-bar">
                <div class="reply-preview-content">
                    <span class="reply-preview-name"></span>
                    <p class="reply-preview-text"></p>
                </div>
                <button id="cancel-reply-btn">×</button>
            </div>
            <div class="message-input-area" id="message-input-default">
                <button id="toggle-expansion-btn" class="icon-btn circle-bg">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </button>
                <div class="input-wrapper">
                    <input type="text" id="message-input" autocomplete="off" autocapitalize="sentences" autocorrect="on" spellcheck="true" enterkeyhint="send" inputmode="text" results="off" placeholder="">
                </div>
                <div class="sticker-dock" id="sticker-dock">
                    <button type="button" id="sticker-toggle-btn" class="sticker-dock-btn" title="表情" aria-label="表情">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"/>
                            <path d="M8.7 9.7h.01M15.3 9.7h.01" stroke-width="2.5"/>
                            <path d="M8.2 13.9c1 1.35 2.25 2.05 3.8 2.05s2.8-.7 3.8-2.05"/>
                        </svg>
                    </button>
                </div>
                <button id="get-reply-btn" class="icon-btn">
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <circle cx="12" cy="12" r="12" fill="#F0F0F0"/>
                        <g fill="#191919">
                            <rect x="11.25" y="5.85" width="1.5" height="12.3" rx="0.2"/>
                            <rect x="8.55" y="8.35" width="1.5" height="7.3" rx="0.2"/>
                            <rect x="13.95" y="8.35" width="1.5" height="7.3" rx="0.2"/>
                            <rect x="5.85" y="10.5" width="1.5" height="3" rx="0.2"/>
                            <rect x="16.65" y="10.5" width="1.5" height="3" rx="0.2"/>
                        </g>
                    </svg>
                </button>
                <button id="send-message-btn" class="icon-btn send-btn circle-bg" style="display: none;">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                </button>
            </div>
        </div>
        
        <!-- 底部功能展开面板 -->
        <div id="chat-expansion-panel">
            <!-- 功能按钮区域 -->
            <div id="panel-function-area" class="panel-area">
                <div class="expansion-grid">
                    <div class="expansion-item" id="regenerate-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.65,6.35C16.2,4.9,14.21,4,12,4A8,8,0,0,0,4,12A8,8,0,0,0,12,20C15.73,20,18.84,17.45,19.73,14H17.65C16.83,16.33,14.61,18,12,18A6,6,0,0,1,6,12A6,6,0,0,1,12,6C13.66,6,15.14,6.69,16.22,7.78L13,11H20V4L17.65,6.35Z" /></svg>
                        </div>
                        <span class="expansion-item-name">重回</span>
                    </div>
                    <div class="expansion-item" id="photo-video-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M4,4H7L9,2H15L17,4H20A2,2 0 0,1 22,6V18A2,2 0 0,1 20,20H4A2,2 0 0,1 2,18V6A2,2 0 0,1 4,4M12,7A5,5 0 0,0 7,12A5,5 0 0,0 12,17A5,5 0 0,0 17,12A5,5 0 0,0 12,7M12,9A3,3 0 0,1 15,12A3,3 0 0,1 12,15A3,3 0 0,1 9,12A3,3 0 0,1 12,9Z"/></svg>
                        </div>
                        <span class="expansion-item-name">相册</span>
                    </div>
                    <div class="expansion-item" id="image-recognition-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.58,16.09L19.66,18L18.24,16.58L21,13.83C21.39,13.44 22,13.44 22.39,13.83L23.17,14.61C23.56,15 23.56,15.64 23.17,16.03L21.58,17.62M20.13,12.25L18.71,13.66L20.41,15.36L21.83,13.94L20.13,12.25M5.93,19H5C3.9,19 3,18.1 3,17V5C3,3.9 3.9,3 5,3H19C20.1,3 21,3.9 21,5V11.08L19,13.08V5H5V17H5.93L13.5,9.43L16.29,12.21L12.08,16.42L5.93,19Z"/></svg>
                        </div>
                        <span class="expansion-item-name">识图</span>
                    </div>
                    <div class="expansion-item" id="alt-expose-btn" data-panel-rule="hide" style="display:none">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5C21.27 7.61 17 4.5 12 4.5zm0 12A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7A2.5 2.5 0 1 0 12 14.5a2.5 2.5 0 0 0 0-5z"/></svg>
                        </div>
                        <span class="expansion-item-name">识破</span>
                    </div>
                    <div class="expansion-item" id="voice-message-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>
                        </div>
                        <span class="expansion-item-name">语音</span>
                    </div>
                    <div class="expansion-item" id="video-call-btn">
                        <div class="expansion-item-icon">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="bi bi-telephone-outbound" viewBox="0 0 16 16">
                                <path d="M3.654 1.328a.678.678 0 0 0-1.015-.063L1.605 2.3c-.483.484-.661 1.169-.45 1.77a17.568 17.568 0 0 0 4.168 6.608 17.569 17.569 0 0 0 6.608 4.168c.601.211 1.286.033 1.77-.45l1.034-1.034a.678.678 0 0 0-.063-1.015l-2.307-1.794a.678.678 0 0 0-.58-.122l-2.19.547a1.745 1.745 0 0 1-1.657-.459L5.482 8.062a1.745 1.745 0 0 1-.46-1.657l.548-2.19a.678.678 0 0 0-.122-.58L3.654 1.328zM1.884.511a1.745 1.745 0 0 1 2.612.163L6.29 2.98c.329.423.445.974.315 1.494l-.547 2.19a.678.678 0 0 0 .178.643l2.457 2.457a.678.678 0 0 0 .644.178l2.189-.547a1.745 1.745 0 0 1 1.494.315l2.306 1.794c.829.645.905 1.87.163 2.611l-1.034 1.034c-.74.74-1.846 1.065-2.877.702a18.634 18.634 0 0 1-7.01-4.42 18.634 18.634 0 0 1-4.42-7.009c-.362-1.03-.037-2.137.703-2.877L1.885.511zM11 .5a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 .5.5v4a.5.5 0 0 1-1 0V1.707l-4.146 4.147a.5.5 0 0 1-.708-.708L14.293 1H11.5a.5.5 0 0 1-.5-.5z"/>
                            </svg>
                        </div>
                        <span class="expansion-item-name">通话</span>
                    </div>
                    <div class="expansion-item" id="group-voice-btn">
                        <div class="expansion-item-icon">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="bi bi-telephone-outbound" viewBox="0 0 16 16">
                                <path d="M3.654 1.328a.678.678 0 0 0-1.015-.063L1.605 2.3c-.483.484-.661 1.169-.45 1.77a17.568 17.568 0 0 0 4.168 6.608 17.569 17.569 0 0 0 6.608 4.168c.601.211 1.286.033 1.77-.45l1.034-1.034a.678.678 0 0 0-.063-1.015l-2.307-1.794a.678.678 0 0 0-.58-.122l-2.19.547a1.745 1.745 0 0 1-1.357-.524 1.703 1.703 0 0 1-.462-1.357l.547-2.19a.678.678 0 0 0-.122-.58L3.654 1.328zM1.884.511a1.745 1.745 0 0 1 2.612.163L6.29 2.98c.329.423.445.974.315 1.494l-.547 2.19a.678.678 0 0 0 .178.643 2.335 2.335 0 0 0 2.318.588l2.19-.547a.678.678 0 0 0 .643.178l1.306.789a1.745 1.745 0 0 1 .163 2.612l-1.034 1.034c-.484.484-1.169.661-1.77.45a17.568 17.568 0 0 1-6.608-4.168 17.569 17.569 0 0 1-4.168-6.608c-.211-.601-.034-1.286.45-1.77L1.884.511z"/>
                            </svg>
                        </div>
                        <span class="expansion-item-name">群语音</span>
                    </div>
                    <div class="expansion-item" id="group-poll-btn" data-panel-rule="hide" style="display:none">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 9h3v10H5V9zm5-4h3v14h-3V5zm5 7h3v7h-3v-7z"/></svg>
                        </div>
                        <span class="expansion-item-name">群投票</span>
                    </div>
                    <div class="expansion-item" id="group-solitaire-btn" data-panel-rule="hide" style="display:none">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/></svg>
                        </div>
                        <span class="expansion-item-name">群接龙</span>
                    </div>
                    <div class="expansion-item" id="wallet-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4C2.9 4 2 4.9 2 6V18C2 19.1 2.9 20 4 20H20C21.1 20 22 19.1 22 18V6C22 4.9 21.1 4 20 4ZM20 18H4V8H20V18ZM4 6H20V6H4Z"/></svg>
                        </div>
                        <span class="expansion-item-name">转账</span>
                    </div>
                    <div class="expansion-item" id="gift-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20,8L12,13L4,8V6H20M20,4H4A2,2 0 0,0 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V6A2,2 0 0,0 20,4M12.5,18C12.5,17.29 12.17,16.65 11.64,16.27C12.17,15.89 12.5,15.26 12.5,14.55C12.5,13.6 11.83,12.79 11,12.58V12H13V10H11V8H13V6H11V5C11,4.45 10.55,4 10,4H8C7.45,4 7,4.45 7,5V6H9V8H7V10H9V12H7V12.58C6.17,12.79 5.5,13.6 5.5,14.55C5.5,15.26 5.83,15.89 6.36,16.27C5.83,16.65 5.5,17.29 5.5,18H12.5Z"/></svg>
                        </div>
                        <span class="expansion-item-name">礼物</span>
                    </div>
                    <div class="expansion-item" id="red-packet-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path fill-rule="evenodd" clip-rule="evenodd" d="M6.2 2.8h11.6a3.4 3.4 0 0 1 3.4 3.4v11.6a3.4 3.4 0 0 1-3.4 3.4H6.2a3.4 3.4 0 0 1-3.4-3.4V6.2a3.4 3.4 0 0 1 3.4-3.4ZM4.5 7.4c2 2.1 4.7 3.1 7.5 3.1s5.5-1 7.5-3.1c.2-.2.5-.1.5.2v1.8c0 .2-.1.3-.2.5-2.1 2.2-4.9 3.4-7.8 3.4s-5.7-1.2-7.8-3.4c-.1-.2-.2-.3-.2-.5V7.6c0-.3.3-.4.5-.2ZM12 12.2a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6ZM12 13.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Z"/>
                            </svg>
                        </div>
                        <span class="expansion-item-name">红包</span>
                    </div>
                    <div class="expansion-item" id="time-skip-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 5v14l7-7-7-7zm9 0v14l7-7-7-7z"></path></svg>
                        </div>
                        <span class="expansion-item-name">剧情</span>
                    </div>
                    <div class="expansion-item" id="memory-journal-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M14,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V8L14,2M18,20H6V4H13V9H18V20M12,13.09C11.67,13.03 11.34,13 11,13A3,3 0 0,0 8,16A3,3 0 0,0 11,19C12.36,19 13.5,18.15 13.91,17H16V15H13.91C13.5,13.85 12.36,13.09 12,13.09M11,17A1,1 0 0,1 10,16A1,1 0 0,1 11,15A1,1 0 0,1 12,16A1,1 0 0,1 11,17Z" /></svg>
                        </div>
                        <span class="expansion-item-name">总结</span>
                    </div>
                    <div class="expansion-item" id="chat-diary-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M18,2A2,2 0 0,1 20,4V16A2,2 0 0,1 18,18H6A2,2 0 0,1 4,16V4A2,2 0 0,1 6,2H18M18,4H6V16H18V4M16,13H8V11H16M16,9H8V7H16Z"/></svg>
                        </div>
                        <span class="expansion-item-name">日记</span>
                    </div>
                    <div class="expansion-item" id="delete-history-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/></svg>
                        </div>
                        <span class="expansion-item-name">管理</span>
                    </div>
                    <div class="expansion-item" id="char-gallery-manage-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M22 16V4c0-1.1-.9-2-2-2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2zm-11-4l2.03 2.71L16 11l4 5H8l3-4zM2 6v14c0 1.1.9 2 2 2h14v-2H4V6H2z"/></svg>
                        </div>
                        <span class="expansion-item-name">TA相册</span>
                    </div>
                    <div class="expansion-item" id="airdrop-panel-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 16 16" fill="currentColor"><path d="M10 3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4zM6 2a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H6z"/><path d="M8 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM1.599 4.058a.5.5 0 0 1 .208.676A6.967 6.967 0 0 0 1 8c0 1.18.292 2.292.807 3.266a.5.5 0 0 1-.884.468A7.968 7.968 0 0 1 0 8c0-1.347.334-2.619.923-3.734a.5.5 0 0 1 .676-.208zm12.802 0a.5.5 0 0 1 .676.208A7.967 7.967 0 0 1 16 8a7.967 7.967 0 0 1-.923 3.734.5.5 0 0 1-.884-.468A6.967 6.967 0 0 0 15 8c0-1.18-.292-2.292-.807-3.266a.5.5 0 0 1 .208-.676zM3.057 5.534a.5.5 0 0 1 .284.648A4.986 4.986 0 0 0 3 8c0 .642.12 1.255.34 1.818a.5.5 0 1 1-.93.364A5.986 5.986 0 0 1 2 8c0-.769.145-1.505.41-2.182a.5.5 0 0 1 .647-.284zm9.886 0a.5.5 0 0 1 .648.284C13.855 6.495 14 7.231 14 8c0 .769-.145 1.505-.41 2.182a.5.5 0 0 1-.93-.364C12.88 9.255 13 8.642 13 8c0-.642-.12-1.255-.34-1.818a.5.5 0 0 1 .283-.648z"/></svg>
                        </div>
                        <span class="expansion-item-name">隔空投送</span>
                    </div>
                    <div class="expansion-item" id="shop-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.9 8.89l-1.06-4.24C20.67 3.82 19.92 3.25 19.06 3.25h-14.12c-0.86 0-1.61 0.57-1.78 1.4L2.1 8.89c-0.34 1.35 0.38 2.7 1.63 3.12l0.27 0.09V19c0 1.1 0.9 2 2 2h12c1.1 0 2-0.9 2-2v-6.9l0.27-0.09c1.25-0.42 1.97-1.77 1.63-3.12zM12 13c-1.1 0-2-0.9-2-2s0.9-2 2-2 2 0.9 2 2-0.9 2-2 2z"></path></svg>
                        </div>
                        <span class="expansion-item-name">商城</span>
                    </div>
                    <div class="expansion-item" id="touch-space-btn">
                        <div class="expansion-item-icon">
                            <svg class="ts-stroke" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.33"/><circle cx="12" cy="9.6" r="1.7" fill="currentColor" stroke="none"/><path d="M8.6 13.6a4.9 4.9 0 0 0 6.8 0"/><path d="M6.5 16.1a8 8 0 0 0 11 0"/></svg>
                        </div>
                        <span class="expansion-item-name">触摸</span>
                    </div>
                    <div class="expansion-item" id="call-memo-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 10v4"/><path d="M8 7v10"/><path d="M12 4v16"/><path d="M16 7v10"/><path d="M20 10v4"/></svg>
                        </div>
                        <span class="expansion-item-name">通话记录</span>
                    </div>
                    <div class="expansion-item" id="chat-invite-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><path d="M3 6l9 7 9-7"/></svg>
                        </div>
                        <span class="expansion-item-name">发邀请函</span>
                    </div>
                    <div class="expansion-item" id="chat-game-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 9C16.12 9 15 7.88 15 6.5S16.12 4 17.5 4 20 5.12 20 6.5 18.88 9 17.5 9M14.43 8.15L2 20.59L3.41 22L15.85 9.57C15.25 9.24 14.76 8.75 14.43 8.15M13 5L13.63 3.63L15 3L13.63 2.37L13 1L12.38 2.37L11 3L12.38 3.63L13 5M21 5L21.63 3.63L23 3L21.63 2.37L21 1L20.38 2.37L19 3L20.38 3.63L21 5M21 9L20.38 10.37L19 11L20.38 11.63L21 13L21.63 11.63L23 11L21.63 10.37L21 9Z"/></svg>
                        </div>
                        <span class="expansion-item-name">魔法</span>
                    </div>
                    <div class="expansion-item" id="chat-nursery-btn">
                        <div class="expansion-item-icon">
                            <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style="color:#1b1f27" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="none" stroke-width="1.5" d="M3.4 12 3.45 12.96 3.64 14.02 3.92 14.94 4.3 15.82 4.84 16.76 5.41 17.53 6.16 18.31 6.9 18.92 7.8 19.51 8.67 19.93 9.57 20.25 10.51 20.47 11.46 20.58 12.54 20.58 13.49 20.47 14.43 20.25 15.33 19.93 16.2 19.51 17.01 18.99 17.84 18.31 18.59 17.53 19.16 16.76 19.65 15.93 20.04 15.05 20.33 14.14 20.52 13.2 20.6 12.24 20.56 11.16 20.39 10.09 20.12 9.17 19.76 8.28 19.27 7.4M17.33 5.25 16.3 4.55 15.22 4.03 14.08 3.66 12.9 3.45 11.7 3.41 10.51 3.53 9.34 3.82 8.23 4.27 7.19 4.87 6.25 5.61 5.41 6.47 4.71 7.44 4.14 8.5 3.73 9.63 3.48 10.8 3.4 12"/><circle cx="10.85" cy="13.4" r="1.37" fill="currentColor" fill-opacity=".3" stroke="none"/><circle cx="13.15" cy="13.4" r="1.37" fill="currentColor" fill-opacity=".3" stroke="none"/><circle cx="12" cy="12.42" r="0.62" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M7.6 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" fill="#F08AA8" fill-opacity=".85" d="M7.08 13.07A0.95 0.55 0 1 0 8.98 13.07A0.95 0.55 0 1 0 7.08 13.07Z"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M14.1 11.12a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"/><path stroke="none" fill="#F08AA8" fill-opacity=".85" d="M15.02 13.07A0.95 0.55 0 1 0 16.92 13.07A0.95 0.55 0 1 0 15.02 13.07Z"/></svg>
                        </div>
                        <span class="expansion-item-name">养崽</span>
                    </div>
                </div>
            </div>

            <!-- 表情包区域：浮在输入栏上方的双耳索引浮卡 -->
            <div id="panel-sticker-area" class="panel-area" style="display: none;">
                <div class="stk-deck">
                    <div class="stk-ears" id="sticker-mode-tabs">
                        <button type="button" class="stk-ear active" data-stk-mode="sticker" aria-label="表情包">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="9"/>
                                <path d="M8.7 9.7h.01M15.3 9.7h.01" stroke-width="2.5"/>
                                <path d="M8.2 13.9c1 1.35 2.25 2.05 3.8 2.05s2.8-.7 3.8-2.05"/>
                            </svg>
                            <span>表情包</span>
                        </button>
                        <button type="button" class="stk-ear" data-stk-mode="kaomoji" aria-label="颜文字">
                            <span class="stk-ear-kao">(^_^)</span>
                            <span>颜文字</span>
                        </button>
                    </div>
                    <div class="stk-card">
                        <div class="sticker-nav-row">
                            <div id="sticker-category-bar">
                                <!-- JS 动态生成分组 -->
                            </div>
                        </div>
                        <div class="sticker-grid" id="sticker-grid-container"></div>
                    </div>
                </div>
            </div>
        </div>
        


        
        <div id="multi-select-bar">
            <span class="ms-count" id="select-count">已选 0 项</span>
            <button class="ms-capsule-btn ms-danger" id="delete-selected-btn" aria-label="删除">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/></svg>
            </button>
            <button class="ms-capsule-btn ms-keepsake" id="favorite-selected-btn" aria-label="收藏">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
            </button>
        </div>
`;

function injectChatRoomHtml() {
    const container = document.getElementById('chat-room-screen');
    if (container) {
        container.innerHTML = chatRoomHtml;
    }
}

/* =========================================================
   偷看入口「手机样式」按角色切换
   角色设置 → 专属 → 手机样式（chat.phoneStyle: 'emu' | 'ape' | 'kang'）
   ========================================================= */

/* 样式1：经典手机 (Uiverse · guraycha03 witty-emu-98) */
function peekPhoneInnerEmu() {
    return '<span class="mie-peek-body">' +
        '<span class="mie-peek-cam"></span>' +
        '<span class="mie-peek-side">' +
            '<span class="mie-peek-sbtn"></span>' +
            '<span class="mie-peek-sbtn bottom"></span>' +
        '</span>' +
        '<span class="mie-peek-screen"></span>' +
    '</span>';
}

/* 样式2：灵动岛 iPhone (Uiverse · ashif_6672 wise-ape-51 原版还原，Tailwind 转原生 CSS)
   原版 180×350 + 3px 边框；完整还原：
   - 静止态 = 锁屏（日期 + 大时钟 + 手电筒/相机圆钮 + Home 条）
   - 点击(.lit) = 锁屏上移淡出 → 主屏（4 宫格 App + Dock）浮现 + 高光扫过 + 灵动岛展开成「正在播放」胶囊 */
function peekPhoneInnerApe() {
    return '<span class="mie-ape-frame">' +
        '<span class="mie-ape-edge"></span>' +
        '<span class="mie-ape-screenbox">' +
            '<span class="mie-ape-bg"></span>' +
            '<span class="mie-ape-glow mie-ape-glow-p"></span>' +
            '<span class="mie-ape-glow mie-ape-glow-c"></span>' +
            /* 主屏层：原版 hover 才出现（opacity 0 → 1） */
            '<span class="mie-ape-home">' +
                '<span class="mie-ape-apps">' +
                    '<span class="mie-ape-app"><span class="mie-ape-app-ic mie-ape-app-weather">' +
                        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path d="M6.25 5.5a3.25 3.25 0 016.326-1.026 5.5 5.5 0 011.666 10.463 3.75 3.75 0 11-2.956-6.84 2.25 2.25 0 10-4.665-.333A4.002 4.002 0 004 14a4 4 0 012.25-7.5z"></path></svg>' +
                    '</span></span>' +
                    '<span class="mie-ape-app"><span class="mie-ape-app-ic mie-ape-app-cal">' +
                        '<span class="mie-ape-cal-mon">Tue</span><span class="mie-ape-cal-day">10</span>' +
                    '</span></span>' +
                    '<span class="mie-ape-app"><span class="mie-ape-app-ic mie-ape-app-photos">' +
                        '<span class="mie-ape-photos-dot"></span>' +
                    '</span></span>' +
                    '<span class="mie-ape-app"><span class="mie-ape-app-ic mie-ape-app-camera">' +
                        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M12 9a3.75 3.75 0 100 7.5A3.75 3.75 0 0012 9z"></path><path fill-rule="evenodd" d="M9.344 3.071a49.52 49.52 0 015.312 0c.967.052 1.83.585 2.332 1.39l.821 1.317c.24.383.645.643 1.11.71.386.054.77.113 1.152.177 1.432.239 2.429 1.493 2.429 2.909V18a3 3 0 01-3 3h-15a3 3 0 01-3-3V9.574c0-1.416.997-2.67 2.429-2.909.382-.064.766-.123 1.151-.178a1.56 1.56 0 001.11-.71l.822-1.315a2.942 2.942 0 012.332-1.39zM6.75 12.75a5.25 5.25 0 1110.5 0 5.25 5.25 0 01-10.5 0zm12-1.5a.75.75 0 100-1.5.75.75 0 000 1.5z" clip-rule="evenodd"></path></svg>' +
                    '</span></span>' +
                '</span>' +
                '<span class="mie-ape-dock">' +
                    '<span class="mie-ape-dock-ic mie-ape-dock-phone">' +
                        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M1.5 4.5a3 3 0 013-3h1.372c.86 0 1.61.586 1.819 1.42l1.105 4.423a1.875 1.875 0 01-.694 1.955l-1.293.97c-.135.101-.164.249-.126.352a11.285 11.285 0 006.697 6.697c.103.038.25.009.352-.126l.97-1.293a1.875 1.875 0 011.955-.694l4.423 1.105c.834.209 1.42.959 1.42 1.82V19.5a3 3 0 01-3 3h-2.25C8.552 22.5 1.5 15.448 1.5 6.75V4.5z" clip-rule="evenodd"></path></svg>' +
                    '</span>' +
                    '<span class="mie-ape-dock-ic mie-ape-dock-msg">' +
                        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M4.804 21.644A6.707 6.707 0 006 21.75a6.721 6.721 0 003.583-1.029c.774.182 1.584.279 2.417.279 5.322 0 9.75-3.97 9.75-9 0-5.03-4.428-9-9.75-9s-9.75 3.97-9.75 9c0 2.409 1.025 4.587 2.674 6.192.232.226.277.428.254.543a3.73 3.73 0 01-.814 1.686.75.75 0 00.44 1.223zM8.25 10.875a1.125 1.125 0 100 2.25 1.125 1.125 0 000-2.25zM10.875 12a1.125 1.125 0 112.25 0 1.125 1.125 0 01-2.25 0zm4.875-1.125a1.125 1.125 0 100 2.25 1.125 1.125 0 000-2.25z" clip-rule="evenodd"></path></svg>' +
                    '</span>' +
                    '<span class="mie-ape-dock-ic mie-ape-dock-safari">' +
                        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zm-1.125 4.5a4.125 4.125 0 102.338 7.524l2.007 2.006a.75.75 0 101.06-1.06l-2.006-2.007a4.125 4.125 0 00-3.399-6.463z" clip-rule="evenodd"></path></svg>' +
                    '</span>' +
                '</span>' +
            '</span>' +
            '<span class="mie-ape-status"><span class="mie-ape-stime">9:41</span>' +
                '<span class="mie-ape-sicons">' +
                    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M3 20h18V2L3 20z"></path></svg>' +
                    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M3 5.25a.75.75 0 01.75-.75h14.5a.75.75 0 01.75.75v13.5a.75.75 0 01-.75.75H3.75a.75.75 0 01-.75-.75V5.25zm17.5 4.5a.75.75 0 01.75.75v3a.75.75 0 01-.75.75h-1.5v-4.5h1.5z" clip-rule="evenodd"></path></svg>' +
                '</span>' +
            '</span>' +
            /* 锁屏层：静止态可见，点击后上移淡出（原版 group-hover 行为） */
            '<span class="mie-ape-lock">' +
                '<span class="mie-ape-date">TUESDAY, 10 DEC</span>' +
                '<span class="mie-ape-clock">09:41</span>' +
                '<span class="mie-ape-quick">' +
                    '<span class="mie-ape-qbtn"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M11.412 15.655L9.75 21.75l3.745-4.012M9.257 13.5H3.75l2.659-2.849m2.048-2.194L14.25 2.25 12 10.5h8.25l-4.707 5.043M8.457 8.457L3 3m5.457 5.457l7.086 7.086m0 0L21 21"></path></svg></span>' +
                    '<span class="mie-ape-qbtn"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z"></path></svg></span>' +
                '</span>' +
                '<span class="mie-ape-homebar"></span>' +
            '</span>' +
        '</span>' +
        '<span class="mie-ape-island">' +
            '<span class="mie-ape-island-in">' +
                '<span class="mie-ape-island-album">' +
                    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M19.952 1.651a.75.75 0 01.298.599V16.303a3 3 0 01-2.176 2.884l-1.32.377a2.553 2.553 0 11-1.403-4.909l2.311-.66a1.5 1.5 0 001.088-1.442V6.994l-9 2.572v9.737a3 3 0 01-2.176 2.884l-1.32.377a2.553 2.553 0 11-1.402-4.909l2.31-.66a1.5 1.5 0 001.088-1.442V9.017 5.25a.75.75 0 01.544-.721l10.5-3a.75.75 0 01.658.122z" clip-rule="evenodd"></path></svg>' +
                '</span>' +
                '<span class="mie-ape-island-meta">' +
                    '<span class="mie-ape-island-title">Playing Music</span>' +
                    '<span class="mie-ape-island-artist">Artist Name</span>' +
                '</span>' +
                '<span class="mie-ape-eq"><span></span><span></span><span></span></span>' +
            '</span>' +
        '</span>' +
        '<span class="mie-ape-shine"></span>' +
        '<span class="mie-ape-btn mie-ape-btn-r"></span>' +
        '<span class="mie-ape-btn mie-ape-btn-l1"></span>' +
        '<span class="mie-ape-btn mie-ape-btn-l2"></span>' +
        '<span class="mie-ape-btn mie-ape-btn-l3"></span>' +
    '</span>';
}

/* 样式3：霓虹渐变手机 (Uiverse · google_4193 quick-kangaroo-31 原版还原) */
function peekPhoneInnerKang() {
    return '<span class="mie-kang-card">' +
        '<span class="mie-kang-btn1"></span>' +
        '<span class="mie-kang-btn2"></span>' +
        '<span class="mie-kang-btn3"></span>' +
        '<span class="mie-kang-btn4"></span>' +
        '<span class="mie-kang-int">' +
            '<span class="mie-kang-hello">Hello<span class="mie-kang-hidden">uiverse</span></span>' +
        '</span>' +
        '<span class="mie-kang-top">' +
            '<span class="mie-kang-camera"><span class="mie-kang-camint"></span></span>' +
            '<span class="mie-kang-speaker"></span>' +
        '</span>' +
    '</span>';
}

/* 样式4：白色小海豹（悬浮小手机专用，纯 SVG 矢量微缩版，屏幕可 .lit 亮屏） */
var _ppCaseIconSeq = 0;
function peekPhoneInnerSeal() {
    const u = 'ppSeal' + (++_ppCaseIconSeq) + '_';
    const body = 'M 250 438 C 250 352 316 306 450 298 C 584 306 650 352 650 438 L 650 966 C 650 1022 606 1064 550 1064 L 350 1064 C 294 1064 250 1022 250 966 Z';
    return '<span class="mie-case-wrap">' +
    `<svg class="mie-case-svg" viewBox="214 286 490 794" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
            <linearGradient id="${u}body" gradientUnits="userSpaceOnUse" x1="262" y1="310" x2="652" y2="1076">
                <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#fbfcfd"/>
                <stop offset=".8" stop-color="#f2f6fa"/><stop offset="1" stop-color="#e4ecf3"/>
            </linearGradient>
            <linearGradient id="${u}muz" x1="0" y1="0" x2=".6" y2="1">
                <stop offset="0" stop-color="#e2deda"/><stop offset=".55" stop-color="#c9c4bf"/><stop offset="1" stop-color="#aaa49e"/>
            </linearGradient>
            <linearGradient id="${u}nose" x1="0" y1="0" x2=".6" y2="1">
                <stop offset="0" stop-color="#7e6558"/><stop offset="1" stop-color="#523d34"/>
            </linearGradient>
            <linearGradient id="${u}bezel" x1="0" y1="0" x2=".4" y2="1">
                <stop offset="0" stop-color="#d7e3ee"/><stop offset=".5" stop-color="#c5d4e2"/><stop offset="1" stop-color="#e9f1f7"/>
            </linearGradient>
            <linearGradient id="${u}screen" x1="0" y1="0" x2=".7" y2="1">
                <stop offset="0" stop-color="#283041"/><stop offset=".22" stop-color="#111722"/>
                <stop offset=".7" stop-color="#080c15"/><stop offset="1" stop-color="#1a2233"/>
            </linearGradient>
            <linearGradient id="${u}side" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#fff" stop-opacity=".17"/><stop offset=".55" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
            </linearGradient>
            <radialGradient id="${u}glass" cx=".5" cy=".5" r=".5">
                <stop offset="0" stop-color="#dceeff" stop-opacity=".32"/><stop offset=".55" stop-color="#dceeff" stop-opacity=".1"/><stop offset="1" stop-color="#dceeff" stop-opacity="0"/>
            </radialGradient>
            <linearGradient id="${u}lit" x1="0" y1="0" x2=".6" y2="1">
                <stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#e9f8ff"/>
                <stop offset=".72" stop-color="#c6e8ff"/><stop offset="1" stop-color="#9fd4fb"/>
            </linearGradient>
            <radialGradient id="${u}litGlow" cx=".42" cy=".38" r=".65">
                <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".55" stop-color="#eaf8ff" stop-opacity=".35"/><stop offset="1" stop-color="#bfe4ff" stop-opacity="0"/>
            </radialGradient>
            <linearGradient id="${u}fish" x1="0" y1="0" x2=".8" y2="1">
                <stop offset="0" stop-color="#b9e6ff"/><stop offset=".6" stop-color="#7cc4f1"/><stop offset="1" stop-color="#549fd6"/>
            </linearGradient>
            <pattern id="${u}plush" width="38" height="38" patternUnits="userSpaceOnUse" patternTransform="rotate(14)">
                <circle cx="7" cy="9" r="2.2" fill="#a9bccf" opacity=".34"/><circle cx="24" cy="17" r="1.9" fill="#9fb4c8" opacity=".28"/>
                <circle cx="14" cy="30" r="2" fill="#a9bccf" opacity=".3"/><circle cx="32" cy="32" r="1.7" fill="#fff" opacity=".8"/><circle cx="33" cy="6" r="2" fill="#fff" opacity=".7"/>
            </pattern>
            <clipPath id="${u}bodyClip">
                <path d="${body}"/>
                <ellipse cx="245" cy="404" rx="20" ry="22" transform="rotate(-14 245 404)"/>
                <ellipse cx="655" cy="404" rx="20" ry="22" transform="rotate(14 655 404)"/>
            </clipPath>
            <clipPath id="${u}scrClip"><rect x="300" y="446" width="300" height="560" rx="44"/></clipPath>
        </defs>
        <g fill="#d3dee8" opacity=".95">
            <path d="M 258 448 C 258 362 324 316 458 308 C 592 316 658 362 658 448 L 658 978 C 658 1034 614 1076 558 1076 L 358 1076 C 302 1076 258 1034 258 978 Z"/>
            <ellipse cx="253" cy="414" rx="20" ry="22" transform="rotate(-14 253 414)"/>
            <ellipse cx="663" cy="414" rx="20" ry="22" transform="rotate(14 663 414)"/>
        </g>
        <g fill="#ffffff" stroke="#c6d8e7" stroke-width="2.6">
            <path d="M 246 438 C 246 348 314 301 450 293 C 586 301 654 348 654 438 L 654 970 C 654 1030 610 1072 550 1072 L 350 1072 C 290 1072 246 1030 246 970 Z"/>
            <ellipse cx="245" cy="404" rx="22" ry="24" transform="rotate(-14 245 404)"/>
            <ellipse cx="655" cy="404" rx="22" ry="24" transform="rotate(14 655 404)"/>
        </g>
        <g fill="url(#${u}body)">
            <path d="${body}"/>
            <ellipse cx="245" cy="404" rx="20" ry="22" transform="rotate(-14 245 404)"/>
            <ellipse cx="655" cy="404" rx="20" ry="22" transform="rotate(14 655 404)"/>
        </g>
        <g clip-path="url(#${u}bodyClip)">
            <rect x="220" y="290" width="460" height="785" fill="url(#${u}plush)"/>
            <ellipse cx="322" cy="380" rx="170" ry="140" fill="#ffffff" opacity=".62"/>
            <ellipse cx="450" cy="1064" rx="210" ry="52" fill="#9fb4c8" opacity=".16"/>
            <path d="M 310 338 Q 450 294 590 338" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".85"/>
            <path d="M 318 405 Q 450 424 582 405" fill="none" stroke="#a9bccf" stroke-width="7" stroke-linecap="round" opacity=".3"/>
            <path d="M 260 500 C 254 660 256 850 274 978" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".65"/>
        </g>
        <rect x="643" y="742" width="13" height="78" rx="6.5" fill="#c7d5e2"/>
        <rect x="646" y="746" width="7" height="70" rx="3.5" fill="#dbe6ef" opacity=".8"/>
        <g transform="translate(450 358) scale(1.1) translate(-450 -358)">
            <circle cx="422" cy="328" r="4.6" fill="#b3ada8"/><circle cx="478" cy="328" r="4.6" fill="#b3ada8"/>
            <circle cx="414" cy="352" r="10.6" fill="#3d2c24"/><circle cx="414" cy="352" r="8.5" fill="#241711"/>
            <circle cx="486" cy="352" r="10.6" fill="#3d2c24"/><circle cx="486" cy="352" r="8.5" fill="#241711"/>
            <circle cx="410.2" cy="348" r="3.2" fill="#ffffff"/><circle cx="417.4" cy="356" r="1.5" fill="#ffffff" opacity=".8"/>
            <circle cx="482.2" cy="348" r="3.2" fill="#ffffff"/><circle cx="489.4" cy="356" r="1.5" fill="#ffffff" opacity=".8"/>
            <ellipse cx="435" cy="379" rx="12" ry="11.4" fill="url(#${u}muz)"/>
            <ellipse cx="465" cy="379" rx="12" ry="11.4" fill="url(#${u}muz)"/>
            <ellipse cx="430.6" cy="374.5" rx="4.2" ry="2.5" fill="#ffffff" opacity=".4"/>
            <ellipse cx="469.4" cy="374.5" rx="4.2" ry="2.5" fill="#ffffff" opacity=".4"/>
            <path d="M444.5 371.5 Q 450 366.5 455.5 371.5 Q 457.5 377.5 450 381.5 Q 442.5 377.5 444.5 371.5 Z" fill="url(#${u}nose)"/>
            <ellipse cx="447" cy="370.2" rx="2.5" ry="1.3" fill="#ffffff" opacity=".32"/>
            <path d="M450 381.5 L450 386.5 M450 386.5 Q 444 392.5 438 388 M450 386.5 Q 456 392.5 462 388" fill="none" stroke="#6b574c" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
        <g>
            <path d="M 636 426 C 654 446 664 468 670 494" fill="none" stroke="#b7d1e6" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7"/>
            <circle cx="645" cy="442" r="3.6" fill="#f7fbff" stroke="#c5d8e8" stroke-width="1.2"/>
            <circle cx="663" cy="476" r="3.4" fill="#eaf6ff" stroke="#c5d8e8" stroke-width="1.2"/>
            <g transform="translate(676 500) rotate(18)">
                <path d="M-12 0 L-28 -12 Q-22 0 -28 12 Z" fill="#7fc1eb"/>
                <ellipse cx="-1" cy="0" rx="17" ry="11" fill="url(#${u}fish)"/>
                <path d="M-7 -9 Q 1 -15 9 -9" fill="#c9ebff" opacity=".65"/>
                <circle cx="-9" cy="-2" r="2.6" fill="#27445c"/><circle cx="-9.8" cy="-2.8" r="1" fill="#ffffff"/>
                <path d="M3 4 Q 8 8 13 2" fill="none" stroke="#4b8fbe" stroke-width="1.8" stroke-linecap="round" opacity=".7"/>
            </g>
        </g>
        <rect x="290" y="436" width="320" height="580" rx="52" fill="url(#${u}bezel)"/>
        <rect x="300" y="446" width="300" height="560" rx="44" fill="url(#${u}screen)"/>
        <g clip-path="url(#${u}scrClip)">
            <rect x="300" y="446" width="195" height="560" fill="url(#${u}side)"/>
            <ellipse cx="366" cy="540" rx="168" ry="132" fill="url(#${u}glass)" opacity=".75"/>
            <g class="mie-case-lit mie-seal-lit">
                <rect x="300" y="446" width="300" height="560" fill="url(#${u}lit)"/>
                <ellipse cx="450" cy="618" rx="188" ry="205" fill="url(#${u}litGlow)" opacity=".95"/>
                <rect x="388" y="548" width="124" height="20" rx="10" fill="#ffffff" opacity=".8"/>
                <rect x="408" y="640" width="84" height="10" rx="5" fill="#ffffff" opacity=".5"/>
                <path d="M 310 520 L 462 446 L 542 446 L 342 592 Z" fill="#ffffff" opacity=".28"/>
            </g>
        </g>
        <rect x="300" y="446" width="300" height="560" rx="44" fill="none" stroke="#10141b" stroke-width="4"/>
        <rect x="303" y="449" width="294" height="554" rx="41" fill="none" stroke="#ffffff" stroke-width="1.5" opacity=".15"/>
        <rect class="mie-case-lit-rim" x="300" y="446" width="300" height="560" rx="44" fill="none" stroke="#ffffff" stroke-width="6"/>
        <rect x="400" y="459" width="100" height="24" rx="12" fill="#05070c"/>
    </svg>` + '</span>';
}
/* 样式5：暗夜小恶魔（悬浮小手机专用，纯 SVG 矢量微缩版，屏幕可 .lit 亮屏） */
function peekPhoneInnerDemon() {
    const u = 'ppDemon' + (++_ppCaseIconSeq) + '_';
    const wing = 'M 256 706 C 200 648 136 606 68 598 C 80 636 78 668 58 706 C 92 690 128 690 158 704 C 152 740 150 770 156 800 C 184 772 214 762 240 772 C 246 790 252 806 260 820 Z';
    const horn = 'M 346 404 C 306 354 290 288 308 230 C 316 204 331 186 352 172 C 352 214 358 256 374 298 C 388 335 406 372 424 404 Z';
    const wingInner =
        `<path d="${wing}" fill="url(#${u}wing)" stroke="#141217" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M 246 690 C 198 642 138 608 82 602 C 118 624 170 660 216 706 Z" fill="#a9a4b1" opacity=".3"/>
        <path d="M 168 718 C 162 744 160 770 164 790 C 184 768 208 758 230 766 C 206 748 186 734 168 718 Z" fill="#625d69" opacity=".26"/>
        <path d="M 252 700 C 198 646 136 606 72 600" fill="none" stroke="#0c0b0f" stroke-width="5" stroke-linecap="round" opacity=".55"/>
        <path d="M 252 716 C 220 736 186 760 160 792" fill="none" stroke="#0a090d" stroke-width="4.5" stroke-linecap="round" opacity=".5"/>
        <path d="M 88 626 C 92 650 88 674 74 696 C 100 682 126 682 148 694 C 144 722 142 750 148 776 C 174 752 202 744 228 754" fill="none" stroke="#c9c3ce" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="6 7" opacity=".45"/>`;
    const hornInner =
        `<path d="${horn}" fill="url(#${u}horn)" stroke="#7d0a14" stroke-width="3.4" stroke-linejoin="round"/>
        <path d="M 318 248 C 309 288 314 332 336 368" fill="none" stroke="#ffd2cb" stroke-width="7" stroke-linecap="round" opacity=".5"/>
        <path d="M 328 206 C 320 222 315 240 313 262" fill="none" stroke="#fff0ec" stroke-width="3.4" stroke-linecap="round" opacity=".6"/>
        <path d="M 351 359 Q 374 347 403 356" fill="none" stroke="#8f0d18" stroke-width="3.6" stroke-linecap="round" opacity=".4"/>
        <path d="M 344 328 Q 364 318 390 326" fill="none" stroke="#ffb3a8" stroke-width="2.4" stroke-linecap="round" opacity=".35"/>`;
    return '<span class="mie-case-wrap">' +
    `<svg class="mie-case-svg" viewBox="42 232 816 1012" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
            <linearGradient id="${u}body" gradientUnits="userSpaceOnUse" x1="264" y1="380" x2="650" y2="1218">
                <stop offset="0" stop-color="#302d36"/><stop offset=".35" stop-color="#201e25"/>
                <stop offset=".72" stop-color="#141319"/><stop offset="1" stop-color="#0a090d"/>
            </linearGradient>
            <linearGradient id="${u}horn" gradientUnits="userSpaceOnUse" x1="322" y1="190" x2="410" y2="400">
                <stop offset="0" stop-color="#ff9a8f"/><stop offset=".28" stop-color="#f0343e"/>
                <stop offset=".68" stop-color="#c81725"/><stop offset="1" stop-color="#7c0a15"/>
            </linearGradient>
            <linearGradient id="${u}wing" x1="0" y1="0" x2=".85" y2="1">
                <stop offset="0" stop-color="#5b5661"/><stop offset=".35" stop-color="#3d3a43"/>
                <stop offset=".72" stop-color="#25232a"/><stop offset="1" stop-color="#151419"/>
            </linearGradient>
            <linearGradient id="${u}bezel" x1="0" y1="0" x2=".45" y2="1">
                <stop offset="0" stop-color="#3b3843"/><stop offset=".5" stop-color="#17151b"/><stop offset="1" stop-color="#34313b"/>
            </linearGradient>
            <linearGradient id="${u}screen" x1="0" y1="0" x2=".7" y2="1">
                <stop offset="0" stop-color="#272432"/><stop offset=".24" stop-color="#0e0c14"/>
                <stop offset=".72" stop-color="#07060b"/><stop offset="1" stop-color="#18141f"/>
            </linearGradient>
            <linearGradient id="${u}side" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#fff" stop-opacity=".11"/><stop offset=".55" stop-color="#fff" stop-opacity=".035"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
            </linearGradient>
            <radialGradient id="${u}glass" cx=".5" cy=".5" r=".5">
                <stop offset="0" stop-color="#d9d0f2" stop-opacity=".26"/><stop offset=".55" stop-color="#d9d0f2" stop-opacity=".08"/><stop offset="1" stop-color="#d9d0f2" stop-opacity="0"/>
            </radialGradient>
            <linearGradient id="${u}lit" x1="0" y1="0" x2=".7" y2="1">
                <stop offset="0" stop-color="#ffe6df"/><stop offset=".28" stop-color="#ff9a90"/>
                <stop offset=".58" stop-color="#df3b4d"/><stop offset=".82" stop-color="#8c1a3c"/><stop offset="1" stop-color="#3a102c"/>
            </linearGradient>
            <radialGradient id="${u}litGlow" cx=".4" cy=".35" r=".6">
                <stop offset="0" stop-color="#fff3ef" stop-opacity=".9"/><stop offset=".5" stop-color="#ffb0a8" stop-opacity=".35"/><stop offset="1" stop-color="#ff5b66" stop-opacity="0"/>
            </radialGradient>
            <pattern id="${u}fur" width="24" height="32" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
                <path d="M 4 6 q 3 8 1 18" stroke="#7f7a8c" stroke-width="1.8" fill="none" opacity=".35" stroke-linecap="round"/>
                <path d="M 14 2 q 3 8 1 18" stroke="#000" stroke-width="2.2" fill="none" opacity=".4" stroke-linecap="round"/>
                <path d="M 20 16 q 2 6 0 12" stroke="#8d8799" stroke-width="1.5" fill="none" opacity=".28" stroke-linecap="round"/>
            </pattern>
            <clipPath id="${u}bodyClip"><rect x="250" y="380" width="400" height="838" rx="100"/></clipPath>
            <clipPath id="${u}scrClip"><rect x="288" y="438" width="324" height="720" rx="46"/></clipPath>
        </defs>
        <g>
            <g transform="translate(16 0)">${wingInner}</g>
            <g transform="translate(884 0) scale(-1 1)">${wingInner}</g>
        </g>
        <g>
            <g transform="translate(385 404) scale(0.64) translate(-385 -404)">${hornInner}</g>
            <g transform="translate(900 0) scale(-1 1)"><g transform="translate(385 404) scale(0.64) translate(-385 -404)">${hornInner}</g></g>
        </g>
        <rect x="241" y="371" width="418" height="856" rx="108" fill="#18171d"/>
        <rect x="246" y="376" width="408" height="846" rx="104" fill="#211f27"/>
        <rect x="258" y="390" width="400" height="838" rx="100" fill="#07060a"/>
        <rect x="250" y="380" width="400" height="838" rx="100" fill="url(#${u}body)"/>
        <g clip-path="url(#${u}bodyClip)">
            <rect x="235" y="365" width="430" height="870" fill="url(#${u}fur)" opacity=".8"/>
            <ellipse cx="350" cy="450" rx="180" ry="140" fill="#8e8998" opacity=".18"/>
            <ellipse cx="560" cy="1130" rx="170" ry="210" fill="#000" opacity=".34"/>
            <path d="M 262 500 C 256 660 256 940 276 1100" fill="none" stroke="#9c96a6" stroke-width="4.5" stroke-linecap="round" opacity=".32"/>
            <path d="M 342 388 Q 450 380 558 388" fill="none" stroke="#a7a1b0" stroke-width="4.5" stroke-linecap="round" opacity=".28"/>
        </g>
        <rect x="250" y="380" width="400" height="838" rx="100" fill="none" stroke="#2a2730" stroke-width="3.5"/>
        <rect x="642" y="820" width="14" height="98" rx="7" fill="#0a090d"/>
        <rect x="644" y="824" width="8" height="90" rx="4" fill="#514d5a" opacity=".4"/>
        <rect x="642" y="944" width="13" height="56" rx="6.5" fill="#0a090d"/>
        <rect x="278" y="428" width="344" height="740" rx="54" fill="url(#${u}bezel)"/>
        <rect x="288" y="438" width="324" height="720" rx="46" fill="url(#${u}screen)"/>
        <g clip-path="url(#${u}scrClip)">
            <rect x="288" y="438" width="205" height="720" fill="url(#${u}side)"/>
            <ellipse cx="358" cy="545" rx="180" ry="155" fill="url(#${u}glass)" opacity=".75"/>
            <g class="mie-case-lit mie-demon-lit">
                <rect x="288" y="438" width="324" height="720" fill="url(#${u}lit)"/>
                <ellipse cx="445" cy="640" rx="200" ry="260" fill="url(#${u}litGlow)" opacity=".95"/>
                <rect x="368" y="548" width="164" height="24" rx="12" fill="#ffffff" opacity=".82"/>
                <rect x="402" y="660" width="96" height="12" rx="6" fill="#ffffff" opacity=".5"/>
                <path d="M 300 520 L 470 438 L 560 438 L 330 600 Z" fill="#ffffff" opacity=".26"/>
            </g>
        </g>
        <rect x="288" y="438" width="324" height="720" rx="46" fill="none" stroke="#050409" stroke-width="4"/>
        <rect x="291" y="441" width="318" height="714" rx="43" fill="none" stroke="#b9b2c7" stroke-width="1.5" opacity=".18"/>
        <rect class="mie-case-lit-rim" x="288" y="438" width="324" height="720" rx="46" fill="none" stroke="#ffd9d2" stroke-width="6"/>
        <circle cx="450" cy="466" r="6" fill="#050409"/>
        <circle cx="450" cy="466" r="6" fill="none" stroke="#4a4458" stroke-width="1.4" opacity=".8"/>
        <circle cx="448.4" cy="464.4" r="1.4" fill="#8e86a3" opacity=".5"/>
    </svg>` + '</span>';
}

function peekPhoneInner(style) {
    if (style === 'ape') return peekPhoneInnerApe();
    if (style === 'kang') return peekPhoneInnerKang();
    if (style === 'seal') return peekPhoneInnerSeal();
    if (style === 'demon') return peekPhoneInnerDemon();
    return peekPhoneInnerEmu();
}

/* 右上角查手机图标显隐唯一入口（openChatRoom / 设置开关 / 手机样式切换共用）
   2026-12-26 起：聊天页顶部「查手机」图标统一隐藏 —— 不管角色有没有开启「显示查手机图标」、
   有没有自定义气泡 CSS 接管，图标都不显示（只隐视觉，原位置点击热区保留）。 */
function applyPeekBtnVisibility(chat) {
    const peekBtn = document.getElementById('peek-btn');
    if (!peekBtn) return;
    peekBtn.classList.remove('mie-peek-css-takeover');
    peekBtn.classList.add('mie-peek-hidden');
    // 用 inline !important，压过主题里的 opacity:1 !important
    peekBtn.style.setProperty('opacity', '0', 'important');
    peekBtn.style.setProperty('pointer-events', 'auto', 'important');   // 透明时也保持可点
}

/* 进入聊天室时按角色设置替换右上角手机图标（openChatRoom 调用） */
function renderPeekPhoneIcon(chat) {
    const peekBtn = document.getElementById('peek-btn');
    // 显隐先处理，且不依赖手机图标节点是否存在（换主题时节点可能被替换掉）
    if (peekBtn && chat && currentChatType === 'private') {
        applyPeekBtnVisibility(chat);
    }
    const holder = peekBtn && peekBtn.querySelector('.mie-peek-phone');
    if (!holder) return;
    const style = (chat && chat.phoneStyle) || 'emu';
    holder.className = 'mie-peek-phone mie-st-' + style;
    holder.innerHTML = peekPhoneInner(style);
}

if (typeof window !== 'undefined') {
    window.renderPeekPhoneIcon = renderPeekPhoneIcon;
    window.applyPeekBtnVisibility = applyPeekBtnVisibility;
}
