(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bear = document.querySelector('#bear');
  const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  const code = '↑↑↓↓←→', visitTime = 8;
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
    dispatchEvent(new Event('bearfound'));
    const section = document.querySelector(scrollY >= innerHeight / 2 ? '#baby' : '#home');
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
    skipTime: 0.26,    // seconds between water contacts
    speedRetained: 0.76,
    sinkSpeed: 230,    // pixels per second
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

  function drawStones(dt, now) {
    g.beginPath();
    const speed = press && launchSpeed(press, now);
    if (press) drawOrbit(press, speed, dt);
    for (let i = stones.length - 1; i >= 0; i--) {
      const s = stones[i];
      s.age += dt;
      if (s.age >= P.skipTime) {
        const distance = s.speed * P.skipTime;
        s.x += s.ux * distance; s.y += s.uy * distance;
        splash(ground(s.x, w), ground(s.y, h), stoneSize(s.speed));
        s.age -= P.skipTime;
        s.speed *= P.speedRetained;
        if (s.speed < P.sinkSpeed) { stones.splice(i, 1); continue; }
      }
      const scale = stoneSize(s.speed), tail = Math.ceil(6 * scale);
      const spacing = Math.min(0.012, 18 / s.speed);
      for (let j = 0; j <= tail; j++) {
        const t = s.age - j * spacing;
        if (t < 0) break;
        const d = s.speed * t;
        const x = ground(s.x + s.ux * d, w), y = ground(s.y + s.uy * d, h);
        const p = t / P.skipTime;
        const lift = 4 * p * (1 - p) * 38 * scale;
        if (!j) diamond(x, y, 1.7);
        diamond(x, y - lift, (j ? 4 * (1 - j / (tail + 1)) : 7) * scale);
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
    return speed >= P.sinkSpeed || stones.length || rings.length || trail.length;
  }

  const swimmer = bear.querySelector('.swimmer');
  const profile = bear.querySelector('.profile');
  const nearLegs = bear.querySelector('.near'), farLegs = bear.querySelector('.far');
  let visit = null;
  function startSwim() {
    active = performance.now();
    visit = { x: 0, y: 0, stride: 0, start: active };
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
    if (dx < -14) profile.setAttribute('transform', 'translate(112 0) scale(-1 1)');
    if (dx > 14) profile.removeAttribute('transform');
    const stride = Math.round(3 * Math.sin(visit.stride));
    nearLegs.setAttribute('transform', `translate(${stride} 0)`);
    farLegs.setAttribute('transform', `translate(${-stride} 0)`);
    visit.x = x; visit.y = y;
    bear.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    const bob = Math.round(Math.cos(2 * visit.stride) * 0.75);
    swimmer.setAttribute('transform', `translate(0 ${Math.round(46 * depth ** 2) + bob})`);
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
    stones.push({ x, y, speed, ux: Math.cos(angle), uy: Math.sin(angle), age: 0 });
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
    if (press || !e.isPrimary || e.button !== 0 || e.target.closest('a, button, .count, #result')) return;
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
