/*
 * MINI-GAME SCREEN (runs on every computer)
 *  - decides which key each player at THIS computer uses (Keys)
 *  - shows the intro / ready-up screen, the 3-2-1 countdown and the game canvas
 *  - sends key presses to the host and draws the state the host sends back
 * The simulation itself runs on the host (see runMinigame in game.js).
 * Drawing: in 3D on the shared mini-game stage (minigames/stage3d.js → def.build3d / def.draw3d) when this computer
 * can show 3D, otherwise the mini-game's flat 2D def.draw on the canvas.
 */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ------------------------------------------------------------------ keys
  // Keys far apart on the keyboard so 4 people can share one without bumping elbows (or ghosting).
  const KEYSETS = {
    1: [{ keys: [' ', 'enter'], label: 'Space' }],
    2: [{ keys: ['q'], label: 'Q' }, { keys: ['p'], label: 'P' }],
    3: [{ keys: ['q'], label: 'Q' }, { keys: ['v'], label: 'V' }, { keys: ['p'], label: 'P' }],
    4: [{ keys: ['q'], label: 'Q' }, { keys: ['v'], label: 'V' }, { keys: ['p'], label: 'P' }, { keys: ['arrowup', 'numpad0'], label: '↑' }],
  };
  const Keys = {
    /** [{pi, keys, label}] for the players sitting at this computer (in player order). */
    local(S) {
      const mine = S.players.map((p, i) => i).filter(i => Net.isMine(S.players[i]) && !S.players[i].away);
      const set = KEYSETS[Math.min(4, mine.length)] || [];
      return mine.map((pi, k) => ({ pi, keys: set[k].keys, label: set[k].label }));
    },
    labelFor(S, pi) { const k = Keys.local(S).find(x => x.pi === pi); return k ? k.label : null; },
    norm(e) { return e.code === 'Numpad0' ? 'numpad0' : (e.key || '').toLowerCase(); },
  };
  window.Keys = Keys;

  // ------------------------------------------------------------------ view
  let S = null;            // latest full state
  let seq = -1;            // which mini-game session is on screen
  let def = null;
  let live = null;         // latest streamed st (clients)
  let liveAt = 0;
  let preview = null;      // a locally made st used to draw the intro background
  let local = {};          // def.draw scratch space
  let lastFx = 0;
  let raf = 0;
  let phase = '';
  let down = {};           // pi -> true while held (this computer)
  let botDown = {};
  let countTimer = null;
  let use3d = false;       // this mini-game is drawn on the 3D stage

  const canvas = () => $('#mgCanvas');

  function ctxPlayers() { return S.mg.slots.map(pi => { const p = S.players[pi]; return { name: p.name, avatar: p.avatar, color: p.color }; }); }

  const MGView = {
    feed(sq, st) { if (S && S.mg && sq === S.mg.seq) { live = st; liveAt = performance.now(); } },

    show(state) {
      S = state;
      const m = S.mg;
      $('#mg').hidden = false;
      if (m.seq !== seq) begin(m);
      if (m.phase !== phase) enterPhase(m.phase);
      if (m.phase === 'intro') renderChips();
      if (!raf) raf = requestAnimationFrame(frame);
    },

    hide() {
      if ($('#mg').hidden) return;
      $('#mg').hidden = true;
      cancelAnimationFrame(raf); raf = 0;
      if (use3d && window.MG3D) MG3D.stop();
      use3d = false;
      clearInterval(countTimer);
      seq = -1; phase = ''; live = null; def = null;
      releaseAll();
      // the kit's FINISH! / 3-2-1 message must not linger over the board
      document.querySelectorAll('.uk-count .msg, .uk-count .num, .uk-count .ring').forEach(n => { if (window.gsap) gsap.killTweensOf(n); n.remove(); });
    },

    /** keydown/keyup while a mini-game is on screen. Returns true if handled. */
    key(e, isDown) {
      if (!S || !S.mg || $('#mg').hidden) return false;
      if (!['intro', 'count', 'play'].includes(S.mg.phase)) return false;
      const k = Keys.norm(e);
      const mine = Keys.local(S).find(x => x.keys.includes(k));
      if (!mine) return false;
      e.preventDefault();
      press(mine.pi, isDown, e.repeat);
      return true;
    },
  };
  window.MGView = MGView;

  function press(pi, isDown, repeat) {
    if (!S || !S.mg) return;
    const slot = S.mg.slots.indexOf(pi);
    if (slot < 0) return;
    if (isDown) {
      if (down[pi] || repeat) return;
      down[pi] = true;
      if (S.mg.phase === 'intro') {
        const chip = document.querySelector(`.mg-chip[data-pi="${pi}"]`);
        if (chip) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); }
        MG.play('pop');
      }
      if (S.mg.phase === 'play') MG.play(def.pressSound || 'tick');
      if (S.mg.phase !== 'count') Sync.key(pi, 1);
    } else {
      if (!down[pi]) return;
      down[pi] = false;
      if (S.mg.phase === 'play') Sync.key(pi, 0);
    }
  }
  function releaseAll() { Object.keys(down).forEach(pi => { if (down[pi] && S && S.mg && S.mg.phase === 'play') Sync.key(+pi, 0); }); down = {}; botDown = {}; }

  function begin(m) {
    seq = m.seq; def = MiniGames.byId[m.id]; live = null; lastFx = 0; local = {}; phase = ''; down = {}; botDown = {};
    try { preview = def.init({ n: m.slots.length, players: ctxPlayers(), mode: m.mode, boss: !!m.boss }); preview.t = 0; } catch (e) { preview = null; }
    const tag = m.boss ? `👹 BOSS · ${esc(m.boss.name)}` : m.mode === 'duel' ? '⚔️ DUEL' : m.mode === 'solo' ? '🎯 SOLO CHALLENGE' : def.kind === 'coop' ? '🤝 TEAM GAME' : '🎉 EVERYONE PLAYS';
    $('#mgTitle').innerHTML = `<span class="mg-ic">${def.icon}</span> ${esc(def.name)} <span class="mg-tag">${tag}</span>`;
    const ctl = { tap: '👆 TAP', mash: '👊 MASH', hold: '✊ HOLD & LET GO' }[def.control] || '';
    $('#mgIntro').innerHTML = `
      <div class="mgi-card">
        <div class="mgi-icon${m.boss ? ' boss' : ''}">${m.boss ? m.boss.icon : def.icon}</div>
        <h2>${esc(def.name)}</h2>
        <div class="mgi-tag">${tag} · ${ctl}</div>
        <p class="mgi-how">${esc(def.howto)}</p>
        ${m.mode === 'solo' && m.goal ? `<p class="mgi-goal">🎯 Your goal: <b>${esc(m.goal)}</b></p>` : ''}
        <div class="mg-chips"></div>
        <p class="mgi-hint">Press <b>your key</b> to practise and get ready!</p>
        <div class="mgi-timer"><i></i></div>
      </div>`;
    renderLegend();
    // 3D stage (falls back to the 2D canvas when this computer has no 3D)
    use3d = false;
    try { use3d = !!(window.MG3D && MG3D.ok(def) && MG3D.start(def, $('#mgStage'), ctxPlayers(), m.slots.map(pi => Keys.labelFor(S, pi)))); }
    catch (e) { console.error('[minigame 3d]', def.id, e); use3d = false; }
  }

  function renderChips() {
    const box = document.querySelector('#mgIntro .mg-chips');
    if (!box) return;
    const html = S.mg.slots.map((pi, s) => {
      const p = S.players[pi];
      const key = Keys.labelFor(S, pi);
      const ready = S.mg.ready[s];
      return `<div class="mg-chip ${ready ? 'ready' : ''}" data-pi="${pi}" style="--pc:${p.color}">
        <span class="mc-av" style="background:${Family.lighten(p.color, .55)}">${p.avatar}</span>
        <span class="mc-name">${esc(p.name)}</span>
        ${key ? `<kbd>${key}</kbd>` : p.bot ? '<small>🤖 CPU</small>' : p.away ? '<small>🤖 auto</small>' : '<small>📡 online</small>'}
        <span class="mc-ready">${ready ? '✅ Ready!' : '…'}</span></div>`;
    }).join('');
    if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
  }

  function renderLegend() {
    $('#mgLegend').innerHTML = S.mg.slots.map(pi => {
      const p = S.players[pi];
      const key = Keys.labelFor(S, pi);
      return `<div class="mg-leg" style="--pc:${p.color}"><span>${p.avatar}</span>${esc(p.name)} ${key ? `<kbd>${key}</kbd>` : p.bot ? '<small>🤖 CPU</small>' : p.away ? '🤖' : '📡'}</div>`;
    }).join('') + (Keys.local(S).length === 1 ? '<div class="mg-leg tip">🖱️ Mouse click works too!</div>' : '');
  }

  function enterPhase(ph) {
    phase = ph;
    const intro = $('#mgIntro'), count = $('#mgCount');
    intro.hidden = ph !== 'intro';
    clearInterval(countTimer);
    if (ph === 'intro') {
      const bar = intro.querySelector('.mgi-timer i');
      if (bar) { bar.style.transition = 'none'; bar.style.width = '100%'; void bar.offsetWidth; bar.style.transition = `width ${(S.mg.introSecs || 15)}s linear`; bar.style.width = '0%'; }
    }
    if (ph === 'count') {
      let n = 3;
      // the shared UI kit's big 3-2-1-GO! (falls back to the plain one inside the stage)
      const COLS = { 3: '#3fb6ff', 2: '#9a6bff', 1: '#ff5a6e' };
      const show = (txt, cls) => {
        if (window.UIKit) { UIKit.countdownStep(String(txt), cls === 'go' ? { go: true } : { color: COLS[txt] }); return; }
        count.hidden = false; count.innerHTML = `<span class="${cls || ''}">${txt}</span>`;
      };
      show(n); MG.play('tick');
      const step = 700 / (window.IOW ? IOW.speed : 1);
      countTimer = setInterval(() => {
        n--;
        if (n > 0) { show(n); MG.play('tick'); }
        else if (n === 0) { show('GO!', 'go'); FX.play('pop'); }
        else { clearInterval(countTimer); count.hidden = true; }
      }, step);
      down = {};
    } else if (ph === 'done') {
      if (window.UIKit) UIKit.bigMessage('FINISH!', { color: '#1a9c58', ms: 1300 / ((window.IOW && IOW.speed) || 1), top: '38%' });
      else { count.hidden = false; count.innerHTML = '<span class="go">FINISH!</span>'; }
      FX.play('whoosh');
      releaseAll();
    } else if (ph === 'play') {
      // keep the GO! visible briefly
      setTimeout(() => { if (phase === 'play') count.hidden = true; }, 350);
    } else {
      count.hidden = true;
    }
  }

  function currentSt() {
    if (!S || !S.mg) return null;
    if (Sync.isHost) return S.mg.st || preview;
    if (S.mg.phase === 'play' || S.mg.phase === 'done') return live || S.mg.st || preview;
    return S.mg.st || preview;
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!S || !S.mg || !def) return;
    const st = currentSt();
    if (!st) return;
    let t = st.t || 0;
    if (!Sync.isHost && st === live && S.mg.phase === 'play') t += Math.min(0.12, (performance.now() - liveAt) / 1000 * (window.IOW ? IOW.speed : 1));
    const keys = S.mg.slots.map(pi => Keys.labelFor(S, pi));
    const v = { t, n: S.mg.slots.length, players: ctxPlayers(), keys, local, W: 960, H: 540, phase: S.mg.phase };
    if (use3d && !MG3D.frame(st, v)) use3d = false;          // (a 3D error switches this game to 2D)
    if (!use3d) {
      const g = canvas().getContext('2d');
      try {
        g.save();
        def.draw(g, st, v);
        g.restore();
      } catch (e) { console.error('[minigame draw]', def.id, e); }
    }
    // sounds sent by the host's simulation
    if (st.fx && st !== preview) {
      st.fx.forEach(([id, name]) => { if (id > lastFx) { lastFx = id; MG.play(name); } });
    }
    if (window.IOW && IOW.autoplay) autoBots(st);
  }

  // test helper: computer-controlled players for the people at THIS computer
  function autoBots(st) {
    const m = S.mg;
    Keys.local(S).forEach(({ pi }) => {
      const s = m.slots.indexOf(pi);
      if (s < 0) return;
      if (m.phase === 'intro' && !m.ready[s] && !botDown['r' + pi]) { botDown['r' + pi] = 1; Sync.key(pi, 1); Sync.key(pi, 0); }
      if (m.phase !== 'play' || st === preview) return;
      let want;
      try { want = def.bot ? !!def.bot(st, s) : Math.random() < 0.3; } catch (e) { want = false; }
      if (want !== !!botDown[pi]) { botDown[pi] = want; Sync.key(pi, want); }
    });
  }

  // mouse = the key of the only player at this computer
  document.addEventListener('DOMContentLoaded', () => {
    const stage = $('#mgStage');
    if (!stage) return;
    const solo = () => { const l = S && S.mg ? Keys.local(S) : []; return l.length === 1 ? l[0].pi : null; };
    stage.addEventListener('mousedown', e => { const pi = solo(); if (pi != null && ['intro', 'play'].includes(S.mg.phase)) { e.preventDefault(); press(pi, true, false); } });
    window.addEventListener('mouseup', () => { const pi = solo(); if (pi != null) press(pi, false, false); });
    window.addEventListener('blur', releaseAll);
  });
})();
