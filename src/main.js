// Game loop, input, turns. Caveman simple.
// state: aim (player acts) -> fly (shot in air) -> wait (things settle) -> next turn. over = end.
// Actors: who plays this turn (one car each). One by one = 1 actor, side at once = whole side.
// G holds one actor's fields (ACT) at a time: loadAct(i) saves the loaded one, loads i. Between frames = my actor (view).
// menu options: last ones used (this browser), unknown values dropped
function loadOpt() { const o = JSON.parse(localStorage.getItem('pw.opt') || '{}') || {}; for (const k in o) if (!CFG.menu[k] || !CFG.menu[k][0].includes(o[k])) delete o[k]; return o; }
const G = { opt: loadOpt(), state: 'menu', cur: null, team: -1, pick: [], t: 0, wt: 0, power: 0, charging: false, msg: '', acts: [], ai: -1 };
const ACT = ['team', 'cur', 'state', 't', 'power', 'charging', 'rt', 'tap', 'drop', 'lt', 'beam', 'ft', 'satI', 'keep', 'hold', 'moved', 'tn', 'cd']; // tn = actor's turn number (shots), cd = real time: s waited for next car
// real time (network): every player has an actor all game, own turns, no global turn order
// real time: LAN, or this PC with exactly one person (rest bots)
function sporeMode() { return G.opt.mode === 'spore'; } // co-op vs spores (spore.js)
function rtMode() { return G.opt.turns === 'real time' && (Net.role !== 'off' || (!!G.bots && G.bots.filter(b => !b).length === 1)); }
function oneHuman() { return G.opt.players > 1 && CFG.allTeams.slice(0, G.opt.players).filter((t, i) => !LBOT[i]).length === 1; } // menu: local real time allowed
function saveAct() { const a = G.acts[G.ai]; if (a) for (const k of ACT) a[k] = G[k]; }
function loadAct(i) { saveAct(); G.ai = i; const a = G.acts[i]; if (a) for (const k of ACT) G[k] = a[k]; }
// my actor, else first one (others watch it)
function viewAct() { const i = G.acts.findIndex(a => Net.mine(a.team)); return i >= 0 ? i : G.acts.length ? 0 : -1; }
// run fn as actor of PC pc (no actor = nothing)
function withAct(pc, fn) {
  const i = Net.role === 'off' ? (rtMode() ? G.acts.findIndex(a => !G.bots[a.team]) : G.ai) : G.acts.findIndex(a => G.owners[a.team] === pc); // local real time: the person's actor
  if (i < 0 || (G.bots && G.acts[i] && G.bots[G.acts[i].team])) return; // bot's turn: people's keys do nothing
  const v = G.ai; loadAct(i); fn(); loadAct(v);
}
const keys = {};
// game input of loaded actor: own keys, or on host the keys its PC sent
const key = k => { if (G.bots && G.bots[G.team]) return Bot.key(G.team, k); const o = G.owners && G.owners[G.team]; return !!(Net.role !== 'host' || o === Net.id ? keys[k] : Net.rkeys[o] && Net.rkeys[o][k]); };
const GAME_KEYS = [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'w', 'a', 's', 'd', 'n', 'Enter', 'c', '1', '2', '3', '4', '5', '6', '7', '8'];

addEventListener('keydown', e => {
  if (Net.role !== 'off' && (e.key === 't' || e.key === 'T' || e.key === ';') && !e.ctrlKey && !e.altKey && !Help.open) { e.preventDefault(); Chat.show(); return; } // chat line
  keys[e.key] = true;
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key)) e.preventDefault();
  if (e.key === 'F3') { e.preventDefault(); Net.dbg = !Net.dbg; return; } // network debug HUD (local)
  if (e.key === 'F4') { e.preventDefault(); Prof.toggle(); return; } // profiler panel (local)
  if (e.key === '?' || (e.key === 'Escape' && Help.open)) { Help.toggle(e.key === '?' ? undefined : false); return; } // help overlay
  if (G.state === 'menu') { if (e.key === 'Enter') start(); return; }
  if (e.key === 'f') Render.cycleView(); // all planets -> my planet -> my car (local view)
  if (Net.role === 'client') { // client: only sends own turn input; host runs the game
    if (e.key === 'Escape' && quitAsk()) Net.leave(); // leave this game, back to the game list
    else if (Net.myTurn() && GAME_KEYS.includes(e.key)) Net.send({ t: 'kd', key: e.key, shiftKey: e.shiftKey, repeat: e.repeat });
    return;
  }
  const k = e.key.toLowerCase(); // Caps Lock / Shift still work
  // debug keys Ctrl+Alt+Shift: Q bot debug, W gravity rings, E magma x-ray, R geyser by my car, T real geyser, Y meteors, U solar storm, I black hole
  if (e.code === 'KeyU' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'over') { e.preventDefault(); if (!World.hazards.some(h => h.star)) World.addHaz(makeHazard(CFG.planets, 'star')[0]); doFlare(); return; } // test: solar storm now (adds a sun if none)
  if (e.code === 'KeyE' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'menu') { e.preventDefault(); note(World.xrayToggle() ? 'Magma x-ray on' : 'Magma x-ray off'); return; } // debug: hidden magma under surface (this PC only)
  if (e.code === 'NumpadAdd' || e.code === 'NumpadSubtract') { e.preventDefault(); Render.zk = e.code === 'NumpadAdd' ? 1 : -1; return; } // zoom in / out while held (smooth)
  if (e.code === 'KeyT' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'menu' && G.state !== 'over') { e.preventDefault(); const v = World.geys[Math.floor(Math.random() * World.geys.length)]; if (v) { v.next = 0; note('Geyser!'); } else note('No geysers in this world'); return; } // test: random real geyser bursts now
  if (e.code === 'KeyR' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'menu' && G.state !== 'over') { e.preventDefault(); testGeyser(); return; } // test: geyser burst now (adds one next to my car if none there)
  if (e.code === 'KeyW' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'menu') { e.preventDefault(); Render.grav = !Render.grav; return; } // debug: gravity reach rings on / off (this PC)
  if (e.code === 'KeyQ' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'menu') { e.preventDefault(); Dbg.toggle(); return; } // bot debug view (this PC)
  if (Dbg.key(e)) { e.preventDefault(); return; } // bot debug pause: N next, B run on
  if (e.code === 'KeyY' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'menu' && G.state !== 'over') { e.preventDefault(); doMeteors(); return; } // test: meteor shower now
  if (e.code === 'KeyS' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'over' && Net.role !== 'client') { e.preventDefault(); Spore.arrive(); return; } // test: spore hazard now (silent)
  if (e.code === 'KeyI' && e.ctrlKey && e.altKey && e.shiftKey && G.state !== 'over') { e.preventDefault(); World.addHaz(makeHazard(CFG.planets, 'hole')[0]); note('Black hole detected!'); return; } // test: black hole now
  if (k === 'r' && G.state === 'over') { start(); return; }
  if ((e.key === 'Escape' && quitAsk()) || (k === 'm' && G.state === 'over')) { showMenu(); return; }
  if (e.key === 'p' && G.state !== 'over') { G.paused = !G.paused; return; } // pause (host pauses all)
  if (G.paused) return;
  withAct(Net.id, () => gameKey(e));
});
addEventListener('blur', () => { Render.zk = 0; }); // lost focus: stop zooming
addEventListener('keyup', e => {
  if ((e.code === 'NumpadAdd' && Render.zk > 0) || (e.code === 'NumpadSubtract' && Render.zk < 0)) { Render.zk = 0; return; } keys[e.key] = false; if (Net.role === 'client') Net.send({ t: 'ku', key: e.key }); });

// Esc mid-game: 1st press asks, 2nd within 2 s = leave. Game over = at once
function quitAsk() { const now = performance.now(), ok = G.state === 'over' || now - (G.quitT || 0) < 2000; G.quitT = ok ? 0 : now; return ok; }

// turn keys: weapon switch, taps. e = real or sent key event
function gameKey(e) {
  if (e.key === 'n' && satCtl()) G.satI = ((G.satI || 0) + 1) % mySats().length;
  if (G.state === 'aim') {
    if (e.key === 'Tab') nextWeapon(e.shiftKey ? -1 : 1);
    if (e.key >= '1' && e.key <= '8') groupWeapon(+e.key);
  }
  if (e.key === 'c' && !e.repeat) nextCar(); // classes: other own car, before moving / firing
  if (e.key === 'Enter' && (G.state === 'aim' || G.state === 'fly')) toWait(); // done: end my turn (e.g. happy with sat path)
  if (e.key === ' ' && !e.repeat && G.state === 'fly') G.tap = true; // 2nd tap = split
  if (e.key === ' ' && !e.repeat && G.state === 'aim') G.drop = true; // sat bomb (used if Sat control)
}

