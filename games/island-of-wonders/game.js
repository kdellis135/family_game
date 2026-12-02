/*
 * ISLAND OF WONDERS — game logic.
 * Content (places, cards, quiz questions, numbers) lives in board-data.js.
 */
(function () {
  'use strict';

  const D = window.BOARD_DATA;
  const C = D.settings;
  const N = D.spaces.length;
  const SAVE_KEY = 'familyGame.islandOfWonders.save.v1';

  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const round5 = x => Math.max(5, Math.round(x / 5) * 5);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  let S = null;                  // the whole game state (saved to localStorage)
  let busy = false;              // true while dice/moves/cards are happening
  let chosenRounds = C.roundOptions[1].rounds;
  let rocketResolve = null;
  let modalKeyHandler = null;
  let lastCoins = [];
  const decks = { surprise: [], challenge: [] };

  // ================================================================ helpers
  const cur = () => S.players[S.turn];
  const tileEl = i => document.querySelector(`.tile[data-i="${i}"]`);
  const pname = p => `<b style="color:${p.color}">${p.avatar} ${esc(p.name)}</b>`;
  const coin = n => `🪙 ${n}`;

  function gridPos(i) {
    if (i <= 7) return [8, 8 - i];
    if (i <= 14) return [8 - (i - 7), 1];
    if (i <= 21) return [1, 1 + (i - 14)];
    return [1 + (i - 21), 8];
  }

  function drawCard(kind) {
    const src = kind === 'surprise' ? D.surprises : D.challenges;
    if (!decks[kind].length) decks[kind] = shuffle(src.map((_, i) => i));
    return src[decks[kind].pop()];
  }

  function ownsSet(pi, group) {
    return D.spaces.every((s, i) => s.group !== group || (S.owners[i] && S.owners[i].owner === pi));
  }
  function ownedBy(pi) { return Object.keys(S.owners).map(Number).filter(i => S.owners[i].owner === pi); }
  function upgradeCost(i) { return round5(D.spaces[i].price * C.upgradeCost); }
  function feeFor(i, level, owner) {
    const sp = D.spaces[i];
    let r = sp.price * C.rentBase * C.levelMult[level];
    if (owner != null && ownsSet(owner, sp.group)) r *= C.setBonus;
    return round5(r);
  }
  function rentOf(i) { const o = S.owners[i]; return feeFor(i, o.level, o.owner); }
  function wonderGoal() { return C.wonderGoalPerPlayer * S.players.length; }
  function currentWonder() { return D.wonders[S.wonder.idx % D.wonders.length]; }
  function placesWorth(pi) {
    return ownedBy(pi).reduce((sum, i) => sum + D.spaces[i].price + S.owners[i].level * upgradeCost(i), 0);
  }
  function canUpgradeNow(i) {
    const o = S.owners[i];
    return o && S.phase !== 'over' && o.owner === S.turn && o.level < 3 &&
      ownsSet(S.turn, D.spaces[i].group) && (S.phase === 'roll' || S.phase === 'end');
  }

  function log(html) {
    S.log.unshift(html);
    S.log = S.log.slice(0, 25);
    renderLog();
  }

  function save() { if (S && S.phase !== 'over') localStorage.setItem(SAVE_KEY, JSON.stringify(S)); }

  // ================================================================ money
  function gain(p, amt) { p.coins += amt; FX.play('coin'); renderPlayers(); }

  // Pay coins to another player, the Wishing Well, or the bank (dest = null).
  async function charge(p, amt, dest) {
    const paid = Math.min(p.coins, amt);
    p.coins -= paid;
    if (dest === 'well') S.pot += paid;
    else if (dest && typeof dest === 'object') dest.coins += paid;
    FX.play('pay');
    renderAll();
    if (p.coins <= 0) await helpingHand(p);
    return paid;
  }

  async function helpingHand(p) {
    FX.play('card');
    await modal({
      icon: '🧚', color: '#ff7ad9', title: 'The Island Fairy appears!',
      body: `<p>${pname(p)} ran out of coins!</p><p>The fairy waves her wand and gives you <b>${coin(C.helpingHand)}</b>. Nobody is ever out on Wonder Island! ✨</p>`,
      buttons: [{ label: 'Thank you, fairy! ✨', value: 1, primary: true, cls: 'purple' }],
    });
    p.coins += C.helpingHand;
    log(`🧚 The Island Fairy helped ${pname(p)} with ${coin(C.helpingHand)}`);
    renderAll();
  }

  // ================================================================ modal
  function modal({ icon, title, body, color, buttons, onOpen }) {
    return new Promise(resolve => {
      const ov = $('#modal'), card = $('#modalCard');
      card.style.setProperty('--mc', color || '#3fa7ff');
      card.innerHTML = `<div class="m-icon">${icon || '✨'}</div><h2>${title || ''}</h2><div class="m-body">${body || ''}</div><div class="m-btns"></div>`;
      const box = card.querySelector('.m-btns');
      const single = buttons.length === 1;
      buttons.forEach(b => {
        const el = document.createElement('button');
        el.className = 'btn ' + (b.cls || '');
        const hint = b.key ? b.key.toUpperCase() : (b.primary || single) ? 'Space' : '';
        el.innerHTML = b.label + (hint ? `<kbd>${hint}</kbd>` : '');
        el.disabled = !!b.disabled;
        el.onclick = () => close(b.value);
        box.appendChild(el);
      });
      ov.hidden = false;
      card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
      if (document.activeElement) document.activeElement.blur();
      const cleanup = onOpen ? onOpen(card) : null;

      function close(v) {
        ov.hidden = true;
        modalKeyHandler = null;
        if (cleanup) cleanup();
        FX.play('click');
        resolve(v);
      }
      modalKeyHandler = e => {
        const k = e.key.toLowerCase();
        let b = buttons.find(x => x.key && x.key.toLowerCase() === k && !x.disabled);
        if (!b && (k === ' ' || k === 'enter')) {
          b = buttons.find(x => x.primary && !x.disabled) || (single && !buttons[0].disabled ? buttons[0] : null);
        }
        if (b) { e.preventDefault(); close(b.value); }
      };
    });
  }
  const OK = (label = 'OK!') => [{ label, value: 1, primary: true }];

  // ================================================================ setup screen
  function showSetup() {
    $('#setup').hidden = false; $('#game').hidden = true; $('#results').hidden = true;
    Family.mountRosterEditor($('#roster'), { min: 2, max: 4 });

    const box = $('#lengths');
    box.innerHTML = '';
    C.roundOptions.forEach(o => {
      const b = document.createElement('button');
      b.className = 'len-btn' + (o.rounds === chosenRounds ? ' sel' : '');
      b.innerHTML = `${o.label}<small>${o.rounds} rounds · ~${Math.round(o.rounds * 3.5)} min</small>`;
      b.onclick = () => { chosenRounds = o.rounds; FX.play('click'); showSetup(); };
      box.appendChild(b);
    });

    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { /* ignore */ }
    const cb = $('#continueBtn');
    cb.hidden = !saved;
    if (saved) {
      cb.innerHTML = `▶ Continue saved game <small style="opacity:.85">(round ${saved.round}/${saved.maxRounds})</small>`;
      cb.onclick = () => { S = saved; S.phase = 'roll'; enterGame(); };
    }
  }

  function startNew() {
    const roster = Family.activePlayers();
    if (roster.length < 2) { FX.toast('Pick at least 2 players!'); return; }
    S = {
      players: roster.map(p => ({
        name: p.name, avatar: p.avatar, color: p.color,
        pos: 0, coins: C.startCoins, shield: 0,
        stats: { donated: 0, kindness: 0, doubles: 0, challenges: 0, feesEarned: 0, laps: 0, upgrades: 0 },
      })),
      owners: {},
      turn: 0, round: 1, maxRounds: chosenRounds,
      pot: 0, extraRolls: 0,
      wonder: { idx: 0, progress: 0, built: [] },
      log: [], phase: 'roll',
    };
    log(`🏝️ Welcome to the Island of Wonders! First team project: <b>${currentWonder().icon} ${currentWonder().name}</b>`);
    FX.play('buy');
    enterGame();
  }

  function enterGame() {
    $('#setup').hidden = true; $('#results').hidden = true; $('#game').hidden = false;
    buildBoard();
    buildPlayerCards();
    lastCoins = S.players.map(p => p.coins);
    renderAll();
    save();
    turnBanner();
  }

  // ================================================================ board building & rendering
  function buildBoard() {
    const board = $('#board');
    board.querySelectorAll('.tile').forEach(t => t.remove());
    D.spaces.forEach((sp, i) => {
      const [r, c] = gridPos(i);
      const t = document.createElement('div');
      t.className = `tile type-${sp.type}` + (i % 7 === 0 ? ' corner' : '');
      t.dataset.i = i;
      t.style.gridRow = r; t.style.gridColumn = c;
      let inner = '';
      if (sp.type === 'prop') {
        t.style.setProperty('--g', D.groups[sp.group].color);
        inner = `<div class="band"></div><div class="t-icon">${sp.icon}</div><div class="t-name">${sp.name}</div><div class="t-price">${coin(sp.price)}</div>
                 <div class="owner"><span class="o-av"></span><span class="o-lvl"></span></div>`;
      } else {
        const sub = { start: `+${C.passStart} 🪙`, well: '', troll: `Toll ${C.trollToll}`, picnic: 'Treats for all', rocket: 'Fly anywhere!' }[sp.type] || '';
        inner = `<div class="t-icon">${sp.icon}</div><div class="t-name">${sp.name}</div><div class="t-sub">${sub}</div>`;
      }
      t.innerHTML = inner + '<div class="tokens"></div>';
      t.title = sp.name;
      t.addEventListener('click', () => onTileClick(i));
      board.appendChild(t);
    });
  }

  function buildPlayerCards() {
    const box = $('#players');
    box.innerHTML = '';
    S.players.forEach((p, i) => {
      const el = document.createElement('div');
      el.className = 'pcard';
      el.id = 'pcard' + i;
      el.style.borderColor = p.color;
      el.innerHTML = `
        <div class="av" style="background:${Family.lighten(p.color, .6)}">${p.avatar}</div>
        <div class="nm">${esc(p.name)}</div>
        <div class="coins"></div>
        <div class="meta"></div>
        <div class="turn-tag" style="background:${p.color}">Your turn!</div>`;
      box.appendChild(el);
    });
  }

  function renderPlayers() {
    S.players.forEach((p, i) => {
      const el = document.getElementById('pcard' + i);
      if (!el) return;
      el.classList.toggle('active', i === S.turn && S.phase !== 'over');
      el.querySelector('.coins').textContent = coin(p.coins);
      const dots = ownedBy(i).sort((a, b) => a - b)
        .map(k => `<span class="dot" title="${D.spaces[k].name}" style="background:${D.groups[D.spaces[k].group].color}"></span>`).join('');
      el.querySelector('.meta').innerHTML = dots + (p.shield ? `<span class="shield" title="Next visit fee is free">🍀</span>` : '');
      const diff = p.coins - (lastCoins[i] ?? p.coins);
      if (diff !== 0) {
        const f = document.createElement('div');
        f.className = 'float ' + (diff > 0 ? 'plus' : 'minus');
        f.textContent = (diff > 0 ? '+' : '') + diff;
        el.appendChild(f);
        setTimeout(() => f.remove(), 1400);
      }
      lastCoins[i] = p.coins;
    });
  }

  function renderTiles() {
    D.spaces.forEach((sp, i) => {
      const t = tileEl(i);
      if (sp.type !== 'prop') return;
      const o = S.owners[i];
      t.classList.toggle('owned', !!o);
      t.classList.toggle('can-up', !busy && !!o && canUpgradeNow(i));
      if (o) {
        const p = S.players[o.owner];
        t.style.borderColor = p.color;
        const av = t.querySelector('.o-av');
        av.textContent = p.avatar;
        av.style.background = Family.lighten(p.color, .55);
        t.querySelector('.o-lvl').textContent = D.levels[o.level].icon;
        t.title = `${sp.name} — owned by ${p.name} · visit fee ${rentOf(i)}`;
      } else {
        t.style.borderColor = 'transparent';
        t.title = `${sp.name} — ${sp.price} coins`;
      }
    });
  }

  function renderTokens() {
    document.querySelectorAll('.tile .tokens').forEach(t => t.innerHTML = '');
    S.players.forEach((p, i) => {
      const tok = document.createElement('div');
      tok.className = 'token' + (i === S.turn ? ' cur' : '');
      tok.style.background = p.color;
      tok.textContent = p.avatar;
      tok.title = p.name;
      tileEl(p.pos).querySelector('.tokens').appendChild(tok);
    });
  }

  function renderCenter() {
    const p = cur();
    const ri = $('#roundInfo');
    ri.textContent = `Round ${Math.min(S.round, S.maxRounds)} / ${S.maxRounds}`;
    ri.classList.toggle('last', S.round >= S.maxRounds);

    const ti = $('#turnInfo');
    ti.style.setProperty('--pc', p.color);
    let hint = 'Press Space or click Roll!';
    if (S.phase === 'end') hint = 'All done? Pass to the next player.';
    if (S.phase === 'pickRocket') hint = '🚀 Click any space to fly there!';
    if (S.phase === 'moving') hint = 'Off we go...';
    const upgradable = ownedBy(S.turn).some(canUpgradeNow);
    if (upgradable && (S.phase === 'roll' || S.phase === 'end')) hint += ' Tip: click your glowing ⬆ places to upgrade!';
    ti.innerHTML = `<span class="ti-av">${p.avatar}</span><div><div class="ti-name" style="color:${p.color}">${esc(p.name)}'s turn</div><div class="ti-hint">${hint}</div></div>`;

    $('#rollBtn').hidden = S.phase === 'end';
    $('#rollBtn').disabled = busy || S.phase !== 'roll';
    $('#endBtn').hidden = S.phase !== 'end';
    $('#endBtn').disabled = busy;

    const w = currentWonder();
    const goal = wonderGoal();
    const pct = Math.min(100, Math.round(S.wonder.progress / goal * 100));
    $('#wonderBox').innerHTML = `
      <div class="wt"><span>Team project: ${w.icon} ${w.name}</span><small>${S.wonder.progress} / ${goal}</small></div>
      <div class="wbar"><i style="width:${pct}%"></i></div>
      <div class="built">${S.wonder.built.length ? 'Built together: ' + S.wonder.built.join(' ') : 'Donate at 🛠️ Wonder Workshops. Everyone wins when it\'s done!'}</div>`;
    $('#potBox').innerHTML = `<div>⛲ Wishing Well</div><div class="pot-n">${coin(S.pot)}</div>`;
  }

  function renderLog() {
    $('#log').innerHTML = S.log.map(l => `<li>${l}</li>`).join('');
  }

  function renderAll() {
    renderPlayers(); renderTiles(); renderTokens(); renderCenter(); renderLog();
  }

  function flashTile(i) {
    const t = tileEl(i);
    t.classList.remove('landed'); void t.offsetWidth; t.classList.add('landed');
  }

  async function turnBanner() {
    const p = cur();
    const b = $('#banner');
    b.innerHTML = `<span class="b-av" style="background:${Family.lighten(p.color, .5)}">${p.avatar}</span><span style="color:${p.color}">${esc(p.name)}'s turn!</span>`;
    b.classList.add('show');
    FX.play('pop');
    await sleep(1100);
    b.classList.remove('show');
  }

  // ================================================================ dice & movement
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  function setDie(el, v) {
    el.innerHTML = Array.from({ length: 9 }, (_, k) => `<span class="${PIPS[v].includes(k + 1) ? 'pip' : ''}"></span>`).join('');
  }
  const d6 = () => 1 + (Math.random() * 6 | 0);

  async function animateDice() {
    const d1 = $('#die1'), d2 = $('#die2');
    d1.classList.add('rolling'); d2.classList.add('rolling');
    FX.play('dice');
    for (let k = 0; k < 9; k++) { setDie(d1, d6()); setDie(d2, d6()); await sleep(65); }
    const a = d6(), b = d6();
    setDie(d1, a); setDie(d2, b);
    d1.classList.remove('rolling'); d2.classList.remove('rolling');
    await sleep(250);
    return [a, b];
  }

  function passStart(p) {
    p.coins += C.passStart;
    p.stats.laps++;
    FX.play('coin');
    log(`⛵ ${pname(p)} sailed past Sunny Harbor: +${coin(C.passStart)}`);
    renderPlayers();
  }

  async function moveSteps(p, steps) {
    const dir = steps > 0 ? 1 : -1;
    const speed = Math.abs(steps) > 8 ? 110 : 180;
    for (let k = 0; k < Math.abs(steps); k++) {
      p.pos = (p.pos + dir + N) % N;
      if (dir > 0 && p.pos === 0) passStart(p);
      renderTokens();
      FX.play('step');
      await sleep(speed);
    }
    flashTile(p.pos);
  }

  async function moveTo(p, target) { await moveSteps(p, (target - p.pos + N) % N); }

  // ================================================================ turn flow
  async function roll() {
    if (busy || !S || S.phase !== 'roll') return;
    busy = true;
    S.phase = 'moving';
    renderAll();
    const p = cur();
    const [a, b] = await animateDice();
    const dbl = a === b;
    if (dbl) p.stats.doubles++;
    log(`🎲 ${pname(p)} rolled ${a} + ${b} = <b>${a + b}</b>${dbl ? ' — doubles! 🎉' : ''}`);
    await moveSteps(p, a + b);
    await resolveSpace(p, 0);
    if (S.phase === 'over') { busy = false; return; }
    if (dbl && S.extraRolls < 1) {
      S.extraRolls++;
      S.phase = 'roll';
      FX.toast(`Doubles! ${p.name} rolls again 🎲`);
    } else {
      S.phase = 'end';
    }
    busy = false;
    renderAll();
  }

  function endTurn() {
    if (busy || !S || S.phase !== 'end') return;
    S.extraRolls = 0;
    S.turn = (S.turn + 1) % S.players.length;
    if (S.turn === 0) {
      S.round++;
      if (S.round > S.maxRounds) { finishGame(); return; }
      if (S.round === S.maxRounds) FX.toast('🌅 Last round! Make it count!');
      log(`🌞 Round ${S.round} begins!`);
    }
    S.phase = 'roll';
    save();
    renderAll();
    turnBanner();
  }

  async function resolveSpace(p, depth) {
    if (depth > 3) return;
    const i = p.pos, sp = D.spaces[i];
    switch (sp.type) {
      case 'start':
        gain(p, C.landOnStartBonus);
        log(`⛵ ${pname(p)} landed right on Sunny Harbor: bonus +${coin(C.landOnStartBonus)}`);
        await modal({ icon: '⛵', color: '#3fc6ff', title: 'Perfect landing!', body: `<p>Landing exactly on Sunny Harbor gives you a bonus <b>${coin(C.landOnStartBonus)}</b>!</p>`, buttons: OK('Yay!') });
        break;
      case 'prop': await landProp(p, i); break;
      case 'surprise': await doSurprise(p, depth); break;
      case 'challenge': await doChallenge(p); break;
      case 'wonder': await doWonder(p); break;
      case 'troll': await doTroll(p); break;
      case 'picnic': await doPicnic(p); break;
      case 'well': await doWell(p); break;
      case 'rocket': await doRocket(p, depth); break;
    }
    renderAll();
  }

  // ---------------------------------------------------------------- places
  async function landProp(p, i) {
    const sp = D.spaces[i];
    const g = D.groups[sp.group];
    const o = S.owners[i];
    if (!o) {
      const can = p.coins >= sp.price;
      const partner = D.spaces.findIndex((s, k) => k !== i && s.group === sp.group);
      const partnerOwner = S.owners[partner] ? S.players[S.owners[partner].owner] : null;
      const v = await modal({
        icon: sp.icon, color: g.color, title: sp.name,
        body: `<p>A lovely spot in <b style="color:${g.color}">${g.name}</b>!</p>
               <p>Price: <b>${coin(sp.price)}</b> · Visitors pay you <b>${feeFor(i, 0, null)}</b>+</p>
               <p class="hint">${partnerOwner ? `${partnerOwner.avatar} ${esc(partnerOwner.name)} owns the other ${g.name} place.` : `Own both ${g.name} places to unlock upgrades!`}</p>
               ${can ? '' : '<p><i>Not enough coins yet. Maybe next time!</i></p>'}`,
        buttons: [
          { label: 'Buy it! 🏷️', key: 'b', value: 'buy', cls: 'green', primary: true, disabled: !can },
          { label: 'Not now', key: 'n', value: 'skip', cls: 'gray', primary: !can },
        ],
      });
      if (v === 'buy') {
        p.coins -= sp.price;
        S.owners[i] = { owner: S.turn, level: 0 };
        FX.play('buy');
        log(`🏷️ ${pname(p)} bought ${sp.icon} <b>${sp.name}</b>`);
        if (ownsSet(S.turn, sp.group)) {
          FX.confetti(1500);
          FX.toast(`${p.avatar} ${p.name} owns all of ${g.name}! Upgrades unlocked!`);
          log(`🎨 ${pname(p)} completed <b style="color:${g.color}">${g.name}</b>! Visit fees ×${C.setBonus}`);
        }
      }
    } else if (o.owner === S.turn) {
      if (o.level < 3) await offerUpgrade(p, i, true);
      else {
        gain(p, 20);
        await modal({ icon: '🏰', color: g.color, title: 'Home sweet castle!', body: `<p>You relax at your castle and find <b>${coin(20)}</b> under the cushions.</p>`, buttons: OK() });
      }
    } else {
      const owner = S.players[o.owner];
      const fee = rentOf(i);
      if (p.shield > 0) {
        p.shield--;
        FX.play('card');
        log(`🍀 ${pname(p)} visited ${sp.name} for free with a lucky clover`);
        await modal({ icon: '🍀', color: '#2ecc71', title: 'Lucky clover!', body: `<p>Your lucky clover makes this visit to ${pname(owner)}'s ${sp.name} <b>free</b>!</p>`, buttons: OK() });
      } else {
        await modal({
          icon: sp.icon, color: owner.color, title: `Visiting ${esc(owner.name)}'s ${sp.name}`,
          body: `<p>What a lovely visit! ${D.levels[o.level].icon}</p><p>Leave a <b>${coin(fee)}</b> visit fee for ${pname(owner)}.</p>`,
          buttons: [{ label: `Pay ${fee} 🪙`, value: 1, primary: true }],
        });
        const paid = await charge(p, fee, owner);
        owner.stats.feesEarned += paid;
        log(`🎟️ ${pname(p)} visited ${sp.icon} ${sp.name} and paid ${pname(owner)} ${coin(paid)}`);
      }
    }
  }

  async function offerUpgrade(p, i, fromLanding) {
    const sp = D.spaces[i], o = S.owners[i];
    const g = D.groups[sp.group];
    const cost = upgradeCost(i);
    const next = D.levels[o.level + 1];
    const hasSet = ownsSet(S.turn, sp.group);
    const rows = D.levels.map((l, k) => `<tr class="${k === o.level ? 'cur' : ''}"><td>${l.icon || '⛺'} ${l.name}</td><td>visit fee ${coin(feeFor(i, k, S.turn))}</td></tr>`).join('');
    const v = await modal({
      icon: sp.icon, color: g.color,
      title: fromLanding ? `Welcome home to ${sp.name}!` : `Upgrade ${sp.name}?`,
      body: `<p>Build a ${next.icon} <b>${next.name}</b> for <b>${coin(cost)}</b>?</p><table>${rows}</table>
             ${!hasSet && fromLanding ? '<p class="hint">Tip: own both places of a color to upgrade any time on your turn.</p>' : ''}`,
      buttons: [
        { label: `Upgrade ${next.icon}`, key: 'u', value: true, cls: 'green', primary: true, disabled: p.coins < cost },
        { label: 'Not now', key: 'n', value: false, cls: 'gray', primary: p.coins < cost },
      ],
    });
    if (v) {
      p.coins -= cost;
      o.level++;
      p.stats.upgrades++;
      FX.play('buy');
      if (o.level === 3) FX.confetti(1200);
      log(`🔨 ${pname(p)} upgraded ${sp.icon} ${sp.name} to a ${next.icon} ${next.name}`);
    }
    renderAll();
  }

  // ---------------------------------------------------------------- surprises
  async function doSurprise(p, depth) {
    const c = drawCard('surprise');
    FX.play('card');
    await modal({ icon: c.icon, color: '#ff7ad9', title: 'Surprise!', body: `<p class="q">${c.text}</p>`, buttons: OK() });
    log(`🎁 ${pname(p)}: ${c.text}`);
    switch (c.effect) {
      case 'coins':
        if (c.amount >= 0) gain(p, c.amount);
        else await charge(p, -c.amount, 'well');
        break;
      case 'move':
        await moveSteps(p, c.steps);
        await resolveSpace(p, depth + 1);
        break;
      case 'goto':
        await moveTo(p, c.target);
        await resolveSpace(p, depth + 1);
        break;
      case 'everyone':
        S.players.forEach(q => q.coins += c.amount);
        FX.play('coin');
        break;
      case 'collectFromEach':
        for (const q of S.players) if (q !== p) await charge(q, c.amount, p);
        break;
      case 'wonder':
        await addWonder(c.amount);
        break;
      case 'shield':
        p.shield++;
        break;
      case 'freeUpgrade': {
        const mine = ownedBy(S.turn).filter(i => S.owners[i].level < 3).sort((a, b) => S.owners[a].level - S.owners[b].level);
        if (mine.length) {
          const i = mine[0];
          S.owners[i].level++;
          p.stats.upgrades++;
          FX.play('buy');
          FX.toast(`🔨 ${D.spaces[i].name} became a ${D.levels[S.owners[i].level].name}!`);
          log(`🔨 The beavers upgraded ${pname(p)}'s ${D.spaces[i].name}`);
        } else {
          gain(p, 60);
          FX.toast('No places to upgrade yet, so the beavers gave you 60 coins!');
        }
        break;
      }
      case 'shareWithLowest': {
        const others = S.players.filter(q => q !== p);
        const lowest = others.reduce((a, b) => (b.coins < a.coins ? b : a));
        const paid = await charge(p, c.amount, lowest);
        p.stats.kindness += paid;
        log(`💖 ${pname(p)} shared ${coin(paid)} with ${pname(lowest)}`);
        break;
      }
    }
    renderAll();
  }

  // ---------------------------------------------------------------- family challenges
  function rewardText(c) {
    const parts = [];
    if (c.reward.self) parts.push(`you get ${coin(c.reward.self)}`);
    if (c.reward.everyone) parts.push(`everyone gets ${coin(c.reward.everyone)}`);
    if (c.wonder) parts.push(`+${c.wonder} to the team Wonder`);
    return parts.join(', ');
  }

  async function doChallenge(p) {
    const c = drawCard('challenge');
    FX.play('card');
    if (c.type === 'quiz') {
      const v = await modal({
        icon: c.icon, color: '#3fa7ff', title: 'Quiz Time!',
        body: `<p>${pname(p)}, can you answer this?</p><p class="q">${c.q}</p><p class="hint">The family can give hints! 😉 · Reward: ${coin(c.reward)}</p>`,
        buttons: c.choices.map((ch, k) => ({ label: ch, key: String(k + 1), value: k, cls: 'blue' })),
      });
      if (v === c.answer) {
        FX.play('win'); FX.confetti(1200);
        p.coins += c.reward; p.stats.challenges++;
        log(`🧠 ${pname(p)} answered the quiz correctly: +${coin(c.reward)}`);
        await modal({ icon: '🎉', color: '#2ecc71', title: 'Correct!', body: `<p>Brilliant! <b>+${coin(c.reward)}</b></p>`, buttons: OK('Woohoo!') });
      } else {
        FX.play('bad');
        p.coins += 10;
        log(`🤔 ${pname(p)} had a good try at the quiz (+${coin(10)})`);
        await modal({ icon: '🤔', color: '#ffb020', title: 'Good try!', body: `<p>The answer was <b>${c.choices[c.answer]}</b>.</p><p>Here's ${coin(10)} for being brave!</p>`, buttons: OK() });
      }
    } else {
      const timerHtml = c.timer
        ? `<div class="timer"><button class="btn purple small" data-start>⏱ Start ${c.timer}s timer</button><div class="tbar"><i></i></div><b class="tnum">${c.timer}</b></div>`
        : '';
      const v = await modal({
        icon: c.icon, color: '#2ecc71', title: 'Family Challenge!',
        body: `<p class="q">${c.text}</p>${timerHtml}<p class="reward">Reward: ${rewardText(c)}</p>`,
        buttons: [
          { label: 'We did it! 🎉', key: 'y', value: true, cls: 'green', primary: true },
          { label: 'Not this time', key: 'n', value: false, cls: 'gray' },
        ],
        onOpen: card => {
          if (!c.timer) return null;
          let iv = null;
          const btn = card.querySelector('[data-start]');
          const bar = card.querySelector('.tbar i');
          const num = card.querySelector('.tnum');
          btn.onclick = () => {
            btn.disabled = true;
            let left = c.timer;
            FX.play('pop');
            iv = setInterval(() => {
              left--;
              num.textContent = left;
              bar.style.width = (left / c.timer * 100) + '%';
              if (left <= 3 && left > 0) FX.play('click');
              if (left <= 0) { clearInterval(iv); num.textContent = '⏰'; FX.play('bad'); }
            }, 1000);
          };
          return () => clearInterval(iv);
        },
      });
      if (v) {
        FX.play('win'); FX.confetti(1500);
        p.stats.challenges++;
        if (c.reward.self) p.coins += c.reward.self;
        if (c.reward.everyone) S.players.forEach(q => q.coins += c.reward.everyone);
        log(`🎯 Challenge complete! ${rewardText(c)}`);
        renderAll();
        if (c.wonder) await addWonder(c.wonder);
      } else {
        p.coins += 10;
        log(`🎯 ${pname(p)} will get the next challenge! (+${coin(10)} for trying)`);
      }
    }
    renderAll();
  }

  // ---------------------------------------------------------------- team wonder
  async function doWonder(p) {
    const w = currentWonder();
    const goal = wonderGoal();
    const pct = Math.round(S.wonder.progress / goal * 100);
    const amounts = [50, 100, 200];
    FX.play('card');
    const v = await modal({
      icon: '🛠️', color: '#ffb020', title: 'Wonder Workshop',
      body: `<p>The whole family is building the <b>${w.icon} ${w.name}</b>!</p>
             <div class="wbar"><i style="width:${pct}%"></i></div><p>${S.wonder.progress} / ${goal}</p>
             <p>Donate coins and the Island Bank <b>doubles</b> it! When it's finished, <b>everyone</b> gets ${coin(C.wonderReward)}.</p>`,
      buttons: [
        ...amounts.map((a, k) => ({ label: `Give ${a}`, key: String(k + 1), value: a, cls: 'green', disabled: p.coins < a })),
        { label: 'Maybe later', key: '0', value: 0, cls: 'gray' },
      ],
    });
    if (v > 0) {
      p.coins -= v;
      p.stats.donated += v;
      FX.play('coin');
      log(`💖 ${pname(p)} donated ${coin(v)} to the ${w.icon} ${w.name} (the bank doubled it!)`);
      renderAll();
      await addWonder(v * C.wonderMatch);
    } else {
      log(`🛠️ ${pname(p)} visited the Wonder Workshop`);
    }
  }

  async function addWonder(amount) {
    S.wonder.progress += amount;
    renderCenter();
    while (S.wonder.progress >= wonderGoal()) {
      S.wonder.progress -= wonderGoal();
      const w = currentWonder();
      S.wonder.built.push(w.icon);
      S.wonder.idx++;
      const next = currentWonder();
      S.players.forEach(q => q.coins += C.wonderReward);
      FX.play('win'); FX.confetti(3500);
      log(`🎊 Teamwork! The family finished the <b>${w.icon} ${w.name}</b>! Everyone gets ${coin(C.wonderReward)}`);
      renderAll();
      await modal({
        icon: w.icon, color: '#a66bff', title: `${w.name} is complete!`,
        body: `<p>Amazing teamwork, everyone! 🎉</p><p>Every player gets <b>${coin(C.wonderReward)}</b>.</p><p class="hint">Next team project: ${next.icon} ${next.name}</p>`,
        buttons: OK('Hooray! 🎉'),
      });
    }
    renderAll();
  }

  // ---------------------------------------------------------------- corners & specials
  async function doTroll(p) {
    const v = await modal({
      icon: '🧌', color: '#7c9a52', title: 'Grumpy Troll Bridge',
      body: `<p>"Nobody crosses MY bridge without paying <b>${coin(C.trollToll)}</b>!" grumbles the troll.</p>
             <p>But trolls LOVE jokes... Tell him a joke out loud and he'll only charge <b>${coin(C.trollJokeToll)}</b>!</p>
             <p class="hint">The coins go into the Wishing Well ⛲</p>`,
      buttons: [
        { label: 'I told a joke 😂', key: 'j', value: 'joke', cls: 'green', primary: true },
        { label: `Just pay ${C.trollToll}`, key: 'p', value: 'pay', cls: 'gray' },
      ],
    });
    const amt = v === 'joke' ? C.trollJokeToll : C.trollToll;
    await charge(p, amt, 'well');
    log(v === 'joke' ? `😂 The troll laughed at ${pname(p)}'s joke and only took ${coin(amt)}` : `🧌 ${pname(p)} paid the troll ${coin(amt)}`);
  }

  async function doPicnic(p) {
    S.players.forEach(q => q.coins += C.picnicGift);
    FX.play('coin');
    log(`🧺 ${pname(p)} threw a picnic! Everyone gets ${coin(C.picnicGift)}`);
    await modal({
      icon: '🧺', color: '#52c46b', title: 'Picnic Meadow',
      body: `<p>${pname(p)} spreads out a giant picnic blanket and invites everyone! 🥪🍉🧃</p><p>Every player gets <b>${coin(C.picnicGift)}</b>.</p>`,
      buttons: OK('Yum! 😋'),
    });
  }

  async function doWell(p) {
    const amt = S.pot > 0 ? S.pot : 50;
    const fromPot = S.pot > 0;
    S.pot = 0;
    gain(p, amt);
    if (amt >= 100) FX.confetti(1500);
    log(`⛲ ${pname(p)} made a wish and got ${coin(amt)} from the Wishing Well!`);
    await modal({
      icon: '⛲', color: '#8f7bff', title: 'Wishing Well',
      body: `<p>Close your eyes and make a wish... ✨</p><p>${fromPot ? 'You collect everything in the well:' : 'The well is empty, but it sparkles and gives you'} <b>${coin(amt)}</b>!</p>`,
      buttons: OK('Wish granted! ✨'),
    });
  }

  async function doRocket(p, depth) {
    FX.play('whoosh');
    await modal({
      icon: '🚀', color: '#ff7ad9', title: 'Rocket Launch!',
      body: `<p>3... 2... 1... Blast off!</p><p>Click <b>any space</b> on the board to fly there.</p><p class="hint">Flying past Sunny Harbor still gives you ${coin(C.passStart)}.</p>`,
      buttons: OK('Pick a space ➜'),
    });
    S.phase = 'pickRocket';
    document.body.classList.add('picking');
    renderAll();
    const target = await new Promise(r => { rocketResolve = r; });
    rocketResolve = null;
    document.body.classList.remove('picking');
    S.phase = 'moving';
    FX.play('whoosh');
    if (target < p.pos) passStart(p);
    p.pos = target;
    renderAll();
    flashTile(target);
    await sleep(400);
    log(`🚀 ${pname(p)} flew to ${D.spaces[target].icon} ${D.spaces[target].name}`);
    await resolveSpace(p, depth + 1);
  }

  // ---------------------------------------------------------------- tile clicks (info, upgrades, rocket)
  const SPACE_INFO = {
    start: `Pass it to collect ${C.passStart} coins. Land exactly on it for a bonus ${C.landOnStartBonus}!`,
    surprise: 'Draw a surprise card! Could be treasure, a whale ride, or a sneeze...',
    challenge: 'A real-life family challenge or quiz. Everyone can help!',
    wonder: 'Donate coins to the team Wonder. The bank doubles it, and everyone gets a reward when it\'s built!',
    troll: `Pay the grumpy troll ${C.trollToll}, or tell a joke to pay only ${C.trollJokeToll}. Coins go to the Wishing Well.`,
    picnic: `Picnic for everyone! All players get ${C.picnicGift} coins.`,
    well: 'Collect all the coins in the Wishing Well!',
    rocket: 'Fly to ANY space you like!',
  };

  async function onTileClick(i) {
    if (!S) return;
    if (S.phase === 'pickRocket') {
      if (rocketResolve && D.spaces[i].type !== 'rocket') rocketResolve(i);
      return;
    }
    if (busy || !$('#modal').hidden) return;
    const sp = D.spaces[i];
    FX.play('click');
    if (sp.type !== 'prop') {
      await modal({ icon: sp.icon, title: sp.name, body: `<p>${SPACE_INFO[sp.type]}</p>`, buttons: OK('Got it') });
      return;
    }
    if (canUpgradeNow(i)) {
      busy = true;
      await offerUpgrade(cur(), i, false);
      busy = false;
      save();
      renderAll();
      return;
    }
    const g = D.groups[sp.group];
    const o = S.owners[i];
    const ownerTxt = o ? `Owned by ${pname(S.players[o.owner])} · ${D.levels[o.level].icon || '⛺'} ${D.levels[o.level].name}` : `For sale: <b>${coin(sp.price)}</b>`;
    const rows = D.levels.map((l, k) => `<tr class="${o && k === o.level ? 'cur' : ''}"><td>${l.icon || '⛺'} ${l.name}</td><td>visit fee ${coin(feeFor(i, k, o ? o.owner : null))}</td></tr>`).join('');
    await modal({
      icon: sp.icon, color: g.color, title: sp.name,
      body: `<p><b style="color:${g.color}">${g.name}</b></p><p>${ownerTxt}</p><table>${rows}</table>
             <p class="hint">Owning both ${g.name} places multiplies fees by ${C.setBonus} and lets the owner upgrade any time on their turn.</p>`,
      buttons: OK('Got it'),
    });
  }

  // ================================================================ end of game
  const AWARDS = [
    { icon: '💖', title: 'Kindest Heart', desc: 'Gave the most to the team & friends', val: p => p.stats.donated + p.stats.kindness },
    { icon: '🎯', title: 'Challenge Hero', desc: 'Won the most family challenges', val: p => p.stats.challenges },
    { icon: '🏗️', title: 'Master Builder', desc: 'Built the most upgrades', val: p => p.stats.upgrades },
    { icon: '🗺️', title: 'Land Explorer', desc: 'Collected the most places', val: (p, i) => ownedBy(i).length },
    { icon: '🏨', title: 'Popular Host', desc: 'Welcomed the most visitors', val: p => p.stats.feesEarned },
    { icon: '🎲', title: 'Lucky Roller', desc: 'Rolled the most doubles', val: p => p.stats.doubles },
    { icon: '⛵', title: 'Island Sailor', desc: 'Sailed around the island the most', val: p => p.stats.laps },
  ];

  async function confirmFinish() {
    if (busy || !$('#modal').hidden) return;
    const v = await modal({
      icon: '🏁', color: '#8c97b0', title: 'Finish the game now?',
      body: '<p>We\'ll count everyone\'s treasure and hand out the awards.</p>',
      buttons: [{ label: 'Yes, finish!', key: 'y', value: true, cls: 'green' }, { label: 'Keep playing', key: 'n', value: false, cls: 'gray', primary: true }],
    });
    if (v) finishGame();
  }

  function finishGame() {
    S.phase = 'over';
    localStorage.removeItem(SAVE_KEY);
    const rows = S.players.map((p, i) => ({ p, i, places: placesWorth(i), total: p.coins + placesWorth(i), awards: [] }));
    const sorted = [...rows].sort((a, b) => b.total - a.total);
    sorted[0].awards.push({ icon: '🏆', title: 'Treasure Champion', desc: 'Most treasure on the island' });

    // Hand out awards so that as many different players as possible get one.
    AWARDS.forEach(a => {
      const candidates = rows.filter(r => r.awards.length === 0);
      const pool = candidates.length ? candidates : [];
      let best = null, bestVal = 0;
      pool.forEach(r => { const v = a.val(r.p, r.i); if (v > bestVal) { bestVal = v; best = r; } });
      if (best) best.awards.push(a);
    });
    rows.forEach(r => { if (!r.awards.length) r.awards.push({ icon: '🌟', title: 'Super Sport', desc: 'Played with a big smile!' }); });

    $('#game').hidden = true;
    $('#results').hidden = false;
    const built = S.wonder.built;
    $('#teamSummary').innerHTML = built.length
      ? `Together, your family built <b>${built.length}</b> Wonder${built.length > 1 ? 's' : ''}: <span style="font-size:1.6rem">${built.join(' ')}</span> Great teamwork!`
      : `The ${currentWonder().icon} ${currentWonder().name} was ${Math.round(S.wonder.progress / wonderGoal() * 100)}% built. Next time, let's finish it together!`;
    $('#resultList').innerHTML = sorted.map((r, k) => `
      <div class="rcard" style="--pc:${r.p.color}; animation-delay:${k * .15}s">
        <div class="r-av" style="background:${Family.lighten(r.p.color, .6)}">${k === 0 ? '<span class="crown">👑</span>' : ''}${r.p.avatar}</div>
        <div>
          <div class="r-name" style="color:${r.p.color}">${esc(r.p.name)}</div>
          <div class="r-detail">${coin(r.p.coins)} coins + 🏠 ${r.places} in places</div>
          <div class="awards">${r.awards.map(a => `<div class="award">${a.icon} ${a.title}<small>${a.desc}</small></div>`).join('')}</div>
        </div>
        <div class="r-total">${coin(r.total)}<small>treasure</small></div>
      </div>`).join('');
    FX.play('win');
    FX.confetti(5000);
    window.scrollTo(0, 0);
  }

  // ================================================================ input
  document.addEventListener('keydown', e => {
    if (/input|textarea/i.test(e.target.tagName)) return;
    if (!$('#modal').hidden && modalKeyHandler) { modalKeyHandler(e); return; }
    if (!S || $('#game').hidden) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
      if (S.phase === 'roll') roll();
      else if (S.phase === 'end') endTurn();
    }
  });

  $('#rollBtn').addEventListener('click', e => { e.currentTarget.blur(); roll(); });
  $('#endBtn').addEventListener('click', e => { e.currentTarget.blur(); endTurn(); });
  $('#startBtn').addEventListener('click', startNew);
  $('#quitBtn').addEventListener('click', confirmFinish);
  $('#againBtn').addEventListener('click', () => { S = null; showSetup(); });

  setDie($('#die1'), 5);
  setDie($('#die2'), 3);
  FX.mountMuteButton();
  showSetup();
})();
