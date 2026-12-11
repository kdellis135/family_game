# 🎲 Family Game Night

Browser games for the whole family to play together on one computer: up to 4 players with keyboard and mouse.

**Play online:** https://kdellis135.github.io/family_game/

## Games

| Game | Type | Players |
|------|------|---------|
| 🏝️ **Island of Wonders** | Party board game (Mario-Party style) on a 3D island. Pick your path across a branching island map, buy ⭐ Stars, use magic items, play a real-time mini-game after every round, team up against bosses, and collect stamps and hats in your Island Passport. Play alone with friendly 🤖 CPU island buddies (Easy/Normal), or solo against 🎯 target scores. One computer or online. Nobody is ever knocked out, and everyone gets an award. | 1–4 |
| 🏎️ **Rainbow Rally** | 3D kart racing. 1–4 racers on one computer (split screen, keyboard or gamepads), or online across several computers. Pick one of 7 premium-looking cars (sports coupe, rally hatch, muscle car, supercar, 4x4, classic roadster, formula racer) in your colour and style it in the garage, switch between chase, far and in-car cameras, drift, fill your boost meter and fire a rainbow boost, grab mystery boxes and dodge silly bananas on 4 themed tracks. Players who fall behind get catch-up help, and everyone gets an award on the podium. | 1–4 |
| ✈️ **Sky Squad** | Co-op 3D aircraft shooter. 1–4 pilots on one keyboard, online, or both. Fly over farmland, a stormy city, a sea full of islands, candy land and outer space, pop silly robots into stars and coins, rescue teammates, upgrade planes in the hangar (with a turning 3D preview) and beat 5 big bosses together. Easy mode is made for young kids. | 1–4 |
| 🌻 **Puddlewick Farm** | Cozy co-op farming in a 3D miniature world. Grow 20+ crops through the seasons, raise animals and a pet, fish, explore 30 floors of the Glitter Caves, make friends in town, fill the lantern bundles and enjoy festivals. Day and night, rain and snow. Split screen for up to 4 on one computer, online across computers, and the farm is saved. | 1–4 |

## Play locally

Run a tiny web server in this folder (browsers won't load Rainbow Rally's 3D models from a plain `file://` page):

```
python -m http.server 8000
```

Then open http://localhost:8000

The 3D library, animation library, fonts and models live in `shared/vendor/`, `shared/fonts/` and each game's `assets/` folder (no CDN needed). Online play still needs the internet.

## Project layout

```
index.html          the game hub: family roster + game picker
games.js            GAME REGISTRY: add a line here for every new game
shared/
  base.css          shared look: buttons, fonts, roster editor
  family.js         Family.activePlayers() gives the players' names, avatars and colors
  fx.js             FX.play('coin'), FX.confetti(), FX.toast(): sounds and effects (no audio files needed)
  net.js            online play: Net (host-authoritative messages) + Lobby (join/host screen)
  ui-kit.css/.js    ✨ design kit: add class="uk" to <body>; buttons, panels, podium, countdown, animations
  fonts/            Unbounded + Rubik (self-hosted)
  vendor/           Three.js (3D) and GSAP (animation), kept here so nothing loads from a CDN
games/
  island-of-wonders/
    board-data.js   ✏️ all the content: places, prices, cards, challenges, quiz questions
    game.js         game logic
    style.css       game look
```

## ✏️ Changing Island of Wonders

Files in [`games/island-of-wonders/`](games/island-of-wonders/):

