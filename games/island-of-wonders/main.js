/*
 * MAIN — setup screen, lobby (local / host / join), continue, passport, and test hooks.
 *
 * Test hooks (URL parameters, handy for trying things quickly):
 *   ?speed=4        everything runs 4× faster          ?auto=1     computer plays for the people at this computer
 *   ?rounds=2       shorter game                        ?boss=1     a boss every round
 *   ?mg=crab-hop    always play this mini-game          ?event=fog  always this round event
 *   ?buddies=3      add 3 CPU island buddies            ?level=normal  buddy skill (easy / normal)
 *   ?boss=1&bossid=dragon   that boss (kraken, dragon, storm) every round
 *   ?map=frost      start on this island (wonder, frost, candy, cove, random)   ?gfx=medium  graphics level
 * From the browser console: IOW.coverage shows which spaces/items/events/mini-games were used.
 */
(function () {
  const $ = s => document.querySelector(s);
  const C = window.CONTENT;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  IOW.speed = +params.get('speed') || 1;
  IOW.autoplay = params.get('auto') === '1';
  IOW.rounds = +params.get('rounds') || 0;
  IOW.bossEvery = +params.get('boss') || 0;
  IOW.forceMg = params.get('mg') || null;
  IOW.forceBoss = params.get('bossid') || null;     // e.g. ?boss=1&bossid=dragon (kraken, dragon, storm)
  IOW.forceEvent = params.get('event') || null;
  IOW.noPassport = params.get('nopassport') === '1';
  IOW.altBias = params.get('alt') === '1';
  IOW.buddies = params.get('buddies');
  IOW.buddyLevel = params.get('level');     // test bots pick the non-default button more often

  let length = localStorage.getItem('familyGame.islandOfWonders.length') || 'normal';

  // ------------------------------------------------------------------ which island (maps/*.js)
  let mapPick = IslandMaps.has(params.get('map')) || params.get('map') === 'random' ? params.get('map') : IslandMaps.lastPick();
  if (mapPick !== 'random') IslandMaps.use(mapPick);
  function renderMaps() {
    const box = $('#maps');
    const card = (id, name, blurb, art, tags, extra = '') => `
      <button class="uk-card map-card ${mapPick === id ? 'is-selected' : ''}" data-id="${id}" aria-pressed="${mapPick === id}" ${extra}>
        <span class="mc-art">${art}</span>
        <span class="mc-txt"><b>${esc(name)}</b><small>${esc(blurb)}</small>${tags ? `<span class="mc-tags">${tags}</span>` : ''}</span>
        <span class="mc-check" aria-hidden="true">✓</span>
      </button>`;
    box.innerHTML = IslandMaps.list.map(m => card(m.id, m.name, m.blurb,
      `<svg viewBox="0 0 ${m.width} ${m.height}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${IslandMaps.svg(m, { mini: true })}</svg><span class="mc-ic">${m.icon}</span>`,
      (m.tags || []).map(t => `<i>${esc(t)}</i>`).join(''))).join('') +
      card('random', 'Surprise me', 'A different island every game!', '<span class="mc-dice"><span>🎲</span></span>', '', 'style="--mc:#9a6bff"');
    box.querySelectorAll('.map-card').forEach(b => b.onclick = () => {
      if (mapPick === b.dataset.id) return;
      mapPick = b.dataset.id; IslandMaps.savePick(mapPick);
      if (mapPick !== 'random') IslandMaps.use(mapPick);       // the island behind the setup screen changes too
      FX.play('click'); renderMaps();
    });
  }

  function renderLengths() {
    const box = $('#lengths');
    box.innerHTML = C.settings.roundOptions.map(o => `
      <button class="uk-card len-btn ${o.id === length ? 'is-selected' : ''}" data-id="${o.id}"><b>${o.label}</b>
        <small>${o.rounds} rounds · ~${o.mins} min</small><small class="boss">👹 boss every ${o.bossEvery}</small></button>`).join('');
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
      <div class="bud-row"><div class="uk-seg bud-seg">${[0, 1, 2, 3].map(k => `<button class="bud-n" data-n="${k}" aria-pressed="${k === n}" ${k > max ? 'disabled' : ''}>
        <span class="bud-av">${k ? C.buddies.slice(0, k).map(b => b.avatar).join('') : '–'}</span><small>${k === 0 ? 'none' : k}</small></button>`).join('')}</div>
      <div class="uk-seg">${[['easy', '🐣 Easy'], ['normal', '🦁 Normal']].map(([id, l]) => `<button class="bud-lv" data-lv="${id}" aria-pressed="${buddyPrefs.level === id}">${l}</button>`).join('')}</div></div>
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
      cb.innerHTML = `▶ Continue <small>round ${Math.min(saved.round, saved.maxRounds)}/${saved.maxRounds} · ${saved.players.map(p => p.avatar).join('')}</small>`;
      cb.onclick = () => { FX.play('buy'); Sync.start(Game.handlers); Game.continueGame(saved); };
    }
  }

  function start({ mode, isHost, players, settings }) {
    FX.play('buy');
    $('#setup').hidden = true;
    $('#game').hidden = false;
    document.body.classList.add('playing');
    if (window.Board3D && Board3D.isReady && Board3D.isReady()) Board3D.setMode('game');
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
  renderMaps();
  Lobby.mount($('#lobby'), {
    gameId: 'island-of-wonders', min: 1, max: 4,
    getSettings: () => ({ length, map: mapPick, rounds: IOW.rounds || 0, bossEvery: IOW.bossEvery || 0, bots: IOW.buddies != null ? +IOW.buddies : buddyCount(), botLevel: IOW.buddyLevel || buddyPrefs.level }),
    onModeChange: mode => { lobbyMode = mode; $('#settingsBox').hidden = mode === 'join'; refreshContinue(mode); renderBuddies(); },
    onStart: start,
  });
  // the roster editor has no change event here, so redraw the buddy picker after any click in the lobby
  ['click', 'change', 'input'].forEach(ev => $('#lobby').addEventListener(ev, () => setTimeout(renderBuddies, 0)));
  renderBuddies();

  // ------------------------------------------------------------------ our own big Start button (proxies the lobby's)
  function syncStartButton() {
    if ($('#setup').hidden) return;
    const btn = $('#startBtn');
    const real = document.querySelector('#lobby [data-start]');
    let label = 'Start the adventure', dis = false;
    if (lobbyMode === 'join') { label = Net.role === 'client' ? 'Waiting for the host…' : 'Join a room first'; dis = true; }
    else if (!real) { label = 'Create a room first'; dis = true; }
    else dis = real.disabled;
    if (btn.dataset.label !== label) { btn.dataset.label = label; btn.querySelector('span').textContent = label; }
    btn.disabled = dis;
    const humans = lobbyMode === 'local' ? humansHere() : null;
    const L = C.settings.roundOptions.find(o => o.id === length) || C.settings.roundOptions[0];
    const mp = mapPick === 'random' ? { icon: '🎲', name: 'Surprise island' } : IslandMaps.get(mapPick);
    const sum = lobbyMode === 'join' ? '<b>Joining a game</b><small>The host picks the island and the length</small>'
      : `<b>${mp.icon} ${esc(mp.name)} · ${esc(L.label)}</b><small>${L.rounds} rounds · ~${L.mins} min${humans != null ? ` · ${humans} player${humans > 1 ? 's' : ''}${buddyCount() ? ` + ${buddyCount()} 🤖` : ''}` : ''}</small>`;
    if ($('#dockSum').innerHTML !== sum) $('#dockSum').innerHTML = sum;
  }
  $('#startBtn').onclick = () => { const real = document.querySelector('#lobby [data-start]'); if (real && !real.disabled) real.click(); };
  setInterval(syncStartButton, 250);
  syncStartButton();

  // ------------------------------------------------------------------ the 3D island (board3d.js is an ES module, it loads after this file)
  const QLBL = { high: '✨ High', medium: '⚡ Medium' };
  if (params.get('gfx') && window.localStorage) localStorage.setItem('familyGame.islandOfWonders.quality.v1', params.get('gfx'));
  function qualityPicker(el) {
    if (!window.Board3D) { el.innerHTML = '<small class="opt-hint">3D off</small>'; return; }
    UIKit.seg(el, ['high', 'medium'], Board3D.quality().level, v => { Board3D.setQuality(v); FX.play('click'); syncPickers(v); }, v => QLBL[v]);
  }
  // the setup screen and the in-game ⚙️ card show the same choice
  function syncPickers(v) { document.querySelectorAll('#qualityPicker button, #gfxSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent.trim() === QLBL[v]))); }
  let boardTried = false;
  function startBoard() {
    if (boardTried || !window.Board3D) return;
    boardTried = true;
    const ok = Board3D.init($('#stage3d'));
    document.body.classList.toggle('has3d', !!ok);
    document.body.classList.toggle('no3d', !ok);
    if (!ok) { $('#qualityPicker').innerHTML = '<small class="opt-hint">3D graphics are not available on this computer, so the island is drawn flat.</small>'; $('#qualityHint').hidden = true; return; }
    Board3D.setMode($('#setup').hidden ? 'game' : 'setup');
    Board3D.onPick((node, value) => UI.pick(node, value));
    qualityPicker($('#qualityPicker'));
    Board3D.ready.then(() => { document.body.classList.add('b3-ready'); if (UI.state) UI.render(UI.state); }).catch(e => { console.warn('[island] 3D failed', e); document.body.classList.remove('has3d'); document.body.classList.add('no3d'); });
  }
  if (window.Board3D) startBoard(); else window.addEventListener('board3d-loaded', startBoard);
  // module failed to load (e.g. opened as a file): use the flat map
  window.addEventListener('load', () => setTimeout(() => { if (!window.Board3D) { document.body.classList.add('no3d'); $('#qualityPicker').innerHTML = '<small class="opt-hint">3D needs a web server (see the README). Using the flat map.</small>'; $('#qualityHint').hidden = true; } }, 1500));

  $('#gfxBtn').innerHTML = UIKit.icon('gear');
  $('#gfxBtn').onclick = () => {
    UI.infoModal(`<div class="info-ic">⚙️</div><h3>Graphics</h3><p><b>High</b> looks richest. <b>Medium</b> draws fewer pixels, plants and sparkles, so it runs smoother on laptops. Switching is instant.</p><div id="gfxSeg" class="gfx-seg"></div>
      <p class="hint" id="gfxStats"></p>`);
    qualityPicker($('#gfxSeg'));
    const q = window.Board3D && Board3D.quality();
    if (q) $('#gfxStats').textContent = `Now: ${q.fps} frames a second`;
  };
  $('#mapBtn').onclick = () => { if (window.Board3D && Board3D.isReady()) { const on = Board3D.toggleMap(); $('#mapBtn').classList.toggle('on', on); FX.play('click'); } };
  document.addEventListener('keydown', e => {
    if (e.key !== 'm' && e.key !== 'M') return;
    if (/input|textarea|select/i.test(e.target.tagName) || $('#game').hidden || !$('#mg').hidden) return;
    $('#mapBtn').click();
  });
  UIKit.stagger(document.querySelectorAll('#setup .iw-head, #setup .iw-step, #setup .how, #setup .iw-dock'), { each: .08, y: 24 });

  $('#passportBtn').onclick = () => Passport.open();
  $('#helpBtn').onclick = () => UI.infoModal($('#howTpl').innerHTML);
  $('#quitBtn').onclick = () => {
    UI.infoModal(`<div class="info-ic">🏁</div><h3>Finish the game?</h3><p>The game ends after this turn, then the Bonus Stars and awards!</p>
      <button class="uk-btn go" id="finishYes">Yes, finish after this turn</button>`);
    $('#finishYes').onclick = () => { $('#infoModal').hidden = true; Game.finishNow(); };
  };
  $('#againBtn').onclick = () => { FX.play('buy'); Game.again(); };
  FX.mountMuteButton();
  window.addEventListener('beforeunload', e => {
    const S = UI.state;
    if (S && S.mode === 'online' && S.stage !== 'over' && !IOW.autoplay) { e.preventDefault(); e.returnValue = ''; }
  });
})();
