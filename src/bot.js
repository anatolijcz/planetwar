// Computer players. A bot team plays with virtual keys (Bot.keys), same rules as people: turns the barrel, holds Space.
// Turn start: think = try many shots in a copy of the game physics (few ms per frame), pick the best, add aim error by level.
// Weapons: ballistic ones (+ Bouncer, Napalm, EMP, Mine), Homing, Laser (clear line), Shotgun (close). No tools, Guided, satellites.
// Nothing in reach: target far / other planet = fly there on the lift engine (once per turn), else drive toward the nearest foe 3 s.
// Also flies off danger (lava, fire, geyser, mine) at turn start, and to ore / treasury out of driving reach (ore rush).
// Flight = steering controller (jetCtl), same one run in a physics copy first (jetSim) to see if the fuel gets it there.
const Bot = {
  keys: {}, plans: {}, mem: {}, // keys[team][key], plans[team] = this turn's plan, mem[team] = last target (aim gets better on it)
  LEVELS: ['easy', 'medium', 'hard'],
  ERR: { easy: [6, 0.07], medium: [1.2, 0.012], hard: [0.4, 0.004] }, // aim error: deg, power share (1 sigma)
  SLIP: { easy: [0.3, 3.5], medium: [0.05, 2.5], hard: [0, 1] }, // bad turn: chance, error x this (easy often way off)
  ZERO: { easy: [0.85, 0.55], medium: [0.6, 0.13], hard: [0.6, 0.13] }, // same target again: error x per turn, down to floor
  LZ: { off: [2, 7], react: [0.12, 0.3], ok: 0.8, short: [1.5, 3.5] }, // easy laser: start off target edge by deg, sweep on after react s; ok = ends on target, else stops short of edge
  lz: {}, // easy laser memory per team: car, foe, their spots, good aim
  BALL: ['Shell', 'Heavy', 'Rocket', 'Chute', 'Penetrator', 'Cluster', 'Homing', 'Cargo', 'Bouncer', 'Napalm', 'EMP', 'Mine'], // flight we can simulate (no taps)

  key(team, k) { return !!(this.keys[team] && this.keys[team][k]); },

  // each frame, for the loaded actor if it is a bot: set its keys
  step() {
    const team = G.team, K = this.keys[team] = {};
    this.K = Fog.carsFor(team); // cars this side knows (fog: seen now + ghosts at last seen spot), else all
    let P = this.plans[team];
    if (G.state === 'laser' && P && P.phase === 'beam') return this.beam(P, K);
    if (G.state !== 'aim' || !G.cur) return;
    if (!P || P.tn !== G.tn) {
      P = this.plans[team] = { tn: G.tn, gen: this.think(team), t0: performance.now(), phase: 'think' };
      const e = this.errand(team); // ore rush: fetch / bring home first, shoot after
      if (e && e.fly) { if (e.car !== G.cur) doCar(e.car); P.gen = this.route(team, { x: e.x, y: e.y }); P.phase = 'plan'; }
      else if (e) { if (e.car !== G.cur) doCar(e.car); P.err = e; P.phase = 'errand'; P.until = G.t - 8; }
      else if (this.danger(G.cur.x, G.cur.y)) { P.gen = this.route(team, 'safe'); P.phase = 'plan'; } // standing in lava / fire / geyser / by a mine: hop off first
    }
    if (P.phase === 'plan') { // flight route search, same time budget as think
      const end = Math.min(performance.now() + CFG.botMs, this.until || Infinity);
      let r;
      while (performance.now() < end && !(r = P.gen.next()).done);
      if (!r || !r.done) return;
      P.flown = true;
      if (r.value) { P.fl = r.value; P.phase = 'jet'; G.wsel[team] = CFG.weapons.findIndex(w => w.lift); }
      else { P.gen = this.think(team); P.phase = 'think'; }
    }
    if (P.phase === 'jet') {
      const c = G.cur, fl = P.fl;
      if (c.dead || (fl.air && c.ground) || G.t < 4) { if (!c.ground && !c.dead) return; P.gen = this.think(team); P.phase = 'think'; P.t0 = performance.now(); return; } // landed (or out of time: coast down, then shoot)
      if (c.ground) { K[' '] = true; return; } // take off
      fl.air = true;
      if (G.t < fl.tEnd) fl.land = true; // taking too long: set down
      const u = this.jetCtl(c, fl, CK(c));
      if (u.thrust) K[' '] = true;
      if (u.turn) K[u.turn > 0 ? 'ArrowRight' : 'ArrowLeft'] = true;
      return;
    }
    if (P.phase === 'errand') {
      const c = G.cur, e = P.err, d = Math.hypot(e.x - c.x, e.y - c.y);
      if (c.dead || G.t <= P.until || (e.o ? e.o.dead || (c.ore || 0) >= (CK(c).carry || 0) : !c.ore) || d < 4) { P.gen = this.think(team); P.phase = 'think'; P.t0 = performance.now(); return; }
      K[(-c.uy * (e.x - c.x) + c.ux * (e.y - c.y)) > 0 ? 'ArrowRight' : 'ArrowLeft'] = true;
      return;
    }
    if (P.phase === 'think') {
      const end = Math.min(performance.now() + CFG.botMs, this.until || Infinity); // shared ms per frame: game keeps running smooth
      let r;
      while (performance.now() < end && !(r = P.gen.next()).done);
      if (!r || !r.done) return;
      P.best = r.value;
      if (P.best.score <= 0 && !P.flown && G.t > 15 && Fog.live && !this.K.some(c => G.side[c.team] !== G.side[team])) { // fog, no enemy known: go look (unknown planet)
        if (P.best.car !== G.cur) doCar(P.best.car);
        P.gen = this.route(team, 'look'); P.phase = 'plan'; return;
      }
      if (P.best.score <= 0 && !P.flown && G.t > 15 && this.farFoes(P.best.car || G.cur)) { // nothing to hit, foes out of driving reach: fly
        if (P.best.car !== G.cur) doCar(P.best.car);
        P.gen = this.route(team, 'foe'); P.phase = 'plan'; return;
      }
      if (P.best.score <= 0 && (P.drives || 0) < 2 && G.t > 12) { // nothing to hit from here: move (doCar: only before moving)
        if (P.best.car !== G.cur) doCar(P.best.car);
        P.drives = (P.drives || 0) + 1; P.until = G.t - 3; P.phase = 'drive';
      } else if (!this.fast && performance.now() - P.t0 < 700) { P.phase = 'wait'; return; } // look like thinking (fast = tests)
      else this.ready(P);
    }
    if (P.phase === 'drive') {
      const c = G.cur, foes = this.K.filter(f => !f.dead && G.side[f.team] !== G.side[team]);
      const f = foes.reduce((a, o) => Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? o : a, foes[0]);
      if (!f || G.t <= P.until) { P.gen = this.think(team); P.phase = 'think'; return; } // look again from here
      K[(-c.uy * (f.x - c.x) + c.ux * (f.y - c.y)) > 0 ? 'ArrowRight' : 'ArrowLeft'] = true; // Right = along -uy, ux
      return;
    }
    if (P.phase === 'wait') { if (performance.now() - P.t0 >= 700) this.ready(P); else return; }
    const b = P.best, cur = G.cur;
    if (P.phase === 'aim') {
      let d = ((b.aim - cur.aim) % 360 + 540) % 360 - 180;
      if (Math.abs(d) <= CFG.aimSpeed / 120 + 0.01) { cur.aim = b.aim; P.phase = 'fire'; } // last bit exact
      else { K[d > 0 ? 'ArrowUp' : 'ArrowDown'] = true; return; }
    }
    if (P.phase === 'fire') {
      const w = weapon();
      if (w.pellets || w.laser || w.endTurn) { K[' '] = true; P.phase = b.fix != null ? 'beam' : 'done'; return; } // one press (easy laser: then sweep on)
      if (G.power < b.power - 1e-9) K[' '] = true; // hold, let go = shoot (main actStep)
    }
  },

  // easy laser beam on: wait react, sweep aim to fix; remember good aim
  beam(P, K) {
    const b = P.best, cur = G.cur, w = weapon();
    if (w.time - G.lt < b.react) return;
    const d = ((b.fix - cur.aim) % 360 + 540) % 360 - 180;
    if (Math.abs(d) <= CFG.aimSpeed / 120 + 0.01) cur.aim = b.fix; else K[d > 0 ? 'ArrowUp' : 'ArrowDown'] = true;
    if (b.good && !P.saved) { P.saved = true; const f = b.near; this.lz[G.team] = { car: cur, f, cx: cur.x, cy: cur.y, fx: f.x, fy: f.y, aim: b.fix }; }
  },

  // plan ready: take its car + weapon, then aim
  ready(P) {
    const b = P.best;
    if (b.car !== G.cur) doCar(b.car);
    G.wsel[G.team] = b.wi;
    if (b.tgt) G.tgt[G.team] = b.tgt; // homing target
    if (b.wi < 0 || CFG.weapons[b.wi].endTurn) { G.wsel[G.team] = CFG.weapons.findIndex(w => w.endTurn); b.aim = G.cur.aim; }
    P.phase = 'aim';
  },

  // ore rush: car to drive this turn on its own planet: carrier -> own treasury, else free car -> nearest lying ore
  errand(team) {
    if (!Ents.vaults.length) return null;
    const v = Ents.vaults.find(v => v.side === G.side[team]), mine = Ents.cars.filter(c => c.team === team && !c.dead && !(c.emp > 0) && c.ground && (G.opt.swap !== 'off' || c === G.cur));
    const arc = (c, x, y) => { // way along the surface, same planet only
      const p = planetOf(c.x, c.y); if (planetOf(x, y) !== p) return 1e9;
      const a = Math.atan2(c.y - p.y, c.x - p.x) - Math.atan2(y - p.y, x - p.x);
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * Math.hypot(c.x - p.x, c.y - p.y);
    };
    if (v && !v.down) for (const c of mine) if (c.ore && arc(c, v.x, v.y) < 1e8) return { car: c, x: v.x, y: v.y }; // any way round, takes some turns
    if (v && !v.down) { const c = mine.find(c => c.ore); if (c) return { car: c, x: v.x, y: v.y, fly: true }; } // treasury on another planet: fly
    let best = null, far = null;
    for (const c of mine) {
      if ((c.ore || 0) >= (CK(c).carry || 0)) continue;
      for (const o of Ents.ore) if (!o.b && o.g) {
        const d = arc(c, o.x, o.y); if (d < 450 && (!best || d < best.d)) best = { car: c, o, x: o.x, y: o.y, d };
        const dd = Math.hypot(o.x - c.x, o.y - c.y); if (d >= 450 && (!far || dd < far.d)) far = { car: c, x: o.x, y: o.y, d: dd, fly: true };
      }
    }
    return best || far; // far: fly to it
  },

  // ---- lift engine flights ----
  // foes all on other planets or far round this one (driving won't do)
  farFoes(c) {
    const p = planetOf(c.x, c.y);
    return this.K.filter(f => !f.dead && G.side[f.team] !== G.side[c.team]).every(f => {
      if (planetOf(f.x, f.y) !== p) return true;
      const a = Math.atan2(c.y - p.y, c.x - p.x) - Math.atan2(f.y - p.y, f.x - p.x);
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * p.r > 700;
    });
  },
  // bad place to stand: lava, flames, geyser vent, armed mine near
  danger(x, y) {
    return Ents.lava.some(l => Math.hypot(l.x - x, l.y - y) < CFG.lavaR + 6) || Ents.fires.some(f => Math.hypot(f.x - x, f.y - y) < CFG.fireR + 6)
      || (World.geys || []).some(v => { const r = World.surf(v.p, v.a); return Math.hypot(v.p.x + Math.cos(v.a) * r - x, v.p.y + Math.sin(v.a) * r - y) < CFG.geyser.w * 1.3; })
      || Ents.mines.some(m => m.stuck && Math.hypot(m.x - x, m.y - y) < m.w.trig + 12);
  },
  // steering: wanted speed (to a point clear above target, then straight down onto it) -> thrust dir; tilt to it, burn when lined up
  // s = {x,y,vx,vy,rot,fuel}, fl = {T, up (at T), land}, k = car class. returns { thrust, turn }
  jetCtl(s, fl, k) {
    const J = CFG.botJet, g = World.grav(s.x, s.y), p = nearestPlanet(s.x, s.y), pd = Math.hypot(s.x - p.x, s.y - p.y) || 1, ux = (s.x - p.x) / pd, uy = (s.y - p.y) / pd;
    if (!fl.land && s.fuel < J.reserve) { const r = World.surf(p, Math.atan2(uy, ux)); fl.T = { x: p.x + ux * r, y: p.y + uy * r }; fl.up = { x: ux, y: uy }; fl.land = true; } // fuel low: down here
    const dx = fl.T.x - s.x, dy = fl.T.y - s.y, dist = Math.hypot(dx, dy), dw = Math.hypot(dx + fl.up.x * J.clear, dy + fl.up.y * J.clear);
    let vx, vy;
    if (fl.land || dist < 30 || dw < 25) { // over the target: go down // straight down on target, small side fix
      fl.land = true;
      const tx = -fl.up.y, ty = fl.up.x, lat = Math.max(-50, Math.min(50, (dx * tx + dy * ty) * 1.5));
      vx = -fl.up.x * J.landV + tx * lat; vy = -fl.up.y * J.landV + ty * lat;
    } else {
      const wx = fl.T.x + fl.up.x * J.clear - s.x, wy = fl.T.y + fl.up.y * J.clear - s.y, L = Math.hypot(wx, wy) || 1, sp = Math.min(J.vmax, Math.sqrt(2 * J.brake * L));
      vx = wx / L * sp; vy = wy / L * sp;
      if (pd < p.r + 200 && L > 80) { const h = pd - World.surf(p, Math.atan2(uy, ux)); if (h < 45) { vx += ux * (45 - h) * 4; vy += uy * (45 - h) * 4; } } // keep off the ground on the way
      for (const t of [0.3, 0.6, 1]) if (World.solid(s.x + s.vx * t, s.y + s.vy * t)) { vx += ux * 180; vy += uy * 180; break; } // rock ahead: up
    }
    const ax = (vx - s.vx) * J.k - g.x, ay = (vy - s.vy) * J.k - g.y, want = Math.atan2(ay, ax), err = Math.atan2(Math.sin(want - s.rot), Math.cos(want - s.rot));
    let thrust = false; // engine is on / off only: pulse it, share of frames = wanted push / engine push
    if (Math.abs(err) < 0.7 && s.fuel > 0) { fl.pw = Math.min(1.5, (fl.pw || 0) + Math.min(1, Math.hypot(ax, ay) * Math.cos(err) / k.lift)); if (fl.pw >= 1) { fl.pw -= 1; thrust = true; } }
    return { thrust, turn: err > 0.08 ? 1 : err < -0.08 ? -1 : 0 };
  },
  // jetCtl flight in a copy of carStep flight physics. { ok, x, y, sp, fuel, t } or null (lost / too long)
  jetSim(c, T, up) {
    const J = CFG.botJet, k = CK(c), dt = 1 / 60, fl = { T, up, land: false };
    const s = { x: c.x + c.ux * 2, y: c.y + c.uy * 2, vx: 0, vy: 0, rot: Math.atan2(c.uy, c.ux), fuel: c.fuel };
    for (let t = 0; t < J.maxT; t += dt) {
      const u = this.jetCtl(s, fl, k), g = World.grav(s.x, s.y), gu = Math.atan2(g.y, g.x) + Math.PI;
      const lift = u.thrust && s.fuel > 0;
      if (u.turn) s.rot += u.turn * CFG.liftTurn * Math.PI / 180 * dt;
      else if (!lift) { const da = Math.atan2(Math.sin(gu - s.rot), Math.cos(gu - s.rot)); s.rot += Math.max(-1.5 * dt, Math.min(1.5 * dt, da)); }
      if (lift) {
        s.fuel -= dt; const s0 = Math.hypot(s.vx, s.vy);
        s.vx += Math.cos(s.rot) * k.lift * dt; s.vy += Math.sin(s.rot) * k.lift * dt;
        const s1 = Math.hypot(s.vx, s.vy), mx = Math.max(k.liftMax, s0); if (s1 > mx) { s.vx *= mx / s1; s.vy *= mx / s1; }
      }
      s.vx += g.x * dt; s.vy += g.y * dt;
      const air = World.air(s.x, s.y); if (air) { const f = Math.max(0, 1 - CFG.drag / Math.sqrt(k.mass) * air * dt); s.vx *= f; s.vy *= f; }
      const sp = Math.hypot(s.vx, s.vy), n = Math.max(1, Math.ceil(sp * dt));
      for (let i = 0; i < n; i++) {
        const nx = s.x + s.vx * dt / n, ny = s.y + s.vy * dt / n;
        if (World.solid(nx, ny)) return { ok: Math.hypot(s.x - T.x, s.y - T.y) < 40, x: s.x, y: s.y, sp, fuel: s.fuel, t };
        s.x = nx; s.y = ny;
      }
      if (World.far(s.x, s.y) || World.zap(s.x, s.y)) return null;
    }
    return null;
  },
  // generator: pick a landing spot and check it can be reached. goal = 'foe' | 'safe' | {x, y}. returns flight plan or null
  *route(team, goal) {
    const c = G.cur, lvl = G.bots[team] || 'medium', cand = [];
    const add = (p, a) => { if (p.gas) return; const r = World.surf(p, a); if (r < 3) return; cand.push({ p, a, T: { x: p.x + Math.cos(a) * (r + 3), y: p.y + Math.sin(a) * (r + 3) }, up: { x: Math.cos(a), y: Math.sin(a) } }); };
    const cp = planetOf(c.x, c.y), ca = Math.atan2(c.y - cp.y, c.x - cp.x);
    const foes = this.K.filter(f => !f.dead && G.side[f.team] !== G.side[team]).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
    if (goal === 'safe') for (const d of [80, -80, 120, -120, 170, -170]) add(cp, ca + d / cp.r);
    else if (goal === 'look') { // fog: nearest planets not found yet (all found: other planets), side facing me
      const st = Fog.S[G.side[team]], ps = World.planets.filter((p, i) => p !== cp && !p.gas && (!st || !st.known[i])), L = (ps.length ? ps : World.planets.filter(p => p !== cp && !p.gas)).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
      for (const p of L.slice(0, 2)) { const a = Math.atan2(c.y - p.y, c.x - p.x); for (const d of [0, 0.4, -0.4]) add(p, a + d); }
    }
    else if (goal === 'foe') for (const f of foes.slice(0, 3)) { const p = planetOf(f.x, f.y), fa = Math.atan2(f.y - p.y, f.x - p.x); for (const d of [170, -170, 280, -280]) add(p, fa + d / p.r); }
    else { const p = planetOf(goal.x, goal.y), a = Math.atan2(goal.y - p.y, goal.x - p.x); for (const d of [0, 12, -12]) add(p, a + d / p.r); }
    if (lvl === 'easy') for (const o of cand) { const a = o.a + (Math.random() - 0.5) * 80 / o.p.r, r = World.surf(o.p, a); o.T = { x: o.p.x + Math.cos(a) * (r + 3), y: o.p.y + Math.sin(a) * (r + 3) }; o.up = { x: Math.cos(a), y: Math.sin(a) }; } // easy: sloppy spot
    let best = null;
    for (const o of cand) {
      yield;
      if (this.danger(o.T.x, o.T.y)) continue;
      const r = this.jetSim(c, o.T, o.up);
      if (!r || !r.ok || r.fuel < 0.3) continue;
      const nf = foes.length ? Math.min(...foes.map(f => Math.hypot(f.x - o.T.x, f.y - o.T.y))) : 0;
      const sc = -r.t - (goal === 'foe' ? Math.abs(nf - 220) / 60 : 0) - Math.max(0, r.sp - CFG.fallSafe) / 20; // quick, right distance from foe, soft landing
      if (!best || sc > best.sc) best = { sc, T: o.T, up: o.up, t: r.t };
    }
    return best && { T: best.T, up: best.up, land: false, air: false, tEnd: G.t - best.t - 8 };
  },

  // generator: yields often, returns { car, wi, aim, power, score }
  *think(team) {
    const lvl = G.bots[team] || 'medium', foes = this.K.filter(c => !c.dead && G.side[c.team] !== G.side[team]);
    const mine = Ents.cars.filter(c => c.team === team && !c.dead && !(c.emp > 0));
    const end = { car: G.cur, wi: CFG.weapons.findIndex(w => w.endTurn), aim: G.cur.aim, power: 0, score: 0 };
    if (!foes.length || !mine.length) return end;
    const near = c => Math.min(...foes.map(f => Math.hypot(f.x - c.x, f.y - c.y)));
    const cars = G.moved || G.opt.swap === 'off' ? [G.cur] : [...new Set([G.cur, ...mine.sort((a, b) => near(a) - near(b)).slice(0, lvl === 'easy' ? 1 : 3)])];
    this.grid(); // cars by area, for fast hit tests
    let best = null, n = 0;
    const take = c => { if (c && (!best || c.score > best.score)) best = c; };
    const Q = p => Math.max(1, Math.round(p * 180)) / 180; // power the charge can really reach (1/180 steps)
    const cand = [];
    for (const car of cars) {
      for (let wi = 0; wi < CFG.weapons.length; wi++) {
        const w = CFG.weapons[wi];
        if (car.ammo[wi] === 0 || (w.ore && !car.ore) || w.light || w.radar) continue; // fog tools: not used by bots
        const extra = car.ammo[wi] > 0 ? 0.85 : 1; // keep scarce ammo for good chances
        if (w.laser) { for (const f of foes) take(this.laser(car, wi, f, team, extra)); continue; }
        if (w.pellets) {
          for (let a = 2; a <= 178; a += 2) { const r = this.sim(car, a, 1, w, null); take(r && this.pellets(r, w, car, wi, a, team, extra)); if (++n % 4 === 0) yield; }
          continue;
        }
        if (!this.BALL.includes(w.name) || (w.home && lvl === 'easy')) continue;
        const tgt = w.home ? (() => { const f = foes.sort((a, b) => Math.hypot(a.x - car.x, a.y - car.y) - Math.hypot(b.x - car.x, b.y - car.y))[0]; return { x: f.x + f.ux * 8, y: f.y + f.uy * 8 }; })() : null;
        for (let a = 5; a <= 175; a += 5) for (let p = 0.2; p <= 1.001; p += 0.08) {
          const pw = Q(p), r = this.sim(car, a, pw, w, tgt);
          const s = { car, wi, aim: a, power: pw, tgt, score: this.score(r, w, team) * extra };
          cand.push(s);
          if (++n % 4 === 0) yield;
        }
      }
    }
    // refine: around the best few, 1 deg / 0.02 power
    cand.sort((a, b) => b.score - a.score);
    const ref = cand.slice(0, 8);
    for (const c of cand.slice(0, lvl === 'hard' ? 4 : 2)) {
      const w = CFG.weapons[c.wi], extra = c.car.ammo[c.wi] > 0 ? 0.85 : 1;
      for (let a = c.aim - 4; a <= c.aim + 4; a++) for (let p = c.power - 0.06; p <= c.power + 0.061; p += 0.02) {
        if (p < 0.05 || p > 1) continue;
        const pw = Q(p), r = this.sim(c.car, a, pw, w, c.tgt);
        ref.push({ car: c.car, wi: c.wi, aim: a, power: pw, tgt: c.tgt, score: this.score(r, w, team) * extra });
        if (++n % 4 === 0) yield;
      }
    }
    // forgiving shots: best few again with this level's aim error, average. Long arcs that only hit when exact lose
    const [ea, ep] = this.ERR[lvl];
    ref.sort((a, b) => b.score - a.score);
    for (const c of ref.slice(0, 8)) {
      const w = CFG.weapons[c.wi], extra = c.car.ammo[c.wi] > 0 ? 0.85 : 1;
      let sum = c.score;
      for (const [da, dp] of [[ea, 0], [-ea, 0], [0, ep], [0, -ep]]) {
        const pw = Q(Math.min(1, Math.max(0.05, c.power * (1 + dp))));
        sum += this.score(this.sim(c.car, c.aim + da, pw, w, c.tgt), w, team) * extra;
        if (++n % 4 === 0) yield;
      }
      take({ ...c, score: sum / 5 });
    }
    if (!best || best.score < -5) return end; // only hurts us: skip
    if (!best.near) { const r = this.sim(best.car, best.aim, best.power, CFG.weapons[best.wi], best.tgt); if (r) best.near = foes.reduce((a, f) => Math.hypot(f.x - r.x, f.y - r.y) < Math.hypot(a.x - r.x, a.y - r.y) ? f : a); }
    // aim error by level; less on a target shot at last turn too (zeroing in)
    const [zf, z0] = this.ZERO[lvl], [sc, sx] = this.SLIP[lvl];
    const m = this.mem[team] || {}, same = best.near && m.near === best.near, k = (same ? Math.max(z0, Math.pow(zf, (m.n || 0) + 1)) : 1) * (Math.random() < sc ? sx : 1);
    this.mem[team] = { near: best.near, n: same ? (m.n || 0) + 1 : 0 };
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2; // ~1 sigma
    if (CFG.weapons[best.wi].laser && lvl === 'easy') { // easy laser: off first, sweep on (or remembered: exact)
      const L = this.LZ, m = this.lz[team], f = best.near, c = best.car, r = (a) => a[0] + Math.random() * (a[1] - a[0]);
      const still = m && m.car === c && m.f === f && Math.hypot(c.x - m.cx, c.y - m.cy) < 2 && Math.hypot(f.x - m.fx, f.y - m.fy) < 2;
      if (!still) {
        const s = Math.random() < 0.5 ? 1 : -1, good = Math.random() < L.ok;
        const hs = Math.atan2(11 * CK(f).size, Math.hypot(f.x - c.x, f.y - c.y)) * 180 / Math.PI; // half target size, deg
        best.fix = good ? best.aim : (best.aim + s * (hs + r(L.short)) + 360) % 360; best.good = good;
        best.aim = best.aim + s * (hs + r(L.off)); best.react = r(L.react);
        if (m && m.car === c) delete this.lz[team]; // moved: old aim no good
      }
    }
    if (!CFG.weapons[best.wi].laser) {
      best.aim = best.aim + g() * ea * k;
      if (!CFG.weapons[best.wi].pellets) best.power = Q(Math.min(1, Math.max(0.05, best.power * (1 + g() * ep * k))));
    }
    best.aim = (best.aim % 360 + 360) % 360;
    return best;
  },

  // cars in 64 u cells (car body circles), built once per think
  grid() {
    const g = this.g = new Map();
    for (const c of this.K) {
      if (c.dead) continue;
      const z = CK(c).size, x = c.x + c.ux * 8 * z, y = c.y + c.uy * 8 * z, k = (Math.floor(x / 64) & 0xffff) * 65536 + (Math.floor(y / 64) & 0xffff);
      const o = { c, x, y, r2: 121 * z * z }; for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) { const kk = k + dx * 65536 + dy; (g.get(kk) || g.set(kk, []).get(kk)).push(o); }
    }
  },
  carAt(x, y) {
    const l = this.g.get((Math.floor(x / 64) & 0xffff) * 65536 + (Math.floor(y / 64) & 0xffff));
    if (l) for (const o of l) if ((o.x - x) ** 2 + (o.y - y) ** 2 < o.r2) return o.c;
    return null;
  },

  // shot flight as shotStep does it (gravity, air drag, engines, homing), no taps. end: { x, y, car, d } or null = lost
  sim(c, aim, power, w, tgt) {
    const a = aim * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), dx = -c.uy * ca + c.ux * sa, dy = c.ux * ca + c.uy * sa, z = CK(c).size;
    const sw = w.pellets ? w.sub : w, sp = w.pellets ? w.speed : power * CFG.maxShot * (w.speed || 1), dt = 1 / 120;
    let x = c.x + (c.ux * 10 + dx * 14) * z, y = c.y + (c.uy * 10 + dy * 14) * z, vx = dx * sp, vy = dy * sp, age = 0, dist = 0;
    for (let i = 0; i < 960; i++) {
      const g = World.grav(x, y); vx += g.x * dt; vy += g.y * dt;
      const air = World.air(x, y);
      if (air) { const f = Math.max(0, 1 - (CFG.drag + (sw.drag || 0)) * air * dt); vx *= f; vy *= f; }
      if (sw.life && age > sw.life) return null;
      if (sw.thrust && age < sw.burn) { const l = Math.hypot(vx, vy) || 1; vx += vx / l * sw.thrust * dt; vy += vy / l * sw.thrust * dt; }
      if (sw.home && tgt && age > sw.delay && age < sw.burn) {
        const cur = Math.atan2(vy, vx); let da = Math.atan2(tgt.y - y, tgt.x - x) - cur; da = Math.atan2(Math.sin(da), Math.cos(da));
        const mx = sw.turn * Math.PI / 180 * dt, r = Math.max(-mx, Math.min(mx, da)), cr = Math.cos(r), sr = Math.sin(r), ox = vx;
        vx = ox * cr - vy * sr; vy = ox * sr + vy * cr;
      }
      if (sw.maxSpd) { const l = Math.hypot(vx, vy); if (l > sw.maxSpd) { vx *= sw.maxSpd / l; vy *= sw.maxSpd / l; } }
      if (sw.fuse && !sw.mine && age > sw.fuse) return { x, y, d: dist }; // bouncer timer
      age += dt;
      const s = Math.hypot(vx, vy), n = Math.max(1, Math.ceil(s * dt / 2));
      for (let k = 0; k < n; k++) {
        x += vx * dt / n; y += vy * dt / n; dist += s * dt / n;
        const car = this.carAt(x, y);
        if (car) return { x, y, car, d: dist };
        if (World.solid(x, y)) {
          if (!sw.bounce) return { x, y, d: dist };
          x -= vx * dt / n; y -= vy * dt / n; // bouncer: as shotStep, mirror speed on ground normal
          let nx = 0, ny = 0;
          for (let b = 0; b < 6.28; b += 0.4) { const cx = Math.cos(b), cy = Math.sin(b); if (World.solid(x + cx * 4, y + cy * 4)) { nx -= cx; ny -= cy; } }
          const nl = Math.hypot(nx, ny);
          if (nl > 0) { nx /= nl; ny /= nl; const vn = vx * nx + vy * ny; if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; } } else { vx = -vx; vy = -vy; }
          vx *= sw.bounce; vy *= sw.bounce;
          break;
        }
      }
      if (World.far(x, y) || World.zap(x, y)) return null;
    }
    return null;
  },

  // value of a blast: damage to foes (+ kill bonus) minus 2x to own side. Miss = closer to a foe is a bit better
  score(r, w, team) {
    if (w.cargo) return this.cargo(r, team);
    if (!r) return -50;
    if (w.mine && !r.car && !this.K.some(c => !c.dead && Math.hypot(c.x + c.ux * 6 - r.x, c.y + c.uy * 6 - r.y) < w.trig + 4)) return this.area(r, team, 160, 10, -4); // mine waits: worth some near foes (they must drive by)
    const extra = w.emp ? this.area(r, team, w.emp, 40, 0, c => c.emp > 0) : w.split && w.sub.fire ? this.area(r, team, 70, 35, 0) : 0; // EMP: jammed car loses 2 turns, napalm: flames burn parked cars for long
    let s = 0, md = 1e9;
    const R = w.blast * 1.6;
    for (const c of this.K) {
      if (c.dead) continue;
      const foe = G.side[c.team] !== G.side[team], d = Math.hypot(c.x + c.ux * 8 - r.x, c.y + c.uy * 8 - r.y);
      if (foe) md = Math.min(md, d);
      if (d >= R) continue;
      const dmg = w.dmg * (1 - d / R), hp = Math.max(1, c.hp), got = Math.min(dmg, hp) + (dmg >= hp ? 40 : 0);
      s += foe ? got : -2 * got - (dmg >= hp ? 40 : 0);
    }
    for (const v of Ents.vaults) { // ore rush: treasury hit, worth more when full
      if (v.down) continue;
      const d = Math.hypot(v.x - r.x, v.y - r.y), dmg = d < R + 6 ? w.dmg * (1 - d / (R + 6)) : 0;
      if (dmg <= 0) continue;
      const val = Math.min(dmg, v.hp) * (0.3 + 0.2 * v.ore) + (dmg >= v.hp ? 10 * v.ore : 0);
      s += v.side !== G.side[team] ? val : -2 * val - dmg;
    }
    s += extra;
    return s > 0 ? s : s - Math.min(4, md / 1000); // miss: closer is a bit better, never below -4
  },
  // value per car in radius R: foe +v (falls off to edge), own -2x. skip(c) = car already done (EMP on jammed). none = miss value
  area(r, team, R, v, none, skip) {
    let s = 0;
    for (const c of this.K) {
      if (c.dead || (skip && skip(c))) continue;
      const d = Math.hypot(c.x - r.x, c.y - r.y);
      if (d < R) s += (G.side[c.team] !== G.side[team] ? 1 : -2) * v * (1 - 0.5 * d / R);
    }
    return s || none;
  },
  cargo(r, team) { // ore shell: into own treasury best, own planet ok (fetch later), elsewhere no
    const v = Ents.vaults.find(v => v.side === G.side[team]);
    if (!r || !v || v.down) return -50;
    const d = Math.hypot(v.x - r.x, v.y - r.y);
    return d < CFG.vaultReach ? 35 : planetOf(r.x, r.y) === planetOf(v.x, v.y) ? Math.max(2, 12 - d / 100) : -10; // -10: a plain miss shot beats it
  },
  pellets(r, w, car, wi, aim, team, extra) { // shotgun: direct hit on a foe, share of 30 pellets that also hit
    if (!r.car || G.side[r.car.team] === G.side[team]) return null;
    const share = Math.min(1, 22 / (r.d * w.spreadDeg * Math.PI / 180 + 1)), dmg = w.pellets * w.sub.hit * share * 0.8;
    return { car, wi, aim, power: 1, near: r.car, score: (Math.min(dmg, r.car.hp) + (dmg >= r.car.hp ? 40 : 0)) * extra };
  },
  laser(car, wi, f, team, extra) { // laser: aim straight at foe body, hit if beam reaches it first
    if (f.ghost) return null; // fog: only at cars seen now
    const w = CFG.weapons[wi], z = CK(car).size, ox = car.x + car.ux * 10 * z, oy = car.y + car.uy * 10 * z;
    const tx = f.x + f.ux * 8 * CK(f).size - ox, ty = f.y + f.uy * 8 * CK(f).size - oy;
    const aim = (Math.atan2(tx * car.ux + ty * car.uy, -tx * car.uy + ty * car.ux) * 180 / Math.PI + 360) % 360, old = car.aim;
    car.aim = aim; const ray = laserRay(car, w.range); car.aim = old;
    if (!ray.car || G.side[ray.car.team] === G.side[team]) return null;
    const dmg = w.dps * w.time;
    return { car, wi, aim, power: 0, near: ray.car, score: (Math.min(dmg, ray.car.hp) + (dmg >= ray.car.hp ? 40 : 0)) * extra };
  },
};