// mouse: icon click / homing target. client sends, host applies on the right turn
function pickWeapon(i) {
  if (Net.role === 'client') { if (Net.myTurn()) Net.send({ t: 'pick', i }); return; }
  withAct(Net.id, () => doPick(i));
}
function doPick(i) { if (G.state === 'aim' && hasAmmo(i)) { G.wsel[G.team] = i; Snd.click(); } }
function setTarget(p) {
  if (Net.role === 'client') { if (Net.myTurn()) Net.send({ t: 'tgt', x: p.x, y: p.y }); return; }
  withAct(Net.id, () => doTarget(p));
}
// own car clicked: play it instead (same rules as C)
function pickCar(car) {
  const i = Ents.cars.indexOf(car);
  if (Net.role === 'client') { if (Net.myTurn()) Net.send({ t: 'car', i }); return; }
  withAct(Net.id, () => doCar(car));
}
function doCar(car) {
  if (!car || G.opt.swap === 'off' || car.dead || car.team !== G.team || car === G.cur || car.emp > 0 || G.state !== 'aim' || G.moved || G.charging) return;
  G.cur = car; car.fuel = CFG.liftFuel * CK(car).fuel;
  G.pick[G.team] = Ents.cars.filter(c => c.team === G.team && !(c.emp > 0)).indexOf(car);
  if (!hasAmmo(G.wsel[G.team])) nextWeapon(1);
  Render.follow = true; Snd.click();
}
function nextCar() {
  const mine = Ents.cars.filter(c => c.team === G.team && !c.dead && !(c.emp > 0));
  if (mine.length > 1) doCar(mine[(mine.indexOf(G.cur) + 1) % mine.length]);
}
function doTarget(p) { if (G.state === 'aim' && weapon().home) G.tgt[G.team] = p; }

// menu, same order local + LAN: network, who plays (local: players + control; LAN: sides, turns + lobby), mode, time, world, cars last (swap + squad rows come and go)
const OPT_KEYS = ['players', 'sides', 'turns', 'mode', 'time', 'planets', 'universe', 'fog', 'cars', 'swap'];
// tooltip text for menu option k = v
function tipOf(k, v) {
  const t = CFG.tips[k] || {}, s = t[v] || t._ || '';
  return k === 'cars' && typeof v === 'string' ? t.pts + ' ' + s + ' Costs: ' + Object.keys(CFG.classes).map(c => c + ' ' + CFG.classes[c].cost).join(', ') + '.' : s;
}
// local: person or bot per player, click = next
function controlRow(box) {
  if (G.opt.players > 1) {
    const r = document.createElement('div'); r.innerHTML = '<span>control</span>';
    CFG.allTeams.slice(0, G.opt.players).forEach((t, i) => {
      const b = document.createElement('button'), v = LBOT[i] || null;
      b.textContent = v ? 'bot ' + v : 'person'; b.style.color = t.col; // team = text colour
      b.dataset.tip = 'Click: person, bot easy, bot medium, bot hard. Bots aim by trying shots, harder = more exact.';
      b.onclick = () => { const L = [null, ...Bot.LEVELS]; LBOT[i] = L[(L.indexOf(v) + 1) % L.length]; localStorage.setItem('pw.bots', JSON.stringify(LBOT)); showMenu(); };
      r.appendChild(b);
    });
    box.appendChild(r);
  }
}
function showMenu() {
  if (Net.role === 'host' && G.state !== 'menu') Net.send({ t: 'menu' });
  if (Net.role === 'host' && G.state !== 'menu' && Net.ids.length) { Net.lobby = Net.lobby.filter(p => p.bot || Net.ids.includes(p.id)); Net.send({ t: 'lobby', lobby: Net.lobby, opt: G.opt }); } // left during the game
  G.state = 'menu'; G.cur = null; G.team = -1; G.acts = []; G.ai = -1; G.paused = false; G.quitT = 0;
  Ents.cars = []; Ents.shots = []; Ents.mines = []; Ents.fires = []; Ents.booms = []; Ents.lava = []; Ents.flows = []; Ents.vents = []; Ents.beacons = []; Ents.falls = []; Ents.ore = []; Ents.vaults = []; Ents.gush = []; Ents.lights = []; World.volcs = []; World.geys = []; Fog.live = false; Fog.me = -1;
  for (const k in CFG.menu) if (G.opt[k] === undefined) G.opt[k] = CFG.menu[k][0][CFG.menu[k][1]];
  const box = document.getElementById('opts'), net = Net.role !== 'off';
  const nmFocus = document.activeElement && document.activeElement.id === 'nm';
  box.innerHTML = ''; tipGone();
  const row = document.createElement('div'); // LAN play
  row.innerHTML = '<span>network</span>';
  for (const v of ['off', 'host', 'join']) {
    const b = document.createElement('button');
    b.textContent = v; b.dataset.tip = tipOf('network', v);
    if (v === (Net.role === 'client' ? 'join' : Net.role)) b.className = 'on';
    b.onclick = () => { Net.connect(v === 'join' ? 'client' : v); showMenu(); };
    row.appendChild(b);
  }
  box.appendChild(row);
  if (sporeMode()) { if (!net) G.opt.players = 1; else if (G.opt.turns === 'one by one') G.opt.turns = 'side at once'; } // spore: 1 local player; network co-op, all play at once
  for (const k of OPT_KEYS) {
    if (k === 'players' ? net : k === 'sides' ? !net : k === 'turns' && !net && !oneHuman()) continue; // local turns: only 1 person vs bots
    if (k === 'swap' && G.opt.cars === 1) continue; // one car: nothing to swap
    if (k === 'fog' && !net && !oneHuman()) continue; // fog: one person per PC only
    if (k === 'sides' && sporeMode()) continue; // spore: everyone on one side
    const row = document.createElement('div');
    row.innerHTML = `<span>${k}</span>`;
    for (const v of CFG.menu[k][0]) {
      if (k === 'turns' && !net && v === 'side at once') continue;
      if (sporeMode() && ((k === 'players' && v !== 1) || (k === 'turns' && v === 'one by one'))) continue;
      const b = document.createElement('button');
      b.textContent = typeof v === 'string' ? v.replace(' pts', 'p').replace(' min', 'm').replace('unlimited', '\u221E') : v; b.dataset.tip = tipOf(k, v); // short: 20p, 5m, infinity
      if (v === G.opt[k]) b.className = 'on';
      b.disabled = Net.role === 'client'; // host decides
      b.onclick = () => { G.opt[k] = v; localStorage.setItem('pw.opt', JSON.stringify(G.opt)); if (Net.role === 'host') Net.sendLobby(); showMenu(); };
      row.appendChild(b);
    }
    box.appendChild(row);
    if (k === 'players') controlRow(box);
    if (k === 'turns' && net) lobbyView(box, nmFocus); // LAN: names, players by side
  }
  if (classes() && !(net && Net.lobby.some(p => p.id === Net.id && p.spec))) squadView(box); // spectator: no cars
  for (const r of box.children) if (r.firstChild && r.firstChild.tagName === 'SPAN') { // label | joined bar of the rest (CSS .r .seg)
    const seg = document.createElement('div'); seg.className = 'seg';
    while (r.childNodes.length > 1) seg.appendChild(r.childNodes[1]);
    r.appendChild(seg); r.classList.add('r');
  }
  const st = document.createElement('div'); st.id = 'netst'; box.appendChild(st);
  menuStatus();
  document.getElementById('menu').style.display = 'block';
}

