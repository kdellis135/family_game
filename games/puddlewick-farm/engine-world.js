/*
 * PUDDLEWICK FARM: world simulation (host only): the clock, villagers walking their schedules,
 * animals, the pet, slimes, festivals, quests and what happens overnight.
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E, C = PF.CONFIG, I = E._int;
  const { invAdd, emit, emitTo, float, stat, touch, getArea, pick, rnd } = I;
  const DX = E.DX, DY = E.DY;
  const S = () => E.S;

  // ================================================================== PATHFINDING
  function bfs(A, sx, sy, tx, ty) {
    if (sx === tx && sy === ty) return [];
    const w = A.w, h = A.h, prev = new Int32Array(w * h).fill(-1);
    const start = sy * w + sx, goal = ty * w + tx;
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return null;
    const q = [start]; prev[start] = start;
    for (let qi = 0; qi < q.length; qi++) {
      const cur = q[qi];
      if (cur === goal) break;
      const cx = cur % w, cy = (cur / w) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (prev[ni] !== -1) continue;
        if (ni !== goal && (E.blocked(A, nx, ny) || E.isWater(A, nx, ny))) continue;
        prev[ni] = cur; q.push(ni);
      }
    }
    if (prev[goal] === -1) return null;
    const path = [];
    for (let c = goal; c !== start; c = prev[c]) path.push([c % w + .5, ((c / w) | 0) + .5]);
    return path.reverse();
  }
  E.bfs = bfs;
  // first warp to take to get from area `from` to area `to`
  function warpToward(from, to) {
    const seen = new Set([from]), q = [[from, null]];
    while (q.length) {
      const [a, first] = q.shift();
      for (const w of (PF.AREAS[a] && PF.AREAS[a].warps) || []) {
        if (w.needs && !S().unlocked[w.needs]) continue;
        if (seen.has(w.to)) continue;
        const f0 = first || w;
        if (w.to === to) return f0;
        seen.add(w.to); q.push([w.to, f0]);
      }
    }
    return null;
  }
  E.warpArrive = function (w, x, y) {
    return { area: w.to, x: w.keepX ? x : w.tx, y: w.keepY ? y : w.ty };
  };

  // ================================================================== VILLAGERS
  E.initNpcs = function () {
    E.npcs = PF.VILLAGERS.map(V => ({ id: V.id, area: 'town', x: 20, y: 18, dir: 2, hidden: false, path: null, goalKey: '', pause: 0, moving: false }));
    E.npcs.forEach(n => { const g = npcGoal(PF.VILLAGERS.find(v => v.id === n.id)); n.area = g.area; n.x = g.x; n.y = g.y; n.hidden = g.inside; n.goalKey = g.key; });
  };
  const FEST_SPOTS = { hazel: [17.5, 12.6], bram: [26.5, 12.6], wren: [17.5, 19.2], juniper: [26.5, 19.2], pip: [24.5, 17.6], odette: [21.5, 12.6] };
  function npcGoal(V) {
    const h = E.hour();
    if (E.festivalOn() && FEST_SPOTS[V.id]) { const p = FEST_SPOTS[V.id]; return { area: 'town', x: p[0], y: p[1], inside: false, key: 'fest' }; }
    const sch = V.schedule;
    const list = (E.raining() && sch.rain) || sch[E.weekday()] || sch[PF.SEASONS[S().season].id] || sch.default;
    let e = list[0];
    for (const x of list) if (x[0] <= h) e = x;
    return { area: e[1], x: e[2], y: e[3], inside: e[4] === 'in', key: e.join(',') };
  }
  function updateNpcs(dt) {
    E.npcs.forEach(n => {
      const V = PF.VILLAGERS.find(v => v.id === n.id);
      const g = npcGoal(V);
      if (g.key !== n.goalKey) { n.goalKey = g.key; n.goal = g; n.path = null; n.hidden = false; n.stuck = 0; }
      if (n.pause > 0) { n.pause -= dt; n.moving = false; return; }
      const goal = n.goal; if (!goal) { n.moving = false; return; }
      if (n.hidden) return;
      const A = getArea(n.area);
      if (!n.path) {
        let tx = goal.x, ty = goal.y; n.via = null;
        if (n.area !== goal.area) {
          const w = warpToward(n.area, goal.area);
          if (!w) { Object.assign(n, { area: goal.area, x: goal.x, y: goal.y }); n.path = []; return; }
          n.via = w; tx = w.x + Math.floor(w.w / 2) + .5; ty = w.y + Math.floor(w.h / 2) + .5;
        }
        const p = bfs(A, Math.floor(n.x), Math.floor(n.y), Math.floor(tx), Math.floor(ty));
        if (!p) { Object.assign(n, { area: goal.area, x: goal.x, y: goal.y }); n.path = []; n.via = null; return; }
        if (p.length) p[p.length - 1] = [tx, ty]; else p.push([tx, ty]);
        n.path = p;
      }
      if (!n.path.length) {
        n.moving = false;
        if (n.via) {
          const arr = E.warpArrive(n.via, n.x, n.y);
          n.area = arr.area; n.x = arr.x; n.y = arr.y; n.path = null; n.via = null;
        } else if (goal.inside) n.hidden = true;
        else if (n.area === goal.area && Math.hypot(n.x - goal.x, n.y - goal.y) < .1) n.dir = 2;
        return;
      }
      const [px, py] = n.path[0];
      const dx = px - n.x, dy = py - n.y, d = Math.hypot(dx, dy), sp = 2.5 * dt;
      n.moving = true;
      if (Math.abs(dx) > Math.abs(dy)) n.dir = dx > 0 ? 1 : 3; else n.dir = dy > 0 ? 2 : 0;
      if (d <= sp) { n.x = px; n.y = py; n.path.shift(); }
      else { n.x += dx / d * sp; n.y += dy / d * sp; }
    });
  }

  // ================================================================== ANIMALS & PET
  const animalsInside = () => { const h = E.hour(); return h >= 19 || h < 7 || E.raining() || S().season === 3; };
  E.animalsInside = animalsInside;
  function updateAnimals(dt) {
    const A = getArea('farm'), inside = animalsInside(), past = PF.AREAS.farm.pasture;
    S().animals.forEach(an => {
      const b = A.buildings.find(x => x.type === an.home);
      if (inside) { an.hidden = true; an.x = b.x + b.T.door + .5; an.y = b.y + b.h + .5; an.moving = false; return; }
      an.hidden = false;
      an.t = (an.t || 0) - dt;
      if (an.t <= 0 || an.tx == null) {
        an.t = 2 + rnd() * 5;
        if (rnd() < .4) { an.tx = null; an.moving = false; }
        else {
          const nx = Math.floor(an.x + (rnd() - .5) * 6), ny = Math.floor(an.y + (rnd() - .5) * 6);
          if (nx >= past[0] && ny >= past[1] && nx <= past[2] && ny <= past[3] && !E.blocked(A, nx, ny) && !E.isWater(A, nx, ny)) { an.tx = nx + .5; an.ty = ny + .5; }
        }
      }
      if (an.tx != null) {
        const dx = an.tx - an.x, dy = an.ty - an.y, d = Math.hypot(dx, dy), sp = 1.1 * dt;
        if (d < .05) { an.tx = null; an.moving = false; return; }
        const nx = an.x + dx / d * sp, ny = an.y + dy / d * sp;
        if (E.blocked(A, Math.floor(nx), Math.floor(ny))) { an.tx = null; an.moving = false; return; }
        an.x = nx; an.y = ny; an.moving = true; if (Math.abs(dx) > .05) an.dir = dx > 0 ? 1 : 3;
      }
    });
  }
  function updatePet(dt) {
    const p = S().pet, A = getArea('farm');
    if (p.area !== 'farm') { p.area = 'farm'; p.x = 12.5; p.y = 9.5; }
    const fs = E.activeFarmers().filter(f => f.area === 'farm' && !f.sleeping);
    let tx = null, ty = null, sp = 1.4;
    if (fs.length) {
      let best = fs[0], bd = 1e9; fs.forEach(f => { const d = Math.hypot(f.x - p.x, f.y - p.y); if (d < bd) { bd = d; best = f; } });
      if (bd > 3) { tx = best.x; ty = best.y + .6; sp = Math.min(5, 2.5 + bd * .3); }
    }
    p.t = (p.t || 0) - dt;
    if (tx == null) {
      if (p.t <= 0) { p.t = 2 + rnd() * 4; p.wx = p.x + (rnd() - .5) * 4; p.wy = p.y + (rnd() - .5) * 4; p.sit = rnd() < .4; }
      if (!p.sit && p.wx != null) { tx = p.wx; ty = p.wy; sp = 1.2; }
    }
    p.moving = false;
    if (tx != null) {
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
      if (d > .2) {
        const st = Math.min(d, sp * dt), nx = p.x + dx / d * st, ny = p.y + dy / d * st;
        if (!E.blocked(A, Math.floor(nx), Math.floor(p.y)) && !E.isWater(A, Math.floor(nx), Math.floor(p.y))) p.x = nx;
        if (!E.blocked(A, Math.floor(p.x), Math.floor(ny)) && !E.isWater(A, Math.floor(p.x), Math.floor(ny))) p.y = ny;
        p.moving = true; if (Math.abs(dx) > .05) p.dir = dx > 0 ? 1 : 3;
        if (d > 14) { p.x = tx; p.y = ty; }
      } else p.wx = null;
    }
  }

  // ================================================================== SLIMES
  function updateSlimes(dt) {
    const act = E.activeFarmers();
    Object.keys(E.slimes).forEach(id => {
      const here = act.filter(f => f.area === id && !f.sleeping);
      if (!here.length) return;
      const A = getArea(id); if (!A) return;
      E.slimes[id].forEach(s => {
        s.hop -= dt; s.cd -= dt;
        let near = null, nd = 6;
        here.forEach(f => { const d = Math.hypot(f.x - s.x, f.y - s.y); if (d < nd) { nd = d; near = f; } });
        if (s.hop <= 0) {
          s.hop = .9 + rnd() * 1.2;
          let ang = rnd() * Math.PI * 2;
          if (near) ang = Math.atan2(near.y - s.y, near.x - s.x) + (rnd() - .5) * .8;
          const v = near ? 2.6 : 1.4;
          s.vx = Math.cos(ang) * v; s.vy = Math.sin(ang) * v; s.air = .45;
        }
        if (s.air > 0) {
          s.air -= dt;
          const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
          if (!E.blocked(A, Math.floor(nx), Math.floor(s.y)) && !E.isWater(A, Math.floor(nx), Math.floor(s.y))) s.x = nx; else s.vx *= -1;
          if (!E.blocked(A, Math.floor(s.x), Math.floor(ny)) && !E.isWater(A, Math.floor(s.x), Math.floor(ny))) s.y = ny; else s.vy *= -1;
        }
        // a slime bump just pushes you back (no damage)
        here.forEach(f => {
          const dx = f.x - s.x, dy = f.y - s.y, d = Math.hypot(dx, dy);
          if (d < (s.big ? .95 : .7) && s.cd <= 0 && !(f.bumpT > performance.now())) {
            s.cd = 1.2; f.bumpT = performance.now() + 900;
            const k = d || 1;
            emit({ k: 'bump', to: f.pid, fid: f.id, dx: dx / k, dy: dy / k });
            s.vx = -dx / k * 2; s.vy = -dy / k * 2; s.air = .3; s.hop = 1.2;
          }
        });
      });
    });
  }

  // ================================================================== FESTIVAL GAME
  E.startFestival = function (f) {
    const F = E.festivalToday(); if (!F) return;
    E.fest = { id: F.id, t: F.time, items: [], score: 0, by: {}, nid: 1 };
    for (let k = 0; k < F.count; k++) spawnFestItem(F);
    emit({ k: 'festStart', fid: f.id, name: F.name, time: F.time });
  };
  function spawnFestItem(F) {
    const A = getArea('town');
    for (let tries = 0; tries < 80; tries++) {
      const x = 2 + Math.floor(rnd() * (A.w - 4)), y = 3 + Math.floor(rnd() * (A.h - 5));
      if (E.blocked(A, x, y) || E.isWater(A, x, y) || A.bmap[y * A.w + x]) continue;
      E.fest.items.push({ id: E.fest.nid++, x: x + .5, y: y + .5, gold: rnd() < .14, e: F.item, g: F.golden });
      return;
    }
  }
  function updateFest(dt) {
    if (!E.fest) return;
    const F = E.festivalToday();
    if (!F) { E.fest = null; return; }
    E.fest.t -= dt;
    E.activeFarmers().forEach(f => {
      if (f.area !== 'town') return;
      for (let i = E.fest.items.length - 1; i >= 0; i--) {
        const it = E.fest.items[i];
        if (Math.hypot(f.x - it.x, f.y - it.y) < .85) {
          E.fest.items.splice(i, 1);
          const pts = it.gold ? 3 : 1;
          E.fest.score += pts; E.fest.by[f.id] = (E.fest.by[f.id] || 0) + pts;
          emit({ k: 'festGrab', fid: f.id, x: it.x, y: it.y, gold: it.gold, pts });
          spawnFestItem(F);
        }
      }
    });
    if (E.fest.t <= 0) {
      const sc = E.fest.score;
      let medal = -1; F.goals.forEach((g, i) => { if (sc >= g) medal = i; });
      const prev = S().festDone[F.id + S().year] != null ? S().festDone[F.id + S().year] : -1;
      let stars = 0;
      if (medal > prev) { stars = F.prizes[medal] - (prev >= 0 ? F.prizes[prev] : 0); S().festDone[F.id + S().year] = medal; S().stars += stars; }
      emit({ k: 'festEnd', score: sc, medal, stars, by: E.fest.by, goals: F.goals });
      E.fest = null;
    }
  }

  // ================================================================== QUEST BOARD
  E.newRequests = function (n) {
    const s = S();
    for (let k = 0; k < n && s.requests.length < C.maxActiveRequests; k++) {
      const T = pick(PF.REQUESTS);
      let pool = T.pool, items;
      if (Array.isArray(pool)) items = pool;
      else {
        if (pool === 'animal' && !s.animals.length) pool = 'crop';
        if (pool === 'cooked' && s.built.house < 2) pool = 'crop';
        if (pool === 'crop') items = Object.values(PF.CROPS).filter(c => c.shop && c.seasons.includes(s.season)).map(c => c.id);
        if (pool === 'forage') items = PF.FORAGE.filter(f => f.seasons.includes(s.season)).map(f => f.id);
        if (pool === 'fish') items = PF.FISH.filter(f => f.diff <= 3 && f.id !== 'boot' && (f.seasons === 'all' || f.seasons.includes(s.season)) && !f.rain && !f.where.includes('island') && f.where.some(w => w !== 'cave')).map(f => f.id);
        if (pool === 'ore') items = s.mine.deepest >= 10 ? ['copper_ore', 'iron_ore', 'coal', 'stone'] : ['copper_ore', 'coal', 'stone'];
        if (pool === 'wood') items = ['wood', 'stone', 'fiber', 'hardwood'];
        if (pool === 'animal') items = [...new Set(s.animals.map(a => PF.ANIMALS[a.kind].produce))];
        if (pool === 'cooked') items = PF.COOKING.map(r => r.makes);
      }
      items = (items || []).filter(id => PF.ITEMS[id] && !s.requests.some(r => r.item === id));
      if (!items.length) continue;
      const id = pick(items), it = E.item(id);
      const cat = it.cat;
      const range = cat === 'resource' ? [10, 25] : cat === 'ore' ? [3, 8] : cat === 'fish' ? [1, 2] : cat === 'animal' ? [1, 3] : cat === 'forage' ? [1, 3] : [2, 5];
      let n2 = range[0] + Math.floor(rnd() * (range[1] - range[0] + 1));
      if (id === 'hardwood') n2 = 2 + Math.floor(rnd() * 3);
      const reward = Math.round((Math.max(5, it.price) * n2 * 1.8 + 60) / 5) * 5;
      s.requests.push({ npc: T.npc, item: id, n: n2, reward, text: T.text.replace('{n}', n2).replace('{item}', it.name), day: s.dayCount });
    }
  };

  // ================================================================== STORY QUESTS
  function goalValue(g) {
    const s = S();
    if (g.stat) return [(s.stats[g.stat] || 0) - (s.story.base[g.stat] || 0), g.n];
    if (g.have) return [Math.max(...E.activeFarmers().map(f => E.invCount(f, g.have)), 0), g.n];
    if (g.met) return [Object.keys(s.met).length, g.met];
    if (g.mine) return [s.mine.deepest, g.mine];
    if (g.tool) return [Math.max(0, ...s.farmers.map(f => Math.max(...Object.values(f.tools)))) >= g.tool ? 1 : 0, 1];
    if (g.built) return [g.built === 'house2' ? (s.built.house >= 2 ? 1 : 0) : g.built === 'house3' ? (s.built.house >= 3 ? 1 : 0) : (s.built[g.built] ? 1 : 0), 1];
    if (g.animals) return [s.animals.length, g.animals];
    if (g.bundles) return [PF.BUNDLES.filter(b => s.bundles[b.id].done).length, g.bundles];
    if (g.hearts) return [Math.max(...PF.VILLAGERS.map(v => E.heartsOf(v.id))), g.hearts];
    if (g.visited) return [s.visited[g.visited] ? 1 : 0, 1];
    if (g.earned) return [s.earned, g.earned];
    return [0, 1];
  }
  E.storyNow = function () {
    const q = PF.STORY[S().story.i];
    if (!q) return null;
    const [cur, need] = goalValue(q.goal);
    return { q, cur: Math.min(cur, need), need };
  };
  function checkStory() {
    const s = S();
    for (let guard = 0; guard < 3; guard++) {
      const now = E.storyNow(); if (!now || now.cur < now.need) return;
      const R = now.q.reward || {};
      if (R.money) { s.money += R.money; }
      const f = E.activeFarmers()[0];
      if (f) (R.items || []).forEach(([id, n]) => invAdd(f, id, n));
      emit({ k: 'quest', id: now.q.id, text: now.q.text, icon: now.q.icon, money: R.money || 0, items: R.items || [], to2: f ? f.id : null });
      s.story.i++; s.story.base = Object.assign({}, s.stats);
      E.dirty = true;
    }
  }

  // ================================================================== TICK
  let storyT = 0, hourMark = -1;
  E.paused = false;
  E.update = function (dt) {
    const s = S();
    if (!s || E.summary || E.paused) return;
    const act = E.activeFarmers();
    const allBusy = act.length > 0 && act.every(f => f.sleeping || f.busy);
    if (!allBusy && !E.fest) s.time += dt * 60 / E.secPerHour();
    const h = Math.floor(s.time / 60);
    if (h !== hourMark) { hourMark = h; E.dirty = true; if (h === 9 && E.festivalToday()) emit({ k: 'toast', text: `${E.festivalToday().icon} The ${E.festivalToday().name} is on in town! Talk to Mayor Odette.` }); if (h === 24) emit({ k: 'toast', text: '🌙 It\'s midnight! Time to head home to bed soon.' }); }
    updateNpcs(dt); updateAnimals(dt); updatePet(dt); updateSlimes(dt); updateFest(dt);
    storyT += dt; if (storyT > .5) { storyT = 0; checkStory(); }
    if (act.length && act.every(f => f.sleeping)) E.endDay(false);
    else if (s.time >= C.dayEndHour * 60) E.endDay(true);
  };

  // ================================================================== OVERNIGHT
  function rollWeather(season, day) {
    if (PF.FESTIVALS.some(f => f.season === season && f.day === day)) return 'sun';
    if (season === 0 && day === 1) return 'sun';
    const ch = PF.WEATHER.chances[season], total = Object.values(ch).reduce((a, b) => a + b, 0);
    let r = rnd() * total;
    for (const k in ch) { r -= ch[k]; if (r <= 0) return k; }
    return 'sun';
  }
  function freeTile(A, test) {
    for (let tries = 0; tries < 60; tries++) {
      const x = 1 + Math.floor(rnd() * (A.w - 2)), y = 1 + Math.floor(rnd() * (A.h - 2));
      if (A.bmap[y * A.w + x] || E.blocked(A, x, y) || E.isWater(A, x, y)) continue;
      const c = E.cell(A, x, y); if (c) continue;
      const ch = E.terr(A, x, y);
      if (test && !test(ch, x, y)) continue;
      if (ch === ':' || ch === '=' || ch === 'b' || ch === 'f' || ch === '%') continue;
      return [x, y];
    }
    return null;
  }
  function nearWarp(A, x, y) { return (A.def.warps || []).some(w => x >= w.x - 2 && x < w.x + w.w + 2 && y >= w.y - 2 && y < w.y + w.h + 2); }

  E.endDay = function (passedOut) {
    const s = S();
    if (E.fest) E.fest = null;
    // ---- shipping money
    const byF = {}; let total = 0;
    s.ship.forEach(it => {
      const v = (it.v != null ? it.v : E.item(it.id).price) * it.n;
      const r = byF[it.by] || (byF[it.by] = { items: {}, total: 0 });
      const key = it.id + (it.of ? ':' + it.of : '');
      r.items[key] = r.items[key] || { id: it.id, of: it.of, n: 0, value: 0 };
      r.items[key].n += it.n; r.items[key].value += v;
      r.total += v; total += v;
    });
    const shippers = Object.keys(byF).length;
    const bonus = shippers > 1 ? Math.round(total * C.familyShipBonus * (shippers - 1)) : 0;
    s.money += total + bonus; s.earned += total + bonus;
    const sum = {
      day: s.day, season: s.season, year: s.year, passedOut,
      ship: s.farmers.filter(f => byF[f.id] || f.online).map(f => ({ id: f.id, name: f.name, avatar: f.avatar, color: f.color, items: byF[f.id] ? Object.values(byF[f.id].items) : [], total: byF[f.id] ? byF[f.id].total : 0, today: Object.assign({}, f.today) })),
      total, bonus, shippers,
    };
    s.ship = [];

    // ---- the date
    s.dayCount++; s.day++;
    let newSeason = false;
    if (s.day > C.daysPerSeason) { s.day = 1; s.season++; newSeason = true; if (s.season > 3) { s.season = 0; s.year++; } }
    s.weather = s.tomorrow || rollWeather(s.season, s.day);
    if (PF.FESTIVALS.some(f => f.season === s.season && f.day === s.day)) s.weather = 'sun';
    if (s.season === 3 && s.weather === 'rain') s.weather = 'snow';
    if (s.season !== 3 && s.weather === 'snow') s.weather = 'rain';
    let ns = s.season, nd = s.day + 1; if (nd > C.daysPerSeason) { nd = 1; ns = (ns + 1) % 4; }
    s.tomorrow = rollWeather(ns, nd);
    const wet = E.raining();

    // ---- the world overnight
    const seasonOk = (cr) => cr.seasons.includes(s.season);
    E.areaIdsPersistent().forEach(id => {
      const A = getArea(id); const cells = A.cells;
      const scare = [], spr = [];
      cells.forEach((c, i) => { if (c && c.o && c.o.t === 'place') { const it = E.item(c.o.id); if (it.place === 'scarecrow') scare.push(i); if (it.place === 'sprinkler') spr.push([i, it.r]); } });
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i]; if (!c) continue;
        const x = i % A.w, y = (i / A.w) | 0;
        const gh = E.inGreenhouse(A, x, y);
        if (c.c) {
          const cr = PF.CROPS[c.c.id];
          if (newSeason && !gh && !seasonOk(cr) && !c.c.ready) {
            delete c.c; c.o = { t: 'drop', id: cr.id + '_seed', n: 1, sleepy: 1 };
          } else if ((c.w || gh) && !c.c.ready) {
            c.c.age += 1;
            if (c.f && rnd() < .33) c.c.age += 1;
            if (scare.some(j => Math.abs(j % A.w - x) <= 4 && Math.abs(((j / A.w) | 0) - y) <= 4) && rnd() < .2) c.c.age += 1;
            if (c.c.age >= cr.days) { c.c.age = cr.days; c.c.ready = 1; }
          }
        }
        c.w = 0;
        const o = c.o;
        if (o && o.t === 'place') {
          if (o.in && o.pending) { o.out = o.pending; delete o.pending; delete o.in; }
          const M = PF.MACHINES[o.id];
          if (M && M.auto && s.season !== M.auto.notSeason && !o.out) { o.days = (o.days || 0) + 1; if (o.days >= M.auto.every) { o.out = { id: M.auto.id, n: 1 }; o.days = 0; } }
        }
        if (o && o.t === 'stump' && A.def.regrowTrees) { o.d = (o.d || 0) + 1; if (o.d >= 5) c.o = { t: 'tree', v: o.v || 'oak', g: 0, hp: 1, age: 0 }; }
        else if (o && o.t === 'tree' && o.g < 2) { o.age = (o.age || 0) + 1; if (o.age >= 3) { o.g++; o.age = 0; o.hp = o.g === 2 ? 5 : 2; } }
        if (!c.s && !c.c && !c.o && !c.p && !c.f) cells[i] = null;
      }
      // sprinklers, rain, greenhouse
      spr.forEach(([i, r]) => {
        const x0 = i % A.w, y0 = (i / A.w) | 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue;
          const ok = r === 1 ? Math.abs(dx) + Math.abs(dy) === 1 : r === 2 ? Math.abs(dx) <= 1 && Math.abs(dy) <= 1 : true;
          if (!ok) continue;
          const c = E.cell(A, x0 + dx, y0 + dy); if (c && c.s) c.w = 1;
        }
      });
      cells.forEach((c, i) => {
        if (!c || !c.s) return;
        const x = i % A.w, y = (i / A.w) | 0;
        if (E.inGreenhouse(A, x, y) || (wet && A.def.outdoor)) c.w = 1;
      });
      // new forage & a little new mess
      const fcount = PF.FORAGE_SPAWNS[id] || 0;
      const existing = cells.filter(c => c && c.o && c.o.t === 'forage').length;
      const choices = PF.FORAGE.filter(f => f.areas.includes(id) && f.seasons.includes(s.season));
      for (let k = 0; k < fcount && existing + k < fcount * 2.5 && choices.length; k++) {
        const t = freeTile(A, (ch, x, y) => !nearWarp(A, x, y) && !E.inGreenhouse(A, x, y));
        if (t) A.cells[t[1] * A.w + t[0]] = { o: { t: 'forage', id: pick(choices).id } };
      }
      const D = A.def.debris;
      if (D) {
        const total2 = cells.filter(c => c && c.o && ['weeds', 'stone', 'twig'].includes(c.o.t)).length;
        if (total2 < 70) {
          const inReg = (ch, x, y) => x >= D.region[0] && y >= D.region[1] && x <= D.region[2] && y <= D.region[3] && (ch === '.' || ch === ',') && !nearWarp(A, x, y);
          [['weeds', D.weeds || 0], ['stone', D.stones || 0], ['twig', D.twigs || 0]].forEach(([t, n]) => {
            for (let k = 0; k < n; k++) { const p = freeTile(A, inReg); if (p) A.cells[p[1] * A.w + p[0]] = { o: { t } }; }
          });
        }
      }
      if (A.def.regrowTrees && rnd() < .5) {
        const p = freeTile(A, (ch, x, y) => (ch === '.' || ch === ',') && !nearWarp(A, x, y));
        if (p && Math.abs(p[0] - 21.5) > 2.5) A.cells[p[1] * A.w + p[0]] = { o: { t: 'tree', v: rnd() < .5 ? 'oak' : 'pine', g: 0, hp: 1, age: 0 } };
      }
      A.version++;
    });

    // ---- animals, pet, friends
    s.animals.forEach(an => {
      const D = PF.ANIMALS[an.kind];
      an.days = (an.days || 0) + 1;
      if (!an.produce && an.days >= D.every && !(D.notWinter && s.season === 3)) { an.produce = D.produce; an.days = 0; }
      an.petted = false;
    });
    const p = s.pet;
    if (p.hearts >= 1 && !p.found && rnd() < .35) { const ch = PF.FORAGE.filter(f => f.seasons.includes(s.season) && f.areas.includes('forest')); if (ch.length) p.found = pick(ch).id; }
    p.petted = false;
    Object.values(s.friends).forEach(fr => { fr.talked = {}; fr.gifted = {}; });
    E.newRequests(1);

    // ---- farmers wake up at home
    const wake = PF.AREAS.farm.wake;
    s.farmers.forEach((f, i) => {
      f.energy = E.maxEnergy();
      f.area = 'farm'; f.x = wake.x + (i % 4) * .7 - 1; f.y = wake.y + .2; f.dir = 2;
      f.sleeping = false; f.fishing = null; f.today = {};
    });
    stat(s.farmers[0] || { stats: {}, today: {} }, 'days');

    // ---- the mine resets every day
    Object.keys(E.areas).forEach(id => { if (id.startsWith('mine')) { delete E.areas[id]; delete s.world[id]; } });
    E.slimes = {};
    s.time = C.dayStartHour * 60;
    E.initNpcs();

    sum.next = { day: s.day, season: s.season, year: s.year, weather: s.weather, newSeason };
    sum.festival = E.festivalToday() ? { name: E.festivalToday().name, icon: E.festivalToday().icon } : null;
    sum.birthdays = PF.VILLAGERS.filter(v => E.isBirthday(v)).map(v => v.name);
    sum.money = s.money;
    E.summary = sum;
    E.dirty = true;
    emit({ k: 'wake' });
    if (E.onDayEnd) E.onDayEnd(sum);
  };

  // ================================================================== ENTITIES (for drawing)
  E.hostEntities = function (areaId) {
    const out = [];
    E.npcs.forEach(n => { if (n.area === areaId && !n.hidden) out.push({ kind: 'npc', id: n.id, x: n.x, y: n.y, dir: n.dir, moving: n.moving }); });
    const s = S();
    s.animals.forEach(a => { if (a.area === areaId && !a.hidden) out.push({ kind: 'animal', id: a.id, ak: a.kind, x: a.x, y: a.y, dir: a.dir || 1, moving: a.moving, produce: !!a.produce }); });
    if (s.pet.area === areaId) out.push({ kind: 'pet', id: 'pet', x: s.pet.x, y: s.pet.y, dir: s.pet.dir || 1, moving: s.pet.moving });
    (E.slimes[areaId] || []).forEach(sl => out.push({ kind: 'slime', id: sl.id, x: sl.x, y: sl.y, air: sl.air > 0 ? sl.air : 0, color: sl.color, big: sl.big }));
    if (E.fest && areaId === 'town') E.fest.items.forEach(it => out.push({ kind: 'fest', id: 'fi' + it.id, x: it.x, y: it.y, gold: it.gold, e: it.e, g: it.g }));
    return out;
  };
  E.entities = areaId => (E.isAuth() ? E.hostEntities(areaId) : PF.Sync.entities(areaId));

  // ================================================================== SAVE FORMAT
  const RUNTIME_F = ['pid', 'device', 'online', 'sleeping', 'busy', 'fishing', 'lastHarvest', 'bumpT', 'isNew', 'moving', 'local'];
  E.serialize = function () {
    const s = S();
    const out = JSON.parse(JSON.stringify(Object.assign({}, s, { world: {} })));
    out.farmers.forEach(f => RUNTIME_F.forEach(k => delete f[k]));
    out.animals.forEach(a => { delete a.t; delete a.tx; delete a.ty; delete a.moving; delete a.hidden; });
    ['t', 'wx', 'wy', 'sit', 'moving'].forEach(k => delete out.pet[k]);
    E.areaIdsPersistent().forEach(id => {
      const W = s.world[id]; if (!W) return;
      const cells = {};
      W.cells.forEach((c, i) => { if (c) cells[i] = c; });
      out.world[id] = { cells: JSON.parse(JSON.stringify(cells)), seeded: 1 };
    });
    return out;
  };
  // turn saved data back into a live state (after migrations in save.js)
  E.load = function (data) {
    const st = JSON.parse(JSON.stringify(data));
    E.reset();
    Object.keys(st.world || {}).forEach(id => {
      const def = PF.AREAS[id]; if (!def) { delete st.world[id]; return; }
      const w = Math.max(...def.map.map(r => r.length)), h = def.map.length;
      const arr = new Array(w * h).fill(null);
      const cells = st.world[id].cells || {};
      Object.keys(cells).forEach(k => { if (+k < arr.length) arr[+k] = cells[k]; });
      st.world[id] = { cells: arr, seeded: 1 };
    });
    E.normalize(st);
    E.areaIdsPersistent().forEach(id => getArea(id));
    return st;
  };
  E.reset = function () {
    E.areas = {}; E.slimes = {}; E.fest = null; E.summary = null; E.diffs = []; E.events = []; E.paused = false; E.npcs = [];
  };

  // ================================================================== ONLINE MIRROR HELPERS
  E.publicState = function () {
    const s = S();
    const o = {};
    for (const k in s) if (k !== 'world') o[k] = s[k];
    const out = JSON.parse(JSON.stringify(o));
    out.farmers.forEach(f => { delete f.local; delete f.bumpT; delete f.lastHarvest; });
    return out;
  };
  // client: replace our state from a host message
  E.setMirror = function (st) {
    E.reset();
    const world = st.world; st.world = {};
    Object.keys(world || {}).forEach(id => { st.world[id] = { cells: world[id].cells, seeded: 1 }; });
    E.normalize(st);
    E.areaIdsPersistent().forEach(id => getArea(id));
  };
  E.fullWorld = function () {
    const s = S(), out = {};
    Object.keys(s.world).forEach(id => { out[id] = { cells: s.world[id].cells }; });
    return out;
  };
})();
