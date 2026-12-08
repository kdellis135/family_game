/*
 * ISLAND OF WONDERS v2 — THE ADVENTURE MAP
 * =========================================
 * The island is a graph of spaces ("nodes"). Coordinates are on a 1600 × 1000 canvas.
 *
 *   id: { x, y, type, area, next, name?, star?, warpTo? }
 *
 *   type    which kind of space it is. See SPACE_TYPES in content-data.js
 *           (coin, oops, event, shop, challenge, duel, lucky, whirl, item, warp, rocket, well, wonder, start)
 *   area    beach | jungle | volcano | sky | pirate | lagoon  (see `areas` below)
 *   next    where you can walk from here. A plain id ('b10'), or an object for a fork in the road:
 *             { to: 'r1', label: '🐒 Vine Swing', hint: 'Short but risky' }
 *           When a space has 2+ open exits, the player chooses.
 *           Add  when: 'lowtide'  to make a secret path that only opens during a round event
 *           whose mods include  open: ['lowtide']  (see events in content-data.js).
 *   star    true = the ⭐ Star can appear here
 *   warpTo  for type 'warp': the id of the space the tunnel leads to
 *
 * ✏️ To add a space: give it a new id, put it between two others by pointing the earlier space's
 *    `next` at it and its own `next` at the later space. Keep spaces at least ~80 apart.
 */
