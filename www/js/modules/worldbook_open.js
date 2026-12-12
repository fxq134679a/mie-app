/* 世界书「掀页入场」
 *
 * 点网格里的世界书 → 书被抽起来 → 封面翻开 → 纸页从书里长满内容区 → 整张纸被抽走，新一页落下。
 *
 * 全程只做三件事：克隆一张封面、改 transform、改 opacity，没有 WebGL、没有逐帧算几何、
 * 没有现画 canvas 贴图。纸页按"最终尺寸"排版，靠 transform 从卡片大小长到满屏——
 * 这样合成器只需要一张贴图，画面不会每帧重新栅格化，也就不会顿。
 * （反过来把一张小卡片放大到满屏，浏览器每帧都要按新倍率重画，这正是原来卡的原因之一。）
 *
 * 与 worldbook.js 的约定：
 *   play() 返回 true  → 这一下由动效接管，到点会回调 done()（真正进入世界书）
 *   play() 返回 false → 没接管（省电模式 / 卡片太小 / 环境不支持），调用方走原来的 CSS 翻开
 */

const LIFT_AT = 90;       // 被抽起来那一下
const GROW_MS = 500;      // 抽起 + 长满内容区
const OUT_AT = 500;       // 纸页开始被抽走
const OUT_MS = 280;
const TOTAL = OUT_AT + OUT_MS;
const SWAP_AT = 430;      // 纸页这时候已经盖住整屏，换页的动作用户看不见
const END = TOTAL + 70;

const EASE_LIFT = 'cubic-bezier(.34,1.3,.52,1)';    // 抽起来那一下，末端有一点回弹
const EASE_FLIP = 'cubic-bezier(.3,.04,.16,1)';     // 封面翻开：起步快、贴到底慢
const EASE_GROW = 'cubic-bezier(.34,.7,.12,1)';     // 纸页长满：先冲出去再收住
const EASE_OUT = 'cubic-bezier(.42,0,.24,1)';       // 抽走：起步快

let layer = null;
let sheet = null;
let away = null;
let entered = false;
let timers = [];

function reduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* 纸页要铺满的范围：滚动区裁到视口里，顶栏保持不动 */
function areaRect() {
    const box = document.getElementById('world-book-content-scroll');
    if (!box) return null;
    const r = box.getBoundingClientRect();
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    if (r.width < 100 || bottom - top < 120) return null;
    return { left: r.left, top, width: r.width, height: bottom - top };
}

/* 收场：动画、定时器、临时层全部撤干净，不留一层纸挂在 body 上 */
function teardown() {
    while (timers.length) clearTimeout(timers.pop());
    if (layer) {
        try { layer.getAnimations({ subtree: true }).forEach(a => a.cancel()); } catch (e) { /* 老浏览器没有 getAnimations，忽略 */ }
    }
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    if (away) { document.removeEventListener('pointerdown', away, true); away = null; }
    layer = null;
    sheet = null;
    entered = false;
}

/* 动画半途用户去按别的东西（返回 / 底部栏 / 右下角 +）：立刻收场，
   别让一张纸飘在别的页面上。按下手指就撤，比等动画跑完快得多 */
function watchAway() {
    away = (e) => {
        if (!layer) return;
        if (e.target && e.target.closest && e.target.closest('#world-book-list-container')) return;
        teardown();
    };
    document.addEventListener('pointerdown', away, true);
}

