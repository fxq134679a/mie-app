// ==== iOS 性能调优：毛玻璃模糊半径封顶 ====
// backdrop-filter: blur() 在 WKWebView 上是实时 GPU 模糊，成本与半径平方成正比。
// 全项目 800+ 处 glass 效果，手机上同时叠十几层大半径 blur 就会持续掉帧。
// 这里在 iOS 设备上把所有 blur 半径封顶（默认 10px），外观略变但流畅度大幅提升。
// 仅 iOS 生效，电脑端 Chrome 视觉完全不变。
(function () {
    var isIOS = /iP(hone|od|ad)/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!isIOS) return;

    var MAX_BLUR = 10; // px，超过此值的 blur 一律压到 10

    // 豁免名单：这些页面/组件的液态玻璃保持原样，不压缩（用户指定 Chats 页与更多页不动）
    // chat.css=Chats 页全部玻璃；more.css + more-menu-v3.css=更多页（含菜单卡片 --menu-card-blur）
    var SKIP_HREF = /chat\.css|more\.css|more-menu-v3\.css/;

    function tuneStyle(style) {
        var props = ['backdropFilter', 'webkitBackdropFilter'];
        for (var i = 0; i < props.length; i++) {
            var v = style[props[i]];
            if (!v || v === 'none' || v.indexOf('blur') === -1) continue;
            var nv = v.replace(/blur\(\s*([\d.]+)px\s*\)/g, function (m, n) {
                var f = parseFloat(n);
                return 'blur(' + (f > MAX_BLUR ? MAX_BLUR : f) + 'px)';
            });
            if (nv !== v) {
                try { style[props[i]] = nv; } catch (e) { /* 只读规则忽略 */ }
            }
        }
    }

    function walk(rules) {
        if (!rules) return;
        for (var i = 0; i < rules.length; i++) {
            var r = rules[i];
            try {
                if (r.style) tuneStyle(r.style);
                if (r.cssRules) walk(r.cssRules); // @media/@supports 内层
            } catch (e) { /* 跨域 sheet 读不到，跳过 */ }
        }
    }

    var _t = null;
    function sheetSkipped(sheet) {
        // <link> 引入的样式表按文件名豁免；<style> 内联无 href，不豁免
        var node = sheet.ownerNode;
        if (node && node.tagName === 'LINK' && node.href && SKIP_HREF.test(node.href)) return true;
        if (sheet.href && SKIP_HREF.test(sheet.href)) return true;
        return false;
    }
    function run() {
        clearTimeout(_t);
        _t = setTimeout(function () {
            for (var i = 0; i < document.styleSheets.length; i++) {
                try {
                    if (sheetSkipped(document.styleSheets[i])) continue;
                    walk(document.styleSheets[i].cssRules);
                } catch (e) {}
            }
        }, 150);
    }

    run();
    document.addEventListener('DOMContentLoaded', run);
    window.addEventListener('load', run);

    // 模块动态注入的 <style> / <link> 也覆盖到（去抖 150ms，避免频繁全表扫描）
    var mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
            var nodes = muts[i].addedNodes;
            for (var j = 0; j < nodes.length; j++) {
                var t = nodes[j].tagName;
                if (t === 'STYLE' || t === 'LINK') { run(); return; }
            }
        }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
})();