window.MAP_DATA = {
  width: 1600,
  height: 1000,
  start: 'h0',

  areas: {
    beach:   { name: 'Sunny Beach',   icon: '🏖️', color: '#ffd166' },
    jungle:  { name: 'Jungle',        icon: '🌴', color: '#52c46b' },
    volcano: { name: 'Volcano',       icon: '🌋', color: '#ff8a3d' },
    sky:     { name: 'Sky Castle',    icon: '🏰', color: '#9fd8ff' },
    pirate:  { name: 'Pirate Cove',   icon: '🏴‍☠️', color: '#3fa7ff' },
    lagoon:  { name: 'Mermaid Lagoon', icon: '🧜', color: '#5fe3d0' },
  },

  nodes: {
    // ---------------------------------------------------------------- Sunny Beach (south)
    h0:  { x: 800,  y: 905, type: 'start',  area: 'beach', name: 'Sunny Harbor', next: ['b10'] },
    b10: { x: 690,  y: 925, type: 'coin',   area: 'beach', next: ['b11'] },
    b11: { x: 580,  y: 905, type: 'event',  area: 'beach', next: [
            { to: 'b12', label: '🏖️ Beach Road', hint: 'The usual way' },
            { to: 't1',  label: '🌊 Secret Sandbar', hint: 'Only at Low Tide!', when: 'lowtide' } ] },
    b12: { x: 475,  y: 875, type: 'coin',   area: 'beach', star: true, next: ['b13'] },
    b13: { x: 375,  y: 825, type: 'shop',   area: 'beach', name: 'Beach Shack', next: [
            { to: 'j1', label: '🌴 Jungle Trail', hint: 'Long and safe' },
            { to: 'r1', label: '🐒 Vine Swing',   hint: 'Short but risky!' } ] },

    // ---------------------------------------------------------------- Jungle (west)
    j1:  { x: 295,  y: 760, type: 'coin',   area: 'jungle', next: ['j2'] },
    j2:  { x: 230,  y: 680, type: 'item',   area: 'jungle', next: ['j3'] },
    j3:  { x: 200,  y: 590, type: 'warp',   area: 'jungle', name: 'Mole Tunnel', warpTo: 'p1', next: ['j4'] },
    j4:  { x: 215,  y: 495, type: 'coin',   area: 'jungle', star: true, next: ['j5'] },
    j5:  { x: 265,  y: 410, type: 'challenge', area: 'jungle', next: ['v0'] },
    // the risky vine shortcut
    r1:  { x: 440,  y: 735, type: 'oops',   area: 'jungle', next: ['r2'] },
    r2:  { x: 470,  y: 635, type: 'lucky',  area: 'jungle', star: true, next: ['r3'] },
    r3:  { x: 440,  y: 530, type: 'whirl',  area: 'jungle', next: ['v0'] },

    // ---------------------------------------------------------------- Volcano (north-west)
    v0:  { x: 345,  y: 335, type: 'coin',   area: 'volcano', next: ['v1'] },
    v1:  { x: 425,  y: 260, type: 'rocket', area: 'volcano', name: 'Rocket Launch', next: ['v2'] },
    v2:  { x: 520,  y: 210, type: 'event',  area: 'volcano', star: true, next: ['v3'] },
    v3:  { x: 615,  y: 180, type: 'oops',   area: 'volcano', next: ['v4'] },
    v4:  { x: 710,  y: 170, type: 'duel',   area: 'volcano', next: [
            { to: 's1', label: '🌱 Beanstalk', hint: 'Climb to the Sky Castle' },
            { to: 'l1', label: '🌋 Lava Road',  hint: 'Hot and quick' } ] },

    // ---------------------------------------------------------------- Sky Castle (up in the clouds)
    s1:  { x: 790,  y: 85,  type: 'coin',   area: 'sky', next: ['s2'] },
    s2:  { x: 895,  y: 55,  type: 'lucky',  area: 'sky', next: ['s3'] },
    s3:  { x: 1005, y: 50,  type: 'shop',   area: 'sky', name: 'Cloud Market', next: ['s4'] },
    s4:  { x: 1115, y: 70,  type: 'item',   area: 'sky', star: true, next: ['s5'] },
    s5:  { x: 1215, y: 125, type: 'coin',   area: 'sky', next: ['p0'] },
    // the lava road
    l1:  { x: 800,  y: 240, type: 'coin',   area: 'volcano', next: ['l2'] },
    l2:  { x: 895,  y: 275, type: 'challenge', area: 'volcano', next: ['l3'] },
    l3:  { x: 995,  y: 290, type: 'whirl',  area: 'volcano', next: ['l4'] },
    l4:  { x: 1095, y: 285, type: 'coin',   area: 'volcano', star: true, next: ['p0'] },

    // ---------------------------------------------------------------- Pirate Cove (east)
    p0:  { x: 1215, y: 250, type: 'wonder', area: 'pirate', name: 'Wonder Workshop', next: ['p1'] },
    p1:  { x: 1305, y: 340, type: 'coin',   area: 'pirate', star: true, next: ['p2'] },
    p2:  { x: 1350, y: 440, type: 'event',  area: 'pirate', next: [
            { to: 'c1', label: '🏴‍☠️ Pirate Cove', hint: 'Shop and Wishing Well' },
            { to: 'p3', label: '⛰️ Cliff Path',   hint: 'Shortcut' } ] },
    c1:  { x: 1455, y: 500, type: 'shop',   area: 'pirate', name: 'Pirate Market', next: ['c2'] },
    c2:  { x: 1500, y: 605, type: 'well',   area: 'pirate', name: 'Wishing Well', next: ['c3'] },
    c3:  { x: 1440, y: 705, type: 'duel',   area: 'pirate', star: true, next: ['p4'] },
    p3:  { x: 1320, y: 560, type: 'oops',   area: 'pirate', next: ['p4'] },
    p4:  { x: 1300, y: 740, type: 'coin',   area: 'pirate', star: true, next: ['e1'] },

    // ---------------------------------------------------------------- back along the beach (south-east)
    e1:  { x: 1195, y: 810, type: 'challenge', area: 'beach', next: ['e2'] },
    e2:  { x: 1085, y: 860, type: 'coin',   area: 'beach', star: true, next: ['e3'] },
    e3:  { x: 965,  y: 890, type: 'lucky',  area: 'beach', next: ['h0'] },

    // ---------------------------------------------------------------- Mermaid Lagoon (secret: Low Tide only)
    t1:  { x: 640,  y: 790, type: 'coin',   area: 'lagoon', next: ['t2'] },
    t2:  { x: 770,  y: 705, type: 'item',   area: 'lagoon', next: ['t3'] },
    t3:  { x: 915,  y: 645, type: 'lucky',  area: 'lagoon', name: 'Mermaid Rock', next: ['t4'] },
    t4:  { x: 1065, y: 590, type: 'coin',   area: 'lagoon', next: ['t5'] },
    t5:  { x: 1210, y: 520, type: 'event',  area: 'lagoon', next: ['p2'] },
  },

  // The island's shape (the 3D board grows its beach, hills and sea from this): a closed loop of [x, y] points.
  coast: [[110, 600], [140, 420], [230, 290], [380, 190], [560, 130], [760, 150], [950, 215], [1120, 200], [1260, 180],
    [1390, 250], [1490, 370], [1565, 520], [1575, 670], [1510, 780], [1390, 830], [1250, 885], [1100, 935], [950, 960],
    [800, 980], [650, 980], [480, 950], [330, 905], [210, 835], [130, 720]],
  // Mermaid Lagoon: the shallow water inside the island where the secret sandbar path appears at Low Tide.
  lagoon: [[560, 790], [700, 660], [900, 590], [1120, 520], [1270, 470], [1290, 560], [1140, 650], [940, 720], [740, 800], [600, 850]],

  // Pictures sprinkled on the map (pure decoration). size is in map units.
  // In 3D: 🌋 is the volcano, 🏰 the sky castle, 🌴 🗿 ⛵ 🏴‍☠️ 💎 🍄 ☁️ 🌈 become models, animals become little animated pictures.
  decorations: [
    { icon: '🌋', x: 600, y: 360, size: 150 },
    { icon: '🔥', x: 590, y: 270, size: 40 },
    { icon: '🌴', x: 320, y: 600, size: 70 }, { icon: '🌴', x: 360, y: 470, size: 60 }, { icon: '🌴', x: 150, y: 720, size: 55 },
    { icon: '🌴', x: 560, y: 760, size: 55 }, { icon: '🦜', x: 330, y: 680, size: 42 }, { icon: '🐒', x: 560, y: 580, size: 46 },
    { icon: '🏰', x: 1000, y: 170, size: 95 }, { icon: '☁️', x: 1300, y: 50, size: 70 }, { icon: '🌈', x: 690, y: 75, size: 60 },
    { icon: '🏴‍☠️', x: 1530, y: 400, size: 46 }, { icon: '⛵', x: 1560, y: 820, size: 60 }, { icon: '💎', x: 1390, y: 640, size: 34 },
    { icon: '🧜‍♀️', x: 860, y: 560, size: 56 }, { icon: '🐠', x: 1000, y: 700, size: 36 }, { icon: '🐚', x: 700, y: 610, size: 32 },
    { icon: '🐬', x: 120, y: 940, size: 56 }, { icon: '🦀', x: 880, y: 960, size: 34 }, { icon: '⛱️', x: 1140, y: 925, size: 46 },
    { icon: '🐳', x: 1500, y: 950, size: 60 }, { icon: '🦕', x: 150, y: 330, size: 54 }, { icon: '🍄', x: 250, y: 560, size: 30 },
    { icon: '🗿', x: 1150, y: 400, size: 46 }, { icon: '🌺', x: 1040, y: 780, size: 32 }, { icon: '🐢', x: 420, y: 960, size: 36 },
  ],
};
