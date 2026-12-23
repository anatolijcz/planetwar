// Cars, shots, booms. Caveman simple.
// Car x,y = bottom point (wheels). u = up dir (against gravity).
const Ents = { cars: [], shots: [], booms: [], mines: [], fires: [], gush: [], lights: [], lava: [], flows: [], vents: [], beacons: [], falls: [], ore: [], vaults: [], mothers: [] };

function upDir(c) {
  const g = World.grav(c.x, c.y), l = Math.hypot(g.x, g.y);
  if (l > 1e-3) { c.ux = -g.x / l; c.uy = -g.y / l; }
}

// car stats: its class, or standard car
function CK(c) { return CFG.classes[c.cls] || CFG.stdCar; }
// cls = class name (no class = standard car, all weapons)
function newCar(team, pi, ang, cls) {
  const p = World.planets[pi], d = p.r + p.hill + 30, k = CFG.classes[cls];
  const ammo = CFG.weapons.map(w => w.beacon && G.opt.mode !== 'beacons' || w.ore && G.opt.mode !== 'ore rush' ? 0 : w.fogOnly ? (G.opt.fog === 'on' ? w.ammo : 0) : w.lift || w.endTurn || w.dropOre ? -1
    : k ? (k.w[w.name] === undefined ? 0 : k.w[w.name]) : w.ammo === undefined ? -1 : w.ammo); // -1 = unlimited
  const c = { team, hp: 100, x: p.x + Math.cos(ang) * d, y: p.y + Math.sin(ang) * d,
    vx: 0, vy: 0, ground: false, ux: Math.cos(ang), uy: Math.sin(ang), aim: 45, dead: false, rot: ang, fuel: 0, ammo, id: Ents.cars.length }; // id: same on all PCs (fog)
  if (k) { c.cls = cls; c.hp = k.hp; }
  return c;
}
// weapon i in this car's kit at all (class cars carry few)
function carries(c, i) { const k = CFG.classes[c.cls]; if (CFG.weapons[i].ore && G.opt.mode !== 'ore rush') return false; if (CFG.weapons[i].fogOnly) return G.opt.fog === 'on' && Fog.live; return !k || CFG.weapons[i].dropOre || CFG.weapons[i].lift || CFG.weapons[i].endTurn || k.w[CFG.weapons[i].name] !== undefined; }

// rock under middle or under either wheel (one pixel under a wheel holds the car too)
function onFloor(c) {
  const z = 5 * CK(c).size, bx = c.x - c.ux * 1.5, by = c.y - c.uy * 1.5;
  return World.solid(bx, by) || World.solid(bx - c.uy * z, by + c.ux * z) || World.solid(bx + c.uy * z, by - c.ux * z);
}

// c.rot = body up angle. Ground: follows gravity. Flight: Left/Right tilt, else eases back upright.
function carStep(c, dt, drive, lift) {
  upDir(c);
  const k = CK(c), gu = Math.atan2(c.uy, c.ux);
  if (c.ground) {
    c.rot = gu; c.chute = false;
    if (lift && c.fuel > 0) { c.ground = false; c.x += c.ux * 2; c.y += c.uy * 2; } // take off
    else if (!onFloor(c)) { c.ground = false; c.vx = c.vy = 0; } // rock gone, fall
    else { if (drive) driveStep(c, drive * CFG.driveSpeed * k.drive * dt, k.climb); return; }
  }
  // fly / fall
  c.lifting = lift && c.fuel > 0;
  if (drive) c.rot += drive * CFG.liftTurn * Math.PI / 180 * dt;
  else if (!c.lifting) {
    const da = Math.atan2(Math.sin(gu - c.rot), Math.cos(gu - c.rot));
    c.rot += Math.max(-1.5 * dt, Math.min(1.5 * dt, da));
  }
  if (c.lifting) {
    c.fuel -= dt; c.chute = false;
    const s0 = Math.hypot(c.vx, c.vy);
    c.vx += Math.cos(c.rot) * k.lift * dt; c.vy += Math.sin(c.rot) * k.lift * dt;
    const s1 = Math.hypot(c.vx, c.vy), mx = Math.max(k.liftMax, s0); // engine can't push past liftMax
    if (s1 > mx) { c.vx *= mx / s1; c.vy *= mx / s1; }
  }
  const g = World.grav(c.x, c.y), air = World.air(c.x, c.y);
  if (World.inGas(c.x, c.y)) c.hp -= CFG.gasDmg * dt; // gas giant pressure
  c.vx += g.x * dt; c.vy += g.y * dt;
  // chute: falling fast at ground close ahead
  const sp0 = Math.hypot(c.vx, c.vy);
  if (!c.lifting && !c.chute && air && sp0 > CFG.fallSafe && c.vx * g.x + c.vy * g.y > 0) {
    for (let t = 0; t < CFG.chuteLook; t += 4)
      if (World.solid(c.x + c.vx / sp0 * t, c.y + c.vy / sp0 * t)) { c.chute = true; Snd.pop(c.x, c.y); break; }
  }
  if (air) { const f = Math.max(0, 1 - (CFG.drag + (c.chute ? CFG.chuteDrag : 0)) / Math.sqrt(k.mass) * air * dt); c.vx *= f; c.vy *= f; }
  const sp = Math.hypot(c.vx, c.vy), n = Math.max(1, Math.ceil(sp * dt));
  for (let k = 0; k < n; k++) {
    const nx = c.x + c.vx * dt / n, ny = c.y + c.vy * dt / n;
    if (World.solid(nx, ny)) {
      const tx = -c.uy, ty = c.ux, vt = c.vx * tx + c.vy * ty;
      land(c, sp);
      if (!c.ground) { // hit corner / wall side: step aside off it (else stuck there forever)
        let s = Math.sign(vt) || (World.solid(c.x + tx * 2, c.y + ty * 2) ? -1 : 1);
        if (World.solid(c.x + tx * s, c.y + ty * s)) s = -s;
        if (World.solid(c.x + tx * s, c.y + ty * s)) c.ground = true; // wedged: just stand
        else { c.x += tx * s; c.y += ty * s; }
      }
      return;
    }
    c.x = nx; c.y = ny;
  }
}

function land(c, sp) {
  c.vx = c.vy = 0;
  c.ground = onFloor(c); // hit wall sideways = not ground, slide down next step
  if (sp > CFG.fallSafe) c.hp -= (sp - CFG.fallSafe) * CFG.fallDmg * Math.sqrt(CK(c).mass); // heavy hits harder
}

