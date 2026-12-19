// Help overlay: ? button next to sound. Esc / ? / click outside = close. Weapon icons drawn by Render.icon.
const HELP_WEAPONS = {
  'Lift engine': 'Hold Space to fly. Left/Right tilt. Fuel is limited, turn goes on.',
  Shell: 'Basic shot. Hold Space for power, release to fire.',
  Heavy: 'Big slow shell, big crater.',
  Cluster: 'Splits into bomblets on impact.',
  Rocket: 'Engine pushes it after launch: flies flatter and further.',
  Chute: 'Opens a parachute in air: drops softly onto the target.',
  Guided: 'Cruise missile. Left/Right steer it in flight.',
  Homing: 'Click a target first, then fire. Turns toward it, can miss.',
  Napalm: 'Tap Space in flight: rains fire. Flames burn cars standing near.',
  Laser: 'Straight beam for 1 s, aim while it burns. Stops at rock.',
  Mine: 'Sticks to ground, arms, blows when a car comes close.',
  Drill: 'Tool. Hold Space to bore a tunnel along your aim.',
  Concrete: 'Tool. Lob a blob of hard rock: wall, plug, cover.',
  Builder: 'Tool. Hold Space to grow a concrete beam, Up/Down steer it. Bridges, walls, arches.',
  Penetrator: 'Burrows into rock, then explodes deep inside.',
  Bouncer: 'Bounces off rock, pops after 6 s or on a car.',
  Shotgun: 'Instant volley of pellets, no charge. Short range punch.',
  EMP: 'Cars near the blast skip their next 2 turns and lose lift fuel.',
  Satellite: 'Fly it to orbit with the arrows. Dashed line = predicted orbit.',
  'Sat control': 'Steer your satellite, Space drops a bomb from it.',
  'Star shell': 'Fog of war: lob it, where it lands a light shows 800 around for 12 s.',
  Radar: 'Fog of war tool: every enemy car shows for 4 s. Ends your turn.',
  Beacon: 'Beacons mode: throw it, it scores each round while standing.',
  Cargo: 'Ore rush, artillery and battleship: shell with up to 2 carried ore. Where it lands the ore lies; near your treasury it is stored at once.',
  'Drop ore': 'Ore rush tool: Space = put 1 carried ore down here, turn goes on. E.g. scout drops ore by artillery, artillery takes it and shoots it home.',
  'End turn': 'Space = done, end your turn now (same as Enter). Every car has it.',
};