```
content-data.js   ✏️ rules & numbers, space types, items, round events, bosses, cards, wheels,
                     challenges & quizzes, bonus stars, awards, passport stamps and hats
maps/             ✏️ the islands, one file per map (spaces, paths, areas, look); maps.js explains the format
minigames/        ✏️ one file per mini-game + registry.js (how mini-games work)
game.js           the game engine (runs on the host computer only)
board3d.js        the 3D island (Three.js): ground, sea, spaces, pawns, dice, camera, cinematic moments
ui.js             the HUD, prompts and results on every computer (+ a flat map if 3D is not available)
mg-runner.js      the mini-game screen: keys, intro, countdown, drawing
minigames/art.js  drawing helpers for mini-games: painted scenes, sea, palms, glow, panels, model pictures
assets/           3D models (Kenney, CC0; see assets/CREDITS.txt)
net-sync.js       online glue: state from the host, button presses back to it
passport.js       Island Passport (stamps, hats, lifetime stats; saved per name)
main.js           setup screen, lobby, test switches
```

- **Rules and numbers**: star price, coins per space, mini-game prizes, game lengths, how often bosses come (`settings`)
- **Island Cards**: add a line like `{ icon: '🦄', text: 'A unicorn gives you a ride!', effect: 'move', steps: 4 }` (`cards`; all effects are listed above the cards)
- **Items**: add one with an existing `use` kind, e.g. a cheaper Double Dice (`items`)
- **Round events**: mix and match `mods` like `{ coinMult: 2, fog: true }` (`events`)
- **Family challenges and quizzes**: your own questions, inside jokes and silly dares (`challenges`)
- **Passport stamps and hats**: new achievements and the hats they unlock (`stamps`, `hats`)

**Add a space to a map** (`maps/`, one file per island: `wonder-island.js`, `frostfall-isles.js`, `sugarloaf-reef.js`, `lantern-cove.js`): give it a new id, `x`/`y` on the 1600 × 1000 map, a `type` and an `area`, then point the earlier space's `next` at it and its own `next` at the later one. A fork is a `next` with two `{ to, label, hint }` entries; add `when: 'secret'` for a secret path that only opens during the map's secret round event (Low Tide, Big Freeze, Sugar Rush, Whale Road). `star: true` lets the Star appear there. A space out at sea becomes a pier, and a path over water becomes a bridge. The 3D board is built from the same plan (x → left/right, y → front/back): `area` paints the ground and plants around a space (areas with `float: true` sit on clouds, `secret: true` ones on the secret path), `coast` (or `islands`, a list of outlines) shapes the land, and in `decorations` 🌋 🏔️ 🎂 ⛰️ shape mountains, 🏰 places the sky castle and other icons become models or little animals.

**Add a new map**: copy one of the files in `maps/`, change its `id`, `name`, `icon`, `blurb`, spaces and `theme` (sky, sea, light, plants, landmarks; every option is listed at the top of `maps/maps.js`), and add a `<script>` line for it in `index.html` after the other maps. It shows up as a card on the setup screen ("Where to?"), together with "Surprise me". Online, the host's pick is used by everyone.

**Add a mini-game**: copy a file in `minigames/` (e.g. `balloon-pump.js`, ~80 lines), give it a new `id`, and add a `<script>` line for it in `index.html` after the others. The interface is documented at the top of [`minigames/registry.js`](games/island-of-wonders/minigames/registry.js): `init` makes the state, `input(st, slot, down)` gets a player's one button, `tick` moves the game on, `result` returns scores (or `win` for team games) and `draw` paints a 960 × 540 canvas. Only the host runs the game; every computer draws it, so keep the state plain JSON and draw with `v.t`. `minigames/art.js` adds ready-made art to `MG.D` (e.g. `D.scene(g, 'beach', t)`, `D.sea`, `D.palm`, `D.sprite(g, 'chest', x, y, 80)`, `D.timer`, `D.pill`); the list is at the top of that file. Set `kind: 'coop'` for a team game, or `boss: true` and add it to `bosses` in `content-data.js` for a boss fight.

**Test switches** (add to the URL): `?speed=4` runs faster, `?auto=1` lets the computer play, `?rounds=2` shortens the game, `?mg=crab-hop` forces a mini-game, `?event=fog` forces a round event, `?boss=1` makes every round a boss round. `?map=frost` starts on that island. The ⚙️ button in the game (or Graphics on the setup screen) sets the 3D quality: High or Medium (Medium is lighter, for laptops with built-in graphics). The 3D island needs the page served from a web server (GitHub Pages or `python -m http.server`); opened as a file it falls back to the flat map.

