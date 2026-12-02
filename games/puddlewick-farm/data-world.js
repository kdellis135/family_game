/*
 * PUDDLEWICK FARM: the world. Maps, buildings, seasons, weather and the mine.
 *
 * ➕ HOW TO ADD OR CHANGE AN AREA
 *   1. Copy an area below and give it a new id (e.g. 'meadow').
 *   2. Draw the map with letters (every row the same length). Legend:
 *        .  grass             ,  grass with flowers     :  dirt path        =  stone road
 *        ~  water (fish!)     s  sand                   #  cliff / rock wall
 *        b  wooden bridge     f  wooden dock            %  broken bridge (fixed by the community bundles)
 *        T  tree (chop it)    p  pine tree (chop it)    P  palm tree (chop it)
 *        Y  big tree (decoration, can't chop)           t  bush            *  flower bed
 *        w  weeds             o  small stone            k  twig
 *        L  big log (copper axe or better)              B  boulder (copper pickaxe or better)
 *   3. Add `warps` (walk onto the rectangle to travel: to = area id, tx/ty = where you arrive,
 *      keepX / keepY = keep the same column / row, needs = unlock flag).
 *   4. Add buildings (types are listed in PF.BUILDING_TYPES).
 *   5. Connect it from another area with a warp. Saves update by themselves when you add areas.
 */
window.PF = window.PF || {};

