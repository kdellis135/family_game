/*
 * MAIN — setup screen, lobby (local / host / join), continue, passport, and test hooks.
 *
 * Test hooks (URL parameters, handy for trying things quickly):
 *   ?speed=4        everything runs 4× faster          ?auto=1     computer plays for the people at this computer
 *   ?rounds=2       shorter game                        ?boss=1     a boss every round
 *   ?mg=crab-hop    always play this mini-game          ?event=fog  always this round event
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
  IOW.altBias = params.get('alt') === '1';     // test bots pick the non-default button more often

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

  function refreshContinue(mode) {
    const saved = Game.loadSave();
    const cb = $('#continueBtn');
    cb.hidden = !saved || mode !== 'local';
    if (saved) {
      cb.innerHTML = `▶ Continue saved game <small>(round ${Math.min(saved.round, saved.maxRounds)}/${saved.maxRounds} · ${saved.players.map(p => p.avatar).join('')})</small>`;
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
    gameId: 'island-of-wonders', min: 2, max: 4,
    getSettings: () => ({ length, rounds: IOW.rounds || 0, bossEvery: IOW.bossEvery || 0 }),
    onModeChange: mode => { $('#settingsBox').hidden = mode === 'join'; refreshContinue(mode); },
    onStart: start,
  });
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
