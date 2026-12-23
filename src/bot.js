// Computer players. A bot team plays with virtual keys (Bot.keys), same rules as people: turns the barrel, holds Space.
// Turn start: think = try many shots in a copy of the game physics (few ms per frame), pick the best, add aim error by level.
// Weapons: ballistic ones (+ Bouncer, Napalm, EMP, Mine), Homing, Laser (clear line), Shotgun (close). Tools only for hard shelters (below). No Guided, satellites.
// Nothing in reach: target far / other planet = fly there on the lift engine (once per turn), else drive toward the nearest foe 3 s.
// Also flies off danger (lava, fire, geyser, mine) at turn start (switches to an own car standing in it), and to ore / treasury out of driving reach (ore rush).
// King: flies a car to the gold planet when not ahead there; cars on it stay.
// Beacons: plants its beacon (on ground, away from foes and own beacons), counts beacons it knows in blasts (foe +, own -).
// Ore rush (all levels): buried shallow ore near = drive over it, drill straight down, drop in. Easy: Homing target often off.
// Ore rush: carrier goes home before fighting (whole turn if it gets there, else keeps 10 s to shoot), picks close ore on the way, chains fetch -> home while time.
// Medium / hard: shot from the same spot again or by a treasury = worth less (STAY), and the car drives 45 u away first.
// Penetrator: each shot also tried with the booster (tapped when rock is 0.12 s ahead): bores ~80 u, blows underground = hits dug-in cars.
// Debug view: botdbg.js (Ctrl+Alt+Shift+Q).
// Hard tunnel: Drill 55 deg down away from foe before the shot, retreat time after the shot = drive in.
// Hard: before its shot, shelters once per spot: foxhole (Drill down, not in ore rush), wall (Builder toward foe), cover (Concrete lob), treasury cover (ore rush). Stuck when driving = hop out on the engine.
// Flight = steering controller (jetCtl), same one run in a physics copy first (jetSim) to see if the fuel gets it there.
const Bot = {
  keys: {}, plans: {}, mem: {}, // keys[team][key], plans[team] = this turn's plan, mem[team] = last target (aim gets better on it)
  LEVELS: ['easy', 'medium', 'hard'],
  ERR: { easy: [6, 0.07], medium: [1.2, 0.012], hard: [0.4, 0.004] }, // aim error: deg, power share (1 sigma)
  SLIP: { easy: [0.3, 3.5], medium: [0.3, 6], hard: [0.25, 15] }, // bad turn: chance, error x this (on top of zeroing: even a zeroed-in bot misses sometimes)
  ZERO: { easy: [0.85, 0.55], medium: [0.6, 0.13], hard: [0.6, 0.13] }, // same target again: error x per turn, down to floor
  LZ: { off: [2, 7], react: [0.12, 0.3], ok: 0.8, short: [1.5, 3.5] }, // easy laser: start off target edge by deg, sweep on after react s; ok = ends on target, else stops short of edge
  spots: {}, // medium / hard: where each car shot from, n turns in a row there (stay = easy target)
  STAY: { r: 25, k: 0.12, max: 0.36, vault: 80, vk: 0.15, go: 45 }, // same spot: shot worth k less per turn (max), by a treasury (vault u): vk less. go = u to drive away first
  lz: {}, // easy laser memory per team: car, foe, their spots, good aim
  BALL: ['Shell', 'Heavy', 'Rocket', 'Chute', 'Penetrator', 'Cluster', 'Homing', 'Cargo', 'Bouncer', 'Napalm', 'EMP', 'Mine', 'Beacon'], // flight we can simulate (no taps)

  key(team, k) { return !!(this.keys[team] && this.keys[team][k]); },

  // each frame, for the loaded actor if it is a bot: set its keys
  step() {
    const team = G.team, K = this.keys[team] = {};
    this.K = Fog.carsFor(team); // cars this side knows (fog: seen now + ghosts at last seen spot), else all
    let P = this.plans[team];
    if (G.state === 'laser' && P && P.phase === 'beam') return this.beam(P, K);
    if (P && P.tn === G.tn && P.tool) { // shelter tool running: hold Space (drill / builder), back in aim = think again
      if (G.state === 'fly') { if (!P.left) { P.left = true; P.h0 = G.t; } if (P.best.hold && P.h0 - G.t < P.best.hold) K[' '] = true; return; }
      if (G.state === 'aim' && P.left) { P.tool = false; P.gen = this.think(team); P.phase = 'think'; P.t0 = performance.now(); }
    }
    if (P && P.tn === G.tn && P.boost && !P.tapped && G.state === 'fly') { const s = myShots().find(s => s.w.thrust2 && !s.boosted); if (s && this.ahead(s.x, s.y, s.vx, s.vy)) { G.tap = true; P.tapped = true; } } // Penetrator: booster just before rock
    if (P && P.tn === G.tn && P.hide && G.rt > 0 && (G.state === 'fly' || G.state === 'wait') && G.cur === P.hide.car && !G.cur.dead && Math.hypot(G.cur.x - P.hide.x, G.cur.y - P.hide.y) < CFG.botTunnel + 20) { K[P.hide.key] = true; return; } // shot done, still by my tunnel: drive in
    if (G.state !== 'aim' || !G.cur) return;
    if (!P || P.tn !== G.tn) {
      P = this.plans[team] = { tn: G.tn, gen: this.think(team), t0: performance.now(), phase: 'think' };
      Dbg.begin(team);
      const e = this.errand(team); // ore rush: fetch / bring home first, shoot after
      if (e && Dbg.T) { Dbg.line('errand: ' + (G.king >= 0 ? 'fly to gold planet' : e.deep ? 'drill to buried ore ' + Math.round(e.deep) + ' u deep' : e.o ? 'fetch ore' : 'bring ore home') + (e.fly ? ' (fly)' : ' (drive ' + Math.round(e.d || 0) + ' u)'), '#6df'); Dbg.T.spot = { x0: e.car.x, y0: e.car.y, x: e.x, y: e.y }; Dbg.stop('errand chosen'); }
      if (e && e.fly) { if (e.car !== G.cur) doCar(e.car); P.gen = this.route(team, { x: e.x, y: e.y }); P.phase = 'plan'; }
      else if (e) { if (e.car !== G.cur) doCar(e.car); P.err = e; P.phase = 'errand'; P.until = e.until ?? G.t - 8; }
      else { // standing in lava / fire / geyser / by a mine: hop off first (my turn's car, else switch to the car in trouble)
        const dc = this.danger(G.cur.x, G.cur.y) ? G.cur : G.opt.swap !== 'off' && Ents.cars.find(c => c.team === team && !c.dead && c.ground && !(c.emp > 0) && this.danger(c.x, c.y));
        if (dc) { doCar(dc); P.gen = this.route(team, 'safe'); P.phase = 'plan'; Dbg.line('danger: car stands in lava / fire / geyser / by mine -> fly off', '#f88'); Dbg.stop('danger seen'); }
      }
    }
    if (P.phase === 'plan') { // flight route search, same time budget as think
      const end = Math.min(performance.now() + CFG.botMs, this.until || Infinity);
      let r;
      while (!Dbg.hold && performance.now() < end && !(r = P.gen.next()).done);
      if (!r || !r.done) return;
      P.flown = true;
      if (Dbg.T) { Dbg.line(r.value ? 'flight planned: ' + Math.round(-r.value.tEnd + G.t - 8) + ' s, target shown cyan' : 'no flight possible (fuel, danger): think from here', '#6df'); if (r.value) Dbg.T.spot = { x0: G.cur.x, y0: G.cur.y, x: r.value.T.x, y: r.value.T.y }; Dbg.stop('flight planned'); }
      if (r.value) {
        P.fl = r.value; P.phase = 'jet';
        P.fl.rough = G.bots[team] === 'easy' && Math.random() < CFG.botJet.rough; // easy: misjudged landing, comes down too fast
        G.wsel[team] = CFG.weapons.findIndex(w => w.lift); }
      else { P.gen = this.think(team); P.phase = 'think'; }
    }
    if (P.phase === 'jet') {
      const c = G.cur, fl = P.fl;
      if (fl.rough && fl.air && c.ground && !c.dead) { const R = CFG.botJet.roughDmg; c.hp -= R[0] + Math.random() * (R[1] - R[0]); fl.rough = false; if (c.hp <= 0) { c.dead = true; boom(c.x, c.y, CFG.carBoom); } } // hard touchdown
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
      if (e.deep && d < 8 && c.ground && !c.dead) { // over buried ore: drill straight down past it, car drops in and takes it
        const wi = CFG.weapons.findIndex(w => w.drill);
        P.best = { car: c, wi, aim: 270, power: 0, hold: (e.deep + 8) / CFG.weapons[wi].speed * 1.5 }; P.tool = true; this.ready(P); return;
      }
      if (!P.e0 || P.e0.c !== c) P.e0 = { c, x: c.x, y: c.y, t: G.t };
      if (P.e0.t - G.t > 3) { if (Math.hypot(c.x - P.e0.x, c.y - P.e0.y) < 10 && !P.flown && G.t > 10) { P.gen = this.route(team, 'safe'); P.phase = 'plan'; return; } P.e0 = { c, x: c.x, y: c.y, t: G.t }; } // stuck (pit): hop out
      const done = e.o ? e.o.dead || (c.ore || 0) >= (CK(c).carry || 0) : !c.ore;
      if (done && !c.dead && G.t > 12) { const e2 = this.errand(team); if (e2 && !e2.fly && !e2.deep && e2.car === c) { P.err = e2; P.until = e2.until ?? G.t - 8; P.e0 = null; Dbg.line('next errand: ' + (e2.o ? 'fetch ore' : 'bring ore home') + ' (drive ' + Math.round(e2.d || 0) + ' u)', '#6df'); return; } } // picked up / delivered: go on while time
      if (c.dead || G.t <= P.until || done || d < 4) { P.gen = this.think(team); P.phase = 'think'; P.t0 = performance.now(); return; }
      K[(-c.uy * (e.x - c.x) + c.ux * (e.y - c.y)) > 0 ? 'ArrowRight' : 'ArrowLeft'] = true;
      return;
    }
    if (P.phase === 'think') {
      const end = Math.min(performance.now() + CFG.botMs, this.until || Infinity); // shared ms per frame: game keeps running smooth
      let r;
      while (!Dbg.hold && performance.now() < end && !(r = P.gen.next()).done);
      if (!r || !r.done) return;
      P.best = r.value;
      const stay = G.king >= 0 && onKing(P.best.car || G.cur); // king: holder stays on the gold planet
      if (P.best.score <= 0 && !P.flown && !stay && G.t > 15 && Fog.live && !this.K.some(c => G.side[c.team] !== G.side[team])) { // fog, no enemy known: go look (unknown planet)
        if (P.best.car !== G.cur) doCar(P.best.car);
        Dbg.line('nothing to hit, no foe known: fly to look (fog)', '#6df'); P.gen = this.route(team, 'look'); P.phase = 'plan'; return;
      }
      if (P.best.score <= 0 && !P.flown && !stay && G.t > 15 && this.farFoes(P.best.car || G.cur)) { // nothing to hit, foes out of driving reach: fly
        if (P.best.car !== G.cur) doCar(P.best.car);
        Dbg.line('nothing to hit, foes out of driving reach: fly to them', '#6df'); P.gen = this.route(team, 'foe'); P.phase = 'plan'; return;
      }
      if (P.best.score <= 0 && (P.drives || 0) < 2 && G.t > 12) { // nothing to hit from here: move (doCar: only before moving)
        if (P.best.car !== G.cur) doCar(P.best.car);
        P.drives = (P.drives || 0) + 1; P.until = G.t - 3; P.phase = 'drive'; P.d0 = { x: G.cur.x, y: G.cur.y }; Dbg.line('nothing to hit: drive 3 s toward nearest foe, think again', '#6df'); Dbg.stop('drive');
      } else if (!P.shift && P.best.score > 0 && (P.shift = true) && (P.mv = this.shiftPlan(team, P.best.car || G.cur, stay))) { // medium / hard: don't sit where foes zero in, or by a treasury
        if (P.mv.car !== G.cur) doCar(P.mv.car);
        P.phase = 'shift'; P.until = G.t - 2.5; P.d0 = { x: G.cur.x, y: G.cur.y, t: G.t };
        Dbg.line('move first: ' + P.mv.why + ', drive ' + this.STAY.go + ' u ' + P.mv.to + ', think again', '#6df'); Dbg.stop('move');
      } else if (!P.shel && G.bots[team] === 'hard' && G.t > 12 && (P.shel = true) && (P.sh = this.shelter(team, P.best.car || G.cur))) { P.best = P.sh; P.tool = true; if (P.sh.hide) P.hide = P.sh.hide; Dbg.line('shelter first: ' + (P.sh.kind || 'cover') + ', then think again', '#6df'); Dbg.stop('shelter chosen'); this.ready(P); } // hard: dig in / cover first, shot after
      else if (!this.fast && performance.now() - P.t0 < 700) { P.phase = 'wait'; return; } // look like thinking (fast = tests)
      else this.ready(P);
    }
    if (P.phase === 'drive') {
      const c = G.cur, foes = this.K.filter(f => !f.dead && G.side[f.team] !== G.side[team]);
      const f = foes.reduce((a, o) => Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? o : a, foes[0]);
      if (G.t <= P.until && !P.flown && G.t > 10 && Math.hypot(c.x - P.d0.x, c.y - P.d0.y) < 15) { P.gen = this.route(team, 'safe'); P.phase = 'plan'; return; } // stuck (pit, foxhole): hop out on the engine
      if (!f || G.t <= P.until) { P.gen = this.think(team); P.phase = 'think'; return; } // look again from here
      K[(-c.uy * (f.x - c.x) + c.ux * (f.y - c.y)) > 0 ? 'ArrowRight' : 'ArrowLeft'] = true; // Right = along -uy, ux
      return;
    }
    if (P.phase === 'shift') {
      const c = G.cur, dir = P.mv.key === 'ArrowRight' ? 1 : -1, ax = c.x - c.uy * dir * 18, ay = c.y + c.ux * dir * 18; // Right = along -uy, ux
      const moved = Math.hypot(c.x - P.d0.x, c.y - P.d0.y), stuck = P.d0.t - G.t > 1.2 && moved < 8;
      if (c.dead || G.t <= P.until || moved >= this.STAY.go || stuck || this.danger(ax, ay)) { P.gen = this.think(team); P.phase = 'think'; P.t0 = performance.now(); return; }
      K[P.mv.key] = true; return;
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
      if (b.hold) { K[' '] = true; return; } // drill / builder: press, held on in fly (see top)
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
    if (b.mem) this.mem[G.team] = b.mem;
    if (!P.tool && b.car && b.wi >= 0 && !CFG.weapons[b.wi].endTurn) { const o = this.spots[b.car.id], c = b.car; this.spots[c.id] = { x: c.x, y: c.y, n: o && Math.hypot(c.x - o.x, c.y - o.y) < this.STAY.r ? o.n + 1 : 1 }; } // shot from here
    if (b.car !== G.cur) doCar(b.car);
    G.wsel[G.team] = b.wi;
    if (b.tgt) G.tgt[G.team] = b.tgt; // homing target
    P.boost = !!b.boost; P.tapped = false;
    if (b.wi < 0 || CFG.weapons[b.wi].endTurn) { G.wsel[G.team] = CFG.weapons.findIndex(w => w.endTurn); b.aim = G.cur.aim; }
    P.phase = 'aim';
  },

  // ore rush: car to drive this turn on its own planet: carrier -> own treasury, else free car -> nearest lying ore
  errand(team) {
    if (G.king >= 0) return this.kingGo(team);
    if (!Ents.vaults.length) return null;
    const v = Ents.vaults.find(v => v.side === G.side[team]), mine = Ents.cars.filter(c => c.team === team && !c.dead && !(c.emp > 0) && c.ground && (G.opt.swap !== 'off' || c === G.cur));
    const arc = (c, x, y) => { // way along the surface, same planet only
      const p = planetOf(c.x, c.y); if (planetOf(x, y) !== p) return 1e9;
      const a = Math.atan2(c.y - p.y, c.x - p.x) - Math.atan2(y - p.y, x - p.x);
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * Math.hypot(c.x - p.x, c.y - p.y);
    };
    const tt = (c, d) => d * 1.5 / (CFG.driveSpeed * (CK(c).drive || 1)); // drive s along the surface (hills: x1.5)
    const home = v && !v.down && mine.filter(c => c.ore && arc(c, v.x, v.y) < 1e8).sort((a, b) => arc(a, v.x, v.y) - arc(b, v.x, v.y))[0];
    if (home) { // carrier beats fighting: reachable this turn = drive till there, else drive most of the turn (10 s kept to shoot)
      const d = arc(home, v.x, v.y), until = tt(home, d) < G.t - 4 ? 3 : 10;
      if ((home.ore || 0) < (CK(home).carry || 0)) { // room for more: lying ore close and nearer than home = take it on the way
        const o = Ents.ore.filter(o => !o.b && o.g && (!Fog.live || !Fog.S[G.side[team]] || Fog.S[G.side[team]].ore.has(o.id)) && arc(home, o.x, o.y) < Math.min(150, d)).sort((a, b) => arc(home, a.x, a.y) - arc(home, b.x, b.y))[0];
        if (o) return { car: home, o, x: o.x, y: o.y, d: arc(home, o.x, o.y), until };
      }
      return { car: home, x: v.x, y: v.y, d, until };
    }
    if (v && !v.down) { const c = mine.find(c => c.ore); if (c) return { car: c, x: v.x, y: v.y, fly: true }; } // treasury on another planet: fly
    let best = null, far = null, dig = null;
    const dw = CFG.weapons.findIndex(w => w.drill);
    for (const c of mine) {
      if ((c.ore || 0) >= (CK(c).carry || 0)) continue;
      if (dw >= 0 && c.ammo[dw] !== 0) for (const o of Ents.ore) if (o.b && (!Fog.live || !Fog.S[G.side[team]] || Fog.S[G.side[team]].ore.has(o.id))) { // buried, shallow: drive over it, drill down
        const p = planetOf(o.x, o.y), a = Math.atan2(o.y - p.y, o.x - p.x), R = World.surf(p, a), deep = R - Math.hypot(o.x - p.x, o.y - p.y);
        if (deep < 8 || deep > 60) continue;
        const x = p.x + Math.cos(a) * R, y = p.y + Math.sin(a) * R, d = arc(c, x, y);
        if (d < 450 && (!dig || d < dig.d)) dig = { car: c, o, x, y, d, deep };
      }
      for (const o of Ents.ore) if (!o.b && o.g && (!Fog.live || !Fog.S[G.side[team]] || Fog.S[G.side[team]].ore.has(o.id))) { // fog: found ore only
        const d = arc(c, o.x, o.y); if (d < 450 && (!best || d < best.d)) best = { car: c, o, x: o.x, y: o.y, d };
        const dd = Math.hypot(o.x - c.x, o.y - c.y); if (d >= 450 && (!far || dd < far.d)) far = { car: c, x: o.x, y: o.y, d: dd, fly: true };
      }
    }
    if (dig && (!best || dig.d < best.d * 0.5)) return dig; // buried much nearer than lying ore
    return best || far; // far: fly to it
  },

  // king: not ahead on the gold planet -> fly the nearest car off it there
  kingGo(team) {
    const s = G.side[team], n = {};
    for (const c of Ents.cars) if (!c.dead && onKing(c)) n[G.side[c.team]] = (n[G.side[c.team]] || 0) + 1;
    if ((n[s] || 0) > Math.max(0, ...Object.keys(n).filter(k => +k !== s).map(k => n[k])) && n[s] >= 2) return null; // ahead, 2+ there: fight
    const p = World.planets[G.king], L = Ents.cars.filter(c => c.team === team && !c.dead && !(c.emp > 0) && c.ground && !onKing(c) && (G.opt.swap !== 'off' || c === G.cur));
    if (!L.length) return null;
    const c = L.reduce((a, b) => Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a), a = Math.atan2(c.y - p.y, c.x - p.x);
    return { car: c, x: p.x + Math.cos(a) * p.r, y: p.y + Math.sin(a) * p.r, fly: true };
  },

  // medium / hard: stale spot penalty for car c. k = shot worth mult, why = reason
  pen(c) {
    const S = this.STAY, o = this.spots[c.id], v = Ents.vaults.find(v => !v.down && Math.hypot(v.x - c.x, v.y - c.y) < S.vault);
    let k = 1, why = [];
    if (o && Math.hypot(c.x - o.x, c.y - o.y) < S.r) { k *= 1 - Math.min(S.max, S.k * o.n); why.push('shot from here ' + o.n + ' turn(s)'); }
    if (v) { k *= 1 - S.vk; why.push('by a treasury'); }
    return { k, why: why.join(', '), v };
  },
  // move away first? car on ground, not dug in, time left. returns { car, key, to, why } or null
  shiftPlan(team, c, stay) {
    if (G.bots[team] === 'easy' || !c || !c.ground || c.dead || c.emp > 0 || G.t < 14 || stay) return null;
    if (G.moved && c !== G.cur) return null;
    const p = this.pen(c); if (p.k >= 1) return null;
    { const q = planetOf(c.x, c.y); if (World.surf(q, Math.atan2(c.y - q.y, c.x - q.x)) - Math.hypot(c.x - q.x, c.y - q.y) > 15) return null; } // tunnel / pit: stays hidden
    const side = (x, y) => (-c.uy * (x - c.x) + c.ux * (y - c.y)) > 0 ? 1 : -1; // 1 = target is to the Right
    const foes = this.K.filter(f => !f.dead && G.side[f.team] !== G.side[team]);
    const f = foes.length && foes.reduce((a, o) => Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? o : a);
    let s, to;
    if (p.v) { s = -side(p.v.x, p.v.y); to = 'away from treasury'; }
    else if (f && Math.hypot(f.x - c.x, f.y - c.y) > 350) { s = side(f.x, f.y); to = 'toward foe'; }
    else if (f) { s = -side(f.x, f.y); to = 'away from foe'; }
    else { s = Math.random() < 0.5 ? 1 : -1; to = 'aside'; }
    if (this.danger(c.x - c.uy * s * 30, c.y + c.ux * s * 30)) { s = -s; to = 'aside (danger that way)'; }
    if (this.danger(c.x - c.uy * s * 30, c.y + c.ux * s * 30)) return null;
    return { car: c, key: s > 0 ? 'ArrowRight' : 'ArrowLeft', to, why: p.why };
  },

  // hard bot shelter for car c this turn: foxhole (Drill down), wall (Builder toward foe), cover (Concrete lob toward foe),
  // ore rush: concrete on the foe side of own treasury. Once per spot. returns plan { car, wi, aim, power, hold } or null
  shelter(team, c) {
    const foes = this.K.filter(f => !f.dead && G.side[f.team] !== G.side[team]);
    if (!c || !c.ground || c.dead || !foes.length) return null;
    const W = n => CFG.weapons.findIndex(w => w[n]), has = i => i >= 0 && c.ammo[i] !== 0, f = foes.reduce((a, o) => Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? o : a);
    if (Math.hypot(f.x - c.x, f.y - c.y) > CFG.fog.car * 1.5) return null; // nobody near: no need
    const M = this.shelMem || (this.shelMem = {}), mem = M[c.id] || (M[c.id] = []);
    const side = (x, y, o) => (-o.uy * (x - o.x) + o.ux * (y - o.y)) > 0 ? 1 : -1; // foe to my right (aim 0) or left (aim 180)
    const cw = W('concrete');
    const v = Ents.vaults.find(v => v.side === G.side[team] && !v.down);
    if (v && has(cw) && Math.hypot(v.x - c.x, v.y - c.y) < 300) { // ore rush: guard treasury, each side once
      const p = planetOf(v.x, v.y), vu = { x: v.x, y: v.y, ux: (v.x - p.x) / Math.hypot(v.x - p.x, v.y - p.y), uy: (v.y - p.y) / Math.hypot(v.x - p.x, v.y - p.y) }, s = side(f.x, f.y, vu);
      const V = this.vMem || (this.vMem = {}), k = G.side[team] + ':' + s;
      if (!V[k]) { const r = this.lob(c, cw, p, Math.atan2(v.y - p.y, v.x - p.x) + s * 40 / p.r); if (r) { V[k] = true; r.kind = 'concrete cover by treasury'; return r; } }
    }
    if (mem.some(m => Math.hypot(m.x - c.x, m.y - c.y) < 40)) return null; // dug in here already
    { const p = planetOf(c.x, c.y); if (World.surf(p, Math.atan2(c.y - p.y, c.x - p.x)) - Math.hypot(c.x - p.x, c.y - p.y) > 15) return null; } // underground already (tunnel, pit)
    const s = side(f.x, f.y, c), opts = [];
    if (has(W('drill')) && !Ents.vaults.length) opts.push(// not in ore rush: cars must drive to ore, a car can't drive out
      () => ({ car: c, wi: W('drill'), aim: 270, power: 0, hold: 0.14, kind: 'foxhole (drill down)' }), // foxhole ~20 u: car sinks in to its roof, can still shoot out
      () => ({ car: c, wi: W('drill'), aim: s > 0 ? 235 : 305, power: 0, hold: CFG.botTunnel / CFG.weapons[W('drill')].speed, hide: { car: c, x: c.x, y: c.y, key: s > 0 ? 'ArrowLeft' : 'ArrowRight' }, kind: 'tunnel 55° away from foe, hide in it after the shot' })); // tunnel 55 deg down, away from foe: shoot from its mouth, retreat into it
    if (has(W('build'))) opts.push(() => ({ car: c, wi: W('build'), aim: s > 0 ? 55 : 125, power: 0, hold: 0.7, kind: 'builder wall toward foe' })); // slanted wall toward foe
    if (has(cw)) opts.push(() => { const p = planetOf(c.x, c.y); const r = this.lob(c, cw, p, Math.atan2(c.y - p.y, c.x - p.x) + s * 45 / p.r); if (r) r.kind = 'concrete blob toward foe'; return r; }); // blob toward foe
    while (opts.length) { const r = opts.splice(Math.floor(Math.random() * opts.length), 1)[0](); if (r) { mem.push({ x: c.x, y: c.y }); return r; } }
    return null;
  },
  // concrete lob from car c onto planet p surface at angle a: best aim / power that lands within 16 u, not on a car
  lob(c, wi, p, a) {
    const w = CFG.weapons[wi], R = World.surf(p, a), tx = p.x + Math.cos(a) * R, ty = p.y + Math.sin(a) * R;
    let best = null;
    for (let ang = 5; ang <= 175; ang += 5) for (let pw = 0.04; pw <= 0.5; pw += 0.02) {
      const r = this.sim(c, ang, pw, w, null); if (!r || r.car) continue;
      const d = Math.hypot(r.x - tx, r.y - ty); if (d < 16 && (!best || d < best.d)) best = { car: c, wi, aim: ang, power: Math.max(1, Math.round(pw * 180)) / 180, d };
    }
    return best;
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
      const lv = fl.rough ? J.landV * 3 : J.landV; // easy rough landing: too fast
      vx = -fl.up.x * lv + tx * lat; vy = -fl.up.y * lv + ty * lat;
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
    const s = G.side[team], E = Fog.live && Fog.eyes(s);
    this.B = Ents.beacons.filter(b => !E || G.side[b.team] === s || Fog.sees(E, b.x, b.y)); // beacons this side knows
    if (!mine.length || !foes.length && !mine.some(c => CFG.weapons.some((w, i) => w.beacon && c.ammo[i]))) return end; // no foe known: still plant
    const near = c => Math.min(1e9, ...foes.map(f => Math.hypot(f.x - c.x, f.y - c.y)));
    const cars = G.moved || G.opt.swap === 'off' ? [G.cur] : [...new Set([G.cur, ...mine.sort((a, b) => near(a) - near(b)).slice(0, lvl === 'easy' ? 1 : 3)])];
    const pm = new Map(cars.map(c => [c, lvl === 'easy' ? 1 : this.pen(c).k])), pen = c => pm.get(c) ?? 1;
    this.grid(); // cars by area, for fast hit tests
    let best = null, n = 0, stg = 'g';
    const dir = [], fg = []; // debug: laser / shotgun picks, forgiving results
    Dbg.think(team, cars, foes);
    const take = c => { if (c && Dbg.rec) (stg === 'g' ? dir : fg).push(c); if (c && (!best || c.score > best.score)) best = c; };
    const Q = p => Math.max(1, Math.round(p * 180)) / 180; // power the charge can really reach (1/180 steps)
    const cand = [];
    for (const car of cars) {
      for (let wi = 0; wi < CFG.weapons.length; wi++) {
        const w = CFG.weapons[wi];
        if (car.ammo[wi] === 0 || (w.ore && !car.ore) || w.light || w.radar) continue; // fog tools: not used by bots
        const extra = (car.ammo[wi] > 0 ? 0.85 : 1) * pen(car); // keep scarce ammo for good chances, stale spot worth less
        if (w.laser) { for (const f of foes) take(this.laser(car, wi, f, team, extra)); continue; }
        if (w.pellets) {
          for (let a = 2; a <= 178; a += 2) { const r = this.sim(car, a, 1, w, null); take(r && this.pellets(r, w, car, wi, a, team, extra)); if (++n % 4 === 0) yield; }
          continue;
        }
        if (!this.BALL.includes(w.name)) continue;
        const tgt = w.home ? (() => { const f = foes.sort((a, b) => Math.hypot(a.x - car.x, a.y - car.y) - Math.hypot(b.x - car.x, b.y - car.y))[0]; return { x: f.x + f.ux * 8, y: f.y + f.uy * 8 }; })() : null;
        for (const boost of w.dig && w.thrust2 ? [false, true] : [false]) for (let a = 5; a <= 175; a += 5) for (let p = 0.2; p <= 1.001; p += 0.08) { // Penetrator: plain + booster (bores in, blows underground)
          const pw = Q(p), r = this.sim(car, a, pw, w, tgt, boost);
          const s = { car, wi, aim: a, power: pw, tgt, boost, score: this.score(r, w, team) * extra };
          cand.push(s); if (Dbg.rec) Dbg.fly('g', s, r);
          if (++n % 4 === 0) yield;
        }
      }
    }
    // refine: around the best few, 1 deg / 0.02 power
    cand.sort((a, b) => b.score - a.score);
    if (Dbg.rec) { Dbg.top('grid: ' + Dbg.T.n + ' flights simulated (5° x 0.08 power, each weapon)', [...cand, ...dir].sort((a, b) => b.score - a.score), lvl === 'hard' ? 4 : 2); if (Dbg.stop('grid search done')) yield; }
    let ref = cand.slice(0, 8);
    for (const c of cand.slice(0, lvl === 'hard' ? 4 : 2)) {
      const w = CFG.weapons[c.wi], extra = (c.car.ammo[c.wi] > 0 ? 0.85 : 1) * pen(c.car);
      for (let a = c.aim - 4; a <= c.aim + 4; a++) for (let p = c.power - 0.06; p <= c.power + 0.061; p += 0.02) {
        if (p < 0.05 || p > 1) continue;
        const pw = Q(p), r = this.sim(c.car, a, pw, w, c.tgt, c.boost);
        const s = { car: c.car, wi: c.wi, aim: a, power: pw, tgt: c.tgt, boost: c.boost, score: this.score(r, w, team) * extra }; ref.push(s); if (Dbg.rec) Dbg.fly('r', s, r);
        if (++n % 4 === 0) yield;
      }
    }
    // forgiving shots: best few again with this level's aim error, average. Long arcs that only hit when exact lose
    const [ea, ep] = this.ERR[lvl];
    ref.sort((a, b) => b.score - a.score);
    { const seen = new Set(); ref = ref.filter(c => { const k = c.car.id + ',' + c.wi + ',' + Math.round(c.aim) + ',' + c.power.toFixed(2) + (c.boost ? 'b' : ''); return !seen.has(k) && seen.add(k); }); } // refine areas overlap: same shot once
    stg = 'f';
    if (Dbg.rec) { Dbg.top('refine: 1° x 0.02 around best ' + (lvl === 'hard' ? 4 : 2), ref, 8); if (Dbg.stop('refine done')) yield; }
    for (const c of ref.slice(0, 8)) {
      const w = CFG.weapons[c.wi], extra = (c.car.ammo[c.wi] > 0 ? 0.85 : 1) * pen(c.car);
      let sum = c.score;
      for (const [da, dp] of [[ea, 0], [-ea, 0], [0, ep], [0, -ep]]) {
        const pw = Q(Math.min(1, Math.max(0.05, c.power * (1 + dp))));
        sum += this.score(this.sim(c.car, c.aim + da, pw, w, c.tgt, c.boost), w, team) * extra;
        if (++n % 4 === 0) yield;
      }
      take({ ...c, score: sum / 5, sc0: c.score });
    }
    if (Dbg.rec) { Dbg.line('forgiving: best 8 again with aim error ±' + ea + '° ±' + (ep * 100).toFixed(1) + ' %, averaged', '#fd8'); fg.sort((a, b) => b.score - a.score).slice(0, 3).forEach((c, i) => Dbg.line('  ' + (i + 1) + '. ' + Dbg.wname(c).padEnd(10) + Math.round(c.aim) + '° ' + c.power.toFixed(2) + '  ' + (c.sc0 ?? c.score).toFixed(2) + ' -> ' + c.score.toFixed(2))); if (Dbg.stop('forgiving pass done')) yield; }
    if (!best || best.score < -5) { if (Dbg.rec) { Dbg.line('every shot hurts own side: end turn', '#f88'); Dbg.rec = false; } return end; } // only hurts us: skip
    const pre = { ...best };
    if (!best.near && foes.length) { const r = this.sim(best.car, best.aim, best.power, CFG.weapons[best.wi], best.tgt, best.boost); if (r) best.near = foes.reduce((a, f) => Math.hypot(f.x - r.x, f.y - r.y) < Math.hypot(a.x - r.x, a.y - r.y) ? f : a); }
    const HM = CFG.homingMiss; // easy homing: target mark often off, rocket steers to the wrong spot
    if (lvl === 'easy' && CFG.weapons[best.wi].home && best.tgt && Math.random() < HM[0]) { const a = Math.random() * 6.28, r = HM[1] + Math.random() * (HM[2] - HM[1]); best.tgt = { x: best.tgt.x + Math.cos(a) * r, y: best.tgt.y + Math.sin(a) * r }; Dbg.line('easy homing: target mark misplaced ' + Math.round(r) + ' u', '#f88'); }
    // aim error by level; less on a target shot at last turn too (zeroing in)
    const [zf, z0] = this.ZERO[lvl], [sc, sx] = this.SLIP[lvl];
    const m = this.mem[team] || {}, same = best.near && m.near === best.near, k0 = same ? Math.max(z0, Math.pow(zf, (m.n || 0) + 1)) : 1, slip = Math.random() < sc, k = slip ? Math.max(k0, 1) * sx : k0;
    best.mem = { near: best.near, n: same ? (m.n || 0) + 1 : 0 }; // kept in ready(): a plan dropped for a shelter does not count as zeroing in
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
    if (Dbg.rec) { Dbg.rec = false; Dbg.shot(pre, best, CFG.weapons[best.wi].laser && lvl === 'easy' ? 'easy laser: starts off, sweeps on' : (slip ? 'BAD TURN x' + sx : same ? 'zeroing in x' + k0.toFixed(2) : 'normal') + ' (' + lvl + ' 1σ ' + ea + '°)'); if (Dbg.stop('aim error applied, shot ready')) yield; }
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
  sim(c, aim, power, w, tgt, boost) { // boost: Penetrator 2nd engine tapped just before rock (ahead()), then bores straight w.dig u
    const a = aim * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), dx = -c.uy * ca + c.ux * sa, dy = c.ux * ca + c.uy * sa, z = CK(c).size;
    const sw = w.pellets ? w.sub : w, sp = w.pellets ? w.speed : power * CFG.maxShot * (w.speed || 1), dt = 1 / 120;
    let x = c.x + (c.ux * 10 + dx * 14) * z, y = c.y + (c.uy * 10 + dy * 14) * z, vx = dx * sp, vy = dy * sp, age = 0, dist = 0, bt = 0, tap = false, dug = null;
    const pts = this.pts = Dbg.rec ? [x, y] : null; // debug view path
    for (let i = 0; i < 960; i++) {
      if (pts && i % 4 === 3) pts.push(x, y);
      if (boost && !tap && this.ahead(x, y, vx, vy)) { tap = true; bt = sw.burn2; }
      if (bt > 0) { const l = Math.hypot(vx, vy) || 1; vx += vx / l * sw.thrust2 * dt; vy += vy / l * sw.thrust2 * dt; bt -= dt; }
      const g = dug === null ? World.grav(x, y) : { x: 0, y: 0 }; vx += g.x * dt; vy += g.y * dt; // boring: straight
      const air = dug === null && World.air(x, y);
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
        if (Ents.vaults.length && vaultAt(x, y)) return { x, y, d: dist }; // treasury stops shots
        if (dug !== null) { const f = (sw.tunnel + 2) / (s || 1); dug += s * dt / n * Math.max(1, World.hard(x + vx * f, y + vy * f)); if (dug >= sw.dig) return { x, y, d: dist, deep: true }; continue; }
        if (World.solid(x, y)) {
          if (sw.dig && tap) { dug = 0; continue; } // boosted Penetrator: bore on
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

  // rock within the next 0.12 s of flight: time to light the Penetrator booster (sim and real shot use the same test)
  ahead(x, y, vx, vy) { for (const f of [0.03, 0.06, 0.09, 0.12]) if (World.solid(x + vx * f, y + vy * f)) return true; return false; },

  // value of a blast: damage to foes (+ kill bonus) minus 2x to own side. Miss = closer to a foe is a bit better
  score(r, w, team) {
    if (w.cargo) return this.cargo(r, team);
    if (w.beacon) return this.plant(r, team);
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
    for (const b of this.B || []) if (Math.hypot(b.x - r.x, b.y - r.y) < w.blast + CFG.beaconHit) s += G.side[b.team] !== G.side[team] ? 40 : -45; // beacons: kill foe ones, spare own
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
  plant(r, team) { // beacon: on ground, away from foes (they blast it) and own beacons (one blast kills both)
    if (!r || r.car || !planetOf(r.x, r.y)) return -50;
    let s = 60; // beats a plain hit, a kill still wins
    for (const c of this.K) if (!c.dead && G.side[c.team] !== G.side[team]) s -= Math.max(0, 800 - Math.hypot(c.x - r.x, c.y - r.y)) / 40;
    for (const b of this.B || []) if (G.side[b.team] === G.side[team]) s -= Math.max(0, 120 - Math.hypot(b.x - r.x, b.y - r.y)) / 4;
    return Math.max(1, s);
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
    const dmg = w.dps * w.time * ray.T; // thick air: weaker
    return { car, wi, aim, power: 0, near: ray.car, score: (Math.min(dmg, ray.car.hp) + (dmg >= ray.car.hp ? 40 : 0)) * extra };
  },
};
