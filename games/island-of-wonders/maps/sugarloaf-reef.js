/*
 * MAP 3 · SUGARLOAF REEF — a horseshoe-shaped candy island around Strawberry Bay (a strawberry-milk sea).
 * The path runs up the west arm through Lollipop Woods, past the frosted Cake Mountain, up into the Cotton Clouds
 * (or across Donut Dunes), down the east arm and home over the long Licorice Bridge across the mouth of the bay.
 * Set-pieces: the Soda Geyser (a rocket space that fizzes), the Chocolate Tunnel (a warp space) and the Sugar Rush
 * (the secret event: giant gumdrops pop up out of the bay and make a short cut straight across).
 * The format is explained at the top of maps/maps.js.
 */
IslandMaps.add({
  id: 'candy', order: 3,
  name: 'Sugarloaf Reef', icon: '🍭',
  blurb: 'Lollipop woods, a frosted cake mountain and a strawberry-milk sea.',
  tags: ['☁️ Cotton clouds', '🍬 Sugar Rush', '🥤 Soda geyser'],
  start: 's0',
  secret: { icon: '🍬', name: 'Sugar Rush', color: '#ff5fb0', text: 'Giant gumdrops popped up across Strawberry Bay. Hop over the secret path!' },
  spaceTypes: {
    rocket: { icon: '🥤', name: 'Soda Geyser', info: 'FIZZ! The geyser shoots you into the sky. Pick one of 3 places to land.' },
    warp:   { icon: '🍫', name: 'Chocolate Tunnel', info: 'Slurp through a chocolate tunnel to the other side of the island!' },
    start:  { name: 'Gumdrop Harbor', info: 'Home sweet harbor! Land here for +3 coins.' },
  },

  areas: {
    harbor:  { name: 'Gumdrop Harbor', icon: '🍬', color: '#ff7ad9', ground: '#ffd3e8', trail: '#fff4da', stone: '#fff0f7', pebble: '#ffe1f0',
               plants: [['lollipop', 2], ['candy-cane', 2], ['cupcake', 1], ['strawberry', 2], ['cherries', 1], ['cookie', 1], ['donut', 1]], density: .3 },
    lolli:   { name: 'Lollipop Woods', icon: '🍭', color: '#ff5a8a', ground: '#b9eed4', trail: '#fff1cf', stone: '#fff4fa', pebble: '#ffe6f2',
               plants: [['lollipop', 5], ['candy-cane', 2], ['candy-cane-green', 2], ['popsicle', 2], ['ice-cream', 1], ['strawberry', 1]], density: .5 },
    choco:   { name: 'Choco River', icon: '🍫', color: '#b0703f', ground: '#a06c48', trail: '#f4dbb6', stone: '#8a5536', pebble: '#f8d8a8',
               plants: [['donut-choc', 2], ['cookie', 2], ['rock-candy-small', 1], ['cherries', 1]], density: .25 },
    cake:    { name: 'Cake Mountain', icon: '🎂', color: '#ff9fc8', ground: '#fff0f6', trail: '#ffd3e6', stone: '#ffffff', pebble: '#ffd3e6',
               plants: [['cupcake', 2], ['cake', 1], ['sundae', 1], ['strawberry', 2]], density: .3 },
    clouds:  { name: 'Cotton Clouds', icon: '☁️', color: '#ffc6ec', float: true, stone: '#ffffff', pebble: '#ffd6f0' },
    donut:   { name: 'Donut Dunes', icon: '🍩', color: '#ffcc3d', ground: '#ffe2a2', trail: '#fff4d8', stone: '#fff3dc', pebble: '#ffeacc',
               plants: [['donut', 3], ['donut-choc', 2], ['cookie', 2], ['ice-cream', 1], ['sundae', 1]], density: .3 },
    sundae:  { name: 'Sundae Shore', icon: '🍨', color: '#8fe8ff', ground: '#e3d6ff', trail: '#fff4e0', stone: '#f3ecff', pebble: '#efe6ff',
               plants: [['ice-cream', 3], ['sundae', 2], ['popsicle', 2], ['cupcake', 1], ['candy-cane-green', 1], ['lollipop', 1]], density: .35 },
    bridge:  { name: 'Licorice Bridge', icon: '🌉', color: '#ff5a6e', stone: '#ffe0e6', pebble: '#ffd0d8' },
    bay:     { name: 'Gumdrop Hop', icon: '🍬', color: '#3ee08b', secret: true, stone: '#fff0f7', pebble: '#ffd6f0' },
  },

  nodes: {
    // ---------------------------------------------------------------- Gumdrop Harbor and the west arm
    s0: { x: 390,  y: 855, type: 'start',  area: 'harbor', name: 'Gumdrop Harbor', next: [
          { to: 'w1', label: '🍭 Candy Road', hint: 'Up the west side of the island' },
          { to: 'y1', label: '🍬 Gumdrop Hop', hint: 'Only in a Sugar Rush!', when: 'secret' } ] },
    w1: { x: 290,  y: 780, type: 'coin',   area: 'harbor', star: true, next: ['w2'] },
    w2: { x: 205,  y: 680, type: 'event',  area: 'harbor', next: ['w3'] },
    w3: { x: 180,  y: 565, type: 'shop',   area: 'lolli', name: 'Sweet Shop', next: ['w4'] },
    w4: { x: 215,  y: 455, type: 'coin',   area: 'lolli', star: true, next: [
          { to: 'l1', label: '🍭 Lollipop Lane', hint: 'Long and sweet' },
          { to: 'r1', label: '🍫 Choco River', hint: 'Short but sticky!' } ] },
    l1: { x: 275,  y: 355, type: 'item',   area: 'lolli', next: ['l2'] },
    l2: { x: 365,  y: 270, type: 'coin',   area: 'lolli', next: ['l3'] },
    l3: { x: 470,  y: 205, type: 'challenge', area: 'lolli', star: true, next: ['l4'] },
    l4: { x: 585,  y: 165, type: 'lucky',  area: 'lolli', next: ['n1'] },
    r1: { x: 335,  y: 470, type: 'oops',   area: 'choco', next: ['r2'] },
    r2: { x: 450,  y: 395, type: 'whirl',  area: 'choco', next: ['r3'] },
    r3: { x: 580,  y: 285, type: 'coin',   area: 'choco', star: true, next: ['n1'] },

    // ---------------------------------------------------------------- behind Cake Mountain (north)
    n1: { x: 690,  y: 170, type: 'coin',   area: 'cake', next: ['n2'] },
    n2: { x: 800,  y: 140, type: 'rocket', area: 'cake', name: 'Soda Geyser', next: ['n3'] },
    n3: { x: 915,  y: 155, type: 'warp',   area: 'cake', name: 'Chocolate Tunnel', warpTo: 'e5', next: ['n4'] },
    n4: { x: 1025, y: 190, type: 'duel',   area: 'cake', next: [
          { to: 'k1', label: '☁️ Cotton Clouds', hint: 'Climb the candy stalk' },
          { to: 'd1', label: '🍩 Donut Dunes', hint: 'Stay on the ground' } ] },
    k1: { x: 1095, y: 95,  type: 'coin',   area: 'clouds', next: ['k2'] },
    k2: { x: 1205, y: 85,  type: 'shop',   area: 'clouds', name: 'Cloud Bakery', next: ['k3'] },
    k3: { x: 1315, y: 135, type: 'item',   area: 'clouds', star: true, next: ['e2'] },
    d1: { x: 1130, y: 255, type: 'coin',   area: 'donut', star: true, next: ['d2'] },
    d2: { x: 1235, y: 315, type: 'challenge', area: 'donut', next: ['e2'] },

    // ---------------------------------------------------------------- down the east arm
    e2: { x: 1335, y: 395, type: 'wonder', area: 'sundae', name: 'Wonder Bakery', next: ['e3'] },
    e3: { x: 1400, y: 490, type: 'coin',   area: 'sundae', star: true, next: ['e4'] },
    e4: { x: 1415, y: 595, type: 'well',   area: 'sundae', name: 'Wishing Well', next: ['e5'] },
    e5: { x: 1370, y: 695, type: 'lucky',  area: 'sundae', next: ['e6'] },
    e6: { x: 1265, y: 775, type: 'event',  area: 'sundae', next: ['e7'] },
    e7: { x: 1195, y: 850, type: 'coin',   area: 'sundae', next: ['z1'] },

    // ---------------------------------------------------------------- the Licorice Bridge across the mouth of the bay
    z1: { x: 1075, y: 915, type: 'coin',   area: 'bridge', next: ['z2'] },
    z2: { x: 955,  y: 945, type: 'oops',   area: 'bridge', next: ['z3'] },
    z3: { x: 835,  y: 955, type: 'lucky',  area: 'bridge', star: true, next: ['z4'] },
    z4: { x: 715,  y: 945, type: 'coin',   area: 'bridge', next: ['z5'] },
    z5: { x: 595,  y: 915, type: 'duel',   area: 'bridge', next: ['z6'] },
    z6: { x: 480,  y: 885, type: 'coin',   area: 'bridge', next: ['s0'] },

    // ---------------------------------------------------------------- Gumdrop Hop across Strawberry Bay (Sugar Rush only)
    y1: { x: 530,  y: 790, type: 'coin',   area: 'bay', next: ['y2'] },
    y2: { x: 630,  y: 705, type: 'item',   area: 'bay', next: ['y3'] },
    y3: { x: 750,  y: 645, type: 'lucky',  area: 'bay', name: 'Jelly Rock', next: ['y4'] },
    y4: { x: 880,  y: 635, type: 'coin',   area: 'bay', next: ['y5'] },
    y5: { x: 1000, y: 680, type: 'event',  area: 'bay', next: ['y6'] },
    y6: { x: 1130, y: 740, type: 'coin',   area: 'bay', next: ['e6'] },
  },

  // a horseshoe: the west arm, the north and the east arm, with Strawberry Bay in the middle (open to the south)
  coast: [[170, 820], [120, 640], [150, 450], [240, 290], [390, 170], [580, 108], [800, 90], [1020, 105], [1210, 165], [1360, 285],
    [1450, 450], [1480, 640], [1430, 820], [1300, 900], [1170, 885], [1100, 775], [1060, 630], [960, 520], [800, 490], [640, 520],
    [545, 630], [505, 770], [440, 880], [300, 905]],

  decorations: [
    { icon: '🎂', x: 800, y: 330, size: 115, area: 'cake', height: 12 },
    { icon: '🍭', x: 300, y: 610, size: 60 }, { icon: '🍭', x: 1300, y: 545, size: 60 },
    { icon: '🧁', x: 640, y: 380, size: 46 }, { icon: '🧁', x: 960, y: 380, size: 46 },
    { icon: '🍰', x: 1150, y: 165, size: 50 }, { icon: '🍩', x: 1250, y: 640, size: 40 }, { icon: '🍦', x: 110, y: 700, size: 46 },
    { icon: '🍓', x: 255, y: 860, size: 36 }, { icon: '🍒', x: 520, y: 330, size: 36 },
    { icon: '💎', x: 1530, y: 300, size: 50 }, { icon: '💎', x: 80, y: 420, size: 50 },
    { icon: '🦄', x: 1460, y: 700, size: 50 }, { icon: '🦩', x: 600, y: 760, size: 44 }, { icon: '🦩', x: 1050, y: 820, size: 40 },
    { icon: '🐬', x: 800, y: 760, size: 50 }, { icon: '🐬', x: 1560, y: 880, size: 50 }, { icon: '🦋', x: 380, y: 420, size: 34 },
    { icon: '🐝', x: 1150, y: 560, size: 30 }, { icon: '☁️', x: 1380, y: 60, size: 70 }, { icon: '🌈', x: 1160, y: 40, size: 60 },
  ],

  theme: {
    // a pastel day: lilac-blue sky, pink haze, a strawberry-milk sea and sprinkles everywhere
    sky: { top: '#6f9cff', horizon: '#ffd3ee', sun: '#fff1e6', glow: 1.5 },
    fog: { color: '#ffd8ef', near: 175, far: 500 },
    light: { sun: '#fff1f4', sunI: 2.35, sky: '#ffe8f6', ground: '#ffcfa8', hemiI: 1.25 },
    sea: { deep: '#de6fae', shallow: '#ffbcdc', foam: '#ffffff', floor: '#f5c39e', wet: '#ffd9c4', glint: .5 },
    clouds: { color: '#fff0fa', opacity: .95, count: 16 },
    land: { base: '#c6f0da', shore: '#fff0d4', shoreEdge: '#ffd7a8', specks: ['#ff5a6e', '#ffcc3d', '#3fb6ff', '#3ee08b', '#ffffff', '#a66bff'], speckCount: 1800,
            vary: ['rgba(255,255,255,.12)', 'rgba(255,150,200,.10)', 'rgba(160,255,220,.12)', 'rgba(255,230,150,.08)'],
            basePlants: [['lollipop', 2], ['candy-cane', 1], ['strawberry', 2], ['cupcake', 1], ['cookie', 1]], baseDensity: .3 },
    coastPlants: [['candy-cane', 2], ['lollipop', 2], ['strawberry', 2], ['cookie', 1], ['rock-candy-small', 1]], coastDensity: .3,
    seaProps: [['donut', 1, 'float'], ['rock-candy', 1], ['donut-choc', 1, 'float']],
    secretStyle: 'rise', warpStyle: 'tunnel', rocketStyle: 'geyser',
    secretStone: { colors: ['#ff5a8a', '#ffcc3d', '#3ee08b', '#3fb6ff', '#a66bff'], scale: 2.6, height: 4.2 },
    bridge: { plank: '#e0304a', rope: '#3a1f2a', post: '#2b1a22' },
    float: { cloud: '#ffd9f2', glow: '#ffe9f7', climb: '#ff6f9f', climbLeaf: '#ffffff' },
    landmarks: {
      shop: [['cupcake', 0, 0, 0, 1.35], ['donut', 2.1, .8, 0, .7], ['cherries', -1.9, .7, 0]],
      wonder: [['birthday-cake', 0, 0, 0, .75], ['cake', 2.6, -.6, 0, .45]],
      start: [['gingerbread', 0, 0, 0, 1.1], ['lollipop', 1.7, .4, 0, .8]],
      item: 'chest',
    },
    look: { awning: '#ff70cf', wellRoof: '#ff5a8a', path: '#ff70cf', pathSecret: '#ffffff' },
    decoModels: { '🍭': 'lollipop', '🧁': 'cupcake', '🍩': 'donut', '🍦': 'ice-cream', '🍓': 'strawberry', '🍪': 'cookie', '🍰': 'birthday-cake', '🍒': 'cherries', '🍨': 'sundae', '💎': 'rock-candy' },
    models: ['candy.glb'],
  },
});
