/*
 * ====================================================================
 *  RAINBOW RALLY — all the fun stuff to tweak lives in this file! ✏️
 * ====================================================================
 *
 *  tuning     how the cars drive (speed, grip, boosts, catch-up help…)
 *  vehicles   the rides players can pick (looks only, every ride is equally fast)
 *  controls   keyboard layouts for player 1–4
 *  items      what comes out of the 🎁 mystery boxes
 *  messages   cheerful finish messages and awards
 *  tracks     the race tracks
 *
 * ------------------------------------------------------------------
 *  ➕ HOW TO ADD A TRACK
 * ------------------------------------------------------------------
 *  1. Copy one of the track blocks at the bottom (from `{ id: ...` to its `},`).
 *  2. Give it a new `id`, `name`, `emoji` and `blurb`.
 *  3. Draw the road with `points`: a list of [x, y] spots on an imaginary
 *     1000 × 700 sheet of paper. The cars drive from point to point in order
 *     and the last point joins back to the first one (a loop). The start
 *     line is at the first point, so put it on a nice straight bit.
 *     Tips:
 *       - Use 10–16 points. The road is smoothed automatically.
 *       - Keep different parts of the road at least ~110 apart, otherwise
 *         they overlap.
 *       - Draw it on squared paper first. (0,0) is the top-left corner.
 *  4. Pick colours in `colors`, decorations in `decor` (any emoji!) and a
 *     silly `slip` patch.
 *  5. Place `pickups` along the road. `at` is how far round the lap
 *     (0 = start line, 0.5 = halfway, 0.99 = just before the finish) and
 *     `lane` is left/right (-1 = left edge, 0 = middle, 1 = right edge).
 *        { type: 'boost', at: 0.1, lane: 0 }             a speed pad
 *        { type: 'coins', at: 0.2, lane: -0.4, count: 5 } a line of coins
 *        { type: 'items', at: 0.3 }                      a row of 🎁 boxes
 *        { type: 'slip',  at: 0.4, lane: 0.5 }           a silly spin patch
 *  6. Save and reload the page. Your track shows up in the track picker.
 * ====================================================================
 */
