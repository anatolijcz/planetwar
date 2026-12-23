# PlanetWar

An artillery game on round, fully destructible planets around a sun. Teams of cars take turns (or play in real time) and shoot across space. Gravity bends every shot, the terrain can be dug and blown apart, and volcanoes, magma, geysers, meteorites and solar storms make each planet a hazard.

Plain browser JavaScript and canvas: no framework, no build step, no dependencies. One small Node script serves the files and relays network games.

![Game view](docs/img/overview.jpg)

## Play

Local play on one PC: open `index.html` in a browser.

Network play (LAN):

```
node server.js [port]        # default port 8731
```

Then open `http://<host-pc>:8731` in each browser. One player hosts and the others join. Anyone can join as a spectator. Bots can fill empty sides, so one person and a bot are enough to start.

Press **?** in the game for controls, weapons and tips. Esc twice returns to the menu, and P pauses.

## Features

- **Round, destructible planets:** each planet is a grid of rock with hardness and material. Craters follow local gravity, and overhangs break off and fall.
- **About 30 weapons and tools:** shells, cluster, rockets, guided and homing missiles, napalm, laser, mines, bouncer, shotgun, EMP, drill, penetrator, concrete, builder, satellites, beacons and a lift engine for flying between planets.
- **Hazards:** volcanoes, hidden magma that breaks out under big blasts, lava, geysers, meteorites, solar storms, and sometimes spores: a green layer that grows over the rock and eats cars standing in it.
- **Modes:** deathmatch, king of the planet, beacons, ore rush and spore (co-op: everyone against spores that spread across the planets, with mother spores that spit new seeds). Turns can be one by one or real time, with a time limit or without.
- **Squads:** 1–8 cars per team, or a points budget (10/20/30 pts) to build a squad from car classes. A menu option allows or forbids swapping cars.
- **Bots:** easy, medium and hard. They search shots in a copy of the flight physics and use the same keys and timers as a person.
- **Fog of war** (optional, when each PC has one person): undiscovered planets are hidden, enemies are visible only in sight, and remembered terrain is drawn hatched until you see it again. Bots on every level play under the same rules. Star shell and Radar help you see further.
- **Sound:** retro synthesised sounds (no audio files), panned and muffled by distance and fog, off by default (speaker button top right).
- **Camera:** follows the action; wheel or numpad +/- zoom, right drag pans, F steps between the known universe, your planet and your car.
- **Networking:** the host simulates and the other PCs draw its snapshots. Traffic uses delta encoding and deflate, and players can join late or reconnect.

## Project layout

| Path | Contents |
|---|---|
| `index.html` | Page and script load order |
| `src/config.js` | All tuning: weapons, classes, planets, hazards, fog, menu |
| `src/world.js` | Planet generation, rock grids, gravity, carving |
| `src/entity.js` | Cars, shots, mines, fire, lava, explosions |
| `src/main.js` | Menu, lobby, input, turns, game modes, main loop |
| `src/render.js` | Camera, drawing, HUD |
| `src/fog.js` | Fog of war: sight, discovery, terrain memory |
| `src/spore.js` | Spores: growth, damage, mother spores, spore mode win/lose, hazard, network diffs |
| `src/net.js` | Network client, snapshots, events |
| `src/bot.js` | Computer players |
| `src/botdbg.js` | Ctrl+Alt+Shift+Q bot debug view: simulated flights, picks, aim error, step-by-step pause |
| `src/sound.js`, `chat.js`, `help.js` | Synthesised sound, chat, help overlay |
| `src/touch.js` | On-screen arrow and Space buttons on phones and tablets |
| `src/prof.js` | F4 profiler: time per stage, network traffic |
| `server.js` | Node file server and WebSocket relay |
| `docs/architecture.html` | Technical architecture guide with diagrams |

Edit a file and reload the page; you only need to restart the server if you change `server.js`.

## Server options

| Variable | Effect |
|---|---|
| `PW_MAX` | PCs per game (default 32) |
| `PW_STATS=1` | Print traffic stats every 10 s |
