/*
 * MAP 2 · FROSTFALL ISLES — a snowy archipelago at blue hour, with the northern lights overhead.
 * Four islands joined by wooden bridges: Snowberry Village (south, start), Pine Woods (west), Seal Rock (a tiny
 * islet in the north) and Aurora Point with Frosty Peak (east). Set-pieces: the Ice Slide (a warp space: a long
 * ice chute from the peak down to the village), the Reindeer Sleigh (a rocket space) and the Big Freeze
 * (the secret event: the fjord in the middle freezes and an ice path opens straight to Aurora Point).
 * The format is explained at the top of maps/maps.js.
 */
IslandMaps.add({
  id: 'frost', order: 2,
  name: 'Frostfall Isles', icon: '❄️',
  blurb: 'Snowy islands under the northern lights, joined by wooden bridges.',
  tags: ['🌉 Bridges', '🧊 Big Freeze', '🛷 Ice Slide'],
  start: 'f0',
  secret: { icon: '🧊', name: 'Big Freeze', color: '#5cc8ff', text: 'Brrr! The fjord froze solid. The secret ice path to Aurora Point is open!' },
  spaceTypes: {
    rocket: { icon: '🦌', name: 'Reindeer Sleigh', info: 'Hop in the sleigh! Pick one of 3 places to fly to.' },
    warp:   { icon: '🛷', name: 'Ice Slide', info: 'Wheee! Slide all the way down the ice chute to the village!' },
    start:  { name: 'Snowberry Harbor', info: 'Home sweet harbor! Land here for +3 coins.' },
  },

  areas: {
    village: { name: 'Snowberry Village', icon: '🏘️', color: '#ff8fa3', ground: '#eef3fa', trail: '#c8b6a2', stone: '#f6f0e8', pebble: '#e9eef6',
               plants: [['snow-pine', 3], ['snow-pine3', 2], ['pine-small', 2], ['snowman', 1], ['present', 1], ['present-round', 1], ['lantern', 1], ['log-stack', 1], ['snow-pile', 2], ['snow-rocks', 1]], density: .4 },
    pines:   { name: 'Pine Woods', icon: '🌲', color: '#52c46b', ground: '#e4edf6', trail: '#bba893', stone: '#dfe6ee', pebble: '#e6edf5',
               plants: [['snow-pine', 4], ['snow-pine2', 3], ['pine', 3], ['pine-thin', 2], ['pine-small', 3], ['snow-rocks', 1], ['log-stack', 1]], density: .85 },
    pond:    { name: 'Skating Pond', icon: '⛸️', color: '#7fd6ff', ground: '#dcebf8', trail: '#cfe6f7', stone: '#e8f4ff', pebble: '#dff0ff',
               plants: [['pine-small', 3], ['snow-pile', 3], ['snowman', 1], ['snow-pine3', 1]], density: .3 },
    seal:    { name: 'Seal Rock', icon: '🦭', color: '#9fb8d8', ground: '#dbe4ef', trail: '#c3cfdd', stone: '#cfd9e6', pebble: '#e4ebf3',
               plants: [['snow-rocks', 3], ['ice-rocks', 1], ['snow-pile', 2]], density: .35 },
    aurora:  { name: 'Aurora Point', icon: '🌌', color: '#9a6bff', ground: '#e8ecfa', trail: '#c2b8d8', stone: '#ece8fb', pebble: '#e6e2fb',
               plants: [['snow-pine2', 2], ['pine-thin', 2], ['ice-rocks', 2], ['snow-rocks', 2], ['snow-pine', 2], ['lantern', 1]], density: .5 },
    fjord:   { name: 'Frozen Fjord', icon: '🧊', color: '#bfe9ff', secret: true, stone: '#eaf7ff', pebble: '#e2f4ff' },
  },

  nodes: {
    // ---------------------------------------------------------------- Snowberry Village (south)
    f0: { x: 800,  y: 905, type: 'start',  area: 'village', name: 'Snowberry Harbor', next: ['a1'] },
    a1: { x: 695,  y: 915, type: 'coin',   area: 'village', next: ['a2'] },
    a2: { x: 590,  y: 880, type: 'event',  area: 'village', next: [
          { to: 'a3', label: '🏘️ Village Road', hint: 'Over the bridge to the woods' },
          { to: 'x1', label: '🧊 Ice Path', hint: 'Only in the Big Freeze!', when: 'secret' } ] },
    a3: { x: 490,  y: 840, type: 'coin',   area: 'village', star: true, next: ['a4'] },
    a4: { x: 400,  y: 780, type: 'shop',   area: 'village', name: 'Cocoa Cabin', next: ['b1'] },

    // ---------------------------------------------------------------- Pine Woods (west island)
    b1: { x: 330,  y: 615, type: 'coin',   area: 'pines', next: [
          { to: 'b2', label: '🌲 Pine Woods', hint: 'Long and cosy' },
          { to: 'k1', label: '⛸️ Skating Pond', hint: 'Short and slippery!' } ] },
    b2: { x: 225,  y: 580, type: 'item',   area: 'pines', next: ['b3'] },
    b3: { x: 165,  y: 485, type: 'coin',   area: 'pines', star: true, next: ['b4'] },
    b4: { x: 175,  y: 385, type: 'rocket', area: 'pines', name: 'Reindeer Sleigh', next: ['b5'] },
    b5: { x: 235,  y: 290, type: 'challenge', area: 'pines', next: ['b7'] },
    // the slippery shortcut across the pond
    k1: { x: 410,  y: 530, type: 'oops',   area: 'pond', next: ['k2'] },
    k2: { x: 420,  y: 425, type: 'whirl',  area: 'pond', next: ['k3'] },
    k3: { x: 390,  y: 325, type: 'lucky',  area: 'pond', star: true, next: ['b7'] },
    b7: { x: 335,  y: 225, type: 'duel',   area: 'pines', next: ['b8'] },
    b8: { x: 450,  y: 205, type: 'coin',   area: 'pines', next: ['d1'] },

    // ---------------------------------------------------------------- Seal Rock (little islet, north)
    d1: { x: 650,  y: 220, type: 'event',  area: 'seal', next: ['d2'] },
    d2: { x: 755,  y: 200, type: 'wonder', area: 'seal', name: 'Snow Workshop', next: ['c1'] },

    // ---------------------------------------------------------------- Aurora Point (east island, with Frosty Peak)
    c1: { x: 935,  y: 255, type: 'coin',   area: 'aurora', star: true, next: ['c2'] },
    c2: { x: 1035, y: 200, type: 'challenge', area: 'aurora', next: ['c3'] },
    c3: { x: 1140, y: 170, type: 'coin',   area: 'aurora', next: [
          { to: 'c4', label: '🏮 Lantern Walk', hint: 'Market and Wishing Well' },
          { to: 'g1', label: '💎 Crystal Cave', hint: 'Shortcut past the Ice Slide' } ] },
    c4: { x: 1265, y: 170, type: 'shop',   area: 'aurora', name: 'Lantern Market', next: ['c5'] },
    c5: { x: 1385, y: 230, type: 'well',   area: 'aurora', name: 'Wishing Well', next: ['c6'] },
    c6: { x: 1450, y: 340, type: 'duel',   area: 'aurora', star: true, next: ['c7'] },
    c7: { x: 1440, y: 450, type: 'coin',   area: 'aurora', next: ['c8'] },
    g1: { x: 1170, y: 270, type: 'warp',   area: 'aurora', name: 'Ice Slide', warpTo: 'e2', next: ['g2'] },
    g2: { x: 1150, y: 375, type: 'item',   area: 'aurora', next: ['g3'] },
    g3: { x: 1235, y: 465, type: 'lucky',  area: 'aurora', star: true, next: ['c8'] },
    c8: { x: 1340, y: 520, type: 'event',  area: 'aurora', next: ['e1'] },

    // ---------------------------------------------------------------- back over the east bridge to the village
    e1: { x: 1300, y: 800, type: 'challenge', area: 'village', next: ['e2'] },
    e2: { x: 1190, y: 860, type: 'coin',   area: 'village', star: true, next: ['e3'] },
    e3: { x: 1075, y: 895, type: 'lucky',  area: 'village', next: ['e4'] },
    e4: { x: 955,  y: 905, type: 'coin',   area: 'village', next: ['f0'] },

    // ---------------------------------------------------------------- the Ice Path across the frozen fjord (Big Freeze only)
    x1: { x: 640,  y: 765, type: 'coin',   area: 'fjord', next: ['x2'] },
    x2: { x: 745,  y: 665, type: 'item',   area: 'fjord', next: ['x3'] },
    x3: { x: 860,  y: 590, type: 'lucky',  area: 'fjord', name: 'Seal Hole', next: ['x4'] },
    x4: { x: 975,  y: 525, type: 'coin',   area: 'fjord', next: ['x5'] },
    x5: { x: 1075, y: 465, type: 'event',  area: 'fjord', next: ['g2'] },
  },

  islands: [
    // Snowberry Village
    [[350, 760], [480, 735], [640, 752], [800, 772], [960, 752], [1100, 722], [1250, 732], [1370, 782], [1425, 870], [1350, 945],
     [1180, 978], [1000, 988], [800, 993], [600, 983], [440, 955], [345, 895], [312, 820]],
    // Pine Woods
    [[90, 560], [105, 400], [165, 270], [275, 185], [420, 165], [525, 230], [565, 350], [545, 470], [480, 575], [380, 645], [250, 660], [140, 630]],
    // Seal Rock
    [[600, 175], [690, 128], [800, 150], [820, 240], [730, 292], [625, 270]],
    // Aurora Point
    [[880, 205], [960, 120], [1100, 95], [1260, 118], [1400, 190], [1505, 310], [1525, 450], [1455, 548], [1320, 592], [1180, 568],
     [1050, 520], [940, 450], [880, 330]],
  ],

  decorations: [
    { icon: '🏔️', x: 1290, y: 335, size: 120, area: 'aurora' },
    { icon: '🎄', x: 885, y: 830, size: 60 },
    { icon: '⛄', x: 690, y: 830, size: 40 }, { icon: '⛄', x: 1140, y: 790, size: 40 }, { icon: '⛄', x: 300, y: 520, size: 36 },
    { icon: '🏮', x: 760, y: 845, size: 34 }, { icon: '🏮', x: 1020, y: 845, size: 34 }, { icon: '🏮', x: 1215, y: 210, size: 34 },
    { icon: '🎁', x: 935, y: 860, size: 30 }, { icon: '🎁', x: 960, y: 820, size: 30 }, { icon: '🛷', x: 560, y: 940, size: 34 },
    { icon: '💎', x: 1475, y: 420, size: 50 }, { icon: '💎', x: 1010, y: 140, size: 44 },
    { icon: '🐧', x: 715, y: 255, size: 40 }, { icon: '🐧', x: 785, y: 225, size: 34 }, { icon: '🦭', x: 560, y: 120, size: 50 },
    { icon: '🦭', x: 880, y: 690, size: 44 }, { icon: '🐻‍❄️', x: 1410, y: 520, size: 46 }, { icon: '🦊', x: 130, y: 540, size: 40 },
    { icon: '🐋', x: 1540, y: 900, size: 64 }, { icon: '🐳', x: 110, y: 900, size: 56 }, { icon: '🦌', x: 120, y: 330, size: 44 },
    { icon: '⛵', x: 1560, y: 700, size: 60 },
  ],

  theme: {
    // blue hour: deep blue sky with stars and the northern lights, a cool moon, snow everywhere
    sky: { top: '#0e1a4a', horizon: '#4f6fb3', sun: '#cfe0ff', sunDir: [-.35, .3, -.88], glow: .6, stars: 1, aurora: 1, auroraA: '#3dffb0', auroraB: '#a46bff' },
    fog: { color: '#2b4180', near: 180, far: 560 },
    light: { sun: '#d6e2ff', sunI: 2.0, sky: '#a9bfff', ground: '#3c4c7e', hemiI: 1.45, sunPos: [-40, 85, 45] },
    sea: { deep: '#0b2a5c', shallow: '#3c85c2', foam: '#eaf4ff', floor: '#3b557c', wet: '#90a8c6', glint: 0 },
    clouds: { color: '#8ea3d6', opacity: .55, count: 10 },
    land: { base: '#e9f0f8', shore: '#dde7f2', shoreEdge: '#b4c5da', specks: ['#ffffff', '#d4e8ff', '#ffffff', '#b2ccff'], speckCount: 1200,
            vary: ['rgba(255,255,255,.12)', 'rgba(120,150,200,.10)', 'rgba(200,220,255,.12)', 'rgba(255,255,255,.06)'],
            basePlants: [['snow-pine', 3], ['snow-pine3', 2], ['pine-small', 2], ['snow-rocks', 1], ['snow-pile', 2]], baseDensity: .5 },
    coastPlants: [['snow-rocks', 3], ['snow-pile', 3], ['pine-small', 2], ['ice-rocks', 1]], coastDensity: .35,
    seaProps: [['iceberg', 3], ['ice-rocks', 1]],
    snow: .85, night: true,
    secretStyle: 'ice', warpStyle: 'slide', rocketStyle: 'sleigh',
    secretStone: { color: '#eaf6ff', scale: 1.6 },
    bridge: { plank: '#8a5a3a', rope: '#f0e6d2', post: '#5a3a24' },
    landmarks: {
      shop: [['hut', 0, 0, 0], ['present', 1.9, .9, .3], ['lantern', -2, .6, 0]],
      wonder: [['tent', 0, 0, 0], ['log-stack', 2.3, -.5, .4], ['lantern', -2.1, 0, 0]],
      start: [['lantern', 1.6, 0, 0], ['snowman', -1.4, .3, 0, .8]],
      item: 'present',
    },
    look: { awning: '#e0405a', wellRoof: '#4a6bd8', path: '#ffd27a', pathSecret: '#c9f2ff' },
    decoModels: { '🎄': 'xmas-tree', '⛄': 'snowman', '🎁': 'present', '🏮': 'lantern', '💎': 'ice-spire', '🛷': 'sled' },
    models: ['frost.glb'],
  },
});
