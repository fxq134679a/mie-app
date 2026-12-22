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

                <div class="uw-card stripe" data-card="stripe">
                    <div class="uw-tr tr-1"></div><div class="uw-tr tr-2"></div><div class="uw-tr tr-3"></div>
                    <div class="uw-tr tr-4"></div><div class="uw-tr tr-5"></div><div class="uw-tr tr-6"></div>
                    <div class="uw-tr tr-7"></div><div class="uw-tr tr-8"></div><div class="uw-tr tr-9"></div>
                    <div class="uw-fc-tilt">
                        <div class="uw-fc-glare"></div>
                        <div class="uw-fc-front">
                            <div class="uw-fc-header">
                                <div class="uw-fc-logo">
                                    <svg viewBox="0 0 100 70" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <rect x="4" y="4" width="92" height="62" rx="14" fill="#E8E8E8" stroke="#D1D1D1" stroke-width="6"></rect>
                                        <rect x="30" y="30" width="40" height="10" rx="5" fill="#4A4A4A"></rect>
                                        <path d="M 96 35 C 75 35 65 45 65 66 L 82 66 C 89.7 66 96 59.7 96 52 Z" fill="#F27800"></path>
                                    </svg>
                                </div>
                                <div class="uw-fc-nfc">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                                        <path d="M12 2v20M17 5c2.5 3 2.5 11 0 14M21 2c4 4 4 16 0 20M7 5c-2.5 3-2.5 11 0 14M3 2c-4 4-4 16 0 20"></path>
                                    </svg>
                                </div>
                            </div>
                            <div class="uw-fc-chiprow">
                                <div class="uw-fc-chip">
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-main"></div>
                                </div>
                                <div class="uw-fc-type">STRIPE</div>
                            </div>
                            <div class="uw-fc-numbers embossed"><span>6222</span><span>0913</span><span>2026</span><span>1111</span></div>
                            <div class="uw-fc-footer">
                                <div class="uw-fc-col">
                                    <div class="uw-fc-label">CARDHOLDER</div>
                                    <div class="uw-fc-value embossed">Fanxiaoqian</div>
                                </div>
                                <div class="uw-fc-col">
                                    <div class="uw-fc-label">VALID THRU</div>
                                    <div class="uw-fc-value embossed">12/30</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="uw-card wise" data-card="wise">
                    <div class="uw-tr tr-1"></div><div class="uw-tr tr-2"></div><div class="uw-tr tr-3"></div>
                    <div class="uw-tr tr-4"></div><div class="uw-tr tr-5"></div><div class="uw-tr tr-6"></div>
                    <div class="uw-tr tr-7"></div><div class="uw-tr tr-8"></div><div class="uw-tr tr-9"></div>
                    <div class="uw-fc-tilt">
                        <div class="uw-fc-glare"></div>
                        <div class="uw-fc-front">
                            <div class="uw-fc-header">
                                <div class="uw-fc-logo">
                                    <svg viewBox="0 0 100 70" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <rect x="4" y="4" width="92" height="62" rx="14" fill="#E8E8E8" stroke="#D1D1D1" stroke-width="6"></rect>
                                        <rect x="30" y="30" width="40" height="10" rx="5" fill="#4A4A4A"></rect>
                                        <path d="M 96 35 C 75 35 65 45 65 66 L 82 66 C 89.7 66 96 59.7 96 52 Z" fill="#F27800"></path>
                                    </svg>
                                </div>
                                <div class="uw-fc-nfc">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                                        <path d="M12 2v20M17 5c2.5 3 2.5 11 0 14M21 2c4 4 4 16 0 20M7 5c-2.5 3-2.5 11 0 14M3 2c-4 4-4 16 0 20"></path>
                                    </svg>
                                </div>
                            </div>
                            <div class="uw-fc-chiprow">
                                <div class="uw-fc-chip">
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-main"></div>
                                </div>
                                <div class="uw-fc-type">WISE</div>
                            </div>
                            <div class="uw-fc-numbers embossed"><span>9012</span><span>4432</span><span>8810</span></div>
                            <div class="uw-fc-footer">
                                <div class="uw-fc-col">
                                    <div class="uw-fc-label">CARDHOLDER</div>
                                    <div class="uw-fc-value embossed">Fanxiaoqian</div>
                                </div>
                                <div class="uw-fc-col">
                                    <div class="uw-fc-label">VALID THRU</div>
                                    <div class="uw-fc-value embossed">09/29</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="uw-card paypal" data-card="paypal">
                    <div class="uw-tr tr-1"></div><div class="uw-tr tr-2"></div><div class="uw-tr tr-3"></div>
                    <div class="uw-tr tr-4"></div><div class="uw-tr tr-5"></div><div class="uw-tr tr-6"></div>
                    <div class="uw-tr tr-7"></div><div class="uw-tr tr-8"></div><div class="uw-tr tr-9"></div>
                    <div class="uw-fc-tilt">
                        <div class="uw-fc-glare"></div>
                        <div class="uw-fc-front">
                            <div class="uw-fc-header">
                                <div class="uw-fc-logo">
                                    <svg viewBox="0 0 100 70" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <rect x="4" y="4" width="92" height="62" rx="14" fill="#E8E8E8" stroke="#D1D1D1" stroke-width="6"></rect>
                                        <rect x="30" y="30" width="40" height="10" rx="5" fill="#4A4A4A"></rect>
                                        <path d="M 96 35 C 75 35 65 45 65 66 L 82 66 C 89.7 66 96 59.7 96 52 Z" fill="#F27800"></path>
                                    </svg>
                                </div>
                                <div class="uw-fc-nfc">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                                        <path d="M12 2v20M17 5c2.5 3 2.5 11 0 14M21 2c4 4 4 16 0 20M7 5c-2.5 3-2.5 11 0 14M3 2c-4 4-4 16 0 20"></path>
                                    </svg>
                                </div>
                            </div>
                            <div class="uw-fc-chiprow">
                                <div class="uw-fc-chip">
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-line"></div>
                                    <div class="uw-fc-chip-main"></div>
                                </div>
                                <div class="uw-fc-type">PAYPAL</div>
                            </div>
                            <div class="uw-fc-numbers embossed"><span>3312</span><span>0045</span><span>0094</span></div>
                            <div class="uw-fc-footer">
                                <div class="uw-fc-col">
                                    <div class="uw-fc-label">CARDHOLDER</div>
                                    <div class="uw-fc-value embossed">Fanxiaoqian</div>
                                </div>
                                <div class="uw-fc-col">
                                    <div class="uw-fc-label">VALID THRU</div>
                                    <div class="uw-fc-value embossed">08/31</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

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
                            <div class="uw-balance-real">&yen;<span id="wallet-balance-value">0.00</span></div>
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
                <span class="wallet-balance-label">可用余额</span>
                <span class="wallet-balance-badge">CNY</span>
            </div>
            <div class="wallet-balance-amount">
                <span class="wallet-currency">¥</span><span id="wallet-balance-value">0.00</span>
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
            <p class="wallet-sheet-sub" id="wcd-sub">从主卡提现，选一张卡收进去</p>

            <div class="wct-label">提现到这张卡</div>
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

    <!-- 钱包设置弹层：主卡 / 副卡 / 换色 -->
    <div class="wallet-sheet-overlay" id="wallet-settings-modal">
        <div class="wallet-sheet wallet-settings-sheet">
            <div class="wallet-sheet-handle"></div>
            <h2 class="wallet-sheet-title">钱包设置</h2>
            <p class="wallet-sheet-sub">收款都进主卡 · 主卡排最前 · 每张卡都能换颜色</p>
            <div class="wallet-cards-panel wallet-cards-in-sheet">
                <div class="wallet-card-list" id="wallet-card-list"></div>
            </div>
            <button class="wallet-sheet-confirm" id="wset-done" type="button">完成</button>
        </div>
    </div>

    <!-- 卡片换色弹层 -->
    <div class="wallet-sheet-overlay" id="wallet-color-modal">
        <div class="wallet-sheet">
            <div class="wallet-sheet-handle"></div>
            <h2 class="wallet-sheet-title" id="wcc-title">换个颜色</h2>
            <p class="wallet-sheet-sub">挑一个喜欢的颜色，卡面马上跟着变</p>

            <div class="wcc-grid" id="wcc-grid"></div>

            <label class="wcc-custom">
                <span class="wcc-custom-dot" id="wcc-custom-dot"></span>
                <span class="wcc-custom-label">自定义颜色</span>
                <span class="wcc-custom-hex" id="wcc-custom-hex">原色</span>
                <input type="color" id="wcc-picker" value="#f4c2d0" aria-label="自定义颜色">
            </label>

            <button class="wallet-sheet-cancel wcc-reset" id="wcc-reset" type="button">恢复原色</button>
            <button class="wallet-sheet-confirm" id="wcc-done" type="button">完成</button>
        </div>
    </div>
    <!-- 卡片放大预览层 -->
    <div class="wallet-card-preview" id="wallet-card-preview" aria-hidden="true">
        <div class="wcp-stage" id="wcp-stage"></div>
        <div class="wcp-meta">
            <div class="wcp-name" id="wcp-name"></div>
            <div class="wcp-balance" id="wcp-balance"></div>
        </div>
        <div class="wcp-tip">轻点任意位置收起</div>
    </div>    `;

    const container = document.getElementById('wallet-screen');
    if (container) {
        container.innerHTML = walletHtml;
    }
});
