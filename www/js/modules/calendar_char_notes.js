// 角色自己记日程 (js/modules/calendar_char_notes.js)
// 聊天回复时，角色按内容偶尔把自己的未来安排记进日历（不额外调 API）。
// 频率控制：每角色 12 小时内最多记 1 笔；并且只有部分回复会给角色开放这个能力。

const CHAR_CAL_WRITE_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const CHAR_CAL_WRITE_CHANCE = 0.4;

function calCharPad2(n) { return String(n).padStart(2, "0"); }

function calCharWriteLastKey(character) {
    return "mie_cal_char_last_" + String((character && character.id) || "");
}

function calCharWriteCoolingDown(character) {
    try {
        const last = Number(localStorage.getItem(calCharWriteLastKey(character)) || 0);
        return !!last && (Date.now() - last) < CHAR_CAL_WRITE_COOLDOWN_MS;
    } catch (e) {
        return false;
    }
}

// 给系统提示词追加“可以记日程”的说明。有概率、且不在冷却期才追加。
function buildCharCalendarWriteHint(character) {
    if (!character || !character.id) return "";
    if (typeof calLoadConfig !== "function" || typeof calAddCharEvent !== "function") return "";
    let cfg;
    try { cfg = calLoadConfig(); } catch (e) { return ""; }
    if (cfg.autoNotesEnabled === false) return "";
    if (calCharWriteCoolingDown(character)) return "";
    if (Math.random() > CHAR_CAL_WRITE_CHANCE) return "";
    const d = new Date();
    const wd = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
    const nowStr = `${d.getFullYear()}-${calCharPad2(d.getMonth() + 1)}-${calCharPad2(d.getDate())} ${wd} ${calCharPad2(d.getHours())}:${calCharPad2(d.getMinutes())}`;
    return `【你自己的日历】\n`
        + `今天真实日期是 ${nowStr}。你也有自己的日历，可以像真人一样随手记下自己接下来的安排。\n`
        + `只有聊天里确实聊到、你答应了、或你自己想到一件具体的未来安排时（比如周六下午去修电脑、明晚和朋友吃饭），才可以记一笔；普通闲聊、已经过去的事、日历里已经有的安排、对方自己的安排都不要记，大多数回复不要记。只记你自己的日程，一条回复最多记一笔。\n`
        + `要记的话，在回复最后单独另起一行原样输出：\n`
        + `[日程：YYYY-MM-DD HH:MM-HH:MM｜地点｜事项]\n`
        + `日期用真实日期，时间用24小时制，地点没有就写“—”，事项不超过16个字。这个标记不会显示给对方看，不要在正文里解释它。\n`;
}

function calCharParseMarkerBody(body) {
    const parts = String(body || "").split(/[|｜]/).map(s => s.trim());
    if (parts.length < 2) return null;
    const dm = parts[0].match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?(?:\s+(.+))?$/);
    if (!dm) return null;
    const y = Number(dm[1]), m = Number(dm[2]), d = Number(dm[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;

    let startTime = "09:00", endTime = "10:00";
    const timePart = (dm[4] || "").trim();
    if (timePart) {
        const tm = timePart.match(/^(\d{1,2})[:：](\d{2})(?:\s*[-~–—至到]\s*(\d{1,2})[:：](\d{2}))?$/);
        if (!tm) return null;
        const sh = Number(tm[1]), sm = Number(tm[2]);
        if (sh > 23 || sm > 59) return null;
        let eh, em;
        if (tm[3] != null) {
            eh = Number(tm[3]); em = Number(tm[4]);
            if (eh > 23 || em > 59) return null;
        } else {
            let total = sh * 60 + sm + 60;
            if (total >= 24 * 60) total = 23 * 60 + 59;
            eh = Math.floor(total / 60); em = total % 60;
        }
        startTime = calCharPad2(sh) + ":" + calCharPad2(sm);
        endTime = calCharPad2(eh) + ":" + calCharPad2(em);
    }
    if (typeof calIsTimeRangeAllowed === "function" && !calIsTimeRangeAllowed(startTime, endTime)) return null;

    let location = "", title = "";
    if (parts.length >= 3) {
        const locRaw = parts[1];
        location = (!locRaw || locRaw === "—" || locRaw === "-" || locRaw === "无") ? "" : locRaw;
        title = parts.slice(2).join("｜").trim();
    } else {
        title = parts[1];
    }
    if (location.length > 24) location = location.slice(0, 24);
    title = title.replace(/\s+/g, " ").trim();
    if (title.length < 2 || title.length > 24) return null;

    const now = new Date();
    const todayIso = `${now.getFullYear()}-${calCharPad2(now.getMonth() + 1)}-${calCharPad2(now.getDate())}`;
    const iso = `${y}-${calCharPad2(m)}-${calCharPad2(d)}`;
    if (iso < todayIso) return null; // 不记已经过去的安排
    const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 366);
    if (dt > limit) return null;
    if (iso === todayIso) {
        const endMin = typeof calTimeToMinutes === "function" ? calTimeToMinutes(endTime) : 0;
        if (endMin <= now.getHours() * 60 + now.getMinutes()) return null;
    }
    return { date: iso, startTime, endTime, location, title };
}

// 解析并摘掉回复里的 [日程：...] 标记；符合条件就写进角色自己的日历。
function calConsumeCharSchedule(rawText, character, chat) {
    const original = String(rawText || "");
    const re = /\[日程\s*[:：]\s*([^\]\n]{1,180})\]/g;
    const matches = [...original.matchAll(re)];
    if (!matches.length) return { text: original, saved: null, hadMarker: false };

    const cleaned = original.replace(re, "")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    if (!character || !character.id || typeof calAddCharEvent !== "function") {
        return { text: cleaned, saved: null, hadMarker: true };
    }
    let cfg;
    try { cfg = calLoadConfig(); } catch (e) { return { text: cleaned, saved: null, hadMarker: true }; }
    if (cfg.autoNotesEnabled === false) return { text: cleaned, saved: null, hadMarker: true };
    if (calCharWriteCoolingDown(character)) return { text: cleaned, saved: null, hadMarker: true };

    const parsed = calCharParseMarkerBody(matches[0][1]);
    if (!parsed) return { text: cleaned, saved: null, hadMarker: true };

    const saved = calAddCharEvent({
        ownerId: character.id,
        date: parsed.date,
        title: parsed.title,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        location: parsed.location,
        messageId: chat && chat.id ? `${chat.id}_${Date.now()}` : "",
    });
    if (!saved) return { text: cleaned, saved: null, hadMarker: true }; // 重复或写入失败

    try { localStorage.setItem(calCharWriteLastKey(character), String(Date.now())); } catch (e) {}
    if (typeof calRefreshPlans === "function") {
        calRefreshPlans();
        const screen = document.getElementById("calendar-screen");
        if (screen && screen.classList.contains("active") && typeof calRerenderCurrentView === "function") {
            calRerenderCurrentView();
        }
    }
    if (typeof calUpdateAppBadge === "function") calUpdateAppBadge();

    const charName = character.realName || character.name || "TA";
    const monthDay = `${Number(saved.date.slice(5, 7))}月${Number(saved.date.slice(8, 10))}日`;
    if (cfg.changeNotifyEnabled !== false && typeof showToast === "function") {
        showToast(`🗓️ ${charName} 记了一笔日程：${monthDay} ${saved.startTime} ${saved.title}`);
    }
    return {
        text: cleaned,
        saved: {
            charName,
            date: saved.date,
            monthDay,
            startTime: saved.startTime,
            endTime: saved.endTime,
            location: saved.location,
            title: saved.title,
        },
        hadMarker: true,
    };
}