PF.AREAS = {
  farm: {
    name: 'Your Farm', icon: '🏡', outdoor: true, tillable: true, placeable: true, fishing: 'pond',
    debris: { weeds: 6, stones: 3, twigs: 3, region: [12, 9, 40, 28] },   // a little new mess each morning
    map: [
      '####################::::####################',
      '#TT.TTTTTTTTTT.TT...T::.TTTT.T..TTTTT.TT.TT#',
      '#....................::..................T.#',
      '#T..............,....::...................T#',
      '#.T..................::..................T.#',
      '#TT..................::..................T.#',
      '#....................::...................T#',
      '#.......:............::...................T#',
      '#,......:......,.....::..................T.#',
      '#T..................k::..........w..w.T....#',
      '#................o...::..................T.#',
      '#T.............Lo.w.w::...k..k........T..TT#',
      '#T..............w..w.::..w...o.w..o...Lk.TT#',
      '#T............ww..w..::.w.w......o..oTw..TT#',
      '#T..............T.w.w::.....o...........::::',
      '#T......::::::::::::::::::::::::::::::::::::',
      '#.T......:.....wow..Tw.......k.........w::::',
      '#TT..,...:.......w.w.ww...........k..w....T#',
      '#TT......:....k..........wk.o......w.....T.#',
      '#........:..w..w............wkL...ww.....T.#',
      '#.T,.....:.....o....w.........k..k.....B...#',
      '#........:..ww...k...w..o...........wo...TT#',
      '#T.....,.:.......B.......w.....w~~~~~~.o.TT#',
      '#TT......:...........TT.......k~~~~~~~~.oTT#',
      '#TT......:...o..........w..o..~~~~~~~~~~.TT#',
      '#T.......:..........ww...Bw...~~~~~~~~~~.,T#',
      '#TT......:....ok........w.....o~~~~~~~~..TT#',
      '#........:...ow.....w...........~~~~~~w..TT#',
      '#TT.,....:.......w......................kTT#',
      '#.TT.TTT:::,.TTT.T.TT..,...TTTTTTT..T...TTT#',
      '#TT..,T,:::...TT.T..TT,.TTT..T...TTTT..T.T.#',
      '########:::#################################',
    ],
    buildings: [
      { type: 'farmhouse', x: 5, y: 3 },
      { type: 'bin', x: 11, y: 6 },
      { type: 'greenhouse', x: 2, y: 9 },
      { type: 'coop', x: 26, y: 3 },
      { type: 'barn', x: 33, y: 3 },
      { type: 'mailbox', x: 10, y: 7 },
    ],
    warps: [
      { x: 20, y: 0, w: 4, h: 1, to: 'forest', keepX: true, ty: 27.6 },
      { x: 43, y: 14, w: 1, h: 3, to: 'town', tx: 1.6, keepY: true },
      { x: 8, y: 31, w: 3, h: 1, to: 'beach', keepX: true, ty: 1.6 },
    ],
    wake: { x: 8.5, y: 7.6 },                 // where farmers wake up in the morning
    pasture: [23, 7, 41, 13],                 // where animals like to wander
  },

  town: {
    name: 'Puddlewick Town', icon: '🏘️', outdoor: true, fishing: 'river',
    map: [
      'YYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
      'YYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
      'Y...............................,.........YY',
      'YY....,..,...........,,...,................Y',
      'YY..................,........,.............Y',
      'Y......................,.,....,..,...,.....Y',
      'Y...,......................................Y',
      'YY....=,.,....=.................=......=...Y',
      'YY========================================.Y',
      'YY...................==.......,...........YY',
      'Y.........,..**....,.==......**............Y',
      'YY.t........,..==============,....,Y......YY',
      'YY..Y.,...Y..,.==============....,...~~~..YY',
      'Y........,.....==============....Y...~~~Y,YY',
      '=============================.......~~~~~.YY',
      '=============================.......~~~~~..Y',
      '=============================.......~~~~~.YY',
      'Y.....,....t,..==============..t....~~~~~.YY',
      'YY....Y........==============.......~~~~~..Y',
      'Y..............==============.......~~~~~.YY',
      'YY.......Y.....==============...,....~~~...Y',
      'Y............**......==......**......~~~..YY',
      'Y..........,.........==,..................YY',
      'Y..,.......,....t....==,...t...........,..YY',
      'YY...,,..........Y...==...Y.,..............Y',
      'Y..................,.==..........,.........Y',
      'Y....=......=........==.....,.....=.....=.YY',
      'Y.========================================.Y',
      'Y.,..,...............==............,.......Y',
      'YY...,.......,..,..,.==................,,.YY',
      'Y.YYY...Y.Y.Y.YY.YYY.==YY.YYY..YY,..Y.,.YYYY',
      'YYYYYYYYYYYYYYYYYYYYY==YYYYYYYYYYYYYYYYYYYYY',
    ],
    buildings: [
      { type: 'shop', x: 3,  y: 3, shop: 'seeds',     roof: '#5fbf6a', wall: '#fff3d6', sign: '🌱' },
      { type: 'shop', x: 11, y: 3, shop: 'forge',     roof: '#7b6f8f', wall: '#e8dcc8', sign: '⚒️' },
      { type: 'hall', x: 18, y: 2 },
      { type: 'shop', x: 29, y: 3, shop: 'carpenter', roof: '#c9773c', wall: '#f4e2c4', sign: '🔨' },
      { type: 'shop', x: 36, y: 3, shop: 'ranch',     roof: '#d84f4f', wall: '#fff1e0', sign: '🐮' },
      { type: 'cottage', x: 3,  y: 22, owner: 'hazel',   roof: '#ff8fab' },
      { type: 'cottage', x: 10, y: 22, owner: 'bram',    roof: '#6c8ebf' },
      { type: 'cottage', x: 32, y: 22, owner: 'wren',    roof: '#e6b33c' },
      { type: 'cottage', x: 38, y: 22, owner: 'juniper', roof: '#8bbf5f' },
      { type: 'fountain', x: 20, y: 14 },
      { type: 'board', x: 17, y: 11 },
      { type: 'lantern', x: 15, y: 11, n: 0 },
      { type: 'lantern', x: 28, y: 11, n: 1 },
      { type: 'lantern', x: 15, y: 20, n: 2 },
      { type: 'lantern', x: 28, y: 20, n: 3 },
      { type: 'lantern', x: 25, y: 11, n: 4 },
    ],
    warps: [
      { x: 0, y: 14, w: 1, h: 3, to: 'farm', tx: 42.4, keepY: true },
      { x: 21, y: 31, w: 2, h: 1, to: 'beach', tx: 29.5, ty: 1.6 },
    ],
  },

  forest: {
    name: 'Whisperwood Forest', icon: '🌲', outdoor: true, fishing: 'river',
    debris: { weeds: 4, twigs: 2, region: [1, 4, 38, 28] },
    regrowTrees: true,
    map: [
      'YYYYYYYYYYYYYYYYYYYYYYYY###########YYYYY',
      'Y..T....,....p...,.,..,.###########.T.TY',
      'YpT....p.......p.T.TTT..###########.p..Y',
      'YT..T..............T...T###########..p.Y',
      'YTT.T.....,T.....B..T........::.....Tp.Y',
      'Y.T,.T,,..,,.T.Tp.p....T.,...::......T.Y',
      'Y....T.,..,...TT......T..p...::..p..,T.Y',
      'Y.......,..........pT::::::::::.T..L...Y',
      'YTT..T.........T.T...::::::::::.T..T.p.Y',
      'Y,.pT,L....T..p.,....::.....T.T.T.TT.T.Y',
      'Y.T...,.,p......T....::~~~~~~~~~~~...,.Y',
      'Y..,p.............p.~bb~~~~~~~~~~~~~~,.Y',
      '~~.T.....T.....,..~~~bb~~~~~~~~~~~~~~~~~',
      '~~~~~.......p.~~~~~~~bb~.T.......~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~::...TT..,,...T.~~~',
      'Yp~~~~~~~~~~~~~~~~T..::.p.T.,..T...p..T~',
      'Y....~~~~~~~~~~.....T::,....TTp....p.T.Y',
      'Y...p..T..TTT....,...::.....T...T,T....Y',
      'Y....pT......,,......::.T.....,........Y',
      'Y....TT...T......,T..::.p............T.Y',
      'Y...........p.....T..::..pp..T.........Y',
      'Y,..,....,..T......,.::.T..p,.......,pTY',
      'Y.......,........,.T.::..T......~~~,..pY',
      'Y....,......p.T...,.,::,.p..T..~~~~~.p.Y',
      'Y..T.T......,........::.T...T...~~~.,,.Y',
      'Y,........T...LTT.T.p::..,.......,.....Y',
      'Y....B..Tp......T.T..::...........,..p.Y',
      'Y...pT..p.p.....T,T..::.......T...T....Y',
      'Y......,....p....p...::....p..........,Y',
      'YYYYYYYYYYYYYYYYYYYY::::YYYYYYYYYYYYYYYY',
    ],
    buildings: [
      { type: 'cave', x: 27, y: 1 },
    ],
    warps: [
      { x: 20, y: 29, w: 4, h: 1, to: 'farm', keepX: true, ty: 1.6 },
    ],
  },

  beach: {
    name: 'Seashell Beach', icon: '🏖️', outdoor: true, fishing: 'sea',
    map: [
      'YY.YY...:::.Y...YY.Y...Y....::::Y.YY~~~~',
      'Y.t....t:::.t.....t........t::::t..t~~~~',
      'Ysssssssssssssssssssssssssssssssssss~~~~',
      'YsPssssssssssssPssssssssssssssssssPs~~~~',
      'Ysssssssssssssssssssssssssssssssssss~~~~',
      'Yssssssssssssssssssssssssssssssossss~~~~',
      'YsssBsssssssssssssssssssssssssssssss~~~~',
      'Ysssssssssssssssssssssssssssssssssss~~~~',
      'Ysssssssssssssssssssssssssssssssssss~~~~',
      'Ysssssssssssosssssssssssssssssssssss%%%%',
      'Ysssssssssssssssssssssssssssssssssss%%%%',
      'YssssssssssssssssssssssssssssssssBss~~~~',
      'Ysssssosssssssssssffssssssssssssssss~~~~',
      'Ysssssssssssss~~~~ffssssssssssssssss~~~~',
      '~~~ssssss~~~~~~~~~ff~~~~~ssssss~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~ff~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~ff~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~ff~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~ff~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~ff~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    buildings: [
      { type: 'shack', x: 23, y: 3, shop: 'bait' },
      { type: 'brokenbridge', x: 36, y: 9 },
    ],
    warps: [
      { x: 8, y: 0, w: 3, h: 1, to: 'farm', keepX: true, ty: 30.4 },
      { x: 28, y: 0, w: 4, h: 1, to: 'town', tx: 21.5, ty: 30.0 },
      { x: 39, y: 9, w: 1, h: 2, to: 'island', tx: 1.6, ty: 9.0, needs: 'island' },
    ],
  },

  island: {
    name: 'Glimmer Island', icon: '🏝️', outdoor: true, fishing: 'island', needs: 'island',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~ssssssss~~~~~~~~',
      '~~~~~~~ssssssssssPsss~~~~~',
      '~~~~~~sssPs....,.sssss~~~~',
      '~~~~~ssss.,..,.....ssss~~~',
      '~~~~ssss.......P....ssss~~',
      'bbbbbss.,.......,..,.sss~~',
      'bbbbbss.......,,.,,..sss~~',
      '~~~~sss...,....,.....sss~~',
      '~~~~ssss......,....,Psss~~',
      '~~~~~ssPs.......,..ssss~~~',
      '~~~~~~sssss..P.,.sssss~~~~',
      '~~~~~~~ssssssssssssss~~~~~',
      '~~~~~~~~~~ssssssss~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    buildings: [
      { type: 'treasure', x: 12, y: 9 },
    ],
    warps: [
      { x: 0, y: 8, w: 1, h: 2, to: 'beach', tx: 37.6, ty: 9.9 },
    ],
  },
};

