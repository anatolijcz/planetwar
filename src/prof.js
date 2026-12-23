// F4 profiler: rough look at where frame time goes, and network traffic. Not for tuning, just to see the insides.
// Wraps existing functions (no change to them), measures own time (nested ones subtracted), only while on.
// Panel: bars = avg / max ms per stage over the last N frames, time chart = stacked ms per frame, net chart = kB/s per 0.25 s.
const Prof = {
  on: false, N: 240, fr: [], cur: null, st: [], io: [], ioT: 0,
  S: [['sim', '#6af', 'game physics step (all 1/120 s steps this frame)'], ['bots', '#fc3', 'bot thinking + flight plans'], ['fog', '#a7f', 'fog of war: sight, tiles, memory'],
    ['net', '#4d8', 'snapshot build / apply, messages'], ['sound', '#f8a', 'sounds from game state'], ['render', '#f64', 'drawing the frame']],
  toggle() { this.on = !this.on; this.fr = []; this.io = []; this.st = []; this.cur = null; },
  a(k) { this.st.push([k, performance.now(), 0]); },
  b() { const e = this.st.pop(); if (!e) return; const d = performance.now() - e[1]; this.cur[e[0]] = (this.cur[e[0]] || 0) + d - e[2]; if (this.st.length) this.st[this.st.length - 1][2] += d; },
  // wrap obj[name] (or global function) so its time goes to stage k
  wrap(o, name, k) {
    const f = o[name], P = this;
    o[name] = function () { if (!P.on || !P.cur) return f.apply(this, arguments); P.a(k); try { return f.apply(this, arguments); } finally { P.b(); } };
  },
  // frame start: close the last frame, open a new one
  frame(now) {
    if (this.cur) { this.cur.dt = now - this.cur.t; this.fr.push(this.cur); if (this.fr.length > this.N) this.fr.shift(); }
    this.cur = { t: now, steps: 0 }; this.st = [];
  },
  // bytes over the wire: 'r' got, 's' sent. Buckets of 0.25 s, last 30 s
  net(dir, n) {
    if (!this.on) return;
    const t = Math.floor(performance.now() / 250);
    let b = this.io[this.io.length - 1];
    if (!b || b.t !== t) { b = { t, r: 0, s: 0, rn: 0, sn: 0 }; this.io.push(b); if (this.io.length > 120) this.io.shift(); }
    b[dir] += n; b[dir + 'n']++;
  },
  draw() {
    if (!this.on) return;
    const c = Render.cx, W = c.canvas.width, F = this.fr, S = this.S, pw = 440, x0 = W - pw - 12, y0 = 100;
    const avg = {}, mx = {}; let dt = 0, steps = 0;
    for (const f of F) { dt += f.dt; steps += f.steps; for (const [k] of S) { const v = f[k] || 0; avg[k] = (avg[k] || 0) + v; mx[k] = Math.max(mx[k] || 0, v); } }
    const n = Math.max(1, F.length); dt /= n;
    c.save(); c.font = '12px monospace'; c.textAlign = 'left';
    c.fillStyle = 'rgba(5,8,18,0.82)'; c.fillRect(x0 - 8, y0 - 18, pw + 16, 392);
    c.fillStyle = '#ccd'; c.fillText(`F4 profile  ${Net.role === 'off' ? 'single PC' : Net.role}  fps ${dt ? (1000 / dt).toFixed(0) : '-'}  frame ${dt.toFixed(1)} ms  sim steps/frame ${(steps / n).toFixed(1)}`, x0, y0);
    // bars: avg ms per stage, max as thin mark
    let y = y0 + 16, sum = 0;
    const bx = x0 + 60, bs = 40; // px per ms
    for (const [k, col, tip] of S) {
      const a = (avg[k] || 0) / n; sum += a;
      c.fillStyle = col; c.fillText(k, x0, y + 9); c.fillRect(bx, y, Math.min(200, a * bs), 10);
      c.fillRect(bx + Math.min(200, mx[k] * bs), y - 1, 2, 12);
      c.fillStyle = '#99a'; c.fillText(`${a.toFixed(2)} / ${(mx[k] || 0).toFixed(1)} ms`, bx + 206, y + 9);
      y += 15;
    }
    c.fillStyle = '#556'; c.fillText(`rest (browser, waiting for screen) ${Math.max(0, dt - sum).toFixed(1)} ms   bar avg, mark max`, x0, y + 9); y += 20;
    // time chart: stacked ms per frame, grey dot = whole frame
    const ch = 90, ms = 34, fw = pw / this.N;
    c.strokeStyle = '#334'; c.strokeRect(x0, y, pw, ch);
    c.fillStyle = '#445'; c.fillRect(x0, y + ch - 16.7 / ms * ch, pw, 1); c.fillText('16.7 ms', x0 + 2, y + ch - 16.7 / ms * ch - 3);
    F.forEach((f, i) => {
      let h = 0; const fx = x0 + i * fw;
      for (const [k, col] of S) { const v = (f[k] || 0) / ms * ch; if (v > 0) { c.fillStyle = col; c.fillRect(fx, y + ch - h - v, Math.max(1, fw), v); h += v; } }
      c.fillStyle = '#889'; c.fillRect(fx, y + ch - Math.min(ch, f.dt / ms * ch), Math.max(1, fw), 1);
    });
    y += ch + 14;
    c.fillStyle = '#99a'; c.fillText(`last ${F.length} frames, ms per frame (0..${ms})`, x0, y); y += 16;
    // net chart: kB/s in 0.25 s buckets, last 30 s
    const io = this.io, nh = 80, now = Math.floor(performance.now() / 250);
    const kbs = b => (b * 4) / 1024, top = Math.max(1, ...io.map(b => Math.max(kbs(b.r), kbs(b.s))));
    c.strokeStyle = '#334'; c.strokeRect(x0, y, pw, nh);
    const bw = pw / 120; // bucket slot: recv left half, sent right half (no bucket = nothing moved)
    for (const b of io) { const px = x0 + pw - (now - b.t + 1) * bw, hr = kbs(b.r) / top * nh, hs = kbs(b.s) / top * nh; c.fillStyle = '#4d8'; c.fillRect(px, y + nh - hr, bw / 2, hr); c.fillStyle = '#fa4'; c.fillRect(px + bw / 2, y + nh - hs, bw / 2, hs); }
    const last = io.filter(b => now - b.t < 4), sec = Math.max(1, last.length) / 4, tot = (k) => last.reduce((a, b) => a + b[k], 0);
    y += nh + 14;
    c.fillStyle = '#4d8'; c.fillText(`recv ${(tot('r') / sec / 1024).toFixed(1)} kB/s ${(tot('rn') / sec).toFixed(0)} msg/s`, x0, y);
    c.fillStyle = '#fa4'; c.fillText(`sent ${(tot('s') / sec / 1024).toFixed(1)} kB/s ${(tot('sn') / sec).toFixed(0)} msg/s`, x0 + 200, y);
    c.fillStyle = '#99a'; c.fillText(Net.role === 'off' ? 'network: off (single PC, no traffic)' : `network, last 30 s, top ${top.toFixed(1)} kB/s`, x0, y + 16);
    c.restore();
  },
};
// hooks: frame + stages. Global functions are window properties, so callers pick up the wrapped ones
(() => {
  const P = Prof, f2 = window.frame2, up = window.update;
  window.frame2 = function (now) { if (P.on) P.frame(now); return f2(now); };
  window.update = function (dt) { if (P.on && P.cur) P.cur.steps++; return up(dt); };
  P.wrap(window, 'update', 'sim');
  P.wrap(Bot, 'step', 'bots'); P.wrap(Bot, 'beam', 'bots');
  P.wrap(Fog, 'step', 'fog');
  P.wrap(Net, 'tick', 'net'); P.wrap(Net, 'snap', 'net'); P.wrap(Net, 'handle', 'net');
  P.wrap(Snd, 'watch', 'sound'); P.wrap(window, 'sndLoops', 'sound');
  P.wrap(Render, 'draw', 'render');
  const rdw = Render.draw;
  Render.draw = function () { const r = rdw.apply(this, arguments); P.draw(); return r; }; // panel itself not timed
})();
