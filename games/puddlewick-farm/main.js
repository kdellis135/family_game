/*
 * PUDDLEWICK FARM: main. Boots the setup screen, starts the farm (local, host or join),
 * reads every local player's keys / gamepad / mouse, runs the game loop and connects
 * the engine (PF.E), online sync (PF.Sync), drawing (PF.R), menus (PF.UI) and saving (PF.Save).
 *
 * Who owns what:
 *   - The HOST (or the only computer in local mode) runs E.update() and applies every action with E.act().
 *   - Every computer moves its OWN farmers right away (feels instant) and tells the host where they are.
 *   - Actions from a client go to the host as { t: 'act', pid, a } (see sync.js).
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E, C = PF.CONFIG, UI = PF.UI, R = PF.R, SP = PF.SP, Sync = PF.Sync, Save = PF.Save;
  const $ = id => document.getElementById(id);
  const role = () => (window.Net ? Net.role : 'local');
  const myDevice = () => (window.Net ? Net.myId : 'local');
  const DX = E.DX, DY = E.DY;
  PF.DEBUG = /[?&]debug\b/.test(location.search);

  let locals = [];             // players sitting at THIS computer
  let running = false, lastT = 0, pendingPlayers = null, infoRect = null;
  let menuVer = 0, menuDrawn = 0, menuT = 0, hudT = 0, saveT = 0;
  const keys = new Set(), pressed = new Set();
  const mouse = { x: 0, y: 0, t: -1e9, clicks: [], wheel: 0 };

  // ================================================================== SETUP SCREEN
  const setup = { slot: 1, dayLen: localStorage.getItem('puddlewickFarm.dayLen') || 'normal', petKind: 'dog', confirmDel: 0 };
  function renderSlots() {
    const list = Save.list();
    if (!list.some((s, i) => i + 1 === setup.slot)) setup.slot = 1;
    $('slots').innerHTML = list.map((s, i) => {
      const n = i + 1, sel = n === setup.slot ? ' sel' : '';
      if (!s) return `<button class="uk-card slot-card empty${sel}" data-slot="${n}"><span class="sc-ic">🌱</span><b>Slot ${n}: empty</b><small>Start a new farm here</small></button>`;
      if (s.broken) return `<button class="uk-card slot-card broken${sel}" data-slot="${n}"><span class="sc-ic">⚠️</span><b>Slot ${n}: broken save</b><small>Pick it to start over here</small></button>`;
      const m = s.meta, se = PF.SEASONS[m.season] || PF.SEASONS[0];
      return `<div class="uk-card slot-card${sel}" data-slot="${n}" role="button" tabindex="0"><span class="sc-ic">${slotPic(m)}</span><b>${UI.esc(m.farmName)}</b>
        <small>${se.icon} ${se.name} ${m.day}, year ${m.year} · 💰 ${Math.floor(m.money).toLocaleString()}</small>
        <span class="sc-who">${(m.farmers || []).map(f => `<span class="uk-badge" title="${UI.esc(f.name)}" style="--c:${f.color}">${f.avatar}</span>`).join('')}${m.pet ? ` <span class="sc-pet">${(PF.PETS[m.pet.kind] || PF.PETS.dog).emoji}</span>` : ''}</span>
        <span class="sc-btns"><button class="uk-btn ghost sm" data-export="${n}" title="Download this farm as a file">⬇ Export</button>
        <button class="uk-btn ${setup.confirmDel === n ? 'danger' : 'ghost'} sm" data-del="${n}">${setup.confirmDel === n ? '❗ Click again to delete' : '🗑'}</button></span></div>`;
    }).join('');
    const cur = list[setup.slot - 1];
    $('newFarm').hidden = !!(cur && !cur.broken);
    $('slots').querySelectorAll('.slot-card').forEach(c => c.classList.toggle('is-selected', c.classList.contains('sel')));
  }
  // a season picture for a saved farm (3D crop art once it is ready)
  function slotPic(m) {
    const crop = ['carrot', 'tomato', 'pumpkin', 'snowdrop'][m.season] || 'carrot';
    return PF.W3 && PF.W3.ready ? `<img class="sc-pic" src="${SP.iconURL(crop)}" alt="">` : (PF.SEASONS[m.season] || PF.SEASONS[0]).icon;
  }
  // the row of 3D crop pictures under the title
  function heroCrops() {
    const el = $('heroCrops'); if (!el || !PF.W3 || !PF.W3.ready) return;
    el.innerHTML = ['carrot', 'strawberry', 'tomato', 'corn', 'pumpkin', 'watermelon', 'sunflower', 'grapes', 'eggplant', 'egg', 'cheese', 'pie'].map((id, i) => `<img src="${SP.iconURL(id)}" alt="" style="--i:${i}">`).join('');
    if (window.UIKit) UIKit.stagger(el.querySelectorAll('img'), { y: 24, each: .05, scale: .6 });
    renderSlots();
  }
  function renderChoices() {
    $('petPick').innerHTML = Object.keys(PF.PETS).map(k => `<button aria-pressed="${k === setup.petKind}" data-pet="${k}">${PF.PETS[k].emoji} ${PF.PETS[k].name}</button>`).join('');
    $('dayPick').innerHTML = Object.keys(C.dayLengths).map(k => `<button aria-pressed="${k === setup.dayLen}" data-day="${k}">${C.dayLengths[k].label}</button>`).join('');
    qualityPickers();
    document.querySelector('.hero-pet').textContent = PF.PETS[setup.petKind].emoji;
  }
  function initSetup() {
    renderSlots(); renderChoices();
    $('slots').addEventListener('click', e => {
      const ex = e.target.closest('[data-export]'), del = e.target.closest('[data-del]');
      if (ex) { e.stopPropagation(); Save.exportFile(+ex.dataset.export); return; }
      if (del) {
        e.stopPropagation();
        const n = +del.dataset.del;
        if (setup.confirmDel === n) { Save.remove(n); setup.confirmDel = 0; FX.play('bad'); FX.toast('Farm deleted'); }
        else { setup.confirmDel = n; setTimeout(() => { if (setup.confirmDel === n) { setup.confirmDel = 0; renderSlots(); } }, 3500); }
        renderSlots(); return;
      }
      const c = e.target.closest('[data-slot]'); if (!c) return;
      setup.slot = +c.dataset.slot; setup.confirmDel = 0; FX.play('click'); renderSlots();
    });
    $('petPick').addEventListener('click', e => { const b = e.target.closest('[data-pet]'); if (!b) return; setup.petKind = b.dataset.pet; FX.play('pop'); renderChoices(); });
    $('dayPick').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (!b) return; setup.dayLen = b.dataset.day; localStorage.setItem('puddlewickFarm.dayLen', setup.dayLen); FX.play('click'); renderChoices(); });
    $('importFile').addEventListener('change', async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      try {
        const data = await Save.importFile(file);
        const list = Save.list();
        let slot = setup.slot;
        if (list[slot - 1] && !list[slot - 1].broken) { const free = list.findIndex(s => !s); if (free >= 0) slot = free + 1; }
        Save.write(slot, data); setup.slot = slot;
        E.reset();
        FX.play('buy'); FX.toast(`📂 "${data.meta.farmName}" loaded into slot ${slot}`);
        renderSlots();
      } catch (err) { FX.play('bad'); FX.toast('⚠️ ' + (err.message || 'Could not load that file')); }
    });
    Lobby.mount($('lobby'), {
      gameId: 'puddlewick-farm', min: 1, max: 4,
      getSettings: () => {
        const cur = Save.list()[setup.slot - 1];
        return { slot: setup.slot, isNew: !cur || !!cur.broken, farmName: ($('farmName').value || 'Sunny Farm').trim().slice(0, 18), petKind: setup.petKind, petName: ($('petName').value || 'Biscuit').trim().slice(0, 14), dayLen: setup.dayLen };
      },
      onModeChange: mode => { $('farmBox').hidden = mode === 'join'; },
      onStart: startGame,
    });
    FX.mountMuteButton();
    if (PF.W3 && PF.W3.whenReady) PF.W3.whenReady.then(heroCrops); else window.addEventListener('pf-w3-ready', heroCrops, { once: true });
    if (window.UIKit) UIKit.stagger(document.querySelectorAll('#setup .pf-step, #setup .how'), { y: 26, each: .08, delay: .1 });
  }
  // Graphics: High / Medium (the 3D world, saved on this computer). Switching never rebuilds the world;
  // a small "Applying graphics…" pill shows while it happens, and the game keeps running underneath.
  const QKEY = 'puddlewickFarm.quality.v1';
  const curQuality = () => { const W3 = PF.W3; if (W3 && W3.quality) return W3.quality().level; const v = localStorage.getItem(QKEY); return v === 'low' || v === 'medium' ? 'medium' : 'high'; };
  function qualityPickers() {
    const W3 = PF.W3, cur = gfx.want || curQuality();
    ['qualityPick', 'pauseQuality'].forEach(id => {
      const el = $(id); if (!el) return;
      if (!el.dataset.bound) {
        el.dataset.bound = 1; el.className = 'uk-seg';
        el.innerHTML = [['high', 'High'], ['medium', 'Medium']].map(([v, l]) => `<button type="button" aria-pressed="false" data-q="${v}">${l}</button>`).join('');
        el.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) applyGraphics(b.dataset.q); });
      }
      // only touch the buttons when something changed (re-drawing them under the mouse ate clicks)
      el.querySelectorAll('[data-q]').forEach(b => { const on = String(b.dataset.q === cur); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); });
    });
    const note = $('qualityNote');
    if (note) {
      const txt = !(W3 && W3.quality) ? '' : W3.active && W3.active() ? (cur === 'high' ? 'Sharpest picture, soft shadows, extra grass' : 'Lighter on older laptops: fewer pixels, simpler shadows') : '3D is off (no WebGL): showing the classic farm';
      if (note.textContent !== txt) note.textContent = txt;
    }
  }
  const gfx = { busy: false, want: null };
  const twoFrames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  async function applyGraphics(v) {
    FX.play('click');
    gfx.want = v; qualityPickers();
    if (gfx.busy) return;                      // the running switch picks up the latest choice when it ends
    const W3 = PF.W3;
    if (!W3 || !W3.setQuality || !W3.active || !W3.active()) {      // setup screen / no 3D: just remember it
      if (W3 && W3.setQuality) W3.setQuality(v); else try { localStorage.setItem(QKEY, v); } catch (err) { /* ignore */ }
      gfx.want = null; qualityPickers(); return;
    }
    if (curQuality() === v) { gfx.want = null; qualityPickers(); return; }
    gfx.busy = true;
    const el = $('gfxBusy');
    el.hidden = false; requestAnimationFrame(() => el.classList.add('on'));
    await twoFrames();                          // the pill is on screen before any work starts
    const t0 = performance.now();
    while (curQuality() !== gfx.want) await W3.setQuality(gfx.want);
    const took = performance.now() - t0;
    PF.lastGfxSwitch = Math.round(took);
    setTimeout(() => {
      el.classList.remove('on');
      setTimeout(() => { el.hidden = true; gfx.busy = false; if (gfx.want && gfx.want !== curQuality()) applyGraphics(gfx.want); else { gfx.want = null; qualityPickers(); } }, 220);
    }, Math.max(0, 420 - took));
  }

  // ================================================================== START
  function showScreen(id) { ['setup', 'game'].forEach(s => { $(s).hidden = s !== id; }); }
  function startGame({ isHost, players, settings }) {
    R.init($('cv'));
    showScreen('game');
    document.body.classList.add('playing');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    running = true;
    if (window.Net) Net.on('message', onNetMessage);
    if (isHost) {
      E.reset();
      let loaded = false;
      if (!settings.isNew) {
        try { const d = Save.read(settings.slot); if (d) { E.load(d.state); loaded = true; } } catch (err) { console.error(err); FX.toast('⚠️ That save could not be loaded, so here is a new farm.'); }
      }
      if (!loaded) E.newState({ farmName: settings.farmName, petKind: settings.petKind, petName: settings.petName, dayLen: settings.dayLen });
      if (settings.dayLen && C.dayLengths[settings.dayLen]) E.S.opts.dayLen = settings.dayLen;
      Save.slot = settings.slot || 1;
      E.initNpcs();
      E.joinPlayers(players);
      setupLocals(players);
      Save.saveNow();
      if (role() === 'host') {
        Sync.hostInit();
        Net.on('peer-leave', dev => {
          if (!E.S) return;
          E.S.farmers.filter(f => f.device === dev && f.online).forEach(f => { f.online = false; f.sleeping = false; FX.toast(`👋 ${f.name} left the farm`); });
          E.dirty = true;
        });
      }
      FX.play('buy');
      FX.toast(loaded ? `🌻 Welcome back to ${E.S.farmName}!` : `🌻 Welcome to ${E.S.farmName}!`);
      updateNetChip();
    } else {
      pendingPlayers = players;
      $('waiting').hidden = false;
      Net.send({ t: 'needInit' });
      Net.on('disconnected', () => {
        $('waitTitle').textContent = '📡 Lost connection to the host';
        $('waitText').textContent = 'The host closed the game or the internet hiccuped. Go back and join again with the room code.';
        $('waiting').hidden = false;
      });
    }
    lastT = performance.now();
  }
  function onNetMessage(msg, from) {
    Sync.onMessage(msg, from, {
      onInit: () => {
        $('waiting').hidden = true;
        setupLocals(pendingPlayers || []);
        if (E.summary) UI.showSummary(E.summary, false);
        updateNetChip();
        FX.play('buy'); FX.toast(`🌻 Welcome to ${E.S.farmName}!`);
      },
      onState: () => { menuVer++; },
      onSummary: sum => showSummary(sum, false),
    });
  }
  function updateNetChip() {
    const c = $('netChip');
    if (role() === 'local') { c.hidden = true; return; }
    c.hidden = false;
    c.textContent = role() === 'host' ? `🌐 Room ${Net.code}` : `📡 Online · room ${Net.code}`;
  }

  function setupLocals(players) {
    const mine = players.filter(p => p.device === myDevice());
    const old = locals;
    locals = mine.map((p, i) => {
      const f = E.farmerByPid(p.id);
      const prev = old.find(l => l.pid === p.id);
      return {
        pid: p.id, fid: f ? f.id : null, i,
        layouts: mine.length === 1 ? [0, 1] : [i % PF.CONTROLS.length], pad: i, mouse: mine.length === 1,
        sel: prev ? prev.sel : 0, menu: null, fish: null, sleeping: false, kb: null,
        vp: { cam: {} }, rep: {}, padPrev: {}, useHold: 0, nameT: 0,
      };
    }).filter(lp => lp.fid);
    E.S.farmers.forEach(f => { delete f.local; });
    locals.forEach(lp => { E.farmerById(lp.fid).local = true; });
    UI.buildViewports(locals);
    layout();
  }

  // ================================================================== LAYOUT (split screen)
  function layout() {
    if (!R.size) return;
    R.resize();
    const { W, H } = R.size(), n = locals.length, gap = 4;
    let rects = [];
    infoRect = null;
    if (n <= 1) rects = [{ x: 0, y: 0, w: W, h: H }];
    else if (n === 2) {
      if (W >= H) { const w = (W - gap) / 2; rects = [{ x: 0, y: 0, w, h: H }, { x: w + gap, y: 0, w, h: H }]; }
      else { const h = (H - gap) / 2; rects = [{ x: 0, y: 0, w: W, h }, { x: 0, y: h + gap, w: W, h }]; }
    } else {
      const w = (W - gap) / 2, h = (H - gap) / 2;
      const cells = [{ x: 0, y: 0, w, h }, { x: w + gap, y: 0, w, h }, { x: 0, y: h + gap, w, h }, { x: w + gap, y: h + gap, w, h }];
      rects = cells.slice(0, n);
      if (n === 3) infoRect = cells[3];
    }
    rects = rects.map(r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }));
    locals.forEach((lp, i) => {
      const r = rects[i];
      Object.assign(lp.vp, r, { k: Math.max(34, Math.min(76, Math.min(r.w / 15, r.h / 9.5))), fid: lp.fid });
    });
    UI.placeViewports(locals, rects, infoRect);
    document.body.classList.toggle('four', n >= 4);
    UI._tr = null;
  }
  window.addEventListener('resize', () => { if (running && E.S) layout(); });

  // ================================================================== ACTIONS
  function act(lp, a) {
    const f = E.farmerById(lp.fid); if (!f) return;
    if (E.isAuth()) E.act(f, a);
    else Net.send({ t: 'act', pid: lp.pid, a, p: [Math.round(f.x * 100), Math.round(f.y * 100), f.area] });
    menuVer++;
  }
  UI.setAct(act);
  UI.onSummaryNext = () => {
    if (!E.summary) return;
    if (E.isAuth()) { E.act(E.S.farmers[0], { a: 'cont' }); }
    else if (locals[0]) act(locals[0], { a: 'cont' });
  };
  function showSummary(sum, auth) {
    locals.forEach(lp => { if (lp.menu) UI.close(lp); lp.fish = null; lp.sleeping = false; });
    UI.showSummary(sum, auth);
  }
  E.onDayEnd = sum => {
    Save.saveNow();
    Sync.hostDayEnd();
    showSummary(sum, true);
  };

  // ================================================================== EVENTS (from the engine, on every computer)
  const lpOfFarmer = fid => locals.find(l => l.fid === fid);
  E.onEvent = function (ev) {
    let lp = null;
    if (ev.to !== undefined) { lp = locals.find(l => l.pid === ev.to); if (!lp) return; }
    const mineF = ev.fid && lpOfFarmer(ev.fid);
    switch (ev.k) {
      case 'toast': if (lp) UI.banner(lp, ev.text); else FX.toast(ev.text); break;
      case 'float': R.float(ev); break;
      case 'fx': R.fx(ev); fxSound(ev.kind); break;
      case 'gain': R.gain(ev); if (mineF) FX.play('coin'); break;
      case 'swing': R.swing(ev.fid, ev.tool, ev.dir); if (mineF) FX.play(ev.tool === 'can' ? 'whoosh' : 'step'); break;
      case 'bump': if (lp) { lp.kb = { vx: ev.dx * 7, vy: ev.dy * 7, t: .22 }; UI.banner(lp, '🟢 Boing! Boop the slime with your toolbelt!'); FX.play('pop'); } break;
      case 'festStart': locals.forEach(l => { if (l.menu && (l.menu.kind === 'festival' || l.menu.kind === 'talk')) UI.close(l); }); FX.play('buy'); FX.toast(`🎉 ${ev.name}: GO! Grab everything together! ${ev.time} seconds!`); break;
      case 'festGrab': R.fx({ area: 'town', x: ev.x, y: ev.y, kind: 'sparkle' }); R.float({ area: 'town', x: ev.x, y: ev.y - .6, text: '+' + ev.pts, color: ev.gold ? '#d48800' : '#1f6fc2' }); FX.play(ev.gold ? 'card' : 'coin'); break;
      case 'festEnd': {
        const medal = ['🥉 Bronze', '🥈 Silver', '🥇 Gold'][ev.medal];
        const who = Object.keys(ev.by || {}).map(id => { const f = E.farmerById(id); return f ? `${f.avatar}${ev.by[id]}` : ''; }).join(' ');
        FX.toast(`🎉 Team score: ${ev.score}! ${medal ? medal + ' medal!' : 'Great try!'} ${ev.stars ? `+${ev.stars} ⭐` : ''} ${who}`);
        FX.play('win'); if (ev.medal >= 0) FX.confetti(2000);
        break;
      }
      case 'quest': {
        const items = (ev.items || []).map(([id, n]) => `${E.item(id).name} ×${n}`).join(', ');
        FX.toast(`${ev.icon} Quest done: ${ev.text}! ${ev.money ? `+💰${ev.money}` : ''} ${items}`);
        FX.play('win'); FX.confetti(1000);
        break;
      }
      case 'wake':
        locals.forEach(l => { if (l.menu) UI.close(l); l.fish = null; l.sleeping = false; l.kb = null; });
        Object.keys(R.bobber).forEach(k => delete R.bobber[k]);
        break;
      case 'ui': if (lp) UI.open(lp, ev.open, Object.assign({}, ev)); break;
      case 'say': case 'talk': case 'scene': if (lp) UI.open(lp, ev.k, Object.assign({}, ev)); if (lp && ev.k === 'talk' && ev.gained) FX.play('pop'); break;
      case 'cast': R.bobber[ev.fid] = { area: ev.area, x: ev.x, y: ev.y, bite: false }; FX.play('whoosh'); break;
      case 'bite': if (lp) lp.fish = { phase: 'wait', t: ev.wait, fish: ev.fish, diff: ev.diff || 1, zone: ev.zone || .3, pos: .5, vel: 0, tgt: .5, retarget: 0, progress: 0, misses: 0, maxMiss: 3, flash: 0, flashOk: false }; break;
      case 'castEnd': delete R.bobber[ev.fid]; { const l = lpOfFarmer(ev.fid); if (l) l.fish = null; } break;
      case 'caught': { const f = E.farmerById(ev.fid); if (f) R.float({ fid: ev.fid, text: `🎣 ${E.item(ev.id).name}!`, color: '#1f6fc2' }); if (mineF) FX.play('win'); break; }
      case 'celebrate': FX.confetti(ev.small ? 900 : 1800); FX.play('win'); break;
      case 'ship': if (mineF) FX.play('coin'); break;
      case 'buy': if (mineF) FX.play('buy'); break;
      case 'upgrade': { const f = E.farmerById(ev.fid); if (f) FX.toast(`⚒️ ${f.name}'s ${PF.TOOLS[ev.tool].name} is now ${PF.TOOL_LEVELS[ev.lvl].name}!`); break; }
      case 'built': FX.toast(`🔨 ${(PF.BUILD[ev.what] || {}).name || 'Building'} is ready!`); break;
      case 'made': if (mineF) { R.float({ fid: ev.fid, text: `✨ ${E.item(ev.id).name}${ev.n > 1 ? ' ×' + ev.n : ''}`, color: '#a66bff' }); FX.play('card'); } break;
      case 'eat': if (mineF) FX.play('pop'); break;
      case 'request': { const V = PF.VILLAGERS.find(v => v.id === ev.npc); FX.toast(`📋 ${V ? V.name : 'A villager'} says thank you! +💰${ev.reward}`); break; }
      case 'donate': FX.play('pop'); break;
      case 'bundle': { const B = PF.BUNDLES.find(b => b.id === ev.id); FX.toast(`🏮 The ${B ? B.name : 'bundle'} is done! ${ev.lit} of ${PF.BUNDLES.length} lanterns shine!`); break; }
      case 'island': FX.toast('🌉 All lanterns shine! The bridge to Glimmer Island on Seashell Beach is fixed!'); FX.confetti(3000); break;
      case 'tp': {
        const l = lp || lpOfFarmer(ev.fid); if (!l) break;
        const f = E.farmerById(l.fid);
        if (f) { f.area = ev.area; f.x = ev.x; f.y = ev.y; f.moving = false; }
        l.fish = null; l.kb = null;
        if (l.menu) UI.close(l);
        if (!E.isAuth() && /^mine/.test(ev.area)) Net.send({ t: 'areaReq', id: ev.area });
        FX.play('whoosh');
        break;
      }
      case 'sleep': { const f = E.farmerById(ev.fid); if (f && !mineF) FX.toast(`😴 ${f.name} went to bed`); break; }
      case 'summaryDone': UI.hideSummary(); if (!E.isAuth()) E.summary = null; break;
      case 'pause': break;
    }
  };
  function fxSound(kind) {
    const s = { harvest: 'coin', slimepop: 'pop', sparkle: 'card', heart: 'pop', hearts: 'pop', splash: null, dirt: null, chop: 'step', rock: 'step' }[kind];
    if (s) FX.play(s);
  }

  // ================================================================== INPUT
  const GAME_KEYS = new Set(PF.CONTROLS.flatMap(L => [].concat(L.up, L.down, L.left, L.right, L.use, L.talk, L.cycle, L.map || [])).concat(['Tab', 'Escape', 'KeyM']));
  window.addEventListener('keydown', e => {
    if (!running) return;
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    // HUD panel keys (T tasks, N minimap, G tip): free in every player's key layout
    const panel = UI.HUD_KEYS[e.code];
    if (panel && E.S && locals.length && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat && UI.hudKey(locals, panel)) FX.play('click');
      return;
    }
    if (GAME_KEYS.has(e.code)) {
      e.preventDefault();
      // a button clicked earlier keeps keyboard focus: don't let Space / Enter press it again
      const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur();
    }
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', e => { keys.delete(e.code); });
  window.addEventListener('blur', () => keys.clear());
  function bindMouse() {
    const cv = $('cv');
    cv.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = performance.now(); });
    cv.addEventListener('mousedown', e => {
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = performance.now(); e.preventDefault();
      // a click on the minimap opens the big map; any click closes the big map
      const lp = locals.find(l => l.mouse);
      if (lp && !lp.menu) {
        const r = lp.vp.mmRect;
        if (lp.bigMap || (r && e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h)) { toggleMap(lp); return; }
      }
      mouse.clicks.push(e.button === 2 ? 'talk' : 'use');
    });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }

  function readInput(lp) {
    const L = lp.layouts.map(i => PF.CONTROLS[i]);
    const any = n => L.some(l => l[n].some(c => keys.has(c)));
    const edge = n => L.some(l => l[n].some(c => pressed.has(c)));
    const k = { up: any('up'), down: any('down'), left: any('left'), right: any('right'), ax: 0, ay: 0,
      use: edge('use'), useHeld: any('use'), talk: edge('talk'), cycle: edge('cycle'), map: edge('map'), back: false, pause: false, bag: false };
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads[lp.pad];
    if (gp && gp.connected) {
      const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const pe = i => { const now = b(i), was = lp.padPrev[i]; lp.padPrev[i] = now; return now && !was; };
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.hypot(ax, ay) > .3) { k.ax = ax; k.ay = ay; }
      k.up = k.up || b(12) || ay < -.5; k.down = k.down || b(13) || ay > .5; k.left = k.left || b(14) || ax < -.5; k.right = k.right || b(15) || ax > .5;
      k.use = k.use || pe(0); k.useHeld = k.useHeld || b(0);
      k.talk = k.talk || pe(1);
      k.cycle = k.cycle || pe(3) || pe(5);
      k.back = pe(2) || pe(4);
      k.pause = pe(9);
      k.bag = pe(8);
      k.map = k.map || pe(6) || pe(7);
    }
    if (lp.mouse) {
      if (pressed.has('Tab')) k.bag = true;
      if (pressed.has('KeyM')) k.map = true;
      for (let d = 0; d < 10; d++) if (pressed.has('Digit' + d)) { lp.sel = (d + 9) % 10; lp.nameT = 2; UI.flashName(lp); }
    }
    return k;
  }

  // move with collision (feet box)
  const R_FOOT = .26;
  function solidAt(A, x, y) { const tx = Math.floor(x), ty = Math.floor(y); return E.blocked(A, tx, ty) || E.isWater(A, tx, ty); }
  function freeAt(A, x, y) {
    return !solidAt(A, x - R_FOOT, y - .12) && !solidAt(A, x + R_FOOT, y - .12) && !solidAt(A, x - R_FOOT, y + .12) && !solidAt(A, x + R_FOOT, y + .12);
  }
  function moveBy(A, f, dx, dy) {
    const stuck = !freeAt(A, f.x, f.y);   // never trap someone who ended up inside something
    if (dx && (stuck || freeAt(A, f.x + dx, f.y))) f.x += dx;
    if (dy && (stuck || freeAt(A, f.x, f.y + dy))) f.y += dy;
    f.x = Math.max(.3, Math.min(A.w - .3, f.x)); f.y = Math.max(.3, Math.min(A.h - .2, f.y));
  }
  function checkWarp(lp, f, A) {
    const tx = Math.floor(f.x), ty = Math.floor(f.y);
    for (const w of A.def.warps || []) {
      if (tx < w.x || tx >= w.x + w.w || ty < w.y || ty >= w.y + w.h) continue;
      if (w.needs && !E.S.unlocked[w.needs]) continue;
      const arr = E.warpArrive(w, f.x, f.y);
      const B = E.area(arr.area); if (!B) continue;
      f.area = arr.area; f.x = arr.x; f.y = arr.y; f.fishing = null;
      if (E.isAuth()) { E.S.visited[arr.area] = 1; E.dirty = true; }
      else { act(lp, { a: 'area', area: arr.area, x: arr.x, y: arr.y }); Sync.sendInNow(); }
      lp.fish = null; lp.kb = null;
      UI.banner(lp, `${B.def.icon || ''} ${B.def.name}`);
      FX.play('whoosh');
      return true;
    }
    return false;
  }

  function menuDirs(lp, k, dt) {
    ['up', 'down', 'left', 'right'].forEach(d => {
      const on = k[d];
      const r = lp.rep[d] || (lp.rep[d] = { t: 0, on: false });
      if (on && !r.on) { UI.menuKey(lp, d); r.t = .35; }
      else if (on) { r.t -= dt; if (r.t <= 0) { UI.menuKey(lp, d); r.t = .11; } }
      r.on = on;
    });
  }

  function facingTile(f) { return [Math.floor(f.x) + DX[f.dir], Math.floor(f.y) + DY[f.dir]]; }
  function mouseTile(lp, f) {
    if (!lp.mouse || performance.now() - mouse.t > 4000) return null;
    const vp = lp.vp;
    if (mouse.x < vp.x || mouse.y < vp.y || mouse.x > vp.x + vp.w || mouse.y > vp.y + vp.h || !vp.cam.init) return null;
    const w = R.pickWorld(vp, mouse.x, mouse.y); if (!w) return null;
    const tx = Math.floor(w.x), ty = Math.floor(w.y);
    if (Math.hypot(f.x - (tx + .5), f.y - (ty + .5)) > C.reach + .45) return null;
    if (tx === Math.floor(f.x) && ty === Math.floor(f.y)) return null;
    return [tx, ty];
  }
  // any tile under the mouse (even far away), for the hover label
  function mouseAnyTile(lp) {
    if (!lp.mouse || lp.menu || performance.now() - mouse.t > 4000) return null;
    const vp = lp.vp;
    if (mouse.x < vp.x || mouse.y < vp.y || mouse.x > vp.x + vp.w || mouse.y > vp.y + vp.h || !vp.cam.init) return null;
    const r = vp.mmRect; if (r && mouse.x >= r.x && mouse.x <= r.x + r.w && mouse.y >= r.y && mouse.y <= r.y + r.h) return null;
    const w = R.pickWorld(vp, mouse.x, mouse.y);
    return w ? { x: Math.floor(w.x), y: Math.floor(w.y) } : null;
  }
  function toggleMap(lp) { lp.bigMap = !lp.bigMap; FX.play(lp.bigMap ? 'pop' : 'click'); }
  // first-time help: show "press E to ..." until this computer has used tools a few times
  const COACH_KEY = 'puddlewickFarm.coachUses';
  let coachN = +(localStorage.getItem(COACH_KEY) || 0);
  function coachUsed() { if (coachN < 99) { coachN++; try { localStorage.setItem(COACH_KEY, coachN); } catch (e) { /* ignore */ } } }
  PF.coachLeft = () => Math.max(0, 6 - coachN);

  function faceToward(f, tx, ty) {
    const dx = tx + .5 - f.x, dy = ty + .5 - f.y;
    f.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
  }

  function handleInput(lp, dt) {
    const f = E.farmerById(lp.fid); if (!f) return;
    const A = E.area(f.area); if (!A) return;
    const k = readInput(lp);
    let clicks = [];
    if (lp.mouse) { clicks = mouse.clicks.splice(0); if (mouse.wheel && !lp.menu) { lp.sel = ((lp.sel + mouse.wheel) % C.hotbar + C.hotbar) % C.hotbar; UI.flashName(lp); } mouse.wheel = 0; }
    f.sel = lp.sel;
    f.moving = false;
    if (pressed.has('Escape') && lp.i === 0 && !lp.menu) togglePause();
    if (k.pause) togglePause();

    // day summary on screen: USE wakes everyone up
    if (E.summary) { if (k.use || k.talk) UI.onSummaryNext(); f.busy = true; return; }
    if (E.paused) { if (k.use) togglePause(false); return; }

    // menus
    if (lp.menu) {
      f.busy = true; lp.bigMap = false;
      if (lp.mouse && pressed.has('Escape')) { UI.close(lp); return; }
      if (k.bag && lp.menu.kind === 'backpack') { UI.close(lp); return; }
      menuDirs(lp, k, dt);
      if (k.use) UI.menuKey(lp, 'use');
      else if (k.talk || k.back) UI.menuKey(lp, 'talk');
      else if (k.cycle) UI.menuKey(lp, 'cycle');
      return;
    }
    lp.rep = {};

    // asleep in bed
    if (lp.sleeping || f.sleeping) {
      f.busy = false;
      if (k.use || k.talk || clicks.length) { lp.sleeping = false; act(lp, { a: 'wake' }); f.sleeping = false; UI.banner(lp, '☀️ Up again!'); }
      return;
    }

    // fishing mini-game
    if (lp.fish) { fishTick(lp, f, k, dt, clicks); return; }
    if (f.fishing && (k.talk || k.use) && !E.isAuth()) { act(lp, { a: 'catch', ok: false }); }
    f.busy = false;

    // the big map: MAP key opens / closes it, USE or TALK closes it too (you can keep walking)
    if (k.map) toggleMap(lp);
    else if (lp.bigMap && (k.use || k.talk || k.bag)) { toggleMap(lp); k.use = k.talk = k.bag = false; clicks = []; }
    if (k.cycle) { lp.sel = (lp.sel + 1) % C.hotbar; UI.flashName(lp); }
    if (k.back) { lp.sel = (lp.sel + C.hotbar - 1) % C.hotbar; UI.flashName(lp); }
    if (k.bag) { UI.open(lp, 'backpack', {}); return; }

    // walking
    let vx = (k.right ? 1 : 0) - (k.left ? 1 : 0), vy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
    if (k.ax || k.ay) { vx = k.ax; vy = k.ay; }
    const len = Math.hypot(vx, vy);
    if (len > .1) {
      const sp = (f.energy <= 0 ? C.sleepySpeed : C.walkSpeed) * Math.min(1, len) * dt;
      vx /= len; vy /= len;
      moveBy(A, f, vx * sp, vy * sp);
      f.dir = Math.abs(vx) > Math.abs(vy) + .01 ? (vx > 0 ? 1 : 3) : (vy > 0 ? 2 : 0);
      f.moving = true;
    }
    if (lp.kb) { lp.kb.t -= dt; moveBy(A, f, lp.kb.vx * dt, lp.kb.vy * dt); if (lp.kb.t <= 0) lp.kb = null; }
    if (checkWarp(lp, f, A)) return;

    // use / talk
    const mt = mouseTile(lp, f);
    const [tx, ty] = mt || facingTile(f);
    lp.target = { x: tx, y: ty };
    let doUse = k.use, doTalk = k.talk;
    clicks.forEach(c => { if (c === 'use') doUse = true; else doTalk = true; });
    if ((doUse || doTalk) && mt) faceToward(f, tx, ty);
    // hold USE to keep swinging (not for fishing)
    if (k.useHeld && !doUse && !E.isWater(A, tx, ty)) { lp.useHold += dt; if (lp.useHold > .42) { lp.useHold = 0; doUse = true; } }
    else if (!k.useHeld) lp.useHold = 0;
    if (doUse) { lp.useHold = 0; act(lp, { a: 'use', tx, ty, slot: lp.sel, dir: f.dir }); if (lp.use && lp.use.ok) { coachUsed(); lp.didUse = (lp.didUse || 0) + 1; } }
    else if (doTalk) act(lp, { a: 'talk', tx, ty, slot: lp.sel, dir: f.dir });
  }

  // ------------------------------------------------------------------ fishing (on the fisher's computer)
  function endFish(lp, ok) {
    lp.fish = null;
    act(lp, { a: 'catch', ok });
    if (!ok) { UI.banner(lp, '🐟 It got away! Try again.'); FX.play('bad'); }
  }
  function fishTick(lp, f, k, dt, clicks) {
    const F = lp.fish;
    f.busy = F.phase === 'reel';
    const bb = R.bobber[f.id];
    const press = k.use || clicks.includes('use');
    if (k.talk || clicks.includes('talk')) { endFish(lp, false); return; }
    if (F.flash > 0) F.flash -= dt;
    if (F.phase === 'wait') {
      F.t -= dt;
      if (press) { endFish(lp, false); return; }
      if (F.t <= 0) { F.phase = 'bite'; F.t = 1.4; if (bb) bb.bite = true; FX.play('pop'); }
    } else if (F.phase === 'bite') {
      F.t -= dt;
      if (press) { F.phase = 'reel'; FX.play('card'); }
      else if (F.t <= 0) endFish(lp, false);
    } else if (F.phase === 'reel') {
      F.retarget -= dt;
      if (F.retarget <= 0) { F.tgt = .08 + Math.random() * .84; F.retarget = .5 + Math.random() * (1.3 - F.diff * .15); }
      const speed = .55 + F.diff * .22;
      F.vel += (F.tgt - F.pos) * speed * 6 * dt; F.vel *= Math.pow(.2, dt);
      F.pos = Math.max(0, Math.min(1, F.pos + F.vel * dt));
      if (press) {
        const ok = Math.abs(F.pos - .5) <= F.zone / 2 + .02;
        F.flash = .25; F.flashOk = ok;
        if (ok) { F.progress = Math.min(1, F.progress + .34); FX.play('coin'); }
        else { F.misses++; FX.play('bad'); }
        if (F.progress >= 1) { lp.fish = null; act(lp, { a: 'catch', ok: true }); return; }
        if (F.misses >= F.maxMiss) { endFish(lp, false); return; }
      }
    }
  }

  // ------------------------------------------------------------------ the tool hint badge
  const HINT_EMOJI = { grab: '✋', lift: '🫴' };
  function hintFor(lp, f, A) {
    const t = lp.target; if (!t) return null;
    const st = f.inv[lp.sel];
    const c = E.cell(A, t.x, t.y);
    if (st && st.id !== 'toolbelt') {
      const it = E.item(st.id);
      if (it.cat === 'seed' && !(c && c.c) && ((c && c.s) || E.tillable(A, t.x, t.y))) return SP.icon(st.id, 48);
      if (it.place && it.place !== 'fertilizer' && !(c && (c.o || c.c))) return A.def.placeable || E.inGreenhouse(A, t.x, t.y) ? SP.icon(st.id, 48) : null;
    }
    const tool = E.pickTool(f, A, t.x, t.y);
    if (!tool) return null;
    if (tool === 'harvest') return c && c.c ? SP.icon(c.c.id, 48) : null;
    if (HINT_EMOJI[tool]) return SP.emoji(HINT_EMOJI[tool], 48);
    if (PF.TOOLS[tool]) return SP.tool(tool, f.tools[tool] || 0, 48);
    return null;
  }

  // ================================================================== PAUSE
  function togglePause(on) {
    if (!E.S || E.summary) return;
    const want = on == null ? !E.paused : on;
    if (locals[0]) act(locals[0], { a: 'pause', on: want });
    if (E.isAuth()) E.paused = want;
    FX.play('click');
  }
  function syncPauseOverlay() {
    const show = !!(E.S && E.paused && !E.summary);
    const el = $('pause');
    if (el.hidden === !show) { if (show) qualityPickers(); return; }
    if (show && window.UIKit) UIKit.openModal(el); else el.hidden = !show;
    if (show) qualityPickers();
    $('pauseMsg').textContent = '';
    const auth = E.isAuth();
    $('saveBtn').hidden = !auth; $('exportBtn').hidden = !auth;
    $('pauseWho').textContent = auth ? `${E.S.farmName} · the clock is stopped for everyone.` : 'The clock is stopped for everyone. The host saves the farm.';
  }
  function bindPause() {
    $('pauseBtn').onclick = e => { e.currentTarget.blur(); togglePause(true); };
    $('resumeBtn').onclick = () => togglePause(false);
    $('saveBtn').onclick = () => { $('pauseMsg').textContent = Save.saveNow() ? `💾 Saved in slot ${Save.slot}!` : '⚠️ Could not save'; FX.play('buy'); };
    $('exportBtn').onclick = () => { Save.exportFile(null); $('pauseMsg').textContent = '⬇ Downloading your farm file…'; };
    $('quitBtn').onclick = () => {
      if (E.isAuth()) Save.saveNow();
      running = false;
      if (window.Net && Net.role !== 'local') Net.leave();
      location.href = location.pathname;
    };
  }

  // ================================================================== GAME LOOP
  function frame(now) {
    requestAnimationFrame(frame);
    if (!running || !E.S || !locals.length) { pressed.clear(); return; }
    const dt = Math.min(.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
    try {
      locals.forEach(lp => handleInput(lp, dt));
      pressed.clear(); mouse.clicks.length = 0; mouse.wheel = 0;
      if (E.isAuth()) E.update(dt);
      Sync.hostTick(now);
      Sync.clientTick(now, locals);
      Sync.smooth(dt);
      R.smooth(dt);
      draw(now, dt);
      if (now - hudT > 200) { hudT = now; UI.updateHud(locals); syncPauseOverlay(); }
      if (menuVer !== menuDrawn && now - menuT > 350) { menuDrawn = menuVer; menuT = now; locals.forEach(lp => { if (lp.menu && lp.menu.kind !== 'talk' && lp.menu.kind !== 'scene') UI.render(lp); }); }
      if (E.isAuth() && Save.slot && now - saveT > 60000) { saveT = now; if (!E.summary) Save.saveNow(); }
    } catch (err) { console.error(err); }
  }
  // what's in front of the player, what's in their hand, keys for the labels
  function prepInfo(lp, f, A) {
    const vp = lp.vp, P = PF.Info;
    const L0 = PF.CONTROLS[lp.layouts[0]].show;
    vp.keys = { use: L0.use, talk: L0.talk, slot1: lp.mouse ? '1' : L0.cycle };
    vp.mmOpts = { split: locals.length > 1, mapKey: lp.mouse ? 'M' : L0.map };
    vp.splitTop = Math.max((lp.topPad || 8) > 8 ? 96 : 50, lp.labelTop || 0);
    vp.bottomPad = lp.bottomPad || 170;
    vp.labelPad = lp.labelPad || vp.bottomPad;
    vp.moving = !!f.moving;
    vp.bigMap = !!lp.bigMap && !lp.menu;
    vp.mmOpts.bottom = lp.hotbarPad || 100;
    lp.el.classList.toggle('mapopen', vp.bigMap);
    const T = A && vp.target && !lp.menu ? P.tile(f, A, vp.target.x, vp.target.y, lp.sel) : null;
    vp.tile = T; lp.tile = T;
    lp.use = A && vp.target ? P.use(f, A, vp.target.x, vp.target.y, lp.sel) : null;
    vp.betterImg = T && T.switchTo ? P.toolImg(T.switchTo.tool, f) : null;
    // hover label (mouse) when it's not the target tile
    const hv = A ? mouseAnyTile(lp) : null;
    if (hv && !(vp.target && hv.x === vp.target.x && hv.y === vp.target.y)) { vp.hover = hv; vp.hoverTile = P.tile(f, A, hv.x, hv.y, lp.sel); }
    else { vp.hover = null; vp.hoverTile = null; }
    // the toolbelt shows the tool it is about to use, in the farmer's hand
    const st = f.inv[lp.sel];
    if (st && st.id === 'toolbelt') {
      const u = lp.use;
      R.hand[f.id] = u && PF.TOOLS[u.tool] ? SP.tool(u.tool, f.tools[u.tool] || 0, 48) : SP.icon('toolbelt', 48);
      R.handTool[f.id] = u && PF.TOOLS[u.tool] ? u.tool : null;
    } else { delete R.hand[f.id]; delete R.handTool[f.id]; }
  }

  function draw(now, dt) {
    const { W, H } = R.size();
    if (PF.MM) PF.MM.tick(now);
    document.body.classList.toggle('bigmap', locals.some(l => l.bigMap && !l.menu));
    if (R.use3D()) { PF.W3.beginFrame(now, locals.length); R.clearAll(); }
    else R.clearRect(0, 0, W, H, '#1c2a3a');
    locals.forEach(lp => {
      const f = E.farmerById(lp.fid); if (!f) return;
      const A = E.area(f.area);
      if (!lp.target || lp.menu) { const [tx, ty] = facingTile(f); lp.target = { x: tx, y: ty }; }
      lp.vp.fid = lp.fid;
      lp.vp.target = lp.sleeping || f.sleeping || lp.fish ? null : lp.target;
      lp.vp.menu = !!lp.menu;
      lp.vp.hint = A && lp.vp.target ? hintFor(lp, f, A) : null;
      prepInfo(lp, f, A);
      R.drawViewport(lp.vp, now, dt);
      R.drawFishing(lp.vp, lp.fish, now);
      if (lp.fish) R.bobber[f.id] && (R.bobber[f.id].bite = lp.fish.phase !== 'wait');
      UI.tick(lp, dt);
      UI.updateViewport(lp);
      lp.el.classList.toggle('sleeping', !!(lp.sleeping || f.sleeping));
    });
    if (infoRect) R.clearRect(infoRect.x, infoRect.y, infoRect.w, infoRect.h, '#f4ead6');
  }
  // energy & menus: keep host time paused only while every farmer is busy (handled in E.update)

  // menus re-render when the host changed something (money, backpack...)
  const origAct = E.act;
  E.act = function (f, a) { origAct(f, a); menuVer++; };

  window.addEventListener('pagehide', () => { if (running && E.isAuth() && E.S) Save.saveNow(); });

  // debug keys (add ?debug to the address): F6 +1 hour, F7 grow crops, F8 next day, F9 +5000 coins
  if (PF.DEBUG) window.addEventListener('keydown', e => {
    const m = { F6: { cmd: 'hour' }, F7: { cmd: 'grow' }, F8: { cmd: 'day' }, F9: { cmd: 'money' } }[e.code];
    if (m && locals[0]) { e.preventDefault(); act(locals[0], Object.assign({ a: 'dbg' }, m)); }
  });

  // for testing from the console
  PF.Main = { get locals() { return locals; }, act, layout, keys, pressed, mouse, togglePause };

  initSetup();
  bindMouse();
  bindPause();
  requestAnimationFrame(t => { lastT = t; frame(t); });
})();
