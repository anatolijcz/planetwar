# PlanetWar - design

Worms-like artillery game on planets. 2D, turn based, hotseat.

## Tech
- One `index.html` + plain JS files in `src/` (classic script tags, no modules, no build).
  Opens straight from disk (file://), no server.
- Canvas 2D. Fixed-step update at 60 Hz, render each frame.

## World
- 1-4 planets. Each planet = center, base radius R, gravity strength, texture.
- Units: planet R ~ 500 u. Vehicle ~ 20 u (1/50 of the planet diameter).
- Drive speed ~ 160 u/s, so one lap (2*pi*500 = 3140 u) takes ~20 s.
- Atmosphere: ring above the surface (to ~1.3 R). Inside it: drag. Outside: space, no drag.

## Gravity and orbits (game physics, not real physics)
- Every planet pulls on every projectile, flying vehicle and loose vehicle. The sum of all pulls is used everywhere,
  so a shot can bend around one planet and fall on another.
- Pull of one planet: g(d) = G * k / d^2, cut off smoothly to 0 at its reach.
- Tweak knobs per planet (in a map/config table): `k` (strength), `reach` (max range, e.g. 3-5 R),
  `falloff` (exponent, 2 = inverse square, lower = flatter, more arcade). Global `G` multiplier.
- Optional `massScale`: pull shrinks with the planet's remaining material (eaten planet = weaker). Off by default.
- Above the atmosphere there is no drag, so an object with the right sideways speed orbits by itself
  (no special orbit code). The tuning target: a full-power shot fired near horizontally from the
  surface can just reach orbit.
- Orbit limits for gameplay: a projectile self-destructs after ~12 s of flight (or 2 laps) so the turn ends.
  A vehicle in orbit keeps orbiting between turns; it uses thrust to come down.
- Integration: semi-implicit Euler at a fixed 1/120 s substep (stable enough for orbits).

## Terrain (destructible, can be destroyed fully)
- Per planet: a bitmap mask (1 cell = 1 u, ~1100x1100 Uint8Array; 0 = empty, 1-255 = hardness).
  Start: filled disc with noise hills on the edge; hardness from depth (below).
- Explosion = clear all cells in a disc. Craters dig into the planet with no limit:
  tunnels, caves and floating chunks are all allowed. Total war makes the planet "cheese"
  or erases it completely.
- Hardness grows with depth: the deeper toward the center, the harder to damage. Each cell stores
  hardness (set at start from its distance to the center, e.g. 1 at the surface to 4 at the center,
  curve tweakable). A blast removes a cell only if blast power at that cell >= its hardness.
  So a blast digs a full bowl near the surface but only a shallow dent deep down.
- Loose chunks: v1 leaves them floating (simple). Later: split detached islands into falling bodies.
- Rendering: each planet keeps an offscreen canvas (texture masked by the bitmap); a blast redraws only
  its own rectangle.

## Vehicles on terrain
- Ground test = sample the mask under the wheels. Down = toward the summed gravity (on the surface,
  that is the planet's center; inside a tunnel too).
- Ground removed under a vehicle = it falls into the crater and lands on the new floor.
  Fall damage only for big drops.
- Driving: step along the surface, snap to the nearest floor cell. Slope from the local mask normal.
- Getting out: uphill works while the slope is under the climb limit (e.g. 45 deg).
  Steeper wall = stuck. Escape by another blast (break the wall), or thrust (rocket vehicles).
- A planet fully destroyed under a vehicle = it floats or falls toward another planet.

## Look
- Between Worms and Scorched Earth. Flat colors with simple textures.
- Textures generated in code at start (noise dots/stripes into a small canvas, used as a pattern).
  Rock/soil fill, a thin grass/ice crust line on top, starfield background, soft atmosphere glow.
- Vehicles: simple shapes (box body + wheels + barrel), team color.

## Camera
- Mouse wheel = zoom (to the cursor). Right or middle drag = pan.
- Auto-follow the active vehicle, then the projectile in flight. Any manual pan stops the follow until the next turn.

## Players and turns
- 2 players (up to 4 later). Each player has 1-3 vehicles.
- Turn = 45 s (setting 30-60). One vehicle acts per turn; players alternate; vehicles rotate per player.
- One shot per turn. After the shot: wait until everything settles (2-3 s max), then next turn.
- Win: last player with a living vehicle.

## Vehicle
- HP 100. Damage falls off from the blast center. Falling out of the world (too far from all planets) = dead.
- Types:
  - Tank: drives only.
  - Rocket tank: drives, plus thruster with limited fuel per turn; can leave the ground and fly in the atmosphere or space.
- Fast travel on the ground follows the surface angle; slopes above a limit block it.

## Controls (active vehicle)
- Left/Right: drive (or rotate when flying).
- Up/Down: barrel elevation (0-180 deg relative to the ground).
- Shift: thrust (rocket vehicles only).
- 1..9 or Tab: pick a weapon.
- Hold Space: charge power (bar fills 0-100% in ~1.5 s). Release = fire.

## Weapons (start set)
- Shell: basic, medium blast.
- Heavy shell: big blast, limited ammo.
- Cluster: splits into 5 small bomblets on impact.
- Later: guided missile, mine, laser, drill.

## HUD
- Turn timer, active player and vehicle, weapon, power bar, fuel bar, HP over each vehicle.

## Code layout
- `index.html` - canvas plus script tags.
- `src/main.js` - loop, input, game state, turn logic.
- `src/config.js` - all tweak knobs (gravity, reach, speeds, blasts) in one table.
- `src/world.js` - planets, terrain mask, gravity, craters.
- `src/entity.js` - vehicles, projectiles, weapons.
- `src/render.js` - camera, textures, drawing, HUD.

## Milestones
1. MVP: 2 planets, 2 players with 1 tank each, shell only, turns, damage, win.
2. Zoom and pan polish, textures, all start weapons, several vehicles each.
3. Rocket vehicle (fly), atmosphere drag, 3-4 planet maps.
4. Later: AI, sound, map presets, menus.