// lobby: my name, then players by side with join buttons (free = everyone alone)
function lobbyView(box, nmFocus) {
  if (Net.role === 'client' && !Net.room) { // join: pick one of the open games
    const r = document.createElement('div'); r.innerHTML = '<span>games</span>';
    if (!Net.rooms.length) r.insertAdjacentHTML('beforeend', '<b>none open yet</b>');
    for (const g of Net.rooms) {
      const b = document.createElement('button'); b.textContent = g.name + ' (' + g.n + ')';
      b.disabled = g.n >= CFG.allTeams.length;
      b.textContent += g.game ? ' playing' : '';
      b.dataset.tip = g.game ? 'Playing now. Join with your old name to get your team back, else watch and play the next game.' : g.n + ' PC' + (g.n > 1 ? 's' : '') + ' in. Click to join.';
      if (g.names && g.names.length) b.dataset.tip += ' Players: ' + g.names.join(', ');
      b.onclick = () => Net.enter(g.name);
      r.appendChild(b);
    }
    box.appendChild(r);
  } else if (Net.room) { // game name: host edits it, others see it
    const r = document.createElement('div'); r.innerHTML = '<span>game</span>';
    if (Net.role === 'host') {
      const inp = document.createElement('input');
      inp.id = 'gn'; inp.maxLength = 20; inp.value = Net.gnEdit != null ? Net.gnEdit : Net.room; inp.dataset.tip = 'Name of your game, shown in the join list. Enter or click away to rename.'; // gnEdit: typing, kept over menu redraws
      inp.oninput = () => { Net.gnEdit = inp.value; };
      inp.onchange = () => { Net.gnEdit = null; Net.ctl({ t: 'rename', name: inp.value.trim() }); };
      inp.onblur = () => { Net.gnEdit = null; };
      inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); };
      r.appendChild(inp);
      if (Net.gnEdit != null) setTimeout(() => { inp.focus(); inp.selectionStart = inp.value.length; });
    } else { const b = document.createElement('b'); b.textContent = Net.room; r.appendChild(b); }
    box.appendChild(r);
  }
  const row = document.createElement('div');
  row.innerHTML = '<span>name</span>';
  const inp = document.createElement('input');
  inp.id = 'nm'; inp.maxLength = 12; inp.value = Net.myName();
  inp.onchange = () => Net.setName(inp.value.trim());
  inp.onkeydown = e => e.stopPropagation(); // typing is not game keys
  row.appendChild(inp); box.appendChild(row);
  const me = Net.lobby.find(p => p.id === Net.id);
  if (me) for (const [v, on] of [['player', false], ['spectator', true]]) { // play or only watch (no team, nothing to press)
    const b = document.createElement('button'); b.textContent = v; if (!!me.spec === on) b.className = 'on';
    b.disabled = !on && me.spec && Net.full();
    b.dataset.tip = on ? 'Only watch the game from its start: no team, no keys, chat still works.' + (Net.role === 'host' ? ' You still run the game: START, Esc = menu.' : '') : 'Get a team and play.';
    b.onclick = () => Net.watch(on); row.appendChild(b);
  }
  if (nmFocus) { inp.focus(); inp.selectionStart = inp.value.length; }
  if (Net.role === 'client' && !Net.room) return; // sides come after joining a game
  const S = G.opt.sides === 'free' || sporeMode() ? 0 : +G.opt.sides, L = Net.players(), W = Net.lobby.filter(p => p.spec); // spore: one list, no sides
  const tag = (p, i) => `<b style="color:${CFG.allTeams[i].col}">${p.name}${p.id === Net.id ? ' (you)' : ''}</b>`
    + (p.bot ? ' <small style="display:inline;color:#99a">bot ' + p.bot + '</small>' : '')
    + (classes() && p.squad ? ' <small style="display:inline;color:#99a">' + p.squad.map(k => k[0].toUpperCase()).join('') + '</small>' : ''); // squad: S T E A B
  const lb = document.createElement('div'); lb.className = 'lobby';
  if (!S) lb.innerHTML = '<span>players</span>' + L.map(tag).join('  ');
  else for (let s = 0; s < S; s++) {
    const col = document.createElement('div'); col.className = 'side';
    const b = document.createElement('button');
    b.textContent = CFG.sideNames[s];
    if (me && !me.spec && me.side === s) b.className = 'on';
    b.onclick = () => Net.joinSide(s);
    col.appendChild(b);
    if (Net.role === 'host') { // add bot to this side: right under side name, list grows below
      const r = document.createElement('div');
      for (const v of Bot.LEVELS) {
        const b = document.createElement('button'); b.className = 'mini'; b.textContent = '+' + v; b.disabled = L.length >= CFG.allTeams.length;
        b.dataset.tip = 'Add a computer player (' + v + ') to ' + CFG.sideNames[s] + '. It runs on this PC.';
        b.onclick = () => addBot(v, s); r.appendChild(b);
      }
      col.appendChild(r);
    }
    L.forEach((p, i) => {
      if (p.side !== s) return;
      const d = document.createElement('div'); d.innerHTML = tag(p, i);
      if (p.bot && Net.role === 'host') { const x = document.createElement('button'); x.className = 'mini'; x.textContent = 'x'; x.dataset.tip = 'Remove this bot.'; x.onclick = () => { Net.lobby.splice(Net.lobby.indexOf(p), 1); Net.sendLobby(); }; d.appendChild(x); }
      col.appendChild(d);
    });
    lb.appendChild(col);
  }
  box.appendChild(lb);
  if (W.length) { const r = document.createElement('div'); r.innerHTML = '<span>watching</span>'; r.insertAdjacentHTML('beforeend', W.map(p => '<b>' + p.name + (p.id === Net.id ? ' (you)' : '') + '</b>').join('  ')); box.appendChild(r); }
  if (Net.role === 'host' && !S && !sporeMode()) { // free: add / remove computer players (spore: no bots yet)
    const r = document.createElement('div'); r.innerHTML = '<span>bots</span>';
    for (const v of Bot.LEVELS) {
      const b = document.createElement('button'); b.textContent = '+ ' + v; b.disabled = L.length >= CFG.allTeams.length;
      b.dataset.tip = 'Add a computer player (' + v + '). It runs on this PC and joins the side with fewest players.';
      b.onclick = () => addBot(v, Net.freeSide());
      r.appendChild(b);
    }
    if (L.some(p => p.bot)) { const b = document.createElement('button'); b.textContent = 'remove bot'; b.dataset.tip = 'Remove the last added bot.'; b.onclick = () => { Net.lobby.splice(Net.lobby.map(p => !!p.bot).lastIndexOf(true), 1); Net.sendLobby(); }; r.appendChild(b); }
    box.appendChild(r);
  }
}

// host: new bot player of level v on side s
function addBot(v, s) {
  const L = Net.lobby; let k = 1; while (L.some(p => p.name === 'Bot ' + k)) k++;
  L.push({ id: -k, name: 'Bot ' + k, side: s, squad: CFG.squad.slice(), bot: v }); Net.sendLobby();
}

// squad builder: my cars (click = remove), + class buttons while points last.
// network: my PC's squad (Net.squad). local: one squad per player, pick whose with the name buttons
// local: who plays each player slot: null = person, else bot level
const LBOT = JSON.parse(localStorage.getItem('pw.bots') || '[]');
const LSQ = JSON.parse(localStorage.getItem('pw.squads') || 'null') || CFG.allTeams.map(() => CFG.squad.slice());
let sqEd = 0; // local: player whose squad is edited
function saveSquad(q) { if (Net.role !== 'off') return Net.setSquad(q); LSQ[sqEd] = q; localStorage.setItem('pw.squads', JSON.stringify(LSQ)); }
function squadCost(q) { return q.reduce((a, k) => a + CFG.classes[k].cost, 0); }
function classes() { return typeof G.opt.cars === 'string'; } // cars = 'N pts': squads of classes
function budget() { return parseInt(G.opt.cars) || CFG.squadPts; }
// known classes in order while points last (budget may have shrunk)
function fitSquad(q) { const r = []; let pts = 0; for (const k of q || []) if (CFG.classes[k] && pts + CFG.classes[k].cost <= budget()) { r.push(k); pts += CFG.classes[k].cost; } return r; }
function squadView(box) {
  const local = Net.role === 'off';
  if (local) {
    sqEd = Math.min(sqEd, G.opt.players - 1);
    LSQ.forEach((q, i) => { if (fitSquad(q).length < q.length) LSQ[i] = fitSquad(q); });
    if (G.opt.players > 1) {
      const who = document.createElement('div');
      who.innerHTML = '<span>player</span>';
      CFG.allTeams.slice(0, G.opt.players).forEach((t, i) => {
        const b = document.createElement('button'); b.textContent = t.name; b.style.color = i === sqEd ? '' : t.col;
        if (i === sqEd) b.className = 'on';
        b.dataset.tip = 'Edit ' + t.name + "'s squad: " + LSQ[i].join(', ');
        b.onclick = () => { sqEd = i; showMenu(); };
        who.appendChild(b);
      });
      box.appendChild(who);
    }
  } else if (fitSquad(Net.squad).length < Net.squad.length) Net.setSquad(fitSquad(Net.squad));
  const q = local ? LSQ[sqEd] : Net.squad, left = budget() - squadCost(q);
  const row = document.createElement('div');
  row.innerHTML = '<span>squad</span>';
  const short = q.reduce((s, k) => s + k.length * 8 + 18, 0) > 250; // full names would not fit one line: s, t, e, a, b
  q.forEach((k, i) => {
    const b = document.createElement('button'); b.className = 'on'; b.textContent = short ? k[0] : k; b.dataset.tip = 'Remove this ' + k + ' (' + CFG.classes[k].cost + ' pts back)';
    b.onclick = () => { q.splice(i, 1); saveSquad(q); showMenu(); };
    row.appendChild(b);
  });
  row.insertAdjacentHTML('beforeend', ' <b>' + left + ' pts left</b>');
  box.appendChild(row);
  const add = document.createElement('div');
  add.innerHTML = '<span>add car</span>';
  for (const k in CFG.classes) {
    const c = CFG.classes[k], b = document.createElement('button');
    b.textContent = '+' + k + ' ' + c.cost;
    b.dataset.tip = k + ': hp ' + c.hp + '  mass ' + c.mass + '  ' + Object.keys(c.w).map(n => n + (c.w[n] > 0 ? ' x' + c.w[n] : '')).join(', ');
    b.disabled = c.cost > left;
    b.onclick = () => { q.push(k); saveSquad(q); showMenu(); };
    add.appendChild(b);
  }
  box.appendChild(add);
}

