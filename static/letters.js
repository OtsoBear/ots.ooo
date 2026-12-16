// Match the visible type with small, lazily rasterized masks. The DOM still
// handles font selection, kerning, line wrapping, links and token highlights.
function createLetters() {
  const selector = 'nav a, h1, .count, #baby > a, #prompt, h2, #choices button, #result p, #baby-name';
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const segmenter = Intl.Segmenter && new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const moving = new Map();
  const letters = [];
  let dirty = true;
  function invalidate() { dirty = true; }
  addEventListener('resize', invalidate);
  addEventListener('scroll', invalidate);
  addEventListener('hashchange', invalidate);
  document.fonts.addEventListener('loadingdone', invalidate);
  const observer = new MutationObserver(invalidate);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  observer.observe(document.querySelector('main'), {
    attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true,
  });

  // Keep a text run together even inside flex links. Only wrap a run once.
  function wrap(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.data.trim() && !node.parentElement.closest('.run')) nodes.push(node);
    }
    for (const node of nodes) {
      const run = document.createElement('span');
      run.className = 'run';
      const segments = segmenter ? Array.from(segmenter.segment(node.data), s => s.segment) : [...node.data];
      for (const segment of segments) {
        if (!segment.trim()) { run.append(segment); continue; }
        const letter = document.createElement('span');
        letter.textContent = segment;
        run.append(letter);
      }
      node.replaceWith(run);
    }
  }

  function layout() {
    if (!dirty) return;
    letters.length = 0;
    const roots = [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length);
    for (const root of roots) wrap(root);
    observer.takeRecords();
    const d = devicePixelRatio || 1;
    for (const root of roots) {
      // Spaces separate words. A token boundary can fall inside a word.
      let word = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.data.trim()) { word = []; continue; }
        const el = node.parentElement;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const style = getComputedStyle(el);
        const font = style.font || [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
        const x = Math.round(rect.left * d) / d;
        const letter = {
          el, font, word, index: word.length,
          x, fractionalX: rect.left - x, y: Math.round(rect.top - (moving.get(el)?.offset || 0)),
          w: rect.width, h: rect.height,
        };
        word.push(letter);
        letters.push(letter);
      }
    }
    dirty = false;
  }

  // Read alpha at device resolution, retaining counters, dots and diacritics.
  function rasterize(glyph) {
    const d = devicePixelRatio || 1;
    const pad = Math.ceil(glyph.h * 0.15);
    const w = Math.ceil((glyph.w + 2 * pad) * d), h = Math.ceil((glyph.h + 2 * pad) * d);
    ctx.canvas.width = w;
    ctx.canvas.height = h;
    ctx.scale(d, d);
    ctx.font = glyph.font;
    const text = glyph.el.textContent;
    const ascent = ctx.measureText(text).fontBoundingBoxAscent ?? glyph.h * 0.8;
    ctx.fillText(text, pad + glyph.fractionalX, pad + ascent);
    return { d, pad, w, h, data: ctx.getImageData(0, 0, w, h).data };
  }

  // The centroid of the ink touching the diamond gives a local surface normal.
  function contact(glyph, x, y, radius) {
    const m = glyph.mask ??= rasterize(glyph);
    const cx = (x + m.pad) * m.d, cy = (y + m.pad) * m.d, r = radius * m.d;
    let nx = 0, ny = 0, count = 0;
    for (let j = Math.max(0, Math.floor(cy - r)); j < Math.min(m.h, cy + r); j++) {
      const dy = cy - j - 0.5, reach = r - Math.abs(dy);
      for (let i = Math.max(0, Math.ceil(cx - reach - 0.5)); i <= Math.min(m.w - 1, cx + reach - 0.5); i++) {
        if (m.data[(j * m.w + i) * 4 + 3] < 128) continue;
        nx += cx - i - 0.5; ny += dy; count++;
      }
    }
    if (!count) return null;
    const length = Math.hypot(nx, ny) || 1;
    return { nx: nx / length, ny: ny / length };
  }

  function collide(s, now) {
    const radius = 7 * s.scale;
    for (const glyph of letters) {
      const x = s.x - glyph.x, pad = radius + 0.15 * glyph.h;
      if (x < -pad || x > glyph.w + pad) continue;
      const y = s.y - s.lift - glyph.y - (moving.get(glyph.el)?.offset || 0);
      if (y < -pad || y > glyph.h + pad) continue;
      const hit = contact(glyph, x, y, radius);
      if (!hit) continue;
      if (s.inText) return;
      s.inText = true;
      const { nx, ny } = hit;
      const dot = s.vx * nx + s.vy * ny;
      if (dot < 0) {
        s.vx -= 2 * dot * nx; s.vy -= 2 * dot * ny;
      }
      const amplitude = Math.min(38, glyph.h * 0.24) * (0.75 + 0.5 * s.scale);
      for (const other of glyph.word) {
        const distance = Math.abs(other.index - glyph.index);
        const height = amplitude * 0.92 ** distance;
        if (height < 0.5) continue;
        const wave = moving.get(other.el) || { pulses: [], offset: 0 };
        wave.pulses.push({ start: now + distance * 32, height });
        moving.set(other.el, wave);
      }
      return;
    }
    s.inText = false;
  }

  function animate(now) {
    for (const [el, wave] of moving) {
      let offset = 0;
      for (let i = wave.pulses.length - 1; i >= 0; i--) {
        const { start, height } = wave.pulses[i];
        const p = (now - start) / 420;
        if (p >= 1) wave.pulses.splice(i, 1);
        else if (p > 0) offset = Math.min(offset, -height * Math.sin(Math.PI * p) ** 2);
      }
      if (!wave.pulses.length || !el.isConnected) {
        el.style.removeProperty('top');
        moving.delete(el);
      } else if (wave.offset !== Math.round(offset)) {
        wave.offset = Math.round(offset);
        el.style.top = wave.offset + 'px';
      }
    }
    return moving.size > 0;
  }

  return { layout, collide, animate };
}
