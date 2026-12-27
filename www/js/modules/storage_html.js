// js/modules/storage_html.js

function injectStorageHTML() {
    const storageScreen = document.getElementById('storage-analysis-screen');
    if (!storageScreen) return;

    storageScreen.innerHTML = `
        <header class="app-header">
            <button class="back-btn" data-target="home-screen">‹</button>
            <div class="title-container">
                <h1 class="title">存储空间</h1>
            </div>
            <div class="placeholder"></div>
        </header>

        <div class="storage-content-scroll">
            <!-- 占用总览 -->
            <div class="storage-hero-card ios6-grouped-card">
                <div class="storage-hero-label">已用空间</div>
                <div class="storage-hero-value" id="storage-total-size">计算中…</div>
                <div class="storage-bar" id="storage-bar-chart"></div>
                <div class="storage-legend" id="storage-legend-container"></div>
            </div>

            <!-- 清理缓存 -->
            <div class="ios6-grouped-card">
                <button id="open-clean-cache-btn" class="storage-nav-row" type="button">
                    <span class="storage-nav-main">
                        <span class="storage-nav-name">清理缓存</span>
                        <span class="storage-nav-desc" id="storage-clean-summary">可以安全清理的临时文件</span>
                    </span>
                    <span class="storage-nav-arrow">›</span>
                </button>
            </div>

            <!-- 备份与恢复 -->
            <div class="ios6-grouped-card">
                <div class="storage-group-title">备份与恢复</div>

                <div class="storage-solo-row">
                    <div class="storage-solo-info">
                        <span class="storage-solo-name">导出备份</span>
                        <span class="storage-solo-desc">把全部数据打包成一个备份文件</span>
                    </div>
                    <div class="storage-solo-btns">
                        <button class="storage-action-btn storage-export-btn" id="storage-export-btn">
                            <span id="storage-export-text">导出</span>
                        </button>
                    </div>
                </div>

                <div class="storage-solo-row">
                    <div class="storage-solo-info">
                        <span class="storage-solo-name">导入备份</span>
                        <span class="storage-solo-desc">从备份文件选择性恢复数据</span>
                    </div>
                    <div class="storage-solo-btns">
                        <input type="file" id="storage-import-file" class="storage-hidden-input">
                        <label for="storage-import-file" class="storage-action-btn storage-import-btn" id="storage-import-label">
                            <span id="storage-import-text">导入</span>
                        </label>
                    </div>
                </div>

                <div class="storage-solo-divider"></div>

                <div class="storage-solo-row">
                    <div class="storage-solo-info">
                        <span class="storage-solo-name">单独备份 · 世界书</span>
                        <label class="storage-overwrite-switch" for="wb-solo-overwrite-toggle">
                            <input type="checkbox" id="wb-solo-overwrite-toggle">
                            <span class="storage-overwrite-track"><span class="storage-overwrite-thumb"></span></span>
                            <span class="storage-overwrite-label">全部覆盖</span>
                        </label>
                    </div>
                    <div class="storage-solo-btns">
                        <button class="storage-action-btn storage-export-btn" id="wb-solo-export-btn">导出</button>
                        <button class="storage-action-btn storage-import-btn" id="wb-solo-import-btn">导入</button>
                    </div>
                </div>

                <div class="storage-solo-row">
                    <div class="storage-solo-info">
                        <span class="storage-solo-name">单独备份 · 主屏幕美化</span>
                        <span class="storage-solo-desc">壁纸、图标等外观设置</span>
                    </div>
                    <div class="storage-solo-btns">
                        <button class="storage-action-btn storage-export-btn" id="homestyle-solo-export-btn">导出</button>
                        <button class="storage-action-btn storage-import-btn" id="homestyle-solo-import-btn">导入</button>
                    </div>
                </div>

                <input type="file" id="wb-solo-import-file" accept="*/*" class="storage-hidden-input">
                <input type="file" id="homestyle-solo-import-file" accept="*/*" class="storage-hidden-input">
            </div>

            <div id="storage-persistence-container"></div>
        </div>
    `;
}

// 在 DOM 加载完成后执行注入；若脚本晚于 DOMContentLoaded 加载则立即执行（防时序问题导致空白）
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStorageHTML);
} else {
    injectStorageHTML();
}