/*
 * Where forage can pop up each morning: [area, how many per day]
 */
PF.FORAGE_SPAWNS = { farm: 2, forest: 6, town: 2, beach: 5, island: 4 };

/*
 * BUILDING TYPES: size in tiles (w × h) and what happens when you face it and press talk.
 *   spot: 'house' sleep/cook · 'bin' shipping · 'shop' (needs `shop`) · 'board' quests · 'hall' bundles & mayor
 *         'animals' coop/barn · 'mine' cave · 'fountain' · 'home' a villager's house · 'treasure' · 'mail'
 */
PF.BUILDING_TYPES = {
  farmhouse:   { w: 6, h: 4, door: 3, spot: 'house' },
  bin:         { w: 2, h: 1, spot: 'bin' },
  mailbox:     { w: 1, h: 1, spot: 'mail' },
  greenhouse:  { w: 9, h: 6, door: 4, spot: 'greenhouse', build: 'greenhouse' },
  coop:        { w: 5, h: 4, door: 2, spot: 'animals', build: 'coop' },
  barn:        { w: 6, h: 4, door: 3, spot: 'animals', build: 'barn' },
  shop:        { w: 6, h: 4, door: 3, spot: 'shop' },
  hall:        { w: 8, h: 5, door: 4, spot: 'hall' },
  cottage:     { w: 5, h: 4, door: 2, spot: 'home' },
  fountain:    { w: 4, h: 3, spot: 'fountain' },
  board:       { w: 2, h: 1, spot: 'board' },
  lantern:     { w: 1, h: 1, spot: 'lantern' },
  cave:        { w: 4, h: 3, door: 2, spot: 'mine' },
  shack:       { w: 5, h: 4, door: 2, spot: 'shop' },
  brokenbridge:{ w: 4, h: 2, spot: 'bridge', walkWhen: 'island' },
  treasure:    { w: 1, h: 1, spot: 'treasure' },
};