// menu status line + START only where it may be pressed
function menuStatus() {
  const st = document.getElementById('netst'); if (!st) return;
  const side = Net.role === 'host' ? 'you pick settings + start' : Net.role === 'client' ? 'host picks settings + starts' : '';
  st.textContent = Net.role === 'off' ? (Net.status && Net.status.startsWith('page opened') ? Net.status : '') : Net.status + (side ? '  -  ' + side : '');
  document.getElementById('go').style.display = Net.role === 'client' ? 'none' : '';
}

function start() {
  if (Net.role === 'client') return;
  if (sporeMode() && Net.role === 'off') G.opt.players = 1; // spore local: 1 player
  G.netTeams = G.netSide = G.owners = G.netSquads = null;
  G.bots = Net.role === 'off' ? CFG.allTeams.slice(0, G.opt.players).map((t, i) => G.opt.players > 1 && LBOT[i] || null) : null; Bot.plans = {}; Bot.mem = {}; Bot.lz = {}; Bot.spots = {}; Bot.shelMem = {};
  if (Net.role === 'host') { // lobby players -> teams; owner = their PC
    const L = Net.players().filter(p => !sporeMode() || !p.bot).slice(0, CFG.allTeams.length), S = G.opt.sides === 'free' ? 0 : +G.opt.sides; // spectators: no team, just watch
    const fail = sporeMode() ? (L.length < 1 ? 'need a player' : '') : L.length < 2 ? 'need 2 players' : S && new Set(L.map(p => p.side)).size < 2 ? 'need players on 2 sides' : '';
    if (fail) { Net.status = fail; menuStatus(); return; }
    G.netTeams = L.map((p, i) => ({ name: p.name, col: CFG.allTeams[i].col }));
    G.netSide = L.map((p, i) => sporeMode() ? 0 : S ? p.side : i); // spore: all one side
    G.owners = L.map(p => p.bot ? -1 : p.id); // bots: no PC, host runs them
    G.bots = L.map(p => p.bot || null);
    G.netSquads = L.map(p => fitSquad(p.squad));
  }
  const seed = Math.floor(Math.random() * 4294967296);
  startWorld(seed);
  Net.evLog = []; Net.synced = new Set(Net.ids); G.away = []; // PCs here now got this start; later ones catch up
  Net.rkeys = {};
  Net.kf = 0; // next snap whole: clients start with no old entities
  Net.send({ t: 'start', seed, bots: G.bots, opt: G.opt, owners: G.owners, teams: G.netTeams, side: G.netSide, squads: G.netSquads });
  if (sporeMode()) Spore.start(); // seeds on random rocky planets (host: clients get them as spore diffs)
  else Spore.roll(); // spore hazard: maybe, later, silent
  nextTurn();
  if (G.opt.universe === 'large' && G.cur) { Render.cam.z = 0.45; Render.cam.x = G.cur.x; Render.cam.y = G.cur.y; } // large: start close, F = see all
}

// world + cars from seed; same on all PCs
function startWorld(seed) { G.seed = seed; G.paused = false; G.quitT = 0; Net.seeded(seed, startWorld0); Render.fitAll(); }
function startWorld0() {
  document.getElementById('menu').style.display = 'none';
  CFG.teams = G.netTeams || CFG.allTeams.slice(0, G.opt.players);
  G.side = G.netSide || CFG.teams.map((t, i) => i); // side = coalition; local: everyone alone
  G.nSides = Math.max(...G.side) + 1;
  G.solo = CFG.teams.length === 1; // playground: one team. goal modes still end at goal
  Ents.mothers = [];
  CFG.planets = makePlanets(G.opt.planets, G.opt.universe);
  CFG.hazards = Math.random() < CFG.hazardChance || G.forceHaz ? makeHazard(CFG.planets, G.forceHaz) : [];
  World.init(); Spore.reset();
  Ents.cars = []; Ents.shots = []; Ents.booms = []; Ents.mines = []; Ents.fires = []; Ents.lava = []; Ents.flows = []; Ents.vents = []; Ents.beacons = []; Ents.falls = []; Ents.ore = []; Ents.vaults = []; Ents.gush = []; Ents.lights = [];
  // side s lives on home planet s % homes (gas giant = no home); sharing teams get own sector, cars spread even
  let homes = World.planets.map((p, i) => i).filter(i => !World.planets[i].gas && !World.planets[i].micro);
  // king: random rocky planet is the gold one; nobody starts there unless it is the only one
  G.king = G.opt.mode === 'king' ? homes[Math.floor(Math.random() * homes.length)] : -1;
  G.score = Array(G.nSides).fill(0); // per side
  if (G.king >= 0 && homes.length > 1) homes = homes.filter(i => i !== G.king);
  for (const pi of homes) {
    const list = [];
    CFG.teams.forEach((tm, ti) => { if (homes[G.side[ti] % homes.length] === pi) for (const k of squadOf(ti)) list.push([ti, k]); });
    list.forEach(([ti, k], j) => Ents.cars.push(newCar(ti, pi, -Math.PI / 2 + j * 2 * Math.PI / list.length, k)));
  }
  G.note = ""; G.noteT = 0; G.gt = 0; // no message left from last game. gt = game time s
  if (sporeMode()) note('Spores!'); // all PCs
  if (World.hazards.some(h => h.hole)) note('Black hole detected!'); // hard to see: tell at start
  makeOre(); // ore rush: treasuries + ore
  G.stats = CFG.teams.map(() => ({ dmg: 0, kills: 0, own: 0, shots: 0, best: 0, turn: 0 })); // end summary, see turnStats
  G.full = CFG.teams.map((t, i) => Ents.cars.reduce((a, c) => a + (c.team === i ? c.hp : 0), 0)); // start HP, for bars
  Fog.init();
  G.team = -1; G.cur = null; G.acts = []; G.ai = -1; G.sCur = -1; G.sp = Array(G.nSides).fill(-1);
  G.pick = CFG.teams.map(() => -1); G.wsel = CFG.teams.map(() => CFG.weapons.findIndex(w => w.g === 2)); G.tgt = CFG.teams.map(() => null); // shells first
}

// team's cars: classes = its squad (null = standard), else N standard cars
function squadOf(ti) {
  if (!classes()) return Array(G.opt.cars).fill(null);
  const q = (G.netSquads ? G.netSquads[ti] : fitSquad(LSQ[ti])) || [];
  return q.length ? q : CFG.squad;
}

// free for all: team name. coalitions: side name
function sideName(s) { return G.opt.sides !== 'free' && G.netTeams ? CFG.sideNames[s] : CFG.teams[G.side.indexOf(s)].name; }