window.RACE_DATA = {

  // ---------------------------------------------------------------
  //  TUNING: speeds are in "world units per second". A car is ~44 long.
  // ---------------------------------------------------------------
  tuning: {
    maxSpeed: 470,          // top speed on the road
    accel: 520,             // how fast you speed up
    brake: 900,             // how hard the brake (down key) stops you
    reverseAccel: 320,      // backing up
    reverseMax: 150,
    coast: 0.8,             // slowing down when you let go of gas
    turnRate: 2.6,          // steering speed at low/medium speed (radians per second)
    turnRateTop: 0.62,      // ...and this share of it at top speed (calmer when fast)
    turnFullSpeed: 140,     // below this speed steering is gentler
    steerRampTime: 0.32,    // seconds to build up from straight to a full turn while a key is held
    steerReturn: 6,         // how fast the wheel goes back to straight when you let go
    steerAnalogRate: 6,     // gamepad sticks & robots follow their stick this fast
    steerSlow: 0.3,         // holding a full turn eases top speed by up to 30%
    trackAssist: 1.1,       // with no steer key held, gently point along the road (0 = off)
    grip: 16,               // tyre grip: higher = less sliding
    driftGrip: 7,           // grip while drifting (sharp turns at speed)
    driftTurn: 1.08,        // drifting turns a tiny bit sharper
    driftMinSpeed: 0.62,    // drifting starts above this share of top speed
    driftBoostAfter: 0.7,   // drift this many seconds for a mini-turbo
    driftBoostTime: 0.7,
    boostFactor: 1.45,      // top speed multiplier while boosting
    padBoostTime: 1.1,      // seconds of boost from a boost pad
    offroadFactor: 0.7,     // top speed on the grass strip next to the road
    shoulder: 50,           // width of the grass strip between road and the candy rail
    carRadius: 17,          // bump size
    railPad: 14,            // how close a car's middle gets to the rail (about half a car width)
    wallBounce: 0.08,       // tiny push away from the rail
    wallScrub: 0.35,        // speed lost when hitting the rail head-on (glancing hits lose much less)
    wallDrag: 0.6,          // gentle slow-down while rubbing along the rail
    wallSteer: 6,           // how quickly the rail turns your nose to slide along it

    // Kindness settings (rubber-banding) 💛
    catchUpMax: 0.22,       // players far behind get up to +22% top speed
    catchUpGap: 1200,       // ...when this far behind the leader
    leaderSlowdown: 0.03,   // the leader is 3% slower
    teleportSameScreen: 1250, // teleport "Catch up!" when this far behind a teammate on the same screen
    teleportAnywhere: 2600,   // ...or this far behind the leader in an online race
    teleportBehind: 260,      // land this far behind the car you catch up to
    stuckTime: 2.5,           // stuck this long? We put you back on the road

    spinTime: 0.9,          // banana / slip spin: short and silly, never long
    spinSlow: 0.35,
    turboTime: 1.6,
    bubbleTime: 6,
    starTime: 3,

    botSkill: [0.86, 0.9, 0.82],   // robot buddy top speed (share of maxSpeed)
    maxWaitAfterFirst: 75,  // after the first person finishes, end the race after this many seconds

    camera: { minZoom: 0.5, maxZoom: 1.05, margin: 240 },
  },

  // ---------------------------------------------------------------
  //  VEHICLES: looks only, everyone drives exactly the same.
  //  shape: 'racer' | 'kart' | 'monster' | 'bubble'
  // ---------------------------------------------------------------
  vehicles: [
    { id: 'racer',   name: 'Rocket Racer', emoji: '🏎️', shape: 'racer' },
    { id: 'kart',    name: 'Go-Kart',      emoji: '🛞', shape: 'kart' },
    { id: 'monster', name: 'Monster Truck',emoji: '🚙', shape: 'monster' },
    { id: 'bubble',  name: 'Bubble Car',   emoji: '🫧', shape: 'bubble' },
  ],

  // ---------------------------------------------------------------
  //  CONTROLS: key codes (see https://keycode.info). Each player only
  //  needs 4 keys. With "auto-gas" on, only left/right are needed!
  //  Layouts are handed out in this order to the players at a computer.
  // ---------------------------------------------------------------
  controls: [
    { label: 'W A S D', up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
      show: { up: 'W', left: 'A', down: 'S', right: 'D' } },
    { label: 'Arrows', up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
      show: { up: '↑', left: '←', down: '↓', right: '→' } },
    { label: 'I J K L', up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'],
      show: { up: 'I', left: 'J', down: 'K', right: 'L' } },
    // Player 4: number pad, OR the mouse (left button = steer left, right button = steer right)
    { label: 'Numpad 8 4 5 6 or 🖱️', up: ['Numpad8'], down: ['Numpad5', 'Numpad2'], left: ['Numpad4'], right: ['Numpad6'],
      mouse: true, show: { up: '8', left: '4', down: '5', right: '6' } },
  ],

  // ---------------------------------------------------------------
  //  MYSTERY BOX ITEMS. They work right away when you grab a 🎁.
  //  `chances` = how likely for [1st place, middle, last place].
  //  Players further behind get the better stuff. 💛
  // ---------------------------------------------------------------
  items: [
    { id: 'turbo',  emoji: '🚀', text: 'Turbo!',        chances: [2, 4, 5] },
    { id: 'bubble', emoji: '🫧', text: 'Bubble shield!', chances: [3, 3, 2] },
    { id: 'banana', emoji: '🍌', text: 'Banana drop!',  chances: [5, 3, 1] },
    { id: 'star',   emoji: '⭐', text: 'Super star!',   chances: [0, 1, 4] },
  ],

  // ---------------------------------------------------------------
  //  MESSAGES
  // ---------------------------------------------------------------
  finishMessages: [
    'Champion of the track! 🏆',
    'Super speedy second! 🥈',
    'Terrific third! 🥉',
    'Fantastic fourth! 🌟',
    'Fabulous fifth! 🎈',
    'Super sixth! 🎉',
  ],
  cheers: ['Whee!', 'Wheee!', 'Oopsie!', 'Spinny!', 'Woah!', 'Silly!'],

  // Awards: everyone gets at least one at the end.
  awards: [
    { id: 'drift',    icon: '🌀', title: 'Best Drifter',     desc: 'Slid around corners like a pro' },
    { id: 'boosts',   icon: '🚀', title: 'Most Boosts',      desc: 'Zoom zoom zoom!' },
    { id: 'coins',    icon: '🪙', title: 'Coin Collector',   desc: 'Grabbed the most coins' },
    { id: 'comeback', icon: '💪', title: 'Comeback Kid',     desc: 'Passed the most cars' },
    { id: 'items',    icon: '🎁', title: 'Gift Grabber',     desc: 'Opened the most mystery boxes' },
    { id: 'bananas',  icon: '🍌', title: 'Banana Joker',     desc: 'Dropped the most bananas' },
    { id: 'spins',    icon: '😵', title: 'Silliest Spinner', desc: 'Spun around the most' },
    { id: 'lap',      icon: '⏱️', title: 'Fastest Lap',      desc: 'The quickest lap of the race' },
    { id: 'smooth',   icon: '🧈', title: 'Smooth Driver',    desc: 'Stayed on the road the most' },
    { id: 'bumps',    icon: '🎳', title: 'Bumper Buddy',     desc: 'Said hello to the most cars' },
    { id: 'never',    icon: '🐢', title: 'Never Gives Up',   desc: 'Kept going all the way' },
  ],

  // ---------------------------------------------------------------
  //  TRACKS (see "How to add a track" at the top)
  // ---------------------------------------------------------------
  tracks: [
    {
      id: 'beach',
      name: 'Sunny Beach',
      emoji: '🏖️',
      blurb: 'Palm trees, sandcastles and splashy puddles.',
      scale: 3,              // 1 paper unit = 3 world units
      roadWidth: 180,
      points: [
        [300, 110], [520, 120], [700, 95], [860, 160], [890, 330], [770, 440],
        [870, 580], [700, 640], [490, 560], [300, 635], [140, 545], [130, 330], [170, 160],
      ],
      colors: {
        ground: '#f7dc9c', shoulder: '#fff0c4', wall: '#d9a55b',
        road: '#5d6577', curbA: '#ff5d73', curbB: '#ffffff', centerLine: '#ffffff',
        sky: '#7fd6ff',
      },
      blobs: [
        { color: '#4cc9f0', count: 7, min: 120, max: 260 },   // lagoons
        { color: '#ffe8b0', count: 25, min: 40, max: 120 },
      ],
      sprinkles: { colors: ['#e9c27a', '#fff6d8'], count: 600, size: 3 },
      decor: ['🌴', '🌴', '🌴', '⛱️', '🐚', '🦀', '🏰', '🌺', '🏐'],
      decorCount: 110, decorSize: 46,
      slip: { emoji: '🌊', color: 'rgba(76,201,240,.75)', name: 'Splash!' },
      pickups: [
        { type: 'boost', at: 0.06, lane: 0 },
        { type: 'coins', at: 0.13, lane: -0.45, count: 5 },
        { type: 'items', at: 0.22 },
        { type: 'slip',  at: 0.31, lane: 0.45 },
        { type: 'boost', at: 0.38, lane: -0.4 },
        { type: 'coins', at: 0.46, lane: 0.4, count: 5 },
        { type: 'items', at: 0.55 },
        { type: 'slip',  at: 0.64, lane: -0.5 },
        { type: 'coins', at: 0.72, lane: 0, count: 6 },
        { type: 'boost', at: 0.8, lane: 0.4 },
        { type: 'items', at: 0.88 },
      ],
    },
    {
      id: 'candy',
      name: 'Candy Canyon',
      emoji: '🍭',
      blurb: 'A chocolate road through lollipops and cupcakes.',
      scale: 3,
      roadWidth: 180,
      points: [
        [300, 95], [470, 150], [560, 300], [680, 160], [860, 140], [910, 320],
        [800, 465], [890, 610], [660, 645], [520, 500], [390, 620], [180, 600], [95, 420], [130, 200],
      ],
      colors: {
        ground: '#ffd3ea', shoulder: '#fff5fb', wall: '#ff8fc4',
        road: '#7a4a35', curbA: '#ff4f8b', curbB: '#ffffff', centerLine: '#ffd1a6',
        sky: '#ffd3ea',
      },
      blobs: [
        { color: '#c9f2ff', count: 12, min: 60, max: 160 },
        { color: '#fff1a8', count: 10, min: 60, max: 140 },
        { color: '#e3ccff', count: 10, min: 60, max: 150 },
      ],
      sprinkles: { colors: ['#ff5d73', '#3fa7ff', '#2ecc71', '#ffb020', '#a66bff', '#ffffff'], count: 900, size: 4, stick: true },
      decor: ['🍭', '🍬', '🧁', '🍩', '🍰', '🍪', '🎂', '🍫', '🍦'],
      decorCount: 110, decorSize: 44,
      slip: { emoji: '🍮', color: 'rgba(255,190,80,.8)', name: 'Wobbly jelly!' },
      pickups: [
        { type: 'boost', at: 0.05, lane: 0 },
        { type: 'items', at: 0.15 },
        { type: 'coins', at: 0.24, lane: 0.3, count: 5 },
        { type: 'slip',  at: 0.33, lane: -0.4 },
        { type: 'boost', at: 0.42, lane: 0.35 },
        { type: 'items', at: 0.5 },
        { type: 'coins', at: 0.6, lane: -0.4, count: 6 },
        { type: 'slip',  at: 0.69, lane: 0.45 },
        { type: 'boost', at: 0.77, lane: -0.3 },
        { type: 'items', at: 0.86 },
        { type: 'coins', at: 0.93, lane: 0.3, count: 4 },
      ],
    },
    {
      id: 'snow',
      name: 'Snowy Peaks',
      emoji: '🏔️',
      blurb: 'Twisty mountain roads, snowmen and icy slides.',
      scale: 3,
      roadWidth: 175,
      points: [
        [280, 110], [430, 100], [540, 230], [430, 360], [570, 450], [760, 330], [700, 150],
        [880, 120], [905, 400], [830, 620], [560, 625], [300, 560], [120, 620], [85, 380], [130, 160],
      ],
      colors: {
        ground: '#eef6ff', shoulder: '#ffffff', wall: '#9fc1e6',
        road: '#6c7f9c', curbA: '#3fa7ff', curbB: '#ffffff', centerLine: '#e6f2ff',
        sky: '#cfe6ff',
      },
      blobs: [
        { color: '#dcebff', count: 30, min: 60, max: 180 },
        { color: '#bfe1ff', count: 6, min: 80, max: 160 },   // frozen ponds
      ],
      sprinkles: { colors: ['#ffffff', '#d6e8ff'], count: 700, size: 3 },
      decor: ['🌲', '🌲', '🌲', '⛄', '🏔️', '🦌', '🐧', '🎿', '🏠'],
      decorCount: 120, decorSize: 46,
      slip: { emoji: '🧊', color: 'rgba(170,225,255,.85)', name: 'Icy slide!' },
      pickups: [
        { type: 'boost', at: 0.04, lane: 0 },
        { type: 'coins', at: 0.12, lane: 0, count: 5 },
        { type: 'items', at: 0.2 },
        { type: 'slip',  at: 0.29, lane: 0.4 },
        { type: 'boost', at: 0.37, lane: 0 },
        { type: 'items', at: 0.47 },
        { type: 'coins', at: 0.56, lane: -0.4, count: 5 },
        { type: 'slip',  at: 0.64, lane: -0.45 },
        { type: 'boost', at: 0.72, lane: 0.3 },
        { type: 'items', at: 0.8 },
        { type: 'coins', at: 0.9, lane: 0.35, count: 5 },
      ],
    },
    {
      id: 'space',
      name: 'Starlight Space',
      emoji: '🚀',
      blurb: 'A glowing road between the planets. Watch for space swirls!',
      scale: 3,
      roadWidth: 180,
      points: [
        [470, 85], [760, 110], [905, 260], [830, 430], [640, 390], [540, 500], [650, 625],
        [400, 655], [160, 600], [95, 420], [250, 310], [120, 170], [260, 80],
      ],
      colors: {
        ground: '#15103d', shoulder: '#211a5a', wall: '#8a6bff',
        road: '#3a2f88', curbA: '#22e3ff', curbB: '#ff4fd8', centerLine: '#ffe066',
        sky: '#15103d', glow: true,
      },
      blobs: [
        { color: '#2a1b6b', count: 10, min: 150, max: 320 },   // nebulas
        { color: '#3d1a5e', count: 6, min: 120, max: 260 },
      ],
      sprinkles: { colors: ['#ffffff', '#fff3a8', '#a8e6ff'], count: 900, size: 2.5 },
      decor: ['🪐', '🌙', '⭐', '🛸', '👽', '☄️', '🌟', '🛰️', '🌍'],
      decorCount: 70, decorSize: 48,
      slip: { emoji: '🌀', color: 'rgba(166,107,255,.7)', name: 'Space swirl!' },
      pickups: [
        { type: 'boost', at: 0.05, lane: 0 },
        { type: 'items', at: 0.13 },
        { type: 'coins', at: 0.22, lane: -0.3, count: 5 },
        { type: 'slip',  at: 0.3, lane: 0.4 },
        { type: 'boost', at: 0.39, lane: -0.3 },
        { type: 'items', at: 0.48 },
        { type: 'coins', at: 0.57, lane: 0.4, count: 6 },
        { type: 'slip',  at: 0.66, lane: -0.4 },
        { type: 'boost', at: 0.74, lane: 0.3 },
        { type: 'items', at: 0.83 },
        { type: 'coins', at: 0.92, lane: 0, count: 5 },
      ],
    },
  ],
};