/* SEASONS: names and colours. */
PF.SEASONS = [
  { id: 'spring', name: 'Spring', icon: '🌸', grass: '#8ad160', grass2: '#7cc455', dark: '#5fa845', leaf: '#5cbf4f', leaf2: '#86d86a', blossom: '#ffc1dc', sky: '#bfe8ff' },
  { id: 'summer', name: 'Summer', icon: '☀️', grass: '#6cc04a', grass2: '#5fb13f', dark: '#4a9a33', leaf: '#3d9e3a', leaf2: '#5cbf4f', blossom: null,      sky: '#9fdcff' },
  { id: 'fall',   name: 'Fall',   icon: '🍂', grass: '#b9b856', grass2: '#a9a64a', dark: '#8c8a39', leaf: '#e3843a', leaf2: '#f2b24a', blossom: '#d9534f', sky: '#ffe0b8' },
  { id: 'winter', name: 'Winter', icon: '❄️', grass: '#eef4fb', grass2: '#e0e9f4', dark: '#c9d6e6', leaf: '#7f9a8f', leaf2: '#a7bdb3', blossom: null,      sky: '#dfeaf5', snow: true },
];
PF.WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/* WEATHER chances per season: [sunny, cloudy, rain, snow]. Rain (and snow) waters the crops for you! */
PF.WEATHER = {
  types: {
    sun:   { name: 'Sunny',  icon: '☀️' },
    cloud: { name: 'Cloudy', icon: '⛅' },
    rain:  { name: 'Rainy',  icon: '🌧️', waters: true },
    snow:  { name: 'Snowy',  icon: '🌨️', waters: true },
  },
  chances: [
    { sun: 50, cloud: 25, rain: 25, snow: 0 },
    { sun: 65, cloud: 15, rain: 20, snow: 0 },
    { sun: 45, cloud: 30, rain: 25, snow: 0 },
    { sun: 40, cloud: 25, rain: 0, snow: 35 },
  ],
};