// next side in turn; one by one = its next player, side at once = all its players
function bestTurn() { for (const s of G.stats) { s.best = Math.max(s.best, s.turn); s.turn = 0; } } // best turn = most damage in one turn (real time: one round)
function nextTurn() {
  bestTurn();
  Ents.cars = Ents.cars.filter(c => !c.dead);
  Snd.turn();
  const alive = [...new Set(Ents.cars.map(c => c.team))].sort((a, b) => a - b);
  const sides = new Set(alive.map(t => G.side[t]));
  G.ai = -1; G.acts = [];
  if (sides.size <= (G.solo || sporeMode() ? 0 : 1)) {
    G.state = 'over'; G.cur = null; G.team = -1;
    G.msg = sporeMode() ? 'All cars lost! The spores won.' : sides.size ? sideName([...sides][0]) + ' wins!' : G.solo ? 'All cars lost' : 'Draw!';
    return;
  }
  const prev = G.sCur;
  do G.sCur = (G.sCur + 1) % G.nSides; while (!sides.has(G.sCur));
  if (G.sCur <= prev) { // new round
    if (kingRound() || beaconRound() || oreRound()) return;
    if (!G.solo || Math.random() < 0.25) randomEvents(); // solo: every turn is a new round
  }
  const members = alive.filter(t => G.side[t] === G.sCur);
  let teams = members;
  if (rtMode()) { teams = alive; G.rnd = CFG.rtRound; } // everyone, round clock
  else if (G.opt.turns !== 'side at once' || !G.netTeams || G.opt.sides === 'free') {
    const nx = members.find(t => t > G.sp[G.sCur]); // next player of this side
    teams = [nx === undefined ? members[0] : nx];
    G.sp[G.sCur] = teams[0];
  }
  Net.rkeys = {}; // no stuck keys from last player
  G.tn = G.tnN = (G.tnN || 0) + 1; // turn number; shots remember it
  Render.follow = true;
  // EMP: jammed cars sit out, count down on own team turn
  const jam = [];
  for (const team of teams) { const a = newAct(team, G.tn); if (a) G.acts.push(a); else jam.push(CFG.teams[team].name); }
  if (!G.acts.length) { G.cur = null; G.team = -1; G.msg = jam.join(', ') + ' jammed by EMP'; G.state = 'wait'; G.wt = -1.5; return; }
  G.acts.forEach((a, i) => { loadAct(i); fixWeapon(); });
  loadAct(viewAct());
}

// team's next car = new actor. null = all its cars jammed (EMP); jam counts down per try
function newAct(team, tn) {
  const mine = Ents.cars.filter(c => c.team === team && !c.dead), ok = mine.filter(c => !(c.emp > 0));
  for (const c of mine) if (c.emp > 0) c.emp--;
  if (!ok.length) return null;
  G.pick[team] = (G.pick[team] + 1) % ok.length;
  const cur = ok[G.pick[team]];
  cur.fuel = CFG.liftFuel * CK(cur).fuel;
  return { team, cur, state: 'aim', t: CFG.turnTime, power: 0, charging: false, rt: 0, tap: false, drop: false, lt: 0, beam: null, ft: 0, satI: 0, keep: false, hold: false, moved: false, tn, cd: 0 };
}
// loaded actor: not on End turn (left there last time), not on a weapon this car used up
function fixWeapon() {
  if (weapon().endTurn) G.wsel[G.team] = CFG.weapons.findIndex(w => !w.lift);
  if (!hasAmmo(G.wsel[G.team])) nextWeapon(1);
}

// real time: actor done (wait, retreat over) -> rtNext s later its team's next car. Rounds on a clock
function rtStep(dt) {
  const end = () => { G.acts = []; G.ai = -1; G.cur = null; G.team = -1; };
  if ((G.rnd -= dt) <= 0) { G.rnd = CFG.rtRound; bestTurn(); if (kingRound() || beaconRound() || oreRound()) return end(); randomEvents(); }
  Ents.cars = Ents.cars.filter(c => !c.dead);
  const alive = new Set(Ents.cars.map(c => c.team)), sides = new Set([...alive].map(t => G.side[t]));
  if (sides.size <= (sporeMode() ? 0 : 1)) { end(); G.state = 'over'; G.msg = sporeMode() ? 'All cars lost! The spores won.' : sides.size ? sideName([...sides][0]) + ' wins!' : 'Draw!'; return; }
  saveAct(); G.ai = -1;
  G.acts = G.acts.filter(a => alive.has(a.team)); // team wiped out: its actor goes
  G.acts.forEach((a, i) => {
    if (a.state !== 'wait' || a.rt > 0 || (a.cd += dt) < CFG.rtNext) return;
    const n = newAct(a.team, G.tnN = (G.tnN || 0) + 1);
    if (!n) { a.cd = 0; return; } // all jammed: try again later
    n.hold = true; // Space still held from before: let go first
    G.acts[i] = n; loadAct(i); fixWeapon(); saveAct(); G.ai = -1;
    if (Net.mine(a.team)) { Render.follow = true; Snd._turn(); } // local beep only
  });
  loadAct(viewAct());
}

// king: who holds the gold planet. side with most live cars there = +1, tie = nobody. true = game over
function onKing(c) { const p = World.planets[G.king]; return Math.hypot(c.x - p.x, c.y - p.y) < p.r + p.hill + 40; }
function kingRound() {
  if (G.king < 0) return false;
  const n = Array(G.nSides).fill(0);
  for (const c of Ents.cars) if (!c.dead && onKing(c)) n[G.side[c.team]]++;
  const best = Math.max(...n);
  if (!best || n.filter(v => v === best).length > 1) return false;
  const w = n.indexOf(best);
  G.score[w]++;
  note(sideName(w) + ' holds the planet  ' + G.score[w] + '/' + CFG.kingScore);
  if (G.score[w] < CFG.kingScore) return false; // solo too: goal reached = done
  G.state = 'over'; G.cur = null; G.msg = sideName(w) + ' is King!';
  return true;
}

// beacons: +1 per standing beacon, per side. Someone at beaconScore -> most points wins (tie plays on)
function beaconRound() {
  if (G.opt.mode !== 'beacons') return false;
  const got = Array(G.nSides).fill(0);
  for (const b of Ents.beacons) got[G.side[b.team]]++;
  got.forEach((v, i) => G.score[i] += v);
  const txt = got.map((v, i) => v ? sideName(i) + ' +' + v : '').filter(Boolean).join('  ');
  if (txt) note('Beacons: ' + txt);
  const top = Math.max(...G.score);
  if (top < CFG.beaconScore || G.score.filter(v => v === top).length > 1) return false;
  G.state = 'over'; G.cur = null; G.msg = sideName(G.score.indexOf(top)) + ' wins by beacons!';
  return true;
}

// ore rush: ruined treasuries count down to rebuilt. oreWin stored = win; no ore left anywhere = most stored wins
function oreRound() {
  if (!Ents.vaults.length) return false;
  for (const v of Ents.vaults) if (v.down && !--v.down) { v.hp = CFG.vaultHp; note(sideName(v.side) + ' treasury rebuilt'); }
  const top = Math.max(...G.score), one = G.score.filter(s => s === top).length === 1;
  const left = Ents.ore.length + Ents.cars.reduce((a, c) => a + (c.dead ? 0 : c.ore || 0), 0);
  if (top < G.oreWin && left) return false;
  if (left && !one) return false;
  oreEnd('');
  return true;
}
// ore rush: most ore stored wins, tie = draw
function oreEnd(pre) {
  const top = Math.max(...G.score), one = G.score.filter(s => s === top).length === 1;
  G.acts = []; G.ai = -1; G.cur = null; G.team = -1;
  G.state = 'over'; G.msg = pre + (one ? sideName(G.score.indexOf(top)) + ' wins the ore rush!' : 'Draw!');
}
// time limit (any mode): s left, null = no limit
function timeLeft() { const m = parseInt(G.opt.time); return m && (!G.solo || sporeMode()) ? Math.max(0, m * 60 - (G.gt || 0)) : null; }
// time up: deathmatch = side with most HP left wins. Other modes = most score, tie -> most HP
function timeUp() {
  if (sporeMode()) { G.acts = []; G.ai = -1; G.cur = null; G.team = -1; G.state = 'over'; G.msg = Spore.count() || Ents.mothers.length ? 'Time up! The spores won.' : 'Planets cleaned!'; return; }
  const hp = Array(G.nSides).fill(0);
  for (const c of Ents.cars) if (!c.dead) hp[G.side[c.team]] += Math.max(0, c.hp);
  let best = G.score.map((s, i) => i);
  if (G.opt.mode !== 'deathmatch') { const top = Math.max(...G.score); best = best.filter(i => G.score[i] === top); }
  const top = Math.max(...best.map(i => hp[i])); best = best.filter(i => hp[i] === top);
  G.acts = []; G.ai = -1; G.cur = null; G.team = -1; G.state = 'over';
  G.msg = 'Time up! ' + (best.length === 1 ? sideName(best[0]) + ' wins' + (G.opt.mode === 'deathmatch' ? ' (most health)!' : '!') : 'Draw!');
}