// walk along floor in 1u steps, drop down to floor, stop at too steep.
// Slope judged over 'look' u ahead, not per step: pixel stairs made short steps look too steep.
function driveStep(c, dist, climb) {
  const n = Math.ceil(Math.abs(dist)), s = dist / n;
  const look = 5 * Math.sign(dist), maxRise = 5 * Math.tan(climb * Math.PI / 180) + 0.5;
  for (let k = 0; k < n; k++) {
    let px = c.x - c.uy * look, py = c.y + c.ux * look, r = 0;
    while (World.solid(px, py) && r <= maxRise) { px += c.ux * 0.5; py += c.uy * 0.5; r += 0.5; }
    if (World.solid(px, py)) return; // too steep
    let nx = c.x - c.uy * s, ny = c.y + c.ux * s, up = 0;
    while (World.solid(nx, ny) && up < 4) { nx += c.ux * 0.25; ny += c.uy * 0.25; up += 0.25; }
    if (World.solid(nx, ny)) return; // thin wall
    let dn = 0;
    while (!World.solid(nx - c.ux, ny - c.uy) && dn < 3) { nx -= c.ux * 0.25; ny -= c.uy * 0.25; dn += 0.25; }
    c.x = nx; c.y = ny;
    if (!onFloor(c)) { c.ground = false; return; } // off ledge
  }
}

// aim 0 = right along ground, 90 = straight up
function aimDir(c) {
  const a = c.aim * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  return { x: -c.uy * ca + c.ux * sa, y: c.ux * ca + c.uy * sa };
}

function fire(c, power, w) {
  const d = aimDir(c), sp = power * CFG.maxShot * (w.speed || 1), z = CK(c).size;
  const s = { x: c.x + c.ux * 10 * z + d.x * 14 * z, y: c.y + c.uy * 10 * z + d.y * 14 * z,
    vx: d.x * sp, vy: d.y * sp, age: 0, w, dead: false };
  Ents.shots.push(s);
  return s;
}

// laser ray from car barrel: march until rock or car. returns end point + car hit
// T = energy left where it ends (air eats it), seg = [x, y, T] every 100 u for drawing the fade
function laserRay(c, range) {
  const d = aimDir(c);
  const z = CK(c).size, x0 = c.x + (c.ux * 10 + d.x * 14) * z, y0 = c.y + (c.uy * 10 + d.y * 14) * z, seg = [];
  let tau = 0;
  const end = (x, y, car) => { const T = Math.round(Math.exp(-tau) * 100) / 100; return car ? { x0, y0, x, y, car, T, seg } : { x0, y0, x, y, T, seg }; };
  for (let t = 0; t < range; t += 2) {
    const x = x0 + d.x * t, y = y0 + d.y * t;
    tau += World.thick(x, y) * 2 * CFG.laserAtt;
    if (t % 100 === 0 && t) seg.push(Math.round(x), Math.round(y), Math.round(Math.exp(-tau) * 100) / 100);
    if (World.solid(x, y)) return end(x, y);
    const hit = carAt(x, y, c);
    if (hit) return end(x, y, hit);
  }
  return end(x0 + d.x * range, y0 + d.y * range);
}

// car body hit: circle 8 up from wheels, r 11, both x class size
function carAt(x, y, not) {
  return Ents.cars.find(c => { if (c.dead || c === not) return false; const z = CK(c).size; return Math.hypot(c.x + c.ux * 8 * z - x, c.y + c.uy * 8 * z - y) < 11 * z; });
}
function hitCar(x, y) { return !!carAt(x, y); }
// standing treasury body (house 24 wide, roof to 26 up) at point: direct hits stop there
function vaultAt(x, y) {
  for (const v of Ents.vaults) {
    if (v.down) continue;
    const g = World.grav(v.x, v.y), gl = Math.hypot(g.x, g.y) || 1, ux = -g.x / gl, uy = -g.y / gl, dx = x - v.x, dy = y - v.y;
    const h = dx * ux + dy * uy, t = Math.abs(-dx * uy + dy * ux);
    if (h > -2 && h < 26 && t < (h < 15 ? 13 : 15 - (h - 15) * 1.4)) return v;
  }
  return null;
}

// satellite hit by other shot (sats are 8u targets)
function satAt(s) {
  return Ents.shots.find(o => o !== s && o !== s.src && o.w.sat && !o.dead && Math.hypot(o.x - s.x, o.y - s.y) < 8);
}

function nearestPlanet(x, y) {
  let best = null, bd = 1e18;
  for (const p of World.planets) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
  return best;
}

// planet pull only (same formula as World.grav, one planet)
function gravOf(p, x, y) {
  const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
  if (d >= p.reach || d < 1e-3) return { x: 0, y: 0 };
  const dd = Math.max(d, p.r * 0.2), fade = Math.min(1, (p.reach - d) / (p.reach * 0.3));
  const g = CFG.G * p.gs * Math.pow(p.r / dd, p.fo) * fade;
  return { x: dx / d * g, y: dy / d * g };
}

// predicted path around nearest planet: one lap max, stops at ground
// aim preview: plain throw (gravity + air drag, no engines). Dot every 0.1 s, stop at rock / box / 8 s
function predictShot(c, power, w) {
  const s = fire(c, Math.max(power, 0.02), w), pts = [], dt = 1 / 60;
  Ents.shots.pop(); // fire() added it; just want start pos/vel
  let { x, y, vx, vy } = s;
  for (let i = 1; i <= 480; i++) {
    const g = knownPull(x, y); // fog: unknown planets do not pull the line
    vx += g.x * dt; vy += g.y * dt;
    const air = World.air(x, y);
    if (air) { const k = Math.max(0, 1 - (CFG.drag + (w.drag || 0)) * air * dt); vx *= k; vy *= k; }
    x += vx * dt; y += vy * dt;
    if (knownSolid(x, y) || World.far(x, y) || World.zap(x, y)) { pts.push(x, y); break; }
    if (i % 6 === 0) pts.push(x, y);
  }
  return pts;
}

// all planets pull + air drag, same step as the game (1/120 s) so it matches. stops: hits a planet, leaves the world, 1 loop round start planet, 120 s
function predictOrbit(s) {
  const p = nearestPlanet(s.x, s.y), pts = [], dt = 1 / 120;
  let x = s.x, y = s.y, vx = s.vx, vy = s.vy, turned = 0, a0 = Math.atan2(y - p.y, x - p.x);
  for (let i = 0; i < 14400; i++) {
    const g = knownPull(x, y), air = World.air(x, y);
    vx += g.x * dt; vy += g.y * dt;
    if (air) { const k = Math.max(0, 1 - (CFG.drag + (s.w.drag || 0)) * air * dt); vx *= k; vy *= k; }
    x += vx * dt; y += vy * dt;
    if (i % 12 === 11) pts.push(x, y); // point each 0.1 s
    if (World.planets.some(q => !Fog.unk.has(q) && Math.hypot(x - q.x, y - q.y) < q.r) || World.far(x, y) || World.zap(x, y)) break; // hits a planet (rough) / gone
    const a = Math.atan2(y - p.y, x - p.x);
    turned += Math.atan2(Math.sin(a - a0), Math.cos(a - a0)); a0 = a;
    if (Math.abs(turned) > 6.3) break;
  }
  return pts;
}

