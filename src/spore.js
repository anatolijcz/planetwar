// Spores: green skin on rock surface (g = 6 in p.g). Grows from its edge (front), hurts cars, dies to fire, lava, blasts.
// Host / offline runs growth + kills; clients get changed cells (Spore.pack / unpack, net.js) and draw them.
// Per planet: p.sp = Set of spore cells, p.fr = front cells (may still spread), p.spN = count, p.surfN = surface cells (once).
const rndI = r => r[0] + Math.floor(Math.random() * (r[1] - r[0] + 1)); // int in [a, b]
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const Spore = {
  diff: [], acc: 0, at: Infinity, weak: false, until: Infinity, found: {}, dt: 0,

  reset() {
    for (const p of World.planets) { p.sp = new Set(); p.fr = []; p.wake = []; p.yf = []; p.yacc = 0; p.spN = 0; p.sacc = 0; p.surfN = 0; }
    Ents.mothers = []; this.diff = []; this.acc = 0; this.dt = 0; this.at = Infinity; this.weak = false; this.until = Infinity; this.found = {}; this.syncT = 0; this.mT = 0; this.kT = 0; this.msgT = 0;
  },

  // cell k can hold spores: rock, plain / grass / scorched, air next to it
  ok(p, k) {
    const g = p.g[k];
    if (!p.m[k] || g > 2) return false;
    return this.air(p, k);
  },
  air(p, k) {
    const n = p.n, i = k % n, j = k / n | 0;
    for (const [a, b] of N8) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= n || y >= n || !p.m[y * n + x]) return true; }
    return false;
  },

  // on = spore here, off = scorched. rec: host remembers change for clients
  set(p, k, on, rec = true) {
    if (!p.sp) { p.sp = new Set(); p.fr = []; p.wake = []; p.yf = []; p.yacc = 0; p.spN = 0; p.sacc = 0; }
    const was = p.g[k] === 6;
    if (on === was) return;
    p.spV = (p.spV || 0) + 1; // fluff layer redraw (render.js)
    if (on) { p.g[k] = 6; p.sp.add(k); if (Net.role !== 'client') p.fr.push(k); p.spN++; }
    else { // dead: scorched. Live spores next to it wake up (front) and grow back into the gap
      p.g[k] = 2; p.sp.delete(k); p.spN--;
      if (Net.role !== 'client') { const n = p.n, i = k % n, j = k / n | 0;
        for (const [dx, dy] of N8) { const a = i + dx, b = j + dy; if (a >= 0 && b >= 0 && a < n && b < n && p.g[b * n + a] === 6) p.wake.push(b * n + a, G.gt + CFG.spore.regrow); } } // wait a bit, then grow back
    }
    if (rec && Net.role === 'host') this.diff.push(World.planets.indexOf(p), on ? k : -k - 1);
    World.paint(p, k % p.n, k / p.n | 0, k % p.n + 1, (k / p.n | 0) + 1);
  },

  // after any terrain change in a box: gone cells leave the list; host: buried spores die, the rest may spread again
  fix(p, x0, y0, x1, y1) {
    if (!p.spN) return;
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); x1 = Math.min(p.n, Math.ceil(x1)); y1 = Math.min(p.n, Math.ceil(y1));
    const host = Net.role !== 'client', grow = !(this.weak && G.gt > this.until);
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const k = j * p.n + i;
      if (p.sp.has(k) && (p.g[k] !== 6 || !p.m[k])) { p.sp.delete(k); p.spN--; if (p.g[k] === 6) p.g[k] = 0; }
      else if (p.g[k] === 6 && host) { if (!this.air(p, k)) this.set(p, k, false); else if (grow) p.wake.push(k, G.gt + CFG.spore.regrow); } // new ground next to it: grow there after the pause
    }
  },

  planetAt(x, y) { return World.planets.find(p => !p.gas && Math.hypot(p.x - x, p.y - y) < p.r + p.hill + 40); },

  // seed at world point: nearest surface cell (8 u), then grow 'spread' cells out at once. returns cells set
  seed(x, y, spread, young) { // young = landed spore: patch grows slow for a while (young front)
    const p = this.planetAt(x, y);
    if (!p) return 0;
    if (!p.sp) this.set(p, 0, false); // lazy init (corner cell, never spore)
    const L = p.fr.length;
    const ci = Math.floor(x - p.ox), cj = Math.floor(y - p.oy);
    let best = -1, bd = 1e9;
    for (let j = cj - 8; j <= cj + 8; j++) for (let i = ci - 8; i <= ci + 8; i++) {
      if (i < 0 || j < 0 || i >= p.n || j >= p.n) continue;
      const k = j * p.n + i, d = (i - ci) ** 2 + (j - cj) ** 2;
      if (d < bd && this.ok(p, k)) { bd = d; best = k; }
    }
    if (best < 0) return 0;
    this.set(p, best, true);
    let q = [best], n = 1;
    for (let s = 0; s < spread && q.length; s++) { const nq = []; for (const k of q) for (const c of this.free(p, k)) { this.set(p, c, true); nq.push(c); n++; } q = nq; }
    if (young && Net.role !== 'client') for (const c of p.fr.splice(L)) p.yf.push(c, G.gt); // move new cells to slow front
    return n;
  },

  // free surface cells next to k
  free(p, k) {
    const n = p.n, i = k % n, j = k / n | 0, out = [];
    for (const [a, b] of N8) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= n || y >= n) continue; const c = y * n + x; if (this.ok(p, c)) out.push(c); }
    return out;
  },

  // spore cells within r of a point: call f(p, k) each. box scan, small r only
  each(x, y, r, f) {
    for (const p of World.planets) {
      if (!p.spN) continue;
      const cx = x - p.ox, cy = y - p.oy;
      if (cx < -r || cy < -r || cx > p.n + r || cy > p.n + r) continue;
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(p.n, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(p.n, Math.ceil(cy + r));
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = j * p.n + i; if (p.g[k] === 6 && Math.hypot(i + 0.5 - cx, j + 0.5 - cy) < r) f(p, k); }
    }
  },
  kill(x, y, r) { let n = 0; const ks = []; this.each(x, y, r, (p, k) => ks.push([p, k])); for (const [p, k] of ks) { this.set(p, k, false); n++; } return n; },
  near(x, y, r) { let n = 0; this.each(x, y, r, () => n++); return n; },

  // blast (before its crater): spores near die, some fly off the rim and seed where they land
  blast(x, y, r) {
    if (Net.role === 'client' || !this.count()) return;
    const S = CFG.spore, hit = this.near(x, y, r + S.kill + 10);
    if (!hit) return;
    const killed = this.kill(x, y, r + S.kill);
    if (!killed || r < S.throwMin || Math.random() > S.throwP) return; // small blasts (pellets) and half of the rest: nothing flies
    const g = World.grav(x, y), up = Math.atan2(-g.y, -g.x), n = Math.min(rndI(S.throwN), Math.ceil(killed / 10)); // few killed = few thrown
    for (let i = 0; i < n; i++) {
      const a = up + (Math.random() - 0.5) * 2.4, v = rnd(S.throwV), d = r + S.kill + 2;
      Ents.shots.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, w: S.bit, dead: false, tn: -1 });
    }
  },

  // cars on spores lose hp; fire + lava burn spores (every 0.25 s)
  hurt(dt) {
    const S = CFG.spore;
    for (const c of Ents.cars) if (!c.dead && this.near(c.x, c.y, S.carR)) c.hp -= S.carDps * dt;
    if ((this.kT += dt) < 0.25) return;
    this.kT = 0;
    for (const f of Ents.fires) this.kill(f.x, f.y, S.fireR);
    for (const l of Ents.lava) this.kill(l.x, l.y, S.lavaR);
  },

  // mother spores: grow in the middle of wide patches (span), gap apart, cap in all; mature = spit pods every few s
  mothers(dt) {
    const M = CFG.spore.mother;
    for (const m of Ents.mothers) {
      for (const f of Ents.fires) if (Math.hypot(f.x - m.x, f.y - m.y) < CFG.spore.fireR) m.hp -= CFG.fireDps * dt;
      if (m.hp <= 0 || !this.near(m.x, m.y, 5)) { m.dead = true; continue; } // shot, burned, or its spores gone
      if (G.gt - m.b < M.mature) continue;
      if (!m.t || G.gt - m.t >= M.every) { m.t = G.gt; this.volley(m); }
    }
    Ents.mothers = Ents.mothers.filter(m => !m.dead);
    if (this.weak || (this.mT += dt) < 3) return;
    this.mT = 0;
    for (const p of World.planets) {
      if (!p.spN || p.spN < M.span || Ents.mothers.length >= M.cap) continue;
      const cells = [...p.sp];
      for (let s = 0; s < 8 && Ents.mothers.length < M.cap; s++) {
        const k = cells[Math.random() * cells.length | 0], x = p.ox + k % p.n + 0.5, y = p.oy + (k / p.n | 0) + 0.5;
        if (Ents.mothers.some(m => Math.hypot(m.x - x, m.y - y) < M.gap)) continue;
        if (this.wide(p, x, y)) Ents.mothers.push({ id: (this.mid = (this.mid || 0) + 1), x, y, pi: World.planets.indexOf(p), b: G.gt, hp: M.hp, t: 0 });
      }
    }
  },
  // patch around (x, y) covers span along the surface (samples every 4 u, 80 % must have spores)
  wide(p, x, y) {
    const M = CFG.spore.mother, rr = Math.hypot(x - p.x, y - p.y), a0 = Math.atan2(y - p.y, x - p.x);
    let n = 0, hit = 0;
    for (let s = -M.span / 2; s <= M.span / 2; s += 4) {
      const a = a0 + s / rr; n++;
      if (this.near(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 7)) hit++;
    }
    return hit >= n * 0.8;
  },
  // pods out, away from the planet (+-80 deg)
  volley(m) {
    const M = CFG.spore.mother, p = World.planets[m.pi], up = Math.atan2(m.y - p.y, m.x - p.x), n = rndI(M.pods);
    for (let i = 0; i < n; i++) {
      const a = up + (Math.random() - 0.5) * 2.8, v = rnd(M.podV);
      Ents.shots.push({ x: m.x + Math.cos(up) * 8, y: m.y + Math.sin(up) * 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, w: CFG.spore.pod, dead: false, tn: -1 });
    }
    Snd.pop(m.x, m.y);
  },

  // host -> clients: changed cells per planet, sorted, as deltas: [[pi, [on...], [off...]], ...]. null = nothing new
  pack() {
    if (!this.diff.length) return null;
    const by = new Map(), D = this.diff;
    const last = new Map(); // cell -> final state (on, then off in the same half second = off)
    for (let i = 0; i < D.length; i += 2) { const v = D[i + 1], k = v >= 0 ? v : -v - 1, p = World.planets[D[i]]; last.set(D[i] + ':' + k, [D[i], k, p.g[k] === 6 && !!p.m[k]]); } // state now, not when logged (crater may have taken it)
    for (const [pi, k, on] of last.values()) { if (!by.has(pi)) by.set(pi, [[], []]); by.get(pi)[on ? 0 : 1].push(k); }
    this.diff = [];
    const dl = a => { a.sort((x, y) => x - y); return a.map((v, i) => i ? v - a[i - 1] : v); };
    return { t: 'spore', d: [...by].map(([pi, [on, off]]) => [pi, dl(on), dl(off)]) };
  },
  unpack(m) {
    const un = a => { let s = 0; return a.map(v => (s += v)); };
    for (const [pi, on, off] of m.d) { const p = World.planets[pi]; if (!p) continue; for (const k of un(off)) this.set(p, k, false, false); for (const k of un(on)) if (p.m[k]) this.set(p, k, true, false); }
  },
  // whole map, for a PC joining mid-game (same shape as pack, nothing off)
  full() { return World.planets.map((p, pi) => [pi, p.sp ? [...p.sp].filter(k => p.g[k] === 6 && p.m[k]).sort((x, y) => x - y).map((v, i, a) => i ? v - a[i - 1] : v) : [], []]).filter(e => e[1].length); },

  // spore mode start: 1-3 seeds on random big rocky planets
  start() {
    const P = World.planets.filter(p => !p.gas && !p.micro), S = CFG.spore;
    for (let n = rndI(S.seeds); n > 0; n--) {
      const p = P[Math.random() * P.length | 0], a = Math.random() * 6.283;
      for (let r = p.r + p.hill + 20; r > p.r * 0.5; r -= 2) { const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r; if (World.solid(x, y)) { this.seed(x, y, S.seedSpread); break; } }
    }
  },
  // spore mode: won (nothing left, nothing flying) or lost (cover). true = game over
  end() {
    const fly = Ents.shots.some(s => s.w.spore && !s.dead), n = this.count(), lose = this.coverage() >= CFG.spore.lose;
    if (!lose && (n || Ents.mothers.length || fly)) return false;
    G.acts = []; G.ai = -1; G.cur = null; G.team = -1; G.state = 'over';
    G.msg = lose ? 'The spores took over!' : 'Planets cleaned!';
    return true;
  },

  // hazard (other modes): roll at start; arrives silently at 'at' s, weak = no mothers, stops growing 'grow' s later
  roll() { const H = CFG.spore.hazard; this.at = Math.random() < H.chance ? rnd(H.at) : Infinity; },
  arrive() {
    const H = CFG.spore.hazard; this.at = Infinity; this.weak = true; this.until = G.gt + H.grow;
    const P = World.planets.filter(p => !p.gas);
    for (let n = rndI(H.seeds); n > 0; n--) {
      const p = P[Math.random() * P.length | 0], a = Math.random() * 6.283;
      for (let r = p.r + p.hill + 20; r > p.r * 0.5; r -= 2) { const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r; if (World.solid(x, y)) { this.seed(x, y, CFG.spore.seedSpread); break; } }
    }
  },
  // every PC: first time a car of a side played here sees a spore (car view distance, fog on or off) -> local banner
  detect(dt) {
    if ((this.dt += dt) < 0.5) return;
    this.dt = 0;
    if (G.state === 'menu' || G.state === 'over' || !this.count() || sporeMode()) return;
    const sides = new Set(); G.side.forEach((s, t) => { if (!this.found[s] && Net.mine(t)) sides.add(s); });
    for (const s of sides) {
      const E = Fog.eyes(s); if (!E.length) continue;
      if (World.planets.some(p => p.spN && this.seen(p, E))) { this.found[s] = true; this.msg = 'Spores detected!'; this.msgT = performance.now() + 3000; }
    }
  },
  seen(p, E) { // ~40 sample cells of the patch in view of any eye
    if (!E.some(e => Math.hypot(e.x - p.x, e.y - p.y) < e.R + p.r + p.hill)) return false;
    const st = Math.max(1, p.spN / 40 | 0); let i = 0;
    for (const k of p.sp) if (i++ % st === 0 && Fog.sees(E, p.ox + k % p.n + 0.5, p.oy + (k / p.n | 0) - 1)) return true;
    return false;
  },

  count() { let s = 0; for (const p of World.planets) s += p.spN || 0; return s; },
  // spore cells / surface cells of rocky planets (surface counted once per planet, first time asked)
  coverage() {
    let s = 0, t = 0;
    for (const p of World.planets) {
      if (p.gas) continue;
      if (!p.surfN) { let c = 0; const n = p.n; for (let k = 0; k < n * n; k++) if (p.m[k] && this.air(p, k)) c++; p.surfN = c || 1; }
      s += p.spN || 0; t += p.surfN;
    }
    return t ? s / t : 0;
  },

  // young front: landed patch spreads at rate*k, after t s its cells join the normal front
  young(p, dt) {
    const Y = CFG.spore.young;
    p.yacc += this.rate(p) * Y.k * dt;
    for (; p.yacc >= 1; p.yacc--) {
      const yf = p.yf; p.yf = [];
      for (let q = 0; q < yf.length; q += 2) {
        const k = yf[q], t0 = yf[q + 1];
        if (p.g[k] !== 6) continue;
        if (G.gt > t0 + Y.t) { p.fr.push(k); continue; } // grown up
        if (!this.air(p, k)) { this.set(p, k, false); continue; } // buried: dies
        const L = p.fr.length;
        for (const c of this.free(p, k)) this.set(p, c, true);
        for (const c of p.fr.splice(L)) p.yf.push(c, t0);
      }
      if (!p.yf.length) break;
    }
  },
  rate(p) { const R = CFG.spore.rate; return p.gas ? 0 : p.micro ? R.micro : R[p.kind] || 0; },

  // host: front moves one cell per growth step; steps per s by planet kind
  step(dt) {
    if (Net.role === 'client' || !this.count()) return;
    this.hurt(dt); this.mothers(dt);
    const grow = !(this.weak && G.gt > this.until);
    for (const p of World.planets) {
      if (!grow) { p.fr = []; p.wake = []; p.yf = []; }
      if (p.wake.length && p.wake[1] <= G.gt) { let q = 0; for (; q < p.wake.length && p.wake[q + 1] <= G.gt; q += 2) if (p.g[p.wake[q]] === 6) p.fr.push(p.wake[q]); p.wake.splice(0, q); } // gap edges: regrow time over
      if (!p.spN || !grow) continue;
      if (p.yf.length) this.young(p, dt);
      if (!p.fr.length) continue;
      p.sacc += this.rate(p) * dt;
      for (; p.sacc >= 1; p.sacc--) {
        const fr = p.fr; p.fr = []; // set() fills the new front
        for (const k of fr) {
          if (p.g[k] !== 6) continue;
          if (!this.air(p, k)) { this.set(p, k, false); continue; } // buried: dies
          for (const c of this.free(p, k)) this.set(p, c, true);
        }
        if (!p.fr.length) break;
      }
    }
  },
};