function randomEvents() {
  if (Math.random() < CFG.meteorChance) doMeteors();
  if (Math.random() < CFG.quakeChance) doQuake();
  if (Math.random() < CFG.flareChance) doFlare();
}
// solar storm out of the sun (none = nothing). EMP blobs, see makeFlare
function doFlare() {
  const hi = World.hazards.findIndex(h => h.star);
  if (hi < 0) return false;
  World.flare(hi, Math.floor(Math.random() * 4294967296), G.gt); note('Solar storm!'); // space: no sound
  return true;
}
function testGeyser() {
  const c = G.cur || Ents.cars.find(k => !k.dead); if (!c) return;
  const p = nearestPlanet(c.x, c.y), a = Math.atan2(c.y - p.y, c.x - p.x);
  let v = World.geys.find(g => g.p === p && Math.abs(Math.atan2(Math.sin(g.a - a), Math.cos(g.a - a))) * p.r < 40); // one right by the car?
  if (!v) { v = { p, a: a + 4 / p.r, rate: 1, str: 1, next: 0 }; World.geys.push(v); } // just beside the car
  v.next = 0; note('Geyser!');
}
function doMeteors() { meteorShower(); note('Meteor shower!'); }
function doQuake() { const p = earthquake(); Render.shake = 2.5; note('Earthquake!'); Snd.rumble(2.5, 0.9); }
function note(t) { G.note = t; G.noteT = 3; } // big text for few sec

// own satellite under control (first one)
function mySats() { return Ents.shots.filter(s => s.w.sat && s.team === G.team && !s.dead); }
function mySat() { const a = mySats(); return a.length ? a[(G.satI || 0) % a.length] : null; } // N = next own sat

function volley() { // shotgun
  useAmmo();
  Snd.shot(weapon(), G.cur.x, G.cur.y);
  const w = weapon(), c = G.cur, d = aimDir(c), z = CK(c).size, a0 = Math.atan2(d.y, d.x);
  for (let k = 0; k < w.pellets; k++) {
    const a = a0 + (Math.random() - 0.5) * w.spreadDeg * Math.PI / 180, v = w.speed * (0.92 + Math.random() * 0.16);
    Ents.shots.push({ x: c.x + (c.ux * 10 + d.x * 14) * z, y: c.y + (c.uy * 10 + d.y * 14) * z,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, w: w.sub, dead: false, tn: G.tn, team: G.team });
  }
  G.state = 'fly'; G.tap = false; G.ft = 0; G.rt = CFG.retreat;
}

function dropBomb(sat) { // from satellite: deorbit kick kills most orbit speed, push down
  const p = nearestPlanet(sat.x, sat.y), rx = p.x - sat.x, ry = p.y - sat.y, l = Math.hypot(rx, ry), k = 0.25;
  sat.bombs--; Snd.split(sat.x, sat.y);
  Ents.shots.push({ x: sat.x + rx / l * 6, y: sat.y + ry / l * 6, vx: sat.vx * k + rx / l * 60, vy: sat.vy * k + ry / l * 60,
    age: 0, w: CFG.satBomb, dead: false, tn: G.tn, team: G.team, src: sat }); // src: never hits own sat
  G.state = 'fly'; G.tap = false; G.ft = 0; G.rt = CFG.retreat;
}

function drill() { // tool: bore from the barrel along aim
  useAmmo();
  const w = weapon(), c = G.cur, d = aimDir(c);
  Snd.shot(w, c.x, c.y);
  Ents.shots.push({ x: c.x + c.ux * 6 + d.x * 4, y: c.y + c.uy * 6 + d.y * 4, vx: d.x * w.speed, vy: d.y * w.speed, age: 0, w, dead: false, tn: G.tn, team: G.team });
  G.state = 'fly'; G.tap = false; G.ft = 0; G.rt = 0; G.keep = true;
}

function build() { // tool: beam head starts at car front, wheel level = on the ground
  useAmmo();
  const w = weapon(), c = G.cur, d = aimDir(c), z = CK(c).size;
  Ents.shots.push({ x: c.x + d.x * 13 * z, y: c.y + d.y * 13 * z, vx: d.x * w.speed, vy: d.y * w.speed, age: 0, w, dead: false, tn: G.tn, team: G.team });
  Snd.click();
  G.state = 'fly'; G.tap = false; G.ft = 0; G.rt = 0; G.keep = true;
}

function shoot() {
  useAmmo();
  const s = fire(G.cur, G.power, weapon());
  if (s.w.cargo) { s.ore = Math.min(s.w.cargo, G.cur.ore); G.cur.ore -= s.ore; } // ore rides in the shell
  Snd.shot(s.w, s.x, s.y);
  s.tn = G.tn;
  if (s.w.home) s.tgt = G.tgt[G.team];
  s.team = G.team;
  if (s.w.sat) { s.team = G.team; s.rcs = CFG.rcsFuel; s.bombs = CFG.satBombs; }
  G.charging = false; G.power = 0; G.state = 'fly'; G.tap = false; G.ft = 0;
  G.rt = s.w.steer || s.w.sat || s.w.concrete ? 0 : CFG.retreat; // arrows steer Guided / satellite, so no driving
  G.keep = !!s.w.concrete; // tool: aim again after it lands
}

function canDrive() { return (G.state === 'aim' && !satCtl()) || (G.rt > 0 && G.state !== 'laser'); }

// aiming with Sat control and a satellite exists: arrows go to the satellite
function satCtl() { return G.state === 'aim' && G.cur && weapon().satCtl && !!mySat(); }

// shots of this turn (old ones may still orbit)
function myShots() { return Ents.shots.filter(s => s.tn === G.tn && s.team === G.team && !s.dead); }

function weapon() { return CFG.weapons[G.wsel[G.team]]; }

// ammo per car: -1 = unlimited
function hasAmmo(i) { return !G.cur || G.cur.ammo[i] !== 0 && !(CFG.weapons[i].ore && !G.cur.ore); } // ore tools: only while carrying
function useAmmo() { G.moved = true; G.stats[G.team].shots++; const i = G.wsel[G.team]; if (G.cur.ammo[i] > 0) G.cur.ammo[i]--; }
// number key: next weapon of group g this car has (first one if another group is on)
function groupWeapon(g) {
  if (!G.cur) return;
  const L = CFG.weapons.map((w, i) => i).filter(i => CFG.weapons[i].g === g && carries(G.cur, i) && hasAmmo(i));
  if (!L.length) return;
  const k = L.indexOf(G.wsel[G.team]);
  G.wsel[G.team] = L[(k + 1) % L.length]; Snd.click();
}
// Tab / Shift+Tab: next weapon this car still has
function nextWeapon(d) {
  const nw = CFG.weapons.length;
  if (!G.cur) return;
  let i = G.wsel[G.team];
  for (let k = 0; k < nw; k++) { i = (i + d + nw) % nw; if (hasAmmo(i)) break; }
  G.wsel[G.team] = i; Snd.click();
}

function toWait() { G.state = 'wait'; G.wt = 0; G.charging = false; }

function update(dt) {
  sndLoops();
  if (G.state === 'menu' || G.paused || Dbg.hold) return; // Dbg.hold: bot debug pause
  if (G.noteT > 0) G.noteT -= dt;
  Fog.step(); // ~8x per s: bots need what their side sees
  if (G.state !== 'over') { G.gt += dt; if (timeLeft() === 0) return timeUp(); }
  if (Render.shake > 0) Render.shake -= dt;
  if (G.gt >= Spore.at && G.state !== 'over' && Net.role !== 'client') Spore.arrive();
  Spore.step(dt);
  if (sporeMode() && G.state !== 'over' && Net.role !== 'client' && Spore.end()) return;
  update2(dt);
}