// sat RCS: in.pro = +1 faster / -1 slower (along flight), in.rad = +out / -in (weak: rcsSide of thrust + of fuel use)
function rcsStep(s, inp, dt) {
  if (!inp || s.rcs <= 0 || (!inp.pro && !inp.rad)) return;
  const l = Math.hypot(s.vx, s.vy) || 1, p = nearestPlanet(s.x, s.y), k = CFG.rcsSide;
  const rx = s.x - p.x, ry = s.y - p.y, rl = Math.hypot(rx, ry) || 1, a = CFG.rcsAcc * dt;
  s.vx += (s.vx / l * inp.pro + rx / rl * inp.rad * k) * a;
  s.vy += (s.vy / l * inp.pro + ry / rl * inp.rad * k) * a;
  s.rcs -= dt * (Math.abs(inp.pro) + Math.abs(inp.rad) * k);
}

// Space tap in flight: split / open chute / light 2nd engine
function tapShot(s) {
  if (s.w.split) split(s);
  else if (s.w.chute) { s.chute = true; Snd.pop(s.x, s.y); }
  else if (s.w.thrust2 && !s.boosted) { s.boosted = true; s.bt = s.w.burn2; }
}

function push(s, a, dt) {
  const l = Math.hypot(s.vx, s.vy) || 1;
  s.vx += s.vx / l * a * dt; s.vy += s.vy / l * a * dt;
}

function shotStep(s, dt) {
  if (s.dead) return;
  if (s.w.drill) { // drill head: straight line, no gravity, cuts every 4 u. Hard rock = same width, slower (same time, less deep)
    const st = s.w.speed * dt, f = (s.w.r + 2) / s.w.speed, mv = st / Math.max(1, World.hard(s.x + s.vx * f, s.y + s.vy * f)); // rock just ahead of the hole
    s.x += s.vx / s.w.speed * mv; s.y += s.vy / s.w.speed * mv; s.dd = (s.dd || 0) + st; s.cut = (s.cut || 0) + st;
    if (s.cut >= 4) { s.cut = 0; const br = World.carve(s.x, s.y, s.w.r, true, true); if (br) breach(br); }
    if (s.dd >= s.w.len || World.far(s.x, s.y)) s.dead = true;
    hazardHit(s);
    return;
  }
  if (s.w.build) { // builder head: lays concrete every 3 u, cars' bodies keep clear
    const st = s.w.speed * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.dd = (s.dd || 0) + st; s.cut = (s.cut || 0) + st;
    if (s.cut >= 3 || s.dd === st) {
      s.cut = 0;
      World.fill(s.x, s.y, s.w.r, Ents.cars.filter(c => !c.dead).map(c => { const z = CK(c).size; return [Math.round(c.x + c.ux * 8 * z), Math.round(c.y + c.uy * 8 * z), 13 * z]; }));
    }
    if (s.dd >= s.w.len) s.dead = true;
    hazardHit(s);
    return;
  }
  const dig = s.dug !== undefined; // boring through rock: fly straight
  if (!dig) {
    const g = World.grav(s.x, s.y);
    s.vx += g.x * dt; s.vy += g.y * dt;
    const air = World.air(s.x, s.y);
    if (air) {
      const f = Math.max(0, 1 - (CFG.drag + (s.w.drag || 0) + (s.chute ? s.w.chute : 0)) * air * dt); s.vx *= f; s.vy *= f;
    }
  }
  if (s.w.sat) rcsStep(s, s.rcsIn, dt);
  if (s.w.meteor) { // burns in air; blast/dmg follow size (1 = Heavy)
    const air = World.air(s.x, s.y);
    s.burning = air > 0;
    if (s.burning) s.size -= CFG.meteorBurn * air * Math.hypot(s.vx, s.vy) * dt;
    if (s.size < 0.15) { s.dead = true; return; } // burned up
    s.w = { meteor: true, blast: 70 * s.size, dmg: 70 * s.size };
  }
  if (s.w.life && s.age > s.w.life) { s.dead = true; return; }
  if (!s.w.sat && s.age > CFG.shotMaxAge) { s.dead = true; return; } // stuck in orbit: gone (satellites stay)
  if (s.w.fuse && !s.w.mine && s.age > s.w.fuse) { boom(s.x, s.y, s.w); s.dead = true; return; } // bouncer timer
  if (s.w.thrust && s.age < s.w.burn) push(s, s.w.thrust, dt);
  if (s.bt > 0) { push(s, s.w.thrust2, dt); s.bt -= dt; }
  if (s.w.home && s.tgt && s.age > s.w.delay && s.age < s.w.burn) { // homing: turn toward target, limited
    const cur = Math.atan2(s.vy, s.vx), want = Math.atan2(s.tgt.y - s.y, s.tgt.x - s.x);
    let da = want - cur;
    da = Math.atan2(Math.sin(da), Math.cos(da)); // wrap -pi..pi
    const mx = s.w.turn * Math.PI / 180 * dt, a = Math.max(-mx, Math.min(mx, da));
    const ca = Math.cos(a), sa = Math.sin(a), vx = s.vx;
    s.vx = vx * ca - s.vy * sa; s.vy = vx * sa + s.vy * ca;
  }
  if (s.w.maxSpd) { const l = Math.hypot(s.vx, s.vy); if (l > s.w.maxSpd) { s.vx *= s.w.maxSpd / l; s.vy *= s.w.maxSpd / l; } }
  if (s.w.cruise && s.age < s.w.burn) { // guided: steer, hold speed
    const a = (s.steerIn || 0) * s.w.steer * Math.PI / 180 * dt, ca = Math.cos(a), sa = Math.sin(a);
    const vx = s.vx * ca - s.vy * sa, vy = s.vx * sa + s.vy * ca, l = Math.hypot(vx, vy) || 1;
    s.vx = vx / l * s.w.cruise; s.vy = vy / l * s.w.cruise;
  }
  s.age += dt;
  const sp = Math.hypot(s.vx, s.vy), n = Math.max(1, Math.ceil(sp * dt / 2));
  for (let k = 0; k < n; k++) {
    s.x += s.vx * dt / n; s.y += s.vy * dt / n;
    const car = carAt(s.x, s.y);
    let hit = !!car;
    if (car && s.w.hit) car.hp -= s.w.hit; // pellet: direct hit dmg
    const sat = satAt(s);
    if (sat) { sat.dead = true; boom(sat.x, sat.y, sat.w); hit = true; } // shot kills satellite
    if (!hit && Ents.vaults.length && vaultAt(s.x, s.y)) hit = true; // treasury: solid to shots
    if (s.w.beacon) { // stick where it lands (car hit too)
      if (hit || World.solid(s.x, s.y)) {
        Ents.beacons.push({ x: s.x - s.vx * dt / n, y: s.y - s.vy * dt / n, team: s.team });
        Snd.beep(s.x, s.y); s.dead = true; return;
      }
      continue;
    }
    if (s.w.spore) { // flying spores: seed where they land on rock
      if (hit || World.solid(s.x, s.y)) { if (!hit) Spore.seed(s.x - s.vx * dt / n, s.y - s.vy * dt / n, s.w.spore, true); s.dead = true; return; }
      continue;
    }
    if (s.w.cargo && (hit || World.solid(s.x, s.y))) { cargoLand(s, s.x - s.vx * dt / n, s.y - s.vy * dt / n); return; }
    if (s.w.concrete && (hit || World.solid(s.x, s.y))) { // set as rock blob; cars keep room
      World.fill(s.x - s.vx * dt / n, s.y - s.vy * dt / n, CFG.concreteR, Ents.cars.filter(c => !c.dead).map(c => [Math.round(c.x), Math.round(c.y)]));
      Snd.bounce(s.x, s.y); s.dead = true; return;
    }
    if (s.w.light && (hit || World.solid(s.x, s.y))) { // star shell: light where it lands
      Ents.lights.push({ x: s.x - s.vx * dt / n, y: s.y - s.vy * dt / n, r: s.w.r, b: G.gt, life: s.w.life, side: G.side[s.team] }); Snd.bounce(s.x, s.y); s.dead = true; return;
    }
    if (s.w.fire || s.w.lava) { // fire drop / lava blob: stick where it lands
      if (hit || World.solid(s.x, s.y)) {
        const x = s.x - s.vx * dt / n, y = s.y - s.vy * dt / n;
        if (s.w.lava) addLava(x, y); else Ents.fires.push({ x, y, b: G.gt, sz: 0.6 + Math.random() * 0.8 }); // b = born at game time: fire never changes = tiny snapshots
        s.dead = true; return;
      }
      continue;
    }
    if (s.w.split && s.w.sub.fire && (hit || World.solid(s.x, s.y))) { // napalm hit ground: splash up
      s.x -= s.vx * dt / n; s.y -= s.vy * dt / n;
      boom(s.x, s.y, s.w); splash(s); return;
    }
    if (dig) { const f = (s.w.tunnel + 2) / (sp || 1); s.dug += sp * dt / n * Math.max(1, World.hard(s.x + s.vx * f, s.y + s.vy * f)); const br = World.carve(s.x, s.y, s.w.tunnel, true, true); if (br) breach(br); hit = hit || s.dug >= s.w.dig; }
    else if (World.solid(s.x, s.y)) {
      if (s.w.bounce && !hit) { // step back, mirror speed on ground normal
        s.x -= s.vx * dt / n; s.y -= s.vy * dt / n;
        let nx = 0, ny = 0, hard = Math.hypot(s.vx, s.vy) > 40;
        for (let a = 0; a < 6.28; a += 0.4) {
          const cx = Math.cos(a), cy = Math.sin(a);
          if (World.solid(s.x + cx * 4, s.y + cy * 4)) { nx -= cx; ny -= cy; }
        }
        const nl = Math.hypot(nx, ny);
        if (nl > 0) {
          nx /= nl; ny /= nl;
          const vn = s.vx * nx + s.vy * ny;
          hard = vn < -40; // resting / rolling: no click each step
          if (vn < 0) { s.vx -= 2 * vn * nx; s.vy -= 2 * vn * ny; }
        } else { s.vx = -s.vx; s.vy = -s.vy; }
        s.vx *= s.w.bounce; s.vy *= s.w.bounce; if (hard) Snd.bounce(s.x, s.y);
        return;
      }
      if (s.w.mine) { // step back out of rock, become mine
        Ents.mines.push({ x: s.x - s.vx * dt / n, y: s.y - s.vy * dt / n, vx: 0, vy: 0, stuck: true, t: 0, fuse: -1, w: s.w, team: s.team });
        s.dead = true; return;
      }
      if (s.w.dig && s.boosted) s.dug = 0; // start boring
      else hit = true;
    }
    if (hit) { boom(s.x, s.y, s.w, dig); if (s.w.meteor) meteorLava(s, s.x - s.vx * dt / n, s.y - s.vy * dt / n); s.dead = true; return; } // underground = round
  }
  if (World.far(s.x, s.y)) s.dead = true; // lost
  hazardHit(s);
}

