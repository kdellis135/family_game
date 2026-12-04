/*
 * MAIN — setup screen, lobby (local / host / join), continue, passport, and test hooks.
 *
 * Test hooks (URL parameters, handy for trying things quickly):
 *   ?speed=4        everything runs 4× faster          ?auto=1     computer plays for the people at this computer
 *   ?rounds=2       shorter game                        ?boss=1     a boss every round
 *   ?mg=crab-hop    always play this mini-game          ?event=fog  always this round event
 *   ?buddies=3      add 3 CPU island buddies            ?level=normal  buddy skill (easy / normal)
 * From the browser console: IOW.coverage shows which spaces/items/events/mini-games were used.
 */
(function () {
  const $ = s => document.querySelector(s);
  const C = window.CONTENT;
  const params = new URLSearchParams(location.search);
  IOW.speed = +params.get('speed') || 1;
  IOW.autoplay = params.get('auto') === '1';
  IOW.rounds = +params.get('rounds') || 0;
  IOW.bossEvery = +params.get('boss') || 0;
  IOW.forceMg = params.get('mg') || null;
  IOW.forceEvent = params.get('event') || null;
  IOW.noPassport = params.get('nopassport') === '1';
  IOW.altBias = params.get('alt') === '1';
  IOW.buddies = params.get('buddies');
  IOW.buddyLevel = params.get('level');     // test bots pick the non-default button more often

  let length = localStorage.getItem('familyGame.islandOfWonders.length') || 'normal';

  function renderLengths() {
    const box = $('#lengths');
    box.innerHTML = C.settings.roundOptions.map(o => `
      <button class="len-btn ${o.id === length ? 'sel' : ''}" data-id="${o.id}">${o.label}
        <small>${o.rounds} rounds · ~${o.mins} min · 👹 every ${o.bossEvery}</small></button>`).join('');
    box.querySelectorAll('.len-btn').forEach(b => b.onclick = () => {
      length = b.dataset.id;
      localStorage.setItem('familyGame.islandOfWonders.length', length);
      FX.play('click'); renderLengths();
    });
  }

  // ------------------------------------------------------------------ CPU island buddies picker
  // Remembered separately for "just me", "a group on this computer" and "online", so a solo
  // player gets buddies by default but the whole family doesn't.
  const BUDDY_KEY = 'familyGame.islandOfWonders.buddies';
  let buddyPrefs = { solo: 2, group: 0, online: 0, level: 'easy' };
  try { Object.assign(buddyPrefs, JSON.parse(localStorage.getItem(BUDDY_KEY)) || {}); } catch (e) { /* ignore */ }
  let lobbyMode = 'local';
  const humansHere = () => Math.max(1, Family.activePlayers().length);
  const buddyCtx = () => lobbyMode !== 'local' ? 'online' : humansHere() <= 1 ? 'solo' : 'group';
  const buddyMax = () => lobbyMode === 'local' ? Math.max(0, 4 - humansHere()) : 3;
  const buddyCount = () => Math.min(buddyPrefs[buddyCtx()] | 0, buddyMax());

  function renderBuddies() {
    const box = $('#buddies');
    if (!box) return;
    const n = buddyCount(), max = buddyMax(), humans = humansHere();
    const hint = lobbyMode !== 'local'
      ? 'Buddies fill empty seats (4 players at most). They live on the host computer.'
      : max === 0 ? 'The island is full: 4 players!'
      : n === 0 && humans === 1 ? 'Just you? Every mini-game becomes a 🎯 solo challenge with a goal to beat!'
      : `${humans} player${humans > 1 ? 's' : ''}${n ? ` + ${n} ${n > 1 ? 'buddies' : 'buddy'}` : ''} = ${humans + n} on the island`;
    box.innerHTML = `
      <div class="bud-row">${[0, 1, 2, 3].map(k => `<button class="len-btn bud-n ${k === n ? 'sel' : ''}" data-n="${k}" ${k > max ? 'disabled' : ''}>
        ${k ? C.buddies.slice(0, k).map(b => b.avatar).join('') : '🚫'}<small>${k === 0 ? 'none' : k + (k > 1 ? ' buddies' : ' buddy')}</small></button>`).join('')}</div>
      <div class="bud-row"><span class="bud-lbl">Buddy skill:</span>
        ${[['easy', '🐣 Easy'], ['normal', '🦁 Normal']].map(([id, l]) => `<button class="len-btn bud-lv ${buddyPrefs.level === id ? 'sel' : ''}" data-lv="${id}">${l}</button>`).join('')}</div>
      <p class="bud-hint">${hint}</p>`;
    box.querySelectorAll('.bud-n').forEach(b => b.onclick = () => {
      buddyPrefs[buddyCtx()] = +b.dataset.n; saveBuddies(); FX.play('click'); renderBuddies();
    });
    box.querySelectorAll('.bud-lv').forEach(b => b.onclick = () => {
      buddyPrefs.level = b.dataset.lv; saveBuddies(); FX.play('click'); renderBuddies();
    });
  }
  function saveBuddies() { try { localStorage.setItem(BUDDY_KEY, JSON.stringify(buddyPrefs)); } catch (e) { /* ignore */ } }

  function refreshContinue(mode) {
    const saved = Game.loadSave();
    const cb = $('#continueBtn');
    cb.hidden = !saved || mode !== 'local';
    if (saved) {
      cb.innerHTML = `▶ Continue saved game <small>(round ${Math.min(saved.round, saved.maxRounds)}/${saved.maxRounds} · ${saved.players.map(p => p.avatar + (p.bot ? '🤖' : '')).join(' ')})</small>`;
      cb.onclick = () => { FX.play('buy'); Sync.start(Game.handlers); Game.continueGame(saved); };
    }
  }

  function start({ mode, isHost, players, settings }) {
    FX.play('buy');
    $('#setup').hidden = true;
    $('#game').hidden = false;
    if (isHost) {
      Sync.start(Game.handlers);
      Game.newGame(players, settings);
    } else {
      Sync.start(null);
      $('#dockWho').innerHTML = '<span>⏳ Waiting for the host…</span>';
      const hats = {};
      players.filter(p => p.device === Net.myId).forEach(p => { hats[p.id] = Passport.hatFor(p.name); });
      Sync.hello(hats);
    }
  }

  // ------------------------------------------------------------------ boot
  renderLengths();
  Lobby.mount($('#lobby'), {
    gameId: 'island-of-wonders', min: 1, max: 4,
    getSettings: () => ({ length, rounds: IOW.rounds || 0, bossEvery: IOW.bossEvery || 0, bots: IOW.buddies != null ? +IOW.buddies : buddyCount(), botLevel: IOW.buddyLevel || buddyPrefs.level }),
    onModeChange: mode => { lobbyMode = mode; $('#settingsBox').hidden = mode === 'join'; refreshContinue(mode); renderBuddies(); },
    onStart: start,
  });
  // the roster editor has no change event here, so redraw the buddy picker after any click in the lobby
  ['click', 'change', 'input'].forEach(ev => $('#lobby').addEventListener(ev, () => setTimeout(renderBuddies, 0)));
  renderBuddies();
  $('#passportBtn').onclick = () => Passport.open();
  $('#helpBtn').onclick = () => UI.infoModal($('#howTpl').innerHTML);
  $('#quitBtn').onclick = () => {
    UI.infoModal(`<div class="info-ic">🏁</div><h3>Finish the game?</h3><p>The game ends after this turn, then the Bonus Stars and awards!</p>
      <button class="btn green" id="finishYes">Yes, finish after this turn</button>`);
    $('#finishYes').onclick = () => { $('#infoModal').hidden = true; Game.finishNow(); };
  };
  $('#againBtn').onclick = () => { FX.play('buy'); Game.again(); };
  FX.mountMuteButton();
  window.addEventListener('beforeunload', e => {
    const S = UI.state;
    if (S && S.mode === 'online' && S.stage !== 'over' && !IOW.autoplay) { e.preventDefault(); e.returnValue = ''; }
  });
})();
