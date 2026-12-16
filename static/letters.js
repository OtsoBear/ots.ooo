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

  function wave(glyph, scale, now) {
    const amplitude = Math.min(38, glyph.h * 0.24) * (0.75 + 0.5 * scale);
    for (const other of glyph.word) {
      const distance = Math.abs(other.index - glyph.index);
      const height = amplitude * 0.92 ** distance;
      if (height < 0.5) continue;
      const wave = moving.get(other.el) || { pulses: [], offset: 0 };
      wave.pulses.push({ start: now + distance * 32, height });
      moving.set(other.el, wave);
    }
  }

  // Flood the transparent region at release. If it reaches the padding, it's
  // open to the pond. Otherwise measure clearance from the actual inner rim.
  function opening(glyph, x, y) {
    const m = glyph.mask ??= rasterize(glyph);
    const index = (u, v) => Math.floor((u + m.pad) * m.d) + m.w * Math.floor((v + m.pad) * m.d);
    const start = index(x, y);
    if (m.data[4 * start + 3] >= 128) return;
    const space = new Uint16Array(m.w * m.h);
    const cells = [start], rim = [], steps = [1, -1, m.w, -m.w];
    const inside = 65535;
    space[start] = inside;
    for (const i of cells) {
      if (i < m.w || i >= space.length - m.w || i % m.w === 0 || i % m.w === m.w - 1) return;
      for (const step of steps) {
        const j = i + step;
        if (space[j]) continue;
        if (m.data[4 * j + 3] < 128) {
          space[j] = inside;
          cells.push(j);
        } else if (space[i] === inside) {
          space[i] = 1;
          rim.push(i);
        }
      }
    }
    // Four-neighbor distance matches the diamond-shaped stones.
    for (const i of rim) {
      for (const step of steps) {
        const j = i + step;
        if (space[j] !== inside) continue;
        space[j] = space[i] + 1;
        rim.push(j);
      }
    }
    const clearance = (u, v) => (space[index(u, v)] - 0.5) / m.d;
    const center = rim.at(-1);
    const room = (space[center] - 0.5) / m.d;
    const radius = room * 0.7;
    let nearest = Infinity, px, py;
    for (const i of cells) {
      if (space[i] - 0.5 < radius * m.d) continue;
      const u = (i % m.w + 0.5) / m.d - m.pad;
      const v = (Math.floor(i / m.w) + 0.5) / m.d - m.pad;
      const distance = (u - x) ** 2 + (v - y) ** 2;
      if (distance < nearest) { nearest = distance; px = u; py = v; }
    }
    // A point deep in this particular opening identifies it after reflow,
    // even for glyphs with multiple independent openings.
    const anchorX = ((center % m.w + 0.5) / m.d - m.pad) / glyph.w;
    const anchorY = ((Math.floor(center / m.w) + 0.5) / m.d - m.pad) / glyph.h;
    return { glyph, x: px, y: py, radius, clearance, anchorX, anchorY };
  }

  function top(glyph) {
    return glyph.y + (moving.get(glyph.el)?.offset || 0);
  }

  function capture(s) {
    layout();
    for (const glyph of letters) {
      const u = s.x - glyph.x, v = s.y - top(glyph);
      if (u < 0 || u > glyph.w || v < 0 || v > glyph.h) continue;
      const pocket = opening(glyph, u, v);
      if (!pocket) continue;
      s.pocket = pocket;
      follow(s);
      return;
    }
  }

  // Only the reference frame follows the letter. The live stone keeps its
  // velocity, skip phase and interactions with every other stone.
  function follow(s) {
    let p = s.pocket;
    if (!letters.includes(p.glyph)) {
      const glyph = letters.find(g => g.el === p.glyph.el);
      s.pocket = p = glyph && opening(glyph, p.anchorX * glyph.w, p.anchorY * glyph.h);
      s.path.length = 0;
      if (!p) return;
    }
    s.x = p.glyph.x + p.x;
    s.y = top(p.glyph) + p.y;
  }

  function reflect(s, nx, ny) {
    const dot = s.vx * nx + s.vy * ny;
    if (dot < 0) {
      s.vx -= 2 * dot * nx; s.vy -= 2 * dot * ny;
    }
  }

  function innerWall(s, now, r, maxLift) {
    const p = s.pocket, glyph = p.glyph;
    const x = s.x - glyph.x, y = s.y - top(glyph);
    if (p.clearance(x, y) >= r) {
      p.x = x; p.y = y;
    } else {
      const hit = contact(glyph, x, y, r + 1 / glyph.mask.d);
      if (hit && s.vx * hit.nx + s.vy * hit.ny < 0) reflect(s, hit.nx, hit.ny);
      else { s.vx = -s.vx; s.vy = -s.vy; }
      s.x = glyph.x + p.x;
      s.y = top(glyph) + p.y;
      if (!moving.has(glyph.el)) wave(glyph, s.scale, now);
    }
    // Fit the projected arc under the upper rim without changing its duration.
    let room = 0;
    while (room < maxLift && p.clearance(p.x, p.y - room - 1) >= r) room++;
    s.lift *= Math.min(1, room / maxLift);
  }

  function collide(s, now, radius = 7 * s.scale, maxLift) {
    if (s.pocket) return innerWall(s, now, radius, maxLift);
    for (const glyph of letters) {
      const x = s.x - glyph.x, pad = radius + 0.15 * glyph.h;
      if (x < -pad || x > glyph.w + pad) continue;
      const y = s.y - s.lift - top(glyph);
      if (y < -pad || y > glyph.h + pad) continue;
      const hit = contact(glyph, x, y, radius);
      if (!hit) continue;
      const { nx, ny } = hit;
      reflect(s, nx, ny);
      // A wave or the vertical skip arc can move the rim into a stone even
      // after it has bounced. Resolve that overlap without repeating the wave.
      for (let push = 1; push <= radius + 3; push++) {
        if (contact(glyph, x + nx * push, y + ny * push, radius)) continue;
        s.x += nx * push; s.y += ny * push;
        break;
      }
      if (!s.inText) wave(glyph, s.scale, now);
      s.inText = true;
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

  return { layout, collide, animate, capture, follow };
}
