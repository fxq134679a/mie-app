// ============================================================
// 小红书 APP 主模块（xiaohongshu.js）
// 依赖全局（index.html 按序加载）：
//   1) xiaohongshu_core.js —— 状态存储 / AI 生成 / apply / 记忆事件
//   2) xiaohongshu_html.js —— injectXiaohongshuHTML() 静态骨架
//   3) main.js —— .back-btn[data-target] 全局返回桌面代理、showToast
// 纯 vanilla JS：状态对象 + 渲染函数 + 事件委托，无框架。
// ============================================================

/* global document, window, requestAnimationFrame, cancelAnimationFrame,
   loadXiaohongshuState, saveXiaohongshuState, createDefaultXiaohongshuState,
   resetXiaohongshuState, DEFAULT_XIAOHONGSHU_SETTINGS, makeXiaohongshuNpcId,
   getXiaohongshuCharacterList, resolveCharacterXiaohongshuDisplayName,
   createUserXiaohongshuNote, makeXiaohongshuComment, makeXiaohongshuNotification,
   generateXiaohongshuNpcFeed, generateXiaohongshuNpcReactionForUserPost,
   generateXiaohongshuNpcReplyToUserComment, generateXiaohongshuNpcMoreComments,
   generateXiaohongshuNpcDmReply, generateXiaohongshuCharacterActivity,
   generateXiaohongshuCharacterFollowPost,
   generateXiaohongshuCharacterReactionToUserPost, shouldXiaohongshuCharacterCommentOnUserPost,
   generateXiaohongshuCharacterReplyToUserComment,
   generateXiaohongshuCharacterMentionReply,
   applyNpcReaction, applyNpcCommentReply, applyNpcMoreComments,
   applyCharacterReaction, applyCharacterCommentReply,
   applyCharacterActivityComment, applyCharacterMentionReply,
   recordXiaohongshuPostEvent, recordXiaohongshuCommentEvent,
   recordXiaohongshuReplyEvent, recordXiaohongshuFollowUserEvent,
   deleteXiaohongshuProjectionEventsForNote, deleteXiaohongshuProjectionEventForComment,
   XiaohongshuGenerationError, resolveNoteImageDataUrl, xhsHasNoteImage,
   resolveGlobalApiConfig, getXiaohongshuUserProfileName, showToast */

(function () {
    "use strict";

    // ============================================================
    // 常量
    // ============================================================
    var TABS = [
        { id: "home", label: "首页" },
        { id: "video", label: "附近" },
        { id: "publish", label: "发布" },
        { id: "messages", label: "消息" },
        { id: "profile", label: "我的" }
    ];
    var PROFILE_TABS = [
        { id: "notes", label: "笔记" },
        { id: "comments", label: "评论" },
        { id: "saved", label: "收藏" },
        { id: "liked", label: "赞过" }
    ];
    var HOME_FEED_TABS = [
        { id: "follow", label: "关注" },
        { id: "discover", label: "发现" },
        { id: "video", label: "视频" }
    ];
    var XHS_DM_EMOJIS = ["😊", "😂", "🥺", "😭", "😳", "👍", "❤️", "✨", "🌸", "🍵", "🥰", "🤔", "😎", "🙌", "💌", "🫶"];
    var XHS_MAX_IMAGE_HEIGHT_RATIO = 4 / 3;
    var XHS_MAX_PUBLISH_IMAGES = 9;
    var XHS_TEXT_IMAGE_HEIGHT_RATIO = 4 / 3;
    var XHS_VIDEO_IMAGE_HEIGHT_RATIO = XHS_TEXT_IMAGE_HEIGHT_RATIO;
    var XHS_COVER_LOCAL_KEY = "xhs_cover_local";
    var XHS_COVER_STORAGE_KEY = "ai_phone_xiaohongshu_cover_v1";
    var XHS_IMAGE_LIBRARY_KEY = "ai_phone_xiaohongshu_image_library_v1";
    var XHS_IMAGE_LIBRARY_MAX = 12;
    var XHS_TITLE_COVER_PALETTES = ["tomato", "butter", "mint", "sky", "lilac", "peach", "ink", "cream"];

    // ============================================================
    // 小工具
    // ============================================================
    function el(id) { return document.getElementById(id); }
    function esc(text) {
        return String(text == null ? "" : text)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }
    function formatCount(value) {
        var v = Number(value) || 0;
        if (v >= 10000) return (v / 10000).toFixed(v >= 100000 ? 0 : 1) + "万";
        if (v >= 1000) return (v / 1000).toFixed(v >= 10000 ? 0 : 1) + "k";
        return String(Math.max(0, Math.round(v)));
    }
    function formatBadgeCount(value) {
        if (value > 99) return "99+";
        return String(Math.max(0, Math.round(value)));
    }
    function parseCompactCountLabel(value) {
        var normalized = String(value || "").trim().replace(/[,，\s]/g, "");
        var match = /^(\d+(?:\.\d+)?)([kKwW万千])?$/.exec(normalized);
        if (!match) return 1;
        var amount = Number(match[1]);
        if (!Number.isFinite(amount)) return 1;
        var unit = match[2];
        if (unit === "w" || unit === "W" || unit === "万") return Math.max(1, Math.round(amount * 10000));
        if (unit === "k" || unit === "K" || unit === "千") return Math.max(1, Math.round(amount * 1000));
        return Math.max(1, Math.round(amount));
    }
    function parseNotificationCountFromText(text) {
        var match = String(text || "").match(/等\s*([0-9][\d.,，]*(?:\.\d+)?\s*(?:[kKwW万千])?)\s*人/);
        return match ? parseCompactCountLabel(match[1]) : 1;
    }
    function formatTime(value) {
        var date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        var diffMinutes = Math.max(1, Math.round((Date.now() - date.getTime()) / 60000));
        if (diffMinutes < 60) return diffMinutes + "分钟前";
        if (diffMinutes < 1440) return Math.round(diffMinutes / 60) + "小时前";
        return Math.round(diffMinutes / 1440) + "天前";
    }
    function splitColumns(items) {
        var left = [], right = [];
        items.forEach(function (item, index) {
            if (index % 2 === 0) left.push(item); else right.push(item);
        });
        return [left, right];
    }
    function addId(list, id) { return list.indexOf(id) >= 0 ? list : [id].concat(list); }
    function removeId(list, id) { return list.filter(function (item) { return item !== id; }); }
    function accountKey(account) { return account.type + ":" + account.id; }
    function noteAuthorKey(note) {
        if (note.source === "user") return "";
        var id = note.authorId || (note.source === "npc" ? makeXiaohongshuNpcId(note.authorName) : note.source);
        return accountKey({ type: note.source, id: id });
    }
    function dedupeAccounts(accounts) {
        var seen = Object.create(null);
        return accounts.filter(function (account) {
            var key = accountKey(account);
            if (seen[key]) return false;
            seen[key] = true;
            return true;
        });
    }
    function makeNpcAccount(name, note, sourceType) {
        var account = {
            type: "npc",
            id: makeXiaohongshuNpcId(name),
            name: name,
            followedAt: new Date().toISOString()
        };
        if (note) {
            account.sourceNoteId = note.id;
            account.sourceNoteTitle = note.title || "";
        }
        if (sourceType) account.sourceType = sourceType;
        return account;
    }
    function hashNum(value) {
        var hash = 0;
        var text = String(value || "");
        for (var index = 0; index < text.length; index += 1) {
            hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
        }
        return hash;
    }
    // mie 没有 /xiaohongshu/avatars/*.png 资源，默认头像回退为“首字母”样式。
    function pickDefaultAvatar() { return ""; }
    function getNoteCardVariant(note) {
        var textLength = getXhsPlainText(note.body).length + getXhsPlainText(note.title).length;
        if (textLength > 95) return "tall";
        if (textLength > 54) return "regular";
        return "compact";
    }
    function aspectStyle(ratio) { return ' style="aspect-ratio:1 / ' + ratio + '"'; }
    var XHS_COVER_SHAPES = ["portrait", "landscape", "tall", "wide", "square"];
    function getNoteCoverShape(note) {
        var shape = note && note.coverShape;
        if (XHS_COVER_SHAPES.indexOf(shape) >= 0) return shape;
        var seed = xhsStringHash(String((note && (note.id || "")) + "|" + (note && (note.title || note.coverTitle || "")) + "|" + (note && note.type || "")));
        return XHS_COVER_SHAPES[seed % XHS_COVER_SHAPES.length];
    }
    // 返回 高/宽 比例：横图 3:2 / 4:3、方图 1:1、竖图 4:5 / 3:4
    function getNoteCoverRatio(note) {
        switch (getNoteCoverShape(note)) {
            case "landscape": return 2 / 3;
            case "wide": return 3 / 4;
            case "square": return 1;
            case "portrait": return 5 / 4;
            case "tall": return 4 / 3;
        }
        return 1.1;
    }
    function defaultImageFrameStyle() { return aspectStyle("1.3333"); }
    function textImageFrameStyle(note, detail) { return aspectStyle(detail ? XHS_TEXT_IMAGE_HEIGHT_RATIO : getNoteCoverRatio(note)); }
    function videoImageFrameStyle(note, detail) { return aspectStyle(detail ? XHS_VIDEO_IMAGE_HEIGHT_RATIO : getNoteCoverRatio(note)); }
    function iconImageFrameStyle(note) {
        // 卡片封面按封面形状（横图 / 方图 / 竖图）混排，一屏只显示少量贴子（对齐真实小红书）
        return aspectStyle(getNoteCoverRatio(note));
    }
    function getImageFrameStyleAttr(width, height, fallbackRatio) {
        if (!width || !height || width <= 0 || height <= 0) return fallbackRatio ? aspectStyle(Number(fallbackRatio).toFixed(4)) : defaultImageFrameStyle();
        var heightRatio = Math.min(height / width, XHS_MAX_IMAGE_HEIGHT_RATIO);
        return aspectStyle(heightRatio.toFixed(4));
    }
    function getGenderClassName(value) {
        var normalized = String(value || "").trim().toLowerCase();
        if (!normalized) return "xhs-profile-gender xhs-profile-gender--female";
        if (normalized.indexOf("女") >= 0 || normalized.indexOf("♀") >= 0 || normalized.indexOf("female") >= 0) {
            return "xhs-profile-gender xhs-profile-gender--female";
        }
        if (normalized.indexOf("男") >= 0 || normalized.indexOf("♂") >= 0 || normalized.indexOf("male") >= 0) {
            return "xhs-profile-gender xhs-profile-gender--male";
        }
        return "xhs-profile-gender";
    }
    function noteHasUserComment(note) {
        return note.comments.some(function (comment) { return comment.authorType === "user"; });
    }

    // ============================================================
    // 双语文本（源 lib/bilingual-text.ts + CheckPhoneBilingualText）
    // ============================================================
    function containsChinese(text) { return /[\u3400-\u9fff]/.test(text); }
    function normalizeBilingualTextInput(text) { return String(text || "").replace(/\\r\\n|\\n|\\r/g, "\n"); }
    function splitSegmentedBilingualLine(line) {
        var parts = line.split("|").map(function (part) { return part.trim(); });
        if (parts.length < 2 || parts.some(function (part) { return !part; })) return null;
        if (parts.length === 3) {
            var originalLabel = parts[0], mixedLabelAndOriginal = parts[1], translatedValue = parts[2];
            var colonIndex = mixedLabelAndOriginal.search(/[:：]/);
            if (colonIndex > 0 && containsChinese(translatedValue) && !containsChinese(originalLabel)) {
                var translatedLabel = mixedLabelAndOriginal.slice(0, colonIndex + 1).trim();
                var originalValue = mixedLabelAndOriginal.slice(colonIndex + 1).trim();
                if (translatedLabel && originalValue && containsChinese(translatedLabel)) {
                    return {
                        original: originalLabel + ": " + originalValue,
                        translated: translatedLabel + " " + translatedValue
                    };
                }
            }
        }
        if (parts.length % 2 !== 0) return null;
        var originalParts = [], translatedParts = [], hasNonChineseOriginal = false;
        for (var index = 0; index < parts.length; index += 2) {
            var original = parts[index], translated = parts[index + 1];
            if (!translated || !containsChinese(translated)) return null;
            if (!containsChinese(original)) hasNonChineseOriginal = true;
            originalParts.push(original);
            translatedParts.push(translated);
        }
        if (!hasNonChineseOriginal) return null;
        return { original: originalParts.join(" | "), translated: translatedParts.join(" | ") };
    }
    function splitBilingualText(text) {
        var trimmed = normalizeBilingualTextInput(text).trim();
        if (!trimmed || trimmed.indexOf("```") >= 0 || /<script\b|<style\b/i.test(trimmed)) return null;
        var firstPipe = trimmed.indexOf("|");
        if (firstPipe <= 0) return null;
        if (firstPipe === trimmed.lastIndexOf("|")) {
            var original = trimmed.slice(0, firstPipe).trim();
            var translated = trimmed.slice(firstPipe + 1).trim();
            if (!original || !translated) return null;
            if (!containsChinese(translated)) return null;
            return { original: original, translated: translated };
        }
        if (trimmed.indexOf("\n") >= 0) {
            var originalLines = [], translatedLines = [], bilingualLineCount = 0;
            trimmed.split("\n").forEach(function (rawLine) {
                var line = rawLine.trim();
                if (!line) { originalLines.push(""); translatedLines.push(""); return; }
                var linePipe = line.indexOf("|");
                if (linePipe > 0 && linePipe === line.lastIndexOf("|")) {
                    var lineOriginal = line.slice(0, linePipe).trim();
                    var lineTranslated = line.slice(linePipe + 1).trim();
                    if (!lineOriginal || !lineTranslated || !containsChinese(lineTranslated)) { originalLines = null; }
                    if (!originalLines) return;
                    originalLines.push(lineOriginal);
                    translatedLines.push(lineTranslated);
                    bilingualLineCount += 1;
                    return;
                }
                if (line.indexOf("|") >= 0) {
                    var segmented = splitSegmentedBilingualLine(line);
                    if (!segmented) { originalLines = null; return; }
                    originalLines.push(segmented.original);
                    translatedLines.push(segmented.translated);
                    bilingualLineCount += 1;
                    return;
                }
                originalLines.push(line);
                translatedLines.push(line);
            });
            if (!originalLines || bilingualLineCount === 0) return null;
            var blockOriginal = originalLines.join("\n").trim();
            var blockTranslated = translatedLines.join("\n").trim();
            if (!blockOriginal || !blockTranslated || !containsChinese(blockTranslated)) return null;
            return { original: blockOriginal, translated: blockTranslated };
        }
        return splitSegmentedBilingualLine(trimmed);
    }
    function getXhsPlainText(text) {
        var normalized = normalizeBilingualTextInput(text);
        var split = splitBilingualText(normalized);
        return split ? split.original : normalized;
    }
    function bilingualHtml(text, tone, variant) {
        var normalized = normalizeBilingualTextInput(text);
        var split = splitBilingualText(normalized);
        if (!split) return esc(normalized);
        var expanded = S.bilingualExpanded;
        var classes = "cp-bilingual cp-bilingual--" + (tone || "default") + " cp-bilingual--" + (variant || "block");
        var html = '<span class="' + classes + '">'
            + '<span class="cp-bilingual-original">' + esc(split.original) + '</span>'
            + '<span class="cp-bilingual-toggle" data-action="bilingual-toggle" role="button">' + (expanded ? "收起中文" : "中文") + '</span>';
        if (expanded) {
            html += variant === "inline"
                ? '<span class="cp-bilingual-inline-separator" aria-hidden="true"> </span>'
                : '<span class="cp-bilingual-divider" aria-hidden="true"></span>';
            html += '<span class="cp-bilingual-translation">' + esc(split.translated) + '</span>';
        }
        return html + '</span>';
    }

    // ============================================================
    // 内联 SVG 图标（Bootstrap/Lucide 风格）
    // ============================================================
    var ICON_PATHS = {
        heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
        bookmark: '<path d="M12 2.8l2.74 5.55 6.13.89-4.43 4.32 1.05 6.1L12 16.78l-5.49 2.88 1.05-6.1-4.43-4.32 6.13-.89z"/>',
        comment: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
        send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>',
        smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>',
        at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94"/>',
        sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
        share: '<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/>',
        search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
        more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
        chevronDown: '<path d="M6 9l6 6 6-6"/>',
        chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
        chevronRight: '<path d="M9 18l6-6-6-6"/>',
        trash: '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
        imagePlus: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/><path d="M18.5 2.5v4M16.5 4.5h4"/>',
        plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
        pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
        globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 3.6 9 13.5 13.5 0 0 1-3.6 9 13.5 13.5 0 0 1-3.6-9A13.5 13.5 0 0 1 12 3z"/>',
        moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
        users: '<path d="M16 20v-1.6a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20"/><circle cx="9" cy="7" r="3.2"/><path d="M22 20v-1.6a4 4 0 0 0-3-3.8"/><path d="M16.5 4.1a3.2 3.2 0 0 1 0 5.8"/>',
        menu: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>',
        scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8"/><path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8"/><path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16"/><path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M4 12h16"/>',
        shareArrow: '<path d="M14 4.6L21.4 12 14 19.4v-4.2c-5.1 0-8.6 1.8-10.6 4.8.4-6.4 3.9-10.6 10.6-10.6V4.6z"/>',
        mic: '<rect x="9" y="3" width="6" height="10.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/>',
        photo: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="8.6" cy="9.6" r="1.5"/><path d="M4.5 17.2l4.8-4.6a1.4 1.4 0 0 1 1.9 0l4.3 4.2"/><path d="M13.8 15.2l1.7-1.6a1.4 1.4 0 0 1 1.9 0l2.1 2"/>',
        xhsHeart: '<path d="M12 20.4C10.9 19.5 3.2 14.1 3.2 9.1 3.2 6.4 5.3 4.3 7.9 4.3c1.6 0 3.1.8 4.1 2.2 1-1.4 2.5-2.2 4.1-2.2 2.6 0 4.7 2.1 4.7 4.8 0 5-7.7 10.4-8.8 11.3z"/>',
        xhsStar: '<path d="M11.3 4.5Q12 3.2 12.7 4.5L14.2 7.4Q14.8 8.7 16.3 8.9L19.5 9.5Q20.9 9.7 19.9 10.7L17.6 13.1Q16.6 14.1 16.8 15.5L17.3 18.8Q17.5 20.2 16.2 19.5L13.3 18.1Q12 17.4 10.7 18.1L7.8 19.5Q6.5 20.2 6.7 18.8L7.2 15.5Q7.4 14.1 6.4 13.1L4.1 10.7Q3.1 9.7 4.5 9.5L7.7 8.9Q9.2 8.7 9.8 7.4Z"/>',
        xhsComment: '<path d="M4.2 15.2A8.6 8.6 0 1 1 8.4 19.4L3.2 21.2Z"/><circle cx="9.1" cy="11.6" r="1.25" fill="currentColor" stroke="none"/><circle cx="15" cy="11.6" r="1.25" fill="currentColor" stroke="none"/>',
        qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14z"/><path d="M20 14v.01"/><path d="M14 20v.01"/><path d="M17.5 17.5h3v3h-3z"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 1.9"/>',
        codeTool: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8.5 10l-2 2 2 2"/><path d="M15.5 10l2 2-2 2"/><path d="M13.2 9l-2.4 6"/>',
        gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
        help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.7 2.7 0 1 1 4.3 2.1c-.8.6-1.7 1.2-1.7 2.4"/><circle cx="12" cy="17" r=".8" fill="currentColor" stroke="none"/>'
    };
    function icon(name, size, strokeWidth, filled) {
        return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="'
            + (filled ? "currentColor" : "none") + '" stroke="currentColor" stroke-width="'
            + (strokeWidth || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + (ICON_PATHS[name] || "") + '</svg>';
    }
    function dislikeIcon() {
        return '<svg class="xhs-comment-dislike-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + '<circle cx="12" cy="12" r="9.2"/><path d="M8.3 9.7h1.9"/><path d="M13.8 9.7h1.9"/><path d="M8.9 15.5c1.7-.85 4.5-.85 6.2 0"/></svg>';
    }
    function avatarHtml(className, src, name) {
        var isDefault = typeof src === "string" && src.indexOf("/xiaohongshu/avatars/") === 0;
        var inner = src
            ? '<img src="' + esc(src) + '" alt="" />'
            : '<span>' + esc((name || "?").slice(0, 1)) + '</span>';
        return '<div class="' + esc(className) + (isDefault ? " xhs-default-avatar" : "") + '">' + inner + '</div>';
    }

    // ============================================================
    // 模块状态
    // ============================================================
    var S = {
        state: null,
        characters: [],
        selectedTab: "home",
        homeFeedTab: "discover",
        profileTab: "notes",
        selectedNoteId: null,
        busy: "idle",
        busyLabel: "",
        followGenProgress: null,
        imageMap: {},
        imageLibrary: [],
        imageViewerIndex: null,
        bilingualExpanded: false,
        messagePanel: null,
        selectedDmThreadId: null,
        dmDraft: "",
        dmEmojiOpen: false,
        commentDraft: "",
        replyTarget: null,
        commentComposerFocused: false,
        commentComposerDismissed: false,
        commentEmojiOpen: false,
        commentEmojiCategory: "all",
        commentRecentEmojis: null,
        commentMentionOpen: false,
        videoCommentsOpen: false,
        videoSwipeStart: null,
        videoLastWheelAt: 0,
        videoSettleTimer: null,
        videoDragOffset: 0,
        videoDragSettling: false,
        videoDragDirection: null,
        videoCaptionExpanded: false,
        videoCaptionCanExpand: false,
        collapsedVideoCaption: "",
        captionMeasured: false,
        profileTopbarVisible: false,
        composeOpen: false,
        settingsOpen: false,
        profileOpen: false,
        profileMenuOpen: false,
        deleteTarget: null,
        pendingFeedAction: null,
        pendingGenerate: null,
        noteMenuNoteId: null,
        suppressNoteOpenUntil: 0,
        draft: { type: "post", title: "", body: "", tags: [], image: {}, images: [], videoDataUrl: "", videoName: "", videoDescription: "", location: "", mentionIds: [], activeDraftId: null },
        publishDraftsOpen: false,
        profilePanel: null,
        characterProfileId: null,
        characterProfileScrollTop: 0,
        characterProfileBackPanel: null,
        tagInput: "",
        settingsDraft: null,
        expandedPrompts: {},
        expandedSettingGroups: {},
        profileDraft: null,
        mainScrollTop: 0,
        shareNoteId: null,
        sharePickerOpen: false,
        shareSelectedIds: [],
        shareSending: false
    };

    // ============================================================
    // 派生数据
    // ============================================================
    function getState() { return S.state; }
    function findNote(noteId) {
        return S.state.notes.find(function (note) { return note.id === noteId; }) || null;
    }
    function selectedNote() { return S.selectedNoteId ? findNote(S.selectedNoteId) : null; }
    function hiddenFeedNoteIds() { return new Set(S.state.feedHiddenNoteIds); }
    function followedAccountKeys() {
        return new Set(S.state.socialGraph.following.map(accountKey));
    }
    function byCreatedDesc(a, b) { return b.createdAt.localeCompare(a.createdAt); }
    // 关注页只显示「已关注 / 互相关注」的微信角色发的帖子（和抖音一样，关注了才会在关注页看到）
    function followedCharacterIds() {
        var ids = new Set();
        S.state.socialGraph.following.forEach(function (account) {
            if (account && account.type === "character" && account.id) ids.add(account.id);
        });
        return ids;
    }
    function characterFollowerIds() {
        var ids = new Set();
        S.state.socialGraph.followers.forEach(function (account) {
            if (account && account.type === "character" && account.id) ids.add(account.id);
        });
        return ids;
    }
    function refreshXhsCharacters() {
        if (typeof getXiaohongshuCharacterList !== "function") return S.characters || [];
        var latest = getXiaohongshuCharacterList();
        if (Array.isArray(latest)) S.characters = latest;
        return S.characters || [];
    }
    function findCharacterById(characterId) {
        if (!characterId) return null;
        refreshXhsCharacters();
        return (S.characters || []).find(function (character) { return character && character.id === characterId; }) || null;
    }
    function formatXiaohongshuFameSummary(fame) {
        var f = normalizeXiaohongshuFame(fame);
        var parts = [];
        if (f.likesMin !== "" || f.likesMax !== "") {
            var likesMin = f.likesMin !== "" ? f.likesMin : f.likesMax;
            var likesMax = f.likesMax !== "" ? f.likesMax : f.likesMin;
            parts.push("赞 " + Math.min(Number(likesMin), Number(likesMax)) + "~" + Math.max(Number(likesMin), Number(likesMax)));
        }
        parts.push("评 " + Math.min(Number(f.commentMin), Number(f.commentMax)) + "~" + Math.max(Number(f.commentMin), Number(f.commentMax)));
        if (parts.length === 1 && !f.persona) parts = [];
        return parts.length ? parts.join(" · ") : "未设置";
    }
    function updateXiaohongshuFameSummaryFromDraft() {
        if (!S.settingsDraft) return;
        var summaryEl = document.querySelector('#xhs-settings-page .xhs-settings-group[data-group="account"] .xhs-settings-group-summary');
        if (summaryEl) summaryEl.textContent = formatXiaohongshuFameSummary(S.settingsDraft.fame);
    }
    function discoverNotes() {
        var hidden = hiddenFeedNoteIds();
        return S.state.notes.filter(function (note) {
            return (note.type === "post" || note.type === "video") && note.feedScope !== "nearby" && note.feedScope !== "follow" && !hidden.has(note.id);
        }).sort(byCreatedDesc);
    }
    function nearbyNotes() {
        var hidden = hiddenFeedNoteIds();
        return S.state.notes.filter(function (note) {
            return note.type === "post" && note.feedScope === "nearby" && !hidden.has(note.id);
        }).sort(byCreatedDesc);
    }
    function followedNotes() {
        var hidden = hiddenFeedNoteIds();
        var followedIds = followedCharacterIds();
        return S.state.notes.filter(function (note) {
            if (note.source !== "character" || hidden.has(note.id)) return false;
            if (note.feedScope === "nearby") return false;
            // 关注页只有我们微信 APP 里创建的角色的帖子，且必须是已关注 / 互相关注的角色
            return followedIds.has(note.authorId);
        }).sort(byCreatedDesc);
    }
    function videoNotes() {
        var hidden = hiddenFeedNoteIds();
        return S.state.notes.filter(function (note) {
            return note.type === "video" && note.feedScope !== "follow" && !hidden.has(note.id);
        }).sort(byCreatedDesc);
    }
    function activeHomeNotes() {
        if (S.homeFeedTab === "follow") return followedNotes();
        if (S.homeFeedTab === "video") return videoNotes();
        return discoverNotes();
    }
    // 信息流容量上限：和抖音一样，每个信息流最多保留 20 条；已满 20 条时再次刷新会先确认，确认后旧内容清空，
    // 只有我点赞 / 收藏过的帖子继续保留在状态里（在「我的 → 赞过 / 收藏」里仍能看到），其余从首页消失。
    var XHS_FEED_MAX_ITEMS = 20;
    function parseFeedScope(tabId) {
        if (tabId === "discover" || tabId === "video" || tabId === "follow") return tabId;
        if (S.selectedTab === "video") return "nearby";
        if (S.selectedTab === "home") {
            if (S.homeFeedTab === "follow" || S.homeFeedTab === "video") return S.homeFeedTab;
        }
        return "discover";
    }
    function feedNotesByScope(scope) {
        if (scope === "follow") return followedNotes();
        if (scope === "video") return videoNotes();
        if (scope === "nearby") return nearbyNotes();
        return discoverNotes();
    }
    function feedScopeLabel(scope) {
        if (scope === "follow") return "关注";
        if (scope === "video") return "视频";
        if (scope === "nearby") return "附近";
        return "发现";
    }
    function isFeedScopeFull(scope) {
        return feedNotesByScope(scope).length >= XHS_FEED_MAX_ITEMS;
    }
    function isNoteLikedOrSavedByUser(note) {
        if (!note) return false;
        var interactions = S.state.userInteractions || {};
        return Boolean(note.liked || note.saved
            || (interactions.likedNoteIds || []).indexOf(note.id) >= 0
            || (interactions.savedNoteIds || []).indexOf(note.id) >= 0);
    }
    function clearFeedScopeForRefresh(scope) {
        var oldNotes = feedNotesByScope(scope);
        if (oldNotes.length === 0) return 0;
        var oldIds = oldNotes.map(function (note) { return note.id; });
        var oldIdSet = new Set(oldIds);
        var keptCount = 0;
        var remainingNotes = S.state.notes.filter(function (note) {
            if (!oldIdSet.has(note.id)) return true;
            // 我自己发布的笔记永远保留在「我的 → 笔记」里，不随信息流清空而删除
            if (note.source === "user") return true;
            if (isNoteLikedOrSavedByUser(note)) {
                keptCount += 1;
                return true;
            }
            return false;
        });
        persist(Object.assign({}, S.state, {
            notes: remainingNotes,
            feedHiddenNoteIds: Array.from(new Set(S.state.feedHiddenNoteIds.concat(oldIds)))
        }));
        if (S.selectedNoteId && oldIdSet.has(S.selectedNoteId)) {
            S.selectedNoteId = null;
            S.videoCommentsOpen = false;
        }
        return keptCount;
    }
    function activeVideoNoteIndex() {
        var notes = videoNotes();
        return notes.findIndex(function (note) { return note.id === S.selectedNoteId; });
    }
    function myNotes() {
        return S.state.notes.filter(function (note) { return note.source === "user"; }).sort(byCreatedDesc);
    }
    function profileNotes() {
        if (S.profileTab === "notes") return myNotes();
        var ids = [];
        if (S.profileTab === "comments") {
            ids = S.state.userInteractions.commentedNoteIds.concat(
                S.state.notes.filter(function (note) { return note.comments.some(function (c) { return c.authorType === "user"; }); }).map(function (note) { return note.id; })
            );
        } else if (S.profileTab === "saved") {
            ids = S.state.userInteractions.savedNoteIds.concat(
                S.state.notes.filter(function (note) { return note.saved; }).map(function (note) { return note.id; })
            );
        } else if (S.profileTab === "liked") {
            ids = S.state.userInteractions.likedNoteIds.concat(
                S.state.notes.filter(function (note) { return note.liked; }).map(function (note) { return note.id; })
            );
        }
        var idSet = new Set(ids);
        return S.state.notes.filter(function (note) { return idSet.has(note.id); })
            .sort(function (a, b) { return b.updatedAt.localeCompare(a.updatedAt); });
    }
    function myCommentEntries() {
        var list = [];
        S.state.notes.forEach(function (note) {
            (note.comments || []).forEach(function (comment) {
                if (comment.authorType === "user") list.push({ note: note, comment: comment });
            });
        });
        list.sort(function (a, b) { return String(b.comment.createdAt || "").localeCompare(String(a.comment.createdAt || "")); });
        return list;
    }
    function profileHistoryNotes() {
        var ids = Array.isArray(S.state.recentViewedNoteIds) ? S.state.recentViewedNoteIds : [];
        var map = new Map(S.state.notes.map(function (note) { return [note.id, note]; }));
        return ids.map(function (id) { return map.get(id); }).filter(Boolean);
    }
    function dmNotifications() {
        return S.state.notifications.filter(function (item) { return item.type === "dm"; });
    }
    function dmThreads() {
        var groups = new Map();
        dmNotifications().forEach(function (notice) {
            var threadName = (notice.threadName || "").trim() || (notice.actorName || "").trim() || "小红书用户";
            var threadId = (notice.threadId || "").trim() || ("dm:" + threadName);
            var list = groups.get(threadId) || [];
            list.push(notice);
            groups.set(threadId, list);
        });
        return Array.from(groups.entries()).flatMap(function (entry) {
            var sorted = entry[1].slice().sort(function (a, b) { return Date.parse(a.createdAt) - Date.parse(b.createdAt); });
            var latest = sorted[sorted.length - 1];
            if (!latest) return [];
            var actorName = latest.threadName
                || (sorted.find(function (item) { return item.direction !== "outgoing"; }) || {}).actorName
                || latest.actorName || "小红书用户";
            return [{
                id: entry[0],
                actorName: actorName,
                notifications: sorted,
                latest: latest,
                unreadCount: sorted.reduce(function (total, item) { return total + notificationUnreadWeight(item); }, 0)
            }];
        }).sort(function (a, b) { return Date.parse(b.latest.createdAt) - Date.parse(a.latest.createdAt); });
    }
    function selectedDmThread() {
        if (!S.selectedDmThreadId) return null;
        return dmThreads().find(function (thread) { return thread.id === S.selectedDmThreadId; }) || null;
    }
    function selectedMessageNotifications() {
        if (!S.messagePanel) return [];
        return S.state.notifications.filter(function (item) {
            return S.messagePanel === "engagement" ? item.type === "like" || item.type === "save" : item.type === S.messagePanel;
        });
    }
    function selectedMessagePanelLabel() {
        if (S.messagePanel === "engagement") return "点赞和收藏";
        if (S.messagePanel === "follow") return "新增关注";
        if (S.messagePanel === "comment") return "评论";
        return "";
    }
    function selectedMessagePanelTitle() {
        return S.messagePanel === "engagement" ? "收到的赞和收藏" : selectedMessagePanelLabel();
    }
    function isMessageSubpage() {
        return S.selectedTab === "messages" && (Boolean(S.messagePanel) || Boolean(S.selectedDmThreadId));
    }
    function notificationEngagementCount(notice) {
        if (notice.type === "follow") {
            if (notice.count != null) return Math.max(1, Math.round(notice.count));
            if (Array.isArray(notice.followerNames) && notice.followerNames.length) return notice.followerNames.length;
            return Math.max(1, Math.round(parseNotificationCountFromText(notice.text)));
        }
        if (notice.type !== "like" && notice.type !== "save") return 1;
        return Math.max(1, Math.round(notice.count != null ? notice.count : parseNotificationCountFromText(notice.text)));
    }
    function notificationUnreadWeight(notice) {
        if (!notice.unread) return 0;
        return notificationEngagementCount(notice);
    }
    function unreadCount() {
        return S.state.notifications.reduce(function (total, item) { return total + notificationUnreadWeight(item); }, 0);
    }
    function engagementUnreadCount() {
        return S.state.notifications.reduce(function (total, item) {
            if (item.type !== "like" && item.type !== "save") return total;
            return total + notificationUnreadWeight(item);
        }, 0);
    }
    function followUnreadCount() {
        return S.state.notifications.reduce(function (total, item) {
            if (!item.unread || item.type !== "follow") return total;
            return total + notificationUnreadWeight(item);
        }, 0);
    }
    function commentUnreadCount() {
        return S.state.notifications.filter(function (item) { return item.unread && item.type === "comment"; }).length;
    }
    function makeCharacterAccount(character) {
        return {
            type: "character",
            id: character.id,
            name: resolveCharacterXiaohongshuDisplayName(character),
            avatar: character.avatar || undefined,
            followedAt: new Date().toISOString()
        };
    }
    function makeAccountFromNote(note) {
        if (note.source === "user") return null;
        return {
            type: note.source,
            id: note.authorId || (note.source === "npc" ? makeXiaohongshuNpcId(note.authorName) : note.source),
            name: note.authorName,
            followedAt: new Date().toISOString()
        };
    }
    function isFollowingAccount(account) {
        if (!account) return false;
        var key = accountKey(account);
        return S.state.socialGraph.following.some(function (item) { return accountKey(item) === key; });
    }
    function characterAvatarMap() {
        var map = new Map();
        S.characters.forEach(function (character) {
            if (character.avatar) map.set(character.id, character.avatar);
        });
        return map;
    }
    function resolveAuthorAvatar(source, authorId, authorName, seed) {
        if (source === "user") return "";
        if (source === "character") return characterAvatarMap().get(authorId) || pickDefaultAvatar("character:" + (authorId || authorName));
        return pickDefaultAvatar("npc:" + (authorName || authorId || seed));
    }
    function getNoteAvatar(note) {
        return resolveAuthorAvatar(note.source, note.authorId, note.authorName, note.id);
    }
    function getCommentAvatar(comment) {
        return resolveAuthorAvatar(comment.authorType, comment.authorId, comment.authorName, comment.id);
    }
    function getNotificationAvatar(actorName, seed) {
        var character = S.characters.find(function (item) {
            return item.name === actorName || resolveCharacterXiaohongshuDisplayName(item) === actorName;
        });
        if (character && character.avatar) return character.avatar;
        if (actorName === S.state.profile.nickname) return "";
        return pickDefaultAvatar("notice:" + (actorName || seed));
    }
    function userAvatar() { return (S.state.profile && S.state.profile.avatar) || ""; }
    function followedMentionCharacters() {
        var characterById = new Map(S.characters.map(function (character) { return [character.id, character]; }));
        return S.state.socialGraph.following
            .filter(function (account) { return account.type === "character"; })
            .map(function (account) {
                var character = characterById.get(account.id);
                if (!character) return null;
                return {
                    account: account,
                    character: character,
                    displayName: account.name || resolveCharacterXiaohongshuDisplayName(character),
                    avatar: account.avatar || character.avatar || ""
                };
            })
            .filter(Boolean);
    }
    function findMentionCharacterInText(text) {
        var list = followedMentionCharacters().slice()
            .sort(function (left, right) { return right.displayName.length - left.displayName.length; });
        var found = list.find(function (item) { return text.indexOf("@" + item.displayName) >= 0; });
        return found ? found.character : undefined;
    }
    function noteImageKey(note) { return note.imageAssetId || note.id; }
    function profileCoverImage() {
        var key = S.state.profile.coverImageAssetId;
        return key ? (S.imageMap[key] || "") : "";
    }
    function profileStats() {
        return {
            followingCount: S.state.socialGraph.following.length,
            followerCount: S.state.socialGraph.followers.length,
            likedAndSavedCount: S.state.notes
                .filter(function (note) { return note.source === "user"; })
                .reduce(function (total, note) { return total + note.likeCount + note.saveCount; }, 0)
        };
    }
    function commentComposerExpanded() {
        if (S.commentComposerDismissed) return false;
        return S.commentComposerFocused || Boolean(S.commentDraft.trim()) || Boolean(S.replyTarget)
            || S.commentEmojiOpen || S.commentMentionOpen;
    }
    function dismissCommentComposer() {
        S.commentComposerFocused = false;
        S.commentEmojiOpen = false;
        S.commentMentionOpen = false;
        S.commentComposerDismissed = true;
        var active = document.activeElement;
        if (active && active.getAttribute && active.getAttribute("data-field") === "comment-draft" && typeof active.blur === "function") {
            try { active.blur(); } catch (error) { /* ignore */ }
        }
        renderScreens();
    }
    function blurCommentDraftInputs() {
        var active = document.activeElement;
        if (active && typeof active.blur === "function" && (!active.getAttribute || active.getAttribute("data-field") === "comment-draft" || (active.closest && active.closest(".xhs-comment-sheet")))) {
            try { active.blur(); } catch (error) { /* ignore */ }
        }
        var inputs = document.querySelectorAll("#xiaohongshu-screen [data-field=\"comment-draft\"]");
        for (var index = 0; index < inputs.length; index += 1) {
            try { inputs[index].blur(); } catch (error) { /* ignore */ }
        }
    }
    function getNotificationNote(notice) {
        if (!notice.noteId) return null;
        return findNote(notice.noteId);
    }

    // ============================================================
    // 评论区二级平铺排序（源 orderCommentsForDisplay）
    // ============================================================
    function orderCommentsForDisplay(comments) {
        var byId = new Map(comments.map(function (comment) { return [comment.id, comment]; }));
        var indexById = new Map(comments.map(function (comment, index) { return [comment.id, index]; }));
        var childrenByParent = new Map();
        var childIds = new Set();
        function wouldCreateCycle(commentId, parentId) {
            var seen = new Set([commentId]);
            var currentId = parentId;
            while (currentId) {
                if (seen.has(currentId)) return true;
                seen.add(currentId);
                var parent = byId.get(currentId);
                currentId = parent ? (parent.replyToCommentId || "") : "";
            }
            return false;
        }
        comments.forEach(function (comment) {
            var parentId = comment.replyToCommentId;
            if (!parentId || !byId.has(parentId) || wouldCreateCycle(comment.id, parentId)) return;
            childIds.add(comment.id);
            var children = childrenByParent.get(parentId) || [];
            children.push(comment);
            childrenByParent.set(parentId, children);
        });
        var ordered = [];
        var visited = new Set();
        function collectDescendants(id, acc) {
            (childrenByParent.get(id) || []).forEach(function (child) {
                if (visited.has(child.id)) return;
                visited.add(child.id);
                acc.push(child);
                collectDescendants(child.id, acc);
            });
        }
        comments.forEach(function (comment) {
            if (childIds.has(comment.id) || visited.has(comment.id)) return;
            visited.add(comment.id);
            ordered.push(comment);
            var descendants = [];
            collectDescendants(comment.id, descendants);
            descendants.sort(function (a, b) { return (indexById.get(a.id) || 0) - (indexById.get(b.id) || 0); });
            ordered.push.apply(ordered, descendants);
        });
        comments.forEach(function (comment) {
            if (!visited.has(comment.id)) {
                visited.add(comment.id);
                ordered.push(comment);
            }
        });
        return ordered;
    }
    function collectCommentThreadIds(comments, rootId) {
        var ids = new Set([rootId]);
        var changed = true;
        while (changed) {
            changed = false;
            comments.forEach(function (comment) {
                if (comment.replyToCommentId && ids.has(comment.replyToCommentId) && !ids.has(comment.id)) {
                    ids.add(comment.id);
                    changed = true;
                }
            });
        }
        return ids;
    }
    function findAddedCharacterComment(before, after, character) {
        var beforeIds = new Set(before.comments.map(function (comment) { return comment.id; }));
        return after.comments.find(function (comment) {
            return !beforeIds.has(comment.id)
                && comment.authorType === "character"
                && comment.authorId === character.id;
        }) || null;
    }

    // ============================================================
    // 角色帖子存档（角色主页专用，关注页刷新清空后仍保留）
    // ============================================================
    var XHS_CHARACTER_POST_ARCHIVE_KEY = "ai_phone_xiaohongshu_character_posts_v1";
    var XHS_CHARACTER_POST_ARCHIVE_MAX = 80;
    function loadCharacterPostArchive() {
        try {
            var raw = window.localStorage.getItem(XHS_CHARACTER_POST_ARCHIVE_KEY);
            if (!raw) return {};
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
            var archive = {};
            Object.keys(parsed).forEach(function (characterId) {
                if (!characterId || !Array.isArray(parsed[characterId])) return;
                var list = [];
                parsed[characterId].forEach(function (item) {
                    try {
                        var note = normalizeXiaohongshuNote(item);
                        if (note && note.source === "character" && note.authorId === characterId) list.push(note);
                    } catch (error) { /* 跳过损坏的存档笔记 */ }
                });
                archive[characterId] = list.sort(byCreatedDesc).slice(0, XHS_CHARACTER_POST_ARCHIVE_MAX);
            });
            return archive;
        } catch (error) {
            return {};
        }
    }
    function saveCharacterPostArchive(archive) {
        try {
            window.localStorage.setItem(XHS_CHARACTER_POST_ARCHIVE_KEY, JSON.stringify(archive || {}));
        } catch (error) { /* 存储不可用时忽略 */ }
    }
    function upsertCharacterPostArchive(notes) {
        var list = (Array.isArray(notes) ? notes : []).filter(function (note) {
            return note && note.source === "character" && note.authorId && note.id;
        });
        if (!list.length) return;
        var archive = loadCharacterPostArchive();
        var changed = false;
        list.forEach(function (note) {
            var characterId = String(note.authorId);
            var posts = Array.isArray(archive[characterId]) ? archive[characterId] : [];
            var index = posts.findIndex(function (item) { return item.id === note.id; });
            if (index >= 0) {
                if (JSON.stringify(posts[index]) === JSON.stringify(note)) return;
                posts[index] = note;
                changed = true;
            } else {
                posts.unshift(note);
                changed = true;
            }
            posts.sort(byCreatedDesc);
            archive[characterId] = posts.slice(0, XHS_CHARACTER_POST_ARCHIVE_MAX);
        });
        if (changed) saveCharacterPostArchive(archive);
    }
    function syncCharacterPostArchiveFromState() {
        if (!S.state || !Array.isArray(S.state.notes)) return;
        upsertCharacterPostArchive(S.state.notes);
    }
    function getArchivedCharacterNotes(characterId) {
        if (!characterId) return [];
        var archive = loadCharacterPostArchive();
        var archived = Array.isArray(archive[characterId]) ? archive[characterId] : [];
        var merged = new Map();
        archived.forEach(function (note) {
            if (note && note.id) merged.set(note.id, note);
        });
        if (S.state && Array.isArray(S.state.notes)) {
            S.state.notes.forEach(function (note) {
                if (note && note.id && note.source === "character" && note.authorId === characterId) {
                    merged.set(note.id, note);
                }
            });
        }
        return Array.from(merged.values()).sort(byCreatedDesc);
    }
    function ensureNoteFromCharacterArchive(noteId) {
        if (!noteId || findNote(noteId)) return;
        var archive = loadCharacterPostArchive();
        var found = null;
        Object.keys(archive).some(function (characterId) {
            found = (archive[characterId] || []).find(function (note) { return note.id === noteId; }) || null;
            return Boolean(found);
        });
        if (!found) return;
        persist(Object.assign({}, S.state, {
            notes: [found].concat(S.state.notes),
            feedHiddenNoteIds: Array.from(new Set((S.state.feedHiddenNoteIds || []).concat([found.id])))
        }));
    }

    // ============================================================
    // 状态持久化
    // ============================================================
    function persist(next) {
        S.state = saveXiaohongshuState(next);
        syncCharacterPostArchiveFromState();
        return S.state;
    }
    function addFollowersToState(current, accounts, note) {
        var existing = new Set(current.socialGraph.followers.map(accountKey));
        var added = dedupeAccounts(accounts.filter(function (account) { return (account.name || "").trim(); }))
            .filter(function (account) { return !existing.has(accountKey(account)); })
            .map(function (account) {
                return Object.assign({}, account, { followedAt: account.followedAt || new Date().toISOString() });
            });
        if (added.length === 0) return { next: current, added: [] };
        var notifications;
        if (added.length >= 3) {
            notifications = [makeXiaohongshuNotification({
                type: "follow",
                noteId: note ? note.id : undefined,
                actorName: added[0].name,
                followerNames: added.map(function (account) { return account.name; }),
                count: added.length,
                text: added[0].name + " 等 " + added.length + " 人关注了你",
                sourceNoteTitle: note ? note.title : undefined,
                thumbnailText: note ? note.title : undefined,
                unread: true
            })];
        } else {
            notifications = added.map(function (account) {
                return makeXiaohongshuNotification({
                    type: "follow",
                    noteId: note ? note.id : undefined,
                    actorName: account.name,
                    text: account.name + " 关注了你",
                    sourceNoteTitle: note ? note.title : undefined,
                    thumbnailText: note ? note.title : undefined,
                    unread: true
                });
            });
        }
        return {
            added: added,
            next: Object.assign({}, current, {
                profile: Object.assign({}, current.profile, {
                    followerCount: current.socialGraph.followers.length + added.length
                }),
                socialGraph: Object.assign({}, current.socialGraph, {
                    followers: added.concat(current.socialGraph.followers)
                }),
                notifications: notifications.concat(current.notifications)
            })
        };
    }

    // ============================================================
    // 小红书涨粉：本地按最终互动数据 + 内容热度 / 转粉倾向计算，分批延迟到账
    // 发布后的路人互动只调用一次 AI；后续到账全部本地结算，不再请求 API
    // ============================================================
    var growthTimers = Object.create(null);
    var XHS_CONTROVERSY_RE = /争议|吵架|对线|吐槽|避雷|踩雷|翻车|两极|引战|测评|对比|不吹不黑|谁懂|救命|离谱|反转|揭秘|内幕|平替|值不值|该不该|吃瓜|爆料|大无语|血亏|踩坑|分手|相亲|彩礼|职场|房价|工资|减肥|医美|整容/g;
    var XHS_GROWTH_NAME_PREFIXES = ["小鹿", "阿梨", "桃桃", "橘子", "晚风", "糯米", "芋圆", "泡泡", "薄荷", "荔枝", "柠檬", "芝士", "云朵", "星星", "奶盖", "烤栗子", "山茶", "海盐", "麻薯", "椰子", "七七", "半糖", "一颗", "周末", "北岛", "南风", "甜筒", "花卷", "年糕", "汽水"];
    var XHS_GROWTH_NAME_SUFFIXES = ["不熬夜", "爱睡觉", "汽水", "日记", "同学", "小姐", "观察员", "收集册", "在努力", "要开心", "的猫", "小鱼", "宝宝", "慢慢", "很困", "看世界", "吃什么", "碎碎念", "过敏", "冲浪版", "呀", "酱", "小铺", "不打烊"];
    function countXhsControversySignals(note) {
        var text = [note && note.title, note && note.body, (note && note.tags || []).join(" ")].join(" ");
        var matches = String(text || "").match(XHS_CONTROVERSY_RE);
        if (!matches) return 0;
        var unique = Object.create(null);
        var count = 0;
        matches.forEach(function (word) {
            if (!unique[word]) { unique[word] = true; count += 1; }
        });
        return count;
    }
    function inferXhsContentHeat(note) {
        if (countXhsControversySignals(note) > 0) return "high";
        var plain = getXhsPlainText([note && note.title, note && note.body, (note && note.tags || []).join(" ")].join(" "));
        if (plain.length >= 18 || (note && Array.isArray(note.tags) && note.tags.length >= 1)) return "mid";
        return "low";
    }
    function computeXhsFollowerGain(note, reaction) {
        var likes = Math.max(0, Number(note && note.likeCount) || 0);
        var saves = Math.max(0, Number(note && note.saveCount) || 0);
        var comments = Math.max(0, Number(note && note.commentCount) || 0);
        var base = 0.02 * Math.pow(likes, 0.95) + 0.03 * Math.pow(saves, 0.95) + 0.02 * Math.pow(comments, 0.8);
        var heat = reaction && reaction.contentHeat ? reaction.contentHeat : inferXhsContentHeat(note);
        var tendency = reaction && reaction.followTendency ? reaction.followTendency : "mid";
        var heatMul = heat === "high" ? 1.5 : heat === "low" ? 0.62 : 1;
        var followMul = tendency === "high" ? 1.35 : tendency === "low" ? 0.68 : 1;
        var controversySignals = countXhsControversySignals(note);
        var controversyMul = 1 + Math.min(0.36, controversySignals * 0.12);
        var commentRatio = likes > 0 ? comments / likes : (comments > 0 ? 1 : 0);
        var discussionMul = comments >= 6 && commentRatio >= 0.04 ? 1.12 : 1;
        var jitter = 0.8 + Math.random() * 0.4;
        var raw = base * heatMul * followMul * controversyMul * discussionMul * jitter;
        if (raw < 0.75) return 0;
        return Math.max(1, Math.round(raw));
    }
    function collectXhsFollowerCandidates(note, reaction, appliedNote, targetCount) {
        var existing = new Set((S.state.socialGraph.followers || []).map(accountKey));
        var reserved = Object.create(null);
        function reserve(name) {
            var key = String(name || "").trim().toLowerCase();
            if (key) reserved[key] = true;
        }
        reserve(S.state.profile.nickname);
        reserve(S.state.profile.handle);
        reserve(S.state.profile.name);
        (S.characters || []).forEach(function (character) {
            if (!character) return;
            reserve(character.name);
            reserve(resolveCharacterXiaohongshuDisplayName(character));
        });
        if (typeof buildXiaohongshuUserNameSet === "function") {
            try {
                var builtInReserved = buildXiaohongshuUserNameSet();
                if (builtInReserved && typeof builtInReserved.forEach === "function") builtInReserved.forEach(function (name) { reserve(name); });
            } catch (e) { /* 忽略身份名单兼容问题 */ }
        }
        var seen = Object.create(null);
        var accounts = [];
        function push(name, sourceType) {
            var cleanName = String(name || "").replace(/^@+/, "").replace(/[\[\]【】]/g, "").trim().slice(0, 24);
            if (!cleanName || reserved[cleanName.toLowerCase()]) return;
            var account = makeNpcAccount(cleanName, note, sourceType || "browse");
            var key = accountKey(account);
            if (existing.has(key) || seen[key]) return;
            seen[key] = true;
            accounts.push(account);
        }
        ((appliedNote && appliedNote.comments) || []).forEach(function (comment) {
            if (comment && comment.authorType === "npc") push(comment.authorName, "comment");
        });
        ((reaction && reaction.followerNames) || []).forEach(function (name) { push(name, "browse"); });
        ((reaction && reaction.recentLikeNames) || []).forEach(function (name) { push(name, "like"); });
        ((reaction && reaction.recentSaveNames) || []).forEach(function (name) { push(name, "save"); });
        (S.state.notes || []).slice(0, 6).forEach(function (otherNote) {
            if (!otherNote || otherNote.source !== "user" || otherNote.id === note.id) return;
            (otherNote.comments || []).forEach(function (comment) {
                if (comment && comment.authorType === "npc") push(comment.authorName, "comment");
            });
        });
        var attempts = 0;
        while (accounts.length < targetCount && attempts < 200) {
            attempts += 1;
            var prefix = XHS_GROWTH_NAME_PREFIXES[Math.floor(Math.random() * XHS_GROWTH_NAME_PREFIXES.length)];
            var suffix = XHS_GROWTH_NAME_SUFFIXES[Math.floor(Math.random() * XHS_GROWTH_NAME_SUFFIXES.length)];
            push(prefix + suffix, "browse");
        }
        return accounts.slice(0, targetCount);
    }
    function buildXhsGrowthBatches(note, accounts) {
        if (!accounts.length) return [];
        var total = accounts.length;
        var batchCount = total <= 2 ? 1 : (total >= 8 ? 3 : 2);
        var sizes = [];
        if (batchCount === 1) {
            sizes = [total];
        } else if (batchCount === 2) {
            var firstSize = Math.max(1, Math.min(total - 1, Math.round(total * 0.45)));
            sizes = [firstSize, total - firstSize];
        } else {
            var first = Math.max(1, Math.round(total * 0.3));
            var second = Math.max(1, Math.round(total * 0.35));
            if (first + second >= total) second = Math.max(1, total - first - 1);
            sizes = [first, second, Math.max(1, total - first - second)];
        }
        var delays = batchCount === 1
            ? [3200 + Math.random() * 3200]
            : batchCount === 2
                ? [3200 + Math.random() * 3400, 19000 + Math.random() * 16000]
                : [3200 + Math.random() * 3600, 22000 + Math.random() * 18000, 65000 + Math.random() * 60000];
        var batches = [];
        var offset = 0;
        var now = Date.now();
        sizes.forEach(function (size, index) {
            var followers = accounts.slice(offset, offset + size);
            offset += size;
            if (!followers.length) return;
            batches.push({
                id: "xhs_growth_" + now + "_" + index + "_" + Math.random().toString(36).slice(2, 6),
                noteId: note.id,
                noteTitle: note.title || "",
                followers: followers,
                delayMs: Math.round(delays[index]),
                dueAt: 0,
                createdAt: new Date().toISOString()
            });
        });
        return batches;
    }
    function planXhsFollowerGrowth(note, appliedNote, reaction) {
        var gain = computeXhsFollowerGain(appliedNote || note, reaction);
        if (gain <= 0) return { gain: 0, batches: [] };
        var candidates = collectXhsFollowerCandidates(note, reaction, appliedNote || note, gain);
        return { gain: gain, batches: buildXhsGrowthBatches(note, candidates) };
    }
    function appendXhsGrowthLog(state, entry) {
        var logEntry = {
            id: "xhs_growth_log_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
            noteId: entry && entry.noteId ? entry.noteId : undefined,
            noteTitle: entry && entry.noteTitle ? entry.noteTitle : "",
            delta: Math.max(0, Math.round(Number(entry && entry.delta) || 0)),
            followerNames: entry && Array.isArray(entry.followerNames) ? entry.followerNames.slice(0, 30) : [],
            kind: (entry && entry.kind) || "npc",
            createdAt: new Date().toISOString()
        };
        if (!logEntry.delta) return state;
        var existing = Array.isArray(state.growthLog) ? state.growthLog : [];
        return Object.assign({}, state, { growthLog: [logEntry].concat(existing).slice(0, 200) });
    }
    function recentXhsFollowerGain(days) {
        var since = Date.now() - Math.max(1, Number(days) || 7) * 86400000;
        return ((S.state && S.state.growthLog) || []).reduce(function (total, entry) {
            var time = Date.parse(entry && entry.createdAt || "");
            return !isNaN(time) && time >= since ? total + (Number(entry.delta) || 0) : total;
        }, 0);
    }
    function xhsFinalizeGrowthSchedule(state) {
        var now = Date.now();
        return Object.assign({}, state, {
            pendingGrowth: (state.pendingGrowth || []).map(function (batch) {
                if (Number(batch.dueAt) > 0) return batch;
                return Object.assign({}, batch, { dueAt: now + Math.max(1000, Number(batch.delayMs) || 4000) });
            })
        });
    }
    function clearXhsGrowthTimers() {
        Object.keys(growthTimers).forEach(function (id) {
            try { clearTimeout(growthTimers[id]); } catch (e) { /* 忽略 */ }
            delete growthTimers[id];
        });
    }
    function xhsIsScreenActive() {
        var screen = document.getElementById("xiaohongshu-screen");
        return Boolean(screen && screen.classList.contains("active"));
    }
    function schedulePendingGrowth() {
        if (!S.state) return;
        var pending = S.state.pendingGrowth || [];
        var pendingIds = Object.create(null);
        pending.forEach(function (batch) {
            if (!batch || !batch.id) return;
            pendingIds[batch.id] = true;
            if (growthTimers[batch.id]) return;
            var dueAt = Number(batch.dueAt) || 0;
            var delay = dueAt > 0 ? Math.max(0, dueAt - Date.now()) : Math.max(0, Number(batch.delayMs) || 3000);
            growthTimers[batch.id] = window.setTimeout(function () {
                delete growthTimers[batch.id];
                deliverPendingGrowthBatch(batch.id);
            }, delay);
        });
        Object.keys(growthTimers).forEach(function (id) {
            if (pendingIds[id]) return;
            try { clearTimeout(growthTimers[id]); } catch (e) { /* 忽略 */ }
            delete growthTimers[id];
        });
    }
    function deliverPendingGrowthBatch(batchId) {
        if (!S.state) return;
        if (S.busy && S.busy !== "idle") {
            growthTimers[batchId] = window.setTimeout(function () {
                delete growthTimers[batchId];
                deliverPendingGrowthBatch(batchId);
            }, 1200);
            return;
        }
        var pending = S.state.pendingGrowth || [];
        var batch = pending.find(function (item) { return item.id === batchId; });
        if (!batch) return;
        var remaining = pending.filter(function (item) { return item.id !== batchId; });
        var note = (S.state.notes || []).find(function (item) { return item.id === batch.noteId; }) || null;
        var baseState = Object.assign({}, S.state, { pendingGrowth: remaining });
        if (!note) {
            persist(baseState);
            refreshAfterStateChange();
            schedulePendingGrowth();
            return;
        }
        var result = addFollowersToState(baseState, batch.followers || [], note);
        if (result.added.length > 0) {
            var next = appendXhsGrowthLog(result.next, {
                noteId: note.id,
                noteTitle: note.title,
                delta: result.added.length,
                followerNames: result.added.map(function (account) { return account.name; }),
                kind: "npc"
            });
            persist(next);
            refreshAfterStateChange();
            if (xhsIsScreenActive()) {
                notice(result.added.length === 1 ? (result.added[0].name + " 关注了你") : ("新增 " + result.added.length + " 位粉丝"));
            }
            try {
                if (window.MieSocialNotify) {
                    var addNames = result.added.map(function (account) { return String(account && account.name || "").trim(); }).filter(Boolean);
                    var addCount = result.added.length;
                    var lead = addNames[0] || "";
                    window.MieSocialNotify.show({
                        app: "xiaohongshu",
                        lead: lead,
                        body: addCount === 1 ? "关注了你" : (lead ? "等 " + addCount + " 人关注了你" : addCount + " 人关注了你"),
                        dedupeKey: "xhs-growth-" + batch.id
                    });
                }
            } catch (e) { /* 横幅异常不影响涨粉到账 */ }
        } else {
            persist(baseState);
            refreshAfterStateChange();
        }
        schedulePendingGrowth();
    }
    function flushPendingGrowthNow() {
        clearXhsGrowthTimers();
        var pending = (S.state.pendingGrowth || []).slice().sort(function (a, b) {
            return (Number(a.dueAt) || 0) - (Number(b.dueAt) || 0);
        });
        pending.forEach(function (batch) { deliverPendingGrowthBatch(batch.id); });
        clearXhsGrowthTimers();
    }

    // ============================================================
    // 图片缓存（mie：dataURL 直接存于 note.imageDataUrl / 本地封面键）
    // ============================================================
    function ensureImages() {
        var keys = [];
        S.state.notes.forEach(function (note) {
            if (xhsHasNoteImage(note)) keys.push(noteImageKey(note));
        });
        var coverKey = S.state.profile.coverImageAssetId;
        if (coverKey) keys.push(coverKey);
        keys.forEach(function (key) {
            if (S.imageMap[key]) return;
            if (key === XHS_COVER_LOCAL_KEY) {
                var stored = loadCoverFromStorage();
                if (stored) { S.imageMap[key] = stored; scheduleRender(); }
                return;
            }
            var note = S.state.notes.find(function (item) { return noteImageKey(item) === key; });
            if (!note) return;
            resolveNoteImageDataUrl(note).then(function (dataUrl) {
                if (dataUrl && !S.imageMap[key]) {
                    S.imageMap[key] = dataUrl;
                    scheduleRender();
                }
            }).catch(function () { /* 忽略图片解析失败 */ });
        });
    }
    function loadCoverFromStorage() {
        try {
            return window.localStorage.getItem(XHS_COVER_STORAGE_KEY) || "";
        } catch (error) {
            return "";
        }
    }
    function saveCoverToStorage(dataUrl) {
        try {
            if (dataUrl) window.localStorage.setItem(XHS_COVER_STORAGE_KEY, dataUrl);
            else window.localStorage.removeItem(XHS_COVER_STORAGE_KEY);
        } catch (error) { /* 存储不可用时忽略 */ }
    }
    // 图片库：用户在「设置 → 图片库」上传的图片，独立存 localStorage，生成帖子时随机用作封面
    function normalizeImageLibraryList(raw) {
        if (!Array.isArray(raw)) return [];
        return raw.map(function (item) {
            if (!item || typeof item !== "object") return null;
            var dataUrl = typeof item.dataUrl === "string" && /^data:image\//i.test(item.dataUrl) ? item.dataUrl : "";
            if (!dataUrl) return null;
            return {
                id: String(item.id || "").trim() || ("xhs_lib_" + Math.random().toString(36).slice(2, 9)),
                dataUrl: dataUrl,
                width: Number(item.width) > 0 ? Number(item.width) : 0,
                height: Number(item.height) > 0 ? Number(item.height) : 0,
                createdAt: Number(item.createdAt) || Date.now()
            };
        }).filter(Boolean).slice(0, XHS_IMAGE_LIBRARY_MAX);
    }
    function loadImageLibrary() {
        try {
            var raw = window.localStorage.getItem(XHS_IMAGE_LIBRARY_KEY);
            if (!raw) return [];
            return normalizeImageLibraryList(JSON.parse(raw));
        } catch (error) {
            return [];
        }
    }
    function persistImageLibrary(candidate) {
        try {
            window.localStorage.setItem(XHS_IMAGE_LIBRARY_KEY, JSON.stringify(candidate));
            S.imageLibrary = candidate;
            return true;
        } catch (error) {
            return false;
        }
    }
    function getImageLibraryItem(id) {
        if (!id) return null;
        return (S.imageLibrary || []).find(function (item) { return item && item.id === id && item.dataUrl; }) || null;
    }
    function normalizeCoverPaletteKey(value) {
        var key = String(value || "").trim().toLowerCase();
        return XHS_TITLE_COVER_PALETTES.indexOf(key) >= 0 ? key : "";
    }

    // ============================================================
    // 渲染：组件
    // ============================================================
    function imageEffectClass(filter, crop) {
        var f = normalizeXiaohongshuNoteImageFilter(filter);
        var c = normalizeXiaohongshuNoteCrop(crop);
        return "xhs-img-filter-" + f + (c !== "original" ? " xhs-img-crop-" + c.replace(":", "-") : "");
    }
    function xhsStringHash(text) {
        var source = String(text || "");
        var hash = 0;
        for (var index = 0; index < source.length; index += 1) {
            hash = ((hash << 5) - hash + source.charCodeAt(index)) | 0;
        }
        return Math.abs(hash);
    }
    function renderTitleCoverInner(note, options) {
        var title = String(note && (note.coverTitle || note.title) || "").trim() || "今日分享";
        var palette = normalizeCoverPaletteKey(note && note.coverPalette)
            || XHS_TITLE_COVER_PALETTES[xhsStringHash(title + (note && note.id || "")) % XHS_TITLE_COVER_PALETTES.length];
        var ratioAttr = (options && options.detail) ? "" : aspectStyle(getNoteCoverRatio(note).toFixed(4));
        return '<div class="cp-xhs-cover xhs-note-title-cover xhs-title-cover--' + palette + '"' + ratioAttr + '>'
            + '<span class="xhs-title-cover-quote" aria-hidden="true">“</span>'
            + '<strong class="xhs-title-cover-text">' + esc(title) + '</strong>'
            + '<span class="xhs-title-cover-spark" aria-hidden="true">✦</span>'
            + '</div>';
    }
    function getNoteImageEntries(note) {
        if (!note || note.type === "video") return [];
        var entries = [];
        if (Array.isArray(note.images)) {
            note.images.forEach(function (img) {
                if (img && img.dataUrl) {
                    entries.push({
                        dataUrl: img.dataUrl,
                        description: img.description || "",
                        width: img.width || note.imageWidth,
                        height: img.height || note.imageHeight,
                        filter: img.filter,
                        crop: img.crop
                    });
                }
            });
        }
        if (!entries.length) {
            var libraryItem = getImageLibraryItem(note.libraryImageId);
            if (libraryItem) {
                entries.push({
                    dataUrl: libraryItem.dataUrl,
                    description: note.imageDescription || "",
                    width: libraryItem.width,
                    height: libraryItem.height,
                    filter: "none",
                    crop: "original"
                });
            }
        }
        if (!entries.length) {
            var legacyUrl = S.imageMap[noteImageKey(note)] || "";
            if (legacyUrl) {
                entries.push({
                    dataUrl: legacyUrl,
                    description: note.imageDescription || "",
                    width: note.imageWidth,
                    height: note.imageHeight,
                    filter: note.imageFilter,
                    crop: note.imageCrop
                });
            }
        }
        return entries;
    }
    function renderNoteImageInner(note, options) {
        options = options || {};
        var clickable = Boolean(options.detail);
        var entries = getNoteImageEntries(note);
        if (note.type !== "video" && entries.length > 1 && !options.coverOnly) {
            return '<div class="xhs-note-images-carousel" data-count="' + entries.length + '">'
                + '<div class="xhs-note-images-scroll">'
                + entries.map(function (img, index) {
                    var tapAttrs = clickable ? ' data-action="detail-image-open" data-image-index="' + index + '" role="button" tabindex="0" aria-label="查看图片描述"' : "";
                    return '<div class="xhs-note-images-slide' + (clickable ? " is-tappable" : "") + '"' + tapAttrs + '><img loading="lazy" decoding="async" src="' + esc(img.dataUrl) + '" alt="图' + (index + 1) + '" class="' + imageEffectClass(img.filter, img.crop) + '" /></div>';
                }).join("")
                + '</div>'
                + '<span class="xhs-note-images-counter">1/' + entries.length + '</span>'
                + '<div class="xhs-note-images-dots">' + entries.map(function (_, index) {
                    return '<i class="' + (index === 0 ? "is-active" : "") + '"></i>';
                }).join("") + '</div>'
                + '</div>';
        }
        if (note.type !== "video" && entries.length > 0) {
            var firstImage = entries[0];
            var badge = entries.length > 1 ? '<span class="xhs-note-images-badge">' + entries.length + ' 图</span>' : "";
            var frameAttrs = clickable ? ' data-action="detail-image-open" data-image-index="0" role="button" tabindex="0" aria-label="查看图片描述"' : "";
            return '<div class="xhs-note-real-image-frame' + (clickable ? " is-tappable" : "") + '" style="position:relative"' + frameAttrs + getImageFrameStyleAttr(firstImage.width || note.imageWidth, firstImage.height || note.imageHeight, options.detail ? 0 : getNoteCoverRatio(note)) + '>'
                + '<img loading="lazy" decoding="async" src="' + esc(firstImage.dataUrl) + '" alt="" class="xhs-note-real-image ' + imageEffectClass(firstImage.filter, firstImage.crop) + '" />' + badge + '</div>';
        }
        var dataUrl = S.imageMap[noteImageKey(note)] || "";
        if (note.type === "video") {
            var videoRatioAttr = videoImageFrameStyle(note, options.detail);
            var playBadge = '<span class="xhs-video-play-badge" aria-hidden="true"><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg></span>';
            if (note.videoDataUrl) {
                return '<div class="cp-xhs-cover cp-xhs-cover--video cp-xhs-cover--' + esc(note.tone) + '"' + videoRatioAttr + '>'
                    + '<video class="xhs-video-real-video" src="' + esc(note.videoDataUrl) + '" muted playsinline preload="metadata"></video>' + playBadge + '</div>';
            }
            if (dataUrl) {
                return '<div class="cp-xhs-cover cp-xhs-cover--video cp-xhs-cover--' + esc(note.tone) + '"' + videoRatioAttr + '>'
                    + '<img loading="lazy" decoding="async" src="' + esc(dataUrl) + '" alt="" class="xhs-video-real-image ' + imageEffectClass(note.imageFilter, note.imageCrop) + '" />' + playBadge + '</div>';
            }
            var desc = note.videoDescription || note.imageDescription || "";
            return '<div class="cp-xhs-cover cp-xhs-cover--video cp-xhs-cover--' + esc(note.tone) + '"' + videoRatioAttr + '><span>'
                + (desc ? bilingualHtml(desc, "light") : esc(note.coverIcon)) + '</span>' + playBadge + '</div>';
        }
        // 生成帖子的两类封面：文字封面（纯色/彩色底 + 吸睛大字标题）/ 图片封面（图库图片，缺失时回退文字封面）
        if (note.coverType === "text" || note.coverType === "image") {
            return renderTitleCoverInner(note, options);
        }
        if (dataUrl) {
            return '<div class="xhs-note-real-image-frame"' + getImageFrameStyleAttr(note.imageWidth, note.imageHeight, options.detail ? 0 : getNoteCoverRatio(note)) + '>'
                + '<img loading="lazy" decoding="async" src="' + esc(dataUrl) + '" alt="" class="xhs-note-real-image ' + imageEffectClass(note.imageFilter, note.imageCrop) + '" /></div>';
        }
        if (note.imageDescription && note.imageDescription.trim() && !options.hideTextImageDescription) {
            return '<div class="cp-xhs-cover cp-xhs-cover--' + esc(note.tone) + ' xhs-note-text-image"' + textImageFrameStyle(note, options.detail) + '><span>'
                + bilingualHtml(note.imageDescription, "xiaohongshu") + '</span></div>';
        }
        return '<div class="cp-xhs-cover cp-xhs-cover--' + esc(note.tone) + '"' + iconImageFrameStyle(note) + '>'
            + '<span class="cp-xhs-cover-icon">' + esc(note.coverIcon) + '</span></div>';
    }
    function renderDetailImageViewer(note) {
        if (S.imageViewerIndex == null) return "";
        var entries = getNoteImageEntries(note);
        var index = Math.max(0, Math.min(entries.length - 1, Number(S.imageViewerIndex) || 0));
        var entry = entries[index];
        if (!entry) return "";
        var description = String(entry.description || "").trim();
        return '<div class="xhs-image-viewer" data-action="image-viewer-close">'
            + '<div class="xhs-image-viewer-card" data-action="image-viewer-keep">'
            + '<div class="xhs-image-viewer-stage"><img src="' + esc(entry.dataUrl) + '" alt="图' + (index + 1) + '" /></div>'
            + '<div class="xhs-image-viewer-caption">'
            + '<div class="xhs-image-viewer-meta"><span>' + (index + 1) + ' / ' + entries.length + '</span><span>图片描述</span></div>'
            + '<p>' + esc(description || "暂无图片描述") + '</p>'
            + '<button type="button" class="xhs-image-viewer-close" data-action="image-viewer-close">关闭</button>'
            + '</div></div></div>';
    }
    function renderNoteCard(note, options) {
        options = options || {};
        var variant = getNoteCardVariant(note);
        var coverShape = getNoteCoverShape(note);
        var coverRatio = getNoteCoverRatio(note).toFixed(4);
        return '<button type="button" class="cp-xhs-note-card cp-xhs-note-card--' + variant + '" data-cover-shape="' + coverShape + '" style="--xhs-cover-ratio:' + coverRatio + '" data-action="open-note" data-note-id="' + esc(note.id) + '">'
            + renderNoteImageInner(note, Object.assign({ coverOnly: true }, options))
            + '<div class="cp-xhs-note-body">'
            + '<strong>' + renderXhsRichText(note.title, "xiaohongshu", "block") + '</strong>'
            + '<p>' + renderXhsRichText(note.body, "xiaohongshu", "block") + '</p>'
            + '<div class="cp-xhs-note-foot">'
            + '<div class="cp-xhs-note-author">'
            + avatarHtml("cp-xhs-note-author-avatar", getNoteAvatar(note), note.authorName)
            + '<span>' + esc(note.authorName) + '</span></div>'
            + '<em class="' + (note.liked ? "is-liked" : "") + '">' + icon("heart", 12, 2.4, note.liked) + formatCount(note.likeCount) + '</em>'
            + '</div></div></button>';
    }
    function renderWaterfall(columns, options) {
        options = options || {};
        if (columns[0].length + columns[1].length === 0) {
            return '<div class="cp-xhs-status"><p>暂无小红书内容</p>'
                + (options.showGenerateButton
                    ? '<button type="button" class="xhs-empty-generate-btn" data-action="empty-generate"' + (S.busy !== "idle" ? " disabled" : "") + '>'
                        + (S.busy === "npc-feed" || S.busy === "character-activity" ? "正在生成" : "生成小红书内容") + '</button>'
                    : "")
                + '</div>';
        }
        var renderColumn = function (notes) {
            return notes.map(function (note) {
                return renderNoteCard(note, {
                    hideTextImageDescription: options.hideCharacterTextImages
                        && note.source === "character" && note.type === "post" && note.feedScope !== "follow"
                });
            }).join("");
        };
        return '<div class="cp-xhs-waterfall-grid">'
            + '<div class="cp-xhs-waterfall-column">' + renderColumn(columns[0]) + '</div>'
            + '<div class="cp-xhs-waterfall-column">' + renderColumn(columns[1]) + '</div>'
            + '</div>';
    }
    // ============================================================
    // 小红书表情包（本地素材：assets/xhs-emoji，194 个）
    // ============================================================
    var XHS_EMOJI_PACK = Array.isArray(window.XHS_EMOJI_PACK) ? window.XHS_EMOJI_PACK : [];
    var XHS_EMOJI_CATEGORIES = Array.isArray(window.XHS_EMOJI_CATEGORIES) ? window.XHS_EMOJI_CATEGORIES : [];
    var XHS_EMOJI_DEFAULT_RECENT = Array.isArray(window.XHS_EMOJI_DEFAULT_RECENT) ? window.XHS_EMOJI_DEFAULT_RECENT : [];
    var XHS_EMOJI_BY_ID = {};
    XHS_EMOJI_PACK.forEach(function (item) { XHS_EMOJI_BY_ID[item.id] = item; });
    var XHS_RECENT_EMOJI_STORAGE_KEY = "ai_phone_xhs_recent_emojis_v1";
    var XHS_RECENT_EMOJI_LIMIT = 12;

    function xhsEmojiUrl(file) {
        return String(window.XHS_EMOJI_BASE || "assets/xhs-emoji/") + file;
    }
    function xhsEmojiImg(item, className) {
        return '<img class="' + (className || "xhs-emoji-img") + '" src="' + esc(xhsEmojiUrl(item.file)) + '" data-emoji-id="' + esc(item.id) + '" alt="' + esc(item.name) + '" draggable="false">';
    }
    function loadRecentCommentEmojis() {
        if (Array.isArray(S.commentRecentEmojis)) return S.commentRecentEmojis;
        var list = null;
        try {
            var raw = window.localStorage ? window.localStorage.getItem(XHS_RECENT_EMOJI_STORAGE_KEY) : "";
            if (raw) list = JSON.parse(raw);
        } catch (error) { list = null; }
        if (!Array.isArray(list)) list = [];
        list = list.filter(function (id) { return Boolean(XHS_EMOJI_BY_ID[id]); });
        XHS_EMOJI_DEFAULT_RECENT.forEach(function (id) {
            if (list.length < XHS_RECENT_EMOJI_LIMIT && XHS_EMOJI_BY_ID[id] && list.indexOf(id) < 0) list.push(id);
        });
        S.commentRecentEmojis = list.slice(0, XHS_RECENT_EMOJI_LIMIT);
        return S.commentRecentEmojis;
    }
    function rememberCommentEmoji(id) {
        if (!XHS_EMOJI_BY_ID[id]) return;
        var list = loadRecentCommentEmojis().filter(function (item) { return item !== id; });
        list.unshift(id);
        S.commentRecentEmojis = list.slice(0, XHS_RECENT_EMOJI_LIMIT);
        try {
            if (window.localStorage) window.localStorage.setItem(XHS_RECENT_EMOJI_STORAGE_KEY, JSON.stringify(S.commentRecentEmojis));
        } catch (error) { /* ignore */ }
    }
    function findXhsEmojiItem(token) {
        var key = String(token || "");
        return XHS_EMOJI_BY_ID[key] || XHS_EMOJI_BY_ID[key + "R"] || XHS_EMOJI_BY_ID[key + "H"] || null;
    }
    function renderXhsRichText(text, tone, variant) {
        var raw = String(text || "");
        var re = /\[([^\[\]\n]{1,24})\]/g;
        var out = "", last = 0, match;
        while ((match = re.exec(raw))) {
            if (match.index > last) out += bilingualHtml(raw.slice(last, match.index), tone || "xiaohongshu", variant || "block");
            var item = findXhsEmojiItem(match[1]);
            if (item) out += xhsEmojiImg(item, "xhs-inline-emoji");
            else out += esc(match[0]);
            last = re.lastIndex;
        }
        if (last < raw.length) out += bilingualHtml(raw.slice(last), tone || "xiaohongshu", variant || "block");
        return out;
    }
    function renderCommentRichText(text) {
        return renderXhsRichText(text, "xiaohongshu", "inline");
    }
    function renderCommentDraftEditorHtml(text) {
        var raw = String(text || "");
        var re = /\[([^\[\]\n]{1,24})\]/g;
        var out = "", last = 0, match;
        while ((match = re.exec(raw))) {
            if (match.index > last) out += esc(raw.slice(last, match.index)).replace(/\n/g, "<br>");
            var item = XHS_EMOJI_BY_ID[match[1]];
            out += item ? xhsEmojiImg(item, "xhs-draft-emoji") : esc(match[0]);
            last = re.lastIndex;
        }
        if (last < raw.length) out += esc(raw.slice(last)).replace(/\n/g, "<br>");
        return out;
    }
    function serializeCommentDraft(root) {
        var out = "";
        function walk(node) {
            Array.prototype.forEach.call(node.childNodes, function (child) {
                if (child.nodeType === 3) { out += child.nodeValue || ""; return; }
                if (child.nodeType !== 1) return;
                var tag = child.tagName;
                if (tag === "IMG") { out += "[" + (child.getAttribute("data-emoji-id") || "") + "]"; return; }
                if (tag === "BR") { out += "\n"; return; }
                if (tag === "DIV" || tag === "P") { if (out && !/\n$/.test(out)) out += "\n"; walk(child); return; }
                if (tag === "SCRIPT" || tag === "STYLE") return;
                walk(child);
            });
        }
        walk(root);
        return out.replace(/\u00a0/g, " ");
    }
    function renderCommentDraftEditor() {
        var placeholder = S.replyTarget ? ("回复 " + S.replyTarget.authorName) : "有话要说，快来评论";
        return '<div class="xhs-draft-input" contenteditable="true" role="textbox" aria-multiline="true" aria-label="写评论" data-field="comment-draft" data-placeholder="' + esc(placeholder) + '">'
            + renderCommentDraftEditorHtml(S.commentDraft)
            + '</div>';
    }
    function renderMentionPanel() {
        var mentionCharacters = followedMentionCharacters();
        return '<div class="xhs-comment-mention-panel">'
            + (mentionCharacters.length > 0
                ? mentionCharacters.map(function (item) {
                    return '<button type="button" data-action="mention-pick" data-name="' + esc(item.displayName) + '"' + (S.busy !== "idle" ? " disabled" : "") + '>'
                        + '<span>' + (item.avatar ? '<img loading="lazy" decoding="async" src="' + esc(item.avatar) + '" alt="" />' : esc(item.displayName.slice(0, 1))) + '</span>'
                        + '<em>' + esc(item.displayName) + '</em></button>';
                }).join("")
                : '<span class="xhs-comment-panel-empty">暂无已关注角色</span>')
            + '</div>';
    }
    function renderRecentEmojiRow() {
        var list = loadRecentCommentEmojis();
        return '<div class="xhs-recent-emoji-row" aria-label="最近使用表情">'
            + list.map(function (id) {
                var item = XHS_EMOJI_BY_ID[id];
                return '<button type="button" class="xhs-recent-emoji-btn" data-action="emoji-pick" data-emoji-id="' + esc(id) + '" aria-label="' + esc(item.name) + '">' + xhsEmojiImg(item, "xhs-recent-emoji-img") + '</button>';
            }).join("")
            + '</div>';
    }
    function renderEmojiPickerPanel() {
        var list = XHS_EMOJI_PACK;
        var recent = loadRecentCommentEmojis();
        return '<div class="xhs-emoji-picker">'
            + '<div class="xhs-emoji-scroll">'
            + '<div class="xhs-emoji-section-title">最近使用</div>'
            + '<div class="xhs-emoji-grid xhs-emoji-grid--recent">' + recent.map(function (id) {
                var item = XHS_EMOJI_BY_ID[id];
                return '<button type="button" class="xhs-emoji-cell" data-action="emoji-pick" data-emoji-id="' + esc(id) + '" aria-label="' + esc(item.name) + '">' + xhsEmojiImg(item, "xhs-emoji-img") + '</button>';
            }).join("") + '</div>'
            + '<div class="xhs-emoji-section-title">全部表情</div>'
            + '<div class="xhs-emoji-grid">' + list.map(function (item) {
                return '<button type="button" class="xhs-emoji-cell" data-action="emoji-pick" data-emoji-id="' + esc(item.id) + '" aria-label="' + esc(item.name) + '">' + xhsEmojiImg(item, "xhs-emoji-img") + '</button>';
            }).join("") + '</div>'
            + '</div></div>';
    }
    var XHS_COMMENT_IP_LIST = ["江苏", "广东", "浙江", "山东", "河南", "四川", "湖北", "湖南", "北京", "上海", "安徽", "江西", "福建", "河北", "辽宁", "陕西", "重庆", "天津", "广西", "云南", "贵州", "山西", "黑龙江", "吉林", "内蒙古", "新疆", "甘肃", "海南", "香港", "澳门", "台湾", "加拿大", "美国", "日本", "英国", "澳大利亚"];
    function getCommentIpLocation(comment) {
        if (comment && comment.ipLocation) return comment.ipLocation;
        var seed = xhsStringHash(String((comment && (comment.authorId || comment.authorName || "")) || ""));
        return XHS_COMMENT_IP_LIST[seed % XHS_COMMENT_IP_LIST.length];
    }
    function renderCommentItem(comment, allComments, options) {
        options = options || {};
        var isReply = Boolean(options.reply);
        var parentComment = comment.replyToCommentId
            ? allComments.find(function (item) { return item.id === comment.replyToCommentId; })
            : null;
        var parentIsReply = Boolean(parentComment && parentComment.replyToCommentId);
        var targetName = parentIsReply
            ? parentComment.authorName
            : (!comment.replyToCommentId ? comment.replyTo : undefined);
        var isOwn = comment.authorType === "user";
        var replyPrefix = targetName
            ? '<span class="xhs-comment-reply-to">回复 <em>' + esc(targetName) + '</em>：</span>'
            : "";
        return '<div class="cp-xhs-comment-card ' + (isReply ? "cp-xhs-comment-card--reply" : "cp-xhs-comment-card--root") + '">'
            + avatarHtml(isReply ? "cp-xhs-comment-avatar cp-xhs-comment-avatar--reply" : "cp-xhs-comment-avatar", getCommentAvatar(comment), comment.authorName)
            + '<div class="cp-xhs-comment-content">'
            + '<strong class="cp-xhs-comment-author">' + esc(comment.authorName) + '</strong>'
            + '<p class="cp-xhs-comment-text">' + replyPrefix + renderCommentRichText(comment.text) + '</p>'
            + '<div class="xhs-comment-actions">'
            + '<div class="xhs-comment-text-actions">'
            + '<time class="xhs-comment-time" datetime="' + esc(comment.createdAt) + '">' + esc(formatTime(comment.createdAt)) + '</time>'
            + '<span class="xhs-comment-ip">' + esc(getCommentIpLocation(comment)) + '</span>'
            + '<button type="button" class="xhs-comment-reply-btn" data-action="comment-reply" data-comment-id="' + esc(comment.id) + '">回复</button>'
            + (isOwn ? '<button type="button" class="xhs-comment-delete-btn" data-action="comment-delete" data-comment-id="' + esc(comment.id) + '">删除</button>' : "")
            + '</div>'
            + '<div class="xhs-comment-vote-actions">'
            + '<button type="button" class="xhs-comment-vote-btn ' + (comment.liked ? "is-active" : "") + '" data-action="comment-vote" data-vote="like" data-comment-id="' + esc(comment.id) + '" aria-label="点赞评论">'
            + icon("xhsHeart", 18, 1.9, comment.liked)
            + (comment.likeCount > 0 ? '<span>' + formatCount(comment.likeCount) + '</span>' : "")
            + '</button>'
            + '<button type="button" class="xhs-comment-vote-btn xhs-comment-vote-btn--dislike ' + (comment.disliked ? "is-active is-disliked" : "") + '" data-action="comment-vote" data-vote="dislike" data-comment-id="' + esc(comment.id) + '" aria-label="点踩评论">'
            + dislikeIcon()
            + (comment.dislikeCount > 0 ? '<span>' + formatCount(comment.dislikeCount) + '</span>' : "")
            + '</button>'
            + '</div></div></div></div>';
    }
    function renderCommentList(comments) {
        if (comments.length === 0) return '<div class="cp-xhs-mini-empty">还没有评论</div>';
        if (!S.expandedCommentThreads) S.expandedCommentThreads = {};
        var ordered = orderCommentsForDisplay(comments);
        var byId = new Map(comments.map(function (comment) { return [comment.id, comment]; }));
        var threads = [];
        ordered.forEach(function (comment) {
            var hasParent = Boolean(comment.replyToCommentId && byId.has(comment.replyToCommentId));
            if (!hasParent) {
                threads.push({ root: comment, replies: [] });
            } else if (threads.length) {
                threads[threads.length - 1].replies.push(comment);
            }
        });
        return threads.map(function (thread) {
            var expanded = Boolean(S.expandedCommentThreads[thread.root.id]);
            var replies = thread.replies;
            var visibleReplies = expanded ? replies : replies.slice(0, 1);
            var items = [renderCommentItem(thread.root, comments, { reply: false })];
            visibleReplies.forEach(function (reply) { items.push(renderCommentItem(reply, comments, { reply: true })); });
            if (replies.length > 1) {
                items.push('<button type="button" class="xhs-comment-expand-row" data-action="comment-thread-toggle" data-comment-id="' + esc(thread.root.id) + '"><i aria-hidden="true"></i><span>' + (expanded ? "收起回复" : "展开 " + replies.length + " 条回复") + '</span></button>');
            }
            return '<div class="xhs-comment-thread">' + items.join("") + '</div>';
        }).join('');
    }
    function renderCommentPromptRow() {
        var profile = (S.state && S.state.profile) || {};
        return '<div class="xhs-comment-prompt-row" role="button" tabindex="0" data-action="comment-prompt-focus">'
            + avatarHtml("xhs-comment-prompt-avatar", userAvatar(), profile.nickname)
            + '<div class="xhs-comment-prompt-box">'
            + '<span class="xhs-comment-prompt-text">有话要说，快来评论</span>'
            + '<span class="xhs-comment-prompt-icons">' + icon("mic", 20, 1.75) + icon("photo", 20, 1.75) + '</span>'
            + '</div></div>';
    }
    function renderLoadMoreButton(note) {
        return '<button type="button" class="xhs-load-comments-btn" data-action="load-more-comments" data-note-id="' + esc(note.id) + '"'
            + (S.busy !== "idle" ? " disabled" : "") + '>'
            + (S.busy === "more-comments" ? '<span class="cp-spin"></span>' : "")
            + (S.busy === "more-comments" ? "加载中" : "加载更多评论")
            + '</button>';
    }
    function renderReplyTargetBlock(extraClass) {
        if (!S.replyTarget) return "";
        return '<div class="xhs-reply-target' + (extraClass ? " " + extraClass : "") + '">'
            + '<span>回复 ' + esc(S.replyTarget.authorName) + '</span>'
            + '<button type="button" data-action="comment-clear-reply">取消</button></div>';
    }
    function renderCommentToolbar() {
        var mentionCharacters = followedMentionCharacters();
        return (S.commentMentionOpen
            ? '<div class="xhs-comment-mention-panel">'
                + (mentionCharacters.length > 0
                    ? mentionCharacters.map(function (item) {
                        return '<button type="button" data-action="mention-pick" data-name="' + esc(item.displayName) + '"' + (S.busy !== "idle" ? " disabled" : "") + '>'
                            + '<span>' + (item.avatar ? '<img loading="lazy" decoding="async" src="' + esc(item.avatar) + '" alt="" />' : esc(item.displayName.slice(0, 1))) + '</span>'
                            + '<em>' + esc(item.displayName) + '</em></button>';
                    }).join("")
                    : '<span class="xhs-comment-panel-empty">暂无已关注角色</span>')
                + '</div>'
            : "")
            + (S.commentEmojiOpen
                ? '<div class="xhs-comment-emoji-panel">'
                    + XHS_DM_EMOJIS.map(function (emoji) {
                        return '<button type="button" data-action="emoji-pick" data-emoji="' + esc(emoji) + '">' + emoji + '</button>';
                    }).join("")
                    + '</div>'
                : "")
            + '<div class="xhs-comment-toolbar">'
            + '<div class="xhs-comment-toolbar-icons">'
            + '<button type="button" class="' + (S.commentMentionOpen ? "is-active" : "") + '" aria-label="@已关注角色" data-action="toolbar-panel" data-panel="mention"' + (S.busy !== "idle" ? " disabled" : "") + '>' + icon("at", 22, 2.05) + '</button>'
            + '<button type="button" class="' + (S.commentEmojiOpen ? "is-active" : "") + '" aria-label="选择表情" data-action="toolbar-panel" data-panel="emoji"' + (S.busy !== "idle" ? " disabled" : "") + '>' + icon("smile", 22, 2.05) + '</button>'
            + '</div>'
            + '<button type="button" class="xhs-comment-toolbar-send" data-action="comment-send"' + (S.busy !== "idle" || !S.commentDraft.trim() ? " disabled" : "") + '>'
            + (S.busy === "comment-reply" || S.busy === "mention-reply" ? '<span class="cp-spin"></span>' : "发送")
            + '</button>'
            + '</div>';
    }
    function renderDetailComposerSheetBody(note) {
        var draftReady = Boolean(S.commentDraft.trim());
        var busy = S.busy !== "idle";
        return '<div class="xhs-comment-sheet">'
            + (S.replyTarget && S.replyTarget.noteId === note.id ? renderReplyTargetBlock("xhs-detail-reply-target") : "")
            + '<div class="xhs-sheet-input-box">' + renderCommentDraftEditor() + '</div>'
            + '<div class="xhs-sheet-toolbar">'
            + '<div class="xhs-sheet-toolbar-icons">'
            + '<button type="button" class="xhs-sheet-tool-btn" data-action="comment-sheet-tool" data-tool="mic" aria-label="语音">' + icon("mic", 24, 1.85) + '</button>'
            + '<button type="button" class="xhs-sheet-tool-btn" data-action="comment-sheet-tool" data-tool="photo" aria-label="图片">' + icon("photo", 24, 1.85) + '</button>'
            + '<button type="button" class="xhs-sheet-tool-btn ' + (S.commentMentionOpen ? "is-active" : "") + '" data-action="toolbar-panel" data-panel="mention" aria-label="@">' + icon("at", 24, 1.95) + '</button>'
            + '<button type="button" class="xhs-sheet-tool-btn ' + (S.commentEmojiOpen ? "is-active" : "") + '" data-action="toolbar-panel" data-panel="emoji" aria-label="表情">' + icon("smile", 24, 1.95) + '</button>'
            + '<button type="button" class="xhs-sheet-tool-btn" data-action="comment-sheet-tool" data-tool="plus" aria-label="更多">' + icon("plus", 24, 1.95) + '</button>'
            + '</div>'
            + '<button type="button" class="xhs-sheet-send-btn" data-action="comment-send"' + (busy || !draftReady ? " disabled" : "") + '>'
            + (S.busy === "comment-reply" || S.busy === "mention-reply" ? '<span class="cp-spin"></span>' : "") + '发送</button>'
            + '</div>'
            + (S.commentMentionOpen ? renderMentionPanel() : "")
            + (S.commentEmojiOpen ? renderEmojiPickerPanel() : (S.commentMentionOpen ? "" : renderRecentEmojiRow()))
            + '</div>';
    }
    function renderNotificationThumbnail(notice) {
        var note = getNotificationNote(notice);
        var key = note ? noteImageKey(note) : "";
        if (note && key && S.imageMap[key]) {
            return '<img src="' + esc(S.imageMap[key]) + '" alt="" />';
        }
        return '<span>' + esc(getXhsPlainText(notice.thumbnailText || (note && note.title) || "笔记")) + '</span>';
    }
    function notificationActorLabel(notice) {
        if (notice.type === "like" || notice.type === "save") {
            var match = String(notice.text || "").match(/^(.+?)等\s*[0-9][\d.,，]*(?:\.\d+)?\s*(?:[kKwW万千])?\s*人/);
            return (match && match[1] && match[1].trim()) || notice.actorName;
        }
        if (notice.type === "follow" && Array.isArray(notice.followerNames) && notice.followerNames.length > 1) {
            var names = notice.followerNames.slice(0, 3).join("、");
            return names + " 等 " + formatCount(notice.count || notice.followerNames.length) + " 人";
        }
        return notice.actorName;
    }
    function formatNotificationAction(notice) {
        if (notice.type === "like") {
            var likeCount = notificationEngagementCount(notice);
            return likeCount > 1 ? "等" + formatCount(likeCount) + "人赞了你的笔记" : "赞了你的笔记";
        }
        if (notice.type === "save") {
            var saveCount = notificationEngagementCount(notice);
            return saveCount > 1 ? "等" + formatCount(saveCount) + "人收藏了你的笔记" : "收藏了你的笔记";
        }
        if (notice.type === "follow") return "关注了你";
        if (notice.type === "comment") return "评论了你的笔记";
        return notice.text;
    }
    function formatNotificationPreview(notice) {
        if (notice.type !== "comment") return "";
        var escapedName = String(notice.actorName || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return String(notice.text || "")
            .replace(new RegExp("^" + escapedName + "\\s*(评论了你的笔记|回复了你)[:：]?\\s*"), "")
            .trim();
    }
    function overviewGlyph(type) {
        var paths = {
            heart: '<path d="M12 21.2c-.35 0-.7-.13-.98-.39C4.88 15.28 2 12.67 2 8.72 2 5.58 4.47 3.1 7.58 3.1c1.75 0 3.43.82 4.42 2.11.99-1.29 2.67-2.11 4.42-2.11C19.53 3.1 22 5.58 22 8.72c0 3.95-2.88 6.56-9.02 12.09-.28.26-.63.39-.98.39Z"/>',
            user: '<path d="M12 11.2a4.55 4.55 0 1 0 0-9.1 4.55 4.55 0 0 0 0 9.1ZM4.15 21.06c0-4.13 3.52-7.48 7.85-7.48s7.85 3.35 7.85 7.48c0 .54-.39.99-.92 1.07-2.12.31-4.43.47-6.93.47s-4.81-.16-6.93-.47a1.08 1.08 0 0 1-.92-1.07Z"/>',
            chat: '<path d="M12 3.15c5.54 0 10 3.82 10 8.55s-4.46 8.55-10 8.55c-1.11 0-2.18-.15-3.18-.44l-3.54 1.56a.75.75 0 0 1-1.02-.88l.9-3.3C3.22 15.69 2 13.56 2 11.7c0-4.73 4.46-8.55 10-8.55Z"/><circle cx="8.8" cy="11.45" r="1.18" fill="white"/><circle cx="15.2" cy="11.45" r="1.18" fill="white"/>'
        };
        return '<svg class="cp-xhs-overview-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + (paths[type] || "") + '</svg>';
    }

    // ============================================================
    // 渲染：顶栏 / 底部导航 / 忙碌指示
    // ============================================================
    function renderAppbar() {
        var appbar = el("xhs-appbar");
        var titles = el("xhs-header-titles");
        var actions = el("xhs-appbar-actions");
        if (!appbar || !titles) return;
        var visible = S.selectedTab !== "profile" && !S.selectedNoteId && !S.selectedDmThreadId;
        appbar.style.display = visible ? "" : "none";
        if (!visible) return;
        // 首页左上角不再显示返回按钮：改为显示与图片一致的气泡图标（装饰，不可点），单击页面左上角返回主屏幕
        var backBtn = appbar.querySelector(".cp-float-back");
        var hideBack = S.selectedTab === "home";
        if (backBtn) {
            backBtn.style.display = hideBack ? "none" : "";
            backBtn.setAttribute("aria-hidden", hideBack ? "true" : "false");
            if (hideBack) backBtn.setAttribute("tabindex", "-1");
            else backBtn.removeAttribute("tabindex");
        }
        var homeBubble = appbar.querySelector(".cp-xhs-home-bubble");
        if (homeBubble) homeBubble.style.display = hideBack ? "" : "none";
        var titlesHtml = "";
        if (isMessageSubpage()) {
            titlesHtml = '<div class="cp-xhs-header-title is-active">' + esc(selectedMessagePanelTitle()) + '</div>';
        } else if (S.selectedTab === "home") {
            titlesHtml = HOME_FEED_TABS.map(function (tab) {
                return '<button type="button" class="cp-xhs-header-title ' + (S.homeFeedTab === tab.id ? "is-active" : "") + '" data-action="home-feed-tab" data-tab="' + tab.id + '"'
                    + (S.homeFeedTab === tab.id ? ' aria-current="page"' : "") + '>' + esc(tab.label) + '</button>';
            }).join("");
        } else {
            var label = S.selectedTab === "video" ? "附近" : S.selectedTab === "messages" ? "消息" : "发布";
            titlesHtml = '<div class="cp-xhs-header-title is-active">' + esc(label) + '</div>';
        }
        titles.innerHTML = titlesHtml;
        if (actions) {
            // 右上角只保留搜索放大镜图标（与图片布局一致），仅在首页顶栏显示
            actions.style.display = (!isMessageSubpage() && S.selectedTab === "home") ? "" : "none";
        }
    }
    function renderTabbar() {
        var tabbar = el("xhs-tabbar");
        if (!tabbar) return;
        var visible = !S.selectedNoteId && !isMessageSubpage();
        tabbar.style.display = visible ? "" : "none";
        if (!visible) return;
        tabbar.innerHTML = TABS.map(function (tab) {
            if (tab.id === "publish") {
                return '<button type="button" class="cp-xhs-tab-publish" data-action="publish-open" aria-label="发布">'
                    + '<div class="cp-xhs-tab-publish-inner">' + icon("plus", 20, 3) + '</div></button>';
            }
            var active = S.selectedTab === tab.id;
            var badge = tab.id === "messages" && unreadCount() > 0
                ? '<span class="cp-xhs-tab-badge">' + esc(formatBadgeCount(unreadCount())) + '</span>'
                : "";
            return '<button type="button" class="cp-xhs-tab ' + (active ? "is-active" : "") + '" data-action="tab" data-tab="' + tab.id + '">'
                + '<div class="cp-xhs-tab-inner"><span>' + esc(tab.label) + '</span>' + badge + '</div></button>';
        }).join("");
    }
    function renderBusy() {
        var indicator = el("xhs-busy-indicator");
        var text = el("xhs-busy-text");
        if (!indicator || !text) return;
        if (S.busy === "idle") {
            indicator.style.display = "none";
            text.textContent = "";
            return;
        }
        var label = S.busyLabel || (S.busy === "npc-feed" ? "正在生成帖子内容"
            : S.busy === "character-activity" ? "正在生成角色互动内容"
            : S.busy === "publish" ? "正在发布笔记"
            : S.busy === "comment-reply" || S.busy === "mention-reply" ? "正在生成回复内容"
            : S.busy === "dm-reply" ? "正在生成私信回复"
            : "正在生成互动内容");
        text.textContent = label;
        indicator.style.display = "";
    }

    // ============================================================
    // 渲染：视频详情（滑动层 / 说明文字测量）
    // ============================================================
    function renderVideoMovingLayer(note, styleAttr, preview) {
        var account = makeAccountFromNote(note);
        var following = isFollowingAccount(account);
        var showCaptionControls = !preview && note.id === (selectedNote() || {}).id;
        var dataUrl = S.imageMap[noteImageKey(note)] || "";
        var frameInner = "";
        if (note.videoDataUrl) {
            frameInner = '<video class="xhs-video-real-video" src="' + esc(note.videoDataUrl) + '" controls playsinline preload="metadata"></video>';
        } else if (dataUrl) {
            frameInner = '<img loading="lazy" decoding="async" class="xhs-video-real-image ' + imageEffectClass(note.imageFilter, note.imageCrop) + '" src="' + esc(dataUrl) + '" alt="" />';
        } else if ((note.videoDescription || "").trim() || (note.imageDescription || "").trim()) {
            frameInner = '<div class="cp-xhs-video-frame-text">'
                + bilingualHtml(note.videoDescription || note.imageDescription || "", "light") + '</div>';
        }
        return '<div class="cp-xhs-video-moving-layer' + (preview ? " cp-xhs-video-moving-layer--preview" : "") + '"' + (styleAttr || "") + '>'
            + '<main class="cp-xhs-video-stage">'
            + '<div class="cp-xhs-video-frame cp-xhs-cover--' + esc(note.tone) + '">' + frameInner + '</div>'
            + '<section class="cp-xhs-video-meta">'
            + '<div class="cp-xhs-video-author-row">'
            + avatarHtml("cp-xhs-video-author-avatar", getNoteAvatar(note), note.authorName)
            + '<strong>' + esc(note.authorName) + '</strong>'
            + (account
                ? '<button type="button" class="' + (following ? "is-following" : "") + '" data-action="video-follow" data-note-id="' + esc(note.id) + '">' + (following ? "已关注" : "关注") + '</button>'
                : "")
            + '<time>' + esc(formatTime(note.createdAt)) + '</time>'
            + '<button type="button" class="xhs-delete-note-btn xhs-video-delete-note-btn" data-action="delete-note" data-note-id="' + esc(note.id) + '" aria-label="删除帖子">'
            + icon("trash", 14, 2.1) + '删除</button>'
            + '</div>'
            + '<h3>' + renderXhsRichText(note.title, "light", "block") + '</h3>'
            + '<div class="cp-xhs-video-caption-wrap">'
            + (showCaptionControls ? '<div id="xhs-video-caption-measure" aria-hidden="true" class="cp-xhs-video-caption-measure"></div>' : "")
            + '<p class="' + (!S.videoCaptionExpanded || preview ? "is-collapsed" : "") + '">'
            + renderXhsRichText(
                showCaptionControls && S.videoCaptionCanExpand && !S.videoCaptionExpanded
                    ? S.collapsedVideoCaption + "..."
                    : note.body,
                "light", "block")
            + (showCaptionControls && S.videoCaptionCanExpand
                ? '  <button type="button" class="cp-xhs-video-caption-toggle" data-action="caption-toggle">' + (S.videoCaptionExpanded ? "收起" : "展开") + '</button>'
                : "")
            + '</p></div>'
            + (note.tags.length > 0
                ? '<div class="cp-xhs-video-tags">' + note.tags.map(function (tag) { return '<em>#' + esc(tag) + '</em>'; }).join("") + '</div>'
                : "")
            + '<div class="cp-xhs-video-progress" aria-hidden="true"></div>'
            + '</section></main></div>';
    }
    function videoStyleAttrs() {
        var height = (el("xhs-screen-video") || {}).clientHeight || window.innerHeight;
        var settling = S.videoDragSettling;
        if (S.videoDragDirection) {
            var offset = S.videoDragDirection === "next"
                ? "calc(" + S.videoDragOffset + "px + " + height + "px)"
                : "calc(" + S.videoDragOffset + "px - " + height + "px)";
            return ' style="transform:translate3d(0,' + offset + ',0);transition:' + (settling ? "transform 190ms cubic-bezier(0.2,0.82,0.2,1)" : "none") + ';will-change:transform;pointer-events:none"';
        }
        return ' style="transform:translate3d(0,' + S.videoDragOffset + 'px,0);transition:' + (settling ? "transform 190ms cubic-bezier(0.2,0.82,0.2,1)" : "none") + ';will-change:transform"';
    }
    function renderVideoDetail() {
        var container = el("xhs-screen-video");
        var note = selectedNote();
        if (!container || !note) return;
        var previewNote = S.videoDragDirection ? getSiblingVideo(S.videoDragDirection) : null;
        var html = '<header class="cp-xhs-video-detail-topbar">'
            + '<button type="button" data-action="video-back" aria-label="返回">' + icon("chevronLeft", 26, 2) + '</button>'
            + '<button type="button" aria-label="更多视频"><span class="cp-xhs-video-stack-icon" aria-hidden="true"></span></button>'
            + '<div class="cp-xhs-video-topbar-spacer"></div>'
            + '<button type="button" aria-label="搜索">' + icon("search", 22, 2.2) + '</button>'
            + '<button type="button" aria-label="分享" data-action="detail-share" data-note-id="' + esc(note.id) + '">' + icon("share", 23, 2) + '</button>'
            + '</header>';
        if (previewNote) html += renderVideoMovingLayer(previewNote, videoStyleAttrs(), true);
        html += renderVideoMovingLayer(note, videoStyleAttrs(), false);
        html += '<footer class="cp-xhs-video-actions xhs-video-actions">'
            + '<button type="button" class="cp-xhs-video-input xhs-video-input-button" data-action="video-comments-open">说点什么...</button>'
            + '<button type="button" class="cp-xhs-video-action ' + (note.liked ? "is-active" : "") + '" data-action="detail-like" data-note-id="' + esc(note.id) + '" aria-label="点赞">'
            + icon("heart", 24, 2.1, note.liked) + '<span>' + formatCount(note.likeCount) + '</span></button>'
            + '<button type="button" class="cp-xhs-video-action ' + (note.saved ? "is-active" : "") + '" data-action="detail-save" data-note-id="' + esc(note.id) + '" aria-label="收藏">'
            + icon("bookmark", 24, 2.1, note.saved) + '<span>' + formatCount(note.saveCount) + '</span></button>'
            + '<button type="button" class="cp-xhs-video-action" data-action="video-comments-open" aria-label="评论">'
            + icon("comment", 24, 2.1) + '<span>' + formatCount(note.commentCount) + '</span></button>'
            + '</footer>';
        if (S.videoCommentsOpen) {
            var expanded = commentComposerExpanded();
            html += '<div class="cp-xhs-video-comments-backdrop">'
                + '<section class="cp-xhs-video-comments-sheet xhs-video-comments-sheet">'
                + '<div class="cp-xhs-video-comments-handle" aria-hidden="true"></div>'
                + '<header><strong>评论 ' + formatCount(note.commentCount) + '</strong>'
                + '<button type="button" data-action="video-comments-close" aria-label="关闭评论">×</button></header>'
                + '<div class="cp-xhs-comment-list xhs-video-comment-list">'
                + renderCommentList(note.comments)
                + renderLoadMoreButton(note)
                + '</div>'
                + '<div class="xhs-video-comment-composer ' + (expanded ? "is-expanded" : "") + '">'
                + (S.replyTarget && S.replyTarget.noteId === note.id ? renderReplyTargetBlock("") : "")
                + '<div class="xhs-comment-input-row">'
                + '<textarea data-field="comment-draft" placeholder="' + (S.replyTarget ? "写回复" : "写评论") + '" rows="' + (expanded ? 3 : 1) + '">' + esc(S.commentDraft) + '</textarea>'
                + (!expanded
                    ? '<button type="button" data-action="comment-send"' + (S.busy !== "idle" || !S.commentDraft.trim() ? " disabled" : "") + '>'
                        + (S.busy === "comment-reply" || S.busy === "mention-reply" ? '<span class="cp-spin"></span>' : "") + '发送</button>'
                    : "")
                + '</div>'
                + (expanded ? renderCommentToolbar() : "")
                + '</div></section></div>';
        }
        container.innerHTML = html;
        if (!S.captionMeasured) scheduleCaptionMeasure();
    }
    function scheduleCaptionMeasure() {
        if (S.captionMeasureRaf) cancelAnimationFrame(S.captionMeasureRaf);
        S.captionMeasureRaf = requestAnimationFrame(function () {
            S.captionMeasureRaf = null;
            measureVideoCaption();
        });
    }
    function measureVideoCaption() {
        var note = selectedNote();
        if (!note || note.type !== "video") return;
        var caption = note.body;
        S.captionMeasured = true;
        if (!caption) {
            S.videoCaptionCanExpand = false;
            S.collapsedVideoCaption = "";
            return;
        }
        if (S.videoCaptionExpanded) return;
        var measure = el("xhs-video-caption-measure");
        if (!measure) return;
        var computedStyle = window.getComputedStyle(measure);
        var lineHeight = Number.parseFloat(computedStyle.lineHeight) || 19.6;
        var maxHeight = lineHeight * 3 + 1;
        measure.textContent = caption;
        if (measure.scrollHeight <= maxHeight) {
            S.videoCaptionCanExpand = false;
            S.collapsedVideoCaption = caption;
            return;
        }
        var left = 0, right = caption.length, best = "";
        while (left <= right) {
            var middle = Math.floor((left + right) / 2);
            var candidate = caption.slice(0, middle).replace(/\s+$/, "");
            measure.textContent = candidate + "...  展开";
            if (measure.scrollHeight <= maxHeight) {
                best = candidate;
                left = middle + 1;
            } else {
                right = middle - 1;
            }
        }
        S.videoCaptionCanExpand = true;
        S.collapsedVideoCaption = best.slice(0, Math.max(0, best.length - 1)).replace(/\s+$/, "").replace(/\[[^\[\]]*$/, "");
        renderVideoDetail();
    }

    // ============================================================
    // 渲染：笔记详情页
    // ============================================================
    function renderDetailPage() {
        var container = el("xhs-screen-detail");
        var note = selectedNote();
        if (!container || !note) return;
        var account = makeAccountFromNote(note);
        var following = isFollowingAccount(account);
        var expanded = commentComposerExpanded();
        var dismissLayer = el("xhs-comment-dismiss-layer");
        if (dismissLayer) dismissLayer.style.display = (expanded && S.imageViewerIndex == null) ? "" : "none";
        var html = '<div class="cp-xhs-note-detail-header">'
            + '<button type="button" class="cp-xhs-detail-back" data-action="detail-back" aria-label="返回">' + icon("chevronLeft", 24, 2.1) + '</button>'
            + '<div class="cp-xhs-detail-author-info">'
            + avatarHtml("cp-xhs-detail-avatar", getNoteAvatar(note), note.authorName)
            + '<span class="cp-xhs-detail-name">' + esc(note.authorName) + '</span></div>'
            + (account
                ? '<button type="button" class="cp-xhs-detail-follow ' + (following ? "is-following" : "") + '" data-action="detail-follow" data-note-id="' + esc(note.id) + '">'
                    + (following ? "已关注" : "关注") + '</button>'
                : "")
            + '<button type="button" class="cp-xhs-detail-share" aria-label="分享" data-action="detail-share" data-note-id="' + esc(note.id) + '">' + icon("shareArrow", 24, 1.9) + '</button>'
            + '</div>'
            + '<article class="cp-xhs-note-detail xhs-note-detail-page">'
            + '<div class="xhs-note-detail-media">' + renderNoteImageInner(note, { detail: true }) + '</div>'
            + '<div class="cp-xhs-note-detail-card">'
            + '<h3>' + renderXhsRichText(note.title, "xiaohongshu", "block") + '</h3>'
            + '<p class="cp-xhs-note-detail-body">' + renderXhsRichText(note.body, "xiaohongshu", "block") + '</p>'
            + (note.mentions && note.mentions.length
                ? '<div class="xhs-note-detail-mentions">' + note.mentions.map(function (m) { return '<span>@' + esc(m.name || m.id) + '</span>'; }).join("") + '</div>'
                : "")
            + (note.location
                ? '<div class="xhs-note-detail-location"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg><span>' + esc(note.location) + '</span></div>'
                : "")
            + (note.tags.length
                ? '<div class="cp-xhs-note-detail-tags">' + note.tags.map(function (tag) { return '<em>#' + esc(tag) + '</em>'; }).join("") + '</div>'
                : "")
            + '<div class="xhs-note-detail-meta-row">'
            + '<div class="cp-xhs-note-detail-time">' + esc(formatTime(note.createdAt)) + '</div>'
            + '</div></div>'
            + '<div class="cp-xhs-comment-section xhs-detail-comment-section">'
            + renderCommentPromptRow()
            + '<div class="cp-xhs-comment-list">'
            + renderCommentList(note.comments)
            + renderLoadMoreButton(note)
            + '</div></div></article>'
            + '<div class="cp-xhs-detail-bottom-bar xhs-detail-bottom-bar ' + (expanded ? "is-expanded " + (S.commentEmojiOpen ? "is-emoji-open" : "") : "") + '">'
            + (expanded
                ? renderDetailComposerSheetBody(note)
                : '<div class="xhs-detail-comment-stack">'
                    + '<div class="cp-xhs-input-box xhs-detail-input-box">'
                    + icon("pencil", 16, 2)
                    + '<textarea data-field="comment-draft" placeholder="' + (S.replyTarget ? "写回复" : "说点什么...") + '" rows="1">' + esc(S.commentDraft) + '</textarea>'
                    + '</div></div>'
                    + (S.commentDraft.trim()
                        ? '<button type="button" class="xhs-detail-send-btn" data-action="comment-send"' + (S.busy !== "idle" ? " disabled" : "") + '>'
                            + (S.busy === "comment-reply" || S.busy === "mention-reply" ? '<span class="cp-spin"></span>' : "发送") + '</button>'
                        : "")
                    + '<div class="cp-xhs-action-icons">'
                    + '<button type="button" class="cp-xhs-action-btn ' + (note.liked ? "is-liked" : "") + '" data-action="detail-like" data-note-id="' + esc(note.id) + '" aria-label="点赞">'
                    + icon("xhsHeart", 25, 1.95, note.liked) + '<span>' + formatCount(note.likeCount) + '</span></button>'
                    + '<button type="button" class="cp-xhs-action-btn ' + (note.saved ? "is-saved" : "") + '" data-action="detail-save" data-note-id="' + esc(note.id) + '" aria-label="收藏">'
                    + icon("xhsStar", 25, 1.95, note.saved) + '<span>' + formatCount(note.saveCount) + '</span></button>'
                    + '<button type="button" class="cp-xhs-action-btn" data-action="comment-prompt-focus" aria-label="评论">'
                    + icon("xhsComment", 25, 1.95) + '<span>' + formatCount(note.commentCount) + '</span></button>'
                    + '</div>')
            + '</div>';
        html += renderDetailImageViewer(note);
        var prevScrollTop = container.scrollTop;
        var sameNote = container.dataset && container.dataset.noteId === note.id;
        container.innerHTML = html;
        if (container.dataset) container.dataset.noteId = note.id;
        if (sameNote) container.scrollTop = prevScrollTop;
        else container.scrollTop = 0;
        bindDetailImageCarousel(container);
    }
    function bindDetailImageCarousel(container) {
        var track = container.querySelector(".xhs-note-images-scroll");
        if (!track) return;
        var counter = container.querySelector(".xhs-note-images-counter");
        var dots = Array.prototype.slice.call(container.querySelectorAll(".xhs-note-images-dots i"));
        var total = dots.length || track.children.length;
        track.addEventListener("scroll", function () {
            var width = track.clientWidth || 1;
            var index = Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / width)));
            if (counter) counter.textContent = (index + 1) + "/" + total;
            dots.forEach(function (dot, i) { dot.classList.toggle("is-active", i === index); });
        }, { passive: true });
    }

    // ============================================================
    // 渲染：消息面板 / 私信
    // ============================================================
    function renderMessagesPane() {
        var pane = el("xhs-pane-messages");
        if (!pane) return;
        pane.className = "cp-xhs-panel cp-xhs-message-page " + (S.messagePanel ? "xhs-message-detail-page" : "xhs-message-page");
        if (S.messagePanel) {
            var notifications = selectedMessageNotifications();
            var label = selectedMessagePanelLabel();
            pane.innerHTML = '<div class="xhs-message-detail-list">'
                + (S.messagePanel === "follow"
                    ? '<div class="xhs-follow-growth-summary"><span>近 7 天新增</span><strong>' + esc(formatCount(recentXhsFollowerGain(7))) + '</strong><span>位粉丝</span></div>'
                    : "")
                + (notifications.length === 0
                    ? '<div class="cp-xhs-mini-empty">暂无' + esc(label) + '通知</div>'
                    : notifications.map(function (notice, index) {
                        return '<button type="button" class="xhs-message-detail-card"'
                            + (notice.noteId ? ' data-action="open-note" data-note-id="' + esc(notice.noteId) + '"' : "") + '>'
                            + avatarHtml("xhs-message-detail-avatar cp-xhs-thread-avatar--tone-" + ((index % 6) + 1), getNotificationAvatar(notice.actorName, notice.id), notice.actorName)
                            + '<div class="xhs-message-detail-copy"><div>'
                            + '<strong>' + esc(notificationActorLabel(notice)) + '</strong>'
                            + (notice.type === "follow" ? "<em>你的粉丝</em>" : "")
                            + '</div><span>' + esc(formatNotificationAction(notice)) + ' <time>' + esc(formatTime(notice.createdAt)) + '</time></span>'
                            + (notice.type === "comment"
                                ? '<p>' + bilingualHtml(formatNotificationPreview(notice), "xiaohongshu", "inline") + '</p>'
                                : "")
                            + (notice.type === "follow" && notice.sourceNoteTitle
                                ? '<p class="xhs-follow-note-source">来自《' + esc(notice.sourceNoteTitle) + '》</p>'
                                : "")
                            + '</div>'
                            + '<div class="xhs-message-detail-thumb">' + renderNotificationThumbnail(notice) + '</div>'
                            + '</button>';
                    }).join(""))
                + '</div>';
            return;
        }
        var panels = [
            { id: "engagement", label: "点赞和收藏", count: engagementUnreadCount(), tone: "heart", glyph: "heart" },
            { id: "follow", label: "新增关注", count: followUnreadCount(), tone: "follow", glyph: "user" },
            { id: "comment", label: "评论", count: commentUnreadCount(), tone: "chat", glyph: "chat" }
        ];
        var userGlyph = '<path d="M12 11.2a4.55 4.55 0 1 0 0-9.1 4.55 4.55 0 0 0 0 9.1ZM4.15 21.06c0-4.13 3.52-7.48 7.85-7.48s7.85 3.35 7.85 7.48c0 .54-.39.99-.92 1.07-2.12.31-4.43.47-6.93.47s-4.81-.16-6.93-.47a1.08 1.08 0 0 1-.92-1.07Z"/>';
        var overview = panels.map(function (panel) {
            return '<button type="button" class="cp-xhs-overview-card" data-action="overview-open" data-panel="' + panel.id + '">'
                + '<div class="cp-xhs-overview-icon-wrapper">'
                + '<div class="cp-xhs-overview-icon cp-xhs-overview-icon--' + panel.tone + '">'
                + overviewGlyph(panel.glyph) + '</div>'
                + (panel.count > 0 ? '<span class="cp-xhs-overview-badge">' + esc(formatBadgeCount(panel.count)) + '</span>' : "")
                + '</div><span>' + esc(panel.label) + '</span></button>';
        }).join("");
        var threads = dmThreads();
        var threadList = threads.length === 0
            ? '<div class="cp-xhs-mini-empty">暂无私信</div>'
            : threads.map(function (thread, index) {
                return '<button type="button" class="cp-xhs-thread-card" data-action="dm-open" data-thread-id="' + esc(thread.id) + '">'
                    + avatarHtml("cp-xhs-thread-avatar cp-xhs-thread-avatar--tone-" + ((index % 6) + 1), getNotificationAvatar(thread.actorName, thread.id), thread.actorName)
                    + '<div class="cp-xhs-thread-meta">'
                    + '<div class="cp-xhs-thread-text">'
                    + '<span class="cp-xhs-thread-name">' + esc(thread.actorName) + '</span>'
                    + '<span class="cp-xhs-thread-preview">' + esc(getXhsPlainText(thread.latest.text)) + '</span>'
                    + '</div>'
                    + '<div class="cp-xhs-thread-status">'
                    + '<time class="cp-xhs-thread-time">' + esc(formatTime(thread.latest.createdAt)) + '</time>'
                    + (thread.unreadCount > 0
                        ? '<span class="cp-xhs-thread-unread-badge">' + esc(formatBadgeCount(thread.unreadCount)) + '</span>'
                        : '<span class="cp-xhs-thread-spacer"></span>')
                    + '</div></div></button>';
            }).join("");
        pane.innerHTML = '<div class="cp-xhs-message-overview">' + overview + '</div>'
            + '<div class="xhs-message-section-title"><strong>私信</strong>'
            + (threads.length > 0 ? '<span>' + threads.length + ' 个对话</span>' : "")
            + '</div>'
            + '<div class="cp-xhs-thread-list">' + threadList + '</div>';
    }
    function renderDmThread() {
        var container = el("xhs-screen-dm");
        var thread = selectedDmThread();
        if (!container || !thread) return;
        var messagesHtml = thread.notifications.map(function (notice, index) {
            var previous = thread.notifications[index - 1];
            var showTime = !previous || formatTime(previous.createdAt) !== formatTime(notice.createdAt);
            var outgoing = notice.direction === "outgoing";
            return '<div class="cp-xhs-chat-message-block">'
                + (showTime ? '<time class="cp-xhs-chat-time">' + esc(formatTime(notice.createdAt)) + '</time>' : "")
                + '<div class="cp-xhs-chat-row ' + (outgoing ? "is-outgoing" : "is-incoming") + '">'
                + (!outgoing ? avatarHtml("cp-xhs-chat-avatar", getNotificationAvatar(notice.actorName, notice.id), notice.actorName) : "")
                + '<div class="cp-xhs-chat-content"><p>' + bilingualHtml(notice.text, "xiaohongshu", "inline") + '</p></div>'
                + (outgoing ? avatarHtml("cp-xhs-chat-avatar cp-xhs-chat-avatar--me", userAvatar(), S.state.profile.nickname) : "")
                + '</div></div>';
        }).join("");
        var html = '<header class="cp-xhs-thread-appbar">'
            + '<button type="button" class="cp-xhs-thread-nav-button" data-action="dm-back" aria-label="返回消息">' + icon("chevronLeft", 26, 2.4) + '</button>'
            + '<div class="cp-xhs-thread-title-block">'
            + avatarHtml("cp-xhs-thread-avatar cp-xhs-thread-avatar--header", getNotificationAvatar(thread.actorName, thread.id), thread.actorName)
            + '<strong>' + esc(thread.actorName) + '</strong></div>'
            + '<button type="button" class="cp-xhs-thread-nav-button" aria-label="更多">' + icon("more", 27, 2.4) + '</button>'
            + '</header>'
            + '<div class="cp-xhs-thread-messages"><div class="cp-xhs-chat-stack">' + messagesHtml + '</div></div>'
            + '<div class="cp-xhs-thread-composer">'
            + (S.dmEmojiOpen
                ? '<div class="xhs-dm-emoji-panel">'
                    + XHS_DM_EMOJIS.map(function (emoji) {
                        return '<button type="button" data-action="dm-emoji" data-emoji="' + esc(emoji) + '">' + emoji + '</button>';
                    }).join("")
                    + '</div>'
                : "")
            + '<div class="cp-xhs-thread-inputbar">'
            + '<button type="button" aria-label="表情" class="' + (S.dmEmojiOpen ? "is-active" : "") + '" data-action="dm-emoji-toggle">' + icon("smile", 24, 1.8) + '</button>'
            + '<input class="cp-xhs-thread-input-field" data-field="dm-draft" value="' + esc(S.dmDraft) + '" placeholder="发消息..." />'
            + '<button type="button" class="xhs-dm-generate-btn" aria-label="生成回复"' + (S.busy !== "idle" ? " disabled" : "") + ' data-action="dm-generate">'
            + (S.busy === "dm-reply" ? '<span class="cp-spin"></span>' : icon("sparkles", 22, 1.8)) + '</button>'
            + '<button type="button" aria-label="发送"' + (S.busy !== "idle" || !S.dmDraft.trim() ? " disabled" : "") + ' data-action="dm-send">'
            + icon("send", 22, 1.8) + '</button>'
            + '</div></div>';
        container.innerHTML = html;
        var stack = container.querySelector(".cp-xhs-thread-messages");
        if (stack) stack.scrollTop = stack.scrollHeight;
    }

    // ============================================================
    // 渲染：主页 / 附近 / 我的主页
    // ============================================================
    var XHS_FEED_PAGE_SIZE = 6;
    var XHS_FEED_MORE_STEP = 4;
    function feedPagedNotes(key, notes) {
        if (!S.feedVisible) S.feedVisible = {};
        var sig = notes.length + "|" + (notes[0] ? notes[0].id : "");
        var st = S.feedVisible[key];
        if (!st || st.sig !== sig) st = S.feedVisible[key] = { sig: sig, count: XHS_FEED_PAGE_SIZE };
        return { notes: notes.slice(0, st.count), hasMore: notes.length > st.count };
    }
    function feedLoadMore(tab) {
        var key = tab === "video" ? "nearby" : "home";
        var notes = key === "nearby" ? nearbyNotes() : activeHomeNotes();
        if (!S.feedVisible || !S.feedVisible[key]) return false;
        var st = S.feedVisible[key];
        if (st.count >= notes.length) return false;
        st.count = Math.min(notes.length, st.count + XHS_FEED_MORE_STEP);
        return true;
    }
    function renderHomePane() {
        var pane = el("xhs-pane-home");
        if (!pane) return;
        var paged = feedPagedNotes("home", activeHomeNotes());
        pane.innerHTML = renderWaterfall(splitColumns(paged.notes), { showGenerateButton: true, hideCharacterTextImages: true });
    }
    function renderVideoPane() {
        var pane = el("xhs-pane-video");
        if (!pane) return;
        var paged = feedPagedNotes("nearby", nearbyNotes());
        pane.innerHTML = renderWaterfall(splitColumns(paged.notes), { showGenerateButton: true });
    }
    function renderProfilePane() {
        var pane = el("xhs-pane-profile");
        if (!pane) return;
        var profile = S.state.profile;
        var stats = profileStats();
        var coverImage = profileCoverImage();
        var coverStyle = coverImage
            ? ' style="background-image:linear-gradient(180deg, rgba(0,0,0,0.34), rgba(0,0,0,0.54)), url(' + esc(coverImage) + ')"'
            : "";
        var html = '<div class="cp-xhs-profile-topbar ' + (S.profileTopbarVisible ? "is-visible" : "") + '">'
            + '<button type="button" class="cp-xhs-profile-menu" data-action="profile-menu-open" aria-label="菜单">' + icon("menu", 24, 2.1) + '</button>'
            + '<div class="cp-xhs-profile-topbar-actions">'
            + '<button type="button" class="cp-xhs-profile-edit-home" data-action="profile-edit-open" aria-label="编辑主页">' + icon("pencil", 15, 2) + '<span>编辑主页</span></button>'
            + '<button type="button" class="cp-xhs-profile-scan" data-action="profile-scan" aria-label="扫一扫">' + icon("scan", 24, 1.9) + '</button>'
            + '<button type="button" class="cp-xhs-profile-share" data-action="profile-share" aria-label="分享主页">' + icon("shareArrow", 23, 1.9) + '</button>'
            + '</div>'
            + '</div>'
            + '<div class="cp-xhs-profile-hero">'
            + '<button type="button" class="cp-xhs-profile-cover"' + coverStyle + ' aria-label="更换主页背景图" data-action="cover-change"></button>'
            + '<div class="cp-xhs-profile-main">'
            + '<div class="cp-xhs-profile-avatar-wrap">'
            + avatarHtml("cp-xhs-profile-avatar", userAvatar(), profile.nickname)
            + '</div>'
            + '<div class="cp-xhs-profile-meta">'
            + '<h3>' + esc(profile.nickname) + icon("chevronDown", 16, 2.3) + '</h3>'
            + '<span class="cp-xhs-profile-handle">小红书号：' + esc(profile.handle) + '<i class="cp-xhs-profile-qr" aria-hidden="true">' + icon("qr", 13, 1.8) + '</i></span>'
            + '<span>IP：' + esc(profile.ipLocation) + '</span>'
            + '</div></div>'
            + '<div class="cp-xhs-profile-stats">'
            + '<button type="button" data-action="profile-list-open" data-list="following"><strong>' + formatCount(stats.followingCount) + '</strong><span>关注</span></button>'
            + '<button type="button" data-action="profile-list-open" data-list="followers"><strong>' + formatCount(stats.followerCount) + '</strong><span>粉丝</span></button>'
            + '<div><strong>' + formatCount(stats.likedAndSavedCount) + '</strong><span>获赞与收藏</span></div>'
            + '</div>'
            + '<div class="cp-xhs-profile-bio">'
            + '<p>' + esc(profile.signature) + '</p>'
            + '</div>'
            + '<div class="cp-xhs-profile-tags">'
            + '<em class="' + getGenderClassName(profile.gender) + '">' + esc(profile.gender || "♀") + '</em>'
            + '<span>中国</span>'
            + '</div>'
            + '<div class="cp-xhs-profile-tools">'
            + '<button type="button" data-action="profile-list-open" data-list="history"><span class="cp-xhs-profile-tool-title">' + icon("clock", 15, 1.9) + '<strong>浏览记录</strong></span><span>看过的笔记</span></button>'
            + '<button type="button" data-action="profile-tool" data-tool="tools"><span class="cp-xhs-profile-tool-title">' + icon("codeTool", 15, 1.9) + '<strong>小工具</strong></span><span>查看使用过的小工具</span></button>'
            + '<button type="button" data-action="profile-tool" data-tool="groups"><span class="cp-xhs-profile-tool-title">' + icon("users", 15, 1.9) + '<strong>群聊</strong></span><span>查看详情</span></button>'
            + '</div></div>'
            + '<div class="cp-xhs-profile-content">'
            + '<div class="cp-xhs-profile-tabs">'
            + PROFILE_TABS.map(function (tab) {
                return '<button type="button" class="' + (S.profileTab === tab.id ? "is-active" : "") + '" data-action="profile-tab" data-tab="' + tab.id + '">' + esc(tab.label) + '</button>';
            }).join("")
            + icon("search", 20, 1.55)
            + '</div>'
            + (S.profileTab === "comments" ? renderMyCommentsPane() : renderWaterfall(splitColumns(profileNotes()), {}))
            + '</div>';
        pane.innerHTML = html;
    }
    function renderProfileDrawer() {
        var backdrop = el("xhs-profile-drawer");
        if (!backdrop) return;
        var panel = el("xhs-profile-drawer-panel");
        if (!S.profileMenuOpen) {
            backdrop.style.display = "none";
            if (panel) panel.innerHTML = "";
            return;
        }
        backdrop.style.display = "";
        if (!panel) return;
        var profile = S.state.profile;
        panel.innerHTML = '<div class="xhs-profile-drawer-head">'
            + avatarHtml("xhs-profile-drawer-avatar", userAvatar(), profile.nickname)
            + '<div><strong>' + esc(profile.nickname) + '</strong><span>小红书号：' + esc(profile.handle) + '</span></div>'
            + '</div>'
            + '<nav class="xhs-profile-drawer-list">'
            + '<button type="button" data-action="profile-tool" data-tool="scan">' + icon("scan", 20, 1.8) + '<span>扫一扫</span></button>'
            + '<button type="button" data-action="profile-tool" data-tool="discover-people">' + icon("users", 20, 1.8) + '<span>发现好友</span></button>'
            + '<button type="button" data-action="profile-menu-history">' + icon("clock", 20, 1.8) + '<span>浏览记录</span></button>'
            + '<button type="button" data-action="profile-tool" data-tool="help">' + icon("help", 20, 1.8) + '<span>帮助与客服</span></button>'
            + '<button type="button" data-action="profile-menu-settings">' + icon("gear", 20, 1.8) + '<span>设置</span></button>'
            + '</nav>';
    }
    function shareProfile() {
        var profile = (S.state && S.state.profile) || {};
        var text = (profile.nickname || "我的小红书主页") + " 小红书号：" + (profile.handle || "");
        try {
            if (navigator && typeof navigator.share === "function") {
                navigator.share({ title: profile.nickname || "小红书主页", text: text }).catch(function () { });
                return;
            }
            if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                navigator.clipboard.writeText(text).catch(function () { });
            }
        } catch (err) { /* ignore */ }
        notice("已复制主页信息");
    }
    function renderMyCommentsPane() {
        var entries = myCommentEntries();
        if (!entries.length) return '<div class="cp-xhs-status"><p>暂无评论</p></div>';
        return '<div class="xhs-my-comment-list">' + entries.map(function (entry) {
            var note = entry.note;
            var comment = entry.comment;
            return '<button type="button" class="xhs-my-comment-item" data-action="open-note" data-note-id="' + esc(note.id) + '">'
                + '<div class="xhs-my-comment-quote"><span>' + esc(note.authorName) + '</span>：' + esc(note.title) + '</div>'
                + '<div class="xhs-my-comment-text">' + (comment.replyTo ? '<em>回复 ' + esc(comment.replyTo) + '：</em>' : '') + esc(comment.text) + '</div>'
                + '<time>' + esc(formatTime(comment.createdAt)) + '</time>'
                + '</button>';
        }).join("") + '</div>';
    }
    function renderProfileListSheet() {
        var sheet = el("xhs-profile-list-sheet");
        if (!sheet) return;
        var list = S.profilePanel;
        if (!list) {
            sheet.classList.remove("is-fullscreen");
            sheet.innerHTML = "";
            return;
        }
        var title = list === "following" ? "关注" : list === "followers" ? "粉丝" : "浏览记录";
        var isFullPage = list === "following" || list === "followers";
        sheet.classList.toggle("is-fullscreen", isFullPage);
        var body = "";
        var headerHtml = "";
        if (isFullPage) {
            refreshXhsCharacters();
            var accounts = list === "following" ? S.state.socialGraph.following : S.state.socialGraph.followers;
            body = accounts.length ? '<div class="xhs-profile-people-list">' + accounts.map(function (account) {
                var isCharacter = account.type === "character";
                var character = isCharacter ? findCharacterById(account.id) : null;
                var displayName = character ? (resolveCharacterXiaohongshuDisplayName(character) || account.name) : account.name;
                var avatar = isCharacter ? (getNoteAvatar({ source: "character", authorId: account.id, authorName: displayName, id: account.id }) || "") : "";
                var sourceLabel = account.sourceNoteTitle ? " · 来自《" + String(account.sourceNoteTitle).slice(0, 12) + (String(account.sourceNoteTitle).length > 12 ? "…" : "") + "》" : "";
                var inner = avatarHtml("xhs-profile-people-avatar", avatar, displayName)
                    + '<div class="xhs-profile-people-info"><strong>' + esc(displayName) + '</strong><span>' + esc((isCharacter ? "角色" : "路人") + sourceLabel) + '</span></div>';
                if (character) {
                    return '<button type="button" class="xhs-profile-people-item is-clickable" data-action="character-profile-open" data-character-id="' + esc(account.id) + '">'
                        + inner
                        + '<span class="xhs-profile-people-arrow" aria-hidden="true">' + icon("chevronRight", 17, 2) + '</span>'
                        + '</button>';
                }
                return '<div class="xhs-profile-people-item">' + inner + '</div>';
            }).join("") + '</div>' : '<div class="xhs-profile-list-empty">暂无' + title + '</div>';
            body = '<div class="xhs-profile-list-scroll">' + body + '</div>';
            headerHtml = '<header class="xhs-profile-list-header">'
                + '<button type="button" class="xhs-profile-list-back" data-action="profile-list-close" aria-label="返回">' + icon("chevronLeft", 24, 2.2) + '</button>'
                + '<strong>' + title + '</strong>'
                + '<span class="xhs-profile-list-total">' + accounts.length + '</span>'
                + '</header>';
        } else {
            var notes = profileHistoryNotes();
            body = notes.length ? '<div class="xhs-profile-history-list">' + notes.map(function (note) {
                return '<button type="button" class="xhs-profile-history-item" data-action="open-note" data-note-id="' + esc(note.id) + '">'
                    + '<div class="xhs-profile-history-thumb">' + renderNoteImageInner(note, { coverOnly: true, hideTextImageDescription: true }) + '</div>'
                    + '<div class="xhs-profile-history-info"><strong>' + esc(note.title) + '</strong><span>' + esc(note.authorName) + ' · ' + esc(formatTime(note.createdAt)) + '</span></div>'
                    + '</button>';
            }).join("") + '</div>' : '<div class="xhs-profile-list-empty">暂无浏览记录</div>';
            headerHtml = '<header class="xhs-profile-list-header"><strong>' + title + '</strong>'
                + '<button type="button" class="xhs-sheet-close-btn" data-action="profile-list-close" aria-label="关闭">×</button></header>';
        }
        sheet.innerHTML = headerHtml + '<div class="xhs-profile-list-body">' + body + '</div>';
    }

    // ============================================================
    // 角色个人主页（资料取自微信角色档案，帖子来自独立存档）
    // ============================================================
    function characterProfileText(value) {
        if (Array.isArray(value)) {
            return value.map(function (item) { return String(item || "").trim(); }).filter(Boolean).join("、");
        }
        return String(value || "").trim();
    }
    function getCharacterXhsHandle(character, displayName) {
        var seed = xhsStringHash(String(character.id || "") + "|" + String(displayName || ""));
        return String(100000000 + (seed % 899999999));
    }
    function seededCharacterStat(character, displayName, key, min, max) {
        var seed = xhsStringHash(String(character.id || "") + "|" + String(displayName || "") + "|" + key);
        return min + (seed % (max - min + 1));
    }
    function getCharacterProfileStats(character, displayName, posts) {
        var tier = typeof getXiaohongshuCharacterHeatTier === "function"
            ? getXiaohongshuCharacterHeatTier(character)
            : "ordinary";
        var ranges = {
            superstar: { followers: [680000, 2680000], following: [12, 96] },
            celebrity: { followers: [120000, 760000], following: [24, 180] },
            influencer: { followers: [12000, 86000], following: [42, 320] },
            ordinary: { followers: [86, 680], following: [36, 280] }
        };
        var range = ranges[tier] || ranges.ordinary;
        var likedAndSaved = (posts || []).reduce(function (total, note) {
            return total + (Number(note.likeCount) || 0) + (Number(note.saveCount) || 0);
        }, 0);
        return {
            followers: seededCharacterStat(character, displayName, "followers", range.followers[0], range.followers[1]),
            following: seededCharacterStat(character, displayName, "following", range.following[0], range.following[1]),
            likedAndSaved: likedAndSaved
        };
    }
    function syncCharacterTopbarVisibility(page) {
        if (!page) return;
        var bar = page.querySelector(".xhs-char-topbar");
        if (bar) bar.classList.toggle("is-visible", page.scrollTop > 140);
    }
    function renderCharacterProfilePage() {
        var page = el("xhs-character-page");
        if (!page) return;
        var character = S.characterProfileId ? findCharacterById(S.characterProfileId) : null;
        var shouldShow = Boolean(character) && !S.selectedNoteId && !S.selectedDmThreadId;
        if (!shouldShow) {
            if (page.style.display !== "none" && page.innerHTML) {
                S.characterProfileScrollTop = page.scrollTop || 0;
            }
            page.style.display = "none";
            page.innerHTML = "";
            return;
        }
        var savedScroll = page.style.display !== "none" ? (page.scrollTop || 0) : (S.characterProfileScrollTop || 0);
        var profile = character.profile || {};
        var displayName = resolveCharacterXiaohongshuDisplayName(character)
            || characterProfileText(character.name || character.remarkName || character.realName) || "角色";
        var roleName = characterProfileText(character.name || character.remarkName || character.realName) || displayName;
        var quote = characterProfileText(profile.quote) || "这个人很神秘，什么都没有留下。";
        var avatar = getNoteAvatar({ source: "character", authorId: character.id, authorName: displayName, id: character.id });
        var posts = getArchivedCharacterNotes(character.id);
        var stats = getCharacterProfileStats(character, displayName, posts);
        var isFollowing = S.state.socialGraph.following.some(function (account) {
            return account && account.type === "character" && account.id === character.id;
        });
        var isMutual = isFollowing && characterFollowerIds().has(character.id);
        var followLabel = isMutual ? "互相关注" : (isFollowing ? "已关注" : "关注");
        var coverTones = ["rose", "amber", "violet", "teal"];
        var coverTone = coverTones[xhsStringHash(String(character.id || "") + "|" + displayName) % coverTones.length];
        var coverStyle = character.avatar
            ? ' style="background-image:linear-gradient(180deg, rgba(18,18,24,0.42) 0%, rgba(18,18,24,0.72) 58%, rgba(15,16,20,0.92) 100%), url(' + esc(character.avatar) + ')"'
            : "";
        var postsHtml = posts.length
            ? renderWaterfall(splitColumns(posts), {})
            : '<div class="xhs-char-empty">还没有发布笔记</div>';
        var html = '<div class="xhs-char-topbar">'
            + '<button type="button" data-action="character-profile-back" aria-label="返回">' + icon("chevronLeft", 22, 2.2) + '</button>'
            + '<strong>' + esc(displayName) + '</strong>'
            + '</div>'
            + '<div class="xhs-char-hero" data-tone="' + coverTone + '">'
            + '<div class="xhs-char-cover xhs-char-tone-' + coverTone + '"' + coverStyle + '></div>'
            + '<div class="xhs-char-main">'
            + '<div class="xhs-char-avatar-wrap">'
            + avatarHtml("xhs-char-avatar", avatar, displayName)
            + '</div>'
            + '<div class="xhs-char-meta">'
            + '<h3 class="xhs-char-name">' + esc(displayName) + '</h3>'
            + '<span class="xhs-char-role">角色昵称：' + esc(roleName) + '</span>'
            + '<span class="xhs-char-handle">小红书号：' + esc(getCharacterXhsHandle(character, displayName)) + '</span>'
            + '</div></div>'
            + '<div class="xhs-char-bio">'
            + '<p class="xhs-char-quote">' + esc(quote) + '</p>'
            + '</div>'
            + '<div class="xhs-char-actions">'
            + '<div class="xhs-char-stats">'
            + '<div><strong>' + formatCount(stats.following) + '</strong><span>关注</span></div>'
            + '<div><strong>' + formatCount(stats.followers) + '</strong><span>粉丝</span></div>'
            + '<div><strong>' + formatCount(stats.likedAndSaved) + '</strong><span>获赞与收藏</span></div>'
            + '</div>'
            + '<button type="button" class="xhs-char-follow-btn' + (isFollowing ? " is-following" : "") + '" data-action="character-profile-follow" data-character-id="' + esc(character.id) + '">' + followLabel + '</button>'
            + '</div>'
            + '</div>'
            + '<div class="xhs-char-content">'
            + '<div class="xhs-char-tabs"><span>笔记</span><em>' + posts.length + '</em></div>'
            + postsHtml
            + '</div>';
        page.style.display = "block";
        page.innerHTML = html;
        page.scrollTop = savedScroll;
        S.characterProfileScrollTop = savedScroll;
        syncCharacterTopbarVisibility(page);
    }
    function openCharacterProfile(characterId) {
        var character = findCharacterById(characterId);
        if (!character) {
            notice("角色不存在或已被删除");
            return;
        }
        S.characterProfileBackPanel = S.profilePanel || S.characterProfileBackPanel || null;
        S.profilePanel = null;
        S.characterProfileId = character.id;
        S.characterProfileScrollTop = 0;
        refresh();
        var page = el("xhs-character-page");
        if (page) {
            page.scrollTop = 0;
            syncCharacterTopbarVisibility(page);
        }
    }
    function closeCharacterProfile() {
        if (!S.characterProfileId) return;
        S.characterProfileId = null;
        S.characterProfileScrollTop = 0;
        var backPanel = S.characterProfileBackPanel;
        S.characterProfileBackPanel = null;
        if (backPanel) S.profilePanel = backPanel;
        refresh();
    }
    function toggleCharacterProfileFollow(characterId) {
        var character = findCharacterById(characterId);
        if (!character) return;
        var following = S.state.socialGraph.following.slice();
        var key = accountKey({ type: "character", id: character.id });
        var index = following.findIndex(function (account) { return accountKey(account) === key; });
        var wasFollowing = index >= 0;
        if (wasFollowing) following.splice(index, 1);
        else following.unshift(makeCharacterAccount(character));
        persist(Object.assign({}, S.state, {
            socialGraph: Object.assign({}, S.state.socialGraph, { following: following }),
            profile: Object.assign({}, S.state.profile, {
                followingCount: following.length,
                followerCount: S.state.socialGraph.followers.length
            })
        }));
        notice(wasFollowing ? "已取消关注" : "已关注");
        refreshAfterStateChange();
    }

    // ============================================================
    // 渲染：弹层（发布 / 设置 / 编辑资料 / 确认）
    // ============================================================
    var XHS_IMAGE_FILTER_OPTIONS = [
        { id: "none", label: "原图" }, { id: "warm", label: "暖调" }, { id: "mono", label: "黑白" },
        { id: "vintage", label: "复古" }, { id: "fresh", label: "清新" }, { id: "cool", label: "冷调" }
    ];
    var XHS_IMAGE_CROP_OPTIONS = [
        { id: "original", label: "原图" }, { id: "1:1", label: "1:1" }, { id: "3:4", label: "3:4" }, { id: "4:3", label: "4:3" }, { id: "4:5", label: "4:5" }
    ];
    function draftTagSuggestions(draft) {
        var source = ((draft.title || "") + " " + (draft.body || "")).trim();
        var existing = S.tagInput.split(/[,，、#\s]+/).filter(Boolean);
        var pool = ["日常", "分享", "记录", "美食", "旅行", "穿搭", "拍照", "周末", "治愈", "探店", "好物", "心情", "风景", "OOTD"];
        source.split(/[,，。！？!?、#\s\n]+/).forEach(function (part) {
            var cleaned = part.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "");
            if (cleaned.length >= 2 && cleaned.length <= 8) pool.unshift(cleaned);
            else if (cleaned.length > 8) {
                for (var i = 0; i + 4 <= Math.min(cleaned.length, 16); i += 4) pool.unshift(cleaned.slice(i, i + 4));
            }
        });
        var out = [];
        pool.forEach(function (tag) {
            if (!tag || existing.indexOf(tag) >= 0 || out.indexOf(tag) >= 0) return;
            out.push(tag);
        });
        return out.slice(0, 6);
    }
    function renderPublishSheet() {
        var sheet = el("xhs-publish-sheet");
        if (!sheet) return;
        var drafts = Array.isArray(S.state.publishDrafts) ? S.state.publishDrafts : [];
        if (S.publishDraftsOpen) {
            sheet.innerHTML = '<header><strong>草稿箱</strong>'
                + '<div class="xhs-publish-header-actions">'
                + '<button type="button" class="xhs-publish-draft-back" data-action="publish-drafts-close">返回编辑</button>'
                + '<button type="button" class="xhs-sheet-close-btn" data-action="publish-close" aria-label="关闭">×</button></div></header>'
                + '<div class="xhs-publish-drafts-list">'
                + (drafts.length ? drafts.map(function (draft) {
                    var summary = (draft.title || draft.body || "").trim().slice(0, 26) || "未命名草稿";
                    return '<div class="xhs-publish-draft-item" data-draft-id="' + esc(draft.id) + '">'
                        + '<div class="xhs-publish-draft-info"><strong>' + esc(summary) + '</strong>'
                        + '<span>' + (draft.type === "video" ? "视频" : "图文") + (draft.images && draft.images.length ? " · " + draft.images.length + " 图" : "") + ' · ' + esc(formatTime(draft.createdAt)) + '</span></div>'
                        + '<div class="xhs-publish-draft-actions">'
                        + '<button type="button" data-action="publish-draft-load" data-id="' + esc(draft.id) + '">继续编辑</button>'
                        + '<button type="button" data-action="publish-draft-delete" data-id="' + esc(draft.id) + '">删除</button>'
                        + '</div></div>';
                }).join("") : '<div class="xhs-publish-drafts-empty">暂无草稿</div>')
                + '</div>';
            return;
        }
        var type = S.draft.type === "video" ? "video" : "post";
        var images = Array.isArray(S.draft.images) ? S.draft.images : [];
        var image = S.draft.image || {};
        var left = "";
        if (type === "video") {
            left = '<div class="xhs-publish-video-area">'
                + (S.draft.videoDataUrl
                    ? '<video class="xhs-publish-video-preview" src="' + esc(S.draft.videoDataUrl) + '" controls playsinline></video>'
                    : '<div class="xhs-publish-video-placeholder">' + icon("imagePlus", 42, 1.5) + '<span>上传视频</span><small>本地保存，最多 1.5MB</small></div>')
                + '<div class="xhs-placeholder-actions">'
                + '<button type="button" data-action="publish-pick-video">' + (S.draft.videoDataUrl ? "更换视频" : "选择视频") + '</button>'
                + (S.draft.videoDataUrl ? '<button type="button" data-action="publish-remove-video">移除</button>' : "")
                + '</div>'
                + '<textarea class="xhs-publish-video-desc" data-field="draft-video-desc" rows="3" maxlength="300">' + esc(S.draft.videoDescription || "") + '</textarea>'
                + '</div>';
        } else if (images.length > 0) {
            left = '<div class="xhs-publish-images">'
                + images.map(function (item, index) {
                    var filter = normalizeXiaohongshuNoteImageFilter(item.filter);
                    var crop = normalizeXiaohongshuNoteCrop(item.crop);
                    var filterLabel = (XHS_IMAGE_FILTER_OPTIONS.find(function (o) { return o.id === filter; }) || {}).label || "原图";
                    var cropLabel = (XHS_IMAGE_CROP_OPTIONS.find(function (o) { return o.id === crop; }) || {}).label || "原图";
                    return '<div class="xhs-publish-image-row" data-index="' + index + '">'
                        + '<div class="xhs-publish-image-thumb"><img src="' + esc(item.dataUrl) + '" alt="" class="' + imageEffectClass(filter, crop) + '" />'
                        + '<button type="button" class="xhs-publish-image-remove" data-action="publish-remove-image" data-index="' + index + '" aria-label="移除图片">×</button></div>'
                        + '<div class="xhs-publish-image-tools">'
                        + '<button type="button" class="xhs-publish-chip" data-action="publish-image-filter" data-index="' + index + '">滤镜 · ' + esc(filterLabel) + '</button>'
                        + '<button type="button" class="xhs-publish-chip" data-action="publish-image-crop" data-index="' + index + '">比例 · ' + esc(cropLabel) + '</button>'
                        + '</div>'
                        + '<textarea class="xhs-publish-image-desc" data-field="draft-image-desc" data-index="' + index + '" rows="3" maxlength="300">' + esc(item.description || "") + '</textarea>'
                        + '</div>';
                }).join("")
                + '</div>'
                + '<button type="button" class="xhs-publish-add-image-btn" data-action="publish-pick-image"'
                + (images.length >= XHS_MAX_PUBLISH_IMAGES ? " disabled" : "") + '>'
                + (images.length >= XHS_MAX_PUBLISH_IMAGES ? "已达 " + XHS_MAX_PUBLISH_IMAGES + " 张上限" : "继续添加图片（" + images.length + "/" + XHS_MAX_PUBLISH_IMAGES + "）") + '</button>';
        } else if (image.dataUrl) {
            left = '<div class="xhs-image-upload-area is-image-preview" data-action="publish-pick-image">'
                + '<img src="' + esc(image.dataUrl) + '" alt="Preview" class="xhs-publish-preview-img" /></div>'
                + '<button type="button" class="xhs-upload-change-btn" data-action="publish-cancel-image">取消并重新选择</button>';
        } else if (image.description !== undefined) {
            left = '<div class="xhs-image-upload-area is-text-mode"><div class="xhs-text-image-preview">'
                + esc(image.description && image.description.trim() ? image.description : "在此区域下方输入描述\n即可生成文字图片")
                + '</div></div>'
                + '<div class="xhs-publish-field"><label>文字图片内容</label>'
                + '<textarea data-field="draft-image-desc" placeholder="输入文字描述...">' + esc(image.description || "") + '</textarea></div>'
                + '<button type="button" class="xhs-upload-change-btn" data-action="publish-cancel-image">取消并重新选择</button>';
        } else {
            left = '<div class="xhs-image-upload-area"><div class="xhs-publish-placeholder">'
                + icon("imagePlus", 42, 1.5)
                + '<span>上传图片</span>'
                + '<small>可多选，最多 ' + XHS_MAX_PUBLISH_IMAGES + ' 张</small>'
                + '<div class="xhs-placeholder-actions">'
                + '<button type="button" data-action="publish-pick-image">上传图片</button>'
                + '<button type="button" data-action="publish-image-desc">描述图片</button>'
                + '</div></div></div>';
        }
        var suggestions = draftTagSuggestions(S.draft);
        var selectedMentions = Array.isArray(S.draft.mentionIds) ? S.draft.mentionIds : [];
        var mentionCharacters = (S.characters || []).slice(0, 24);
        var canSubmit = S.busy === "idle" && (S.draft.title.trim() || S.draft.body.trim());
        sheet.innerHTML = '<header><strong>发布新笔记</strong>'
            + '<div class="xhs-publish-header-actions">'
            + '<button type="button" class="xhs-publish-draft-btn" data-action="publish-save-draft">存草稿</button>'
            + '<button type="button" class="xhs-publish-draft-btn" data-action="publish-drafts-open">草稿箱' + (drafts.length ? '(' + drafts.length + ')' : '') + '</button>'
            + '<button type="button" class="xhs-sheet-close-btn" data-action="publish-close" aria-label="关闭">×</button></div></header>'
            + '<div class="xhs-publish-type-tabs">'
            + '<button type="button" class="' + (type === "post" ? "is-active" : "") + '" data-action="publish-type" data-type="post">图文</button>'
            + '<button type="button" class="' + (type === "video" ? "is-active" : "") + '" data-action="publish-type" data-type="video">视频</button>'
            + '</div>'
            + '<div class="xhs-publish-content">'
            + '<div class="xhs-publish-left">' + left + '</div>'
            + '<div class="xhs-publish-right">'
            + '<input class="xhs-publish-title-input" data-field="draft-title" placeholder="填写标题会有更多赞哦~" value="' + esc(S.draft.title) + '" />'
            + '<textarea class="xhs-publish-body-input" data-field="draft-body" placeholder="添加正文，和大家分享你的见闻...">' + esc(S.draft.body) + '</textarea>'
            + '<div class="xhs-publish-tag-input"><span>#</span>'
            + '<input data-field="draft-tags" value="' + esc(S.tagInput) + '" placeholder="添加标签，用空格或逗号分隔" /></div>'
            + (suggestions.length ? '<div class="xhs-publish-suggestions">' + suggestions.map(function (tag) {
                return '<button type="button" class="xhs-publish-suggestion" data-action="publish-add-tag" data-tag="' + esc(tag) + '">#' + esc(tag) + '</button>';
            }).join("") + '</div>' : "")
            + '<div class="xhs-publish-location-row">'
            + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>'
            + '<input data-field="draft-location" maxlength="30" placeholder="添加地点" value="' + esc(S.draft.location || "") + '" /></div>'
            + (mentionCharacters.length ? '<div class="xhs-publish-mentions"><span class="xhs-publish-mentions-label">@ 提及角色</span>'
                + '<div class="xhs-publish-mention-chips">' + mentionCharacters.map(function (character) {
                    var name = resolveCharacterXiaohongshuDisplayName(character) || character.name || "角色";
                    var active = selectedMentions.indexOf(character.id) >= 0;
                    return '<button type="button" class="' + (active ? "is-active" : "") + '" data-action="publish-toggle-mention" data-id="' + esc(character.id) + '">@' + esc(name) + '</button>';
                }).join("") + '</div></div>' : "")
            + '<div class="xhs-publish-actions">'
            + '<button type="button" class="xhs-publish-submit-btn" data-action="publish-submit"' + (canSubmit ? "" : " disabled") + '>'
            + (S.busy === "publish" ? '<span class="cp-spin"></span>' : icon("send", 18, 2))
            + (type === "video" ? '发布视频' : '发布笔记') + '</button>'
            + '</div></div></div>';
    }
    // 日间 / 夜间主题：把 xhs-theme-dark 挂到 #xiaohongshu-screen 上，整页与所有弹层一起切换
    function applyXhsTheme(theme) {
        var screen = el("xiaohongshu-screen");
        if (!screen) return;
        var isDark = theme === "dark";
        screen.classList.toggle("xhs-theme-dark", isDark);
        screen.classList.toggle("xhs-theme-light", !isDark);
        screen.setAttribute("data-xhs-theme", isDark ? "dark" : "light");
    }
    // 设置：全屏整页（从「我的」右上角 ··· 进入）。同一类设置收进一张分组卡，点标题折叠 / 展开。
    var SETTINGS_GROUP_DEFS = [
        { id: "account", title: "账号热度", icon: "sparkles" },
        { id: "preference", title: "偏好设置", icon: "sparkles" },
        { id: "feedcount", title: "生成数量", icon: "pencil" },
        { id: "follow", title: "关注角色", icon: "users" },
        { id: "interaction", title: "角色互动", icon: "sparkles" },
        { id: "translation", title: "双语翻译", icon: "globe" },
        { id: "participants", title: "参与角色", icon: "users" },
        { id: "prompts", title: "提示词", icon: "pencil" }
    ];
    function renderSettingsLibraryCardHtml() {
        var items = Array.isArray(S.imageLibrary) ? S.imageLibrary : [];
        var count = items.length;
        var thumbs = items.map(function (item) {
            return '<div class="xhs-settings-library-item">'
                + '<img src="' + esc(item.dataUrl) + '" alt="" />'
                + '<button type="button" class="xhs-settings-library-remove" data-action="settings-library-remove" data-id="' + esc(item.id) + '" aria-label="删除图片">×</button>'
                + '</div>';
        }).join("");
        var isOpen = Boolean(S.expandedSettingGroups && S.expandedSettingGroups.library);
        return '<div class="xhs-settings-card xhs-settings-group xhs-settings-library-card' + (isOpen ? " is-open" : "") + '">'
            + '<button type="button" class="xhs-settings-group-head xhs-settings-library-head" data-action="settings-group-toggle" data-group="library" aria-expanded="' + (isOpen ? "true" : "false") + '">'
            + '<span class="xhs-settings-row-icon xhs-settings-group-icon">' + icon("imagePlus", 22, 1.7) + '</span>'
            + '<span class="xhs-settings-group-titles"><strong class="xhs-settings-library-title">图片库</strong></span>'
            + '<span class="xhs-settings-group-summary xhs-settings-library-count">' + count + '/' + XHS_IMAGE_LIBRARY_MAX + '</span>'
            + '<span class="xhs-settings-group-chevron">' + icon("chevronRight", 18, 2) + '</span>'
            + '</button>'
            + '<div class="xhs-settings-group-collapse"' + (isOpen ? "" : " inert") + '>'
            + '<div class="xhs-settings-group-body xhs-settings-library-body">'
            + '<div class="xhs-settings-library-toolbar">'
            + '<button type="button" class="xhs-settings-library-upload" data-action="settings-library-pick">上传图片</button>'
            + '</div>'
            + '<div class="xhs-settings-library-grid' + (count === 0 ? " is-empty" : "") + '">'
            + (count > 0 ? thumbs : '<div class="xhs-settings-library-empty">暂无图片</div>')
            + '</div>'
            + '</div>'
            + '</div>'
            + '</div>';
    }
    function renderSettingsPage() {
        var page = el("xhs-settings-page");
        if (!page) return;
        var draft = S.settingsDraft;
        if (!S.settingsOpen || !draft) {
            page.style.display = "none";
            page.innerHTML = "";
            return;
        }
        var prevScroll = 0;
        var prevScroller = el("xhs-settings-scroll");
        if (page.style.display !== "none" && prevScroller) prevScroll = prevScroller.scrollTop;

        var currentTheme = draft.theme === "dark" ? "dark" : "light";
        var themeCardHtml = '<div class="xhs-settings-card xhs-settings-theme-card">'
            + '<span class="xhs-settings-row-icon">' + icon(currentTheme === "dark" ? "moon" : "sparkles", 22, 1.7) + '</span>'
            + '<strong class="xhs-settings-theme-title">主题模式</strong>'
            + '<div class="xhs-settings-theme-switch" role="group" aria-label="主题模式">'
            + '<button type="button" class="' + (currentTheme === "light" ? "is-active" : "") + '" data-action="settings-theme" data-theme="light" aria-pressed="' + (currentTheme === "light" ? "true" : "false") + '">日间</button>'
            + '<button type="button" class="' + (currentTheme === "dark" ? "is-active" : "") + '" data-action="settings-theme" data-theme="dark" aria-pressed="' + (currentTheme === "dark" ? "true" : "false") + '">夜间</button>'
            + '</div></div>';
        var libraryCardHtml = renderSettingsLibraryCardHtml();

        var prompts = [
            { key: "npcIdentityGuardPrompt", label: "NPC身份保护", value: draft.npcIdentityGuardPrompt != null ? draft.npcIdentityGuardPrompt : DEFAULT_XIAOHONGSHU_SETTINGS.npcIdentityGuardPrompt },
            { key: "npcFeedPrompt", label: "帖子生成", value: draft.npcFeedPrompt },
            { key: "npcUserPostReactionPrompt", label: "评论用户帖子", value: draft.npcUserPostReactionPrompt },
            { key: "npcCommentReplyPrompt", label: "回复用户评论", value: draft.npcCommentReplyPrompt },
            { key: "npcMoreCommentsPrompt", label: "加载更多评论", value: draft.npcMoreCommentsPrompt != null ? draft.npcMoreCommentsPrompt : "" },
            { key: "npcDmReplyPrompt", label: "回复私信", value: draft.npcDmReplyPrompt != null ? draft.npcDmReplyPrompt : "" },
            { key: "bilingualTranslationPrompt", label: "双语翻译", value: draft.bilingualTranslationPrompt || DEFAULT_XIAOHONGSHU_SETTINGS.bilingualTranslationPrompt }
        ];
        var toggleRow = function (title, checked, key) {
            return '<div class="xhs-settings-toggle-row"><strong>' + title + '</strong>'
                + '<button type="button" class="xhs-toggle ' + (checked ? "is-checked" : "") + '" data-action="settings-toggle" data-key="' + key + '" aria-label="' + title + '" aria-pressed="' + (checked ? "true" : "false") + '"></button></div>';
        };
        var participants = S.characters.length === 0
            ? '<span class="xhs-settings-edit-participants-empty">暂无角色</span>'
            : S.characters.map(function (character) {
                var selected = draft.participantCharacterIds.indexOf(character.id) >= 0;
                return '<button type="button" class="' + (selected ? "is-selected" : "") + '" data-action="settings-participant" data-id="' + esc(character.id) + '" aria-pressed="' + (selected ? "true" : "false") + '">'
                    + '<span>' + (character.avatar ? '<img loading="lazy" decoding="async" src="' + esc(character.avatar) + '" alt="" />' : esc((character.name || "?").slice(0, 1))) + '</span>'
                    + '<em>' + esc(character.name) + '</em></button>';
            }).join("");
        var emojiAllowedIds = Array.isArray(draft.characterEmojiAllowedIds) ? draft.characterEmojiAllowedIds : [];
        var emojiAllowedSet = new Set(emojiAllowedIds);
        var emojiRows = S.characters.length === 0
            ? '<span class="xhs-settings-edit-participants-empty">暂无角色</span>'
            : S.characters.map(function (character) {
                var allowed = emojiAllowedSet.has(String(character.id));
                var displayName = resolveCharacterXiaohongshuDisplayName(character);
                return '<div class="xhs-settings-emoji-row" data-character-id="' + esc(character.id) + '">'
                    + '<span class="xhs-settings-follow-avatar">' + (character.avatar ? '<img loading="lazy" decoding="async" src="' + esc(character.avatar) + '" alt="" />' : esc((displayName || "?").slice(0, 1))) + '</span>'
                    + '<span class="xhs-settings-emoji-name">' + esc(displayName) + '</span>'
                    + '<button type="button" class="xhs-settings-emoji-check' + (allowed ? " is-checked" : "") + '" data-action="settings-character-emoji" data-id="' + esc(character.id) + '" role="checkbox" aria-checked="' + (allowed ? "true" : "false") + '" aria-label="' + esc(displayName) + ' 小红书表情">'
                    + '<span class="xhs-settings-emoji-box">' + (allowed ? '✓' : '') + '</span>'
                    + '<span>小红书表情</span></button>'
                    + '</div>';
            }).join("");
        var emojiBlock = '<div class="xhs-settings-emoji-block">'
            + '<div class="xhs-settings-follow-label">角色表情</div>'
            + '<div class="xhs-settings-emoji-list">' + emojiRows + '</div>'
            + '</div>';
        var probabilityValue = draft.sendToCharacterProbability;
        var probabilityShown = (probabilityValue === "" || probabilityValue == null) ? 0 : probabilityValue;
        var bilingualOn = draft.bilingualTranslationEnabled !== false;
        var collapseOn = draft.collapseBilingualTranslation !== false;
        var selectedCount = draft.participantCharacterIds.length;
        // 「关注角色」：和抖音一样，可以在这里关注角色；关注 / 互相关注的角色才会出现在首页「关注」页
        var followedChars = [];
        var otherChars = [];
        var followerIds = characterFollowerIds();
        var followingIds = followedCharacterIds();
        S.characters.forEach(function (character) {
            if (followerIds.has(character.id)) followedChars.push(character);
            else otherChars.push(character);
        });
        var followRow = function (character) {
            var displayName = resolveCharacterXiaohongshuDisplayName(character);
            var isFollowing = followingIds.has(character.id);
            var isFollower = followerIds.has(character.id);
            var label = isFollowing ? (isFollower ? "互相关注" : "已关注") : (isFollower ? "回关" : "关注");
            var stateClass = isFollowing ? (isFollower ? " is-mutual" : " is-following") : (isFollower ? " is-fans" : "");
            var charName = (character.realName || character.name || "").trim();
            var sub = charName && charName !== displayName ? "@" + charName : "微信角色";
            return '<div class="xhs-settings-follow-row" data-character-id="' + esc(character.id) + '">'
                + '<span class="xhs-settings-follow-avatar">' + (character.avatar ? '<img loading="lazy" decoding="async" src="' + esc(character.avatar) + '" alt="" />' : esc((displayName || "?").slice(0, 1))) + '</span>'
                + '<span class="xhs-settings-follow-titles"><strong>' + esc(displayName) + '</strong><em>' + esc(sub) + '</em></span>'
                + '<button type="button" class="xhs-settings-follow-btn' + stateClass + '" data-action="settings-follow-toggle" data-id="' + esc(character.id) + '" aria-pressed="' + (isFollowing ? "true" : "false") + '">' + label + '</button>'
                + '</div>';
        };
        var followBody = S.characters.length === 0
            ? '<span class="xhs-settings-edit-participants-empty">暂无角色</span>'
            : (followedChars.length > 0 ? '<div class="xhs-settings-follow-label">粉丝</div>' + followedChars.map(followRow).join("") : "")
                + (otherChars.length > 0 ? (followedChars.length > 0 ? '<div class="xhs-settings-follow-label">其他角色</div>' : "") + otherChars.map(followRow).join("") : "");
        var followedCharacterCount = S.characters.filter(function (character) { return followingIds.has(character.id); }).length;

        // 「账号热度」：博主身份 + 点赞区间 + 路人评论条数区间（收藏数按点赞数自动派生）
        var fame = normalizeXiaohongshuFame(draft.fame);
        var fameNumberInput = function (id, field, label, value, max) {
            return '<div class="xhs-settings-fame-cell">'
                + '<label class="xhs-settings-field-label" for="' + id + '">' + label + '</label>'
                + '<input id="' + id + '" class="xhs-profile-edit-pill xhs-settings-number-input xhs-settings-fame-input" type="number" min="0" max="' + max + '" step="1" inputmode="numeric" data-field="' + field + '" value="' + esc(value === "" ? "" : value) + '" />'
                + '</div>';
        };
        var fameBody = '<div class="xhs-settings-fame">'
            + '<div class="xhs-settings-field">'
            + '<label class="xhs-settings-field-label" for="xhs-settings-fame-persona">我是什么样的博主</label>'
            + '<input id="xhs-settings-fame-persona" class="xhs-profile-edit-pill xhs-settings-fame-input" type="text" maxlength="60" data-field="settings-fame-persona" value="' + esc(fame.persona) + '" />'
            + '</div>'
            + '<div class="xhs-settings-fame-grid xhs-settings-fame-grid-2">'
            + fameNumberInput("xhs-settings-fame-likes-min", "settings-fame-likes-min", "点赞最少", fame.likesMin, 999999)
            + fameNumberInput("xhs-settings-fame-likes-max", "settings-fame-likes-max", "点赞最多", fame.likesMax, 999999)
            + fameNumberInput("xhs-settings-fame-comments-min", "settings-fame-comments-min", "路人评论最少", fame.commentMin, 30)
            + fameNumberInput("xhs-settings-fame-comments-max", "settings-fame-comments-max", "路人评论最多", fame.commentMax, 30)
            + '</div>'
            + '</div>';

        var preferenceText = draft.preferencePrompt != null ? String(draft.preferencePrompt) : "";
        var dislikedNotes = normalizeXiaohongshuDislikedNotes(draft.dislikedNotes);
        var dislikedHtml = '<div class="xhs-settings-disliked">'
            + '<div class="xhs-settings-field-label">不感兴趣</div>'
            + (dislikedNotes.length
                ? '<div class="xhs-settings-disliked-list">' + dislikedNotes.map(function (item) {
                    return '<div class="xhs-settings-disliked-row" data-dislike-id="' + esc(item.id) + '">'
                        + '<span class="xhs-settings-disliked-text"><strong>' + esc(item.title) + '</strong>'
                        + (item.summary ? '<em>' + esc(item.summary.slice(0, 42)) + '</em>' : '') + '</span>'
                        + '<button type="button" class="xhs-settings-disliked-remove" data-action="preference-dislike-remove" data-id="' + esc(item.id) + '" aria-label="移除">×</button>'
                        + '</div>';
                }).join("") + '</div>'
                : '<div class="xhs-settings-disliked-empty">暂无</div>')
            + '</div>';
        var preferenceBody = '<div class="xhs-settings-field">'
            + '<label class="xhs-settings-field-label" for="xhs-settings-preference-prompt">偏好提示词</label>'
            + '<textarea id="xhs-settings-preference-prompt" class="xhs-profile-edit-pill xhs-settings-preference-textarea" rows="4" maxlength="2000" data-field="settings-preference-prompt">' + esc(preferenceText) + '</textarea>'
            + dislikedHtml
            + '</div>';

        // 「生成数量」：发现页 / 视频页每次刷新生成几条（默认 6 条，可设 1~20 条）
        var discoverCount = normalizeXiaohongshuFeedCount(draft.discoverFeedCount, 6);
        var videoCount = normalizeXiaohongshuFeedCount(draft.videoFeedCount, 6);
        var feedCountInput = function (id, field, label, value) {
            return '<div class="xhs-settings-fame-cell">'
                + '<label class="xhs-settings-field-label" for="' + id + '">' + label + '</label>'
                + '<div class="xhs-settings-count-row">'
                + '<input id="' + id + '" class="xhs-profile-edit-pill xhs-settings-number-input xhs-settings-fame-input" type="number" min="1" max="20" step="1" inputmode="numeric" data-field="' + field + '" value="' + esc(String(value)) + '" />'
                + '<span class="xhs-settings-number-unit">条</span>'
                + '</div></div>';
        };
        var feedCountBody = '<div class="xhs-settings-fame-grid xhs-settings-feedcount-grid">'
            + feedCountInput("xhs-settings-discover-count", "settings-discover-count", "发现页每次刷新", discoverCount)
            + feedCountInput("xhs-settings-video-count", "settings-video-count", "视频页每次刷新", videoCount)
            + '</div>';

        var bodies = {
            account: fameBody,
            preference: preferenceBody,
            feedcount: feedCountBody,
            follow: '<div class="xhs-settings-follow-list">' + followBody + '</div>',
            interaction: '<div class="xhs-settings-field">'
                + '<label class="xhs-settings-field-label" for="xhs-settings-probability">发给角色的概率</label>'
                + '<div class="xhs-settings-number-row">'
                + '<input id="xhs-settings-probability" class="xhs-profile-edit-pill xhs-settings-number-input" type="number" min="0" max="100" inputmode="numeric" data-field="settings-probability" value="' + esc(probabilityValue) + '" />'
                + '<span class="xhs-settings-number-unit">%</span>'
                + '</div>'
                + '</div>',
            translation: '<div class="xhs-settings-toggle-list">'
                + toggleRow("双语翻译", bilingualOn, "bilingualTranslationEnabled")
                + toggleRow("折叠翻译", collapseOn, "collapseBilingualTranslation")
                + '</div>',
            participants: '<div class="xhs-settings-edit-participants">' + participants + '</div>' + emojiBlock,
            prompts: '<div class="xhs-settings-prompt-list">'
                + prompts.map(function (prompt) {
                    var isOpen = Boolean(S.expandedPrompts[prompt.key]);
                    return '<div class="xhs-settings-edit-prompt' + (isOpen ? " is-open" : "") + '">'
                        + '<button type="button" class="xhs-settings-edit-prompt-head" data-action="settings-prompt-toggle" data-key="' + prompt.key + '" aria-expanded="' + (isOpen ? "true" : "false") + '">'
                        + '<span>' + esc(prompt.label) + '</span>' + icon("chevronDown", 15, 2) + '</button>'
                        + (isOpen ? '<textarea class="xhs-profile-edit-pill xhs-settings-edit-prompt-textarea" data-prompt-key="' + prompt.key + '">' + esc(prompt.value) + '</textarea>' : "")
                        + '</div>';
                }).join("")
                + '</div>'
        };
        var fameSummaryParts = [];
        if (fame.likesMin !== "" || fame.likesMax !== "") {
            var summaryLikesMin = fame.likesMin !== "" ? fame.likesMin : fame.likesMax;
            var summaryLikesMax = fame.likesMax !== "" ? fame.likesMax : fame.likesMin;
            fameSummaryParts.push("赞 " + Math.min(Number(summaryLikesMin), Number(summaryLikesMax)) + "~" + Math.max(Number(summaryLikesMin), Number(summaryLikesMax)));
        }
        fameSummaryParts.push("评 " + Math.min(Number(fame.commentMin), Number(fame.commentMax)) + "~" + Math.max(Number(fame.commentMin), Number(fame.commentMax)));
        if (fameSummaryParts.length === 1 && !fame.persona) fameSummaryParts = [];
        var preferenceSummary = preferenceText.trim()
            ? (preferenceText.trim().length > 12 ? preferenceText.trim().slice(0, 12) + "…" : preferenceText.trim())
            : (dislikedNotes.length > 0 ? "不感兴趣 " + dislikedNotes.length : "未设置");
        var summaries = {
            account: formatXiaohongshuFameSummary(fame),
            preference: preferenceSummary,
            feedcount: "发现 " + discoverCount + " · 视频 " + videoCount,
            follow: followedCharacterCount > 0 ? "已关注 " + followedCharacterCount + " 位" : "未关注",
            interaction: probabilityShown + "%",
            translation: bilingualOn ? (collapseOn ? "已开启 · 默认折叠" : "已开启 · 默认展开") : "已关闭",
            participants: selectedCount > 0 ? "已选 " + selectedCount + " 位" : "未选择",
            prompts: prompts.length + " 项"
        };
        var SETTINGS_CARD_GROUPS = [
            ["account", "preference", "feedcount"],
            ["follow", "interaction", "participants"],
            ["translation", "prompts"]
        ];
        var renderGroupSection = function (group) {
            var isOpen = Boolean(S.expandedSettingGroups[group.id]);
            return '<section class="xhs-settings-group' + (isOpen ? " is-open" : "") + '" data-group="' + group.id + '">'
                + '<button type="button" class="xhs-settings-group-head" data-action="settings-group-toggle" data-group="' + group.id + '" aria-expanded="' + (isOpen ? "true" : "false") + '">'
                + '<span class="xhs-settings-group-icon">' + icon(group.icon, 22, 1.7) + '</span>'
                + '<span class="xhs-settings-group-titles"><strong>' + esc(group.title) + '</strong></span>'
                + '<span class="xhs-settings-group-summary">' + esc(summaries[group.id]) + '</span>'
                + '<span class="xhs-settings-group-chevron">' + icon("chevronRight", 18, 2) + '</span>'
                + '</button>'
                + '<div class="xhs-settings-group-collapse"' + (isOpen ? "" : " inert") + '><div class="xhs-settings-group-body">' + bodies[group.id] + '</div></div>'
                + '</section>';
        };
        var groupsHtml = SETTINGS_CARD_GROUPS.map(function (ids) {
            return '<div class="xhs-settings-card xhs-settings-group-card">'
                + ids.map(function (id) {
                    var def = SETTINGS_GROUP_DEFS.filter(function (g) { return g.id === id; })[0];
                    return def ? renderGroupSection(def) : "";
                }).join("")
                + '</div>';
        }).join("");
        page.innerHTML = '<header class="xhs-settings-nav">'
            + '<button type="button" class="xhs-settings-back" data-action="settings-close" aria-label="返回">' + icon("chevronLeft", 26, 2) + '</button>'
            + '<strong>设置</strong>'
            + '<button type="button" class="xhs-settings-save" data-action="settings-save">保存</button>'
            + '</header>'
            + '<div class="xhs-settings-scroll" id="xhs-settings-scroll">'
            + themeCardHtml
            + libraryCardHtml
            + groupsHtml
            + '</div>';
        page.style.display = "flex";
        var nextScroller = el("xhs-settings-scroll");
        if (nextScroller && prevScroll > 0) nextScroller.scrollTop = prevScroll;
    }
    function renderProfileSheet() {
        var sheet = el("xhs-profile-sheet");
        if (!sheet) return;
        var draft = S.profileDraft;
        if (!draft) { sheet.innerHTML = ""; return; }
        var genderActive = function (pattern) { return pattern.test(draft.gender || "") ? "is-active" : ""; };
        sheet.innerHTML = '<header class="xhs-profile-edit-header"><strong>编辑资料</strong>'
            + '<button type="button" class="xhs-sheet-close-btn" data-action="profile-close" aria-label="关闭">×</button></header>'
            + '<div class="xhs-profile-edit-body">'
            + '<div class="xhs-profile-edit-avatar-row">'
            + avatarHtml("xhs-profile-edit-avatar", draft.avatar || "", draft.nickname)
            + '<button type="button" class="xhs-profile-edit-avatar-btn" data-action="profile-pick-avatar">更换头像</button>'
            + (draft.avatar ? '<button type="button" class="xhs-profile-edit-avatar-clear" data-action="profile-clear-avatar">恢复默认</button>' : "")
            + '</div>'
            + '<div class="xhs-profile-edit-row-2">'
            + '<div class="xhs-profile-edit-field"><span class="xhs-profile-edit-section-title">NICKNAME <em>昵称</em></span>'
            + '<input class="xhs-profile-edit-pill" data-field="profile-nickname" value="' + esc(draft.nickname) + '" placeholder="给自己起个名字" /></div>'
            + '<div class="xhs-profile-edit-field"><span class="xhs-profile-edit-section-title">ID <em>小红书号</em></span>'
            + '<input class="xhs-profile-edit-pill" data-field="profile-handle" value="' + esc(draft.handle) + '" placeholder="未设置" /></div>'
            + '</div>'
            + '<div class="xhs-profile-edit-row-2">'
            + '<div class="xhs-profile-edit-field"><span class="xhs-profile-edit-section-title">GENDER <em>性别</em></span>'
            + '<div class="xhs-profile-edit-gender">'
            + '<button type="button" class="' + genderActive(/女|♀|female/i) + '" data-action="profile-gender" data-gender="♀" aria-label="女">♀</button>'
            + '<button type="button" class="' + genderActive(/男|♂|male/i) + '" data-action="profile-gender" data-gender="♂" aria-label="男">♂</button>'
            + '</div></div>'
            + '<div class="xhs-profile-edit-field"><span class="xhs-profile-edit-section-title">IP LOCATION <em>属地</em></span>'
            + '<input class="xhs-profile-edit-pill" data-field="profile-ip" value="' + esc(draft.ipLocation) + '" placeholder="北京" /></div>'
            + '</div>'
            + '<div class="xhs-profile-edit-field"><span class="xhs-profile-edit-section-title">SIGNATURE <em>签名</em></span>'
            + '<textarea class="xhs-profile-edit-pill xhs-profile-edit-bio" data-field="profile-signature" placeholder="说点什么...">' + esc(draft.signature) + '</textarea></div>'
            + '</div>'
            + '<footer class="xhs-profile-edit-footer">'
            + '<button type="button" class="xhs-profile-edit-footer-cancel" data-action="profile-close">关闭</button>'
            + '<button type="button" class="xhs-profile-edit-footer-save" data-action="profile-save">保存</button>'
            + '</footer>';
    }
    function renderConfirmSheet() {
        var sheet = el("xhs-confirm-sheet");
        if (!sheet) return;
        var html = "";
        // 弹窗右上角不再有关闭「×」按钮：只用底部「取消 / 确定」两个按钮（点遮罩空白处也可取消）
        if (S.deleteTarget) {
            var isNote = S.deleteTarget.type === "note";
            html = '<header><strong>' + (isNote ? "删除这篇笔记？" : "删除这条评论？") + '</strong></header>'
                + '<p>' + (isNote
                    ? '将删除《' + esc(S.deleteTarget.title) + '》，相关评论、消息和短期记忆事件也会一并清理。'
                    : '将删除 ' + esc(S.deleteTarget.comment.authorName) + ' 在《' + esc(S.deleteTarget.noteTitle) + '》下的评论，相关短期记忆事件也会一并清理。')
                + '</p>'
                + (!isNote ? '<blockquote>' + esc(S.deleteTarget.comment.text) + '</blockquote>' : "")
                + '<div class="xhs-confirm-actions">'
                + '<button type="button" data-action="confirm-close">取消</button>'
                + '<button type="button" class="xhs-confirm-delete-btn" data-action="confirm-delete">确认删除</button>'
                + '</div>';
        } else if (S.pendingFeedAction) {
            html = '<header><strong>清空首页、附近和视频内容？</strong></header>'
                + '<p>是否确定？</p>'
                + '<div class="xhs-confirm-actions">'
                + '<button type="button" data-action="confirm-close">取消</button>'
                + '<button type="button" class="xhs-confirm-delete-btn" data-action="confirm-feed">确定</button>'
                + '</div>';
        } else if (S.pendingGenerate) {
            var confirmContent = getGenerateConfirmContent(S.pendingGenerate);
            // 生成确认弹窗：默认只有居中的标题 + 取消 / 确定；信息流已满 20 条时额外显示一行「已满 20 条」提示
            html = '<header><strong>' + esc(confirmContent.title) + '</strong></header>'
                + (confirmContent.detail ? '<p class="xhs-confirm-detail">' + esc(confirmContent.detail) + '</p>' : "")
                + '<div class="xhs-confirm-actions">'
                + '<button type="button" data-action="confirm-close">取消</button>'
                + '<button type="button" class="xhs-confirm-primary-btn" data-action="confirm-generate">' + esc(confirmContent.confirmLabel) + '</button>'
                + '</div>';
        } else if (S.noteMenuNoteId) {
            var menuNote = findNote(S.noteMenuNoteId);
            html = '<header><strong>这篇笔记</strong></header>'
                + (menuNote ? '<p class="xhs-note-menu-title">《' + esc(menuNote.title || "未命名笔记") + '》</p>' : "")
                + '<div class="xhs-confirm-actions">'
                + '<button type="button" data-action="confirm-close">取消</button>'
                + '<button type="button" class="xhs-confirm-delete-btn" data-action="note-dislike">不感兴趣</button>'
                + '</div>';
        }
        sheet.classList.toggle("is-generate-confirm", !S.deleteTarget && !S.pendingFeedAction && !S.noteMenuNoteId && Boolean(S.pendingGenerate));
        sheet.innerHTML = html;
    }
    function renderModals() {
        var publishModal = el("xhs-modal-publish");
        if (publishModal) publishModal.style.display = S.composeOpen ? "" : "none";
        var profileModal = el("xhs-modal-profile");
        if (profileModal) profileModal.style.display = S.profileOpen ? "" : "none";
        var confirmModal = el("xhs-modal-confirm");
        if (confirmModal) confirmModal.style.display = (S.deleteTarget || S.pendingFeedAction || S.pendingGenerate || S.noteMenuNoteId) ? "" : "none";
        if (S.composeOpen) renderPublishSheet();
        if (S.profileOpen) renderProfileSheet();
        var listModal = el("xhs-modal-list");
        if (listModal) {
            listModal.style.display = S.profilePanel ? "" : "none";
            listModal.classList.toggle("is-fullscreen", S.profilePanel === "following" || S.profilePanel === "followers");
        }
        if (S.profilePanel) renderProfileListSheet();
        renderConfirmSheet();
        renderProfileDrawer();
        renderShareLayer();
    }

    // ============================================================
    // 渲染：总入口
    // ============================================================
    function renderScreens() {
        var dm = el("xhs-screen-dm");
        var video = el("xhs-screen-video");
        var detail = el("xhs-screen-detail");
        var main = el("xhs-screen-main");
        var showDm = Boolean(S.selectedDmThreadId);
        var note = selectedNote();
        var showVideo = Boolean(note && note.type === "video");
        var showDetail = Boolean(note && note.type !== "video");
        var dismissLayer = el("xhs-comment-dismiss-layer");
        if (dismissLayer) dismissLayer.style.display = (showDetail && commentComposerExpanded() && S.imageViewerIndex == null) ? "" : "none";
        var showMain = !showDm && !showVideo && !showDetail;
        if (dm) dm.style.display = showDm ? "" : "none";
        if (video) video.style.display = showVideo ? "" : "none";
        if (detail) detail.style.display = showDetail ? "" : "none";
        if (main) main.style.display = showMain ? "" : "none";
        if (showDm) renderDmThread();
        if (showVideo) renderVideoDetail();
        if (showDetail) renderDetailPage();
        if (showMain) {
            var panes = { home: el("xhs-pane-home"), video: el("xhs-pane-video"), messages: el("xhs-pane-messages"), profile: el("xhs-pane-profile") };
            Object.keys(panes).forEach(function (key) {
                if (panes[key]) panes[key].style.display = key === S.selectedTab ? "" : "none";
            });
            if (S.selectedTab === "home") renderHomePane();
            if (S.selectedTab === "video") renderVideoPane();
            if (S.selectedTab === "messages") renderMessagesPane();
            if (S.selectedTab === "profile") renderProfilePane();
        }
    }
    var renderScheduled = false;
    function scheduleRender() {
        if (renderScheduled) return;
        renderScheduled = true;
        requestAnimationFrame(function () {
            renderScheduled = false;
            refresh();
        });
    }
    function refresh() {
        applyXhsTheme(S.settingsOpen && S.settingsDraft ? S.settingsDraft.theme : (S.state && S.state.settings ? S.state.settings.theme : "light"));
        renderAppbar();
        renderBusy();
        renderScreens();
        renderTabbar();
        renderSettingsPage();
        renderModals();
        renderCharacterProfilePage();
    }
    function refreshAfterStateChange() {
        syncCharacterPostArchiveFromState();
        ensureImages();
        refresh();
    }

    // ============================================================
    // 交互：错误提示 / 忙碌状态
    // ============================================================
    function notice(message) {
        if (typeof showToast === "function") showToast(String(message || ""));
        else console.log("[Xiaohongshu]", message);
    }
    function handleGenerationError(err, title) {
        var message = err instanceof Error ? err.message : String(err);
        console.warn("[Xiaohongshu]", title, err);
        if (err instanceof XiaohongshuGenerationError && err.rawOutput) {
            console.warn("[Xiaohongshu] raw output:", err.rawOutput);
        }
        notice(title + "：" + message);
    }
    function setBusy(next, label) {
        var nextLabel = next === "idle" ? "" : String(label || "");
        if (S.busy === next && S.busyLabel === nextLabel) return;
        S.busy = next;
        S.busyLabel = nextLabel;
        if (next === "idle") {
            S.followGenProgress = null;
        }
        renderBusy();
        renderAppbar();
        renderTabbar();
        renderScreens();
        if (!S.composeOpen) return;
        if (next !== "publish") {
            var submit = el("xhs-publish-sheet") && el("xhs-publish-sheet").querySelector(".xhs-publish-submit-btn");
            if (submit) submit.disabled = true;
        }
    }

    // ============================================================
    // 交互：内容流
    // ============================================================
    function sanitizeGeneratedCoverTitle(value) {
        return String(value || "").replace(/[「」『』【】\[\]#*_~`]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);
    }
    function makeGeneratedCoverTitle(note) {
        var title = sanitizeGeneratedCoverTitle(note && note.coverTitle);
        if (title) return title;
        var fallback = sanitizeGeneratedCoverTitle(note && note.title);
        if (fallback) return fallback.slice(0, 14);
        return "今日分享";
    }
    // 给生成出来的图文帖子分配封面：文字封面（纯色底 + 吸睛大字标题）或图片封面（随机取图库图片）
    function decorateGeneratedNotes(notes) {
        var list = (Array.isArray(notes) ? notes : []).filter(Boolean);
        var posts = list.filter(function (note) {
            return note && note.type === "post" && !(Array.isArray(note.images) && note.images.length > 0);
        });
        list.forEach(function (note, index) {
            if (note && XHS_COVER_SHAPES.indexOf(note.coverShape) < 0) {
                note.coverShape = list.length > 1 ? XHS_COVER_SHAPES[index % XHS_COVER_SHAPES.length] : getNoteCoverShape(note);
            }
        });
        if (!posts.length) return notes;
        var library = (S.imageLibrary || []).filter(function (item) { return item && item.id && item.dataUrl; });
        posts.forEach(function (note) {
            var wanted = note.coverType === "image" ? "image" : (note.coverType === "text" ? "text" : (Math.random() < 0.5 ? "image" : "text"));
            note.coverType = library.length ? wanted : "text";
            note.libraryImageId = "";
            note.coverTitle = makeGeneratedCoverTitle(note);
            note.coverPalette = normalizeCoverPaletteKey(note.coverPalette)
                || XHS_TITLE_COVER_PALETTES[xhsStringHash(String(note.title || "") + String(note.id || "")) % XHS_TITLE_COVER_PALETTES.length];
        });
        // 一次生成多篇时保证两种封面都有：有的帖子用图库图片，有的不用
        if (library.length && posts.length >= 2) {
            var imageNotes = posts.filter(function (note) { return note.coverType === "image"; });
            if (imageNotes.length === 0) {
                posts[Math.floor(Math.random() * posts.length)].coverType = "image";
            } else if (imageNotes.length === posts.length) {
                posts[Math.floor(Math.random() * posts.length)].coverType = "text";
            }
        }
        var pool = library.slice();
        for (var i = pool.length - 1; i > 0; i -= 1) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        var poolIndex = 0;
        posts.forEach(function (note) {
            if (note.coverType === "image" && pool.length > 0) {
                note.libraryImageId = pool[poolIndex % pool.length].id;
                poolIndex += 1;
            } else {
                note.coverType = "text";
                note.libraryImageId = "";
            }
        });
        return notes;
    }
    async function generateNpcFeedState(baseState, activeSettings, scope) {
        var generated = await generateXiaohongshuNpcFeed(
            activeSettings,
            baseState.socialGraph.following.filter(function (account) { return account.type === "npc"; }),
            baseState.profile.ipLocation,
            baseState.profile.nickname,
            { scope: scope }
        );
        if (generated.length === 0) throw new Error("没有解析到小红书笔记。");
        if (scope) {
            generated = generated.filter(function (note) {
                if (scope === "discover") return note.type === "post" && note.feedScope !== "nearby";
                if (scope === "nearby") return note.type === "post" && note.feedScope === "nearby";
                if (scope === "video") return note.type === "video";
                return true;
            });
        }
        decorateGeneratedNotes(generated);
        return {
            generated: generated,
            state: saveXiaohongshuState(Object.assign({}, baseState, {
                notes: generated.concat(baseState.notes)
            }))
        };
    }
    // 关注页发帖：用角色自己发的 #发帖 内容创建笔记（作者 = 角色，小红书昵称 = 角色档案网名）
    function notifyXhsCharacterPostBanners(notes) {
        try {
            if (!window.MieSocialNotify || !Array.isArray(notes)) return;
            notes.slice(0, 2).forEach(function (note) {
                if (!note) return;
                var title = String(note.title || "").replace(/\s+/g, " ").trim();
                if (title.length > 22) title = title.slice(0, 22).replace(/[，。！？,.!?;；：:\s]+$/, "") + "…";
                var kind = note.type === "video" ? "视频" : "笔记";
                window.MieSocialNotify.show({
                    app: "xiaohongshu",
                    lead: note.authorName || "",
                    body: "发布了新" + kind + (title ? "：" + title : ""),
                    dedupeKey: "xhs-post-" + (note.id || Date.now())
                });
            });
        } catch (e) { /* 横幅异常不影响发帖 */ }
    }
    function createCharacterFollowPost(character, post) {
        var note = createCharacterPost(character, { post: post });
        if (!note) return null;
        note.feedScope = "follow";
        return note;
    }
    // 关注页刷新：只给「已关注 / 互相关注」的角色生成 TA 们自己的帖子。
    // 多个角色并行生成，每完成一个立刻落库刷新，不再等全部生成完才显示。
    async function generateFollowCharacterPostsState(baseState, activeSettings) {
        var followedIds = [];
        baseState.socialGraph.following.forEach(function (account) {
            if (account && account.type === "character" && account.id && followedIds.indexOf(account.id) < 0) followedIds.push(account.id);
        });
        if (followedIds.length === 0) throw new Error("还没有关注角色，请到「我的 → 设置 → 关注角色」里关注角色。");
        var characters = followedIds
            .map(function (characterId) { return S.characters.find(function (item) { return item.id === characterId; }); })
            .filter(Boolean);
        if (characters.length === 0) throw new Error("没有找到可生成笔记的关注角色。");
        var total = characters.length;
        var created = [];
        var lastError = null;
        var completed = 0;
        var bannerShown = 0;
        var nextIndex = 0;
        var concurrency = Math.min(3, total);
        var enrichChain = Promise.resolve();
        var updateProgress = function () {
            var label = "正在生成关注角色帖子 " + completed + "/" + total;
            S.followGenProgress = { done: completed, total: total };
            if (S.busyLabel === label) return;
            S.busyLabel = label;
            renderBusy();
        };
        var mergeEnrichedNote = function (enriched, baseNote) {
            if (!enriched || !baseNote || !S.state || !Array.isArray(S.state.notes)) return;
            var baseIds = {};
            (baseNote.comments || []).forEach(function (comment) { if (comment && comment.id) baseIds[comment.id] = true; });
            var addedComments = (enriched.comments || []).filter(function (comment) { return comment && comment.id && !baseIds[comment.id]; });
            if (!addedComments.length) return;
            var changed = false;
            var notes = S.state.notes.map(function (note) {
                if (!note || note.id !== enriched.id) return note;
                var currentComments = Array.isArray(note.comments) ? note.comments.slice() : [];
                var existingIds = {};
                currentComments.forEach(function (comment) { if (comment && comment.id) existingIds[comment.id] = true; });
                var fresh = addedComments.filter(function (comment) { return !existingIds[comment.id]; });
                if (!fresh.length) return note;
                changed = true;
                var mergedComments = currentComments.concat(fresh);
                return Object.assign({}, note, {
                    comments: mergedComments,
                    commentCount: Math.max(Number(note.commentCount) || 0, mergedComments.length),
                    likeCount: (Number(note.likeCount) || 0) + Math.max(0, (Number(enriched.likeCount) || 0) - (Number(baseNote.likeCount) || 0)),
                    saveCount: (Number(note.saveCount) || 0) + Math.max(0, (Number(enriched.saveCount) || 0) - (Number(baseNote.saveCount) || 0)),
                    recentLikeNames: Array.isArray(enriched.recentLikeNames) ? enriched.recentLikeNames : note.recentLikeNames,
                    recentSaveNames: Array.isArray(enriched.recentSaveNames) ? enriched.recentSaveNames : note.recentSaveNames,
                    updatedAt: enriched.updatedAt || note.updatedAt
                });
            });
            if (!changed) return;
            persist(Object.assign({}, S.state, { notes: notes }));
            refreshAfterStateChange();
        };
        var generateOne = async function (character) {
            var post = await generateXiaohongshuCharacterFollowPost(character.id, (S.state.notes || []).slice(0, 12), activeSettings);
            var note = post ? createCharacterFollowPost(character, post) : null;
            if (!note) throw new Error("没有生成到角色笔记。");
            persist(Object.assign({}, S.state, { notes: [note].concat(S.state.notes) }));
            refreshAfterStateChange();
            created.push(note);
            if (bannerShown < 2) {
                notifyXhsCharacterPostBanners([note]);
                bannerShown += 1;
            }
            // 同组角色互动按顺序后台补，一次只发一个同组互动请求，避免和发帖抢并发；不阻塞当前角色显示
            enrichChain = enrichChain.then(function () {
                return enrichCharacterPostWithSameGroup(note, character);
            }).then(function (enriched) {
                mergeEnrichedNote(enriched, note);
            }).catch(function (err) {
                console.warn("[Xiaohongshu] Same-group interaction failed:", character && character.name, err);
            });
            return note;
        };
        var generateWithRetry = async function (character) {
            try {
                return await generateOne(character);
            } catch (err) {
                console.warn("[Xiaohongshu] Character follow post failed, retrying once:", character && character.name, err);
                lastError = err;
                await new Promise(function (resolve) { setTimeout(resolve, 700); });
                return await generateOne(character);
            }
        };
        updateProgress();
        var worker = async function () {
            while (true) {
                var idx = nextIndex;
                nextIndex += 1;
                if (idx >= characters.length) return;
                var character = characters[idx];
                try {
                    await generateWithRetry(character);
                } catch (err) {
                    lastError = err;
                    console.warn("[Xiaohongshu] Character follow post failed:", character && character.name, err);
                } finally {
                    completed += 1;
                    updateProgress();
                }
            }
        };
        await Promise.all(Array.from({ length: concurrency }, function () { return worker(); }));
        if (created.length === 0) throw lastError || new Error("没有生成到关注角色的笔记。");
        return {
            generated: created,
            state: S.state
        };
    }
    async function generateCharacterActivityState(baseState, activeSettings, scope) {
        var ids = activeSettings.participantCharacterIds;
        var current = baseState;
        if (ids.length === 0) return current;
        var participants = ids
            .map(function (characterId) { return S.characters.find(function (item) { return item.id === characterId; }); })
            .filter(Boolean);
        var successCount = 0;
        var firstError = null;
        var bannerPosts = [];
        for (var index = 0; index < participants.length; index += 1) {
            var character = participants[index];
            var activity = null;
            try {
                activity = await generateXiaohongshuCharacterActivity(character.id, current.notes.slice(0, 30), activeSettings, scope);
            } catch (err) {
                if (!firstError) firstError = err;
                console.warn("[Xiaohongshu] Character activity failed:", character.name, err);
                continue;
            }
            if (!activity) continue;
            successCount += 1;
            var collectedNotifications = [];
            var updatedNotes = current.notes.map(function (note) {
                var related = activity.comments.filter(function (comment) {
                    if (comment.noteId !== note.id) return false;
                    // 微信「动态」同组限制：只有和帖子作者在同一群组的角色，才能去评论该角色的帖子
                    if (note.source === "character" && note.authorId !== character.id
                        && getXiaohongshuSameGroupCharIds(note.authorId).indexOf(character.id) < 0) return false;
                    return true;
                });
                if (related.length === 0) return note;
                var nextNote = note;
                related.forEach(function (parsed) {
                    if (!parsed.text || !parsed.text.trim()) return;
                    var result = applyCharacterActivityComment({
                        note: nextNote,
                        character: character,
                        text: parsed.text,
                        liked: parsed.liked,
                        saved: parsed.saved,
                        thread: parsed.thread
                    });
                    nextNote = result.note;
                    collectedNotifications.push.apply(collectedNotifications, result.notifications);
                    recordXiaohongshuCommentEvent({
                        characterId: character.id,
                        characterName: character.name,
                        note: note,
                        comment: result.mainComment,
                        liked: parsed.liked,
                        saved: parsed.saved
                    });
                    recordCharacterThreadCommentEvents(character, note, result.note, result.threadComments);
                });
                return nextNote;
            });
            var characterPost = createCharacterPost(character, activity);
            if (characterPost) {
                characterPost = await enrichCharacterPostWithSameGroup(characterPost, character);
                bannerPosts.push(characterPost);
                recordXiaohongshuPostEvent({
                    characterId: character.id,
                    characterName: character.name,
                    note: characterPost
                });
                recordCharacterThreadCommentEvents(character, characterPost, characterPost, characterPost.comments);
            }
            current = saveXiaohongshuState(Object.assign({}, current, {
                notes: characterPost ? [characterPost].concat(updatedNotes) : updatedNotes,
                notifications: collectedNotifications.length > 0
                    ? collectedNotifications.concat(current.notifications)
                    : current.notifications
            }));
            S.state = current;
            refresh();
        }
        if (successCount === 0 && firstError) {
            throw firstError instanceof Error ? firstError : new Error(String(firstError));
        }
        if (bannerPosts.length) notifyXhsCharacterPostBanners(bannerPosts);
        return current;
    }
    function isCharacterXiaohongshuAuthor(authorName, character, displayName) {
        var normalized = String(authorName || "").trim();
        if (!normalized) return false;
        return [displayName.trim(), character.name.trim()].filter(Boolean).indexOf(normalized) >= 0;
    }
    function createCharacterPost(character, activity) {
        if (!activity.post) return null;
        var now = new Date().toISOString();
        var displayName = resolveCharacterXiaohongshuDisplayName(character);
        var noteId = "xhs_char_note_" + character.id + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
        // 点赞数按角色人设（大明星 / 普通人）+ 内容是否有爆点来定，而不是照搬模型随便给的数字
        var post = applyXiaohongshuCharacterPostHeat(activity.post, character, noteId);
        // 角色之间只有被分到微信「动态」同一个群组的角色才能互动：非同一群组的其他角色评论一律丢弃
        var sameGroupCandidates = getXiaohongshuSameGroupCharacters(character.id);
        var sameGroupByName = new Map();
        sameGroupCandidates.forEach(function (candidate) {
            [resolveCharacterXiaohongshuDisplayName(candidate), candidate.realName, candidate.name].forEach(function (name) {
                var key = String(name || "").trim().toLowerCase();
                if (key) sameGroupByName.set(key, candidate);
            });
        });
        var otherCharacterNames = new Set();
        (S.characters || []).forEach(function (other) {
            if (!other || other.id === character.id) return;
            [resolveCharacterXiaohongshuDisplayName(other), other.realName, other.name].forEach(function (name) {
                var key = String(name || "").trim().toLowerCase();
                if (key && !sameGroupByName.has(key)) otherCharacterNames.add(key);
            });
        });
        var comments = post.comments
            .filter(function (comment) { return comment.text; })
            .map(function (comment) {
                var isCharacterAuthor = isCharacterXiaohongshuAuthor(comment.authorName, character, displayName);
                var lowerName = String(comment.authorName || "").trim().toLowerCase();
                var groupCommenter = !isCharacterAuthor ? sameGroupByName.get(lowerName) : null;
                if (!isCharacterAuthor && !groupCommenter && otherCharacterNames.has(lowerName)) return null;
                var isCharacterRole = isCharacterAuthor || Boolean(groupCommenter);
                var commenterId = isCharacterAuthor ? character.id : (groupCommenter ? groupCommenter.id : makeXiaohongshuNpcId(comment.authorName));
                var commenterName = isCharacterAuthor ? displayName : (groupCommenter ? (resolveCharacterXiaohongshuDisplayName(groupCommenter) || groupCommenter.name || comment.authorName) : comment.authorName);
                var parsedReplyIndex = (/^.*_comment_(\d+)$/.exec(comment.replyToCommentId || "") || [])[1];
                return {
                    parsedReplyIndex: parsedReplyIndex,
                    isCharacterRole: isCharacterRole,
                    commenterId: commenterId,
                    commenterName: commenterName,
                    comment: comment
                };
            })
            .filter(Boolean)
            .map(function (entry, commentIndex) {
                var comment = entry.comment;
                var commenterEmojiAllowed = entry.isCharacterRole ? isXiaohongshuCharacterEmojiAllowed(entry.commenterId) : true;
                var commentText = entry.isCharacterRole && !commenterEmojiAllowed ? sanitizeXiaohongshuEmojiText(comment.text) : comment.text;
                var made = makeXiaohongshuComment({
                    noteId: noteId,
                    authorType: entry.isCharacterRole ? "character" : "npc",
                    authorId: entry.commenterId,
                    authorName: entry.commenterName,
                    text: commentText,
                    allowEmoji: entry.isCharacterRole ? commenterEmojiAllowed : undefined,
                    likeCount: comment.likeCount || 0,
                    replyTo: comment.replyTo,
                    replyToCommentId: entry.parsedReplyIndex ? noteId + "_comment_" + Number(entry.parsedReplyIndex) : comment.replyToCommentId
                });
                made.id = noteId + "_comment_" + (commentIndex + 1);
                return made;
            });
        var note = {
            id: noteId,
            type: post.type,
            source: "character",
            authorId: character.id,
            authorName: displayName,
            title: post.title || post.body.slice(0, 24) || "新的笔记",
            body: post.body,
            videoDescription: post.videoDescription,
            coverType: post.type === "post" ? post.coverType : undefined,
            coverTitle: post.type === "post" ? post.coverTitle : undefined,
            coverPalette: post.type === "post" ? post.coverPalette : undefined,
            coverShape: post.coverShape,
            coverIcon: post.coverIcon || (post.type === "video" ? "▶" : "✦"),
            tone: "blush",
            tags: post.tags,
            likeCount: post.likeCount,
            saveCount: post.saveCount,
            commentCount: post.commentCount,
            liked: false,
            saved: false,
            recentLikeNames: post.recentLikeNames,
            recentSaveNames: post.recentSaveNames,
            comments: comments,
            imageDescription: post.type === "post" ? post.imageDescription : undefined,
            createdAt: now,
            updatedAt: now
        };
        decorateGeneratedNotes([note]);
        upsertCharacterPostArchive([note]);
        return note;
    }
    async function enrichCharacterPostWithSameGroup(note, character) {
        if (!note || !character) return note;
        var candidates = getXiaohongshuSameGroupCharacters(character.id);
        if (!candidates.length) return note;
        try {
            var parsed = await generateXiaohongshuSameGroupInteractions(note, character.id);
            var applied = applyXiaohongshuSameGroupInteractions(note, parsed, candidates);
            return applied.note || note;
        } catch (err) {
            console.warn("[Xiaohongshu] Same-group interaction failed:", character.name, err);
            return note;
        }
    }
    function recordCharacterThreadCommentEvents(character, sourceNote, appliedNote, threadComments) {
        (threadComments || []).forEach(function (comment) {
            var isCharacterComment = comment.authorType === "character"
                && comment.authorId === character.id
                && comment.text.trim()
                && (comment.replyToCommentId || comment.replyTo);
            if (!isCharacterComment) return;
            var targetComment = comment.replyToCommentId
                ? appliedNote.comments.find(function (item) { return item.id === comment.replyToCommentId; })
                : undefined;
            recordXiaohongshuReplyEvent({
                characterId: character.id,
                characterName: character.name,
                note: sourceNote,
                comment: comment,
                targetComment: targetComment
            });
        });
    }
    async function handleGenerateHomeContent() {
        if (S.busy !== "idle") return;
        try {
            var activeSettings = S.state.settings;
            var scope = null;
            if (S.selectedTab === "home") {
                if (S.homeFeedTab === "discover") scope = "discover";
                else if (S.homeFeedTab === "video") scope = "video";
                else if (S.homeFeedTab === "follow") scope = "follow";
            } else if (S.selectedTab === "video") {
                scope = "nearby";
            }
            if (scope === "follow") {
                // 关注页只生成「已关注 / 互相关注」的角色自己的帖子
                setBusy("character-activity", "正在生成关注角色帖子");
                var followResult = await generateFollowCharacterPostsState(S.state, activeSettings);
                S.state = followResult.state;
                refreshAfterStateChange();
                notice("关注内容已生成");
            } else {
                setBusy("npc-feed");
                var withNpc = await generateNpcFeedState(S.state, activeSettings, scope);
                S.state = withNpc.state;
                refreshAfterStateChange();
                if (activeSettings.participantCharacterIds.length > 0) {
                    setBusy("character-activity");
                    var withCharacters = await generateCharacterActivityState(S.state, activeSettings, scope);
                    S.state = withCharacters;
                    refreshAfterStateChange();
                }
                notice("小红书内容已生成");
            }
        } catch (err) {
            handleGenerationError(err, "暂时无法刷新小红书内容");
        } finally {
            setBusy("idle");
        }
    }
    function handleClearAllContent() {
        var visibleFeedIds = new Set([].concat(discoverNotes(), nearbyNotes(), videoNotes()).map(function (note) { return note.id; }));
        visibleFeedIds.forEach(function (noteId) { deleteXiaohongshuProjectionEventsForNote(noteId); });
        persist(Object.assign({}, S.state, {
            feedHiddenNoteIds: Array.from(new Set(S.state.feedHiddenNoteIds.concat(Array.from(visibleFeedIds))))
        }));
        if (S.selectedNoteId && visibleFeedIds.has(S.selectedNoteId)) {
            S.selectedNoteId = null;
            S.videoCommentsOpen = false;
        }
        S.messagePanel = null;
        S.selectedDmThreadId = null;
        S.replyTarget = null;
        S.commentDraft = "";
        S.commentEmojiOpen = false;
        S.commentMentionOpen = false;
        refreshAfterStateChange();
        notice("首页推荐、附近和视频内容已清空");
    }
    function requestFeedAction(action) {
        if (S.busy !== "idle") return;
        // 刷新会触发生成：走统一的「生成前确认」弹窗
        if (action === "refresh") {
            requestGenerateConfirm({ kind: "refresh" });
            return;
        }
        S.pendingFeedAction = action;
        refresh();
    }
    async function handleConfirmFeedAction() {
        if (!S.pendingFeedAction) return;
        var action = S.pendingFeedAction;
        S.pendingFeedAction = null;
        refresh();
        if (action === "clear") handleClearAllContent();
    }

    // ============================================================
    // 交互：生成前确认 —— 任何会触发生成的操作，都先弹窗问「是否确定」，点确定后才开始生成
    // ============================================================
    function requestGenerateConfirm(pending) {
        if (S.busy !== "idle" || !pending) return;
        S.pendingGenerate = pending;
        refresh();
    }
    function requestCommentConfirm() {
        if (!selectedNote()) return;
        var text = S.commentDraft.trim();
        if (!text) return;
        requestGenerateConfirm({ kind: "comment" });
    }
    function requestPublishConfirm() {
        if (!S.draft.title.trim() && !S.draft.body.trim()) return;
        requestGenerateConfirm({ kind: "publish" });
    }
    function homeFeedTabLabel(tabId) {
        var tab = HOME_FEED_TABS.find(function (item) { return item.id === tabId; });
        return tab ? tab.label : "发现";
    }
    function describeGenerateScope(tabId) {
        if (tabId) return homeFeedTabLabel(tabId);
        if (S.selectedTab === "video") return "附近";
        if (S.selectedTab === "home") return homeFeedTabLabel(S.homeFeedTab);
        return "小红书";
    }
    // 所有生成前确认弹窗保持同一套极简样式：标题 + 「是否确定？」 + 取消 / 确定（无其他提示词、无引用块、无右上角 ×）
    function getGenerateConfirmContent(pending) {
        var confirmText = "是否确定？";
        if (pending.kind === "feed" || pending.kind === "refresh") {
            var scope = parseFeedScope(pending.tab);
            if (isFeedScopeFull(scope)) {
                return {
                    title: "是否确定刷新？",
                    desc: confirmText,
                    detail: feedScopeLabel(scope) + "已满 20 条，刷新后之前的 20 条会消失，只保留你点赞和收藏的帖子",
                    confirmLabel: "确定"
                };
            }
            return { title: "刷新" + describeGenerateScope(pending.tab) + "内容？", desc: confirmText, confirmLabel: "确定" };
        }
        if (pending.kind === "more-comments") {
            return { title: "加载更多评论？", desc: confirmText, confirmLabel: "确定" };
        }
        if (pending.kind === "dm-reply") {
            return { title: "生成私信回复？", desc: confirmText, confirmLabel: "确定" };
        }
        if (pending.kind === "comment") {
            return { title: "发送评论并生成回复？", desc: confirmText, confirmLabel: "确定" };
        }
        if (pending.kind === "publish") {
            return { title: "发布笔记并生成互动？", desc: confirmText, confirmLabel: "确定" };
        }
        return { title: "确定生成？", desc: confirmText, confirmLabel: "确定" };
    }
    async function handleConfirmGenerate() {
        var pending = S.pendingGenerate;
        if (!pending) return;
        S.pendingGenerate = null;
        // 点击顶栏「关注 / 发现 / 视频」触发：确认后先切到对应标签页，再刷新该页内容
        if ((pending.kind === "feed" || pending.kind === "refresh") && pending.tab) S.homeFeedTab = pending.tab;
        if (pending.kind === "feed" || pending.kind === "refresh") {
            // 已满 20 条：确认刷新后旧内容消失，仅保留我点赞 / 收藏过的帖子（在「我的 → 赞过 / 收藏」继续可见）
            var scope = parseFeedScope(pending.tab);
            if (isFeedScopeFull(scope)) {
                var keptCount = clearFeedScopeForRefresh(scope);
                notice(keptCount > 0 ? "已清空旧内容，保留了你点赞和收藏的 " + keptCount + " 条" : "已清空旧的 20 条内容");
            }
            refresh();
            await handleGenerateHomeContent();
            return;
        }
        refresh();
        if (pending.kind === "more-comments") {
            var note = findNote(pending.noteId);
            if (note) await handleLoadMoreComments(note);
            return;
        }
        if (pending.kind === "dm-reply") {
            var thread = dmThreads().find(function (item) { return item.id === pending.threadId; });
            if (thread) await handleGenerateDmReply(thread);
            return;
        }
        if (pending.kind === "comment") {
            await submitUserComment();
            return;
        }
        if (pending.kind === "publish") {
            await handlePublish();
        }
    }

    // ============================================================
    // 交互：笔记 / 评论 / 关注
    // ============================================================
    function openNoteMenu(noteId) {
        var note = findNote(noteId);
        if (!note) return;
        S.deleteTarget = null;
        S.pendingFeedAction = null;
        S.pendingGenerate = null;
        S.noteMenuNoteId = noteId;
        renderModals();
    }
    function handleNoteDislike() {
        var note = findNote(S.noteMenuNoteId);
        S.noteMenuNoteId = null;
        if (!note) {
            renderModals();
            return;
        }
        var dislikeRecord = {
            id: "xhs_dislike_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
            noteId: note.id,
            title: String(note.title || "").trim() || String(note.body || "").replace(/\s+/g, " ").trim().slice(0, 40) || "未命名笔记",
            summary: String(note.body || "").replace(/\s+/g, " ").trim().slice(0, 200),
            tags: Array.isArray(note.tags) ? note.tags.slice(0, 8) : [],
            authorName: note.authorName || "",
            type: note.type === "video" ? "video" : "post",
            createdAt: new Date().toISOString()
        };
        var existing = normalizeXiaohongshuDislikedNotes(S.state.settings && S.state.settings.dislikedNotes);
        var duplicate = existing.some(function (item) {
            return item.noteId === dislikeRecord.noteId
                || (item.title === dislikeRecord.title && item.summary.slice(0, 40) === dislikeRecord.summary.slice(0, 40));
        });
        if (!duplicate) existing = [dislikeRecord].concat(existing).slice(0, 30);
        var hiddenIds = Array.from(new Set((S.state.feedHiddenNoteIds || []).concat([note.id])));
        persist(Object.assign({}, S.state, {
            feedHiddenNoteIds: hiddenIds,
            settings: Object.assign({}, S.state.settings, { dislikedNotes: existing })
        }));
        if (S.selectedNoteId === note.id) {
            S.selectedNoteId = null;
            S.videoCommentsOpen = false;
        }
        refreshAfterStateChange();
        notice("已记录到偏好设置 · 不感兴趣");
    }
    function openNote(noteId) {
        var main = el("xhs-screen-main");
        S.mainScrollTop = main ? main.scrollTop : S.mainScrollTop;
        ensureNoteFromCharacterArchive(noteId);
        S.selectedNoteId = noteId;
        S.imageViewerIndex = null;
        S.commentDraft = "";
        S.replyTarget = null;
        S.commentComposerFocused = false;
        S.commentComposerDismissed = false;
        S.commentEmojiOpen = false;
        S.commentMentionOpen = false;
        S.videoCommentsOpen = false;
        S.videoDragOffset = 0;
        S.videoDragSettling = false;
        S.videoDragDirection = null;
        S.videoCaptionExpanded = false;
        S.videoCaptionCanExpand = false;
        S.collapsedVideoCaption = "";
        S.captionMeasured = false;
        if (S.profilePanel) { S.profilePanel = null; renderModals(); }
        if (S.selectedTab === "profile" && S.profileTab === "comments") { /* 保留评论页，返回时仍在我的评论 */ }
        var recentViewed = Array.isArray(S.state.recentViewedNoteIds) ? S.state.recentViewedNoteIds : [];
        var nextViewed = [noteId].concat(recentViewed.filter(function (id) { return id !== noteId; })).slice(0, 30);
        if (nextViewed.join("|") !== recentViewed.join("|")) {
            S.state = saveXiaohongshuState(Object.assign({}, S.state, { recentViewedNoteIds: nextViewed }));
        }
        refresh();
        var detail = el("xhs-screen-detail");
        if (detail) detail.scrollTop = 0;
    }
    function closeNote() {
        S.selectedNoteId = null;
        S.imageViewerIndex = null;
        S.videoCommentsOpen = false;
        S.commentDraft = "";
        S.replyTarget = null;
        S.commentComposerFocused = false;
        S.commentComposerDismissed = false;
        S.commentEmojiOpen = false;
        S.commentMentionOpen = false;
        S.videoDragOffset = 0;
        S.videoDragSettling = false;
        S.videoDragDirection = null;
        refresh();
        var main = el("xhs-screen-main");
        if (main) main.scrollTop = S.mainScrollTop;
    }
    function handleToggleLike(note) {
        var nextLiked = false;
        var notes = S.state.notes.map(function (item) {
            if (item.id !== note.id) return item;
            nextLiked = !item.liked;
            return Object.assign({}, item, {
                liked: nextLiked,
                likeCount: Math.max(0, item.likeCount + (item.liked ? -1 : 1)),
                updatedAt: new Date().toISOString()
            });
        });
        persist(Object.assign({}, S.state, {
            notes: notes,
            userInteractions: Object.assign({}, S.state.userInteractions, {
                likedNoteIds: nextLiked
                    ? addId(S.state.userInteractions.likedNoteIds, note.id)
                    : removeId(S.state.userInteractions.likedNoteIds, note.id)
            })
        }));
        refreshAfterStateChange();
    }
    function handleToggleSave(note) {
        var nextSaved = false;
        var notes = S.state.notes.map(function (item) {
            if (item.id !== note.id) return item;
            nextSaved = !item.saved;
            return Object.assign({}, item, {
                saved: nextSaved,
                saveCount: Math.max(0, item.saveCount + (item.saved ? -1 : 1)),
                updatedAt: new Date().toISOString()
            });
        });
        persist(Object.assign({}, S.state, {
            notes: notes,
            userInteractions: Object.assign({}, S.state.userInteractions, {
                savedNoteIds: nextSaved
                    ? addId(S.state.userInteractions.savedNoteIds, note.id)
                    : removeId(S.state.userInteractions.savedNoteIds, note.id)
            })
        }));
        refreshAfterStateChange();
    }
    function handleToggleFollowAuthor(note) {
        var account = makeAccountFromNote(note);
        if (!account) return;
        var key = accountKey(account);
        var following = S.state.socialGraph.following;
        var exists = following.some(function (item) { return accountKey(item) === key; });
        var nextFollowing = exists
            ? following.filter(function (item) { return accountKey(item) !== key; })
            : [Object.assign({}, account, { followedAt: new Date().toISOString() })].concat(following);
        persist(Object.assign({}, S.state, {
            profile: Object.assign({}, S.state.profile, { followingCount: nextFollowing.length }),
            socialGraph: Object.assign({}, S.state.socialGraph, { following: nextFollowing })
        }));
        refreshAfterStateChange();
    }
    function handleVoteComment(comment, vote) {
        persist(Object.assign({}, S.state, {
            notes: S.state.notes.map(function (note) {
                if (note.id !== comment.noteId) return note;
                return Object.assign({}, note, {
                    comments: note.comments.map(function (item) {
                        if (item.id !== comment.id) return item;
                        if (vote === "like") {
                            var liked = !item.liked;
                            return Object.assign({}, item, {
                                liked: liked,
                                disliked: liked ? false : item.disliked,
                                likeCount: Math.max(0, item.likeCount + (liked ? 1 : -1)),
                                dislikeCount: liked && item.disliked ? Math.max(0, item.dislikeCount - 1) : item.dislikeCount
                            });
                        }
                        var disliked = !item.disliked;
                        return Object.assign({}, item, {
                            disliked: disliked,
                            liked: disliked ? false : item.liked,
                            dislikeCount: Math.max(0, item.dislikeCount + (disliked ? 1 : -1)),
                            likeCount: disliked && item.liked ? Math.max(0, item.likeCount - 1) : item.likeCount
                        });
                    }),
                    updatedAt: new Date().toISOString()
                });
            })
        }));
        refreshAfterStateChange();
    }
    async function submitUserComment(options) {
        options = options || {};
        var text = (options.textOverride != null ? options.textOverride : S.commentDraft).trim();
        var note = selectedNote();
        if (S.busy !== "idle" || !note || !text) return;
        var target = S.replyTarget && note.comments.some(function (comment) { return comment.id === S.replyTarget.id; })
            ? S.replyTarget
            : undefined;
        var mentionCharacter = options.mentionCharacter || findMentionCharacterInText(text);
        var userComment = makeXiaohongshuComment({
            noteId: note.id,
            authorType: "user",
            authorId: "user",
            authorName: S.state.profile.nickname || "我",
            text: text,
            replyTo: target ? target.authorName : undefined,
            replyToCommentId: target ? target.id : undefined
        });
        var current = saveXiaohongshuState(Object.assign({}, S.state, {
            notes: S.state.notes.map(function (item) {
                if (item.id !== note.id) return item;
                return Object.assign({}, item, {
                    comments: item.comments.concat([userComment]),
                    commentCount: item.commentCount + 1,
                    updatedAt: new Date().toISOString()
                });
            }),
            userInteractions: Object.assign({}, S.state.userInteractions, {
                commentedNoteIds: addId(S.state.userInteractions.commentedNoteIds, note.id)
            })
        }));
        S.state = current;
        S.commentDraft = "";
        S.commentComposerFocused = false;
        S.commentComposerDismissed = false;
        S.commentEmojiOpen = false;
        S.commentMentionOpen = false;
        S.replyTarget = null;
        setBusy(mentionCharacter ? "mention-reply" : "comment-reply");
        try {
            var latestNote = current.notes.find(function (item) { return item.id === note.id; });
            if (!latestNote) return;
            if (mentionCharacter) {
                var mentionReaction = await generateXiaohongshuCharacterMentionReply(mentionCharacter.id, latestNote, userComment, target, current.settings);
                if (!mentionReaction) {
                    notice("该角色暂时没有可用的小红书回复配置");
                    return;
                }
                if (mentionReaction.comment.trim()) {
                    var mentionApplied = applyCharacterMentionReply(latestNote, mentionCharacter, mentionReaction, userComment.id);
                    var mentionAdded = findAddedCharacterComment(latestNote, mentionApplied.note, mentionCharacter);
                    if (mentionAdded) {
                        recordXiaohongshuReplyEvent({
                            characterId: mentionCharacter.id,
                            characterName: mentionCharacter.name,
                            note: latestNote,
                            comment: mentionAdded,
                            targetComment: userComment
                        });
                        recordCharacterThreadCommentEvents(mentionCharacter, latestNote, mentionApplied.note, mentionApplied.threadComments);
                    }
                    current = saveXiaohongshuState(Object.assign({}, current, {
                        notes: current.notes.map(function (item) { return item.id === latestNote.id ? mentionApplied.note : item; }),
                        notifications: mentionApplied.notifications.concat(current.notifications)
                    }));
                    S.state = current;
                    refreshAfterStateChange();
                }
                return;
            }
            var roleCharacterId = target && target.authorType === "character"
                ? target.authorId
                : latestNote.source === "character" ? latestNote.authorId : "";
            var character = roleCharacterId
                ? S.characters.find(function (item) { return item.id === roleCharacterId; })
                : undefined;
            if (character) {
                try {
                    var reaction = await generateXiaohongshuCharacterReplyToUserComment(character.id, latestNote, userComment, target, current.settings);
                    if (reaction && reaction.comment.trim()) {
                        var applied = applyCharacterCommentReply(latestNote, character, reaction, userComment.id);
                        var addedComment = findAddedCharacterComment(latestNote, applied.note, character);
                        if (addedComment) {
                            recordXiaohongshuReplyEvent({
                                characterId: character.id,
                                characterName: character.name,
                                note: latestNote,
                                comment: addedComment,
                                targetComment: userComment
                            });
                            recordCharacterThreadCommentEvents(character, latestNote, applied.note, applied.threadComments);
                        }
                        current = saveXiaohongshuState(Object.assign({}, current, {
                            notes: current.notes.map(function (item) { return item.id === latestNote.id ? applied.note : item; }),
                            notifications: applied.notifications.concat(current.notifications)
                        }));
                        S.state = current;
                        latestNote = applied.note;
                        refreshAfterStateChange();
                    }
                } catch (err) {
                    handleGenerationError(err, "暂时无法生成评论回复");
                }
            }
            // 角色帖子下：微信「动态」同组的其他角色也可以来回复 / 楼中楼互动
            if (latestNote.source === "character" && latestNote.authorId) {
                var sameGroupReplyCandidates = getXiaohongshuSameGroupCharacters(latestNote.authorId);
                if (sameGroupReplyCandidates.length) {
                    try {
                        var sameGroupParsed = await generateXiaohongshuSameGroupInteractions(latestNote, latestNote.authorId, {
                            replyToUserComment: userComment,
                            targetComment: target
                        });
                        var sameGroupApplied = applyXiaohongshuSameGroupInteractions(latestNote, sameGroupParsed, sameGroupReplyCandidates);
                        if (sameGroupApplied.addedComments && sameGroupApplied.addedComments.length) {
                            current = saveXiaohongshuState(Object.assign({}, current, {
                                notes: current.notes.map(function (item) { return item.id === latestNote.id ? sameGroupApplied.note : item; }),
                                notifications: (sameGroupApplied.notifications || []).concat(current.notifications)
                            }));
                            S.state = current;
                            latestNote = sameGroupApplied.note;
                            refreshAfterStateChange();
                        }
                    } catch (sameGroupErr) {
                        console.warn("[Xiaohongshu] Same-group reply failed:", sameGroupErr);
                    }
                }
            }
            var npcReply = await generateXiaohongshuNpcReplyToUserComment(latestNote, userComment, current.settings, target);
            var npcApplied = applyNpcCommentReply(latestNote, npcReply, userComment.id);
            current = saveXiaohongshuState(Object.assign({}, current, {
                notes: current.notes.map(function (item) { return item.id === latestNote.id ? npcApplied.note : item; }),
                notifications: npcApplied.notifications.concat(current.notifications)
            }));
            S.state = current;
            refreshAfterStateChange();
        } catch (err) {
            handleGenerationError(err, mentionCharacter ? "暂时无法生成@回复" : "暂时无法生成评论回复");
        } finally {
            setBusy("idle");
        }
    }
    async function handleLoadMoreComments(note) {
        if (S.busy !== "idle") return;
        var latestNote = S.state.notes.find(function (item) { return item.id === note.id; }) || note;
        setBusy("more-comments");
        try {
            var reaction = await generateXiaohongshuNpcMoreComments(latestNote, S.state.settings);
            var addedCount = reaction.comments.filter(function (comment) { return comment.text; }).length;
            if (addedCount === 0) throw new Error("没有解析到新的小红书评论。");
            var updatedNote = applyNpcMoreComments(latestNote, reaction);
            persist(Object.assign({}, S.state, {
                notes: S.state.notes.map(function (item) { return item.id === latestNote.id ? updatedNote : item; })
            }));
            refreshAfterStateChange();
            notice("已加载 " + addedCount + " 条新评论");
        } catch (err) {
            handleGenerationError(err, "暂时无法加载更多评论");
        } finally {
            setBusy("idle");
        }
    }
    function requestDeleteNote(note) {
        S.deleteTarget = {
            type: "note",
            noteId: note.id,
            title: note.title.trim() || note.body.trim().slice(0, 24) || "这篇笔记"
        };
        refresh();
    }
    function requestDeleteComment(comment) {
        var note = S.state.notes.find(function (item) { return item.id === comment.noteId; });
        S.deleteTarget = {
            type: "comment",
            comment: comment,
            noteTitle: (note && (note.title.trim() || note.body.trim().slice(0, 24))) || "这篇笔记"
        };
        refresh();
    }
    function handleDeleteComment(comment) {
        var sourceNote = S.state.notes.find(function (note) { return note.id === comment.noteId; });
        var deletedIdsForEvents = sourceNote
            ? collectCommentThreadIds(sourceNote.comments, comment.id)
            : new Set([comment.id]);
        deletedIdsForEvents.forEach(function (id) { deleteXiaohongshuProjectionEventForComment(id); });
        var notes = S.state.notes.map(function (note) {
            if (note.id !== comment.noteId) return note;
            var deletedCommentIds = collectCommentThreadIds(note.comments, comment.id);
            var comments = note.comments.filter(function (item) { return !deletedCommentIds.has(item.id); });
            return Object.assign({}, note, {
                comments: comments,
                commentCount: Math.max(0, note.commentCount - deletedCommentIds.size),
                updatedAt: new Date().toISOString()
            });
        });
        var targetNote = notes.find(function (note) { return note.id === comment.noteId; });
        persist(Object.assign({}, S.state, {
            notes: notes,
            userInteractions: Object.assign({}, S.state.userInteractions, {
                commentedNoteIds: targetNote && (comment.authorType !== "user" || noteHasUserComment(targetNote))
                    ? S.state.userInteractions.commentedNoteIds
                    : removeId(S.state.userInteractions.commentedNoteIds, comment.noteId)
            })
        }));
        if (S.replyTarget && deletedIdsForEvents.has(S.replyTarget.id)) S.replyTarget = null;
        refreshAfterStateChange();
    }
    function handleDeleteNote(noteId) {
        deleteXiaohongshuProjectionEventsForNote(noteId);
        persist(Object.assign({}, S.state, {
            notes: S.state.notes.filter(function (note) { return note.id !== noteId; }),
            feedHiddenNoteIds: removeId(S.state.feedHiddenNoteIds, noteId),
            notifications: S.state.notifications.filter(function (noticeItem) { return noticeItem.noteId !== noteId; }),
            userInteractions: {
                likedNoteIds: removeId(S.state.userInteractions.likedNoteIds, noteId),
                savedNoteIds: removeId(S.state.userInteractions.savedNoteIds, noteId),
                commentedNoteIds: removeId(S.state.userInteractions.commentedNoteIds, noteId)
            }
        }));
        S.selectedNoteId = null;
        S.videoCommentsOpen = false;
        S.replyTarget = null;
        S.commentDraft = "";
        S.commentEmojiOpen = false;
        S.commentMentionOpen = false;
        refreshAfterStateChange();
    }
    function handleConfirmDelete() {
        if (!S.deleteTarget) return;
        var target = S.deleteTarget;
        S.deleteTarget = null;
        if (target.type === "note") handleDeleteNote(target.noteId);
        else handleDeleteComment(target.comment);
        refresh();
    }
// ============================================================
    // 分享：底部「分享至」弹层 + 微信好友全屏选择 + 微信聊天转发卡片
    // ============================================================
    var XHS_SHARE_RECENT_LIMIT = 5;
    var XHS_SHARE_PALETTES = {
        tomato: { bg: "linear-gradient(150deg,#ff6262 0%,#ff2442 68%,#e01238 100%)", fg: "#ffffff" },
        butter: { bg: "linear-gradient(150deg,#ffe873 0%,#ffc933 100%)", fg: "#2a1a00" },
        mint: { bg: "linear-gradient(150deg,#a8f2d4 0%,#4fd1a5 100%)", fg: "#06382b" },
        sky: { bg: "linear-gradient(150deg,#a9d9ff 0%,#5c9dff 100%)", fg: "#08224a" },
        lilac: { bg: "linear-gradient(150deg,#e0d0ff 0%,#a78bfa 100%)", fg: "#261350" },
        peach: { bg: "linear-gradient(150deg,#ffd3b8 0%,#ff9d78 100%)", fg: "#4a1908" },
        ink: { bg: "linear-gradient(150deg,#2c2f36 0%,#111317 100%)", fg: "#ffffff" },
        cream: { bg: "linear-gradient(150deg,#fff4d6 0%,#ffe0a3 100%)", fg: "#3a2608" }
    };
    var XHS_SHARE_TONES = {
        ivory: { bg: "linear-gradient(180deg,#fbf8f4 0%,#f4eee7 100%)", fg: "#6b5b4b" },
        mist: { bg: "linear-gradient(180deg,#f4f1f3 0%,#ece5e8 100%)", fg: "#6f6470" },
        blush: { bg: "linear-gradient(180deg,#fbf1f3 0%,#f5e4e8 100%)", fg: "#8a5a65" },
        graphite: { bg: "linear-gradient(180deg,#ebe7ea 0%,#ddd6dc 100%)", fg: "#5f5862" },
        "card-a": { bg: "linear-gradient(180deg,#fefdf5 0%,#f9f6e8 100%)", fg: "#5a4b2a" },
        "card-b": { bg: "linear-gradient(180deg,#ffffff 0%,#f5f5f5 100%)", fg: "#2a2a2a" },
        "card-c": { bg: "#ffffff", fg: "#2a2a2a" },
        "card-d": { bg: "linear-gradient(180deg,#fdfbf7 0%,#f8f4ec 100%)", fg: "#405a78" }
    };
    var XHS_SHARE_AVATAR_COLORS = ["#f4a261", "#8ecae6", "#b5a4e8", "#f28b82", "#7fc8a9", "#f3b97a", "#9ec5e8", "#d7a6c7"];
    var XHS_SHARE_PLAY_BADGE = '<span style="position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(0,0,0,.42);display:flex;align-items:center;justify-content:center;"><span style="display:block;width:0;height:0;margin-left:2px;border-style:solid;border-width:4px 0 4px 7px;border-color:transparent transparent transparent #ffffff;"></span></span>';
    function xhsShareCloseIconSvg() {
        return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    }
    function xhsShareBackIconSvg() {
        return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
    }
    function xhsShareCheckIconSvg() {
        return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    }
    function xhsShareWechatIconSvg() {
        return '<svg viewBox="0 0 24 24" width="31" height="31" fill="currentColor" aria-hidden="true"><path d="M9.4 4.1C5.8 4.1 2.9 6.55 2.9 9.6c0 1.72.98 3.25 2.52 4.27-.1.74-.4 1.62-.92 2.38 1.35-.28 2.45-.95 3.08-1.55.58.15 1.19.26 1.82.26.25 0 .49-.02.73-.04-.28-.66-.44-1.38-.44-2.14 0-3.02 2.86-5.43 6.45-5.43.23 0 .45.01.67.03C16.06 5.43 13.05 4.1 9.4 4.1z"/><path d="M21.1 13.1c0-2.58-2.56-4.68-5.72-4.68s-5.72 2.1-5.72 4.68 2.56 4.68 5.72 4.68c.62 0 1.22-.08 1.79-.23.54.48 1.45 1.05 2.55 1.28-.43-.62-.68-1.35-.76-1.97 1.3-.86 2.14-2.17 2.14-3.76z"/></svg>';
    }
    function getWechatShareCharacters() {
        var list = (typeof db !== "undefined" && db && Array.isArray(db.characters)) ? db.characters : [];
        return list.filter(function (ch) { return ch && ch.id != null && String(ch.id) !== ""; });
    }
    function shareCharacterName(ch) {
        var name = ch && (ch.remarkName || ch.realName || ch.name);
        return String(name || "微信好友").trim() || "微信好友";
    }
    function wechatShareLastTimestamp(ch) {
        var history = ch && Array.isArray(ch.history) ? ch.history : [];
        var max = 0;
        history.forEach(function (msg) {
            var ts = Number(msg && msg.timestamp) || 0;
            if (ts > max) max = ts;
        });
        return max;
    }
    function getRecentShareCharacters(limit) {
        var maxCount = typeof limit === "number" ? limit : XHS_SHARE_RECENT_LIMIT;
        return getWechatShareCharacters().map(function (ch, index) {
            return { ch: ch, ts: wechatShareLastTimestamp(ch), index: index };
        }).filter(function (item) {
            return item.ts > 0;
        }).sort(function (a, b) {
            return b.ts - a.ts || a.index - b.index;
        }).slice(0, maxCount).map(function (item) { return item.ch; });
    }
    function getSortedShareCharacters() {
        return getWechatShareCharacters().map(function (ch, index) {
            return { ch: ch, ts: wechatShareLastTimestamp(ch), index: index };
        }).sort(function (a, b) {
            if ((a.ts > 0) !== (b.ts > 0)) return a.ts > 0 ? -1 : 1;
            if (a.ts !== b.ts) return b.ts - a.ts;
            return a.index - b.index;
        }).map(function (item) { return item.ch; });
    }
    function shareInitialChar(name) {
        var chars = Array.from(String(name || "友").trim());
        return chars.length ? chars[0] : "友";
    }
    function shareAvatarInnerHtml(ch) {
        var name = shareCharacterName(ch);
        var avatar = ch && ch.avatar != null ? String(ch.avatar).trim() : "";
        var looksLikeImage = avatar && (/^(data:image\/|https?:\/\/|blob:|\/)/i.test(avatar) || /^assets\//i.test(avatar) || /\.(png|jpe?g|webp|gif|svg|bmp)(\?|#|$)/i.test(avatar));
        if (looksLikeImage) return '<img src="' + esc(avatar) + '" alt="" draggable="false">';
        if (avatar && avatar.length <= 8) return esc(avatar);
        return esc(shareInitialChar(name));
    }
    function shareAvatarFallbackColor(name) {
        var text = String(name || "");
        var hash = 0;
        for (var i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
        return XHS_SHARE_AVATAR_COLORS[Math.abs(hash) % XHS_SHARE_AVATAR_COLORS.length];
    }
    function cleanXhsShareText(text) {
        return String(text == null ? "" : text)
            .replace(/\[([^\[\]]{1,24})\]/g, function (match, code) {
                return XHS_EMOJI_BY_ID[code] ? "" : match;
            })
            .replace(/[ \t]*\n[ \t]*/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }
    function getXhsShareTitle(note) {
        var title = cleanXhsShareText(getXhsPlainText(note && note.title));
        if (!title) title = cleanXhsShareText(getXhsPlainText(note && note.body)).slice(0, 36);
        return title || "小红书笔记";
    }
    function getXhsShareDesc(note) {
        var body = cleanXhsShareText(getXhsPlainText(note && note.body));
        if (body) return body;
        var rawDesc = note && (note.type === "video" ? (note.videoDescription || note.imageDescription) : (getXiaohongshuNoteImageDescription(note) || note.imageDescription));
        var desc = cleanXhsShareText(getXhsPlainText(rawDesc));
        if (desc) return desc;
        var tags = Array.isArray(note && note.tags) ? note.tags.map(function (tag) {
            return "#" + String(tag || "").replace(/^#/, "").trim();
        }).filter(function (tag) { return tag.length > 1; }) : [];
        if (tags.length) return tags.join(" ");
        return "点击查看笔记详情";
    }
    function getXhsShareImageSource(note) {
        if (!note) return "";
        if (note.type === "video") {
            var key = noteImageKey(note);
            return S.imageMap && S.imageMap[key] ? S.imageMap[key] : "";
        }
        var entries = getNoteImageEntries(note);
        return (entries && entries.length && entries[0].dataUrl) ? entries[0].dataUrl : "";
    }
    function createXhsShareThumbDataUrl(source) {
        return new Promise(function (resolve) {
            if (!source) return resolve("");
            var image = new Image();
            image.onload = function () {
                try {
                    var sw = image.naturalWidth || image.width;
                    var sh = image.naturalHeight || image.height;
                    if (!sw || !sh) return resolve("");
                    var targetRatio = 3 / 4;
                    var cropW = sw;
                    var cropH = sw / targetRatio;
                    if (cropH > sh) {
                        cropH = sh;
                        cropW = sh * targetRatio;
                    }
                    var sx = (sw - cropW) / 2;
                    var sy = (sh - cropH) / 2;
                    var canvas = document.createElement("canvas");
                    canvas.width = 180;
                    canvas.height = 240;
                    var context = canvas.getContext("2d");
                    if (!context) return resolve("");
                    context.fillStyle = "#f3efe8";
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    context.drawImage(image, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
                    resolve(canvas.toDataURL("image/jpeg", 0.76));
                } catch (error) {
                    resolve("");
                }
            };
            image.onerror = function () { resolve(""); };
            image.src = source;
        });
    }
    function buildXhsShareThumbHtml(note, thumbDataUrl) {
        if (thumbDataUrl) {
            return '<img src="' + esc(thumbDataUrl) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block;">';
        }
        var isVideo = Boolean(note && note.type === "video");
        var coverTitle = cleanXhsShareText(note && note.coverTitle) || getXhsShareTitle(note).slice(0, 12) || "今日分享";
        var paletteKey = normalizeCoverPaletteKey(note && note.coverPalette);
        if (isVideo || (note && (note.coverType === "text" || note.coverType === "image")) || paletteKey) {
            var palette = XHS_SHARE_PALETTES[paletteKey || "cream"] || XHS_SHARE_PALETTES.cream;
            var coverHtml = '<div style="width:100%;height:100%;box-sizing:border-box;padding:8px 6px;display:flex;align-items:center;justify-content:center;background:' + palette.bg + ';"><span style="display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;font-size:calc(12px * var(--app-font-scale, 1));line-height:1.35;font-weight:700;color:' + palette.fg + ';text-align:center;word-break:break-word;">' + esc(coverTitle) + '</span></div>';
            return isVideo ? coverHtml + XHS_SHARE_PLAY_BADGE : coverHtml;
        }
        var tone = XHS_SHARE_TONES[note && note.tone] || XHS_SHARE_TONES.ivory;
        var icon = cleanXhsShareText(note && note.coverIcon) || "\u2726";
        var iconHtml = '<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;padding:6px;background:' + tone.bg + ';color:' + tone.fg + ';font-size:calc(22px * var(--app-font-scale, 1));line-height:1.15;font-weight:600;"><span style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">' + esc(icon) + '</span></div>';
        return isVideo ? iconHtml + XHS_SHARE_PLAY_BADGE : iconHtml;
    }
    function buildXhsShareCardHtml(note, thumbDataUrl) {
        var title = getXhsShareTitle(note);
        var desc = getXhsShareDesc(note);
        return '<div class="xhs-share-card" data-xhs-share-note="' + esc(note.id) + '" role="button" tabindex="0" aria-label="打开小红书笔记" style="width:258px;max-width:100%;box-sizing:border-box;padding:14px 13px 11px;border-radius:10px;background:#ffffff;color:#161616;text-align:left;font-family:-apple-system,BlinkMacSystemFont,\'PingFang SC\',\'Helvetica Neue\',Arial,sans-serif;box-shadow:0 0 0 .5px rgba(0,0,0,.05);cursor:pointer;overflow:hidden;">'
            + '<div style="font-size:calc(16px * var(--app-font-scale, 1));line-height:1.4;font-weight:600;color:#161616;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">' + esc(title) + '</div>'
            + '<div style="display:flex;align-items:flex-start;gap:10px;margin-top:8px;">'
            +   '<div style="flex:1;min-width:0;font-size:calc(13px * var(--app-font-scale, 1));line-height:1.55;color:#8b8b8b;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">' + esc(desc) + '</div>'
            +   '<div style="width:58px;height:78px;flex:none;border-radius:4px;overflow:hidden;background:#f3efe8;position:relative;">' + buildXhsShareThumbHtml(note, thumbDataUrl) + '</div>'
            + '</div>'
            + '<div style="display:flex;align-items:center;gap:5px;margin-top:9px;height:19px;">'
            +   '<span style="display:inline-flex;align-items:center;justify-content:center;width:19px;height:19px;border-radius:4px;background:#ff2442;color:#ffffff;font-size:5.5px;font-weight:700;letter-spacing:-0.3px;line-height:1;flex:none;">小红书</span>'
            +   '<span style="font-size:calc(12px * var(--app-font-scale, 1));line-height:1;color:#8f8f8f;white-space:nowrap;">小红书</span>'
            + '</div>'
            + '</div>';
    }
    function buildXhsShareAiSummary(note) {
        if (!note) return "";
        var lines = ["【你刚收到一条小红书笔记转发】"];
        lines.push("标题：" + getXhsShareTitle(note));
        lines.push("作者：" + (note.authorName || "小红书用户"));
        var bodyRaw = getXhsPlainText(note.body);
        var bodyText = String(bodyRaw || "").replace(/\[([^\[\]]{1,24})\]/g, function (match, code) {
            return XHS_EMOJI_BY_ID[code] ? "" : match;
        }).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
        if (bodyText) lines.push("正文：" + bodyText.slice(0, 1000));
        if (note.coverTitle && bodyText.indexOf(String(note.coverTitle)) < 0) {
            var coverText = cleanXhsShareText(note.coverTitle);
            if (coverText) lines.push("封面文字：" + coverText);
        }
        var imageCtx = "";
        try {
            if (typeof formatXiaohongshuNoteImageContext === "function") imageCtx = formatXiaohongshuNoteImageContext(note) || "";
        } catch (e) { imageCtx = ""; }
        if (imageCtx) lines.push(imageCtx);
        try {
            if (typeof formatXiaohongshuNoteExtraContextLines === "function") {
                var extra = formatXiaohongshuNoteExtraContextLines(note) || [];
                extra.forEach(function (line) { if (line) lines.push(String(line)); });
            }
        } catch (e2) { /* ignore */ }
        if (note.type === "video") lines.push("类型：视频笔记");
        var tags = Array.isArray(note.tags) ? note.tags.map(function (tag) { return "#" + String(tag || "").replace(/^#/, "").trim(); }).filter(function (tag) { return tag.length > 1; }) : [];
        if (tags.length) lines.push("话题：" + tags.join(" "));
        var comments = Array.isArray(note.comments) ? note.comments.filter(function (c) { return c && c.text; }).slice(-3) : [];
        if (comments.length) {
            lines.push("部分评论：");
            comments.forEach(function (c) {
                lines.push("- " + (c.authorName || "网友") + "：" + cleanXhsShareText(c.text).slice(0, 120));
            });
        }
        lines.push("请以你收到好友转发的小红书链接的身份，结合上面的标题、正文、图片说明和话题自然回应，不要只说收到。");
        return lines.join("\n").slice(0, 2000);
    }
    function renderShareSheetHtml() {
        var recents = getRecentShareCharacters(XHS_SHARE_RECENT_LIMIT);
        var recentHtml = recents.map(function (ch) {
            var name = shareCharacterName(ch);
            var fallbackColor = shareAvatarFallbackColor(name);
            return '<button type="button" class="xhs-share-target" data-action="share-recent-send" data-character-id="' + esc(String(ch.id)) + '" aria-label="' + esc(name) + '">'
                + '<span class="xhs-share-target-avatar" style="background:' + fallbackColor + ';">' + shareAvatarInnerHtml(ch) + '</span>'
                + '<span class="xhs-share-target-name">' + esc(name) + '</span>'
                + '</button>';
        }).join("");
        return '<div class="xhs-share-backdrop" data-action="share-close"></div>'
            + '<section class="xhs-share-sheet" role="dialog" aria-modal="true" aria-label="分享至">'
            +   '<header class="xhs-share-sheet-head">'
            +     '<strong>分享至</strong>'
            +     '<button type="button" class="xhs-share-close" data-action="share-close" aria-label="关闭">' + xhsShareCloseIconSvg() + '</button>'
            +   '</header>'
            +   '<div class="xhs-share-row">'
            +     '<button type="button" class="xhs-share-target" data-action="share-open-picker" aria-label="微信好友">'
            +       '<span class="xhs-share-target-avatar xhs-share-target-avatar--wechat">' + xhsShareWechatIconSvg() + '</span>'
            +       '<span class="xhs-share-target-name">微信好友</span>'
            +     '</button>'
            +     recentHtml
            +   '</div>'
            + '</section>';
    }
    function renderSharePickerHtml() {
        var list = getSortedShareCharacters();
        var rows = list.map(function (ch) {
            var id = String(ch.id);
            var name = shareCharacterName(ch);
            var selected = (S.shareSelectedIds || []).indexOf(id) >= 0;
            return '<button type="button" class="xhs-share-friend-row' + (selected ? ' is-selected' : '') + '" data-action="share-friend-toggle" data-character-id="' + esc(id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">'
                + '<span class="xhs-share-friend-avatar" style="background:' + shareAvatarFallbackColor(name) + ';">' + shareAvatarInnerHtml(ch) + '</span>'
                + '<span class="xhs-share-friend-name">' + esc(name) + '</span>'
                + '<span class="xhs-share-friend-check" aria-hidden="true">' + xhsShareCheckIconSvg() + '</span>'
                + '</button>';
        }).join("");
        var bodyHtml = list.length
            ? '<div class="xhs-share-picker-section">微信好友</div><div class="xhs-share-picker-list">' + rows + '</div>'
            : '<div class="xhs-share-picker-empty">暂无微信好友</div>';
        return '<section class="xhs-share-picker" role="dialog" aria-modal="true" aria-label="选择微信好友">'
            + '<header class="xhs-share-picker-head">'
            +   '<button type="button" class="xhs-share-picker-back" data-action="share-picker-back" aria-label="返回">' + xhsShareBackIconSvg() + '</button>'
            +   '<strong>选择朋友</strong>'
            +   '<button type="button" class="xhs-share-picker-send" data-action="share-send" disabled>发送</button>'
            + '</header>'
            + '<div class="xhs-share-picker-body">' + bodyHtml + '</div>'
            + '</section>';
    }
    function renderShareLayer() {
        var layer = el("xhs-share-layer");
        if (!layer) return;
        var note = S.shareNoteId ? findNote(S.shareNoteId) : null;
        if (!note) {
            layer.style.display = "none";
            layer.innerHTML = "";
            layer.dataset.xhsShareView = "";
            return;
        }
        var view = (S.sharePickerOpen ? "picker:" : "sheet:") + note.id;
        layer.style.display = "";
        if (layer.dataset.xhsShareView === view && layer.innerHTML) {
            syncSharePickerSelection();
            return;
        }
        layer.dataset.xhsShareView = view;
        layer.innerHTML = S.sharePickerOpen ? renderSharePickerHtml() : renderShareSheetHtml();
        syncSharePickerSelection();
    }
    function syncSharePickerSelection() {
        var layer = el("xhs-share-layer");
        if (!layer) return;
        var selected = S.shareSelectedIds || [];
        var rows = layer.querySelectorAll(".xhs-share-friend-row");
        Array.prototype.forEach.call(rows, function (row) {
            var id = row.getAttribute("data-character-id") || "";
            var active = selected.indexOf(id) >= 0;
            row.classList.toggle("is-selected", active);
            row.setAttribute("aria-pressed", active ? "true" : "false");
        });
        var sendBtn = layer.querySelector(".xhs-share-picker-send");
        if (sendBtn) {
            sendBtn.disabled = S.shareSending || selected.length === 0;
            sendBtn.textContent = S.shareSending ? "发送中…" : (selected.length ? "发送(" + selected.length + ")" : "发送");
        }
    }
    function openShareSheet(noteId) {
        if (!noteId || !findNote(noteId)) return;
        S.shareNoteId = noteId;
        S.sharePickerOpen = false;
        S.shareSelectedIds = [];
        S.shareSending = false;
        renderModals();
    }
    function closeShareFlow() {
        S.shareNoteId = null;
        S.sharePickerOpen = false;
        S.shareSelectedIds = [];
        S.shareSending = false;
        renderModals();
    }
    function openSharePicker() {
        if (!S.shareNoteId) return;
        S.sharePickerOpen = true;
        S.shareSelectedIds = [];
        renderModals();
    }
    function toggleShareFriend(characterId) {
        if (!characterId || S.shareSending) return;
        var id = String(characterId);
        var selected = (S.shareSelectedIds || []).slice();
        var index = selected.indexOf(id);
        if (index >= 0) selected.splice(index, 1);
        else selected.push(id);
        S.shareSelectedIds = selected;
        syncSharePickerSelection();
    }
    async function sendXhsShareToCharacters(note, characters) {
        if (S.shareSending || !note || !characters || !characters.length) return;
        S.shareSending = true;
        syncSharePickerSelection();
        try {
            var thumbDataUrl = await createXhsShareThumbDataUrl(getXhsShareImageSource(note));
            var cardHtml = buildXhsShareCardHtml(note, thumbDataUrl);
            var aiSummary = buildXhsShareAiSummary(note);
            var title = getXhsShareTitle(note);
            var baseTime = Date.now();
            characters.forEach(function (ch, index) {
                ch.history = Array.isArray(ch.history) ? ch.history : [];
                ch.history.push({
                    id: "msg_" + baseTime + "_" + index + "_" + Math.random().toString(36).slice(2, 6),
                    role: "user",
                    content: "[小红书] " + title,
                    parts: [{ type: "html", text: cardHtml }],
                    aiContext: aiSummary,
                    timestamp: baseTime + index
                });
            });
            if (typeof saveData === "function") saveData();
            if (typeof renderChatList === "function") renderChatList();
            var first = characters[0];
            var isMulti = characters.length > 1;
            S.shareNoteId = null;
            S.sharePickerOpen = false;
            S.shareSelectedIds = [];
            S.shareSending = false;
            renderModals();
            if (isMulti) {
                if (typeof switchScreen === "function") switchScreen("chat-list-screen");
                notice("已发送给 " + characters.length + " 位好友");
            } else {
                if (typeof switchScreen === "function") switchScreen("chat-room-screen");
                window.currentChatId = first.id;
                window.currentChatType = "private";
                if (typeof openChatRoom === "function") openChatRoom(first.id, "private");
            }
        } catch (error) {
            S.shareSending = false;
            syncSharePickerSelection();
            notice("分享失败，请重试");
        }
    }
    function sendShareToCharacter(characterId) {
        if (S.shareSending || !characterId) return;
        var layer = el("xhs-share-layer");
        if (layer) {
            var id = String(characterId);
            var row = layer.querySelector('.xhs-share-target[data-character-id="' + id.replace(/"/g, '\\"') + '"]');
            if (row) row.classList.add("is-pressed");
        }
        var note = S.shareNoteId ? findNote(S.shareNoteId) : null;
        if (!note) { closeShareFlow(); return; }
        var target = getWechatShareCharacters().filter(function (ch) { return String(ch.id) === String(characterId); })[0];
        if (!target) { notice("该微信好友不存在"); return; }
        sendXhsShareToCharacters(note, [target]);
    }
    function sendShareToSelectedFriends() {
        if (S.shareSending) return;
        var note = S.shareNoteId ? findNote(S.shareNoteId) : null;
        if (!note) { closeShareFlow(); return; }
        var selected = (S.shareSelectedIds || []).slice();
        if (!selected.length) return;
        var all = getWechatShareCharacters();
        var characters = selected.map(function (id) {
            return all.filter(function (ch) { return String(ch.id) === id; })[0];
        }).filter(Boolean);
        if (!characters.length) { notice("请选择微信好友"); return; }
        sendXhsShareToCharacters(note, characters);
    }
    function openSharedNoteFromChat(noteId) {
        if (!noteId) return;
        var note = findNote(noteId);
        if (!note) {
            reloadState();
            note = findNote(noteId);
        }
        S.shareNoteId = null;
        S.sharePickerOpen = false;
        S.shareSelectedIds = [];
        S.shareSending = false;
        if (typeof switchScreen === "function") switchScreen("xiaohongshu-screen");
        if (!note) {
            notice("这篇笔记已不存在");
            return;
        }
        openNote(noteId);
    }
    function bindShareCardOpenFromChat() {
        if (window.__xhsShareCardOpenBound) return;
        window.__xhsShareCardOpenBound = true;
        document.addEventListener("click", function (event) {
            var target = event.target;
            if (!target || !target.closest) return;
            var card = target.closest(".xhs-share-card[data-xhs-share-note]");
            if (!card) return;
            var noteId = card.getAttribute("data-xhs-share-note");
            if (!noteId) return;
            event.preventDefault();
            event.stopPropagation();
            openSharedNoteFromChat(noteId);
        }, true);
    }
    function handleShareNote(note) {
        if (!note) return;
        openShareSheet(note.id);
    }

    // ============================================================
    // 交互：发布
    // ============================================================
    function readImageFileToDraftImage(file) {
        return new Promise(function (resolve) {
            if (!file) return resolve(null);
            var image = new Image();
            var objectUrl = URL.createObjectURL(file);
            image.onload = function () {
                var canvas = document.createElement("canvas");
                var maxSize = 960;
                var sourceWidth = image.width;
                var sourceHeight = image.height;
                var sourceX = 0;
                var sourceY = 0;
                if (sourceHeight / sourceWidth > XHS_MAX_IMAGE_HEIGHT_RATIO) {
                    sourceHeight = Math.round(sourceWidth * XHS_MAX_IMAGE_HEIGHT_RATIO);
                    sourceY = Math.round((image.height - sourceHeight) / 2);
                }
                var width = sourceWidth;
                var height = sourceHeight;
                if (width > maxSize || height > maxSize) {
                    if (width > height) {
                        height = Math.round(height / width * maxSize);
                        width = maxSize;
                    } else {
                        width = Math.round(width / height * maxSize);
                        height = maxSize;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                var context = canvas.getContext("2d");
                if (!context) {
                    URL.revokeObjectURL(objectUrl);
                    return resolve(null);
                }
                context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
                // mie 不用 IndexedDB：直接以 dataURL 存进草稿，最终写入 note.images。
                var dataUrl = canvas.toDataURL("image/jpeg", 0.82);
                URL.revokeObjectURL(objectUrl);
                resolve({ dataUrl: dataUrl, width: canvas.width, height: canvas.height, description: "", filter: "none", crop: "original" });
            };
            image.onerror = function () { URL.revokeObjectURL(objectUrl); resolve(null); };
            image.src = objectUrl;
        });
    }
    async function handleLibraryImagesChange(files) {
        var list = Array.prototype.slice.call(files || []).filter(Boolean);
        if (!list.length) return;
        var current = Array.isArray(S.imageLibrary) ? S.imageLibrary.slice() : [];
        var remaining = XHS_IMAGE_LIBRARY_MAX - current.length;
        if (remaining <= 0) {
            notice("图片库最多 " + XHS_IMAGE_LIBRARY_MAX + " 张图片");
            return;
        }
        var overflow = list.length > remaining;
        list = list.slice(0, remaining);
        var added = [];
        for (var index = 0; index < list.length; index += 1) {
            var item = await readImageFileToDraftImage(list[index]);
            if (!item) continue;
            added.push({
                id: "xhs_lib_" + Date.now() + "_" + index + "_" + Math.random().toString(36).slice(2, 7),
                dataUrl: item.dataUrl,
                width: item.width,
                height: item.height,
                createdAt: Date.now()
            });
        }
        if (!added.length) {
            notice("图片读取失败");
            return;
        }
        if (!persistImageLibrary(current.concat(added))) {
            notice("存储空间不足，请先删除部分图片");
            return;
        }
        notice(overflow
            ? "已添加 " + added.length + " 张，图片库最多 " + XHS_IMAGE_LIBRARY_MAX + " 张"
            : "已添加 " + added.length + " 张图片");
        if (S.settingsOpen) renderSettingsPage();
    }
    function handleLibraryImageRemove(id) {
        var current = Array.isArray(S.imageLibrary) ? S.imageLibrary.slice() : [];
        var next = current.filter(function (item) { return item && item.id !== id; });
        if (next.length === current.length) return;
        persistImageLibrary(next);
        if (S.settingsOpen) renderSettingsPage();
    }
    async function handleImageChange(files) {
        var list = Array.prototype.slice.call(files || []).filter(function (file) { return Boolean(file); });
        if (!list.length) return;
        var images = Array.isArray(S.draft.images) ? S.draft.images.slice() : [];
        var remaining = XHS_MAX_PUBLISH_IMAGES - images.length;
        if (remaining <= 0) {
            notice("最多上传 " + XHS_MAX_PUBLISH_IMAGES + " 张图片");
            return;
        }
        var overflow = list.length > remaining;
        list = list.slice(0, remaining);
        for (var index = 0; index < list.length; index += 1) {
            var item = await readImageFileToDraftImage(list[index]);
            if (item) images.push(item);
        }
        S.draft.images = images;
        if (images.length > 0) S.draft.image = {};
        renderModals();
        if (overflow) notice("最多上传 " + XHS_MAX_PUBLISH_IMAGES + " 张图片");
    }
    async function handleVideoChange(file) {
        if (!file) return;
        var maxBytes = 1.5 * 1024 * 1024;
        if (file.size && file.size > maxBytes) {
            notice("视频超过 1.5MB，无法本地保存");
            return;
        }
        var dataUrl = await new Promise(function (resolve) {
            var reader = new FileReader();
            reader.onload = function () { resolve(typeof reader.result === "string" ? reader.result : ""); };
            reader.onerror = function () { resolve(""); };
            reader.readAsDataURL(file);
        });
        if (!dataUrl || !/^data:video\//i.test(dataUrl)) {
            notice("无法读取该视频");
            return;
        }
        S.draft.videoDataUrl = dataUrl;
        S.draft.videoName = file.name || "视频";
        renderModals();
    }
    async function handleAvatarChange(file) {
        if (!file) return;
        var dataUrl = await new Promise(function (resolve) {
            var image = new Image();
            var objectUrl = URL.createObjectURL(file);
            image.onload = function () {
                var size = 320;
                var canvas = document.createElement("canvas");
                canvas.width = size;
                canvas.height = size;
                var context = canvas.getContext("2d");
                if (!context) { URL.revokeObjectURL(objectUrl); return resolve(""); }
                var side = Math.min(image.width, image.height);
                var sx = Math.round((image.width - side) / 2);
                var sy = Math.round((image.height - side) / 2);
                context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
                URL.revokeObjectURL(objectUrl);
                resolve(canvas.toDataURL("image/jpeg", 0.85));
            };
            image.onerror = function () { URL.revokeObjectURL(objectUrl); resolve(""); };
            image.src = objectUrl;
        });
        if (!dataUrl) { notice("无法读取该图片"); return; }
        if (S.profileDraft) {
            S.profileDraft.avatar = dataUrl;
            renderModals();
        }
    }
    async function handleProfileCoverChange(file) {
        if (!file) return;
        var image = new Image();
        var objectUrl = URL.createObjectURL(file);
        image.onload = function () {
            var canvas = document.createElement("canvas");
            var maxWidth = 1440;
            var width = image.width;
            var height = image.height;
            if (width > maxWidth) {
                height = Math.round(height / width * maxWidth);
                width = maxWidth;
            }
            canvas.width = width;
            canvas.height = height;
            var context = canvas.getContext("2d");
            if (!context) {
                URL.revokeObjectURL(objectUrl);
                return;
            }
            context.drawImage(image, 0, 0, width, height);
            var dataUrl = canvas.toDataURL("image/jpeg", 0.84);
            URL.revokeObjectURL(objectUrl);
            saveCoverToStorage(dataUrl);
            S.imageMap[XHS_COVER_LOCAL_KEY] = dataUrl;
            persist(Object.assign({}, S.state, {
                profile: Object.assign({}, S.state.profile, { coverImageAssetId: XHS_COVER_LOCAL_KEY })
            }));
            refresh();
        };
        image.onerror = function () { URL.revokeObjectURL(objectUrl); };
        image.src = objectUrl;
    }
    function resetComposeDraft() {
        S.draft = { type: "post", title: "", body: "", tags: [], image: {}, images: [], videoDataUrl: "", videoName: "", videoDescription: "", location: "", mentionIds: [], activeDraftId: null };
        S.tagInput = "";
        S.publishDraftsOpen = false;
    }
    function composeMentionsFromIds(ids) {
        return (ids || []).map(function (id) {
            var character = S.characters.find(function (item) { return item.id === id; });
            if (!character) return null;
            return { id: character.id, name: resolveCharacterXiaohongshuDisplayName(character) || character.name || "角色" };
        }).filter(Boolean);
    }
    function composeDraftHasContent() {
        return Boolean((S.draft.title || "").trim() || (S.draft.body || "").trim() || (S.draft.images && S.draft.images.length)
            || S.draft.videoDataUrl || (S.draft.videoDescription || "").trim() || (S.draft.location || "").trim()
            || (S.draft.mentionIds && S.draft.mentionIds.length));
    }
    function handleSaveDraft() {
        if (!composeDraftHasContent()) { notice("草稿为空"); return; }
        var snapshot = {
            id: S.draft.activeDraftId || ("xhs_draft_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
            type: S.draft.type === "video" ? "video" : "post",
            title: (S.draft.title || "").trim(),
            body: S.draft.body || "",
            tagInput: S.tagInput || "",
            images: Array.isArray(S.draft.images) ? S.draft.images : [],
            videoDataUrl: S.draft.videoDataUrl || undefined,
            videoName: S.draft.videoName || undefined,
            videoDescription: S.draft.videoDescription || "",
            location: (S.draft.location || "").trim() || undefined,
            mentions: composeMentionsFromIds(S.draft.mentionIds),
            createdAt: new Date().toISOString()
        };
        var others = (S.state.publishDrafts || []).filter(function (item) { return item.id !== snapshot.id; });
        persist(Object.assign({}, S.state, { publishDrafts: normalizeXiaohongshuPublishDrafts([snapshot].concat(others)) }));
        resetComposeDraft();
        S.composeOpen = false;
        renderModals();
        notice("已保存到草稿箱");
    }
    function handleLoadDraft(draftId) {
        var draft = (S.state.publishDrafts || []).find(function (item) { return item.id === draftId; });
        if (!draft) return;
        resetComposeDraft();
        S.draft = {
            type: draft.type === "video" ? "video" : "post",
            title: draft.title || "",
            body: draft.body || "",
            tags: [],
            image: {},
            images: Array.isArray(draft.images) ? draft.images.map(function (img) { return Object.assign({}, img, { filter: normalizeXiaohongshuNoteImageFilter(img.filter), crop: normalizeXiaohongshuNoteCrop(img.crop) }); }) : [],
            videoDataUrl: draft.videoDataUrl || "",
            videoName: draft.videoName || "",
            videoDescription: draft.videoDescription || "",
            location: draft.location || "",
            mentionIds: (draft.mentions || []).map(function (m) { return m.id; }).filter(Boolean),
            activeDraftId: draft.id
        };
        S.tagInput = draft.tagInput || "";
        S.publishDraftsOpen = false;
        renderModals();
    }
    function handleDeleteDraft(draftId) {
        persist(Object.assign({}, S.state, {
            publishDrafts: (S.state.publishDrafts || []).filter(function (item) { return item.id !== draftId; })
        }));
        if (S.draft.activeDraftId === draftId) S.draft.activeDraftId = null;
        renderModals();
    }
    async function handlePublish() {
        if (S.busy !== "idle" || (!S.draft.title.trim() && !S.draft.body.trim())) return;
        setBusy("publish");
        try {
            var publishType = S.draft.type === "video" ? "video" : "post";
            var mentionList = composeMentionsFromIds(S.draft.mentionIds);
            var userNote = createUserXiaohongshuNote(
                {
                    title: S.draft.title, body: S.draft.body,
                    tags: S.tagInput.split(/[,，、#\s]+/).filter(Boolean),
                    image: S.draft.image,
                    images: publishType === "video" ? [] : S.draft.images,
                    type: publishType,
                    videoDataUrl: publishType === "video" ? S.draft.videoDataUrl : undefined,
                    videoDescription: publishType === "video" ? S.draft.videoDescription : undefined,
                    location: S.draft.location,
                    mentions: mentionList
                },
                S.state.profile
            );
            var current = saveXiaohongshuState(Object.assign({}, S.state, {
                notes: [userNote].concat(S.state.notes),
                publishDrafts: S.draft.activeDraftId ? (S.state.publishDrafts || []).filter(function (item) { return item.id !== S.draft.activeDraftId; }) : (S.state.publishDrafts || [])
            }));
            S.state = current;
            S.composeOpen = false;
            resetComposeDraft();
            refreshAfterStateChange();

            setBusy("npc-reaction");
            var npcReaction = await generateXiaohongshuNpcReactionForUserPost(userNote, current.settings);
            var npcApplied = applyNpcReaction(userNote, npcReaction);
            // 涨粉数本地计算：互动数据 + 内容热度 / 转粉倾向；分批写入 pendingGrowth，稍后本地到账（不额外调 API）
            var growthPlan = planXhsFollowerGrowth(userNote, npcApplied.note, npcReaction);
            var nextAfterNpc = Object.assign({}, current, {
                notes: current.notes.map(function (note) { return note.id === userNote.id ? npcApplied.note : note; }),
                notifications: npcApplied.notifications.concat(current.notifications),
                pendingGrowth: (current.pendingGrowth || []).concat(growthPlan.batches)
            });
            current = saveXiaohongshuState(nextAfterNpc);
            S.state = current;
            refreshAfterStateChange();

            setBusy("character-reaction");
            // 候选角色：参与角色 + 关注的角色；不是每次发帖所有角色都会评论，按帖子内容和角色关系决定
            var candidateCharacterIds = Array.from(new Set(
                current.settings.participantCharacterIds.concat(Array.from(followedCharacterIds()))
            ));
            var maxCharacterComments = 2;
            var addedCharacterComments = 0;
            for (var index = 0; index < candidateCharacterIds.length && addedCharacterComments < maxCharacterComments; index += 1) {
                var characterId = candidateCharacterIds[index];
                var character = S.characters.find(function (item) { return item.id === characterId; });
                if (!character) continue;
                var latestNote = current.notes.find(function (note) { return note.id === userNote.id; }) || userNote;
                var characterFollowsUser = characterFollowerIds().has(character.id);
                var userFollowsCharacter = followedCharacterIds().has(character.id);
                if (!shouldXiaohongshuCharacterCommentOnUserPost(character, latestNote, current.settings.sendToCharacterProbability, {
                    characterFollowsUser: characterFollowsUser,
                    userFollowsCharacter: userFollowsCharacter
                })) continue;
                var reaction = await generateXiaohongshuCharacterReactionToUserPost(characterId, latestNote, current.settings);
                if (!reaction || !reaction.comment.trim()) continue;
                var applied = applyCharacterReaction(latestNote, character, reaction);
                addedCharacterComments += 1;
                var addedComment = findAddedCharacterComment(latestNote, applied.note, character);
                var nextAfterCharacter = Object.assign({}, current, {
                    notes: current.notes.map(function (note) { return note.id === latestNote.id ? applied.note : note; }),
                    notifications: applied.notifications.concat(current.notifications)
                });
                if (addedComment) {
                    recordXiaohongshuCommentEvent({
                        characterId: character.id,
                        characterName: character.name,
                        note: latestNote,
                        comment: addedComment,
                        liked: reaction.liked,
                        saved: reaction.saved
                    });
                    recordCharacterThreadCommentEvents(character, latestNote, applied.note, applied.threadComments);
                }
                if (reaction.followedAuthor) {
                    var charFollowerAccount = makeCharacterAccount(character);
                    charFollowerAccount.sourceNoteId = latestNote.id;
                    charFollowerAccount.sourceNoteTitle = latestNote.title;
                    charFollowerAccount.sourceType = "character";
                    var followerResult = addFollowersToState(nextAfterCharacter, [charFollowerAccount], latestNote);
                    nextAfterCharacter = followerResult.next;
                    if (followerResult.added.length > 0) {
                        nextAfterCharacter = appendXhsGrowthLog(nextAfterCharacter, {
                            noteId: latestNote.id,
                            noteTitle: latestNote.title,
                            delta: 1,
                            followerNames: [charFollowerAccount.name],
                            kind: "character"
                        });
                        recordXiaohongshuFollowUserEvent({
                            characterId: character.id,
                            characterName: character.name,
                            userDisplayName: latestNote.authorName
                        });
                    }
                }
                current = saveXiaohongshuState(nextAfterCharacter);
                S.state = current;
                refreshAfterStateChange();
            }
            current = saveXiaohongshuState(xhsFinalizeGrowthSchedule(current));
            S.state = current;
            schedulePendingGrowth();
            refreshAfterStateChange();
            notice("小红书笔记已发布");
        } catch (err) {
            handleGenerationError(err, "暂时无法发布小红书笔记");
        } finally {
            setBusy("idle");
        }
    }
    function updatePublishSubmitState() {
        var sheet = el("xhs-publish-sheet");
        if (!sheet) return;
        var submit = sheet.querySelector(".xhs-publish-submit-btn");
        if (submit) {
            var canSubmit = S.busy === "idle" && (S.draft.title.trim() || S.draft.body.trim());
            submit.disabled = !canSubmit;
        }
    }

    // ============================================================
    // 交互：消息 / 私信
    // ============================================================
    function createOutgoingDmMessage(thread, text, createdAt) {
        var userName = S.state.profile.nickname || "我";
        var message = makeXiaohongshuNotification({
            type: "dm",
            actorName: userName,
            text: text,
            thumbnailText: "私信",
            direction: "outgoing",
            threadId: thread.id,
            threadName: thread.actorName,
            unread: false
        });
        message.createdAt = createdAt || new Date().toISOString();
        return message;
    }
    function handleSendDmMessage(thread) {
        var text = S.dmDraft.trim();
        if (!text || S.busy !== "idle") return;
        S.dmDraft = "";
        S.dmEmojiOpen = false;
        var userMessage = createOutgoingDmMessage(thread, text);
        persist(Object.assign({}, S.state, {
            notifications: [userMessage].concat(S.state.notifications)
        }));
        refreshAfterStateChange();
    }
    async function handleGenerateDmReply(thread) {
        if (S.busy !== "idle") return;
        setBusy("dm-reply");
        S.dmEmojiOpen = false;
        var pendingText = S.dmDraft.trim();
        var pendingMessage = pendingText ? createOutgoingDmMessage(thread, pendingText, new Date().toISOString()) : null;
        if (pendingMessage) S.dmDraft = "";
        var current = pendingMessage
            ? saveXiaohongshuState(Object.assign({}, S.state, {
                notifications: [pendingMessage].concat(S.state.notifications)
            }))
            : S.state;
        if (pendingMessage) { S.state = current; refreshAfterStateChange(); }
        var threadId = thread.id;
        var threadName = thread.actorName;
        var userName = S.state.profile.nickname || "我";
        var baseMessages = pendingMessage ? thread.notifications.concat([pendingMessage]) : thread.notifications;
        var latestUserText = pendingMessage
            ? pendingMessage.text
            : (baseMessages.slice().reverse().find(function (message) { return message.direction === "outgoing"; }) || {}).text || "";
        if (!latestUserText) {
            setBusy("idle");
            notice("请先发送一条私信");
            return;
        }
        try {
            var reply = await generateXiaohongshuNpcDmReply({
                threadName: threadName,
                userName: userName,
                messages: baseMessages,
                latestUserText: latestUserText,
                settings: current.settings
            });
            var replies = (reply.messages || []).filter(Boolean).map(function (message, index) {
                var made = makeXiaohongshuNotification({
                    type: "dm",
                    actorName: threadName,
                    text: message,
                    thumbnailText: "私信",
                    direction: "incoming",
                    threadId: threadId,
                    threadName: threadName,
                    unread: S.selectedDmThreadId !== threadId
                });
                made.createdAt = new Date(Date.now() + index + 1).toISOString();
                return made;
            });
            if (replies.length > 0) {
                current = saveXiaohongshuState(Object.assign({}, current, {
                    notifications: replies.concat(current.notifications)
                }));
                S.state = current;
            }
        } catch (err) {
            handleGenerationError(err, "暂时无法生成私信回复");
        } finally {
            setBusy("idle");
        }
    }
    function handleOpenMessagePanel(panel) {
        S.selectedDmThreadId = null;
        S.messagePanel = panel;
        var hasUnread = false;
        var notifications = S.state.notifications.map(function (noticeItem) {
            var matches = panel === "engagement"
                ? noticeItem.type === "like" || noticeItem.type === "save"
                : noticeItem.type === panel;
            if (!noticeItem.unread || !matches) return noticeItem;
            hasUnread = true;
            return Object.assign({}, noticeItem, { unread: false });
        });
        if (hasUnread) persist(Object.assign({}, S.state, { notifications: notifications }));
        refresh();
    }
    function handleOpenDmThread(thread) {
        S.messagePanel = null;
        S.selectedDmThreadId = thread.id;
        S.dmDraft = "";
        S.dmEmojiOpen = false;
        var noticeIds = new Set(thread.notifications.map(function (noticeItem) { return noticeItem.id; }));
        var hasUnread = false;
        var notifications = S.state.notifications.map(function (noticeItem) {
            if (!noticeItem.unread || !noticeIds.has(noticeItem.id)) return noticeItem;
            hasUnread = true;
            return Object.assign({}, noticeItem, { unread: false });
        });
        if (hasUnread) persist(Object.assign({}, S.state, { notifications: notifications }));
        refresh();
    }
    function closeDmThread() {
        S.selectedDmThreadId = null;
        S.dmDraft = "";
        S.dmEmojiOpen = false;
        refresh();
    }

    // ============================================================
    // 交互：弹层
    // ============================================================
    function openCompose() {
        S.composeOpen = true;
        S.publishDraftsOpen = false;
        renderModals();
    }
    function closeCompose() {
        S.composeOpen = false;
        S.publishDraftsOpen = false;
        renderModals();
    }
    function openSettings() {
        S.profileMenuOpen = false;
        S.settingsDraft = JSON.parse(JSON.stringify(S.state.settings));
        S.expandedPrompts = {};
        S.expandedSettingGroups = {};
        S.settingsOpen = true;
        applyXhsTheme(S.settingsDraft.theme);
        renderSettingsPage();
    }
    function closeSettings() {
        S.settingsOpen = false;
        S.settingsDraft = null;
        applyXhsTheme(S.state.settings.theme);
        renderSettingsPage();
    }
    function handleSaveSettings() {
        var draft = S.settingsDraft;
        persist(Object.assign({}, S.state, {
            settings: Object.assign({}, draft, {
                theme: draft.theme === "dark" ? "dark" : "light",
                bilingualTranslationPrompt: (draft.bilingualTranslationPrompt || "").trim() || DEFAULT_XIAOHONGSHU_SETTINGS.bilingualTranslationPrompt,
                sendToCharacterProbability: Math.max(0, Math.min(100, Number(draft.sendToCharacterProbability) || 0)),
                fame: normalizeXiaohongshuFame(draft.fame),
                preferencePrompt: String(draft.preferencePrompt || "").trim().slice(0, 2000),
                discoverFeedCount: normalizeXiaohongshuFeedCount(draft.discoverFeedCount, 6),
                videoFeedCount: normalizeXiaohongshuFeedCount(draft.videoFeedCount, 6),
                characterEmojiAllowedIds: Array.from(new Set(Array.isArray(draft.characterEmojiAllowedIds) ? draft.characterEmojiAllowedIds : [])),
                dislikedNotes: normalizeXiaohongshuDislikedNotes(draft.dislikedNotes)
            })
        }));
        S.bilingualExpanded = !S.state.settings.collapseBilingualTranslation;
        closeSettings();
    }
    function openProfileEdit() {
        S.profileDraft = JSON.parse(JSON.stringify(S.state.profile));
        S.profileOpen = true;
        renderModals();
    }
    function closeProfileEdit() {
        S.profileOpen = false;
        S.profileDraft = null;
        renderModals();
    }
    function handleSaveProfile() {
        var stats = profileStats();
        persist(Object.assign({}, S.state, {
            profile: Object.assign({}, S.profileDraft, {
                followingCount: stats.followingCount,
                followerCount: stats.followerCount,
                likedAndSavedCount: stats.likedAndSavedCount
            })
        }));
        closeProfileEdit();
        refresh();
    }
    function closeConfirm() {
        S.deleteTarget = null;
        S.pendingFeedAction = null;
        S.pendingGenerate = null;
        S.noteMenuNoteId = null;
        renderModals();
    }

    // ============================================================
    // 交互：视频滑动切换
    // ============================================================
    function getSiblingVideo(direction) {
        var index = activeVideoNoteIndex();
        if (index < 0) return undefined;
        var notes = videoNotes();
        var nextIndex = direction === "previous" ? index - 1 : index + 1;
        return notes[nextIndex];
    }
    function settleVideoDrag(nextNoteId) {
        if (S.videoSettleTimer !== null) window.clearTimeout(S.videoSettleTimer);
        S.videoSettleTimer = window.setTimeout(function () {
            if (nextNoteId) S.selectedNoteId = nextNoteId;
            S.videoDragSettling = false;
            S.videoDragOffset = 0;
            S.videoDragDirection = null;
            S.videoSettleTimer = null;
            S.captionMeasured = false;
            refresh();
        }, 190);
    }
    function animateSiblingVideo(direction) {
        var note = selectedNote();
        if (!note || note.type !== "video" || S.videoCommentsOpen) return false;
        var nextVideo = getSiblingVideo(direction);
        if (!nextVideo) return false;
        var height = (el("xhs-screen-video") || {}).clientHeight || window.innerHeight;
        S.videoDragSettling = true;
        S.videoDragDirection = direction;
        S.videoDragOffset = direction === "next" ? -height : height;
        settleVideoDrag(nextVideo.id);
        return true;
    }
    function handleVideoWheel(event) {
        if (S.videoCommentsOpen) return;
        var absY = Math.abs(event.deltaY);
        if (absY < 42 || absY < Math.abs(event.deltaX)) return;
        event.preventDefault();
        var now = Date.now();
        if (now - S.videoLastWheelAt < 520) return;
        S.videoLastWheelAt = now;
        animateSiblingVideo(event.deltaY > 0 ? "next" : "previous");
    }
    function handleVideoTouchStart(event) {
        if (S.videoCommentsOpen) return;
        if (S.videoSettleTimer !== null) {
            window.clearTimeout(S.videoSettleTimer);
            S.videoSettleTimer = null;
        }
        S.videoDragSettling = false;
        S.videoDragOffset = 0;
        S.videoDragDirection = null;
        var touch = event.touches[0];
        S.videoSwipeStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
    }
    function handleVideoTouchMove(event) {
        if (S.videoCommentsOpen) return;
        var start = S.videoSwipeStart;
        var touch = event.touches[0];
        if (!start || !touch) return;
        var deltaX = touch.clientX - start.x;
        var deltaY = touch.clientY - start.y;
        var absY = Math.abs(deltaY);
        if (absY < 2 || absY < Math.abs(deltaX) * 1.12) return;
        var direction = deltaY < 0 ? "next" : "previous";
        var nextVideo = getSiblingVideo(direction);
        if (!nextVideo) {
            S.videoDragOffset = 0;
            S.videoDragDirection = null;
            return;
        }
        event.preventDefault();
        S.videoDragSettling = false;
        S.videoDragDirection = direction;
        S.videoDragOffset = deltaY;
        renderScreens();
    }
    function handleVideoTouchEnd(event) {
        if (S.videoCommentsOpen) return;
        var start = S.videoSwipeStart;
        S.videoSwipeStart = null;
        var touch = event.changedTouches[0];
        if (!start || !touch) return;
        var deltaX = touch.clientX - start.x;
        var deltaY = touch.clientY - start.y;
        var absY = Math.abs(deltaY);
        if (absY < 56 || absY < Math.abs(deltaX) * 1.15) {
            S.videoDragSettling = true;
            S.videoDragOffset = 0;
            settleVideoDrag();
            return;
        }
        var direction = deltaY < 0 ? "next" : "previous";
        var nextVideo = getSiblingVideo(direction);
        if (!nextVideo) {
            S.videoDragSettling = true;
            S.videoDragOffset = 0;
            settleVideoDrag();
            return;
        }
        var height = (el("xhs-screen-video") || {}).clientHeight || window.innerHeight;
        S.videoDragSettling = true;
        S.videoDragDirection = direction;
        S.videoDragOffset = direction === "next" ? -height : height;
        settleVideoDrag(nextVideo.id);
    }
    function handleMainScroll(event) {
        var mainEl = event.currentTarget;
        S.mainScrollTop = mainEl.scrollTop;
        if (!S.selectedNoteId && (S.selectedTab === "home" || S.selectedTab === "video")) {
            if (mainEl.scrollHeight - mainEl.scrollTop - mainEl.clientHeight < 480) {
                if (feedLoadMore(S.selectedTab === "video" ? "video" : "home")) {
                    if (S.selectedTab === "video") renderVideoPane(); else renderHomePane();
                }
            }
            return;
        }
        if (S.selectedTab !== "profile") {
            if (S.profileTopbarVisible) {
                S.profileTopbarVisible = false;
                renderProfilePane();
            }
            return;
        }
        var nextVisible = event.currentTarget.scrollTop >= 58;
        if (S.profileTopbarVisible !== nextVisible) {
            S.profileTopbarVisible = nextVisible;
            var topbar = el("xhs-pane-profile") && el("xhs-pane-profile").querySelector(".cp-xhs-profile-topbar");
            if (topbar) topbar.className = "cp-xhs-profile-topbar " + (nextVisible ? "is-visible" : "");
        }
    }

    // ============================================================
    // 返回逻辑
    // ============================================================
    function handleBackIntercept() {
        if (S.shareNoteId) {
            if (S.shareSending) return true;
            if (S.sharePickerOpen) { S.sharePickerOpen = false; S.shareSelectedIds = []; renderModals(); }
            else closeShareFlow();
            return true;
        }
        if (S.profileMenuOpen) {
            S.profileMenuOpen = false;
            renderModals();
            return true;
        }
        if (S.selectedDmThreadId) {
            closeDmThread();
            return true;
        }
        if (S.selectedNoteId) {
            closeNote();
            return true;
        }
        if (S.characterProfileId) {
            closeCharacterProfile();
            return true;
        }
        if (S.profilePanel) {
            S.profilePanel = null;
            renderModals();
            return true;
        }
        if (S.messagePanel) {
            S.messagePanel = null;
            refresh();
            return true;
        }
        return false;
    }

    // ============================================================
    // 事件绑定
    // ============================================================
    var ACTIONS = {
        "topbar-search": function () { notice("搜索功能暂未开放"); },
        "home-feed-tab": function (target) {
            // 点击顶栏「关注 / 发现 / 视频」文字：先弹确认框，点确定后切换并刷新该页内容
            var tab = target.getAttribute("data-tab");
            if (S.selectedTab !== "home" || S.busy !== "idle") return;
            requestGenerateConfirm({ kind: "refresh", tab: tab });
        },
        "tab": function (target) {
            var tab = target.getAttribute("data-tab");
            if (S.selectedTab === tab) return;
            S.selectedTab = tab;
            S.profileTopbarVisible = false;
            S.profileMenuOpen = false;
            if (tab !== "messages") {
                S.messagePanel = null;
                S.selectedDmThreadId = null;
                S.dmEmojiOpen = false;
            }
            refresh();
        },
        "publish-open": function () { openCompose(); },
        "publish-close": function () { closeCompose(); },
        "publish-pick-image": function () {
            var input = el("xhs-publish-file-input");
            if (input) input.click();
        },
        "publish-image-desc": function () {
            if (Array.isArray(S.draft.images) && S.draft.images.length > 0) return;
            S.draft.image = { description: "" };
            renderModals();
        },
        "publish-cancel-image": function () {
            S.draft.image = {};
            if (Array.isArray(S.draft.images) && S.draft.images.length > 0) S.draft.images = [];
            renderModals();
        },
        "publish-remove-image": function (target) {
            var index = Number(target.getAttribute("data-index"));
            if (!Array.isArray(S.draft.images) || !(index >= 0 && index < S.draft.images.length)) return;
            S.draft.images.splice(index, 1);
            renderModals();
        },
        "publish-type": function (target) {
            var nextType = target.getAttribute("data-type") === "video" ? "video" : "post";
            if (S.draft.type === nextType) return;
            S.draft.type = nextType;
            renderModals();
        },
        "publish-pick-video": function () {
            var input = el("xhs-publish-video-input");
            if (input) input.click();
        },
        "publish-remove-video": function () {
            S.draft.videoDataUrl = "";
            S.draft.videoName = "";
            renderModals();
        },
        "publish-image-filter": function (target) {
            var index = Number(target.getAttribute("data-index"));
            if (!Array.isArray(S.draft.images) || !S.draft.images[index]) return;
            var current = normalizeXiaohongshuNoteImageFilter(S.draft.images[index].filter);
            var pos = XHS_IMAGE_FILTER_OPTIONS.findIndex(function (o) { return o.id === current; });
            S.draft.images[index].filter = XHS_IMAGE_FILTER_OPTIONS[(pos + 1) % XHS_IMAGE_FILTER_OPTIONS.length].id;
            renderModals();
        },
        "publish-image-crop": function (target) {
            var index = Number(target.getAttribute("data-index"));
            if (!Array.isArray(S.draft.images) || !S.draft.images[index]) return;
            var current = normalizeXiaohongshuNoteCrop(S.draft.images[index].crop);
            var pos = XHS_IMAGE_CROP_OPTIONS.findIndex(function (o) { return o.id === current; });
            S.draft.images[index].crop = XHS_IMAGE_CROP_OPTIONS[(pos + 1) % XHS_IMAGE_CROP_OPTIONS.length].id;
            renderModals();
        },
        "publish-add-tag": function (target) {
            var tag = String(target.getAttribute("data-tag") || "").trim();
            if (!tag) return;
            var existing = S.tagInput.split(/[,，、#\s]+/).filter(Boolean);
            if (existing.indexOf(tag) < 0) existing.push(tag);
            S.tagInput = existing.join(" ");
            renderModals();
        },
        "publish-toggle-mention": function (target) {
            var id = target.getAttribute("data-id");
            if (!id) return;
            var ids = Array.isArray(S.draft.mentionIds) ? S.draft.mentionIds.slice() : [];
            var pos = ids.indexOf(id);
            if (pos >= 0) ids.splice(pos, 1); else ids.push(id);
            S.draft.mentionIds = ids;
            renderModals();
        },
        "publish-save-draft": function () { handleSaveDraft(); },
        "publish-drafts-open": function () { S.publishDraftsOpen = true; renderModals(); },
        "publish-drafts-close": function () { S.publishDraftsOpen = false; renderModals(); },
        "publish-draft-load": function (target) { handleLoadDraft(target.getAttribute("data-id")); },
        "publish-draft-delete": function (target) { handleDeleteDraft(target.getAttribute("data-id")); },
        "publish-submit": function () { requestPublishConfirm(); },
        "empty-generate": function () { requestGenerateConfirm({ kind: "feed" }); },
        "open-note": function (target) { openNote(target.getAttribute("data-note-id")); },
        "overview-open": function (target) { handleOpenMessagePanel(target.getAttribute("data-panel")); },
        "dm-open": function (target) {
            var thread = dmThreads().find(function (item) { return item.id === target.getAttribute("data-thread-id"); });
            if (thread) handleOpenDmThread(thread);
        },
        "dm-back": function () { closeDmThread(); },
        "dm-emoji-toggle": function () {
            S.dmEmojiOpen = !S.dmEmojiOpen;
            renderDmThread();
        },
        "dm-emoji": function (target) {
            S.dmDraft += target.getAttribute("data-emoji") || "";
            renderDmThread();
        },
        "dm-generate": function () {
            var thread = selectedDmThread();
            if (thread) requestGenerateConfirm({ kind: "dm-reply", threadId: thread.id });
        },
        "dm-send": function () {
            var thread = selectedDmThread();
            if (thread) handleSendDmMessage(thread);
        },
        "video-back": function () { closeNote(); },
        "video-comments-open": function () {
            S.videoCommentsOpen = true;
            S.commentComposerFocused = false;
            renderVideoDetail();
        },
        "video-comments-close": function () {
            S.videoCommentsOpen = false;
            S.commentEmojiOpen = false;
            S.commentMentionOpen = false;
            renderVideoDetail();
        },
        "caption-toggle": function () {
            S.videoCaptionExpanded = !S.videoCaptionExpanded;
            S.captionMeasured = true;
            renderVideoDetail();
        },
        "detail-back": function () { closeNote(); },
        "comment-composer-dismiss": function () { dismissCommentComposer(); },
        "detail-image-open": function (target) {
            if (commentComposerExpanded()) {
                dismissCommentComposer();
                return;
            }
            S.imageViewerIndex = Math.max(0, Number(target.getAttribute("data-image-index")) || 0);
            renderDetailPage();
        },
        "image-viewer-close": function () {
            if (S.imageViewerIndex == null) return;
            S.imageViewerIndex = null;
            renderDetailPage();
        },
        "image-viewer-keep": function () { /* 点击弹层内容不关闭 */ },
        "detail-share": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) openShareSheet(note.id);
        },
        "share-close": function () { closeShareFlow(); },
        "share-open-picker": function () { openSharePicker(); },
        "share-picker-back": function () {
            if (S.shareSending) return;
            S.sharePickerOpen = false;
            S.shareSelectedIds = [];
            renderModals();
        },
        "share-friend-toggle": function (target) { toggleShareFriend(target.getAttribute("data-character-id")); },
        "share-recent-send": function (target) { sendShareToCharacter(target.getAttribute("data-character-id")); },
        "share-send": function () { sendShareToSelectedFriends(); },
        "detail-like": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) handleToggleLike(note);
        },
        "detail-save": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) handleToggleSave(note);
        },
        "detail-follow": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) handleToggleFollowAuthor(note);
        },
        "video-follow": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) handleToggleFollowAuthor(note);
        },
        "delete-note": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) requestDeleteNote(note);
        },
        "comment-prompt-focus": function () {
            if (!selectedNote()) return;
            S.commentComposerDismissed = false;
            S.commentComposerFocused = true;
            renderScreens();
            refocusCommentDraft();
        },
        "comment-thread-toggle": function (target) {
            if (!S.expandedCommentThreads) S.expandedCommentThreads = {};
            var threadId = target.getAttribute("data-comment-id");
            if (!threadId) return;
            S.expandedCommentThreads[threadId] = !S.expandedCommentThreads[threadId];
            renderScreens();
        },
        "comment-reply": function (target) {
            var note = selectedNote();
            if (!note) return;
            var comment = note.comments.find(function (item) { return item.id === target.getAttribute("data-comment-id"); });
            if (comment) {
                S.replyTarget = comment;
                S.commentComposerDismissed = false;
                S.commentComposerFocused = true;
            }
            renderScreens();
        },
        "comment-clear-reply": function () {
            S.replyTarget = null;
            renderScreens();
        },
        "comment-delete": function (target) {
            var note = selectedNote();
            if (!note) return;
            var comment = note.comments.find(function (item) { return item.id === target.getAttribute("data-comment-id"); });
            if (comment) requestDeleteComment(comment);
        },
        "comment-vote": function (target) {
            var note = selectedNote();
            if (!note) return;
            var comment = note.comments.find(function (item) { return item.id === target.getAttribute("data-comment-id"); });
            if (comment) handleVoteComment(comment, target.getAttribute("data-vote") === "dislike" ? "dislike" : "like");
        },
        "comment-send": function () { requestCommentConfirm(); },
        "load-more-comments": function (target) {
            var note = findNote(target.getAttribute("data-note-id"));
            if (note) requestGenerateConfirm({ kind: "more-comments", noteId: note.id });
        },
        "comment-sheet-tool": function (target) {
            var tool = target.getAttribute("data-tool") || "";
            if (tool === "mic") notice("语音评论暂未开放");
            else if (tool === "photo") notice("图片评论暂未开放");
            else notice("更多功能暂未开放");
        },
        "comment-emoji-search": function () { notice("搜索表情暂未开放"); },
        "emoji-category": function (target) {
            S.commentEmojiCategory = target.getAttribute("data-category") || "all";
            S.commentComposerDismissed = false;
            S.commentEmojiOpen = true;
            S.commentMentionOpen = false;
            S.commentComposerFocused = true;
            blurCommentDraftInputs();
            renderScreens();
        },
        "toolbar-panel": function (target) {
            var panel = target.getAttribute("data-panel");
            S.commentComposerDismissed = false;
            if (panel === "mention") {
                S.commentMentionOpen = !S.commentMentionOpen;
                S.commentEmojiOpen = false;
                S.commentComposerFocused = true;
                renderScreens();
                refocusCommentDraft();
            } else {
                var openingEmoji = !S.commentEmojiOpen;
                S.commentEmojiOpen = openingEmoji;
                S.commentMentionOpen = false;
                if (openingEmoji && !S.commentEmojiCategory) S.commentEmojiCategory = "all";
                S.commentComposerFocused = true;
                if (openingEmoji) blurCommentDraftInputs();
                renderScreens();
                if (!openingEmoji) refocusCommentDraft();
            }
        },
        "toolbar-send": function () { requestCommentConfirm(); },
        "mention-pick": function (target) {
            var displayName = target.getAttribute("data-name") || "";
            var mention = "@" + displayName;
            var base = S.commentDraft.replace(/\s+$/g, "");
            if (base.indexOf(mention) >= 0) S.commentDraft = base + " ";
            else S.commentDraft = base ? base + " " + mention + " " : mention + " ";
            S.commentMentionOpen = false;
            S.commentEmojiOpen = false;
            S.commentComposerDismissed = false;
            S.commentComposerFocused = true;
            renderScreens();
            refocusCommentDraft();
        },
        "emoji-pick": function (target) {
            var emojiId = target.getAttribute("data-emoji-id");
            if (emojiId && XHS_EMOJI_BY_ID[emojiId]) {
                var scroller = document.querySelector("#xiaohongshu-screen .xhs-emoji-scroll");
                var keepScrollTop = scroller ? scroller.scrollTop : 0;
                S.commentDraft = String(S.commentDraft || "") + "[" + emojiId + "]";
                rememberCommentEmoji(emojiId);
                S.commentComposerDismissed = false;
                S.commentComposerFocused = true;
                renderScreens();
                if (keepScrollTop > 0) {
                    requestAnimationFrame(function () {
                        var nextScroller = document.querySelector("#xiaohongshu-screen .xhs-emoji-scroll");
                        if (nextScroller) nextScroller.scrollTop = keepScrollTop;
                    });
                }
                // 表情面板打开时选表情不重新聚焦输入框，键盘保持收起；面板留到用户再点输入栏才收起
                if (!S.commentEmojiOpen) refocusCommentDraft();
                return;
            }
            S.commentDraft += target.getAttribute("data-emoji") || "";
            S.commentComposerDismissed = false;
            S.commentComposerFocused = true;
            renderScreens();
            if (!S.commentEmojiOpen) refocusCommentDraft();
        },
        "profile-tab": function (target) {
            S.profileTab = target.getAttribute("data-tab");
            renderProfilePane();
        },
        "cover-change": function () {
            var input = el("xhs-cover-file-input");
            if (input) input.click();
        },
        "settings-open": function () { openSettings(); },
        "profile-menu-open": function () { S.profileMenuOpen = true; renderModals(); },
        "profile-menu-close": function () { S.profileMenuOpen = false; renderModals(); },
        "profile-menu-settings": function () { S.profileMenuOpen = false; renderModals(); openSettings(); },
        "profile-menu-history": function () { S.profileMenuOpen = false; renderModals(); S.profilePanel = "history"; renderModals(); },
        "profile-scan": function () { notice("扫一扫暂未开放"); },
        "profile-share": function () { shareProfile(); },
        "profile-tool": function (target) {
            var tool = target.getAttribute("data-tool") || "";
            var labels = { scan: "扫一扫", tools: "小工具", groups: "群聊", "discover-people": "发现好友", help: "帮助与客服" };
            notice((labels[tool] || "该功能") + "暂未开放");
        },
        "settings-close": function () { closeSettings(); },
        "settings-group-toggle": function (target) {
            // 折叠 / 展开一组设置：只切 class 更新 aria，不重绘，保留展开收起动画和滚动位置
            var groupId = target.getAttribute("data-group");
            var groupEl = target.closest ? target.closest(".xhs-settings-group") : null;
            var isOpen = !S.expandedSettingGroups[groupId];
            S.expandedSettingGroups[groupId] = isOpen;
            target.setAttribute("aria-expanded", isOpen ? "true" : "false");
            if (groupEl) {
                groupEl.classList.toggle("is-open", isOpen);
                var collapseEl = groupEl.querySelector(".xhs-settings-group-collapse");
                if (collapseEl) collapseEl.inert = !isOpen;
            }
        },
        "settings-toggle": function (target) {
            var key = target.getAttribute("data-key");
            if (!S.settingsDraft) return;
            S.settingsDraft[key] = !S.settingsDraft[key];
            renderSettingsPage();
        },
        "settings-theme": function (target) {
            if (!S.settingsDraft) return;
            var theme = target.getAttribute("data-theme") === "dark" ? "dark" : "light";
            S.settingsDraft.theme = theme;
            applyXhsTheme(theme);
            renderSettingsPage();
        },
        "settings-library-pick": function () {
            var input = el("xhs-library-file-input");
            if (!input) return;
            input.value = "";
            input.click();
        },
        "settings-library-remove": function (target) {
            handleLibraryImageRemove(target.getAttribute("data-id"));
        },
        "settings-participant": function (target) {
            var id = target.getAttribute("data-id");
            if (!S.settingsDraft) return;
            var list = S.settingsDraft.participantCharacterIds;
            S.settingsDraft.participantCharacterIds = list.indexOf(id) >= 0
                ? list.filter(function (item) { return item !== id; })
                : list.concat([id]);
            renderSettingsPage();
        },
        "settings-character-emoji": function (target) {
            var id = target.getAttribute("data-id");
            if (!S.settingsDraft || !id) return;
            var list = Array.isArray(S.settingsDraft.characterEmojiAllowedIds) ? S.settingsDraft.characterEmojiAllowedIds.slice() : [];
            S.settingsDraft.characterEmojiAllowedIds = list.indexOf(id) >= 0
                ? list.filter(function (item) { return item !== id; })
                : list.concat([id]);
            renderSettingsPage();
        },
        "settings-follow-toggle": function (target) {
            var id = target.getAttribute("data-id");
            if (!id) return;
            var character = S.characters.find(function (item) { return item.id === id; });
            if (!character) return;
            var following = S.state.socialGraph.following.slice();
            var key = accountKey({ type: "character", id: id });
            var index = following.findIndex(function (item) { return accountKey(item) === key; });
            if (index >= 0) following.splice(index, 1);
            else following.unshift(makeCharacterAccount(character));
            persist(Object.assign({}, S.state, {
                socialGraph: Object.assign({}, S.state.socialGraph, { following: following }),
                profile: Object.assign({}, S.state.profile, {
                    followingCount: following.length,
                    followerCount: S.state.socialGraph.followers.length
                })
            }));
            renderSettingsPage();
        },
        "settings-prompt-toggle": function (target) {
            var key = target.getAttribute("data-key");
            S.expandedPrompts[key] = !S.expandedPrompts[key];
            renderSettingsPage();
        },
        "settings-reset": function () {
            S.settingsDraft = JSON.parse(JSON.stringify(DEFAULT_XIAOHONGSHU_SETTINGS));
            S.expandedPrompts = {};
            applyXhsTheme(S.settingsDraft.theme);
            renderSettingsPage();
        },
        "settings-save": function () { handleSaveSettings(); },
        "preference-dislike-remove": function (target) {
            if (!S.settingsDraft) return;
            var id = target.getAttribute("data-id");
            S.settingsDraft.dislikedNotes = normalizeXiaohongshuDislikedNotes(S.settingsDraft.dislikedNotes).filter(function (item) { return item.id !== id; });
            renderSettingsPage();
        },
        "profile-edit-open": function () { openProfileEdit(); },
        "profile-close": function () { closeProfileEdit(); },
        "profile-pick-avatar": function () {
            var input = el("xhs-avatar-file-input");
            if (input) input.click();
        },
        "profile-clear-avatar": function () {
            if (!S.profileDraft) return;
            S.profileDraft.avatar = "";
            renderModals();
        },
        "profile-gender": function (target) {
            if (!S.profileDraft) return;
            S.profileDraft.gender = target.getAttribute("data-gender");
            renderModals();
        },
        "profile-save": function () { handleSaveProfile(); },
        "profile-list-open": function (target) {
            S.profilePanel = target.getAttribute("data-list") || "following";
            renderModals();
        },
        "profile-list-close": function () { S.profilePanel = null; renderModals(); },
        "character-profile-open": function (target) { openCharacterProfile(target.getAttribute("data-character-id")); },
        "character-profile-back": function () { closeCharacterProfile(); },
        "character-profile-follow": function (target) { toggleCharacterProfileFollow(target.getAttribute("data-character-id")); },
        "confirm-close": function () { closeConfirm(); },
        "confirm-delete": function () { handleConfirmDelete(); },
        "confirm-generate": function () { handleConfirmGenerate(); },
        "confirm-feed": function () { handleConfirmFeedAction(); },
        "note-dislike": function () { handleNoteDislike(); },
        "bilingual-toggle": function () {
            S.bilingualExpanded = !S.bilingualExpanded;
            refresh();
        }
    };
    function refocusCommentDraft() {
        requestAnimationFrame(function () {
            var screen = el("xiaohongshu-screen");
            if (!screen) return;
            var input = screen.querySelector('[data-field="comment-draft"]');
            if (!input) return;
            input.focus();
            if (input.tagName === "TEXTAREA") {
                var length = input.value.length;
                try { input.setSelectionRange(length, length); } catch (error) { /* ignore */ }
                return;
            }
            try {
                var range = document.createRange();
                range.selectNodeContents(input);
                range.collapse(false);
                var selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
            } catch (error) { /* ignore */ }
        });
    }
    // 首页左上角单击 → 返回主屏幕（替代原来的左上角返回按钮）
    function isHomeCornerTapZone(screen, event) {
        if (S.selectedTab !== "home" || S.selectedNoteId || S.settingsOpen || S.composeOpen || S.profileOpen) return false;
        if (S.deleteTarget || S.pendingFeedAction || S.pendingGenerate) return false;
        // 只认真实指针/触摸点击（键盘回车、脚本 el.click() 的 detail=0 / 坐标 0,0 不算）
        if (!(event.detail > 0)) return false;
        var target = event.target;
        if (target && target.closest && target.closest("button, a, input, textarea, select, [data-action], [data-tab]")) return false;
        var appbar = el("xhs-appbar");
        if (!appbar || appbar.style.display === "none") return false;
        var rect = appbar.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        // 原来返回键所在的页面左上角（约 84px 宽 × 顶栏高），其余位置不响应
        return event.clientX >= rect.left && event.clientX <= rect.left + 84
            && event.clientY >= rect.top && event.clientY <= rect.bottom;
    }
    function leaveToHomeScreen() {
        if (typeof switchScreen === "function") switchScreen("home-screen");
    }
    function bindEvents() {
        var screen = el("xiaohongshu-screen");
        if (!screen || screen.dataset.xhsBound === "1") return;
        screen.dataset.xhsBound = "1";

        screen.addEventListener("click", function (event) {
            // 首页：单击页面左上角返回主屏幕
            if (isHomeCornerTapZone(screen, event)) {
                event.stopPropagation();
                event.preventDefault();
                leaveToHomeScreen();
                return;
            }
            var backBtn = event.target.closest ? event.target.closest(".back-btn") : null;
            if (backBtn && backBtn.getAttribute("data-target") === "home-screen") {
                // 子页面打开时执行内部返回并拦截冒泡；否则放行给 main.js 回桌面。
                if (handleBackIntercept()) {
                    event.stopPropagation();
                    event.preventDefault();
                    return;
                }
            }
            var actionEl = event.target.closest ? event.target.closest("[data-action]") : null;
            if (actionEl) {
                var action = actionEl.getAttribute("data-action");
                if (action === "open-note" && S.suppressNoteOpenUntil && Date.now() < S.suppressNoteOpenUntil) {
                    // 长按弹出「不感兴趣」菜单后松手，不再触发进详情
                    event.stopPropagation();
                    event.preventDefault();
                    return;
                }
                var handler = ACTIONS[action];
                if (handler) {
                    event.stopPropagation();
                    handler(actionEl, event);
                    return;
                }
            }
            if (event.target && event.target.id === "xhs-profile-drawer") {
                S.profileMenuOpen = false;
                renderModals();
                return;
            }
            if (event.target.classList && event.target.classList.contains("xhs-modal-backdrop")) {
                if (S.deleteTarget || S.pendingFeedAction || S.pendingGenerate || S.noteMenuNoteId) closeConfirm();
                else if (S.composeOpen) closeCompose();
                else if (S.profileOpen) closeProfileEdit();
                else if (S.profilePanel) { S.profilePanel = null; renderModals(); }
            }
        });

        // 首页信息流卡片长按 → 弹出「不感兴趣」菜单（发现 / 视频页的帖子卡片）
        var noteLongPress = { timer: null, noteId: null, startX: 0, startY: 0, card: null };
        var cancelNoteLongPress = function () {
            if (noteLongPress.timer !== null) {
                window.clearTimeout(noteLongPress.timer);
                noteLongPress.timer = null;
            }
            noteLongPress.noteId = null;
            if (noteLongPress.card) {
                noteLongPress.card.classList.remove("is-long-pressing");
                noteLongPress.card = null;
            }
        };
        var findLongPressCard = function (target) {
            if (!target || !target.closest) return null;
            var card = target.closest(".cp-xhs-note-card[data-note-id]");
            if (!card || !card.closest("#xhs-pane-home")) return null;
            return card;
        };
        screen.addEventListener("pointerdown", function (event) {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            var card = findLongPressCard(event.target);
            if (!card) return;
            if (S.busy !== "idle" || S.settingsOpen || S.composeOpen || S.noteMenuNoteId) return;
            cancelNoteLongPress();
            noteLongPress.noteId = card.getAttribute("data-note-id");
            noteLongPress.startX = event.clientX || 0;
            noteLongPress.startY = event.clientY || 0;
            noteLongPress.card = card;
            noteLongPress.timer = window.setTimeout(function () {
                noteLongPress.timer = null;
                var noteId = noteLongPress.noteId;
                if (!noteId) return;
                var pressedCard = noteLongPress.card;
                if (pressedCard) pressedCard.classList.add("is-long-pressing");
                S.suppressNoteOpenUntil = Date.now() + 800;
                if (navigator && typeof navigator.vibrate === "function") {
                    try { navigator.vibrate(12); } catch (err) { }
                }
                openNoteMenu(noteId);
                window.setTimeout(function () {
                    if (pressedCard) pressedCard.classList.remove("is-long-pressing");
                    if (noteLongPress.card === pressedCard) noteLongPress.card = null;
                }, 400);
            }, 520);
        }, { passive: true });
        screen.addEventListener("pointermove", function (event) {
            if (noteLongPress.timer === null) return;
            if (Math.abs((event.clientX || 0) - noteLongPress.startX) > 12 || Math.abs((event.clientY || 0) - noteLongPress.startY) > 12) cancelNoteLongPress();
        }, { passive: true });
        screen.addEventListener("pointerup", function () { cancelNoteLongPress(); }, { passive: true });
        screen.addEventListener("pointercancel", function () { cancelNoteLongPress(); }, { passive: true });
        screen.addEventListener("contextmenu", function (event) {
            if (findLongPressCard(event.target)) event.preventDefault();
        });

        screen.addEventListener("input", function (event) {
            var target = event.target;
            if (!target || !target.getAttribute) return;
            var field = target.getAttribute("data-field");
            var promptKey = target.getAttribute("data-prompt-key");
            if (promptKey && S.settingsDraft) {
                S.settingsDraft[promptKey] = target.value;
                return;
            }
            if (!field) return;
            switch (field) {
                case "draft-title":
                    S.draft.title = target.value;
                    updatePublishSubmitState();
                    break;
                case "draft-body":
                    S.draft.body = target.value;
                    updatePublishSubmitState();
                    break;
                case "draft-tags":
                    S.tagInput = target.value;
                    break;
                case "draft-video-desc":
                    S.draft.videoDescription = target.value;
                    break;
                case "draft-location":
                    S.draft.location = target.value;
                    break;
                case "draft-image-desc":
                    if (target.hasAttribute("data-index") && Array.isArray(S.draft.images)) {
                        var imageIndex = Number(target.getAttribute("data-index"));
                        if (S.draft.images[imageIndex]) S.draft.images[imageIndex].description = target.value;
                    } else if (S.draft.image) {
                        S.draft.image.description = target.value;
                    }
                    break;
                case "dm-draft":
                    S.dmDraft = target.value;
                    break;
                case "comment-draft":
                    S.commentDraft = target.isContentEditable ? serializeCommentDraft(target) : target.value;
                    updateDetailSendVisibility();
                    break;
                case "settings-probability":
                    if (S.settingsDraft) S.settingsDraft.sendToCharacterProbability = Number(target.value);
                    break;
                case "settings-preference-prompt":
                    if (S.settingsDraft) S.settingsDraft.preferencePrompt = target.value;
                    var prefGroupSummary = document.querySelector('.xhs-settings-group[data-group="preference"] .xhs-settings-group-summary');
                    if (prefGroupSummary) {
                        var prefTrimmed = String(target.value || "").trim();
                        var prefDislikedCount = normalizeXiaohongshuDislikedNotes(S.settingsDraft && S.settingsDraft.dislikedNotes).length;
                        prefGroupSummary.textContent = prefTrimmed
                            ? (prefTrimmed.length > 12 ? prefTrimmed.slice(0, 12) + "…" : prefTrimmed)
                            : (prefDislikedCount > 0 ? "不感兴趣 " + prefDislikedCount : "未设置");
                    }
                    break;
                case "settings-discover-count":
                case "settings-video-count":
                    if (S.settingsDraft) {
                        if (field === "settings-discover-count") S.settingsDraft.discoverFeedCount = target.value;
                        else S.settingsDraft.videoFeedCount = target.value;
                        var countGroupSummary = document.querySelector('.xhs-settings-group[data-group="feedcount"] .xhs-settings-group-summary');
                        if (countGroupSummary) {
                            countGroupSummary.textContent = "发现 " + normalizeXiaohongshuFeedCount(S.settingsDraft.discoverFeedCount, 6) + " · 视频 " + normalizeXiaohongshuFeedCount(S.settingsDraft.videoFeedCount, 6);
                        }
                    }
                    break;
                case "settings-fame-persona":
                    if (S.settingsDraft) {
                        S.settingsDraft.fame = normalizeXiaohongshuFame(Object.assign({}, S.settingsDraft.fame, { persona: target.value }));
                        updateXiaohongshuFameSummaryFromDraft();
                    }
                    break;
                case "settings-fame-likes-min":
                case "settings-fame-likes-max":
                case "settings-fame-comments-min":
                case "settings-fame-comments-max":
                    if (S.settingsDraft) {
                        var famePatch = {};
                        if (field === "settings-fame-likes-min") famePatch.likesMin = target.value;
                        else if (field === "settings-fame-likes-max") famePatch.likesMax = target.value;
                        else if (field === "settings-fame-comments-min") famePatch.commentMin = target.value;
                        else famePatch.commentMax = target.value;
                        S.settingsDraft.fame = normalizeXiaohongshuFame(Object.assign({}, S.settingsDraft.fame, famePatch));
                        updateXiaohongshuFameSummaryFromDraft();
                    }
                    break;
                case "profile-nickname":
                    if (S.profileDraft) S.profileDraft.nickname = target.value;
                    break;
                case "profile-handle":
                    if (S.profileDraft) S.profileDraft.handle = target.value;
                    break;
                case "profile-ip":
                    if (S.profileDraft) S.profileDraft.ipLocation = target.value;
                    break;
                case "profile-signature":
                    if (S.profileDraft) S.profileDraft.signature = target.value;
                    break;
                default:
                    break;
            }
        });

        screen.addEventListener("keydown", function (event) {
            var target = event.target;
            if (!target || !target.getAttribute) return;
            if (target.getAttribute("data-field") === "dm-draft" && event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                var thread = selectedDmThread();
                if (thread) handleSendDmMessage(thread);
            }
        });

        // 评论框聚焦/失焦 → 展开/收起编辑器
        screen.addEventListener("focusin", function (event) {
            var target = event.target;
            if (target && target.getAttribute && target.getAttribute("data-field") === "comment-draft") {
                S.commentComposerDismissed = false;
                if (S.commentEmojiOpen || S.commentMentionOpen) {
                    // 再点输入栏：表情/提及面板收起，重新聚焦输入框弹出键盘
                    S.commentEmojiOpen = false;
                    S.commentMentionOpen = false;
                    S.commentComposerFocused = true;
                    renderScreens();
                    refocusCommentDraft();
                    return;
                }
                if (!commentComposerExpanded()) {
                    S.commentComposerFocused = true;
                    renderScreens();
                    refocusCommentDraft();
                }
            }
        });
        screen.addEventListener("focusout", function (event) {
            var target = event.target;
            if (target && target.getAttribute && target.getAttribute("data-field") === "comment-draft") {
                var related = event.relatedTarget;
                if (related && related.closest && related.closest(".xhs-detail-bottom-bar")) return;
                window.setTimeout(function () {
                    var active = document.activeElement;
                    if (active && active.closest && active.closest(".xhs-detail-bottom-bar")) return;
                    // 详情页评论输入展开时由全页遮罩统一收起，避免失焦先收起导致点击穿透到图片
                    var dismissLayer = el("xhs-comment-dismiss-layer");
                    if (dismissLayer && dismissLayer.style.display !== "none" && S.selectedNoteId) return;
                    S.commentComposerFocused = false;
                    if (!commentComposerExpanded()) renderScreens();
                }, 120);
            }
        });

        // 主滚动（我的页顶部栏显隐）
        var main = el("xhs-screen-main");
        if (main) main.addEventListener("scroll", handleMainScroll);

        // 视频滑动切换
        var video = el("xhs-screen-video");
        if (video) {
            video.addEventListener("wheel", handleVideoWheel, { passive: false });
            video.addEventListener("touchstart", handleVideoTouchStart, { passive: true });
            video.addEventListener("touchmove", handleVideoTouchMove, { passive: false });
            video.addEventListener("touchend", handleVideoTouchEnd);
            video.addEventListener("touchcancel", handleVideoTouchEnd);
        }

        // 发布图片选择
        var publishInput = el("xhs-publish-file-input");
        if (publishInput) {
            publishInput.addEventListener("change", function (event) {
                var files = Array.prototype.slice.call(event.target.files || []);
                event.target.value = "";
                handleImageChange(files);
            });
        }
        // 图片库选择
        var libraryInput = el("xhs-library-file-input");
        if (libraryInput) {
            libraryInput.addEventListener("change", function (event) {
                var files = Array.prototype.slice.call(event.target.files || []);
                event.target.value = "";
                handleLibraryImagesChange(files);
            });
        }
        // 主页封面选择
        var coverInput = el("xhs-cover-file-input");
        if (coverInput) {
            coverInput.addEventListener("change", function (event) {
                var file = event.target.files && event.target.files[0];
                event.target.value = "";
                handleProfileCoverChange(file);
            });
        }
        // 发布视频选择
        var videoInput = el("xhs-publish-video-input");
        if (videoInput) {
            videoInput.addEventListener("change", function (event) {
                var file = event.target.files && event.target.files[0];
                event.target.value = "";
                handleVideoChange(file);
            });
        }
        // 头像选择
        var avatarInput = el("xhs-avatar-file-input");
        if (avatarInput) {
            avatarInput.addEventListener("change", function (event) {
                var file = event.target.files && event.target.files[0];
                event.target.value = "";
                handleAvatarChange(file);
            });
        }
        // 角色主页滚动时顶部栏渐显
        var characterPage = el("xhs-character-page");
        if (characterPage) {
            characterPage.addEventListener("scroll", function () {
                syncCharacterTopbarVisibility(characterPage);
            }, { passive: true });
        }
    }
    function updateDetailSendVisibility() {
        var screen = el("xiaohongshu-screen");
        if (!screen) return;
        var hasDraft = Boolean(S.commentDraft.trim());
        var sheetSend = screen.querySelector(".xhs-sheet-send-btn");
        if (sheetSend) sheetSend.disabled = S.busy !== "idle" || !hasDraft;
        var sendBtn = screen.querySelector(".xhs-detail-send-btn");
        if (sendBtn) {
            var shouldShow = !commentComposerExpanded() && hasDraft;
            sendBtn.style.display = shouldShow ? "" : "none";
            if (shouldShow) sendBtn.disabled = S.busy !== "idle";
        }
    }

    // ============================================================
    // 初始化
    // ============================================================
    function reloadState() {
        clearXhsGrowthTimers();
        S.state = loadXiaohongshuState();
        S.characters = getXiaohongshuCharacterList();
        S.imageLibrary = loadImageLibrary();
        syncCharacterPostArchiveFromState();
        var coverKey = S.state.profile.coverImageAssetId;
        if (coverKey && !S.imageMap[coverKey]) {
            var stored = loadCoverFromStorage();
            if (stored) S.imageMap[coverKey] = stored;
        }
        S.bilingualExpanded = !S.state.settings.collapseBilingualTranslation;
        schedulePendingGrowth();
    }

    // ============================================================
    // 首页 / 附近 下拉刷新（对齐 Instagram / 推特）：按住内容往下拉 → 松手回弹 → 弹出「是否确定刷新」确认弹窗
    // ============================================================
    function installPullRefresh() {
        var main = el("xhs-screen-main");
        var app = el("xhs-app");
        if (!main || !app || main.dataset.xhsPullInstalled === "1") return;
        main.dataset.xhsPullInstalled = "1";

        var MAX_PULL = 92, THRESHOLD = 56, DAMP = 0.52, SPRING_MS = 520, SWALLOW_MS = 420;
        var startY = 0, startX = 0, tracking = false, axis = "", pulling = false, pull = 0, refreshing = false;
        var springTimer = 0, swallowTimer = 0;
        var cur = null;

        var activeContent = function () {
            if (S.selectedNoteId) return null;
            var pane = null;
            if (S.selectedTab === "home") pane = el("xhs-pane-home");
            else if (S.selectedTab === "video") pane = el("xhs-pane-video");
            if (!pane || getComputedStyle(pane).display === "none") return null;
            return pane;
        };
        var paint = function (p) {
            pull = p;
            if (cur) cur.style.transform = p > 0 ? "translate3d(0," + p.toFixed(2) + "px,0)" : "";
        };
        var resetIdle = function () {
            clearTimeout(springTimer); springTimer = 0;
            refreshing = false; pulling = false; tracking = false; axis = ""; pull = 0;
            if (cur) {
                cur.classList.remove("xhs-pull-dragging", "xhs-pull-spring");
                cur.style.transform = "";
                cur = null;
            }
        };
        var springBack = function () {
            clearTimeout(springTimer); springTimer = 0;
            if (cur) { cur.classList.remove("xhs-pull-dragging"); cur.classList.add("xhs-pull-spring"); cur.style.transform = ""; }
            pull = 0;
            springTimer = setTimeout(function () {
                if (cur) { cur.classList.remove("xhs-pull-spring"); cur.style.transform = ""; }
            }, SPRING_MS + 40);
        };
        var swallowClick = function () {
            var swallow = function (ev) { ev.preventDefault(); ev.stopPropagation(); };
            app.addEventListener("click", swallow, true);
            clearTimeout(swallowTimer);
            swallowTimer = setTimeout(function () { app.removeEventListener("click", swallow, true); }, SWALLOW_MS);
        };
        var endPull = function (cancelled) {
            tracking = false;
            if (!pulling || refreshing) { pulling = false; return; }
            pulling = false;
            swallowClick();
            if (!cancelled && pull >= THRESHOLD) {
                refreshing = true;
                springBack();
                setTimeout(function () { refreshing = false; requestGenerateConfirm({ kind: "refresh" }); }, 90);
            } else {
                springBack();
            }
        };

        app.addEventListener("touchstart", function (e) {
            if (!e.touches || e.touches.length !== 1) return;
            if (!app.classList.contains("active") && !document.getElementById("xiaohongshu-screen").classList.contains("active")) return;
            if (refreshing) return;
            if (main.scrollTop > 0) return;
            var tgt = e.target;
            if (!tgt || !tgt.closest) return;
            if (tgt.closest(".cp-xhs-tabbar, .cp-xhs-home-tabs, .cp-xhs-header, .cp-xhs-appbar")) return;
            var pane = activeContent();
            if (!pane || !pane.contains(tgt) && tgt !== pane) return;
            if (cur) resetIdle();
            cur = pane;
            cur.classList.remove("xhs-pull-spring");
            startY = e.touches[0].clientY;
            startX = e.touches[0].clientX;
            tracking = true; axis = ""; pulling = false; pull = 0;
        }, { passive: true });

        app.addEventListener("touchmove", function (e) {
            if (!tracking) return;
            if (!e.touches || e.touches.length !== 1) { if (pulling) endPull(true); tracking = false; return; }
            var dy = e.touches[0].clientY - startY;
            var dx = e.touches[0].clientX - startX;
            if (!axis) {
                if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
                if (dy > 0 && Math.abs(dy) > Math.abs(dx) && cur && main.scrollTop <= 0) {
                    cur.classList.remove("xhs-pull-spring");
                    cur.classList.add("xhs-pull-dragging");
                    axis = "v";
                } else {
                    tracking = false;
                    return;
                }
            }
            if (!cur) { tracking = false; return; }
            if (main.scrollTop > 0) { endPull(true); return; }
            if (dy <= 0) { if (pulling) paint(0); return; }
            if (e.cancelable) e.preventDefault();
            pulling = true;
            paint(Math.min(MAX_PULL, dy * DAMP));
        }, { passive: false });

        app.addEventListener("touchend", function () { endPull(false); }, { passive: true });
        app.addEventListener("touchcancel", function () { endPull(true); }, { passive: true });

        // 切页 / 进详情 / 关屏时复位，避免把位移带出去
        // 改成事件驱动：切屏、屏内切换、点 tab 时才检查一次（不再每 400ms 空转轮询）
        var pullResetCheck = function () {
            if (!cur && !pulling && !refreshing) return;
            var screen = document.getElementById("xiaohongshu-screen");
            var onScreen = screen && screen.classList.contains("active");
            var pane = activeContent();
            if (!onScreen || !pane || pane !== cur) resetIdle();
        };
        document.addEventListener("mie:screen-changed", pullResetCheck);
        var xhsScreenEl = document.getElementById("xiaohongshu-screen");
        if (xhsScreenEl && typeof MutationObserver !== "undefined") {
            new MutationObserver(pullResetCheck).observe(xhsScreenEl, { attributes: true, attributeFilter: ["class"] });
        }
        app.addEventListener("click", function () { setTimeout(pullResetCheck, 60); }, true);

        window.__xhsPullRefresh = { MAX_PULL: MAX_PULL, THRESHOLD: THRESHOLD, reset: resetIdle };
    }

    function init() {
        reloadState();
        bindEvents();
        bindShareCardOpenFromChat();
        installPullRefresh();
        refresh();
        ensureImages();
    }

    // ============================================================
    // 对外暴露（调试/联调用）
    // ============================================================
    window.XhsApp = {
        reload: function () { reloadState(); refresh(); ensureImages(); },
        refresh: function () { refresh(); },
        getState: function () { return S.state; },
        openNote: function (noteId) { openNote(noteId); },
        openShare: function (noteId) { openShareSheet(noteId); },
        showTab: function (tab) {
            S.selectedTab = tab;
            refresh();
        },
        showHomeFeedTab: function (tab) {
            S.homeFeedTab = tab;
            refresh();
        },
        flushGrowth: function () { flushPendingGrowthNow(); },
        busy: function () { return S.busy; }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