## ✏️ Changing Rainbow Rally

Everything fun to tweak is in [`games/rainbow-rally/track-data.js`](games/rainbow-rally/track-data.js):

- **Tracks**: add your own. Draw the road as a list of points on a 1000 × 700 grid, pick colours and 3D decorations (palm trees, cupcakes, snowmen, rockets…), and place boost pads, coins, mystery boxes and slip patches. The step-by-step guide is at the top of the file.
- **Driving and kindness**: top speed, grip, drift boosts and catch-up help for players who fall behind (`tuning`)
- **Boost meter**: how fast the meter fills (by itself, from drifting, from coins, and faster for players who are behind), and how strong and long a boost is (`tuning.boostMeter`). Each player boosts with their boost key (Space, Enter, H or numpad 0; mouse: scroll; gamepad RB) once the meter is full.
- **Cameras**: the Chase, Far chase and In-car views, the look-back glance, how much the in-car view leans and bounces, and how fast the camera glides between them (`tuning.view`). Each player switches views with their camera key (Q, /, U or numpad 7; gamepad Y) and holds their look-back key (E, ., O or numpad 9; gamepad X). The chosen view is remembered per player.
- **Rides**: the cars players can pick (`vehicles`). The cars are built in code in `cars3d.js` (body shape, lamps, wheels and rims, a detailed and a light version of each, plus the bonnet you see from the in-car view); each one is painted in its player's colour, and the open cars have a driver in a helmet.
- **Garage styles**: paint finish (gloss, metallic, matte, pearl), stripes, spoiler and wheels (`looks`). Players pick them in the garage, they're saved per player name and online everyone sees everyone's style. The car drawing (clear-coat paint, tinted glass with reflections, numbers, lights, underglow) and the in-car cockpit (dashboard with speed and boost gauges, a steering wheel that turns, pillars and mirrors) are in `kart3d.js`.
- **Graphics**: High or Medium on the setup screen and in the pause menu (Medium is lighter, for laptops with built-in graphics). Switching is quick and the game never changes it by itself.
- **Keys**: each player's keyboard layout, including the camera, look-back and boost keys (`controls`)
- **Mystery box items, finish messages and awards** (`items`, `finishMessages`, `awards`)

## ✏️ Changing Sky Squad

Files in [`games/sky-shooter/`](games/sky-shooter/):

```
stage-data.js   ✏️ all the content: stages, waves, events, enemies, bosses, planes, shop, awards
                   (step-by-step guides for adding a stage, an enemy and a boss are at the top)
world3d.js      the 3D view (Three.js): scenery, camera, lights, explosions, quality setting.
                   ✏️ WORLDS at the top: the scenery under each stage (ground, models, clouds, colours)
scenery3d.js    the land, sea, clouds and space far below: streamed farmland/city/candy land that
                   never repeats, a wave shader with foam and glints, layered clouds with shadows, nebulas
planes3d.js     the pilots' six realistic planes (prop fighter, biplane, jet, star fighter, tank buster,
                   stealth jet) and helper drones, all built in code: shaped bodies, airfoil wings,
                   glass canopies, spinning props, afterburners, nav lights and a paint shader that
                   puts each pilot's colour, skin, star roundel and panel lines on the plane
actors3d.js     3D enemies, bosses and pickups, built from simple shapes in code
game.js         game logic, waves, online sync, screens and HUD (the 2D canvas on top draws the
                   enemy bullets, warnings and labels, so bullets always stay the clearest thing)
sprites.js      the flat 2D look, used when the computer can't show 3D
assets/         3D scenery models (Kenney, CC0; see assets/CREDITS.txt)
```

