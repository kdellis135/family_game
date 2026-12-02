/*
 * PUDDLEWICK FARM: engine (game rules and world simulation).
 * Content lives in the data-*.js files. You rarely need to change this file.
 *
 * The HOST (or the only computer in local mode) owns the truth: time, crops, villagers, animals, money.
 * Every action (dig, plant, buy, gift...) arrives as an `act` message and is applied here by E.act().
 * Clients keep a mirror of the state (see sync.js) and only move their own farmers themselves.
 *
 * World cells: each area has `cells[y * w + x]` = null or an object:
 *   { s: 1 tilled soil, w: 1 watered, f: 1 grow powder, c: { id, age, ready } crop, o: { t: ... } object, p: 'stonepath' path }
 * Always call touch(area, x, y) after changing a cell so online players get the change.
 */
(function () {
  'use strict';
  const PF = window.PF, C = PF.CONFIG, ITEMS = PF.ITEMS;
  const E = PF.E = {};
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  E.DX = DX; E.DY = DY;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rnd = () => Math.random();
  const pick = a => a[Math.floor(Math.random() * a.length)];
  E.isAuth = () => !window.Net || Net.role !== 'client';

  let S = null;
  E.areas = {};          // runtime areas (terrain, buildings) by id
  E.npcs = [];           // runtime villagers
  E.slimes = {};         // areaId -> slimes
  E.fest = null;         // running festival game
  E.summary = null;      // day-end summary on screen
  E.diffs = [];          // cell changes waiting to be sent online
  E.events = [];         // events waiting to be sent online
  E.dirty = true;        // state changed (send to clients)
  E.onEvent = () => {};  // set by main.js: show an event on this device
  Object.defineProperty(E, 'S', { get: () => S });

  // ================================================================== RANDOM (seeded, for mine floors)
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  E.mulberry = mulberry;
  function hash(...n) { let h = 2166136261; for (const v of n) { h = Math.imul(h ^ (v | 0), 16777619); h ^= h >>> 13; } return h >>> 0; }
  E.hash = hash;

  // ================================================================== ITEMS
  ITEMS.toolbelt = { id: 'toolbelt', name: 'Toolbelt', cat: 'tool', draw: ['toolbelt'], price: 0, desc: 'Picks the right tool by itself!' };
  E.item = id => ITEMS[id] || { id, name: id, icon: '❓', cat: 'misc', price: 0 };
  E.stackValue = st => st ? (st.v != null ? st.v : E.item(st.id).price) : 0;
  E.stackName = st => st ? (st.of ? `${E.item(st.of).name} ${E.item(st.id).name}` : E.item(st.id).name) : '';
  const sameStack = (a, b) => a.id === b.id && (a.v || 0) === (b.v || 0) && (a.of || '') === (b.of || '');
  const MAX_STACK = 999;

  function invAdd(f, id, n = 1, extra) {
    const proto = Object.assign({ id }, extra || {});
    for (let i = 1; i < f.invSize && n > 0; i++) {
      const s = f.inv[i];
      if (s && sameStack(s, proto) && s.n < MAX_STACK) { const k = Math.min(n, MAX_STACK - s.n); s.n += k; n -= k; }
    }
    for (let i = 1; i < f.invSize && n > 0; i++) {
      if (!f.inv[i]) { const k = Math.min(n, MAX_STACK); f.inv[i] = Object.assign({}, proto, { n: k }); n -= k; }
    }
    if (n > 0) { homeAdd(id, n, extra); emitTo(f, { k: 'toast', text: `🎒 Backpack full! ${E.item(id).name} went to the family box at home 📦` }); }
    E.dirty = true;
    return n;
  }
  E.invAdd = invAdd;
  function homeAdd(id, n, extra) {
    const proto = Object.assign({ id }, extra || {});
    const box = S.home;
    const s = box.find(x => x && sameStack(x, proto));
    if (s) s.n += n; else { const i = box.indexOf(null); const st = Object.assign({}, proto, { n }); if (i >= 0) box[i] = st; else box.push(st); }
  }
  function invCount(f, id) { let n = 0; for (let i = 1; i < f.invSize; i++) if (f.inv[i] && f.inv[i].id === id) n += f.inv[i].n; return n; }
  E.invCount = invCount;
  function invRemove(f, id, n) {
    for (let i = f.invSize - 1; i >= 1 && n > 0; i--) {
      const s = f.inv[i]; if (!s || s.id !== id) continue;
      const k = Math.min(n, s.n); s.n -= k; n -= k; if (s.n <= 0) f.inv[i] = null;
    }
    E.dirty = true;
  }
  function takeFromSlot(f, slot, n = 1) {
    const s = f.inv[slot]; if (!s || slot === 0) return null;
    const k = Math.min(n, s.n);
    const out = Object.assign({}, s, { n: k });
    s.n -= k; if (s.n <= 0) f.inv[slot] = null;
    E.dirty = true;
    return out;
  }
  // matcher for recipes / preferences: 'id', 'cat:fish', 'kind:fruit', {cat}, {kind}
  function matches(itemId, m) {
    const it = E.item(itemId);
    if (typeof m === 'string') {
      if (m.startsWith('cat:')) return it.cat === m.slice(4);
      if (m.startsWith('kind:')) return it.kind === m.slice(5);
      return itemId === m;
    }
    if (m.cat) return it.cat === m.cat;
    if (m.kind) return it.kind === m.kind;
    return false;
  }
  E.matches = matches;
  function countMatch(f, m) { let n = 0; for (let i = 1; i < f.invSize; i++) if (f.inv[i] && matches(f.inv[i].id, m)) n += f.inv[i].n; return n; }
  E.countMatch = countMatch;
  function removeMatch(f, m, n) {
    for (let i = f.invSize - 1; i >= 1 && n > 0; i--) {
      const s = f.inv[i]; if (!s || !matches(s.id, m)) continue;
      const k = Math.min(n, s.n); s.n -= k; n -= k; if (s.n <= 0) f.inv[i] = null;
    }
  }

  // ================================================================== TIME HELPERS
  E.hour = () => S.time / 60;
  E.isNight = () => S.time >= 19.5 * 60;
  E.weekday = () => PF.WEEKDAYS[(S.dayCount - 1) % 7];
  E.season = () => PF.SEASONS[S.season];
  E.raining = () => S.weather === 'rain' || S.weather === 'snow';
  E.fmtTime = t => {
    t = Math.floor(t / 10) * 10;
    let h = Math.floor(t / 60) % 24; const m = t % 60;
    const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
    return `${h}:${String(m).padStart(2, '0')} ${ap}`;
  };
  E.secPerHour = () => (C.dayLengths[S.opts.dayLen] || C.dayLengths.normal).secPerHour;
  E.festivalToday = () => PF.FESTIVALS.find(f => f.season === S.season && f.day === S.day) || null;
  E.festivalOn = () => { const f = E.festivalToday(); return f && S.time >= 9 * 60 && S.time < 17 * 60 ? f : null; };
  E.maxEnergy = () => C.maxEnergy + 20 * (S.built.house - 1);

  // ================================================================== AREAS
  const SOLID_TERR = '#~YtF*R';
  E.areaIdsPersistent = () => Object.keys(PF.AREAS);

  function getArea(id) {
    if (E.areas[id]) return E.areas[id];
    let def;
    if (/^mine\d+$/.test(id)) def = genMine(+id.slice(4));
    else def = PF.AREAS[id];
    if (!def) return null;
    const A = buildArea(id, def);
    E.areas[id] = A;
    return A;
  }
  E.area = getArea;

  function buildArea(id, def) {
    const h = def.map.length, w = Math.max(...def.map.map(r => r.length));
    const terr = def.map.map(r => (r + '#'.repeat(w)).slice(0, w));
    const A = { id, def, w, h, terr, bmap: new Int16Array(w * h), buildings: [], water: [], version: 0, mine: def.mine || 0 };
    (def.buildings || []).forEach((b, i) => {
      const T = PF.BUILDING_TYPES[b.type]; if (!T) return;
      const B = Object.assign({ i, w: T.w, h: T.h, T }, b);
      A.buildings.push(B);
      for (let y = b.y; y < b.y + T.h; y++) for (let x = b.x; x < b.x + T.w; x++) if (x >= 0 && y >= 0 && x < w && y < h) A.bmap[y * w + x] = A.buildings.length;
    });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (terr[y][x] === '~') A.water.push(y * w + x);
    if (!S.world[id]) S.world[id] = { cells: new Array(w * h).fill(null) };
    const W = S.world[id];
    if (!W.cells || W.cells.length !== w * h) W.cells = new Array(w * h).fill(null);
    if (!W.seeded) { seedArea(A, W); W.seeded = 1; }
    A.cells = W.cells;
    return A;
  }

  // objects drawn in the map letters become real (removable) objects in a new save
  const GLYPH_OBJ = {
    T: () => ({ t: 'tree', v: 'oak', g: 2, hp: 5 }), p: () => ({ t: 'tree', v: 'pine', g: 2, hp: 5 }), P: () => ({ t: 'tree', v: 'palm', g: 2, hp: 4 }),
    w: () => ({ t: 'weeds' }), o: () => ({ t: 'stone' }), k: () => ({ t: 'twig' }), L: () => ({ t: 'log', hp: 8 }), B: () => ({ t: 'boulder', hp: 8 }),
  };
  function seedArea(A, W) {
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      const ch = A.terr[y][x];
      if (A.bmap[y * A.w + x]) continue;
      if (GLYPH_OBJ[ch] && !W.cells[y * A.w + x]) W.cells[y * A.w + x] = { o: GLYPH_OBJ[ch]() };
      if (A.def.objects) { /* mine floors provide their own objects */ }
    }
    if (A.def.objects) A.def.objects.forEach(o => { W.cells[o.y * A.w + o.x] = { o: o.o }; });
  }

  // base terrain letter under objects (object letters are grass/sand underneath)
  const UNDER = { T: '.', p: '.', P: 's', w: '.', o: '.', k: '.', L: '.', B: '.' };
  E.terr = (A, x, y) => {
    if (x < 0 || y < 0 || x >= A.w || y >= A.h) return '#';
    const ch = A.terr[y][x];
    if (UNDER[ch]) return A.def.mine ? 'C' : (A.id === 'beach' || A.id === 'island') && ch !== 'T' ? 's' : UNDER[ch];
    return ch;
  };
  E.cell = (A, x, y) => (x < 0 || y < 0 || x >= A.w || y >= A.h) ? null : A.cells[y * A.w + x];
  function cellMut(A, x, y) {
    const i = y * A.w + x;
    if (!A.cells[i]) A.cells[i] = {};
    return A.cells[i];
  }
  function touch(A, x, y) {
    const i = y * A.w + x;
    const c = A.cells[i];
    if (c && !c.s && !c.c && !c.o && !c.p && !c.f) A.cells[i] = null;
    A.version++;
    if (window.Net && Net.role === 'host') E.diffs.push([A.id, i, A.cells[i]]);
  }
  E.touch = touch;
  E.buildingAt = (A, x, y) => { if (x < 0 || y < 0 || x >= A.w || y >= A.h) return null; const b = A.bmap[y * A.w + x]; return b ? A.buildings[b - 1] : null; };

  E.isBuilt = b => {
    const need = b.T.build;
    if (!need) return true;
    return !!S.built[need];
  };
  function inGreenhouse(A, x, y) {
    const b = E.buildingAt(A, x, y);
    return b && b.type === 'greenhouse' && S.built.greenhouse && x > b.x && x < b.x + b.w - 1 && y > b.y && y < b.y + b.h - 1;
  }
  E.inGreenhouse = inGreenhouse;
  function buildingSolid(b, x, y) {
    if (b.type === 'greenhouse') {
      if (!S.built.greenhouse) return true;
      if (x === b.x + b.T.door && y === b.y + b.h - 1) return false;
      return !(x > b.x && x < b.x + b.w - 1 && y > b.y && y < b.y + b.h - 1);
    }
    if (b.type === 'coop' || b.type === 'barn') return !!S.built[b.type];
    if (b.type === 'brokenbridge') return !S.unlocked.island;
    return true;
  }
  const SOLID_OBJ = { tree: 1, stump: 1, log: 1, boulder: 1, rock: 1, place: 1, treasure: 1, up: 1 };
  E.solidObj = o => !!SOLID_OBJ[o.t] && !(o.t === 'tree' && o.g === 0) && !(o.t === 'place' && (ITEMS[o.id] || {}).place === 'path');
  E.blocked = (A, x, y) => {
    if (x < 0 || y < 0 || x >= A.w || y >= A.h) return true;
    const ch = A.terr[y][x];
    if (ch === '%') return !S.unlocked.island;
    if (SOLID_TERR.includes(ch)) return true;
    const b = A.bmap[y * A.w + x];
    if (b && buildingSolid(A.buildings[b - 1], x, y)) return true;
    const c = A.cells[y * A.w + x];
    return !!(c && c.o && E.solidObj(c.o));
  };
  E.isWater = (A, x, y) => x >= 0 && y >= 0 && x < A.w && y < A.h && A.terr[y][x] === '~';
  function tillable(A, x, y) {
    if (inGreenhouse(A, x, y)) { const c = E.cell(A, x, y); return !(c && (c.s || c.o)); }
    if (!A.def.tillable) return false;
    const ch = A.terr[y][x];
    if (ch !== '.' && ch !== ',' && !UNDER[ch]) return false;
    if (A.bmap[y * A.w + x]) return false;
    const c = E.cell(A, x, y);
    return !(c && (c.s || c.o || c.p));
  }
  E.tillable = tillable;
  function placeable(A, x, y) {
    if (!A.def.placeable && !inGreenhouse(A, x, y)) return false;
    if (E.blocked(A, x, y) || E.isWater(A, x, y)) return false;
    if (A.bmap[y * A.w + x] && !inGreenhouse(A, x, y)) return false;
    const c = E.cell(A, x, y);
    return !(c && (c.o || c.c));
  }

  // ================================================================== MINE FLOORS (same on every computer)
  function themeFor(n) { let t = PF.MINE.themes[0]; PF.MINE.themes.forEach(x => { if (n >= x.from) t = x; }); return t; }
  E.mineTheme = themeFor;
  function rockTable(n) { let t = PF.MINE.rocks[0]; PF.MINE.rocks.forEach(x => { if (n >= x.from) t = x; }); return t.table; }
  function genMine(n) {
    const M = PF.MINE, w = M.w, h = M.h;
    const r = mulberry(hash(S.seed, S.dayCount, n, 77));
    let g = [];
    for (let y = 0; y < h; y++) { g.push([]); for (let x = 0; x < w; x++) g[y].push(x === 0 || y === 0 || x === w - 1 || y === h - 1 || r() < 0.42 ? 1 : 0); }
    for (let it = 0; it < 4; it++) {
      const ng = g.map(row => row.slice());
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        let k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (g[y + j][x + i]) k++;
        ng[y][x] = k >= 5 ? 1 : 0;
      }
      g = ng;
    }
    // keep the biggest open cave
    const seen = new Int16Array(w * h); let best = null;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (g[y][x] || seen[y * w + x]) continue;
      const comp = [], q = [[x, y]]; seen[y * w + x] = 1;
      while (q.length) { const [cx, cy] = q.pop(); comp.push([cx, cy]); for (let d = 0; d < 4; d++) { const nx = cx + DX[d], ny = cy + DY[d]; if (!g[ny][nx] && !seen[ny * w + nx]) { seen[ny * w + nx] = 1; q.push([nx, ny]); } } }
      if (!best || comp.length > best.length) best = comp;
    }
    if (!best || best.length < 60) { // fallback: a simple room
      g = g.map((row, y) => row.map((_, x) => (x < 2 || y < 2 || x > w - 3 || y > h - 3) ? 1 : 0));
      best = []; for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) best.push([x, y]);
    }
    const inBest = new Set(best.map(([x, y]) => y * w + x));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!inBest.has(y * w + x)) g[y][x] = 1;
    const map = g.map(row => row.map(v => v ? 'R' : 'C'));
    const tiles = best.slice();
    const entry = tiles[Math.floor(r() * tiles.length)];
    // a small pool
    if (r() < M.waterChance) {
      const p = tiles[Math.floor(r() * tiles.length)];
      if (Math.abs(p[0] - entry[0]) + Math.abs(p[1] - entry[1]) > 6)
        for (let y = p[1] - 2; y <= p[1] + 2; y++) for (let x = p[0] - 2; x <= p[0] + 2; x++)
          if (map[y] && map[y][x] === 'C' && (x - p[0]) ** 2 + (y - p[1]) ** 2 <= 3) map[y][x] = '~';
    }
    const objects = [];
    const near = (x, y, d) => Math.abs(x - entry[0]) + Math.abs(y - entry[1]) <= d;
    objects.push({ x: entry[0], y: entry[1], o: { t: 'up' } });
    const table = rockTable(n), total = table.reduce((s, x) => s + x[1], 0);
    const rocks = [];
    tiles.forEach(([x, y]) => {
      if (map[y][x] !== 'C' || near(x, y, 2) || r() > 0.36) return;
      let v = r() * total, drop = 'stone';
      for (const [id, wgt] of table) { v -= wgt; if (v <= 0) { drop = id; break; } }
      const o = { t: 'rock', drop, hp: drop === 'stone' ? 1 : drop.includes('ore') || drop === 'coal' ? 2 : 3 };
      rocks.push(o); objects.push({ x, y, o });
    });
    if (n < M.floors && rocks.length) {
      const far = rocks.filter((o, i) => { const ob = objects.find(q => q.o === o); return !near(ob.x, ob.y, 6); });
      (far.length ? far : rocks)[Math.floor(r() * (far.length ? far.length : rocks.length))].ladder = 1;
    }
    if (M.treasure[n] && !S.mine.chests.includes(n)) {
      const free = tiles.filter(([x, y]) => map[y][x] === 'C' && !near(x, y, 3) && !objects.some(o => o.x === x && o.y === y));
      if (free.length) { const [x, y] = free[Math.floor(r() * free.length)]; objects.push({ x, y, o: { t: 'treasure', floor: n } }); }
    }
    const th = themeFor(n);
    return { name: `Glitter Caves · Floor ${n}`, icon: '⛏️', mine: n, theme: th, fishing: 'cave', map: map.map(r => r.join('')), objects, entry, slimeSeed: hash(S.seed, S.dayCount, n, 5) };
  }

  function spawnSlimes(A) {
    if (!E.isAuth() || E.slimes[A.id]) return;
    const n = A.mine, M = PF.MINE;
    const count = Math.round(M.slimesPerFloor[0] + (M.slimesPerFloor[1] - M.slimesPerFloor[0]) * (n / M.floors) + Math.random() * 1.5);
    const list = [];
    const th = themeFor(n);
    for (let k = 0, tries = 0; k < count && tries < 200; tries++) {
      const x = Math.floor(Math.random() * A.w), y = Math.floor(Math.random() * A.h);
      if (E.blocked(A, x, y) || E.isWater(A, x, y)) continue;
      const e = A.def.entry; if (Math.abs(x - e[0]) + Math.abs(y - e[1]) < 6) continue;
      list.push({ id: 's' + (E.nextId++), x: x + .5, y: y + .5, vx: 0, vy: 0, hop: Math.random() * 2, color: th.slime, cd: 0, big: Math.random() < 0.15 });
      k++;
    }
    E.slimes[A.id] = list;
  }
  E.nextId = 1;

  // ================================================================== NEW FARM
  E.newState = function (o) {
    S = {
      v: 1, farmName: o.farmName || 'Sunny Farm', seed: (Math.random() * 1e9) | 0, created: Date.now(),
      opts: { dayLen: o.dayLen || 'normal' },
      day: 1, season: 0, year: 1, dayCount: 1, time: C.dayStartHour * 60,
      weather: 'sun', tomorrow: 'sun',
      money: C.startMoney, earned: 0, stars: 0,
      farmers: [], world: {}, home: new Array(36).fill(null),
      built: { house: 1, coop: 0, barn: 0, greenhouse: 0 },
      animals: [], pet: { kind: o.petKind || 'dog', name: o.petName || 'Biscuit', hearts: 0, petted: false, x: 12.5, y: 9.5, area: 'farm' },
      friends: {}, met: {}, unlocked: {}, visited: { farm: 1 },
      mine: { deepest: 0, chests: [] },
      story: { i: 0, base: {} }, stats: {}, requests: [], reqDone: 0,
      bundles: {}, ship: [], festDone: {}, log: [],
    };
    E.normalize(S);
    E.areaIdsPersistent().forEach(id => getArea(id));
    newRequests(2);
    return S;
  };

  // fill in anything missing (old saves, new content). Safe to call many times.
  E.normalize = function (st) {
    S = st;
    st.opts = st.opts || { dayLen: 'normal' };
    st.built = Object.assign({ house: 1, coop: 0, barn: 0, greenhouse: 0 }, st.built);
    st.friends = st.friends || {};
    PF.VILLAGERS.forEach(v => { st.friends[v.id] = Object.assign({ pts: 0, talked: {}, gifted: {}, seen: [] }, st.friends[v.id]); });
    st.bundles = st.bundles || {};
    PF.BUNDLES.forEach(b => { st.bundles[b.id] = Object.assign({ got: {}, done: false }, st.bundles[b.id]); });
    ['met', 'unlocked', 'visited', 'stats', 'festDone', 'world'].forEach(k => { st[k] = st[k] || {}; });
    st.mine = Object.assign({ deepest: 0, chests: [] }, st.mine);
    st.story = Object.assign({ i: 0, base: {} }, st.story);
    st.requests = st.requests || []; st.ship = st.ship || []; st.animals = st.animals || []; st.log = st.log || [];
    st.home = st.home || new Array(36).fill(null);
    const homeSize = st.built.house >= 3 ? 60 : 36;
    while (st.home.length < homeSize) st.home.push(null);
    st.farmers = st.farmers || [];
    st.farmers.forEach(f => normalizeFarmer(f));
    // drop items that no longer exist (so an old save never crashes after content changes)
    const ok = s => s && ITEMS[s.id] ? s : null;
    st.farmers.forEach(f => { f.inv = f.inv.map((s, i) => i === 0 ? { id: 'toolbelt', n: 1 } : ok(s)); });
    st.home = st.home.map(ok);
    st.ship = st.ship.filter(s => ITEMS[s.id]);
    Object.keys(st.world).forEach(id => {
      const W = st.world[id];
      if (!PF.AREAS[id]) { delete st.world[id]; return; }
      if (!W || !Array.isArray(W.cells)) return;
      W.cells.forEach((c, i) => {
        if (!c) return;
        if (c.c && !PF.CROPS[c.c.id]) delete c.c;
        if (c.o && c.o.t === 'place' && !ITEMS[c.o.id]) delete c.o;
        if (c.o && c.o.t === 'forage' && !ITEMS[c.o.id]) delete c.o;
        if (c.o && c.o.inv) c.o.inv = c.o.inv.map(ok);
      });
    });
    st.animals = st.animals.filter(a => PF.ANIMALS[a.kind]);
    if (!PF.PETS[st.pet.kind]) st.pet.kind = 'dog';
    return st;
  };
  function normalizeFarmer(f) {
    f.invSize = f.invSize || C.invSize;
    f.inv = f.inv || [];
    while (f.inv.length < C.bigInvSize) f.inv.push(null);
    f.inv[0] = { id: 'toolbelt', n: 1 };
    f.tools = Object.assign({ hoe: 0, can: 0, axe: 0, pick: 0, scythe: 0, rod: 0, wand: 0 }, f.tools);
    f.stats = f.stats || {};
    f.today = f.today || {};
    f.energy = f.energy != null ? f.energy : C.maxEnergy;
    f.sel = f.sel || 0; f.dir = f.dir != null ? f.dir : 2;
    f.area = f.area || 'farm';
    if (/^mine/.test(f.area)) { f.area = 'farm'; f.x = PF.AREAS.farm.wake.x; f.y = PF.AREAS.farm.wake.y; }
    if (f.x == null) { f.x = PF.AREAS.farm.wake.x; f.y = PF.AREAS.farm.wake.y; }
  }

  // Match the players at the computer(s) to the farm's farmers by name (and avatar).
  E.joinPlayers = function (players) {
    const used = new Set();
    const norm = s => String(s || '').trim().toLowerCase();
    players.forEach(p => {
      let f = S.farmers.find(x => !used.has(x) && norm(x.name) === norm(p.name) && x.avatar === p.avatar)
        || S.farmers.find(x => !used.has(x) && norm(x.name) === norm(p.name));
      if (!f) {
        f = { id: 'f' + (S.farmers.reduce((m, x) => Math.max(m, +x.id.slice(1) || 0), 0) + 1), name: p.name, avatar: p.avatar, color: p.color, inv: [], isNew: true };
        normalizeFarmer(f);
        [['carrot_seed', 8], ['lettuce_seed', 3], ['bread', 2]].forEach(([id, n]) => invAdd(f, id, n));
        f.x = PF.AREAS.farm.wake.x + (S.farmers.length % 4) * 0.6 - 0.9; f.y = PF.AREAS.farm.wake.y + 0.4;
        S.farmers.push(f);
      }
      used.add(f);
      f.avatar = p.avatar; f.color = p.color; f.name = p.name;
      f.pid = p.id; f.device = p.device; f.online = true; f.sleeping = false; f.busy = false; f.fishing = null;
    });
    S.farmers.forEach(f => { if (!used.has(f)) { f.pid = null; f.online = false; } });
    E.dirty = true;
  };
  E.activeFarmers = () => S ? S.farmers.filter(f => f.online) : [];
  E.farmerByPid = pid => S && S.farmers.find(f => f.pid === pid);
  E.farmerById = id => S && S.farmers.find(f => f.id === id);

  // ================================================================== EVENTS
  function emit(ev) {
    if (window.Net && Net.role === 'host') E.events.push(ev);
    try { E.onEvent(ev); } catch (e) { console.error(e); }
  }
  E.emit = emit;
  function emitTo(f, ev) { ev.to = f.pid; emit(ev); }
  function float(f, text, color) { emit({ k: 'float', fid: f.id, text, color }); }
  function floatAt(A, x, y, text, color) { emit({ k: 'float', area: A.id, x: x + .5, y: y + .2, text, color }); }
  function fx(A, x, y, kind, extra) { emit(Object.assign({ k: 'fx', area: A.id, x: x + .5, y: y + .5, kind }, extra || {})); }
  function stat(f, key, n = 1) {
    S.stats[key] = (S.stats[key] || 0) + n;
    f.stats[key] = (f.stats[key] || 0) + n;
    f.today[key] = (f.today[key] || 0) + n;
  }
  E.stat = stat;

  // Continued in engine-actions.js and engine-world.js
  E._int = { invAdd, invCount, invRemove, takeFromSlot, countMatch, removeMatch, matches, homeAdd, emit, emitTo, float, floatAt, fx, stat, cellMut, touch, tillable, placeable, inGreenhouse, getArea, spawnSlimes, pick, rnd, clamp, themeFor, newRequests: (...a) => newRequests(...a) };
  function newRequests(n) { E.newRequests && E.newRequests(n); }
})();
