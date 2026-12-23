// LAN play over server.js. Host runs the game; client only draws + sends its input on its turns.
// Lobby: each PC = one player (name, side). Up to 32 players. Player = team (own cars); G.owners[team] = PC id.
// World: both build it from same seed. Later terrain changes go as events (carve, smooth), rest as snapshot each frame.
// weapons by number: a shot sends w as "#n", not the whole weapon (same list on every PC, built from CFG)
const WREG = [], WIDX = new Map();
function wreg(w) { if (!w || typeof w !== 'object' || WIDX.has(w)) return; WIDX.set(w, WREG.length); WREG.push(w); wreg(w.sub); }
[...CFG.weapons, CFG.lavaBomb, CFG.satBomb, CFG.carBoom, CFG.spore.bit, CFG.spore.pod].forEach(wreg);
const ENT_KEYS = ['cars', 'shots', 'mines', 'fires', 'lava', 'flows', 'booms', 'beacons', 'ore', 'vaults', 'gush', 'lights', 'mothers']; // entity lists in snapshots
const Net = {
  role: 'off', ws: null, peers: 0, ids: [], id: 0, rkeys: {}, room: null, rooms: [], // room: my game on the server, rooms: open games (join) // rkeys[pc][key]: keys other PCs hold
  lobby: [], name: localStorage.getItem('pw.name') || '', // lobby: [{id, name, side, squad, spec}], kept by host. spec = only watches
  squad: JSON.parse(localStorage.getItem('pw.squad') || 'null') || CFG.squad.slice(), // my car classes (cars = classes)
  q: [], off: null, a: null, base: null, sent: 0, // client: queued msgs, clock offset, last applied snap, its positions
  dbg: false, st: null, lines: [], // F3 debug HUD: counters for this second, lines = last second
  RATE: 50, ds: [], evLog: [], synced: new Set(), wantRoom: null, // ms: host snap every RATE ms. ds = recent trip times (client), see play()

  connect(role) {
    this.close();
    this.role = role; this.lobby = []; this.room = null; this.rooms = [];
    if (typeof Chat !== 'undefined' && Chat.el) { Chat.log = []; Chat.close(); Chat.draw(); } // new connection: old chat gone
    if (role === 'off') return;
    if (!location.protocol.startsWith('http')) { this.status = 'page opened as file: run node server.js, open http://localhost:8731'; this.role = 'off'; return; }
    this.status = 'connecting...';
    const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
    ws.onopen = () => { if (role === 'host') this.ctl({ t: 'room', host: true, name: this.myName() }); this.status = role === 'host' ? 'opening game' : 'pick a game'; menuStatus(); };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.status = 'disconnected'; this.peers = 0;
      if (role === 'client' && (this.wantRoom || (this.room && G.state !== 'menu'))) { // lost mid-game (Wi-Fi): retry, back into same game
        this.wantRoom = this.wantRoom || this.room; this.status = 'connection lost, reconnecting...';
        setTimeout(() => { if (this.wantRoom && this.role === 'client' && this.ws === ws) this.connect('client'); }, 2000);
      }
      menuStatus();
    };
    ws.onmessage = e => { const s = this.stat(); s.rb += e.data.length; s.rn++; Prof.net('r', e.data.length); this.handle(JSON.parse(e.data)); };
  },
  stat() { return this.st || (this.st = { t0: performance.now(), fr: 0, fmax: 0, rb: 0, rn: 0, sb: 0, sn: 0, size: 0, ms: 0, sn2: 0, gap: 0, pms: 0, starve: 0, ahead: 1e9 }); },
  // each frame: count, once per second turn counters into HUD lines
  frame(now, dtms) {
    this.lastFr = performance.now();
    const s = this.stat(); s.fr++; s.fmax = Math.max(s.fmax, dtms);
    if (this.role === 'client') {
      const last = this.q.length ? this.q[this.q.length - 1].ht : this.a ? this.a.ht : 0, rt = now - (this.off || 0);
      if (this.off !== null && last) s.ahead = Math.min(s.ahead, last - rt);
    }
    const sec = (now - s.t0) / 1000;
    if (sec < 1) return;
    const kb = b => (b / sec / 1024).toFixed(1) + ' kB/s', E = Ents;
    this.lines = [
      `net ${this.role}  id ${this.id}  PCs ${this.peers}  fps ${(s.fr / sec) | 0}  worst frame ${s.fmax | 0} ms`,
      `recv ${(s.rn / sec) | 0} msg/s  ${kb(s.rb)}   sent ${(s.sn / sec) | 0} msg/s  ${kb(s.sb)}`,
      this.role === 'host'
        ? `snap ${(s.sn2 / sec) | 0}/s  size ${(s.size / 1024).toFixed(1)} kB  build ${(s.ms / Math.max(1, s.sn2)).toFixed(1)} ms  ws backlog ${this.ws ? (this.ws.bufferedAmount / 1024).toFixed(0) : 0} kB`
        : `snap ${(s.sn2 / sec) | 0}/s  worst gap ${s.gap | 0} ms  parse ${(s.pms / Math.max(1, s.sn2)).toFixed(1)} ms  queue ${this.q.length}  min buffer ${s.ahead > 1e8 ? '-' : (s.ahead | 0) + ' ms'}  starved ${s.starve} fr`,
      `ents cars ${E.cars.length} shots ${E.shots.length} mines ${E.mines.length} fires ${E.fires.length} lava ${E.lava.length} flows ${E.flows.length} beacons ${E.beacons.length}`,
    ];
    if (E.vaults.length || E.ore.length) { const b = E.ore.filter(o => o.b).length; // ore rush: where the ore is
      this.lines.push(`ore stored ${E.vaults.reduce((a, v) => a + v.ore, 0)} (${E.vaults.map(v => v.ore).join('/')})  surface ${E.ore.length - b}  buried ${b}  carried ${E.cars.reduce((a, c) => a + (c.dead ? 0 : c.ore || 0), 0)}  target ${G.oreWin}`); }
    this.st = null;
  },
  ctl(o) { if (this.ws && this.ws.readyState === 1) { const j = JSON.stringify(o); Prof.net('s', j.length); this.ws.send(j); } }, // to server itself, works alone too
  enter(name) { this.ctl({ t: 'room', name }); },
  // client leaves its game (Esc): back to the game list, no auto-reconnect
  leave() { this.wantRoom = null; this.connect('client'); showMenu(); },
  // host: team whose PC is not here now (dropped) = its turns are skipped
  away(team) { return this.role === 'host' && !!G.owners && !(G.bots && G.bots[team]) && this.ids.length > 0 && !this.ids.includes(G.owners[team]); },
  close() { if (this.ws) { const w = this.ws; this.ws = null; w.close(); } this.peers = 0; this.rkeys = {}; },
  send(o) { if (this.ws && this.ws.readyState === 1 && (this.peers > 1 || o.t === 'lobby')) { o.from = this.id; if (this.role === 'host') o.ht = performance.now(); const j = JSON.stringify(o), s = this.stat(); s.sb += j.length; s.sn++; Prof.net('s', j.length); this.ws.send(j); if (o.t === 'snap') this.lastSize = j.length; } }, // lobby goes out even alone: server shows names in join list

  mine(team) { if (this.role === 'off') return !rtMode() || !(G.bots && G.bots[team]); return !!(G.owners && G.owners[team] === this.id); },
  myTurn() { return G.acts.some(a => this.mine(a.team)); },

  myName() { return this.name || 'P' + this.id; },
  setName(v) {
    this.name = v.slice(0, 12); localStorage.setItem('pw.name', this.name);
    if (this.role === 'host') { const me = this.lobby.find(p => p.id === this.id); if (me) me.name = this.myName(); this.sendLobby(); }
    else this.send({ t: 'join', name: this.myName() });
  },
  setSquad(q) {
    localStorage.setItem('pw.squad', JSON.stringify(q));
    if (this.role === 'host') { const me = this.lobby.find(p => p.id === this.id); if (me) me.squad = q.slice(); this.sendLobby(); }
    else if (this.role === 'client') this.send({ t: 'squad', q });
  },
  joinSide(s) {
    if (this.role === 'client') return this.send({ t: 'side', s });
    const me = this.lobby.find(p => p.id === this.id); if (me) { me.side = s; me.spec = false; }
    this.sendLobby();
  },
  // watch only (true) or play. host keeps it in lobby (host may watch too: still runs the game)
  watch(on) {
    if (this.role === 'client') return this.send({ t: 'spec', on });
    const me = this.lobby.find(p => p.id === this.id); if (me && (on || !this.full())) me.spec = !!on;
    this.sendLobby();
  },
  players() { return this.lobby.filter(p => !p.spec); }, // lobby without spectators
  full() { return this.players().length >= CFG.allTeams.length; },
  // side with fewest players (new joiner)
  freeSide() { const n = Array(+G.opt.sides || 1).fill(0); for (const p of this.players()) if (p.side < n.length) n[p.side]++; return n.indexOf(Math.min(...n)); },
  // host: tell everyone lobby + settings, redraw own menu
  sendLobby() {
    const S = +G.opt.sides || 0;
    if (S) for (const p of this.lobby) if (p.side >= S) p.side %= S;
    this.send({ t: 'lobby', lobby: this.lobby, opt: G.opt });
    if (G.state === 'menu') showMenu();
  },

  // run fn with Math.random seeded (same world on both PCs)
  seeded(seed, fn) {
    const r = Math.random;
    let a = seed >>> 0;
    Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try { fn(); } finally { Math.random = r; }
  },

  // host -> client: everything that moves. planets by index, no back links
  snap() {
    const t0 = performance.now(), st = this.stat();
    saveAct();
    const rep = (k, v) => k === 'src' || k === 'car' || k === 'steerIn' || k === 'rcsIn' || (k === 'dead' && !v) ? undefined : (k === 'vx' || k === 'vy') && typeof v === 'number' ? Math.round(v) : k === 'w' && WIDX.has(v) ? '#' + WIDX.get(v) : typeof v === 'number' ? Math.round(v * 100) / 100 : v && v.m instanceof Uint8Array ? World.planets.indexOf(v) : v; // 2 decimals: half the bytes
    const repA = (k, v) => (k === 't' || k === 'rt' || k === 'cd' || k === 'lt' || k === 'ft') && typeof v === 'number' ? Math.round(v * 10) / 10 : rep(k, v); // actor timers: 0.1 s is enough
    // lists vs last snap, walking both: 0 = same as next old item, -n = next n old items gone, object = new / changed (takes the old one's place).
    // Every 300th snap (~15 s) all whole (TCP loses nothing; a PC that joins gets one at once). acts (turn state per player) go the same way
    const full = (this.kf = (this.kf || 0) + 1) % 300 === 1, last = full ? {} : this.lastE || {}, now = {};
    const lists = ENT_KEYS.map(k => [k, Ents[k], rep]).concat([['acts', G.acts.map(a => ({ ...a, cur: Ents.cars.indexOf(a.cur) })), repA]]);
    const e = lists.map(([k, arr, r]) => {
      const js = now[k] = arr.map(o => JSON.stringify(o, r)), L = last[k] || [], out = [];
      let j = 0;
      for (const s of js) {
        if (L[j] === s) { out.push('0'); j++; continue; }
        let n = 1; while (n <= 64 && j + n < L.length && L[j + n] !== s) n++;
        if (n <= 64 && j + n < L.length) { out.push(-n, '0'); j += n + 1; } else { out.push(s); j++; }
      }
      return '"' + k + '":[' + out.join(',') + ']';
    }).join(',');
    this.lastE = now;
    const g = { state: G.state, gt: G.gt, wsel: G.wsel, score: G.score, king: G.king, oreWin: G.oreWin, note: G.note, noteT: G.noteT, msg: G.msg, tn: G.tn, tgt: G.tgt, owners: G.owners, away: G.away, paused: G.paused, stats: G.state === 'over' ? G.stats : undefined };
    this.send({ t: 'snap', d: '{"g":' + JSON.stringify(g, rep) + ',"e":{' + e + '},"fp":' + JSON.stringify(Ents.falls.map(f => [f.x, f.y]), rep) // fp: falling rock spots (pieces come as events)
      + ',"sh":' + JSON.stringify(Render.shake || 0, rep) + '}' });
    st.sn2++; st.ms += performance.now() - t0; st.size = this.lastSize || 0;
  },

  // client: 0 in an entity list = same as in the previous snap (arrival order = host order)
  undelta(e) {
    const P = this.prevE || {};
    for (const k in e) {
      const old = P[k] || [], out = [];
      let j = 0;
      for (const o of e[k]) {
        if (typeof o === 'number') { if (o < 0) j -= o; else out.push(old[j++]); continue; } // 0 = keep old, -n = skip n old
        if (typeof o.w === 'string' && o.w[0] === '#') o.w = WREG[+o.w.slice(1)];
        out.push(o); j++;
      }
      e[k] = out;
    }
    this.prevE = e;
  },
  // client: how late to play host time. Fastest recent trip + its jitter (p90) + one snap gap (to have a next snap to lerp to).
  // Re-judged 4x/s, eased in, so a freeze or spike is forgotten in ~4 s.
  play(now) {
    if (!this.ds.length) return;
    if (this.off !== null && now - (this.offT || 0) < 250) return;
    this.offT = now;
    const base = Math.min(...this.ds), j = this.ds.map(d => d - base).sort((a, b) => a - b)[Math.floor(this.ds.length * 0.9)];
    this.want = base + Math.min(j, 250) + this.RATE + 12;
    if (this.off === null) this.off = this.want;
  },
  // client each frame: apply msgs due at (host time - off), lerp cars + shots toward next snap
  tick(now) {
    this.play(now);
    if (this.off === null) return;
    this.off += (this.want - this.off) * 0.08; // ease: no jumps in the picture
    const rt = now - this.off;
    while (this.q.length && this.q[0].ht <= rt) this.apply(this.q.shift());
    const nx = this.q.find(m => m.t === 'snap'), a = this.a;
    if (a && !nx) this.stat().starve++; // ran out of snaps: picture stops
    if (!a || !nx) return;
    const k = Math.min(1, Math.max(0, (rt - a.ht) / (nx.ht - a.ht)));
    for (const key of ['cars', 'shots']) {
      const A = Ents[key], B = nx.s.e[key], P = this.base[key];
      if (A.length !== B.length) continue;
      for (let i = 0; i < A.length; i++) { A[i].x = P[i][0] + (B[i].x - P[i][0]) * k; A[i].y = P[i][1] + (B[i].y - P[i][1]) * k; }
    }
  },
  apply(m) {
    if (m.t === 'snap') {
      const s = m.s;
      const tn0 = G.tn, my0 = G.acts.find(a => this.mine(a.team));
      const { acts, ...ents } = s.e;
      Object.assign(G, s.g); Object.assign(Ents, ents);
      G.acts = acts.map(a => ({ ...a, cur: a.cur >= 0 ? Ents.cars[a.cur] : null })); // copy: kept old ones stay raw for next undelta
      G.ai = -1;
      if (G.acts.length) loadAct(viewAct()); else { G.cur = null; G.team = -1; } // show my actor
      if (G.tn !== tn0) { Render.follow = true; if (rtMode() && my0 && this.myTurn()) Snd._turn(); } // new turn: camera to active car, as on host. Real time: my next car = beep
      Render.shake = s.sh;
      if (s.fp) s.fp.forEach((q, i) => { const f = Ents.falls[i]; if (f) { f.x = q[0]; f.y = q[1]; } });
      this.a = m; this.base = { cars: s.e.cars.map(c => [c.x, c.y]), shots: s.e.shots.map(c => [c.x, c.y]) };
    }
    else if (m.t === 'ev') { const a = m.a; if (m.f === 'smooth') a[0] = World.planets[a[0]]; World['_' + m.f](...a); }
    else if (m.t === 'snd') Snd['_' + m.f](...m.a);
    else if (m.t === 'spore') Spore.unpack(m);
  },

  // host, PCs changed mid-game: who left, who is away. Left PC's held keys let go
  // host: chat line of PC id -> everyone, with its name + team color
  say(id, s) {
    const p = this.lobby.find(q => q.id === id), t = G.owners && G.state !== 'menu' ? G.owners.indexOf(id) : -1;
    const m = { t: 'say', n: p ? p.name : 'P' + id, c: t >= 0 && CFG.teams[t] ? CFG.teams[t].col : '#fd8', s };
    Chat.add(m.n, m.c, s); this.send(m);
  },
  sys(s) { Chat.add('', '', s); this.send({ t: 'say', n: '', s }); }, // host: game line into everyone's chat
  awayCheck() {
    const was = G.away || [];
    G.away = CFG.teams.map((t, i) => i).filter(i => this.away(i));
    for (const pc in this.rkeys) if (!this.ids.includes(+pc)) delete this.rkeys[pc];
    const gone = G.away.filter(i => !was.includes(i)).map(i => CFG.teams[i].name);
    if (gone.length) { note(gone.join(', ') + ' left - turns skipped'); this.sys(gone.join(', ') + ' left'); }
  },
  // host: PC came in while playing. Same name as an away team = takes it back, else watches (plays next game).
  // It gets the start + every terrain change so far, only once per game
  catchUp(id, name) {
    if (this.synced.has(id)) return;
    this.synced.add(id);
    const t = CFG.teams.findIndex((tm, i) => tm.name === name && this.away(i));
    const old = t >= 0 ? G.owners[t] : -1, p = this.lobby.find(q => q.id === old);
    if (t >= 0) { G.owners[t] = id; if (p) p.id = id; note(name + ' is back'); this.sys(name + ' is back'); }
    else if (!this.lobby.some(q => q.id === id)) this.lobby.push({ id, name: name.slice(0, 12) || 'P' + id, side: this.freeSide(), squad: CFG.squad.slice(), spec: this.full() });
    this.awayCheck();
    this.send({ t: 'start', to: id, seed: G.seed, bots: G.bots, opt: G.opt, owners: G.owners, teams: G.netTeams, side: G.netSide, squads: G.netSquads, ev: this.evLog, sp: Spore.full() });
    this.kf = 0; // next snap whole: it has no old entities
  },

  handle(m) {
    if (m.t === 'hello') {
      this.id = m.id;
      if (this.role === 'host') { this.lobby = [{ id: m.id, name: this.myName(), side: 0, squad: this.squad.slice() }]; this.sendLobby(); }
      return;
    }
    if (m.t === 'rooms') {
      this.rooms = m.list;
      if (this.wantRoom) { if (m.list.some(r => r.name === this.wantRoom)) this.enter(this.wantRoom); else { this.wantRoom = null; this.status = 'that game is gone'; showMenu(); } return; } // reconnecting
      if (G.state === 'menu') showMenu(); return;
    }
    if (m.t === 'in') { this.room = m.room; this.wantRoom = null; if (G.state === 'menu') showMenu(); return; }
    if (m.t === 'err') { this.status = m.why; if (this.wantRoom) { this.wantRoom = null; showMenu(); } menuStatus(); return; }
    if (m.t === 'gone') { // host left: back to the game list
      this.room = null; this.peers = 0; this.lobby = []; this.status = 'host left the game';
      showMenu(); return;
    }
    if (m.t === 'peers') {
      this.peers = m.n; this.ids = m.ids;
      this.status = m.n > 1 ? m.n + ' PCs connected' : this.role === 'host' ? 'waiting for other PCs (or add a bot and start)' : 'waiting for host';
      if (this.role === 'host' && G.state === 'menu') { this.lobby = this.lobby.filter(p => p.bot || m.ids.includes(p.id)); this.sendLobby(); } // gone PCs leave
      else if (this.role === 'host') this.awayCheck(); // in game: their team waits for them, turns skipped
      else { this.send({ t: 'join', name: this.myName() }); this.send({ t: 'squad', q: this.squad }); } // (again) so a later host knows me
      menuStatus(); return;
    }
    if (this.role === 'host' && m.t === 'join' && G.state !== 'menu' && G.owners) return this.catchUp(m.from, String(m.name || ''));
    if (this.role === 'host' && m.t === 'join') {
      let p = this.lobby.find(q => q.id === m.from);
      if (!p) { p = { id: m.from, side: this.freeSide(), spec: this.full() }; this.lobby.push(p); } // all teams taken: comes in watching
      p.name = String(m.name || '').slice(0, 12) || 'P' + m.from;
      return this.sendLobby();
    }
    if (this.role === 'host' && m.t === 'squad') { // keep known classes, within points
      const p = this.lobby.find(q => q.id === m.from); if (!p || !Array.isArray(m.q)) return;
      p.squad = fitSquad(m.q); return this.sendLobby();
    }
    if (m.t === 'say') { Chat.add(m.n, m.c, m.s); return; } // chat line from host
    if (this.role === 'host' && m.t === 'chat') { this.say(m.from, String(m.s || '').slice(0, 120)); return; }
    if (this.role === 'host' && m.t === 'side') { const p = this.lobby.find(q => q.id === m.from); if (p && (!p.spec || !this.full())) { p.side = m.s | 0; p.spec = false; } return this.sendLobby(); }
    if (this.role === 'host' && m.t === 'spec') { const p = this.lobby.find(q => q.id === m.from); if (p && (m.on || !this.full())) p.spec = !!m.on; return this.sendLobby(); }
    if (this.role === 'client') {
      if (m.t === 'snap' || m.t === 'ev' || m.t === 'snd' || m.t === 'spore') { // play later in host time order, see tick
        if (m.t === 'snap') { const t0 = performance.now(), s = this.stat(); m.s = JSON.parse(m.d); this.undelta(m.s.e); s.pms += performance.now() - t0; s.sn2++; if (this.lastIn) s.gap = Math.max(s.gap, t0 - this.lastIn); this.lastIn = t0; }
        const d = performance.now() - m.ht;
        if (performance.now() - (this.lastFr || 0) < 60 || !this.ds.length) { this.ds.push(d); if (this.ds.length > 120) this.ds.shift(); } // skip msgs late only because my own frame stalled
        this.q.push(m); return;
      }
      if (m.t === 'start') {
        if (m.to && m.to !== this.id) return; // catch-up for another PC
        this.q = []; this.off = null; this.a = null; this.prevE = null; this.ds = [];
        G.opt = m.opt; G.owners = m.owners; G.netTeams = m.teams; G.netSide = m.side; G.netSquads = m.squads; G.bots = m.bots || null;
        startWorld(m.seed); G.state = 'wait';
        if (m.ev) for (const [f, a] of m.ev) this.apply({ t: 'ev', f, a }); // came mid-game: all terrain changes so far
        if (m.sp) Spore.unpack({ d: m.sp }); // and the spores as they are now
      }
      else if (m.t === 'menu') { this.q = []; this.a = null; showMenu(); } // old game's msgs must not land in the menu / next game
      else if (m.t === 'lobby') { this.lobby = m.lobby; G.opt = m.opt; if (G.state === 'menu') showMenu(); }
    } else if (this.role === 'host' && G.state !== 'menu' && G.owners && m.from !== this.id) { // input of PCs that play now
      if (m.t === 'ku') { if (this.rkeys[m.from]) this.rkeys[m.from][m.key] = false; return; }
      if (G.paused || !G.acts.some(a => G.owners[a.team] === m.from)) return;
      if (m.t === 'kd') { (this.rkeys[m.from] = this.rkeys[m.from] || {})[m.key] = true; withAct(m.from, () => gameKey(m)); }
      else if (m.t === 'pick') withAct(m.from, () => doPick(m.i));
      else if (m.t === 'car') withAct(m.from, () => doCar(Ents.cars[m.i]));
      else if (m.t === 'tgt') withAct(m.from, () => doTarget({ x: m.x, y: m.y }));
    }
  },
};

// host: terrain changes and sounds also go to client. _name = original
for (const f of ['carve', 'smooth', 'fill', 'detach', 'settle', 'addHaz', 'flare']) {
  World['_' + f] = World[f];
  World[f] = function (...a) {
    if (Net.role === 'host') { const e = f === 'smooth' ? [World.planets.indexOf(a[0]), a[1], a[2]] : a; Net.send({ t: 'ev', f, a: e }); Net.evLog.push([f, e]); } // log: for a PC that comes mid-game
    return World['_' + f](...a);
  };
}
for (const f of ['shot', 'boom', 'bounce', 'beep', 'pop', 'split', 'rumble', 'erupt', 'gush', 'turn', 'click']) {
  Snd['_' + f] = Snd[f];
  Snd[f] = function (...a) {
    if (Net.role === 'host') Net.send({ t: 'snd', f, a });
    return Snd['_' + f](...a);
  };
}