// held sounds: lift engine, charge whine (rises with power)
function sndLoops() {
  const lc = G.cur && G.cur.lifting && !G.cur.ground && G.state !== 'menu';
  Snd.loop('lift', lc, lc ? 0.35 * Snd.at(G.cur.x, G.cur.y) : 0, 350);
  Snd.loop('charge', G.charging && G.state === 'aim', 0.06, 180 + 700 * G.power);
}

// 1) each actor's keys -> its car + its shots  2) world step  3) each actor's turn logic  4) all done -> wait, next turn
function update2(dt) {
  const A = G.acts, live = rtMode() ? A.filter(a => a.state !== 'wait') : A, ctl = new Map(), hp0 = Ents.cars.map(c => c.dead ? -1 : Math.max(0, c.hp));
  for (const s of Ents.shots) { s.steerIn = 0; s.rcsIn = null; }
  A.forEach((a, i) => {
    loadAct(i);
    if (G.bots && G.bots[G.team]) Bot.step(); // bot sets its keys
    if (Net.away(G.team) && G.state === 'aim') { G.rt = 0; toWait(); } // PC left: skip its turn
    if (G.rt > 0 && (G.state === 'fly' || G.state === 'wait')) G.rt -= dt;
    const turn = (key('ArrowRight') || key('d') ? 1 : 0) - (key('ArrowLeft') || key('a') ? 1 : 0);
    const ud = (key('ArrowUp') || key('w') ? 1 : 0) - (key('ArrowDown') || key('s') ? 1 : 0);
    if (G.cur && G.cur.emp > 0 && !G.cur.dead) { // EMP / solar storm hit my car in my run: dead stop now (no drive, lift, aim, fire, steering)
      if (G.state !== 'wait') { G.beam = null; G.power = 0; G.keep = false; toWait(); }
      G.rt = 0; G.cur.fuel = 0; ctl.set(G.cur, { drive: 0, lift: false }); return;
    }
    if (G.cur) { const k = { drive: canDrive() ? turn : 0, lift: G.state === 'aim' && weapon().lift && key(' ') }; ctl.set(G.cur, k); if (k.drive || k.lift) G.moved = true; }
    const sat = satCtl() ? mySat() : null;
    for (const s of Ents.shots) {
      if (s.team !== G.team) continue;
      const now = G.state === 'fly' && s.tn === G.tn;
      if (now) s.steerIn = turn;
      if (s.w.sat && (now || s === sat)) s.rcsIn = { pro: ud, rad: -turn }; // RCS: Up/Down = faster/slower, Left/Right = out/in (weak)
    }
  });
  for (const c of Ents.cars) {
    if (c.dead) continue;
    const k = ctl.get(c);
    carStep(c, dt, k ? k.drive : 0, k ? k.lift : false);
    if (World.far(c.x, c.y)) c.hp = 0;
    const hz = World.zap(c.x, c.y);
    if (hz && hz.hole) { c.dead = true; continue; } // black hole: just gone, no boom
    if (hz) c.hp = 0; // star: burns, boom below
    c.hp -= World.heat(c.x, c.y) * dt;
    if (c.hp <= 0) { c.dead = true; boom(c.x, c.y, CFG.carBoom); }
  }
  for (const s of Ents.shots) shotStep(s, dt);
  Ents.shots = Ents.shots.filter(s => !s.dead);
  for (const m of Ents.mines) mineStep(m, dt);
  Ents.mines = Ents.mines.filter(m => !m.dead);
  fireStep(dt);
  volcStep(dt); geyStep(dt); lavaStep(dt); flareStep(dt); beaconStep(); fallStep(dt); oreStep(dt);
  for (const b of Ents.booms) b.t += dt;
  Ents.booms = Ents.booms.filter(b => b.t < (b.life || 0.4));

  A.forEach((a, i) => { loadAct(i); actStep(dt); });
  if (A.length) loadAct(viewAct());
  turnStats(live, hp0); // real time: damage to who is playing now
  if (G.state !== 'over' && G.oreWin) { const top = Math.max(...G.score); if (top >= G.oreWin && G.score.filter(s => s === top).length === 1) oreEnd(''); } // ore target stored = win at once
  if (G.state === 'over') return;
  if (rtMode()) return rtStep(dt);
  if (!A.every(a => a.state === 'wait') || (!A.length && G.state !== 'wait')) return;
  G.wt += dt; // everybody done: let things settle
  const calm = Ents.cars.every(c => c.dead || c.ground) && Ents.mines.every(m => m.stuck && m.fuse < 0) && !Ents.falls.length;
  if (A.every(a => !(a.rt > 0)) && ((G.wt > 1 && calm && !Ents.booms.length) || G.wt > 5)) nextTurn();
}

// summary: HP lost / cars died this frame go to who plays this turn (side at once: shared).
// enemy = damage + kills, own side = ff (friendly fire). Hazards and falls in your turn count too
function turnStats(A, hp0) {
  if (!A.length) return;
  Ents.cars.forEach((c, i) => {
    if (hp0[i] < 0) return;
    const lost = hp0[i] - (c.dead ? 0 : Math.max(0, c.hp));
    for (const a of A) {
      const s = G.stats[a.team], foe = G.side[c.team] !== G.side[a.team];
      if (lost > 0) { if (foe) { s.dmg += lost / A.length; s.turn += lost / A.length; } else s.own += lost / A.length; }
      if (c.dead && foe) s.kills++;
    }
  });
}

// one actor (loaded in G): aim -> fly / laser -> wait
function actStep(dt) {
  const cur = G.cur;
  if (G.state === 'aim') {
    if (cur.dead) return toWait();
    if (!hasAmmo(G.wsel[G.team])) nextWeapon(1); // used up (last turn, other car of team): never fire an empty weapon
    const w = weapon(), ud = (key('ArrowUp') || key('w') ? 1 : 0) - (key('ArrowDown') || key('s') ? 1 : 0);
    if (G.hold && !key(' ')) G.hold = false; // back from a tool: Space must be let go first
    if (!w.satCtl) cur.aim = ((cur.aim + ud * CFG.aimSpeed * dt) % 360 + 360) % 360; // full circle, down too
    if (w.dropOre) { G.charging = false; if (G.drop && cur.ore > 0) { dropOre(cur); G.hold = true; if (!cur.ore) nextWeapon(-1); } } // tool: turn goes on. hold: same Space must not fire next weapon
    else if (w.lift || w.satCtl) { // tools: Space = lift (carStep) / bomb drop (key event)
      G.charging = false;
      const sat = mySat();
      if (G.drop && w.satCtl && sat && sat.bombs > 0) dropBomb(sat);
    }
    else if (G.hold) { /* wait for Space up */ }
    else if (key(' ') && w.endTurn) { G.rt = 0; toWait(); }
    else if (key(' ') && w.radar) { useAmmo(); Ents.lights.push({ radar: true, x: G.cur.x + G.cur.ux * 20, y: G.cur.y + G.cur.uy * 20, side: G.side[G.team], b: G.gt, life: CFG.fog.radar }); Snd.click(); note('Radar: enemy cars in its line of sight shown'); G.rt = 0; toWait(); }
    else if (w.cargo && !cur.ore) { G.charging = false; } // nothing to send
    else if (key(' ') && w.pellets) volley();
    else if (key(' ') && w.drill) drill();
    else if (key(' ') && w.build) build();
    else if (key(' ') && w.laser) { useAmmo(); Snd.shot(w, cur.x, cur.y); G.state = 'laser'; G.lt = w.time; return; }
    else if (key(' ')) {
      G.charging = true;
      G.power = Math.min(1, G.power + dt / CFG.chargeTime);
      if (G.power >= 1) shoot();
    } else if (G.charging) shoot();
    G.drop = false;
    G.t -= dt;
    if (G.t <= 0 && G.state === 'aim') toWait();
  } else if (G.state === 'laser') { // beam on, can still aim
    const w = weapon();
    if (cur.dead) { G.beam = null; return toWait(); }
    const ud = (key('ArrowUp') || key('w') ? 1 : 0) - (key('ArrowDown') || key('s') ? 1 : 0);
    cur.aim = ((cur.aim + ud * CFG.aimSpeed * dt) % 360 + 360) % 360;
    G.beam = laserRay(cur, w.range);
    if (G.beam.car) G.beam.car.hp -= w.dps * dt * G.beam.T; // air ate part of it
    G.lt -= dt;
    if (G.lt <= 0) { G.beam = null; G.rt = CFG.retreat; toWait(); }
  } else if (G.state === 'fly') {
    if (G.tap) { G.tap = false; for (const s of myShots()) { if (s.w.sat) { if (s.bombs > 0) dropBomb(s); } else tapShot(s); } } // sat just launched: Space = bomb too
    Ents.shots = Ents.shots.filter(s => !s.dead);
    G.ft += dt;
    const bs = myShots().filter(s => s.w.build);
    if (bs.length) { // builder: Up/Down steer the beam, Space up / too far = stop
      const ud = (key('ArrowUp') || key('w') ? 1 : 0) - (key('ArrowDown') || key('s') ? 1 : 0);
      cur.aim = ((cur.aim + ud * CFG.aimSpeed * dt) % 360 + 360) % 360;
      const d = aimDir(cur);
      for (const s of bs) {
        s.vx = d.x * s.w.speed; s.vy = d.y * s.w.speed;
        if (!key(' ') || cur.dead || Math.hypot(s.x - cur.x, s.y - cur.y) > s.w.range) s.dead = true;
      }
    }
    for (const s of myShots()) if (s.w.drill && (!key(' ') || cur.dead)) s.dead = true; // drill: bores only while Space held
    if (G.keep) { // tool in action: turn clock runs, then aim again
      G.t -= dt;
      if (G.t <= 0) toWait();
      else if (!myShots().length) { G.state = 'aim'; G.keep = false; G.hold = true; G.power = 0; G.charging = false; }
    }
    else if (!myShots().length) toWait();
    else if (myShots().some(s => s.w.sat)) { G.t -= dt; if (G.t <= 0) toWait(); } // satellite: steer till turn time ends (Enter = done)
    else if (G.ft > CFG.flyWait) toWait(); // timeout: shots fly on
  }
}

