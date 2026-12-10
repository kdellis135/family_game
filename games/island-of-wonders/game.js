/*
 * ISLAND OF WONDERS v2 — GAME ENGINE (runs ONLY on the host, or on the single computer in local mode)
 * ================================================================================================
 * The engine is one long async story:  round start → every player's turn → mini-game (or boss) → repeat.
 * Whenever it needs a decision it calls `ask({...})`, which puts a prompt into the state and waits until the
 * right player answers from their own computer (see net-sync.js). Content lives in content-data.js and
 * maps/ (one file per map), mini-games in minigames/.
 *
 * Search for:  SPACE_HANDLERS (what each space does), useItem (items), applyEffect (cards and wheels),
 *              startRound (round events), bossFight, runMinigame, finishGame (bonus stars and awards).
 */
(function () {
  'use strict';
  const C = window.CONTENT, CFG = C.settings;
  // the map of the running game (maps/*.js). Set by newGame / continueGame from S.map.
  let M = IslandMaps.current, NODES = M.nodes;
  function useMap(id) { M = IslandMaps.use(id); NODES = M.nodes; return M; }
  const ST = type => IslandMaps.spaceType(type, M);
  const SAVE_KEY = 'familyGame.islandOfWonders.save.v2';

  // test & debug hooks (see main.js): speed multiplier, autoplay bots, coverage counters, forced content
  const IOW = window.IOW = window.IOW || {};
  IOW.speed = IOW.speed || 1;
  IOW.coverage = { spaces: {}, items: {}, events: {}, minigames: {}, cards: {}, bosses: {}, paths: {}, effects: {}, stars: {} };

  let S = null;            // THE game state (plain JSON: it is sent to every computer)
  let pend = null;         // the prompt we are waiting for
  let mgLive = null;       // host-only data for the running mini-game

  const T = ms => ms / (IOW.speed || 1);
  const sleep = ms => new Promise(r => setTimeout(r, T(ms)));
  const rnd = n => Math.random() * n | 0;
  const pick = a => a[rnd(a.length)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ITEM = id => C.items.find(i => i.id === id);
  const mods = () => (S.event && S.event.mods) || {};
  const pn = p => `<b style="color:${p.color}">${p.avatar} ${esc(p.name)}</b>`;
  const coin = n => `${n} 🪙`;
  const cover = (kind, id) => { const c = IOW.coverage[kind]; c[id] = (c[id] || 0) + 1; };

  const sync = () => Sync.state(S);
  const fx = e => Sync.fx(e);
  const snd = n => fx({ k: 'snd', n });
  const toast = text => fx({ k: 'toast', text });
  const banner = (icon, text, color, sub, ms) => fx({ k: 'banner', icon, text, color, sub, ms });
  const burst = (node, icon) => fx({ k: 'burst', node, icon });
  function log(html) { S.log.unshift(html); if (S.log.length > 7) S.log.length = 7; }
  function status(s) { S.status = s; }

  // ================================================================== prompts: ask() and answers
  /*
   * ask({ pi, style, icon, title, body, color, buttons:[{label, value, key, cls, primary, disabled, tip}],
   *       arrows:[{node, value, label}], wheel, timer, delay, auto:{secs, value} })
   *   pi    = which player decides (-1 = anybody)        style = 'modal' (default) | 'dock' (bar under the map)
   *   delay = ms before buttons work (stops accidental presses)   auto = answer by itself after `secs`
   * Resolves with the chosen value.
   */
  //   kind = what sort of decision it is (CPU buddies use it to decide, see botChoose)
  //   bot  = host-only hints for CPU buddies (e.g. the quiz answer). Never sent to other computers.
  function ask(spec) {
    return new Promise(resolve => {
      const id = (S.promptSeq = (S.promptSeq || 0) + 1);
      const hint = spec.bot || {};
      const P = Object.assign({ pi: -1, style: 'modal' }, spec, { id });
      delete P.bot;
      S.prompt = P;
      const valid = new Set([...(P.buttons || []).filter(b => !b.disabled).map(b => b.value), ...(P.arrows || []).map(a => a.value)]);
      pend = { id, resolve, valid, timer: null, botTimer: null };
      if (P.auto) pend.timer = setTimeout(() => settle(id, P.auto.value), T(P.auto.secs * 1000));
      const bp = P.pi >= 0 && S.players[P.pi] && S.players[P.pi].bot ? S.players[P.pi] : null;
      if (bp) {
        pend.botTimer = setTimeout(() => {
          if (!pend || pend.id !== id) return;
          let v;
          try { v = botChoose(P, bp, hint); } catch (e) { console.warn('[island] buddy', e); }
          if (!valid.has(v)) v = fallbackChoice(P);
          settle(id, v);
        }, T(botDelay(P)));
      }
      sync();
    });
  }
  function settle(id, v) {
    if (!pend || pend.id !== id) return;
    clearTimeout(pend.timer);
    clearTimeout(pend.botTimer);
    const r = pend.resolve;
    pend = null;
    S.prompt = null;
    sync();
    r(v);
  }
  function ownsPlayer(from, pi) {
    const p = S.players[pi];
    return p && (p.device === from || (p.away && from === Net.myId));
  }
  function onAct(msg, from) {
    if (!S || !pend || !S.prompt || msg.pid !== pend.id) return;
    const P = S.prompt;
    if (P.pi >= 0 && !ownsPlayer(from, P.pi)) return;
    if (!pend.valid.has(msg.v)) return;
    settle(pend.id, msg.v);
  }

  // ================================================================== CPU island buddies (host only)
  /*
   * Buddies answer their own prompts after a short "thinking" pause, so everyone can watch what they do.
   * level 'easy' = makes more silly choices and plays mini-games slower; 'normal' = plays sensibly.
   */
  function botDelay(P) {
    const btns = (P.buttons || []).filter(b => !b.disabled);
    let ms;
    if (P.wheel) ms = 900;                                     // let the wheel finish spinning first
    else if (P.kind === 'turn') ms = 750 + rnd(450);
    else if (P.kind === 'path' || P.kind === 'custom') ms = 900 + rnd(500);
    else if (btns.length <= 1) ms = 1300 + rnd(500);         // an info box: give people time to read it
    else ms = 1300 + rnd(800);                                 // a real choice
    return (P.delay || 0) + ms;
  }
  function fallbackChoice(P) {
    const ok = (P.buttons || []).filter(b => !b.disabled);
    const prim = ok.find(b => b.primary);
    if (prim) return prim.value;
    if (ok.length) return ok[0].value;
    if (P.arrows && P.arrows.length) return P.arrows[0].value;
    return undefined;
  }
  const starCost = () => mods().starCost || CFG.starCost;
  const starDist = id => { const d = dists(id)[S.star]; return d == null ? 99 : d; };
  const chance = x => Math.random() < x;

  function botChoose(P, p, hint) {
    const easy = p.level === 'easy';
    const ok = (P.buttons || []).filter(b => !b.disabled);
    const has = v => ok.some(b => b.value === v);
    const rich = p.coins >= starCost();
    const others = () => S.players.map((q, i) => i).filter(i => S.players[i] !== p);
    switch (P.kind) {
      case 'turn': {      // roll, or use an item first?
        if (easy && chance(0.35)) return 'roll';
        const d = starDist(p.node), max = mods().dieMax || CFG.dieMax;
        const slot = id => { const b = ok.find(x => String(x.value).startsWith('item:') && p.items[+String(x.value).split(':')[1]] === id); return b && b.value; };
        const pi = S.players.indexOf(p);
        const closer = others().filter(i => starDist(S.players[i].node) + 4 < d);
        const tries = [
          [rich && d > 3, 'carpet'],
          [rich && d >= 1 && d <= max, 'custom'],
          [rich && closer.length && S.players.length > 1 && pi >= 0, 'swap'],
          [d > 12, 'compass'],
          [rich && d > max * 0.6, 'triple'],
          [rich && d > max * 0.6, 'double'],
          [!rich && p.coins < starCost() - 6, 'magnet'],
          [chance(0.15), 'double'],
        ];
        for (const [want, id] of tries) { const v = want && slot(id); if (v) return v; }
        return 'roll';
      }
      case 'custom': {    // pick a number: exactly far enough to pass the Star, if we can buy it
        const d = starDist(p.node);
        const nums = ok.map(b => b.value);
        if (rich && nums.includes(d)) return d;
        return Math.max(...nums);
      }
      case 'swap': {
        const vals = ok.map(b => b.value);
        return vals.slice().sort((a, b) => starDist(S.players[a].node) - starDist(S.players[b].node))[0];
      }
      case 'path': {
        const ex = P.arrows || [];
        if ((easy && chance(0.3)) || p.coins < starCost() - 8 && chance(0.5)) return pick(ex).value;
        return ex.slice().sort((a, b) => starDist(a.value) - starDist(b.value))[0].value;
      }
      case 'rocket': {
        const ex = P.arrows || [];
        if (!rich || (easy && chance(0.4))) return pick(ex).value;
        return ex.slice().sort((a, b) => starDist(a.value) - starDist(b.value))[0].value;
      }
      case 'star': return has('buy') ? 'buy' : 'no';
      case 'shop': {
        if (p.items.length >= CFG.bagSize) return 'no';
        const pref = ['carpet', 'compass', 'triple', 'custom', 'double', 'clover', 'magnet', 'swap'];
        const buyable = ok.filter(b => b.value !== 'no').map(b => ({ v: b.value, price: hint.prices ? hint.prices[b.value] : ITEM(b.value).price }))
          .sort((a, b) => pref.indexOf(a.v) - pref.indexOf(b.v));
        for (const b of buyable) {
          if (b.v === 'swap' && S.players.length < 2) continue;
          if (p.coins - b.price >= starCost() || (b.price <= 6 && chance(easy ? 0.5 : 0.3))) return b.v;
        }
        return 'no';
      }
      case 'quiz': {
        const right = hint.answer;
        if (right != null && chance(easy ? 0.55 : 0.8)) return right;
        const wrong = ok.map(b => b.value).filter(v => v !== right);
        return wrong.length ? pick(wrong) : right;
      }
      case 'challenge': return chance(0.75) ? 'yes' : 'no';
      case 'duelPick': return pick(ok).value;
      case 'shareDuel': return chance(0.45) && ok.length > 1 ? ok[0].value : -1;
      case 'wonder': {
        const spare = p.coins - starCost();
        if (spare >= 20 && has(10)) return 10;
        if (spare >= 8 && has(6)) return 6;
        if (spare >= 3 && has(3) && chance(0.6)) return 3;
        if (p.coins >= 8 && has(3) && chance(0.25)) return 3;   // buddies like to help the family
        return 0;
      }
    }
    return fallbackChoice(P);
  }

  // CPU buddy names, looks and colors (they avoid the humans' animals and colors)
  function makeBuddies(humans, count, level) {
    const used = new Set(humans.map(p => p.avatar)), usedC = new Set(humans.map(p => p.color));
    const colors = (window.Family && Family.COLORS) || ['#ff5d73', '#3fa7ff', '#2ecc71', '#ffb020', '#a66bff', '#ff7ad9', '#15c3c3', '#ff8a3d'];
    const pool = shuffle(C.buddies.filter(b => !used.has(b.avatar)));
    const out = [];
    for (let k = 0; k < count && k < pool.length; k++) {
      const b = pool[k];
      const color = colors.find(c => !usedC.has(c)) || colors[k % colors.length];
      usedC.add(color);
      out.push({ id: 'cpu' + k, name: b.name, avatar: b.avatar, color, device: 'cpu', bot: true, level: level === 'normal' ? 'normal' : 'easy', hat: b.hat || '' });
    }
    return out;
  }
  function buddySay(p) {
    const b = C.buddies.find(x => x.avatar === p.avatar && x.name === p.name);
    return b && b.says && b.says.length ? pick(b.says) : 'Beep boop!';
  }

  // ================================================================== map helpers
  // a secret path (when: 'secret', or the old 'lowtide') is open while the round event says  open: ['secret']
  const isOpen = (when, open) => open.includes(when) || ((when === 'secret' || when === 'lowtide') && (open.includes('secret') || open.includes('lowtide')));
  function exits(id) {
    const open = mods().open || [];
    return (NODES[id].next || []).map(e => typeof e === 'string' ? { to: e, label: '', hint: '' } : e)
      .filter(e => !e.when || isOpen(e.when, open));
  }
  function dists(from) {
    const d = { [from]: 0 }, q = [from];
    while (q.length) { const id = q.shift(); exits(id).forEach(e => { if (d[e.to] == null) { d[e.to] = d[id] + 1; q.push(e.to); } }); }
    return d;
  }
  function reachableNodes() {
    const open = mods().open || [];
    return Object.keys(NODES).filter(id => !(M.areas[NODES[id].area] || {}).secret || isOpen('secret', open));
  }
  function moveStar(ref, near) {
    const spots = Object.keys(NODES).filter(id => NODES[id].star && id !== S.star && !S.players.some(p => p.node === id));
    let cands = spots;
    if (ref) {
      const d = dists(ref);
      if (near) {
        const c = spots.filter(id => d[id] >= 3 && d[id] <= 10);
        cands = c.length ? c : spots.filter(id => d[id] != null).sort((a, b) => d[a] - d[b]).slice(0, 2);
      } else {
        const c = spots.filter(id => d[id] >= 9);
        if (c.length) cands = c;
      }
    }
    if (!cands.length) cands = Object.keys(NODES).filter(id => NODES[id].star);
    S.star = pick(cands);
  }
  function visit(p, id) {
    const a = NODES[id].area;
    if (!p.stats.areas.includes(a)) p.stats.areas.push(a);
    if ((M.areas[a] || {}).secret) p.stats.lagoon = true;     // walked the map's secret path
  }
  // shuffle-bag: every entry comes once before any repeats
  function draw(name, arr) {
    let bag = S.bags[name];
    if (!bag || !bag.length || bag.some(i => i >= arr.length)) bag = S.bags[name] = shuffle(arr.map((_, i) => i));
    return arr[bag.pop()];
  }
  function randomItem() {
    const list = C.items.filter(i => !(i.use === 'swap' && S && S.players.length < 2));   // nobody to swap with
    const tot = list.reduce((a, i) => a + i.weight, 0);
    let r = Math.random() * tot;
    for (const it of list) { r -= it.weight; if (r < 0) return it.id; }
    return list[0].id;
  }

  // ================================================================== coins, items, wonder
  function giveItem(p, id, quiet) {
    const it = ITEM(id);
    if (p.items.length >= CFG.bagSize) {
      p.coins += 3;
      if (!quiet) toast(`🎒 ${p.name}'s bag is full, so ${it.icon} turned into 3 coins!`);
      return false;
    }
    p.items.push(id);
    if (!quiet) { banner(it.icon, `${esc(p.name)} got ${esc(it.name)}!`, '#a66bff', esc(it.desc), 1600); snd('buy'); }
    log(`🎁 ${pn(p)} got ${it.icon} ${esc(it.name)}`);
    return true;
  }
  function useClover(p) {
    const k = p.items.indexOf('clover');
    if (k < 0) return false;
    p.items.splice(k, 1);
    p.stats.itemsUsed++;
    cover('items', 'clover');
    banner('🍀', 'Lucky Clover!', '#2ecc71', `It kept ${esc(p.name)} safe!`, 1400);
    snd('card');
    log(`🍀 ${pn(p)}'s clover kept them safe`);
    return true;
  }
  async function loseCoins(p, n) {
    if (useClover(p)) { sync(); await sleep(1300); return -1; }   // -1 = the clover blocked it
    const a = Math.min(p.coins, n);
    p.coins -= a; S.pot += a;
    snd('bad');
    return a;
  }

  async function addWonder(amount) {
    S.wonder.progress += amount;
    sync();
    while (S.wonder.progress >= S.wonderGoal) {
      S.wonder.progress -= S.wonderGoal;
      const w = C.wonders[S.wonder.idx % C.wonders.length];
      S.wonder.built.push(w.icon);
      S.wonder.idx++;
      const gifts = S.players.map(p => { p.coins += CFG.wonderReward; p.stats.wonders++; const id = randomItem(); giveItem(p, id, true); return ITEM(id).icon; });
      cover('effects', 'wonderBuilt');
      snd('win'); fx({ k: 'confetti', ms: 3500 });
      log(`🎊 The family built the <b>${w.icon} ${esc(w.name)}</b>!`);
      const next = C.wonders[S.wonder.idx % C.wonders.length];
      await ask({ icon: w.icon, color: '#a66bff', title: `${esc(w.name)} is built!`,
        body: `<p>Amazing teamwork, everyone! 🎉</p><p>Everybody gets <b>${coin(CFG.wonderReward)}</b> and a present: ${gifts.join(' ')}</p><p class="hint">Next family project: ${next.icon} ${esc(next.name)}</p>`,
        buttons: [{ label: 'Hooray! 🎉', value: 1, primary: true, cls: 'green' }], auto: { secs: 10, value: 1 }, delay: 700 });
    }
  }

  // ================================================================== new game / continue
  function makePlayer(p) {
    return {
      id: p.id, name: p.name, avatar: p.avatar, color: p.color, device: p.device,
      bot: !!p.bot, level: p.bot ? (p.level || 'easy') : undefined,
      hat: p.bot ? (p.hat || '') : Net.isMine(p) && window.Passport ? Passport.hatFor(p.name) : '',
      node: M.start, coins: CFG.startCoins, stars: 0, items: [], trail: [], away: false, bonus: [],
      stats: { steps: 0, mgWins: 0, mgCoins: 0, duelWins: 0, kindness: 0, itemsUsed: 0, itemsBought: 0, lucky: 0,
        challenges: 0, quizRight: 0, bosses: [], minigames: [], areas: [NODES[M.start].area], lagoon: false, wonders: 0 },
    };
  }

  function newGame(players, settings) {
    const opt = CFG.roundOptions.find(o => o.id === (settings && settings.length)) || CFG.roundOptions[1];
    const rounds = (settings && settings.rounds) || opt.rounds;
    const humans = players.filter(p => !p.bot);
    const nBots = Math.max(0, Math.min(4 - humans.length, (settings && settings.bots) | 0));
    players = humans.concat(makeBuddies(humans, nBots, settings && settings.botLevel));
    // the island: the host's pick ('random' = Surprise me: a different island than last time if possible)
    const want = settings && settings.map;
    const mapId = want && IslandMaps.has(want) ? want : IslandMaps.random(S && S.map);
    useMap(mapId);
    S = {
      v: 2, gameId: Date.now().toString(36) + rnd(1e6).toString(36), map: M.id,
      mode: Net.role === 'local' ? 'local' : 'online', settings: settings || {},
      players: players.map(makePlayer),
      round: 1, maxRounds: rounds, bossEvery: (settings && settings.bossEvery) || opt.bossEvery,
      turn: 0, stage: 'roundStart', focus: 0,
      event: null, star: null, pot: 0,
      wonder: { idx: 0, progress: 0, built: [] }, wonderGoal: CFG.wonderGoalPerPlayer * players.length,
      bossIdx: rnd(C.bosses.length), bags: {}, log: [], status: '',
      prompt: null, promptSeq: 0, dice: null, moving: null, screen: 'board', mg: null, mgSeq: 0,
      final: null, finishNow: false,
    };
    const d = dists(M.start);
    const near = Object.keys(NODES).filter(id => NODES[id].star && d[id] >= 6 && d[id] <= 12);
    S.star = pick(near.length ? near : Object.keys(NODES).filter(id => NODES[id].star));
    log(`${M.icon || '🏝️'} Welcome to ${esc(M.name)}! Find the ⭐ Star!`);
    run();
  }

  function continueGame(saved) {
    S = saved;
    S.map = IslandMaps.has(S.map) ? S.map : 'wonder';
    useMap(S.map);
    S.prompt = null; S.dice = null; S.moving = null; S.screen = 'board'; S.mg = null; S.final = null; S.finishNow = false;
    S.players.forEach(p => { if (!p.bot) p.device = Net.myId; else p.device = 'cpu'; p.away = false; });
    log('▶ Welcome back! The adventure continues.');
    run();
  }

  function save() {
    if (!S || S.mode !== 'local' || S.stage === 'over') return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(Object.assign({}, S, { prompt: null, mg: null, dice: null, moving: null }))); } catch (e) { /* ignore */ }
  }
  function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && s.v === 2 ? s : null; } catch (e) { return null; } }
  function clearSave() { localStorage.removeItem(SAVE_KEY); }

  // ================================================================== the main story
  async function run() {
    try {
      while (S.round <= S.maxRounds && !S.finishNow) {
        if (S.stage === 'roundStart') { await startRound(); S.stage = 'turns'; S.turn = 0; save(); }
        if (S.stage === 'turns') {
          while (S.turn < S.players.length && !S.finishNow) { await playTurn(S.turn); S.turn++; save(); }
          if (S.finishNow) break;
          S.stage = 'minigame'; save();
        }
        if (S.stage === 'minigame') { await roundEnd(); S.round++; S.stage = 'roundStart'; save(); }
      }
      await finishGame();
    } catch (e) {
      console.error('[island] game error', e);
      toast('Oops! Something went wrong: ' + e.message);
    }
  }

  // ------------------------------------------------------------------ round start: event + catch-up help
  async function startRound() {
    S.dice = null; S.focus = 0;
    const last = S.round >= S.maxRounds;
    // the secret-path event only comes on maps that have a secret path, and wears that map's name (Low Tide, Big Freeze…)
    const secret = IslandMaps.secretOf(M);
    const pool = C.events.filter(e => !e.finale && (secret || !(e.mods && e.mods.open)));
    let ev = IOW.forceEvent ? C.events.find(e => e.id === IOW.forceEvent) : null;
    if (!ev) ev = last ? C.events.find(e => e.finale) : draw('events', pool);
    if (ev.mods && ev.mods.open && secret) ev = Object.assign({}, ev, secret);
    S.event = { id: ev.id, icon: ev.icon, name: ev.name, text: ev.text, color: ev.color, mods: ev.mods || {} };
    cover('events', ev.id);
    const boss = S.round % S.bossEvery === 0;
    banner('🌞', `Round ${S.round}${last ? ' — the last one!' : ''}`, '#ff7a59', boss ? '👹 A boss will appear after this round!' : '', 1300);
    snd('whoosh');
    fx({ k: 'cine', kind: 'round' });           // 3D board: a sweeping look over the island
    sync();
    await sleep(1400);
    snd('card');
    await ask({ icon: ev.icon, color: ev.color, title: `${ev.name}!`,
      body: `<p class="q">${esc(ev.text)}</p>${boss ? '<p class="hint">👹 Watch out: a boss shows up at the end of this round!</p>' : ''}`,
      buttons: [{ label: "Let's go! ▶", value: 1, primary: true, cls: 'green' }], auto: { secs: 10, value: 1 }, delay: 500 });
    log(`${ev.icon} Round ${S.round}: <b>${esc(ev.name)}</b>`);

    if (S.event.mods.giftAll) {
      const got = S.players.map(p => { const id = randomItem(); giveItem(p, id, true); return `${p.avatar}${ITEM(id).icon}`; });
      banner('🎁', 'Presents for everyone!', '#ff5d73', got.join('  '), 2000);
      snd('buy'); sync(); await sleep(2000);
    }
    // the Island Fairy helps whoever is behind
    if (S.round > 1) {
      const score = p => p.stars * 1000 + p.coins;
      const lo = Math.min(...S.players.map(score)), hi = Math.max(...S.players.map(score));
      if (lo < hi) {
        const under = S.players.filter(p => score(p) === lo);
        const byItem = S.round % 2 === 0;
        const gifts = under.map(p => {
          if (byItem) { const id = randomItem(); giveItem(p, id, true); return ITEM(id).icon; }
          p.coins += CFG.underdogGift; return coin(CFG.underdogGift);
        });
        cover('effects', 'underdog');
        snd('card');
        await ask({ icon: '🧚', color: '#ff7ad9', title: 'The Island Fairy helps!',
          body: `<p>✨ ${under.map(pn).join(' & ')} ${under.length > 1 ? 'get' : 'gets'} a little boost: <b>${gifts.join(' ')}</b></p><p class="hint">Nobody gets left behind on Wonder Island!</p>`,
          buttons: [{ label: 'Thank you, fairy! ✨', value: 1, primary: true, cls: 'purple' }], auto: { secs: 7, value: 1 }, delay: 400 });
      }
    }
  }

  // ------------------------------------------------------------------ a player's turn
  async function playTurn(pi) {
    const p = S.players[pi];
    S.focus = pi; S.dice = null; S.turnFx = { diceN: 0, custom: 0, magnet: 0, dueled: false };
    status(p.bot ? `🤖 ${esc(buddySay(p))}` : 'Your turn!');
    banner(p.avatar, `${esc(p.name)}'s turn!`, p.color, p.bot ? '🤖 Island Buddy' : p.hat ? p.hat : '', 1100);
    snd('pop'); sync();
    await sleep(1000);
    if (p.coins <= 0) await fairy(p, pi);

    let usedItem = false;
    for (;;) {
      const btns = [{ label: '🎲 Roll!', value: 'roll', primary: true, cls: 'green' }];
      if (!usedItem) p.items.forEach((id, k) => {
        const it = ITEM(id);
        if (it.use !== 'clover' && !(it.use === 'swap' && S.players.length < 2)) btns.push({ label: `${it.icon} ${esc(it.name)}`, value: 'item:' + k, key: String(k + 1), cls: 'purple', tip: it.desc });
      });
      if (!p.bot || usedItem) status(usedItem ? 'Now roll!' : btns.length > 1 ? 'Roll, or use an item first?' : 'Roll the dice!');
      const v = await ask({ pi, kind: 'turn', style: 'dock', buttons: btns,
        body: p.items.includes('clover') ? '🍀 Your clover protects you by itself.' : '' });
      if (v === 'roll') break;
      usedItem = true;
      const r = await useItem(pi, +String(v).split(':')[1]);
      if (r === 'done') { await endTurn(); return; }
    }
    const steps = await rollDice(pi);
    await walk(pi, steps);
    await land(pi, 0);
    if (!S.turnFx.dueled) await shareDuel(pi);
    await endTurn();
  }
  async function endTurn() { S.dice = null; S.moving = null; status(''); sync(); await sleep(450); }

  async function fairy(p, pi) {
    p.coins += CFG.fairyGift;
    cover('effects', 'fairy');
    snd('card');
    log(`🧚 The Island Fairy gave ${pn(p)} ${coin(CFG.fairyGift)}`);
    await ask({ pi, icon: '🧚', color: '#ff7ad9', title: 'The Island Fairy appears!',
      body: `<p>${pn(p)} ran out of coins!</p><p>The fairy waves her wand: <b>+${coin(CFG.fairyGift)}</b>. Nobody is ever out on Wonder Island! ✨</p>`,
      buttons: [{ label: 'Thank you! ✨', value: 1, primary: true, cls: 'purple' }], auto: { secs: 8, value: 1 }, delay: 400 });
  }

  // ------------------------------------------------------------------ items
  async function useItem(pi, k) {
    const p = S.players[pi];
    const id = p.items[k];
    const it = ITEM(id);
    if (!it) return;
    p.items.splice(k, 1);
    p.stats.itemsUsed++;
    cover('items', id);
    log(`${it.icon} ${pn(p)} used ${esc(it.name)}`);
    banner(it.icon, `${esc(it.name)}!`, '#a66bff', esc(it.desc), 1200);
    snd('card'); sync();
    await sleep(1000);
    switch (it.use) {
      case 'dice': S.turnFx.diceN = it.dice; break;
      case 'magnet': S.turnFx.magnet = it.perStep; break;
      case 'custom': {
        S.turnFx.custom = await ask({ pi, kind: 'custom', style: 'dock', title: '🎯 Pick your number!',
          buttons: Array.from({ length: CFG.dieMax || 6 }, (_, k) => k + 1).map(n => ({ label: String(n), value: n, key: String(n % 10), cls: 'blue' })) });
        break;
      }
      case 'carpet': {
        status('Flying to the Star!');
        await flyTo(pi, S.star, '🧞');
        return 'done';
      }
      case 'swap': {
        const others = S.players.map((q, i) => i).filter(i => i !== pi);
        if (!others.length) { p.coins += it.price; toast(`🐚 Nobody to swap with, so you get ${it.price} coins back!`); sync(); break; }
        const t = others.length === 1 ? others[0] : await ask({ pi, kind: 'swap', icon: '🐚', color: '#15c3c3', title: 'Swap with who?',
          body: '<p>Pick a player to swap places with!</p>',
          buttons: others.map((i, n) => ({ label: `${S.players[i].avatar} ${esc(S.players[i].name)}`, value: i, key: String(n + 1), cls: 'blue' })) });
        const q = S.players[t];
        [p.node, q.node] = [q.node, p.node];
        p.trail.push(q.node); q.trail.push(p.node);
        visit(p, p.node); visit(q, q.node);
        snd('whoosh'); burst(p.node, '🐚'); burst(q.node, '🐚');
        log(`🐚 ${pn(p)} swapped places with ${pn(q)}`);
        sync(); await sleep(1000);
        break;
      }
      case 'compass': {
        moveStar(p.node, true);
        snd('whoosh'); burst(S.star, '⭐');
        log(`🧭 The Star flew close to ${pn(p)}!`);
        sync(); await sleep(1200);
        break;
      }
    }
  }

  // ------------------------------------------------------------------ dice & walking
  async function rollDice(pi) {
    const p = S.players[pi], m = mods(), f = S.turnFx;
    const n = f.custom ? 1 : (f.diceN || m.dice || 1);
    const max = m.dieMax || CFG.dieMax || 6;
    S.dice = { rolling: true, n, max };
    status('Rolling…');
    snd('dice'); sync();
    await sleep(800);
    const vals = f.custom ? [f.custom] : Array.from({ length: n }, () => 1 + rnd(max));
    const extra = m.extraSteps || 0;
    const total = vals.reduce((a, b) => a + b, 0) + extra;
    S.dice = { rolling: false, n, vals, extra, total };
    log(`🎲 ${pn(p)} rolled <b>${total}</b>`);
    if (n >= 2 && vals.every(v => v === vals[0])) {
      p.coins += 5;
      banner('🎲', 'Doubles!', '#ff8a3d', `${esc(p.name)} gets 5 bonus coins`, 1200);
      snd('coin');
    }
    sync();
    await sleep(600);
    return total;
  }

  async function walk(pi, steps) {
    const p = S.players[pi], m = mods();
    S.moving = { pi, left: steps };
    while (S.moving && S.moving.left > 0) {
      const ex = exits(p.node);
      let to = ex[0].to;
      if (ex.length > 1) {
        status('Which way?');
        to = await ask({ pi, kind: 'path', style: 'dock', title: '🛤️ Which way?',
          body: ex.map(e => `${e.label}: ${e.hint || ''}`).join(' · '),
          buttons: ex.map((e, k) => ({ label: e.label, value: e.to, key: String(k + 1), cls: k ? 'blue' : 'green', primary: k === 0 })),
          arrows: ex.map(e => ({ node: e.to, value: e.to, label: e.label })) });
        cover('paths', to);
      }
      status(`${S.moving.left - 1} to go`);
      p.trail.push(p.node); if (p.trail.length > 30) p.trail.shift();
      p.node = to;
      S.moving.left--;
      p.stats.steps++;
      visit(p, to);
      const bonus = (S.turnFx.magnet || 0) + (m.stepCoins || 0);
      if (bonus) p.coins += bonus;
      snd('step'); sync();
      await sleep(270);
      if (to === S.star) await offerStar(pi);
    }
    S.moving = null;
  }

  async function walkBack(pi, steps) {
    const p = S.players[pi];
    for (let k = 0; k < steps && p.trail.length; k++) {
      p.node = p.trail.pop();
      snd('step'); sync();
      await sleep(250);
    }
  }

  async function flyTo(pi, id, icon) {
    const p = S.players[pi];
    p.trail.push(p.node);
    burst(p.node, icon || '💨');
    p.node = id;
    visit(p, id);
    snd('whoosh'); sync();
    await sleep(900);
    burst(id, icon || '✨');
    if (id === S.star) await offerStar(pi);
  }

  // ------------------------------------------------------------------ the Star
  async function offerStar(pi) {
    const p = S.players[pi];
    const cost = mods().starCost || CFG.starCost;
    burst(p.node, '⭐');
    if (p.coins < cost) {
      banner('⭐', `The Star costs ${cost} coins`, '#ffb020', `${esc(p.name)} has ${p.coins}. Collect more and come back!`, 1800);
      snd('bad'); sync();
      await sleep(1700);
      return;
    }
    const v = await ask({ pi, kind: 'star', icon: '⭐', color: '#ffb020', title: 'You found the Star!',
      body: `<p class="q">Buy a ⭐ for <b>${coin(cost)}</b>?</p><p class="hint">You have ${coin(p.coins)}</p>`,
      buttons: [{ label: '⭐ Yes please!', value: 'buy', primary: true, cls: 'green', key: 'y' }, { label: 'Not now', value: 'no', cls: 'gray', key: 'n' }] });
    if (v !== 'buy') return;
    p.coins -= cost;
    p.stars++;
    cover('stars', 'bought');
    snd('win'); fx({ k: 'confetti', ms: 2500 }); fx({ k: 'cine', kind: 'star', pi: S.players.indexOf(p) });
    banner('⭐', `${esc(p.name)} got a Star!`, '#ffb020', `That makes ${p.stars}!`, 1900);
    log(`⭐ ${pn(p)} got a Star! (${p.stars})`);
    sync();
    await sleep(1900);
    moveStar(p.node, false);
    snd('whoosh');
    toast('⭐ The Star flew away to a new place!');
    sync();
    await sleep(1200);
  }

  // ------------------------------------------------------------------ landing on a space
  async function land(pi, depth) {
    if (depth > 3) return;
    const p = S.players[pi], n = NODES[p.node], m = mods();
    let type = n.type;
    if (type === 'oops' && m.oopsToCoin) type = 'coin';
    fx({ k: 'flash', node: p.node });
    const t = ST(type);
    if (m.fog && type !== 'start') {
      banner(t.icon, `It's a ${esc(t.name)}!`, t.color, '🌫️ The fog clears…', 1100);
      sync(); await sleep(1000);
    }
    cover('spaces', type);
    status(t.name);
    sync();
    await (SPACE_HANDLERS[type] || SPACE_HANDLERS.coin)(pi, n, depth);
    sync();
  }

  async function coinSpace(pi) {
    const p = S.players[pi];
    const a = CFG.coinSpace * (mods().coinMult || 1);
    p.coins += a;
    snd('coin'); burst(p.node, '🪙');
    status(`+${a} coins!`);
    log(`🪙 ${pn(p)} got ${coin(a)}`);
    sync();
    await sleep(900);
  }

  async function wheel(pi, slices, title, icon, color) {
    const result = rnd(slices.length);
    snd('card');
    await ask({ pi, icon, color, title, wheel: { slices: slices.map(s => ({ icon: s.icon, text: s.text })), result },
      buttons: [{ label: 'OK!', value: 1, primary: true }], delay: 2400 });
    return slices[result];
  }

  /*
   * SPACE_HANDLERS: what happens when you LAND on each type of space.
   * To add a new space type: add it to spaceTypes in content-data.js, put it on the map, and add a handler here.
   */
  const SPACE_HANDLERS = {
    start: coinSpace,
    coin: coinSpace,

    async oops(pi) {
      const p = S.players[pi];
      const want = CFG.oopsSpace * (mods().coinMult || 1);
      const reason = pick(C.oopsReasons);
      const lost = await loseCoins(p, want);
      if (lost >= 0) {
        banner('💥', reason, '#ff5d73', lost ? `−${lost} coins → ⛲ Wishing Well` : 'Phew, no coins to lose!', 1500);
        log(`💥 ${pn(p)}: ${reason} (−${lost})`);
        sync(); await sleep(1400);
      }
    },

    async event(pi, n, depth) {
      const p = S.players[pi];
      const card = IOW.forceCard ? C.cards.find(c => c.effect === IOW.forceCard) : draw('cards', C.cards);
      const bonus = mods().eventBonus || 0;
      if (bonus) { p.coins += bonus; banner('🏴‍☠️', `Pirate treasure! +${bonus}`, '#3f6fd8', '', 1200); snd('coin'); sync(); await sleep(1100); }
      cover('cards', card.effect);
      snd('card');
      await ask({ pi, icon: card.icon, color: '#2ecc71', title: 'Island Card!', body: `<p class="q">${esc(card.text)}</p>`,
        buttons: [{ label: 'OK!', value: 1, primary: true }], delay: 500 });
      log(`❓ ${pn(p)}: ${card.icon} ${esc(card.text)}`);
      await applyEffect(pi, card, depth);
    },

    async shop(pi, n) {
      const p = S.players[pi];
      const mult = mods().shopMult || 1;
      const ids = [];
      for (let k = 0; k < 40 && ids.length < 3; k++) { const id = randomItem(); if (!ids.includes(id)) ids.push(id); }
      const stock = ids.map(ITEM);
      const price = it => Math.max(1, Math.round(it.price * mult));
      const full = p.items.length >= CFG.bagSize;
      snd('card');
      const v = await ask({ pi, kind: 'shop', bot: { prices: Object.fromEntries(stock.map(it => [it.id, price(it)])) }, icon: '🛒', color: '#ffb020', title: n.name || 'Item Shop', wide: true,
        body: `<div class="shop">${stock.map((it, k) => `<div class="shop-it ${p.coins < price(it) ? 'poor' : ''}"><kbd>${k + 1}</kbd><span>${it.icon}</span><b>${esc(it.name)}</b><small>${esc(it.desc)}</small><em>${price(it)} 🪙${mult < 1 ? ' 🛍️' : ''}</em></div>`).join('')}</div>
               <p class="hint">You have ${coin(p.coins)}${full ? ' · 🎒 Your bag is full (3 items)!' : ''}</p>`,
        buttons: [...stock.map((it, k) => ({ label: `${it.icon} Buy`, value: it.id, key: String(k + 1), cls: 'purple', disabled: full || p.coins < price(it), tip: it.desc })),
          { label: 'No thanks', value: 'no', key: 'n', cls: 'gray', primary: true }] });
      if (v === 'no') return;
      const it = ITEM(v);
      p.coins -= price(it);
      p.stats.itemsBought++;
      cover('effects', 'shopBuy');
      giveItem(p, it.id);
      log(`🛒 ${pn(p)} bought ${it.icon} ${esc(it.name)}`);
      sync(); await sleep(1200);
    },

    async challenge(pi) {
      const p = S.players[pi];
      const c = draw('challenges', C.challenges);
      cover('effects', 'challenge-' + c.type);
      snd('card');
      if (c.type === 'quiz') {
        const v = await ask({ pi, kind: 'quiz', bot: { answer: c.answer }, icon: c.icon, color: '#3fa7ff', title: 'Quiz Time!',
          body: `<p>${pn(p)}, can you answer this?</p><p class="q">${esc(c.q)}</p><p class="hint">The family can give hints! 😉 · Reward: ${coin(c.reward)}</p>`,
          buttons: c.choices.map((ch, k) => ({ label: esc(ch), value: k, key: String(k + 1), cls: 'blue' })) });
        if (v === c.answer) {
          p.coins += c.reward; p.stats.challenges++; p.stats.quizRight++;
          snd('win'); fx({ k: 'confetti', ms: 1200 });
          log(`🧠 ${pn(p)} got the quiz right! +${coin(c.reward)}`);
          await ask({ pi, icon: '🎉', color: '#2ecc71', title: 'Correct!', body: `<p>Brilliant! <b>+${coin(c.reward)}</b></p>`,
            buttons: [{ label: 'Woohoo!', value: 1, primary: true }], auto: { secs: 6, value: 1 } });
        } else {
          p.coins += CFG.challengeTry;
          snd('bad');
          await ask({ pi, icon: '🤔', color: '#ffb020', title: 'Good try!', body: `<p>The answer was <b>${esc(c.choices[c.answer])}</b>.</p><p>Here's ${coin(CFG.challengeTry)} for being brave!</p>`,
            buttons: [{ label: 'OK', value: 1, primary: true }], auto: { secs: 7, value: 1 } });
        }
      } else {
        const r = c.reward || {};
        const parts = [];
        if (r.self) parts.push(`you get ${coin(r.self)}`);
        if (r.everyone) parts.push(`everyone gets ${coin(r.everyone)}`);
        if (c.wonder) parts.push(`+${c.wonder} to the family Wonder`);
        const v = await ask({ pi: p.bot ? -1 : pi, kind: 'challenge', icon: c.icon, color: '#15c3c3', title: 'Family Challenge!',
          body: `<p class="q">${esc(c.text)}</p>${p.bot ? `<p>🤖 ${pn(p)} can't do this one with no arms and legs… can the family do it for them?</p>` : ''}<p class="hint">Reward: ${parts.join(', ')}</p>`, timer: c.timer || 0,
          buttons: [{ label: 'We did it! 🎉', value: 'yes', key: 'y', cls: 'green', primary: true }, { label: 'Not this time', value: 'no', key: 'n', cls: 'gray' }] });
        if (v === 'yes') {
          p.stats.challenges++;
          if (r.self) p.coins += r.self;
          if (r.everyone) S.players.forEach(q => q.coins += r.everyone);
          snd('win'); fx({ k: 'confetti', ms: 1500 });
          log(`🎯 Challenge done! ${parts.join(', ')}`);
          sync();
          if (c.wonder) await addWonder(c.wonder);
        } else {
          p.coins += CFG.challengeTry;
          log(`🎯 ${pn(p)} will get the next one! (+${CFG.challengeTry})`);
        }
      }
    },

    async duel(pi) {
      const others = S.players.map((q, i) => i).filter(i => i !== pi);
      const p = S.players[pi];
      if (!others.length) { log(`⚔️ ${pn(p)} takes on a solo challenge!`); await duel(pi, null); return; }
      const t = others.length === 1 ? others[0] : await ask({ pi, kind: 'duelPick', icon: '⚔️', color: '#ff8a3d', title: 'Duel Space!',
        body: `<p>Pick a friend for a quick duel!</p><p class="hint">Winner gets ${coin(CFG.duelWin)}, the other gets ${coin(CFG.duelLose)}. Nobody loses coins!</p>`,
        buttons: others.map((i, n) => ({ label: `${S.players[i].avatar} ${esc(S.players[i].name)}`, value: i, key: String(n + 1), cls: 'blue', primary: n === 0 })) });
      log(`⚔️ ${pn(p)} challenged ${pn(S.players[t])} to a duel!`);
      await duel(pi, t);
    },

    async lucky(pi, n, depth) {
      const p = S.players[pi];
      p.stats.lucky++;
      const s = await wheel(pi, C.luckyWheel, 'Lucky Wheel!', '🍀', '#2ecc71');
      cover('effects', 'lucky:' + s.effect);
      log(`🍀 ${pn(p)} spun: ${s.icon} ${esc(s.text)}`);
      await applyEffect(pi, s, depth);
    },

    async whirl(pi, n, depth) {
      const p = S.players[pi];
      const s = await wheel(pi, C.whirlWheel, 'Whirlpool Wheel!', '🌀', '#7a6cff');
      cover('effects', 'whirl:' + s.effect);
      log(`🌀 ${pn(p)} spun: ${s.icon} ${esc(s.text)}`);
      const bad = (s.effect === 'coins' && s.amount < 0) || (s.effect === 'move' && s.steps < 0) || s.effect === 'teleport';
      if (bad && s.effect !== 'coins' && useClover(p)) { sync(); await sleep(1300); return; }
      await applyEffect(pi, s, depth);
    },

    async item(pi) {
      const p = S.players[pi];
      const id = randomItem();
      cover('effects', 'chest');
      giveItem(p, id);
      fx({ k: 'confetti', ms: 800 });
      sync(); await sleep(1600);
    },

    async warp(pi, n, depth) {
      const t = ST('warp');
      banner(t.icon, `${esc(n.name || t.name)}!`, t.color, 'Zoooom!', 1100);
      await flyTo(pi, n.warpTo, t.icon);
      log(`${t.icon} ${pn(S.players[pi])} zoomed through the ${esc(n.name || t.name)}`);
      await land(pi, depth + 1);
    },

    async rocket(pi, n, depth) {
      const p = S.players[pi];
      const pool = reachableNodes().filter(id => id !== p.node && NODES[id].type !== 'rocket');
      const dests = shuffle(pool).slice(0, 3);
      snd('whoosh');
      const rt = ST('rocket');
      const to = await ask({ pi, kind: 'rocket', style: 'dock', title: `${rt.icon} ${esc(n.name || rt.name)}! Where to?`,
        body: 'Click a glowing place on the map, or press 1, 2 or 3.',
        buttons: dests.map((id, k) => ({ label: `${M.areas[NODES[id].area].icon} ${k + 1}`, value: id, key: String(k + 1), cls: 'blue', primary: k === 0 })),
        arrows: dests.map((id, k) => ({ node: id, value: id, label: M.areas[NODES[id].area].name })) });
      await flyTo(pi, to, rt.icon);
      log(`${rt.icon} ${pn(p)} flew to ${M.areas[NODES[to].area].name}`);
      await land(pi, depth + 1);
    },

    async well(pi) {
      await collectWell(pi);
    },

    async wonder(pi) {
      const p = S.players[pi];
      const w = C.wonders[S.wonder.idx % C.wonders.length];
      const amounts = [3, 6, 10];
      snd('card');
      const v = await ask({ pi, kind: 'wonder', icon: '🛠️', color: '#ffd166', title: 'Wonder Workshop',
        body: `<p>The family is building the <b>${w.icon} ${esc(w.name)}</b>! (${S.wonder.progress}/${S.wonderGoal})</p>
               <div class="wbar big"><i style="width:${Math.min(100, S.wonder.progress / S.wonderGoal * 100)}%"></i></div>
               <p>Donate coins and the island <b>doubles</b> them! When it's built, <b>everyone</b> gets ${coin(CFG.wonderReward)} and a present.</p>`,
        buttons: [...amounts.map((a, k) => ({ label: `Give ${a} 🪙`, value: a, key: String(k + 1), cls: 'green', disabled: p.coins < a })),
          { label: 'Maybe later', value: 0, key: 'n', cls: 'gray', primary: true }] });
      if (v > 0) {
        p.coins -= v;
        p.stats.kindness += v;
        cover('effects', 'donate');
        snd('coin');
        log(`💖 ${pn(p)} gave ${coin(v)} to the ${w.icon} ${esc(w.name)} (doubled!)`);
        await addWonder(v * 2);
      }
    },
  };

  async function collectWell(pi) {
    const p = S.players[pi];
    const amt = S.pot > 0 ? S.pot : 3;
    const had = S.pot > 0;
    S.pot = 0;
    p.coins += amt;
    cover('effects', 'well');
    snd('coin'); if (amt >= 8) fx({ k: 'confetti', ms: 1500 });
    log(`⛲ ${pn(p)} got ${coin(amt)} from the Wishing Well`);
    await ask({ pi, icon: '⛲', color: '#8f7bff', title: 'Wishing Well',
      body: `<p>Close your eyes and make a wish... ✨</p><p>${had ? 'You collect every coin in the well:' : 'The well is empty, but it sparkles and gives you'} <b>${coin(amt)}</b>!</p>`,
      buttons: [{ label: 'Wish granted! ✨', value: 1, primary: true }], auto: { secs: 7, value: 1 }, delay: 300 });
  }

  /*
   * applyEffect: used by Island Cards and the wheels. Effects are listed in content-data.js (cards).
   */
  async function applyEffect(pi, e, depth) {
    const p = S.players[pi];
    cover('effects', e.effect);
    switch (e.effect) {
      case 'coins':
        if (e.amount >= 0) { p.coins += e.amount; snd('coin'); burst(p.node, '🪙'); }
        else await loseCoins(p, -e.amount);
        sync(); await sleep(800);
        break;
      case 'move':
        if (e.steps > 0) { await walk(pi, e.steps); await land(pi, depth + 1); }
        else { await walkBack(pi, -e.steps); await land(pi, depth + 1); }
        break;
      case 'item':
        giveItem(p, e.item || randomItem());
        sync(); await sleep(1400);
        break;
      case 'everyone':
        S.players.forEach(q => q.coins += e.amount);
        snd('coin'); sync(); await sleep(900);
        break;
      case 'giftLowest': {
        const others = S.players.filter(q => q !== p);
        if (!others.length) {     // alone on the island: the island gives to the family Wonder instead
          p.stats.kindness += e.amount;
          banner('💖', 'Kind heart!', '#ff5d73', `The island puts ${e.amount * 2} into the family Wonder`, 1500);
          snd('coin'); sync(); await sleep(1300);
          await addWonder(e.amount * 2);
          break;
        }
        const low = others.reduce((a, b) => (b.coins < a.coins ? b : a));
        const give = Math.min(p.coins, e.amount);
        p.coins -= give;
        low.coins += give + e.amount;
        p.stats.kindness += give + 1;
        banner('💖', `${esc(p.name)} shared with ${esc(low.name)}!`, '#ff5d73', `${low.name} gets ${give + e.amount} coins`, 1500);
        log(`💖 ${pn(p)} shared with ${pn(low)}`);
        snd('coin'); sync(); await sleep(1400);
        break;
      }
      case 'wonder':
        await addWonder(e.amount);
        break;
      case 'starMove':
        moveStar(null, false);
        snd('whoosh'); burst(S.star, '⭐');
        sync(); await sleep(1300);
        break;
      case 'teleport': {
        const pool = reachableNodes().filter(id => id !== p.node);
        await flyTo(pi, pick(pool), '🦅');
        await land(pi, depth + 1);
        break;
      }
      case 'duel': {
        const others = S.players.map((q, i) => i).filter(i => i !== pi);
        await duel(pi, others.length ? pick(others) : null);   // alone? then it's a solo challenge
        break;
      }
      case 'well':
        await collectWell(pi);
        break;
      case 'none':
      default:
        sync(); await sleep(600);
    }
  }

  // ------------------------------------------------------------------ duels
  async function shareDuel(pi) {
    const p = S.players[pi];
    if (NODES[p.node].type === 'duel') return;
    const others = S.players.map((q, i) => i).filter(i => i !== pi && S.players[i].node === p.node);
    if (!others.length || S.duelRound === S.round) return;   // at most one of these per round keeps things moving
    const v = await ask({ pi, kind: 'shareDuel', icon: '⚔️', color: '#ff8a3d', title: 'Friendly duel?',
      body: `<p>You landed next to ${others.map(i => pn(S.players[i])).join(' & ')}!</p><p>Want a quick duel? Winner gets ${coin(CFG.duelWin)}, the other gets ${coin(CFG.duelLose)}.</p>`,
      buttons: [...others.map((i, n) => ({ label: `⚔️ vs ${S.players[i].avatar}`, value: i, key: String(n + 1), cls: 'green', primary: n === 0 })),
        { label: 'No thanks', value: -1, key: 'n', cls: 'gray' }] });
    if (v >= 0) await duel(pi, v);
  }

  async function duel(a, b) {
    if (S.turnFx) S.turnFx.dueled = true;
    S.duelRound = S.round;
    const pool = MiniGames.duelPool();
    const def = (IOW.forceDuel && MiniGames.byId[IOW.forceDuel]) || draw('duels', pool);
    if (b == null) {     // nobody to duel: beat the island's target score instead
      banner('🎯', 'Solo Challenge!', '#ff8a3d', `${esc(S.players[a].name)} vs the island record`, 1400);
      snd('whoosh'); sync();
      await sleep(1400);
      const r = await runMinigame({ id: def.id, mode: 'solo', slots: [a] });
      await mgResults(def, [a], r, 'soloDuel');
      return;
    }
    banner('⚔️', 'Friendly Duel!', '#ff8a3d', `${esc(S.players[a].name)} vs ${esc(S.players[b].name)}`, 1400);
    snd('whoosh'); sync();
    await sleep(1400);
    const r = await runMinigame({ id: def.id, mode: 'duel', slots: [a, b] });
    await mgResults(def, [a, b], r, 'duel');
  }

  // ------------------------------------------------------------------ end of round: mini-game or boss
  async function roundEnd() {
    const boss = S.round % S.bossEvery === 0;
    if (boss) await bossFight(); else await roundMinigame();
    if (mods().extraMinigame) await roundMinigame();
  }

  async function roundMinigame() {
    const pool = MiniGames.roundPool();
    const def = (IOW.forceMg && MiniGames.byId[IOW.forceMg]) || draw('mg', pool);
    S.focus = -1;
    banner('🎮', 'Mini-game time!', '#a66bff', `${def.icon} ${esc(def.name)}`, 1400);
    snd('whoosh'); sync();
    await sleep(1500);
    const slots = S.players.map((p, i) => i);
    const mode = def.kind === 'coop' ? 'coop' : slots.length === 1 ? 'solo' : 'ffa';   // alone: beat the target!
    const r = await runMinigame({ id: def.id, mode, slots });
    await mgResults(def, slots, r, mode);
  }

  async function bossFight() {
    const boss = (IOW.forceBoss && C.bosses.find(b => b.id === IOW.forceBoss)) || C.bosses[S.bossIdx % C.bosses.length];
    S.bossIdx++;
    S.focus = -1;
    snd('bad');
    fx({ k: 'cine', kind: 'boss', id: boss.id, icon: boss.icon });   // 3D board: the boss rises out of the sea
    banner(boss.icon, `${esc(boss.name)}!`, boss.color, 'BOSS BATTLE', 1500);
    sync();
    await sleep(1600);
    await ask({ icon: boss.icon, color: boss.color, title: `👹 ${esc(boss.name)}!`,
      body: `<p class="q">${esc(boss.intro)}</p><p class="hint">🤝 Team game! The whole family wins or loses together.</p>`,
      buttons: [{ label: "Let's do it! 💪", value: 1, primary: true, cls: 'green' }], auto: { secs: 12, value: 1 }, delay: 800 });
    const slots = S.players.map((p, i) => i);
    const r = await runMinigame({ id: boss.game, mode: 'coop', slots, boss });
    cover('bosses', boss.id + (r.win ? ':win' : ':lose'));
    const mult = mods().mgMult || 1;
    const coins = (r.win ? CFG.boss.winCoins : CFG.boss.loseCoins) * mult;
    const gifts = [];
    S.players.forEach(p => {
      p.coins += coins; p.stats.mgCoins += coins;
      if (r.win) { if (!p.stats.bosses.includes(boss.id)) p.stats.bosses.push(boss.id); const id = randomItem(); giveItem(p, id, true); gifts.push(ITEM(id).icon); }
    });
    S.mg.phase = 'results';
    if (r.win) { snd('win'); fx({ k: 'confetti', ms: 3500 }); } else snd('pay');
    log(r.win ? `${boss.icon} The family beat the ${esc(boss.name)}!` : `${boss.icon} The ${esc(boss.name)} got away`);
    await ask({ icon: r.win ? '🏆' : boss.icon, color: r.win ? '#2ecc71' : boss.color, title: r.win ? 'You did it, team!' : 'Nice try, team!',
      body: `<p class="q">${esc(r.text || '')}</p><p>${esc(r.win ? boss.win : boss.lose)}</p>
             <p>Everyone gets <b>${coin(coins)}</b>${r.win ? ` and a present: ${gifts.join(' ')}` : ''}${r.win ? ` · ${CFG.boss.winWonder} for the family Wonder!` : ''}</p>`,
      buttons: [{ label: 'Continue ▶', value: 1, primary: true, cls: 'green' }], auto: { secs: 14, value: 1 }, delay: 1500 });
    S.screen = 'board'; S.mg = null; sync();
    if (r.win) await addWonder(CFG.boss.winWonder);
  }

  // ------------------------------------------------------------------ running a mini-game (host simulation)
  async function runMinigame({ id, mode, slots, boss }) {
    const def = MiniGames.byId[id];
    cover('minigames', id + (mode === 'duel' ? ' (duel)' : ''));
    slots.forEach(pi => { const st = S.players[pi].stats; if (!st.minigames.includes(id)) st.minigames.push(id); });
    S.screen = 'mg'; S.dice = null; S.moving = null;
    S.mg = { seq: ++S.mgSeq, id, mode, slots, boss: boss ? { id: boss.id, name: boss.name, icon: boss.icon } : null,
      phase: 'intro', ready: slots.map(pi => !!(S.players[pi].away || S.players[pi].bot)), introSecs: 15, st: null };
    if (mode === 'solo' && def.soloGoal) S.mg.goal = def.soloGoal;
    mgLive = { def, down: slots.map(() => false), readyDone: null,
      // CPU control for buddies (and for anyone whose computer disconnected). In team games buddies always try their best.
      bots: slots.map(pi => ({ target: false, cur: false, q: [], last: 0, busy: 0,
        skill: BOT_SKILL[mode === 'coop' || S.players[pi].away ? 'normal' : (S.players[pi].level || 'normal')] })) };
    status(''); sync();
    await new Promise(res => {
      mgLive.readyDone = res;
      mgLive.readyTimer = setTimeout(res, T(S.mg.introSecs * 1000));
      if (S.mg.ready.every(Boolean)) res();
    });
    clearTimeout(mgLive.readyTimer);
    S.mg.phase = 'count'; sync();
    await sleep(2150);
    let st;
    try {
      st = def.init({ n: slots.length, players: slots.map(pi => ({ name: S.players[pi].name, avatar: S.players[pi].avatar, color: S.players[pi].color })), mode, boss: !!boss });
    } catch (e) { console.error('[minigame init]', id, e); st = { over: true }; }
    st.t = 0; st.fx = st.fx || []; st.fxId = st.fxId || 0;
    S.mg.st = st; S.mg.phase = 'play'; sync();
    await simulate(def, st);
    S.mg.phase = 'done'; sync();
    await sleep(1100);
    let r;
    try { r = def.result(st); } catch (e) { console.error('[minigame result]', id, e); r = null; }
    if (!r) r = def.kind === 'coop' ? { win: false, text: '' } : { scores: slots.map(() => 0) };
    if (mode === 'solo') r.st = st;      // solo targets look at the whole game state
    mgLive = null;
    return r;
  }

  /*
   * Mini-game CPU skill. def.bot(st, slot) says when a perfect player would hold the button; buddies react a bit
   * late (lag, in seconds) and sometimes get distracted for a moment (miss = chance per press), like real people.
   * Tweak these to make buddies easier or harder.
   */
  const BOT_SKILL = {
    easy:   { lag: [0.09, 0.26], miss: 0.22, rest: [0.3, 0.6], release: 0.5 },
    normal: { lag: [0.03, 0.12], miss: 0.08, rest: [0.2, 0.4], release: 0.5 },
  };
  const between = ([a, b]) => a + Math.random() * (b - a);
  function botStep(def, st, s, c) {
    let want;
    try { want = def.bot ? !!def.bot(st, s) : Math.random() < 0.3; } catch (e) { want = false; }
    if (st.t < c.busy && !c.cur) want = false;                    // distracted: no new presses
    if (want !== c.target) {
      if (want && Math.random() < c.skill.miss) c.busy = st.t + between(c.skill.rest);
      else {
        c.target = want;
        // presses/releases happen in order, each a little late (so fast mashing still works)
        c.last = Math.max(c.last + 0.02, st.t + between(c.skill.lag) * (want ? 1 : c.skill.release));
        c.q.push([c.last, want]);
      }
    }
    while (c.q.length && st.t >= c.q[0][0]) {
      const v = c.q.shift()[1];
      if (v !== c.cur) { c.cur = v; safeInput(def, st, s, v); }
    }
  }

  function safeInput(def, st, s, down) { try { def.input(st, s, down); } catch (e) { console.error('[minigame input]', def.id, e); } }

  function simulate(def, st) {
    return new Promise(res => {
      let last = performance.now(), lastB = 0;
      const iv = setInterval(() => {
        const now = performance.now();
        // catch up in small steps if the browser slowed this timer down (e.g. the host's tab is in the background)
        let rem = Math.min(1, (now - last) / 1000) * (IOW.speed || 1);
        last = now;
        while (rem > 1e-6 && !st.over) {
          const h = Math.min(rem, 1 / 60);
          rem -= h;
          st.t += h;
          S.mg.slots.forEach((pi, s) => {
            const p = S.players[pi];
            if (p.away || p.bot) botStep(def, st, s, mgLive.bots[s]);
          });
          try { def.tick(st, h); } catch (e) { console.error('[minigame tick]', def.id, e); st.over = true; }
          if (st.t > def.maxTime) st.over = true;
        }
        if (now - lastB >= 50 || st.over) { lastB = now; Sync.mg(S.mg.seq, st); }
        if (st.over) { clearInterval(iv); res(); }
      }, 1000 / 60);
    });
  }

  function onKey(msg, from) {
    if (!S || !S.mg || !mgLive) return;
    const pi = msg.pi, p = S.players[pi];
    if (!p || p.device !== from || p.away) return;
    const s = S.mg.slots.indexOf(pi);
    if (s < 0) return;
    if (S.mg.phase === 'intro') {
      if (msg.d && !S.mg.ready[s]) {
        S.mg.ready[s] = true;
        sync();
        if (S.mg.ready.every(Boolean) && mgLive.readyDone) mgLive.readyDone();
      }
      return;
    }
    if (S.mg.phase === 'play' && S.mg.st) {
      const d = !!msg.d;
      if (mgLive.down[s] === d) return;
      mgLive.down[s] = d;
      safeInput(mgLive.def, S.mg.st, s, d);
    }
  }

  // results + prizes for ffa / duel / co-op mini-games (bosses have their own, see bossFight)
  async function mgResults(def, slots, r, mode) {
    const mult = mode === 'duel' || mode === 'soloDuel' ? 1 : (mods().mgMult || 1);
    let body, title, icon = def.icon, color = '#a66bff';
    if (mode === 'coop') {
      const c = (r.win ? CFG.coopWin : CFG.coopLose) * mult;
      slots.forEach(pi => { const p = S.players[pi]; p.coins += c; p.stats.mgCoins += c; if (r.win) p.stats.mgWins++; });
      title = r.win ? 'Team win! 🎉' : 'Good teamwork!';
      icon = r.win ? '🏆' : def.icon;
      color = r.win ? '#2ecc71' : '#ffb020';
      body = `<p class="q">${esc(r.text || '')}</p><p>Everyone gets <b>${coin(c)}</b>${r.win ? ' and +5 for the family Wonder!' : ''}</p>`;
      if (r.win) { snd('win'); fx({ k: 'confetti', ms: 2500 }); } else snd('pay');
    } else if (mode === 'solo' || mode === 'soloDuel') {
      // one player and nobody else: did they beat the island's target?
      const pi = slots[0], p = S.players[pi];
      const sc = r.scores || [0];
      let win = false;
      try { win = def.soloWin ? !!def.soloWin(r.st || {}, sc[0]) : sc[0] > 0; } catch (e) { win = sc[0] > 0; }
      const c = mode === 'soloDuel' ? (win ? CFG.duelWin : CFG.duelLose + 1) : (win ? CFG.mgPrizes[0] : CFG.mgPrizes[1]) * mult;
      p.coins += c; p.stats.mgCoins += c;
      if (win) { if (mode === 'soloDuel') p.stats.duelWins++; else p.stats.mgWins++; }
      title = win ? 'Target smashed! 🎯' : 'Great try!';
      icon = win ? '🏅' : def.icon;
      color = win ? '#2ecc71' : '#ffb020';
      body = `<p class="q">${pn(p)}: <b>${esc((r.labels && r.labels[0]) || '')}</b></p>
        <p>🎯 Goal: ${esc(def.soloGoal || 'do your best')} ${win ? '✅' : '— so close!'}</p>
        <p>You get <b>+${coin(c)}</b>${win ? '' : ' for trying. Next time!'}</p>${mult > 1 ? '<p class="hint">🌈 Prizes doubled today!</p>' : ''}`;
      if (win) { snd('win'); fx({ k: 'confetti', ms: 2200 }); } else snd('coin');
      log(`🎯 ${def.icon} ${esc(def.name)}: ${pn(p)} ${win ? 'beat the target!' : 'had a great try'}`);
    } else {
      const sc = r.scores || slots.map(() => 0);
      const ranks = sc.map(x => sc.filter(y => y > x).length);
      const prize = rk => mode === 'duel' ? (rk === 0 ? CFG.duelWin : CFG.duelLose) : (CFG.mgPrizes[rk] != null ? CFG.mgPrizes[rk] : CFG.mgPrizes[CFG.mgPrizes.length - 1]) * mult;
      const rows = slots.map((pi, s) => ({ pi, s, rk: ranks[s], c: prize(ranks[s]), label: (r.labels && r.labels[s]) || '' })).sort((x, y) => x.rk - y.rk);
      rows.forEach(row => {
        const p = S.players[row.pi];
        p.coins += row.c; p.stats.mgCoins += row.c;
        if (row.rk === 0) { if (mode === 'duel') p.stats.duelWins++; else p.stats.mgWins++; }
      });
      const winners = rows.filter(x => x.rk === 0).map(x => S.players[x.pi]);
      title = winners.length > 1 ? "It's a tie!" : `${esc(winners[0].name)} wins!`;
      icon = winners.length > 1 ? '🤝' : winners[0].avatar;
      color = winners.length > 1 ? '#a66bff' : winners[0].color;
      body = `<table class="mg-res">${rows.map(x => { const p = S.players[x.pi]; return `<tr><td class="medal">${['🥇', '🥈', '🥉', '🎖️'][x.rk]}</td><td>${pn(p)}</td><td class="lbl">${esc(x.label)}</td><td class="won">+${coin(x.c)}</td></tr>`; }).join('')}</table>
        ${mult > 1 ? '<p class="hint">🌈 Prizes doubled today!</p>' : ''}`;
      snd('win'); fx({ k: 'confetti', ms: 1800 });
      log(`🎮 ${def.icon} ${esc(def.name)}: ${winners.map(pn).join(' & ')} won!`);
    }
    if (S.mg) S.mg.phase = 'results';
    await ask({ icon, color, title, body, buttons: [{ label: 'Continue ▶', value: 1, primary: true, cls: 'green' }], auto: { secs: 12, value: 1 }, delay: 1500 });
    S.screen = 'board'; S.mg = null; sync();
    if (mode === 'coop' && r.win) await addWonder(5);
  }

  // ================================================================== end of the game
  async function finishGame() {
    S.stage = 'bonus'; S.focus = -1; S.dice = null;
    S.screen = 'board'; S.mg = null;
    banner('🏁', 'The adventure is over!', '#ff7a59', 'Time for Bonus Stars…', 1600);
    snd('whoosh'); sync();
    await sleep(1700);
    const val = (p, stat) => stat === 'coins' ? p.coins : (p.stats[stat] || 0);
    const bonus = shuffle(C.bonusStars.slice()).slice(0, 2);
    for (const b of bonus) {
      const vals = S.players.map(p => val(p, b.stat));
      const max = Math.max(...vals);
      const winners = max > 0 ? S.players.filter((p, i) => vals[i] === max) : [];
      winners.forEach(p => { p.stars++; p.bonus.push({ icon: b.icon, name: b.name }); });
      cover('effects', 'bonus:' + b.id);
      snd(winners.length ? 'win' : 'card');
      await ask({ icon: b.icon, color: '#ffb020', title: `Bonus Star: ${esc(b.name)}`,
        body: `<p>${esc(b.desc)}…</p><p class="q">${winners.length ? winners.map(pn).join(' & ') + ' +1 ⭐' : 'Nobody this time!'}</p>`,
        buttons: [{ label: 'Wow! ⭐', value: 1, primary: true }], auto: { secs: 9, value: 1 }, delay: 900 });
    }
    // places: most stars, then coins
    const score = p => p.stars * 10000 + p.coins;
    const rows = S.players.map((p, i) => ({ pi: i, stars: p.stars, coins: p.coins, place: S.players.filter(q => score(q) > score(p)).length, awards: [], bonus: p.bonus }));
    rows.sort((a, b) => a.place - b.place);
    const alone = S.players.length === 1;
    rows.filter(r => r.place === 0).forEach(r => r.awards.push(alone
      ? { icon: '🏝️', title: 'Solo Explorer', desc: r.stars ? `Found ${r.stars} star${r.stars === 1 ? '' : 's'} all by yourself!` : 'Explored the whole island all by yourself!' }
      : { icon: '🏆', title: 'Treasure Champion', desc: 'Most stars on the island!' }));
    // hand out awards so that as many different players as possible get one
    // (people first: CPU buddies only get the awards nobody else could)
    const left = shuffle(C.awards.slice());
    [false, true].forEach(bots => {
      left.slice().forEach(a => {
        let best = null, bv = 0;
        rows.filter(r => !r.awards.length && !!S.players[r.pi].bot === bots).forEach(r => { const v = val(S.players[r.pi], a.stat); if (v > bv) { bv = v; best = r; } });
        if (best) { best.awards.push(a); left.splice(left.indexOf(a), 1); }
      });
    });
    rows.forEach(r => {
      if (r.awards.length) return;
      r.awards.push(S.players[r.pi].bot ? { icon: '🤖', title: 'Best Buddy', desc: 'Beep boop! Thanks for playing with me!' } : { icon: '🌟', title: 'Super Sport', desc: 'Played with a big smile!' });
    });
    rows.forEach(r => {
      const p = S.players[r.pi], s = p.stats;
      r.g = { stars: p.stars, coins: p.coins, mgWins: s.mgWins, mgCoins: s.mgCoins, duelWins: s.duelWins, steps: s.steps, kindness: s.kindness,
        itemsUsed: s.itemsUsed, itemsBought: s.itemsBought, lucky: s.lucky, challenges: s.challenges, quizRight: s.quizRight,
        areas: s.areas.length, lagoon: s.lagoon, champion: r.place === 0 && !alone, bosses: s.bosses.slice(), wonders: s.wonders, minigames: s.minigames.slice(), map: S.map };
    });
    const built = S.wonder.built;
    const bosses = [...new Set(S.players.flatMap(p => p.stats.bosses))].map(id => C.bosses.find(b => b.id === id).icon);
    const team = [
      built.length ? `Together you built <b>${built.length}</b> Wonder${built.length > 1 ? 's' : ''}: <span class="big-emo">${built.join(' ')}</span>` : `The family Wonder was ${Math.round(S.wonder.progress / S.wonderGoal * 100)}% built. Next time!`,
      bosses.length ? `You beat: <span class="big-emo">${bosses.join(' ')}</span>` : '',
    ].filter(Boolean).join(' · ');
    S.final = { gameId: S.gameId, rows, team };
    S.stage = 'over'; S.screen = 'results'; S.prompt = null;
    clearSave();
    sync();
  }

  // ================================================================== network events
  function onHello(msg, from) {
    if (!S) return;
    Object.entries(msg.hats || {}).forEach(([id, hat]) => {
      const p = S.players.find(q => q.id === id && q.device === from);
      if (p && C.hats.some(h => h.icon === hat)) p.hat = hat;
    });
    sync();
  }
  function onPeerLeave(id) {
    if (!S) return;
    const gone = S.players.filter(p => p.device === id && !p.away);
    if (!gone.length) return;
    gone.forEach(p => { p.away = true; });
    const names = gone.map(p => p.avatar + ' ' + p.name).join(' & ');
    toast(`📡 ${names} disconnected. This computer will play for them.`);
    log(`📡 ${gone.map(pn).join(' & ')} disconnected: the host plays for them now`);
    if (S.mg && S.mg.phase === 'intro') {
      S.mg.slots.forEach((pi, s) => { if (S.players[pi].away) S.mg.ready[s] = true; });
      if (S.mg.ready.every(Boolean) && mgLive && mgLive.readyDone) mgLive.readyDone();
    }
    sync();
  }

  window.Game = {
    newGame, continueGame, loadSave, clearSave,
    handlers: { act: onAct, key: onKey, hello: onHello, peerLeave: onPeerLeave },
    finishNow() { if (S && S.stage !== 'over') { S.finishNow = true; toast('🏁 The game will end after this turn.'); } },
    get state() { return S; },
    again() {
      if (!S) return;
      const players = S.players.filter(p => !p.bot).map(p => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, device: p.away ? Net.myId : p.device }));
      const hats = {}; S.players.forEach(p => { hats[p.id] = p.hat; });
      newGame(players, S.settings);
      S.players.forEach(p => { if (hats[p.id] && !p.bot) p.hat = hats[p.id]; });
    },
  };
})();
