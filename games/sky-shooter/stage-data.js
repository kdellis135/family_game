/*
 * SKY SQUAD: all the content lives in this file.
 * You can change numbers, names, colours, enemies, bosses and whole stages here
 * without touching game.js. Save the file and reload the page.
 *
 *  field        size of the play area (the game always works in these units)
 *  difficulties Easy / Normal / Hard
 *  tuning       player speed, respawn, revive, formation and combo settings
 *  controls     keyboard layouts for player 1–4
 *  planes       the planes you can fly (and how to unlock them)
 *  skins/trails cosmetics bought in the hangar
 *  powerups     what pops out of enemies and gift balloons
 *  shop         hangar upgrades
 *  enemies      every enemy type
 *  bosses       the big bad (but silly) bosses
 *  stages       the stages, in the order they are played
 *  awards       fun awards on the results screen
 *
 * ====================================================================
 *  ➕ HOW TO ADD AN ENEMY
 * ====================================================================
 *  Copy a line in `enemies` and give it a new id (the word before the colon).
 *    look    how it is drawn: 'cloud' 'bug' 'robot' 'plane' 'saucer' 'ship'
 *            'bird' 'sub' 'gumdrop' 'jelly' 'lolli' 'rock' 'balloon' 'alien'
 *            or 'emoji' together with  emoji: '🦆'
 *    color   main colour.   size  drawing scale (1 = normal).   r  hit radius
 *    hp      how many hits it takes.   score / coins  reward when popped
 *    move    how it flies (all speeds are units per second, the field is 600 wide):
 *            'straight'  just down (speed, optional vx)
 *            'sine'      down while waving left/right (amp = how wide, freq = how fast)
 *            'hover'     flies in, stays at holdY (0 = top, 1 = bottom) for holdT seconds, then leaves
 *            'swoop'     comes in from the side in a big curve (use form: 'sides' in the wave)
 *            'zigzag'    down in a zigzag
 *            'dive'      stops at holdY, wiggles, then dives at the nearest player
 *            'bounce'    bounces between the walls while drifting down
 *            'drift'     slow tumble down (good for space rocks)
 *            'follow'    slowly follows the nearest player left/right
 *    shoot   (optional) { type, every, speed, count, spread, kind }
 *            type: 'aimed' (at the nearest player), 'down', 'ring', 'fan'
 *            every: seconds between shots.  kind: bullet look ('orb' 'drop' 'bolt' 'candy' 'star' 'big' 'bubble')
 *    drop    chance (0–1) to drop a power-up.  mini: true shows a health bar (for mid-bosses)
 *    friendly: true  touching it does not hurt (gift balloons)
 *
 * ====================================================================
 *  ➕ HOW TO ADD A STAGE
 * ====================================================================
 *  1. Copy a whole stage block in `stages` (from `{ id: ...` to its `},`).
 *  2. Give it a new id, name, emoji, blurb and pick a `boss` (see bosses).
 *  3. Pick the look in `theme`: sky colours, background layers and weather.
 *       layers kinds: 'clouds' 'stars' 'waves' 'islands' 'emoji' 'hills' 'nebula' 'planets'
 *       weather: 'rain' 'sparkles' 'sprinkles' 'snow' or null.   lightning: true for flashes
 *  4. Write the `waves`: each line spawns enemies at `at` seconds after the stage starts.
 *       { at: 4, enemy: 'buzz', count: 5, form: 'column', x: 0.3, gap: 0.4 }
 *       form: 'column'  one after another at x (0 = left edge, 1 = right edge)
 *             'line'    side by side at the same time, centred on x (w = how wide, 0–1)
 *             'v'       a V shape centred on x
 *             'random'  random places, one every `gap` seconds
 *             'sides'   from the left and right edges in turn (good with move: 'swoop')
 *             'pair'    two mirrored columns at x and 1 - x
 *       You can override any enemy setting in the wave, e.g. speed: 160 or hp: 3.
 *  5. Add `events` for surprises in the middle of the stage:
 *       { at: 30, event: 'banner', text: '🎈 Gift balloons!' }
 *       { at: 31, event: 'gift', kind: 'spread', x: 0.3 }   a balloon carrying a power-up
 *       { at: 50, event: 'coinRain', count: 30 }
 *       { at: 60, event: 'lightning', count: 6, every: 1.2 } warned lightning strikes
 *       { at: 70, event: 'warp', duration: 6 }               background zooms by
 *  6. `bossAt` is when the boss arrives (seconds). Save, reload: done!
 *
 * ====================================================================
 *  ➕ HOW TO ADD A BOSS
 * ====================================================================
 *  Copy a boss in `bosses` and change it. A boss has `phases`: it moves to the
 *  next phase when its health drops below `until` (0.6 = 60 % left). Each phase
 *  lists attack names that it cycles through. Attacks (in `attacks`) have a type:
 *    'aimed'   bursts of shots at players         (shots, every, count, spread, speed)
 *    'ring'    circles of bullets                 (waves, count, every, speed, turn)
 *    'spiral'  a spinning spiral                  (time, arms, rate, spin, speed)
 *    'fan'     a fan of bullets going down        (waves, count, angle, every, speed, aimed)
 *    'rain'    bullets falling from the top       (count, time, speed)
 *    'columns' warned lightning/laser lanes       (count, width, time)
 *    'wall'    a row of bullets with a safe gap   (rows, gap, every, speed)
 *    'charge'  the boss swoops down at a player   (speed)
 *    'summon'  calls helpers                      (enemy, count)
 *    'bounce'  big bouncy balls                   (count, speed, life)
 *    'sweep'   a sweeping beam                    (from, to, time, width)
 *  `telegraph` = seconds of warning before the attack (longer on Easy).
 *  `look` picks the drawing: 'bossCloud' 'bossZap' 'bossShip' 'bossQueen' 'bossMech'.
 * ====================================================================
 */
