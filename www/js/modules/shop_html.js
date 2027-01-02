document.addEventListener('DOMContentLoaded', () => {
    const shopHtml = `
    <header class="shop-header">
        <div class="shop-header-top">
            <button class="shop-back-btn" data-target="home-screen">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <div class="shop-header-title-group">
                <span class="shop-header-subtitle">Welcome Back</span>
                <h1 class="shop-header-title">Shopping</h1>
            </div>
            <div class="shop-header-actions">
                <button class="shop-refresh-btn" id="shop-fab-refresh-btn">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                </button>
            </div>
        </div>
        <div class="shop-search-bar">
            <svg class="shop-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <input type="text" class="shop-search-input" placeholder="搜索商品" id="shop-search-input">
            <button class="shop-search-btn" id="shop-search-btn">搜索新物品</button>
        </div>
    </header>
    <div class="shop-tabs" id="shop-tabs-container"></div>
    <main class="shop-content" id="shop-content-container"></main>
    <nav class="shop-bottom-tabbar" id="shop-glass-bar" aria-label="商城导航"></nav>

    <div id="shop-delivery-modal" class="modal-overlay">
        <div class="modal-window">
            <h3 id="shop-delivery-item-name">确认订单</h3>
            <p style="color: #666; font-size: calc(14px * var(--app-font-scale, 1)); margin-bottom: 15px;">请选择配送方式：</p>
            <div class="delivery-options">
                <div class="delivery-option-card active" data-type="timed" onclick="selectDeliveryOption('timed')">
                    <div class="delivery-icon">🛵</div>
                    <div class="delivery-info">
                        <div class="delivery-title">定时送达</div>
                        <div class="delivery-desc">预计 30 分钟内送达</div>
                    </div>
                    <div class="delivery-check"></div>
                </div>
                <div class="delivery-option-card" data-type="instant" onclick="selectDeliveryOption('instant')">
                    <div class="delivery-icon">⚡</div>
                    <div class="delivery-info">
                        <div class="delivery-title">即时送达</div>
                        <div class="delivery-desc">加急配送，立即送出</div>
                    </div>
                    <div class="delivery-check"></div>
                </div>
                <div class="delivery-option-card" data-type="pickup" onclick="selectDeliveryOption('pickup')">
                    <div class="delivery-icon"></div>
                    <div class="delivery-info">
                        <div class="delivery-title">门店自提</div>
                        <div class="delivery-desc">凭口令到店领取</div>
                    </div>
                    <div class="delivery-check"></div>
                </div>
                <div class="delivery-option-card" data-type="pay-for-me" onclick="selectDeliveryOption('pay-for-me')">
                    <div class="delivery-icon">🥺</div>
                    <div class="delivery-info">
                        <div class="delivery-title">让Ta买单</div>
                        <div class="delivery-desc">发送代付请求</div>
                    </div>
                    <div class="delivery-check"></div>
                </div>
            </div>
            
            <div id="pickup-code-input-container" style="display: none; margin-top: 15px;">
                <label style="font-size: calc(12px * var(--app-font-scale, 1)); color: #666; display: block; margin-bottom: 5px;">自提口令</label>
                <input type="text" id="shop-pickup-code" placeholder="输入取货码/口令" style="width: 100%; padding: 8px; border: 1px solid #ddd; border-radius: 6px; outline: none;">
            </div>

            <div style="display: flex; gap: 10px; margin-top: 20px;">
                <button id="shop-delivery-confirm" class="btn btn-primary" style="flex: 1;">确认下单</button>
                <button id="shop-delivery-cancel" class="btn btn-neutral" style="flex: 1;">取消</button>
            </div>
        </div>
    </div>

    <!-- Shop Pickup Modal -->
    <div id="shop-pickup-modal" class="modal-overlay">
        <div class="modal-window">
            <h3>提取商品</h3>
            <p style="color: #666; font-size: calc(14px * var(--app-font-scale, 1)); margin-bottom: 15px;">请输入订单中的自提口令或暗号：</p>
            <div class="form-group">
                <input type="text" id="shop-pickup-input" placeholder="例如：888888 或 汪汪汪" style="width: 100%; padding: 12px; border: 1px solid #ddd; border-radius: 8px; outline: none; font-size: calc(16px * var(--app-font-scale, 1)); text-align: center;">
            </div>
            <div style="display: flex; gap: 10px; margin-top: 20px;">
                <button id="shop-pickup-confirm" class="btn btn-primary" style="flex: 1;">确认提取</button>
                <button id="shop-pickup-cancel" class="btn btn-neutral" style="flex: 1;">取消</button>
            </div>
        </div>
    </div>

    <!-- 收藏：添加物品 -->
    <div id="fav-add-modal" class="fav-modal-mask">
        <div class="fav-modal">
            <div class="fav-modal-grabber"></div>
            <div class="fav-modal-head">
                <h3 class="fav-modal-title" id="fav-modal-title">添加收藏</h3>
                <button class="fav-modal-close" id="fav-modal-close" aria-label="关闭">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
            <div class="fav-modal-body">
                <label class="fav-upload" id="fav-upload-box">
                    <input type="file" id="fav-image-input" accept="image/*,.html,.htm" hidden>
                    <img id="fav-image-preview" class="fav-upload-preview" alt="">
                    <div class="fav-upload-hint">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                        <span id="fav-upload-hint-text">上传图片 / HTML 页面</span>
                    </div>
                </label>
                <div class="fav-form-row">
                    <div class="fav-field">
                        <label for="fav-name-input">名称</label>
                        <input type="text" id="fav-name-input" placeholder="物品名称">
                    </div>
                    <div class="fav-field">
                        <label for="fav-style-input">款式</label>
                        <input type="text" id="fav-style-input" placeholder="如：米白 / 大号">
                    </div>
                </div>
                <div class="fav-field">
                    <label for="fav-desc-input">描述</label>
                    <textarea id="fav-desc-input" rows="2" placeholder="记录一下喜欢它的理由"></textarea>
                </div>
                <div class="fav-form-row">
                    <div class="fav-field">
                        <label for="fav-price-input">价格</label>
                        <input type="number" id="fav-price-input" inputmode="decimal" min="0" step="0.01" placeholder="0.00">
                    </div>
                    <div class="fav-field">
                        <label for="fav-qty-input">数量</label>
                        <input type="number" id="fav-qty-input" inputmode="numeric" min="1" step="1" value="1">
                    </div>
                </div>
            </div>
            <button type="button" class="fav-delete-btn" id="fav-delete-btn">删除这个物品</button>
            <div class="fav-modal-actions">
                <button class="fav-btn fav-btn-ghost" id="fav-cancel-btn">取消</button>
                <button class="fav-btn fav-btn-primary" id="fav-save-btn">保存</button>
            </div>
        </div>
    </div>
    `;

    /* 分类管理整页：置顶预览 + 全部分类（可置顶 / 取消置顶 / 拖动排序 / 删除 / 新建） */
    const shopCategoryPageHtml = `
    <section class="shop-category-page" id="shop-category-page" aria-hidden="true">
        <header class="shop-cat-header">
            <button type="button" class="shop-cat-back" id="shop-cat-back" aria-label="返回">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <h2 class="shop-cat-title">分类管理</h2>
            <button type="button" class="shop-cat-edit-btn" id="shop-cat-edit-btn">编辑</button>
        </header>
        <div class="shop-cat-body">
            <section class="shop-cat-section">
                <div class="shop-cat-sec-head">
                    <h3 class="shop-cat-sec-title">置顶的分类</h3>
                </div>
                <div class="shop-cat-pinned-preview" id="shop-cat-pinned-preview"></div>
                <div class="shop-cat-edit-list" id="shop-cat-pinned-list" hidden></div>
            </section>
            <section class="shop-cat-section">
                <div class="shop-cat-sec-head">
                    <h3 class="shop-cat-sec-title">全部分类</h3>
                    <button type="button" class="shop-cat-restore-btn" id="shop-cat-restore-btn">恢复默认</button>
                </div>
                <div class="shop-cat-all-list" id="shop-cat-all-list"></div>
            </section>
            <div class="shop-cat-count-row">
                <span>每个分区生成数量</span>
                <input type="number" id="shop-cat-item-count" min="1" max="20" value="8" inputmode="numeric">
            </div>
        </div>
        <footer class="shop-cat-footer">
            <button type="button" class="shop-cat-new-btn" id="shop-cat-new-btn">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                新建分类
            </button>
        </footer>
    </section>

    <div class="shop-cat-mask shop-cat-editor-modal" id="shop-cat-editor-modal" aria-hidden="true">
        <div class="shop-cat-dialog" role="dialog" aria-modal="true">
            <h3 class="shop-cat-dialog-title" id="shop-cat-editor-title">新建分类</h3>
            <label class="shop-cat-field-label" for="shop-cat-editor-name">名称</label>
            <input type="text" class="shop-cat-field-input" id="shop-cat-editor-name" maxlength="12" autocomplete="off">
            <label class="shop-cat-field-label" for="shop-cat-editor-prompt">提示词</label>
            <textarea class="shop-cat-field-textarea" id="shop-cat-editor-prompt" rows="4"></textarea>
            <div class="shop-cat-dialog-actions">
                <button type="button" class="shop-cat-dialog-btn is-cancel" id="shop-cat-editor-cancel">取消</button>
                <button type="button" class="shop-cat-dialog-btn is-primary" id="shop-cat-editor-save">保存</button>
            </div>
        </div>
    </div>

    <div class="shop-cat-mask shop-cat-confirm-modal" id="shop-cat-confirm-modal" aria-hidden="true">
        <div class="shop-cat-confirm-box" role="dialog" aria-modal="true">
            <h3 class="shop-cat-confirm-title" id="shop-cat-confirm-title">删除分类</h3>
            <div class="shop-cat-confirm-actions">
                <button type="button" class="shop-cat-confirm-btn is-cancel" id="shop-cat-confirm-cancel">取消</button>
                <button type="button" class="shop-cat-confirm-btn is-danger" id="shop-cat-confirm-ok">删除</button>
            </div>
        </div>
    </div>

    <div id="wh-edit-modal" class="fav-modal-mask">
        <div class="fav-modal wh-edit-modal">
            <div class="fav-modal-grabber"></div>
            <div class="fav-modal-head">
                <h3 class="fav-modal-title">编辑商品</h3>
                <button type="button" class="fav-modal-close" id="wh-edit-close" aria-label="关闭">×</button>
            </div>
            <div class="wh-edit-body">
            <div class="wh-edit-field">
                <label>商品图片</label>
                <div class="wh-media-tabs">
                    <button type="button" class="wh-media-tab" data-wh-media-tab="image">上传图片</button>
                    <button type="button" class="wh-media-tab" data-wh-media-tab="code">输入代码</button>
                </div>
                <div class="wh-media-pane" id="wh-media-pane-image">
                    <input type="file" id="wh-edit-image-input" accept="image/*" hidden>
                    <label class="wh-media-upload" id="wh-edit-upload-box" for="wh-edit-image-input">
                        <img id="wh-edit-image-preview" class="wh-media-preview" alt="" hidden>
                        <span id="wh-edit-upload-hint" class="wh-media-upload-hint">点击上传图片</span>
                    </label>
                </div>
                <div class="wh-media-pane" id="wh-media-pane-code" hidden>
                    <textarea id="wh-edit-code" rows="4" placeholder="粘贴 HTML 或 CSS 代码"></textarea>
                </div>
            </div>
            <div class="wh-edit-field">
                <label>名称</label>
                <input type="text" id="wh-edit-name" autocomplete="off">
            </div>
            <div class="wh-edit-grid">
                <div class="wh-edit-field">
                    <label>价格</label>
                    <input type="text" id="wh-edit-price" inputmode="decimal" placeholder="39.9" autocomplete="off">
                </div>
                <div class="wh-edit-field">
                    <label>副标题</label>
                    <input type="text" id="wh-edit-style" placeholder="如：超薄 · 10只装" autocomplete="off">
                </div>
            </div>
            <div class="wh-edit-field">
                <label>描述</label>
                <textarea id="wh-edit-desc" rows="3"></textarea>
            </div>
            <div class="wh-edit-field">
                <label>规格</label>
                <div id="wh-edit-specs" class="wh-edit-specs"></div>
                <button type="button" id="wh-edit-add-spec" class="wh-spec-add">+ 添加规格</button>
            </div>
            </div>
            <div class="wh-edit-actions">
                <button type="button" id="wh-edit-cancel" class="wh-edit-btn">取消</button>
                <button type="button" id="wh-edit-save" class="wh-edit-btn is-primary">保存</button>
            </div>
        </div>
    </div>
    `;

    const container = document.getElementById('shop-screen');
    if (container) {
        container.innerHTML = `${shopHtml}${shopCategoryPageHtml}`;
    }
});
