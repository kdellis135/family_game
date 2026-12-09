/*
 * ====================================================================
 *  RAINBOW RALLY — all the fun stuff to tweak lives in this file! ✏️
 * ====================================================================
 *
 *  tuning     how the cars drive (speed, grip, boosts, catch-up help…) and the cameras
 *  vehicles   the rides players can pick (looks only, every ride is equally fast)
 *  looks      garage styles: paint finish, stripes, spoiler, wheels
 *  controls   keyboard layouts for player 1–4 (incl. camera, look-back and boost keys)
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
 *  4. Pick colours in `colors` (calm, soft colours keep the cars and items
 *     easy to see), 3D decorations in `decor` and a silly `slip` patch.
 *     `sky` is the top of the sky, `haze` the sky near the ground (and the
 *     fog colour) and `hills` the far-away hills on the horizon.
 *     `decorTint` (optional) gently shades every decoration towards one colour.
 *     `headlights: true` (optional) turns the cars' headlights on (for dark tracks).
 *     `decor` is a list of model names, picked at random (list a name twice to
 *     get more of it). `detail` is the same for small things near the road.
 *     Models you can use (they live in assets/models/scenery.glb and props.glb):
 *       beach:  palm palm-bend palm-tall palm-short palm-lush palm-lush-short
 *               rock rock-flat rock-tall bush flower grass pine tree tree-oak
 *               tent tent-long cone
 *       candy:  lollipop cupcake donut donut-choc birthday-cake ice-cream popsicle
 *               cookie sundae cake strawberry cherries candy-cane candy-cane-green
 *               gingerbread
 *       snow:   snow-tree snow-tree-tall snow-tree-round snowman snowman-hat
 *               snow-rocks snow-pile present present-round reindeer sled lantern
 *               xmas-tree nutcracker
 *       space:  moon-rocks moon-spire crystal-rocks crystal-spire crater dish
 *               dish-small rocket-ship space-shuttle ufo-ship robot meteor portal
 *  5. Place `pickups` along the road. `at` is how far round the lap
 *     (0 = start line, 0.5 = halfway, 0.99 = just before the finish) and
 *     `lane` is left/right (-1 = left edge, 0 = middle, 1 = right edge).
 *        { type: 'boost', at: 0.1, lane: 0 }             a speed pad
 *        { type: 'coins', at: 0.2, lane: -0.4, count: 5 } a line of coins
 *        { type: 'items', at: 0.3 }                      a row of 🎁 boxes
 *        { type: 'slip',  at: 0.4, lane: 0.5 }           a silly spin patch
 *  6. Save and reload the page. Your track shows up in the track picker.
 *
 * ------------------------------------------------------------------
 *  🎥 CAMERAS AND 🎨 GARAGE STYLES
 * ------------------------------------------------------------------
 *  - Camera views live in `tuning.view.cameras`. To add one, copy a line
 *    (e.g. `far`), give it a new name and numbers, and add its name to
 *    `cameraOrder`. Players switch views with their camera key during the race.
 *  - Garage styles live in `looks`. You can rename them or change their
 *    emoji. (New paint finishes, stripes, spoilers or wheels also need a
 *    little drawing code in kart3d.js.)
 *  - A new ride from karts.glb goes in `vehicles`. Give open karts a `seat`
 *    so a driver sits in them.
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

    // BOOST METER ⚡: everyone has an energy meter. When it is full, press your boost key
    // (Space, Enter, H or Numpad 0; gamepad: RB; mouse player: scroll the wheel) for a big rainbow boost!
    // Energy goes from 0 (empty) to 1 (full), and you can only boost with a full meter.
    boostMeter: {
      startEnergy: 0.25,    // how full the meter is at the start of a race
      fillPerSec: 0.05,    // fills by itself: 0.05 a second = a full boost every 20 seconds, even without drifting
      driftPerSec: 0.16,    // extra energy for every second of drifting...
      driftTight: 0.5,      // ...up to 50% more in the tightest turns...
      driftLong: 0.6,       // ...and up to 60% more the longer one drift lasts...
      driftLongTime: 1.6,   // ...(full bonus after this many seconds of one drift)
      coin: 0.06,           // energy for every coin you grab
      catchUp: 0.7,         // racers far behind the leader fill up to 70% faster (fits with catchUpGap above)
      boostTime: 2.2,       // seconds a meter boost lasts
      boostFactor: 1.55,    // top speed multiplier during a meter boost (pads and turbos use boostFactor above)
      boostAccel: 2.4,      // speeding up is this many times stronger during a meter boost
      fovKick: 12,          // the view widens this many degrees during a meter boost, for a rush of speed
      botWait: [0.8, 3.5],  // robots wait a random moment (seconds) once full, then boost on a straight bit
    },

    botSkill: [0.86, 0.9, 0.82],   // robot buddy top speed (share of maxSpeed)
    maxWaitAfterFirst: 75,  // after the first person finishes, end the race after this many seconds

    // CAMERAS: every player picks their own view and switches during the race with their
    // camera key (Q, /, U or 7, see controls below; gamepad: Y). Holding the look-back key
    // (E, ., O or 9; gamepad: X) shows what's behind you. The choice is remembered per player.
    //   behind      how far behind the car the camera floats (a minus number = in front of the car's middle)
    //   height      how high the camera floats
    //   lookAhead   the camera looks at a spot this far in front of the car...
    //   lookHeight  ...at this height
    //   fov         field of view in degrees (bigger = wider view)
    //   follow      how quickly the camera swings round after the car (lower = lazier)
    view: {
      cameras: {
        chase:   { name: 'Chase',     emoji: '🎥', behind: 118, height: 50, lookAhead: 90,  lookHeight: 14, fov: 58, follow: 6 },
        far:     { name: 'Far chase', emoji: '🚁', behind: 205, height: 96, lookAhead: 130, lookHeight: 4,  fov: 56, follow: 5 },
        // in-car: you sit in the driver's seat. Only the top of the steering wheel, a slim dashboard and the
        // tip of the hood show at the bottom edge, so the road stays clear.
        // `height` is the driver's eyes (big rides can raise it with `eye` in the vehicles list).
        cockpit: { name: 'In-car',    emoji: '🪖', behind: -2,  height: 24, lookAhead: 170, lookHeight: 12, fov: 68, follow: 14 },
      },
      cameraOrder: ['chase', 'far', 'cockpit'],   // the camera key steps through the views in this order
      rear: { behind: -96, height: 46, lookAhead: -140, lookHeight: 10, fov: 66 },   // the look-back glance
      switchTime: 0.5,      // seconds for the camera to glide from one view to the next
      cockpitTilt: 0.12,    // how much the in-car view leans in corners (0 = not at all, 0.35 = a lot)
      cockpitBob: 0.5,      // how much the in-car view bounces on bumps (0 = not at all, 1 = as much as the car)
      boostFov: 9,          // the view widens a little while boosting, for a feeling of speed
      fogNear: 1300,        // far away things fade softly into the haze colour...
      fogFar: 5200,         // ...and are gone this far away
    },
  },

  // ---------------------------------------------------------------
  //  VEHICLES: looks only, everyone drives exactly the same.
  //  model: a 3D car from assets/models/karts.glb:
  //    racer kart monster bubble vintage coupe buggy truck formula future superkart sports
  //  Each car is painted in its player's colour.
  //  seat: [x, y] where the driver sits (x: + is towards the front, y: height) for rides
  //        with an open cockpit. Rides without a seat get the player's badge on the roof.
  //  eye:  eye height for the in-car camera (optional, for tall rides)
  // ---------------------------------------------------------------
  vehicles: [
    { id: 'racer',     name: 'Rocket Racer',  model: 'racer',     seat: [-6, 13] },
    { id: 'kart',      name: 'Go-Kart',       model: 'kart',      seat: [-4, 11] },
    { id: 'formula',   name: 'Formula Flash', model: 'formula',   seat: [-7, 6] },
    { id: 'future',    name: 'Future Racer',  model: 'future',    seat: [-8, 7] },
    { id: 'superkart', name: 'Super Kart',    model: 'superkart', seat: [-3, 8] },
    { id: 'vintage',   name: 'Retro Racer',   model: 'vintage',   seat: [-3, 10] },
    { id: 'sports',    name: 'Sports Car',    model: 'sports' },
    { id: 'coupe',     name: 'Speedy Coupe',  model: 'coupe' },
    { id: 'bubble',    name: 'Bubble Car',    model: 'bubble' },
    { id: 'buggy',     name: 'Pickup Buggy',  model: 'buggy' },
    { id: 'monster',   name: 'Monster Truck', model: 'monster',   eye: 40 },
    { id: 'truck',     name: 'Big Truck',     model: 'truck',     eye: 27 },
  ],

  // ---------------------------------------------------------------
  //  GARAGE STYLES: the fun bits players pick for their car (saved per player name).
  // ---------------------------------------------------------------
  looks: {
    finish:  [ { id: 'gloss', name: 'Gloss', emoji: '✨' }, { id: 'metallic', name: 'Metallic', emoji: '🔩' },
               { id: 'matte', name: 'Matte', emoji: '🧱' }, { id: 'pearl', name: 'Pearl', emoji: '🦪' } ],
    stripe:  [ { id: 'none', name: 'Plain', emoji: '⬜' }, { id: 'twin', name: 'Twin stripes', emoji: '🏁' },
               { id: 'wide', name: 'Big stripe', emoji: '🟥' }, { id: 'bolt', name: 'Lightning', emoji: '⚡' },
               { id: 'checker', name: 'Checkers', emoji: '♟️' } ],
    spoiler: [ { id: 'none', name: 'No spoiler', emoji: '➖' }, { id: 'lip', name: 'Little lip', emoji: '🪶' },
               { id: 'wing', name: 'Big wing', emoji: '🪽' }, { id: 'fins', name: 'Rocket fins', emoji: '🚀' } ],
    wheels:  [ { id: 'classic', name: 'Classic', emoji: '⚫' }, { id: 'chrome', name: 'Chrome', emoji: '🪞' },
               { id: 'gold', name: 'Gold', emoji: '🥇' }, { id: 'color', name: 'My colour', emoji: '🎨' } ],
  },

  // ---------------------------------------------------------------
  //  CONTROLS: key codes (see https://keycode.info). Each player only
  //  needs 4 keys (plus `cam` to switch camera, `back` to look back and `boost` for the boost meter).
  //  With "auto-gas" on, only left/right are needed!
  //  Layouts are handed out in this order to the players at a computer.
  //  (Shift and Ctrl are left out on purpose: Shift pops up Windows "Sticky Keys", Ctrl+W closes the tab.)
  // ---------------------------------------------------------------
  controls: [
    { label: 'W A S D', up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], cam: ['KeyQ'], back: ['KeyE'], boost: ['Space'],
      show: { up: 'W', left: 'A', down: 'S', right: 'D', cam: 'Q', back: 'E', boost: 'Space' } },
    { label: 'Arrows', up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], cam: ['Slash'], back: ['Period'], boost: ['Enter'],
      show: { up: '↑', left: '←', down: '↓', right: '→', cam: '/', back: '.', boost: 'Enter' } },
    { label: 'I J K L', up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], cam: ['KeyU'], back: ['KeyO'], boost: ['KeyH'],
      show: { up: 'I', left: 'J', down: 'K', right: 'L', cam: 'U', back: 'O', boost: 'H' } },
    // Player 4: number pad, OR the mouse (left button = steer left, right button = steer right, middle = camera,
    // scroll the wheel = boost)
    { label: 'Numpad 8 4 5 6 or 🖱️', up: ['Numpad8'], down: ['Numpad5', 'Numpad2'], left: ['Numpad4'], right: ['Numpad6'], cam: ['Numpad7'], back: ['Numpad9'], boost: ['Numpad0'],
      mouse: true, show: { up: '8', left: '4', down: '5', right: '6', cam: '7', back: '9', boost: '0' } },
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
        ground: '#e6d8b8', shoulder: '#f1e8d2', wall: '#c4a477',
        road: '#5d6577', curbA: '#e2685e', curbB: '#ffffff', centerLine: '#ffffff',
        sky: '#8ccbe6', haze: '#d9ecf2', hills: '#a9c4a4',
      },
      blobs: [
        { color: '#9cc9d2', count: 7, min: 120, max: 260 },   // lagoons
        { color: '#ece1c6', count: 25, min: 40, max: 120 },
      ],
      sprinkles: { colors: ['#d9c69e', '#f2ead6'], count: 300, size: 3 },
      decor: ['palm', 'palm', 'palm-tall', 'palm-bend', 'palm-lush', 'palm-lush-short', 'palm-short', 'rock', 'rock-flat', 'rock-tall', 'bush', 'tent'],
      detail: ['grass', 'grass', 'flower', 'rock-flat'],
      decorCount: 120,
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
        ground: '#e8d6de', shoulder: '#f5ecf0', wall: '#cf98b4',
        road: '#7a4a35', curbA: '#e0608e', curbB: '#ffffff', centerLine: '#ffd1a6',
        sky: '#c9b8dc', haze: '#f1e6ee', hills: '#d3aec4',
      },
      blobs: [
        { color: '#d6e3e8', count: 12, min: 60, max: 160 },
        { color: '#ece6cc', count: 10, min: 60, max: 140 },
        { color: '#dfd6ea', count: 10, min: 60, max: 150 },
      ],
      sprinkles: { colors: ['#d8a9b4', '#aac0d6', '#acd0bb', '#e2d0a8'], count: 300, size: 4, stick: true },
      decor: ['lollipop', 'lollipop', 'cupcake', 'donut', 'donut-choc', 'birthday-cake', 'ice-cream', 'popsicle', 'sundae', 'cake', 'candy-cane', 'candy-cane-green', 'gingerbread', 'strawberry', 'cherries'],
      detail: ['cookie', 'strawberry', 'cherries'],
      decorCount: 120,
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
        ground: '#e3ebf3', shoulder: '#f4f7fa', wall: '#97b0cc',
        road: '#5f708c', curbA: '#4a8fd0', curbB: '#ffffff', centerLine: '#e6f2ff',
        sky: '#9dbbd8', haze: '#e4edf5', hills: '#b7c8da',
      },
      blobs: [
        { color: '#d6e2ee', count: 30, min: 60, max: 180 },
        { color: '#c4d8ea', count: 6, min: 80, max: 160 },   // frozen ponds
      ],
      sprinkles: { colors: ['#f4f7fa', '#d4e0ec'], count: 300, size: 3 },
      decor: ['snow-tree', 'snow-tree', 'snow-tree-tall', 'snow-tree-round', 'snow-tree-tall', 'snowman', 'snowman-hat', 'snow-rocks', 'reindeer', 'xmas-tree', 'lantern', 'nutcracker'],
      detail: ['snow-pile', 'snow-pile', 'present', 'present-round', 'sled'],
      decorCount: 130,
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
        ground: '#17133a', shoulder: '#231d52', wall: '#6a59b8',
        road: '#3b3576', curbA: '#4fc3d9', curbB: '#c9b8f0', centerLine: '#e8d77a',
        edge: '#c9c4ff', sky: '#0c0a24', haze: '#2a2560', hills: '#221c4e', stars: true, glow: true,
        decorTint: '#8f86e8',
      },
      headlights: true,      // a dark track: cars switch their headlights on
      blobs: [
        { color: '#211a55', count: 10, min: 150, max: 320 },   // nebulas
        { color: '#2b1c4f', count: 6, min: 120, max: 260 },
      ],
      sprinkles: { colors: ['#c8c8e8', '#d8d0a0', '#a8c8e0'], count: 400, size: 2.5 },
      decor: ['moon-rocks', 'moon-spire', 'crystal-rocks', 'crystal-spire', 'crater', 'dish', 'dish-small', 'rocket-ship', 'space-shuttle', 'ufo-ship', 'robot', 'meteor', 'portal'],
      detail: ['crater', 'moon-rocks', 'crystal-rocks'],
      decorCount: 90,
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
