function injectWorkshopHTML() {
    const workshopHTML = `
<style>
    /* 绘图工坊：iOS 液态玻璃（白底 + 柔和色斑 + 毛玻璃卡片） */
    #drawing-workshop-screen {
        --ws-ink: #1c1c1e;
        --ws-sub: #8e8e93;
        --ws-line: rgba(60, 60, 67, 0.10);
        --ws-glass: rgba(255, 255, 255, 0.52);
        --ws-glass-2: rgba(255, 255, 255, 0.78);
        --ws-blur: blur(22px) saturate(180%);
        --ws-radius: 24px;
    }
    #drawing-workshop-screen.active {
        position: relative;
        background-color: #ffffff;
    }
    #drawing-workshop-screen .ws-bg {
        position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden;
        background: linear-gradient(180deg, #fbfcff 0%, #f6f4f8 100%);
    }    #drawing-workshop-screen .ws-blob {
        position: absolute; border-radius: 50%; filter: blur(64px); opacity: 0.8;
    }
    #drawing-workshop-screen .ws-blob-a { width: 300px; height: 300px; top: -100px; left: -90px; background: radial-gradient(circle, #cfe0ff 0%, rgba(207, 224, 255, 0) 70%); }
    #drawing-workshop-screen .ws-blob-b { width: 280px; height: 280px; top: 170px; right: -130px; background: radial-gradient(circle, #ffd4e6 0%, rgba(255, 212, 230, 0) 70%); }
    #drawing-workshop-screen .ws-blob-c { width: 340px; height: 340px; bottom: -150px; left: -80px; background: radial-gradient(circle, #cdf2e2 0%, rgba(205, 242, 226, 0) 70%); }

    #drawing-workshop-screen .app-header {
        position: relative; z-index: 3;
        background: rgba(255, 255, 255, 0.55);
        backdrop-filter: var(--ws-blur); -webkit-backdrop-filter: var(--ws-blur);
        border-bottom: 1px solid rgba(255, 255, 255, 0.7);
        box-shadow: 0 1px 0 var(--ws-line);
    }
    #drawing-workshop-screen .app-header .back-btn { color: var(--ws-ink); }
    #drawing-workshop-screen .ws-title {
        flex: 1; text-align: center; font-size: calc(16px * var(--app-font-scale, 1)); font-weight: 700; color: var(--ws-ink); letter-spacing: .02em;
    }
    #workshop-char-select {
        -webkit-appearance: none; appearance: none;
        border: 1px solid rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.66);
        backdrop-filter: var(--ws-blur); -webkit-backdrop-filter: var(--ws-blur);
        color: var(--ws-ink); border-radius: 999px; font-size: calc(13px * var(--app-font-scale, 1)); padding: 7px 26px 7px 13px;
        max-width: 132px; text-align: right; direction: rtl; outline: none;
        box-shadow: 0 6px 16px -12px rgba(31, 41, 55, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%231c1c1e' stroke-width='1.4' stroke-linecap='round'/></svg>");
        background-repeat: no-repeat; background-position: right 11px center;
    }
    #drawing-workshop-screen .content {
        position: relative; z-index: 1; padding: 14px 14px 42px; background: transparent;
    }

    /* 玻璃卡片 */
    #drawing-workshop-screen .ws-section {
        background: var(--ws-glass);
        backdrop-filter: var(--ws-blur); -webkit-backdrop-filter: var(--ws-blur);
        border: 1px solid rgba(255, 255, 255, 0.85); border-radius: var(--ws-radius);
        margin-bottom: 14px; overflow: hidden;
        box-shadow: 0 14px 34px -22px rgba(31, 41, 55, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    #drawing-workshop-screen .ws-sec-head {
        display: flex; justify-content: space-between; align-items: center; gap: 10px;
        padding: 15px 16px;
    }
    #drawing-workshop-screen .ws-fold-head { cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent; }
    #drawing-workshop-screen .ws-fold-head:active { background: rgba(255, 255, 255, 0.4); }
    #drawing-workshop-screen .ws-sec-title { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; color: var(--ws-ink); }
    #drawing-workshop-screen .ws-chev {
        flex: none; width: 22px; height: 22px; border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        background: rgba(120, 120, 128, 0.12); color: #6b6b70;
        transition: transform .28s cubic-bezier(.32,.72,0,1);
        transform: rotate(-90deg);
    }
    #drawing-workshop-screen .ws-section.open .ws-chev { transform: rotate(0deg); }
    #drawing-workshop-screen .ws-fold {
        display: grid; grid-template-rows: 0fr;
        transition: grid-template-rows .3s cubic-bezier(.32,.72,0,1);
    }
    #drawing-workshop-screen .ws-section.open .ws-fold { grid-template-rows: 1fr; }
    #drawing-workshop-screen .ws-fold > div { overflow: hidden; min-height: 0; }
    /* 收起时把内层的上下内边距也收掉：0fr 只能压到内容 0 高，padding 仍会漏出一条 */
    #drawing-workshop-screen .ws-section:not(.open) > .ws-fold > div { padding-top: 0 !important; padding-bottom: 0 !important; }

    /* 提示词扩写关闭时：隐藏折叠箭头，下面的扩写设置不可展开 */
    #drawing-workshop-screen #workshop-llm-section:not(.llm-enabled) .ws-fold-head { cursor: default; }
    #drawing-workshop-screen #workshop-llm-section:not(.llm-enabled) .ws-fold-head:active { background: transparent; }
    #drawing-workshop-screen #workshop-llm-section:not(.llm-enabled) .ws-chev { display: none; }
    #drawing-workshop-screen #workshop-llm-section:not(.llm-enabled) > .ws-fold { grid-template-rows: 0fr !important; }
    #drawing-workshop-screen #workshop-llm-section:not(.llm-enabled) > .ws-fold > div { padding-top: 0 !important; padding-bottom: 0 !important; }

    /* 卡片内部的小折叠（造型等） */
    #drawing-workshop-screen .ws-subfold {
        display: grid; grid-template-rows: 0fr;
        transition: grid-template-rows .3s cubic-bezier(.32,.72,0,1);
    }
    #drawing-workshop-screen .ws-subfold.open { grid-template-rows: 1fr; }
    #drawing-workshop-screen .ws-subfold > div { overflow: hidden; min-height: 0; }
    #drawing-workshop-screen .ws-subhead { cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent; }
    /* 子折叠箭头单独一套，避免和外层 .ws-section.open 的箭头规则打架 */
    #drawing-workshop-screen .ws-chev-sub { transform: rotate(-90deg) !important; }
    #drawing-workshop-screen .ws-subhead.open .ws-chev-sub { transform: rotate(0deg) !important; }

    #drawing-workshop-screen .ws-row {
        display: flex; justify-content: space-between; align-items: center;
        padding: 13px 16px; gap: 12px;
    }
    #drawing-workshop-screen .ws-row + .ws-row,
    #drawing-workshop-screen .ws-fold-head + .ws-fold .ws-row:first-child { border-top: 1px solid rgba(255, 255, 255, 0.65); }
    #drawing-workshop-screen .ws-label { font-size: calc(14px * var(--app-font-scale, 1)); color: var(--ws-ink); flex: none; }
    #drawing-workshop-screen .ws-input, #drawing-workshop-screen .ws-select, #drawing-workshop-screen .ws-textarea {
        border: 1px solid rgba(255, 255, 255, 0.9); border-radius: 16px;
        background: rgba(255, 255, 255, 0.72); color: var(--ws-ink);
        font-size: calc(14px * var(--app-font-scale, 1)); padding: 11px 13px; outline: none; width: 100%;
        box-shadow: inset 0 1px 2px rgba(31, 41, 55, 0.05);
    }
    #drawing-workshop-screen .ws-input:focus, #drawing-workshop-screen .ws-select:focus, #drawing-workshop-screen .ws-textarea:focus {
        background: var(--ws-glass-2); border-color: rgba(255, 255, 255, 1);
        box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.55), inset 0 1px 2px rgba(31, 41, 55, 0.05);
    }
    #drawing-workshop-screen .ws-textarea { min-height: 78px; resize: vertical; line-height: 1.55; }
    #drawing-workshop-screen .ws-select { -webkit-appearance: none; appearance: none; text-align: right; direction: rtl; max-width: 62%; }
    #drawing-workshop-screen .ws-btn {
        border: 1px solid rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.7); color: var(--ws-ink);
        border-radius: 999px; font-size: calc(13px * var(--app-font-scale, 1)); padding: 7px 15px; cursor: pointer; white-space: nowrap; flex: none;
        box-shadow: 0 6px 16px -12px rgba(31, 41, 55, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        transition: transform .18s ease, background .18s ease;
    }
    #drawing-workshop-screen .ws-btn:active { transform: scale(.95); background: #fff; }
    #drawing-workshop-screen .ws-btn-dark {
        background: #111; color: #fff; border-color: #111;
        box-shadow: 0 10px 22px -14px rgba(0, 0, 0, 0.65);
    }
    #drawing-workshop-screen .ws-pill {
        border: 1px solid rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.66); color: var(--ws-ink);
        border-radius: 999px; font-size: calc(13px * var(--app-font-scale, 1)); padding: 8px 0; text-align: center; cursor: pointer; flex: 1;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    #drawing-workshop-screen .ws-pill.on { background: #111; color: #fff; border-color: #111; }
    #drawing-workshop-screen .ws-pill-row { display: flex; gap: 8px; flex-wrap: wrap; }
    #drawing-workshop-screen .ws-pill-row .ws-pill { flex: 1 1 30%; }
    #drawing-workshop-screen .kkt-switch { width: 48px; height: 28px; flex: none; }
    #drawing-workshop-screen .kkt-switch span { flex: none; }
    #drawing-workshop-screen .kkt-switch .kkt-slider { background: rgba(120, 120, 128, 0.22); }
    #drawing-workshop-screen .kkt-switch input:checked + .kkt-slider { background: #111; }
    #drawing-workshop-screen .kkt-switch .kkt-slider::before { height: 22px; width: 22px; }
    #workshop-generate-btn {
        width: 100%; padding: 14px; font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700;
        background: #111; color: #fff; border: none; border-radius: 999px;
        box-shadow: 0 16px 30px -18px rgba(0, 0, 0, 0.7);
    }
    #workshop-generate-btn:active { transform: scale(.98); }
    #drawing-workshop-screen .ws-ref-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    #drawing-workshop-screen .ws-ref-item {
        position: relative; aspect-ratio: 1; border-radius: 16px; overflow: hidden;
        background: rgba(255, 255, 255, 0.5); cursor: pointer;
        border: 1px solid rgba(255, 255, 255, 0.9);
        box-shadow: 0 6px 14px -12px rgba(31, 41, 55, 0.5);
    }
    #drawing-workshop-screen .ws-ref-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
    #drawing-workshop-screen .ws-ref-item .ws-ref-mask {
        position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
        background: rgba(0, 0, 0, 0.16); color: #fff; font-size: calc(14px * var(--app-font-scale, 1));
    }
    #drawing-workshop-screen .ws-ref-item.del-sel .ws-ref-mask { background: rgba(0, 0, 0, 0.55); }
    #drawing-workshop-screen .ws-empty {
        text-align: center; color: #98989d; font-size: calc(13px * var(--app-font-scale, 1)); padding: 18px;
        border: 1px dashed rgba(120, 120, 128, 0.28); border-radius: 18px; background: rgba(255, 255, 255, 0.42);
    }
    /* 生图规则 */
    #drawing-workshop-screen .ws-hint {
        font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); line-height: 1.55;
    }
    #drawing-workshop-screen .ws-rule-card {
        border: 1px solid var(--ws-line); border-radius: 16px; background: rgba(255, 255, 255, 0.66);
        padding: 10px; margin-bottom: 10px;
    }
    #drawing-workshop-screen .ws-rule-top { display: flex; align-items: center; gap: 8px; }
    #drawing-workshop-screen .ws-rule-top .ws-input { flex: 1 1 auto; min-width: 0; }
    #drawing-workshop-screen .ws-rule-head {
        display: flex; align-items: center; gap: 8px;
        cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent;
    }
    #drawing-workshop-screen .ws-rule-name-text {
        flex: 1 1 auto; min-width: 0;
        font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600; color: var(--ws-ink);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    #drawing-workshop-screen .ws-rule-head .ws-rule-meta { margin-top: 0; flex: none; }
    #drawing-workshop-screen .ws-rule-card .ws-input { margin-bottom: 8px; }
    #drawing-workshop-screen .ws-rule-card .ws-textarea {
        min-height: 88px; margin-top: 8px;
        font-size: calc(12px * var(--app-font-scale, 1)); line-height: 1.5;
    }
    #drawing-workshop-screen .ws-rule-meta {
        font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub);
        margin-top: 6px; text-align: right;
    }

    /* ── 风格预设区块 ── */
    #drawing-workshop-screen .ws-add-fab {
        flex: none; width: 30px; height: 30px; padding: 0;
        display: flex; align-items: center; justify-content: center;
        border: 1px solid rgba(255, 255, 255, 0.9); border-radius: 50%;
        background: rgba(255, 255, 255, 0.7); color: var(--ws-ink); cursor: pointer;
        box-shadow: 0 6px 16px -12px rgba(31, 41, 55, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        transition: transform .18s ease, background .18s ease;
        -webkit-tap-highlight-color: transparent;
    }
    #drawing-workshop-screen .ws-add-fab:active { transform: scale(.92); background: #fff; }

    #drawing-workshop-screen .ws-style-select-row {
        display: flex; align-items: center; gap: 8px; padding-top: 4px;
    }
    #drawing-workshop-screen .ws-style-main-select {
        flex: 1; max-width: none; min-width: 0; text-align: left; direction: ltr; padding-right: 30px;
        background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%231c1c1e' stroke-width='1.4' stroke-linecap='round'/></svg>");
        background-repeat: no-repeat; background-position: right 13px center;
    }

    #drawing-workshop-screen .ws-style-subcard {
        margin-top: 12px; padding: 12px 12px 12px;
        border: 1px solid var(--ws-line); border-radius: 16px;
        background: rgba(255, 255, 255, 0.55);
    }
    #drawing-workshop-screen .ws-subject-map { display: flex; flex-direction: column; gap: 2px; }
    #drawing-workshop-screen .ws-subject-row {
        display: flex; align-items: center; gap: 10px; padding: 5px 0;
    }
    #drawing-workshop-screen .ws-subject-row .ws-label {
        flex: none; width: 92px; font-size: calc(13px * var(--app-font-scale, 1));
    }
    #drawing-workshop-screen .ws-subject-row .ws-select {
        flex: 1; max-width: none; min-width: 0; text-align: right;
    }
    #drawing-workshop-screen .ws-style-skip-row {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--ws-line);
    }

    /* ── 风格预设管理弹窗（iOS 液态玻璃） ── */
    #ws-style-modal {
        position: absolute; inset: 0; z-index: 9999; display: none;
        align-items: center; justify-content: center; padding: 18px;
        background: rgba(14, 14, 18, 0.26);
        backdrop-filter: blur(14px) saturate(120%); -webkit-backdrop-filter: blur(14px) saturate(120%);
    }
    #ws-style-modal.open { display: flex; }
    #ws-style-modal .wsm-panel {
        position: relative;
        width: 100%; max-width: 362px; max-height: 82%;
        display: flex; flex-direction: column; overflow: hidden;
        border-radius: 30px; border: 1px solid rgba(255, 255, 255, 0.8);
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.90) 0%, rgba(255, 255, 255, 0.74) 100%);
        backdrop-filter: blur(34px) saturate(185%); -webkit-backdrop-filter: blur(34px) saturate(185%);
        box-shadow:
            0 0 0 1px rgba(0, 0, 0, 0.04),
            0 26px 64px rgba(0, 0, 0, 0.24),
            0 4px 14px rgba(0, 0, 0, 0.08),
            inset 0 1px 0 rgba(255, 255, 255, 0.95);
    }
    /* 顶部一层镜面高光 */
    #ws-style-modal .wsm-panel::before {
        content: ''; position: absolute; left: 0; right: 0; top: 0; height: 42%;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 100%);
        border-radius: 30px 30px 55% 55% / 30px 30px 20px 20px;
        pointer-events: none;
    }
    #ws-style-modal .wsm-head {
        position: relative; z-index: 1;
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 18px 16px 12px;
    }
    #ws-style-modal .wsm-head-text { min-width: 0; }
    #ws-style-modal .wsm-title {
        font-size: calc(17px * var(--app-font-scale, 1)); font-weight: 700; color: var(--ws-ink);
        letter-spacing: .01em; line-height: 1.25;
    }
    #ws-style-modal .wsm-sub {
        margin-top: 3px; font-size: calc(11px * var(--app-font-scale, 1));
        color: var(--ws-sub); line-height: 1.4;
    }
    #ws-style-modal .wsm-head-actions { display: flex; align-items: center; gap: 8px; flex: none; }
    #ws-style-modal .wsm-manage {
        height: 30px; padding: 0 14px; border-radius: 999px; cursor: pointer;
        border: 1px solid rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.72);
        color: var(--ws-ink); font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600;
        box-shadow: 0 6px 16px -12px rgba(31, 41, 55, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        transition: transform .16s ease, background .18s ease;
    }
    #ws-style-modal .wsm-manage:active { transform: scale(.94); background: #fff; }
    #ws-style-modal .wsm-close {
        flex: none; width: 30px; height: 30px; padding: 0; border: none; border-radius: 50%;
        background: rgba(120, 120, 128, 0.12); color: #6b6b70;
        display: flex; align-items: center; justify-content: center;
        font-size: 17px; line-height: 1; cursor: pointer;
        transition: transform .16s ease, background .18s ease;
    }
    #ws-style-modal .wsm-close:active { transform: scale(.92); background: rgba(120, 120, 128, 0.2); }

    #ws-style-modal .wsm-list {
        position: relative; z-index: 1;
        padding: 2px 14px 6px; overflow-y: auto; flex: 1; min-height: 0;
        display: flex; flex-direction: column; gap: 10px;
        -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
    }

    #ws-style-modal .wsm-card {
        padding: 12px 12px 13px; border-radius: 20px;
        border: 1px solid rgba(255, 255, 255, 0.9);
        background: rgba(255, 255, 255, 0.62);
        box-shadow: 0 8px 22px -18px rgba(31, 41, 55, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    #ws-style-modal .wsm-card-top { display: flex; align-items: center; gap: 9px; }
    #ws-style-modal .wsm-idx {
        flex: none; width: 24px; height: 24px; border-radius: 9px;
        display: flex; align-items: center; justify-content: center;
        background: rgba(120, 120, 128, 0.12); color: #6b6b70;
        font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 700;
        font-variant-numeric: tabular-nums;
    }
    #ws-style-modal .wsm-del {
        flex: none; height: 28px; padding: 0 12px; border: none; border-radius: 999px;
        background: rgba(255, 59, 48, 0.10); color: #ff3b30;
        font-size: calc(12px * var(--app-font-scale, 1)); font-weight: 600; cursor: pointer;
        white-space: nowrap; transition: transform .15s ease, background .18s ease;
    }
    #ws-style-modal .wsm-del:active { transform: scale(.92); background: rgba(255, 59, 48, 0.18); }

    #ws-style-modal .wsm-field-label {
        display: block; margin: 10px 0 5px 3px;
        font-size: calc(11px * var(--app-font-scale, 1)); font-weight: 600;
        color: var(--ws-sub); letter-spacing: .02em;
    }

    /* 弹窗里的输入框（弹窗挂在工坊页之外，得单独给一套玻璃样式） */
    #ws-style-modal .ws-input,
    #ws-style-modal .ws-textarea {
        width: 100%; box-sizing: border-box;
        border: 1px solid rgba(255, 255, 255, 0.9); border-radius: 14px;
        background: rgba(255, 255, 255, 0.78); color: var(--ws-ink);
        font-family: var(--font-family); font-size: calc(13px * var(--app-font-scale, 1));
        padding: 10px 12px; outline: none; -webkit-appearance: none; appearance: none;
        box-shadow: inset 0 1px 2px rgba(31, 41, 55, 0.05);
        transition: background .18s ease, box-shadow .18s ease, border-color .18s ease;
    }
    #ws-style-modal .ws-input { height: 38px; padding: 0 12px; font-weight: 600; }
    #ws-style-modal .ws-textarea { min-height: 46px; line-height: 1.55; resize: none; }
    #ws-style-modal .ws-input::placeholder,
    #ws-style-modal .ws-textarea::placeholder { color: #a5a5aa; font-weight: 500; }
    #ws-style-modal .ws-input:focus,
    #ws-style-modal .ws-textarea:focus {
        background: #fff; border-color: rgba(255, 255, 255, 1);
        box-shadow: 0 0 0 3px rgba(120, 120, 128, 0.14), inset 0 1px 2px rgba(31, 41, 55, 0.04);
    }

    #ws-style-modal .wsm-foot {
        position: relative; z-index: 1;
        display: flex; gap: 10px; padding: 12px 14px 16px;
    }
    #ws-style-modal .wsm-btn {
        flex: 1; height: 46px; border-radius: 16px; cursor: pointer;
        font-family: var(--font-family); font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600;
        border: 1px solid rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.78); color: var(--ws-ink);
        box-shadow: 0 8px 20px -18px rgba(31, 41, 55, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        transition: transform .12s ease, background .18s ease;
    }
    #ws-style-modal .wsm-btn:active { transform: scale(.975); background: #fff; }
    #ws-style-modal .wsm-btn.primary {
        background: #111; color: #fff; border-color: #111;
        box-shadow: 0 14px 26px -18px rgba(0, 0, 0, 0.8);
    }
    #ws-style-modal .wsm-btn.primary:active { background: #1c1c1e; }

    #ws-style-modal .ws-empty {
        text-align: center; color: #98989d; font-size: calc(13px * var(--app-font-scale, 1));
        padding: 22px 16px; border: 1px dashed rgba(120, 120, 128, 0.28);
        border-radius: 18px; background: rgba(255, 255, 255, 0.5); line-height: 1.6;
    }
    /* 顶部右侧：生图 API 入口 + 角色切换 */
    #drawing-workshop-screen .ws-head-tools { display: flex; align-items: center; gap: 8px; flex: none; }
    #workshop-api-btn {
        width: 32px; height: 32px; padding: 0; border-radius: 50%; cursor: pointer;
        border: 1px solid rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.66);
        color: var(--ws-ink); display: flex; align-items: center; justify-content: center;
        box-shadow: 0 6px 16px -12px rgba(31, 41, 55, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    #workshop-api-btn:active { transform: scale(.94); }

    /* 生图 API 弹窗 */
    #ws-api-modal {
        position: absolute; inset: 0; z-index: 9999; display: none;
        align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.28);
    }
    #ws-api-modal .wam-panel {
        width: 88%; max-width: 380px; background: #fff; border-radius: 20px; overflow: hidden;
        box-shadow: 0 18px 60px rgba(0, 0, 0, 0.22); font-family: var(--font-family);
    }
    #ws-api-modal .wam-head { display: flex; align-items: center; justify-content: space-between; padding: 15px 16px 4px; }
    #ws-api-modal .wam-title { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; color: #1c1c1e; }
    #ws-api-modal .wam-close {
        width: 28px; height: 28px; border: none; border-radius: 50%; background: rgba(120, 120, 128, 0.12);
        color: #6b6b70; font-size: 16px; line-height: 1; cursor: pointer;
    }
    #ws-api-modal .wam-body { padding: 10px 16px 18px; }
    #ws-api-modal .ws-input, #ws-api-modal .ws-select {
        width: 100%; box-sizing: border-box; border: 1px solid rgba(60, 60, 67, 0.12); border-radius: 12px;
        background: #f7f7f9; color: #1c1c1e; outline: none; box-shadow: none;
        font-family: var(--font-family); font-size: calc(13px * var(--app-font-scale, 1)); padding: 10px 12px;
        -webkit-appearance: none; appearance: none;
    }
    #ws-api-modal .ws-input:focus, #ws-api-modal .ws-select:focus { background: #fff; border-color: rgba(60, 60, 67, 0.28); }
    #ws-api-modal .wam-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    #ws-api-modal .wam-hint { font-size: calc(11px * var(--app-font-scale, 1)); color: #8e8e93; margin-top: 12px; line-height: 1.5; }

    /* 生图配置：顶部比例下拉 + 提示词小折叠 */
    #drawing-workshop-screen #ws-char-ratio {
        flex: none; width: auto; min-width: 76px; max-width: 98px; padding: 6px 22px 6px 12px !important;
        font-size: calc(12px * var(--app-font-scale, 1)) !important; border-radius: 999px;
        text-align: left; direction: ltr; -webkit-appearance: none; appearance: none;
        background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%231c1c1e' stroke-width='1.4' stroke-linecap='round'/></svg>");
        background-repeat: no-repeat; background-position: right 9px center;
        background-color: rgba(255, 255, 255, 0.72);
    }
    #drawing-workshop-screen .ws-prompt-caption {
        font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); margin: 0 2px 6px;
    }
    #drawing-workshop-screen .ws-ref-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px;
    }
    #drawing-workshop-screen .ws-ref-head .ws-label { font-size: calc(13px * var(--app-font-scale, 1)); }
    #drawing-workshop-screen .ws-ref-x {
        position: absolute; top: 4px; right: 4px; width: 20px; height: 20px; padding: 0;
        border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.55); color: #fff;
        font-size: 12px; line-height: 20px; text-align: center; cursor: pointer; z-index: 2;
    }

    /* 提示词那种「点一下才展开」的小折叠：收起就整块不占位 */
    #drawing-workshop-screen .ws-simplefold { display: none; }
    #drawing-workshop-screen .ws-simplefold.open { display: block; }

    /* 造型：列表 + 弹窗 */
    #drawing-workshop-screen .ws-outfit-pad { padding: 2px 16px 16px; }
    #drawing-workshop-screen .ws-outfit-list.is-locked .ws-outfit-item { opacity: .42; }
    #drawing-workshop-screen .ws-outfit-list.is-locked .ws-outfit-edit { opacity: .55; }
    #drawing-workshop-screen .ws-outfit-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px;
    }
    #drawing-workshop-screen .ws-outfit-auto {
        display: flex; align-items: center; gap: 7px; flex: none;
        font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub); white-space: nowrap;
    }
    #drawing-workshop-screen .ws-outfit-list {
        margin-top: 12px; border: 1px solid var(--ws-line); border-radius: 14px;
        background: rgba(255, 255, 255, 0.66); overflow: hidden;
    }
    #drawing-workshop-screen .ws-outfit-item {
        display: flex; align-items: center; gap: 10px; padding: 11px 12px;
        cursor: pointer; -webkit-tap-highlight-color: transparent;
    }
    #drawing-workshop-screen .ws-outfit-item + .ws-outfit-item { border-top: 1px solid var(--ws-line); }
    #drawing-workshop-screen .ws-outfit-item:active { background: rgba(255, 255, 255, 0.9); }
    #drawing-workshop-screen .ws-outfit-dot {
        flex: none; width: 18px; height: 18px; border-radius: 50%;
        border: 1.5px solid rgba(120, 120, 128, 0.45); position: relative;
    }
    #drawing-workshop-screen .ws-outfit-item.on .ws-outfit-dot { background: #111; border-color: #111; }
    #drawing-workshop-screen .ws-outfit-item.on .ws-outfit-dot::after {
        content: ''; position: absolute; left: 50%; top: 50%; width: 6px; height: 6px;
        margin: -3px 0 0 -3px; border-radius: 50%; background: #fff;
    }
    #drawing-workshop-screen .ws-outfit-text { flex: 1 1 auto; min-width: 0; }
    #drawing-workshop-screen .ws-outfit-name-text {
        font-size: calc(14px * var(--app-font-scale, 1)); color: var(--ws-ink);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    #drawing-workshop-screen .ws-outfit-sub {
        font-size: calc(11px * var(--app-font-scale, 1)); color: var(--ws-sub);
        margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    #drawing-workshop-screen .ws-outfit-edit {
        flex: none; width: 28px; height: 28px; border: none; border-radius: 50%;
        background: rgba(120, 120, 128, 0.10); color: #6b6b70; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
    }
    #drawing-workshop-screen .ws-outfit-edit:active { transform: scale(.92); }
    #drawing-workshop-screen .ws-link-btn {
        margin: 0; padding: 6px 2px; border: none; background: none;
        font-size: calc(13px * var(--app-font-scale, 1)); font-weight: 600; color: #111; cursor: pointer;
    }
    #drawing-workshop-screen .ws-link-btn:active { opacity: .55; }

    /* 造型弹窗（挂在工坊外面，单独一套样式） */
    #ws-outfit-modal {
        position: absolute; inset: 0; z-index: 9999; display: none;
        align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.32);
    }
    #ws-outfit-modal .wom-panel {
        width: 86%; max-width: 360px; background: #fff; border-radius: 20px; overflow: hidden;
        box-shadow: 0 18px 60px rgba(0, 0, 0, 0.22); font-family: var(--font-family);
    }
    #ws-outfit-modal .wom-head { display: flex; align-items: center; justify-content: space-between; padding: 15px 16px 10px; }
    #ws-outfit-modal .wom-title { font-size: calc(15px * var(--app-font-scale, 1)); font-weight: 700; color: #1c1c1e; }
    #ws-outfit-modal .wom-close {
        width: 28px; height: 28px; border: none; border-radius: 50%; background: rgba(120, 120, 128, 0.12);
        color: #6b6b70; font-size: 16px; line-height: 1; cursor: pointer;
    }
    #ws-outfit-modal .wom-body { padding: 0 16px 4px; }
    #ws-outfit-modal .wom-label {
        display: block; margin: 10px 0 6px 2px;
        font-size: calc(11px * var(--app-font-scale, 1)); font-weight: 600; color: #8e8e93;
    }
    #ws-outfit-modal .ws-input, #ws-outfit-modal .ws-textarea {
        width: 100%; box-sizing: border-box; border: 1px solid rgba(60, 60, 67, 0.12); border-radius: 12px;
        background: #f7f7f9; color: #1c1c1e; outline: none; font-family: var(--font-family);
        font-size: calc(13px * var(--app-font-scale, 1)); padding: 10px 12px;
        -webkit-appearance: none; appearance: none;
    }
    #ws-outfit-modal .ws-input:focus, #ws-outfit-modal .ws-textarea:focus { background: #fff; border-color: rgba(60, 60, 67, 0.28); }
    #ws-outfit-modal .ws-textarea { min-height: 84px; line-height: 1.55; resize: none; }
    #ws-outfit-modal .wom-foot { display: flex; gap: 8px; padding: 12px 16px 16px; }
    #ws-outfit-modal .wom-btn {
        flex: 1; height: 42px; border-radius: 13px; cursor: pointer; font-family: var(--font-family);
        font-size: calc(14px * var(--app-font-scale, 1)); font-weight: 600;
        border: 1px solid rgba(60, 60, 67, 0.12); background: #f7f7f9; color: #1c1c1e;
    }
    #ws-outfit-modal .wom-btn.primary { background: #111; color: #fff; border-color: #111; }
    #ws-outfit-modal .wom-btn:active { transform: scale(.975); }
    #ws-outfit-modal .wom-del {
        flex: none; height: 42px; padding: 0 14px; border: none; border-radius: 13px;
        background: rgba(255, 59, 48, 0.10); color: #ff3b30; font-weight: 600;
        font-size: calc(14px * var(--app-font-scale, 1)); cursor: pointer; display: none;
    }
</style>
<div id="drawing-workshop-screen" class="screen">
    <div class="ws-bg"><span class="ws-blob ws-blob-a"></span><span class="ws-blob ws-blob-b"></span><span class="ws-blob ws-blob-c"></span></div>
    <header class="app-header">
        <button class="back-btn" data-target="more-screen">‹</button>
        <div class="ws-title">绘图工坊</div>
        <div class="ws-head-tools">
            <button type="button" id="workshop-api-btn" title="生图 API（全局）" aria-label="生图 API">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.6" cy="15.6" r="4.4"/><path d="M10.8 12.4 20 3.2M15.6 7.6l2.8 2.8"/></svg>
            </button>
            <select id="workshop-char-select" title="切换角色"></select>
        </div>
    </header>
    <main class="content" id="drawing-workshop-content" style="overflow-y: auto;">

        <!-- ① 风格预设（全局库 + 当前角色画风） -->
        <div class="ws-section" id="workshop-style-section" data-fold="style">
            <div class="ws-sec-head ws-fold-head" data-fold-toggle>
                <div class="ws-sec-title">风格预设</div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <button type="button" class="ws-add-fab" id="workshop-style-add" data-no-fold title="新增风格" aria-label="新增风格">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
                    </button>
                    <span class="ws-chev"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                </div>
            </div>
            <div class="ws-fold"><div style="padding: 0 16px 16px;">
                <div class="ws-hint" style="padding-bottom: 10px;">这一栏选的是 <b>当前角色</b> 的画风，换角色会跟着变；「+」新建的风格都进同一个预设库，所有角色共用。</div>
                <div class="ws-style-select-row">
                    <select id="workshop-style-current" class="ws-select ws-style-main-select"></select>
                    <button type="button" class="ws-btn" id="workshop-style-manage">管理</button>
                </div>
                <div class="ws-style-subcard">
                    <div class="ws-label" style="margin-bottom: 10px;">按画面主体自动换风格</div>
                    <div id="workshop-subject-map" class="ws-subject-map"></div>
                    <div class="ws-style-skip-row">
                        <div class="ws-label">物品／风景图不加角色外观</div>
                        <label class="kkt-switch kkt-switch-small" data-no-fold>
                            <input type="checkbox" id="workshop-skip-char-tags">
                            <span class="kkt-slider"></span>
                        </label>
                    </div>
                </div>
            </div></div>
        </div>

        <!-- ③ 造型（跟当前角色走，单独一块） -->
        <div class="ws-section" id="workshop-outfit-section" data-fold="outfit">
            <div class="ws-sec-head ws-fold-head" data-fold-toggle>
                <div class="ws-sec-title">造型</div>
                <span class="ws-chev"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            </div>
            <div class="ws-fold"><div id="workshop-outfit-panel"></div></div>
        </div>

        <!-- ④ 当前角色：专属生图配置（JS 渲染） -->
        <div class="ws-section" id="workshop-char-card">
            <div id="workshop-char-panel"></div>
        </div>

        <!-- ④ 提示词扩写（折叠） -->
        <div class="ws-section" id="workshop-llm-section" data-fold="llm">
            <div class="ws-sec-head ws-fold-head" data-fold-toggle>
                <div class="ws-sec-title">提示词扩写</div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <label class="kkt-switch kkt-switch-small" data-no-fold onclick="event.stopPropagation()">
                        <input type="checkbox" id="workshop-llm-expansion-enabled">
                        <span class="kkt-slider"></span>
                    </label>
                    <span class="ws-chev"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                </div>
            </div>
            <div class="ws-fold" id="workshop-llm-settings-fold">
                <div>
                    <div class="ws-row">
                        <div class="ws-label">独立 API 配置</div>
                        <label class="kkt-switch">
                            <input type="checkbox" id="workshop-llm-independent-api">
                            <span class="kkt-slider"></span>
                        </label>
                    </div>
                    <div class="ws-row" id="workshop-llm-api-select-container" style="display: none;">
                        <div class="ws-label">选择 API 预设</div>
                        <select id="workshop-llm-api-preset" class="ws-select">
                            <option value="">请选择</option>
                        </select>
                    </div>
                    <div class="ws-row" style="flex-direction: column; align-items: stretch;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                            <div class="ws-label">扩写条目</div>
                            <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: flex-end;">
                                <select id="workshop-llm-preset-group-select" class="ws-select" style="max-width: 110px; text-align: center; direction: ltr;"></select>
                                <button class="ws-btn" id="workshop-reset-llm-preset-group-btn">重置</button>
                                <button class="ws-btn" id="workshop-add-llm-preset-group-btn">新建</button>
                                <button class="ws-btn" id="workshop-rename-llm-preset-group-btn">改名</button>
                                <button class="ws-btn" id="workshop-delete-llm-preset-group-btn">删除</button>
                                <button class="ws-btn" id="workshop-export-llm-preset-group-btn">导出</button>
                                <button class="ws-btn" id="workshop-import-llm-preset-group-btn">导入</button>
                                <input type="file" id="workshop-import-llm-preset-group-input" accept=".json" style="display: none;">
                            </div>
                        </div>
                        <div style="display: flex; justify-content: flex-end; margin-bottom: 10px;">
                            <button class="ws-btn ws-btn-dark" id="workshop-add-llm-prompt-btn">+ 添加条目</button>
                        </div>
                        <div id="workshop-llm-prompt-list" style="display: flex; flex-direction: column; gap: 10px;"></div>
                    </div>
                </div>
            </div>
        </div>

        <!-- ⑤ 生图规则（折叠）：拼进聊天提示词，管角色发不发图 / 描述怎么写 -->
        <div class="ws-section" id="workshop-rules-section" data-fold="rules">
            <div class="ws-sec-head ws-fold-head" data-fold-toggle>
                <div class="ws-sec-title">生图规则</div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <label class="kkt-switch kkt-switch-small" data-no-fold onclick="event.stopPropagation()">
                        <input type="checkbox" id="workshop-rules-char-on">
                        <span class="kkt-slider"></span>
                    </label>
                    <button type="button" class="ws-btn" id="workshop-rules-manage" data-no-fold>管理</button>
                    <span class="ws-chev"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none"><path d="M1.5 1.5L6 6l4.5-4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                </div>
            </div>
            <div class="ws-fold"><div style="padding: 0 16px 16px;">
                <div id="workshop-rules-list"></div>
                <button type="button" class="ws-btn" id="workshop-rules-add" style="margin-top: 2px;">+ 新增规则</button>
            </div></div>
        </div>

    </main>

    <!-- 生图 API（全局）弹窗 -->
    <div id="ws-api-modal">
        <div class="wam-panel" role="dialog" aria-modal="true">
            <div class="wam-head">
                <div class="wam-title">生图 API · 全局</div>
                <button type="button" class="wam-close" id="ws-api-close" aria-label="关闭">×</button>
            </div>
            <div class="wam-body">
                <input type="text" id="workshop-api-url" class="ws-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="API 地址">
                <input type="password" id="workshop-api-key" class="ws-input" autocomplete="new-password" placeholder="密钥" style="margin-top: 8px;">
                <div class="wam-row">
                    <select id="workshop-api-model" class="ws-select" style="flex: 1; max-width: none; text-align: left; direction: ltr;">
                        <option value="">请先拉取</option>
                    </select>
                    <button type="button" class="ws-btn" id="workshop-fetch-models-btn">拉取模型</button>
                </div>
                <div class="wam-hint">地址、密钥、模型只有这一份，所有角色共用。</div>
            </div>
        </div>
    </div>
</div>
    `;

    const phoneScreen = document.querySelector('.phone-screen');
    if (phoneScreen) {
        phoneScreen.insertAdjacentHTML('beforeend', workshopHTML);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    injectWorkshopHTML();
});