const HELP_HTML = `
<h2>PlanetWar <small style="opacity:0.6;font-weight:normal">version 0.1</small></h2>
<p>Teams of cars fight across small planets in space. Shots fly under the pull of every planet, so curve your
shots around worlds, use the air, the terrain and the tools. Players take turns; each turn one of your cars acts. Network game with turns = real time: everyone plays at once, and ${CFG.rtNext} s after your turn ends you get your next car. Time limit (menu): when it runs out, deathmatch is won by the side with most health left, other modes by most points (tie = most health).</p>

<h3>Controls</h3>
<table class="keys">
<tr><td>Left / Right</td><td>drive (on ground), steer or tilt (in flight)</td></tr>
<tr><td>Up / Down</td><td>aim</td></tr>
<tr><td>Space</td><td>hold = power, release = fire. Tap in flight = special (split, napalm...)</td></tr>
<tr><td>Tab / Shift+Tab</td><td>next / previous weapon (or click its icon)</td></tr>
<tr><td>C, click own car</td><td>switch car (before moving or firing)</td></tr>
<tr><td>Enter</td><td>end turn early</td></tr>
<tr><td>Wheel or numpad +/-, right drag</td><td>zoom, pan. F = fit view, G = show gravity</td></tr>
<tr><td>P</td><td>pause (network: the host pauses everyone)</td></tr>
<tr><td>T or ;</td><td>network: chat. Type a line, Enter sends, Esc closes (; too, if nothing typed yet). Open chat = all messages, scroll with the mouse wheel</td></tr>
<tr><td>Esc</td><td>twice = back to menu (network client: leave the game). F3 = network info</td></tr>
</table>

<h3>Game modes</h3>
<p><b>Deathmatch</b>: last side with cars left wins.<br>
<b>King</b>: one planet is gold. Each round the team with most live cars on it scores; ${CFG.kingScore} points wins.<br>
<b>Beacons</b>: throw beacons; each standing beacon scores every round, ${CFG.beaconScore} points wins. Any blast near a beacon kills it.<br>
<b>Ore rush</b>: every side has a treasury at home. Ore lies on other planets and glows in the rock: blast or drill it free. Drive over ore to pick it up (battleship carries 3, artillery 2, other cars 1). Drop ore puts it down for another car; artillery and battleship can shoot it home with Cargo, bring it near your treasury to store it. Blow up an enemy treasury and its ore spills out for anyone; it is rebuilt empty after ${CFG.vaultBack} rounds. Storing about 2/3 of (all ore / (sides + 1)) wins (2 sides: about a fifth; shown as ore X/target), or most stored when the time limit ends or the ore runs out; a carrier that dies drops its ore.<br>
<b>1 player</b>: playground, nobody wins. Try cars and weapons in peace.</p>

<h3>Cars</h3>
<p>With <b>cars = 1-8</b> every team gets standard cars carrying all weapons. With <b>10 / 20 / 30 pts</b> each player buys a squad
for that many points; every class has its own kit and handling. Heavier cars are knocked less by blasts but climb, drive and fly worse.</p>
<p><b>Scout</b> (2) fast, light, long lift. <b>Trooper</b> (3) all-round fighter. <b>Engineer</b> (3) builds, digs, mines, EMP.
<b>Artillery</b> (4) heavy shells and satellites. <b>Battleship</b> (6) slow tank, lots of HP and firepower.
Hover a class in the menu to see its weapons.</p>

<h3>Weapons and tools</h3>
<div id="helpW"></div>
<p>Tools (lift, drill, concrete, builder) keep your turn going: use one, then still shoot.</p>

<h3>Planets</h3>
<p><b>Earth</b>: normal gravity and air. <b>Mars</b>: thin air, little drag, weak parachutes.
<b>Venus</b>: thick air, shots slow down fast, falls are soft. <b>Moon</b>: small, weak gravity, no air: no drag, no parachutes.
<b>Gas giant</b>: tiny rock core inside a huge atmosphere that crushes cars; nobody starts there.
Air brakes shots and falling cars; a parachute opens by itself when a car falls fast toward ground in air.
Deep rock is harder to dig. Loose rock falls down.</p>

<h3>Hazards</h3>
<p>Volcanoes and lava, hidden magma (a dark red planet is full of it, close under the surface), geysers (hiss, then throw cars up), meteor showers, earthquakes, solar storms (their particle clouds jam cars like an EMP), mines, fire, stars, black holes. Find out the rest yourself.</p>

<h3>Fog of war</h3>
<p>Menu fog = on (only with one person per PC: network game, or you alone against bots). You see only near your cars
(further when high in the air), satellites, shots in flight, beacons and star shells; planets and gas giant clouds block the view, a car
under rock is seen only close. Far planets stay hidden till you come near, then you remember them grey, as you last saw them.
An enemy out of sight leaves a fading ghost where you saw it. Shooting shows you for a moment, big blasts flash from afar.
Shot and orbit lines know only planets you found. When the game ends, the fog lifts.</p>

<h3>Network game</h3>
<p>One PC runs the server: <code>node server.js</code> (Node.js, no install). It prints the address the others open
in a browser, e.g. <code>http://192.168.1.10:8731</code>. In the menu pick <b>host</b> to open a game, or <b>join</b> and click a game
in the list. The host picks settings and sides (free for all or 2-4 sides) and starts. With pts cars every player builds
their own squad. One server can run several games at once.</p>
<h3>Computer players</h3>
<p>Local game: in <b>control</b> click a player to switch person / bot easy / medium / hard. Network: the host adds bots
with <b>+ easy</b>, <b>+ medium</b>, <b>+ hard</b>. Bots try many shots in their head and pick the best; easy ones aim worse.
With nothing in reach they drive closer first. They do not use tools, mines or satellites yet.</p>
<p>Lost connection? The game reconnects by itself. Closed the tab? Open the page again, <b>join</b> the same game with the same
name and you get your team back. While a player is away, their turns are skipped. Anyone else who joins a running game watches
it and plays in the next one.</p>
`;

const Help = {
  init() {
    const b = document.createElement('button');
    b.id = 'hlp'; b.textContent = '?'; b.dataset.tip = 'Help';
    b.onclick = () => { this.toggle(); b.blur(); };
    document.body.appendChild(b);
    const d = this.el = document.createElement('div');
    d.id = 'help'; d.innerHTML = '<button id="helpX" data-tip="Close (Esc)">X</button>' + HELP_HTML;
    document.body.appendChild(d);
    d.querySelector('#helpX').onclick = () => this.toggle(false);
    const w = d.querySelector('#helpW');
    for (const wp of CFG.weapons) { // icon + name + text
      const row = document.createElement('div'), cv = document.createElement('canvas');
      cv.width = cv.height = 32;
      const c = cv.getContext('2d'); c.translate(16, 16); Render.icon(c, wp.name);
      row.appendChild(cv);
      row.insertAdjacentHTML('beforeend', '<b>' + wp.name + '</b> ' + (HELP_WEAPONS[wp.name] || ''));
      w.appendChild(row);
    }
    addEventListener('mousedown', e => { if (this.open && !d.contains(e.target) && e.target !== b) this.toggle(false); });
  },
  toggle(on) {
    this.open = on === undefined ? !this.open : on;
    this.el.style.display = this.open ? 'block' : 'none';
    if (this.open) this.el.scrollTop = 0;
  },
};
Help.init();
