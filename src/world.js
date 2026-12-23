// Planets: rock mask, gravity, craters. Caveman simple.
// Mask cell value: 0 = air, else hardness * HU (max 255 = hardness 10).
const HU = 25;

function hash(i, j) {
  let h = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const BASALT = [70, 58, 54], MAGMA = [255, 90, 25], CONCRETE = [150, 150, 145], SPORE = [70, 200, 60];
const REVEAL = [[3, 0], [-3, 0], [0, 3], [0, -3], [6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, 4], [4, -4], [-4, -4]];

function makePlanet(c) {
  const n = Math.ceil(2 * (c.r + c.hill + 4 + CFG.volcH)); // room for volcano cones
  const p = { ...c, n, ox: c.x - n / 2, oy: c.y - n / 2, m: new Uint8Array(n * n), g: new Uint8Array(n * n) };
  // hills = few sines round the circle
  const waves = [];
  for (let k = 0; k < 6; k++)
    waves.push({ f: 2 + Math.floor(Math.random() * 4 * (k + 1)), ph: Math.random() * 6.28, a: c.hill / (k + 1.5) / 1.9 });
  // fast: hill height per angle and hardness per radius from tables; atan2 only in the ring where the surface can be
  const NA = 8192, H = new Float32Array(NA), R = Math.ceil(c.r) + 2, HD = new Uint8Array(R * 4);
  let hmax = 0;
  for (let s = 0; s < NA; s++) { const a = s / NA * 2 * Math.PI - Math.PI; let h = 0; for (const w of waves) h += w.a * Math.sin(w.f * a + w.ph); H[s] = h; hmax = Math.max(hmax, Math.abs(h)); }
  for (let q = 0; q < R * 4; q++) { const t = Math.max(0, 1 - q / 4 / c.r); const mh = c.micro ? CFG.innerMicro : CFG.innerHard, mt = Math.min(1, Math.max(0, (t - (1 - CFG.innerR)) / 0.03)); // inner core: very hard (short ramp at its edge)
    HD[q] = Math.min(255, Math.round(Math.max(1 + (CFG.hardCore - 1) * Math.pow(t, CFG.hardPow), 1 + (mh - 1) * mt) * HU)); }
  const in2 = Math.max(0, c.r - hmax - 5) ** 2, out2 = (c.r + hmax + 1) ** 2;
  for (let j = 0; j < n; j++) {
    const dy = j + 0.5 - n / 2;
    for (let i = 0; i < n; i++) {
      const dx = i + 0.5 - n / 2, d2 = dx * dx + dy * dy;
      if (d2 >= out2) continue; // air
      const d = Math.sqrt(d2), k = j * n + i;
      if (d2 < in2) { p.m[k] = HD[Math.min(R * 4 - 1, d * 4 | 0)]; continue; } // deep rock
      const h = H[Math.min(NA - 1, (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) * NA | 0)];
      if (d < c.r + h) {
        p.m[k] = HD[Math.min(R * 4 - 1, d * 4 | 0)];
        if (d > c.r + h - 4) p.g[k] = 1; // grass skin
      }
    }
  }
  p.cv = document.createElement('canvas');
  p.cv.width = p.cv.height = n;
  p.cx = p.cv.getContext('2d');
  p.img = p.cx.createImageData(n, n);
  World.paint(p, 0, 0, n, n);
  return p;
}

const World = {
  planets: [], hazards: [],

  init() {
    this.planets = CFG.planets.map(makePlanet); this.box = null; this.volcs = []; this.flares = []; this.geys = [];
    this.hazards = CFG.hazards;
    const rnd = (r) => r[0] + Math.random() * (r[1] - r[0]);
    const rocky = this.planets.filter(p => !p.gas && !p.micro);
    if (rocky.length && Math.random() < CFG.moltenChance) this.molten(rocky[Math.floor(Math.random() * rocky.length)]);
    for (const p of this.planets) {
      if (p.gas || p.micro || p.molten) continue; // no volcano on gas, micro or molten planets
      if (Math.random() >= CFG.volcChance) {
        if (Math.random() < CFG.secretChance) { this.secret(p); p.secret = true; }
        continue;
      }
      const cnt = Math.round(rnd(CFG.volcCount)), a0 = Math.random() * 6.2832;
      this.core(p);
      for (let i = 0; i < cnt; i++) {
        const a = a0 + i * 6.2832 / cnt + (Math.random() - 0.5) * 1.2 / cnt; // spread round
        this.cone(p, a);
        const rate = rnd(CFG.volcRate);
        this.volcs.push({ p, a, rate, next: 60 / rate * (0.3 + Math.random()) });
      }
      this.paint(p, 0, 0, p.n, p.n);
    }
    const Y = CFG.geyser;
    for (const p of rocky) { // geysers: volcano / hidden magma planets often, plain ones rarely + weak
      const hot = this.volcs.some(v => v.p === p), ch = hot ? Y.volc : p.secret ? Y.secret : Y.plain;
      if (Math.random() >= ch) continue;
      const A = hot || p.secret ? Y.act : Y.plainAct, act = A[0] * Math.pow(A[1] / A[0], Math.random()); // log-uniform: few busy, many quiet
      const cnt = hot || p.secret ? 1 + Math.floor(Math.random() * 2.5 * Math.sqrt(act)) : 1;
      for (let i = 0; i < cnt; i++) {
        const rate = Y.rate * act * (0.6 + 0.8 * Math.random()); // bursts per minute
        this.geys.push({ p, a: Math.random() * 6.2832, rate, str: Math.min(1.6, 0.45 + 0.55 * Math.sqrt(act)), next: 60 / rate * (0.3 + Math.random()) });
      }
    }
  },

  // surface radius at angle a (first rock marching in from outside)
  surf(p, a) {
    const n = p.n, ca = Math.cos(a), sa = Math.sin(a);
    for (let r = n / 2 - 1; r > 0; r -= 0.5) {
      const i = Math.floor(n / 2 + ca * r), j = Math.floor(n / 2 + sa * r);
      if (p.m[j * n + i]) return r;
    }
    return 0;
  },

  // volcano cone on surface at angle a, dip at top = crater. Magma chimney (g=4) down to core:
  // vent stays even when cone is blown away, eruptions come out wherever surface is on that line
  cone(p, a) {
    const H = CFG.volcH, B = H * 2.4, n = p.n, R = p.r;
    const top = this.surf(p, a);
    const bases = []; // ground first, else columns stack on each other
    for (let t = -B; t <= B; t += 0.4) bases.push(this.surf(p, a + t / R));
    for (let q = 0, t = -B; t <= B; t += 0.4, q++) {
      const th = a + t / R, base = bases[q], at = Math.abs(t);
      const h = H * (1 - at / B) - (at < 7 ? 9 * (1 - at / 7) : 0);
      for (let r = base - 3; r <= base + h; r += 0.5) {
        const i = Math.floor(n / 2 + Math.cos(th) * r), j = Math.floor(n / 2 + Math.sin(th) * r);
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const k = j * n + i;
        if (!p.m[k]) p.m[k] = 1.2 * HU;
        if (p.g[k] !== 4) p.g[k] = 3;
      }
    }
    // chimney: wobbly walk from core up; wobble fades near top so vent = line at angle a
    const cr = p.r * CFG.magmaCore, ca = Math.cos(a), sa = Math.sin(a), path = [];
    let off = 0, dv = 0;
    for (let r = cr * 0.6; r < top + H; r += 1) {
      dv = dv * 0.9 + (Math.random() - 0.5) * 0.5; off = off * 0.995 + dv;
      const o = off * Math.max(0, Math.min(1, (top - r) / 40));
      const x = ca * r - sa * o, y = sa * r + ca * o;
      this.magma(p, x, y, 1.6 + 1.4 * hash(r | 0, 7));
      path.push([x, y]);
    }
    // dead branches: side cracks off the chimney, end in rock (dig to find them)
    const nb = 2 + Math.floor(Math.random() * 4);
    for (let b = 0; b < nb && path.length > 60; b++) {
      const s = path[Math.floor(path.length * (0.1 + Math.random() * 0.6))];
      let x = s[0], y = s[1], dir = Math.atan2(y, x) + (Math.random() < 0.5 ? 1 : -1) * (0.5 + Math.random() * 0.9);
      this.crack(p, x, y, dir, 25 + Math.random() * 80, 2.4, 12);
    }
  },

  // wandering magma crack, thins out, stops keep u under surface. returns its points
  crack(p, x, y, dir, len, w0, keep) {
    const pts = [];
    for (let l = 0; l < len; l++) {
      dir += (Math.random() - 0.5) * 0.25;
      x += Math.cos(dir); y += Math.sin(dir);
      if (Math.hypot(x, y) > this.surf(p, Math.atan2(y, x)) - keep) break; // stays hidden under surface
      this.magma(p, x, y, Math.max(0.8, w0 * (1 - l / len)));
      pts.push([x, y, dir]);
    }
    return pts;
  },

  // secret lava system: core + tunnels with side cracks, no vent. Found only by digging
  // o: molten planet overrides. most tunnels climb till pocket top is D under surface (shell no, heavy yes)
  secret(p, o = {}) {
    const D = o.depth || CFG.magmaDepth, reach = o.reach || CFG.magmaReach;
    this.core(p, o.core);
    const T = o.tunnels || [2, 4], nt = T[0] + Math.floor(Math.random() * (T[1] - T[0] + 1)), cr = p.r * CFG.magmaCore * (o.core || 1);
    for (let t = 0; t < nt; t++) {
      const a = Math.random() * 6.2832, up = Math.random() < reach, pr = (o.pocket || 1) * (6 + Math.random() * 5);
      const len = up ? p.r * 2 : p.r * (0.35 + Math.random() * 0.3); // up: long enough to hit the keep line
      const pts = this.crack(p, Math.cos(a) * cr * 0.8, Math.sin(a) * cr * 0.8, a, len, 3.2, D + pr);
      const e = pts[pts.length - 1]; if (e) this.magma(p, e[0], e[1], pr); // magma pocket at tip (breach spot)
      if (e && up && pts.length < len - 1) this.sill(p, Math.atan2(e[1], e[0]), D, (o.sill || 1) * (CFG.magmaSill[0] + Math.random() * (CFG.magmaSill[1] - CFG.magmaSill[0]))); // reached top: spread sideways
      const nb = (o.branches || 1) + Math.floor(Math.random() * 3);
      for (let b = 0; b < nb && pts.length > 20; b++) {
        const s = pts[Math.floor(pts.length * (0.2 + Math.random() * 0.7))], qr = (o.pocket || 1) * (4 + Math.random() * 4);
        const q = this.crack(p, s[0], s[1], s[2] + (Math.random() < 0.5 ? 1 : -1) * (0.5 + Math.random()), 30 + Math.random() * 80 * (o.branchLen || 1), 2.2, D + qr), qe = q[q.length - 1];
        if (qe) this.magma(p, qe[0], qe[1], qr);
      }
    }
  },

  // magma sheet just under surface, follows it both ways from angle a. top stays D under ground, thin at ends
  sill(p, a, D, half) {
    for (let t = -half; t <= half; t += 1) {
      const th = a + t / p.r, w = 1.2 + 3 * (1 - Math.abs(t) / half) * (0.7 + 0.3 * hash(t | 0, 3));
      const r = this.surf(p, th) - D - w;
      this.magma(p, Math.cos(th) * r, Math.sin(th) * r, w);
    }
  },

  // molten planet: big core, many shallow tunnels -> almost any big blast breaches. reddish dark rock warns
  molten(p) {
    const M = CFG.molten;
    p.molten = true; p.secret = true;
    p.col = M.col; p.crust = M.crust;
    this.secret(p, M);
    this.paint(p, 0, 0, p.n, p.n);
  },

  // mark rock as magma (g=4) in disc; x,y from planet center
  magma(p, x, y, rad) {
    const n = p.n, cx = n / 2 + x, cy = n / 2 + y;
    for (let j = Math.floor(cy - rad); j <= cy + rad; j++) for (let i = Math.floor(cx - rad); i <= cx + rad; i++) {
      if (i < 0 || j < 0 || i >= n || j >= n || (i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 > rad * rad) continue;
      if (p.m[j * n + i]) p.g[j * n + i] = 4;
    }
  },

  // lumpy magma blob at planet center (volcano planets only)
  core(p, big = 1) {
    const cr = p.r * CFG.magmaCore * big, n = p.n, h = n / 2, ph = Math.random() * 6.28, ph2 = Math.random() * 6.28;
    for (let j = Math.floor(h - cr * 1.4); j <= h + cr * 1.4; j++) for (let i = Math.floor(h - cr * 1.4); i <= h + cr * 1.4; i++) {
      const dx = i + 0.5 - h, dy = j + 0.5 - h, t = Math.atan2(dy, dx);
      const rr = cr * (1 + 0.2 * Math.sin(3 * t + ph) + 0.12 * Math.sin(7 * t + ph2));
      if (dx * dx + dy * dy < rr * rr && p.m[j * n + i]) p.g[j * n + i] = 4;
    }
  },

  // debug: show hidden magma (Ctrl+Alt+Shift+E), repaint all
  xrayToggle() { this.xray = !this.xray; for (const p of this.planets) this.paint(p, 0, 0, p.n, p.n); return this.xray; },

  // texture into image, only dirty rect
  paint(p, x0, y0, x1, y1) {
    const n = p.n, m = p.m, d = p.img.data;
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0);
    x1 = Math.min(n, Math.ceil(x1)); y1 = Math.min(n, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const k = j * n + i, v = m[k], o = k * 4;
      if (!v) { d[o + 3] = 0; continue; }
      const edge = i < 2 || !m[k - 2] || i >= n - 2 || !m[k + 2] || j < 2 || !m[k - 2 * n] || j >= n - 2 || !m[k + 2 * n];
      const mag = p.g[k] === 4 && this.open(p, i, j); // magma shows only near air (dig to find it)
      if (this.xray && p.g[k] === 4 && !mag) { const s = (i + j) >> 2 & 1 ? 1 : 0.75; d[o] = 255 * s; d[o + 1] = 230 * s; d[o + 2] = 60 * s; d[o + 3] = 255; continue; } // debug: hidden magma, yellow stripes
      const c = p.g[k] === 1 ? p.crust : p.g[k] === 6 ? SPORE : p.g[k] === 3 ? BASALT : p.g[k] === 5 ? CONCRETE : mag ? MAGMA : p.col; // 1 = grass, 2 = scorched, 3 = volcano rock, 5 = concrete, 6 = spores
      const deep = Math.pow(Math.max(0, 1 - Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / p.r), CFG.hardPow); // 0 surface .. 1 core, by depth
      let s = (1 - deep * 0.45) * (0.82 + 0.12 * hash(i >> 3, j >> 3) + 0.1 * hash(i, j));
      if (p.g[k] === 2) s *= 0.6 + 0.15 * hash(i >> 1, j >> 1);
      if (mag) s = 0.75 + 0.25 * hash(i >> 1, j >> 1); // magma glows, no depth dark
      else if (p.g[k] === 5) s = 0.8 + 0.12 * hash(i >> 2, j >> 2); // concrete: flat gray blocks
      else if (edge && p.g[k] !== 1 && p.g[k] !== 6) s *= 0.7; // dark crater rim
      d[o] = c[0] * s; d[o + 1] = c[1] * s; d[o + 2] = c[2] * s; d[o + 3] = 255;
    }
    p.cx.putImageData(p.img, 0, 0, x0, y0, x1 - x0, y1 - y0);
  },

  // any air within ~6 cells (mask coords)
  open(p, i, j) {
    const n = p.n, m = p.m;
    for (const [a, b] of REVEAL) {
      const x = i + a, y = j + b;
      if (x < 0 || y < 0 || x >= n || y >= n || !m[y * n + x]) return true;
    }
    return false;
  },

  // rock hardness here (surface 1 .. core hardCore, inner core innerHard), air = 0
  hard(x, y) {
    for (const p of this.planets) {
      const i = Math.floor(x - p.ox), j = Math.floor(y - p.oy);
      if (i >= 0 && j >= 0 && i < p.n && j < p.n && p.m[j * p.n + i]) return p.m[j * p.n + i] / HU;
    }
    return 0;
  },
  solid(x, y) {
    for (const p of this.planets) {
      const i = Math.floor(x - p.ox), j = Math.floor(y - p.oy);
      if (i >= 0 && j >= 0 && i < p.n && j < p.n && p.m[j * p.n + i]) return true;
    }
    return false;
  },

  // sum pull of all planets
  grav(x, y, skip) { // skip(p) = leave planet out (fog: path lines)
    let gx = 0, gy = 0;
    for (const p of this.planets) {
      if (skip && skip(p)) continue;
      const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
      if (d >= p.reach || d < 1e-3) continue;
      const dd = Math.max(d, p.r * 0.2);
      const fade = Math.min(1, (p.reach - d) / (p.reach * 0.3));
      const g = CFG.G * p.gs * Math.pow(p.r / dd, p.fo) * fade;
      gx += dx / d * g; gy += dy / d * g;
    }
    for (const h of this.hazards) { // star / black hole: M / d^2, flat inside kill radius
      const dx = h.x - x, dy = h.y - y, d = Math.hypot(dx, dy);
      if (d >= h.reach || d < 1e-3) continue;
      const dd = Math.max(d, h.kr), g = h.M / (dd * dd) * Math.min(1, (h.reach - d) / (h.reach * 0.3));
      gx += dx / d * g; gy += dy / d * g;
    }
    return { x: gx, y: gy };
  },

  // solar storm out of star hazards[hi]: same blobs on every PC from seed, t0 = game time. Event like terrain changes
  flare(hi, seed, t0) { const h = this.hazards[hi]; if (h && h.star) this.flares.push(makeFlare(h, seed, t0)); },
  // new hazard mid-game (test key), clients get it as terrain event
  addHaz(h) { this.hazards.push(h); },
  // hazard that kills at x,y (star = burn + boom, hole = gone), else null
  zap(x, y) {
    for (const h of this.hazards) { const dx = h.x - x, dy = h.y - y; if (dx * dx + dy * dy < h.kr * h.kr) return h; }
    return null;
  },
  // star heat: HP per sec here, 0 at heat edge, grows squared, heatDps at kill edge
  heat(x, y) {
    let v = 0;
    for (const h of this.hazards) if (h.star) {
      const d = Math.hypot(h.x - x, h.y - y), H = h.r * CFG.star.heat;
      if (d < H) { const f = Math.min(1, (H - d) / (H - h.kr)); v += CFG.star.heatDps * f * f; }
    }
    return v;
  },

  // air density here (0 = space). sum, so overlap = thicker
  air(x, y) {
    let d = 0;
    for (const p of this.planets) if (p.air && Math.hypot(p.x - x, p.y - y) < p.r * p.air) d += p.dens;
    return d;
  },
  // laser air: density falls from planet base radius to 0 at atmosphere top (hills = thinner air)
  thick(x, y) {
    let d = 0;
    for (const p of this.planets) {
      if (!p.air) continue;
      const dist = Math.hypot(p.x - x, p.y - y), top = p.r * p.air;
      if (dist >= top) continue;
      const h = Math.max(0, (dist - p.r) / (top - p.r)); d += p.dens * (p.laser || 1) * (1 - h) * (1 - h);
    }
    return d;
  },
  inGas(x, y) { return this.planets.some(p => p.gas && Math.hypot(p.x - x, p.y - y) < p.r * p.air); },

  // outside play box (planets bbox scaled by worldBox) = lost
  far(x, y) {
    if (!this.box) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of [...this.planets, ...this.hazards]) {
        const R = p.r * Math.max(p.air || 1, 1); // air counts (gas giant)
      x0 = Math.min(x0, p.x - R); y0 = Math.min(y0, p.y - R);
        x1 = Math.max(x1, p.x + R); y1 = Math.max(y1, p.y + R);
      }
      const k = CFG.worldBox / 2;
      this.box = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) * k, hh: (y1 - y0) * k };
    }
    const b = this.box;
    return Math.abs(x - b.cx) > b.hw || Math.abs(y - b.cy) > b.hh;
  },

  // quake: outer surface height per angle, pulled k toward its local average (win u of arc).
  // Pits fill with loose rock, bumps shaved. Caves under the surface stay.
  smooth(p, k, win) {
    const N = 4096, h = new Float32Array(N), n = p.n, top = n / 2 - 1;
    const cell = (a, r) => {
      const i = Math.floor(n / 2 + Math.cos(a) * r), j = Math.floor(n / 2 + Math.sin(a) * r);
      return i >= 0 && j >= 0 && i < n && j < n ? j * n + i : -1;
    };
    for (let s = 0; s < N; s++) { // surface radius: march in from outside
      const a = s / N * 6.2832;
      let r = top;
      while (r > p.r * 0.3) { const c = cell(a, r); if (c >= 0 && p.m[c]) break; r -= 0.5; }
      h[s] = r;
    }
    const w = Math.max(1, Math.round(win / (6.2832 * p.r) * N));
    for (let s = 0; s < N; s++) {
      let sum = 0;
      for (let d = -w; d <= w; d++) sum += h[(s + d + N) % N];
      const want = h[s] + k * (sum / (2 * w + 1) - h[s]), a = s / N * 6.2832;
      if (want > h[s]) { for (let r = h[s]; r <= want; r += 0.5) { const c = cell(a, r); if (c >= 0 && !p.m[c]) p.m[c] = HU; } }
      else for (let r = want + 0.5; r <= h[s] + 1; r += 0.5) { const c = cell(a, r); if (c >= 0) { p.m[c] = 0; p.g[c] = 0; } }
    }
    this.paint(p, 0, 0, n, n);
    if (p.spN) Spore.fix(p, 0, 0, n, n); // quake: shaved spores gone, covered ones die
  },

  // dig hole. hard rock = smaller hole (offset * hardness vs size).
  // Default: crater along gravity. Floor = bowl (wide a, deep b), past the rim it rises at 45 deg,
  // open to sky up to cap. Thin scorch layer under the floor. round = plain disc (tunnels, underground).
  // concrete blob: air cells within r become hard rock. avoid = [[x, y]] car spots kept free (host decides, same on all PCs)
  fill(x, y, r, avoid) {
    const v = Math.min(255, CFG.concreteHard * HU);
    for (const p of this.planets) {
      const cx = x - p.ox, cy = y - p.oy;
      if (cx < -r || cy < -r || cx > p.n + r || cy > p.n + r) continue;
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(p.n, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(p.n, Math.ceil(cy + r));
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const k = j * p.n + i;
        if (p.m[k] || Math.hypot(i + 0.5 - cx, j + 0.5 - cy) > r) continue;
        const wx = p.ox + i + 0.5, wy = p.oy + j + 0.5;
        if (avoid.some(a => Math.hypot(a[0] - wx, a[1] - wy) < (a[2] || 9))) continue; // a = [x, y, keep-clear r]
        p.m[k] = v; p.g[k] = 5;
      }
      this.paint(p, x0 - 3, y0 - 3, x1 + 3, y1 + 3);
      if (p.spN) Spore.fix(p, x0 - 2, y0 - 2, x1 + 2, y1 + 2); // concrete on spores: they die
    }
  },

  carve(x, y, rb, round, even) { // even: round hole same size in any rock (tunnels)
    const g = this.grav(x, y), gl = Math.hypot(g.x, g.y);
    const flat = !round && gl > 1e-3;
    const ux = flat ? -g.x / gl : 0, uy = flat ? -g.y / gl : 0;
    const a = flat ? rb * CFG.craterWide : rb, b = a * CFG.craterFlat, cap = a * 0.9;
    const e = flat ? a + cap + 6 : rb + 6; // box half size
    const floor = t => { t = Math.abs(t); return t <= a ? -b * (1 - (t / a) * (t / a)) : t - a; };
    let breach = null; // magma hit -> {p,x,y} returned
    for (const p of this.planets) {
      const cx = x - p.ox, cy = y - p.oy;
      if (cx < -e || cy < -e || cx > p.n + e || cy > p.n + e) continue;
      const x0 = Math.max(0, Math.floor(cx - e)), x1 = Math.min(p.n, Math.ceil(cx + e));
      const y0 = Math.max(0, Math.floor(cy - e)), y1 = Math.min(p.n, Math.ceil(cy + e));
      let mc = 0, mx = 0, my = 0; // magma cells blown away
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const k = j * p.n + i, v = p.m[k];
        if (!v) continue;
        const h = v / HU, dx = (i + 0.5 - cx) * h, dy = (j + 0.5 - cy) * h;
        let gone, scorch;
        if (!flat) { const d = even ? Math.hypot(i + 0.5 - cx, j + 0.5 - cy) : Math.hypot(dx, dy); gone = d < rb; scorch = d < rb + 4; }
        else {
          const t = dx * uy - dy * ux, u = dx * ux + dy * uy; // along ground, up
          const f = floor(t);
          gone = u > f && u < cap;
          scorch = u > f - 4 && u < cap;
        }
        if (gone) { if (p.g[k] === 4) { mc++; mx += i; my += j; } p.m[k] = 0; p.g[k] = 0; }
        else if (scorch && p.g[k] !== 4 && p.g[k] !== 5) p.g[k] = 2; // magma, concrete stay
      }
      this.paint(p, x0 - 8, y0 - 8, x1 + 8, y1 + 8); // 8: magma reveal reach
      if (p.spN) Spore.fix(p, x0 - 2, y0 - 2, x1 + 2, y1 + 2); // spores: gone ones out, edge ones grow on new ground
      if (Net.role !== 'client') this.loose(p, x0, y0, x1, y1);
      if (mc >= CFG.breachCells) breach = { p, x: p.ox + mx / mc + 0.5, y: p.oy + my / mc + 0.5 };
    }
    return breach;
  },

  // after carve: rock cut off from the rest falls. Look in box round the hole (+120 cells):
  // piece touching box edge or planet middle, or very big = held. Rest loose. Host only (detach = event).
  loose(p, x0, y0, x1, y1) {
    const n = p.n, m = p.m, mid = n >> 1, M = 120;
    x0 = Math.max(0, x0 - M); y0 = Math.max(0, y0 - M); x1 = Math.min(n, x1 + M); y1 = Math.min(n, y1 + M);
    const w = x1 - x0, h = y1 - y0, lab = new Uint8Array(w * h), st = new Int32Array(w * h);
    let top = 0;
    const go = (q, k) => { if (!lab[q] && m[k]) { lab[q] = 1; st[top++] = q; } };
    for (let s = 0; s < w * h; s++) {
      if (lab[s] || !m[(y0 + (s / w | 0)) * n + x0 + s % w]) continue;
      lab[s] = 1; st[top++] = s;
      const cells = []; let held = false;
      while (top) {
        const q = st[--top], qi = q % w, qj = q / w | 0, k = (y0 + qj) * n + x0 + qi;
        cells.push(k);
        if (qi === 0 || qj === 0 || qi === w - 1 || qj === h - 1) { held = true; continue; }
        if (Math.abs(x0 + qi - mid) < 3 && Math.abs(y0 + qj - mid) < 3) held = true;
        go(q - 1, k - 1); go(q + 1, k + 1); go(q - w, k - n); go(q + w, k + n);
      }
      if (!held && cells.length < 20000) this.detach(this.planets.indexOf(p), cells);
    }
  },

  // cut cells out of planet pi. Few cells = just gone (dust), else a falling piece in Ents.falls
  detach(pi, cells) {
    const p = this.planets[pi], n = p.n, m = p.m, d = p.img.data;
    let x0 = n, y0 = n, x1 = 0, y1 = 0;
    for (const k of cells) { const i = k % n, j = k / n | 0; x0 = Math.min(x0, i); y0 = Math.min(y0, j); x1 = Math.max(x1, i + 1); y1 = Math.max(y1, j + 1); }
    const w = x1 - x0, h = y1 - y0;
    let f = null, img = null;
    if (cells.length >= 6) {
      f = { x: p.ox + x0, y: p.oy + y0, vx: 0, vy: 0, w, h, v: new Uint8Array(w * h), g: new Uint8Array(w * h), edge: [], cv: document.createElement('canvas') };
      f.cv.width = w; f.cv.height = h; img = f.cv.getContext('2d').createImageData(w, h);
    }
    for (const k of cells) {
      if (f) {
        const q = ((k / n | 0) - y0) * w + k % n - x0;
        f.v[q] = m[k]; f.g[q] = p.g[k] === 6 ? 2 : p.g[k]; // falling rock: spores die
        for (let b = 0; b < 4; b++) img.data[q * 4 + b] = d[k * 4 + b];
      }
      m[k] = 0; p.g[k] = 0;
    }
    if (f) {
      f.cv.getContext('2d').putImageData(img, 0, 0);
      for (let q = 0; q < w * h; q++) { // edge cells: air on some side = what can bump into things
        if (!f.v[q]) continue;
        const i = q % w, j = q / w | 0;
        if (!i || !j || i === w - 1 || j === h - 1 || !f.v[q - 1] || !f.v[q + 1] || !f.v[q - w] || !f.v[q + w]) f.edge.push(i, j);
      }
      Ents.falls.push(f);
    }
    this.paint(p, x0 - 3, y0 - 3, x1 + 3, y1 + 3);
    if (p.spN) Spore.fix(p, x0 - 2, y0 - 2, x1 + 2, y1 + 2); // loose rock: its spores gone
  },

  // falling piece i lands at X,Y (whole u): back into whatever planet is there. X null = gone. avoid like fill
  settle(i, X, Y, avoid) {
    const f = Ents.falls[i];
    if (!f) return;
    Ents.falls.splice(i, 1);
    if (X === null) return;
    const dirty = new Set();
    for (let q = 0; q < f.w * f.h; q++) {
      if (!f.v[q]) continue;
      const wx = X + q % f.w + 0.5, wy = Y + (q / f.w | 0) + 0.5;
      if (avoid.some(a => Math.hypot(a[0] - wx, a[1] - wy) < a[2])) continue;
      const p = nearestPlanet(wx, wy), i2 = Math.floor(wx - p.ox), j2 = Math.floor(wy - p.oy);
      if (i2 < 0 || j2 < 0 || i2 >= p.n || j2 >= p.n) continue;
      const k = j2 * p.n + i2;
      if (!p.m[k]) { p.m[k] = f.v[q]; p.g[k] = f.g[q]; dirty.add(p); }
    }
    for (const p of dirty) { this.paint(p, X - p.ox - 3, Y - p.oy - 3, X - p.ox + f.w + 3, Y - p.oy + f.h + 3); if (p.spN) Spore.fix(p, X - p.ox - 2, Y - p.oy - 2, X - p.ox + f.w + 2, Y - p.oy + f.h + 2); } // landed rock on spores: they die
  },
};
