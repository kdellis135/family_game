/*
 * MAP 4 · LANTERN COVE — five pirate islets around a sheltered cove, at sunset.
 * The path hops from islet to islet over rope bridges and plank piers: Lantern Harbor (south), Crab Beach and the
 * Cannon Fort (west), Skull Rock (north-west), the Lighthouse (north-east) and the Lantern Market (east).
 * Set-pieces: the Zip Line (a warp space: ride a rope across the cove), the Cannon Fort (a rocket space: BOOM!)
 * and the Whale Road (the secret event: friendly whales surface and make a short cut across the cove).
 * The format is explained at the top of maps/maps.js.
 */
IslandMaps.add({
  id: 'cove', order: 4,
  name: 'Lantern Cove', icon: '🏮',
  blurb: 'Pirate islets joined by rope bridges, glowing at sunset.',
  tags: ['🌉 Rope bridges', '🐳 Whale Road', '🚡 Zip line'],
  start: 'q0',
  secret: { icon: '🐳', name: 'Whale Road', color: '#3fb6ff', text: 'Friendly whales surfaced in the middle of the cove. Hop along their backs!' },
  spaceTypes: {
    rocket: { icon: '💣', name: 'Cannon Fort', info: 'BOOM! The cannon fires you across the sea. Pick one of 3 places to land.' },
    warp:   { icon: '🚡', name: 'Zip Line', info: 'Hold on tight and zip across the cove to the Lighthouse islet!' },
    start:  { name: 'Lantern Harbor', info: 'Home sweet harbor! Land here for +3 coins.' },
  },

  areas: {
    harbor: { name: 'Lantern Harbor', icon: '🏮', color: '#ff9a3c', ground: '#b9c27a', trail: '#d8b98a', stone: '#e6d3b0', pebble: '#ead9b8',
              plants: [['lantern-post', 2], ['palm', 3], ['palm-bend', 2], ['barrel', 1], ['crate', 1], ['wood-pile', 1], ['bush', 2]], density: .45 },
    fort:   { name: 'Cannon Fort', icon: '💣', color: '#c8564a', ground: '#a9b06c', trail: '#cdb48c', stone: '#c9bba4', pebble: '#d6c8b0',
              plants: [['rocks-sand', 2], ['barrel', 2], ['crate', 2], ['banner-red', 1], ['tree', 2], ['bush', 2]], density: .45 },
    crab:   { name: 'Crab Beach', icon: '🦀', color: '#ff6f61', ground: '#f3dfa8', trail: '#fff0cc', stone: '#fbe9c6', pebble: '#fff2d6',
              plants: [['palm', 3], ['palm-short', 3], ['rocks-sand', 2], ['pebble', 2], ['fish-big', 1]], density: .45 },
    skull:  { name: 'Skull Rock', icon: '💀', color: '#9a86c8', ground: '#8f9a6a', trail: '#c2ab8a', stone: '#b9aea0', pebble: '#c8bfb2',
              plants: [['palm-bend', 2], ['tree', 3], ['rocks-sand', 2], ['firepit', 1], ['bush', 3]], density: .6 },
    light:  { name: 'Lighthouse Point', icon: '🗼', color: '#ffd15a', ground: '#a6ba6e', trail: '#dcc396', stone: '#e8dcc2', pebble: '#efe3c8',
              plants: [['palm', 2], ['tree', 2], ['bush', 3], ['rocks-sand', 2], ['lantern-post', 1], ['grass', 3]], density: .5 },
    market: { name: 'Lantern Market', icon: '🛍️', color: '#4fc3a1', ground: '#b4c07a', trail: '#dcc196', stone: '#ead9b8', pebble: '#efe1c4',
              plants: [['stall-green', 1], ['cart', 1], ['lantern-post', 2], ['palm', 3], ['barrel', 1], ['palm-lush-short', 2]], density: .45 },
    whales: { name: 'Whale Road', icon: '🐳', color: '#3fb6ff', secret: true, stone: '#41608f', pebble: '#41608f' },
  },

  nodes: {
    // ---------------------------------------------------------------- Lantern Harbor (south islet)
    q0:  { x: 800,  y: 905, type: 'start',  area: 'harbor', name: 'Lantern Harbor', next: ['q1'] },
    q1:  { x: 700,  y: 890, type: 'coin',   area: 'harbor', next: ['q2'] },
    q2:  { x: 650,  y: 820, type: 'event',  area: 'harbor', next: [
           { to: 'qb', label: '🌉 Rope Bridge', hint: 'Over to the west islet' },
           { to: 'y1', label: '🐳 Whale Road', hint: 'Only when the whales come!', when: 'secret' } ] },
    qb:  { x: 525,  y: 780, type: 'coin',   area: 'harbor', next: ['q3'] },

    // ---------------------------------------------------------------- the west islet: Cannon Fort or Crab Beach
    q3:  { x: 395,  y: 715, type: 'shop',   area: 'fort', name: 'Pirate Market', next: ['q4'] },
    q4:  { x: 300,  y: 690, type: 'coin',   area: 'fort', star: true, next: ['q5'] },
    q5:  { x: 205,  y: 620, type: 'item',   area: 'fort', next: [
           { to: 'h1', label: '💣 Fort Hill', hint: 'Past the big cannon' },
           { to: 'k1', label: '🦀 Crab Beach', hint: 'Along the sand' } ] },
    h1:  { x: 315,  y: 590, type: 'rocket', area: 'fort', name: 'Cannon Fort', next: ['h2'] },
    h2:  { x: 350,  y: 500, type: 'oops',   area: 'fort', next: ['q6'] },
    k1:  { x: 145,  y: 540, type: 'coin',   area: 'crab', next: ['k2'] },
    k2:  { x: 190,  y: 455, type: 'lucky',  area: 'crab', star: true, next: ['q6'] },
    q6:  { x: 285,  y: 425, type: 'challenge', area: 'crab', next: ['q7'] },

    // ---------------------------------------------------------------- Skull Rock (north-west islet)
    q7:  { x: 370,  y: 300, type: 'coin',   area: 'skull', star: true, next: ['q8'] },
    q8:  { x: 445,  y: 215, type: 'warp',   area: 'skull', name: 'Zip Line', warpTo: 'q12', next: ['q9'] },
    q9:  { x: 545,  y: 175, type: 'coin',   area: 'skull', star: true, next: ['q10'] },
    q10: { x: 610,  y: 265, type: 'duel',   area: 'skull', next: ['qb2'] },
    // the long plank walk to the Lighthouse islet
    qb2: { x: 745,  y: 255, type: 'lucky',  area: 'skull', next: ['qb3'] },
    qb3: { x: 865,  y: 245, type: 'coin',   area: 'light', next: ['q11'] },

    // ---------------------------------------------------------------- Lighthouse Point (north-east islet)
    q11: { x: 990,  y: 235, type: 'coin',   area: 'light', next: ['q12'] },
    q12: { x: 1085, y: 165, type: 'wonder', area: 'light', name: 'Wonder Dock', next: ['q13'] },
    q13: { x: 1195, y: 130, type: 'coin',   area: 'light', star: true, next: [
           { to: 'n1', label: '🗼 Lighthouse', hint: 'Round the point' },
           { to: 'v1', label: '🕳️ Smugglers\' Cave', hint: 'Short and spooky!' } ] },
    n1:  { x: 1305, y: 165, type: 'lucky',  area: 'light', next: ['n2'] },
    n2:  { x: 1340, y: 260, type: 'item',   area: 'light', next: ['q14'] },
    v1:  { x: 1205, y: 250, type: 'whirl',  area: 'light', next: ['q14'] },
    q14: { x: 1260, y: 330, type: 'event',  area: 'light', next: ['q15'] },

    // ---------------------------------------------------------------- Lantern Market (east islet)
    q15: { x: 1310, y: 495, type: 'coin',   area: 'market', next: ['q16'] },
    q16: { x: 1425, y: 525, type: 'shop',   area: 'market', name: 'Lantern Market', next: ['q17'] },
    q17: { x: 1480, y: 635, type: 'well',   area: 'market', name: 'Wishing Well', next: ['q18'] },
    q18: { x: 1420, y: 740, type: 'coin',   area: 'market', star: true, next: ['q19'] },
    q19: { x: 1300, y: 755, type: 'challenge', area: 'market', next: ['q20'] },

    // ---------------------------------------------------------------- back over the pier to the harbor
    q20: { x: 1150, y: 830, type: 'coin',   area: 'harbor', star: true, next: ['q21'] },
    q21: { x: 1020, y: 880, type: 'lucky',  area: 'harbor', next: ['q22'] },
    q22: { x: 910,  y: 900, type: 'coin',   area: 'harbor', next: ['q0'] },

    // ---------------------------------------------------------------- the Whale Road across the cove (whales only)
    y1:  { x: 690,  y: 715, type: 'coin',   area: 'whales', next: ['y2'] },
    y2:  { x: 745,  y: 610, type: 'item',   area: 'whales', next: ['y3'] },
    y3:  { x: 810,  y: 505, type: 'lucky',  area: 'whales', name: 'Big Blue', next: ['y4'] },
    y4:  { x: 875,  y: 400, type: 'coin',   area: 'whales', next: ['y5'] },
    y5:  { x: 935,  y: 310, type: 'event',  area: 'whales', next: ['q11'] },
  },

  islands: [
    // Lantern Harbor (south)
    [[560, 845], [680, 775], [850, 760], [1010, 790], [1110, 800], [1200, 790], [1220, 860], [1080, 945], [900, 975], [720, 965], [600, 930]],
    // the west islet (Cannon Fort and Crab Beach)
    [[95, 600], [120, 455], [190, 395], [300, 380], [420, 450], [465, 600], [445, 735], [380, 785], [240, 770], [125, 700]],
    // Skull Rock (north-west)
    [[300, 245], [355, 130], [500, 95], [630, 140], [660, 265], [570, 335], [420, 350], [320, 315]],
    // Lighthouse Point (north-east)
    [[935, 215], [1030, 100], [1200, 70], [1345, 125], [1400, 245], [1320, 360], [1160, 380], [1000, 320]],
    // Lantern Market (east)
    [[1225, 590], [1270, 465], [1400, 440], [1525, 510], [1550, 665], [1475, 790], [1330, 810], [1240, 730]],
  ],

  decorations: [
    { icon: '⛰️', x: 470, y: 215, size: 70, area: 'skull', height: 5 },
    { icon: '🚢', x: 1010, y: 560, size: 70 },
    { icon: '🗼', x: 1360, y: 105, size: 50 },
    { icon: '🏮', x: 760, y: 860, size: 34 }, { icon: '🏮', x: 860, y: 860, size: 34 }, { icon: '🏮', x: 1360, y: 560, size: 34 },
    { icon: '🏮', x: 1130, y: 200, size: 34 }, { icon: '🏮', x: 250, y: 650, size: 34 },
    { icon: '⛵', x: 1580, y: 330, size: 60 }, { icon: '⛵', x: 80, y: 260, size: 60 }, { icon: '🛶', x: 620, y: 640, size: 40 },
    { icon: '🛟', x: 980, y: 700, size: 30 }, { icon: '🛟', x: 560, y: 470, size: 30 },
    { icon: '🦀', x: 120, y: 500, size: 30 }, { icon: '🦀', x: 230, y: 420, size: 26 }, { icon: '🦜', x: 540, y: 250, size: 34 },
    { icon: '🐙', x: 720, y: 420, size: 50 }, { icon: '🐬', x: 1150, y: 470, size: 46 }, { icon: '🐋', x: 1580, y: 900, size: 60 },
    { icon: '🦈', x: 140, y: 900, size: 46 }, { icon: '🐢', x: 1100, y: 660, size: 36 },
  ],

  theme: {
    // golden hour: a warm orange sky with a low sun over the sea, long shadows, lanterns everywhere
    sky: { top: '#2b4596', horizon: '#ffb070', sun: '#ffd08a', sunDir: [-.25, .14, -.96], glow: 2.2, stars: .15 },
    fog: { color: '#f2a983', near: 180, far: 520 },
    light: { sun: '#ffb36b', sunI: 2.6, sky: '#ffcfa6', ground: '#6a4a6a', hemiI: 1.1, sunPos: [-85, 52, 10] },
    sea: { deep: '#1d3f7a', shallow: '#3fb8c8', foam: '#fff2e0', floor: '#c9a477', wet: '#d7b78c', glint: .12 },
    clouds: { color: '#ffc7a6', opacity: .85, count: 14 },
    land: { base: '#a9b86c', shore: '#f1d7a4', shoreEdge: '#e5c58f', specks: ['#ffffff', '#ffcf5a', '#ff8a5a', '#d9a6ff'], speckCount: 1000,
            vary: ['rgba(255,220,150,.10)', 'rgba(120,90,40,.08)', 'rgba(255,190,120,.10)', 'rgba(90,120,60,.08)'],
            basePlants: [['tree', 3], ['bush', 3], ['grass', 3], ['palm', 1]], baseDensity: .5 },
    coastPlants: [['palm', 4], ['palm-bend', 4], ['palm-short', 2], ['rocks-sand', 2], ['pebble', 2]], coastDensity: .5,
    seaProps: [['rock-tall', 2], ['rock-tall-b', 1], ['buoy', 1]],
    wreck: true,
    secretStyle: 'rise', warpStyle: 'zipline', rocketStyle: 'cannon',
    secretStone: { color: '#6f8fbf', scale: 3.4, height: 2.4 },
    bridge: { plank: '#9a6a42', rope: '#e8d2a0', post: '#5e3e24' },
    landmarks: {
      shop: [['stall-red', 0, 0, 0], ['barrel', 1.9, .7, 1], ['lantern-post', -1.8, .4, 0]],
      wonder: [['tent', 0, 0, 0], ['flag-pirate', 2.1, -.4, 0], ['lantern-post', -2, 0, 0]],
      start: [['tower-pirate', 0, 0, 0, .95], ['lantern-post', 1.8, .6, 0]],
      item: 'chest',
    },
    look: { awning: null, wellRoof: '#c8564a', path: '#ffcf5a', pathSecret: '#7fd8ff' },
    decoModels: { '🏮': 'lantern-post', '⛵': 'boat-sail', '🛶': 'boat-fish', '🛟': 'buoy', '🗼': 'tower-watch' },
    models: ['cove.glb'],
  },
});
