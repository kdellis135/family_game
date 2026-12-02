# 🎲 Family Game Night

Browser games for the whole family to play together on one computer: up to 4 players with keyboard and mouse.

**Play online:** https://kdellis135.github.io/family_game/

## Games

| Game | Type | Players |
|------|------|---------|
| 🏝️ **Island of Wonders** | Board game. Buy dreamy places, take on family challenges and quizzes, and build team Wonders together. Nobody is ever knocked out, and everyone gets an award at the end. | 2–4 |
| 🏎️ **Rainbow Rally** | Racing game. 1–4 racers on one keyboard, or online across several computers. Drift, boost, grab mystery boxes and dodge silly bananas on 4 tracks. Players who fall behind get catch-up help, and everyone gets an award. | 1–4 |

## Play locally

Just open `index.html` in a browser. Or run a tiny web server:

```
python -m http.server 8000
```

Then open http://localhost:8000

## Project layout

```
index.html          the game hub: family roster + game picker
games.js            GAME REGISTRY: add a line here for every new game
shared/
  base.css          shared look: buttons, fonts, roster editor
  family.js         Family.activePlayers() gives the players' names, avatars and colors
  fx.js             FX.play('coin'), FX.confetti(), FX.toast(): sounds and effects (no audio files needed)
games/
  island-of-wonders/
    board-data.js   ✏️ all the content: places, prices, cards, challenges, quiz questions
    game.js         game logic
    style.css       game look
```

## ✏️ Changing Island of Wonders

Everything fun to tweak is in [`games/island-of-wonders/board-data.js`](games/island-of-wonders/board-data.js):

- **Rules and numbers**: starting coins, visit fees, Wonder goals, rewards (`settings`)
- **Places**: rename them, change emojis or prices (`spaces`)
- **Surprise cards**: add a line like `{ icon: '🦄', text: 'A unicorn gives you a ride!', effect: 'move', steps: 4 }`
- **Family challenges and quizzes**: add your own questions, inside jokes and silly dares (`challenges`)
- **Team Wonders**: what the family builds together (`wonders`)

## ✏️ Changing Rainbow Rally

Everything fun to tweak is in [`games/rainbow-rally/track-data.js`](games/rainbow-rally/track-data.js):

- **Tracks**: add your own. Draw the road as a list of points on a 1000 × 700 grid, pick colours and decoration emojis, and place boost pads, coins, mystery boxes and slip patches. The step-by-step guide is at the top of the file.
- **Driving and kindness**: top speed, grip, drift boosts, catch-up help for players who fall behind (`tuning`)
- **Rides**: names and shapes of the vehicles (`vehicles`)
- **Keys**: each player's keyboard layout (`controls`)
- **Mystery box items, finish messages and awards** (`items`, `finishMessages`, `awards`)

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