// in star = boom, in black hole = gone silent. true = dead
function hazardHit(o) {
  const h = !o.dead && World.zap(o.x, o.y);
  if (!h) return false;
  o.dead = true;
  if (h.star && o.w && o.w.blast) boom(o.x, o.y, o.w);
  return true;
}

// mine: sits on ground, falls if ground gone, wakes on near car
function mineStep(m, dt) {
  m.t += dt;
  const g = World.grav(m.x, m.y), gl = Math.hypot(g.x, g.y) || 1;
  if (m.stuck && !World.solid(m.x + g.x / gl * 2, m.y + g.y / gl * 2)) m.stuck = false; // rock gone
  if (!m.stuck) {
    m.vx += g.x * dt; m.vy += g.y * dt;
    const n = Math.max(1, Math.ceil(Math.hypot(m.vx, m.vy) * dt));
    for (let k = 0; k < n; k++) {
      const nx = m.x + m.vx * dt / n, ny = m.y + m.vy * dt / n;
      if (World.solid(nx, ny)) { m.stuck = true; m.vx = m.vy = 0; break; }
      m.x = nx; m.y = ny;
    }
    if (World.far(m.x, m.y)) m.dead = true;
    if (hazardHit(m)) return;
  }
  if (m.fuse < 0 && m.t > m.w.arm &&
      Ents.cars.some(c => !c.dead && Math.hypot(c.x + c.ux * 6 - m.x, c.y + c.uy * 6 - m.y) < m.w.trig)) { m.fuse = m.w.fuse; Snd.beep(m.x, m.y); }
  if (m.fuse >= 0) { m.fuse -= dt; if (m.fuse < 0) { m.dead = true; boom(m.x, m.y, m.w); } }
}

// random event: meteors fall on a random planet from far out
function meteorShower() {
  const p = World.planets[Math.floor(Math.random() * World.planets.length)];
  const [n0, n1] = CFG.meteorCount, n = n0 + Math.floor(Math.random() * (n1 - n0 + 1));
  const a = Math.random() * 6.28;
  for (let k = 0; k < n; k++) {
    const aa = a + (Math.random() - 0.5) * 0.6, d = p.r * 4 + k * 200 + Math.random() * 100; // staggered
    const x = p.x + Math.cos(aa) * d, y = p.y + Math.sin(aa) * d;
    const ta = Math.random() * 6.28, tx = p.x + Math.cos(ta) * p.r * 0.6, ty = p.y + Math.sin(ta) * p.r * 0.6; // aim somewhere on planet
    const l = Math.hypot(tx - x, ty - y), v = 250 + Math.random() * 200;
    const [s0, s1] = CFG.meteorSize, r = Math.random();
    Ents.shots.push({ x, y, vx: (tx - x) / l * v, vy: (ty - y) / l * v, age: 0, dead: false, tn: -1,
      size: s0 + (s1 - s0) * r * r, w: { meteor: true, blast: 0, dmg: 0 } }); // r*r: big ones rare
  }
}