- **Stages**: theme colours, enemy waves (`waves`), surprises like gift balloons, coin showers, lightning storms and warp speed (`events`), and which boss comes at the end (`stages`)
- **Scenery**: what you fly over in each stage, the cloud layers and their shadows, the sea colours, boats and the colour of the air (`WORLDS` in `world3d.js`; the land and sea painting itself is in `scenery3d.js`)
- **Enemies**: look, colour, health, how they fly and how they shoot (`enemies`)
- **Bosses**: health, phases and their attacks, with how long the warning lasts before each attack (`bosses`)
- **Difficulty**: hearts, bullet speed, how many bullets, warning time, respawn time for Easy / Normal / Hard (`difficulties`)
- **Planes, paint jobs and trails**, and how to unlock them (`planes`, `skins`, `trails`)
- **Power-ups, hangar shop prices, keys and awards** (`powerups`, `shop`, `controls`, `awards`)
- **Shots**: every player shot has a bright core, a dark rim, a glow and a short trail in the pilot's colour, and missiles leave flame and smoke, so they stand out over every stage. The look is painted in `paintShot` in `world3d.js`. Enemy bullets stay round, pink-red danger dots drawn on top (`sprites.js`).
- **Graphics**: High or Medium on the setup screen and in the pause menu. Medium draws fewer pixels, simpler planes and fewer clouds and sparks, for laptops with built-in graphics. Switching takes a moment ("Applying graphics…" shows while it does), and the game never changes it by itself.
- Add `?debug=1` to the address for test keys: 9 = invincible, 0 = skip to the boss, - = hurt the boss, = = clear the stage.

## ✏️ Changing Puddlewick Farm

The easy content file is [`games/puddlewick-farm/data-config.js`](games/puddlewick-farm/data-config.js). The guide comment at its top explains every part, including the list of 3D model names you can use.

- **Rules and keys**: day length, energy, prices, keyboard layouts (`data-config.js`)
- **3D models**: which model each crop, placed item, forage item and item icon uses, with size and colour (`PF.MODELS` in `data-config.js`)
- **Items, crops, tools, recipes and shop stock** (`data-items.js`)
- **Maps, buildings, seasons, weather and the Glitter Caves** (`data-world.js`)
- **Villagers**, their gifts and what they say (`data-villagers.js`)
- **Quests, lantern bundles and festivals** (`data-events.js`)
- The 3D world is drawn by `world3d.js` and the `w3-*.js` files with Three.js. The models are Kenney packs (CC0) in `assets/`; see `assets/CREDITS.txt`. The 2D labels, minimap and menus sit on top (`render.js`, `minimap.js`, `ui.js`).
- **Graphics**: High or Medium on the setup screen and in the pause menu. Medium draws fewer pixels, hides the extra grass and bushes, and turns shadows off with 3–4 players, for laptops with built-in graphics. Switching is quick (nothing is rebuilt; an "Applying graphics…" pill shows meanwhile) and the game never changes it by itself. If the computer has no WebGL, the game falls back to the flat 2D farm.
- **Screen panels fold away**: click a panel's header or press **T** (task list), **N** (minimap) or **G** (tips). The task list starts folded and pops out a small note when a task is done or a new one arrives. Each player's choices are remembered on this computer.
- The game needs a web server (see above) because the 3D models are loaded from files.
- Add `?debug` to the address for test keys: F6 = +1 hour, F7 = grow crops, F8 = next day, F9 = +5000 coins.

## ➕ Adding a new game

1. Create a folder `games/my-game/` with an `index.html`.
2. Load the shared helpers in it:
   ```html
   <link rel="stylesheet" href="../../shared/base.css">
   <script src="../../shared/fx.js"></script>
   <script src="../../shared/family.js"></script>
   ```
3. Use `Family.activePlayers()` to get the players picked on the hub, and `Family.mountRosterEditor(el, {min, max})` if you want a player picker inside the game.
4. Add an entry to `games.js` and it shows up on the hub.

## Publishing

The site is served by GitHub Pages from the `main` branch. Push and it updates within a minute.
