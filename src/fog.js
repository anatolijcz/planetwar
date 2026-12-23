// Fog of war (menu fog = on, one person per PC: LAN, or 1 person vs bots).
// Each side sees only round its eyes: cars (higher in air = further), satellites, own shots in flight, beacons, star shells.
// Planets block the view (gas giants: thick clouds). Car under rock (cave) seen only close.
// Planets: hidden till near, then remembered: grey copy as last seen. Low-res tile map per planet: seen tiles show live rock,
// soft blend (mask scaled up smooth) over the memory. Rock only a thin band (deep u) under seen surface is live, deeper = memory,
// except near an eye (near u): own tunnel always seen. Memory takes seen tiles whole (hard edges, under the soft live layer).
// Enemy out of sight: ghost at last seen spot. Shooting gives you away a moment. Big booms seen anywhere as a flash ring.
// me = side drawn with fog on this PC (-1 = none: off, spectator, game over). Bots (host) use their side's view too.
const Fog = {
  live: false, me: -1, S: {}, t: 0, unk: new Set(), mem: [], lv: [], T: 40, // T = tile u

  // game start, all PCs: who has fog, what is known at once
  init() {
    this.S = {}; this.mem = []; this.lv = []; this.unk = new Set(); this.t = 0; this.grid = null;
    const people = G.bots ? G.bots.filter(b => !b).length : CFG.teams.length;
    this.live = G.opt.fog === 'on' && !G.solo && (Net.role !== 'off' || (!!G.bots && people === 1));
    this.me = -1;
    if (!this.live) return;
    const t = Net.role === 'off' ? G.bots.findIndex(b => !b) : CFG.teams.findIndex((tm, i) => G.owners && G.owners[i] === Net.id);
    this.me = t >= 0 ? G.side[t] : -1;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; // sight grid box: planets + margin
    for (const p of World.planets) { const R = p.r * Math.max(1, p.air) + 2500; x0 = Math.min(x0, p.x - R); y0 = Math.min(y0, p.y - R); x1 = Math.max(x1, p.x + R); y1 = Math.max(y1, p.y + R); }
    const C = CFG.fog.cell; this.gb = { x0, y0, w: Math.ceil((x1 - x0) / C), h: Math.ceil((y1 - y0) / C) };
    this.t = -1e9; this.step(true);
  },
  on() { return this.me >= 0 && G.state !== 'over' && G.state !== 'menu'; }, // draw with fog now
  my() { return this.S[this.me]; },

  // ~8x per s (frame + update call it). sides: mine (draw) + bot sides (host)
  step(force) {
    if (!this.live || G.state === 'menu') return;
    const now = performance.now(); if (!force && now - this.t < 125) return; this.t = now;
    if (Net.role !== 'client') Ents.lights = Ents.lights.filter(l => G.gt - l.b < l.life);
    const sides = new Set();
    if (this.me >= 0) sides.add(this.me);
    if (Net.role !== 'client' && G.bots) G.bots.forEach((b, i) => { if (b) sides.add(G.side[i]); });
    for (const s of sides) this.look(s);
    this.unk = new Set(this.on() ? World.planets.filter((p, i) => !this.my().known[i]) : []);
  },

  // eyes of side s: { x, y, R }
  eyes(s) {
    const F = CFG.fog, E = [], storm = World.flares && World.flares.length > 0;
    for (const c of Ents.cars) {
      if (c.dead || G.side[c.team] !== s || c.emp > 0) continue; // jammed = blind
      const p = nearestPlanet(c.x, c.y), alt = c.ground ? 0 : Math.max(0, Math.hypot(c.x - p.x, c.y - p.y) - World.surf(p, Math.atan2(c.y - p.y, c.x - p.x)));
      E.push({ x: c.x + c.ux * 8, y: c.y + c.uy * 8, R: F.car * (1 + Math.min(F.altMax, alt / F.alt)) }); // climb to look further
    }
    for (const o of Ents.shots) if (CFG.teams[o.team] && G.side[o.team] === s) { if (o.w.sat) { if (!storm) E.push({ x: o.x, y: o.y, R: F.sat }); } else E.push({ x: o.x, y: o.y, R: F.shot }); }
    for (const b of Ents.beacons) if (G.side[b.team] === s) E.push({ x: b.x, y: b.y, R: F.beacon });
    for (const l of Ents.lights) if (!l.radar && l.side === s) E.push({ x: l.x, y: l.y, R: l.r });
    return E;
  },
  // straight view a -> b not through rock (planet core circle; gas giant: clouds). Eye or target inside the circle (tunnel): that planet skipped
  // k = block circle scale (radar < 1: peeks a bit over the horizon)
  clear(ax, ay, bx, by, P, k = 1) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    for (const p of P || World.planets) {
      const rr = (p.gas ? p.r * 1.25 : p.r * 0.9) * k, rr2 = rr * rr;
      const ex = ax - p.x, ey = ay - p.y, fx = bx - p.x, fy = by - p.y;
      if (ex * ex + ey * ey < rr2 || fx * fx + fy * fy < rr2) continue;
      const t = Math.max(0, Math.min(1, -(ex * dx + ey * dy) / L2)), qx = ex + dx * t, qy = ey + dy * t;
      if (qx * qx + qy * qy < rr2) return false;
    }
    return true;
  },
  sees(E, x, y, near) { for (const e of E) { const R = near ? Math.min(e.R, CFG.fog.cave) : e.R; if (Math.hypot(e.x - x, e.y - y) < R && this.clear(e.x, e.y, x, y)) return true; } return false; },
  cave(c) { const z = CK(c).size; return World.solid(c.x + c.ux * 26 * z, c.y + c.uy * 26 * z); }, // rock over the car

  look(s) {
    const F = CFG.fog, np = World.planets.length;
    const st = this.S[s] || (this.S[s] = { known: new Uint8Array(np), ghosts: new Map(), vis: new Set(), rev: {}, seen: new Set(), ore: new Set() });
    const E = this.eyes(s);
    World.planets.forEach((p, i) => { // near = known (place + shape), no view needed
      if (st.known[i]) return;
      if (i === G.king || E.some(e => Math.hypot(e.x - p.x, e.y - p.y) - p.r < F.discover)) { st.known[i] = 1; if (s === this.me) this.remember(i, true); }
    });
    const RE = Ents.lights.filter(l => l.radar && l.side === s); // radar: far, cars only, line of sight from where it was used (a bit over the horizon)
    const radar = c => RE.some(l => Math.hypot(l.x - c.x, l.y - c.y) < F.radarR && this.clear(l.x, l.y, c.x, c.y, null, F.radarK));
    for (const a of G.acts) { // enemy fired just now: shooter seen a moment
      if (!a.cur || G.side[a.team] === s) continue;
      if (Ents.shots.some(o => o.team === a.team && o.age < 0.3 && !o.w.sat)) st.rev[a.cur.id] = G.gt + F.reveal;
    }
    const was = new Set(st.vis); st.vis.clear();
    for (const c of Ents.cars) {
      if (c.dead) continue;
      if (G.side[c.team] === s || st.rev[c.id] > G.gt || this.sees(E, c.x + c.ux * 8, c.y + c.uy * 8, this.cave(c)) || radar(c)) {
        st.vis.add(c.id);
        if (G.side[c.team] !== s) { // enemy seen (eyes, radar, shot): its planet is found too, no ghost in empty space
          const p = nearestPlanet(c.x, c.y), i = World.planets.indexOf(p);
          if (!st.known[i] && Math.hypot(c.x - p.x, c.y - p.y) < p.r * Math.max(1, p.air || 1) + 300) { st.known[i] = 1; if (s === this.me) this.remember(i, true); }
        }
        if (G.side[c.team] !== s) st.ghosts.set(c.id, { id: c.id, team: c.team, cls: c.cls, x: c.x, y: c.y, ux: c.ux, uy: c.uy, rot: c.rot, aim: c.aim, hp: c.hp, t: G.gt, ground: true });
      }
    }
    // ghost gone: too old, we look at its spot and nothing is there (moved or died), or it died while we watched
    for (const [id, g] of st.ghosts) {
      if (st.vis.has(id)) continue;
      const c = Ents.cars.find(q => q.id === id);
      if (G.gt - g.t > F.ghost || (c && c.dead && was.has(id)) || this.sees(E, g.x + g.ux * 8, g.y + g.uy * 8, this.cave(g))) st.ghosts.delete(id);
    }
    this.findOre(st, E); // every side: bots fetch only ore found
    if (s === this.me) this.view(st, E);
  },

  // my side: sight grid (for drawing shots, fire, lava...), live planet slices, terrain memory, mines + beacons once seen
  view(st, E) {
    const C = CFG.fog.cell, gb = this.gb, g = this.grid && this.grid.length === gb.w * gb.h ? this.grid.fill(0) : (this.grid = new Uint8Array(gb.w * gb.h));
    for (const e of E) {
      const P = World.planets.filter(p => Math.hypot(p.x - e.x, p.y - e.y) < e.R + p.r * 1.3); // only planets that can be in the way
      const i0 = Math.max(0, Math.floor((e.x - e.R - gb.x0) / C)), i1 = Math.min(gb.w - 1, Math.floor((e.x + e.R - gb.x0) / C));
      const j0 = Math.max(0, Math.floor((e.y - e.R - gb.y0) / C)), j1 = Math.min(gb.h - 1, Math.floor((e.y + e.R - gb.y0) / C));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * gb.w + i; if (g[k]) continue;
        const x = gb.x0 + (i + 0.5) * C, y = gb.y0 + (j + 0.5) * C;
        if (Math.hypot(x - e.x, y - e.y) < e.R && this.clear(e.x, e.y, x, y, P)) g[k] = 1;
      }
    }
    World.planets.forEach((p, i) => { if (st.known[i]) this.tiles(i, E); });
    for (const m of Ents.mines) if (this.seeAt(m.x, m.y)) st.seen.add('m' + Math.round(m.x) + ',' + Math.round(m.y));
    for (const b of Ents.beacons) if (this.seeAt(b.x, b.y)) st.seen.add('b' + Math.round(b.x) + ',' + Math.round(b.y));
  },
  seeAt(x, y) {
    const gb = this.gb, C = CFG.fog.cell, i = Math.floor((x - gb.x0) / C), j = Math.floor((y - gb.y0) / C);
    return i >= 0 && j >= 0 && i < gb.w && j < gb.h && !!this.grid[j * gb.w + i];
  },
  // draw this world point on my PC (no fog: all)
  see(x, y) { return !this.on() || !this.grid || this.seeAt(x, y); },
  carSeen(c) { return !this.on() || G.side[c.team] === this.me || this.my().vis.has(c.id); },
  mineSeen(m) { return !this.on() || G.side[m.team] === this.me || this.my().seen.has('m' + Math.round(m.x) + ',' + Math.round(m.y)) || this.seeAt(m.x, m.y); },
  // ore: found once = shown from then on, live (no ghost). Found = planet known first, then an eye within half its range (ore is small) with a clear view
  oreSeen(o) { return !this.on() || this.my().ore.has(o.id); },
  findOre(st, E) {
    for (const o of Ents.ore) {
      if (st.ore.has(o.id) || !st.known[World.planets.indexOf(planetOf(o.x, o.y))]) continue;
      for (const e of E) { const R = e.R * CFG.fog.ore; if (Math.abs(e.x - o.x) < R && Math.abs(e.y - o.y) < R && Math.hypot(e.x - o.x, e.y - o.y) < R && this.clear(e.x, e.y, o.x, o.y)) { st.ore.add(o.id); break; } }
    }
  },
  beaconSeen(b) { return !this.on() || G.side[b.team] === this.me || this.my().seen.has('b' + Math.round(b.x) + ',' + Math.round(b.y)); },
  known(p) { return !this.on() || !!this.my().known[World.planets.indexOf(p)]; },

  // planet i tiles seen now -> mask (1 px per tile), live copy = rock through the mask scaled up smooth (soft edge), memory takes it in
  tiles(i, E) {
    const p = World.planets[i], T = this.T, m = Math.ceil(p.n / T), R0 = p.r * 0.95;
    let L = this.lv[i];
    if (!L) {
      const mk = document.createElement('canvas'), sm = document.createElement('canvas'); mk.width = mk.height = sm.width = sm.height = m;
      const cv = document.createElement('canvas'); cv.width = cv.height = p.n;
      L = this.lv[i] = { mk, mx: mk.getContext('2d'), sm, sx: sm.getContext('2d'), img: new ImageData(m, m), cv, cx: cv.getContext('2d'), any: false, a: new Float32Array(m * m), seen: new Uint8Array(m * m), t: performance.now() };
      L.sx.filter = 'blur(0.8px)'; // soft mask, no stairs (mask grown first, so seen rock stays fully opaque)
    }
    const d = L.img.data, Rmax = p.r + p.hill + T, now = performance.now(), fade = Math.min(1, (now - L.t) / 1000 / CFG.fog.fade); L.t = now; // crossfade in time too
    const P = World.planets.filter(q => E.some(e => Math.hypot(q.x - e.x, q.y - e.y) < e.R + q.r * 1.3));
    let any = false;
    for (let j = 0; j < m; j++) for (let k = 0; k < m; k++) {
      let x = p.ox + (k + 0.5) * T - p.x, y = p.oy + (j + 0.5) * T - p.y; const r = Math.hypot(x, y), o = (j * m + k) * 4;
      let v = 0;
      const wx = p.ox + (k + 0.5) * T, wy = p.oy + (j + 0.5) * T;
      if (E.some(e => Math.hypot(e.x - wx, e.y - wy) < CFG.fog.near)) v = 255; // right by an eye: seen, any depth (tunnels)
      else if (r < Rmax && r > R0 - CFG.fog.deep) { // deeper rock: not live (no pie slices to the core)
        if (r < R0) { const f = R0 / (r || 1); x *= f; y *= f; } // just under the surface: as the surface above it
        for (const e of E) if (Math.hypot(e.x - p.x - x, e.y - p.y - y) < e.R && this.clear(e.x, e.y, p.x + x, p.y + y, P)) { v = 255; break; }
      }
      const q = j * m + k, a = L.a[q] += Math.max(-fade, Math.min(fade, v / 255 - L.a[q])); L.seen[q] = v ? 1 : 0;
      any = any || a > 0.01;
    }
    // grow by 2 tiles (max of 5x5): blur fades outside the seen part, never into it (else memory hatch shows through seen rock)
    for (let j = 0; j < m; j++) for (let k = 0; k < m; k++) {
      let a = 0;
      for (let y = Math.max(0, j - 2); y <= Math.min(m - 1, j + 2); y++) for (let x = Math.max(0, k - 2); x <= Math.min(m - 1, k + 2); x++) a = Math.max(a, L.a[y * m + x]);
      const o = (j * m + k) * 4; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = a * 255;
    }
    L.any = any;
    if (!any) return;
    L.mx.putImageData(L.img, 0, 0); L.sx.clearRect(0, 0, m, m); L.sx.drawImage(L.mk, 0, 0);
    const c = L.cx; c.globalCompositeOperation = 'copy'; c.drawImage(p.cv, 0, 0);
    c.globalCompositeOperation = 'destination-in'; c.imageSmoothingEnabled = true; c.drawImage(L.sm, 0, 0, p.n, p.n);
    c.globalCompositeOperation = 'source-over';
    this.remember(i, false);
  },
  // memory look: original colours under diagonal dark hatch, lines 60 % / rock 40 %, so old terrain never passes for live
  hatch(x, h) {
    if (!this.hp) { // 10 px tile, pixel exact: (x+y)%10 < 6 = dark line
      const c = document.createElement('canvas'); c.width = c.height = 10; const g = c.getContext("2d"), im = g.createImageData(10, 10);
      for (let y = 0; y < 10; y++) for (let k = 0; k < 10; k++) if ((k + y) % 10 < 6) { const o = (y * 10 + k) * 4; im.data[o] = 14; im.data[o + 1] = 16; im.data[o + 2] = 24; im.data[o + 3] = 230; }
      g.putImageData(im, 0, 0); this.hp = c;
    }
    x.save(); x.filter = 'none'; x.globalCompositeOperation = 'source-atop';
    x.fillStyle = x.createPattern(this.hp, 'repeat'); x.fillRect(0, 0, h, h);
    x.restore();
  },
  // grey half-size copy of planet i: all of it (just found), else blend in what is seen now
  remember(i, all) {
    const p = World.planets[i], h = Math.ceil(p.n / 2);
    let m = this.mem[i];
    if (!m) { const cv = document.createElement('canvas'); cv.width = cv.height = h; m = this.mem[i] = { cv, cx: cv.getContext('2d') }; }
    if (all) { m.cx.clearRect(0, 0, h, h); m.cx.drawImage(p.cv, 0, 0, h, h); this.hatch(m.cx, h); return; }
    const L = this.lv[i], n = L.mk.width, s = this.T / 2, x = m.cx; // seen tiles: replaced whole (craters too), no alpha mixing
    x.save(); x.beginPath();
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) if (L.seen[j * n + k]) x.rect(k * s, j * s, s, s);
    x.clip(); x.clearRect(0, 0, h, h); x.drawImage(p.cv, 0, 0, h, h); this.hatch(x, h); x.restore();
  },

  // planet as I know it: grey memory under, live tiles over (soft edges). false = not known (draw nothing)
  drawPlanet(c, p) {
    const i = World.planets.indexOf(p);
    if (!this.my().known[i]) return false;
    const m = this.mem[i], L = this.lv[i];
    if (m) c.drawImage(m.cv, p.ox, p.oy, p.n, p.n);
    if (L && L.any) c.drawImage(L.cv, p.ox, p.oy);
    return true;
  },

  // enemy team HP as I know it: seen cars now, ghosts, else full. '?' when not all seen
  teamHp(i) {
    const st = this.my(); let hp = 0, all = true;
    for (const c of Ents.cars) {
      if (c.team !== i || c.dead) continue;
      if (st.vis.has(c.id)) hp += Math.max(0, c.hp);
      else { all = false; const g = st.ghosts.get(c.id); hp += g ? Math.max(0, g.hp) : CK(c).hp; }
    }
    return { hp, all };
  },

  // cars a bot of this team knows: own side, enemies seen now, ghosts (last seen spot, fake car) of the rest
  carsFor(team) {
    if (!this.live) return Ents.cars;
    const s = G.side[team], st = this.S[s];
    if (!st) return Ents.cars.filter(c => !c.dead && G.side[c.team] === s);
    const L = Ents.cars.filter(c => !c.dead && (G.side[c.team] === s || st.vis.has(c.id))), alive = new Set(Ents.cars.filter(c => !c.dead).map(c => c.id));
    for (const g of st.ghosts.values()) if (!st.vis.has(g.id) && alive.has(g.id) && G.gt - g.t < CFG.fog.ghostBot) L.push({ ...g, dead: false, ghost: true, emp: 0 });
    return L;
  },
};

// sat orbit / shot path lines: undiscovered planets do not pull (the line can lie)
function knownPull(x, y) { return World.grav(x, y, Fog.unk.size ? p => Fog.unk.has(p) : null); }
function knownSolid(x, y) {
  for (const p of World.planets) {
    if (Fog.unk.has(p)) continue;
    const i = Math.floor(x - p.ox), j = Math.floor(y - p.oy);
    if (i >= 0 && j >= 0 && i < p.n && j < p.n && p.m[j * p.n + i]) return true;
  }
  return false;
}
