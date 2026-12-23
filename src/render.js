// Camera, drawing, HUD. Caveman simple.
const Render = {
  cv: null, cx: null, cam: { x: 0, y: 0, z: 0.4 }, follow: true, stars: [], drag: null,

  init(cv) {
    this.cv = cv; this.cx = cv.getContext('2d');
    for (let k = 0; k < 300; k++) { const sz = Math.random() * 1.5 + 0.3; this.stars.push([Math.random(), Math.random(), sz, 0.002 + 0.006 * Math.random() * sz]); } // [x, y, size, parallax: screen px per world u, bigger = a bit nearer]
    const fit = () => { cv.width = innerWidth; cv.height = innerHeight; };
    addEventListener('resize', fit); fit();
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('mousedown', e => {
      if (e.button) { this.drag = { x: e.clientX, y: e.clientY }; this.tw = null; } // pan stops F glide
      else if (this.barHit(e.clientX, e.clientY) >= 0) { // click weapon icon
        const i = this.barHit(e.clientX, e.clientY);
        pickWeapon(i);
      }
      else {
        const p = this.toWorld(e.clientX, e.clientY), car = carAt(p.x, p.y);
        if (car && G.cur && car.team === G.team && !weapon().home) pickCar(car); // own car = play it
        else setTarget(p); // LMB = Homing target
      }
    });
    addEventListener('mouseup', () => { this.drag = null; });
    addEventListener('mousemove', e => {
      if (!this.drag) return;
      this.cam.x -= (e.clientX - this.drag.x) / this.cam.z;
      this.cam.y -= (e.clientY - this.drag.y) / this.cam.z;
      this.drag = { x: e.clientX, y: e.clientY };
      this.follow = false;
    });
    // wheel sets target zoom; draw() glides there, cursor point stays put
    cv.addEventListener('wheel', e => {
      e.preventDefault(); this.tw = null;
      const dy = e.deltaMode ? e.deltaY * 33 : e.deltaY; // lines -> px
      this.zt = Math.min(4, Math.max(0.08, (this.zt || this.cam.z) * Math.exp(-dy * 0.0015)));
      this.za = { x: e.clientX, y: e.clientY };
    }, { passive: false });
  },

  // numpad +/- held: zk = +1 in / -1 out, zoom target moves smooth per frame around screen middle
  zoomHold() {
    if (!this.zk) { this.zl = 0; return; }
    const now = performance.now(), dt = this.zl ? Math.min(0.05, (now - this.zl) / 1000) : 1 / 60;
    this.zl = now; this.tw = null;
    this.zt = Math.min(4, Math.max(0.08, (this.zt || this.cam.z) * Math.exp(this.zk * CFG.zoomSpeed * dt)));
    this.za = { x: innerWidth / 2, y: innerHeight / 2 };
  },

  glideZoom() {
    const c = this.cam;
    if (!this.zt || Math.abs(Math.log(this.zt / c.z)) < 0.002) return;
    const a = this.toWorld(this.za.x, this.za.y);
    c.z *= Math.pow(this.zt / c.z, 0.2);
    const b = this.toWorld(this.za.x, this.za.y);
    c.x += a.x - b.x; c.y += a.y - b.y;
  },

  toWorld(sx, sy) {
    const c = this.cam;
    return { x: (sx - this.cv.width / 2) / c.z + c.x, y: (sy - this.cv.height / 2) / c.z + c.y };
  },

  // F steps back and forth (0 1 2 1 0 1 2...): 0 all known planets (1.3x their box, sun left out: it is huge and far), 1 my planet (3x its size), 2 my car (80x car width).
  // Smoothstep glide ~1 s; zoom glides in log space so it feels even
  viewTarget(vm) {
    const W = this.cv.width, H = this.cv.height, M = Math.min(W, H), car = G.cur;
    if (vm === 1 && car) {
      const p = nearestPlanet(car.x, car.y), R = p.r * Math.max(p.air, 1) + p.hill;
      return { x: p.x, y: p.y, z: M / (2 * 3 * R) }; // planet 3x its size on screen (room around)
    }
    if (vm === 2 && car) return { x: car.x, y: car.y, z: M / (80 * 20) * (typeof Pad !== 'undefined' && Pad.on ? 1.2 : 1) }; // car body = 20 u. touch: a bit closer (70 % of the area)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of [...World.planets.filter(q => Fog.known(q)), ...World.hazards.filter(h => !h.star && !Fog.on())]) { // fog: only what I know. No sun
      const R = p.r * Math.max(p.air || 1, 1); // air counts (gas giant)
      x0 = Math.min(x0, p.x - R); y0 = Math.min(y0, p.y - R);
      x1 = Math.max(x1, p.x + R); y1 = Math.max(y1, p.y + R);
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: Math.min(W / (1.3 * (x1 - x0)), H / (1.3 * (y1 - y0))) };
  },

  cycleView() {
    if (!G.cur) this.vm = 0;
    else { const v = this.vm || 0; if (v + (this.vd || 1) > 2 || v + (this.vd || 1) < 0) this.vd = -(this.vd || 1); this.vm = v + (this.vd || 1); } // ping-pong
    const c = this.cam;
    this.tw = { fx: c.x, fy: c.y, fz: c.z, t0: performance.now(), vm: this.vm };
    this.zt = 0; this.follow = false;
  },

  // glide step; car view keeps aiming at moving car
  tween() {
    const w = this.tw, c = this.cam, k0 = Math.min(1, (performance.now() - w.t0) / 1000), k = k0 * k0 * (3 - 2 * k0);
    const to = this.viewTarget(w.vm);
    c.x = w.fx + (to.x - w.fx) * k; c.y = w.fy + (to.y - w.fy) * k; c.z = w.fz * Math.pow(to.z / w.fz, k);
    if (k0 >= 1) { this.tw = null; this.follow = w.vm === 2; }
  },

  fitAll() { const t = this.viewTarget(0); this.cam.x = t.x; this.cam.y = t.y; this.cam.z = t.z; this.zt = 0; this.tw = null; this.vm = 0; },

  draw() {
    const c = this.cx, W = this.cv.width, H = this.cv.height, cam = this.cam;
    // follow shot or active car
    const t = this.ctlSat() || (G.state === 'fly' && myShots()[0]) || G.cur;
    this.zoomHold(); // held numpad +/- cancels a view glide
    if (this.tw) this.tween();
    else {
      if (this.follow && t) { cam.x += (t.x - cam.x) * 0.08; cam.y += (t.y - cam.y) * 0.08; }
      this.glideZoom();
    }

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#05060c'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#cfd6ff';
    for (const s of this.stars) { // very far: slide a little with camera (not zoom), wrap round screen
      const x = ((s[0] * W - cam.x * s[3]) % W + W) % W, y = ((s[1] * H - cam.y * s[3]) % H + H) % H;
      c.fillRect(x, y, s[2], s[2]);
    }

    const z = cam.z;
    const sh = this.shake > 0 ? 6 * this.shake : 0, sx = (Math.random() - 0.5) * sh, sy = (Math.random() - 0.5) * sh;
    c.setTransform(z, 0, 0, z, W / 2 - cam.x * z + sx, H / 2 - cam.y * z + sy);
    for (const h of World.hazards) if (h.hole && this.seen(h.x, h.y, h.r * 5)) { // black hole: starfield dims out to 5 r (under all else, a hint to spot it)
      const g = c.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r * 5);
      g.addColorStop(0, '#05060c'); g.addColorStop(0.35, '#05060c'); g.addColorStop(0.6, 'rgba(5,6,12,0.92)'); g.addColorStop(0.85, 'rgba(5,6,12,0.5)'); g.addColorStop(1, 'rgba(5,6,12,0)');
      c.fillStyle = g; c.beginPath(); c.arc(h.x, h.y, h.r * 5, 0, 7); c.fill();
    }
    for (const h of World.hazards) if (h.star && this.seen(h.x, h.y, h.r * 2.6)) this.drawStar(h);
    const fog = Fog.on();
    for (const p of World.planets) {
      if (fog && !Fog.known(p)) continue; // not found yet: nothing
      if (p.air) { // air glow: thicker air = stronger, gas giant also gets bands
        const top = p.r * (p.air + 0.1), a = 0.35 * Math.pow(p.dens, 0.35), rgb = p.glow.join(',');
        const g = c.createRadialGradient(p.x, p.y, p.r * 0.9, p.x, p.y, top);
        g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
        c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, top, 0, 7); c.fill();
        if (p.gas) {
          c.lineWidth = p.r * 0.12; c.strokeStyle = `rgba(${rgb},0.08)`;
          for (let b = 1.3; b < p.air; b += 0.35) { c.beginPath(); c.arc(p.x, p.y, p.r * b, 0, 7); c.stroke(); }
        }
      }
      c.imageSmoothingEnabled = z < 1;
      if (fog) Fog.drawPlanet(c, p); else c.drawImage(p.cv, p.ox, p.oy);
      if (p.spN) this.fluff(c, p, fog);
    }
    for (const f of Ents.falls) if (Fog.see(f.x, f.y)) c.drawImage(f.cv, f.x, f.y); // loose rock falling
    if (G.king >= 0 && G.state !== 'menu') { // gold planet: capture zone ring + label
      const p = World.planets[G.king], R = p.r + p.hill + 40;
      c.strokeStyle = 'rgba(255,200,50,0.8)'; c.lineWidth = 2.5 / z; c.setLineDash([16 / z, 10 / z]);
      c.beginPath(); c.arc(p.x, p.y, R, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#fc3'; c.font = (18 / z) + 'px monospace'; c.textAlign = 'center';
      c.fillText('KING', p.x, p.y - R - 8 / z); c.textAlign = 'left';
    }
    if (this.grav) { // gravity reach rings (Ctrl+Alt+Shift+W)
      c.lineWidth = 1.5 / z; c.setLineDash([12 / z, 10 / z]);
      for (const p of World.planets) {
        c.strokeStyle = `rgba(${p.crust.join(',')},0.7)`;
        c.beginPath(); c.arc(p.x, p.y, p.reach, 0, 7); c.stroke();
      }
      for (const h of World.hazards) if (h.star) { c.strokeStyle = 'rgba(255,220,120,0.7)'; c.beginPath(); c.arc(h.x, h.y, h.reach, 0, 7); c.stroke(); } // hole: no hint
      c.setLineDash([]);
    }
    for (const m of Ents.mothers) if (Fog.see(m.x, m.y)) this.mother(c, m);
    for (const b of Ents.beacons) { // pole against gravity, team flag, blinking light
      if (!Fog.beaconSeen(b)) continue;
      const g = World.grav(b.x, b.y), gl = Math.hypot(g.x, g.y) || 1, ux = -g.x / gl, uy = -g.y / gl, col = CFG.teams[b.team].col;
      c.strokeStyle = '#ccc'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x + ux * 16, b.y + uy * 16); c.stroke();
      c.fillStyle = col; c.beginPath(); c.moveTo(b.x + ux * 16, b.y + uy * 16); c.lineTo(b.x + ux * 10, b.y + uy * 10);
      c.lineTo(b.x + ux * 13 - uy * 8, b.y + uy * 13 + ux * 8); c.fill();
      if (Math.floor(performance.now() / 400) % 2) { c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x + ux * 17, b.y + uy * 17, 1.8, 0, 7); c.fill(); }
      const s = 1 / this.cam.z; // far zoom: marker ring so it is findable
      if (s > 1.5) { c.strokeStyle = col; c.lineWidth = s; c.beginPath(); c.arc(b.x, b.y, 6 * s, 0, 7); c.stroke(); }
    }
    this.drawOre();
    if (fog) this.ghosts();
    for (const car of Ents.cars) if (!car.dead && Fog.carSeen(car)) this.drawCar(car);
    for (const a of G.acts) if (a.state === 'aim' && a.cur && !a.cur.dead && Fog.carSeen(a.cur)) this.drawAim(a.cur); // all who play now
    for (const s of Ents.shots) if (!fog || (CFG.teams[s.team] && G.side[s.team] === Fog.me) || Fog.see(s.x, s.y)) this.drawShot(s);
    for (const l of Ents.lights) if (!l.radar && (!fog || l.side === Fog.me || Fog.see(l.x, l.y))) { // star shell light: soft glow, fades out
      const f = Math.max(0, 1 - (G.gt - l.b) / l.life), g = c.createRadialGradient(l.x, l.y, 0, l.x, l.y, 60);
      g.addColorStop(0, `rgba(255,250,210,${0.9 * f})`); g.addColorStop(1, 'rgba(255,250,210,0)');
      c.fillStyle = g; c.beginPath(); c.arc(l.x, l.y, 60, 0, 7); c.fill();
    }
    if (CFG.showPath && G.charging && G.cur && weapon().sat) { // charging: dotted path at current power
      const pts = predictShot(G.cur, G.power, weapon());
      c.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < pts.length; i += 2) c.fillRect(pts[i] - 1.5 / z, pts[i + 1] - 1.5 / z, 3 / z, 3 / z);
    }
    const os = this.ctlSat();
    if (os) { // predicted path, all planets pull
      const pts = predictOrbit(os);
      c.strokeStyle = 'rgba(160,220,255,0.6)'; c.lineWidth = 1.2 / z; c.setLineDash([8 / z, 8 / z]);
      c.beginPath(); c.moveTo(os.x, os.y);
      for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
      c.stroke(); c.setLineDash([]);
    }
    for (const a of G.acts) if (a.beam) { // laser: glow + core
      const b = a.beam;
      if (!Fog.see(b.x0, b.y0) && !Fog.see(b.x, b.y)) continue;
      c.lineCap = 'round';
      const P = [b.x0, b.y0, 1, ...(b.seg || []), b.x, b.y, b.T == null ? 1 : b.T]; // fades with energy left (air)
      const L = Math.hypot(b.x - b.x0, b.y - b.y0) || 1, glow = c.createLinearGradient(b.x0, b.y0, b.x, b.y), core = c.createLinearGradient(b.x0, b.y0, b.x, b.y);
      for (let i = 0; i < P.length; i += 3) { // one stroke, fade as gradient: no overlap dots at segment joints
        const T = Math.max(0.08, P[i + 2]), f = Math.min(1, Math.hypot(P[i] - b.x0, P[i + 1] - b.y0) / L);
        glow.addColorStop(f, `rgba(255,60,60,${0.35 * T})`); core.addColorStop(f, `rgba(255,221,221,${T})`);
      }
      c.beginPath(); c.moveTo(b.x0, b.y0); c.lineTo(b.x, b.y);
      c.strokeStyle = glow; c.lineWidth = 5 / z; c.stroke();
      c.strokeStyle = core; c.lineWidth = 1.5 / z; c.stroke();
      c.fillStyle = `rgba(255,255,255,${Math.max(0.15, b.T == null ? 1 : b.T)})`; c.beginPath(); c.arc(b.x, b.y, 3 / z, 0, 7); c.fill();
    }
    const now = performance.now();
    for (const l of Ents.lava) { // lava spot: glowing blob, cools dark red near end
      if (!Fog.see(l.x, l.y)) continue;
      const hot = Math.min(1, (l.life - (G.gt - l.b)) / 8), k = hash(Math.floor(now / 120), l.x | 0);
      c.fillStyle = `rgba(${120 + 135 * hot | 0},${(30 + 90 * hot * k) | 0},10,0.95)`;
      c.beginPath(); c.arc(l.x, l.y, (4 + k) * l.sz, 0, 7); c.fill();
      if (hot > 0.5) { c.fillStyle = '#ffd060'; c.beginPath(); c.arc(l.x, l.y, 1.6 * l.sz, 0, 7); c.fill(); }
    }
    c.fillStyle = '#ffb030';
    for (const f of Ents.flows) if (f.x !== undefined && Fog.see(f.x, f.y)) { c.beginPath(); c.arc(f.x, f.y, 4, 0, 7); c.fill(); }
    for (const f of Ents.fires) { // flickering flame, shrinks near end
      if (!Fog.see(f.x, f.y)) continue;
      const life = Math.min(1, (CFG.fireLife - (G.gt - f.b)) / 5), k = hash(Math.floor(now / 90), f.x | 0);
      const g = World.grav(f.x, f.y), gl = Math.hypot(g.x, g.y) || 1, ux = -g.x / gl, uy = -g.y / gl;
      const h = (5 + k * 5) * life * f.sz, w = 3 * f.sz;
      c.fillStyle = k > 0.5 ? '#ff9a20' : '#ff5a10';
      c.beginPath(); c.moveTo(f.x - uy * w, f.y + ux * w); c.lineTo(f.x + uy * w, f.y - ux * w);
      c.lineTo(f.x + ux * h, f.y + uy * h); c.fill();
    }
    for (const v of World.geys || []) { // geyser vent: dark hole, pale rim (surface rechecked 2x/s)
      if (!v.rt || now - v.rt > 500) { v.rt = now; v.rr = World.surf(v.p, v.a); }
      if (v.rr < 3) continue;
      const x = v.p.x + Math.cos(v.a) * v.rr, y = v.p.y + Math.sin(v.a) * v.rr;
      if (fog && !Fog.known(v.p)) continue;
      c.fillStyle = '#d8e4e8'; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill();
      c.fillStyle = '#1a1a1e'; c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill();
    }
    for (const g of Ents.gush || []) { // steam: warn = small puffs, burst = column of soft puffs rising, spreading, fading
      if (!Fog.see(g.x, g.y)) continue;
      const t = G.gt - g.b, Y = CFG.geyser, H = Y.h * g.s, W = Y.w * (0.7 + 0.3 * g.s), sx = -g.uy, sy = g.ux;
      const live = t < 0 ? 0.25 : Math.max(0, Math.min(1, (g.d + 0.8 - t) / 0.8)), n = t < 0 ? 6 : 34;
      for (let i = 0; i < n; i++) {
        const sp = 0.6 + 0.4 * hash(i, 11), ph = hash(i, 5), q = ((now / 1000) * sp * (t < 0 ? 0.6 : 1.4) + ph) % 1; // q = 0 vent .. 1 top
        const up = q * (t < 0 ? 18 : H), side = (hash(i, 7) - 0.5) * (4 + W * 1.6 * q), rad = (t < 0 ? 3 : 4 + 10 * q) * (0.6 + 0.4 * g.s);
        const al = live * (1 - q) * (t < 0 ? 0.5 : 0.45);
        if (al <= 0.01) continue;
        c.fillStyle = `rgba(235,242,248,${al.toFixed(2)})`;
        c.beginPath(); c.arc(g.x + g.ux * up + sx * side, g.y + g.uy * up + sy * side, rad, 0, 7); c.fill();
      }
    }
    const blink = Math.floor(now / 300) % 2;
    for (const m of Ents.mines) {
      if (!Fog.mineSeen(m)) continue;
      c.fillStyle = '#333'; c.beginPath(); c.arc(m.x, m.y, 4, 0, 7); c.fill();
      c.fillStyle = m.fuse >= 0 ? '#f22' : m.t > m.w.arm ? (blink ? '#f44' : '#600') : '#4c4';
      c.beginPath(); c.arc(m.x, m.y, 1.6, 0, 7); c.fill();
    }
    let tg = null;
    if (G.state === 'aim' && G.cur && weapon().home) tg = G.tgt[G.team];
    for (const s of Ents.shots) if (s.tgt) tg = s.tgt;
    if (tg) this.drawTarget(tg);
    for (const b of Ents.booms) {
      if (!Fog.see(b.x, b.y)) { // out of sight: only a flash ring (heard, seen from afar)
        if (b.emp || b.r < 25) continue;
        const k = b.t / (b.life || 0.4); c.strokeStyle = `rgba(255,200,120,${0.7 * (1 - k)})`; c.lineWidth = 2 / z;
        c.beginPath(); c.arc(b.x, b.y, b.r * (1 + k * 2), 0, 7); c.stroke(); continue;
      }
      if (b.emp) { // EMP: see-through blue ball grows to its reach in 0.2 s, rim brightest, fades out
        const k = Math.min(1, b.t / 0.2), f = Math.max(0, 1 - b.t / b.life), R = b.emp * (0.3 + 0.7 * Math.sqrt(k));
        const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, R);
        g.addColorStop(0, `rgba(200,230,255,${0.35 * f})`); g.addColorStop(0.6, `rgba(90,150,255,${0.12 * f})`);
        g.addColorStop(0.92, `rgba(110,180,255,${0.32 * f})`); g.addColorStop(1, 'rgba(110,180,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(b.x, b.y, R, 0, 7); c.fill();
        c.strokeStyle = `rgba(170,215,255,${0.6 * f})`; c.lineWidth = 1.5 / z; c.beginPath(); c.arc(b.x, b.y, R, 0, 7); c.stroke();
        continue;
      }
      const k = b.t / 0.4;
      c.fillStyle = `rgba(255,${160 - k * 120},40,${1 - k})`;
      c.beginPath(); c.arc(b.x, b.y, b.r * (0.5 + k * 0.7), 0, 7); c.fill();
    }
    this.drawFlares();
    for (const h of World.hazards) if (h.hole && this.seen(h.x, h.y, h.kr * 1.25)) { // last: core covers all under it (inside = gone), edge fades out
      const R = h.kr * 1.25, g = c.createRadialGradient(h.x, h.y, 0, h.x, h.y, R);
      g.addColorStop(0, '#05060c'); g.addColorStop(0.8, '#05060c'); g.addColorStop(1, 'rgba(5,6,12,0)'); // sky color
      c.fillStyle = g; c.beginPath(); c.arc(h.x, h.y, R, 0, 7); c.fill();
    }
    if (Dbg.on) Dbg.world(c, z); // bot debug: flights, plan vs shot, believed cars
    this.hud();
  },

  // solar storm: blurry, almost see-through blobs, glow adds up; bigger + fainter further out
  drawFlares() {
    if (Net.role === 'client' && World.flares) World.flares = World.flares.filter(f => G.gt - f.t0 < 60); // host drops them in flareStep
    if (!World.flares || !World.flares.length) return;
    const c = this.cx, F = CFG.flare;
    if (!this.blob) { // soft dot, made once
      const b = this.blob = document.createElement('canvas'); b.width = b.height = 64;
      const x = b.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(190,215,255,1)'); g.addColorStop(0.4, 'rgba(150,170,255,0.45)'); g.addColorStop(1, 'rgba(120,120,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    }
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const f of World.flares) for (const o of f.b) {
      const p = flareAt(f, o, G.gt);
      if (!p) continue;
      const r = (F.hitR + F.spread * p.d) * 1.3;
      if (!this.seen(p.x, p.y, r)) continue;
      c.globalAlpha = Math.min(0.5, 0.45 * p.e + 0.04); c.drawImage(this.blob, p.x - r, p.y - r, r * 2, r * 2);
    }
    c.restore();
  },

  // fog: enemy cars where last seen, fading, with age
  ghosts() {
    const c = this.cx, st = Fog.my(), z = this.cam.z;
    for (const g of st.ghosts.values()) {
      if (st.vis.has(g.id)) continue;
      const age = G.gt - g.t, a = 0.45 * (1 - age / CFG.fog.ghost);
      if (a <= 0.02) continue;
      c.globalAlpha = a; this.drawCar(g); c.globalAlpha = 1;
      c.fillStyle = `rgba(200,200,220,${a + 0.2})`; c.font = (11 / z) + 'px monospace'; c.textAlign = 'center';
      c.fillText(Math.floor(age) + 's', g.x + g.ux * 40, g.y + g.uy * 40); c.textAlign = 'left';
    }
  },

  // world circle on screen at all
  seen(x, y, r) {
    const z = this.cam.z, W = this.cv.width / 2 / z, H = this.cv.height / 2 / z;
    return Math.abs(x - this.cam.x) < W + r && Math.abs(y - this.cam.y) < H + r;
  },

  // star: corona glow, hot disk, drifting cells (uneven surface), flares that rise + fall on the rim
  drawStar(h) {
    const c = this.cx, t = performance.now() / 1000, r = h.r, x = h.x, y = h.y;
    let g = c.createRadialGradient(x, y, r * 0.95, x, y, r * 2.6); // corona + heat zone glow
    g.addColorStop(0, 'rgba(255,235,170,0.55)'); g.addColorStop(0.25, 'rgba(255,190,90,0.18)'); g.addColorStop(1, 'rgba(255,150,50,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.6, 0, 7); c.fill();
    c.lineCap = 'round';
    for (let k = 0; k < 9; k++) { // flares: arc loop out of rim, each own slow cycle
      const ph = (t * (0.05 + 0.02 * hash(k, h.seed | 0)) + hash(k + 9, h.seed | 0)) % 1, life = Math.sin(ph * Math.PI);
      if (life < 0.05) continue;
      const a = hash(k + 31, h.seed | 0) * 6.2832 + t * 0.01, w = 0.08 + 0.1 * hash(k + 50, h.seed | 0), hgt = r * (0.12 + 0.3 * hash(k + 70, h.seed | 0)) * life;
      const ax = x + Math.cos(a - w) * r, ay = y + Math.sin(a - w) * r, bx = x + Math.cos(a + w) * r, by = y + Math.sin(a + w) * r;
      const mx = x + Math.cos(a) * (r + hgt * 2), my = y + Math.sin(a) * (r + hgt * 2);
      c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(mx, my, bx, by);
      c.strokeStyle = `rgba(255,120,40,${0.25 * life})`; c.lineWidth = r * 0.09; c.stroke(); // glow
      c.strokeStyle = `rgba(255,${170 + 60 * life | 0},90,${0.7 * life})`; c.lineWidth = r * 0.03; c.stroke(); // core
    }
    g = c.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r); // disk: white core, yellow, orange limb
    g.addColorStop(0, '#fffef0'); g.addColorStop(0.6, '#fff2a8'); g.addColorStop(0.9, '#ffd060'); g.addColorStop(1, '#ffa830');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    if (r * this.cam.z > 40) { // cells only when big on screen
      c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
      for (let k = 0; k < 80; k++) { // soft blotches: dim orange / bright, slow drift + pulse
        const a = hash(k, 7) * 6.2832 + t * 0.03 * (hash(k, 3) - 0.5), d = r * Math.sqrt(hash(k, 11));
        const pul = 0.5 + 0.5 * Math.sin(t * (0.4 + hash(k, 5)) + k);
        c.fillStyle = k % 2 ? `rgba(255,150,40,${0.05 + 0.08 * pul})` : `rgba(255,255,230,${0.05 + 0.1 * pul})`;
        c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.04 + 0.08 * hash(k, 13)) * (0.7 + 0.5 * pul), 0, 7); c.fill();
      }
      c.restore();
    }
  },

  // ore rush: buried ore = dim specks in rock, loose = gold nuggets, treasury = house in side color (ruin = rubble)
  drawOre() {
    if (!Ents.vaults.length) return;
    const c = this.cx, s = 1 / this.cam.z, blink = Math.floor(performance.now() / 300) % 2;
    for (const o of Ents.ore) {
      if (!Fog.oreSeen(o)) continue;
      if (o.b) { c.fillStyle = 'rgba(230,180,40,0.55)'; c.fillRect(o.x - 2, o.y - 2, 4, 4); continue; }
      c.fillStyle = '#fc3'; c.beginPath(); c.moveTo(o.x, o.y - 4); c.lineTo(o.x + 3.5, o.y); c.lineTo(o.x, o.y + 3); c.lineTo(o.x - 3.5, o.y); c.fill();
      if (blink) { c.fillStyle = '#fff'; c.fillRect(o.x - 0.7, o.y - 2.5, 1.4, 1.4); }
      if (s > 1.5) { c.strokeStyle = '#fc3'; c.lineWidth = s; c.beginPath(); c.arc(o.x, o.y, 5 * s, 0, 7); c.stroke(); } // far zoom: findable
    }
    for (const v of Ents.vaults) {
      if (Fog.on() && !Fog.known(planetOf(v.x, v.y))) continue;
      const g = World.grav(v.x, v.y), col = CFG.teams[G.side.indexOf(v.side)].col;
      c.save(); c.translate(v.x, v.y); c.rotate(Math.atan2(-g.y, -g.x) + Math.PI / 2); // local -y = up
      if (v.down) {
        c.fillStyle = '#665'; c.beginPath(); c.moveTo(-14, 0); c.lineTo(-8, -6); c.lineTo(-2, -3); c.lineTo(4, -8); c.lineTo(14, 0); c.fill();
        c.fillStyle = col; c.fillRect(-6, -5, 5, 3);
        c.fillStyle = '#aaa'; c.font = '7px monospace'; c.textAlign = 'center'; c.fillText('ruin ' + v.down, 0, -12);
      } else {
        c.fillStyle = '#887'; c.fillRect(-12, -16, 24, 16);
        c.fillStyle = col; c.beginPath(); c.moveTo(-15, -15); c.lineTo(0, -26); c.lineTo(15, -15); c.fill();
        c.fillStyle = '#332'; c.fillRect(-4, -9, 8, 9);
        c.fillStyle = '#fc3'; c.font = 'bold 8px monospace'; c.textAlign = 'center'; c.fillText(v.ore, 0, -32);
        c.fillStyle = '#300'; c.fillRect(-12, -42, 24, 3);
        c.fillStyle = '#4e4'; c.fillRect(-12, -42, 24 * Math.max(0, v.hp / CFG.vaultHp), 3);
      }
      c.textAlign = 'left'; c.restore();
      if (s > 1.5) { c.strokeStyle = col; c.lineWidth = 2 * s; c.strokeRect(v.x - 8 * s, v.y - 8 * s, 16 * s, 16 * s); }
    }
  },

  drawCar(car) {
    const c = this.cx;
    c.save();
    c.translate(car.x, car.y);
    c.rotate((car.ground ? Math.atan2(car.uy, car.ux) : car.rot) + Math.PI / 2); // local -y = up
    if (car.lifting && !car.ground) { // engine flame under body
      const fl = 8 + Math.random() * 7;
      c.fillStyle = '#ffb040';
      c.beginPath(); c.moveTo(-4, -2); c.lineTo(4, -2); c.lineTo(0, fl); c.fill();
    }
    if (car.chute) {
      c.strokeStyle = '#ccc'; c.lineWidth = 0.7;
      c.beginPath(); c.moveTo(-9, -10); c.lineTo(-13, -34); c.moveTo(9, -10); c.lineTo(13, -34); c.stroke();
      c.fillStyle = '#eee'; c.beginPath(); c.arc(0, -32, 14, Math.PI, 0); c.fill();
    }
    const z = CK(car).size;
    c.save(); c.scale(z, z); this.body(c, car); c.restore();
    if (car.ore) { c.fillStyle = '#fc3'; c.beginPath(); c.moveTo(-8, -14 * z); c.lineTo(-4, -18 * z); c.lineTo(0, -14 * z); c.lineTo(-4, -11 * z); c.fill(); } // carries ore
    if (car.emp > 0) { // jammed: blue sparks
      c.strokeStyle = '#6cf'; c.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        const x = (Math.random() - 0.5) * 20, y = -4 - Math.random() * 12;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 3, y - 3); c.lineTo(x, y - 5); c.stroke();
      }
    }
    const hy = -12 - 10 * z;
    c.fillStyle = '#300'; c.fillRect(-10, hy, 20, 3);
    c.fillStyle = '#4e4'; c.fillRect(-10, hy, 20 * Math.max(0, Math.min(1, car.hp / CK(car).hp)), 3);
    if (car === G.cur && G.state === 'aim') {
      const b = Math.sin(performance.now() / 150) * 2;
      c.fillStyle = '#fff';
      c.beginPath(); c.moveTo(-4, hy - 10 + b); c.lineTo(4, hy - 10 + b); c.lineTo(0, hy - 4 + b); c.fill();
    }
    c.restore();
  },

  // car body by class, local: -y up, wheels at y -2, barrel pivot ~(0,-10). team color + gray
  body(c, car) {
    const col = CFG.teams[car.team].col, a = -car.aim * Math.PI / 180;
    const wheels = (xs, r) => { c.fillStyle = '#222'; for (const x of xs) { c.beginPath(); c.arc(x, -2, r, 0, 7); c.fill(); } };
    const barrel = (y, len, w, dy) => { c.save(); c.translate(0, y); c.rotate(a); c.strokeStyle = '#ddd'; c.lineWidth = w;
      c.beginPath(); for (const o of dy || [0]) { c.moveTo(0, o); c.lineTo(len, o); } c.stroke(); c.restore(); };
    const poly = pts => { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.fill(); };
    c.fillStyle = col;
    switch (car.cls) {
      case 'scout': // low wedge, thin gun
        poly([-11, -3, 11, -3, 5, -9, -7, -8]);
        wheels([-6, 6], 2.2); barrel(-7, 11, 1.8);
        break;
      case 'engineer': // flat bed + cab, hazard stripe, stubby drill gun
        c.fillRect(-10, -8, 20, 6); c.fillRect(-10, -13, 8, 5);
        c.fillStyle = '#fc3'; c.fillRect(-1, -8, 11, 2);
        wheels([-6, 6], 2.5); barrel(-10, 10, 3.5);
        c.fillStyle = '#9cf'; c.fillRect(-8, -12, 4, 3); // cab window
        break;
      case 'artillery': // body, round turret, long thick barrel
        c.fillRect(-11, -8, 22, 6);
        c.beginPath(); c.arc(0, -9, 6, Math.PI, 0); c.fill();
        wheels([-7, 0, 7], 2.3); barrel(-11, 22, 3.2);
        break;
      case 'battleship': // long hull, deck turret, twin guns, 4 wheels
        poly([-15, -2, 15, -2, 13, -10, -13, -10]);
        c.fillStyle = '#556'; c.fillRect(-15, -6, 30, 1.5);
        c.fillStyle = col; c.fillRect(-6, -14, 12, 5);
        wheels([-10, -3.5, 3.5, 10], 2.4); barrel(-12, 17, 2.4, [-1.6, 1.6]);
        break;
      default: // trooper / standard car
        c.fillRect(-10, -9, 20, 7);
        c.beginPath(); c.arc(0, -9, 5, Math.PI, 0); c.fill();
        wheels([-6, 6], 2.5); barrel(-10, 14, 2.5);
    }
  },

  // spores: fluffy tufts + stalks over the thin green skin. Cached canvas per planet, redrawn when spores changed (max ~3x/s); fog on: masked by what is seen now
  fluff(c, p, fog) {
    const M = 10, now = performance.now();
    let F = p.fl;
    if (!F) { const cv = document.createElement('canvas'); cv.width = cv.height = p.n + M * 2; F = p.fl = { cv, cx: cv.getContext('2d'), v: -1, t: 0 }; }
    if ((F.v !== p.spV || fog) && now - F.t > 300) {
      F.v = p.spV; F.t = now;
      const x = F.cx, n = p.n; x.clearRect(0, 0, n + M * 2, n + M * 2);
      const tufts = [], stalks = [];
      for (const k of p.sp) {
        const i = k % n, j = k / n | 0; let ax = 0, ay = 0;
        for (const [dx, dy] of N8) { const a = i + dx, b = j + dy; if (a < 0 || b < 0 || a >= n || b >= n || !p.m[b * n + a]) { ax += dx; ay += dy; } }
        const l = Math.hypot(ax, ay); if (!l) continue; ax /= l; ay /= l; // outward = toward air
        const h = (k * 2654435761) >>> 0, cx = i + 0.5 + M, cy = j + 0.5 + M;
        if (h % 2 === 0) { const r = 1.8 + (h >>> 4) % 10 / 5; tufts.push(cx + ax * r * 0.8, cy + ay * r * 0.8, r, (h >>> 8) % 3); }
        if (h % 9 === 0) { const L = 4 + (h >>> 12) % 6; stalks.push(cx, cy, cx + ax * L + ((h >>> 16) % 3 - 1) * 0.8, cy + ay * L + ((h >>> 18) % 3 - 1) * 0.8); }
      }
      x.strokeStyle = '#4c9a34'; x.lineWidth = 0.9; x.beginPath();
      for (let q = 0; q < stalks.length; q += 4) { x.moveTo(stalks[q], stalks[q + 1]); x.lineTo(stalks[q + 2], stalks[q + 3]); } x.stroke();
      const COL = ['#2f7a26', '#4fae3a', '#7fd85a'];
      for (let s = 0; s < 3; s++) { x.fillStyle = COL[s]; x.beginPath(); for (let q = 0; q < tufts.length; q += 4) if (tufts[q + 3] === s) { x.moveTo(tufts[q] + tufts[q + 2], tufts[q + 1]); x.arc(tufts[q], tufts[q + 1], tufts[q + 2], 0, 6.283); } x.fill(); }
      x.fillStyle = '#c8f59a'; x.beginPath(); for (let q = 0; q < stalks.length; q += 4) { x.moveTo(stalks[q + 2] + 1.3, stalks[q + 3]); x.arc(stalks[q + 2], stalks[q + 3], 1.3, 0, 6.283); } x.fill(); // pod heads
      if (fog) { // only what this side sees now
        const L = Fog.lv[World.planets.indexOf(p)];
        x.globalCompositeOperation = 'destination-in';
        if (L && L.any) x.drawImage(L.sm, M, M, n, n); else x.clearRect(0, 0, n + M * 2, n + M * 2);
        x.globalCompositeOperation = 'source-over';
      }
    }
    c.drawImage(F.cv, p.ox - M, p.oy - M);
  },

  // mother spore: a big lumpy spore mound (lumps breathe), stalks with pod heads on top. Grows till mature; mature = heads swell
  mother(c, m) {
    const M = CFG.spore.mother, k = Math.min(1, (G.gt - m.b) / M.mature), p = World.planets[m.pi];
    const up = p ? Math.atan2(m.y - p.y, m.x - p.x) : 0, ux = Math.cos(up), uy = Math.sin(up), vx = -uy, vy = ux;
    const S = (0.45 + 0.55 * k) * 1.3, t = G.gt, P = (a, b) => [m.x + vx * a * S + ux * b * S, m.y + vy * a * S + uy * b * S];
    let h = (m.id * 2654435761) >>> 0; const R = () => ((h = (h * 1103515245 + 12345) >>> 0) >>> 8) / 16777216; // same shape every frame
    const lumps = [];
    for (let i = 0; i < 11; i++) { const a = (i / 10 - 0.5) * 2.6, w = Math.cos(a * 0.6); lumps.push([Math.sin(a) * 8 + (R() - 0.5) * 3, w * w * 12 * (0.7 + R() * 0.4), 2.5 + R() * 2 + 3 * w, R() * 6]); } // dome: tall middle, low sides
    const stalks = []; for (let i = 0; i < 7; i++) stalks.push([(R() - 0.5) * 14, 20 + R() * 12, (R() - 0.5) * 10, R() * 6]);
    c.strokeStyle = '#5bb53e'; c.lineWidth = 1.4 * S; c.beginPath(); // stalks first, mound covers their feet
    for (const [a, L, bend, ph] of stalks) { const [x0, y0] = P(a, 4), sw = Math.sin(t * 1.5 + ph) * 1.5, [x1, y1] = P(a + bend * 0.5 + sw * 0.5, L * 0.6), [x2, y2] = P(a + bend + sw, L); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); }
    c.stroke();
    const COL = ['#2a6e22', '#3f9a30', '#62c046'];
    for (let s2 = 0; s2 < 3; s2++) { c.fillStyle = COL[s2]; c.beginPath();
      for (const [a, b, r, ph] of lumps) { const rr = (r - s2 * 1.1) * (1 + Math.sin(t * 2 + ph) * 0.06); if (rr <= 0) continue; const [x, y] = P(a - s2 * 0.4, b + s2 * 1.2); c.moveTo(x + rr * S, y); c.arc(x, y, rr * S, 0, 6.283); }
      c.fill(); }
    const hr = (1.8 + (k >= 1 ? 1 + Math.sin(t * 3) * 0.4 : 0)) * S; // pod heads
    c.fillStyle = '#c8f59a'; c.beginPath();
    for (const [a, L, bend, ph] of stalks) { const [x, y] = P(a + bend + Math.sin(t * 1.5 + ph) * 1.5, L); c.moveTo(x + hr, y); c.arc(x, y, hr, 0, 6.283); }
    c.fill();
  },

  drawShot(s) {
    if (s.w.spore) { this.cx.fillStyle = '#6fd84e'; this.cx.beginPath(); this.cx.arc(s.x, s.y, s.w === CFG.spore.pod ? 3 : 1.8, 0, 7); this.cx.fill(); return; } // flying spores
    const c = this.cx, l = Math.hypot(s.vx, s.vy) || 1, dx = s.vx / l, dy = s.vy / l;
    if (s.w.emp) { // EMP in flight: dashed ring = what it will jam when it pops
      const z = this.cam.z;
      c.strokeStyle = 'rgba(120,180,255,0.45)'; c.lineWidth = 1.2 / z; c.setLineDash([6 / z, 6 / z]);
      c.beginPath(); c.arc(s.x, s.y, s.w.emp, 0, 7); c.stroke(); c.setLineDash([]);
    }
    if (s.w.meteor) { // rock, fire trail while burning
      const r = 3 + 4 * s.size;
      if (s.burning) {
        c.strokeStyle = 'rgba(255,150,40,0.7)'; c.lineWidth = r * 1.4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - dx * r * 6, s.y - dy * r * 6); c.stroke();
      }
      c.fillStyle = s.burning ? '#ffcf80' : '#776655';
      c.beginPath(); c.arc(s.x, s.y, r, 0, 7); c.fill();
      return;
    }
    if (s.w.cargo) { c.fillStyle = '#889'; c.beginPath(); c.arc(s.x, s.y, 4, 0, 7); c.fill(); c.fillStyle = '#fc3'; c.fillRect(s.x - 1.5, s.y - 1.5, 3, 3); return; } // shell + ore
    if (s.w.build) { c.fillStyle = '#ddd'; c.fillRect(s.x - s.w.r, s.y - s.w.r, s.w.r * 2, s.w.r * 2); return; } // builder head
    if (s.w.sat) { // body + panels, team color; same size on screen-ish
      const k = Math.max(1, 1.5 / this.cam.z);
      c.fillStyle = '#9bd'; c.fillRect(s.x - 9 * k, s.y - 1.5 * k, 18 * k, 3 * k);
      c.fillStyle = CFG.teams[s.team] ? CFG.teams[s.team].col : '#fff';
      c.fillRect(s.x - 3 * k, s.y - 3 * k, 6 * k, 6 * k);
      return;
    }
    if (s.bt > 0) { // 2nd engine, hot flame
      c.strokeStyle = '#bdf'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - dx * 24, s.y - dy * 24); c.stroke();
    } else if ((s.w.thrust || s.w.cruise) && s.age < s.w.burn) { // engine flame
      c.strokeStyle = '#f80'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - dx * 14, s.y - dy * 14); c.stroke();
    }
    if (s.chute) { // canopy against gravity
      const g = World.grav(s.x, s.y), gl = Math.hypot(g.x, g.y) || 1, ux = -g.x / gl, uy = -g.y / gl;
      const a = Math.atan2(uy, ux);
      c.strokeStyle = '#ccc'; c.lineWidth = 0.7;
      c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x + ux * 14 - uy * 8, s.y + uy * 14 + ux * 8);
      c.moveTo(s.x, s.y); c.lineTo(s.x + ux * 14 + uy * 8, s.y + uy * 14 - ux * 8); c.stroke();
      c.fillStyle = '#eee';
      c.beginPath(); c.arc(s.x + ux * 14, s.y + uy * 14, 9, a - Math.PI / 2, a + Math.PI / 2); c.fill();
    }
    c.fillStyle = s.w.lava ? '#ff4a10' : s.w.fire ? '#ff7a20' : s.w.sub ? '#ffb070' : '#ffe9a0';
    c.beginPath(); c.arc(s.x, s.y, s.w.blast > 60 ? 4.5 : s.w.blast < 23 ? 2 : 3, 0, 7); c.fill();
  },

  // satellite the player steers now: just launched, or Sat control
  ctlSat() {
    if (G.state === 'fly') return Ents.shots.find(s => s.w.sat && s.tn === G.tn && s.team === G.team && !s.dead);
    return satCtl() ? mySat() : null;
  },

  drawTarget(t) {
    const c = this.cx, r = 10 / this.cam.z; // same size on screen
    c.strokeStyle = '#f44'; c.lineWidth = 1.5 / this.cam.z;
    c.beginPath(); c.arc(t.x, t.y, r, 0, 7);
    c.moveTo(t.x - r * 1.6, t.y); c.lineTo(t.x + r * 1.6, t.y);
    c.moveTo(t.x, t.y - r * 1.6); c.lineTo(t.x, t.y + r * 1.6); c.stroke();
  },

  drawAim(car) {
    const c = this.cx, d = aimDir(car), z = CK(car).size;
    const x = car.x + (car.ux * 10 + d.x * 14) * z, y = car.y + (car.uy * 10 + d.y * 14) * z;
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1 / this.cam.z;
    c.setLineDash([4, 4]);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + d.x * 60, y + d.y * 60); c.stroke();
    c.setLineDash([]);
  },

  // team HP = sum of its cars, bar vs start total. top left. network: my name + (you)
  teamBars() {
    const c = this.cx, BW = 84, many = CFG.teams.length > 16, RH = many ? 12 : 18, BH = many ? 9 : 12; // many players: small rows
    if (many) c.font = '11px monospace';
    const label = i => CFG.teams[i].name + (Net.role !== 'off' && Net.mine(i) ? ' (you)' : '') + (G.away && G.away.includes(i) ? ' (away)' : '') + (G.bots && G.bots[i] ? ' (bot)' : '');
    const bx = 12 + Math.max(...CFG.teams.map((t, i) => c.measureText(label(i)).width)) + 10, tx = bx + BW + 46;
    const top = G.cur && this.bar && this.bar.x0 < tx + 130 ? this.bar.y1 / this.hk + (this.hk > 1 ? 24 : 10) : 12, y0 = top + 22; // narrow window: below weapon icons
    if (G.cur) { c.fillStyle = G.t < 5 ? '#f66' : CFG.teams[G.cur.team].col; c.fillText(Math.ceil(Math.max(0, G.t)) + ' s', 12, top + 12); } // turn seconds
    CFG.teams.forEach((t, i) => {
      const fh = Fog.on() && G.side[i] !== Fog.me ? Fog.teamHp(i) : null; // fog: enemy HP as last seen
      const hp = fh ? fh.hp : Ents.cars.reduce((s, k) => s + (k.team === i && !k.dead ? Math.max(0, k.hp) : 0), 0), y = y0 + i * RH, ty = y + BH - 1;
      c.fillStyle = t.col; c.fillText(label(i), 12, ty);
      c.fillStyle = '#222'; c.fillRect(bx, y, BW, BH);
      c.fillStyle = t.col; c.fillRect(bx, y, BW * Math.min(1, hp / (G.full[i] || 1)), BH);
      c.strokeStyle = G.acts.some(a => a.team === i) ? '#fff' : '#555'; c.lineWidth = 1; c.strokeRect(bx + 0.5, y + 0.5, BW, BH);
      c.fillStyle = '#ccc'; c.fillText(Math.ceil(hp) + (fh && !fh.all ? '?' : ''), bx + BW + 8, ty);
      const side = G.opt.sides !== 'free' && G.netTeams ? CFG.sideNames[G.side[i]] + ' ' : ''; // coalition
      if (G.opt.mode === 'ore rush') { const n = Ents.cars.reduce((a, k) => a + (k.team === i && !k.dead ? k.ore || 0 : 0), 0); c.fillStyle = '#fc3'; c.fillText(side + 'ore ' + G.score[G.side[i]] + '/' + G.oreWin + (n ? '  carrying ' + n : ''), tx, ty); }
      else if (side && G.king < 0 && G.opt.mode !== 'beacons') { c.fillStyle = '#aab'; c.fillText(side, tx, ty); }
      if (G.king >= 0) { c.fillStyle = '#fc3'; c.fillText(side + 'K ' + G.score[G.side[i]] + '/' + CFG.kingScore, tx, ty); }
      if (G.opt.mode === 'beacons') { c.fillStyle = '#fc3'; c.fillText(side + 'B ' + G.score[G.side[i]] + '/' + CFG.beaconScore + '  (' + Ents.beacons.filter(b => G.side[b.team] === G.side[i]).length + ' up)', tx, ty); }
    });
    c.font = '16px monospace';
    if ((Net.role !== 'off' || rtMode()) && G.acts.length && G.state !== 'over') this.turnInfo(y0 + CFG.teams.length * RH + 22);
  },

  // game over table: player, damage dealt, kills, own dmg (damage to own side), shots, best turn. Most damage on top (gold)
  summary(S, W, y) {
    const c = this.cx, cols = ['player', 'damage', 'kills', 'own dmg', 'shots', rtMode() ? 'best round' : 'best turn'], cw = [150, 80, 60, 90, 60, 100];
    const w = cw.reduce((a, b) => a + b, 0), x0 = W / 2 - w / 2;
    c.fillStyle = 'rgba(10,14,30,0.75)'; c.fillRect(x0 - 12, y - 20, w + 24, 26 + S.length * 20);
    c.font = '14px monospace'; c.textAlign = 'left';
    let x = x0; cols.forEach((t, k) => { c.fillStyle = '#99a'; c.fillText(t, x, y); x += cw[k]; });
    S.forEach((s, r) => {
      const yy = y + 22 + r * 20, v = [CFG.teams[s.i].name + (r === 0 && s.dmg > 0 ? ' *' : ''), Math.round(s.dmg), s.kills, Math.round(s.own), s.shots, Math.round(Math.max(s.best, s.turn))];
      x = x0; v.forEach((t, k) => { c.fillStyle = k ? (r === 0 && s.dmg > 0 ? '#fc3' : '#ddd') : CFG.teams[s.i].col; c.fillText(String(t), x, yy); x += cw[k]; });
    });
    c.font = '16px monospace';
  },

  // network: whose turn, under the bars. mine = big blinking, teammate / enemy = their color
  turnInfo(y) {
    const c = this.cx, my = CFG.teams.findIndex((t, i) => Net.mine(i)), names = A => A.map(a => CFG.teams[a.team].name).join(', ');
    const mates = G.acts.filter(a => !Net.mine(a.team) && my >= 0 && G.side[a.team] === G.side[my]);
    let txt, col;
    const me = G.acts.find(a => Net.mine(a.team));
    if (rtMode()) { // real time: all play. mine: go, or countdown to my next car
      txt = !me ? 'Real time - watching' : me.state !== 'wait' ? 'YOUR CAR - GO!' : me.rt > 0 ? 'Turn done - drive away' : 'Next car in ' + Math.max(0, CFG.rtNext - me.cd).toFixed(1) + ' s';
      col = me && me.state !== 'wait' ? (Math.floor(performance.now() / 400) % 2 ? '#fff' : '#fd6') : '#aab';
      if (me && me.state !== 'wait') c.font = 'bold 20px monospace';
    } else if (Net.myTurn()) {
      txt = 'YOUR TURN!' + (mates.length ? '  (with ' + names(mates) + ')' : '');
      col = Math.floor(performance.now() / 400) % 2 ? '#fff' : '#fd6';
      c.font = 'bold 20px monospace';
    } else if (mates.length) { txt = 'Teammate plays: ' + names(mates); col = CFG.teams[mates[0].team].col; }
    else {
      const s = G.side[G.acts[0].team];
      txt = (G.opt.sides !== 'free' ? 'Turn of ' + sideName(s) + ': ' : 'Turn of ') + names(G.acts) + ' - wait';
      col = CFG.teams[G.acts[0].team].col;
    }
    c.fillStyle = col; c.fillText(txt, 12, y);
    c.font = '16px monospace';
  },

  // icon row top center (touch: 2 rows, bigger). selected = team frame + name below, ammo left in corner, empty = dim
  weaponBar(W) {
    const c = this.cx, ws = CFG.weapons, sel = G.wsel[G.team];
    const idx = ws.map((w, i) => i).filter(i => carries(G.cur, i)), rows = typeof Pad !== 'undefined' && Pad.on ? 2 : 1, per = Math.ceil(idx.length / rows);
    const S = rows > 1 ? Math.max(36, Math.min(110, Math.floor((W - 16) / per))) : 36, x0 = W / 2 - per * S / 2;
    this.bar = { x0, S, idx, per, rows, y1: 6 + rows * S };
    idx.forEach((i, j) => {
      const w = ws[i], x = x0 + (j % per) * S, y = 6 + Math.floor(j / per) * S, left = G.cur.ammo[i];
      c.globalAlpha = left === 0 || (w.ore && !G.cur.ore) ? 0.25 : 1;
      c.fillStyle = i === sel ? '#2a3040' : '#14161e'; c.fillRect(x + 1, y, S - 2, S - 2);
      c.save(); c.translate(x + S / 2, y + S / 2 - 1); c.scale(S / 36, S / 36); this.icon(c, w.name); c.restore();
      if (left > 0) { c.fillStyle = '#fff'; c.font = 'bold ' + Math.round(11 * S / 36) + 'px monospace'; c.textAlign = 'right'; c.fillText(left, x + S - 3, y + S - 4); }
      c.globalAlpha = 1;
      if (i === sel) { c.strokeStyle = CFG.teams[G.team].col; c.lineWidth = 2; c.strokeRect(x + 1, y, S - 2, S - 2); }
      if (!j || ws[idx[j - 1]].g !== w.g) { // group start: divider + its number key
        if (j % per) { c.fillStyle = '#556'; c.fillRect(x - 1, y + 2, 2, S - 6); }
        c.fillStyle = '#889'; c.font = Math.round(10 * S / 36) + 'px monospace'; c.textAlign = 'left'; c.fillText(w.g, x + 3, y + Math.round(11 * S / 36));
      }
    });
    c.font = (rows > 1 ? 24 : 16) + 'px monospace'; c.textAlign = 'center'; c.fillStyle = '#ddd';
    c.fillText(ws[sel].name + (G.cur.cls ? '   (' + G.cur.cls + ')' : ''), W / 2, this.bar.y1 + (rows > 1 ? 24 : 16)); c.textAlign = 'left'; c.font = '16px monospace';
  },

  // icon index under screen point, -1 = none
  barHit(x, y) {
    const b = this.bar;
    if (!b || !G.cur || y < 6 || y > b.y1) return -1;
    const col = Math.floor((x - b.x0) / b.S), i = Math.floor((y - 6) / b.S) * b.per + col;
    return col >= 0 && col < b.per && i < b.idx.length ? b.idx[i] : -1;
  },

  // tiny icons, 0,0 = center, ~±13. few colors each
  icon(c, name) {
    const P = (col, pts) => { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.fill(); };
    const O = (col, x, y, r) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const L = (col, w, pts) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.stroke(); };
    const rocket = nose => { // diagonal up-right
      c.save(); c.rotate(-Math.PI / 4);
      P('#f93', [-9, -3, -14, 0, -9, 3]); c.fillStyle = '#ddd'; c.fillRect(-9, -3, 14, 6); P(nose, [5, -3, 11, 0, 5, 3]);
      c.restore();
    };
    switch (name) {
      case 'Lift engine': c.fillStyle = '#aab'; c.fillRect(-8, -10, 16, 10); P('#f93', [-6, 0, 6, 0, 0, 12]); P('#fe6', [-3, 0, 3, 0, 0, 6]); break;
      case 'Shell': O('#bbb', 0, 0, 5); O('#666', 1, 1, 3); break;
      case 'Heavy': O('#999', 0, 0, 9); O('#555', 2, 2, 6); break;
      case 'Cluster': O('#bbb', 0, 0, 4); for (let k = 0; k < 5; k++) O('#e84', Math.cos(k * 1.257) * 9, Math.sin(k * 1.257) * 9, 2.5); break;
      case 'Rocket': rocket('#e33'); break;
      case 'Chute': P('#eee', [-11, -3, -6, -11, 6, -11, 11, -3]); L('#999', 1, [-11, -3, 0, 7, 11, -3]); O('#bbb', 0, 8, 3.5); break;
      case 'Guided': L('#6cf', 1.5, [-12, 10, -6, 2, 2, 6, 8, -6]); rocket('#6cf'); break;
      case 'Homing': rocket('#e33'); c.strokeStyle = '#f44'; c.lineWidth = 1.5; c.beginPath(); c.arc(7, -7, 5, 0, 7); c.stroke(); break;
      case 'Napalm': P('#e40', [-11, 10, -7, -4, -3, 4, 0, -12, 4, 2, 8, -6, 11, 10]); P('#fc3', [-6, 10, -3, 2, 0, 7, 3, -2, 6, 10]); break;
      case 'Laser': L('#f33', 5, [-13, 8, 13, -8]); L('#fff', 1.5, [-13, 8, 13, -8]); break;
      case 'Mine': c.fillStyle = '#556'; c.beginPath(); c.arc(0, 6, 9, Math.PI, 0); c.fill(); c.fillRect(-12, 6, 24, 3); O('#f33', 0, 1, 2); break;
      case 'Drill': P('#aab', [-13, -5, 2, -5, 13, 0, 2, 5, -13, 5]); L('#556', 1.5, [-6, -5, -3, 5, 0, -5, 3, 5, 6, -4]); c.fillStyle = '#e93'; c.fillRect(-16, -3, 3, 6); break;
      case 'Builder': c.fillStyle = '#999'; c.fillRect(-13, 2, 26, 5); c.fillRect(-13, 7, 5, 6); c.fillRect(8, 7, 5, 6); L('#fc3', 2, [-4, -2, 6, -12]); P('#fc3', [4, -14, 10, -14, 10, -8]); break;
      case 'Concrete': c.fillStyle = '#999'; c.fillRect(-11, -1, 22, 11); c.fillStyle = '#bbb'; c.fillRect(-11, -1, 10, 5); c.fillRect(1, 5, 10, 5); L('#666', 1, [-11, 4, 11, 4, 0, 4, 0, -1, 0, 10]); P('#ccc', [-6, -2, 0, -11, 6, -2]); break;
      case 'Penetrator': P('#99a', [-13, -2, 6, -2, 13, 0, 6, 2, -13, 2]); P('#f93', [-13, -3, -13, 3, -17, 0]); L('#555', 1, [-2, -2, 1, 2, 4, -2]); break;
      case 'Bouncer': L('#8c8', 1.2, [-13, -6, -7, 8, -1, -2, 4, 8, 9, 2]); O('#6d6', 10, -2, 4); break;
      case 'Shotgun': for (let k = -2; k <= 2; k++) { L('#777', 1, [-12, 0, 10, k * 4]); O('#eec', 10, k * 4, 1.8); } break;
      case 'EMP': c.strokeStyle = '#4af'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 11, 0, 7); c.stroke(); P('#fe4', [2, -10, -5, 1, 0, 1, -2, 10, 5, -1, 0, -1]); break;
      case 'Satellite': c.fillStyle = '#48c'; c.fillRect(-13, -3, 8, 6); c.fillRect(5, -3, 8, 6); c.fillStyle = '#ddd'; c.fillRect(-4, -4, 8, 8); break;
      case 'End turn': // thumb up: fist + raised thumb, cuff
        c.fillStyle = '#e8b88a'; c.beginPath(); c.roundRect(-8, -2, 13, 13, 3); c.fill();
        c.beginPath(); c.roundRect(-5, -13, 6, 14, 3); c.fill();
        L('#b0805a', 1.2, [5, 2, -3, 2]); L('#b0805a', 1.2, [5, 5.5, -3, 5.5]); L('#b0805a', 1.2, [5, 9, -3, 9]);
        c.fillStyle = '#4a8'; c.fillRect(-12, -1, 4, 12); break;
      case 'Star shell': O('#bbb', -4, 6, 5); O('rgba(255,250,200,0.35)', 4, -4, 10); O('#fff8c0', 4, -4, 4); break;
      case 'Radar': c.strokeStyle = '#4c8'; c.lineWidth = 1.5; for (const r of [4, 8, 12]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } L('#8f8', 2, [0, 0, 9, -8]); O('#f44', -5, 6, 2); break;
      case 'Beacon': L('#ccc', 1.5, [-5, 12, -5, -12]); P('#fc3', [-5, -12, 9, -7, -5, -2]); O('#fff', -5, -12, 2); c.fillStyle = '#776'; c.fillRect(-10, 10, 12, 3); break;
      case 'Cargo': P('#99a', [-12, 4, 6, -8, 11, -11, 8, -5, -9, 7]); P('#fc3', [-2, -2, 2, -5, 4, -1, 0, 1]); L('#f84', 2, [-12, 4, -15, 6]); break;
      case 'Drop ore': L('#ccc', 1.5, [0, -12, 0, 2]); P('#ccc', [-4, -2, 4, -2, 0, 3]); P('#fc3', [0, 5, 5, 9, 0, 13, -5, 9]); break;
      case 'Sat control': c.fillStyle = '#48c'; c.fillRect(-1, -11, 6, 4); c.fillRect(9, -11, 4, 4); c.fillStyle = '#ddd'; c.fillRect(5, -12, 4, 6);
        c.strokeStyle = '#fd4'; c.lineWidth = 1.5; for (const r of [5, 9]) { c.beginPath(); c.arc(-6, 9, r, -1.4, -0.2); c.stroke(); } O('#aab', -6, 9, 2.5); break;
      default: O('#888', 0, 0, 6);
    }
  },

  hud() {
    const c = this.cx, touch = typeof Pad !== 'undefined' && Pad.on, k = this.hk = touch ? 1.4 : 1; // touch: rest of HUD drawn 1.4x bigger
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.font = '16px monospace'; c.textAlign = 'left';
    if (G.cur) this.weaponBar(this.cv.width);
    c.setTransform(k, 0, 0, k, 0, 0);
    const W = this.cv.width / k, H = this.cv.height / k, top = touch && G.cur && this.bar ? this.bar.y1 / k : 0; // top: under the weapon bar
    this.teamBars();
    if (sporeMode() && G.state !== 'menu') { // spore cover bar under the clock: green = cover, white tick = lose mark
      const cv = Spore.coverage(), bw = 160, bx = W - 12 - bw, by = top ? top + 40 / k : 92;
      c.fillStyle = '#222'; c.fillRect(bx, by, bw, 10); c.fillStyle = '#5c5'; c.fillRect(bx, by, bw * Math.min(1, cv / CFG.spore.lose) * CFG.spore.lose, 10);
      c.fillStyle = '#fff'; c.fillRect(bx + bw * CFG.spore.lose - 1, by - 2, 2, 14);
      c.textAlign = 'right'; c.fillStyle = '#8d8'; c.fillText('spores ' + Math.round(cv * 100) + ' %', bx - 8, by + 10); c.textAlign = 'left';
    }
    const tl = timeLeft(); // time limit clock, top right
    if (tl !== null && G.state !== 'over') { c.textAlign = 'right'; c.fillStyle = tl < 60 ? '#f66' : '#fc3'; c.fillText('time ' + Math.floor(tl / 60) + ':' + String(Math.floor(tl % 60)).padStart(2, '0'), top ? W - 130 / k : W - 12, top ? top + 26 / k : 80); c.textAlign = 'left'; }
    if (Net.dbg) { // F3
      c.font = '13px monospace'; c.textAlign = 'left';
      const L = Net.lines.length ? Net.lines : ['net: collecting...'], w = Math.max(...L.map(l => c.measureText(l).width)) + 16;
      c.fillStyle = 'rgba(0,0,0,0.7)'; const y0 = H - 40 - L.length * 17; c.fillRect(W - w - 10, y0 - 18, w, L.length * 17 + 10);
      c.fillStyle = '#9f9'; L.forEach((l, i) => c.fillText(l, W - w - 2, y0 + i * 17));
      c.font = '16px monospace';
    }
    c.fillStyle = '#889';
    if (!touch) c.fillText('Left/Right drive  Up/Down aim  Tab/Shift+Tab or 1-8 weapon  LMB target (Homing)  Space hold=power, tap in flight=special  Enter end turn  C/click own car = switch (before moving)  Left/Right in flight=steer/tilt  Wheel zoom  RMB pan  F view', 12, H - 12);
    const os = this.ctlSat();
    if (os) {
      c.fillStyle = '#ade'; c.textAlign = 'center';
      c.fillText(`SAT  Up/Down faster/slower  Left/Right out/in (weak)  RCS ${os.rcs > 0 ? os.rcs.toFixed(1) + "s" : "EMPTY"}` + (mySats().length > 1 && G.state === "aim" ? `  N = next sat (${mySats().indexOf(os) + 1}/${mySats().length})` : "") +
        `  Space = bomb (${os.bombs} left)` + '  Enter = done', W / 2, H - 80);
      c.textAlign = 'left';
    } else if (G.state === 'aim' && weapon().satCtl) {
      c.fillStyle = '#ade'; c.textAlign = 'center'; c.fillText('no satellite in space', W / 2, H - 80); c.textAlign = 'left';
    }
    if (G.noteT > 0) { // event banner
      c.fillStyle = '#fc6'; c.textAlign = 'center'; c.font = '32px monospace';
      c.fillText(G.note, W / 2, top ? top + 60 : 80); c.font = '16px monospace'; c.textAlign = 'left';
    }
    if (Spore.msgT > performance.now()) { // local banner (this PC only): spores found
      c.fillStyle = '#8e6'; c.textAlign = 'center'; c.font = '28px monospace';
      c.fillText(Spore.msg, W / 2, (top ? top + 60 : 80) + (G.noteT > 0 ? 40 : 0)); c.font = '16px monospace'; c.textAlign = 'left';
    }
    if (G.state === 'wait' && !G.cur && G.msg) { // EMP skip
      c.fillStyle = '#6cf'; c.textAlign = 'center'; c.font = '28px monospace';
      c.fillText(G.msg, W / 2, H / 2); c.font = '16px monospace'; c.textAlign = 'left';
    }
    if (G.state === 'aim' || os) { // power bar, fuel bar for lift engine, or RCS fuel of the sat I steer (launch too)
      const lift = !os && weapon().lift, v = os ? Math.max(0, os.rcs) / CFG.rcsFuel : lift ? Math.max(0, G.cur.fuel) / CFG.liftFuel : G.power;
      const u = Math.min(this.cv.width, this.cv.height) / 100 / k, bx = touch ? 3 * u : W / 2 - 150, bw = touch ? 32 * u : 300, by = touch ? H - 18 * u - 20 : H - 50; // touch: above the SPACE button, same width
      c.strokeStyle = '#fff'; c.strokeRect(bx, by, bw, 14);
      c.fillStyle = os ? '#6de' : lift ? '#4af' : '#f84'; c.fillRect(bx, by, bw * v, 14);
    }
    if (Dbg.on) Dbg.panel(c, W, H); // bot debug: decisions, pause banner
    if (G.rt > 0 && G.state !== 'aim') {
      c.fillStyle = '#fd6'; c.textAlign = 'center';
      c.fillText(`retreat ${G.rt.toFixed(1)}s`, W / 2, H - 60); c.textAlign = 'left';
    }
    if (G.state === 'over') {
      const S = G.stats ? G.stats.map((s, i) => ({ ...s, i })).sort((a, b) => b.dmg - a.dmg) : [], y0 = H / 2 - 40 - S.length * 10;
      c.textAlign = 'center'; c.fillStyle = '#fff';
      c.font = '48px monospace'; c.fillText(G.msg, W / 2, y0);
      c.font = '20px monospace'; c.fillText(Net.role === 'client' ? 'host picks: restart or menu' : 'R = restart   M = menu', W / 2, y0 + 36);
      if (S.length) this.summary(S, W, y0 + 76);
      c.textAlign = 'left';
    }
    if (G.paused) {
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, W, H);
      c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '48px monospace'; c.fillText('PAUSED', W / 2, H / 2);
      c.font = '18px monospace'; c.fillText(Net.role === 'client' ? 'host paused the game' : Pad.on ? 'PLAY = continue' : 'P = continue', W / 2, H / 2 + 34);
      c.font = '16px monospace'; c.textAlign = 'left';
    }
    if (G.quitT && performance.now() - G.quitT < 2000) {
      c.textAlign = 'center'; c.fillStyle = '#fd6'; c.font = '20px monospace';
      c.fillText(Net.role === 'client' ? 'Esc again = leave this game' : 'Esc again = quit to menu', W / 2, H / 2 - 70);
      c.font = '16px monospace'; c.textAlign = 'left';
    }
    if (Net.wantRoom) { c.textAlign = 'center'; c.fillStyle = '#f86'; c.fillText(Net.status, W / 2, 110); c.textAlign = 'left'; }
  },
};
