// PlanetWar knobs. Tweak here, game feel change.
const CFG = {
  G: 1,              // global pull mult
  drag: 0.25,        // air drag per sec at density 1 (earth)
  // planet types. r = [min,max] rock radius, gs = pull at surface, reachK = reach / r (pull fades to 0 there),
  // air = atmosphere top / r (0 = none), dens = air density (drag, chutes, meteor burn), laser = x more laser loss in this air, glow = air color
  planetTypes: {
    earth: { r: [480, 680], gs: 450, reachK: 7.7, air: 1.2, dens: 1,    col: [122, 92, 60],   crust: [70, 140, 60],    glow: [110, 160, 255] },
    mars:  { r: [330, 480], gs: 330, reachK: 8,   air: 1.2, dens: 0.25, col: [150, 75, 50],   crust: [200, 115, 75],   glow: [235, 160, 130] },
    venus: { r: [430, 640], gs: 430, reachK: 7.7, air: 1.3, dens: 4, laser: 7,    col: [125, 95, 60],   crust: [175, 140, 85],   glow: [235, 205, 130] },
    moon:  { r: [160, 300], gs: 220, reachK: 10,  air: 0,   dens: 0,    col: [105, 105, 110], crust: [165, 165, 170] },
    // gas giant: small rock core, air 3x core = ~3x earth size. Thick air crushes cars (gasDmg), nobody starts here
    gas:   { r: [600, 700], gs: 600, reachK: 10,  air: 3,   dens: 10,   col: [80, 62, 50],    crust: [110, 85, 65],    glow: [225, 165, 105], gas: true },
  },
  rockyTypes: ['earth', 'mars', 'venus', 'moon'], // random mix of these
  microChance: 0.3,  // chance of 1-3 micro planets (moon kind and surface pull, microK x its size); nobody starts there
  microCount: [1, 3], microK: 0.3,
  gasChance: 0.3,    // with 2+ planets: chance one of them is a gas giant
  gasDmg: 4,         // HP per sec for cars inside gas giant air
  // volcanoes: rocky planets only. rate = eruptions per minute (each volcano own random rate)
  volcChance: 0.35,  // per planet
  volcCount: [1, 3],
  volcRate: [0.4, 3],
  volcH: 32,         // cone height
  secretChance: 0.5, // planet w/o volcano: chance of hidden magma system
  magmaReach: 0.75,  // hidden magma: chance a tunnel climbs near surface
  magmaDepth: 32,    // ...then rock left above it (cells). shell crater ~25 = stays hidden (shows within 6 of air), heavy ~40 = breach
  magmaSill: [25, 70], // tunnel top spreads sideways under ground, half length in cells (wider target)
  // geysers: steam bursts throw cars up, no damage. chance per planet kind; act = planet activity (log-random): busy planet = more geysers, more often, stronger
  geyser: { volc: 0.3, secret: 0.3, plain: 0.05, act: [0.25, 4], plainAct: [0.1, 0.3], rate: 0.6, warn: 1.5, dur: [1.5, 3], acc: 1500, top: 70, h: 90, w: 16 }, // acc: push at vent base (gravity ~300-600), top: throw height over where push stops, h: column height, w: half width (all x str)
  moltenChance: 0.25, // per game: one rocky planet is molten (dangerous)
  molten: { depth: 15, reach: 1, core: 2.2, tunnels: [9, 13], branches: 2, branchLen: 1.5, pocket: 1.4, sill: 2, col: [92, 52, 44], crust: [70, 62, 52] }, // shell = breach, cluster bomblet almost
  breachCells: 5,    // magma cells a blast must hit to breach
  breachSpits: [2, 4], // extra lava spits after breach
  breachGap: [4, 9], // sec between them
  magmaCore: 0.13,   // magma blob at center, radius / planet r (volcano planets)
  volcBombs: [5, 12], // lava blobs spat per eruption, land as lava
  volcBombSpeed: [110, 300],
  volcFlows: [1, 3], // lava streams per eruption, run downhill
  flowSpeed: 35,     // u/s
  flowLen: [80, 240], // u a stream runs (stops early in a pit)
  lavaLife: [25, 45], // sec a lava spot stays hot
  lavaR: 12,         // car this close to lava burns
  lavaDps: 6,        // HP per sec in lava (napalm 2)
  lavaBomb: { name: 'Lava', lava: true },
  // layout: planets placed apart by size. small / medium: gap between air tops. large: apart past each other's reach -> clean orbits
  universe: { small: 400, medium: 1500, large: 0 },
  planets: [],       // filled at game start
  // hazards: chance per game of one star or black hole, set apart from planets. M = pull at distance d is M / d^2
  hazardChance: 0.375, holeShare: 0.6, // hazard per game; of those black hole share (hole 22.5%, star 15%)
  star: { r: [1800, 2100], gs: 320, reachK: 5, kill: 25, heat: 1.4, heatDps: 50 }, // gs = pull at surface; within kill u of surface = boom; heat = r mult where HP drips (flare height, slight there, heatDps near surface)
  hole: { r: [160, 300], mass: 2, core: 1 }, // mass = x star's (same distance = 2x pull); core = r part inside which all is gone, no boom (dark patch = 5 r, core = its inner 20%)
  hazards: [],       // filled at game start
  hardCore: 4,       // rock hardness at center (surface = 1)
  hardPow: 1.5,      // hardness curve vs depth
  innerR: 0.2, innerHard: 10, innerMicro: 3.5, // inner core: radius = innerR x planet r (20% of diameter), very hard (blasts / drills ~10x weaker). Micro moons softer
  craterWide: 1.15,  // crater width / blast radius
  craterFlat: 0.55,  // crater depth / width (rim slope ~ 2x this, 0.55 = ~48 deg)
  turnTime: 45,
  maxShot: 750,      // shot speed at full power
  chargeTime: 1.5,   // sec to full power
  aimSpeed: 60,      // deg/s
  driveSpeed: 160,
  climbDeg: 65,
  liftFuel: 10,      // sec of lift engine per turn
  liftAcc: 800,      // lift thrust u/s^2 (surface pull ~400)
  liftMax: 260,      // engine can't push faster than this (escape speed ~630)
  liftTurn: 150,     // deg/s tilt with Left/Right in flight
  botTunnel: 50, // hard bot hide tunnel length, u
  botJet: { clear: 60, vmax: 230, brake: 160, k: 2.5, reserve: 2, landV: 45, maxT: 30, rough: 0.35, roughDmg: [6, 20] }, // rough = easy bot: share of flights it lands too fast (3x landV), loses roughDmg hp // bot lift flights: fly to clear u above target, cruise speed, brake u/s^2, steer gain, fuel s kept, landing speed, longest flight s
  chuteDrag: 2.5,    // car chute drag (only in atmo)
  chuteLook: 150,    // chute opens when ground this close ahead and falling fast
  rcsAcc: 60,        // sat RCS thrust u/s^2
  concreteR: 22, concreteHard: 3, // concrete blob radius, hardness (surface rock = 1, core = hardCore)
  rcsSide: 0.2,      // Left/Right (out/in) thrust and fuel use vs Up/Down
  rcsFuel: 10,       // sec RCS per satellite, whole life. Empty = no more steering
  satBombs: 3,       // bombs per satellite
  satBomb: { name: 'Sat bomb', blast: 35, dmg: 40 },
  // random events, chance per round (round = every player had a turn)
  meteorChance: 1 / 15,
  flareChance: 1 / 12, // per round, only with a sun: solar storm (real time: round 30 s = one every ~6 min)
  // solar storm: one wave. A spot on the sun sweeps once across the storm arc (part of 360, ~80 deg) in dur s, spitting blobs = one sparse spiral arm.
  // width = rad, how wide the moving spot spits (arm thickness). n blobs, speed u/s, gone past reach x sun r or on rock. Energy falls with distance. Car near a blob (hitR + spread) soaks it up:
  // exposure > jam1 = EMP 1 turn, > jam2 = 2 turns (real time: 1 turn = one 5 s wait for the next car)
  flare: { n: 320, dur: 5, arc: 0.22, width: 0.18, speed: [525, 600], reach: 6, hitR: 40, spread: 0.012, jam1: 0.1, jam2: 0.22 },
  meteorCount: [1, 4],   // per shower
  meteorSize: [0.3, 2],  // size 1 = Heavy shell, 2 = 2x Heavy
  meteorBurn: 0.004,     // size lost per u flown in air
  meteorLava: { n: 6, pow: 2.5, speed: [90, 220], spread: 2.2, flowAt: 1.2, flows: 1.5 }, // lava blobs at impact: n x size^pow (0.5 ~ 1, 1 ~ 6, 1.5 ~ 17, 2 ~ 34). size >= flowAt: also size x flows streams from rim
  quakeChance: 1 / 50,
  quakeDmg: 8,
  quakeSmooth: 0.5,      // 0..1 how far surface moves toward its local average
  quakeWin: 60,          // u of arc for that average
  retreat: 3,    // sec player may still drive after firing (not with steered Guided)
  flyWait: 10,       // sec watching shots, then next turn (shots keep flying, may orbit)
  worldBox: 5,       // play area = bbox of planets x this; outside = lost
  showPath: true,    // dotted aim path while charging a Satellite launch
  // ammo = uses per car (none = unlimited)
  // speed = launch speed mult, split = Space in flight -> N bomblets,
  // thrust/burn = own engine (u/s^2, sec), chute = Space in flight -> extra drag in atmo,
  // thrust2/burn2 = Space in flight -> 2nd engine, dig = boosted shot bores this far into rock, then boom; tunnel = bore hole radius
  weapons: [
    // tool: hold Space = lift engine, Left/Right tilt in flight, turn goes on
    { name: 'Lift engine', lift: true },
    { name: 'Shell',   blast: 40, dmg: 45 },
    { name: 'Heavy',   blast: 70, dmg: 70, speed: 0.75 },
    { name: 'Cluster', blast: 25, dmg: 25, split: 5, sub: { name: 'Bomblet', blast: 22, dmg: 22 } },
    { name: 'Rocket',  blast: 45, dmg: 50, thrust: 500, burn: 1.5 },
    { name: 'Chute',   blast: 50, dmg: 50, chute: 3 },
    // cruise = engine holds this speed while burning, steer = deg/s turn with Left/Right
    { name: 'Guided',  ammo: 2, blast: 40, dmg: 50, cruise: 380, burn: 4, steer: 64 },
    // home = click target first; after delay turns toward it at max turn deg/s (weak = can miss), maxSpd cap
    { name: 'Homing',  ammo: 1, blast: 45, dmg: 50, home: true, delay: 0.4, thrust: 450, burn: 3.5, turn: 44, maxSpd: 520 },
    // mine = sticks to ground; arms after arm s; car within trig u -> boom after fuse s
    // napalm: Space in flight (or impact) -> split fire drops; drops stick as flames
    { name: 'Napalm',  blast: 15, dmg: 10, split: 40, spread: 0.4, splash: 0.65, sub: { name: 'Fire', fire: true } },
    // laser: Space = beam for time s, aim still works; straight, stops at rock (no dig), dps to cars hit
    { name: 'Laser',   laser: true, time: 1, dps: 45, range: 3000 },
    // mine: Space in flight = splits into 3 smaller mines (spread rad), each sticks and arms where it lands
    { name: 'Mine',    blast: 40, dmg: 45, mine: true, arm: 1.5, trig: 22, fuse: 0.3, split: 3, spread: 0.6, sub: { name: 'Mine', blast: 32, dmg: 35, mine: true, arm: 1.5, trig: 22, fuse: 0.3 } },
    // tools, turn goes on after them. drill: hold Space = bore straight tunnel (len u, r = width, speed u/s), harder rock = slower, less deep
    { name: 'Drill', drill: true, ammo: 3, len: 160, r: 11, speed: 140 },
    // concrete: charged lob, lands as a blob of hard rock (wall / plug / cover)
    { name: 'Concrete', concrete: true, ammo: 3 },
    // builder: hold Space = concrete beam grows from car front at ground level, Up/Down steer it (bridge, wall, arch).
    // stops on Space up, after len u, or past range u from car. r = beam half thickness
    { name: 'Builder', build: true, ammo: 4, len: 240, r: 5, speed: 80, range: 200 },
    { name: 'Penetrator', blast: 40, dmg: 60, thrust: 400, burn: 1, thrust2: 1500, burn2: 0.5, dig: 80, tunnel: 5 },
    // bouncer: bounces off rock (bounce = speed kept), pops after fuse s or on car hit
    { name: 'Bouncer', blast: 40, dmg: 45, fuse: 6, bounce: 0.77 },
    // shotgun: Space = instant volley, no charge. pellets: hit = direct dmg, drag = extra air drag, life sec
    { name: 'Shotgun', pellets: 30, speed: 1400, spreadDeg: 5,
      sub: { name: 'Pellet', blast: 2, dmg: 0, hit: 1.9, drag: 1.2, life: 12 } },
    // emp: cars within emp u skip their next empTurns turns, lose lift fuel
    { name: 'EMP',     blast: 10, dmg: 5, emp: 120, empTurns: 2 },
    // satellite: fly it to orbit with arrows (RCS). Stays until hit. Dashed line = predicted orbit
    { name: 'Satellite', ammo: 1, sat: true, blast: 15, dmg: 20 },
    // tool: steer own satellite with arrows, Space = drop bomb from it (ends turn)
    { name: 'Sat control', satCtl: true },
    // beacons mode only: thrown, sticks to ground, scores each round while standing. Any blast near kills it
    { name: 'Beacon', beacon: true, ammo: 1, speed: 0.8 },
    // fog of war only (fogOnly): star shell = lob, where it lands a light shows r u around for life s. Radar = tool, enemy cars up to radarR u in line of sight from the car (planets block only radarK of their circle: a bit over the horizon) seen for radar s, ends turn
    { name: 'Star shell', light: true, fogOnly: true, ammo: 2, r: 800, life: 12 },
    { name: 'Radar', radar: true, fogOnly: true, ammo: 1 },
    // tool, every car, always last: Space = done, end my turn now (like Enter)
    // ore rush only, need carried ore. Cargo: shell with up to 2 ore, lands = ore lies there (near own treasury = stored), ends turn.
    // Drop ore: tool, every car, Space = put 1 ore down here (for another car to take), turn goes on
    { name: 'Cargo', cargo: 2, ore: true, speed: 0.9 }, // cargo = ore pieces one shell takes
    { name: 'Drop ore', dropOre: true, ore: true },
    { name: 'End turn', endTurn: true },
  ],
  // car classes (menu cars = classes). cost = squad points, hp, mass (knock, fall, air), drive = speed mult, climb deg,
  // fuel = lift sec mult, lift = engine u/s^2 (earth pull ~450), liftMax, size = body + hit size. w = weapons it carries (-1 = unlimited);
  // Lift engine always, rest not listed = none
  squadPts: 10,
  squad: ['scout', 'trooper', 'artillery'], // default squad
  stdCar: { hp: 100, mass: 1, drive: 1, climb: 65, fuel: 1, lift: 800, liftMax: 260, size: 1, carry: 1 }, // carry = ore pieces (ore rush), none if not set
  classes: {
    scout:      { cost: 2, hp: 60,  mass: 0.6, drive: 1.5,  climb: 70, fuel: 3,   lift: 1100, liftMax: 420, size: 0.8, carry: 1,
      w: { Shell: -1, Shotgun: -1, Mine: 2, Beacon: 1 } },
    trooper:    { cost: 3, hp: 100, mass: 1,   drive: 1,    climb: 65, fuel: 1,   lift: 800,  liftMax: 260, size: 1, carry: 1,
      w: { Shell: -1, Rocket: -1, Cluster: 2, Bouncer: -1, Chute: -1, Napalm: 1, Beacon: 1 } },
    engineer:   { cost: 3, hp: 90,  mass: 1.2, drive: 0.9,  climb: 65, fuel: 1,   lift: 700,  liftMax: 230, size: 1.05, carry: 1,
      w: { Shell: -1, Builder: 4, Drill: 6, Concrete: 6, Mine: 4, Penetrator: 2, EMP: 1 } },
    artillery:  { cost: 4, hp: 80,  mass: 1.5, drive: 0.7,  climb: 55, fuel: 0.8, lift: 600,  liftMax: 200, size: 1.1, carry: 2,
      w: { Shell: -1, Heavy: 3, Cluster: 3, Satellite: 2, 'Sat control': -1, Guided: 1, Cargo: -1 } },
    battleship: { cost: 6, hp: 220, mass: 3,   drive: 0.45, climb: 45, fuel: 0.6, lift: 480,  liftMax: 150, size: 1.45, carry: 3,
      w: { Shell: -1, Heavy: 4, Homing: 2, Guided: 2, Laser: 2, Napalm: 2, Shotgun: -1, Cargo: -1 } },
  },
  carBoom: { blast: 22, dmg: 20 },
  fireLife: 60,      // sec a flame burns
  // spores (spore.js): rate = front steps per s by planet kind (front moves 1 cell per step), sync = s between host diffs
  spore: { rate: { earth: 3, venus: 3, mars: 1.2, moon: 0.6, micro: 0.6 }, carDps: 1, carR: 10, kill: 4, fireR: 14, lavaR: 12, throwN: [3, 8], throwV: [60, 160], throwMin: 8, throwP: 0.5, regrow: 5, young: { k: 0.4, t: 30 }, // young: landed spore patch grows at rate*k for t s; blast under throwMin (shotgun pellet) throws none, others throw with chance throwP; killed gap: edges wait regrow s
    mother: { span: 100, gap: 100, mature: 30, every: 15, pods: [1, 4], podV: [60, 520], hp: 60, cap: 20 },
    bit: { name: 'Spore', spore: 1, blast: 0, dmg: 0 }, pod: { name: 'Spore pod', spore: 3, blast: 0, dmg: 0 }, // flying spores (shots): seed spread where they land
    lose: 0.6, hazard: { chance: 0.2, at: [60, 240], seeds: [1, 3], grow: 90 }, seeds: [1, 3], seedSpread: 6, sync: 0.5 },
  fireR: 22,         // car this close to a flame burns
  fireDps: 2,        // HP per sec near a flame (lava 6)
  fallSafe: 220,     // landing speed with no damage
  fallDmg: 0.15,     // dmg per u/s above safe
  rockHit: 0.02, rockHitMax: 60, // falling rock piece on a car: dmg = speed * k * sqrt(piece edge), capped
  shotMaxAge: 40,    // s: shot still flying after this (orbit) = gone. Satellites stay
  botMs: 6,          // ms per frame all bots together may think
  rtNext: 5,         // real time: s after your turn ends until your next car
  rtRound: 30,       // real time: s per round (king / beacon / ore points, random events)
  // fog of war: car sees car u (x up to 1 + altMax higher in air, full at alt u up), satellite sat, own shot in flight shot, beacon beacon.
  // cave = car under rock seen only this close. discover = planet surface this near an eye = known. reveal = shooter seen s. ghost = last seen spot kept s (bots aim at it ghostBot s). cell = sight grid u. radar s
  fog: { car: 2600, alt: 500, altMax: 0.6, sat: 1500, shot: 300, beacon: 600, cave: 150, discover: 2000, reveal: 2.5, ghost: 30, ghostBot: 20, cell: 100, ore: 0.5, radar: 8, radarR: 9000, radarK: 0.6, deep: 80, near: 200, fade: 0.5 }, // fade = s a tile takes to crossfade live <-> memory // deep = rock under seen surface shown live this deep, near = all rock this near an eye (tunnels)
  zoomSpeed: 1.3,   // numpad +/- held: zoom x e^1.3 = ~3.7x per sec
  allTeams: [ { name: 'Red', col: '#e04040' }, { name: 'Blue', col: '#4080f0' },
              { name: 'Green', col: '#40c040' }, { name: 'Yellow', col: '#e0c030' },
              { name: 'Purple', col: '#b060f0' }, { name: 'Orange', col: '#f08a20' }, { name: 'Cyan', col: '#30d8d8' }, { name: 'Pink', col: '#f070b8' },
              { name: 'Lime', col: '#a8e848' }, { name: 'Navy', col: '#5068e0' }, { name: 'Brown', col: '#b07040' }, { name: 'Teal', col: '#20a898' },
              { name: 'White', col: '#e8e8e8' }, { name: 'Gray', col: '#909098' }, { name: 'Gold', col: '#e8b820' }, { name: 'Violet', col: '#9050d8' },
              { name: 'Maroon', col: '#a03838' }, { name: 'Sky', col: '#80c0ff' }, { name: 'Olive', col: '#8a9a30' }, { name: 'Peach', col: '#ffb080' },
              { name: 'Indigo', col: '#6a50c8' }, { name: 'Mint', col: '#80f0c0' }, { name: 'Rose', col: '#e04080' }, { name: 'Sand', col: '#d8c090' },
              { name: 'Coral', col: '#ff7060' }, { name: 'Plum', col: '#c080c0' }, { name: 'Jade', col: '#30b070' }, { name: 'Amber', col: '#ffa000' },
              { name: 'Steel', col: '#7090b0' }, { name: 'Lilac', col: '#c8a8f0' }, { name: 'Rust', col: '#c05020' }, { name: 'Ice', col: '#c0f0ff' } ], // up to 32 players (network)
  teams: [],         // filled at game start
  // intro menu choices, [default index]
  menu: { players: [[1, 2, 3, 4, 5, 6, 8], 1], cars: [[1, 2, 4, 8, '10 pts', '20 pts', '30 pts'], 0], swap: [['on', 'off'], 0], planets: [[1, 2, 3, 4, 5, 6], 1], universe: [['small', 'medium', 'large'], 0], fog: [['off', 'on'], 0], mode: [['deathmatch', 'king', 'beacons', 'ore rush', 'spore'], 0], time: [['5 min', '10 min', '15 min', '20 min', 'unlimited'], 4],
    sides: [['free', '2', '3', '4'], 1], turns: [['one by one', 'side at once', 'real time'], 0] }, // sides + turns: network lobby only. cars 'N pts' = car classes, squad bought for N pts. swap: may pick own car on turn
  // menu tooltips: tips[option][value], or [option]._ for all values
  tips: {
    players: { _: 'Teams playing on this PC, taking turns (hot seat).', 1: 'Playground: your team alone. Try cars, weapons and tools. King, beacons, ore rush: reaching the goal ends it.' },
    cars: { _: 'Every team gets this many standard cars, each with all weapons.',
      pts: 'Every team builds a squad of car classes (scout, trooper, engineer, artillery, battleship), each with its own kit, bought for this many points.',
      '10 pts': 'Small squads: 3-4 light cars, or a battleship + a scout.', '20 pts': 'Medium squads: 5-8 cars, room for a battleship or two.', '30 pts': 'Big squads: 8-12 cars, several heavy ones.' },
    fog: { off: 'See the whole universe.', on: 'Fog of war: you see only near your cars and satellites, planets block the view. Far planets stay hidden till you come near, then you remember them as last seen. Ore shows once found: planet known, then closer (half the car view distance). Star shell + Radar to look. Only with one person per PC.' },
    swap: { on: 'On your turn you may switch to another of your cars (C or click it) before moving or firing.', off: 'No switching: each turn you play the car the game gives you, in rotation.' },
    time: { _: 'Time limit. Time up: deathmatch = side with most health left wins; king, beacons, ore rush = most points (tie = most health).' },
    planets: { _: 'Rocky planets to fight on. With 2+ there may be a gas giant among them.' },
    universe: { small: 'Planets close together: the enemy is soon in range.', medium: 'More space between planets.',
      large: 'Planets far apart, each with its own gravity well. Camera starts close, F = see all.' },
    mode: { spore: 'Co-op: everyone against a green spore layer that grows over the planets and hurts cars. Blast, burn or melt it all. Lose at 60 % cover, all cars lost or time up.',
      deathmatch: 'Last side with cars left wins.', king: 'Gold planet: each round, +1 point to the team with most live cars on it.',
      beacons: 'Place beacons: +1 point for each standing beacon every round.',
      'ore rush': 'Ore lies on other planets and in the rock. Carry it home to your treasury (battleship 3, artillery 2, others 1). Artillery and battleship shoot ore home with Cargo. Blow up an enemy treasury: its ore spills out. Store the target first or have most ore when time is up.' },
    sides: { free: 'Every player for themselves.', _: 'Players join sides and win together.' },
    turns: { 'one by one': 'Players take turns one at a time.', 'side at once': 'All players of a side move at the same time.', 'real time': 'Everyone plays at once. 5 s after your turn ends you get your next car.' },
    network: { off: 'Play on this PC only.', host: 'Run the game on this PC; others on the LAN join it (needs node server.js running).', join: 'Join a game hosted on another PC on the LAN.' },
  },
  tipDelay: 1.5,     // s hovering before a tooltip; after one shows, next button within this time shows its tip at once
  sideNames: ['Alpha', 'Bravo', 'Charlie', 'Delta'],
  beaconScore: 12,   // beacons: points to win. +1 per standing beacon each round
  beaconHit: 8,      // blast radius + this kills a beacon
  // ore rush: ore in rock (dig it free) and on surfaces. Car drives over = picks up (carry). Near own treasury = stored.
  // Treasury blown up = its ore spills, rebuilt after vaultBack rounds. oreWinK x total / (sides + 1) stored = win
  oreBuried: 6,      // per rocky planet, inside rock
  oreSurf: [3, 7],   // lying on surface: home planet (away from cars) / other planets
  oreWinK: 0.65,     // win target = oreWinK x all ore / (sides + 1)
  orePick: 14,       // car body this close to loose ore picks it up
  vaultHp: 150, vaultBack: 3, vaultReach: 34,
  laserAtt: 0.0008, // laser: energy lost per u per air (planet dens x (1 - height in its atmo)^2, densest low). Venus (laser x7): straight up out ~40 %, 20 deg ~13 %, along the ground 50 u ~38 %, 100 u ~14 %, 200 u ~2 %; Earth 200 u ~87 %; Mars ~97 %; no air = 100 %
  homingMiss: [0.7, 50, 200], // easy bot homing: chance its target mark is off, by this many u (rocket steers wrong)
  kingScore: 5,     // king: points to win. +1 per round to team with most live cars on the gold planet
};

// weapon groups: number key n cycles through group n (weapons this car has). Weapon list is sorted into this order (bar too)
CFG.groups = [['Lift engine', 'End turn'], ['Shell', 'Heavy', 'Cluster', 'Bouncer', 'Chute'], ['Rocket', 'Guided', 'Homing', 'Penetrator'], ['Laser', 'Shotgun'],
  ['Napalm', 'EMP', 'Mine'], ['Drill', 'Concrete', 'Builder'], ['Satellite', 'Sat control', 'Star shell', 'Radar'], ['Beacon', 'Cargo', 'Drop ore']];
for (const w of CFG.weapons) { const g = CFG.groups.findIndex(l => l.includes(w.name)); w.g = g + 1 || 9; w.go = g < 0 ? 0 : CFG.groups[g].indexOf(w.name); } // not listed = last
CFG.weapons.sort((a, b) => a.g - b.g || a.go - b.go);