// random event: shake a planet, smooth it, hurt and bounce cars on it
function earthquake() {
  const p = World.planets[Math.floor(Math.random() * World.planets.length)];
  World.smooth(p, CFG.quakeSmooth, CFG.quakeWin);
  for (const c of Ents.cars) {
    if (c.dead || Math.hypot(c.x - p.x, c.y - p.y) > p.r * 1.5) continue;
    c.hp -= CFG.quakeDmg;
    c.ground = false; c.vx = c.ux * 80 + (Math.random() - 0.5) * 60; c.vy = c.uy * 80 + (Math.random() - 0.5) * 60;
  }
  return p;
}

// cluster: shot gone, N bomblets fan out
function split(s) {
  Snd.split(s.x, s.y);
  const n = s.w.split, a0 = Math.atan2(s.vy, s.vx), sp = Math.hypot(s.vx, s.vy);
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / (n - 1) - 0.5) * (s.w.spread || 0.8), v = sp * (0.85 + Math.random() * 0.3);
    Ents.shots.push({ x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, w: s.w.sub, dead: false, tn: s.tn, team: s.team });
  }
  s.dead = true;
}

// napalm on ground: drops jump up and around
function splash(s) {
  const g = World.grav(s.x, s.y), a0 = Math.atan2(-g.y, -g.x);
  for (let k = 0; k < s.w.split; k++) {
    const a = a0 + (Math.random() - 0.5) * (s.w.splash || 2.6), v = 60 + Math.random() * 100;
    Ents.shots.push({ x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, w: s.w.sub, dead: false, tn: s.tn });
  }
  s.dead = true;
}

// flames: age out, die if ground gone; burn near cars all the time (like lava, weaker)
function fireStep(dt) {
  for (const f of Ents.fires) {
    let ground = false;
    for (let a = 0; a < 6.28 && !ground; a += 0.8) ground = World.solid(f.x + Math.cos(a) * 3, f.y + Math.sin(a) * 3);
    if (!ground || G.gt - f.b > CFG.fireLife) f.dead = true;
  }
  Ents.fires = Ents.fires.filter(f => !f.dead);
  if (!Ents.fires.length) return;
  for (const c of Ents.cars)
    if (!c.dead && Ents.fires.some(f => Math.hypot(c.x + c.ux * 6 - f.x, c.y + c.uy * 6 - f.y) < CFG.fireR)) c.hp -= CFG.fireDps * dt;
}

function boom(x, y, w, round) {
  if (w.blast > 0) Spore.blast(x, y, w.blast); // spores near die, some fly off
  const br = World.carve(x, y, w.blast, round);
  if (br) breach(br);
  Snd.boom(w.blast, x, y, w.emp);
  if (w.emp) // EMP: cars near are off for N own turns
    for (const c of Ents.cars) if (!c.dead && Math.hypot(c.x - x, c.y - y) < w.emp) { c.emp = w.empTurns; c.fuel = 0; }
  Ents.booms.push(w.emp ? { x, y, r: w.blast, t: 0, emp: w.emp, life: 1.4 } : { x, y, r: w.blast, t: 0 }); // emp: blue ball of its reach
  for (const b of Ents.beacons) if (Math.hypot(b.x - x, b.y - y) < w.blast + CFG.beaconHit) b.dead = true;
  if (Ents.vaults.length) vaultHit(x, y, w);
  Ents.beacons = Ents.beacons.filter(b => !b.dead);
  for (const m of Ents.mines) // chain: blast lights near mines
    if (!m.dead && m.fuse < 0 && Math.hypot(m.x - x, m.y - y) < w.blast * 1.3) m.fuse = 0.15;
  const R = w.blast * 1.6;
  for (const m of Ents.mothers) { const d = Math.hypot(m.x - x, m.y - y); if (d < R) m.hp -= w.dmg * (1 - d / R); } // mother spores: hurt like cars
  for (const c of Ents.cars) {
    if (c.dead) continue;
    const cx = c.x + c.ux * 8, cy = c.y + c.uy * 8, d = Math.hypot(cx - x, cy - y);
    if (d >= R) continue;
    const f = 1 - d / R, l = Math.max(d, 1);
    c.hp -= w.dmg * f;
    const kn = 250 / CK(c).mass; c.vx += (cx - x) / l * f * kn; c.vy += (cy - y) / l * f * kn; // knock, heavy = less
    c.ground = false;
  }
}

// ---- volcanoes & lava ----
const rnd = r => r[0] + Math.random() * (r[1] - r[0]);

// solar storm: one wave. Spot on the sun sweeps once across the storm arc in dur s (garden sprinkler) = one spiral arm, sparse, uneven.
// Each blob flies straight out; where it is comes from time alone, so a PC needs only the seed (no snapshot data). Rock = blob gone
function makeFlare(h, seed, t0) {
  const F = CFG.flare, b = [];
  let s = seed >>> 0;
  const R = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; // same on all PCs
  const c = R() * 6.2832, ph = R() * 6.2832, half = F.arc * Math.PI, dir = (R(), 1); // c = storm middle, dir 1 = sweep always clockwise on screen (y down). R() kept so rest of seed same
  for (let k = 0; b.length < F.n && k < F.n * 40; k++) {
    const te = R() * F.dur, d = dir * half * (2 * te / F.dur - 1), th = c + d; // nozzle: one pass edge to edge
    if (R() < 0.35) continue; // gaps
    const e = (0.35 + 0.65 * R()) * (0.5 + 0.5 * Math.sin(d * 9 + ph)); // uneven: some angles get much less
    b.push({ a: th + (R() - 0.5) * F.width, v: F.speed[0] + R() * (F.speed[1] - F.speed[0]), te, e, dead: false });
  }
  return { h, t0, b };
}
// blob k at game time T: null = not out yet / gone. e = energy left (falls to 0 at reach)
function flareAt(f, o, T) {
  const age = T - f.t0 - o.te;
  if (o.dead || age < 0) return null;
  const h = f.h, d = h.r + o.v * age, end = CFG.flare.reach * h.r;
  if (d > end) { o.dead = true; return null; }
  const x = h.x + Math.cos(o.a) * d, y = h.y + Math.sin(o.a) * d;
  if (World.solid(x, y)) { o.dead = true; return null; } // hit rock: fades out
  return { x, y, d: d - h.r, e: o.e * (1 - (d - h.r) / (end - h.r)) };
}
// host: cars near blobs soak up energy -> EMP 1 or 2 turns. Storm over = gone, exposure reset
function flareStep(dt) {
  const F = CFG.flare;
  for (const f of World.flares) {
    for (const o of f.b) {
      const p = flareAt(f, o, G.gt);
      if (!p) continue;
      const r = F.hitR + F.spread * p.d;
      for (const c of Ents.cars) {
        if (c.dead || Math.abs(c.x - p.x) > r || Math.abs(c.y - p.y) > r || Math.hypot(c.x - p.x, c.y - p.y) > r) continue;
        c.fx = (c.fx || 0) + p.e * dt;
        const lv = c.fx > F.jam2 ? 2 : c.fx > F.jam1 ? 1 : 0;
        if (lv > (c.fl || 0)) { c.fl = lv; c.emp = Math.max(c.emp || 0, lv); c.fuel = 0; } // jammed now (more exposure = longer)
      }
    }
    if (f.b.every(o => o.dead)) f.done = true;
  }
  if (World.flares.some(f => f.done)) {
    World.flares = World.flares.filter(f => !f.done);
    if (!World.flares.length) for (const c of Ents.cars) { delete c.fx; delete c.fl; }
  }
}