window.WorldBookOpen = {
    /* 这条动效没有需要提前烧的东西（不做 context、不编 shader、不预建贴图），留着是为了调用方不用改 */
    prewarm() { },

    cancel() { teardown(); },

    play(book, item, done) {
        if (reduced()) return false;
        if (entered) return true;                 // 已经进去了：这一下直接吞掉，别叠第二次导航
        const area = areaRect();
        if (!area || !book) return false;

        const box = book.getBoundingClientRect();
        if (box.width < 48 || box.height < 48) return false;
        const page = book.querySelector('.wb-book-page');
        if (!page || !book.querySelector('.wb-cover')) return false;

        teardown();                               // 上一次还没演完就再点：先撤场，别让两张纸叠在一起

        const bxc = box.left + box.width / 2 - area.left;    // 卡片中心（相对纸页层）
        const byc = box.top + box.height / 2 - area.top;
        const s0x = box.width / area.width;
        const s0y = box.height / area.height;

        layer = document.createElement('div');
        layer.className = 'wb-open-layer grid-view';   // 带 .grid-view 只是为了命中 .grid-view .wb-book 那套样式
        layer.style.cssText = `left:${area.left}px;top:${area.top}px;width:${area.width}px;height:${area.height}px;`;

        // 纸页：按满屏尺寸排版，只把 transform 从"卡片那么大"长到 1。
        // 纸纹、书脊阴影、圆角都在最终尺度上定好，放大过程里不会糊，也不会散开。
        const pageStyle = getComputedStyle(page);
        sheet = document.createElement('div');
        sheet.className = 'wb-open-sheet';
        sheet.style.cssText = [
            'position:absolute', 'left:0', 'top:0', 'width:100%', 'height:100%',
            'transform-origin:50% 50%', 'backface-visibility:hidden', 'will-change:transform',
            `background-color:${pageStyle.backgroundColor}`,
            `background-image:${pageStyle.backgroundImage}`,
            `border-radius:${pageStyle.borderRadius}`,
            `box-shadow:${pageStyle.boxShadow === 'none' ? 'none' : pageStyle.boxShadow}`
        ].join(';');
        layer.appendChild(sheet);

        // 封面：只在卡片原尺寸里翻，不跟着放大，所以永远清晰、比例也不会被拉歪
        const stage = document.createElement('div');
        stage.className = 'wb-open-stage';
        stage.style.cssText = `left:${box.left - area.left}px;top:${box.top - area.top}px;width:${box.width}px;height:${box.height}px;`;
        const jacket = book.cloneNode(true);
        jacket.classList.remove('is-open');
        jacket.style.cssText = 'height:100%;aspect-ratio:auto;box-shadow:none;';
        // 外层的书本阴影交给封面自己那份（.wb-cover 本就带同样的投影）：
        // 封面淡出后外框还在的话，屏幕上会剩一个没有实体的影子
        const ghostPage = jacket.querySelector('.wb-book-page');
        if (ghostPage) ghostPage.style.visibility = 'hidden';   // 纸由 sheet 负责，别留一块颜色对不上的小纸
        stage.appendChild(jacket);
        layer.appendChild(stage);

        document.body.appendChild(layer);
        watchAway();

        // 先把这一层提进合成层：否则第一帧要现建图层，画面就会"顿"一下才开始动
        void sheet.offsetWidth;

        const from = `translate(${bxc - area.width / 2}px, ${byc - area.height / 2}px) scale(${s0x}, ${s0y})`;

        // 一条时间线演完三段：抽起来 → 铺开 → 整张抽走
        sheet.animate([
            { offset: 0, transform: from, easing: EASE_LIFT },
            {
                offset: LIFT_AT / TOTAL,
                transform: `translate(${bxc - area.width / 2}px, ${byc - area.height / 2 - 5}px) scale(${s0x * 1.06}, ${s0y * 1.06})`,
                easing: EASE_GROW
            },
            { offset: OUT_AT / TOTAL, transform: 'translate(0px, 0px) scale(1, 1)', easing: EASE_OUT },
            { offset: 1, transform: `translate(0px, ${-area.height * 1.02}px) scale(1, 1)` }
        ], { duration: TOTAL, fill: 'both' });

        // 封面翻开。起点取封面此刻的真实姿态：桌面端悬停时封面本来就微微掀着，
        // 从 0° 重开会有一下"先合上再翻开"的抽动，接着 10° 直接翻下去就顺了
        const shown = book.querySelector('.wb-cover');
        const shownTf = shown ? getComputedStyle(shown).transform : 'none';
        (jacket.querySelector('.wb-cover') || jacket).animate([
            { transform: shownTf && shownTf !== 'none' ? shownTf : 'rotateY(0deg)', opacity: 1, easing: EASE_FLIP },
            { offset: .72, transform: 'rotateY(-92deg)', opacity: 1, easing: 'linear' },
            { transform: 'rotateY(-112deg)', opacity: 0 }
        ], { duration: 340, fill: 'both' });

        // 封面跟着"抽起来"那一下一起抬 6%，和纸页的起手对齐
        stage.animate([
            { transform: 'translate(0px, 0px) scale(1, 1)', easing: EASE_LIFT },
            { offset: LIFT_AT / (LIFT_AT + 120), transform: 'translate(0px, -5px) scale(1.06, 1.06)', easing: 'linear' },
            { offset: 1, transform: 'translate(0px, -5px) scale(1.06, 1.06)' }
        ], { duration: LIFT_AT + 120, fill: 'both' });

        timers.push(setTimeout(() => {
            if (entered) return;
            entered = true;
            // 换页放在纸页盖满整屏的这一刻：新一页直接「已经在那儿了」，
            // 不再做淡入——不然纸页一撤就会露出一片还没上色的白。
            done();
        }, SWAP_AT));

        timers.push(setTimeout(teardown, END));
        return true;
    }
};
