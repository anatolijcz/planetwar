// Bot debug view (Ctrl+Alt+Shift+Q, this PC only: where bots run = offline or host).
// Records each bot turn: every simulated flight (colored by score), top picks, forgiving pass, shelter, aim error, flights, errands,
// cars the bot believes in (fog ghosts dashed). Debug pause after each block: N = next, B = run on this turn. Game frozen while held.
const Dbg = {
  on: false, rec: false, hold: false, run: false, label: '',
  T: null, // this turn: { team, lvl, lines, fl: [flights], plan, shot, goal, spot, K }
  MAXF: 4000,

  toggle() { this.on = !this.on; this.hold = false; this.rec = false; if (!this.on) this.T = null; note(this.on ? 'Bot debug on: N = next block, B = run on' : 'Bot debug off'); },

  // new bot turn
  begin(team) {
    if (!this.on) return;
    this.T = { team, lvl: G.bots[team], lines: [], fl: [], n: 0, K: Fog.carsFor(team).filter(c => !c.dead).map(c => ({ x: c.x, y: c.y, ux: c.ux, uy: c.uy, team: c.team, ghost: !Ents.cars.includes(c) })) };
    this.run = false;
    this.line(CFG.teams[team].name.toUpperCase() + ' ' + this.T.lvl + ' - turn ' + G.tn, CFG.teams[team].col);
  },
  line(s, col) { if (this.T) { this.T.lines.push([s, col || '#ccd']); if (this.T.lines.length > 32) this.T.lines.shift(); } },
  // block done: note it, debug pause (unless run on). returns true = caller should yield
  stop(label) {
    if (!this.on || !this.T) return false;
    this.label = label;
    if (!this.run) this.hold = true;
    return this.hold;
  },
  key(e) { // while held: N next, B run on. true = eaten
    if (!this.hold) return false;
    const k = e.key.toLowerCase();
    if (k === 'n') { this.hold = false; return true; }
    if (k === 'b') { this.hold = false; this.run = true; return true; }
    return false;
  },

  // think start: header
  think(team, cars, foes) {
    if (!this.on || !this.T) { this.rec = false; return; }
    this.rec = true; this.T.fl = []; this.T.n = 0; this.T.plan = this.T.shot = null;
    this.line('think: ' + cars.length + ' car(s) ' + cars.map(c => c.cls || 'car').join(','), '#fd8');
    const all = Ents.cars.filter(c => !c.dead && G.side[c.team] !== G.side[team]).length;
    this.line('  knows ' + foes.length + ' foe car(s)' + (Fog.live ? ' (fog: ' + foes.filter(f => !Ents.cars.includes(f)).length + ' ghost, ' + Math.max(0, all - foes.filter(f => Ents.cars.includes(f)).length) + ' unseen)' : ''));
  },
  // one simulated flight: stage g=grid r=refine. k: good = hits foe, own = hurts own side, miss, lost = never lands. keep all good/own, few misses
  fly(st, s, r) {
    const T = this.T; if (!T) return;
    T.n++;
    const k = !r ? 'lost' : s.score > 0 ? 'good' : s.score < -4.01 ? 'own' : 'miss';
    if (T.fl.length >= this.MAXF || (k === 'miss' && T.n % 5) || (k === 'lost' && T.n % 15)) return;
    T.fl.push({ st, k, pts: Bot.pts, end: r && [r.x, r.y], sc: s.score });
  },
  wname(c) { return CFG.weapons[c.wi].name + (c.boost ? '+' : ''); }, // + = Penetrator with booster
  hit(c) { // what the plan hits, from its sim
    const r = Bot.sim(c.car, c.aim, c.power, CFG.weapons[c.wi], c.tgt, c.boost);
    return !r ? 'nothing' : r.car ? (G.side[r.car.team] === G.side[this.T.team] ? 'OWN ' : '') + CFG.teams[r.car.team].name + ' car' : 'ground';
  },
  top(title, L, k) { // k best: as many as the next step takes
    this.line(title, '#fd8');
    L.slice(0, k || 3).forEach((c, i) => this.line('  ' + (i + 1) + '. ' + this.wname(c).padEnd(11) + Math.round(c.aim) + '° ' + c.power.toFixed(2) + '  score ' + c.score.toFixed(2) + ' -> ' + this.hit(c)));
  },
  // pre-error plan, final shot
  shot(pre, b, info) {
    if (!this.T) return;
    const w = CFG.weapons[b.wi], P = (c) => { this.rec = true; const r = Bot.sim(c.car, c.aim, c.power, w, c.tgt, c.boost); const p = Bot.pts; this.rec = false; return { pts: p, end: r && [r.x, r.y] }; };
    const straight = c => { const a = c.aim * Math.PI / 180, car = c.car, dx = -car.uy * Math.cos(a) + car.ux * Math.sin(a), dy = car.ux * Math.cos(a) + car.uy * Math.sin(a); return { pts: [car.x, car.y, car.x + dx * 600, car.y + dy * 600] }; };
    const f = w.laser || w.pellets ? straight : P;
    this.T.plan = f(pre); this.T.shot = f(b);
    this.line('aim error: ' + ((b.aim - pre.aim + 540) % 360 - 180).toFixed(1) + '°  power ' + (pre.power ? ((b.power / pre.power - 1) * 100).toFixed(1) : '0') + ' %  ' + info, info.includes('BAD') ? '#f88' : '#ccd');
    this.line('  -> ' + this.hit(b));
  },

  // ---- drawing ----
  world(c, z) {
    const T = this.T; if (!T) return;
    let mx = 1; for (const f of T.fl) if (f.sc > mx) mx = f.sc;
    c.lineWidth = 1 / z; c.globalAlpha = T.shot ? 0.3 : 1; // shot ready: flights dim, plan + shot stand out
    for (const k of ['lost', 'miss', 'own', 'good']) for (const f of T.fl) { // green = hits foe (brighter = better), red = hurts own side, grey = miss, faint blue = lost in space
      const P = f.pts; if (f.k !== k || !P || P.length < 4) continue;
      c.strokeStyle = k === 'good' ? `rgba(80,255,120,${(0.2 + 0.75 * f.sc / mx).toFixed(2)})` : k === 'own' ? 'rgba(255,70,70,0.45)' : k === 'miss' ? 'rgba(170,170,190,0.16)' : 'rgba(120,150,255,0.07)';
      c.beginPath(); c.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 2) c.lineTo(P[i], P[i + 1]); if (f.end) c.lineTo(f.end[0], f.end[1]); c.stroke();
      if (f.end && k !== 'miss') { c.fillStyle = c.strokeStyle; c.fillRect(f.end[0] - 2 / z, f.end[1] - 2 / z, 4 / z, 4 / z); }
    }
    c.globalAlpha = 1;
    const path = (o, col, dash, w) => { if (!o || !o.pts || o.pts.length < 4) return; const P = o.pts; c.strokeStyle = col; c.lineWidth = w / z; c.setLineDash(dash ? [6 / z, 5 / z] : []); c.beginPath(); c.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 2) c.lineTo(P[i], P[i + 1]); if (o.end) c.lineTo(o.end[0], o.end[1]); c.stroke(); c.setLineDash([]); if (o.end) { c.beginPath(); c.arc(o.end[0], o.end[1], 5 / z, 0, 7); c.stroke(); } };
    path(T.plan, '#fff', true, 2); path(T.shot, '#fd4', false, 3); // dashed = exact plan, yellow = after aim error
    for (const k of T.K) { // cars it believes in: ring, ghost = dashed
      if (G.side[k.team] === G.side[T.team]) continue;
      c.strokeStyle = CFG.teams[k.team].col; c.lineWidth = 1.5 / z; c.setLineDash(k.ghost ? [4 / z, 4 / z] : []);
      c.beginPath(); c.arc(k.x + k.ux * 8, k.y + k.uy * 8, 20, 0, 7); c.stroke(); c.setLineDash([]);
    }
    if (T.spot) { const s = T.spot; c.strokeStyle = '#6df'; c.lineWidth = 1.5 / z; c.setLineDash([8 / z, 6 / z]); c.beginPath(); c.moveTo(s.x0, s.y0); c.lineTo(s.x, s.y); c.stroke(); c.setLineDash([]); c.beginPath(); c.arc(s.x, s.y, 9, 0, 7); c.stroke(); } // flight / errand target
  },
  panel(c, W, H) {
    const T = this.T;
    c.font = '13px monospace'; c.textAlign = 'left';
    if (T) {
      const w = 470, x = W - w - 10, y = 100, L = T.lines;
      c.fillStyle = 'rgba(0,0,0,0.72)'; c.fillRect(x, y, w, L.length * 16 + 12);
      L.forEach((l, i) => { c.fillStyle = l[1]; c.fillText(l[0], x + 8, y + 18 + i * 16); });
    }
    if (this.hold) {
      c.font = 'bold 18px monospace'; c.textAlign = 'center'; c.fillStyle = 'rgba(0,0,0,0.75)'; c.fillRect(W / 2 - 330, H - 118, 660, 30);
      c.fillStyle = '#6df'; c.fillText('BOT DEBUG: ' + this.label + '   N = next   B = run on', W / 2, H - 97);
    } else if (!T) { c.fillStyle = '#6df'; c.textAlign = 'right'; c.fillText('bot debug on (waits for a bot turn)', W - 12, 100); }
    c.font = '16px monospace'; c.textAlign = 'left';
  },
};
