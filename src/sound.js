// Synth sounds, WebAudio only, no files. Off by default; choice kept in localStorage.
// Two bricks: tone (oscillator with pitch slide) and noise (white noise through low-pass), both with fade.
// World sounds get p = pos(x, y): quieter + duller far away (muffled more when fog hides it), panned left/right
// by screen side, pitch jittered +-5 % (no machine gun). Same sound limited to a few at once. Compressor on the
// output: many booms at once = loud, not crackling. watch() (every frame, all PCs) adds sounds from game state:
// hits, deaths, mine arming, game over jingle, turn end ticks, rocket / drill / meteor loops, fire crackle. (Lava: silent, a constant hiss got tiring.)
const Snd = {
  on: localStorage.getItem('pw.sound') === '1',
  ac: null, noiseBuf: null, loops: {}, busy: {}, voices: [], w: {},

  toggle() {
    this.on = !this.on;
    localStorage.setItem('pw.sound', this.on ? '1' : '0');
    if (this.on) { this.init(); this.tone(660, 880, 0.08, 0.2, 'square'); }
    else this.hush();
  },
  hush() { for (const k in this.loops) this.loop(k, false); },

  init() { // browser lets audio start only after a click/key
    if (!this.ac) {
      this.ac = new AudioContext();
      const n = this.ac.sampleRate * 2, b = this.ac.createBuffer(1, n, this.ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      const c = this.ac.createDynamicsCompressor(); // pile of booms: squeeze, no clipping
      c.threshold.value = -18; c.knee.value = 12; c.ratio.value = 6; c.attack.value = 0.003; c.release.value = 0.25;
      c.connect(this.ac.destination);
      this.out = this.ac.createGain(); this.out.gain.value = 0.5; this.out.connect(c);
    }
    if (this.ac.state === 'suspended') this.ac.resume();
  },

  ok() { return this.on && this.ac; },

  // loudness by distance from camera center (screen px). far = quiet
  at(x, y) {
    const c = Render.cam, d = Math.hypot(x - c.x, y - c.y) * c.z;
    return 1 / (1 + d / 500);
  },
  // where a world sound plays: v = loudness, pan -1..1 (screen side), cut = low-pass Hz (far / unseen = dull)
  pos(x, y) {
    const c = Render.cam, d = Math.hypot(x - c.x, y - c.y) * c.z;
    let v = 1 / (1 + d / 500), cut = Math.max(700, 22000 / (1 + d / 350));
    if (typeof Fog !== 'undefined' && !Fog.see(x, y)) { v *= 0.6; cut = Math.min(cut, 500); } // behind fog: muffled
    return { v, cut, pan: Math.max(-0.85, Math.min(0.85, (x - c.x) * c.z / (innerWidth / 2) * 0.85)) };
  },
  // same sound at most n at once (k = name), all sounds at most 40
  lim(k, n, len) {
    if (!this.ok()) return false;
    const t = this.ac.currentTime, b = (this.busy[k] || []).filter(e => e > t);
    this.voices = this.voices.filter(e => e > t);
    if (b.length >= n || this.voices.length >= 40) { this.busy[k] = b; return false; }
    b.push(t + len); this.busy[k] = b; return true;
  },
  // end of a sound chain: (low-pass) -> pan -> out
  tail(g, p) {
    const a = this.ac; let n = g;
    if (p && p.cut < 18000) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.cut; n.connect(f); n = f; }
    if (p && p.pan) { const s = a.createStereoPanner(); s.pan.value = p.pan; n.connect(s); n = s; }
    n.connect(this.out);
  },
  jit() { return 1 + (Math.random() - 0.5) * 0.1; },

  // pitch slide f0 -> f1 over len s. p (world spot) = muffle, pan, pitch jitter; no p = UI sound, exact
  tone(f0, f1, len, vol, type = 'sine', p, dly = 0) {
    if (!this.ok()) return;
    if (p) { vol *= p.v; const j = this.jit(); f0 *= j; f1 *= j; }
    if (vol < 0.01) return;
    const a = this.ac, t = a.currentTime + dly, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); this.tail(g, p); o.start(t); o.stop(t + len + 0.05); this.voices.push(t + len);
  },

  // noise burst, low-pass cut slides f0 -> f1
  noise(f0, f1, len, vol, attack = 0.005, p) {
    if (!this.ok()) return;
    if (p) { vol *= p.v; const j = this.jit(); f0 *= j; f1 *= j; }
    if (vol < 0.01) return;
    const a = this.ac, t = a.currentTime, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f); f.connect(g); this.tail(g, p); s.start(t, Math.random()); s.stop(t + len + 0.05); this.voices.push(t + len);
  },

  // held sounds: on = keep running, set level/pitch(filter)/pan each frame.
  // lift = rumbly noise, rocket = whoosh, meteor = whistling rush, drill = heavy grind (noise + low saw, chunky), else tone
  loop(name, on, vol = 0.2, freq = 400, pan = 0) {
    let l = this.loops[name];
    if (!on || !this.ok() || vol < 0.005) { if (l) { const t = this.ac.currentTime; l.g.gain.setTargetAtTime(0, t, 0.05); for (const s of l.src) s.stop(t + 0.3); delete this.loops[name]; } return; }
    const a = this.ac;
    if (!l) {
      const g = a.createGain(); g.gain.value = 0;
      const pn = a.createStereoPanner(); g.connect(pn); pn.connect(this.out);
      const src = [], nz = () => { const s = a.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; src.push(s); return s; };
      let f = null, o = null;
      if (name === 'tone' || name === 'charge') { o = a.createOscillator(); o.type = 'triangle'; o.connect(g); src.push(o); }
      else {
        f = a.createBiquadFilter(); f.type = { rocket: 'bandpass', meteor: 'bandpass' }[name] || 'lowpass';
        if (name === 'meteor') f.Q.value = 4;
        nz().connect(f); f.connect(g);
        if (name === 'drill') { // deep saw growl, amplitude shaken by a slow uneven LFO = chunks of rock
          const s = a.createOscillator(), sf = a.createBiquadFilter(), sg = a.createGain(), m = a.createOscillator(), mg = a.createGain();
          s.type = 'sawtooth'; s.frequency.value = 38; sf.type = 'lowpass'; sf.frequency.value = 220; sg.gain.value = 0.7;
          m.type = 'square'; m.frequency.value = 7; mg.gain.value = 0.35; m.connect(mg); mg.connect(sg.gain);
          s.connect(sf); sf.connect(sg); sg.connect(g); src.push(s, m); o = s;
        }
      }
      for (const s of src) s.start(0, s.buffer ? Math.random() : undefined);
      l = this.loops[name] = { src, g, f, o, pn };
    }
    const t = a.currentTime;
    l.g.gain.setTargetAtTime(vol, t, 0.05); l.pn.pan.setTargetAtTime(pan, t, 0.05);
    if (l.f) l.f.frequency.setTargetAtTime(freq, t, 0.05);
    else if (l.o) l.o.frequency.setTargetAtTime(freq, t, 0.03);
  },

  // ---- game sounds (host sends these by name to clients, see net.js) ----
  shot(w, x, y) {
    const p = this.pos(x, y);
    if (w.laser) this.tone(1400, 700, w.time, 0.15, 'sawtooth', p);
    else if (w.pellets) { this.noise(6000, 800, 0.25, 0.6, 0.005, p); this.tone(160, 50, 0.2, 0.4, 'sine', p); }
    else if (w.sat) this.tone(300, 900, 0.5, 0.25, 'square', p);
    else if (w.blast >= 70 && !w.thrust) { this.tone(110, 35, 0.3, 0.6, 'sine', p); this.noise(1400, 150, 0.22, 0.35, 0.005, p); } // Heavy: deeper thump
    else { this.tone(180, 60, 0.15, 0.5, 'sine', p); this.noise(2500, 300, 0.12, 0.3, 0.005, p); }
  },
  boom(blast, x, y, emp) {
    const p = this.pos(x, y), k = Math.min(2, blast / 40);
    if (emp) { this.tone(2000, 80, 0.5, 0.3, 'sawtooth', p); return; }
    if (blast < 5) { if (this.lim('tick', 3, 0.04)) this.tone(900, 400, 0.04, 0.1, 'sine', p); return; } // pellet tick
    if (!this.lim('boom', 6, 0.3 + 0.5 * k)) return;
    this.noise(1800 / (0.5 + k), 60, 0.25 + 0.5 * k, Math.min(1, 0.4 + 0.35 * k), 0.005, p);
    this.tone(90 / (0.6 + k * 0.4), 30, 0.2 + 0.3 * k, 0.5, 'sine', p);
  },
  bounce(x, y) { if (this.lim('bounce', 4, 0.08)) this.tone(500, 250, 0.08, 0.3, 'square', this.pos(x, y)); },
  beep(x, y) { if (this.lim('beep', 4, 0.07)) this.tone(1200, 1200, 0.07, 0.25, 'square', this.pos(x, y)); },
  pop(x, y) { this.noise(3000, 1500, 0.1, 0.3, 0.005, this.pos(x, y)); },     // chute
  split(x, y) { if (this.lim('split', 4, 0.07)) this.tone(700, 1100, 0.07, 0.3, 'square', this.pos(x, y)); },
  rum(len, vol, p) { this.noise(160, 40, len, vol, 0.3, p); },
  rumble(len, vol, x, y) { this.rum(len, vol, x === undefined ? null : this.pos(x, y)); }, // quake (everywhere), falling rock (at x, y)
  erupt(x, y) { const p = this.pos(x, y); this.rum(1.6, 0.7, p); this.noise(900, 120, 0.6, 0.4, 0.005, p); },
  gush(x, y) { const p = this.pos(x, y); this.noise(5000, 1500, 1.8, 0.35, 0.15, p); this.rum(0.8, 0.3, p); }, // geyser hiss
  turn() { this.tone(520, 520, 0.08, 0.12); setTimeout(() => this.tone(780, 780, 0.12, 0.12), 90); },
  click() { this.tone(1500, 1000, 0.03, 0.12, 'square'); },
  hit(x, y, d) { // car hurt: thud + short buzz, harder hit = louder
    if (!this.lim('hit', 4, 0.15)) return;
    const p = this.pos(x, y), k = Math.min(1, 0.35 + d / 50);
    this.tone(150, 55, 0.14, 0.5 * k, 'square', p); this.noise(1600, 200, 0.09, 0.3 * k, 0.003, p);
  },
  dead(x, y) { const p = this.pos(x, y); [523, 392, 262, 131].forEach((f, i) => this.tone(f, f * 0.94, 0.11, 0.18, 'square', p, i * 0.08)); }, // car gone: falling notes
  arm(x, y) { if (this.lim('arm', 2, 0.1)) { const p = this.pos(x, y); this.tone(1800, 1800, 0.025, 0.12, 'square', p); this.tone(2400, 2400, 0.03, 0.1, 'square', p, 0.06); } }, // mine armed: click-click
  crackle(x, y, k) { if (this.lim('crk', 4, 0.05)) this.noise(5000, 1800, 0.02 + Math.random() * 0.03, (0.1 + Math.random() * 0.15) * k, 0.002, this.pos(x, y)); },
  jingle(win) { // game over: up = we won, down = we lost
    const N = win ? [523, 659, 784, 1047] : [440, 370, 311, 220];
    N.forEach((f, i) => this.tone(f, f, i === 3 ? 0.4 : 0.14, 0.14, 'square', null, i * 0.13));
  },
  tick(last) { this.tone(last ? 1250 : 1000, last ? 1250 : 1000, 0.03, 0.035, 'sine'); }, // turn ends soon: soft

  // every frame, all PCs (client sees state through snapshots): sounds read from what the world does
  watch() {
    const W = this.w;
    if (!this.ok() || G.state === 'menu' || G.paused) { this.hush(); W.hp = null; W.over = G.state === 'over'; return; }
    const fog = typeof Fog !== 'undefined' && Fog.on() && !!Fog.my(); // my() empty for a moment while a new world builds
    // hits + deaths: hp per car id since last frame. Damage over time (fire, lava) is small per frame = silent
    const hp = W.hp || {};
    W.hp = {};
    for (const c of Ents.cars) {
      const h = c.dead ? -1 : c.hp, o = hp[c.id];
      W.hp[c.id] = h;
      if (o === undefined || o < 0) continue;
      const seen = !fog || Fog.carSeen(c);
      if (h < 0) { if (seen) this.dead(c.x, c.y); }
      else if (o - h >= 3 && seen) this.hit(c.x, c.y, o - h);
    }
    // mine armed
    const arm = Ents.mines.filter(m => m.fuse < 0 && m.t > m.w.arm);
    if (W.arm !== undefined && arm.length > W.arm) { const m = arm[arm.length - 1]; if (!fog || Fog.mineSeen(m)) this.arm(m.x, m.y); }
    W.arm = arm.length;
    // game over jingle: my side alive = win (several people on one PC: always the win one)
    if (G.state === 'over' && !W.over && Ents.cars.length) {
      const me = fog ? Fog.me : (Net.role !== 'off' ? G.side[CFG.teams.findIndex((t, i) => G.owners && G.owners[i] === Net.id)] : (G.bots && G.bots.filter(b => !b).length === 1 ? G.side[G.bots.findIndex(b => !b)] : undefined));
      this.jingle(me === undefined || Ents.cars.some(c => !c.dead && G.side[c.team] === me));
    }
    W.over = G.state === 'over';
    // last 5 s of my aim time: soft tick each second
    const mineTurn = G.state === 'aim' && G.cur && Net.mine(G.team) && !(G.bots && G.bots[G.team]);
    const s = mineTurn ? Math.ceil(G.t) : 0;
    if (s >= 1 && s <= 5 && s !== W.tick && W.tick !== undefined) this.tick(s === 1);
    W.tick = mineTurn ? s : undefined;
    // held: loudest one of each kind
    const best = (L, f) => { let b = null, bv = 0; for (const o of L) { if (!f(o) || (fog && !Fog.see(o.x, o.y))) continue; const v = this.at(o.x, o.y); if (v > bv) { bv = v; b = o; } } return b ? { o: b, v: bv, p: this.pos(b.x, b.y) } : null; };
    const r = best(Ents.shots, o => (o.w.thrust && o.age < o.w.burn) || o.bt > 0 || (o.w.cruise && o.age < o.w.burn));
    this.loop('rocket', !!r, r ? 0.18 * r.v : 0, 1100, r ? r.p.pan : 0);
    const d = best(Ents.shots, o => o.w.drill);
    this.loop('drill', !!d, d ? 0.5 * d.v : 0, d ? 260 + 140 * Math.random() : 300, d ? d.p.pan : 0);
    if (d && Math.random() < 0.12) this.noise(700, 90, 0.09, 0.35, 0.002, d.p); // rock chunk breaks
    const m = best(Ents.shots, o => o.w.meteor && o.burning);
    this.loop('meteor', !!m, m ? 0.25 * m.v : 0, m ? Math.min(3000, 300 + Math.hypot(m.o.vx, m.o.vy) * 2) : 800, m ? m.p.pan : 0);
    for (const f of Ents.fires) if (Math.random() < 0.025 && (!fog || Fog.see(f.x, f.y))) this.crackle(f.x, f.y, 0.25); // fire: 25 % loud, was tiring
  },
};

// speaker button top right, in menu and game. blur: Space must not press it again
function sndBtn() { const b = document.getElementById('snd'); b.textContent = Snd.on ? '\u{1F50A}' : '\u{1F507}'; b.className = Snd.on ? '' : 'off'; }
addEventListener('load', () => {
  const b = document.getElementById('snd');
  b.onclick = () => { Snd.toggle(); sndBtn(); b.blur(); };
  sndBtn();
});
// sound was left on last time: start audio on first click/key (browser rule)
for (const ev of ['keydown', 'mousedown']) addEventListener(ev, () => { if (Snd.on) Snd.init(); }, true);
