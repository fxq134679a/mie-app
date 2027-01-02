// Diary month book: WebGL2 paper turn (paper-flipbook by Johnny Wang / JW VISUAL LAB, MIT).
// Paint the two DOM pages (month stamp page + Notes page) into textures, then hand the turn to GLT.
(function () {
  'use strict';

  const TEX_W = 900;
  const TEX_BACK_W = 600;
  const DRAG_SLOP = 9;

  function getGL() { return window.DiaryPaperGL || null; }
  let _webgl2ok = null;
  function isSupported() {
    if (_webgl2ok != null) return _webgl2ok;
    try {
      const G = getGL();
      if (!G || typeof G.init !== 'function') { _webgl2ok = false; return false; }
      const c = document.createElement('canvas');
      _webgl2ok = !!c.getContext('webgl2');
      return _webgl2ok;
    } catch (e) { _webgl2ok = false; return false; }
  }

  /* ---------- small canvas painting helpers (all coordinates in CSS px of the DOM page) ---------- */
  function px(v) { const n = parseFloat(v); return isFinite(n) ? n : 0; }
  function fontOf(cs) {
    return `${cs.fontStyle || 'normal'} ${cs.fontWeight || '400'} ${cs.fontSize || '16px'} ${cs.fontFamily || 'sans-serif'}`;
  }
  function setFont(ctx, cs) {
    ctx.font = fontOf(cs);
    ctx.fillStyle = cs.color || '#222';
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = (cs.letterSpacing && cs.letterSpacing !== 'normal') ? cs.letterSpacing : '0px';
    }
  }
  function localRect(el, pr) {
    const r = el.getBoundingClientRect();
    return { left: r.left - pr.left, top: r.top - pr.top, width: r.width, height: r.height,
      right: r.right - pr.left, bottom: r.bottom - pr.top,
      cx: r.left - pr.left + r.width / 2, cy: r.top - pr.top + r.height / 2 };
  }
  function drawTextEl(ctx, el, pr, opt) {
    if (!el) return;
    const o = opt || {};
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const cs = getComputedStyle(el);
    const text = o.text != null ? o.text : (el.textContent || '');
    if (!text.trim()) return;
    setFont(ctx, cs);
    const lr = localRect(el, pr);
    let x = lr.left;
    if (o.align === 'center') x = lr.cx;
    else if (o.align === 'right') x = lr.right;
    ctx.textAlign = o.align || 'left';
    if (o.baseline != null) {
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(text, x, o.baseline);
    } else {
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, lr.cy + (o.dy || 0));
    }
    if (o.after) o.after(ctx);
  }
  function drawHeadBaseline(ctx, head, pr) {
    if (!head) return;
    // flatten wrappers like .dmb-mb-month into their inline text spans
    const leaves = [];
    const collect = (el) => {
      [...el.children].forEach(ch => {
        if (ch.children.length) collect(ch);
        else if ((ch.textContent || '').trim()) leaves.push(ch);
      });
    };
    collect(head);
    if (!leaves.length) return;
    // baseline from the largest text in the header (title), shared by all month parts
    let baseY = null, maxSize = 0;
    leaves.forEach(el => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const fs = px(cs.fontSize);
      if (fs > maxSize) {
        maxSize = fs;
        baseY = (r.bottom - pr.top) - fs * 0.2;
      }
    });
    if (baseY == null) return;
    leaves.forEach(el => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setFont(ctx, cs);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(el.textContent || '', r.left - pr.left, baseY);
    });
  }
  function strokeElBorder(ctx, el, pr, opt) {
    const o = opt || {};
    const cs = getComputedStyle(el);
    const bw = px(cs.borderTopWidth);
    if (!bw) return;
    const r = localRect(el, pr);
    setLine(ctx, cs.borderTopColor, bw, cs.borderTopStyle);
    const radii = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius]
      .map(v => Math.min(px(v), r.width / 2, r.height / 2));
    if (o.radius != null) radii.fill(Math.min(o.radius, r.width / 2, r.height / 2));
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(r.left + bw / 2, r.top + bw / 2, r.width - bw, r.height - bw, radii);
    else ctx.rect(r.left + bw / 2, r.top + bw / 2, r.width - bw, r.height - bw);
    ctx.stroke();
    resetLine(ctx);
  }
  function setLine(ctx, color, width, style) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1;
    if (style === 'dashed') {
      const w = width || 1;
      ctx.setLineDash([w * 2.6, w * 2.2]);
      ctx.lineDashOffset = 0;
    } else ctx.setLineDash([]);
  }
  function resetLine(ctx) { ctx.setLineDash([]); ctx.lineWidth = 1; }
  function lineH(ctx, x1, x2, y, color, width, style) {
    if (!(width > 0)) return;
    setLine(ctx, color, width, style);
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
    resetLine(ctx);
  }
  function lineV(ctx, x, y1, y2, color, width, style) {
    if (!(width > 0)) return;
    setLine(ctx, color, width, style);
    ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke();
    resetLine(ctx);
  }
  function fillRoundRect(ctx, x, y, w, h, radii, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radii);
    else ctx.rect(x, y, w, h);
    ctx.fill();
  }
  function pageRadii(cs) {
    return [0,
      px(cs.borderTopRightRadius),
      px(cs.borderBottomRightRadius),
      0];
  }
  function paintBinderPaper(ctx, w, h) {
    const vw = (window.innerWidth || 390) / 100;
    // inner spine shadow on the punched margin
    const sg = ctx.createLinearGradient(0, 0, w * 0.11, 0);
    sg.addColorStop(0, 'rgba(60,50,38,0.22)');
    sg.addColorStop(1, 'rgba(60,50,38,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w * 0.11, h);
    // ruled lines (matches repeating-linear-gradient in journal.css)
    const gap = 3.05 * vw;
    ctx.strokeStyle = 'rgba(114,132,148,0.22)';
    ctx.lineWidth = 0.8;
    for (let y = gap; y < h; y += gap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // six punched holes
    const hx = 3.4 * vw;
    const hr = 1.05 * vw;
    [0.12, 0.272, 0.424, 0.576, 0.728, 0.88].forEach(f => {
      const y = h * f;
      ctx.beginPath();
      ctx.arc(hx, y, hr + 0.3 * vw, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150,136,116,0.28)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx, y, hr + 0.1 * vw, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1b18';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx, y, hr * 0.76, 0, Math.PI * 2);
      ctx.fillStyle = '#141210';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx, y, hr + 0.08 * vw, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(224,216,200,0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });
  }
  function makePageCanvas(pageEl) {
    const pr = pageEl.getBoundingClientRect();
    if (!pr.width || !pr.height) return null;
    const W = TEX_W, H = Math.max(1, Math.round(W * pr.height / pr.width));
    const can = document.createElement('canvas');
    can.width = W; can.height = H;
    const ctx = can.getContext('2d');
    const scale = W / pr.width;
    ctx.scale(scale, scale);
    const cs = getComputedStyle(pageEl);
    const radii = pageRadii(cs);
    const bookEl = pageEl.closest ? pageEl.closest('.dmb-book') : null;
    const isBinder = !!(bookEl && bookEl.dataset && bookEl.dataset.pageStyle === 'binder');
    ctx.save();
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(0, 0, pr.width, pr.height, radii);
    else ctx.rect(0, 0, pr.width, pr.height);
    ctx.clip();
    ctx.fillStyle = isBinder ? '#fcfaf2' : '#fefdf7';
    ctx.fillRect(0, 0, pr.width, pr.height);
    if (isBinder) paintBinderPaper(ctx, pr.width, pr.height);
    return { can, ctx, pr, cs, pageEl };
  }

  /* ---------- month stamp page texture ---------- */
  function paintStatsPage(pageEl) {
    const P = makePageCanvas(pageEl);
    if (!P) return null;
    const { ctx, pr, pageEl: root } = P;

    // header (title + month / 08)
    drawHeadBaseline(ctx, root.querySelector('.dmb-mb-head'), pr);

    // calendar
    const cal = root.querySelector('.dmb-cal');
    if (cal) {
      const cr = localRect(cal, pr);
      strokeElBorder(ctx, cal, pr);
      const head = cal.querySelector('.dmb-cal-head');
      if (head) {
        head.querySelectorAll('.dmb-cal-hcell').forEach(c => drawTextEl(ctx, c, pr, { align: 'center' }));
        const hcs = getComputedStyle(head);
        lineH(ctx, cr.left + 1, cr.right - 1, localRect(head, pr).bottom - px(hcs.borderBottomWidth) / 2,
          hcs.borderBottomColor, px(hcs.borderBottomWidth), hcs.borderBottomStyle);
      }
      cal.querySelectorAll('.dmb-week').forEach(week => {
        const wcs = getComputedStyle(week);
        const wr = localRect(week, pr);
        const wbw = px(wcs.borderBottomWidth);
        if (wbw > 0) lineH(ctx, cr.left + 1, cr.right - 1, wr.bottom - wbw / 2, wcs.borderBottomColor, wbw, wcs.borderBottomStyle);
        week.querySelectorAll('.dmb-cell').forEach(cell => {
          const ccs = getComputedStyle(cell);
          const celr = localRect(cell, pr);
          const cbw = px(ccs.borderRightWidth);
          if (cbw > 0) lineV(ctx, celr.right - cbw / 2, celr.top, celr.bottom, ccs.borderRightColor, cbw, ccs.borderRightStyle);
          const row = cell.querySelector('.dmb-date-row');
          if (row) {
            const rcs = getComputedStyle(row);
            const rr = localRect(row, pr);
            const rbw = px(rcs.borderBottomWidth);
            if (rbw > 0) lineH(ctx, rr.left + 1.2, rr.right - 1.2, rr.bottom - rbw / 2, rcs.borderBottomColor, rbw, rcs.borderBottomStyle);
          }
          const date = cell.querySelector('.dmb-date');
          if (date) drawTextEl(ctx, date, pr, { align: 'left' });
          const stamp = cell.querySelector('.dmb-stamp');
          if (stamp) {
            const area = cell.querySelector('.dmb-stamp-area') || stamp;
            const ar = localRect(area, pr);
            const scs = getComputedStyle(stamp);
            const rot = px(scs.getPropertyValue('--dmb-rot')) || 0;
            ctx.save();
            ctx.translate(ar.cx, ar.cy);
            ctx.rotate(rot * Math.PI / 180);
            ctx.globalAlpha = 0.94;
            ctx.font = `${px(scs.fontSize)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#222';
            ctx.fillText(stamp.textContent || '', 0, 0);
            ctx.restore();
          }
        });
      });
    }

    // summary card（简约统计卡：淡纸底 + 细边框 + 细竖线分隔月份）
    const sum = root.querySelector('.dmb-summary');
    if (sum) {
      const sr = localRect(sum, pr);
      const scs = getComputedStyle(sum);
      const sradii = [csRadius(scs.borderTopLeftRadius), csRadius(scs.borderTopRightRadius), csRadius(scs.borderBottomRightRadius), csRadius(scs.borderBottomLeftRadius)];
      const paperBg = (scs.backgroundColor && scs.backgroundColor !== 'rgba(0, 0, 0, 0)') ? scs.backgroundColor : '#fbf8f1';
      fillRoundRect(ctx, sr.left, sr.top, sr.width, sr.height, sradii, paperBg);
      strokeElBorder(ctx, sum, pr);

      const left = sum.querySelector('.dmb-sum-left');
      if (left) {
        const lr = localRect(left, pr);
        const lcs = getComputedStyle(left);
        const lbw = px(lcs.borderRightWidth);
        if (lbw > 0) lineV(ctx, lr.right - lbw / 2, lr.top, lr.bottom, lcs.borderRightColor, lbw, lcs.borderRightStyle);
        left.querySelectorAll('.dmb-sum-year,.dmb-sum-month,.dmb-sum-unit').forEach(el => drawTextEl(ctx, el, pr, { align: 'center' }));
      }

      const title = sum.querySelector('.dmb-sum-title');
      if (title) drawTextEl(ctx, title, pr, { align: 'left' });
      const stats = sum.querySelector('.dmb-sum-stats');
      if (stats) {
        const kids = [...stats.querySelectorAll('.dmb-stat')];
        // one shared baseline (flex baseline alignment in the DOM)
        let baseY = null;
        kids.forEach(st => {
          const b = st.querySelector('b');
          if (!b) return;
          const c = getComputedStyle(b), r = b.getBoundingClientRect();
          const y = (r.bottom - pr.top) - px(c.fontSize) * 0.18;
          if (baseY == null || y > baseY) baseY = y;
        });
        kids.forEach(st => {
          st.querySelectorAll('b, i').forEach(el => {
            const c = getComputedStyle(el), r = el.getBoundingClientRect();
            if (!r.width || !r.height) return;
            setFont(ctx, c);
            ctx.textAlign = 'left';
            ctx.textBaseline = baseY != null ? 'alphabetic' : 'middle';
            const y = baseY != null ? baseY : (r.top - pr.top + r.height / 2);
            ctx.fillText(el.textContent || '', r.left - pr.left, y);
          });
        });
      }
    }

    // dotted rule
    const dots = root.querySelector('.dmb-dots');
    if (dots) {
      const dr = localRect(dots, pr);
      const dcs = getComputedStyle(dots);
      const bgSize = (dcs.backgroundSize || '').split(/\s+/);
      let tile = px(bgSize[0]);
      if (!tile || tile < 2) tile = dr.height * 3.8;
      const rad = dr.height * 0.36;
      const n = Math.max(1, Math.floor(dr.width / tile));
      ctx.save();
      ctx.globalAlpha = parseFloat(dcs.opacity) || 0.9;
      ctx.fillStyle = '#4e566c';
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.arc(dr.left + (i + 0.5) * tile, dr.cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
    return P.can;
  }
  function csRadius(v) { return px(v); }

  /* ---------- Notes page texture ---------- */
  function paintNotesPage(pageEl) {
    if (!pageEl) return null;
    const P = makePageCanvas(pageEl);
    if (!P) return null;
    const { ctx, pr, pageEl: root } = P;

    drawHeadBaseline(ctx, root.querySelector('.dmb-mb-head'), pr);

    const scroll = root.querySelector('.dmb-notes-scroll');
    if (scroll) {
      const sr = localRect(scroll, pr);
      const items = scroll.querySelectorAll('.dmb-note-item');
      if (items.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(sr.left, sr.top, sr.width, sr.height);
        ctx.clip();
        items.forEach(item => {
          const ir = localRect(item, pr);
          if (ir.bottom < sr.top - 6 || ir.top > sr.bottom + 6) return;
          const date = item.querySelector('.dmb-note-date');
          if (date) drawTextEl(ctx, date, pr, { align: 'left' });
          const textEl = item.querySelector('.dmb-note-text');
          if (textEl) { drawWrappedNoteText(ctx, textEl, pr, sr); drawDiaryEmotes(ctx, textEl, pr); }
        });
        ctx.restore();
      } else {
        const empty = scroll.querySelector('.dmb-notes-empty');
        if (empty) drawTextEl(ctx, empty, pr, { align: 'center' });
      }
    }

    // small cat in the bottom-right corner (vector redraw via Path2D)
    const cat = root.querySelector('.dmb-notes-cat');
    if (cat) {
      const svg = cat.querySelector('svg');
      if (svg) {
        const cr = localRect(cat, pr);
        const vb = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width
          ? svg.viewBox.baseVal
          : { x: 0, y: 0, width: 32, height: 28 };
        const sx = cr.width / vb.width, sy = cr.height / vb.height;
        const ccs = getComputedStyle(cat);
        ctx.save();
        ctx.translate(cr.left, cr.top);
        ctx.scale(sx, sy);
        ctx.globalAlpha = parseFloat(ccs.opacity) || 0.9;
        ctx.strokeStyle = ccs.color || '#2b3248';
        ctx.fillStyle = ccs.color || '#2b3248';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        [...svg.children].forEach(node => {
          const tag = node.tagName.toLowerCase();
          if (tag === 'path') {
            const d = node.getAttribute('d');
            if (!d) return;
            const p = new Path2D(d);
            const fill = node.getAttribute('fill');
            const stroke = node.getAttribute('stroke');
            if (fill && fill !== 'none') ctx.fill(p);
            if (stroke !== 'none') {
              ctx.lineWidth = px(node.getAttribute('stroke-width')) || 1.55;
              ctx.stroke(p);
            }
          } else if (tag === 'circle') {
            const cx = px(node.getAttribute('cx')), cy = px(node.getAttribute('cy')), rr = px(node.getAttribute('r'));
            ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2);
            if (node.getAttribute('fill') && node.getAttribute('fill') !== 'none') ctx.fill();
            if (node.getAttribute('stroke') !== 'none') ctx.stroke();
          }
        });
        ctx.restore();
      }
    }
    ctx.restore();
    return P.can;
  }

  /* Inline diary emotes (.od-emote svg) are skipped by the text walker, so redraw them on the
     Notes-page texture by hand: same viewBox, tilt, colours and pencil stroke widths as the DOM. */
  function drawDiaryEmotes(ctx, textEl, pr) {
    if (!textEl) return;
    const emotes = textEl.querySelectorAll('.od-emote');
    if (!emotes.length) return;
    emotes.forEach((em) => {
      const er = localRect(em, pr);
      if (!er.width || !er.height) return;
      const svg = em.querySelector('svg');
      const color = getComputedStyle(em).color || '#44413b';
      if (!svg) {
        const txt = em.textContent || '';
        if (!txt.trim()) return;
        ctx.save();
        setFont(ctx, getComputedStyle(em));
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, er.cx, er.cy);
        ctx.restore();
        return;
      }
      let vb = { x: 6, y: 5, width: 52, height: 52 };
      try {
        const bv = svg.viewBox && svg.viewBox.baseVal;
        if (bv && bv.width && bv.height) {
          vb = { x: bv.x, y: bv.y, width: bv.width, height: bv.height };
        } else {
          const parts = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(parseFloat);
          if (parts.length === 4 && parts.every(v => isFinite(v)) && parts[2] && parts[3]) {
            vb = { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
          }
        }
      } catch (e) {}
      let deg = parseFloat(em.style.getPropertyValue('--od-emote-tilt'));
      if (!isFinite(deg)) deg = -1.5;
      ctx.save();
      ctx.translate(er.cx, er.cy);
      ctx.rotate(deg * Math.PI / 180);
      ctx.scale(er.width / vb.width, er.height / vb.height);
      ctx.translate(-(vb.x + vb.width / 2), -(vb.y + vb.height / 2));
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      svg.querySelectorAll('path, circle, ellipse').forEach((node) => {
        const cls = node.classList || { contains: () => false };
        const ghost = !!(node.closest && node.closest('.ghost'));
        const isDot = cls.contains('dot');
        const isMark = cls.contains('mark');
        let lw = 2.5;
        if (cls.contains('lobe')) lw = 6.2;
        else if (cls.contains('thin')) lw = 1.7;
        else if (cls.contains('thick')) lw = 3.25;
        else if (cls.contains('bold')) lw = 3.8;
        else if (cls.contains('main')) lw = 2.5;
        if (ghost) {
          if (cls.contains('lobe')) { lw = 6.8; ctx.globalAlpha = 0.5; }
          else ctx.globalAlpha = 0.36;
        } else {
          ctx.globalAlpha = 1;
        }
        ctx.lineWidth = lw;
        const tag = node.tagName.toLowerCase();
        if (tag === 'path') {
          const d = node.getAttribute('d');
          if (!d) return;
          const p2 = new Path2D(d);
          if (isMark || isDot) ctx.fill(p2); else ctx.stroke(p2);
        } else if (tag === 'circle') {
          const cx = px(node.getAttribute('cx')), cy = px(node.getAttribute('cy')), rr = px(node.getAttribute('r'));
          ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          if (isMark || isDot) ctx.fill(); else ctx.stroke();
        } else if (tag === 'ellipse') {
          const cx = px(node.getAttribute('cx')), cy = px(node.getAttribute('cy'));
          const rx = px(node.getAttribute('rx')), ry = px(node.getAttribute('ry'));
          ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          if (isMark || isDot) ctx.fill(); else ctx.stroke();
        }
      });
      ctx.restore();
    });
  }
  // Draw the note text using the browser's own line breaking (Range per character) so the
  // painted page matches the DOM exactly (CJK + English wrapping, explicit newlines).
  function drawWrappedNoteText(ctx, el, pr, clip) {
    const cs = getComputedStyle(el);
    setFont(ctx, cs);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let node;
    while ((node = walker.nextNode())) {
      const txt = node.nodeValue || '';
      if (!txt.trim()) continue;
      let lineStr = '', lineX = 0, lineTop = 0, lineH = 0, lastTop = null;
      const flush = () => {
        if (lineStr && lineStr.trim()) {
          const y = lineTop - pr.top + lineH / 2;
          if (y > clip.top - lineH && y < clip.bottom + lineH) {
            ctx.fillText(lineStr, lineX - pr.left, y);
          }
        }
        lineStr = '';
        lastTop = null;
      };
      for (let i = 0; i < txt.length; i++) {
        const ch = txt[i];
        if (ch === '\n') { flush(); continue; }
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width && /\s/.test(ch)) {
          if (lineStr) lineStr += ch;
          continue;
        }
        if (!r.width && !lineStr) continue;
        if (lastTop == null || Math.abs(r.top - lastTop) > Math.max(2, r.height * 0.35)) {
          flush();
          lineStr = ch;
          lineX = r.left;
          lineTop = r.top;
          lineH = r.height || px(cs.lineHeight) || px(cs.fontSize);
          lastTop = r.top;
        } else {
          lineStr += ch;
        }
      }
      flush();
    }
  }

  /* ---------- blank paper back (leaf reverse side, matches .dmb-page-back) ---------- */
  function paintBackPage(ratio, binder) {
    const W = TEX_BACK_W, H = Math.max(1, Math.round(W * ratio));
    const can = document.createElement('canvas');
    can.width = W; can.height = H;
    const ctx = can.getContext('2d');
    // 与右侧纸页保持同一种纸色，只保留很轻的书脊内阴影和纸边叠层
    ctx.fillStyle = binder ? '#fcfaf2' : '#fefdf7';
    ctx.fillRect(0, 0, W, H);
    const edgeG = ctx.createLinearGradient(0, 0, W * 0.09, 0);
    edgeG.addColorStop(0, 'rgba(235,228,215,0.22)');
    edgeG.addColorStop(1, 'rgba(235,228,215,0)');
    ctx.fillStyle = edgeG;
    ctx.fillRect(0, 0, W * 0.09, H);
    if (binder) {
      // ruled lines on the reverse side
      const gap = H / 22.8;
      ctx.strokeStyle = 'rgba(114,132,148,0.20)';
      ctx.lineWidth = 1.6;
      for (let y = gap; y < H; y += gap) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      // punched holes sit near the spine edge (right side of the back texture)
      const hx = W - W * 0.0445;
      const hr = W * 0.014;
      [0.12, 0.272, 0.424, 0.576, 0.728, 0.88].forEach(f => {
        const y = H * f;
        ctx.beginPath();
        ctx.arc(hx, y, hr + W * 0.003, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(150,136,116,0.24)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hx, y, hr, 0, Math.PI * 2);
        ctx.fillStyle = '#3a3530';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hx, y, hr * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = '#2f2b27';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hx, y, hr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(220,211,195,0.65)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
    }
    // 靠近书脊（贴图右端）的柔和内阴影，和右页的 inset 阴影对称
    const sg = ctx.createLinearGradient(W * 0.86, 0, W, 0);
    sg.addColorStop(0, 'rgba(120,108,90,0)');
    sg.addColorStop(0.6, 'rgba(120,108,90,0.10)');
    sg.addColorStop(1, 'rgba(120,108,90,0.20)');
    ctx.fillStyle = sg;
    ctx.fillRect(W * 0.86, 0, W * 0.14, H);
    return can;
  }

  /* ---------- state + prepare ---------- */
  function setSpread(book, cur) {
    if (!book) return 0;
    const leaves = Array.prototype.slice.call(book.querySelectorAll('.dmb-leaf'));
    if (!leaves.length) return 0;
    cur = Math.max(0, Math.min(leaves.length - 1, parseInt(cur, 10) || 0));
    leaves.forEach((lf, i) => {
      const left = i < cur;
      lf.classList.toggle('is-left', left);
      lf.classList.toggle('is-current', i === cur);
      lf.style.zIndex = String(left ? (10 + i) : (100 - i));
      const page = lf.querySelector('.dmb-right-page');
      if (page) page.setAttribute('aria-hidden', i === cur ? 'false' : 'true');
    });
    book.dataset.cur = String(cur);
    book.classList.toggle('is-flipped', cur >= 1);
    book.classList.toggle('is-last-page', cur >= leaves.length - 1);
    return cur;
  }
  function getSpread(book) {
    if (!book) return 0;
    const n = parseInt(book.dataset.cur, 10);
    return isFinite(n) ? n : (book.classList.contains('is-flipped') ? 1 : 0);
  }

  function ensureState(stage) {
    if (stage.__dpf) return stage.__dpf;
    const S = {
      spread: true,
      pw: 293,
      ph: 462,
      cur: 0,
      leaves: [],
      viewX: 0, viewY: 0
    };
    const st = { stage, book: null, S, ready: false, busy: false, dragging: null, justDragged: 0, listeners: false, token: 0 };
    stage.__dpf = st;
    return st;
  }

  function prepare(stage) {
    if (!stage || !window.DiaryPaperGL) return false;
    const G = window.DiaryPaperGL;
    const st = ensureState(stage);
    const book = stage.querySelector('.dmb-book');
    if (!book) return false;
    st.book = book;
    st.token++;
    st.ready = false;
    st.busy = false;
    st.dragging = null;
    st.builtBeforeFont = stage.__dmbFontPending === true;
    st.S.cur = 0;
    book.classList.remove('is-turning', 'is-glflipping', 'is-cssflipping');
    const leafEls = Array.prototype.slice.call(book.querySelectorAll('.dmb-leaf'));
    if (!leafEls.length) return false;
    setSpread(book, 0);
    const oldCv = document.getElementById('dmb-gl-canvas');
    if (oldCv) { oldCv.style.transition = ''; oldCv.style.opacity = ''; }
    const statsPage = leafEls[0].querySelector('.dmb-right-page');
    if (!statsPage) return false;
    const sr = stage.getBoundingClientRect();
    const pr = statsPage.getBoundingClientRect();
    if (!pr.width || !pr.height || !sr.width || !sr.height) return false;

    const pw = pr.width, ph = pr.height;
    st.S.pw = pw;
    st.S.ph = ph;
    const spineX = pr.left - sr.left;
    const pageCY = pr.top - sr.top + ph / 2;

    if (!G.ok) {
      if (!G.init(stage, () => st.S)) return false;
    } else {
      G.attach();
    }
    if (!G.ok) return false;
    G.resize(sr.width, sr.height, spineX, pageCY);

    try {
      const isBinder = !!(book.dataset && book.dataset.pageStyle === 'binder');
      const backCanvas = paintBackPage(ph / pw, isBinder);
      const specs = [];
      for (let i = 0; i < leafEls.length; i++) {
        const pageEl = leafEls[i].querySelector('.dmb-right-page');
        if (!pageEl) return false;
        // 第 0 张是月度盖章页，其余每一张都是分好页的 Diary 纸页
        const front = i === 0 ? paintStatsPage(pageEl) : paintNotesPage(pageEl);
        if (!front) return false;
        specs.push({ front: front, back: backCanvas });
      }
      st.S.leaves = specs.map(sp => ({ style: {}, _front: sp.front, _back: sp.back }));
      if (!G.setPages(specs)) return false;
      st.ready = true;
    } catch (e) {
      console.warn('[diary paper flip] texture build failed, CSS flip stays', e);
      st.ready = false;
    }
    bindStagePointer(stage, st);
    return st.ready;
  }

  /* ---------- turn ---------- */
  function revertTurn(st, T) {
    const G = getGL();
    try { if (G && T) G.end(T); } catch (e) {}
    st.book.classList.remove('is-glflipping', 'is-cssflipping');
    st.busy = false;
    st.dragging = null;
  }
  function completeTurn(st, T, token) {
    const G = getGL();
    const cv = document.getElementById('dmb-gl-canvas');
    const next = Math.min(st.S.leaves.length - 1, st.S.cur + 1);
    st.S.cur = next;
    setSpread(st.book, next);
    // DOM final page is shown underneath at once; the GL final frame fades out over it
    // so the paper grain/lighting never pops when control returns to the live DOM page.
    st.book.classList.remove('is-glflipping', 'is-turning');
    const cleanup = () => {
      if (st.token !== token) return;
      try { if (G) G.end(T); } catch (e) {}
      if (cv) { cv.style.transition = ''; cv.style.opacity = ''; }
      st.busy = false;
      st.dragging = null;
    };
    if (cv && cv.style.display !== 'none') {
      cv.style.transition = 'opacity .24s ease';
      cv.style.opacity = '1';
      requestAnimationFrame(() => { if (st.token === token) cv.style.opacity = '0'; });
      setTimeout(cleanup, 300);
    } else cleanup();
  }

  function leafPageAt(book, idx) {
    const leaves = book.querySelectorAll('.dmb-leaf');
    const lf = leaves[idx] || leaves[0];
    return lf ? (lf.querySelector('.dmb-right-page') || lf) : null;
  }

  function turn(book, ev) {
    if (!book) return false;
    const stage = book.closest('#dmb-stage');
    if (!stage) return false;
    if (!window.DiaryPaperGL) return false;
    let st = stage.__dpf;
    if (st && st.justDragged && performance.now() - st.justDragged < 500) {
      st.justDragged = 0;
      return true;
    }
    if (!st || st.book !== book || !st.ready) {
      if (!prepare(stage)) return false;
      st = stage.__dpf;
    }
    const G = getGL();
    if (!G || !G.ok) return false;
    if (st.busy || book.classList.contains('is-turning') || book.classList.contains('is-glflipping')) return true;
    if (!st.ready) return false;
    const cur = st.S.cur;
    if (cur >= st.S.leaves.length - 1) return true;   // 已经翻到本月最后一页日记，不再翻

    const page = leafPageAt(book, cur);
    const pr = page ? page.getBoundingClientRect() : { top: 0, height: 1 };
    let vg = 0.88;
    if (ev && typeof ev.clientY === 'number') vg = Math.min(0.98, Math.max(0.06, (ev.clientY - pr.top) / pr.height));

    st.busy = true;
    st.book.classList.add('is-glflipping');
    const token = ++st.token;
    const T = G.begin(st.S.leaves[cur], cur, 1, vg);
    if (!T) { revertTurn(st, null); return false; }
    try { G.poseClick(T, 0, 1); } catch (e) {}   // show the first GL frame before the next paint (no blank flash)
    G.playClick(T, 1).then(() => {
      // guard: the screen may have been closed or reopened while playing
      if (st.token !== token || st.book !== book || !st.busy) { try { G.end(T); } catch (e) {} return; }
      completeTurn(st, T, token);
    }).catch(e => {
      console.warn('[diary paper flip] turn failed, falling back to CSS', e);
      if (st.token === token) revertTurn(st, T);
    });
    return true;
  }

  /* ---------- drag to turn (pointer / touch), same physics as paper-flipbook ---------- */
  function bindStagePointer(stage, st) {
    if (st.listeners) return;
    st.listeners = true;
    let drag = null;

    stage.addEventListener('pointerdown', (ev) => {
      if (ev.button != null && ev.button !== 0) return;
      const book = ev.target.closest && ev.target.closest('.dmb-book');
      if (!book || book !== st.book) return;
      if (book.classList.contains('is-turning') || book.classList.contains('is-glflipping')) return;
      const G = getGL();
      if (!G || !G.ok || !st.ready || st.busy) return;
      if (st.S.cur >= st.S.leaves.length - 1) return;   // 最后一页：拖不动
      drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, vg: 0.7, active: false, T: null };
    }, { passive: true });

    stage.addEventListener('pointermove', (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dx = drag.x - ev.clientX; // dragging left
      const dy = ev.y - ev.clientY;
      if (!drag.active) {
        if (Math.abs(dx) < DRAG_SLOP || Math.abs(dx) < Math.abs(dy) * 1.15) {
          if (Math.abs(dy) > 18 && Math.abs(dy) > Math.abs(dx) * 1.2) drag = null;
          return;
        }
        if (dx < 0) return; // only right-page -> left turn
        const G = getGL();
        const cur = st.S.cur;
        const page = leafPageAt(st.book, cur);
        const pr = page ? page.getBoundingClientRect() : { top: 0, height: 1 };
        drag.vg = Math.min(0.98, Math.max(0.06, (drag.sy - pr.top) / pr.height));
        st.busy = true;
        st.dragging = drag;
        st.book.classList.add('is-glflipping');
        drag.token = ++st.token;
        drag.T = G.begin(st.S.leaves[cur], cur, 1, drag.vg);
        if (!drag.T) { revertTurn(st, null); drag = null; return; }
        try { G.pose(drag.T, 0, performance.now()); } catch (e) {}
        drag.active = true;
        drag.x = ev.clientX; drag.y = ev.clientY;
      }
      if (drag.active) {
        if (ev.cancelable) ev.preventDefault();
        const G = getGL();
        const dist = Math.max(0, drag.sx - ev.clientX);
        const norm = Math.min(1, dist / (st.S.pw * 0.95));
        // ease the pointer mapping so the page initially lifts quickly, like grabbing its corner
        const theta = 180 * Math.min(1, Math.pow(norm, 0.92));
        G.pose(drag.T, theta, performance.now());
      }
    }, { passive: false });

    const finishDrag = (ev, cancelled) => {
      if (!drag || ev.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.active || !d.T) return;
      st.justDragged = performance.now();
      try { if (stage.hasPointerCapture && stage.hasPointerCapture(ev.pointerId)) stage.releasePointerCapture(ev.pointerId); } catch (e) {}
      const G = getGL();
      if (cancelled) { revertTurn(st, d.T); return; }
      const to = d.T.p >= 0.34 ? 180 : 0;
      G.playRelease(d.T, to).then(() => {
        if (st.dragging !== d) { try { G.end(d.T); } catch (e) {} return; }
        if (to === 180) completeTurn(st, d.T, d.token);
        else revertTurn(st, d.T);
      }).catch(e => {
        console.warn('[diary paper flip] release failed', e);
        revertTurn(st, d.T);
      });
    };
    stage.addEventListener('pointerup', ev => finishDrag(ev, false), { passive: true });
    stage.addEventListener('pointercancel', ev => finishDrag(ev, true), { passive: true });
  }

  window.DiaryPaperFlip = {
    isSupported,
    prepare,
    turn,
    setSpread,
    getSpread,
    _paint: { paintStatsPage, paintNotesPage, paintBackPage }
  };
})();