function addLava(x, y) { Ents.lava.push({ x, y, b: G.gt, life: rnd(CFG.lavaLife), sz: 0.7 + Math.random() * 0.6 }); } // b = born at game time: blob never changes = tiny snapshots

// each volcano erupts on own timer, any game state. Breach vents too
function volcStep(dt) {
  for (const v of Ents.vents) {
    v.next -= dt;
    if (v.next > 0) continue;
    spit(v); v.left--; v.next = rnd(CFG.breachGap);
  }
  Ents.vents = Ents.vents.filter(v => v.left > 0);
  for (const v of World.volcs) {
    v.next -= dt;
    if (v.next > 0) continue;
    v.next = 60 / v.rate * (0.5 + Math.random());
    erupt(v);
  }
}

// geysers: own timers. burst = {x,y up dir, b start (after warn hiss), d dur, s str} in Ents.gush: never changes = tiny snapshots
function geyStep(dt) {
  const Y = CFG.geyser;
  for (const v of World.geys) {
    if ((v.next -= dt) > 0) continue;
    v.next = 60 / v.rate * (0.5 + Math.random());
    const r = World.surf(v.p, v.a);
    if (r < 3) continue; // planet eaten through
    const ux = Math.cos(v.a), uy = Math.sin(v.a);
    Ents.gush.push({ x: v.p.x + ux * r, y: v.p.y + uy * r, ux, uy, b: G.gt + Y.warn, d: rnd(Y.dur) * (0.7 + 0.3 * v.str), s: v.str });
  }
  Ents.gush = Ents.gush.filter(g => G.gt < g.b + g.d + 1);
  for (const g of Ents.gush) {
    if (G.gt < g.b || G.gt > g.b + g.d) continue; // hiss warning / fading out
    if (!g.on) { g.on = 1; Snd.gush(g.x, g.y); }
    const H = Y.h * g.s, W = Y.w * (0.7 + 0.3 * g.s), fade = Math.min(1, (g.b + g.d - G.gt) / 0.4);
    for (const c of Ents.cars) { // in steam column: pushed up along vent dir, weaker higher up
      if (c.dead) continue;
      const dx = c.x - g.x, dy = c.y - g.y, up = dx * g.ux + dy * g.uy, side = Math.abs(dx * g.uy - dy * g.ux);
      if (up < -6 || up > H || side > W) continue;
      const a = Y.acc * g.s * (1 - up / H) * (1 - 0.5 * side / W) * fade / Math.sqrt(CK(c).mass), gv = World.grav(c.x, c.y), gl = Math.hypot(gv.x, gv.y);
      if (c.ground && a < gl) continue; // too weak to lift it
      if (c.vx * g.ux + c.vy * g.uy > Math.sqrt(2 * gl * Y.top * g.s)) continue; // fast enough to fly ~top above here: thrown, not shot to space (any gravity)
      c.ground = false; c.vx += g.ux * a * dt; c.vy += g.uy * a * dt;
    }
  }
}

// vent = surface point on the volcano line (cone gone -> crater floor, chimney still feeds it)
function erupt(v) {
  const p = v.p, r = World.surf(p, v.a);
  if (r < 3) return; // planet eaten through
  const ux = Math.cos(v.a), uy = Math.sin(v.a), x = p.x + ux * (r + 3), y = p.y + uy * (r + 3);
  Snd.erupt(x, y);
  const nb = Math.round(rnd(CFG.volcBombs));
  for (let k = 0; k < nb; k++) {
    const a = v.a + (Math.random() - 0.5) * 1.4, sp = rnd(CFG.volcBombSpeed);
    Ents.shots.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, w: CFG.lavaBomb, dead: false, tn: -1 });
  }
  const nf = Math.round(rnd(CFG.volcFlows)), d0 = Math.random() < 0.5 ? 1 : -1;
  for (let k = 0; k < nf; k++) Ents.flows.push({ p, a: v.a, r, dir: k % 2 ? -d0 : d0, left: rnd(CFG.flowLen), drop: 0 });
  addLava(p.x + ux * r, p.y + uy * r);
}

// lava streams slide along surface downhill, leave lava spots; stop when uphill or run out
function lavaStep(dt) {
  for (const f of Ents.flows) {
    const step = CFG.flowSpeed * dt, na = f.a + f.dir * step / f.r, nr = World.surf(f.p, na);
    if (nr > f.r + step * 1.2 || nr < 3 || f.left <= 0) { f.dead = true; continue; } // pooled
    f.a = na; f.r = nr; f.left -= step; f.drop += step;
    f.x = f.p.x + Math.cos(na) * nr; f.y = f.p.y + Math.sin(na) * nr;
    if (f.drop >= 5) { f.drop = 0; addLava(f.x, f.y); }
  }
  Ents.flows = Ents.flows.filter(f => !f.dead);
  for (const l of Ents.lava) {
    let ground = false;
    for (let a = 0; a < 6.28 && !ground; a += 0.8) ground = World.solid(l.x + Math.cos(a) * 3, l.y + Math.sin(a) * 3);
    if (!ground || G.gt - l.b > l.life) l.dead = true;
  }
  Ents.lava = Ents.lava.filter(l => !l.dead);
  if (!Ents.lava.length) return;
  for (const c of Ents.cars) // lava burns all the time, not in ticks like napalm
    if (!c.dead && Ents.lava.some(l => Math.abs(c.x - l.x) < CFG.lavaR && Math.abs(c.y - l.y) < CFG.lavaR && Math.hypot(c.x - l.x, c.y - l.y) < CFG.lavaR)) c.hp -= CFG.lavaDps * dt;
}