window.SKY_DATA = {

  field: { w: 600, h: 800 },

  // ---------------------------------------------------------------
  //  DIFFICULTY. Numbers are multipliers (1 = normal).
  // ---------------------------------------------------------------
  difficulties: {
    easy: {
      name: 'Easy', emoji: '🐣', blurb: 'Slow bullets, lots of hearts. Great for little pilots!',
      hearts: 5, respawn: 2.5, bulletSpeed: 0.6, fireRate: 0.45, density: 0.6, enemyHp: 0.7, bossHp: 0.55,
      telegraph: 1.6, coins: 1.2, drops: 1.5, hitbox: 0.7, invincible: 2.6, pause: 1.5,
    },
    normal: {
      name: 'Normal', emoji: '🐥', blurb: 'A fun challenge for the whole family.',
      hearts: 4, respawn: 4, bulletSpeed: 0.82, fireRate: 0.75, density: 0.85, enemyHp: 1, bossHp: 0.9,
      telegraph: 1.2, coins: 1, drops: 1.1, hitbox: 0.85, invincible: 2.2, pause: 1.15,
    },
    hard: {
      name: 'Hard', emoji: '🦅', blurb: 'For grown-up ace pilots. Lots of bullets!',
      hearts: 3, respawn: 6, bulletSpeed: 1.05, fireRate: 1.1, density: 1.1, enemyHp: 1.25, bossHp: 1.25,
      telegraph: 0.95, coins: 1.15, drops: 0.9, hitbox: 1, invincible: 1.7, pause: 0.9,
    },
  },

  // ---------------------------------------------------------------
  //  TUNING
  // ---------------------------------------------------------------
  tuning: {
    playerSpeed: 300,        // units per second
    ghostSpeed: 0.6,         // a downed plane floats at this share of normal speed
    hitRadius: 6,            // the tiny hit spot in the middle of your plane
    reviveRadius: 70,        // fly this close to a downed teammate...
    reviveTime: 1.0,         // ...for this many seconds to revive them
    formationRadius: 130,    // fly this close together for the formation boost
    formationBoost: 1.35,    // fire rate multiplier in formation
    comboWindow: 1.6,        // seconds to keep the team combo going
    magnetRadius: 90,        // coins fly to you inside this radius
    maxWeaponLevel: 5,
    maxDrones: 2,
    maxBombs: 5,
    startBombs: 1,           // team Star Bursts at the start of every stage
    pityTime: 13,            // a power-up drops at least this often (seconds)
    playerScale: 1,
    screenShake: 1,          // 0 = off, 1 = normal
    extraHpPerPlayer: 0.45,  // enemies get this much tougher per extra player
  },

  // ---------------------------------------------------------------
  //  CONTROLS. Key codes: https://keycode.info
  //  Layouts are handed out in this order to the players at a computer.
  //  Auto-fire is on by default, so kids only need to steer.
  // ---------------------------------------------------------------
  controls: [
    { label: 'W A S D', up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], fire: ['Space'], bomb: ['KeyE', 'KeyQ'],
      show: { up: 'W', left: 'A', down: 'S', right: 'D', fire: 'Space', bomb: 'E' } },
    { label: 'Arrows', up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], fire: ['Enter'], bomb: ['ShiftRight', 'Slash'],
      show: { up: '↑', left: '←', down: '↓', right: '→', fire: 'Enter', bomb: 'R-Shift' } },
    { label: 'I J K L', up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], fire: ['KeyH'], bomb: ['KeyU', 'KeyO'],
      show: { up: 'I', left: 'J', down: 'K', right: 'L', fire: 'H', bomb: 'U' } },
    { label: 'Numpad 8 4 5 6', up: ['Numpad8'], down: ['Numpad5', 'Numpad2'], left: ['Numpad4'], right: ['Numpad6'], fire: ['Numpad0'], bomb: ['NumpadEnter', 'NumpadAdd'],
      show: { up: '8', left: '4', down: '5', right: '6', fire: '0', bomb: 'Enter' } },
  ],

  // ---------------------------------------------------------------
  //  PLANES. shape: 'classic' 'chubby' 'dart' 'star' 'duck' 'comet'
  //  unlock: clear that stage once (or buy it in the hangar for `price` coins)
  // ---------------------------------------------------------------
  planes: [
    { id: 'sparrow', name: 'Sparrow', shape: 'classic', blurb: 'Nice and balanced.',
      speed: 1, hearts: 0, damage: 1, fireRate: 1, hitbox: 1, weapon: 'basic', level: 1, bombs: 0 },
    { id: 'bumble', name: 'Bumble', shape: 'chubby', blurb: '+1 heart, a little slower.',
      speed: 0.9, hearts: 1, damage: 1, fireRate: 1, hitbox: 1.1, weapon: 'basic', level: 1, bombs: 0 },
    { id: 'zippy', name: 'Zippy', shape: 'dart', blurb: 'Super fast with a tiny hit spot.',
      speed: 1.25, hearts: 0, damage: 0.9, fireRate: 1.1, hitbox: 0.75, weapon: 'basic', level: 1, bombs: 0,
      unlock: { clear: 'sunny', price: 150 } },
    { id: 'twinkle', name: 'Twinkle', shape: 'star', blurb: 'Starts with homing stars.',
      speed: 1, hearts: 0, damage: 1, fireRate: 1, hitbox: 1, weapon: 'homing', level: 2, bombs: 0,
      unlock: { clear: 'storm', price: 250 } },
    { id: 'duck', name: 'Thunder Duck', shape: 'duck', blurb: 'Wide spread shot and an extra Star Burst.',
      speed: 0.95, hearts: 1, damage: 1, fireRate: 1, hitbox: 1.05, weapon: 'spread', level: 2, bombs: 1,
      unlock: { clear: 'ocean', price: 350 } },
    { id: 'comet', name: 'Rainbow Comet', shape: 'comet', blurb: 'Laser, fast, +1 heart. The best!',
      speed: 1.15, hearts: 1, damage: 1.1, fireRate: 1.1, hitbox: 0.9, weapon: 'laser', level: 3, bombs: 0,
      unlock: { clear: 'space', price: 900 } },
  ],

  // Plane paint jobs (pattern on top of the player's colour) and trails.
  skins: [
    { id: 'plain',   name: 'Classic',     price: 0 },
    { id: 'stripes', name: 'Racing Stripes', price: 60 },
    { id: 'dots',    name: 'Polka Dots',  price: 60 },
    { id: 'checker', name: 'Checkers',    price: 90 },
    { id: 'zigzag',  name: 'Lightning',   price: 120 },
    { id: 'gold',    name: 'Shiny Gold',  price: 250 },
    { id: 'rainbow', name: 'Rainbow',     price: 400 },
  ],
  trails: [
    { id: 'puff',    name: 'Puffs',     emoji: '💨', price: 0 },
    { id: 'sparkle', name: 'Sparkles',  emoji: '✨', price: 50 },
    { id: 'bubbles', name: 'Bubbles',   emoji: '🫧', price: 70 },
    { id: 'hearts',  name: 'Hearts',    emoji: '💖', price: 90 },
    { id: 'notes',   name: 'Music',     emoji: '🎵', price: 110 },
    { id: 'stars',   name: 'Stars',     emoji: '⭐', price: 150 },
    { id: 'rainbow', name: 'Rainbow',   emoji: '🌈', price: 300 },
  ],

  // ---------------------------------------------------------------
  //  POWER-UPS. weight = how often it drops compared to the others.
  // ---------------------------------------------------------------
  powerups: {
    power:  { emoji: '⚡', name: 'Power up!',      color: '#ffb020', weight: 5 },
    spread: { emoji: '🌟', name: 'Spread shot!',   color: '#ff7ad9', weight: 2 },
    laser:  { emoji: '🔆', name: 'Laser!',         color: '#3fa7ff', weight: 2 },
    homing: { emoji: '💫', name: 'Homing stars!',  color: '#a66bff', weight: 2 },
    shield: { emoji: '🫧', name: 'Bubble shield!', color: '#7fd6ff', weight: 2 },
    drone:  { emoji: '🛸', name: 'Helper drone!',  color: '#2ecc71', weight: 1.5 },
    bomb:   { emoji: '💥', name: 'Star Burst!',    color: '#ff5d73', weight: 1 },
    heart:  { emoji: '❤️', name: 'Heart!',         color: '#ff5d73', weight: 1.5 },
  },

  // ---------------------------------------------------------------
  //  HANGAR SHOP. Coins belong to the whole team.
  //  per: 'pilot' = each player buys their own, 'team' = for everyone.
  //  Upgrades last for this adventure. Planes, skins and trails are kept forever.
  // ---------------------------------------------------------------
  shop: [
    { id: 'rate',   icon: '⚡', name: 'Faster shooting', per: 'pilot', cost: [30, 60, 100, 150, 210], desc: '+15% fire rate' },
    { id: 'speed',  icon: '💨', name: 'Zoomy engine',    per: 'pilot', cost: [30, 70, 120],          desc: '+10% speed' },
    { id: 'heart',  icon: '❤️', name: 'Extra heart',     per: 'pilot', cost: [50, 100, 170],         desc: '+1 heart' },
    { id: 'power',  icon: '🔋', name: 'Power core',      per: 'pilot', cost: [40, 90, 160],          desc: 'Start stages 1 weapon level higher' },
    { id: 'drone',  icon: '🛸', name: 'Helper drone',    per: 'pilot', cost: [80, 170],              desc: 'Start stages with a drone buddy' },
    { id: 'magnet', icon: '🧲', name: 'Coin magnet',     per: 'pilot', cost: [25, 50, 90],           desc: 'Grab coins from further away' },
    { id: 'bomb',   icon: '💥', name: 'Star Burst',      per: 'team',  cost: [40, 70, 110],          desc: '+1 team Star Burst next stage' },
  ],

  // ---------------------------------------------------------------
  //  ENEMIES (see "How to add an enemy" at the top)
  // ---------------------------------------------------------------
  enemies: {
    // --- sunny skies
    puff:    { name: 'Grumpy Puff', look: 'cloud', color: '#ffffff', r: 20, hp: 2, score: 10, coins: 1, move: 'straight', speed: 85, drop: 0.03 },
    buzz:    { name: 'Buzz Drone', look: 'bug', color: '#ffd23f', r: 15, hp: 1, score: 10, coins: 1, move: 'sine', speed: 120, amp: 70, freq: 2.2, drop: 0.02 },
    bolt:    { name: 'Bolt Bot', look: 'robot', color: '#7fb2ff', r: 20, hp: 5, score: 30, coins: 2, move: 'hover', speed: 140, holdY: 0.22, holdT: 3.5,
               shoot: { type: 'aimed', every: 1.9, speed: 170 }, drop: 0.08 },
    swoopy:  { name: 'Swoopy', look: 'plane', color: '#ff8a3d', r: 17, hp: 2, score: 20, coins: 1, move: 'swoop', speed: 210, turn: 1.4,
               shoot: { type: 'aimed', every: 2.6, speed: 150 }, drop: 0.03 },
    bigpuff: { name: 'Mama Puff', look: 'cloud', color: '#f3f6ff', size: 2.3, r: 46, hp: 70, score: 300, coins: 15, move: 'hover', speed: 70,
               holdY: 0.2, holdT: 14, mini: true, drop: 1, shoot: { type: 'ring', every: 2.2, count: 12, speed: 120, kind: 'drop' } },
    balloon: { name: 'Gift Balloon', look: 'balloon', color: '#ff5d73', r: 22, hp: 3, score: 50, coins: 3, move: 'straight', speed: 60, friendly: true, drop: 1 },

    // --- thunderstorm
    thunder: { name: 'Thunder Puff', look: 'cloud', color: '#7d84a8', r: 24, hp: 6, score: 30, coins: 2, move: 'hover', speed: 120, holdY: 0.18, holdT: 4,
               shoot: { type: 'down', every: 1.7, speed: 190, kind: 'bolt' }, drop: 0.06 },
    sparky:  { name: 'Sparky', look: 'bug', color: '#9be7ff', r: 15, hp: 2, score: 15, coins: 1, move: 'dive', speed: 150, holdY: 0.25, drop: 0.03 },
    zipbot:  { name: 'Zip Bot', look: 'robot', color: '#ffe066', r: 19, hp: 4, score: 25, coins: 2, move: 'zigzag', speed: 110, zig: 160, zigT: 0.8,
               shoot: { type: 'fan', every: 2.4, count: 3, spread: 0.5, speed: 150, kind: 'bolt' }, drop: 0.05 },
    stormcell: { name: 'Storm Cell', look: 'cloud', color: '#5b628a', size: 2.4, r: 48, hp: 90, score: 350, coins: 18, move: 'hover', speed: 70,
               holdY: 0.2, holdT: 15, mini: true, drop: 1, shoot: { type: 'fan', every: 1.6, count: 7, spread: 1.1, speed: 140, kind: 'bolt' } },

    // --- ocean fleet
    tugbot:  { name: 'Tug Bot', look: 'ship', color: '#9aa6b8', r: 20, hp: 7, score: 30, coins: 2, move: 'straight', speed: 55,
               shoot: { type: 'aimed', every: 2.2, speed: 160, kind: 'big' }, drop: 0.06 },
    gull:    { name: 'Robo Gull', look: 'bird', color: '#eef3f8', r: 15, hp: 1, score: 10, coins: 1, move: 'swoop', speed: 220, turn: 1.6, drop: 0.02 },
    sub:     { name: 'Peek Sub', look: 'sub', color: '#ffd23f', r: 20, hp: 5, score: 25, coins: 2, move: 'hover', speed: 90, holdY: 0.3, holdT: 3,
               shoot: { type: 'ring', every: 2.4, count: 8, speed: 120, kind: 'bubble' }, drop: 0.05 },
    battleship: { name: 'Big Barge', look: 'ship', color: '#8592a8', size: 2.4, r: 42, hp: 110, score: 400, coins: 20, move: 'hover', speed: 45,
               holdY: 0.22, holdT: 16, mini: true, drop: 1, shoot: { type: 'fan', every: 1.8, count: 5, spread: 0.8, speed: 150, kind: 'big' } },

    // --- candy clouds
    gumdrop: { name: 'Gumdrop', look: 'gumdrop', color: '#ff5d9e', r: 17, hp: 3, score: 15, coins: 1, move: 'bounce', speed: 120, drop: 0.03 },
    jelly:   { name: 'Jelly Bean', look: 'jelly', color: '#7ee0a8', r: 15, hp: 2, score: 15, coins: 1, move: 'sine', speed: 130, amp: 90, freq: 1.6,
               shoot: { type: 'aimed', every: 3, speed: 140, kind: 'candy' }, drop: 0.03 },
    lolli:   { name: 'Lolli Spinner', look: 'lolli', color: '#ff7ad9', r: 22, hp: 8, score: 40, coins: 3, move: 'hover', speed: 100, holdY: 0.22, holdT: 4.5,
               shoot: { type: 'ring', every: 1.8, count: 10, speed: 115, kind: 'candy' }, drop: 0.08 },
    cakebot: { name: 'Cake Bot', look: 'robot', color: '#ffb3d1', size: 2.3, r: 46, hp: 120, score: 450, coins: 22, move: 'hover', speed: 60,
               holdY: 0.2, holdT: 16, mini: true, drop: 1, shoot: { type: 'ring', every: 1.4, count: 14, speed: 120, kind: 'candy' } },

    // --- space
    rock:    { name: 'Space Rock', look: 'rock', color: '#a08b7a', r: 22, hp: 6, score: 20, coins: 2, move: 'drift', speed: 90, drop: 0.04 },
    beep:    { name: 'Beep Alien', look: 'alien', color: '#7ee07e', r: 16, hp: 2, score: 15, coins: 1, move: 'sine', speed: 140, amp: 60, freq: 2.6,
               shoot: { type: 'aimed', every: 2.8, speed: 160, kind: 'star' }, drop: 0.03 },
    ufo:     { name: 'Wobble UFO', look: 'saucer', color: '#b98bff', r: 22, hp: 7, score: 35, coins: 3, move: 'zigzag', speed: 90, zig: 140, zigT: 1.1,
               shoot: { type: 'ring', every: 2.4, count: 9, speed: 125, kind: 'star' }, drop: 0.06 },
    mothership: { name: 'Mother Saucer', look: 'saucer', color: '#9a7bff', size: 2.6, r: 54, hp: 140, score: 500, coins: 25, move: 'hover', speed: 55,
               holdY: 0.2, holdT: 17, mini: true, drop: 1, shoot: { type: 'ring', every: 1.3, count: 16, speed: 120, kind: 'star' } },
  },

  // ---------------------------------------------------------------
  //  BOSSES (see "How to add a boss" at the top)
  // ---------------------------------------------------------------
  bosses: {
    cumulus: {
      name: 'Captain Cumulus', title: 'The grumpiest cloud in the sky', look: 'bossCloud', color: '#ffffff',
      hp: 260, r: 70, y: 170, sway: 120, swaySpeed: 0.6, score: 2000, coins: 40,
      phases: [
        { until: 0.6, pause: 1.3, attacks: ['drizzle', 'puffRing', 'aimed3'] },
        { until: 0.25, pause: 1.1, say: 'Hmph! Now I am REALLY grumpy!', attacks: ['drizzle', 'summonPuffs', 'puffRing', 'fan'] },
        { until: 0, pause: 1.0, say: 'Rain, rain, go... everywhere!', attacks: ['spinRain', 'drizzle', 'summonPuffs', 'fan'] },
      ],
      attacks: {
        drizzle:     { type: 'rain', count: 16, time: 2.5, speed: 160, kind: 'drop', telegraph: 1.0 },
        puffRing:    { type: 'ring', waves: 3, count: 14, every: 0.6, speed: 120, turn: 0.2, kind: 'drop', telegraph: 0.8 },
        aimed3:      { type: 'aimed', shots: 4, every: 0.45, count: 3, spread: 0.35, speed: 170, kind: 'orb', telegraph: 0.7 },
        summonPuffs: { type: 'summon', enemy: 'puff', count: 4, telegraph: 0.6 },
        fan:         { type: 'fan', waves: 3, count: 7, angle: 1.2, every: 0.7, speed: 150, kind: 'drop', telegraph: 0.8 },
        spinRain:    { type: 'spiral', time: 3.2, arms: 3, rate: 5, spin: 1.8, speed: 140, kind: 'drop', telegraph: 0.9 },
      },
    },
    zap: {
      name: 'Professor Zap', title: 'A thunder robot with frizzy hair', look: 'bossZap', color: '#ffe066',
      hp: 340, r: 64, y: 165, sway: 150, swaySpeed: 0.8, score: 2500, coins: 50,
      phases: [
        { until: 0.65, pause: 1.2, attacks: ['lightning', 'zapFan', 'aimedZap'] },
        { until: 0.3, pause: 1.0, say: 'Bzzt! Time for my BIG experiment!', attacks: ['lightning', 'zapSpiral', 'charge', 'zapFan'] },
        { until: 0, pause: 0.9, say: 'Maximum voltage! Bzzzzt!', attacks: ['bigLightning', 'zapSpiral', 'charge', 'summonSparks'] },
      ],
      attacks: {
        lightning:    { type: 'columns', count: 3, width: 60, time: 0.6, telegraph: 1.2 },
        bigLightning: { type: 'columns', count: 4, width: 64, time: 0.7, telegraph: 1.3 },
        zapFan:       { type: 'fan', waves: 4, count: 6, angle: 1.0, every: 0.55, speed: 160, kind: 'bolt', aimed: true, telegraph: 0.7 },
        aimedZap:     { type: 'aimed', shots: 5, every: 0.4, count: 1, spread: 0, speed: 210, kind: 'bolt', telegraph: 0.6 },
        zapSpiral:    { type: 'spiral', time: 3, arms: 4, rate: 4, spin: -2.2, speed: 150, kind: 'bolt', telegraph: 0.9 },
        charge:       { type: 'charge', speed: 520, telegraph: 1.2 },
        summonSparks: { type: 'summon', enemy: 'sparky', count: 4, telegraph: 0.6 },
      },
    },
    admiral: {
      name: 'Admiral Clank', title: 'A robot battleship that loves bath time', look: 'bossShip', color: '#8592a8',
      hp: 420, r: 80, y: 160, sway: 90, swaySpeed: 0.5, score: 3000, coins: 60,
      phases: [
        { until: 0.65, pause: 1.2, attacks: ['cannons', 'bubbleRing', 'wall'] },
        { until: 0.3, pause: 1.0, say: 'All hands on deck! Splash them!', attacks: ['cannons', 'sweep', 'summonGulls', 'bubbleRing'] },
        { until: 0, pause: 0.9, say: 'Full steam ahead! Toot toot!', attacks: ['wall', 'sweep', 'bigBubbles', 'cannons'] },
      ],
      attacks: {
        cannons:     { type: 'aimed', shots: 4, every: 0.5, count: 3, spread: 0.5, speed: 160, kind: 'big', guns: [[-60, 30], [60, 30]], telegraph: 0.8 },
        bubbleRing:  { type: 'ring', waves: 4, count: 12, every: 0.55, speed: 110, turn: 0.13, kind: 'bubble', telegraph: 0.8 },
        wall:        { type: 'wall', rows: 3, gap: 150, every: 1.3, speed: 130, kind: 'bubble', telegraph: 1.0 },
        sweep:       { type: 'sweep', from: 0.35, to: 2.8, time: 2.6, width: 22, telegraph: 1.2 },
        summonGulls: { type: 'summon', enemy: 'gull', count: 5, telegraph: 0.6 },
        bigBubbles:  { type: 'bounce', count: 4, speed: 160, life: 6, kind: 'gumball', telegraph: 0.9 },
      },
    },
    queen: {
      name: 'Queen Gumdrop', title: 'Ruler of the Candy Clouds (sticky!)', look: 'bossQueen', color: '#ff5d9e',
      hp: 480, r: 70, y: 170, sway: 160, swaySpeed: 0.7, score: 3500, coins: 70,
      phases: [
        { until: 0.65, pause: 1.1, attacks: ['gumballs', 'candyRing', 'candyFan'] },
        { until: 0.3, pause: 1.0, say: 'You will NOT eat my candy clouds!', attacks: ['candySpiral', 'gumballs', 'summonJelly', 'candyWall'] },
        { until: 0, pause: 0.85, say: 'Sugar rush! Wheeee!', attacks: ['candySpiral', 'charge', 'gumballs', 'candyRing', 'candyWall'] },
      ],
      attacks: {
        gumballs:    { type: 'bounce', count: 3, speed: 170, life: 6, kind: 'gumball', telegraph: 0.9 },
        candyRing:   { type: 'ring', waves: 3, count: 16, every: 0.6, speed: 115, turn: 0.1, kind: 'candy', telegraph: 0.8 },
        candyFan:    { type: 'fan', waves: 3, count: 8, angle: 1.4, every: 0.6, speed: 150, kind: 'candy', aimed: true, telegraph: 0.8 },
        candySpiral: { type: 'spiral', time: 3.4, arms: 5, rate: 3.2, spin: 1.5, speed: 130, kind: 'candy', telegraph: 0.9 },
        candyWall:   { type: 'wall', rows: 3, gap: 140, every: 1.2, speed: 140, kind: 'candy', telegraph: 1.0 },
        summonJelly: { type: 'summon', enemy: 'jelly', count: 4, telegraph: 0.6 },
        charge:      { type: 'charge', speed: 480, telegraph: 1.2 },
      },
    },
    mech: {
      name: 'Mega Moon Mech', title: 'The biggest robot in the galaxy!', look: 'bossMech', color: '#8fa3c7',
      hp: 750, r: 92, y: 175, sway: 110, swaySpeed: 0.45, score: 6000, coins: 120,
      phases: [
        { until: 0.75, pause: 1.1, attacks: ['starRing', 'aimedStars', 'meteorRain'] },
        { until: 0.5, pause: 1.0, say: 'Arms ready! Beep boop BOOM... I mean, pop!', attacks: ['twinSweep', 'starSpiral', 'summonUfo', 'aimedStars'] },
        { until: 0.22, pause: 0.95, say: 'Moon laser charging! Get ready!', attacks: ['moonColumns', 'starSpiral', 'charge', 'starWall'] },
        { until: 0, pause: 0.85, say: 'My core is showing! Uh oh!', attacks: ['moonColumns', 'megaSpiral', 'meteorRain', 'starWall', 'twinSweep'] },
      ],
      attacks: {
        starRing:    { type: 'ring', waves: 4, count: 16, every: 0.5, speed: 120, turn: 0.1, kind: 'star', telegraph: 0.8 },
        aimedStars:  { type: 'aimed', shots: 5, every: 0.4, count: 3, spread: 0.3, speed: 180, kind: 'star', guns: [[-80, 20], [80, 20]], telegraph: 0.7 },
        meteorRain:  { type: 'rain', count: 18, time: 3, speed: 170, kind: 'big', telegraph: 1.0 },
        twinSweep:   { type: 'sweep', from: 0.25, to: 2.9, time: 2.8, width: 24, telegraph: 1.3 },
        starSpiral:  { type: 'spiral', time: 3.2, arms: 4, rate: 4, spin: 1.9, speed: 140, kind: 'star', telegraph: 0.9 },
        megaSpiral:  { type: 'spiral', time: 4, arms: 6, rate: 3, spin: -1.6, speed: 130, kind: 'star', telegraph: 1.0 },
        summonUfo:   { type: 'summon', enemy: 'ufo', count: 2, telegraph: 0.6 },
        moonColumns: { type: 'columns', count: 4, width: 64, time: 0.8, telegraph: 1.3 },
        starWall:    { type: 'wall', rows: 3, gap: 150, every: 1.2, speed: 140, kind: 'star', telegraph: 1.0 },
        charge:      { type: 'charge', speed: 460, telegraph: 1.3 },
      },
    },
  },

  // ---------------------------------------------------------------
  //  STAGES, in order (see "How to add a stage" at the top)
  // ---------------------------------------------------------------
  stages: [
    {
      id: 'sunny', name: 'Sunny Skies', emoji: '☀️', blurb: 'Fluffy clouds, a warm sun and some very grumpy puffs.',
      boss: 'cumulus', bossAt: 92,
      theme: {
        sky: ['#6cc8ff', '#bfe9ff'], ink: '#1f5f8f',
        layers: [
          { kind: 'hills', colors: ['#8fdc8a', '#6cc76b'], speed: 22 },
          { kind: 'islands', colors: ['#7ed37a', '#f7dc9c'], count: 3, speed: 34 },
          { kind: 'clouds', colors: ['rgba(255,255,255,.75)'], count: 7, size: 60, speed: 60 },
          { kind: 'emoji', emojis: ['🐦', '🦋', '🌼'], count: 4, size: 22, speed: 80 },
          { kind: 'clouds', colors: ['rgba(255,255,255,.55)'], count: 4, size: 110, speed: 120 },
        ],
        weather: null, sun: true,
      },
      waves: [
        { at: 1,  enemy: 'buzz', count: 5, form: 'column', x: 0.3, gap: 0.45 },
        { at: 4,  enemy: 'buzz', count: 5, form: 'column', x: 0.7, gap: 0.45 },
        { at: 8,  enemy: 'puff', count: 4, form: 'line', x: 0.5, w: 0.7 },
        { at: 12, enemy: 'swoopy', count: 4, form: 'sides', y: 0.12, gap: 0.6 },
        { at: 16, enemy: 'bolt', count: 2, form: 'line', x: 0.5, w: 0.5 },
        { at: 19, enemy: 'buzz', count: 7, form: 'v', x: 0.5 },
        { at: 24, enemy: 'puff', count: 6, form: 'random', gap: 0.5 },
        { at: 28, enemy: 'swoopy', count: 6, form: 'sides', y: 0.18, gap: 0.5 },
        { at: 36, enemy: 'balloon', count: 1, form: 'column', x: 0.25 },
        { at: 36, enemy: 'buzz', count: 6, form: 'pair', x: 0.15, gap: 0.5 },
        { at: 42, enemy: 'bigpuff', count: 1, form: 'column', x: 0.5 },
        { at: 46, enemy: 'buzz', count: 4, form: 'column', x: 0.15, gap: 0.6 },
        { at: 50, enemy: 'buzz', count: 4, form: 'column', x: 0.85, gap: 0.6 },
        { at: 58, enemy: 'bolt', count: 3, form: 'line', x: 0.5, w: 0.7 },
        { at: 63, enemy: 'puff', count: 8, form: 'v', x: 0.5 },
        { at: 68, enemy: 'swoopy', count: 8, form: 'sides', y: 0.1, gap: 0.4 },
        { at: 74, enemy: 'buzz', count: 10, form: 'random', gap: 0.3 },
        { at: 79, enemy: 'bolt', count: 2, form: 'line', x: 0.5, w: 0.6 },
        { at: 80, enemy: 'puff', count: 5, form: 'line', x: 0.5, w: 0.9 },
      ],
      events: [
        { at: 33, event: 'banner', text: '🎈 Gift balloons!' },
        { at: 34, event: 'gift', kind: 'spread', x: 0.75 },
        { at: 38, event: 'gift', kind: 'shield', x: 0.5 },
        { at: 41, event: 'banner', text: '☁️ Mama Puff is here!' },
        { at: 70, event: 'coinRain', count: 25 },
        { at: 72, event: 'banner', text: '🪙 Coin shower!' },
      ],
    },
    {
      id: 'storm', name: 'Thunder Alley', emoji: '⛈️', blurb: 'Rain, wind and zappy lightning. Watch the warning lanes!',
      boss: 'zap', bossAt: 96,
      theme: {
        sky: ['#3b3f6b', '#6f6a9a'], ink: '#ffe066',
        layers: [
          { kind: 'clouds', colors: ['rgba(40,44,80,.9)'], count: 6, size: 90, speed: 40 },
          { kind: 'clouds', colors: ['rgba(90,95,140,.8)'], count: 7, size: 70, speed: 70 },
          { kind: 'clouds', colors: ['rgba(130,135,180,.55)'], count: 4, size: 120, speed: 130 },
        ],
        weather: 'rain', lightning: true,
      },
      waves: [
        { at: 1,  enemy: 'sparky', count: 4, form: 'line', x: 0.5, w: 0.7 },
        { at: 5,  enemy: 'thunder', count: 2, form: 'line', x: 0.5, w: 0.6 },
        { at: 9,  enemy: 'buzz', count: 6, form: 'pair', x: 0.2, gap: 0.45, color: '#9be7ff' },
        { at: 14, enemy: 'zipbot', count: 3, form: 'column', x: 0.5, gap: 0.9 },
        { at: 19, enemy: 'sparky', count: 6, form: 'random', gap: 0.5 },
        { at: 24, enemy: 'thunder', count: 3, form: 'line', x: 0.5, w: 0.8 },
        { at: 30, enemy: 'zipbot', count: 4, form: 'pair', x: 0.25, gap: 1.0 },
        { at: 44, enemy: 'stormcell', count: 1, form: 'column', x: 0.5 },
        { at: 48, enemy: 'sparky', count: 4, form: 'line', x: 0.5, w: 0.8 },
        { at: 56, enemy: 'buzz', count: 8, form: 'v', x: 0.5, color: '#9be7ff' },
        { at: 62, enemy: 'thunder', count: 2, form: 'line', x: 0.5, w: 0.5 },
        { at: 66, enemy: 'zipbot', count: 3, form: 'line', x: 0.5, w: 0.7 },
        { at: 74, enemy: 'sparky', count: 8, form: 'random', gap: 0.35 },
        { at: 80, enemy: 'thunder', count: 3, form: 'line', x: 0.5, w: 0.8 },
        { at: 84, enemy: 'swoopy', count: 6, form: 'sides', y: 0.15, gap: 0.45, color: '#ffe066' },
      ],
      events: [
        { at: 35, event: 'banner', text: '⚡ Lightning storm! Dodge the yellow lanes!' },
        { at: 36, event: 'lightning', count: 6, every: 1.3 },
        { at: 43, event: 'banner', text: '🌩️ A Storm Cell rolls in!' },
        { at: 60, event: 'gift', kind: 'laser', x: 0.3 },
        { at: 68, event: 'lightning', count: 4, every: 1.6 },
        { at: 88, event: 'coinRain', count: 20 },
      ],
    },
    {
      id: 'ocean', name: 'Robot Fleet Bay', emoji: '🌊', blurb: 'Fly over the sparkly sea and outsmart a fleet of bath-toy robot boats.',
      boss: 'admiral', bossAt: 100,
      theme: {
        sky: ['#1e88c9', '#4fc3e8'], ink: '#ffffff',
        layers: [
          { kind: 'waves', colors: ['rgba(255,255,255,.35)'], count: 40, speed: 50 },
          { kind: 'islands', colors: ['#7ed37a', '#f7dc9c'], count: 2, speed: 50 },
          { kind: 'emoji', emojis: ['🐠', '🐬', '🐳', '🪸'], count: 4, size: 26, speed: 50 },
          { kind: 'clouds', colors: ['rgba(255,255,255,.5)'], count: 4, size: 90, speed: 120 },
        ],
        weather: null,
      },
      waves: [
        { at: 1,  enemy: 'gull', count: 5, form: 'sides', y: 0.1, gap: 0.5 },
        { at: 5,  enemy: 'tugbot', count: 2, form: 'line', x: 0.5, w: 0.6 },
        { at: 10, enemy: 'sub', count: 2, form: 'line', x: 0.5, w: 0.7 },
        { at: 14, enemy: 'gull', count: 8, form: 'sides', y: 0.15, gap: 0.35 },
        { at: 19, enemy: 'tugbot', count: 3, form: 'line', x: 0.5, w: 0.8 },
        { at: 24, enemy: 'buzz', count: 8, form: 'v', x: 0.5, color: '#4fc3e8' },
        { at: 29, enemy: 'sub', count: 3, form: 'column', x: 0.5, gap: 1.2 },
        { at: 36, enemy: 'battleship', count: 1, form: 'column', x: 0.5 },
        { at: 40, enemy: 'gull', count: 6, form: 'sides', y: 0.12, gap: 0.6 },
        { at: 56, enemy: 'tugbot', count: 4, form: 'line', x: 0.5, w: 0.85 },
        { at: 62, enemy: 'sub', count: 2, form: 'line', x: 0.5, w: 0.5 },
        { at: 66, enemy: 'gull', count: 10, form: 'sides', y: 0.1, gap: 0.3 },
        { at: 74, enemy: 'bolt', count: 3, form: 'line', x: 0.5, w: 0.7, color: '#ffd23f' },
        { at: 80, enemy: 'tugbot', count: 3, form: 'v', x: 0.5 },
        { at: 86, enemy: 'sub', count: 3, form: 'line', x: 0.5, w: 0.8 },
      ],
      events: [
        { at: 34, event: 'banner', text: '🚢 Big Barge ahead!' },
        { at: 52, event: 'banner', text: '🐳 A friendly whale brings gifts!' },
        { at: 53, event: 'gift', kind: 'drone', x: 0.3 },
        { at: 54, event: 'gift', kind: 'homing', x: 0.7 },
        { at: 70, event: 'coinRain', count: 30 },
        { at: 90, event: 'warp', duration: 5 },
      ],
    },
    {
      id: 'candy', name: 'Candy Clouds', emoji: '🍭', blurb: 'Cotton-candy clouds, lollipops and bouncing gumdrops. Yum!',
      boss: 'queen', bossAt: 100,
      theme: {
        sky: ['#ffb3d9', '#c9b3ff'], ink: '#8a2a6b',
        layers: [
          { kind: 'clouds', colors: ['rgba(255,214,236,.9)', 'rgba(214,236,255,.9)'], count: 6, size: 80, speed: 35 },
          { kind: 'emoji', emojis: ['🍭', '🍬', '🧁', '🍩', '🍦'], count: 6, size: 30, speed: 60 },
          { kind: 'clouds', colors: ['rgba(255,240,250,.6)'], count: 5, size: 110, speed: 110 },
        ],
        weather: 'sprinkles',
      },
      waves: [
        { at: 1,  enemy: 'gumdrop', count: 4, form: 'line', x: 0.5, w: 0.7 },
        { at: 5,  enemy: 'jelly', count: 6, form: 'pair', x: 0.2, gap: 0.5 },
        { at: 10, enemy: 'lolli', count: 1, form: 'column', x: 0.5 },
        { at: 13, enemy: 'gumdrop', count: 6, form: 'random', gap: 0.5, color: '#7fd6ff' },
        { at: 18, enemy: 'jelly', count: 8, form: 'v', x: 0.5, color: '#ffb020' },
        { at: 23, enemy: 'lolli', count: 2, form: 'line', x: 0.5, w: 0.6 },
        { at: 29, enemy: 'gumdrop', count: 8, form: 'random', gap: 0.35, color: '#2ecc71' },
        { at: 36, enemy: 'cakebot', count: 1, form: 'column', x: 0.5 },
        { at: 40, enemy: 'jelly', count: 6, form: 'line', x: 0.5, w: 0.9, color: '#a66bff' },
        { at: 56, enemy: 'lolli', count: 2, form: 'line', x: 0.5, w: 0.7, color: '#3fa7ff' },
        { at: 60, enemy: 'gumdrop', count: 10, form: 'random', gap: 0.3 },
        { at: 68, enemy: 'swoopy', count: 8, form: 'sides', y: 0.12, gap: 0.4, color: '#ff7ad9' },
        { at: 76, enemy: 'jelly', count: 10, form: 'pair', x: 0.1, gap: 0.35 },
        { at: 84, enemy: 'lolli', count: 3, form: 'line', x: 0.5, w: 0.8, color: '#ffb020' },
      ],
      events: [
        { at: 34, event: 'banner', text: '🎂 Cake Bot wants a party!' },
        { at: 50, event: 'banner', text: '🍬 Sweet treats!' },
        { at: 50, event: 'coinRain', count: 35 },
        { at: 52, event: 'gift', kind: 'spread', x: 0.5 },
        { at: 72, event: 'gift', kind: 'shield', x: 0.3 },
        { at: 72, event: 'gift', kind: 'bomb', x: 0.7 },
      ],
    },
    {
      id: 'space', name: 'Starry Space', emoji: '🚀', blurb: 'Zoom past the moon, dodge space rocks and face the Mega Moon Mech!',
      boss: 'mech', bossAt: 104,
      theme: {
        sky: ['#0b1030', '#2a1a5e'], ink: '#ffe066',
        layers: [
          { kind: 'nebula', colors: ['rgba(166,107,255,.18)', 'rgba(255,122,217,.14)', 'rgba(63,167,255,.14)'], count: 4, speed: 10 },
          { kind: 'stars', colors: ['#ffffff'], count: 70, size: 1.2, speed: 25 },
          { kind: 'planets', colors: ['#ffb020', '#7ee0a8', '#ff7ad9'], count: 2, speed: 35 },
          { kind: 'stars', colors: ['#fff6c4', '#c9e6ff'], count: 40, size: 2.2, speed: 90 },
        ],
        weather: 'sparkles',
      },
      waves: [
        { at: 1,  enemy: 'beep', count: 6, form: 'pair', x: 0.2, gap: 0.45 },
        { at: 6,  enemy: 'rock', count: 4, form: 'random', gap: 0.7 },
        { at: 11, enemy: 'ufo', count: 2, form: 'line', x: 0.5, w: 0.6 },
        { at: 16, enemy: 'beep', count: 8, form: 'v', x: 0.5 },
        { at: 21, enemy: 'rock', count: 10, form: 'random', gap: 0.35 },
        { at: 27, enemy: 'ufo', count: 3, form: 'line', x: 0.5, w: 0.8 },
        { at: 32, enemy: 'beep', count: 8, form: 'sides', y: 0.15, gap: 0.4, move: 'swoop', turn: 1.5, speed: 200 },
        { at: 40, enemy: 'mothership', count: 1, form: 'column', x: 0.5 },
        { at: 44, enemy: 'rock', count: 5, form: 'random', gap: 1.2 },
        { at: 60, enemy: 'ufo', count: 2, form: 'line', x: 0.5, w: 0.5 },
        { at: 62, enemy: 'beep', count: 10, form: 'random', gap: 0.3 },
        { at: 70, enemy: 'rock', count: 12, form: 'random', gap: 0.3, speed: 120 },
        { at: 78, enemy: 'bolt', count: 3, form: 'line', x: 0.5, w: 0.7, color: '#c9e6ff' },
        { at: 84, enemy: 'ufo', count: 3, form: 'v', x: 0.5 },
        { at: 90, enemy: 'beep', count: 8, form: 'pair', x: 0.15, gap: 0.4 },
      ],
      events: [
        { at: 38, event: 'banner', text: '🛸 The Mother Saucer!' },
        { at: 56, event: 'banner', text: '🚀 Warp speed!' },
        { at: 56, event: 'warp', duration: 6 },
        { at: 57, event: 'gift', kind: 'drone', x: 0.5 },
        { at: 68, event: 'banner', text: '☄️ Meteor shower!' },
        { at: 80, event: 'gift', kind: 'power', x: 0.3 },
        { at: 80, event: 'gift', kind: 'heart', x: 0.7 },
        { at: 95, event: 'coinRain', count: 30 },
      ],
    },
  ],

  // Stage medals: ⭐ for clearing, ⭐ for few hits, ⭐ for grabbing lots of coins.
  medals: { fewHitsPerPlayer: 3, coinShare: 0.6 },

  // ---------------------------------------------------------------
  //  AWARDS on the results screen. Everyone gets at least one.
  // ---------------------------------------------------------------
  awards: [
    { id: 'pops',     icon: '🎯', title: 'Sharpshooter',      desc: 'Popped the most enemies' },
    { id: 'revives',  icon: '🚑', title: 'Rescue Hero',       desc: 'Revived the most teammates' },
    { id: 'coins',    icon: '🪙', title: 'Coin Collector',    desc: 'Grabbed the most coins' },
    { id: 'bossDmg',  icon: '👑', title: 'Boss Buster',       desc: 'Did the most boss damage' },
    { id: 'powerups', icon: '⚡', title: 'Power Pilot',       desc: 'Grabbed the most power-ups' },
    { id: 'dodge',    icon: '🌀', title: 'Dodge Master',      desc: 'Got hit the least' },
    { id: 'formation',icon: '🤝', title: 'Formation Flyer',   desc: 'Flew close to friends the most' },
    { id: 'bombs',    icon: '💥', title: 'Star Burster',      desc: 'Set off the most Star Bursts' },
    { id: 'shots',    icon: '🫧', title: 'Busy Blaster',      desc: 'Fired the most shots' },
    { id: 'brave',    icon: '🦁', title: 'Brave Flyer',       desc: 'Never gave up, always came back' },
  ],

  cheers: ['Pop!', 'Yay!', 'Boing!', 'Wheee!', 'Zap!', 'Sparkle!'],
};