let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame); // first: an error below must not stop the game loop
  try { frame2(now); } catch (e) { if (!frame.err) console.error(e); frame.err = e; } // log once
}
function frame2(now) {
  Net.frame(now, now - last);
  Fog.step();
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  const h = 1 / 120;
  if (Net.role === 'client') { acc = 0; Net.tick(now); sndLoops(); } // client: host simulates, snapshots arrive
  Bot.until = performance.now() + CFG.botMs; // all bots together think this long per frame (real time: many think at once)
  while (acc >= h) { update(h); acc -= h; }
  if (Net.role === 'host' && G.state !== 'menu' && now - Net.sent >= Net.RATE) { Net.sent = now; Net.snap(); }
  if (Net.role === 'host' && G.state !== 'menu' && now - (Net.spT || 0) >= CFG.spore.sync * 1000) { Net.spT = now; const m = Spore.pack(); if (m) Net.send(m); } // spores: changed cells 2x per s
  Spore.detect(Math.min(0.1, (now - (Spore.lt || now)) / 1000)); Spore.lt = now; // spores seen first time: banner here
  Snd.watch(); // hits, deaths, loops... from game state (all PCs)
  Render.draw();
}

// menu tooltips: hover a [data-tip] tipDelay s = tip shows. After one was shown, the next one entered
// within tipDelay s shows at once (tip mode); later = wait again.
const Tip = { el: document.getElementById('tip'), cur: null, shown: false, timer: 0, until: 0 };
function tipShow(b) {
  const t = Tip.el, r = b.getBoundingClientRect();
  t.textContent = b.dataset.tip; t.style.display = 'block'; Tip.shown = true;
  t.style.left = Math.max(4, Math.min(innerWidth - t.offsetWidth - 4, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px';
  t.style.top = (r.bottom + t.offsetHeight + 10 < innerHeight ? r.bottom + 6 : r.top - t.offsetHeight - 6) + 'px';
  void t.offsetWidth; t.style.opacity = 0.8; // fade in (css transition), see-through a bit
}
function tipGone() { // off the button (or it was rebuilt): hide, keep tip mode a while
  clearTimeout(Tip.timer); Tip.cur = null; Tip.el.style.display = 'none'; Tip.el.style.opacity = 0;
  if (Tip.shown) { Tip.until = performance.now() + CFG.tipDelay * 1000; Tip.shown = false; }
}
addEventListener('mouseover', e => {
  const b = e.target.closest ? e.target.closest('[data-tip]') : null;
  if (b === Tip.cur) return;
  tipGone();
  if (!b || !b.dataset.tip) return;
  Tip.cur = b;
  if (performance.now() < Tip.until) tipShow(b);
  else Tip.timer = setTimeout(() => tipShow(b), CFG.tipDelay * 1000);
});

Render.init(document.getElementById('cv'));
Chat.init();
document.getElementById('go').onclick = start;
showMenu();
requestAnimationFrame(frame);

// one star or black hole, away from all planets: past their tops + its own danger zone, where its pull on planets stays weak
function makeHazard(ps, kind) {
  const S = CFG.star, rr = r => r[0] + Math.random() * (r[1] - r[0]);
  const sm = (S.r[0] + S.r[1]) / 2, Mstar = S.gs * sm * sm, hole = kind ? kind === 'hole' : Math.random() < CFG.holeShare;
  const h = hole ? { hole: true, r: Math.round(rr(CFG.hole.r)), M: Mstar * CFG.hole.mass }
    : { star: true, r: Math.round(rr(S.r)) };
  if (!hole) h.M = S.gs * h.r * h.r;
  h.kr = hole ? h.r * CFG.hole.core : h.r + S.kill;
  h.reach = S.reachK * sm;
  h.seed = Math.random() * 1000;
  const clear = Math.max(hole ? h.r * 1.5 : h.r * S.heat, Math.sqrt(h.M / 110)) + 250; // pull on planet surface < ~110
  const top = p => p.r * Math.max(p.air, 1) + p.hill;
  for (let tries = 0; tries < 500; tries++) {
    const o = ps[Math.floor(Math.random() * ps.length)], a = Math.random() * 6.2832, d = (top(o) + clear) * (1 + Math.random() * 0.3);
    h.x = Math.round(o.x + Math.cos(a) * d); h.y = Math.round(o.y + Math.sin(a) * d);
    if (ps.every(q => Math.hypot(q.x - h.x, q.y - h.y) >= top(q) + clear)) break;
  }
  return [h];
}

// random planet mix. 2+ planets: maybe one gas giant. Placed apart by size (small, medium) or by reach (large)
function makePlanets(n, uni) {
  const large = uni === 'large';
  const kinds = [];
  for (let i = 0; i < n; i++) kinds.push(CFG.rockyTypes[Math.floor(Math.random() * CFG.rockyTypes.length)]);
  if (n > 1 && Math.random() < CFG.gasChance) kinds[1 + Math.floor(Math.random() * (n - 1))] = 'gas';
  const ps = kinds.map(kind => {
    const t = CFG.planetTypes[kind], r = Math.round(t.r[0] + Math.random() * (t.r[1] - t.r[0]));
    return { ...t, kind, r, fo: 2, reach: Math.round(r * t.reachK), hill: Math.round(r * 0.055), x: 0, y: 0 };
  });
  if (Math.random() < CFG.microChance) { // micro planets: small moons, added last so homes stay on the big ones
    const [a, b] = CFG.microCount, t = CFG.planetTypes.moon, K = CFG.microK;
    for (let m = a + Math.floor(Math.random() * (b - a + 1)); m > 0; m--) {
      const r = Math.round(K * (t.r[0] + Math.random() * (t.r[1] - t.r[0])));
      ps.push({ ...t, kind: 'moon', micro: true, r, gs: t.gs, fo: 2, reach: Math.round(r * t.reachK), hill: Math.round(r * 0.055), x: 0, y: 0 });
    }
  }
  n = ps.length;
  const top = p => p.r * Math.max(p.air, 1) + p.hill;
  const need = (a, b) => large ? Math.max(a.reach, b.reach) + 300 : top(a) + top(b) + CFG.universe[uni];
  for (let i = 1; i < n; i++) {
    const p = ps[i];
    for (let tries = 0; tries < 500; tries++) {
      const o = ps[Math.floor(Math.random() * i)], a = Math.random() * 6.2832, d = need(p, o) * (1 + Math.random() * 0.25);
      p.x = Math.round(o.x + Math.cos(a) * d); p.y = Math.round(o.y + Math.sin(a) * d);
      if (ps.slice(0, i).every(q => Math.hypot(q.x - p.x, q.y - p.y) >= need(p, q))) break;
    }
  }
  return ps;
}

