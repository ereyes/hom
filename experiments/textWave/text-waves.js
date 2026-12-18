/*
 * Text Waves: animated water behind a native text selection.
 * Usage: TextWaves.attach('#passage', { bubbleDelay: 3000 });
 * The target should be a block of text with a transparent background.
 */
(() => {
  'use strict';
  const instances = new WeakMap();
  const tau = Math.PI * 2;

  function attach(target, options = {}) {
    const text = typeof target === 'string' ? document.querySelector(target) : target;
    if (!(text instanceof HTMLElement) || !text.parentElement || text.matches('input, textarea')) {
      throw new TypeError('TextWaves.attach needs a connected text block.');
    }
    if (instances.has(text)) return instances.get(text);

    // Keep the canvas outside the editable element, out of the clipboard and
    // out of the pointer hit area. Native selection handles still work.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return { refresh() {}, destroy() {} };
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;pointer-events:none;top:0;left:0;width:0;height:0;' +
      'margin:0;padding:0;border:0;max-width:none;max-height:none;user-select:none;';
    const position = text.style.position;
    const positioned = getComputedStyle(text).position === 'static';
    if (positioned) text.style.position = 'relative';
    text.before(canvas);

    const style = document.createElement('style');
    style.textContent = '@media not (forced-colors: active) {' +
      '.tw-active::selection,.tw-active *::selection{background:transparent;color:inherit}}';
    document.head.append(style);
    text.classList.add('tw-active');

    const controller = new AbortController();
    const { signal } = controller;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const contrast = matchMedia('(forced-colors: active)');
    const delay = Math.max(0, options.bubbleDelay ?? 3000);
    const bubbles = options.bubbles !== false;
    let preview = null;
    if (options.preview && text.contains(options.preview)) {
      preview = document.createRange();
      preview.selectNodeContents(options.preview);
    }

    let frame = 0, dirty = true, moved = false;
    let pools = [], visible = [], em, step, offset = 0, height = 0;
    let back, front, deep;
    let selectionKey = null, selectedAt = 0, started = 0;

    // Compare the actual endpoints, independent of layout and animation.
    // Reflow, scrolling and color changes must not restart the bubble delay.
    function selectionChanged() {
      const sel = getSelection();
      if (!sel?.rangeCount || sel.isCollapsed || !sel.getRangeAt(0).intersectsNode(text)) {
        selectionKey = null;
      } else {
        const key = [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset];
        if (!selectionKey || key.some((v, i) => v !== selectionKey[i])) {
          selectedAt = performance.now();
          selectionKey = key;
        }
        preview = null;
      }
      refresh();
    }

    // Pasting several lines can introduce block elements whose full widths
    // appear in Range.getClientRects(). Measure only their selected text.
    function textRects(range) {
      const root = range.commonAncestorContainer;
      if (root.nodeType === Node.TEXT_NODE) return Array.from(range.getClientRects());
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const part = document.createRange();
      const rects = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!range.intersectsNode(node)) continue;
        part.setStart(node, node === range.startContainer ? range.startOffset : 0);
        part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
        if (!part.collapsed) rects.push(...part.getClientRects());
      }
      return rects;
    }

    function measure(box) {
      if (contrast.matches || !box.width || !box.height) return [];
      let range = preview;
      if (selectionKey) {
        const sel = getSelection();
        if (!sel?.rangeCount || sel.isCollapsed) return [];
        range = sel.getRangeAt(0).cloneRange();
        if (!range.intersectsNode(text)) return [];
        if (!text.contains(range.startContainer)) range.setStart(text, 0);
        if (!text.contains(range.endContainer)) range.setEnd(text, text.childNodes.length);
      }
      if (!range) return [];

      const css = getComputedStyle(text);
      back = css.getPropertyValue('--wave-back').trim() || '#b6e4fa';
      front = css.getPropertyValue('--wave-front').trim() || '#84d1f6';
      deep = css.getPropertyValue('--wave-deep').trim() || '#388fda';
      em = parseFloat(css.fontSize);
      step = parseFloat(css.lineHeight) || em * 1.2;
      ctx.font = em + 'px ' + css.fontFamily;
      const ascent = ctx.measureText('H').fontBoundingBoxAscent || em * .92;

      // Preserve fragments on each visual line, including bidirectional text.
      const lines = [];
      const rects = textRects(range).sort((a, b) => a.top - b.top);
      for (const rect of rects) {
        if (!rect.width || !rect.height) continue;
        const base = rect.top - box.top + ascent;
        const left = rect.left - box.left, right = rect.right - box.left;
        const last = lines.at(-1);
        if (last && Math.abs(last.base - base) < step / 2) {
          last.left = Math.min(left, last.left);
          last.right = Math.max(right, last.right);
          last.fragments.push([left, right]);
        } else {
          lines.push({ left, right, base, fragments: [[left, right]] });
        }
      }

      // A blank line or two non-overlapping ends get separate waterlines.
      const groups = [];
      let start = 0;
      for (let i = 1; i <= lines.length; i++) {
        const a = lines[i - 1], b = lines[i];
        if (!b || b.base - a.base > step * 1.5 || b.left >= a.right || b.right <= a.left) {
          groups.push(makePool(lines.slice(start, i), lines.length, start > 0));
          start = i;
        }
      }
      return groups;
    }

    function makePool(rows, count, lower) {
      const last = rows.at(-1);
      const bottom = last.base + em * .26;
      const depth = Math.min(1, (count - 1) / 2);
      const level = rows[0].base - em * (.25 + .075 * depth + (lower ? .12 : 0));
      let left = Infinity, right = -Infinity;
      const mask = new Path2D();
      for (const [i, row] of rows.entries()) {
        const top = row.base - .78 * step;
        const end = rows[i + 1] ? rows[i + 1].base - .78 * step : bottom;
        left = Math.min(left, row.left);
        right = Math.max(right, row.right);
        for (const [x1, x2] of row.fragments) mask.rect(x1, top, x2 - x1, end - top);
      }
      const fill = ctx.createLinearGradient(0, level, 0, bottom);
      fill.addColorStop(0, front);
      fill.addColorStop(1, deep);
      return { level, bottom, left, right, mask, fill, last };
    }

    // Only allocate pixels for the visible part of long passages. The mask
    // and gradient remain in text coordinates so they scroll with the words.
    function positionCanvas(box) {
      height = pools.length ? Math.min(box.height, innerHeight) : 0;
      if (!height || !box.width) {
        canvas.style.height = canvas.style.width = '0px';
        canvas.style.left = canvas.style.top = '0px';
        return [];
      }
      offset = Math.max(0, Math.min(-box.top, box.height - height));
      const rect = canvas.getBoundingClientRect();
      canvas.style.left = (parseFloat(canvas.style.left) + box.left - rect.left) + 'px';
      canvas.style.top = (parseFloat(canvas.style.top) + box.top + offset - rect.top) + 'px';
      canvas.style.width = box.width + 'px';
      canvas.style.height = height + 'px';
      const scale = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = Math.ceil(box.width * scale), h = Math.ceil(height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(w / box.width, 0, 0, h / height, 0, -offset * h / height);
      return pools.filter(p => p.bottom > offset && p.level - em < offset + height);
    }

    function wave(pool, y, amplitude, period, phase, color) {
      const { left, right, bottom } = pool;
      const frequency = tau / period;
      ctx.beginPath();
      ctx.moveTo(left - 2, bottom);
      for (let x = left - 2; x < right + 4; x += 2) {
        ctx.lineTo(x, y + amplitude * Math.sin((x - left) * frequency + phase));
      }
      ctx.lineTo(right + 4, bottom);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Stagger a few streams. Derive position from elapsed time so no timers
    // or particles can leak across selections or accumulate in hidden tabs.
    function rise(pool, elapsed) {
      const bottom = Math.min(pool.bottom, offset + height + 5);
      const top = Math.max(pool.level, offset - 5);
      const distance = bottom - top;
      if (distance < 3) return;
      const base = bottom === pool.bottom ? pool.last : pool;
      const width = base.right - base.left;
      const count = Math.min(24, Math.max(3, Math.ceil(width / 47 + distance / 65)));
      for (let i = 0; i < count; i++) {
        const age = elapsed - i * .145;
        if (age < 0) break;
        const duration = Math.min(6, 1.75 + distance / 100) * (1 + .21 * Math.sin(i * 7));
        const cycle = Math.floor(age / duration);
        const u = age / duration - cycle;
        const seed = i * 2.4 + cycle * 4.3;
        const x = base.left + width * (.09 + .82 * ((.34 + i * .618 + cycle * .273) % 1))
          + Math.min(em * .09, width * .09) * Math.sin(seed + u * 5);
        const y = bottom - distance * (.025 + .975 * u);
        const radius = Math.max(1.55, Math.min(7, em * (.061 + .028 * Math.sin(seed + 1))))
          * (.72 + u * .43);
        ctx.globalAlpha = Math.min(1, u * 8, (1 - u) * 4) * .9;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, tau);
        ctx.fillStyle = 'rgba(230,250,255,.19)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(246,253,255,.8)';
        ctx.lineWidth = Math.min(1.15, radius * .44);
        ctx.stroke();
        if (radius > 2.3) {
          ctx.beginPath();
          ctx.arc(x - radius * .24, y - radius * .32, radius * .21, 0, tau);
          ctx.fillStyle = 'white';
          ctx.fill();
        }
      }
    }

    function paint(pool, t, progress, elapsed) {
      const { level, left, right, mask, fill } = pool;
      const surface = level + (1 - progress) ** 3 * em * .57;
      const span = Math.max(2.3 * em, right - left);
      ctx.save();
      ctx.clip(mask);
      wave(pool, surface - em * .025, .095 * em, span * .82, .72 * t + 1.8, back);
      wave(pool, surface + em * .045, .12 * em, span * .61, -.92 * t, fill);
      if (elapsed > 0) {
        ctx.clip(); // Intersect the text mask with the moving front wave.
        rise(pool, elapsed);
      }
      ctx.restore();
    }

    function draw(now) {
      frame = 0;
      for (const { left, right, level, bottom } of visible) {
        ctx.clearRect(left - 2, level - em, right - left + 4, bottom - level + em + 2);
      }
      if (dirty || moved) {
        const box = text.getBoundingClientRect();
        if (dirty) {
          const previous = pools;
          pools = measure(box);
          if (!previous.length && pools.length) started = now;
        }
        visible = positionCanvas(box);
        dirty = moved = false;
      }
      if (!visible.length) return;
      const t = still.matches ? 1 : now / 1000;
      const progress = still.matches ? 1 : Math.min(1, (now - started) / 320);
      const rising = bubbles && selectionKey && !still.matches;
      const elapsed = rising ? (now - selectedAt - delay) / 1000 : 0;
      for (const pool of visible) paint(pool, t, progress, elapsed);
      if (!still.matches && (rising || visible.some(p => p.level + em > offset))) {
        frame = requestAnimationFrame(draw);
      }
    }

    function refresh() {
      dirty = true;
      if (!frame && !signal.aborted) frame = requestAnimationFrame(draw);
    }
    function dismissPreview() {
      if (!preview) return;
      preview = null;
      refresh();
    }
    function destroy() {
      if (signal.aborted) return;
      controller.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      text.classList.remove('tw-active');
      if (positioned && text.style.position === 'relative') text.style.position = position;
      canvas.remove();
      style.remove();
      instances.delete(text);
    }

    document.addEventListener('selectionchange', selectionChanged, { signal });
    text.addEventListener('pointerdown', dismissPreview, { signal });
    text.addEventListener('focus', dismissPreview, { signal });
    text.addEventListener('input', () => {
      dismissPreview();
      selectionChanged();
    }, { signal });
    window.addEventListener('resize', refresh, { signal });
    window.addEventListener('scroll', event => {
      if (!pools.length) return;
      if (event.target === text) return refresh();
      moved = true;
      if (!frame) frame = requestAnimationFrame(draw);
    }, { signal, passive: true, capture: true });
    still.addEventListener('change', refresh, { signal });
    contrast.addEventListener('change', refresh, { signal });
    const observer = new ResizeObserver(refresh);
    observer.observe(text);
    document.fonts?.ready.then(refresh);
    const api = { refresh, destroy };
    instances.set(text, api);
    selectionChanged();
    return api;
  }

  window.TextWaves = { attach };
})();
