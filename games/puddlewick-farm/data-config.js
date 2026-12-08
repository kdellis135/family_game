/*
 * PUDDLEWICK FARM: rules, numbers and keys.
 * ✏️ Safe to tweak. Numbers here change how the game feels; no code knowledge needed.
 */
window.PF = window.PF || {};

PF.CONFIG = {
  startMoney: 500,          // family wallet on a new farm
  daysPerSeason: 14,        // days in each season (spring, summer, fall, winter)
  dayStartHour: 6,          // everybody wakes up at 6:00
  dayEndHour: 26,           // 26 = 2:00 at night: everyone gently falls asleep and wakes up at home
  // How many real seconds one in-game hour takes. Picked on the farm setup screen.
  dayLengths: {
    relaxed: { label: '🐢 Relaxed (about 20 min)', secPerHour: 60 },
    normal:  { label: '🐇 Normal (about 13 min)', secPerHour: 40 },
    quick:   { label: '🐆 Quick (about 8 min)',  secPerHour: 24 },
  },
  maxEnergy: 100,           // energy is gentle: at 0 you just walk a bit slower ("sleepy")
  toolEnergy: 1.5,          // energy per tool swing
  walkSpeed: 4.4,           // tiles per second
  sleepySpeed: 3.2,
  reach: 1.6,               // how far (in tiles) you can use tools and talk
  invSize: 24,              // backpack slots (upgradable to bigLimit at the seed shop)
  bigInvSize: 36,
  hotbar: 10,               // first N backpack slots show in the hotbar
  saveSlots: 3,
  friendshipPerHeart: 100,
  maxHearts: 8,
  teamHarvestRange: 4,      // tiles: harvesting near another farmer can give a bonus crop
  teamHarvestChance: 0.35,
  familyShipBonus: 0.05,    // +5% shipping money for each extra farmer who shipped something today
  maxActiveRequests: 3,     // quest board requests you can work on at once
};

/*
 * KEYS for each player sitting at the same keyboard.
 * Codes are KeyboardEvent.code names (https://developer.mozilla.org/docs/Web/API/UI_Events/Keyboard_event_code_values).
 *   use   = use tool / plant / harvest      talk = talk, open, pick up, backpack     cycle = next hotbar item
 *   map   = open / close the big map (alone at a computer, M works too)
 * With only one player at a computer, layouts 0 and 1 both work and the mouse works too.
 */
PF.CONTROLS = [
  { name: 'WASD',   up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], use: ['KeyE', 'Space'], talk: ['KeyQ'], cycle: ['KeyR'], map: ['KeyF'],
    show: { move: 'W A S D', use: 'E', talk: 'Q', cycle: 'R', map: 'F' } },
  { name: 'Arrows', up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], use: ['Slash', 'Enter'], talk: ['Period'], cycle: ['Comma'], map: ['Quote', 'ShiftRight'],
    show: { move: '← ↑ → ↓', use: '/', talk: '.', cycle: ',', map: "'" } },
  { name: 'IJKL',   up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], use: ['KeyU'], talk: ['KeyO'], cycle: ['KeyP'], map: ['KeyH'],
    show: { move: 'I J K L', use: 'U', talk: 'O', cycle: 'P', map: 'H' } },
  { name: 'Numpad', up: ['Numpad8'], down: ['Numpad5', 'Numpad2'], left: ['Numpad4'], right: ['Numpad6'], use: ['Numpad0'], talk: ['Numpad7'], cycle: ['Numpad9'], map: ['NumpadAdd', 'Numpad1'],
    show: { move: 'Num 8 4 5 6', use: 'Num 0', talk: 'Num 7', cycle: 'Num 9', map: 'Num +' } },
];

