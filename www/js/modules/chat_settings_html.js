// 角色专属提示音的试听按钮（SVG 播放三角，与全局消息提示音弹窗同款）
const CHAR_SND_PLAY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>';

const chatSettingsHtml = `
        <!-- 夜间风格：来自「更多」页预设的背景层（在内容之下） -->
        <div id="cs-bg-layer" aria-hidden="true">
            <video id="cs-bg-video" muted loop playsinline webkit-playsinline preload="auto"></video>
            <img id="cs-bg-img" alt="">
        </div>
        <header class="app-header">
            <button class="back-btn lgb-glass-button" data-target="chat-room-screen"><canvas aria-hidden="true" data-glass-canvas style="position:absolute;z-index:-1;pointer-events:none;width:0;height:0"></canvas><span class="lgb-label">‹</span></button>
            <div class="title-container">
                <h1 class="title">聊天设置</h1>
            </div>
            <div class="placeholder" style="display:flex;justify-content:flex-end;align-items:center;padding-right:14px;">
                <button type="submit" form="chat-settings-form" class="lgb-glass-button" id="chat-settings-save-btn"><canvas aria-hidden="true" data-glass-canvas style="position:absolute;z-index:-1;pointer-events:none;width:0;height:0"></canvas><span class="lgb-label">保存</span></button>
            </div>
        </header>
        <main class="content">
            <div class="kkt-settings-container">
                <!-- 个人资料部分 -->
                <div class="kkt-profile-section">
                    <img src="" alt="Avatar" id="setting-char-avatar-preview" class="kkt-profile-avatar" onclick="document.getElementById('setting-char-avatar-upload').click()">
                    <div class="kkt-profile-name" id="setting-char-name-display"></div>
                    <!-- 隐藏的文件上传input -->
                    <input type="file" id="setting-char-avatar-upload" accept="image/*" style="display:none;">
                </div>

                <!-- Tab 导航栏 -->
                <div class="settings-tabs">
                    <div class="settings-tab-item active" data-tab="setting-tab-basic">设定</div>
                    <div class="settings-tab-item" data-tab="setting-tab-func">功能</div>
                    <div class="settings-tab-item" data-tab="setting-tab-style">美化</div>
                    <div class="settings-tab-item" data-tab="setting-tab-exclusive">专属</div>
                </div>

                <form id="chat-settings-form">
                    
                    <!-- 【设定】Tab 内容 -->
                    <div id="setting-tab-basic" class="settings-tab-content active">
                        <!-- 角色信息分组 -->
                        <div class="kkt-group">
                            <div class="kkt-item a-avatar-row" id="cs-row-char-avatar" data-a-only style="cursor:pointer;" onclick="document.getElementById('setting-char-avatar-upload').click()">
                                <div class="kkt-item-label">角色头像</div>
                                <div class="kkt-item-control a-avatar-row-control">
                                    <span class="a-avatar-row-preview"><img src="" alt="" id="setting-char-avatar-row-preview"></span>
                                </div>
                            </div>
                            <div class="kkt-item" id="cs-row-realname">
                                <div class="kkt-item-label">角色真名</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-char-realname" autocomplete="off" style="text-align:right; border:none; background:transparent;">
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">备注名</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-char-remark" autocomplete="off" style="text-align:right; border:none; background:transparent;">
                                </div>
                            </div>
                            <div class="kkt-item" id="cs-row-charpersona" style="flex-direction:column; align-items:flex-start;">
                                <div class="kkt-item-label" style="margin-bottom:8px;">角色人设</div>
                                <textarea id="setting-char-persona" class="ios-glass-input" style="width:100%; min-height:80px; padding:12px 14px; border-radius:16px; background:rgba(255,255,255,.72); -webkit-backdrop-filter:blur(16px) saturate(1.7); backdrop-filter:blur(16px) saturate(1.7); border:1px solid rgba(255,255,255,.85); box-shadow:0 6px 18px rgba(28,28,30,.08), 0 1px 3px rgba(28,28,30,.05), inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 .5px rgba(255,255,255,.6); font-size:calc(14px * var(--app-font-scale, 1)); color:#1c1c1e; outline:none; box-sizing:border-box; resize:vertical;" placeholder="详细描述角色的性格..."></textarea>
                            </div>
                            <!-- 表情包 -->
                            <div data-a-hide class="kkt-item" style="align-items:center;">
                                <div class="kkt-item-label">表情包</div>
                                <div class="kkt-item-control" style="display:flex;align-items:center;gap:10px;">
                                    <button type="button" id="edit-char-sticker-groups-btn" class="btn btn-small btn-secondary cs-pill-btn">编辑</button>
                                </div>
                            </div>
                            <!-- 颜文字 -->
                            <div data-a-hide class="kkt-item" style="align-items:center;">
                                <div class="kkt-item-label">颜文字</div>
                                <div class="kkt-item-control" style="display:flex;align-items:center;gap:10px;">
                                    <button type="button" id="edit-char-kaomoji-groups-btn" class="btn btn-small btn-secondary cs-pill-btn">编辑</button>
                                </div>
                            </div>
                        </div>

                        <!-- 关联世界书 -->
                        <div class="kkt-group" id="cs-group-worldbook" style="margin-top:15px;">
                            <div class="kkt-item" style="flex-direction: column; align-items: stretch; padding-bottom: 0;">
                                <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 15px;">
                                    <div class="kkt-item-label">关联世界书</div>
                                    <div class="kkt-item-control">
                                        <button type="button" id="link-world-book-btn" class="btn btn-small btn-secondary cs-pill-btn">设置</button>
                                    </div>
                                </div>
                                <div id="private-bound-worldbooks-wrapper" style="display: none; padding-bottom: 10px;">
                                    <div id="private-bound-worldbooks-toggle" style="font-size: calc(12px * var(--app-font-scale, 1)); color: #999; cursor: pointer; display: flex; align-items: center; gap: 4px;">
                                        <span>已绑定世界书 (<span id="private-bound-count">0</span>)</span>
                                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 0.3s;"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                    </div>
                                    <div id="private-bound-worldbooks-container" style="display: none; padding-top: 8px;">
                                        <div id="private-bound-worldbooks-list" style="display: flex; flex-direction: column; gap: 4px;"></div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- 我的信息分组 -->
                        <div class="kkt-group" id="cs-group-mine" style="margin-top:15px;">
                            <div class="kkt-item">
                                <div class="kkt-item-label">我的头像</div>
                                <div class="kkt-item-control" onclick="document.getElementById('setting-my-avatar-upload').click()">
                                    <img src="" id="setting-my-avatar-preview" class="kkt-small-avatar">
                                    <span class="kkt-arrow">›</span>
                                </div>
                                <input type="file" id="setting-my-avatar-upload" accept="image/*" style="display:none;">
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">我的名字</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-my-name" autocomplete="off" style="text-align:right; border:none; background:transparent;">
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">我的昵称</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-my-remark-name" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="为空时显示我的名字">
                                </div>
                            </div>
                            <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                <div class="kkt-item-label" style="margin-bottom:8px;">我的人设</div>
                                <textarea id="setting-my-persona" class="ios-glass-input" style="width:100%; min-height:60px; padding:12px 14px; border-radius:16px; background:rgba(255,255,255,.72); -webkit-backdrop-filter:blur(16px) saturate(1.7); backdrop-filter:blur(16px) saturate(1.7); border:1px solid rgba(255,255,255,.85); box-shadow:0 6px 18px rgba(28,28,30,.08), 0 1px 3px rgba(28,28,30,.05), inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 .5px rgba(255,255,255,.6); font-size:calc(14px * var(--app-font-scale, 1)); color:#1c1c1e; outline:none; box-sizing:border-box; resize:vertical;" placeholder="描述你的形象..."></textarea>
                            </div>
                            <!-- 人设预设 -->
                            <div class="kkt-item">
                                 <div class="kkt-item-label">人设预设</div>
                                 <div class="kkt-item-control">
                                     <select id="mypersona-preset-select" style="border:none; bg:transparent; width:100px;"><option value="">选择</option></select>
                                     <button type="button" id="mypersona-apply-btn" class="btn btn-small" style="padding:4px 8px; margin-left:5px;">应用</button>
                                     <button type="button" id="mypersona-save-btn" class="btn btn-small" style="padding:4px 8px; margin-left:5px;">存</button>
                                     <button type="button" id="mypersona-manage-btn" class="btn btn-small" style="padding:4px 8px; margin-left:5px;">管</button>
                                 </div>
                            </div>
                        </div>
                    </div>

                    <!-- 【功能】Tab 内容 -->
                    <div id="setting-tab-func" class="settings-tab-content">
                        <!-- 状态栏预设（折叠入口：开启角色状态栏后显示在功能区域最上面） -->
                        <div class="kkt-group" id="status-preset-collapse-group" style="margin-top:15px; display:none;">
                            <div class="kkt-item" id="status-preset-toggle-row" style="cursor:pointer;" onclick="(
                                function(){
                                    const body = document.getElementById('status-preset-body');
                                    const arrow = document.getElementById('status-preset-arrow');
                                    const open = body.style.display !== 'none';
                                    body.style.display = open ? 'none' : 'block';
                                    arrow.style.transform = open ? '' : 'rotate(90deg)';
                                }
                            )(); return false;">
                                <div class="kkt-item-label">状态栏预设</div>
                                <div class="kkt-item-control">
                                    <span class="kkt-arrow" id="status-preset-arrow">›</span>
                                </div>
                            </div>
                            <div id="status-preset-body" style="display:none; padding: 4px 0 6px;">
                                <div class="kkt-item">
                                    <div class="kkt-item-label">选择预设</div>
                                    <div class="kkt-item-control">
                                        <select id="setting-status-preset-select" style="border:none; background:transparent; text-align:right; max-width:160px;">
                                            <option value="">选择</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="kkt-item">
                                    <div class="kkt-item-label">随机预设</div>
                                    <div class="kkt-item-control">
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-status-random-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                </div>
                                <div class="kkt-item">
                                    <div class="kkt-item-label">每 x 轮生成一次</div>
                                    <div class="kkt-item-control">
                                        <input type="number" id="setting-status-history-limit" value="3" min="0" style="width:50px; text-align:right; border:none;">
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- 聊天增强 -->
                        <div class="kkt-group">
                            <div class="kkt-item">
                                <div class="kkt-item-label">最大记忆轮数</div>
                                <div class="kkt-item-control">
                                    <input type="number" id="setting-max-memory" value="100" min="1" style="width:50px; text-align:right; border:none;">
                                </div>
                            </div>
                            <div data-a-hide class="kkt-item">
                                <div class="kkt-item-label">双语聊天模式</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch" data-ios-cb-skip>
                                        <input type="checkbox" id="setting-bilingual-mode" data-ios-cb-skip>
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div data-a-hide class="kkt-item" id="setting-bilingual-style-container">
                                <div class="kkt-item-label">翻译显示样式</div>
                                <div class="kkt-item-control">
                                    <select id="setting-bilingual-style" style="border:none; background:transparent; text-align:right;">
                                        <option value="under">气泡外 (默认)</option>
                                        <option value="inner">气泡内</option>
                                        <option value="inner-no-line">气泡内 (无分割线)</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">自定义回复条数</div>
                                <div class="kkt-item-control">
                                    <label class="fc-billiard-switch" data-ios-cb-skip>
                                        <input type="checkbox" id="setting-reply-count-enabled" data-ios-cb-skip>
                                        <div class="slider">
                                            <div class="lever-stick">
                                                <div class="face-top">${'<div></div>'.repeat(4)}</div>
                                                <div class="face-front">${'<div></div>'.repeat(18)}</div>
                                                <div class="face-side">${'<div></div>'.repeat(20)}</div>
                                            </div>
                                            <div class="lever-base inner">${'<div></div>'.repeat(20)}</div>
                                            <div class="lever-base outer">
                                                <div class="face-top">${'<div></div>'.repeat(16)}</div>
                                                <div class="face-front">${'<div></div>'.repeat(16)}</div>
                                                <div class="face-side">${'<div></div>'.repeat(12)}</div>
                                            </div>
                                            <div class="lever-base inside">
                                                <div class="face-front">${'<div></div>'.repeat(12)}</div>
                                                <div class="face-side">${'<div></div>'.repeat(4)}</div>
                                            </div>
                                            <div class="pixel-aux"></div>
                                        </div>
                                    </label>
                                </div>
                            </div>
                        
                            <div class="kkt-item" id="setting-reply-count-container" style="display: none;">
                                <div class="kkt-item-label">回复条数范围</div>
                                <div class="kkt-item-control" style="gap: 5px;">
                                    <input type="number" id="setting-reply-count-min" value="3" min="1" style="width:30px; text-align:center; border:none; background: rgba(0,0,0,0.05); border-radius: 4px;">
                                    <span style="color:#999;">-</span>
                                    <input type="number" id="setting-reply-count-max" value="8" min="1" style="width:30px; text-align:center; border:none; background: rgba(0,0,0,0.05); border-radius: 4px;">
                                </div>
                            </div>
                        </div>

                        <!-- 互动功能控制中心 -->
                        <div class="feature-control-center" style="margin-top: 15px;">
                            <div class="feature-grid">
                                <!-- 角色状态栏 -->
                                <div class="feature-card" data-feature="status">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M6 12h12M6 8h12M6 16h12"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-status-panel-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">角色状态栏</div>
                                    </div>
                                </div>

                                <!-- 主动发消息 -->
                                <div class="feature-card" data-feature="auto-reply">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path><path d="M7.5 10h.01M12 10h.01M16.5 10h.01"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-auto-reply-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">主动发消息</div>
                                    </div>
                                </div>

                                <!-- 镜像输入框：角色回复前在输入栏里公开起草/删改 -->
                                <div class="feature-card" data-feature="mirror-typing">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="5"></rect><path d="M7.5 10.5h.01M12 10.5h.01M16.5 10.5h.01"></path><path d="M7 14.5h7"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-mirror-typing-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">镜像输入框</div>
                                    </div>
                                </div>

                                <!-- 允许 TA 拉黑我 -->
                                <div data-a-hide class="feature-card" data-feature="allow-block-me">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M5.6 5.6l12.8 12.8"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-allow-block-me" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">允许 TA 拉黑我</div>
                                    </div>
                                </div>

                                <!-- 朋友圈互动 -->
                                <div data-a-hide class="feature-card" data-feature="moments">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-moments-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">朋友圈互动</div>
                                    </div>
                                </div>

                                <!-- 可发动态 -->
                                <div data-a-hide class="feature-card" data-feature="community">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-community-can-post" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">可发动态</div>
                                    </div>
                                </div>

                                <!-- 商城互动 -->
                                <div data-a-hide class="feature-card" data-feature="shop">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-shop-interaction-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">商城互动</div>
                                    </div>
                                </div>

                                <!-- 视频通话 -->
                                <div data-a-hide class="feature-card" data-feature="call">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-video-call-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">主动通话</div>
                                    </div>
                                </div>

                                <!-- 真实相册 -->
                                <div class="feature-card" data-feature="gallery">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-use-real-gallery" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">真实相册</div>
                                    </div>
                                </div>

                                <!-- 自动生图 -->
                                <div class="feature-card" data-feature="auto-image-gen">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.09 4.26L19 8l-3.5 3.41.83 4.82L12 14.77 7.67 16.23l.83-4.82L5 8l4.91-.74L12 3z"></path></svg>
                                        </div>
                                        <label class="kkt-switch" data-ios-cb-skip data-native-toggle>
                                            <input type="checkbox" id="setting-auto-image-gen-enabled" data-ios-cb-skip>
                                            <span class="kkt-slider"></span>
                                            </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">自动生图</div>
                                    </div>
                                </div>

                            </div>

                            <!-- 状态栏详细设置 -->
                            <div id="status-panel-settings-container" class="feature-details-panel">
                                <div class="kkt-group">
                                    <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                        <div class="kkt-item-label" style="margin-bottom:8px;">状态栏格式要求 (Prompt Suffix)</div>
                                        <textarea id="setting-status-prompt-suffix" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px; min-height:60px;" placeholder="例如：请在回复末尾输出状态码：[HP:xx]"></textarea>
                                    </div>
                                    <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                        <div class="kkt-item-label" style="margin-bottom:8px;">提取正则 (Regex Pattern)</div>
                                        <input type="text" id="setting-status-regex" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px;" placeholder="例如：\\[HP:(\\d+)\\]">
                                    </div>
                                    <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                        <div class="kkt-item-label" style="margin-bottom:8px;">正则替换式 (HTML Template)</div>
                                        <textarea id="setting-status-replace" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px; min-height:60px;" placeholder='例如：<div class="hp-bar" style="width:$1%"></div>'></textarea>
                                    </div>
                                </div>
                            </div>

                            <!-- 主动发消息详细设置 -->
                            <div id="auto-reply-settings-container" class="feature-details-panel">
                                <div class="kkt-group">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">安静多久后主动找你 (分钟)</div>
                                        <div class="kkt-item-control">
                                            <input type="number" id="setting-auto-reply-interval" value="60" min="1" style="width:50px; text-align:right; border:none; background: #f5f5f5; border-radius: 4px; padding: 4px;">
                                        </div>
                                    </div>
                                </div>
                            </div>

                        </div>

                        <!-- 灵动岛开关（整行可点击展开/收起设置） -->
                        <div data-a-hide class="kkt-group island-settings-group" id="island-settings-group">
                            <div class="kkt-item" id="island-toggle-row" style="cursor: pointer;" onclick="this.closest('.island-settings-group').classList.toggle('is-open')">
                                <div class="kkt-item-content">
                                    <div class="kkt-item-title">灵动岛</div>
                                </div>
                                <label class="fc-island-lamp" data-ios-cb-skip onclick="event.stopPropagation();">
                                    <input type="checkbox" id="setting-island-enabled" onchange="if(window.AIsland) window.AIsland.setOn(this.checked)" data-ios-cb-skip>
                                    <div class="lamp-block">
                                        <div class="face top">${'<div></div>'.repeat(16)}</div>
                                        <div class="face bottom">${'<div></div>'.repeat(16)}</div>
                                        <div class="face front">${'<div></div>'.repeat(16)}</div>
                                        <div class="face back">${'<div></div>'.repeat(16)}</div>
                                        <div class="face left">${'<div></div>'.repeat(16)}</div>
                                        <div class="face right">${'<div></div>'.repeat(16)}</div>
                                    </div>
                                </label>
                                <span class="kkt-arrow island-expand-arrow">›</span>
                            </div>
                            <!-- 刘海假岛设置（默认收起，点击灵动岛栏展开） -->
                            <div class="island-cfg" id="island-fake-cfg">
                                <div class="island-cfg-row">
                                    <span class="island-cfg-label">岛的长短</span>
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <input type="range" class="island-cfg-len" min="-60" max="300" step="1" value="126" style="width:120px; accent-color:#000;" oninput="if(window.AIsland)AIsland.setCfg({gapW:+this.value})">
                                        <span class="island-cfg-len-val" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#888; min-width:36px; text-align:right;">126</span>
                                    </div>
                                </div>
                                <div class="island-cfg-row">
                                    <span class="island-cfg-label">动画位置</span>
                                    <div class="island-cfg-seg" data-kind="crab">
                                        <button type="button" data-side="left" onclick="if(window.AIsland)AIsland.setCfg({crabSide:'left'})">左边</button>
                                        <button type="button" data-side="right" onclick="if(window.AIsland)AIsland.setCfg({crabSide:'right'})">右边</button>
                                    </div>
                                </div>
                                <div class="island-cfg-row" style="flex-direction: column; align-items: stretch; gap: 8px;">
                                    <div style="display: flex; align-items: center; justify-content: space-between;">
                                        <span class="island-cfg-label">小螃蟹微调</span>
                                        <button type="button" class="island-cfg-clear" onclick="if(window.AIsland)AIsland.setCfg({crabX:0,crabY:0})">归中</button>
                                    </div>
                                    <div class="island-cfg-xy">
                                        <span class="island-cfg-xy-label">左右</span>
                                        <input type="range" class="island-cfg-crabx" min="-36" max="36" step="2" value="0" style="flex: 1; accent-color: #000;" oninput="if(window.AIsland)AIsland.setCfg({crabX:+this.value})">
                                        <span class="island-cfg-crabx-val island-cfg-xy-val">0</span><span class="island-cfg-xy-unit">px</span>
                                    </div>
                                    <div class="island-cfg-xy">
                                        <span class="island-cfg-xy-label">上下</span>
                                        <input type="range" class="island-cfg-craby" min="-18" max="18" step="2" value="0" style="flex: 1; accent-color: #000;" oninput="if(window.AIsland)AIsland.setCfg({crabY:+this.value})">
                                        <span class="island-cfg-craby-val island-cfg-xy-val">0</span><span class="island-cfg-xy-unit">px</span>
                                    </div>
                                </div>
                                <div class="island-cfg-row">
                                    <span class="island-cfg-label">动画大小</span>
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <input type="range" class="island-cfg-size" min="16" max="64" step="1" value="38" style="width:120px; accent-color:#000;" oninput="if(window.AIsland)AIsland.setCfg({crabSize:+this.value})">
                                        <span class="island-cfg-size-val" style="font-size:calc(12px * var(--app-font-scale, 1)); color:#888; min-width:36px; text-align:right;">38</span>
                                    </div>
                                </div>
                                <div class="island-cfg-row">
                                    <span class="island-cfg-label">上传动画</span>
                                    <div class="island-cfg-actions">
                                        <img class="island-sprite-preview" alt="" style="display:none;">
                                        <button type="button" class="island-cfg-upload" onclick="document.getElementById('island-sprite-file').click()">选图片 / GIF</button>
                                        <button type="button" class="island-cfg-clear" onclick="if(window.AIsland)AIsland.setCfg({sprite:''})">清除</button>
                                        <input type="file" id="island-sprite-file" accept="image/*" style="display:none;" onchange="if(window.AIsland)AIsland.setSpriteFile(this.files[0]); this.value='';">
                                    </div>
                                </div>
                                <div class="island-cfg-row">
                                    <span class="island-cfg-label">状态文字</span>
                                    <div style="display:flex; align-items:center; gap:10px;">
                                        <label class="a-mode-switch" onclick="event.stopPropagation();">
                                            <input type="checkbox" class="island-cfg-text-toggle" onchange="if(window.AIsland)AIsland.setCfg({textOn:this.checked})">
                                            <span class="a-mode-switch-slider"></span>
                                        </label>
                                        <div class="island-cfg-seg" data-kind="text">
                                            <button type="button" data-side="left" onclick="if(window.AIsland)AIsland.setCfg({textSide:'left'})">左</button>
                                            <button type="button" data-side="right" onclick="if(window.AIsland)AIsland.setCfg({textSide:'right'})">右</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <button data-a-hide type="button" class="kkt-danger-btn" id="block-char-btn" style="display:none">拉黑好友</button>
                        <button type="button" class="kkt-danger-btn" id="clear-chat-history-btn">清空聊天记录</button>
                        <button type="button" class="kkt-danger-btn" id="delete-character-btn" style="display:none">删除好友</button>
                    </div>

                    <!-- 【专属】Tab 内容 -->
                    <div id="setting-tab-exclusive" class="settings-tab-content">
                        <div class="kkt-group" id="cs-group-imessage">
                            <div class="kkt-item" id="setting-imessage-row" role="button" tabindex="0" style="cursor: pointer;">
                                <div class="kkt-item-label">iMessage 号码</div>
                                <div class="kkt-item-control">
                                    <span id="setting-imessage-value" style="color: #999;"></span>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                        </div>
                        <details id="setting-exclusive-reply" class="kkt-group exclusive-settings-section">
                            <summary>模型与回复设置</summary>
                            <div class="exclusive-settings-body">
                                <!-- 模型 -->
                                <details id="setting-exclusive-model" class="kkt-group exclusive-sub-section" data-a-hide>
                                    <summary>
                                        <span class="exclusive-sub-label">模型</span>
                                        <label class="kkt-switch" data-fold-ignore>
                                            <input type="checkbox" id="setting-exclusive-api-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </summary>
                                    <div class="exclusive-sub-body">
                                        <div class="kkt-item" id="setting-exclusive-api-container" style="display: none;">
                                            <div class="kkt-item-label">API 预设</div>
                                            <div class="kkt-item-control">
                                                <select id="setting-exclusive-api-preset-select" class="exclusive-api-select">
                                                    <option value="">请选择预设</option>
                                                </select>
                                                <span class="kkt-arrow">›</span>
                                            </div>
                                        </div>
                                        <div class="kkt-item" id="setting-exclusive-api-model-row" style="display: none; border-bottom: none;">
                                            <div class="kkt-item-control" style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
                                                <select id="setting-exclusive-api-model" class="exclusive-api-select" style="min-width:0; flex:1; font-size:calc(14px * var(--app-font-scale, 1));">
                                                    <option value="">请先拉取模型</option>
                                                </select>
                                                <button type="button" class="exclusive-api-fetch" id="setting-exclusive-api-fetch-btn">拉取</button>
                                            </div>
                                        </div>
                                    </div>
                                </details>
                                <!-- 温度 -->
                                <details id="setting-exclusive-temp" class="kkt-group exclusive-sub-section">
                                    <summary>
                                        <span class="exclusive-sub-label">温度</span>
                                        <label class="kkt-switch" data-fold-ignore>
                                            <input type="checkbox" id="char-temp-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </summary>
                                    <div class="exclusive-sub-body">
                                        <div id="char-temp-clawd"></div>
                                    </div>
                                </details>
                                <!-- 专属提示词与思维链 -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">聊天预设</div>
                                        <div class="kkt-item-control">
                                            <select id="setting-exclusive-chat-preset" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                                <option value="">跟随全局</option>
                                            </select>
                                            <span class="kkt-arrow">›</span>
                                        </div>
                                    </div>
                                </div>
                                <!-- 专属思维链：默认关闭、不跟随全局；预设折叠在里面，开启后才可选 -->
                                <details id="setting-exclusive-cot" class="kkt-group exclusive-sub-section" style="margin-top: 15px;">
                                    <summary>
                                        <span class="exclusive-sub-label">思维链</span>
                                        <label class="kkt-switch" data-fold-ignore>
                                            <input type="checkbox" id="setting-exclusive-cot-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </summary>
                                    <div class="exclusive-sub-body">
                                        <div class="kkt-item" id="setting-exclusive-cot-preset-row">
                                            <div class="kkt-item-label">思维链预设</div>
                                            <div class="kkt-item-control">
                                                <select id="setting-exclusive-cot-preset" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;" disabled>
                                                    <option value="">关闭</option>
                                                </select>
                                                <span class="kkt-arrow">›</span>
                                            </div>
                                        </div>
                                        <div class="kkt-item" id="setting-exclusive-cot-style-row">
                                            <div class="kkt-item-label">思维链样式</div>
                                            <div class="kkt-item-control">
                                                <select id="setting-exclusive-cot-style" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;" disabled>
                                                    <option value="classic">原版</option>
                                                    <option value="thoughtline">思考轨迹</option>
                                                </select>
                                                <span class="kkt-arrow">›</span>
                                            </div>
                                        </div>
                                    </div>
                                </details>
                            </div>
                        </details>


                        <details data-a-hide id="setting-exclusive-call" class="kkt-group exclusive-settings-section">
                            <summary>通话设置</summary>
                            <div class="exclusive-settings-body">
                                <!-- 通话形象 / 语音通话播放声音 / 通话环境音识别：同一组，行高等一致 -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">通话形象</div>
                                        <div class="kkt-item-control">
                                            <select id="setting-char-livliv-select" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                                <option value="">默认 (Sena)</option>
                                            </select>
                                            <span class="kkt-arrow">›</span>
                                        </div>
                                    </div>
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">语音通话播放声音</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-char-call-voice">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                    <div class="kkt-item" style="border-bottom: none;">
                                        <div class="kkt-item-label">通话环境音识别</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-char-call-sound-watch">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </details>

                        <details data-a-hide id="setting-exclusive-phone" class="kkt-group exclusive-settings-section">
                            <summary>手机样式</summary>
                            <div class="exclusive-settings-body">
                                <!-- 手机样式 -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">手机样式</div>
                                        <div class="kkt-item-control">
                                            <select id="setting-char-phone-style" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                                <option value="emu">经典手机</option>
                                                <option value="ape">灵动岛 iPhone</option>
                                                <option value="kang">霓虹渐变手机</option>
                                            </select>
                                            <span class="kkt-arrow">›</span>
                                        </div>
                                    </div>
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">显示查手机图标</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-char-peek-btn-enabled" checked>
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </details>

                        <details data-a-hide id="setting-exclusive-hb" class="kkt-group exclusive-settings-section">
                            <summary>红包样式</summary>
                            <div class="exclusive-settings-body">
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">好友红包样式</div>
                                        <div class="kkt-item-control">
                                            <select id="setting-hb-style-friend" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                                <option value="classic">吉伊卡哇</option>
                                                <option value="hashbrown">薯饼猫猫</option>
                                                <option value="lantern">灯笼高挂</option>
                                                <option value="koi">锦鲤送福</option>
                                                <option value="poster">海豹海报</option>
                                                                                            </select>
                                            <span class="kkt-arrow">›</span>
                                        </div>
                                    </div>
                                    <div class="kkt-item" style="border-bottom: none;">
                                        <div class="kkt-item-label">用户红包样式</div>
                                        <div class="kkt-item-control">
                                            <select id="setting-hb-style-user" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                                <option value="classic">吉伊卡哇</option>
                                                <option value="hashbrown">薯饼猫猫</option>
                                                <option value="lantern">灯笼高挂</option>
                                                <option value="koi">锦鲤送福</option>
                                                <option value="poster">海豹海报</option>
                                                                                            </select>
                                            <span class="kkt-arrow">›</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </details>

                        <details data-a-hide id="setting-exclusive-sound" class="kkt-group exclusive-settings-section">
                            <summary>消息提示音设置</summary>
                            <div class="exclusive-settings-body">
                                <!-- 专属消息提示音 -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">消息免打扰</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-char-muted">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                    <div class="kkt-item" style="border-bottom: none;">
                                        <div class="kkt-item-label">专属提示音</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-char-sound-enabled">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                                <div id="char-sound-settings-container" style="display: none;">
                                    <div style="background: #f9f9f9; border-radius: 12px; padding: 12px; margin-top: 8px; border: 1px solid #f0f0f0;">
                                        <p style="font-size: calc(11px * var(--app-font-scale, 1)); color: #999; margin: 0 0 10px;">选一个提示音预设即可；想新增预设，请到「美化 → 消息提示音」的预设库里上传。</p>
                                        <div style="margin-bottom: 12px;">
                                            <label style="font-weight: bold; font-size: calc(12px * var(--app-font-scale, 1)); color: #666; display: block; margin-bottom: 5px;">发送提示音</label>
                                            <div style="display: flex; gap: 6px; align-items: center;">
                                                <select id="char-send-sound-select" style="flex: 1; min-width: 0; -webkit-appearance: none; appearance: none; padding: 7px 24px 7px 10px; border-radius: 8px; border: 1px solid #e3e3e3; background-color: #fff; background-image: url(&quot;data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E&quot;); background-repeat: no-repeat; background-position: right 8px center; background-size: 12px; font-size: calc(12px * var(--app-font-scale, 1)); color: #333; text-overflow: ellipsis;"></select>
                                                <button type="button" id="char-test-send-sound-btn" class="btn btn-small" style="margin: 0; padding: 0; width: 30px; height: 30px; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%;" title="试听" aria-label="试听">${CHAR_SND_PLAY_ICON}</button>
                                            </div>
                                        </div>
                                        <div style="margin-bottom: 12px;">
                                            <label style="font-weight: bold; font-size: calc(12px * var(--app-font-scale, 1)); color: #666; display: block; margin-bottom: 5px;">收到回复提示音</label>
                                            <div style="display: flex; gap: 6px; align-items: center;">
                                                <select id="char-receive-sound-select" style="flex: 1; min-width: 0; -webkit-appearance: none; appearance: none; padding: 7px 24px 7px 10px; border-radius: 8px; border: 1px solid #e3e3e3; background-color: #fff; background-image: url(&quot;data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E&quot;); background-repeat: no-repeat; background-position: right 8px center; background-size: 12px; font-size: calc(12px * var(--app-font-scale, 1)); color: #333; text-overflow: ellipsis;"></select>
                                                <button type="button" id="char-test-receive-sound-btn" class="btn btn-small" style="margin: 0; padding: 0; width: 30px; height: 30px; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%;" title="试听" aria-label="试听">${CHAR_SND_PLAY_ICON}</button>
                                            </div>
                                        </div>
                                        <div style="display: flex; justify-content: space-between; align-items: center;">
                                            <label style="font-weight: bold; font-size: calc(12px * var(--app-font-scale, 1)); color: #666;">多条消息连续提示音</label>
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="char-multi-msg-sound-switch">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </details>

                        <details id="setting-exclusive-appearance" class="kkt-group exclusive-settings-section">
                            <summary>外观与互动设置</summary>
                            <div class="exclusive-settings-body">
                                <!-- 气泡进场 / 下方未读 -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">气泡进场动画</div>
                                        <div class="kkt-item-control">
                                            <select id="setting-bubble-arrival-mode" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                                <option value="classic">默认淡入</option>
                                                <option value="shared">整列同推</option>
                                            </select>
                                            <span class="kkt-arrow">›</span>
                                        </div>
                                    </div>
                                    <div data-a-hide class="kkt-item" style="border-bottom: none;">
                                        <div class="kkt-item-label">上翻历史时显示未读</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-unseen-below-enabled">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                                <!-- 状态栏圆点颜色（聊天顶栏状态文字左边的小点） -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div data-a-hide class="kkt-item">
                                        <div class="kkt-item-label">状态栏圆点颜色</div>
                                        <div class="kkt-item-control" style="display:flex; align-items:center; gap:8px;">
                                            <input type="color" id="setting-char-status-dot-color" value="#4CAF50" style="width:38px; height:30px; border:none; background:transparent; padding:0; cursor:pointer;">
                                            <button type="button" id="setting-char-status-dot-reset" style="border:none; background:rgba(0,0,0,0.07); color:#888; font-size:calc(12px * var(--app-font-scale, 1)); padding:4px 12px; border-radius:999px; cursor:pointer;">默认</button>
                                        </div>
                                    </div>
                                </div>
                                <!-- 功能面板文字颜色 -->
                                <div class="kkt-group" id="setting-func-label-group" style="margin-top: 15px; display:none;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">功能文字颜色</div>
                                        <div class="kkt-item-control" style="display:flex; align-items:center; gap:8px;">
                                            <input type="color" id="setting-char-func-label-color" value="#666666" style="width:38px; height:30px; border:none; background:transparent; padding:0; cursor:pointer;">
                                            <button type="button" id="setting-char-func-label-reset" style="border:none; background:rgba(0,0,0,0.07); color:#888; font-size:calc(12px * var(--app-font-scale, 1)); padding:4px 12px; border-radius:999px; cursor:pointer;">默认</button>
                                        </div>
                                    </div>
                                </div>
                                <!-- 聊天互动 -->
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div data-a-hide class="kkt-item">
                                        <div class="kkt-item-label">打印聊天记录</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-snap-enabled">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                    <div data-a-hide class="kkt-item" id="setting-sticker-row" style="cursor:pointer;">
                                        <div class="kkt-item-label">贴表情</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-sticker-reaction-enabled">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                    <div data-a-hide id="sticker-fold">
                                        <div class="kkt-item">
                                            <div id="sticker-ai-emoji-list"></div>
                                        </div>
                                        <div class="kkt-item" style="border-bottom: none;">
                                            <div id="sticker-picker-emoji-list"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </details>

                        <details id="setting-exclusive-fx" class="kkt-group exclusive-settings-section">
                            <summary>聊天特效</summary>
                            <div class="exclusive-settings-body">
                                <div class="kkt-group" style="margin-top: 15px;">
                                    <div class="kkt-item">
                                        <div class="kkt-item-label">墨水</div>
                                        <div class="kkt-item-control">
                                            <label class="kkt-switch">
                                                <input type="checkbox" id="setting-stardust-enabled">
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </div>
                                    </div>
                                    <details id="setting-emotext-fold" class="exclusive-sub-section">
                                        <summary class="no-fold-arrow">
                                            <span class="exclusive-sub-label">情绪文字</span>
                                            <label class="kkt-switch" data-fold-ignore>
                                                <input type="checkbox" id="setting-emotext-enabled" checked>
                                                <span class="kkt-slider"></span>
                                            </label>
                                        </summary>
                                        <div class="exclusive-sub-body">
                                            <div class="kkt-item" style="flex-direction: column; align-items: stretch; border-bottom: none; padding-left:0; padding-right:0;">
                                                <div class="kkt-editor-title" style="margin:0 16px 4px;">特效列表</div>
                                                <div id="emotext-rules-list" style="width: 100%;"></div>
                                            </div>
                                        </div>
                                    </details>
                                </div>
                                <details id="setting-chatfx-fold" class="kkt-group exclusive-sub-section">
                                    <summary>关键词特效</summary>
                                    <div class="exclusive-sub-body">
                                        <div class="kkt-group" style="margin-top: 0;">
                                            <div class="kkt-item">
                                                <div class="kkt-item-label">关键词特效</div>
                                                <div class="kkt-item-control">
                                                    <label class="kkt-switch">
                                                        <input type="checkbox" id="setting-chatfx-enabled" checked>
                                                        <span class="kkt-slider"></span>
                                                    </label>
                                                </div>
                                            </div>
                                            <div class="kkt-item">
                                                <div class="kkt-item-label">角色也知道这些特效</div>
                                                <div class="kkt-item-control">
                                                    <label class="kkt-switch">
                                                        <input type="checkbox" id="setting-chatfx-char-aware" checked>
                                                        <span class="kkt-slider"></span>
                                                    </label>
                                                </div>
                                            </div>
                                            <div class="kkt-item" style="flex-direction: column; align-items: stretch; border-bottom: none;">
                                                <div class="kkt-editor-title" style="margin-bottom: 4px;">特效列表（14 种）</div>
                                                <div id="chatfx-rules-list" style="width: 100%;"></div>
                                            </div>
                                        </div>
                                    </div>
                                </details>
                            </div>
                        </details>

                        <details id="setting-liquid-fold" class="kkt-group exclusive-settings-section">
                            <summary>
                                <span style="margin-right:auto;">不明液体</span>
                                <label class="kkt-switch" data-fold-ignore>
                                    <input type="checkbox" id="setting-liquid-enabled">
                                    <span class="kkt-slider"></span>
                                </label>
                            </summary>
                            <div class="exclusive-settings-body">
                                <div class="kkt-item" style="flex-direction: column; align-items: stretch; border-bottom: none;">
                                    <textarea id="setting-liquid-prompt" rows="5" placeholder="写清楚什么情况进度上涨、什么情况下降、到 100 代表什么。例如：角色被撩或生气时上涨，被安抚或平静时下降；到 100 代表情绪失控爆发。" style="width:100%; box-sizing:border-box; min-height:110px; border:1px solid #eee; border-radius:16px; padding:12px 14px; font-size:calc(13px * var(--app-font-scale, 1)); line-height:1.6; color:#1c1c1e; background:rgba(255,255,255,.72); outline:none; resize:vertical;"></textarea>
                                </div>
                            </div>
                        </details>
                    </div>

                    <!-- 【美化】Tab 内容 -->
                    <div id="setting-tab-style" class="settings-tab-content">
                        <!-- 自定义气泡样式（置顶 · 可折叠） -->
                        <div data-a-hide class="kkt-group" id="b-bubble-style-group">
                            <div class="kkt-item" id="bubble-css-fold-head" style="cursor:pointer;">
                                <div class="kkt-item-label">自定义气泡样式</div>
                                <div class="kkt-item-control">
                                    <label class="lgs-switch" data-ios-cb-skip data-native-toggle>
                                        <input type="checkbox" class="ms-input" id="setting-use-custom-css">
                                        <span class="lgs-track"><span class="lgs-knob"></span></span>
                                    </label>
                                    <span id="bubble-css-fold-arrow" style="display:inline-block; margin-left:6px; font-size:calc(16px * var(--app-font-scale, 1)); color:#bbb; transition:transform .2s ease;">›</span>
                                </div>
                            </div>
                            <div class="kkt-item" id="bubble-css-fold-body" style="display:none;">
                                 <div id="private-bubble-css-preview" class="bubble-css-preview" style="margin-bottom:10px;"></div>
                                 <div id="private-bubble-author-note" style="font-size: calc(12px * var(--app-font-scale, 1)); color: #999; margin-bottom: 5px; display: none;"></div>

                                 <textarea id="setting-custom-bubble-css" rows="10" placeholder="CSS代码..." style="width:100%; box-sizing:border-box; min-height:200px; border:1px solid #eee; border-radius:16px; padding:10px 12px; font-family:ui-monospace,Menlo,Consolas,monospace; font-size:calc(13px * var(--app-font-scale, 1)); line-height:1.6; resize:vertical; outline:none;" disabled></textarea>
                                 <div style="display:flex; justify-content:flex-end; gap:5px; margin-top:5px; flex-wrap: wrap;">
                                     <button type="button" id="apply-preset-btn" class="mono-btn">选择预设</button>
                                     <button type="button" id="save-preset-btn" class="mono-btn">存</button>
                                     <button type="button" id="manage-presets-btn" class="mono-btn">管</button>
                                     <button type="button" id="export-preset-btn" class="mono-btn">导出</button>
                                     <button type="button" id="import-preset-btn" class="mono-btn">导入</button>
                                     <button type="button" id="reset-custom-bubble-css-btn" class="mono-btn">重置</button>
                                 </div>
                                 <!-- 日夜主题：自动跟随主屏 / 关闭后固定日间或夜间 -->
                                 <div id="bubble-dn-auto-row" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:12px 0 4px; margin-top:10px; border-top:0.5px solid rgba(0,0,0,0.06); cursor:pointer;">
                                     <div class="kkt-item-label">自动切换日夜主题</div>
                                     <div class="kkt-item-control">
                                         <span id="bubble-dn-arrow" style="display:inline-block; margin-right:6px; font-size:calc(16px * var(--app-font-scale, 1)); color:#bbb; transition:transform .2s ease; visibility:hidden;">›</span>
                                         <label class="lgs-switch" data-ios-cb-skip data-native-toggle>
                                             <input type="checkbox" class="ms-input" id="setting-bubble-dn-auto" checked>
                                             <span class="lgs-track"><span class="lgs-knob"></span></span>
                                         </label>
                                     </div>
                                 </div>
                                 <div id="bubble-dn-fixed-panel" data-fixed-mode="day" style="display:none; padding:2px 0 6px;">
                                     <div style="display:flex; gap:2px; padding:2px; background:rgba(0,0,0,0.05); border-radius:10px;">
                                         <button type="button" class="bubble-dn-opt" data-mode="day" style="flex:1; height:32px; border:none; border-radius:8px; background:#fff; font:inherit; font-size:calc(13px * var(--app-font-scale, 1)); font-weight:600; color:#111; cursor:pointer; box-shadow:0 1px 3px rgba(0,0,0,0.1);">日间</button>
                                         <button type="button" class="bubble-dn-opt" data-mode="night" style="flex:1; height:32px; border:none; border-radius:8px; background:transparent; font:inherit; font-size:calc(13px * var(--app-font-scale, 1)); font-weight:600; color:#777; cursor:pointer;">夜间</button>
                                     </div>
                                 </div>
                            </div>
                            <!-- 气泡库 + 气泡字体：与「自定义气泡样式」同一区块 -->
                            <div class="kkt-item" id="bubble-library-entry" style="cursor:pointer;">
                                <div class="kkt-item-label">气泡库</div>
                                <div class="kkt-item-control">
                                    <span id="bubble-library-entry-name" style="font-size:calc(12px * var(--app-font-scale, 1));color:#999;">默认气泡</span>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">气泡字体</div>
                                <div class="kkt-item-control">
                                    <select id="setting-bubble-font" style="border:none; background:transparent; text-align:right; max-width:150px;">
                                        <option value="">默认字体</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                        </div>

                        <!-- 头像分组：头像框 + 显示模式 + 大小 -->
                        <div class="kkt-group" style="margin-top:15px;">
                            <div class="kkt-item" id="setting-avatar-frame-entry" style="cursor:pointer;">
                                <div class="kkt-item-label">头像框设置</div>
                                <div class="kkt-item-control"><span class="kkt-arrow">›</span></div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">头像显示模式</div>
                                <div class="kkt-item-control">
                                    <select id="setting-avatar-mode" style="border:none; background:transparent; text-align:right;">
                                        <option value="full">全部显示</option>
                                        <option value="merge">气泡合并</option>
                                        <option value="kkt">KKT模式</option>
                                        <option value="hidden">隐藏头像</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">头像大小</div>
                                <div class="kkt-item-control" style="flex:1; align-items:center; gap:8px; max-width: 62%;">
                                    <input type="range" id="setting-avatar-size" min="24" max="60" step="1" value="36" style="flex:1; accent-color: #000;">
                                    <span id="setting-avatar-size-value" style="min-width:42px; text-align:right; font-size:calc(12px * var(--app-font-scale, 1)); color:#999;">36px</span>
                                </div>
                            </div>
                        </div>

                        <!-- 聊天环境分组 -->
                        <div class="kkt-group">
                            <div class="kkt-item b-only-item" id="setting-char-ui-style-item">
                                <div class="kkt-item-label">角色设置风格</div>
                                <div class="kkt-item-control">
                                    <select id="setting-char-ui-style" style="border:none; background:transparent; text-align:right;">
                                        <option value="original">原风格</option>
                                        <option value="sketchbook">作业本风格</option>
                                        <option value="liquidglass">液态玻璃</option>
                                        <option value="night_black">夜间·纯黑</option>
                                    </select>
                                    <span class="kkt-arrow" id="char-ui-style-arrow">›</span>
                                </div>
                            </div>
                            <!-- 聊天背景直接显示；「玻璃质感」仅液态玻璃风格时出现在这里 -->
                            <div id="chat-bg-fold" class="kkt-fold-body">
                            <!-- 玻璃质感：仅「液态玻璃」风格时出现在折叠区内，与 Claude 模式共用材质设置 -->
                            <div class="kkt-item b-only-item" id="setting-glass-mode-item" style="display:none;">
                                <div class="kkt-item-label">玻璃质感</div>
                                <div class="kkt-item-control">
                                    <select id="setting-glass-mode" style="border:none; background:transparent; text-align:right;">
                                        <option value="frost">磨砂</option>
                                        <option value="clear">通透</option>
                                    </select>
                                </div>
                            </div>
                            <div class="kkt-item" id="setting-chat-bg-item" role="button" tabindex="0" aria-label="更换聊天背景">
                                <div class="kkt-item-label">聊天背景</div>
                                <div class="kkt-item-control cs-bg-control">
                                    <div class="cs-bg-thumb" id="setting-chat-bg-thumb">
                                        <svg class="cs-bg-placeholder" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <rect x="3" y="4" width="18" height="16" rx="3"></rect>
                                            <circle cx="8.5" cy="9.5" r="1.5"></circle>
                                            <path d="M4 17l5-4.5 3.5 3 2.5-2 5 3.5"></path>
                                        </svg>
                                        <button type="button" id="reset-chat-bg-btn" class="cs-bg-reset" aria-label="恢复默认背景" style="display:none;">
                                            <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"></path></svg>
                                        </button>
                                    </div>
                                    <span class="kkt-arrow">›</span>
                                </div>
                                <input type="file" id="setting-chat-bg-upload" accept="image/*" style="display:none;">
                            </div>
                            <!-- 背景预设：仅夜间风格出现，紧跟在「聊天背景」下面，取「更多」页保存的预设 -->
                            <div class="kkt-item b-only-item" id="cs-bg-preset-item" style="display:none;">
                                <div class="kkt-item-label">背景预设</div>
                                <div class="kkt-item-control">
                                    <span id="cs-bg-preset-name" style="color:#999;">默认</span>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            </div>
                            <div class="kkt-item b-only-item">
                                <div class="kkt-item-label">顶部标题布局</div>
                                <div class="kkt-item-control">
                                    <select id="setting-title-layout" style="border:none; background:transparent; text-align:right;">
                                        <option value="left">居左 (默认)</option>
                                        <option value="center">居中</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item b-only-item" id="setting-show-timestamp-item">
                                <div class="kkt-item-label">显示时间戳</div>
                                <div class="kkt-item-control">
                                    <label class="lgs-switch" data-ios-cb-skip data-native-toggle>
                                        <input type="checkbox" id="setting-show-timestamp" data-ios-cb-skip>
                                        <span class="lgs-track"><span class="lgs-knob"></span></span>
                                    </label>
                                    <span class="kkt-arrow" id="timestamp-fold-arrow">›</span>
                                </div>
                            </div>
                            <!-- 时间戳位置：折叠在「显示时间戳」里，开启开关后点这一行才展开 -->
                            <div class="kkt-item b-only-item" id="setting-timestamp-style-container" style="display:none;">
                                <div class="kkt-item-label">时间戳位置</div>
                                <div class="kkt-item-control">
                                    <select id="setting-timestamp-style" style="border:none; background:transparent; text-align:right;">
                                        <option value="bubble">跟随气泡</option>
                                        <option value="avatar">头像下方</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item b-only-item">
                                <div class="kkt-item-label">顶部显示在线状态</div>
                                <div class="kkt-item-control">
                                    <label class="lgs-switch" data-ios-cb-skip data-native-toggle>
                                        <input type="checkbox" id="setting-show-status">
                                        <span class="lgs-track"><span class="lgs-knob"></span></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">聊天内显示状态更新消息</div>
                                <div class="kkt-item-control">
                                    <label class="lgs-switch" data-ios-cb-skip data-native-toggle>
                                        <input type="checkbox" id="setting-show-status-update-msg">
                                        <span class="lgs-track"><span class="lgs-knob"></span></span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <!-- 气泡样式分组 -->
                        <div class="kkt-group" id="a-bubble-style-group" style="margin-top:15px; display:none;">
                            <div class="kkt-item">
                                <div class="kkt-item-label">整页美化CSS</div>
                                <div class="kkt-item-control">
                                    <label class="lgs-switch" data-ios-cb-skip data-native-toggle>
                                        <input type="checkbox" class="ms-input" id="setting-a-use-custom-css">
                                        <span class="lgs-track"><span class="lgs-knob"></span></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item" style="display:block;">
                                 <div id="a-bubble-css-preview" class="bubble-css-preview" style="margin-bottom:10px;"></div>
                                 <textarea id="setting-a-custom-bubble-css" rows="4" placeholder="CSS代码..." style="width:100%; border:1px solid #eee; border-radius:8px; padding:5px;" disabled></textarea>
                                 <div style="display:flex; justify-content:flex-end; gap:5px; margin-top:5px; flex-wrap: wrap;">
                                     <button type="button" id="a-apply-preset-btn" class="mono-btn">选择预设</button>
                                     <button type="button" id="a-save-preset-btn" class="mono-btn">存</button>
                                     <button type="button" id="a-manage-presets-btn" class="mono-btn">管</button>
                                     <button type="button" id="a-export-preset-btn" class="mono-btn">导出</button>
                                     <button type="button" id="a-import-preset-btn" class="mono-btn">导入</button>
                                     <button type="button" id="a-reset-a-bubble-css-btn" class="mono-btn">重置</button>
                                 </div>
                            </div>
                        </div>
                    </div>
                </form>
            </div>
        </main>

        

        <!-- 头像框设置：全屏液态玻璃页 -->
        <div id="avatar-frame-modal" class="modal-overlay">
            <div class="modal-window">
                <!-- 主页头：关闭 / 标题 / 保存 / 设置 -->
                <div class="afm-fs-head" id="afm-head-main">
                    <button type="button" class="afm-fs-icon-btn" id="af-cancel-btn" aria-label="关闭">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
                    </button>
                    <div class="afm-fs-title">头像框设置</div>
                    <div class="afm-fs-head-right">
                        <button type="button" class="afm-fs-mini danger afm-save-top" id="af-save-btn">保存</button>
                        <button type="button" class="afm-fs-icon-btn" id="afm-menu-btn" aria-label="设置">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                        </button>
                    </div>
                </div>
                <!-- 全部头像框页头：返回 / 标题 / 上传 删除 编辑位置 -->
                <div class="afm-fs-head afm-all-head" id="afm-head-all" style="display:none;">
                    <button type="button" class="afm-fs-icon-btn" id="afm-all-back" aria-label="返回">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>
                    </button>
                    <div class="afm-fs-title">全部头像框<span class="afm-all-count" id="afm-all-count"></span></div>
                    <div class="afm-fs-head-right">
                        <button type="button" class="afm-fs-icon-btn afm-cat-open-btn" id="afm-all-cat-btn" aria-label="分类">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h3.2a2 2 0 0 1 1.5.7l1 1.2a2 2 0 0 0 1.5.7h3.8A2.5 2.5 0 0 1 20 10.1V17a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17z"/></svg>
                        </button>
                        <button type="button" class="afm-fs-icon-btn afm-fs-icon-sm" id="afm-all-upload-btn" style="display:none;" aria-label="上传头像框">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></svg>
                        </button>
                        <button type="button" class="afm-fs-icon-btn afm-fs-icon-sm" id="afm-all-delete-btn" style="display:none;" aria-label="删除头像框">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 12a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-12"/></svg>
                        </button>
                        <button type="button" class="afm-fs-icon-btn afm-fs-icon-sm" id="afm-all-edit-btn" style="display:none;" aria-label="编辑头像框位置">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M4 12h16M9 7l3-3 3 3M9 17l3 3 3-3M7 9l-3 3 3 3M17 9l3 3-3 3"/></svg>
                        </button>
                    </div>
                </div>
                <!-- 分类条：全部 + 自建分类 -->
                <div class="afm-cat-bar" id="afm-cat-bar" style="display:none;"></div>
                <!-- 分类面板：新建 / 选分类 / 管理入口 -->
                <div class="afm-cat-sheet" id="afm-cat-sheet" style="display:none;">
                    <div class="afm-cat-card">
                        <div class="afm-cat-card-title" id="afm-cat-card-title">分类</div>
                        <div class="afm-cat-new">
                            <input type="text" id="afm-cat-name-input" placeholder="分类名字" autocomplete="off">
                            <button type="button" id="afm-cat-create-btn">创建</button>
                        </div>
                        <div class="afm-cat-list" id="afm-cat-list"></div>
                        <div class="afm-cat-actions" id="afm-cat-actions">
                            <button type="button" id="afm-cat-manage-frames">管理头像框</button>
                            <button type="button" id="afm-cat-manage-assign">管理分类</button>
                            <button type="button" id="afm-cat-manage-groups">管理分类组</button>
                        </div>
                        <button type="button" class="afm-cat-close" id="afm-cat-close">关闭</button>
                    </div>
                </div>
                <div class="afm-menu" id="afm-menu" style="display:none;">
                    <div class="afm-menu-label">头像形状</div>
                    <button type="button" class="afm-menu-item" id="afm-shape-circle"><span>圆形</span><span class="afm-menu-check" id="afm-shape-circle-check"></span></button>
                    <button type="button" class="afm-menu-item" id="afm-shape-square"><span>方形</span><span class="afm-menu-check" id="afm-shape-square-check"></span></button>
                    <div class="afm-menu-label">自动换框</div>
                    <button type="button" class="afm-menu-item" id="afm-auto-on"><span>开启</span><span class="afm-menu-check" id="afm-auto-on-check"></span></button>
                    <button type="button" class="afm-menu-item afm-auto-level" id="afm-auto-low"><span>低</span><span class="afm-menu-check" id="afm-auto-low-check"></span></button>
                    <button type="button" class="afm-menu-item afm-auto-level" id="afm-auto-mid"><span>中</span><span class="afm-menu-check" id="afm-auto-mid-check"></span></button>
                    <button type="button" class="afm-menu-item afm-auto-level" id="afm-auto-high"><span>高</span><span class="afm-menu-check" id="afm-auto-high-check"></span></button>
                    <div class="afm-auto-cats-wrap" id="afm-auto-cats-wrap" style="display:none;">
                        <div class="afm-menu-label">自动换框分类</div>
                        <button type="button" class="afm-menu-item" id="afm-auto-cat-all"><span>全部</span><span class="afm-menu-check" id="afm-auto-cat-all-check"></span></button>
                        <div id="afm-auto-cat-list"></div>
                    </div>
                </div>
                <div class="afm-fs-stage">
                    <div class="afm-fs-side-switch">
                        <button type="button" id="afm-side-char" class="active">角色</button>
                        <button type="button" id="afm-side-my">我</button>
                    </div>
                    <div class="afm-fs-preview">
                        <div class="afm-preview-box avatar-frame-wrap" id="af-char-preview-box">
                            <img id="af-char-avatar" class="af-avatar" src="" alt="">
                        </div>
                        <div class="afm-preview-box avatar-frame-wrap" id="af-my-preview-box" style="display:none;">
                            <img id="af-my-avatar" class="af-avatar" src="" alt="">
                        </div>
                        <div class="afm-fs-preview-name" id="afm-preview-name">角色</div>
                    </div>
                    <div class="afm-fs-ops">
                        <button type="button" class="afm-fs-icon-btn" id="afm-remove-btn" aria-label="移除头像框">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 12a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-12"/></svg>
                        </button>
                    </div>
                    <div class="afm-fs-card afm-fs-sliders">
                        <div class="af-slider-row"><span>左右</span><input type="range" class="af-range" id="af-dx" min="-40" max="40" step="1" value="0"><span class="af-val" id="af-dx-val">0</span></div>
                        <div class="af-slider-row"><span>上下</span><input type="range" class="af-range" id="af-dy" min="-40" max="40" step="1" value="0"><span class="af-val" id="af-dy-val">0</span></div>
                        <div class="af-slider-row"><span>大小</span><input type="range" class="af-range" id="af-scale" min="60" max="180" step="5" value="100"><span class="af-val" id="af-scale-val">100%</span></div>
                    </div>
                </div>
                <div class="afm-fs-card">
                    <div class="afm-lib-header" id="afm-lib-header">
                        <div class="afm-lib-title" id="afm-lib-title">头像库</div>
                        <button type="button" class="afm-fs-icon-btn afm-fs-icon-sm" id="afm-lib-catview-btn" aria-label="按分类查看">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M4 6.4A1.6 1.6 0 0 1 5.6 4.8h4.2l1.6 2h7A1.6 1.6 0 0 1 20 8.4v9.2a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 17.6z"/><path d="M4 9.6h16"/></svg>
                        </button>
                        <button type="button" class="afm-fs-icon-btn afm-fs-icon-sm" id="afm-lib-all-btn" aria-label="查看全部头像框">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/></svg>
                        </button>
                        <button type="button" class="afm-fs-icon-btn afm-fs-icon-sm" id="afm-lib-upload-btn" aria-label="上传">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></svg>
                        </button>
                    </div>
                    <div class="afm-lib-grid" id="afm-lib-grid"></div>
                    <div class="afm-lib-catgroups" id="afm-lib-catgroups" style="display:none;"></div>
                    <div class="afm-page-jump" id="afm-page-jump" style="display:none;">
                        <span>跳到第</span>
                        <input type="number" id="afm-pages-jump-input" class="afm-pager-input" min="1" value="1" inputmode="numeric" aria-label="跳到第几页">
                        <span>页</span>
                        <button type="button" class="afm-pages-jump-btn" id="afm-pages-jump-btn">跳转</button>
                    </div>
                    <div class="afm-lib-pages" id="afm-lib-pages" style="display:none;"></div>
                    <div class="afm-lib-sections" id="afm-lib-sections" style="display:none;">
                        <div class="afm-lib-sec-title">未固定</div>
                        <div class="afm-lib-grid" id="afm-lib-grid-loose"></div>
                        <div class="afm-lib-empty" id="afm-lib-empty-loose">都已固定好了</div>
                        <div class="afm-lib-sec-title">已固定</div>
                        <div class="afm-lib-grid" id="afm-lib-grid-fixed"></div>
                    </div>
                    <div class="afm-lib-empty" id="afm-lib-empty">还没有头像框</div>
                    <div class="afm-pager" id="afm-lib-pager" style="display:none;">
                        <button type="button" class="afm-pager-btn" id="afm-page-prev" aria-label="上一页">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>
                        </button>
                        <div class="afm-pager-mid">
                            <input type="number" id="afm-page-input" class="afm-pager-input" min="1" value="1" inputmode="numeric" aria-label="跳到第几页">
                            <span class="afm-pager-total" id="afm-page-total">/ 1</span>
                            <span class="afm-pager-unit">页</span>
                        </div>
                        <button type="button" class="afm-pager-btn" id="afm-page-next" aria-label="下一页">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
                        </button>
                    </div>
                </div>
            </div>
            <!-- 编辑位置 / 批量删除的操作坞：fixed 悬浮在屏幕右下角，页面滚到底也一直在 -->
            <div class="afm-float-dock" id="afm-float-dock">
                <div class="afm-edit-bar" id="afm-edit-bar" style="display:none;">
                    <button type="button" class="afm-fs-mini" id="afm-edit-cancel-btn">取消</button>
                    <button type="button" class="afm-fs-mini danger" id="afm-edit-confirm-btn">固定</button>
                </div>
                <div class="afm-lib-manage-bar" id="afm-lib-manage-bar" style="display:none;">
                    <button type="button" class="afm-fs-mini danger" id="afm-lib-delete-btn">删除选中 (0)</button>
                    <button type="button" class="afm-fs-mini" id="afm-lib-done-btn">完成</button>
                </div>
                <div class="afm-lib-manage-bar" id="afm-cat-assign-bar" style="display:none;">
                    <button type="button" class="afm-fs-mini" id="afm-cat-assign-btn">移到分类 (0)</button>
                    <button type="button" class="afm-fs-mini" id="afm-cat-assign-done">完成</button>
                </div>
            </div>
            <input type="file" id="afm-lib-upload" accept="image/*,.webp" multiple style="display:none;">
        </div>
`;

function injectChatSettingsHtml() {
    const container = document.getElementById('chat-settings-screen');
    if (container) {
        container.innerHTML = chatSettingsHtml;
    }
}