// meteor hit: molten rock flies out of crater, against gravity. grows steep with size; big ones also pour streams over the rim
function meteorLava(s, x, y) {
  const M = CFG.meteorLava, nb = Math.floor(M.n * Math.pow(s.size, M.pow) + Math.random());
  const g = World.grav(x, y), up = Math.atan2(-g.y, -g.x);
  for (let k = 0; k < nb; k++) {
    const a = up + (Math.random() - 0.5) * M.spread, sp = (M.speed[0] + Math.random() * (M.speed[1] - M.speed[0])) * (0.6 + 0.4 * s.size);
    Ents.shots.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, w: CFG.lavaBomb, dead: false, tn: -1 });
  }
  if (s.size < M.flowAt) return;
  const p = nearestPlanet(x, y), a0 = Math.atan2(y - p.y, x - p.x), half = 70 * s.size * CFG.craterWide / p.r; // crater half width as angle
  const nf = Math.round(s.size * M.flows);
  for (let k = 0; k < nf; k++) {
    const dir = k % 2 ? -1 : 1, a = a0 + dir * half * (1 + 0.2 * Math.random()), r = World.surf(p, a);
    Ents.flows.push({ p, a, r, dir, left: rnd(CFG.flowLen) * s.size, drop: 0 }); // from rim, runs away from crater
    addLava(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
  }
}

// blast opened magma: lava sprays out of the hole now and a few more times
function breach(b) {
  if (Ents.vents.some(v => Math.hypot(v.x - b.x, v.y - b.y) < 60)) return; // same hole already live
  const v = { x: b.x, y: b.y, left: Math.round(rnd(CFG.breachSpits)) + 1, next: 0.15 };
  Ents.vents.push(v);
  if (typeof note === 'function') note('Magma breach!');
}

// lava blobs out of breach hole, against gravity. hole filled again = vent dead
function spit(v) {
  if (World.solid(v.x, v.y)) { v.left = 0; return; }
  const g = World.grav(v.x, v.y), up = Math.atan2(-g.y, -g.x), nb = 4 + Math.floor(Math.random() * 5);
  for (let k = 0; k < nb; k++) {
    const a = up + (Math.random() - 0.5) * 2, sp = 60 + Math.random() * 150;
    Ents.shots.push({ x: v.x, y: v.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, w: CFG.lavaBomb, dead: false, tn: -1 });
  }
  addLava(v.x, v.y);
  Snd.erupt(v.x, v.y);
}

// beacon lost its ground (quake etc.): falls again as thrown beacon
function beaconStep() {
  for (const b of Ents.beacons) {
    let ground = false;
    for (let a = 0; a < 6.28 && !ground; a += 0.8) ground = World.solid(b.x + Math.cos(a) * 3, b.y + Math.sin(a) * 3);
    if (ground) continue;
    b.dead = true;
    Ents.shots.push({ x: b.x, y: b.y, vx: 0, vy: 0, age: 0, w: CFG.weapons.find(w => w.beacon), dead: false, tn: -1, team: b.team });
  }
  Ents.beacons = Ents.beacons.filter(b => !b.dead);
}

// loose rock pieces fall (host). Bump rock = lands there, bump car = hurts it and lands.
function fallStep(dt) {
  for (let i = Ents.falls.length - 1; i >= 0; i--) {
    const f = Ents.falls[i], mx = f.x + f.w / 2, my = f.y + f.h / 2;
    if (World.far(mx, my) || World.zap(mx, my) || World.inGas(mx, my)) { World.settle(i, null); continue; }
    const g = World.grav(mx, my);
    f.vx += g.x * dt; f.vy += g.y * dt;
    const sp = Math.hypot(f.vx, f.vy), n = Math.max(1, Math.ceil(sp * dt));
    let hit = false;
    for (let s = 0; s < n && !hit; s++) {
      const nx = f.x + f.vx * dt / n, ny = f.y + f.vy * dt / n;
      for (let e = 0; e < f.edge.length; e += 2) if (World.solid(nx + f.edge[e] + 0.5, ny + f.edge[e + 1] + 0.5)) { hit = true; break; }
      for (const c of Ents.cars) { // car body point inside the piece
        if (c.dead) continue;
        const z = CK(c).size, i2 = Math.floor(c.x + c.ux * 6 * z - nx), j2 = Math.floor(c.y + c.uy * 6 * z - ny);
        if (i2 >= 0 && j2 >= 0 && i2 < f.w && j2 < f.h && f.v[j2 * f.w + i2]) { hit = true; c.hp -= Math.min(CFG.rockHitMax, sp * CFG.rockHit * Math.sqrt(f.edge.length)); c.ground = false; }
      }
      if (!hit) { f.x = nx; f.y = ny; }
    }
    if (hit) {
      if (sp > 40) Snd.rumble(0.4, 0.6, mx, my);
      World.settle(i, Math.round(f.x), Math.round(f.y), Ents.cars.filter(c => !c.dead).map(c => { const z = CK(c).size; return [c.x + c.ux * 8 * z, c.y + c.uy * 8 * z, 13 * z]; }));
    }
  }
}

// ---- ore rush ----
// ore: { x, y, vx, vy, b = buried in rock, g = lies on ground }. vault (treasury): { side, x, y, hp, ore, down = rounds till rebuilt }
// car.ore = pieces it carries. G.score[side] = ore in its treasury. Seeded at start: same on all PCs
function planetOf(x, y) { return World.planets.reduce((a, p) => Math.hypot(p.x - x, p.y - y) - p.r < Math.hypot(a.x - x, a.y - y) - a.r ? p : a); }
function makeOre() {
  Ents.ore = []; Ents.vaults = []; G.oreWin = 0; Ents.oid = 0; // oid: ore id (fog: found ore stays known)
  if (G.opt.mode !== 'ore rush') return;
  const ang = (p, o) => Math.atan2(o.y - p.y, o.x - p.x), dA = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (let s = 0; s < G.nSides; s++) { // treasury: on home planet between side's first two cars
    const cs = Ents.cars.filter(c => G.side[c.team] === s);
    if (!cs.length) continue;
    const p = planetOf(cs[0].x, cs[0].y), a0 = ang(p, cs[0]);
    const a = cs.length > 1 ? a0 + Math.atan2(Math.sin(ang(p, cs[1]) - a0), Math.cos(ang(p, cs[1]) - a0)) / 2 : a0 + 0.35;
    const r = World.surf(p, a);
    Ents.vaults.push({ side: s, x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, hp: CFG.vaultHp, ore: 0, down: 0 });
  }
  for (const p of World.planets) {
    if (p.gas) continue;
    for (let k = 0; k < CFG.oreBuried; k++) {
      const a = Math.random() * 6.283, r = World.surf(p, a) - 10 - Math.pow(Math.random(), 1.5) * p.r * 0.6, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      if (r > 8 && World.solid(x, y)) Ents.ore.push({ id: ++Ents.oid, x, y, vx: 0, vy: 0, b: 1, g: 0 });
    }
    const home = Ents.cars.some(c => planetOf(c.x, c.y) === p);
    for (let k = 0, tries = 0; k < CFG.oreSurf[home ? 0 : 1] && tries < 50; tries++) {
      const a = Math.random() * 6.283;
      if (Ents.cars.some(c => planetOf(c.x, c.y) === p && dA(ang(p, c), a) < 0.4) || Ents.vaults.some(v => planetOf(v.x, v.y) === p && dA(ang(p, v), a) < 0.4)) continue;
      const r = World.surf(p, a) + 3;
      Ents.ore.push({ id: ++Ents.oid, x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, vx: 0, vy: 0, b: 0, g: 0 }); k++;
    }
  }
  G.oreWin = Math.max(3, Math.ceil(CFG.oreWinK * Ents.ore.length / (G.nSides + 1))); // target: oreWinK x total / (sides + 1), more sides = fewer each
}