/*
 * 3D MODELS (the 3D world in world3d.js). Model names come from assets/models/*.glb (Kenney kits, see assets/CREDITS.txt).
 * ✏️ Safe to tweak. Anything without a model here is shown with its usual picture instead.
 *   crops:  crop id -> { ripe: model shown on a ripe crop, size: how big (tiles), tint: '#colour' (optional),
 *                        whole: 1 = the model IS the plant (flowers, carrots), plant: 'corn' | 'wheat' | 'leafs' (the leaves
 *                        while it grows; tall crops use 'corn'), glow: '#colour' (glows at night) }
 *   placed: item id -> [model, height in tiles, tint (optional), turn in radians (optional)]   things you put on the ground
 *   forage: item id -> [model, size, tint (optional)]                                         things found on the ground
 *   icons:  item id -> [model, tint (optional)]   menu / hotbar pictures made from the 3D models (crops use their 'ripe' model)
 * Model names you can use: carrot cabbage tomato corn watermelon grapes paprika pepper pumpkin eggplant beet broccoli onion
 *   leek radish strawberry egg cheese honey loaf cookie pie salad bowl-soup pancakes fish coconut mushroom carton apple pear
 *   pineapple cauliflower egg-cooked mug pot-stew bowl lemon banana cherries croissant cupcake (food) · crop-carrot crop-turnip
 *   crop-melon crop-pumpkin flower-red flower-yellow flower-yellow2 flower-purple mushrooms mushrooms2 bush pot pot-large statue log stump
 *   rock-small (nature) · chest barrel crate crate-open bucket workbench anvil grinder lantern bench snowman present wood-pile
 *   stone-pile fish-big axe hoe pick shovel (props)
 */
PF.MODELS = {
  crops: {
    carrot:     { ripe: 'crop-carrot', whole: 1, size: .66 },
    lettuce:    { ripe: 'cabbage', size: .62 },
    potato:     { ripe: 'coconut', size: .45, tint: '#d9b07a' },
    strawberry: { ripe: 'strawberry', size: .43 },
    tulip:      { ripe: 'flower-red', whole: 1, size: .7 },
    peas:       { ripe: 'pepper', size: .43, tint: '#a6e07a', plant: 'corn' },
    tomato:     { ripe: 'tomato', size: .47 },
    corn:       { ripe: 'corn', size: .53 },
    watermelon: { ripe: 'watermelon', size: .78, plant: 'leafs' },
    blueberry:  { ripe: 'grapes', size: .45, tint: '#8aa2ff' },
    sunflower:  { ripe: 'flower-yellow2', whole: 1, size: 1.15 },
    pepper:     { ripe: 'pepper', size: .4 },
    wheat:      { plant: 'wheat' },
    pumpkin:    { ripe: 'pumpkin', size: .8 },
    eggplant:   { ripe: 'eggplant', size: .45 },
    grapes:     { ripe: 'grapes', size: .47 },
    sweetpotato:{ ripe: 'beet', size: .45 },
    broccoli:   { ripe: 'broccoli', size: .53 },
    garlic:     { ripe: 'onion', size: .43, tint: '#fff6ea' },
    onion:      { ripe: 'onion', size: .45 },
    snowdrop:   { ripe: 'flower-purple', whole: 1, size: .58, tint: '#f6f3ff' },
    glowmelon:  { ripe: 'watermelon', size: .78, tint: '#c9ffb8', glow: '#b8ffb0' },
  },
  placed: {
    chest: ['chest', .72], lamp: ['lantern', 1.75], jackolantern: ['pumpkin', .5, '#ffb066'], jar: ['barrel', .62, '#f0c88a'],
    press: ['workbench', .75], loom: ['grinder', .82], bench: ['bench', .62], snowman: ['snowman', .95], flowerpot: ['pot-large', .5],
    statue: ['statue', 1.05],
  },
  forage: {
    morel: ['mushrooms2', .5], coconut: ['coconut', .38], snowyam: ['beet', .36, '#d98a6a'],
  },
  icons: {
    wood: ['wood-pile'], stone: ['stone-pile'], hardwood: ['log'], coconut: ['coconut'], morel: ['mushrooms2'],
    egg: ['egg'], milk: ['carton'], honey: ['honey'], cheese: ['cheese'],
    bread: ['loaf'], cookie: ['cookie'], salad: ['salad'], soup: ['bowl-soup'], pancakes: ['pancakes'], fishstew: ['pot-stew'],
    pie: ['pie'], friedegg: ['egg-cooked'], cocoa: ['mug'],
    chest: ['chest'], lamp: ['lantern'], bench: ['bench'], snowman: ['snowman'], flowerpot: ['pot-large'], statue: ['statue'],
    jar: ['barrel', '#f0c88a'], press: ['workbench'], loom: ['grinder'], jackolantern: ['pumpkin', '#ffb066'],
  },
};
