# 🎲 Family Game Night

Browser games for the whole family to play together on one computer: up to 4 players with keyboard and mouse.

**Play online:** https://kdellis135.github.io/family_game/

## Games

| Game | Type | Players |
|------|------|---------|
| 🏝️ **Island of Wonders** | Party board game (Mario-Party style). Pick your path across a branching island map, buy ⭐ Stars, use magic items, play a real-time mini-game after every round, team up against bosses, and collect stamps and hats in your Island Passport. Play alone with friendly 🤖 CPU island buddies (Easy/Normal), or solo against 🎯 target scores. One computer or online. Nobody is ever knocked out, and everyone gets an award. | 1–4 |
| 🏎️ **Rainbow Rally** | 3D kart racing. 1–4 racers on one computer (split screen, keyboard or gamepads), or online across several computers. Pick a ride in your colour, drift, boost, grab mystery boxes and dodge silly bananas on 4 themed tracks. Players who fall behind get catch-up help, and everyone gets an award on the podium. | 1–4 |
| ✈️ **Sky Squad** | Co-op aircraft shooter. 1–4 pilots on one keyboard, online, or both. Fly through 5 themed stages, pop silly robots into stars and coins, rescue teammates, upgrade planes in the hangar and beat 5 big bosses together. Easy mode is made for young kids. | 1–4 |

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
map-data.js       ✏️ the island map: every space, its position, type and where the paths go
minigames/        ✏️ one file per mini-game + registry.js (how mini-games work)
game.js           the game engine (runs on the host computer only)
ui.js             draws the board, prompts and results on every computer
mg-runner.js      the mini-game screen: keys, intro, countdown, drawing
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

**Add a space to the map** (`map-data.js`): give it a new id, `x`/`y` on the 1600 × 1000 map, a `type` and an `area`, then point the earlier space's `next` at it and its own `next` at the later one. A fork is a `next` with two `{ to, label, hint }` entries; add `when: 'lowtide'` for a secret path that only opens during a round event. `star: true` lets the Star appear there.

**Add a mini-game**: copy a file in `minigames/` (e.g. `balloon-pump.js`, ~80 lines), give it a new `id`, and add a `<script>` line for it in `index.html` after the others. The interface is documented at the top of [`minigames/registry.js`](games/island-of-wonders/minigames/registry.js): `init` makes the state, `input(st, slot, down)` gets a player's one button, `tick` moves the game on, `result` returns scores (or `win` for team games) and `draw` paints a 960 × 540 canvas. Only the host runs the game; every computer draws it, so keep the state plain JSON and draw with `v.t`. Set `kind: 'coop'` for a team game, or `boss: true` and add it to `bosses` in `content-data.js` for a boss fight.

**Test switches** (add to the URL): `?speed=4` runs faster, `?auto=1` lets the computer play, `?rounds=2` shortens the game, `?mg=crab-hop` forces a mini-game, `?event=fog` forces a round event, `?boss=1` makes every round a boss round.

## ✏️ Changing Rainbow Rally

Everything fun to tweak is in [`games/rainbow-rally/track-data.js`](games/rainbow-rally/track-data.js):

- **Tracks**: add your own. Draw the road as a list of points on a 1000 × 700 grid, pick colours and 3D decorations (palm trees, cupcakes, snowmen, rockets…), and place boost pads, coins, mystery boxes and slip patches. The step-by-step guide is at the top of the file.
- **Driving and kindness**: top speed, grip, drift boosts, catch-up help for players who fall behind, and the chase camera (`tuning`)
- **Rides**: names and 3D models of the vehicles (`vehicles`). Each ride is painted in its player's colour.
- **Keys**: each player's keyboard layout (`controls`)
- **Mystery box items, finish messages and awards** (`items`, `finishMessages`, `awards`)

## ✏️ Changing Sky Squad

Everything fun to tweak is in [`games/sky-shooter/stage-data.js`](games/sky-shooter/stage-data.js). Step-by-step guides for adding a stage, an enemy and a boss are at the top of that file.

- **Stages**: theme colours and background layers, enemy waves (`waves`), surprises like gift balloons, coin showers, lightning storms and warp speed (`events`), and which boss comes at the end (`stages`)
- **Enemies**: look, colour, health, how they fly and how they shoot (`enemies`)
- **Bosses**: health, phases and their attacks, with how long the warning lasts before each attack (`bosses`)
- **Difficulty**: hearts, bullet speed, how many bullets, warning time, respawn time for Easy / Normal / Hard (`difficulties`)
- **Planes, paint jobs and trails**, and how to unlock them (`planes`, `skins`, `trails`)
- **Power-ups, hangar shop prices, keys and awards** (`powerups`, `shop`, `controls`, `awards`)
- Drawing lives in `sprites.js` and game logic in `game.js`. Add `?debug=1` to the address for test keys: 9 = invincible, 0 = skip to the boss, - = hurt the boss, = = clear the stage.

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
