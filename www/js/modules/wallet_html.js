document.addEventListener('DOMContentLoaded', () => {
    const walletHtml = `
    <div class="wallet-backdrop" aria-hidden="true">
        <span class="wallet-blob blob-a"></span>
        <span class="wallet-blob blob-b"></span>
        <span class="wallet-blob blob-c"></span>
    </div>

    <header class="wallet-header">
        <button class="wallet-back-btn" id="wallet-back-btn" aria-label="返回">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
        </button>
        <h1 class="wallet-brand">WALLET</h1>
        <div class="wallet-header-actions">
            <button class="wallet-header-icon" id="wallet-detail-btn" aria-label="明细">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12a1 1 0 0 1 1 1v19l-3-2-4 2-4-2-3 2V3a1 1 0 0 1 1-1z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>
            </button>
            <button class="wallet-header-icon" id="wallet-settings-btn" aria-label="设置">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
        </div>
    </header>

    <main class="wallet-scroll">
        <section class="wallet-card-wrap uw-wrap">
            <div class="uw-wallet" id="uw-wallet">
                <div class="uw-wallet-back"></div>

                <div class="uw-card stripe" data-card="stripe"></div>

                <div class="uw-card wise" data-card="wise"></div>

                <div class="uw-card paypal" data-card="paypal"></div>



                <div class="uw-pocket">
                    <svg class="uw-pocket-svg" viewBox="0 0 280 160" fill="none">
                        <path
                            d="M 0 20 C 0 10, 5 10, 10 10 C 20 10, 25 25, 40 25 L 240 25 C 255 25, 260 10, 270 10 C 275 10, 280 10, 280 20 L 280 120 C 280 155, 260 160, 240 160 L 40 160 C 20 160, 0 155, 0 120 Z"
                            fill="#f4c2d0"
                        ></path>
                        <path
                            d="M 8 22 C 8 16, 12 16, 15 16 C 23 16, 27 29, 40 29 L 240 29 C 253 29, 257 16, 265 16 C 268 16, 272 16, 272 22 L 272 120 C 272 150, 255 152, 240 152 L 40 152 C 25 152, 8 152, 8 120 Z"
                            stroke="#d893ab"
                            stroke-width="1.5"
                            stroke-dasharray="6 4"
                        ></path>
                    </svg>
                    <div class="uw-pocket-content">
                        <div class="uw-balance-row">
                            <div class="uw-balance-stars">******</div>
                            <div class="uw-balance-real">&yen;<span id="wallet-total-value">0.00</span></div>
                        </div>
                        <div class="uw-balance-caption">Total Balance</div>
                        <div class="uw-eye-icon-wrapper">
                            <svg
                                class="uw-eye-icon uw-eye-slash"
                                width="20"
                                height="20"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                            >
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                <circle cx="12" cy="12" r="3"></circle>
                                <line x1="3" y1="3" x2="21" y2="21"></line>
                            </svg>
                            <svg
                                class="uw-eye-icon uw-eye-open"
                                width="20"
                                height="20"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke-width="2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                            >
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                <circle cx="12" cy="12" r="3"></circle>
                            </svg>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <section class="wallet-balance-panel">
            <div class="wallet-balance-head">
                <span class="wallet-balance-label">零钱</span>
                <span class="wallet-balance-badge">CNY</span>
            </div>
            <div class="wallet-balance-amount">
                <span class="wallet-currency">¥</span><span id="wallet-change-value">0.00</span>
            </div>
            <div class="wallet-actions">
                <button class="wallet-action-primary" id="wallet-recharge-btn">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
                    充值
                </button>
                <button class="wallet-action-ghost" id="wallet-withdraw-btn">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.4" y="5.6" width="11.2" height="12.8" rx="2.8"/><path d="M2.4 9.7h11.2"/><path d="M14.4 12h6.9"/><path d="M18.3 8.9 21.4 12l-3.1 3.1"/></svg>
                    提现
                </button>
            </div>
        </section>
    </main>

    <!-- 全屏交易明细页 -->
    <section class="wallet-detail-screen" id="wallet-detail-screen">
        <header class="wallet-header wallet-detail-header">
            <button class="wallet-back-btn" id="wallet-detail-back" aria-label="返回">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <h1 class="wallet-brand">交易明细</h1>
            <div style="width:36px"></div>
        </header>
        <div class="wallet-detail-body">
            <div class="wallet-filter-row" role="tablist">
                <button class="wallet-filter-chip active" data-wallet-filter="all" role="tab">全部</button>
                <button class="wallet-filter-chip" data-wallet-filter="income" role="tab">收入</button>
                <button class="wallet-filter-chip" data-wallet-filter="expense" role="tab">支出</button>
            </div>
            <div class="wallet-detail-count" id="wallet-history-count"></div>
            <div class="wallet-history-list" id="wallet-history-list"></div>
        </div>
    </section>

    <div class="wallet-sheet-overlay" id="wallet-recharge-modal">
        <div class="wallet-sheet">
            <div class="wallet-sheet-handle"></div>
            <h2 class="wallet-sheet-title">充值</h2>
            <p class="wallet-sheet-sub" id="wallet-recharge-sub">选择金额，立即到账</p>

            <div class="wallet-amount-grid" id="wallet-amount-grid">
                <button class="wallet-amount-chip active" data-amount="50"><span>¥</span>50</button>
                <button class="wallet-amount-chip" data-amount="100"><span>¥</span>100</button>
                <button class="wallet-amount-chip" data-amount="200"><span>¥</span>200</button>
                <button class="wallet-amount-chip" data-amount="500"><span>¥</span>500</button>
                <button class="wallet-amount-chip" data-amount="1000"><span>¥</span>1000</button>
                <button class="wallet-amount-chip" data-amount="2000"><span>¥</span>2000</button>
            </div>

            <div class="wallet-custom-row">
                <span class="wallet-custom-symbol">¥</span>
                <input id="wallet-custom-amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="自定义金额">
            </div>

            <button class="wallet-sheet-confirm" id="wallet-recharge-confirm">确认充值</button>
            <button class="wallet-sheet-cancel" id="wallet-recharge-cancel">取消</button>
        </div>
    </div>

    <!-- 提现弹层 -->
    <div class="wallet-sheet-overlay" id="wallet-withdraw-modal">
        <div class="wallet-sheet">
            <div class="wallet-sheet-handle"></div>
            <h2 class="wallet-sheet-title">提现</h2>
            <p class="wallet-sheet-sub" id="wcd-sub">从零钱提现，选一张银行卡收进去</p>

            <div class="wct-label">提现到这张银行卡</div>
            <div class="wct-opts" id="wcd-to"></div>

            <div class="wallet-custom-row wct-amount-row">
                <span class="wallet-custom-symbol">¥</span>
                <input id="wcd-amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="提现金额">
                <button class="wct-all" id="wcd-all" type="button">全部</button>
            </div>
            <div class="wct-hint" id="wcd-hint"></div>

            <button class="wallet-sheet-confirm" id="wcd-confirm" type="button">确认提现</button>
            <button class="wallet-sheet-cancel" id="wcd-cancel" type="button">取消</button>
        </div>
    </div>

    <!-- 钱包设置弹层：我的银行卡 / 换色 -->
    <div class="wallet-sheet-overlay" id="wallet-settings-modal">
        <div class="wallet-sheet wallet-settings-sheet">
            <div class="wallet-sheet-handle"></div>
            <h2 class="wallet-sheet-title">我的银行卡</h2>
            <p class="wallet-sheet-sub">三张银行卡 · 都可提现到账 · 每张卡都能定制外观</p>
            <div class="wallet-cards-panel wallet-cards-in-sheet">
                <div class="wallet-card-list" id="wallet-card-list"></div>
            </div>
            <button class="wallet-sheet-confirm" id="wset-done" type="button">完成</button>
        </div>
    </div>

    <!-- 银行卡外观定制弹层（React Bits ReflectiveCard） -->
    <div class="wallet-sheet-overlay wallet-look-overlay" id="wallet-color-modal">
        <div class="wallet-sheet wallet-look-sheet">
            <div class="wallet-sheet-handle"></div>
            <h2 class="wallet-sheet-title" id="wcc-title">自定义银行卡</h2>
            <p class="wallet-sheet-sub">金属预设、颜色、反射光效都能调，边调边看实时效果</p>

            <div class="wcc-live">
                <div class="wcc-live-stage" id="wcc-live-stage"></div>
                <span class="wcc-live-badge">实时预览</span>
            </div>

            <div class="wcc-scroll" id="wcc-scroll">
                <div class="wcc-section">
                    <div class="wcc-sec-title">金属预设</div>
                    <div class="wcc-chips" id="wcc-presets"></div>
                </div>

                <div class="wcc-section">
                    <div class="wcc-sec-title">卡面颜色</div>
                    <div class="wcc-grid" id="wcc-grid"></div>
                    <label class="wcc-custom">
                        <span class="wcc-custom-dot" id="wcc-custom-dot"></span>
                        <span class="wcc-custom-label">自定义颜色</span>
                        <span class="wcc-custom-hex" id="wcc-custom-hex">原色</span>
                        <input type="color" id="wcc-picker" value="#f4c2d0" aria-label="自定义颜色">
                    </label>
                </div>

                <div class="wcc-section">
                    <div class="wcc-sec-title">金属底色</div>
                    <div class="wcc-chips" id="wcc-theme">
                        <button class="wcc-chip" type="button" data-wcc-theme="light">浅银</button>
                        <button class="wcc-chip" type="button" data-wcc-theme="dark">深墨</button>
                    </div>
                </div>

                <div class="wcc-section">
                    <div class="wcc-sec-title">反射画面</div>
                    <div class="wcc-chips" id="wcc-source">
                        <button class="wcc-chip" type="button" data-wcc-source="video">官方视频反射</button>
                        <button class="wcc-chip" type="button" data-wcc-source="studio">静默影棚</button>
                    </div>
                </div>

                <div class="wcc-section">
                    <div class="wcc-sec-title">金属反射质感</div>
                    <label class="wcc-slider-row">
                        <span>金属感</span>
                        <input type="range" id="wcc-metalness" class="lgr-skip" min="0" max="1" step="0.01">
                        <b id="wcc-metalness-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>拉丝粗糙</span>
                        <input type="range" id="wcc-roughness" class="lgr-skip" min="0" max="1" step="0.01">
                        <b id="wcc-roughness-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>反射模糊</span>
                        <input type="range" id="wcc-blur" class="lgr-skip" min="0" max="40" step="1">
                        <b id="wcc-blur-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>高光眩光</span>
                        <input type="range" id="wcc-glare" class="lgr-skip" min="0" max="1" step="0.01">
                        <b id="wcc-glare-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>高光强度</span>
                        <input type="range" id="wcc-shine" class="lgr-skip" min="0" max="3" step="0.05">
                        <b id="wcc-shine-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>反射灰阶</span>
                        <input type="range" id="wcc-grayscale" class="lgr-skip" min="0" max="1" step="0.01">
                        <b id="wcc-grayscale-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>表面扭曲</span>
                        <input type="range" id="wcc-warp" class="lgr-skip" min="0" max="2" step="0.05">
                        <b id="wcc-warp-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>纹理缩放</span>
                        <input type="range" id="wcc-warp-scale" class="lgr-skip" min="0.2" max="4" step="0.05">
                        <b id="wcc-warp-scale-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>金属倒角</span>
                        <input type="range" id="wcc-bevel" class="lgr-skip" min="0" max="16" step="0.5">
                        <b id="wcc-bevel-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>倾斜幅度</span>
                        <input type="range" id="wcc-tilt" class="lgr-skip" min="0" max="30" step="1">
                        <b id="wcc-tilt-val"></b>
                    </label>
                    <label class="wcc-slider-row">
                        <span>卡片圆角</span>
                        <input type="range" id="wcc-corner" class="lgr-skip" min="0" max="40" step="1">
                        <b id="wcc-corner-val"></b>
                    </label>
                </div>

                <div class="wcc-section">
                    <div class="wcc-sec-title">交互与动效</div>
                    <div class="wcc-chips" id="wcc-toggles"></div>
                </div>
            </div>

            <div class="wcc-footer">
                <button class="wallet-sheet-cancel wcc-reset" id="wcc-reset" type="button">恢复默认外观</button>
                <button class="wallet-sheet-confirm" id="wcc-done" type="button">完成</button>
            </div>
        </div>
    </div>
    <!-- 卡片放大预览层 -->
    <div class="wallet-card-preview" id="wallet-card-preview" aria-hidden="true">
        <button class="wcp-close" id="wcp-close" type="button" aria-label="关闭预览">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <div class="wcp-head">
            <div class="wcp-kicker">WALLET PASS</div>
            <div class="wcp-name" id="wcp-name"></div>
        </div>
        <div class="wcp-stage" id="wcp-stage"></div>
        <div class="wcp-meta">
            <div class="wcp-balance" id="wcp-balance"></div>
        </div>
    </div>    `;

    const container = document.getElementById('wallet-screen');
    if (container) {
        container.innerHTML = walletHtml;
    }
});
