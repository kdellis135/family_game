/*
 * PUDDLEWICK FARM: plain-words explanations for players.
 *   - what an item is and what you can do with it (slot tooltips, the "Holding" card)
 *   - what is on a tile and what pressing USE / TALK would do there right now (tile labels)
 * Read-only: nothing here changes the game. It mirrors the rules in engine-actions.js,
 * so if you change what a tool does there, change the words here too.
 * Works the same on the host and on online clients (it only reads the mirrored state).
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E;
  const Info = PF.Info = {};
  const I = () => E._int;

  // what each toolbelt tool does, in kid words
  Info.TOOL = {
    hoe:     { e: '🟫', name: 'Hoe',          verb: 'Dig the soil',        does: 'Digs grass into soil for seeds' },
    can:     { e: '💧', name: 'Watering Can', verb: 'Water it',            does: 'Waters dug soil and crops' },
    axe:     { e: '🪓', name: 'Axe',          verb: 'Chop it',             does: 'Chops trees, stumps and twigs' },
    pick:    { e: '⛏️', name: 'Pickaxe',      verb: 'Break it',            does: 'Breaks rocks and stones' },
    scythe:  { e: '🌿', name: 'Scythe',       verb: 'Cut the weeds',       does: 'Cuts weeds (gives fiber)' },
    rod:     { e: '🎣', name: 'Fishing Rod',  verb: 'Go fishing',          does: 'Catches fish in water' },
    wand:    { e: '✨', name: 'Boop Wand',    verb: 'Boop the slime',      does: 'Boops friendly slimes' },
    harvest: { e: '🧺', name: 'Hands',        verb: 'Pick it!',            does: 'Picks ripe crops' },
    grab:    { e: '✋', name: 'Hands',        verb: 'Pick it up',          does: 'Picks things up' },
    lift:    { e: '🫴', name: 'Hands',        verb: 'Pick it back up',     does: 'Picks up things you placed' },
  };
  Info.toolImg = function (tool, f) {
    const SP = PF.SP;
    if (PF.TOOLS[tool]) return SP.tool(tool, f && f.tools ? f.tools[tool] || 0 : 0, 48);
    const T = Info.TOOL[tool];
    return T ? SP.emoji(T.e, 48) : null;
  };

  const CAT_LABEL = { seed: 'Seeds', crop: 'Crop', fish: 'Fish', forage: 'Found in nature', animal: 'Animal goodie', artisan: 'Homemade goodie', gem: 'Gem',
    ore: 'Ore', resource: 'Material', food: 'Food', hat: 'Hat', craft: 'Crafted thing', decor: 'Decoration', tool: 'Tools', misc: 'Thing' };
  const SELLABLE = { crop: 1, fish: 1, forage: 1, animal: 1, artisan: 1, gem: 1, ore: 1, resource: 1, misc: 1 };

  // ------------------------------------------------------------------ items
  // { name, icon id, cat label, desc, n, value, uses: [ 'emoji text', ... ] }
  Info.item = function (st) {
    if (!st) return null;
    const it = E.item(st.id);
    const uses = [];
    const v = E.stackValue(st);
    if (it.id === 'toolbelt') {
      uses.push('🟫 Digs grass', '💧 Waters soil', '🪓 Chops trees', '⛏️ Breaks rocks', '🌿 Cuts weeds', '🎣 Fishes in water');
    } else if (it.cat === 'seed') {
      const cr = PF.CROPS[it.crop];
      uses.push('🌱 USE on dug soil (or grass on your farm) to plant');
      if (cr) uses.push(`${cr.icon} Grows in ${cr.seasons.map(s => PF.SEASONS[s].icon + ' ' + PF.SEASONS[s].name).join(' & ')}`, `💧 Water it every day · ripe in ${cr.days} days`);
    } else if (it.cat === 'food') {
      uses.push(`😋 USE to eat it: ⚡ +${it.energy || 0} energy`);
    } else if (it.cat === 'hat') {
      uses.push('🎩 USE to wear it');
    } else if (it.place === 'fertilizer') {
      uses.push('✨ USE on dug soil: crops there grow faster');
    } else if (it.place) {
      uses.push(it.place === 'path' ? '🏡 USE on your farm to lay it down' : '🏡 USE on your farm to put it down');
      if (PF.MACHINES[it.id]) uses.push('🫙 Then TALK to it while holding something to put in');
      if (it.place === 'chest') uses.push('📦 TALK to it to store things');
    }
    if (SELLABLE[it.cat] && v > 0) uses.push(`📦 Sell at the shipping bin: 💰 ${v} each`);
    if (it.cat === 'crop' && (it.kind === 'fruit' || it.kind === 'veg')) uses.push('🫙 Preserves Jar makes it worth more');
    if (it.cat === 'ore') uses.push('⚒️ Upgrade tools at Anvil & Ember');
    if (it.cat === 'resource' || it.cat === 'ore') uses.push('🛠️ Crafting & building (🎒 backpack → Craft)');
    if (it.id !== 'toolbelt' && !['seed', 'craft', 'decor'].includes(it.cat)) uses.push('🎁 Gift it: hold it and TALK to a villager');
    return { id: st.id, name: E.stackName(st), cat: CAT_LABEL[it.cat] || '', desc: it.desc || '', n: st.n || 1, value: v, uses };
  };

  // HTML for a tooltip / info card. o = Info.item(...)
  Info.itemHTML = function (st, opts = {}) {
    const o = Info.item(st); if (!o) return '';
    const esc = PF.UI ? PF.UI.esc : s => s;
    const ic = `<img class="ic big" src="${PF.SP.iconURL(o.id)}" alt="">`;
    return `<div class="tt-head">${ic}<div><b>${esc(o.name)}</b>${o.n > 1 ? ` <span class="tt-n">×${o.n}</span>` : ''}<small>${esc(o.cat)}</small></div></div>
      ${o.desc && o.id !== 'toolbelt' ? `<p class="tt-desc">${esc(o.desc)}</p>` : ''}
      <ul class="tt-uses">${o.uses.slice(0, opts.max || 5).map(u => `<li>${esc(u)}</li>`).join('')}</ul>
      ${opts.foot ? `<p class="tt-foot">${opts.foot}</p>` : ''}`;
  };

  // ------------------------------------------------------------------ what USE would do with the held thing
  // returns { tool, verb, img?, ok, warn, fallback }   (tool = toolbelt tool name or 'item')
  function toolbeltUse(f, A, x, y) {
    const tool = E.pickTool(f, A, x, y);
    if (!tool) return null;
    const c = E.cell(A, x, y), o = c && c.o, T = Info.TOOL[tool];
    const r = { tool, e: T.e, name: T.name, verb: T.verb, ok: true };
    if (tool === 'axe' && o && o.t === 'log' && f.tools.axe < 1) { r.ok = false; r.warn = '🪓 Needs a Copper Axe (Anvil & Ember)'; }
    if (tool === 'pick' && o && o.t === 'boulder' && f.tools.pick < 1) { r.ok = false; r.warn = '⛏️ Needs a Copper Pickaxe (Anvil & Ember)'; }
    if (tool === 'harvest' && c && c.c) { const cr = PF.CROPS[c.c.id]; if (cr) r.verb = `Pick the ${cr.name}!`; }
    if (tool === 'grab' && o && (o.t === 'forage' || o.t === 'drop')) r.verb = `Pick up ${E.item(o.id).name}`;
    if (tool === 'grab' && o && o.t === 'ladder') r.verb = 'Climb down';
    if (tool === 'grab' && o && o.t === 'up') r.verb = 'Climb up and leave';
    if (tool === 'grab' && o && o.t === 'treasure') r.verb = 'Open the treasure!';
    if (tool === 'lift' && o) {
      if (o.in || o.out) return null;                                 // busy machine: TALK collects
      if (o.inv && o.inv.some(q => q)) { r.ok = false; r.warn = '📦 Empty the chest to pick it up'; }
      r.verb = `Pick up the ${E.item(o.id).name}`;
    }
    return r;
  }
  Info.toolbeltUse = toolbeltUse;

  Info.use = function (f, A, x, y, slot) {
    const st = f.inv[slot], it = st && E.item(st.id);
    const tb = () => toolbeltUse(f, A, x, y);
    if (!it || it.id === 'toolbelt') return tb();
    const c = E.cell(A, x, y);
    const name = it.name;
    const item = (verb, ok = true, warn) => ({ tool: 'item', id: it.id, verb, ok, warn });
    const blocked = (warn) => { const t = tb(); return Object.assign(item(null, false, warn), { better: t && t.ok ? t : null }); };
    if (it.cat === 'seed') {
      if (c && c.c && c.c.ready) return tb();
      const soil = (c && c.s && !c.c && !c.o) || (!(c && c.s) && E.tillable(A, x, y));
      if (!soil) return blocked('🟫 Seeds go on dug soil');
      const cr = PF.CROPS[it.crop];
      if (cr && !cr.seasons.includes(E.S.season) && !E.inGreenhouse(A, x, y)) return item(null, false, `${cr.icon} ${cr.name} won't grow in ${PF.SEASONS[E.S.season].name}`);
      return item(`Plant ${name}`);
    }
    if (it.place === 'fertilizer') return c && c.s && !c.f ? item('Sprinkle Grow Powder') : blocked('✨ Grow Powder goes on dug soil');
    if (it.cat === 'food') return Object.assign(item(`Eat it (⚡ +${it.energy || 0})`), { better: (t => t && t.ok ? t : null)(tb()) });
    if (it.cat === 'hat') return item('Wear it');
    const b = E.buildingAt(A, x, y);
    if (it.place) {
      if (b && b.type === 'bin') return tb();
      if (c && c.o && c.o.t === 'place') return tb();
      const pl = I().placeable;
      if (it.place === 'path') {
        if (!A.def.placeable || E.blocked(A, x, y) || A.bmap[y * A.w + x] || (c && (c.s || c.o || c.p))) return blocked(A.def.placeable ? '🚫 Can\'t put it here' : '🏡 Put it on your farm');
        return item(`Lay down ${name}`);
      }
      if (!pl(A, x, y) || (c && c.s && it.place !== 'sprinkler' && it.place !== 'scarecrow')) return blocked(A.def.placeable ? '🚫 Can\'t put it here' : '🏡 Put it on your farm');
      return item(`Put the ${name} here`);
    }
    if (b && b.type === 'bin') return E.stackValue(st) > 0 ? item(`Sell ${st.n > 1 ? 'one ' : ''}${name} (💰 ${E.stackValue(st)})`) : item(null, false, '🚫 This can\'t be sold');
    if (c && c.o && c.o.t === 'place' && PF.MACHINES[c.o.id]) {
      const M = PF.MACHINES[c.o.id];
      if (c.o.out) return item('Collect what it made');
      if (!M.auto && !c.o.in && M.accepts(it)) return item(`Put ${name} in`);
    }
    return tb();
  };

  // ------------------------------------------------------------------ what TALK would do (only the things worth saying)
  function talkThing(f, A, x, y) {
    const b = E.buildingAt(A, x, y);
    if (b) return buildingInfo(f, A, b);
    return null;
  }
  function buildingInfo(f, A, b) {
    const S = E.S, T = b.T;
    const r = (e, title, status, talk, warn) => ({ e, title, status, talk, warn, building: b });
    switch (T.spot) {
      case 'house': return r('🏡', 'Your house', 'Sleep · cook · family box', 'Go inside');
      case 'bin': {
        const st = f.inv[f.sel];
        if (st && f.sel > 0 && E.stackValue(st) > 0) return r('📦', 'Shipping bin', 'Money comes in the morning', `Sell ${E.stackName(st)} ×${st.n} (💰 ${E.stackValue(st) * st.n})`);
        return r('📦', 'Shipping bin', 'Sell crops, fish & goodies. Money comes in the morning', 'Open the bin');
      }
      case 'mail': return r('📬', 'Mailbox', 'Letters and tips', 'Read the mail');
      case 'greenhouse': return S.built.greenhouse ? r('🪴', 'Greenhouse', 'Crops grow here in every season') : r('🪴', 'Old greenhouse', 'Wren at Timber Top can fix it', 'Look');
      case 'animals': return S.built[b.type] ? r(b.type === 'coop' ? '🐔' : '🐄', b.type === 'coop' ? 'Chicken coop' : 'Barn', 'Your animals live here', 'See your animals') : r('🔨', b.type === 'coop' ? 'Spot for a coop' : 'Spot for a barn', 'Wren at Timber Top can build it', 'Look');
      case 'shop': {
        const sh = PF.SHOPS[b.shop]; if (!sh) return null;
        const V = PF.VILLAGERS.find(v => v.id === sh.owner);
        const h = E.hour(), open = h >= sh.hours[0] && h < sh.hours[1];
        return r(sh.icon, sh.name, `${V ? V.name + "'s shop · " : ''}open ${sh.hours[0]}:00 to ${sh.hours[1]}:00`, open ? 'Go shopping' : null, open ? null : `🌙 Closed now. Opens at ${sh.hours[0]}:00`);
      }
      case 'hall': return r('🏛️', 'Town Hall', 'Light the town lanterns with gifts', 'Go inside');
      case 'board': return r('📋', 'Quest board', `${S.requests.length} request${S.requests.length === 1 ? '' : 's'} today`, 'Read the requests');
      case 'fountain': return r('⛲', 'Fountain', 'Lights up when all lanterns shine', 'Look');
      case 'home': { const V = PF.VILLAGERS.find(v => v.id === b.owner); return r('🏠', V ? `${V.name}'s house` : 'A cozy house', '', 'Knock'); }
      case 'lantern': { const B = PF.BUNDLES[b.n]; const on = B && S.bundles[B.id] && S.bundles[B.id].done; return r('🏮', on ? 'Lantern (glowing!)' : 'Dark lantern', on ? '' : `Finish the ${B ? B.name : ''} at the Town Hall`); }
      case 'mine': return r('⛏️', 'Glitter Caves', 'Rocks, ore, gems and friendly slimes', 'Go into the caves');
      case 'bridge': return S.unlocked.island ? null : r('🌉', 'Broken bridge', 'Light all 5 town lanterns to fix it', 'Look');
      case 'treasure': return r('🧰', 'Treasure chest', S.unlocked.islandChest ? 'Empty' : 'Something shiny inside!', S.unlocked.islandChest ? null : 'Open it!');
    }
    return null;
  }
  Info.building = buildingInfo;

  // a villager, the pet or an animal right in front of the farmer
  function creatureNear(f, A, x, y) {
    const cx = x + .5, cy = y + .5;
    let best = null, bd = 1.05;
    E.entities(A.id).forEach(e => {
      if (e.kind !== 'npc' && e.kind !== 'pet' && e.kind !== 'animal') return;
      const d = Math.hypot(e.x - cx, e.y - (cy + .2));
      if (d < bd) { bd = d; best = e; }
    });
    if (!best) return null;
    const S = E.S;
    if (best.kind === 'npc') {
      const V = PF.VILLAGERS.find(v => v.id === best.id); if (!V) return null;
      const st = f.inv[f.sel], gift = st && f.sel > 0 ? E.stackName(st) : null;
      const bd2 = E.isBirthday && E.isBirthday(V);
      return { e: V.face, title: V.name, status: V.title + (bd2 ? ' · 🎂 Birthday today!' : ''), talk: gift ? `Talk (and give ${gift} 🎁)` : 'Say hello 👋', creature: 1 };
    }
    if (best.kind === 'pet') return { e: PF.PETS[S.pet.kind].emoji, title: S.pet.name, status: S.pet.petted ? 'Happy today 💕' : 'Wants a pet!', talk: S.pet.petted ? null : 'Pet them 💕', creature: 1 };
    const a = S.animals.find(q => q.id === best.id), D = PF.ANIMALS[best.ak || (a && a.kind)];
    if (!D) return null;
    const goodie = best.produce || (a && a.produce);
    return { e: D.emoji, title: a ? `${a.name} the ${D.name}` : D.name, status: goodie ? `Has ${E.item(D.produce).name} for you!` : a && a.petted ? 'Happy today 💕' : 'Wants a pet!', talk: goodie ? `Collect the ${E.item(D.produce).name}` : a && a.petted ? null : 'Pet it 💕', creature: 1 };
  }

  // ------------------------------------------------------------------ the tile in front of the farmer
  // returns null (nothing worth saying) or
  //   { e, title, status, statusCol, use: {verb, e, ok, warn, better}, talk, warn, plain }
  Info.tile = function (f, A, x, y, slot) {
    if (!A || x < 0 || y < 0 || x >= A.w || y >= A.h) return null;
    const S = E.S;
    const cr = creatureNear(f, A, x, y);
    if (cr) return cr;
    const bi = talkThing(f, A, x, y);
    const u = Info.use(f, A, x, y, slot);
    const out = { use: u };
    const c = E.cell(A, x, y), o = c && c.o;
    if (bi) Object.assign(out, bi);
    else if (o) {
      const t = o.t;
      if (t === 'tree') {
        Object.assign(out, o.g === 0 ? { e: '🌱', title: 'Little tree', status: 'Growing. Chop it for 1 wood' } : { e: '🌳', title: o.g === 1 ? 'Young tree' : 'Tree', status: 'Chop it for wood 🪵' });
      } else if (t === 'stump') Object.assign(out, { e: '🪵', title: 'Tree stump', status: 'Chop it for wood' });
      else if (t === 'log') Object.assign(out, { e: '🪵', title: 'Big log', status: f.tools.axe >= 1 ? 'Chop it for hardwood' : 'Needs a Copper Axe' });
      else if (t === 'twig') Object.assign(out, { e: '🪵', title: 'Twig', status: 'Chop it for wood' });
      else if (t === 'boulder') Object.assign(out, { e: '🪨', title: 'Boulder', status: f.tools.pick >= 1 ? 'Break it for lots of stone' : 'Needs a Copper Pickaxe' });
      else if (t === 'stone') Object.assign(out, { e: '🪨', title: 'Small stone', status: 'Break it for stone' });
      else if (t === 'rock') {
        const d = o.drop && o.drop !== 'stone' ? E.item(o.drop).name : null;
        Object.assign(out, { e: '🪨', title: d ? `Rock with ${d}` : 'Rock', status: o.ladder ? 'Something is hidden under it…' : 'Break it with the Pickaxe' });
      } else if (t === 'weeds') Object.assign(out, { e: '🌿', title: 'Weeds', status: 'Cut them for fiber' });
      else if (t === 'forage' || t === 'drop') Object.assign(out, { img: o.id, title: E.item(o.id).name, status: o.sleepy ? 'Sleepy seeds: pick them back up' : 'Free goodie! Pick it up' });
      else if (t === 'ladder') Object.assign(out, { e: '🪜', title: 'Ladder down', status: `Go to floor ${A.mine + 1}` });
      else if (t === 'up') Object.assign(out, { e: '⬆️', title: 'Ladder up', status: 'Back to the forest' });
      else if (t === 'treasure') Object.assign(out, { e: '🎁', title: 'Treasure chest!', status: 'Something shiny inside!' });
      else if (t === 'place') {
        const it = E.item(o.id), M = PF.MACHINES[o.id];
        out.img = o.id; out.title = it.name;
        if (o.id === 'chest') { out.status = 'Stores things for everyone'; out.talk = 'Open the chest'; }
        else if (M) {
          if (o.out) { out.status = `✨ ${E.item(o.out.id).name} is ready!`; out.statusCol = '#2e7d32'; out.talk = 'Collect it'; }
          else if (M.auto) out.status = `Makes ${E.item(M.auto.id).name} every ${M.auto.every} days`;
          else if (o.in) out.status = '⏳ Working… ready tomorrow';
          else { out.status = 'Empty: hold something and TALK to fill it'; out.talk = 'Put something in'; }
        } else if (it.place === 'sprinkler') out.status = 'Waters crops around it every morning';
        else if (it.place === 'scarecrow') out.status = 'Crops nearby are happy';
        else if (it.place === 'lamp') out.status = 'Glows at night';
        else out.status = 'Decoration';
      }
    } else if (c && c.c) {
      const crop = PF.CROPS[c.c.id];
      if (crop) {
        out.e = crop.icon; out.title = crop.name;
        if (c.c.ready) { out.status = '🧺 Ready to pick!'; out.statusCol = '#2e7d32'; }
        else {
          const dayN = Math.min(crop.days, c.c.age + 1);
          out.status = `Day ${dayN} of ${crop.days}` + (c.w ? ' · watered ✓' : ' · needs water 💧');
          out.statusCol = c.w ? '#2e7d32' : '#1f6fc2';
          if (c.w) out.status += ` · ${Math.max(1, crop.days - c.c.age)} more day${crop.days - c.c.age > 1 ? 's' : ''}`;
          if (!crop.seasons.includes(S.season) && !E.inGreenhouse(A, x, y)) { out.status = `💤 Out of season`; out.statusCol = '#c0392b'; }
        }
      }
    } else if (c && c.s) {
      out.e = '🟫'; out.title = c.w ? 'Watered soil' : 'Dug soil';
      out.status = c.w ? 'Ready for seeds 🌱' : 'Dry. Water it, then plant seeds';
      out.statusCol = c.w ? '#2e7d32' : '#8a5a2b';
      if (c.f) out.status += ' · ✨ grow powder';
      if (u && u.tool === 'item' && u.ok) { /* planting: fine */ }
      else if (c.w && !(u && u.ok)) out.hint = '🌱 Pick seeds in your hotbar to plant';
    } else if (c && c.p) {
      out.img = c.p; out.title = E.item(c.p).name; out.status = 'Pickaxe picks it back up';
    } else if (E.isWater(A, x, y)) {
      out.e = '🌊'; out.title = 'Water'; out.status = 'Fish here! 🐟';
    } else if (E.tillable(A, x, y)) {
      out.e = '🌱'; out.title = 'Grass'; out.status = 'Dig it to make soil for seeds'; out.plain = true;
    } else if (!u) return null;
    if (!out.title && u) { out.e = u.e; out.title = u.verb; }
    // the "wrong thing in your hand" hint
    if (u && u.tool === 'item' && !u.ok && u.better) out.switchTo = u.better;
    else if (u && u.tool === 'item' && u.ok && u.better && f.inv[slot] && E.item(f.inv[slot].id).cat === 'food') out.switchTo = u.better;
    return out;
  };
})();