function spillOre(x, y, n, sp) { // loose pieces fly out, up against gravity
  const g = World.grav(x, y), up = Math.atan2(-g.y, -g.x);
  for (let k = 0; k < n; k++) { const a = up + (Math.random() - 0.5) * 2.2, v = sp * (0.4 + Math.random() * 0.6); Ents.ore.push({ id: ++Ents.oid, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, b: 0, g: 0 }); }
}

// blast near a treasury: damage like a car. 0 hp = ruin, all its ore spills out
function vaultHit(x, y, w) {
  for (const v of Ents.vaults) {
    if (v.down) continue;
    const u = upAt(v.x, v.y), d = Math.hypot(v.x + u.x * 8 - x, v.y + u.y * 8 - y), R = w.blast * 1.6 + 6;
    if (d >= R) continue;
    v.hp -= w.dmg * (1 - d / R);
    if (v.hp > 0) continue;
    v.hp = 0; v.down = CFG.vaultBack;
    spillOre(v.x + u.x * 8, v.y + u.y * 8, v.ore, 160); v.ore = 0;
    if (typeof note === 'function') note(sideName(v.side) + ' treasury blown open!');
  }
}
function upAt(x, y) { const g = World.grav(x, y), l = Math.hypot(g.x, g.y) || 1; return { x: -g.x / l, y: -g.y / l }; }

// cargo shell down: ore lies there, or straight into own treasury when close
function cargoLand(s, x, y) {
  s.dead = true; Snd.beep(x, y);
  const v = Ents.vaults.find(v => v.side === G.side[s.team] && !v.down && Math.hypot(v.x - x, v.y - y) < CFG.vaultReach);
  const n = s.ore || 1;
  if (v) { v.ore += n; if (typeof note === 'function') note(sideName(v.side) + ' stored ore  ' + v.ore + '/' + G.oreWin); }
  else for (let k = 0; k < n; k++) Ents.ore.push({ id: ++Ents.oid, x: x + k * 3, y, vx: 0, vy: 0, b: 0, g: 0 });
}
// Drop ore tool: 1 piece down by the car; same car won't take it back till it drove away
function dropOre(c) {
  c.ore--; Snd.click();
  const o = (8 + 7 * c.ore) * (Math.cos(c.aim * Math.PI / 180) >= 0 ? 1 : -1); // barrel side, pieces in a row, not one pile
  Ents.ore.push({ id: ++Ents.oid, x: c.x + c.ux * 4 - c.uy * o, y: c.y + c.uy * 4 + c.ux * o, vx: 0, vy: 0, b: 0, g: 0, car: c });
}

function oreStep(dt) {
  if (!Ents.vaults.length) return;
  for (const o of Ents.ore) {
    if (o.b) { if (World.solid(o.x, o.y)) continue; o.b = 0; o.g = 0; o.vx = o.vy = 0; } // dug free
    const u = upAt(o.x, o.y);
    if (o.g) { if (World.solid(o.x - u.x * 2, o.y - u.y * 2)) continue; o.g = 0; } // ground gone
    const g = World.grav(o.x, o.y), air = World.air(o.x, o.y);
    o.vx += g.x * dt; o.vy += g.y * dt;
    if (air) { const f = Math.max(0, 1 - CFG.drag * air * dt); o.vx *= f; o.vy *= f; }
    const sp = Math.hypot(o.vx, o.vy), n = Math.max(1, Math.ceil(sp * dt));
    for (let k = 0; k < n; k++) {
      const nx = o.x + o.vx * dt / n, ny = o.y + o.vy * dt / n;
      if (World.solid(nx, ny)) { o.vx = o.vy = 0; o.g = 1; break; }
      o.x = nx; o.y = ny;
    }
    if (World.far(o.x, o.y) || World.zap(o.x, o.y) || World.inGas(o.x, o.y)) o.dead = true; // lost for good
  }
  for (const c of Ents.cars) {
    if (c.dead) { if (c.ore) { spillOre(c.x + c.ux * 6, c.y + c.uy * 6, c.ore, 90); c.ore = 0; } continue; } // wreck drops its load
    const cap = CK(c).carry || 0, z = CK(c).size, bx = c.x + c.ux * 6 * z, by = c.y + c.uy * 6 * z;
    for (const o of Ents.ore) {
      if ((c.ore || 0) >= cap) break;
      if (o.car) { if (o.car === c && Math.hypot(o.x - bx, o.y - by) < 40) continue; if (o.car === c || o.car.dead) o.car = null; } // own drop: not back at once
      if (!o.b && !o.dead && Math.abs(o.x - bx) < CFG.orePick && Math.hypot(o.x - bx, o.y - by) < CFG.orePick) { o.dead = true; c.ore = (c.ore || 0) + 1; Snd.beep(o.x, o.y); }
    }
    const v = c.ore && Ents.vaults.find(v => v.side === G.side[c.team]);
    if (v && !v.down && Math.hypot(v.x - c.x, v.y - c.y) < CFG.vaultReach) {
      v.ore += c.ore; c.ore = 0; Snd.beep(v.x, v.y);
      if (typeof note === 'function') note(sideName(v.side) + ' stored ore  ' + v.ore + '/' + G.oreWin);
    }
  }
  Ents.ore = Ents.ore.filter(o => !o.dead);
  for (const v of Ents.vaults) { // ground gone under it: sinks
    const u = upAt(v.x, v.y);
    if (!World.solid(v.x - u.x * 1.5, v.y - u.y * 1.5) && !World.far(v.x, v.y)) { v.x -= u.x * 60 * dt; v.y -= u.y * 60 * dt; }
    G.score[v.side] = v.ore;
  }
}