/*
 * THE MINE (Glitter Caves): floors are made fresh every day.
 * Every 5 floors you reach is remembered, so you can jump there from the entrance.
 * Slimes are friendly and bouncy: they push you back, and a boop with the wand turns them into jelly.
 */
PF.MINE = {
  floors: 30,
  w: 24, h: 18,
  themes: [ // used from floor `from` and deeper
    { from: 1,  name: 'Sandy Caves',   floor: '#c9a77c', floor2: '#bb976b', wall: '#7a5a3a', wall2: '#5e4329', slime: '#7ddc6f', light: 120 },
    { from: 10, name: 'Frosty Caves',  floor: '#a9c6d9', floor2: '#98b7cc', wall: '#4f6f8f', wall2: '#3b5672', slime: '#6fc8ff', light: 105 },
    { from: 20, name: 'Ember Caves',   floor: '#c7836a', floor2: '#b8735b', wall: '#6b3530', wall2: '#4f2422', slime: '#ff8a5c', light: 95 },
    { from: 30, name: 'Crystal Heart', floor: '#b6a3d9', floor2: '#a693cc', wall: '#4b3a73', wall2: '#352858', slime: '#e58bff', light: 110 },
  ],
  // what's inside rocks, by depth: [item, chance weight]
  rocks: [
    { from: 1,  table: [['stone', 70], ['copper_ore', 22], ['coal', 6], ['amethyst', 1], ['topaz', 1]] },
    { from: 10, table: [['stone', 58], ['copper_ore', 12], ['iron_ore', 20], ['coal', 6], ['amethyst', 2], ['topaz', 2]] },
    { from: 20, table: [['stone', 50], ['iron_ore', 20], ['gold_ore', 18], ['coal', 6], ['emerald', 2], ['ruby', 2], ['sapphire', 1], ['amethyst', 1]] },
    { from: 30, table: [['stone', 40], ['gold_ore', 25], ['iron_ore', 15], ['emerald', 5], ['ruby', 5], ['sapphire', 5], ['diamond', 2]] },
  ],
  slimesPerFloor: [1, 4],  // slimes on floor 1 … on the deepest floors
  waterChance: 0.35,       // chance a floor has a little pool to fish in
  treasure: {              // a one-time treasure chest on these floors
    10: [['hat_grad', 1], ['iron_ore', 10], ['sprinkler2', 2]],
    20: [['hat_crown', 1], ['gold_ore', 10], ['ruby', 2]],
    30: [['diamond', 3], ['sprinkler3', 2], ['statue', 1]],
  },
};
