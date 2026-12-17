(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bear = document.querySelector('#bear');
  const arrows = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r' };
  const code = 'uuddlr', visitTime = 8;
  function activeScreen() {
    const home = document.querySelector('#home');
    if (scrollY < innerHeight / 2) return home;
    return document.querySelector('section.screen:not([hidden])') || home;
  }
  let keys = '';
  addEventListener('blur', () => { keys = ''; });
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const arrow = arrows[e.key];
    if (!arrow || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
      keys = '';
      return;
    }
    keys = (keys + arrow).slice(-code.length);
    if (keys !== code || bear.classList.contains('swimming')) return;
    keys = '';
    import(`./${code}.js`).catch(error => console.warn('Could not load the extra section.', error));
    const section = activeScreen();
    // The arrow keys may have scrolled the page partway between sections.
    section.scrollIntoView({ behavior: 'instant' });
    section.querySelector('.pond').append(bear);
    bear.classList.add('swimming');
    if (reduced) setTimeout(() => bear.classList.remove('swimming'), visitTime * 1000);
    else startSwim();
  });
  if (reduced) return;

  const P = {
    c: 520,
    fade: 4.5,
    push: 0.3,
    gap: 17,
    keep: 0.65,
    size: 4.5,
    th: 0.3,
    sat: 0.9,
    key: 4.5,
    rain: 5,
    idle: 10,
    rainEvery: 30,
    rainSpeed: 0.7,
    ringRadius: 135,
    ringTime: 0.82,
    trailGap: 8,
    trailTime: 0.65,
    skipHeight: 38,
    skipTime: 0.26,    // seconds between water contacts
    speedRetained: 0.76,
    sinkSpeed: 230,    // pixels per second
    gravityStrength: 480_000_000,
  };
  const CELL = 8, SUB = 1 / 120, TAU = 2 * Math.PI;

  function createWake(w, h) {
    const s = CELL, nx = Math.ceil(w / s) + 3, ny = Math.ceil(h / s) + 3, n = nx * ny;
    let u = new Float32Array(n), up = new Float32Array(n), un = new Float32Array(n);
    const edge = new Float32Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const d = Math.min(i, j, nx - 1 - i, ny - 1 - j);
      edge[j * nx + i] = d >= 6 ? 1 : 0.8 + 0.2 * (d / 6);
    }
    const pts = [];
    for (let y = P.gap / 2; y < h; y += P.gap) for (let x = P.gap / 2; x < w; x += P.gap) {
      if (Math.random() > P.keep) continue;
      const jx = x + (Math.random() - 0.5) * P.gap * 0.9, jy = y + (Math.random() - 0.5) * P.gap * 0.9;
      pts.push(Math.min(w - 1, Math.max(0, jx)), Math.min(h - 1, Math.max(0, jy)), 0.6 + Math.random() * 0.6);
    }
    const later = [];
    let clock = 0;

    function bump(x, y, amt, reach) {
      const cx = x / s + 1, cy = y / s + 1, i0 = Math.round(cx), j0 = Math.round(cy);
      for (let j = j0 - reach; j <= j0 + reach; j++) for (let i = i0 - reach; i <= i0 + reach; i++) {
        if (i < 1 || j < 1 || i >= nx - 1 || j >= ny - 1) continue;
        const v = Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / 4.5) * amt;
        u[j * nx + i] += v; up[j * nx + i] += v;
      }
    }
    function push(x0, y0, x1, y1, speed) {
      const d = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.ceil(d / (s * 0.5)));
      const amt = P.push * Math.min(3, Math.max(1, P.c / Math.max(speed, 1))) * d / k / s;
      for (let m = 1; m <= k; m++) bump(x0 + (x1 - x0) * m / k, y0 + (y1 - y0) * m / k, amt, 4);
    }
    function drop(x, y, amp, rings) {
      bump(x, y, amp, 5);
      if (rings === 3) later.push({ x, y, amp: amp * 0.6, at: clock + 0.12 }, { x, y, amp: amp * 0.35, at: clock + 0.24 });
    }
    function step(dt) {
      clock += dt;
      for (let q = later.length - 1; q >= 0; q--) {
        if (later[q].at <= clock) { bump(later[q].x, later[q].y, later[q].amp, 5); later.splice(q, 1); }
      }
      const k = (P.c * dt / s) ** 2, f = P.fade * dt, a = 1 / (1 + f), b = 1 - f;
      for (let j = 1; j < ny - 1; j++) {
        let o = j * nx + 1;
        for (let i = 1; i < nx - 1; i++, o++) {
          const lap = (4 * (u[o - 1] + u[o + 1] + u[o - nx] + u[o + nx]) + u[o - nx - 1] + u[o - nx + 1] + u[o + nx - 1] + u[o + nx + 1] - 20 * u[o]) / 6;
          un[o] = (2 * u[o] - b * up[o] + k * lap) * a * edge[o];
        }
      }
      const t = up; up = u; u = un; un = t;
    }
    function height(x, y) {
      const fx = x / s + 1, fy = y / s + 1, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, o = j * nx + i;
      return (u[o] * (1 - tx) + u[o + 1] * tx) * (1 - ty) + (u[o + nx] * (1 - tx) + u[o + nx + 1] * tx) * ty;
    }
    function draw(g) {
      let any = false;
      g.beginPath();
      for (let p = 0; p < pts.length; p += 3) {
        const x = pts[p], y = pts[p + 1], v = height(x, y);
        if (!(v > P.th)) continue;
        any = true;
        const r = P.size * pts[p + 2] * (0.3 + 0.7 * Math.sqrt(Math.min(1, (v - P.th) / (P.sat - P.th))));
        g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
      }
      g.fill();
      return any || later.length > 0;
    }
    function reset() { u.fill(0); up.fill(0); un.fill(0); later.length = 0; }
    return { push, drop, step, draw, reset };
  }

  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:difference';
  document.body.appendChild(c);
  const g = c.getContext('2d');
  let w = 0, h = 0, dpr = 1, sim = null, rainSim = null;
  const fit = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    sim = createWake(w, h); rainSim = createWake(w, h);
  };
  fit();
  addEventListener('resize', fit);

  const rings = [], trail = [], stones = [];
  let press = null;
  function diamond(x, y, r) { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
  function splash(x, y, scale) {
    sim.drop(x, y, 4 * scale, 1);
    for (let i = 0; i < 3; i++) {
      const size = scale * (1 - 0.2 * i);
      rings.push({ x, y, size, count: Math.round(42 * size), age: -0.1 * i });
    }
  }

  // Integrate speed along the path. Reversing direction adds to the throw
  // just like circling does. The heading only determines where it goes.
  function windUp(p, distance, ms) {
    const keep = retention(ms);
    const previous = p.pointerSpeed * keep;
    const speed = distance * 1000 / ms;
    p.pointerSpeed = previous + (speed - previous) * (1 - Math.exp(-ms / 45));
    // Faster movement adds more energy per pixel. Average the two ends of
    // each sample so the same gesture works across pointer sampling rates.
    p.energy = p.energy * keep + 1.7 * distance * (previous + p.pointerSpeed);
  }

  function retention(ms) {
    // Keep the energy while moving, then let it dissipate during a pause.
    return Math.exp(-Math.max(0, ms - 100) / 210);
  }
  function launchSpeed(p, now) {
    return Math.sqrt(p.energy * retention(now - p.time));
  }

  // Measure the tangent separately from speed. Short chords filter hand jitter.
  function aim(p, x, y, now) {
    const dx = x - p.anchorX, dy = y - p.anchorY;
    const length = Math.hypot(dx, dy);
    if (length < 8) return;
    const angle = Math.atan2(dy, dx);
    p.bend = 0;
    if (p.heading !== undefined && now - p.aimTime < 240) {
      const change = angle - p.heading;
      const turn = Math.atan2(Math.sin(change), Math.cos(change));
      if (Math.abs(turn) < 0.8) {
        p.bend = turn;
        if (Math.abs(turn) > 0.04) p.spin = Math.sign(turn);
      }
    }
    p.heading = angle; p.chord = length; p.aimTime = now;
    p.anchorX = x; p.anchorY = y;
  }

  function drawOrbit(p, speed, dt) {
    // Only the size and number of particles level off at high speeds.
    const power = speed / (speed + 1200);
    diamond(p.x, p.y, 6 + 5 * power);
    if (speed < P.sinkSpeed) return;
    p.phase += p.spin * dt * (5 + 0.006 * speed);
    const radius = 14 + 26 * power;
    const count = Math.ceil(12 * power);
    for (let i = 0; i < count; i++) {
      const a = p.phase - p.spin * i * 0.26;
      const dx = radius * Math.cos(a), dy = radius * Math.sin(a);
      const r = (2 + power * 3) * (1 - i / count);
      diamond(p.x + dx, p.y + dy, r);
      diamond(p.x - dx, p.y - dy, r);
    }
  }

  // Reflect the path at the edges without cutting a long skip short.
  function ground(value, limit) {
    return limit - Math.abs(limit - Math.abs(value) % (2 * limit));
  }

  function stoneSize(speed) {
    return 0.2 + 1.25 * speed / (speed + 800);
  }

  function stoneRadius(s) {
    return Math.min((gravity ? 8 : 7) * s.scale, s.pocket?.radius ?? Infinity);
  }

  const letters = createLetters();
  const flashes = [];
  let gravity = false;
  let noticeTimer;
  function toggleGravity() {
    gravity = !gravity;
    if (gravity && stones.length < 2) startPair();
    if (!gravity) for (const s of stones) s.path.length = 0;
    const notice = document.querySelector('#gravity');
    notice.textContent = gravity ? 'gravity on' : 'gravity off';
    notice.classList.add('visible');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => notice.classList.remove('visible'), 1400);
  }

  function throwStone(x, y, speed, angle, returned = false) {
    const s = {
      x, y, vx: speed * Math.cos(angle), vy: speed * Math.sin(angle),
      scale: stoneSize(speed), lift: 0, age: returned ? -0.12 : 0, returned, path: [],
    };
    letters.capture(s);
    stones.push(s);
  }

  function startPair() {
    const pond = activeScreen().querySelector('.pond');
    const box = pond.getBoundingClientRect();
    const cx = w / 2, cy = box.top + box.height / 2;
    const radius = Math.min(270, w * 0.32, box.height * 0.46);
    if (!stones.length) {
      // Give the pair opposite sideways velocities so they miss on the first pass.
      const speed = Math.max(320, radius * 2.9);
      throwStone(cx - radius, cy, speed, -Math.PI / 2);
      throwStone(cx + radius, cy, speed, Math.PI / 2);
      return;
    }

    // Keep a solo throw intact. Its partner starts across the pond with a
    // sideways kick if the two would otherwise hit almost head-on.
    const s = stones[0];
    const x = cx + (s.x < cx ? radius : -radius);
    const y = cy + (s.y < cy ? radius : -radius) * 0.35;
    const dx = x - s.x, dy = y - s.y, distance = Math.hypot(dx, dy) || 1;
    const across = (dx * s.vy - dy * s.vx) / distance;
    const kick = Math.sign(across || 1) * Math.max(0, 2 * distance - 1.6 * Math.abs(across));
    const vx = -0.6 * s.vx + kick * dy / distance, vy = -0.6 * s.vy - kick * dx / distance;
    throwStone(x, y, Math.hypot(vx, vy), Math.atan2(vy, vx));
    splash(x, y, 0.6);
  }

  function advance(s, dt) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.x < 0 || s.x > w) { s.x = ground(s.x, w); s.vx *= -1; }
    if (s.y < 0 || s.y > h) { s.y = ground(s.y, h); s.vy *= -1; }
  }

  function skipLift(s, age) {
    const p = age / P.skipTime;
    return 4 * p * (1 - p) * P.skipHeight * s.scale;
  }

  function moveStone(s, dt, now) {
    s.age += dt;
    if (s.age < 0) return true; // A short pause before the bear sends it back.
    if (s.age >= P.skipTime) {
      s.age -= P.skipTime;
      advance(s, dt - s.age);
      if (s.pocket) letters.collide(s, now, stoneRadius(s), P.skipHeight * s.scale);
      splash(s.x, s.y, s.scale * (gravity ? 0.6 : 1));
      s.vx *= P.speedRetained; s.vy *= P.speedRetained;
      const speed = Math.hypot(s.vx, s.vy);
      if (speed < P.sinkSpeed) return false;
      s.scale = stoneSize(speed);
    }
    advance(s, Math.min(dt, s.age));
    s.lift = skipLift(s, s.age);
    return true;
  }

  function interact(a, b, dt) {
    const dx = b.x - a.x, dy = (b.y - b.lift) - (a.y - a.lift);
    const d2 = dx * dx + dy * dy;
    if (gravity) {
      // A long-range pull turns even widely separated throws back toward
      // each other. Soften close passes and share the pull across the group.
      const pull = (28 + P.gravityStrength / (d2 + 180 ** 2) ** 1.5) * dt * 2 / stones.length;
      a.vx += dx * pull; a.vy += dy * pull;
      b.vx -= dx * pull; b.vy -= dy * pull;
    }
    const reach = stoneRadius(a) + stoneRadius(b);
    if (d2 >= reach * reach || !d2) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
    const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (approach <= 0) return;
    // Exchange the normal components of velocity, keeping glancing hits oblique.
    const impulse = 0.97 * approach;
    a.vx -= nx * impulse; a.vy -= ny * impulse;
    b.vx += nx * impulse; b.vy += ny * impulse;
    const overlap = (reach - d) / 2;
    if (!a.pocket) { a.x -= nx * overlap; a.y -= ny * overlap; }
    if (!b.pocket) { b.x += nx * overlap; b.y += ny * overlap; }
    const x = a.x + nx * reach / 2, y = a.y - a.lift + ny * reach / 2;
    // Nearby impacts can share a burst while gravity pulls the stones together.
    if (gravity && flashes.some(f => f.age < 0.12 && Math.hypot(f.x - x, f.y - y) < 40)) return;
    flashes.push({ x, y, age: 0, size: 1 });
  }

  function counterThrow(s, now) {
    const y = s.y - s.lift;
    visit.hit = now;
    flashes.push({ x: s.x, y, age: 0, size: 2 });
    const angle = Math.atan2(-s.vy, -s.vx);
    const speed = Math.hypot(s.vx, s.vy) + 450;
    for (const offset of [-0.5, 0, 0.5]) throwStone(s.x, y, speed, angle + offset, true);
    splash(visit.cx, visit.water, 1.15);
  }

  function stepStones(dt, now) {
    letters.layout();
    // Keep the distance between contact tests shorter than a stone radius,
    // even when a long wind-up crosses the screen in just a few frames.
    let steps = 1;
    for (const s of stones) {
      if (s.pocket) letters.follow(s);
      const speed = Math.hypot(s.vx, s.vy) + 4 * P.skipHeight * s.scale / P.skipTime;
      const travel = s.pocket ? Math.min(3, Math.max(0.5, s.pocket.radius / 2)) : 3;
      steps = Math.max(steps, Math.ceil(speed * dt / travel));
    }
    const step = dt / steps;
    for (let k = 0; k < steps; k++) {
      for (let i = stones.length - 1; i >= 0; i--) {
        const s = stones[i];
        if (!moveStone(s, step, now)) { stones.splice(i, 1); continue; }
        if (s.age < 0) continue;
        if (visit && !s.returned && touchesBear(s.x, s.y - s.lift)) {
          stones.splice(i, 1);
          counterThrow(s, now);
          continue;
        }
        letters.collide(s, now, stoneRadius(s), P.skipHeight * s.scale);
        if (gravity || s.pocket) {
          const prev = s.path.at(-1);
          const y = s.y - s.lift;
          const spacing = s.pocket ? Math.min(4, s.pocket.radius) : 9;
          if (!prev || Math.hypot(s.x - prev.x, y - prev.y) >= spacing) {
            s.path.push({ x: s.x, y, time: now - (steps - k - 1) * step * 1000 });
            if (s.path.length > 48) s.path.shift();
          }
        }
        for (let j = i + 1; j < stones.length; j++) {
          if (stones[j].age >= 0) interact(s, stones[j], step);
        }
      }
    }
  }

  function drawFlashes(dt) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.age += dt;
      const p = f.age / 0.36;
      if (p >= 1) { flashes.splice(i, 1); continue; }
      for (let j = 0; j < 12; j++) {
        const a = j * TAU / 12;
        const r = (j % 3 ? 29 : 52) * f.size * (1 - (1 - p) ** 3);
        const x = f.x + r * Math.cos(a), y = f.y + r * Math.sin(a);
        diamond(x, y, (j % 3 ? 3 : 5) * (1 - p));
        if (!(j % 3)) diamond(x * 0.75 + f.x * 0.25, y * 0.75 + f.y * 0.25, 3 * (1 - p));
      }
    }
  }

  function drawStones(dt, now) {
    const waving = letters.animate(now);
    if (stones.length) stepStones(dt, now);
    g.beginPath();
    const speed = press && launchSpeed(press, now);
    if (press) drawOrbit(press, speed, dt);
    drawFlashes(dt);
    for (const s of stones) {
      if (s.age < 0) continue;
      if (gravity || s.pocket) {
        // Draw the path actually travelled, including turns between frames.
        const radius = stoneRadius(s);
        for (let j = s.path.length - 1; j >= 0; j--) {
          const p = s.path[j];
          const fade = Math.max((now - p.time) / (gravity ? 300 : 90), (s.path.length - j) / 49);
          if (fade >= 1) break;
          diamond(p.x, p.y, Math.min(3.6, radius * 0.5) * (1 - fade));
        }
        diamond(s.x, s.y, Math.min(1.7, radius));
        diamond(s.x, s.y - s.lift, radius);
        continue;
      }
      const tail = Math.ceil(6 * s.scale);
      const spacing = Math.min(0.012, 18 / Math.hypot(s.vx, s.vy));
      for (let j = 0; j <= tail; j++) {
        const t = j * spacing;
        if (t > s.age) break;
        const x = ground(s.x - s.vx * t, w), y = ground(s.y - s.vy * t, h);
        if (!j) diamond(x, y, 1.7);
        diamond(x, y - skipLift(s, s.age - t), (j ? 4 * (1 - j / (tail + 1)) : 7) * s.scale);
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.age += dt;
      if (ring.age < 0) continue;
      const p = ring.age / P.ringTime;
      if (p >= 1) { rings.splice(i, 1); continue; }
      const d = P.ringRadius * ring.size * p * (2 - p);
      const r = Math.min(2.4 * d / ring.count, 4 * Math.sqrt(ring.size) * (1 - p));
      for (let j = 0; j < ring.count; j++) {
        const a = j * TAU / ring.count;
        diamond(ring.x + d * Math.cos(a), ring.y + d * Math.sin(a), r);
      }
    }
    for (let i = trail.length - 1; i >= 0; i--) {
      const t = trail[i];
      t.age += dt;
      const p = t.age / P.trailTime;
      if (p >= 1) { trail.splice(i, 1); continue; }
      const d = 3 + 54 * p * (2 - p), r = 3.8 * (1 - p);
      diamond(t.x + t.nx * d, t.y + t.ny * d, r);
      diamond(t.x - t.nx * d, t.y - t.ny * d, r);
      diamond(t.x, t.y, r * 0.45);
    }
    g.fill();
    return waving || speed >= P.sinkSpeed || stones.length || flashes.length || rings.length || trail.length;
  }

  const swimmer = bear.querySelector('.swimmer');
  const profile = bear.querySelector('.profile');
  const coat = bear.querySelector('.coat'), heart = bear.querySelector('.heart');
  const nearLegs = bear.querySelector('.near'), farLegs = bear.querySelector('.far');
  const nearPaws = [...nearLegs.children], farPaws = [...farLegs.children];
  let visit = null;

  function touchesBear(x, y) {
    const b = visit;
    if (!b.unit || y > b.water || y < 0) return false;
    // Undo the sprite's facing, dive and stride. Only solid pixels above
    // the water count, not the moving reflection or the drifting mist.
    const point = { x: 56 + b.face * (x - b.cx) / b.unit, y: 54 + (y - b.water) / b.unit - b.offset };
    if (point.x < 8 || point.x > 102 || point.y < 6 || point.y > 57) return false;
    if (coat.isPointInFill(point)) return true;
    point.x -= b.leg;
    if (nearPaws.some(paw => paw.isPointInFill(point))) return true;
    point.x += 2 * b.leg;
    return farPaws.some(paw => paw.isPointInFill(point));
  }

  function startSwim() {
    active = performance.now();
    visit = { x: 0, y: 0, stride: 0, start: active, face: 1, hit: -Infinity };
    heart.setAttribute('visibility', 'hidden');
    swimmer.setAttribute('transform', 'translate(0 46)');
    profile.removeAttribute('transform');
    const r = bear.getBoundingClientRect();
    sim.drop(r.left + r.width / 2, r.top + r.height * 0.75, P.rain, 3);
    wake();
  }

  function swim(now, dt) {
    const age = (now - visit.start) / 1000;
    const pond = bear.parentElement.getBoundingClientRect();
    const cx = pond.left + pond.width / 2, cy = pond.top + pond.height / 2;
    const water = cy + bear.clientHeight / 4;
    if (age >= visitTime) {
      splash(cx + visit.x, water + visit.y, 0.85);
      bear.classList.remove('swimming');
      bear.style.transform = '';
      visit = null;
      return;
    }

    // Stay in the open water and drift when there's no pointer to follow.
    const limitX = Math.max(0, (pond.width - bear.clientWidth) / 2);
    const limitY = Math.max(0, (pond.height - bear.clientHeight) / 2);
    const pointerX = press?.x ?? px, pointerY = press?.y ?? py;
    const targetX = pointerX === null ? limitX * 0.5 * Math.sin(age * 0.7) : pointerX - cx;
    const targetY = pointerX === null ? limitY * 0.1 * Math.sin(age) : pointerY - cy;
    const dx = targetX - visit.x, dy = targetY - visit.y;
    const distance = Math.hypot(dx, dy);
    const depth = Math.max(0, 1 - Math.min(age, visitTime - age) / 0.9);
    const step = !depth && distance > 0.5 ? Math.min(1 - Math.exp(-2.5 * dt), 170 * dt / distance) : 0;
    const x = Math.max(-limitX, Math.min(limitX, visit.x + dx * step));
    const y = Math.max(-limitY, Math.min(limitY, visit.y + dy * step));
    // Tie each step to distance travelled in the sprite's 112-unit grid.
    const travel = Math.hypot(x - visit.x, y - visit.y);
    if (travel > 0 && travel < 20) {
      sim.push(cx + visit.x, water + visit.y, cx + x, water + y, 170);
      visit.stride += travel * 112 / Math.max(1, bear.clientWidth) / 6;
    }
    if (Math.abs(dx) > 14 && Math.sign(dx) !== visit.face) {
      visit.face = Math.sign(dx);
      if (dx < 0) profile.setAttribute('transform', 'translate(112 0) scale(-1 1)');
      else profile.removeAttribute('transform');
    }
    const stride = Math.round(3 * Math.sin(visit.stride));
    nearLegs.setAttribute('transform', `translate(${stride} 0)`);
    farLegs.setAttribute('transform', `translate(${-stride} 0)`);
    visit.x = x; visit.y = y;
    bear.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    const bob = Math.round(Math.cos(2 * visit.stride) * 0.75);
    const sinceHit = (now - visit.hit) / 1000;
    const hop = Math.min(1, sinceHit / 0.46);
    visit.offset = Math.round(46 * depth ** 2 - 14 * 4 * hop * (1 - hop)) + bob;
    visit.cx = cx + Math.round(x);
    visit.unit = Math.min(bear.clientWidth / 112, bear.clientHeight / 72);
    visit.water = cy + Math.round(y) + 18 * visit.unit;
    visit.leg = stride;
    swimmer.setAttribute('transform', `translate(0 ${visit.offset})`);
    if (sinceHit < 1) {
      const scale = Math.min(1.6, sinceHit * 16, (1 - sinceHit) * 8);
      heart.setAttribute('visibility', 'visible');
      heart.setAttribute('transform', `translate(78 ${Math.round(-10 - 16 * sinceHit)}) scale(${scale}) translate(-4 -4)`);
    } else if (visit.hit !== -Infinity) {
      heart.setAttribute('visibility', 'hidden');
      visit.hit = -Infinity;
    }
  }

  let px = null, py = 0, pt = 0, running = false, last = 0, acc = 0, still = 0, active = performance.now();
  function frame(now) {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
    last = now; acc += dt;
    let k = 0;
    while (acc >= SUB && k < 8) { sim.step(SUB); rainSim.step(SUB * P.rainSpeed); acc -= SUB; k++; }
    if (k === 8) acc = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';
    if (visit) swim(now, dt);
    const moving = sim.draw(g), raining = rainSim.draw(g), skipping = drawStones(dt, now);
    still = visit || moving || raining || skipping ? 0 : still + dt;
    if (still < 0.4) requestAnimationFrame(frame);
    else { running = false; sim.reset(); rainSim.reset(); }
  }
  function wake() {
    if (running) return;
    running = true; last = performance.now(); acc = 0; still = 0;
    requestAnimationFrame(frame);
  }

  function drag(e) {
    const dx = e.clientX - press.x, dy = e.clientY - press.y, distance = Math.hypot(dx, dy);
    if (!distance || (!press.dragging && distance < 5)) return;
    const ms = Math.max(1, e.timeStamp - press.time);
    press.dragging = true;
    windUp(press, distance, ms);
    aim(press, e.clientX, e.clientY, e.timeStamp);
    // Space the wake by distance, carrying the remainder across pointer events.
    for (; press.next < distance; press.next += P.trailGap) {
      const p = press.next / distance;
      const age = (1 - p) * Math.min(ms, 50) / 1000;
      trail.push({ x: press.x + dx * p, y: press.y + dy * p, nx: -dy / distance, ny: dx / distance, age });
    }
    press.next -= distance;
    press.x = e.clientX; press.y = e.clientY; press.time = e.timeStamp;
    wake();
  }

  function release(p, now) {
    const { x, y } = p;
    const speed = launchSpeed(p, now);
    if (speed < P.sinkSpeed || p.heading === undefined) { splash(x, y, 0.7); return; }
    // The last chord points along the tangent at its midpoint. Include the
    // partial step between the last sample and the actual release point.
    const remainder = Math.hypot(x - p.anchorX, y - p.anchorY);
    const angle = p.heading + p.bend * (0.5 + remainder / p.chord);
    throwStone(x, y, speed, angle);
    if (gravity && stones.length === 1) startPair();
  }

  addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return;
    if (press) {
      if (press.id !== e.pointerId) return;
      for (const point of e.getCoalescedEvents?.() || []) drag(point);
      drag(e);
      return;
    }
    if (e.pointerType === 'touch' || e.buttons) return;
    const now = performance.now(), x = e.clientX, y = e.clientY;
    if (px !== null && now - pt <= 120) {
      const d = Math.hypot(x - px, y - py);
      if (d >= 0.5 && d < 300) { sim.push(px, py, x, y, d / (Math.max(now - pt, 1) / 1000)); wake(); }
    }
    px = x; py = y; pt = now; active = now;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { px = null; });

  addEventListener('pointerdown', (e) => {
    if (press || !e.isPrimary || e.button !== 0 || e.target.closest('a, button, .count, [data-no-drag]')) return;
    e.preventDefault();
    e.target.setPointerCapture(e.pointerId);
    px = null;
    active = performance.now();
    press = {
      id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, next: 0, dragging: false,
      energy: 0, pointerSpeed: 0, spin: 1, phase: 0,
      anchorX: e.clientX, anchorY: e.clientY, aimTime: e.timeStamp,
    };
    splash(press.x, press.y, 1);
    wake();
  });

  function finish(e) {
    if (!press || (e.type !== 'blur' && press.id !== e.pointerId)) return;
    if (e.type === 'pointerup') {
      drag(e);
      if (press.dragging) release(press, e.timeStamp);
    }
    press = null;
    active = performance.now();
    wake();
  }
  addEventListener('pointerup', finish);
  addEventListener('pointercancel', finish);
  addEventListener('lostpointercapture', finish);
  addEventListener('blur', finish);

  const ROWS = ['`1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'];
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
    active = performance.now();
    const key = e.key.toLowerCase();
    if (key === 'g') toggleGravity();
    let x = 0.1 + 0.8 * Math.random(), y = 0.2 + 0.6 * Math.random();
    if (key === ' ') { x = 0.5; y = 0.8; }
    for (let r = 0; r < ROWS.length; r++) {
      const i = ROWS[r].indexOf(key);
      if (i >= 0) { x = 0.1 + 0.8 * (i + r * 0.45) / 13.5; y = 0.2 + 0.15 * r; }
    }
    sim.drop(x * w, y * h, P.key, 1);
    wake();
  });

  let rained = -Infinity;
  setInterval(() => {
    const now = performance.now(), stalled = running && now - last > 500;
    if (document.hidden || press || stalled || now - active < P.idle * 1000 || now - rained < P.rainEvery * 1000) return;
    rained = now;
    rainSim.drop((0.08 + 0.84 * Math.random()) * w, (0.1 + 0.8 * Math.random()) * h, P.rain, 3);
    wake();
  }, 1000);
})();
