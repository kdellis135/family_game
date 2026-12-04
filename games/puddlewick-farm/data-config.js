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
