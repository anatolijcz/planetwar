// Synth sounds, WebAudio only, no files. Off by default; choice kept in localStorage.
// Two bricks: tone (oscillator with pitch slide) and noise (white noise through low-pass), both with fade.
const Snd = {
  on: localStorage.getItem('pw.sound') === '1',
  ac: null, noiseBuf: null, loops: {},

  toggle() {
    this.on = !this.on;
    localStorage.setItem('pw.sound', this.on ? '1' : '0');
    if (this.on) { this.init(); this.tone(660, 880, 0.08, 0.2, 'square'); }
    else for (const k in this.loops) this.loop(k, false);
  },

  init() { // browser lets audio start only after a click/key
    if (!this.ac) {
      this.ac = new AudioContext();
      const n = this.ac.sampleRate * 2, b = this.ac.createBuffer(1, n, this.ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.out = this.ac.createGain(); this.out.gain.value = 0.5; this.out.connect(this.ac.destination);
    }
    if (this.ac.state === 'suspended') this.ac.resume();
  },

  ok() { return this.on && this.ac; },

  // loudness by distance from camera center (screen px). far = quiet
  at(x, y) {
    const c = Render.cam, d = Math.hypot(x - c.x, y - c.y) * c.z;
    return 1 / (1 + d / 500);
  },

  // pitch slide f0 -> f1 over len s
  tone(f0, f1, len, vol, type = 'sine') {
    if (!this.ok() || vol < 0.01) return;
    const a = this.ac, t = a.currentTime, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + len + 0.05);
  },

  // noise burst, low-pass cut slides f0 -> f1
  noise(f0, f1, len, vol, attack = 0.005) {
    if (!this.ok() || vol < 0.01) return;
    const a = this.ac, t = a.currentTime, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + len + 0.05);
  },

  // held sounds (lift engine, charge whine): on = keep running, set level/pitch each frame
  loop(name, on, vol = 0.2, freq = 400) {
    let l = this.loops[name];
    if (!on || !this.ok()) { if (l) { l.g.gain.setTargetAtTime(0, this.ac.currentTime, 0.03); l.src.stop(this.ac.currentTime + 0.2); delete this.loops[name]; } return; }
    const a = this.ac;
    if (!l) {
      const g = a.createGain(); g.gain.value = 0; g.connect(this.out);
      let src, f = null;
      if (name === 'lift') { // rumbly noise
        src = a.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
        f = a.createBiquadFilter(); f.type = 'lowpass'; src.connect(f); f.connect(g);
      } else { src = a.createOscillator(); src.type = 'triangle'; src.connect(g); }
      src.start();
      l = this.loops[name] = { src, g, f };
    }
    l.g.gain.setTargetAtTime(vol, a.currentTime, 0.03);
    if (l.f) l.f.frequency.setTargetAtTime(freq, a.currentTime, 0.03);
    else l.src.frequency.setTargetAtTime(freq, a.currentTime, 0.03);
  },

  // ---- game sounds ----
  shot(w, x, y) {
    const v = this.at(x, y);
    if (w.laser) this.tone(1400, 700, w.time, 0.15 * v, 'sawtooth');
    else if (w.pellets) { this.noise(6000, 800, 0.25, 0.6 * v); this.tone(160, 50, 0.2, 0.4 * v); }
    else if (w.sat) this.tone(300, 900, 0.5, 0.25 * v, 'square');
    else { this.tone(180, 60, 0.15, 0.5 * v); this.noise(2500, 300, 0.12, 0.3 * v); }
  },
  boom(blast, x, y, emp) {
    const v = this.at(x, y), k = Math.min(2, blast / 40);
    if (emp) { this.tone(2000, 80, 0.5, 0.3 * v, 'sawtooth'); return; }
    if (blast < 5) { this.tone(900, 400, 0.04, 0.1 * v); return; } // pellet tick
    this.noise(1800 / (0.5 + k), 60, 0.25 + 0.5 * k, Math.min(1, 0.4 + 0.35 * k) * v);
    this.tone(90 / (0.6 + k * 0.4), 30, 0.2 + 0.3 * k, 0.5 * v);
  },
  bounce(x, y) { this.tone(500, 250, 0.08, 0.3 * this.at(x, y), 'square'); },
  beep(x, y) { this.tone(1200, 1200, 0.07, 0.25 * this.at(x, y), 'square'); },
  pop(x, y) { this.noise(3000, 1500, 0.1, 0.3 * this.at(x, y)); },     // chute
  split(x, y) { this.tone(700, 1100, 0.07, 0.3 * this.at(x, y), 'square'); },
  rumble(len, vol) { this.noise(160, 40, len, vol, 0.3); },          // quake, volcano
  erupt(x, y) { const v = this.at(x, y); this.rumble(1.6, 0.7 * v); this.noise(900, 120, 0.6, 0.4 * v); },
  gush(x, y) { const v = this.at(x, y); this.noise(5000, 1500, 1.8, 0.35 * v, 0.15); this.rumble(0.8, 0.3 * v); }, // geyser hiss
  turn() { this.tone(520, 520, 0.08, 0.12); setTimeout(() => this.tone(780, 780, 0.12, 0.12), 90); },
  click() { this.tone(1500, 1000, 0.03, 0.12, 'square'); },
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
