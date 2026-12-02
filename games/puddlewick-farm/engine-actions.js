/*
 * PUDDLEWICK FARM: actions. Everything a farmer can do arrives here as
 *   E.act(farmer, { a: 'use' | 'talk' | 'buy' | ..., ...details })
 * and runs on the host only. Results go back to players as events (E.emit).
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E, C = PF.CONFIG, ITEMS = PF.ITEMS, I = E._int;
  const { invAdd, invCount, invRemove, takeFromSlot, countMatch, removeMatch, matches, emit, emitTo, float, floatAt, fx, stat, cellMut, touch, tillable, placeable, inGreenhouse, getArea, pick, rnd } = I;
  const DX = E.DX, DY = E.DY;
  const S = () => E.S;

  const H = {};
  E.act = function (f, a) {
    if (!f || !a || !H[a.a]) return;
    if (E.summary && a.a !== 'cont') return;
    if (a.dir != null && a.dir >= 0 && a.dir < 4) f.dir = a.dir;
    try { H[a.a](f, a); } catch (e) { console.error('[act]', a.a, e); }
    E.dirty = true;
  };

  // ================================================================== helpers
  const tileDist = (f, x, y) => Math.hypot(f.x - (x + .5), f.y - (y + .5));
  const okReach = (f, x, y) => tileDist(f, x, y) <= C.reach + 1.6;   // a bit of slack for online lag
  const useEnergy = (f, n = C.toolEnergy) => {
    const was = f.energy;
    f.energy = Math.max(0, f.energy - n);
    if (was > 0 && f.energy <= 0) emitTo(f, { k: 'toast', text: `😴 ${f.name} is sleepy! You'll walk slower. Eat something or go to bed.` });
  };
  function heartsOf(id) { const fr = S().friends[id]; return Math.min(C.maxHearts, Math.floor(fr.pts / C.friendshipPerHeart)); }
  E.heartsOf = heartsOf;
  function haveMats(f, mats) { return Object.keys(mats).every(id => invCount(f, id) + homeCount(id) >= mats[id]); }
  function homeCount(id) { return S().home.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0); }
  E.homeCount = homeCount;
  function takeMats(f, mats) {
    Object.keys(mats).forEach(id => {
      let need = mats[id];
      const mine = Math.min(need, invCount(f, id)); invRemove(f, id, mine); need -= mine;
      const box = S().home;
      for (let i = 0; i < box.length && need > 0; i++) {
        const s = box[i]; if (!s || s.id !== id) continue;
        const k = Math.min(need, s.n); s.n -= k; need -= k; if (s.n <= 0) box[i] = null;
      }
    });
  }
  E.haveMats = haveMats;
  function swing(f, tool) { emit({ k: 'swing', fid: f.id, tool, dir: f.dir }); }
  function areaTiles(f, tx, ty, size) {
    const [w, d] = size, dir = f.dir, px = -DY[dir], py = DX[dir], out = [];
    const half = (w - 1) / 2;
    for (let k = 0; k < d; k++) for (let j = -half; j <= half; j++) out.push([tx + DX[dir] * k + px * j, ty + DY[dir] * k + py * j]);
    return out;
  }
  function slimeNear(A, x, y, r) {
    const list = E.slimes[A.id]; if (!list) return null;
    let best = null, bd = r;
    list.forEach(s => { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } });
    return best;
  }

  // ================================================================== which tool does the toolbelt pick?
  E.pickTool = function (f, A, tx, ty) {
    const reach = PF.TOOLS.wand.reach[f.tools.wand];
    if (A.mine && slimeNear(A, tx + .5, ty + .5, 1.2) || (A.mine && slimeNear(A, f.x, f.y, reach))) return 'wand';
    const c = E.cell(A, tx, ty);
    if (c && c.o) {
      const t = c.o.t;
      if (t === 'tree' || t === 'stump' || t === 'log' || t === 'twig') return 'axe';
      if (t === 'rock' || t === 'boulder' || t === 'stone') return 'pick';
      if (t === 'weeds') return 'scythe';
      if (t === 'forage' || t === 'drop') return 'grab';
      if (t === 'place') return 'lift';
      if (t === 'up' || t === 'ladder' || t === 'treasure') return 'grab';
    }
    if (c && c.c) return c.c.ready ? 'harvest' : (!c.w ? 'can' : null);
    if (c && c.s) return !c.w ? 'can' : null;
    if (c && c.p) return 'pick';
    if (E.isWater(A, tx, ty)) return 'rod';
    if (tillable(A, tx, ty)) return 'hoe';
    return null;
  };

  // ================================================================== USE (tool / item)
  H.use = (f, a) => {
    const A = getArea(f.area); if (!A) return;
    f.sel = Math.max(0, Math.min(f.invSize - 1, a.slot | 0));
    const tx = a.tx | 0, ty = a.ty | 0;
    if (!okReach(f, tx, ty) && !E.isWater(A, tx, ty)) return;
    if (f.fishing) return;
    const st = f.inv[f.sel], it = st && E.item(st.id);
    if (it && it.id !== 'toolbelt' && useItem(f, A, tx, ty, st, it)) return;
    useTool(f, A, tx, ty);
  };

  function useItem(f, A, tx, ty, st, it) {
    const c = E.cell(A, tx, ty);
    if (it.cat === 'seed') {
      if (c && c.c && c.c.ready) return false;               // let the toolbelt harvest
      if (!(c && c.s) && tillable(A, tx, ty)) { hoe(f, A, [[tx, ty]]); }
      const c2 = E.cell(A, tx, ty);
      if (!c2 || !c2.s || c2.c || c2.o) { float(f, '🟫 Dig soil first!', '#8a5a2b'); return true; }
      const crop = PF.CROPS[it.crop];
      if (!crop.seasons.includes(S().season) && !inGreenhouse(A, tx, ty)) {
        float(f, `${crop.icon} grows in ${crop.seasons.map(s => PF.SEASONS[s].icon).join('')} not now!`, '#c0392b'); return true;
      }
      c2.c = { id: crop.id, age: 0, ready: 0 };
      takeFromSlot(f, f.sel, 1); stat(f, 'planted');
      if (E.raining() && A.def.outdoor && !inGreenhouse(A, tx, ty)) c2.w = 1;
      touch(A, tx, ty); fx(A, tx, ty, 'plant'); swing(f, 'seed');
      return true;
    }
    if (it.place === 'fertilizer') {
      if (!c || !c.s || c.f) { float(f, c && c.f ? '✨ Already powdered!' : '🟫 Use on dug soil', '#8a5a2b'); return true; }
      c.f = 1; takeFromSlot(f, f.sel, 1); touch(A, tx, ty); fx(A, tx, ty, 'sparkle'); return true;
    }
    if (it.cat === 'food') { eat(f, f.sel); return true; }
    if (it.cat === 'hat') { wearHat(f, f.sel); return true; }
    if (it.place) {
      const b = E.buildingAt(A, tx, ty);
      if (b && b.type === 'bin') return false;
      if (c && c.o && c.o.t === 'place') return false;       // machines etc: handled below
      if (it.place === 'path') {
        if (!A.def.placeable || E.blocked(A, tx, ty) || A.bmap[ty * A.w + tx] || (c && (c.s || c.o || c.p))) { float(f, '🚫 Can\'t put it here', '#c0392b'); return true; }
        cellMut(A, tx, ty).p = it.id; takeFromSlot(f, f.sel, 1); touch(A, tx, ty); fx(A, tx, ty, 'poof'); return true;
      }
      if (!placeable(A, tx, ty) || (c && c.s && it.place !== 'sprinkler' && it.place !== 'scarecrow')) {
        float(f, A.def.placeable ? '🚫 Can\'t put it here' : '🏡 Put it on your farm', '#c0392b'); return true;
      }
      const cc = cellMut(A, tx, ty);
      cc.o = { t: 'place', id: it.id };
      if (it.place === 'chest') cc.o.inv = new Array(24).fill(null);
      if (it.id === 'beehouse') cc.o.days = 0;
      takeFromSlot(f, f.sel, 1); touch(A, tx, ty); fx(A, tx, ty, 'poof');
      if (f.id) stat(f, 'placed');
      return true;
    }
    // holding a normal item: ship it at the bin, put it in a machine, otherwise just use the toolbelt
    const b = E.buildingAt(A, tx, ty);
    if (b && b.type === 'bin') { shipSlot(f, f.sel); return true; }
    if (c && c.o && c.o.t === 'place' && PF.MACHINES[c.o.id]) { machine(f, A, tx, ty, f.sel); return true; }
    return false;
  }

  function useTool(f, A, tx, ty) {
    const tool = E.pickTool(f, A, tx, ty);
    const c = E.cell(A, tx, ty);
    switch (tool) {
      case 'hoe': hoe(f, A, areaTiles(f, tx, ty, PF.TOOLS.hoe.area[f.tools.hoe])); break;
      case 'can': water(f, A, areaTiles(f, tx, ty, PF.TOOLS.can.area[f.tools.can])); break;
      case 'axe': chop(f, A, tx, ty); break;
      case 'pick': mine(f, A, tx, ty); break;
      case 'scythe': scythe(f, A, areaTiles(f, tx, ty, PF.TOOLS.scythe.area[f.tools.scythe])); break;
      case 'rod': cast(f, A, tx, ty); break;
      case 'wand': boop(f, A, tx, ty); break;
      case 'harvest': harvest(f, A, tx, ty); break;
      case 'grab': talkCell(f, A, tx, ty); break;
      case 'lift': lift(f, A, tx, ty); break;
      default:
        if (c && c.c && !c.c.ready) { const cr = PF.CROPS[c.c.id]; const left = Math.max(1, cr.days - c.c.age); float(f, `🌱 ${left} more day${left > 1 ? 's' : ''}!`, '#2e7d32'); }
        else if (c && c.s && c.w) float(f, '🌱 Plant seeds here!', '#2e7d32');
    }
  }

  function hoe(f, A, tiles) {
    let n = 0;
    tiles.forEach(([x, y]) => {
      if (x < 0 || y < 0 || x >= A.w || y >= A.h || !tillable(A, x, y)) return;
      const c = cellMut(A, x, y); c.s = 1;
      if (E.raining() && A.def.outdoor && !inGreenhouse(A, x, y)) c.w = 1;
      touch(A, x, y); fx(A, x, y, 'dirt'); n++;
    });
    if (n) { stat(f, 'tilled', n); useEnergy(f); swing(f, 'hoe'); }
  }
  function water(f, A, tiles) {
    let n = 0;
    tiles.forEach(([x, y]) => {
      const c = E.cell(A, x, y);
      if (!c || !c.s || c.w) return;
      c.w = 1; touch(A, x, y); fx(A, x, y, 'splash'); n++;
      if (c.c) stat(f, 'watered');
    });
    swing(f, 'can');
    if (n) useEnergy(f, C.toolEnergy * .7);
  }
  function give(f, id, n, A, x, y, extra) {
    if (n <= 0) return;
    invAdd(f, id, n, extra);
    emit({ k: 'gain', fid: f.id, id, n, area: A ? A.id : null, x: x != null ? x + .5 : null, y: y != null ? y + .5 : null });
  }
  E.give = give;
  function chop(f, A, x, y) {
    const c = E.cell(A, x, y), o = c && c.o; if (!o) return;
    swing(f, 'axe'); useEnergy(f);
    const pw = PF.TOOLS.axe.power[f.tools.axe];
    if (o.t === 'twig') { delete c.o; touch(A, x, y); give(f, 'wood', 1, A, x, y); stat(f, 'cleared'); fx(A, x, y, 'wood'); return; }
    if (o.t === 'log' && f.tools.axe < 1) { float(f, '🪓 Needs a Copper Axe (Anvil & Ember)', '#8a5a2b'); return; }
    if (o.t === 'tree' && o.g === 0) { delete c.o; touch(A, x, y); give(f, 'wood', 1, A, x, y); return; }
    o.hp = (o.hp || 3) - pw; fx(A, x, y, 'chop');
    if (o.hp > 0) { touch(A, x, y); return; }
    if (o.t === 'tree') {
      const wood = o.v === 'palm' ? 4 : 6 + (o.g === 1 ? -3 : 0);
      give(f, 'wood', wood, A, x, y);
      if (o.v === 'palm' && rnd() < 0.4) give(f, 'coconut', 1, A, x, y);
      if (rnd() < 0.12) give(f, 'hardwood', 1, A, x, y);
      c.o = { t: 'stump', hp: 2, d: 0, v: o.v };
      stat(f, 'chopped');
    } else if (o.t === 'stump') {
      give(f, 'wood', 2, A, x, y); delete c.o; stat(f, 'cleared');
    } else if (o.t === 'log') {
      give(f, 'hardwood', 4 + (rnd() * 3 | 0), A, x, y); delete c.o; stat(f, 'cleared');
    }
    fx(A, x, y, 'leaves');
    touch(A, x, y);
  }
  function mine(f, A, x, y) {
    const c = E.cell(A, x, y); if (!c) return;
    swing(f, 'pick'); useEnergy(f);
    if (c.p && !c.o) { const id = c.p; delete c.p; touch(A, x, y); give(f, id, 1, A, x, y); return; }
    const o = c.o; if (!o) return;
    if (o.t === 'stone') { delete c.o; touch(A, x, y); give(f, 'stone', 1, A, x, y); stat(f, 'cleared'); fx(A, x, y, 'rock'); return; }
    if (o.t === 'boulder' && f.tools.pick < 1) { float(f, '⛏️ Needs a Copper Pickaxe (Anvil & Ember)', '#8a5a2b'); return; }
    o.hp = (o.hp || 1) - PF.TOOLS.pick.power[f.tools.pick];
    fx(A, x, y, 'rock');
    if (o.hp > 0) { touch(A, x, y); return; }
    if (o.t === 'boulder') { give(f, 'stone', 12, A, x, y); if (rnd() < .5) give(f, 'copper_ore', 2, A, x, y); delete c.o; stat(f, 'cleared'); }
    else if (o.t === 'rock') {
      const drop = o.drop || 'stone';
      let n = drop === 'stone' ? 1 + (rnd() < .4 ? 1 : 0) : 1;
      // mining together: another farmer on this floor = a little bonus
      if (drop !== 'stone' && E.activeFarmers().some(o2 => o2 !== f && o2.area === f.area) && rnd() < .3) { n++; float(f, '🤝 Team bonus!', '#1f6fc2'); }
      give(f, drop, n, A, x, y);
      if (rnd() < .06) give(f, 'coal', 1, A, x, y);
      stat(f, 'mined');
      A.rocksBroken = (A.rocksBroken || 0) + 1;
      const ladderHere = o.ladder || (A.mine < PF.MINE.floors && !A.ladderFound && (rnd() < 0.04 || A.rocksBroken >= 14));
      delete c.o;
      if (ladderHere && !A.ladderFound) { c.o = { t: 'ladder' }; A.ladderFound = 1; emit({ k: 'toast', text: '🪜 A ladder down! Press TALK on it.' }); fx(A, x, y, 'sparkle'); }
    }
    touch(A, x, y);
  }
  function scythe(f, A, tiles) {
    swing(f, 'scythe');
    let n = 0;
    tiles.forEach(([x, y]) => {
      const c = E.cell(A, x, y);
      if (!c || !c.o || c.o.t !== 'weeds') return;
      delete c.o; touch(A, x, y); fx(A, x, y, 'grass'); n++;
      give(f, 'fiber', 1, A, x, y);
    });
    if (n) { stat(f, 'cleared', n); useEnergy(f, C.toolEnergy * .5); }
  }
  function harvest(f, A, x, y) {
    const c = E.cell(A, x, y); if (!c || !c.c || !c.c.ready) return;
    const cr = PF.CROPS[c.c.id];
    let n = cr.yield;
    if (c.f && rnd() < .2) n++;
    const now = performance.now();
    const buddy = E.activeFarmers().find(o => o !== f && o.area === f.area && Math.hypot(o.x - f.x, o.y - f.y) < C.teamHarvestRange && now - (o.lastHarvest || -1e9) < 5000);
    if (buddy && rnd() < C.teamHarvestChance) { n++; float(f, `🤝 Team harvest with ${buddy.name}!`, '#1f6fc2'); stat(f, 'teamwork'); }
    f.lastHarvest = now;
    give(f, cr.id, n, A, x, y);
    stat(f, 'harvested', n);
    if (cr.regrow) { c.c.age = cr.days - cr.regrow; c.c.ready = 0; }
    else delete c.c;
    touch(A, x, y); fx(A, x, y, 'harvest', { id: cr.id }); swing(f, 'grab');
  }
  function lift(f, A, x, y) {
    const c = E.cell(A, x, y), o = c && c.o; if (!o || o.t !== 'place') return;
    if (o.inv && o.inv.some(s => s)) { float(f, '📦 Empty the chest first', '#8a5a2b'); return; }
    if (o.in || o.out) { float(f, '⏳ It\'s busy! Come back later', '#8a5a2b'); return; }
    delete c.o; touch(A, x, y); give(f, o.id, 1, A, x, y); swing(f, 'grab'); fx(A, x, y, 'poof');
  }

  // ================================================================== FISHING
  function fishSpot(A) { return A.def.fishing || 'pond'; }
  E.fishFor = function (A) {
    const spot = fishSpot(A), h = E.hour();
    const list = PF.FISH.filter(fi => fi.where.includes(spot) && (fi.seasons === 'all' || fi.seasons.includes(S().season)) &&
      h >= fi.hours[0] && h < fi.hours[1] && (!fi.rain || E.raining()));
    return list.length ? list : PF.FISH.filter(fi => fi.where.includes(spot));
  };
  function cast(f, A, tx, ty) {
    if (f.fishing) return;
    const list = E.fishFor(A);
    let total = list.reduce((s, x) => s + x.weight, 0), r = rnd() * total, fish = list[0];
    for (const x of list) { r -= x.weight; if (r <= 0) { fish = x; break; } }
    f.fishing = { fish: fish.id, at: Date.now() };
    useEnergy(f);
    swing(f, 'rod');
    emit({ k: 'cast', fid: f.id, area: A.id, x: tx + .5, y: ty + .5 });
    emitTo(f, { k: 'bite', fish: fish.id, diff: fish.diff, wait: 1.2 + rnd() * 2.6, zone: PF.TOOLS.rod.zone[f.tools.rod] });
  }
  H.catch = (f, a) => {
    if (!f.fishing) return;
    const id = f.fishing.fish; f.fishing = null;
    emit({ k: 'castEnd', fid: f.id });
    if (!a.ok) return;
    give(f, id, 1);
    if (E.item(id).cat === 'fish') stat(f, 'fished');
    emit({ k: 'caught', fid: f.id, id });
  };
  H.reel = (f) => { if (f.fishing) f.fishing.reel = 1; };

  // ================================================================== SLIMES
  function boop(f, A, tx, ty) {
    swing(f, 'wand'); useEnergy(f, .5);
    const reach = PF.TOOLS.wand.reach[f.tools.wand];
    const s = slimeNear(A, tx + .5, ty + .5, 1.3) || slimeNear(A, f.x + DX[f.dir] * .8, f.y + DY[f.dir] * .8, reach);
    if (!s) return;
    E.slimes[A.id] = E.slimes[A.id].filter(x => x !== s);
    emit({ k: 'fx', area: A.id, x: s.x, y: s.y, kind: 'slimepop', color: s.color });
    give(f, 'goo', s.big ? 3 : 1 + (rnd() < .5 ? 1 : 0), A, s.x - .5, s.y - .5);
    if (rnd() < .15) give(f, pick(A.mine >= 20 ? ['ruby', 'emerald', 'topaz'] : ['amethyst', 'topaz']), 1, A, s.x - .5, s.y - .5);
    stat(f, 'boop');
  }

  // ================================================================== TALK / INTERACT
  H.talk = (f, a) => {
    const A = getArea(f.area); if (!A) return;
    const slot = a.slot | 0; f.sel = slot;
    const tx = a.tx | 0, ty = a.ty | 0;
    // 1) villagers, pet and animals close by
    const near = (e, r) => e && e.area === f.area && !e.hidden && Math.hypot(e.x - f.x, e.y - f.y) < r;
    const fx0 = f.x + DX[f.dir] * .7, fy0 = f.y + DY[f.dir] * .7;
    let npc = null, nd = C.reach + .5;
    E.npcs.forEach(n => { if (n.area !== f.area || n.hidden) return; const d = Math.min(Math.hypot(n.x - f.x, n.y - f.y), Math.hypot(n.x - fx0, n.y - fy0) + .2); if (d < nd) { nd = d; npc = n; } });
    if (npc) return talkNpc(f, npc, slot);
    const pet = S().pet;
    if (near(pet, 1.4)) return petPet(f);
    let an = null, ad = 1.5;
    S().animals.forEach(x => { if (x.area !== f.area || x.hidden) return; const d = Math.hypot(x.x - f.x, x.y - f.y); if (d < ad) { ad = d; an = x; } });
    if (an) return touchAnimal(f, an);
    if (!okReach(f, tx, ty)) return emitTo(f, { k: 'ui', open: 'backpack' });
    // 2) buildings
    const b = E.buildingAt(A, tx, ty);
    if (b) return spot(f, A, b, slot);
    // 3) things on the ground
    if (talkCell(f, A, tx, ty, slot)) return;
    emitTo(f, { k: 'ui', open: 'backpack' });
  };

  function talkCell(f, A, x, y, slot) {
    const c = E.cell(A, x, y);
    if (!c) return false;
    if (c.c && c.c.ready) { harvest(f, A, x, y); return true; }
    const o = c.o; if (!o) return false;
    if (o.t === 'forage' || o.t === 'drop') {
      delete c.o; touch(A, x, y);
      give(f, o.id, o.n || 1, A, x, y); if (o.t === 'forage') stat(f, 'foraged'); swing(f, 'grab'); fx(A, x, y, 'sparkle');
      return true;
    }
    if (o.t === 'place') {
      if (o.id === 'chest') { emitTo(f, { k: 'ui', open: 'chest', area: A.id, x, y }); return true; }
      if (PF.MACHINES[o.id]) { machine(f, A, x, y, slot); return true; }
      return false;
    }
    if (o.t === 'ladder') { goMine(f, A.mine + 1); return true; }
    if (o.t === 'up') { leaveMine(f); return true; }
    if (o.t === 'treasure') { openTreasure(f, A, x, y, PF.MINE.treasure[o.floor], () => S().mine.chests.push(o.floor)); return true; }
    return false;
  }

  function openTreasure(f, A, x, y, items, mark) {
    const c = E.cell(A, x, y); delete c.o; touch(A, x, y); mark();
    (items || []).forEach(([id, n]) => give(f, id, n, A, x, y));
    emit({ k: 'toast', text: `🎁 ${f.name} opened a treasure chest!` });
    emit({ k: 'celebrate' });
  }

  function machine(f, A, x, y, slot) {
    const c = E.cell(A, x, y), o = c.o, M = PF.MACHINES[o.id];
    if (o.out) {
      const out = o.out; delete o.out; delete o.in; o.days = 0;
      give(f, out.id, out.n || 1, A, x, y, out.v ? { v: out.v, of: out.of } : null);
      touch(A, x, y); swing(f, 'grab'); return;
    }
    if (M.auto) { float(f, `🐝 Honey in ${Math.max(1, M.auto.every - (o.days || 0))} day(s)`, '#a86b00'); return; }
    if (o.in) { float(f, '⏳ Ready tomorrow morning!', '#8a5a2b'); return; }
    const st = f.inv[slot];
    if (!st || slot === 0 || !M.accepts(E.item(st.id))) { float(f, `🫙 ${M.name}: hold something to put in`, '#8a5a2b'); return; }
    const it = E.item(st.id);
    takeFromSlot(f, slot, 1);
    const m = M.makes(it);
    o.in = st.id; o.out = null; o.pending = { id: m.id, n: 1, v: m.value, of: m.label ? st.id : undefined };
    touch(A, x, y); fx(A, x, y, 'poof');
    float(f, `✨ Ready tomorrow!`, '#1f6fc2');
  }

  // ------------------------------------------------------------------ buildings
  function spot(f, A, b, slot) {
    const T = b.T, s = S();
    switch (T.spot) {
      case 'house': return emitTo(f, { k: 'ui', open: 'house' });
      case 'bin': {
        const st = f.inv[slot];
        if (st && slot > 0 && E.stackValue(st) > 0) return shipSlot(f, slot);
        return emitTo(f, { k: 'ui', open: 'ship' });
      }
      case 'mail': return emitTo(f, { k: 'ui', open: 'mail' });
      case 'greenhouse': return s.built.greenhouse ? null : emitTo(f, { k: 'say', icon: '🪴', text: 'An old broken greenhouse. Wren at Timber Top can fix it!' });
      case 'animals': return s.built[b.type] ? emitTo(f, { k: 'ui', open: 'animals', home: b.type }) : emitTo(f, { k: 'say', icon: '🔨', text: `A good spot for a ${b.type}! Wren at Timber Top can build it.` });
      case 'shop': {
        const sh = PF.SHOPS[b.shop]; const h = E.hour();
        if (h < sh.hours[0] || h >= sh.hours[1]) return emitTo(f, { k: 'say', icon: sh.icon, text: `${sh.name} is closed. Open ${sh.hours[0]}:00 to ${sh.hours[1]}:00.` });
        return emitTo(f, { k: 'ui', open: 'shop', shop: b.shop });
      }
      case 'hall': return emitTo(f, { k: 'ui', open: 'hall' });
      case 'board': return emitTo(f, { k: 'ui', open: 'board' });
      case 'fountain': {
        const lit = PF.BUNDLES.filter(x => s.bundles[x.id].done).length;
        return emitTo(f, { k: 'say', icon: '⛲', text: lit >= 5 ? 'The rainbow fountain sparkles! You make a wish. ✨' : `The old fountain. ${lit} of 5 lanterns are lit. Light them all at the Town Hall!` });
      }
      case 'home': {
        const V = PF.VILLAGERS.find(v => v.id === b.owner); const n = E.npcs.find(x => x.id === b.owner);
        return emitTo(f, { k: 'say', icon: '🏠', text: V ? (n && n.hidden && n.area === A.id ? `${V.name}'s house. Knock knock! "Coming!" 🚪` : `${V.name}'s house. Nobody is home right now.`) : 'A cozy house.' });
      }
      case 'lantern': return emitTo(f, { k: 'say', icon: '🏮', text: s.bundles[(PF.BUNDLES[b.n] || {}).id] && s.bundles[PF.BUNDLES[b.n].id].done ? 'This lantern glows warmly. ✨' : `This lantern is dark. Finish the ${(PF.BUNDLES[b.n] || {}).name || 'bundle'} at the Town Hall!` });
      case 'mine': return emitTo(f, { k: 'ui', open: 'mine' });
      case 'bridge': return s.unlocked.island ? null : emitTo(f, { k: 'say', icon: '🌉', text: 'A broken bridge. Mayor Odette says it gets fixed when all 5 town lanterns shine!' });
      case 'treasure': {
        if (s.unlocked.islandChest) return emitTo(f, { k: 'say', icon: '🧰', text: 'An empty treasure chest. It was a good one!' });
        s.unlocked.islandChest = 1;
        [['glowmelon_seed', 4], ['pearl', 1], ['hat_crown', 1]].forEach(([id, n]) => give(f, id, n, A, b.x, b.y));
        emit({ k: 'toast', text: `🎁 ${f.name} found the island treasure!` }); emit({ k: 'celebrate' });
        return;
      }
    }
  }

  // ------------------------------------------------------------------ villagers
  function linePool(V, hearts) {
    const L = V.lines, s = S();
    let pool = (hearts >= 5 ? L.high : hearts >= 2 ? L.mid : L.low) || L.low;
    pool = pool.concat(L[PF.SEASONS[s.season].id] || []);
    if (E.raining() && L.rain) pool = pool.concat(L.rain);
    return pool;
  }
  const fill = (t, f) => t.replace(/\{name\}/g, f.name).replace(/\{farm\}/g, S().farmName);
  function isBirthday(V) { return V.birthday && V.birthday.season === S().season && V.birthday.day === S().day; }
  E.isBirthday = isBirthday;
  function talkNpc(f, npc, slot) {
    const V = PF.VILLAGERS.find(v => v.id === npc.id), fr = S().friends[V.id];
    const first = !S().met[V.id];
    S().met[V.id] = 1;
    npc.face = Math.atan2(f.y - npc.y, f.x - npc.x); npc.pause = 4;
    const hearts = heartsOf(V.id);
    const ev = (V.events || []).find(e => hearts >= e.hearts && !fr.seen.includes(e.hearts));
    if (ev) {
      fr.seen.push(ev.hearts);
      (ev.gift || []).forEach(([id, n]) => invAdd(f, id, n));
      if (ev.money) { S().money += ev.money; }
      return emitTo(f, { k: 'scene', npc: V.id, lines: ev.lines.map(l => fill(l, f)), gifts: ev.gift || [], money: ev.money || 0 });
    }
    let gained = false;
    if (!fr.talked[f.id]) { fr.talked[f.id] = 1; fr.pts += 15; gained = true; stat(f, 'talks'); }
    let text;
    if (first) text = (V.lines.low || [])[0] || 'Hello!';
    else if (isBirthday(V)) text = 'It\'s my birthday today! 🎂 Gifts count double!';
    else text = pick(linePool(V, hearts));
    const st = f.inv[slot];
    const canGift = st && slot > 0 && !fr.gifted[f.id] && E.item(st.id).cat !== 'tool';
    emitTo(f, { k: 'talk', npc: V.id, text: fill(text, f), slot: canGift ? slot : -1, gifted: !!fr.gifted[f.id], gained });
    if (gained) fx(getArea(f.area), npc.x - .5, npc.y - 1, 'heart');
  }
  function prefOf(V, id) {
    if (V.loves.some(m => matches(id, m))) return 'love';
    if (V.dislikes.some(m => matches(id, m))) return 'dislike';
    if (V.likes.some(m => matches(id, m))) return 'like';
    return 'nice';
  }
  E.prefOf = prefOf;
  H.gift = (f, a) => {
    const V = PF.VILLAGERS.find(v => v.id === a.npc); if (!V) return;
    const fr = S().friends[V.id];
    if (fr.gifted[f.id]) return emitTo(f, { k: 'talk', npc: V.id, text: 'You already gave me something today. Thank you! 😊', slot: -1 });
    const st = f.inv[a.slot]; if (!st || a.slot === 0) return;
    const p = prefOf(V, st.id);
    let pts = { love: 80, like: 45, nice: 20, dislike: 5 }[p];
    const bday = isBirthday(V);
    if (bday) pts *= 2;
    const before = heartsOf(V.id);
    fr.pts = Math.min(C.maxHearts * C.friendshipPerHeart, fr.pts + pts);
    fr.gifted[f.id] = 1;
    const name = E.stackName(st);
    takeFromSlot(f, a.slot, 1);
    stat(f, 'gifts');
    const up = heartsOf(V.id) > before;
    const npc = E.npcs.find(n => n.id === V.id);
    if (npc) fx(getArea(npc.area), npc.x - .5, npc.y - 1, p === 'love' ? 'hearts' : 'heart');
    emitTo(f, { k: 'talk', npc: V.id, text: (bday ? 'A birthday present! ' : '') + V.gift[p], slot: -1, react: p, gave: name, heartUp: up });
  };

  // ------------------------------------------------------------------ pet & animals
  function petPet(f) {
    const p = S().pet;
    if (!p.petted) {
      p.petted = true; p.hearts = Math.min(5, p.hearts + .34); stat(f, 'petted');
      emit({ k: 'fx', area: p.area, x: p.x, y: p.y - .6, kind: 'hearts' });
      float(f, `${p.name} ${pick(PF.PET_LINES)}`, '#e84393');
      if (p.found) { give(f, p.found, 1); emitTo(f, { k: 'toast', text: `${PF.PETS[p.kind].emoji} ${p.name} found a ${E.item(p.found).name} for you!` }); p.found = null; }
    } else float(f, `${PF.PETS[p.kind].emoji} ${p.name} wiggles happily! 💕`, '#e84393');
  }
  function touchAnimal(f, an) {
    const D = PF.ANIMALS[an.kind];
    if (an.produce) {
      const id = an.produce; an.produce = null;
      let n = 1; if (an.hearts >= 4 && rnd() < .35) n++;
      give(f, id, n, getArea(an.area), an.x - .5, an.y - .5);
      if (D.bonus && an.hearts >= 4 && rnd() < .5) give(f, D.bonus, 1);
      stat(f, 'collected');
    }
    if (!an.petted) {
      an.petted = true; an.hearts = Math.min(5, an.hearts + .3); stat(f, 'petted');
      emit({ k: 'fx', area: an.area, x: an.x, y: an.y - .6, kind: 'hearts' });
      float(f, `${D.emoji} ${an.name} loves you! 💕`, '#e84393');
    } else if (!an.produce) float(f, `${D.emoji} ${an.name} is happy!`, '#e84393');
  }
  H.petAnimal = (f, a) => { const an = S().animals.find(x => x.id === a.id); if (an) touchAnimal(f, an); };
  H.collectAll = (f, a) => { S().animals.filter(x => x.home === a.home).forEach(an => touchAnimal(f, an)); };

  // ================================================================== SHIPPING
  function shipSlot(f, slot, n) {
    const st = f.inv[slot]; if (!st || slot === 0) return;
    if (E.stackValue(st) <= 0) { float(f, '🚫 Can\'t sell that', '#c0392b'); return; }
    const out = takeFromSlot(f, slot, n || st.n);
    S().ship.push({ id: out.id, n: out.n, v: out.v, of: out.of, by: f.id });
    stat(f, 'shipped', out.n);
    float(f, `📦 +${out.n} ${E.stackName(out)}`, '#8a5a2b');
    emit({ k: 'ship', fid: f.id, id: out.id });
  }
  H.ship = (f, a) => shipSlot(f, a.slot | 0, a.n);
  H.unship = (f, a) => {   // take back something put in by mistake (only today's, only your own)
    const s = S().ship[a.i]; if (!s || s.by !== f.id) return;
    S().ship.splice(a.i, 1); invAdd(f, s.id, s.n, s.v ? { v: s.v, of: s.of } : null);
  };

  // ================================================================== SHOPS
  E.shopStock = function (shopId) {
    const sh = PF.SHOPS[shopId], s = S(), list = [];
    (sh.special || []).forEach(sp => {
      if (sp === 'seeds') Object.values(PF.CROPS).forEach(cr => { if (cr.shop && cr.seasons.includes(s.season)) list.push({ id: cr.id + '_seed', price: cr.seed }); });
    });
    sh.sells.forEach(x => { if (x.season == null || x.season === s.season) list.push({ id: x.id, price: x.price || E.item(x.id).buy || E.item(x.id).price * 3 }); });
    return list;
  };
  H.buy = (f, a) => {
    const stock = E.shopStock(a.shop), row = stock.find(x => x.id === a.id); if (!row) return;
    const n = Math.max(1, Math.min(99, a.n | 0)), cost = row.price * n;
    if (S().money < cost) return emitTo(f, { k: 'toast', text: '💰 Not enough coins in the family wallet' });
    S().money -= cost;
    invAdd(f, row.id, n);
    if (E.item(row.id).cat === 'seed') stat(f, 'boughtSeeds');
    emit({ k: 'buy', fid: f.id, id: row.id, n, cost });
  };
  H.backpack = (f) => {
    if (f.invSize >= C.bigInvSize) return;
    if (S().money < PF.BACKPACK_PRICE) return emitTo(f, { k: 'toast', text: '💰 Not enough coins' });
    S().money -= PF.BACKPACK_PRICE; f.invSize = C.bigInvSize;
    emit({ k: 'buy', fid: f.id, id: 'backpack', n: 1, cost: PF.BACKPACK_PRICE });
  };
  H.upgrade = (f, a) => {
    const tool = a.tool; if (!PF.TOOLS[tool]) return;
    const lvl = f.tools[tool] + 1, L = PF.TOOL_LEVELS[lvl]; if (!L) return;
    if (tool === 'rod') {
      const R = PF.ROD_LEVELS[lvl];
      if (S().money < R.price) return emitTo(f, { k: 'toast', text: '💰 Not enough coins' });
      S().money -= R.price;
    } else {
      if (S().money < L.price) return emitTo(f, { k: 'toast', text: '💰 Not enough coins' });
      const mats = { [L.ore]: L.n };
      if (!haveMats(f, mats)) return emitTo(f, { k: 'toast', text: `Need ${L.n} ${E.item(L.ore).name}` });
      takeMats(f, mats); S().money -= L.price;
    }
    f.tools[tool] = lvl;
    emit({ k: 'upgrade', fid: f.id, tool, lvl });
    emit({ k: 'celebrate', small: true });
  };
  H.build = (f, a) => {
    const B = PF.BUILD[a.what]; if (!B) return;
    const s = S();
    if (a.what === 'house2' && s.built.house !== 1) return;
    if (a.what === 'house3' && s.built.house !== 2) return;
    if (['coop', 'barn', 'greenhouse'].includes(a.what) && s.built[a.what]) return;
    if (s.money < B.price) return emitTo(f, { k: 'toast', text: '💰 Not enough coins' });
    if (!haveMats(f, B.mats)) return emitTo(f, { k: 'toast', text: 'Not enough materials (from your backpack + family box)' });
    takeMats(f, B.mats); s.money -= B.price;
    if (a.what === 'house2') s.built.house = 2;
    else if (a.what === 'house3') { s.built.house = 3; while (s.home.length < 60) s.home.push(null); }
    else s.built[a.what] = 1;
    s.built['done_' + a.what] = 1;
    if (a.what === 'greenhouse') {   // clear anything under the glass
      const A = getArea('farm'), b = A.buildings.find(x => x.type === 'greenhouse');
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { if (A.cells[y * A.w + x]) { A.cells[y * A.w + x] = null; touch(A, x, y); } }
    }
    emit({ k: 'built', what: a.what, fid: f.id });
    emit({ k: 'celebrate' });
  };
  H.animal = (f, a) => {
    const D = PF.ANIMALS[a.kind]; if (!D) return;
    const s = S();
    if (!s.built[D.home]) return emitTo(f, { k: 'toast', text: `You need a ${D.home} first!` });
    if (s.animals.filter(x => x.home === D.home).length >= PF.ANIMAL_HOME_SIZE) return emitTo(f, { k: 'toast', text: `The ${D.home} is full!` });
    if (s.money < D.price) return emitTo(f, { k: 'toast', text: '💰 Not enough coins' });
    s.money -= D.price;
    const A = getArea('farm'), b = A.buildings.find(x => x.type === D.home);
    const used = new Set(s.animals.map(x => x.name));
    const name = (a.name && String(a.name).slice(0, 14)) || PF.ANIMAL_NAMES.find(n => !used.has(n)) || D.name;
    s.animals.push({ id: 'a' + Date.now().toString(36) + (Math.random() * 1e4 | 0), kind: a.kind, name, home: D.home, hearts: 0, petted: false, produce: null, days: 0, area: 'farm', x: b.x + b.T.door + .5, y: b.y + b.h + .6, dir: 2 });
    emit({ k: 'buy', fid: f.id, id: a.kind, n: 1, cost: D.price });
    emit({ k: 'toast', text: `${D.emoji} Welcome to the farm, ${name}!` });
  };

  // ================================================================== CRAFT & COOK
  H.craft = (f, a) => {
    const R = PF.RECIPES[a.i]; if (!R) return;
    if (!haveMats(f, R.needs)) return emitTo(f, { k: 'toast', text: 'Not enough materials' });
    takeMats(f, R.needs);
    invAdd(f, R.makes, R.n || 1);
    stat(f, 'crafted');
    emit({ k: 'made', fid: f.id, id: R.makes, n: R.n || 1 });
  };
  H.cook = (f, a) => {
    const R = PF.COOKING[a.i]; if (!R || S().built.house < 2) return;
    if (!R.needs.every(([m, n]) => countMatch(f, m) >= n)) return emitTo(f, { k: 'toast', text: 'Missing ingredients' });
    R.needs.forEach(([m, n]) => removeMatch(f, m, n));
    invAdd(f, R.makes, 1);
    stat(f, 'cooked');
    emit({ k: 'made', fid: f.id, id: R.makes, n: 1 });
  };

  // ================================================================== INVENTORY & CHESTS
  function eat(f, slot) {
    const st = f.inv[slot]; if (!st) return;
    const it = E.item(st.id);
    if (!it.energy) return;
    const max = E.maxEnergy();
    if (f.energy >= max) { float(f, '😋 Full of energy already!', '#2e7d32'); return; }
    takeFromSlot(f, slot, 1);
    f.energy = Math.min(max, f.energy + it.energy);
    float(f, `😋 +${it.energy} energy`, '#2e7d32');
    emit({ k: 'eat', fid: f.id });
  }
  H.eat = (f, a) => eat(f, a.slot | 0);
  function wearHat(f, slot) {
    const st = f.inv[slot]; if (!st || E.item(st.id).cat !== 'hat') return;
    const old = f.hat;
    f.hat = st.id; takeFromSlot(f, slot, 1);
    if (old) invAdd(f, old, 1);
    float(f, `${E.item(st.id).icon} Looking good!`, '#a66bff');
  }
  H.hat = (f, a) => wearHat(f, a.slot | 0);
  H.hatOff = (f) => { if (f.hat) { invAdd(f, f.hat, 1); f.hat = null; } };
  H.swap = (f, a) => {
    const x = a.from | 0, y = a.to | 0;
    if (x <= 0 || y <= 0 || x >= f.invSize || y >= f.invSize) return;
    const t = f.inv[x]; f.inv[x] = f.inv[y]; f.inv[y] = t;
  };
  function chestOf(a) {
    if (a.area === 'home') return S().home;
    const A = getArea(a.area); if (!A) return null;
    const c = E.cell(A, a.x, a.y);
    return c && c.o && c.o.inv ? c.o.inv : null;
  }
  H.chest = (f, a) => {
    const box = chestOf(a); if (!box) return;
    if (a.dir === 'put') {
      const st = f.inv[a.slot]; if (!st || a.slot === 0) return;
      const s = box.find(x => x && x.id === st.id && (x.v || 0) === (st.v || 0) && (x.of || '') === (st.of || ''));
      if (s) s.n += st.n;
      else { const i = box.indexOf(null); if (i < 0) return emitTo(f, { k: 'toast', text: '📦 The box is full' }); box[i] = Object.assign({}, st); }
      f.inv[a.slot] = null;
    } else {
      const st = box[a.slot]; if (!st) return;
      box[a.slot] = null;
      const left = invAddNoOverflow(f, st);
      if (left > 0) box[a.slot] = Object.assign({}, st, { n: left });
    }
    if (a.area !== 'home') { const A = getArea(a.area); touch(A, a.x, a.y); }
  };
  function invAddNoOverflow(f, st) {
    let n = st.n;
    for (let i = 1; i < f.invSize && n > 0; i++) { const s = f.inv[i]; if (s && s.id === st.id && (s.v || 0) === (st.v || 0) && (s.of || '') === (st.of || '')) { s.n += n; n = 0; } }
    for (let i = 1; i < f.invSize && n > 0; i++) if (!f.inv[i]) { f.inv[i] = Object.assign({}, st, { n }); n = 0; }
    return n;
  }

  // ================================================================== QUEST BOARD & BUNDLES
  H.deliver = (f, a) => {
    const r = S().requests[a.i]; if (!r) return;
    if (invCount(f, r.item) < r.n) return emitTo(f, { k: 'toast', text: `Need ${r.n} ${E.item(r.item).name}` });
    invRemove(f, r.item, r.n);
    S().requests.splice(a.i, 1);
    S().money += r.reward; S().earned += r.reward;
    S().friends[r.npc].pts = Math.min(C.maxHearts * C.friendshipPerHeart, S().friends[r.npc].pts + 40);
    stat(f, 'requests'); S().reqDone++;
    emit({ k: 'request', fid: f.id, reward: r.reward, npc: r.npc });
    emit({ k: 'celebrate', small: true });
  };
  H.donate = (f, a) => {
    const B = PF.BUNDLES.find(b => b.id === a.b); if (!B) return;
    const st = S().bundles[B.id]; if (st.done) return;
    const [id, need] = B.slots[a.si] || []; if (!id) return;
    const have = st.got[a.si] || 0; if (have >= need) return;
    const n = Math.min(need - have, invCount(f, id));
    if (n <= 0) return emitTo(f, { k: 'toast', text: `You don't have ${E.item(id).name}` });
    invRemove(f, id, n); st.got[a.si] = have + n;
    emit({ k: 'donate', fid: f.id, id });
    const full = B.slots.filter((s, i) => (st.got[i] || 0) >= s[1]).length;
    if (full >= B.need) {
      st.done = true;
      const R = B.reward || {};
      if (R.money) { S().money += R.money; }
      (R.items || []).forEach(([iid, k]) => invAdd(f, iid, k));
      const lit = PF.BUNDLES.filter(b => S().bundles[b.id].done).length;
      emit({ k: 'bundle', id: B.id, lit, fid: f.id });
      emit({ k: 'celebrate' });
      if (lit >= PF.BUNDLES.length && !S().unlocked.island) {
        S().unlocked.island = 1;
        emit({ k: 'island' });
      }
    }
  };

  // ================================================================== MINE
  function goMine(f, n) {
    n = Math.max(1, Math.min(PF.MINE.floors, n));
    const A = getArea('mine' + n);
    I.spawnSlimes(A);
    const [ex, ey] = A.def.entry;
    let px = ex + .5, py = ey + .5;
    for (const d of [2, 1, 3, 0]) if (!E.blocked(A, ex + DX[d], ey + DY[d]) && !E.isWater(A, ex + DX[d], ey + DY[d])) { px = ex + DX[d] + .5; py = ey + DY[d] + .5; break; }
    if (n > S().mine.deepest) S().mine.deepest = n;
    teleport(f, A.id, px, py);
    if (n % 5 === 0) emitTo(f, { k: 'toast', text: `⛏️ Floor ${n}! The cave elevator remembers this floor.` });
  }
  function leaveMine(f) { teleport(f, 'forest', 29.5, 4.7); }
  function teleport(f, area, x, y) {
    f.area = area; f.x = x; f.y = y; f.fishing = null;
    S().visited[area.startsWith('mine') ? 'mine' : area] = 1;
    emit({ k: 'tp', to: f.pid, fid: f.id, area, x, y });
  }
  E.teleport = teleport;
  H.mine = (f, a) => {
    const n = a.floor | 0;
    if (n !== 1 && !(n % 5 === 0 && n <= S().mine.deepest)) return;
    goMine(f, n);
  };
  H.area = (f, a) => {   // client walked through a warp (or into a new area)
    if (!E.area(a.area)) return;
    f.area = a.area; f.x = a.x; f.y = a.y;
    S().visited[a.area.startsWith('mine') ? 'mine' : a.area] = 1;
  };

  // ================================================================== SLEEP & DAYS
  H.sleep = (f) => {
    f.sleeping = true; f.fishing = null;
    emit({ k: 'sleep', fid: f.id });
  };
  H.wake = (f) => { f.sleeping = false; };
  H.cont = () => { if (E.summary) { E.summary = null; emit({ k: 'summaryDone' }); } };

  // ================================================================== FESTIVAL
  H.festStart = (f) => { if (E.festivalOn() && !E.fest) E.startFestival(f); };
  H.festBuy = (f, a) => {
    const F = E.festivalToday(); if (!F) return;
    const row = F.shop[a.i]; if (!row) return;
    if (S().stars < row.stars) return emitTo(f, { k: 'toast', text: '⭐ Not enough festival stars' });
    S().stars -= row.stars; invAdd(f, row.id, row.n || 1);
    emit({ k: 'buy', fid: f.id, id: row.id, n: row.n || 1, cost: 0 });
  };

  // ================================================================== PAUSE & DEBUG
  H.pause = (f, a) => { E.paused = !!a.on; emit({ k: 'pause', on: E.paused }); };
  H.dbg = (f, a) => {
    if (!PF.DEBUG) return;
    const s = S();
    if (a.cmd === 'hour') s.time = Math.min(s.time + 60, (C.dayEndHour - .1) * 60);
    if (a.cmd === 'time') s.time = a.v * 60;
    if (a.cmd === 'day') E.endDay(false);
    if (a.cmd === 'money') s.money += 5000;
    if (a.cmd === 'give') invAdd(f, a.id, a.n || 1);
    if (a.cmd === 'season') { s.day = PF.CONFIG.daysPerSeason; E.endDay(false); }
    if (a.cmd === 'grow') { E.areaIdsPersistent().forEach(id => { const A = getArea(id); A.cells.forEach((c, i) => { if (c && c.c) { c.c.age = PF.CROPS[c.c.id].days; c.c.ready = 1; E.touch(A, i % A.w, (i / A.w) | 0); } }); }); }
    if (a.cmd === 'weather') { s.weather = a.v; }
    if (a.cmd === 'hearts') { Object.values(s.friends).forEach(fr => { fr.pts = Math.min(800, fr.pts + 200); }); }
    if (a.cmd === 'tp') teleport(f, a.area, a.x, a.y);
    if (a.cmd === 'mine') goMine(f, a.v);
    if (a.cmd === 'festday') { s.day = 10; s.time = 9 * 60 + 10; }
    if (a.cmd === 'unlock') s.unlocked.island = 1;
    E.dirty = true;
  };
})();
