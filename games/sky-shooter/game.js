/*
 * Sky Squad: game logic.
 * Content and numbers live in stage-data.js, drawing lives in sprites.js.
 *
 * Architecture (the same for one shared keyboard and for online play):
 *   - The HOST (or the only computer, in local mode) runs the whole simulation.
 *   - Every device reads keys only for its own players. Clients move their own planes right away
 *     (so steering feels instant) and send {t:'input', x, y, keys} to the host.
 *   - The host sends a compact snapshot ~20×/sec. Bullets are NOT sent every time: the host sends
 *     "bullet spawned (position, speed, time)" once and "bullet gone" when it hits something, and
 *     every device computes where each bullet is from the time. Only homing/bouncy bullets are sent
 *     as positions.
 *   - Clients draw everything ~100 ms in the past, smoothly between two snapshots.
 *   - Sounds and effects are "events": the host plays them and sends them along with snapshots.
 */
(function () {
  'use strict';
  const D = window.SKY_DATA, SP = window.SkySprites, T = D.tuning;
  const FW = D.field.w, FH = D.field.h, TAU = Math.PI * 2;
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const role = () => (window.Net ? Net.role : 'local');
  const isAuth = () => role() !== 'client';
  const myId = () => (window.Net ? Net.myId : 'local');
  const isMine = p => p.device === myId();
  const d2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const rand = (a, b) => a + Math.random() * (b - a);
  const params = new URLSearchParams(location.search);
  const DEBUG = params.get('debug') === '1';

  const ENEMY_IDS = Object.keys(D.enemies);
  const KINDS = SP.BULLET_KINDS;
  const KIND_IDX = Object.fromEntries(KINDS.map((k, i) => [k, i]));
  const PICK_KINDS = ['coin', 'gem', ...Object.keys(D.powerups)];
  const PICK_IDX = Object.fromEntries(PICK_KINDS.map((k, i) => [k, i]));
  const WEAPONS = ['basic', 'spread', 'laser', 'homing'];
  const WEAPON_INFO = { basic: ['🔸', 'Pea shooter'], spread: ['🌟', 'Spread'], laser: ['🔆', 'Laser'], homing: ['💫', 'Homing'] };
  const PHASES = ['intro', 'play', 'bossWarn', 'boss', 'clear'];
  const BSTATES = ['enter', 'idle', 'tele', 'attack', 'phase', 'dying', 'gone'];
  const HZ = ['column', 'sweep', 'mark', 'safe', 'lane'];
  const planeById = id => D.planes.find(p => p.id === id) || D.planes[0];
  const diffOf = id => D.difficulties[id] || D.difficulties.normal;

  // =================================================================== SOUND
  const lastSound = {};
  function canSound(name, gap) {
    const now = performance.now();
    if (lastSound[name] && now - lastSound[name] < gap * 1000) return false;
    lastSound[name] = now; return true;
  }
  function tone(...a) { if (FX.isMuted()) return; try { FX.tone(...a); } catch (e) { /* no audio */ } }
  function noise(...a) { if (FX.isMuted()) return; try { FX.noise(...a); } catch (e) { /* no audio */ } }
  const SND = {
    pew() { if (canSound('pew', .11)) tone(1250, .035, 'square', .01, 0, 800); },
    pop(big) {
      if (big) { tone(300, .35, 'triangle', .13, 0, 1000); noise(.35, .07); [880, 1100, 1320].forEach((f, i) => tone(f, .12, 'sine', .07, .1 + i * .06)); return; }
      if (canSound('pop', .035)) tone(500 + Math.random() * 250, .09, 'sine', .09, 0, 1300 + Math.random() * 300);
    },
    coin() { if (canSound('coin', .06)) { tone(1320, .05, 'square', .028); tone(1760, .12, 'square', .028, .05); } },
    power() { [660, 880, 1100, 1320].forEach((f, i) => tone(f, .1, 'triangle', .08, i * .05)); },
    hurt() { tone(420, .2, 'triangle', .11, 0, 220); },
    shield() { tone(1000, .3, 'sine', .08, 0, 380); },
    down() { tone(700, .6, 'sine', .1, 0, 160); },
    revive() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .15, 'sine', .1, i * .07)); },
    bomb() { noise(.6, .1); tone(160, .7, 'sine', .16, 0, 900); [784, 988, 1175, 1568].forEach((f, i) => tone(f, .22, 'triangle', .06, .1 + i * .06)); },
    warn() { for (let i = 0; i < 3; i++) { tone(440, .22, 'square', .045, i * .55); tone(660, .22, 'square', .045, i * .55 + .27); } },
    tele() { if (canSound('tele', .25)) tone(880, .14, 'triangle', .06, 0, 1400); },
    strike() { if (canSound('strike', .1)) { noise(.4, .09); tone(110, .3, 'sawtooth', .04, 0, 55); } },
    thunder() { noise(1, .06); },
    combo() { tone(880, .1, 'triangle', .07); tone(1320, .18, 'triangle', .07, .08); },
    phase() { [392, 330, 262].forEach((f, i) => tone(f, .2, 'square', .05, i * .12)); },
    form() { if (canSound('form', 1.5)) { tone(660, .12, 'sine', .06); tone(990, .2, 'sine', .06, .1); } },
    wave() { [523, 784].forEach((f, i) => tone(f, .14, 'triangle', .07, i * .1)); },
    soon() { [660, 550, 660, 550].forEach((f, i) => tone(f, .16, 'sine', .06, i * .2)); },
    rocketWarn() { if (canSound('rocketWarn', .3)) { tone(990, .1, 'square', .035); tone(990, .1, 'square', .035, .18); } },
    rocketGo() { if (canSound('rocketGo', .15)) { noise(.35, .05); tone(500, .4, 'sawtooth', .03, 0, 120); } },
  };

  // =================================================================== SAVED PROGRESS & PREFERENCES
  const PROG_KEY = 'skySquad.progress.v1', PREF_KEY = 'skySquad.prefs.v1';
  function loadJson(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  const progress = Object.assign({ unlocked: 1, cleared: {}, best: {}, bestRun: 0, planes: [], skins: ['plain'], trails: ['puff'], coins: 0, adventures: 0, wins: 0 }, loadJson(PROG_KEY) || {});
  const saveProgress = () => saveJson(PROG_KEY, progress);
  const prefs = Object.assign({ difficulty: 'easy', stage: 0, buddy: 0, pilots: {} }, loadJson(PREF_KEY) || {});
  const savePrefs = () => saveJson(PREF_KEY, prefs);

  function planeUnlocked(pl, owned) {
    if (!pl.unlock) return true;
    if (progress.cleared[pl.unlock.clear]) return true;
    return (owned || progress.planes).includes(pl.id);
  }
  function unlockedStageCount() { return DEBUG ? D.stages.length : clamp(progress.unlocked, 1, D.stages.length); }
  function pilotPref(slot) {
    const p = prefs.pilots['s' + slot] || (prefs.pilots['s' + slot] = {});
    if (!D.planes.some(x => x.id === p.plane) || !planeUnlocked(planeById(p.plane))) p.plane = slot % 2 ? 'bumble' : 'sparrow';
    if (!progress.skins.includes(p.skin)) p.skin = 'plain';
    if (!progress.trails.includes(p.trail)) p.trail = 'puff';
    if (typeof p.autoFire !== 'boolean') p.autoFire = true;
    if (typeof p.mouse !== 'boolean') p.mouse = false;
    return p;
  }
  function activeSlots() { return Family.loadPlayers().map((p, i) => p.active ? i : -1).filter(i => i >= 0); }

  // =================================================================== RUN (one adventure through the stages)
  let session = null;   // { players, settings, mode } from the lobby
  let RUN = null;       // host: the adventure. clients: a copy for the hangar
  let G = null;         // the current stage (host: full simulation; client: what to draw)
  const inputs = {};    // host: playerId -> latest input

  function newStats() { return { pops: 0, revives: 0, coins: 0, bossDmg: 0, powerups: 0, hits: 0, formation: 0, bombs: 0, shots: 0, downs: 0 }; }
  function addStats(a, b) { for (const k in b) a[k] = (a[k] || 0) + b[k]; }

  function hostNewRun() {
    const s = session.settings;
    const pilots = {}, order = [];
    session.players.forEach(p => {
      pilots[p.id] = { id: p.id, name: p.name, avatar: p.avatar, color: p.color, device: p.device, human: true, robot: false,
        plane: 'sparrow', skin: 'plain', trail: 'puff', autoFire: true, up: {}, st: newStats() };
      order.push(p.id);
    });
    if (s.buddy && order.length < 4) {
      pilots.bot0 = { id: 'bot0', name: 'Robo', avatar: '🤖', color: '#8c97b0', device: myId(), human: false, robot: true,
        plane: 'bumble', skin: 'plain', trail: 'sparkle', autoFire: true, up: {}, st: newStats() };
      order.push('bot0');
    }
    // my own players use the plane I picked on this computer
    const slots = activeSlots();
    order.map(id => pilots[id]).filter(p => p.human && isMine(p)).forEach((p, i) => applyPref(p, pilotPref(slots[i] != null ? slots[i] : i)));
    Object.values(pendingPrefs).forEach(fn => fn());
    RUN = {
      diff: D.difficulties[s.difficulty] ? s.difficulty : 'normal',
      startIdx: clamp(s.stage | 0, 0, D.stages.length - 1), stageIdx: clamp(s.stage | 0, 0, D.stages.length - 1),
      score: 0, coins: progress.coins, bombsNext: 0, bombBuys: 0, pilots, order, stages: [],
      owned: ownedLists(),
    };
    progress.adventures++; saveProgress();
    hostStartStage(RUN.stageIdx);
  }
  function ownedLists() {
    return { planes: D.planes.filter(p => planeUnlocked(p)).map(p => p.id), skins: progress.skins.slice(), trails: progress.trails.slice() };
  }
  function applyPref(pilot, pr) {
    if (!pr) return;
    if (pr.plane && D.planes.some(p => p.id === pr.plane)) pilot.plane = pr.plane;
    if (pr.skin && D.skins.some(s => s.id === pr.skin)) pilot.skin = pr.skin;
    if (pr.trail && D.trails.some(s => s.id === pr.trail)) pilot.trail = pr.trail;
    if (typeof pr.autoFire === 'boolean') pilot.autoFire = pr.autoFire;
  }
  const pendingPrefs = {};

  // ------------------------------------------------------------------ build a stage
  function playerStats(pilot, diff) {
    const pl = planeById(pilot.plane), up = pilot.up || {};
    return {
      maxHearts: diff.hearts + (pl.hearts || 0) + (up.heart || 0),
      speed: T.playerSpeed * pl.speed * (1 + .1 * (up.speed || 0)),
      fireMul: pl.fireRate * (1 + .15 * (up.rate || 0)),
      dmg: pl.damage, hitR: T.hitRadius * pl.hitbox * diff.hitbox,
      magnet: T.magnetRadius * (1 + .6 * (up.magnet || 0)),
      weapon: pl.weapon || 'basic', level: clamp((pl.level || 1) + (up.power || 0), 1, T.maxWeaponLevel),
      drones: clamp(up.drone || 0, 0, T.maxDrones),
    };
  }

  function makePlayer(pilot, k, n, diff) {
    const s = playerStats(pilot, diff);
    return {
      id: pilot.id, name: pilot.name, avatar: pilot.avatar, color: pilot.color, device: pilot.device,
      human: pilot.human, robot: !!pilot.robot, plane: pilot.plane, skin: pilot.skin, trail: pilot.trail, autoFire: pilot.autoFire !== false,
      x: FW * (k + 1) / (n + 1), y: FH - 110, vx: 0,
      hearts: s.maxHearts, maxHearts: s.maxHearts, speed: s.speed, fireMul: s.fireMul, dmg: s.dmg, hitR: s.hitR, magnet: s.magnet,
      weapon: s.weapon, level: s.level, drones: s.drones, shield: 0, inv: 2, fireCd: Math.random() * .1, droneCd: 0,
      down: false, downT: 0, revive: 0, tp: 0, formation: false, formT: 0, lastBc: null, st: newStats(),
    };
  }

  function hostStartStage(idx) {
    RUN.stageIdx = idx;
    const cfg = {
      idx, diff: RUN.diff, seed: (Math.random() * 1e9) | 0,
      bombs: T.startBombs + RUN.bombsNext + RUN.order.reduce((s, id) => s + (planeById(RUN.pilots[id].plane).bombs || 0), 0),
      players: RUN.order.map(id => {
        const p = RUN.pilots[id];
        return { id, name: p.name, avatar: p.avatar, color: p.color, device: p.device, human: p.human, robot: p.robot,
          plane: p.plane, skin: p.skin, trail: p.trail, autoFire: p.autoFire, up: p.up };
      }),
    };
    RUN.bombsNext = 0; RUN.bombBuys = 0;
    if (window.Net) Net.broadcast({ t: 'stage', cfg, run: RUN });
    enterStage(cfg);
  }

  function enterStage(cfg) {
    const stage = D.stages[cfg.idx], diff = diffOf(cfg.diff);
    const n = cfg.players.length;
    G = {
      cfg, idx: cfg.idx, stage, diff, diffId: cfg.diff, phase: 'intro', phaseT: 0, t: 0, st: 0, paused: false, timeScale: 1,
      players: cfg.players.map((p, k) => makePlayer(p, k, n, diff)),
      enemies: [], bullets: [], pickups: [], hazards: [], boss: null, timers: [],
      nextId: 1, score: RUN ? RUN.score : 0, stageScore: 0, coins: RUN ? RUN.coins : 0, coinsGot: 0, coinsDropped: 0,
      bombs: Math.min(T.maxBombs, cfg.bombs), combo: 0, comboT: 0, bestCombo: 0, hits: 0, downs: 0, pity: 0,
      hpMul: 1 + T.extraHpPerPlayer * (n - 1), spawns: buildSpawnList(stage, cfg.seed), si: 0, ei: 0,
      evq: [], spawned: [], removed: [], warpT: 0, bgSpeed: 1, shake: 0, say: null, clearInfo: null,
      bg: SP.makeBackground(stage.theme, cfg.seed), progress: 0,
    };
    for (const id in inputs) delete inputs[id];
    CB.clear(); CS.length = 0; parts.length = 0; floats.length = 0;
    setupLocalControls();
    buildHud();
    showScreen('game');
    ['pause', 'clear', 'hangar', 'results'].forEach(id => $(id).hidden = true);
    showIntro();
    sendMyPrefs();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();  // Enter/Space are fire keys
    lastSnap = 0;
  }

  function buildSpawnList(stage, seed) {
    const r = SP.rng(seed);
    const list = [];
    stage.waves.forEach(w => {
      const c = w.count || 1, gap = w.gap || .5, x0 = w.x != null ? w.x : .5;
      for (let i = 0; i < c; i++) {
        let x = x0, y = -30, at = w.at, dir = 0, ph = null;
        switch (w.form) {
          case 'ring': ph = i / c * TAU; break;   // everyone shares the centre, spaced around the circle
          case 'line': x = c === 1 ? x0 : x0 + (i / (c - 1) - .5) * (w.w || .6); break;
          case 'v': { const m = i - (c - 1) / 2; x = x0 + m * .09; y = -30 - Math.abs(m) * 38; break; }
          case 'random': x = .08 + r() * .84; at += i * gap; break;
          case 'sides': dir = i % 2 ? -1 : 1; x = dir > 0 ? -.05 : 1.05; y = (w.y || .15) * FH; at += i * gap; break;
          case 'pair': x = i % 2 ? 1 - x0 : x0; at += Math.floor(i / 2) * gap; break;
          default: at += i * gap; // column
        }
        list.push({ at, enemy: w.enemy, x: x * FW, y, dir, w, ph });
      }
    });
    (stage.events || []).forEach(ev => list.push({ at: ev.at, event: ev }));
    return list.sort((a, b) => a.at - b.at);
  }

  // =================================================================== EVENTS (sounds & effects)
  function emit(k, d = {}) {
    onEvent(k, d);
    if (role() === 'host' && G) G.evq.push([k, d]);
  }
  const playerById = id => G && G.players.find(p => p.id === id);

  function onEvent(k, d) {
    const p = d.id != null ? playerById(d.id) : null;
    switch (k) {
      case 'pop': {
        SND.pop(d.big);
        explode(d.x, d.y, d.c, d.big);
        const n = d.big ? 40 : 12;
        burst(d.x, d.y, [d.c || '#ffd23f', '#ffd23f', '#fff6b0', '#ff7ad9'], n, d.big ? 260 : 160, 'star');
        ring(d.x, d.y, d.big ? 90 : 34, d.c || '#fff');
        if (d.pts) addFloat(d.x, d.y - 10, '+' + d.pts, '#fff', d.big ? 26 : 15);
        if (d.big) { shake(6); }
        break;
      }
      case 'coin': SND.coin(); break;
      case 'pick': {
        SND.power();
        const info = D.powerups[d.k];
        if (p && info) { addFloat(p.x, p.y - 40, `${info.emoji} ${d.to ? 'Heart for ' + d.to + '!' : info.name}`, '#ffffff', 18, info.color); ring(p.x, p.y, 50, info.color); }
        break;
      }
      case 'hurt': SND.hurt(); if (p) explode(p.x, p.y, p.color, false); if (p) { addFloat(p.x, p.y - 36, 'Oops!', '#ffdddd', 16, '#e0433a'); burst(p.x, p.y, ['#fff', p.color], 10, 140); } shake(3); break;
      case 'shieldpop': SND.shield(); if (p) { addFloat(p.x, p.y - 36, '🫧 Saved!', '#fff', 16, '#1f6fc2'); ring(p.x, p.y, 44, '#bfe9ff'); } break;
      case 'down':
        SND.down(); shake(4);
        if (p) { addFloat(p.x, p.y - 44, '💫 Fly to a friend!', '#fff', 17, '#6a37c9'); burst(p.x, p.y, ['#fff', p.color, '#ffd23f'], 24, 200, 'star'); }
        break;
      case 'revive':
        SND.revive();
        if (p) { addFloat(p.x, p.y - 44, d.by ? `🚑 Rescued by ${d.by}!` : '✨ Back in the sky!', '#fff', 17, '#17904f'); ring(p.x, p.y, 70, '#5fe39a'); burst(p.x, p.y, ['#5fe39a', '#fff', '#ffd23f'], 20, 180, 'star'); }
        break;
      case 'bomb':
        SND.bomb(); shake(8);
        if (G && G.bg) G.bg.flash = .5;
        for (let i = 0; i < 4; i++) ring(d.x, d.y, 250 + i * 120, ['#fff', '#ffd23f', '#ff7ad9', '#7fd6ff'][i], .7 + i * .1);
        burst(d.x, d.y, ['#ffd23f', '#fff', '#ff7ad9', '#7fd6ff'], 60, 420, 'star');
        if (p) addFloat(p.x, p.y - 50, '💥 STAR BURST!', '#fff', 22, '#ff5d73');
        break;
      case 'combo': SND.combo(); comboFlash = { n: d.n, t: 0 }; break;
      case 'form': SND.form(); if (p) addFloat(p.x, p.y - 40, '🤝 Formation boost!', '#fff', 15, '#2f8ef0'); break;
      case 'banner': banner(d.text, 'msg'); FX.play('card'); break;
      case 'wave': banner(d.text, 'wave'); SND.wave(); break;
      case 'bossSoon': banner('👀 Boss incoming!', 'warn'); SND.soon(); break;
      case 'rocket': SND.rocketWarn(); break;
      case 'rocketGo': SND.rocketGo(); break;
      case 'split': SND.pop(false); ring(d.x, d.y, 40, d.c || '#fff'); burst(d.x, d.y, [d.c || '#fff', '#fff'], 10, 150); break;
      case 'warp': if (G) G.warpT = d.d; tone(200, 1, 'sine', .06, 0, 900); break;
      case 'lightning': if (G && G.bg) G.bg.flash = .7; SND.thunder(); break;
      case 'strike': SND.strike(); shake(3); if (G && G.bg) G.bg.flash = Math.max(G.bg.flash, .25); break;
      case 'bossWarn':
        SND.warn(); banner(`⚠️ ${d.name}!`, 'warn');
        break;
      case 'bossTele': SND.tele(); break;
      case 'phase':
        SND.phase(); shake(5);
        if (G) G.say = { text: d.say, t: 0 };
        break;
      case 'say': if (G) G.say = { text: d.text, t: 0 }; break;
      case 'bossDown':
        SND.pop(true); FX.play('win'); shake(10);
        explode(d.x, d.y, '#ffd23f', true); explode(d.x - 50, d.y + 30, '#ff7ad9', true); explode(d.x + 50, d.y - 20, '#7fd6ff', true);
        if (G && G.bg) G.bg.flash = .8;
        for (let i = 0; i < 5; i++) ring(d.x, d.y, 120 + i * 90, ['#fff', '#ffd23f', '#ff7ad9', '#7fd6ff', '#5fe39a'][i], 1 + i * .15);
        burst(d.x, d.y, ['#ffd23f', '#fff', '#ff7ad9', '#7fd6ff', '#5fe39a'], 120, 480, 'star');
        banner('🎉 BOSS POPPED! 🎉', 'go');
        break;
      case 'bossPop': SND.pop(false); explode(d.x, d.y, '#ffd23f', false); burst(d.x, d.y, ['#ffd23f', '#fff', '#ff7ad9'], 14, 220, 'star'); ring(d.x, d.y, 50, '#fff'); shake(2); break;
      case 'gumPop': SND.pop(false); explode(d.x, d.y, '#ff7ad9', false); burst(d.x, d.y, ['#ff7ad9', '#fff'], 8, 120); break;
      case 'clear': showClear(d); break;
      case 'left': FX.toast(`📡 ${d.name} lost connection: a robot co-pilot 🤖 is flying for them`); break;
      case 'results': showResults(d.list, d.won); break;
    }
  }

  // =================================================================== SIMULATION (host only)
  function aliveTargets() { return G.players.filter(p => !p.down); }
  function nearestPlayer(x, y) {
    let best = null, bd = Infinity;
    for (const p of G.players) { if (p.down) continue; const dd = d2(x, y, p.x, p.y); if (dd < bd) { bd = dd; best = p; } }
    return best;
  }
  function comboMul() { return 1 + Math.min(2, Math.floor(G.combo / 10) * .25); }
  function addScore(n) { G.stageScore += n; G.score += n; if (RUN) RUN.score += n; }

  function step(dt) {
    if (G.paused) return;
    dt *= G.timeScale;
    G.t += dt; G.phaseT += dt;
    if (G.timeScale < 1) G.timeScale = Math.min(1, G.timeScale + dt * .6);
    phaseLogic(dt);
    for (let i = G.timers.length - 1; i >= 0; i--) { const tm = G.timers[i]; tm.t -= dt; if (tm.t <= 0) { G.timers.splice(i, 1); tm.fn(); } }
    updatePlayers(dt);
    updateEnemies(dt);
    if (G.boss) updateBoss(dt);
    updateHazards(dt);
    updateBullets(dt);
    updatePickups(dt);
    collide();
    if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
    if (G.phase === 'play' || G.phase === 'boss') G.pity += dt;
    G.warpT = Math.max(0, G.warpT - dt);
  }

  function phaseLogic(dt) {
    const S = G.stage;
    if (G.phase === 'intro') {
      if (G.phaseT > 3.2) setPhase('play');
    } else if (G.phase === 'play') {
      G.st += dt;
      while (G.si < G.spawns.length && G.spawns[G.si].at <= G.st) runSpawn(G.spawns[G.si++]);
      G.progress = clamp(G.st / S.bossAt, 0, 1);
      if (!G.bossSoon && G.st >= S.bossAt - 5) {
        G.bossSoon = true;
        emit('bossSoon', { name: D.bosses[S.boss].name });
        giftBalloon(S.bossGift, .5);
      }
      const left = G.enemies.filter(e => !e.def.friendly).length;
      if (G.st >= S.bossAt && (left === 0 || G.st >= S.bossAt + 8)) { setPhase('bossWarn'); emit('bossWarn', { name: D.bosses[S.boss].name }); }
    } else if (G.phase === 'bossWarn') {
      if (G.phaseT > 2.8) { spawnBoss(); setPhase('boss'); }
    } else if (G.phase === 'boss') {
      if (G.boss && G.boss.state === 'gone' && G.phaseT > 0) {
        G.boss = null; setPhase('clear');
      }
    } else if (G.phase === 'clear') {
      if (G.phaseT > 2.6 && !G.clearInfo) finishStage();
    }
  }
  function setPhase(ph) { G.phase = ph; G.phaseT = 0; }

  function runSpawn(s) {
    if (s.event) { runEvent(s.event); return; }
    const e = spawnEnemy(s.enemy, s.x, s.y, s.w, s.dir);
    if (e && s.ph != null) e.ph = s.ph;
  }

  // a gift power-up: the stage's choice, or a random (weighted) one
  function randomPowerup() {
    const hurt = G.players.some(p => p.hearts < p.maxHearts);
    const w = Object.entries(D.powerups).map(([k, v]) => [k, v.weight * (k === 'heart' ? (hurt ? 1.5 : .2) : 1)]);
    let r = Math.random() * w.reduce((s, x) => s + x[1], 0);
    for (const [k, v] of w) { r -= v; if (r <= 0) return k; }
    return w[0][0];
  }
  function giftBalloon(kind, x) {
    const e = spawnEnemy('balloon', (x != null ? x : .5) * FW, -30, {}, 0);
    if (e) e.gift = D.powerups[kind] ? kind : randomPowerup();
    return e;
  }

  function runEvent(ev) {
    switch (ev.event) {
      case 'banner': emit('banner', { text: ev.text }); break;
      case 'wave': emit('wave', { text: ev.text }); break;
      case 'gift': giftBalloon(ev.kind, ev.x); break;
      case 'coinRain': {
        const n = Math.round((ev.count || 20) * G.diff.coins);
        for (let i = 0; i < n; i++) G.timers.push({ t: i * .09, fn: () => { addPickup('coin', rand(30, FW - 30), -15, rand(-20, 20), rand(60, 120)); G.coinsDropped++; } });
        break;
      }
      case 'lightning': {
        const n = ev.count || 5, every = ev.every || 1.3;
        emit('lightning', {});
        for (let i = 0; i < n; i++) G.timers.push({ t: i * every, fn: () => {
          const tgt = G.players.filter(p => !p.down);
          const base = tgt.length && Math.random() < .5 ? tgt[(Math.random() * tgt.length) | 0].x : rand(40, FW - 40);
          addHazard({ kind: 'column', x: clamp(base + rand(-40, 40), 30, FW - 30), w: 56, tele: 1.3 * G.diff.telegraph, dur: .5 });
        } });
        break;
      }
      case 'warp': emit('warp', { d: ev.duration || 5 }); break;
    }
  }

  // ------------------------------------------------------------------ enemies
  function spawnEnemy(type, x, y, over = {}, dir = 0) {
    const base = D.enemies[type];
    if (!base) { console.warn('Unknown enemy', type); return null; }
    const def = { ...base };
    for (const k in over) if (!['at', 'enemy', 'count', 'form', 'x', 'y', 'gap', 'w'].includes(k)) def[k] = over[k];
    const hpMul = def.friendly ? 1 : G.diff.enemyHp * G.hpMul;
    const e = {
      id: G.nextId++, type, def, x, y, x0: x, y0: y, vx: 0, vy: 0, t: 0, st: 0, ht: 0, dir: dir || (x < FW / 2 ? 1 : -1),
      hp: def.hp * hpMul, maxHp: def.hp * hpMul, r: def.r, flash: 0, rot: 0,
      shootT: def.shoot ? def.shoot.every * (.5 + Math.random() * .6) + .5 : 0,
      zdir: Math.random() < .5 ? -1 : 1, zt: 0, spin: rand(-1.5, 1.5),
    };
    if (def.move === 'drift') e.vx = rand(-35, 35);
    if (def.move === 'bounce') e.vx = (Math.random() < .5 ? -1 : 1) * def.speed;
    if (def.move === 'orbit') { e.cx = x; e.cy = y - (def.radius || 60); e.ph = Math.random() * TAU; }
    G.enemies.push(e);
    return e;
  }

  function moveEnemy(e, dt) {
    const m = e.def, sp = m.speed || 100;
    switch (m.move) {
      case 'sine': e.y += sp * dt; e.x = e.x0 + Math.sin(e.t * (m.freq || 2)) * (m.amp || 60); break;
      case 'hover':
        if (e.st === 0) { e.y += sp * dt * clamp((m.holdY * FH - e.y) / 80 + .25, .25, 1); if (e.y >= (m.holdY || .25) * FH - 2) { e.st = 1; } }
        else if (e.st === 1) { e.ht += dt; e.x = e.x0 + Math.sin(e.ht * 1.1) * (m.size > 1.5 ? 90 : 30); if (e.ht > (m.holdT || 3)) e.st = 2; }
        else e.y += sp * dt * 1.1;
        break;
      case 'swoop': {
        const a0 = e.dir > 0 ? .15 : Math.PI - .15;
        const a = a0 + e.dir * Math.min(2.7, (m.turn || 1.4) * e.t);
        e.x += Math.cos(a) * sp * dt; e.y += Math.sin(a) * sp * dt;
        break;
      }
      case 'zigzag':
        e.y += sp * dt; e.x += e.zdir * (m.zig || 120) * dt; e.zt += dt;
        if (e.zt > (m.zigT || 1) || e.x < 30 || e.x > FW - 30) { e.zt = 0; e.zdir = e.x < 30 ? 1 : e.x > FW - 30 ? -1 : -e.zdir; }
        break;
      case 'dive':
        if (e.st === 0) { e.y += sp * dt; if (e.y >= (m.holdY || .25) * FH) { e.st = 1; e.ht = 0; } }
        else if (e.st === 1) { e.ht += dt; e.x += Math.sin(e.ht * 40) * 1.2; if (e.ht > .8) { const p = nearestPlayer(e.x, e.y); const tx = p ? p.x : FW / 2, ty = p ? p.y : FH; const l = Math.hypot(tx - e.x, ty - e.y) || 1; e.vx = (tx - e.x) / l * sp * 2.2; e.vy = (ty - e.y) / l * sp * 2.2; e.st = 2; } }
        else { e.x += e.vx * dt; e.y += e.vy * dt; }
        break;
      case 'bounce':
        e.x += e.vx * dt; e.y += sp * .5 * dt;
        if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx); } else if (e.x > FW - e.r) { e.x = FW - e.r; e.vx = -Math.abs(e.vx); }
        break;
      case 'drift': e.x += e.vx * dt; e.y += sp * dt; e.rot += e.spin * dt; break;
      case 'follow': { const p = nearestPlayer(e.x, e.y); e.y += sp * .6 * dt; if (p) e.x += clamp(p.x - e.x, -1, 1) * 70 * dt; break; }
      case 'orbit': {
        // circle around a centre that drifts down; the circle grows in gently so a ring "opens up"
        e.cy += sp * dt;
        const R = (m.radius || 60) * Math.min(1, .35 + e.t * .9), a = e.ph + (m.spin || 1.5) * e.t;
        e.x = e.cx + Math.cos(a) * R; e.y = e.cy + Math.sin(a) * R;
        break;
      }
      case 'rocket': {
        const hy = (m.holdY || .14) * FH;
        if (e.st === 0) {   // fly in and stop
          e.y += sp * dt * clamp((hy - e.y) / 80 + .25, .25, 1);
          if (e.y >= hy - 2) {
            e.st = 1; e.ht = 0;
            const warn = (m.warn || 1.4) * G.diff.telegraph;
            e.lane = addHazard({ kind: 'lane', x: e.x, w: e.r * 2 + 34, tele: warn, dur: .05 });
            emit('rocket', { x: Math.round(e.x) });
          }
        } else if (e.st === 1) {   // shiver while the red lane warns everyone
          e.ht += dt;
          e.x = e.x0 + Math.sin(e.ht * 45) * 1.5;
          if (e.ht >= (m.warn || 1.4) * G.diff.telegraph) { e.st = 2; e.ht = 0; e.x = e.x0; e.lane = null; emit('rocketGo', {}); }
        } else e.y += (m.dive || 480) * Math.min(1, .3 + (e.ht += dt) * 2) * dt;
        break;
      }
      default: e.y += sp * dt; e.x += (m.vx || 0) * dt;
    }
  }

  function updateEnemies(dt) {
    for (const e of G.enemies) {
      if (e.dead) continue;
      e.t += dt; e.flash -= dt;
      moveEnemy(e, dt);
      if (e.def.aim) {   // turn smoothly to face the nearest player (sprites face down at rot 0)
        const p = nearestPlayer(e.x, e.y);
        if (p) {
          const want = Math.atan2(p.y - e.y, p.x - e.x) - Math.PI / 2;
          let da = want - e.rot; da = Math.atan2(Math.sin(da), Math.cos(da));
          e.rot += clamp(da, -3 * dt, 3 * dt);
        }
      }
      if (e.y > FH + 70 || e.y < -200 || e.x < -120 || e.x > FW + 120) { if (e.t > 1.5) e.dead = true; continue; }
      const sh = e.def.shoot;
      if (sh && e.y > 20 && e.y < FH * .62 && e.t > .6 && G.phase !== 'clear') {
        e.shootT -= dt;
        if (e.shootT <= 0) {
          e.shootT = sh.every / G.diff.fireRate * rand(.85, 1.2);
          enemyShoot(e, sh);
        }
      }
    }
    compact(G.enemies);
  }

  function enemyShoot(e, sh) {
    const p = nearestPlayer(e.x, e.y);
    if (p && d2(p.x, p.y, e.x, e.y) < 120 * 120) return;   // never shoot point blank
    const sp = (sh.speed || 150) * G.diff.bulletSpeed, kind = sh.kind || 'orb';
    const dens = G.diff.density;
    const aim = p ? Math.atan2(p.y - e.y, p.x - e.x) : Math.PI / 2;
    const ox = e.x, oy = e.y + e.r * .5;
    switch (sh.type) {
      case 'aimed': {
        const n = sh.count || 1;
        for (let i = 0; i < n; i++) enemyBullet(kind, ox, oy, aim + (n > 1 ? (i / (n - 1) - .5) * (sh.spread || .3) : 0), sp);
        break;
      }
      case 'down': enemyBullet(kind, ox, oy, Math.PI / 2, sp); break;
      case 'ring': {
        const n = Math.max(4, Math.round((sh.count || 8) * dens)), off = Math.random() * TAU;
        for (let i = 0; i < n; i++) enemyBullet(kind, ox, oy, off + i * TAU / n, sp);
        break;
      }
      case 'fan': {
        const n = Math.max(2, Math.round((sh.count || 3) * dens));
        for (let i = 0; i < n; i++) enemyBullet(kind, ox, oy, Math.PI / 2 + (n > 1 ? (i / (n - 1) - .5) * (sh.spread || .6) : 0), sp);
        break;
      }
    }
  }

  function damageEnemy(e, dmg, ownerId) {
    if (e.dead) return;
    e.hp -= dmg; e.flash = .07;
    if (e.hp <= 0) killEnemy(e, ownerId);
  }
  function killEnemy(e, ownerId) {
    e.dead = true;
    const def = e.def;
    if (!def.friendly) { G.combo++; G.comboT = T.comboWindow; G.bestCombo = Math.max(G.bestCombo, G.combo); if (G.combo % 25 === 0) emit('combo', { n: G.combo }); }
    const pts = Math.round(def.score * comboMul());
    addScore(pts);
    const owner = playerById(ownerId);
    if (owner) owner.st.pops++;
    emit('pop', { x: Math.round(e.x), y: Math.round(e.y), c: def.color, big: !!def.mini, pts });
    dropCoins(e.x, e.y, Math.round(def.coins * G.diff.coins));
    if (e.gift) dropPowerup(e.x, e.y, e.gift);
    else if (Math.random() < (def.drop || 0) * G.diff.drops || (G.pity > T.pityTime && !def.friendly)) dropPowerup(e.x, e.y);
    if (e.lane) { e.lane.dead = true; e.lane = null; }   // a popped rocket takes its warning lane with it
    if (def.split && D.enemies[def.split.enemy] && G.phase !== 'clear') splitEnemy(e, def.split);
  }
  // pop into smaller enemies that fly apart from where the big one was
  function splitEnemy(e, sp) {
    const n = sp.count || 2;
    emit('split', { x: Math.round(e.x), y: Math.round(e.y), c: e.def.color });
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i / (n - 1) - .5) * Math.min(80, e.r * 2);
      const c = spawnEnemy(sp.enemy, clamp(e.x + off, 20, FW - 20), e.y, {}, off < 0 ? -1 : 1);
      if (!c) continue;
      if (c.def.move === 'bounce') c.vx = (off < 0 ? -1 : off > 0 ? 1 : (Math.random() < .5 ? -1 : 1)) * Math.abs(c.def.speed || 120);
      if (c.def.move === 'orbit') { c.cx = e.x; c.cy = e.y; c.ph = i / n * TAU; c.x = e.x; c.y = e.y; }
      if (c.def.move === 'drift') c.vx = off * 1.5;
    }
  }

  // ------------------------------------------------------------------ pickups
  function addPickup(kind, x, y, vx, vy) {
    if (G.pickups.length > 260 && (kind === 'coin')) return;
    G.pickups.push({ id: G.nextId++, kind, x, y, vx, vy, t: 0 });
  }
  function dropCoins(x, y, n) {
    G.coinsDropped += n;
    while (n >= 5 && Math.random() < .5) { addPickup('gem', x, y, rand(-90, 90), rand(-200, -80)); n -= 5; }
    for (let i = 0; i < n; i++) addPickup('coin', x + rand(-8, 8), y + rand(-8, 8), rand(-110, 110), rand(-220, -60));
  }
  function dropPowerup(x, y, kind) {
    G.pity = 0;
    if (!kind) {
      const hurt = G.players.some(p => p.hearts < p.maxHearts);
      const w = Object.entries(D.powerups).map(([k, v]) => [k, v.weight * (k === 'heart' ? (hurt ? 1.5 : .2) : 1)]);
      let r = Math.random() * w.reduce((s, x) => s + x[1], 0);
      kind = w[0][0];
      for (const [k, v] of w) { r -= v; if (r <= 0) { kind = k; break; } }
    }
    addPickup(kind, x, y, rand(-30, 30), -90);
  }
  function updatePickups(dt) {
    const collecting = G.phase === 'clear';
    for (const k of G.pickups) {
      k.t += dt;
      const coin = k.kind === 'coin' || k.kind === 'gem';
      let tgt = null, bd = Infinity;
      for (const p of G.players) {
        if (!coin && p.down) continue;
        const dd = d2(p.x, p.y, k.x, k.y), rad = coin ? p.magnet : 60;
        if ((collecting || dd < rad * rad) && dd < bd) { bd = dd; tgt = p; }
      }
      if (tgt) {
        const l = Math.sqrt(bd) || 1, v = collecting ? 650 : 460;
        k.vx = (tgt.x - k.x) / l * v; k.vy = (tgt.y - k.y) / l * v;
        k.x += k.vx * dt; k.y += k.vy * dt;
        if (bd < 30 * 30) { collect(tgt, k); continue; }
      } else {
        if (coin) { k.vy = Math.min(85, k.vy + 300 * dt); k.vx *= Math.exp(-2 * dt); }
        else { k.vy = Math.min(50, k.vy + 120 * dt); k.vx = Math.sin(k.t * 2 + k.id) * 30; }
        k.x = clamp(k.x + k.vx * dt, 12, FW - 12); k.y += k.vy * dt;
        if (k.y > FH + 30) k.dead = true;
      }
    }
    compact(G.pickups);
  }
  function collect(p, k) {
    k.dead = true;
    if (k.kind === 'coin' || k.kind === 'gem') {
      const v = k.kind === 'gem' ? 5 : 1;
      G.coins += v; G.coinsGot += v; p.st.coins += v; if (RUN) RUN.coins += v;
      emit('coin', {});
      return;
    }
    p.st.powerups++;
    const kind = k.kind;
    let to = null;
    switch (kind) {
      case 'power': if (p.level < T.maxWeaponLevel) p.level++; else addScore(100); break;
      case 'spread': case 'laser': case 'homing':
        if (p.weapon === kind) p.level = Math.min(T.maxWeaponLevel, p.level + 1); else p.weapon = kind;
        break;
      case 'shield': p.shield = 12; break;
      case 'drone': if (p.drones < T.maxDrones) p.drones++; else addScore(100); break;
      case 'bomb': G.bombs = Math.min(T.maxBombs, G.bombs + 1); break;
      case 'heart':
        if (p.hearts < p.maxHearts) p.hearts++;
        else {
          const friend = G.players.filter(q => q !== p && !q.down && q.hearts < q.maxHearts).sort((a, b) => a.hearts / a.maxHearts - b.hearts / b.maxHearts)[0];
          if (friend) { friend.hearts++; to = friend.name; }
        }
        break;
    }
    emit('pick', { id: p.id, k: kind, to });
  }

  // ------------------------------------------------------------------ bullets
  function spawnBullet(team, kind, x, y, vx, vy, o = {}) {
    const b = { id: G.nextId++, team, kind, x0: x, y0: y, x, y, vx, vy, ax: o.ax || 0, ay: o.ay || 0, t0: G.t,
      r: SP.BULLETS[kind].r, dmg: o.dmg || 1, pierce: !!o.pierce, owner: o.owner, tracked: !!o.tracked, life: o.life || 0, hits: o.pierce ? new Set() : null, rt: 0 };
    if (team === 0 && o.owner != null) { b.slot = G.players.findIndex(p => p.id === o.owner); b.col = b.slot >= 0 ? G.players[b.slot].color : null; }
    G.bullets.push(b);
    if (role() === 'host' && !b.tracked) G.spawned.push(b.id, kindCode(b), Math.round(x), Math.round(y), Math.round(vx), Math.round(vy), Math.round(b.ax), Math.round(b.ay), Math.round(G.t * 1000));
    return b;
  }
  // network code for a bullet look: kind index + 32 * (shooter slot + 1), so clients can tint player shots
  function kindCode(b) { return KIND_IDX[b.kind] + (b.slot >= 0 ? 32 * (b.slot + 1) : 0); }
  function decodeKind(v) {
    const kind = KINDS[v % 32], slot = Math.floor(v / 32) - 1, p = slot >= 0 ? G.players[slot] : null;
    return { kind, col: p ? p.color : null };
  }
  function enemyBullet(kind, x, y, ang, sp) {
    if (G.enemyBullets > 500) return;
    for (const p of G.players) if (!p.down && d2(p.x, p.y, x, y) < 60 * 60) return;
    G.enemyBullets = (G.enemyBullets || 0) + 1;
    spawnBullet(1, kind, x, y, Math.cos(ang) * sp, Math.sin(ang) * sp);
  }
  function killBullet(b, quiet) {
    b.dead = true;
    if (!b.tracked && role() === 'host') G.removed.push(b.id);
    if (!quiet) bulletGone(b.kind, b.team, b.x, b.y);
  }

  function updateBullets(dt) {
    let eb = 0;
    for (const b of G.bullets) {
      if (b.dead) continue;
      if (b.tracked) {
        if (b.kind === 'homing') {
          b.rt -= dt;
          if (b.rt <= 0) { b.rt = .1; b.tgt = homingTarget(b); }
          if (b.tgt) {
            const want = Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x), cur = Math.atan2(b.vy, b.vx);
            let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
            const a = cur + clamp(da, -7 * dt, 7 * dt), sp = 480;
            b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
          }
        }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.kind === 'gumball') {
          if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); } else if (b.x > FW - b.r) { b.x = FW - b.r; b.vx = -Math.abs(b.vx); }
          if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); } else if (b.y > FH - b.r) { b.y = FH - b.r; b.vy = -Math.abs(b.vy); }
        }
        if (b.life) { b.life -= dt; if (b.life <= 0) { b.dead = true; if (b.kind === 'gumball') emit('gumPop', { x: Math.round(b.x), y: Math.round(b.y) }); continue; } }
      } else {
        const tau = G.t - b.t0;
        b.x = b.x0 + b.vx * tau + .5 * b.ax * tau * tau;
        b.y = b.y0 + b.vy * tau + .5 * b.ay * tau * tau;
      }
      if (b.x < -50 || b.x > FW + 50 || b.y < -70 || b.y > FH + 50) { b.dead = true; continue; }
      if (b.team === 1) eb++;
    }
    G.enemyBullets = eb;
    compact(G.bullets);
  }
  function homingTarget(b) {
    let best = null, bd = Infinity;
    for (const e of G.enemies) { if (e.dead || e.y < 0 || e.def.friendly) continue; const dd = d2(b.x, b.y, e.x, e.y); if (dd < bd) { bd = dd; best = e; } }
    if (G.boss && bossHittable()) { const dd = d2(b.x, b.y, G.boss.x, G.boss.y) * .6; if (dd < bd) best = G.boss; }
    return best;
  }

  // ------------------------------------------------------------------ players
  function movePlayer(p, k, dt) {
    const sp = p.speed * (p.down ? T.ghostSpeed : 1);
    let dx = 0, dy = 0;
    if (k.mx != null) {
      const ddx = k.mx - p.x, ddy = k.my - p.y, d = Math.hypot(ddx, ddy);
      if (d > 2) { const v = Math.min(sp, d * 9); dx = ddx / d * v; dy = ddy / d * v; }
    } else if (k.ax || k.ay) {
      dx = clamp(k.ax || 0, -1, 1) * sp; dy = clamp(k.ay || 0, -1, 1) * sp;
    } else {
      dx = (k.r ? 1 : 0) - (k.l ? 1 : 0); dy = (k.d ? 1 : 0) - (k.u ? 1 : 0);
      const l = Math.hypot(dx, dy) || 1; dx = dx / l * sp; dy = dy / l * sp;
    }
    p.vx = dx;
    p.x = clamp(p.x + dx * dt, 20, FW - 20);
    p.y = clamp(p.y + dy * dt, 40, FH - 26);
  }

  function updatePlayers(dt) {
    const alive = G.players.filter(p => !p.down);
    // formation boost: fly close to a teammate
    for (const p of G.players) {
      const was = p.formation;
      p.formation = !p.down && alive.length > 1 && alive.some(q => q !== p && d2(p.x, p.y, q.x, q.y) < T.formationRadius * T.formationRadius);
      if (p.formation) { p.st.formation += dt; p.formT += dt; if (!was && p.formT > 6 && p.human) { emit('form', { id: p.id }); p.formT = 0; } }
    }
    for (const p of G.players) {
      let k = inputs[p.id] || {};
      if (p.robot) k = robotInput(p);
      const remote = !p.robot && p.human && p.device !== myId();
      if (remote && k.x != null) {
        const nx = clamp(k.x, 20, FW - 20), ny = clamp(k.y, 40, FH - 26);
        const ox = p.x;
        p.x += (nx - p.x) * Math.min(1, dt * 25); p.y += (ny - p.y) * Math.min(1, dt * 25);
        p.vx = (p.x - ox) / dt;
      } else if (G.phase !== 'clear' || true) movePlayer(p, k, dt);
      if (k.bc != null) { if (p.lastBc != null && k.bc > p.lastBc) useBomb(p); p.lastBc = k.bc; }
      p.inv = Math.max(0, p.inv - dt);
      p.shield = Math.max(0, p.shield - dt);
      if (p.down) { updateDowned(p, alive, dt); continue; }
      firePlayer(p, k, dt);
    }
  }

  function updateDowned(p, alive, dt) {
    let helper = null;
    for (const q of alive) if (d2(p.x, p.y, q.x, q.y) < T.reviveRadius * T.reviveRadius) { helper = q; break; }
    if (helper) p.revive += dt / T.reviveTime;
    else p.revive = Math.max(0, p.revive - dt * .5);
    p.downT -= dt;
    if (p.revive >= 1) { helper.st.revives++; bringBack(p, helper); }
    else if (p.downT <= 0) bringBack(p, null);
  }
  function bringBack(p, helper) {
    p.down = false; p.revive = 0; p.hearts = p.maxHearts; p.inv = 3;
    p.y = Math.max(p.y, FH * .55);
    emit('revive', { id: p.id, by: helper ? helper.name : null });
  }

  function hurtPlayer(p) {
    if (p.down || p.inv > 0 || G.god || G.phase === 'clear') return;
    if (p.shield > 0) { p.shield = 0; p.inv = 1.2; emit('shieldpop', { id: p.id }); return; }
    p.hearts--; p.st.hits++; G.hits++; p.inv = G.diff.invincible;
    if (p.hearts <= 0) {
      p.down = true; p.downT = G.diff.respawn; p.revive = 0; p.level = Math.max(1, p.level - 1);
      G.downs++; p.st.downs++;
      emit('down', { id: p.id });
    } else emit('hurt', { id: p.id });
  }

  function firePlayer(p, k, dt) {
    p.fireCd -= dt; p.droneCd -= dt;
    if (G.phase === 'clear' || G.phase === 'bossWarn' && G.phaseT > 2.6) return;
    if (!(p.autoFire || k.f)) return;
    if (G.bullets.length > 1100) return;
    const rate = p.fireMul * (p.formation ? T.formationBoost : 1);
    const L = p.level, x = p.x, y = p.y - 24, dmg = p.dmg, o = { owner: p.id };
    if (p.fireCd <= 0) {
      p.st.shots++;
      if (p.human && isMine(p)) SND.pew();
      switch (p.weapon) {
        case 'spread': {
          p.fireCd = .2 / rate;
          const n = 1 + 2 * L, half = .16 + .08 * L;
          for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / (n - 1) - .5) * 2 * half; spawnBullet(0, 'spread', x, y, Math.cos(a) * 620, Math.sin(a) * 620, { ...o, dmg: dmg * .9 }); }
          break;
        }
        case 'laser': {
          p.fireCd = .085 / rate;
          const offs = L < 3 ? [0] : L < 5 ? [-7, 7] : [-12, 0, 12];
          offs.forEach(ox => spawnBullet(0, 'laser', x + ox, y - 6, 0, -1150, { ...o, dmg: dmg * (.5 + .08 * L), pierce: true }));
          break;
        }
        case 'homing': {
          p.fireCd = .3 / rate;
          const n = Math.min(4, 1 + Math.floor(L / 2));
          for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (n > 1 ? (i / (n - 1) - .5) * 1.6 : 0); spawnBullet(0, 'homing', x, y, Math.cos(a) * 400, Math.sin(a) * 400, { ...o, dmg: dmg * 1.4, tracked: true, life: 2.4 }); }
          spawnBullet(0, 'pea', x, y, 0, -720, { ...o, dmg });
          break;
        }
        default: {
          p.fireCd = .14 / rate;
          const offs = [[0], [-6, 6], [-11, 0, 11], [-15, -5, 5, 15], [-15, -5, 5, 15]][L - 1] || [0];
          offs.forEach(ox => spawnBullet(0, 'pea', x + ox, y, 0, -720, { ...o, dmg }));
          if (L >= 5) { spawnBullet(0, 'pea', x - 16, y + 8, -170, -680, { ...o, dmg: dmg * .8 }); spawnBullet(0, 'pea', x + 16, y + 8, 170, -680, { ...o, dmg: dmg * .8 }); }
        }
      }
    }
    if (p.drones > 0 && p.droneCd <= 0) {
      p.droneCd = .28 / rate;
      for (let i = 0; i < p.drones; i++) { const s = i ? 1 : -1; spawnBullet(0, 'drone', p.x + s * 34, p.y + 6, 0, -650, { ...o, dmg: dmg * .6 }); }
    }
  }

  function useBomb(p) {
    if (p.down || G.bombs <= 0 || G.phase === 'intro' || G.phase === 'clear') return;
    G.bombs--; p.st.bombs++;
    for (const b of G.bullets) if (b.team === 1 && !b.dead) { killBullet(b, true); }
    for (const e of G.enemies) if (!e.def.friendly) damageEnemy(e, 22, p.id);
    if (G.boss && bossHittable()) damageBoss(G.boss.maxHp * .04, p.id);
    for (const q of G.players) q.inv = Math.max(q.inv, 2);
    G.hazards.forEach(h => { if (h.kind === 'column' && h.t < h.tele) h.dead = true; });
    emit('bomb', { x: Math.round(p.x), y: Math.round(p.y), id: p.id });
  }

  // ------------------------------------------------------------------ robot co-pilot
  function robotInput(p) {
    const k = G.players.indexOf(p), n = G.players.length;
    let tx = p.x, ty = FH - 150 + (k % 2) * 30;
    const downed = G.players.find(q => q.down && q !== p);
    if (p.down) {
      const friend = G.players.find(q => !q.down);
      if (friend) { tx = friend.x; ty = friend.y; }
    } else if (downed) { tx = downed.x; ty = downed.y; }
    else {
      let target = null, bd = Infinity;
      if (G.boss && G.boss.state !== 'enter') target = G.boss;
      else for (const e of G.enemies) { if (e.dead || e.def.friendly || e.y < 0) continue; const dd = Math.abs(e.x - p.x) + e.y * .2; if (dd < bd) { bd = dd; target = e; } }
      if (target) tx = target.x + Math.sin(G.t * .7 + k * 2) * 50 + (k - (n - 1) / 2) * 45;
      const pk = G.pickups.find(k => k.kind !== 'coin' && k.kind !== 'gem' && d2(k.x, k.y, p.x, p.y) < 260 * 260);
      if (pk) { tx = pk.x; ty = Math.max(pk.y, FH * .45); }
    }
    // dodge bullets that are coming close
    let rx = 0, ry = 0;
    for (const b of G.bullets) {
      if (b.team !== 1 || b.dead) continue;
      const fx = b.x + b.vx * .25, fy = b.y + b.vy * .25;
      const dd = d2(fx, fy, p.x, p.y);
      if (dd < 90 * 90) { const l = Math.sqrt(dd) || 1, w = (90 - l) / 90; rx += (p.x - fx) / l * w; ry += (p.y - fy) / l * w; }
    }
    for (const h of G.hazards) {
      if (h.kind === 'column' || h.kind === 'lane') if (Math.abs(p.x - h.x) < h.w / 2 + 30) rx += (p.x < h.x ? -1 : 1) * 2;
    }
    if (rx || ry) { tx = p.x + rx * 160; ty = p.y + ry * 160; }
    return { mx: clamp(tx, 20, FW - 20), my: clamp(ty, FH * .35, FH - 30), f: true };
  }

  // ------------------------------------------------------------------ hazards (warned danger zones)
  function addHazard(h) {
    const hz = { id: G.nextId++, t: 0, x: 0, y: 0, w: 40, ang: 0, ...h };
    G.hazards.push(hz);
    return hz;
  }
  function updateHazards(dt) {
    for (const h of G.hazards) {
      if (h.dead) continue;
      const wasActive = h.t >= h.tele;
      h.t += dt;
      if (h.t >= h.tele + h.dur) { h.dead = true; continue; }
      const active = h.t >= h.tele;
      if (h.kind === 'sweep') {
        if (G.boss) { h.x = G.boss.x; h.y = G.boss.y + 30; }
        h.ang = active ? lerp(h.a0, h.a1, (h.t - h.tele) / h.dur) : h.a0;
      }
      if (active && !wasActive && (h.kind === 'column')) emit('strike', { x: Math.round(h.x) });
      if (!active) continue;
      if (h.kind === 'column') {
        for (const p of G.players) if (!p.down && Math.abs(p.x - h.x) < h.w / 2 + p.hitR * .5) hurtPlayer(p);
      } else if (h.kind === 'sweep') {
        const cx = Math.cos(h.ang), cy = Math.sin(h.ang);
        for (const p of G.players) {
          if (p.down) continue;
          const dx = p.x - h.x, dy = p.y - h.y, along = dx * cx + dy * cy;
          if (along > 0 && Math.abs(-dx * cy + dy * cx) < h.w / 2 + p.hitR * .5) hurtPlayer(p);
        }
      }
    }
    compact(G.hazards);
  }

  // ------------------------------------------------------------------ boss
  function spawnBoss() {
    const def = D.bosses[G.stage.boss];
    const hp = def.hp * G.diff.bossHp * G.hpMul;
    G.boss = { def, lookName: def.look, color: def.color, x: FW / 2, y: -200, hp, maxHp: hp, phase: 0, state: 'enter', st: 0, t: 0,
      flash: 0, ai: 0, cur: null, swayT: 0, aim: Math.PI / 2, r: def.r, popT: 0 };
  }
  function bossHittable() { const s = G.boss.state; return s === 'idle' || s === 'tele' || s === 'attack'; }
  function damageBoss(dmg, ownerId) {
    const B = G.boss;
    B.hp -= dmg; B.flash = .06;
    const owner = playerById(ownerId); if (owner) owner.st.bossDmg += dmg;
    const ph = B.def.phases[B.phase];
    if (B.hp <= 0) { B.hp = 0; startBossDeath(); return; }
    if (B.phase < B.def.phases.length - 1 && B.hp / B.maxHp <= ph.until) {
      B.phase++; B.state = 'phase'; B.st = 0; B.cur = null; B.ai = 0;
      G.hazards.forEach(h => h.dead = true);
      // turn all bullets into coins: a little reward for making it this far
      let n = 0;
      for (const b of G.bullets) if (b.team === 1 && !b.dead) { killBullet(b, true); if (n++ % 4 === 0) addPickup('coin', b.x, b.y, 0, -40); }
      emit('phase', { say: B.def.phases[B.phase].say || 'Grrr!' });
    }
  }
  function startBossDeath() {
    const B = G.boss;
    B.state = 'dying'; B.st = 0; B.cur = null;
    G.timeScale = .35;
    G.hazards.forEach(h => h.dead = true);
    for (const b of G.bullets) if (b.team === 1 && !b.dead) killBullet(b, true);
    for (const e of G.enemies) if (!e.dead) killEnemy(e, null);
    emit('say', { text: 'Nooo! I just wanted to have fun! 😵' });
  }

  function updateBoss(dt) {
    const B = G.boss, def = B.def;
    B.t += dt; B.st += dt; B.flash -= dt;
    const tgt = nearestPlayer(B.x, B.y);
    if (tgt) { const a = Math.atan2(tgt.y - B.y, tgt.x - B.x); B.aim = a; }
    const sway = () => { B.swayT += dt; const tx = FW / 2 + Math.sin(B.swayT * def.swaySpeed) * def.sway; B.x += (tx - B.x) * Math.min(1, dt * 2); B.y += (def.y - B.y) * Math.min(1, dt * 2); };
    switch (B.state) {
      case 'enter': {
        const k = Math.min(1, B.st / 2.6), e = 1 - Math.pow(1 - k, 3);
        B.y = lerp(-200, def.y, e);
        if (k >= 1) { B.state = 'idle'; B.st = 0; emit('say', { text: def.title ? `I am ${def.name}! ${sayHello(def)}` : def.name }); }
        break;
      }
      case 'idle':
        sway();
        if (B.st >= (def.phases[B.phase].pause || 1.2) * G.diff.pause) startAttack(B);
        break;
      case 'tele':
        if (B.cur.a.type !== 'charge') sway();
        if (B.st >= B.cur.tele) { B.state = 'attack'; B.st = 0; }
        break;
      case 'attack':
        if (B.cur.a.type !== 'charge') sway();
        if (runAttack(B, dt)) { B.state = 'idle'; B.st = 0; B.cur = null; }
        break;
      case 'phase':
        sway();
        if (B.st > 1.8) { B.state = 'idle'; B.st = .5; }
        break;
      case 'dying':
        B.y += 12 * dt; B.x += Math.sin(B.t * 30) * 1.5;
        B.popT -= dt;
        if (B.popT <= 0) { B.popT = .18; emit('bossPop', { x: Math.round(B.x + rand(-90, 90)), y: Math.round(B.y + rand(-80, 80)) }); }
        if (B.st > 1.6) {
          B.state = 'gone';
          addScore(def.score);
          const coins = Math.round(def.coins * G.diff.coins);
          dropCoins(B.x, B.y, coins);
          for (let i = 0; i < 8; i++) addPickup('gem', B.x + rand(-40, 40), B.y, rand(-200, 200), rand(-300, -100));
          G.coinsDropped += 40;
          emit('bossDown', { x: Math.round(B.x), y: Math.round(B.y) });
        }
        break;
    }
  }
  function sayHello(def) {
    return ({ bossCloud: 'You are blocking my sunshine... I mean, MY rain!', bossZap: 'Prepare for SCIENCE!', bossShip: 'Toot toot! Out of my bathtub!',
      bossQueen: 'Nobody nibbles my clouds!', bossMech: 'BEEP. I am the biggest. BOOP.' })[def.look] || 'Here I come!';
  }

  function startAttack(B) {
    const def = B.def, ph = def.phases[B.phase];
    const name = ph.attacks[B.ai % ph.attacks.length]; B.ai++;
    const a = def.attacks[name];
    if (!a) { console.warn('Unknown boss attack', name); B.st = 0; return; }
    const tele = (a.telegraph || .8) * G.diff.telegraph;
    const A = B.cur = { name, a, t: 0, n: 0, acc: 0, tele, data: {} };
    B.state = 'tele'; B.st = 0;
    const dens = G.diff.density;
    switch (a.type) {
      case 'rain': {
        const n = Math.max(5, Math.round(a.count * dens));
        A.data.xs = Array.from({ length: n }, () => rand(20, FW - 20));
        A.data.xs.forEach((x, i) => addHazard({ kind: 'mark', x, y: 14, w: 10, tele, dur: a.time * (i + 1) / n }));
        break;
      }
      case 'columns': {
        const n = Math.max(2, Math.round(a.count * (.7 + .3 * dens)));
        const slots = Math.floor(FW / a.width);
        const pick = [];
        const tgt = G.players.filter(p => !p.down);
        if (tgt.length) pick.push(clamp(Math.floor(tgt[(Math.random() * tgt.length) | 0].x / a.width), 0, slots - 1));
        while (pick.length < n) { const s = (Math.random() * slots) | 0; if (!pick.includes(s)) pick.push(s); }
        pick.forEach(s => addHazard({ kind: 'column', x: s * a.width + a.width / 2 + (FW - slots * a.width) / 2, w: a.width - 6, tele, dur: a.time }));
        break;
      }
      case 'wall': {
        A.data.gx = rand(a.gap / 2 + 20, FW - a.gap / 2 - 20);
        addHazard({ kind: 'safe', x: A.data.gx, w: a.gap, tele, dur: .6 });
        break;
      }
      case 'charge': {
        const p = nearestPlayer(B.x, B.y);
        A.data.tx = clamp(p ? p.x : FW / 2, 90, FW - 90);
        addHazard({ kind: 'lane', x: A.data.tx, w: B.r * 1.8, tele, dur: 1.4 });
        break;
      }
      case 'sweep': addHazard({ kind: 'sweep', x: B.x, y: B.y + 30, w: a.width, a0: a.from, a1: a.to, tele, dur: a.time }); break;
    }
    emit('bossTele', { n: name });
  }

  // returns true when the attack is finished
  function runAttack(B, dt) {
    const A = B.cur, a = A.a, def = B.def;
    A.t += dt;
    const sp = (a.speed || 150) * G.diff.bulletSpeed, dens = G.diff.density, kind = a.kind || 'orb';
    const gun = i => a.guns ? a.guns[i % a.guns.length] : [0, B.r * .55];
    switch (a.type) {
      case 'aimed': {
        A.acc -= dt;
        if (A.acc <= 0 && A.n < a.shots) {
          A.acc = a.every;
          const [gx, gy] = gun(A.n); A.n++;
          const ox = B.x + gx, oy = B.y + gy, p = nearestPlayer(ox, oy);
          const aim = p ? Math.atan2(p.y - oy, p.x - ox) : Math.PI / 2, n = Math.max(1, Math.round((a.count || 1) * (.6 + .4 * dens)));
          for (let i = 0; i < n; i++) enemyBullet(kind, ox, oy, aim + (n > 1 ? (i / (n - 1) - .5) * (a.spread || .3) : 0), sp);
        }
        return A.n >= a.shots && A.acc <= 0;
      }
      case 'ring': {
        A.acc -= dt;
        if (A.acc <= 0 && A.n < a.waves) {
          A.acc = a.every;
          const n = Math.max(6, Math.round(a.count * dens)), off = A.n * (a.turn || 0) + (A.n === 0 ? Math.random() : 0) + Math.PI / 2;
          A.data.off = A.n === 0 ? off : A.data.off + (a.turn || 0) + Math.PI / n;
          for (let i = 0; i < n; i++) enemyBullet(kind, B.x, B.y + 10, A.data.off + i * TAU / n, sp);
          A.n++;
        }
        return A.n >= a.waves && A.acc <= 0;
      }
      case 'spiral': {
        A.acc -= dt;
        const every = 1 / (a.rate * (.55 + .45 * dens));
        while (A.acc <= 0) {
          A.acc += every;
          for (let k = 0; k < a.arms; k++) enemyBullet(kind, B.x, B.y + 10, A.t * a.spin + k * TAU / a.arms, sp);
        }
        return A.t >= a.time;
      }
      case 'fan': {
        A.acc -= dt;
        if (A.acc <= 0 && A.n < a.waves) {
          A.acc = a.every; A.n++;
          const p = nearestPlayer(B.x, B.y);
          const c = a.aimed && p ? Math.atan2(p.y - B.y, p.x - B.x) : Math.PI / 2;
          const n = Math.max(3, Math.round(a.count * dens));
          for (let i = 0; i < n; i++) enemyBullet(kind, B.x, B.y + B.r * .4, c + (i / (n - 1) - .5) * a.angle, sp);
        }
        return A.n >= a.waves && A.acc <= 0;
      }
      case 'rain': {
        const xs = A.data.xs, due = Math.min(xs.length, Math.ceil(A.t / a.time * xs.length));
        while (A.n < due) { spawnBullet(1, kind, xs[A.n], -14, rand(-15, 15), sp); A.n++; }
        return A.t >= a.time;
      }
      case 'columns': return A.t >= a.time + .15;
      case 'wall': {
        A.acc -= dt;
        if (A.acc <= 0 && A.n < a.rows) {
          A.acc = a.every;
          if (A.n > 0) A.data.gx = clamp(A.data.gx + rand(-90, 90), a.gap / 2 + 20, FW - a.gap / 2 - 20);
          const gx = A.data.gx;
          for (let x = 14; x <= FW - 10; x += 30) if (Math.abs(x - gx) > a.gap / 2) spawnBullet(1, kind, x, -14, 0, sp);
          if (A.n + 1 < a.rows) { /* show the next safe spot early */ }
          A.n++;
        }
        return A.n >= a.rows && A.acc <= 0;
      }
      case 'charge': {
        const s = a.speed * (.7 + .3 * G.diff.bulletSpeed);
        if (!A.data.st) {
          const ty = FH - 160, dx = A.data.tx - B.x, dy = ty - B.y, l = Math.hypot(dx, dy);
          if (l < s * dt + 2) { B.x = A.data.tx; B.y = ty; A.data.st = 1; A.data.w = 0; }
          else { B.x += dx / l * s * dt; B.y += dy / l * s * dt; }
        } else if (A.data.st === 1) { A.data.w += dt; if (A.data.w > .35) A.data.st = 2; }
        else {
          const dy = def.y - B.y;
          B.y += Math.sign(dy) * Math.min(Math.abs(dy), s * .5 * dt);
          if (Math.abs(dy) < 2) return true;
        }
        return false;
      }
      case 'summon': {
        if (A.n === 0) {
          const n = Math.max(1, Math.round(a.count * (.6 + .4 * dens)));
          for (let i = 0; i < n; i++) {
            const e = spawnEnemy(a.enemy, clamp(B.x + (i / Math.max(1, n - 1) - .5) * 200, 30, FW - 30), B.y + 20, {}, i % 2 ? -1 : 1);
            if (e) e.summoned = true;
          }
          A.n = 1;
        }
        return A.t > .7;
      }
      case 'bounce': {
        if (A.n === 0) {
          const n = Math.max(2, Math.round(a.count * (.6 + .4 * dens)));
          for (let i = 0; i < n; i++) {
            const ang = Math.PI / 2 + (n > 1 ? (i / (n - 1) - .5) * 2 : 0);
            spawnBullet(1, 'gumball', B.x, B.y + 30, Math.cos(ang) * sp, Math.sin(ang) * sp, { tracked: true, life: a.life || 6 });
          }
          A.n = 1;
        }
        return A.t > 1;
      }
      case 'sweep': return A.t >= a.time;
    }
    return true;
  }

  // ------------------------------------------------------------------ collisions
  function collide() {
    const B = G.boss, bossOk = B && bossHittable();
    for (const b of G.bullets) {
      if (b.dead) continue;
      if (b.team === 0) {
        for (const e of G.enemies) {
          if (e.dead || e.y < -15) continue;
          const rr = b.r + e.r;
          if (d2(b.x, b.y, e.x, e.y) < rr * rr) {
            if (b.pierce) { if (b.hits.has(e.id)) continue; b.hits.add(e.id); damageEnemy(e, b.dmg, b.owner); continue; }
            damageEnemy(e, b.dmg, b.owner); killBullet(b); break;
          }
        }
        if (!b.dead && bossOk) {
          const rr = b.r + B.r;
          if (d2(b.x, b.y, B.x, B.y) < rr * rr) { damageBoss(b.dmg, b.owner); killBullet(b); }
        }
      } else {
        for (const p of G.players) {
          if (p.down || p.inv > 0) continue;
          const rr = b.r * .72 + p.hitR;
          if (d2(b.x, b.y, p.x, p.y) < rr * rr) { hurtPlayer(p); killBullet(b); break; }
        }
      }
    }
    // bumping into enemies or the boss
    for (const p of G.players) {
      if (p.down || p.inv > 0) continue;
      for (const e of G.enemies) {
        if (e.dead || e.def.friendly) continue;
        const rr = e.r * .75 + p.hitR;
        if (d2(p.x, p.y, e.x, e.y) < rr * rr) { hurtPlayer(p); damageEnemy(e, 3, p.id); break; }
      }
      if (B && B.state !== 'dying' && B.state !== 'gone' && B.state !== 'enter') {
        const rr = B.r * .8 + p.hitR;
        if (d2(p.x, p.y, B.x, B.y) < rr * rr) hurtPlayer(p);
      }
    }
    // friendly gift balloons pop when you touch them
    for (const p of G.players) {
      if (p.down) continue;
      for (const e of G.enemies) if (!e.dead && e.def.friendly && d2(p.x, p.y, e.x, e.y) < (e.r + 14) * (e.r + 14)) killEnemy(e, p.id);
    }
  }

  function compact(arr) {
    let j = 0;
    for (let i = 0; i < arr.length; i++) if (!arr[i].dead) arr[j++] = arr[i];
    arr.length = j;
  }

  // ------------------------------------------------------------------ stage end
  function finishStage() {
    const S = G.stage, n = G.players.length;
    const stars = [true, G.hits <= D.medals.fewHitsPerPlayer * n, G.coinsDropped > 0 ? G.coinsGot >= G.coinsDropped * D.medals.coinShare : true];
    const starCount = stars.filter(Boolean).length;
    G.players.forEach(p => { const pilot = RUN.pilots[p.id]; if (pilot) addStats(pilot.st, p.st); p.st = newStats(); });
    const last = G.idx >= D.stages.length - 1;
    RUN.stages.push({ id: S.id, stars: starCount, score: G.stageScore });
    const info = {
      idx: G.idx, sid: S.id, diff: G.diffId, stars, starCount, score: G.stageScore, coinsGot: G.coinsGot, combo: G.bestCombo,
      total: RUN.score, bank: RUN.coins, last, nextIdx: last ? -1 : G.idx + 1, downs: G.downs, hits: G.hits,
    };
    G.clearInfo = info;
    emit('clear', info);
  }

  function applyClearProgress(d) {
    progress.cleared[d.sid] = progress.cleared[d.sid] || {};
    progress.cleared[d.sid][d.diff] = true;
    progress.unlocked = Math.max(progress.unlocked, Math.min(D.stages.length, d.idx + 2));
    const b = progress.best[d.sid] || (progress.best[d.sid] = { score: 0, stars: 0 });
    b.score = Math.max(b.score, d.score); b.stars = Math.max(b.stars, d.starCount);
    progress.bestRun = Math.max(progress.bestRun, d.total);
    progress.coins = d.bank;
    if (d.last) progress.wins = (progress.wins || 0) + 1;
    saveProgress();
  }

  // =================================================================== HANGAR (between stages)
  function hostOpenHangar() {
    if (!RUN) return;
    RUN.owned = ownedLists();
    RUN.stageIdx = Math.min(D.stages.length - 1, RUN.stageIdx + 1);
    if (window.Net) Net.broadcast({ t: 'hangar', run: RUN });
    showHangar();
  }
  function shopCost(item, lvl) { return item.cost[lvl]; }
  function applyBuy(msg, from) {
    if (!RUN) return;
    const pilot = RUN.pilots[msg.pid];
    const allowed = pid => { const p = RUN.pilots[pid]; return p && (p.device === from || from === myId()); };
    let ok = false;
    if (msg.t === 'buy') {
      const item = D.shop.find(s => s.id === msg.item);
      if (!item) return;
      if (item.per === 'team') {
        const c = shopCost(item, RUN.bombBuys);
        if (c != null && RUN.coins >= c) { RUN.coins -= c; RUN.bombBuys++; RUN.bombsNext++; ok = true; }
      } else if (pilot && allowed(msg.pid)) {
        const lvl = pilot.up[item.id] || 0, c = shopCost(item, lvl);
        if (c != null && RUN.coins >= c) { RUN.coins -= c; pilot.up[item.id] = lvl + 1; ok = true; }
      }
    } else if (msg.t === 'look' && pilot && allowed(msg.pid)) {
      const listName = msg.what + 's';
      const list = D[listName], item = list && list.find(x => x.id === msg.id);
      if (!item) return;
      const owned = RUN.owned[listName];
      if (!owned.includes(item.id)) {
        const price = msg.what === 'plane' ? (item.unlock && item.unlock.price) : item.price;
        if (price != null && RUN.coins >= price) { RUN.coins -= price; owned.push(item.id); }
        else return;
      }
      pilot[msg.what] = item.id; ok = true;
    }
    if (ok) {
      progress.coins = RUN.coins;
      mergeOwned(RUN.owned);
      saveProgress();
      if (window.Net) Net.broadcast({ t: 'hangar', run: RUN });
      FX.play('buy');
      renderHangar();
    }
  }
  function mergeOwned(o) {
    ['planes', 'skins', 'trails'].forEach(k => (o[k] || []).forEach(id => { if (!progress[k].includes(id)) progress[k].push(id); }));
  }

  // =================================================================== RESULTS
  function hostFinishRun(won) {
    if (!RUN) return;
    if (G && !G.clearInfo) G.players.forEach(p => { const pilot = RUN.pilots[p.id]; if (pilot) addStats(pilot.st, p.st); p.st = newStats(); });
    progress.coins = RUN.coins; progress.bestRun = Math.max(progress.bestRun, RUN.score); saveProgress();
    const list = computeResults();
    const d = { list, won, score: RUN.score, stages: RUN.stages, coins: RUN.coins };
    if (window.Net) Net.broadcast({ t: 'results', d });
    showResults(d);
  }
  function computeResults() {
    const ps = RUN.order.map(id => RUN.pilots[id]);
    const metric = {
      pops: p => p.st.pops, revives: p => p.st.revives, coins: p => p.st.coins, bossDmg: p => p.st.bossDmg,
      powerups: p => p.st.powerups, dodge: p => -p.st.hits, formation: p => p.st.formation, bombs: p => p.st.bombs,
      shots: p => p.st.shots, brave: p => p.st.downs,
    };
    const got = Object.fromEntries(ps.map(p => [p.id, []]));
    D.awards.forEach(a => {
      const f = metric[a.id]; if (!f) return;
      const vals = ps.map(f), best = Math.max(...vals);
      if (a.id !== 'dodge' && best <= 0) return;
      if (ps.length > 1 && vals.every(v => v === best)) return;   // everyone tied: not special
      ps.forEach((p, i) => { if (vals[i] === best && got[p.id].length < 3) got[p.id].push(a.id); });
    });
    const fallback = ['brave', 'shots', 'formation', 'coins'];
    ps.forEach((p, i) => { if (!got[p.id].length) got[p.id].push(p.robot ? 'robot' : fallback[i % fallback.length]); });
    return ps.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, robot: p.robot, plane: p.plane, skin: p.skin, awards: got[p.id], st: p.st }));
  }

  // =================================================================== NETWORK
  let lastSnap = 0;
  const r1 = v => Math.round(v);
  function sendSnapshot() {
    if (role() !== 'host' || !G) return;
    const B = G.boss;
    const hz = [];
    for (const h of G.hazards) hz.push([HZ.indexOf(h.kind), r1(h.x), r1(h.y), r1(h.w), Math.round(h.ang * 100), Math.round(Math.min(1, h.t / h.tele) * 100), h.t >= h.tele ? 1 : 0, h.id, Math.round(h.a1 * 100) || 0]);
    const tb = [];
    for (const b of G.bullets) if (b.tracked && !b.dead) tb.push(b.id, kindCode(b), r1(b.x), r1(b.y));
    const pk = [];
    for (const k of G.pickups) pk.push(k.id, PICK_IDX[k.kind], r1(k.x), r1(k.y));
    Net.broadcast({
      t: 'snap', T: Math.round(G.t * 1000), ph: PHASES.indexOf(G.phase), pz: G.paused,
      p: G.players.map(p => [r1(p.x), r1(p.y), (p.down ? 1 : 0) | (p.inv > 0 ? 2 : 0) | (p.formation ? 4 : 0) | (p.robot ? 8 : 0),
        p.hearts, p.maxHearts, WEAPONS.indexOf(p.weapon), p.level, p.drones, Math.round(p.revive * 100), Math.round(p.downT * 10), p.tp, Math.round(p.shield * 10)]),
      e: G.enemies.map(e => { const row = [e.id, ENEMY_IDS.indexOf(e.type), r1(e.x), r1(e.y), e.def.mini ? Math.round(e.hp / e.maxHp * 100) : -1, e.flash > 0 ? 1 : 0, Math.round(e.rot * 10)]; if (e.def.color !== D.enemies[e.type].color) row.push(e.def.color); return row; }),
      b: B ? [r1(B.x), r1(B.y), Math.round(B.hp / B.maxHp * 1000), B.phase, BSTATES.indexOf(B.state), B.flash > 0 ? 1 : 0, Math.round(B.aim * 100)] : 0,
      sb: G.spawned.splice(0), rb: G.removed.splice(0), tb, k: pk, hz,
      s: G.score, c: G.coins, bo: G.bombs, co: G.combo, pr: Math.round(G.progress * 1000),
      ev: G.evq.splice(0),
    });
  }

  // ------------------------------------------------------------------ client side
  const CB = new Map();     // client: bullets id -> {kind, team, x0, y0, vx, vy, ax, ay, t0, x, y}
  const CS = [];            // client: snapshots waiting to be shown
  const DELAY = 100;        // ms: clients show the world this far in the past (smooth)

  function applySnapshot(m) {
    if (!G) return;
    m.at = performance.now();
    for (let i = 0; i < m.sb.length; i += 9) {
      const { kind, col } = decodeKind(m.sb[i + 1]);
      if (!SP.BULLETS[kind]) continue;
      CB.set(m.sb[i], { kind, col, team: SP.BULLETS[kind].team, x0: m.sb[i + 2], y0: m.sb[i + 3], vx: m.sb[i + 4], vy: m.sb[i + 5], ax: m.sb[i + 6], ay: m.sb[i + 7], t0: m.sb[i + 8] / 1000, x: m.sb[i + 2], y: m.sb[i + 3], vis: false });
    }
    m.em = new Map(m.e.map(r => [r[0], r]));
    m.km = new Map(); for (let i = 0; i < m.k.length; i += 4) m.km.set(m.k[i], i);
    m.tm = new Map(); for (let i = 0; i < m.tb.length; i += 4) m.tm.set(m.tb[i], i);
    if (G.paused !== m.pz) { G.paused = m.pz; syncPauseUi(); }
    CS.push(m);
  }

  function processDeferred(m) {
    m.done = true;
    for (const id of m.rb) { const b = CB.get(id); if (b) { if (b.vis) bulletGone(b.kind, b.team, b.x, b.y); CB.delete(id); } }
    G.phase = PHASES[m.ph] || G.phase;
    G.score = m.s; G.coins = m.c; G.bombs = m.bo; G.combo = m.co; G.progress = m.pr / 1000;
    m.ev.forEach(([k, d]) => onEvent(k, d));
  }

  function interpolate(now) {
    const rt = now - DELAY;
    for (const m of CS) if (!m.done && (m.at <= rt || m.at < now - 600)) processDeferred(m);
    while (CS.length > 3 && CS[1].at < rt - 200 && CS[0].done) CS.shift();
    if (!CS.length) return;
    let a = CS[0], b = CS[CS.length - 1];
    for (let i = 0; i < CS.length - 1; i++) if (CS[i].at <= rt && CS[i + 1].at >= rt) { a = CS[i]; b = CS[i + 1]; break; }
    if (rt > b.at) a = b;
    const u = b.at === a.at ? 1 : clamp((rt - a.at) / (b.at - a.at), 0, 1);
    const hostT = (a === b ? b.T + Math.min(150, Math.max(0, rt - b.at)) * (G.paused ? 0 : 1) : lerp(a.T, b.T, u)) / 1000;
    G.t = hostT;
    // players
    G.players.forEach((p, i) => {
      const P = a.p[i], Q = b.p[i]; if (!P || !Q) return;
      const lp = localById(p.id);
      if (lp) {
        if (Q[10] !== lp.tp) { lp.tp = Q[10]; lp.x = Q[0]; lp.y = Q[1]; }
      } else {
        const ox = p.x;
        p.x = lerp(P[0], Q[0], u); p.y = lerp(P[1], Q[1], u);
        p.vx = (p.x - ox) * 60;
      }
      p.down = !!(Q[2] & 1); p.inv = Q[2] & 2 ? 1 : 0; p.formation = !!(Q[2] & 4); p.robot = !!(Q[2] & 8);
      p.hearts = Q[3]; p.maxHearts = Q[4]; p.weapon = WEAPONS[Q[5]] || 'basic'; p.level = Q[6]; p.drones = Q[7];
      p.revive = Q[8] / 100; p.downT = Q[9] / 10; p.shield = Q[11] / 10;
    });
    // enemies
    const es = [];
    for (const r of b.e) {
      const q = a.em.get(r[0]) || r;
      const type = ENEMY_IDS[r[1]], def = D.enemies[type] || {};
      es.push({ id: r[0], type, look: def.look, color: r[7] || def.color, size: def.size || 1, emoji: def.emoji, x: lerp(q[2], r[2], u), y: lerp(q[3], r[3], u),
        hpPct: r[4], flash: r[5], rot: r[6] / 10, def, r: def.r });
    }
    G.enemies = es;
    // boss
    if (b.b) {
      const q = a.b || b.b, def = D.bosses[G.stage.boss];
      G.boss = G.boss || { def, lookName: def.look, color: def.color, r: def.r };
      Object.assign(G.boss, { x: lerp(q[0], b.b[0], u), y: lerp(q[1], b.b[1], u), hp: b.b[2] / 1000, maxHp: 1, phase: b.b[3], state: BSTATES[b.b[4]], flash: b.b[5] ? 1 : 0, aim: b.b[6] / 100 });
      G.boss.hp = b.b[2] / 1000; G.boss.maxHp = 1;
    } else G.boss = null;
    // pickups
    const ks = [];
    for (let i = 0; i < b.k.length; i += 4) {
      const id = b.k[i], j = a.km.get(id);
      const x0 = j != null ? a.k[j + 2] : b.k[i + 2], y0 = j != null ? a.k[j + 3] : b.k[i + 3];
      ks.push({ id, kind: PICK_KINDS[b.k[i + 1]], x: lerp(x0, b.k[i + 2], u), y: lerp(y0, b.k[i + 3], u) });
    }
    G.pickups = ks;
    // hazards (no smoothing needed)
    G.hazards = b.hz.map(h => ({ kind: HZ[h[0]], x: h[1], y: h[2], w: h[3], ang: h[4] / 100, prog: h[5] / 100, active: !!h[6], id: h[7], a1: h[8] / 100 }));
    // bullets
    const bl = [];
    for (const [id, c] of CB) {
      const tau = hostT - c.t0;
      if (tau < 0) continue;
      c.x = c.x0 + c.vx * tau + .5 * c.ax * tau * tau; c.y = c.y0 + c.vy * tau + .5 * c.ay * tau * tau; c.vis = true;
      if (c.x < -50 || c.x > FW + 50 || c.y < -70 || c.y > FH + 50) { CB.delete(id); continue; }
      c.id = id; bl.push(c);
    }
    for (let i = 0; i < b.tb.length; i += 4) {
      const id = b.tb[i], j = a.tm.get(id), { kind, col } = decodeKind(b.tb[i + 1]);
      if (!SP.BULLETS[kind]) continue;
      const x0 = j != null ? a.tb[j + 2] : b.tb[i + 2], y0 = j != null ? a.tb[j + 3] : b.tb[i + 3];
      const dx = b.tb[i + 2] - x0, dy = b.tb[i + 3] - y0, moving = dx * dx + dy * dy > .25;
      bl.push({ id, kind, col, team: SP.BULLETS[kind].team, x: lerp(x0, b.tb[i + 2], u), y: lerp(y0, b.tb[i + 3], u), vx: moving ? dx : 0, vy: moving ? dy : -1 });
    }
    G.bullets = bl;
  }

  function onNetMessage(msg, from) {
    if (!msg || typeof msg.t !== 'string' || msg.t.startsWith('lobby-')) return;
    if (isAuth()) {
      if (msg.t === 'input' && G) {
        const p = playerById(msg.id);
        if (p && (p.device === from || from === myId())) inputs[msg.id] = msg.k;
      } else if (msg.t === 'prefs') {
        const fn = () => {
          if (!RUN) return;
          for (const id in msg.prefs) {
            const pilot = RUN.pilots[id];
            if (!pilot || (pilot.device !== from && from !== myId())) continue;
            const pr = msg.prefs[id];
            // only allow planes this team has unlocked
            if (pr.plane && !planeUnlocked(planeById(pr.plane), RUN.owned.planes)) pr.plane = pilot.plane;
            applyPref(pilot, { ...pr, skin: RUN.owned.skins.includes(pr.skin) ? pr.skin : pilot.skin, trail: RUN.owned.trails.includes(pr.trail) ? pr.trail : pilot.trail });
            if (G && G.phase === 'intro') {
              const k = G.players.findIndex(p => p.id === id);
              if (k >= 0) { const old = G.players[k]; const np = makePlayer({ ...pilot }, k, G.players.length, G.diff); np.x = old.x; np.y = old.y; G.players[k] = np; }
            }
          }
          if (G) { if (role() === 'host') Net.broadcast({ t: 'meta', players: G.players.map(p => ({ plane: p.plane, skin: p.skin, trail: p.trail, autoFire: p.autoFire })) }); refreshHudKeys(); }
        };
        if (RUN) fn(); else pendingPrefs[from] = fn;
      } else if (msg.t === 'pause' && G) setPaused(msg.on);
      else if ((msg.t === 'buy' || msg.t === 'look') && RUN) applyBuy(msg, from);
    } else {
      if (msg.t === 'stage') { RUN = msg.run; enterStage(msg.cfg); }
      else if (msg.t === 'snap') applySnapshot(msg);
      else if (msg.t === 'meta' && G) { msg.players.forEach((m, i) => { if (G.players[i]) Object.assign(G.players[i], m); }); buildHud(); }
      else if (msg.t === 'hangar') { RUN = msg.run; mergeOwned(RUN.owned); progress.coins = RUN.coins; saveProgress(); showHangar(); }
      else if (msg.t === 'results') showResults(msg.d);
    }
  }

  // =================================================================== LOCAL INPUT
  const keys = new Set();
  const mouse = { x: 0, y: 0, fx: FW / 2, fy: FH - 100, inside: false, left: false, rc: 0 };
  let localPlayers = [];   // [{id, layouts, pad, mouse, bc, ...}]
  const localById = id => isAuth() ? null : localPlayers.find(l => l.id === id);

  function setupLocalControls() {
    const mine = G.players.filter(p => p.human && isMine(p));
    const slots = activeSlots();
    const prev = localPlayers;
    localPlayers = mine.map((p, i) => {
      const pr = pilotPref(slots[i] != null ? slots[i] : i);
      const old = prev.find(l => l.id === p.id);
      return {
        id: p.id, pad: i, slot: slots[i] != null ? slots[i] : i, mouse: !!pr.mouse, bc: old ? old.bc : 0, bHeld: false, lastRc: mouse.rc, padB: false,
        layouts: mine.length === 1 ? [0, 1] : [i % D.controls.length], last: '', lastT: 0, x: p.x, y: p.y, tp: p.tp, speed: p.speed,
      };
    });
  }
  function sendMyPrefs() {
    if (!window.Net || !G || role() !== 'client') return;
    const out = {};
    localPlayers.forEach(lp => { const pr = pilotPref(lp.slot); out[lp.id] = { plane: pr.plane, skin: pr.skin, trail: pr.trail, autoFire: pr.autoFire }; });
    Net.send({ t: 'prefs', prefs: out });
  }

  function readInput(lp) {
    const L = lp.layouts.map(i => D.controls[i]);
    const any = n => L.some(l => (l[n] || []).some(c => keys.has(c)));
    const k = { u: any('up'), d: any('down'), l: any('left'), r: any('right'), f: any('fire') };
    let b = any('bomb');
    if (lp.mouse && mouse.inside) {
      k.mx = Math.round(mouse.fx); k.my = Math.round(mouse.fy); k.f = k.f || mouse.left;
      if (mouse.rc !== lp.lastRc) { lp.lastRc = mouse.rc; lp.bc++; }
      if (k.u || k.d || k.l || k.r) { delete k.mx; delete k.my; }
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads[lp.pad];
    if (gp && gp.connected) {
      const btn = i => gp.buttons[i] && gp.buttons[i].pressed;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.hypot(ax, ay) > .25) { k.ax = Math.round(ax * 100) / 100; k.ay = Math.round(ay * 100) / 100; }
      k.l = k.l || btn(14); k.r = k.r || btn(15); k.u = k.u || btn(12); k.d = k.d || btn(13);
      k.f = k.f || btn(0) || btn(7);
      b = b || btn(1) || btn(2) || btn(6);
      if (btn(9) && !lp.startHeld) togglePause(); lp.startHeld = btn(9);
    }
    if (b && !lp.bHeld) lp.bc++;
    lp.bHeld = b;
    k.bc = lp.bc;
    return k;
  }

  function pollInputs(dt) {
    const now = performance.now();
    localPlayers.forEach(lp => {
      const k = readInput(lp);
      if (isAuth()) { inputs[lp.id] = k; return; }
      // client: move my own plane right away (prediction), the host trusts this position
      const p = playerById(lp.id);
      if (p && G && !G.paused && G.phase !== 'clear') {
        const fake = { x: lp.x, y: lp.y, speed: p.speed, down: p.down };
        movePlayer(fake, k, dt);
        p.vx = fake.vx; lp.x = fake.x; lp.y = fake.y;
      }
      if (p) { p.x = lp.x; p.y = lp.y; }
      const msg = { u: k.u, d: k.d, l: k.l, r: k.r, f: k.f, bc: k.bc, x: Math.round(lp.x), y: Math.round(lp.y) };
      const sig = JSON.stringify(msg);
      if ((sig !== lp.last && now - lp.lastT > 30) || now - lp.lastT > 150) { Net.send({ t: 'input', id: lp.id, k: msg }); lp.last = sig; lp.lastT = now; }
    });
  }

  const GAME_KEYS = new Set(D.controls.flatMap(c => [...c.up, ...c.down, ...c.left, ...c.right, ...(c.fire || []), ...(c.bomb || [])]));
  document.addEventListener('keydown', e => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    const inGame = !$('game').hidden;
    if (e.code === 'Escape' && inGame) { if (!$('hangar').hidden || !$('results').hidden) return; togglePause(); e.preventDefault(); return; }
    if (inGame && (GAME_KEYS.has(e.code) || e.code === 'Space')) e.preventDefault();
    if (DEBUG && inGame && G && isAuth()) debugKey(e.code);
    keys.add(e.code);
  });
  document.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouse.left = false; });

  // =================================================================== PAUSE
  function togglePause() { if (G && G.phase !== 'clear') requestPause(!G.paused); }
  function requestPause(on) { if (isAuth()) setPaused(on); else Net.send({ t: 'pause', on }); }
  function setPaused(on) {
    if (!G) return;
    G.paused = on; FX.play('click'); syncPauseUi();
    if (role() === 'host') sendSnapshot();
  }
  function syncPauseUi() {
    const show = !!(G && G.paused && $('hangar').hidden && $('results').hidden);
    $('pause').hidden = !show;
    $('pauseHostOnly').hidden = !isAuth();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G && role() === 'local' && !G.paused && !$('game').hidden && G.phase !== 'clear' && $('hangar').hidden) setPaused(true);
  });

  // =================================================================== EFFECTS
  const parts = [], floats = [];
  let comboFlash = null;
  const starImgs = new Map();
  function starImg(color) {
    let c = starImgs.get(color);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.translate(16, 16); g.fillStyle = color; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5;
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5 : 12; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke();
      starImgs.set(color, c);
    }
    return c;
  }
  // the 3D view (world3d.js) draws the particles when it is on; emoji particles stay on the 2D overlay
  const use3D = () => !!(window.Sky3D && Sky3D.ok && Sky3D.isReady());
  function addPart(o) {
    if (o.kind !== 'emoji' && use3D()) { Sky3D.part(o); return; }
    if (parts.length < 900) parts.push(o);
  }
  function explode(x, y, color, big) { if (use3D()) Sky3D.explode(x, y, { color, big }); }
  function burst(x, y, colors, n, speed = 160, kind = 'dot') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (.3 + Math.random() * .7);
      addPart({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .7, max: .7, size: kind === 'star' ? 6 + Math.random() * 7 : 3 + Math.random() * 3, color: colors[i % colors.length], kind: Math.random() < .6 ? kind : 'dot', rot: Math.random() * 6, vr: rand(-8, 8), drag: 2.5 });
    }
  }
  function ring(x, y, r, color, life = .45) { addPart({ x, y, vx: 0, vy: 0, life, max: life, size: r, color, kind: 'ring' }); }
  function bulletGone(kind, team, x, y) {
    if (team === 0) addPart({ x, y, vx: 0, vy: 0, life: .15, max: .15, size: 10, color: '#fff6b0', kind: 'ring' });
    else addPart({ x, y, vx: 0, vy: -20, life: .3, max: .3, size: 5, color: '#fff', kind: 'dot', drag: 0 });
  }
  function addFloat(x, y, text, color, size = 16, stroke = '#23304a') { floats.push({ x, y, text, color, size, stroke, t: 0, life: 1.5 }); }
  function shake(a) { if (G) G.shake = Math.min(4, Math.max(G.shake, a * .45 * T.screenShake)); }   // small and short: easy on the eyes

  // =================================================================== DRAWING
  const cv = $('cv'), g = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1, FS = 1, OX = 0, OY = 0;
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    FS = Math.min((H - 12) / FH, (W - 12) / FW);
    OX = (W - FW * FS) / 2; OY = (H - FH * FS) / 2;
    const side = OX;
    document.body.classList.toggle('narrow', side < 200);
    document.documentElement.style.setProperty('--side', Math.max(0, side - 24) + 'px');
    document.documentElement.style.setProperty('--fieldL', OX + 'px');
    document.documentElement.style.setProperty('--fieldW', FW * FS + 'px');
  }
  window.addEventListener('resize', resize);
  cv.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.fx = clamp((e.clientX - OX) / FS, 0, FW); mouse.fy = clamp((e.clientY - OY) / FS, 0, FH); mouse.inside = true; });
  cv.addEventListener('mouseleave', () => { mouse.inside = false; });
  cv.addEventListener('mousedown', e => { if (e.button === 0) mouse.left = true; if (e.button === 2) mouse.rc++; });
  document.addEventListener('mouseup', e => { if (e.button === 0) mouse.left = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());

  const TRAILS = {
    puff: (p, t) => ({ color: 'rgba(255,255,255,.8)', kind: 'puff', size: 5 }),
    sparkle: () => ({ color: ['#fff6b0', '#ffffff', '#ffd23f'][(Math.random() * 3) | 0], kind: 'twinkle', size: 4 }),
    bubbles: () => ({ color: '#bfe9ff', kind: 'bubble', size: 4 + Math.random() * 3 }),
    hearts: () => ({ emoji: '💖', kind: 'emoji', size: 12 }),
    notes: () => ({ emoji: Math.random() < .5 ? '🎵' : '🎶', kind: 'emoji', size: 13 }),
    stars: () => ({ color: ['#ffd23f', '#fff6b0', '#ffb020'][(Math.random() * 3) | 0], kind: 'star', size: 6 }),
    rainbow: (p, t) => ({ color: `hsl(${(t * 300) % 360},90%,65%)`, kind: 'dot', size: 6 }),
  };

  function draw(now, dt) {
    const t = now / 1000;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const three = use3D();
    if (three) g.clearRect(0, 0, W, H);
    else { g.fillStyle = '#10142a'; g.fillRect(0, 0, W, H); }
    if (!G) return;
    const warp = G.warpT > 0 ? 4 : 1;
    G.bgSpeed += (warp - G.bgSpeed) * Math.min(1, dt * 2);
    if (!G.paused) SP.updateBackground(G.bg, dt, G.bgSpeed * (G.phase === 'clear' ? 1.6 : 1));
    if (G.paused) {} else G.shake = Math.max(0, G.shake - dt * 14);
    const sx = (Math.random() - .5) * G.shake, sy = (Math.random() - .5) * G.shake;
    g.setTransform(DPR * FS, 0, 0, DPR * FS, DPR * (OX + sx), DPR * (OY + sy));
    // background fills the whole window; the field is the bright part in the middle
    const vx0 = -OX / FS - 20, vx1 = (W - OX) / FS + 20, vy0 = -OY / FS - 20, vy1 = (H - OY) / FS + 20;
    // 3D: world, planes, enemies, boss, pickups, player shots and particles (world3d.js).
    // The 2D canvas on top keeps the hazard lanes, labels, text and the enemy bullets.
    const drew3D = three && Sky3D.render(G, { t, dt, FS, shakeX: sx, shakeY: sy, speed: G.bgSpeed * (G.phase === 'clear' ? 1.6 : 1), flash: G.bg ? G.bg.flash : 0, paused: G.paused });
    if (!drew3D) SP.drawBackground(g, G.bg, vx0, vy0, vx1, vy1, t, G.bgSpeed);
    g.fillStyle = drew3D ? 'rgba(8,10,30,.38)' : 'rgba(10,14,40,.42)';
    g.fillRect(vx0, vy0, -vx0, vy1 - vy0); g.fillRect(FW, vy0, vx1 - FW, vy1 - vy0);
    g.save();
    g.beginPath(); g.rect(0, 0, FW, FH); g.clip();

    drawHazards(t);
    if (!drew3D) for (const k of G.pickups) SP.drawPickup(g, k.kind, k.x, k.y, t, k.id, D.powerups[k.kind]);
    for (const e of G.enemies) {
      if (!drew3D) {
        g.save(); g.translate(e.x, e.y);
        if (e.rot) g.rotate(e.rot);
        SP.drawEnemy(g, { id: e.id, look: e.def.look, color: e.color || e.def.color, size: e.def.size || 1, flash: e.flash, emoji: e.def.emoji }, t);
        g.restore();
      }
      if (e.def.mini) {
        const pct = e.hpPct != null ? e.hpPct / 100 : e.hp / e.maxHp;
        if (pct >= 0) { const w = 90; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(e.x - w / 2, e.y - e.r - 22, w, 8); g.fillStyle = '#ff7ad9'; g.fillRect(e.x - w / 2 + 1, e.y - e.r - 21, (w - 2) * pct, 6); }
      }
    }
    if (G.boss && G.boss.state !== 'gone') {
      const B = G.boss;
      const look = B.aim != null ? [Math.cos(B.aim) * .8, Math.sin(B.aim) * .5] : [0, 0];
      if (!drew3D) {
        g.save(); g.translate(B.x, B.y);
        SP.drawBoss(g, { lookName: B.lookName, color: B.color, phase: B.phase, state: B.state, flash: B.flash, hp: B.hp / B.maxHp, aim: B.aim, look }, t, FS * DPR);
        g.restore();
      }
      if (B.state === 'tele') {
        const k = Math.abs(Math.sin(t * 10));
        g.font = `800 ${36 + k * 8}px Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 6; g.strokeStyle = '#23304a'; g.fillStyle = '#ffd23f';
        g.strokeText('!', B.x + B.r + 10, B.y - B.r); g.fillText('!', B.x + B.r + 10, B.y - B.r);
      }
    }
    // player shots (see-through, tinted per pilot) under the planes
    if (!drew3D) for (const b of G.bullets) if (b.team === 0) SP.drawBullet(g, b.kind, b.x, b.y, b.id, t, Math.atan2(b.vy, b.vx) + Math.PI / 2, b.col);
    drawPlayers(t, dt, drew3D);
    drawParts(dt);
    drawFloats(dt);
    drawSay(t, dt);
    // enemy bullets on top of everything in the field (even speech bubbles), so nothing can hide them
    for (const b of G.bullets) if (b.team === 1) SP.drawBullet(g, b.kind, b.x, b.y, b.id, t);
    g.restore();

    // field border
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.strokeRect(-1.5, -1.5, FW + 3, FH + 3);
    // (progress and boss bars are DOM elements now: see updateTopBar)
    if (G.phase === 'bossWarn') {
      const k = .16 + .08 * Math.sin(t * 4);
      const gr = g.createLinearGradient(0, 0, 0, 120);
      gr.addColorStop(0, `rgba(255,60,90,${k})`); gr.addColorStop(1, 'rgba(255,60,90,0)');
      g.fillStyle = gr; g.fillRect(0, 0, FW, 120);
    }
    if (comboFlash && G.combo >= 5) {
      comboFlash.t += dt;
    }
    if (G.combo >= 5) {
      const mul = 1 + Math.min(2, Math.floor(G.combo / 10) * .25);
      g.textAlign = 'right'; g.textBaseline = 'top';
      g.font = '700 22px Fredoka, sans-serif'; g.lineWidth = 5; g.strokeStyle = 'rgba(35,48,74,.85)'; g.fillStyle = '#ffd23f';
      const txt = `🔥 ${G.combo} combo` + (mul > 1 ? ` ×${mul}` : '');
      g.strokeText(txt, FW - 12, 46); g.fillText(txt, FW - 12, 46);
    }
  }

  function drawHazards(t) {
    for (const h of G.hazards) {
      const active = h.active != null ? h.active : h.t >= h.tele;
      const prog = h.prog != null ? h.prog : Math.min(1, h.t / h.tele);
      if (h.kind === 'column') {
        if (!active) {
          const blink = .18 + .16 * Math.abs(Math.sin(t * (3 + prog * 5)));
          g.fillStyle = `rgba(255,224,102,${blink})`; g.fillRect(h.x - h.w / 2, 0, h.w, FH);
          g.strokeStyle = 'rgba(255,200,40,.85)'; g.setLineDash([12, 10]); g.lineWidth = 3;
          g.strokeRect(h.x - h.w / 2, -5, h.w, FH + 10); g.setLineDash([]);
          g.fillStyle = 'rgba(255,224,102,.9)'; g.fillRect(h.x - h.w / 2, 0, h.w * prog, 6);
          SP.drawEmoji(g, '⚡', h.x, 30, 26);
        } else {
          g.fillStyle = 'rgba(255,250,200,.55)'; g.fillRect(h.x - h.w / 2 - 6, 0, h.w + 12, FH);
          g.fillStyle = '#fffbe0'; g.fillRect(h.x - h.w / 4, 0, h.w / 2, FH);
          g.strokeStyle = '#ffd23f'; g.lineWidth = 4; g.beginPath();
          for (let y = 0; y <= FH; y += 40) g.lineTo(h.x + Math.sin(y * .3 + t * 40) * h.w * .3, y);
          g.stroke();
        }
      } else if (h.kind === 'sweep') {
        const len = 1300;
        if (!active) {
          g.strokeStyle = `rgba(255,90,120,${.45 + .3 * Math.abs(Math.sin(t * 5))})`; g.lineWidth = 3; g.setLineDash([14, 10]);
          g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(h.x + Math.cos(h.ang) * len, h.y + Math.sin(h.ang) * len); g.stroke(); g.setLineDash([]);
          const a1 = h.a1 != null ? h.a1 : h.ang;
          g.fillStyle = 'rgba(255,90,120,.10)'; g.beginPath(); g.moveTo(h.x, h.y); g.arc(h.x, h.y, 500, Math.min(h.ang, a1), Math.max(h.ang, a1)); g.closePath(); g.fill();
          g.strokeStyle = 'rgba(255,90,120,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(h.x, h.y, 80 + prog * 30, Math.min(h.ang, a1), Math.max(h.ang, a1)); g.stroke();
        } else {
          g.save(); g.translate(h.x, h.y); g.rotate(h.ang);
          g.fillStyle = 'rgba(255,122,217,.4)'; g.fillRect(0, -h.w, len, h.w * 2);
          g.fillStyle = 'rgba(255,200,240,.9)'; g.fillRect(0, -h.w / 2, len, h.w);
          g.fillStyle = '#fff'; g.fillRect(0, -h.w / 5, len, h.w / 2.5);
          g.restore();
        }
      } else if (h.kind === 'mark') {
        if (!active || prog < 1) {
          const k = Math.abs(Math.sin(t * 8 + h.x));
          g.fillStyle = `rgba(63,140,255,${.35 + .45 * k})`;
          g.beginPath(); g.moveTo(h.x - 8, 6); g.lineTo(h.x + 8, 6); g.lineTo(h.x, 20); g.fill();
          g.fillStyle = 'rgba(63,140,255,.12)'; g.fillRect(h.x - 9, 0, 18, 120);
        }
      } else if (h.kind === 'safe') {
        g.fillStyle = `rgba(95,227,154,${.18 + .12 * Math.sin(t * 8)})`; g.fillRect(h.x - h.w / 2, 0, h.w, FH);
        g.strokeStyle = 'rgba(95,227,154,.8)'; g.lineWidth = 3; g.strokeRect(h.x - h.w / 2, -5, h.w, FH + 10);
        g.font = '700 18px Fredoka, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#17904f'; g.strokeStyle = '#fff'; g.lineWidth = 4;
        g.strokeText('✔ safe!', h.x, FH * .62); g.fillText('✔ safe!', h.x, FH * .62);
      } else if (h.kind === 'lane') {
        if (!active) {
          g.fillStyle = `rgba(255,90,90,${.12 + .1 * Math.abs(Math.sin(t * 5))})`; g.fillRect(h.x - h.w / 2, 0, h.w, FH);
          g.strokeStyle = 'rgba(255,90,90,.7)'; g.lineWidth = 3; g.setLineDash([16, 12]); g.strokeRect(h.x - h.w / 2, -5, h.w, FH + 10); g.setLineDash([]);
          for (let y = 260; y < FH; y += 110) SP.drawEmoji(g, '⬇️', h.x, y + ((t * 120) % 110), 26);
        }
      }
    }
  }

  function drawPlayers(t, dt, drew3D) {
    // formation links
    const alive = G.players.filter(p => !p.down);
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], b = alive[j];
      if (a.formation && b.formation && d2(a.x, a.y, b.x, b.y) < T.formationRadius * T.formationRadius) {
        g.strokeStyle = `rgba(127,214,255,${.45 + .3 * Math.sin(t * 8)})`; g.lineWidth = 4; g.setLineDash([6, 8]); g.lineDashOffset = -t * 40;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]);
      }
    }
    for (const p of G.players) {
      const pl = planeById(p.plane);
      // trail
      if (!G.paused && !p.down && Math.random() < dt * 26) {
        const tr = (TRAILS[p.trail] || TRAILS.puff)(p, t);
        addPart({ x: p.x + rand(-5, 5), y: p.y + 24, vx: rand(-15, 15), vy: 90 + rand(0, 40), life: .7, max: .7, ...tr, rot: rand(0, 6), vr: rand(-3, 3), drag: .5 });
      }
      p.tilt = lerp(p.tilt || 0, clamp((p.vx || 0) / (p.speed || 300), -1, 1), Math.min(1, dt * 10));
      g.save(); g.translate(p.x, p.y);
      if (p.down) {
        // ghost plane + rescue ring
        const left = Math.max(0, p.downT);
        if (!drew3D) {
          g.globalAlpha = .45 + .1 * Math.sin(t * 6);
          g.save(); g.rotate(Math.sin(t * 3) * .25); SP.drawPlane(g, pl.shape, p.color, p.skin, t, {}); g.restore();
          g.globalAlpha = 1;
        }
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; g.setLineDash([8, 8]); g.lineDashOffset = t * 30;
        g.beginPath(); g.arc(0, 0, T.reviveRadius, 0, TAU); g.stroke(); g.setLineDash([]);
        if (p.revive > 0) { g.strokeStyle = '#5fe39a'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, T.reviveRadius, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, p.revive)); g.stroke(); }
        SP.drawEmoji(g, '💫', 0, -36, 22);
        g.font = '700 15px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 4; g.strokeStyle = '#23304a'; g.fillStyle = '#fff';
        const msg = G.players.length > 1 ? `Help! ${Math.ceil(left)}` : `Back in ${Math.ceil(left)}…`;
        g.strokeText(msg, 0, 44); g.fillText(msg, 0, 44);
        g.restore();
        continue;
      }
      const blink = p.inv > 0 && Math.floor(t * 8) % 2 === 0;
      if (drew3D) {
        // the 3D plane, drones, shield and badge are drawn by world3d.js: only the hit spot here
        g.fillStyle = '#fff'; g.strokeStyle = p.color; g.lineWidth = 2;
        g.beginPath(); g.arc(0, 0, Math.max(3, p.hitR * .7), 0, TAU); g.fill(); g.stroke();
        g.restore();
        nameTag(p, true);
        continue;
      }
      if (blink) g.globalAlpha = .4;
      if (p.formation) { g.fillStyle = 'rgba(127,214,255,.25)'; g.beginPath(); g.arc(0, 0, 34 + Math.sin(t * 8) * 3, 0, TAU); g.fill(); }
      // helper drones
      for (let i = 0; i < (p.drones || 0); i++) {
        const s = i ? 1 : -1, dx = s * 34, dy = 8 + Math.sin(t * 4 + i) * 3;
        g.fillStyle = '#2ecc71'; g.beginPath(); g.arc(dx, dy, 8, 0, TAU); g.fill();
        g.strokeStyle = '#17904f'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(dx, dy - 1, 3.5, 0, TAU); g.fill();
        g.fillStyle = '#23304a'; g.beginPath(); g.arc(dx, dy - 1, 1.6, 0, TAU); g.fill();
        g.fillStyle = 'rgba(60,60,80,.45)'; g.fillRect(dx - 9, dy - 11, 18, 2.5);
      }
      SP.drawPlane(g, pl.shape, p.color, p.skin, t, { tilt: p.tilt });
      const av = SP.emojiImg(p.avatar, 17);
      g.drawImage(av, -av.width / 2, -av.height / 2 - 3 + (pl.shape === 'duck' ? 6 : 0));
      if (p.shield > 0) {
        const fade = p.shield < 2 && Math.floor(t * 8) % 2 ? .4 : 1;
        g.globalAlpha *= fade;
        g.fillStyle = 'rgba(140,220,255,.2)'; g.strokeStyle = 'rgba(170,235,255,.95)'; g.lineWidth = 3;
        g.beginPath(); g.arc(0, 0, 36 + Math.sin(t * 6) * 2, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(-13, -17, 7, 4, -.6, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      // tiny hit spot so players know what to keep away from bullets
      g.fillStyle = '#fff'; g.strokeStyle = p.color; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, Math.max(3, p.hitR * .7), 0, TAU); g.fill(); g.stroke();
      g.restore();
      nameTag(p);
    }
  }
  function nameTag(p, withAvatar) {
    g.font = '600 12px Rubik, Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = (p.robot && p.human ? '🤖 ' : withAvatar && p.avatar ? p.avatar + ' ' : '') + p.name;
    const w = g.measureText(label).width + 14;
    g.fillStyle = p.color; g.globalAlpha = .9;
    g.beginPath(); g.roundRect ? g.roundRect(p.x - w / 2, p.y + 34, w, 17, 8) : g.rect(p.x - w / 2, p.y + 34, w, 17); g.fill();
    g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillText(label, p.x, p.y + 43);
  }

  function drawParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (!G.paused) {
        p.life -= dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
        if (p.vr) p.rot += p.vr * dt;
      }
      const k = p.life / p.max;
      switch (p.kind) {
        case 'ring':
          g.globalAlpha = k; g.strokeStyle = p.color; g.lineWidth = 3 + 5 * k;
          g.beginPath(); g.arc(p.x, p.y, p.size * (1 - k * .85), 0, TAU); g.stroke(); break;
        case 'star': {
          g.globalAlpha = Math.min(1, k * 1.5);
          const img = starImg(p.color), s = p.size * (.5 + k * .7);
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.drawImage(img, -s, -s, s * 2, s * 2); g.restore();
          break;
        }
        case 'puff': g.globalAlpha = k * .6; g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.size * (1.8 - k), 0, TAU); g.fill(); break;
        case 'bubble': g.globalAlpha = k; g.strokeStyle = p.color; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, p.size, 0, TAU); g.stroke(); break;
        case 'twinkle': g.globalAlpha = k; g.fillStyle = p.color; g.fillRect(p.x - .8, p.y - p.size, 1.6, p.size * 2); g.fillRect(p.x - p.size, p.y - .8, p.size * 2, 1.6); break;
        case 'emoji': { g.globalAlpha = k; const img = SP.emojiImg(p.emoji, p.size); g.drawImage(img, p.x - img.width / 2, p.y - img.height / 2); break; }
        default: g.globalAlpha = k; g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.size * (.4 + k * .6), 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  function drawFloats(dt) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      if (!G.paused) f.t += dt;
      if (f.t > f.life) { floats.splice(i, 1); continue; }
      const k = f.t / f.life, pop = Math.min(1, f.t * 7);
      g.globalAlpha = 1 - Math.max(0, k - .7) / .3;
      g.font = `700 ${Math.round(f.size * (.6 + .4 * pop))}px Fredoka, sans-serif`;
      g.lineWidth = 4; g.strokeStyle = f.stroke; g.fillStyle = f.color;
      const x = clamp(f.x, 70, FW - 70), y = f.y - k * 36;
      g.strokeText(f.text, x, y); g.fillText(f.text, x, y);
    }
    g.globalAlpha = 1;
  }

  function drawSay(t, dt) {
    if (!G.say || !G.boss) return;
    G.say.t += G.paused ? 0 : dt;
    if (G.say.t > 3.2) { G.say = null; return; }
    const B = G.boss;
    g.font = '600 16px Fredoka, sans-serif';
    // wrap into lines that fit
    const lines = [], words = G.say.text.split(' ');
    let line = '';
    for (const wd of words) { const tryL = line ? line + ' ' + wd : wd; if (g.measureText(tryL).width > 330 && line) { lines.push(line); line = wd; } else line = tryL; }
    if (line) lines.push(line);
    const w = Math.max(...lines.map(l => g.measureText(l).width)) + 30, h = lines.length * 20 + 16;
    const x = clamp(B.x, w / 2 + 8, FW - w / 2 - 8), y = clamp(B.y + B.r + 40 + h / 2, 60, FH - 60);
    g.globalAlpha = Math.min(1, (3.2 - G.say.t) * 3);
    g.fillStyle = '#fff'; g.strokeStyle = '#23304a'; g.lineWidth = 3;
    g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - h / 2, w, h, 16) : g.rect(x - w / 2, y - h / 2, w, h); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - 8, y - h / 2 + 1); g.lineTo(clamp(B.x, x - w / 2 + 20, x + w / 2 - 20), y - h / 2 - 16); g.lineTo(x + 8, y - h / 2 + 1); g.fill();
    g.fillStyle = '#23304a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, x, y - (lines.length - 1) * 10 + i * 20 + 1));
    g.globalAlpha = 1;
  }

  function drawTopBars(t) {
    const B = G.boss;
    g.textAlign = 'left'; g.textBaseline = 'middle';
    if (B && B.state !== 'gone' && B.state !== 'enter') {
      const def = D.bosses[G.stage.boss];
      const x = 60, w = FW - 120, y = 14;
      g.fillStyle = 'rgba(20,20,50,.6)'; g.beginPath(); g.roundRect ? g.roundRect(x - 6, y - 6, w + 12, 34, 12) : g.rect(x - 6, y - 6, w + 12, 34); g.fill();
      const pct = clamp(B.hp / B.maxHp, 0, 1);
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, '#ff5d73'); gr.addColorStop(.5, '#ffb020'); gr.addColorStop(1, '#ffd23f');
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x, y + 10, w, 12);
      g.fillStyle = gr; g.fillRect(x, y + 10, w * pct, 12);
      // phase markers
      def.phases.forEach(ph => { if (ph.until > 0) { g.fillStyle = '#fff'; g.fillRect(x + w * ph.until - 1, y + 8, 2, 16); } });
      g.font = '700 13px Fredoka, sans-serif'; g.fillStyle = '#fff';
      g.fillText(`👑 ${def.name}`, x, y + 2);
      g.textAlign = 'right'; g.fillText(`Phase ${B.phase + 1}/${def.phases.length}`, x + w, y + 2);
    } else if (G.phase === 'play' || G.phase === 'intro' || G.phase === 'bossWarn') {
      const x = 90, w = FW - 180, y = 14;
      g.fillStyle = 'rgba(20,20,50,.35)'; g.beginPath(); g.roundRect ? g.roundRect(x - 4, y - 4, w + 8, 14, 7) : g.rect(x - 4, y - 4, w + 8, 14); g.fill();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x, y + 1, w * G.progress, 4);
      // a tick for every wave, filled in once you get there
      for (const ev of G.stage.events || []) {
        if (ev.event !== 'wave') continue;
        const f = clamp(ev.at / G.stage.bossAt, 0, 1), done = G.progress >= f;
        g.fillStyle = done ? '#ffd23f' : 'rgba(255,255,255,.55)';
        g.beginPath(); g.arc(x + w * f, y + 3, done ? 5 : 4, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(35,48,74,.7)'; g.lineWidth = 1.5; g.stroke();
      }
      // the last 5 seconds before the boss glow red
      const s5 = clamp(1 - 5 / G.stage.bossAt, 0, 1);
      g.fillStyle = `rgba(255,93,115,${G.progress >= s5 ? .55 + .35 * Math.sin(t * 8) : .35})`; g.fillRect(x + w * s5, y + 1, w * (1 - s5), 4);
      SP.drawEmoji(g, '✈️', x + w * G.progress, y + 3, 16);
      SP.drawEmoji(g, '👑', x + w + 14, y + 3, 16);
    }
  }

  // =================================================================== HUD (DOM)
  let hudEls = [];
  function keyHint(lp, p) {
    const L = lp.layouts.map(i => D.controls[i]);
    const kb = list => list.map(x => `<kbd>${esc(x)}</kbd>`).join(' ');   // one key cap per layout, so lines wrap between them
    const k = n => kb(L.map(l => l.show[n]));
    const move = kb(L.map(l => `${l.show.up}${l.show.left}${l.show.down}${l.show.right}`));
    const pr = pilotPref(lp.slot);
    return `${move} fly · ` + (pr.autoFire ? '<span class="kh">auto-fire</span>' : `${k('fire')} fire`) + ` · ${k('bomb')} 💥` + (lp.mouse ? ' · <span class="kh">🖱️ mouse</span>' : '');
  }
  function buildHud() {
    const box = $('hudPlayers');
    box.innerHTML = '';
    hudEls = G.players.map(p => {
      const el = document.createElement('div');
      el.className = 'chip' + (p.human && isMine(p) ? ' mine' : '');
      el.style.setProperty('--pc', p.color);
      el.innerHTML = `
        <span class="uk-badge c-av" style="--c:${p.color}">${p.avatar}</span>
        <div class="c-main">
          <div class="c-name">${esc(p.name)}${p.human && !isMine(p) ? ' <small>📡</small>' : ''}${!p.human ? ' <small>robot</small>' : ''}</div>
          <div class="c-hearts"></div>
          <div class="c-wep"></div>
          <div class="c-keys"></div>
        </div>`;
      box.appendChild(el);
      return { p, el, hearts: el.querySelector('.c-hearts'), wep: el.querySelector('.c-wep'), keys: el.querySelector('.c-keys'), cache: {} };
    });
    refreshHudKeys();
    $('hudStage').innerHTML = `<span class="hs-num">Stage ${G.idx + 1}<i>/${D.stages.length}</i></span><b>${G.stage.emoji} ${esc(G.stage.name)}</b><small>${G.diff.emoji} ${G.diff.name}</small>`;
    $('topBar').innerHTML = ''; delete $('topBar').dataset.mode;
  }
  function refreshHudKeys() {
    hudEls.forEach(h => {
      const lp = localPlayers.find(l => l.id === h.p.id);
      h.keys.innerHTML = lp ? keyHint(lp, h.p) : '';
    });
  }
  function setH(h, key, el, v) { if (h.cache[key] !== v) { h.cache[key] = v; el.innerHTML = v; } }
  function updateHud() {
    hudEls.forEach(h => {
      const p = G.players.find(x => x.id === h.p.id) || h.p;
      let hearts = '';
      if (p.down) hearts = `<span class="downed">💫 ${G.players.length > 1 ? 'Fly to a friend! ' : ''}${Math.ceil(Math.max(0, p.downT))}s</span>`;
      else for (let i = 0; i < p.maxHearts; i++) hearts += `<i class="ht ${i < p.hearts ? 'on' : ''}"></i>`;
      setH(h, 'hearts', h.hearts, hearts);
      const wi = WEAPON_INFO[p.weapon] || WEAPON_INFO.basic;
      let pips = ''; for (let i = 1; i <= T.maxWeaponLevel; i++) pips += `<i class="${i <= p.level ? 'on' : ''}"></i>`;
      setH(h, 'wep', h.wep, `<span class="w-ic">${wi[0]}</span> ${wi[1]} <span class="pips">${pips}</span>${p.drones ? ' <span class="w-x">' + '🛸'.repeat(p.drones) + '</span>' : ''}${p.shield > 0 ? ' <span class="w-x">🫧</span>' : ''}${p.formation ? ' <span class="w-x">🤝</span>' : ''}`);
      h.el.classList.toggle('down', !!p.down);
    });
    const st = hudEls[0] ? hudEls[0].cache : {};
    const sc = fmt(G.score), co = fmt(G.coins), bo = G.bombs;
    if (st.sc !== sc) { st.sc = sc; $('hudScore').textContent = sc; }
    if (st.co !== co) { st.co = co; $('hudCoins').textContent = `🪙 ${co}`; }
    if (st.bo !== bo) { st.bo = bo; $('hudBombs').innerHTML = `💥 <b>${bo}</b> <small>Star Burst${bo === 1 ? '' : 's'}</small>`; }
    updateTopBar();
  }
  // progress along the stage (wave dots, boss crown) or the boss health bar, above the field
  function updateTopBar() {
    const el = $('topBar'), B = G.boss, t = performance.now() / 1000;
    const bossMode = B && B.state !== 'gone' && B.state !== 'enter';
    const mode = bossMode ? 'boss' : (G.phase === 'play' || G.phase === 'intro' || G.phase === 'bossWarn') ? 'prog' : 'none';
    if (el.dataset.mode !== mode) {
      el.dataset.mode = mode;
      if (mode === 'boss') {
        const def = D.bosses[G.stage.boss];
        el.innerHTML = `<div class="tb-boss"><div class="tb-head"><b>👑 ${esc(def.name)}</b><span class="tb-phase"></span></div>
          <div class="tb-track"><i class="tb-fill"></i><i class="tb-ghost"></i>${def.phases.filter(ph => ph.until > 0).map(ph => `<s style="left:${ph.until * 100}%"></s>`).join('')}</div></div>`;
      } else if (mode === 'prog') {
        el.innerHTML = `<div class="tb-prog"><div class="tb-track"><i class="tb-fill"></i><s class="tb-red" style="left:${clamp(1 - 5 / G.stage.bossAt, 0, 1) * 100}%"></s>
          ${(G.stage.events || []).filter(ev => ev.event === 'wave').map(ev => `<u data-f="${clamp(ev.at / G.stage.bossAt, 0, 1)}" style="left:${clamp(ev.at / G.stage.bossAt, 0, 1) * 100}%"></u>`).join('')}
          <em class="tb-plane">✈️</em></div><span class="tb-crown">👑</span></div>`;
      } else el.innerHTML = '';
    }
    if (mode === 'boss') {
      const def = D.bosses[G.stage.boss], pct = clamp(B.hp / B.maxHp, 0, 1);
      el.querySelector('.tb-fill').style.width = (pct * 100).toFixed(1) + '%';
      const gh = el.querySelector('.tb-ghost'); const gw = parseFloat(gh.style.width || '100');
      gh.style.width = Math.max(pct * 100, gw - .4).toFixed(1) + '%';
      setTxt(el.querySelector('.tb-phase'), `Phase ${B.phase + 1}/${def.phases.length}`);
      el.classList.toggle('hurt', B.flash > 0);
    } else if (mode === 'prog') {
      const f = clamp(G.progress, 0, 1);
      el.querySelector('.tb-fill').style.width = (f * 100).toFixed(1) + '%';
      el.querySelector('.tb-plane').style.left = (f * 100).toFixed(1) + '%';
      el.querySelectorAll('u').forEach(u => u.classList.toggle('on', f >= +u.dataset.f));
      el.classList.toggle('soon', f >= 1 - 5 / G.stage.bossAt);
    }
  }
  function setTxt(el, v) { if (el && el.textContent !== v) el.textContent = v; }

  let bannerTimer = null;
  function banner(text, kind) {
    const b = $('banner');
    b.textContent = text; b.className = 'banner show ' + kind;
    void b.offsetWidth;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.className = 'banner', kind === 'warn' ? 2600 : 2000);
  }

  // =================================================================== MAIN LOOP
  let lastT = performance.now(), acc = 0;
  const STEP = 1 / 120;
  function frame(now) {
    requestAnimationFrame(frame);
    runFrame(now);
  }
  function runFrame(now) {
    const dt = clamp((now - lastT) / 1000, 0, .05); lastT = Math.max(lastT, now);
    if (!G || $('game').hidden) return;
    pollInputs(dt);
    if (isAuth()) simulate(dt, now);
    else interpolate(now);
    draw(now, G.paused ? 0 : dt);
    updateHud();
    if (perf.on) perf.tick(now);
  }
  function simulate(dt, now, maxSteps = 8) {
    acc += dt; let n = 0;
    while (acc >= STEP && n < maxSteps) { step(STEP); acc -= STEP; n++; }
    if (n === maxSteps) acc = 0;
    if (role() === 'host' && now - lastSnap > 50) { lastSnap = now; sendSnapshot(); }
  }
  // Browsers stop animation frames in background tabs. An online host keeps the game going
  // for everyone else on a timer while its tab is hidden.
  let lastHidden = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (document.hidden && G && role() === 'host' && !$('game').hidden) simulate(Math.min(1.5, (now - lastHidden) / 1000), now, 180);
    lastHidden = now;
    // a client in a background tab still has to digest snapshots (or they pile up)
    if (document.hidden && G && role() === 'client') interpolate(now);
  }, 50);
  const perf = { on: false, frames: 0, t0: 0, fps: 0, tick(now) { this.frames++; if (now - this.t0 > 1000) { this.fps = this.frames * 1000 / (now - this.t0); this.frames = 0; this.t0 = now; } } };

  // =================================================================== SCREENS: intro, clear, hangar, results
  function showScreen(name) {
    ['setup', 'game'].forEach(s => $(s).hidden = s !== name);
    document.body.classList.toggle('flying', name === 'game');
    if (name === 'setup' && window.Sky3D && Sky3D.ok) Sky3D.reset();
    if (name === 'setup') ['results', 'pause', 'clear', 'hangar', 'intro'].forEach(id => $(id).hidden = true);
  }

  let introTimer = null;
  function showIntro() {
    const S = G.stage, boss = D.bosses[S.boss];
    const el = $('intro');
    el.innerHTML = `
      <div class="intro-card uk-panel" style="--s0:${S.theme.sky[0]}; --s1:${S.theme.sky[1]}">
        <div class="ic-stage">Stage ${G.idx + 1} of ${D.stages.length}</div>
        <div class="ic-emoji">${S.emoji}</div>
        <h2 class="uk-title">${esc(S.name)}</h2>
        <div class="uk-rainbow-rule"></div>
        <p>${esc(S.blurb)}</p>
        <div class="ic-boss"><span class="ic-bossimg"></span><span><small>Boss</small><b>${esc(boss.name)}</b><em>${esc(boss.title || '')}</em></span></div>
        <div class="ic-tip">${tipFor()}</div>
      </div>`;
    el.querySelector('.ic-bossimg').appendChild(window.Sky3D && Sky3D.ok && Sky3D.bossImage ? Sky3D.bossImage(boss.look, boss.color, 84) : SP.bossThumb(boss.look, boss.color, 70));
    el.hidden = false;
    el.classList.remove('out'); void el.offsetWidth;
    if (window.gsap) {
      const c = el.querySelector('.intro-card');
      gsap.fromTo(c, { y: 60, scale: .85, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: .6, ease: 'back.out(1.6)' });
      UIKit.stagger(c.querySelectorAll('.ic-emoji, h2, p, .ic-boss, .ic-tip'), { delay: .15, each: .07 });
    }
    FX.play('whoosh');
    clearTimeout(introTimer);
    introTimer = setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.hidden = true; }, 500); }, 2900);
  }
  const TIPS = [
    '🤝 Fly close to a teammate for a <b>formation boost</b>: faster shooting!',
    '💫 If a friend gets popped, fly into their ring to <b>rescue</b> them!',
    '💥 Press your <b>Star Burst</b> key to clear all the bullets on screen.',
    '⚡ Grab the same weapon twice to make it <b>stronger</b>.',
    '🪙 Coins are for the <b>hangar shop</b> between stages.',
    '👀 Bosses show a <b>!</b> and warning lanes before they attack.',
    '🫧 A bubble shield saves you from one hit.',
    '🚀 A <b>red lane</b> means a rocket will zoom down it: just step to the side!',
    '🎈 Just before the boss, a <b>gift balloon</b> floats in. Grab it!',
  ];
  function tipFor() { return TIPS[(G.idx + G.cfg.seed) % TIPS.length]; }

  function showClear(d) {
    if (isAuth() || true) applyClearProgress(d);
    const el = $('clear');
    const names = ['Stage cleared', `Few bumps (${D.medals.fewHitsPerPlayer * G.players.length} hits or less)`, `Coin catcher (${Math.round(D.medals.coinShare * 100)}% of coins)`];
    el.innerHTML = `
      <div class="ov-card clear-card uk-panel">
        <div class="ov-kicker">Stage ${d.idx + 1} cleared</div>
        <h2 class="uk-title">${esc(G.stage.name)}</h2>
        <div class="uk-rainbow-rule"></div>
        <div class="stars">${d.stars.map((s, i) => `<span class="star ${s ? 'on' : ''}" style="animation-delay:${.3 + i * .35}s" title="${esc(names[i])}">⭐</span>`).join('')}</div>
        <div class="star-names">${d.stars.map((s, i) => `<span class="${s ? 'on' : ''}">${s ? '✔' : '○'} ${esc(names[i])}</span>`).join('')}</div>
        <div class="clear-stats">
          <div><small>Stage score</small><b data-count="${d.score}">0</b></div>
          <div><small>Coins grabbed</small><b>🪙 <span data-count="${d.coinsGot}">0</span></b></div>
          <div><small>Best combo</small><b>🔥 <span data-count="${d.combo}">0</span></b></div>
          <div><small>Team score</small><b data-count="${d.total}">0</b></div>
        </div>
        ${d.last ? '<p class="win-line">🏆 You beat the last boss! The sky is safe!</p>' : ''}
        ${newUnlocksHtml(d)}
        <div class="ov-btns" id="clearBtns">
          ${isAuth() ? (d.last ? '<button class="uk-btn primary xl shine" data-act="results">🏆 See the awards!</button>' : '<button class="uk-btn primary xl shine" data-act="hangar">🛠️ To the hangar!</button>') : '<p class="wait">⏳ The host will continue…</p>'}
        </div>
      </div>`;
    UIKit.openModal(el);
    el.querySelectorAll('[data-count]').forEach((b, i) => UIKit.countUp(b, +b.dataset.count, { duration: 1.1, delay: .4 + i * .1, format: fmt }));
    FX.confetti(d.last ? 5000 : 2200);
    setTimeout(() => FX.play('win'), 300);
    const b = el.querySelector('[data-act]');
    if (b) b.onclick = () => { FX.play('click'); if (b.dataset.act === 'hangar') hostOpenHangar(); else hostFinishRun(true); };
  }
  function newUnlocksHtml(d) {
    const planes = D.planes.filter(p => p.unlock && p.unlock.clear === d.sid);
    const next = D.stages[d.idx + 1];
    const out = [];
    planes.forEach(p => out.push(`✈️ New plane: <b>${esc(p.name)}</b>`));
    if (next) out.push(`${next.emoji} Stage unlocked: <b>${esc(next.name)}</b>`);
    return out.length ? `<div class="unlocks">${out.map(x => `<span>${x}</span>`).join('')}</div>` : '';
  }

  // ------------------------------------------------------------------ hangar
  function showHangar() {
    $('clear').hidden = true; $('pause').hidden = true;
    if (G) G.paused = false;
    $('hangar').hidden = false; delete $('hangar').dataset.shown;
    renderHangar();
  }
  function renderHangar() {
    if (!RUN || $('hangar').hidden) return;
    const el = $('hangar');
    const next = D.stages[RUN.stageIdx], boss = D.bosses[next.boss];
    const canPilot = p => p.device === myId() || (isAuth() && p.robot);
    const coins = RUN.coins;
    const scroll = el.querySelector('.hangar-card') ? el.querySelector('.hangar-card').scrollTop : 0;
    el.innerHTML = `
      <div class="hangar-card uk-panel">
        <div class="hg-head">
          <div><span class="kicker">Between stages</span><h2 class="uk-title">The Hangar</h2><p>Spend the team's coins on upgrades. Upgrades last this whole adventure; planes, paint and trails are yours forever!</p></div>
          <div class="hg-coins"><span class="coin3d">🪙</span><b>${fmt(coins)}</b><small>team coins</small></div>
        </div>
        <div class="hg-next" style="--s0:${next.theme.sky[0]}; --s1:${next.theme.sky[1]}">
          <span class="hg-next-emoji">${next.emoji}</span>
          <div><small>Next up · Stage ${RUN.stageIdx + 1}</small><b>${esc(next.name)}</b><span>Boss: ${esc(boss.name)}</span></div>
          <div class="hg-team">${teamShopHtml()}</div>
        </div>
        <div class="hg-pilots">${RUN.order.map(id => pilotShopHtml(RUN.pilots[id], canPilot(RUN.pilots[id]), coins)).join('')}</div>
        <div class="ov-btns">
          ${isAuth() ? `<button class="uk-btn primary xl shine" data-go>Fly to ${esc(next.name)} <b class="arrow">›</b></button><button class="uk-btn ghost" data-end>🏁 End adventure &amp; see awards</button>` : '<p class="wait">⏳ Shop for your plane! The host starts the next stage.</p>'}
        </div>
      </div>`;
    el.querySelector('.hangar-card').scrollTop = scroll;
    el.querySelectorAll('.hg-pilot').forEach(card => {
      const pid = card.dataset.pid;
      card.querySelectorAll('canvas[data-thumb]').forEach(() => {});
      const p = RUN.pilots[pid];
      card.querySelectorAll('[data-plane-thumb]').forEach(slot => {
        const pl = planeById(slot.dataset.planeThumb);
        slot.prepend(planeImg(pl.shape, p.color, p.skin, 48));
      });
      const pv = card.querySelector('.hp-preview');
      if (pv) { const pl = planeById(p.plane); pv.appendChild(window.Sky3D && Sky3D.ok ? Sky3D.livePlane({ shape: pl.shape, color: p.color, skin: p.skin }, 150) : SP.planeThumb(pl.shape, p.color, p.skin, 120)); }
    });
    el.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { FX.play('click'); Net.send({ t: 'buy', pid: b.dataset.pid, item: b.dataset.buy }); });
    el.querySelectorAll('[data-look]').forEach(b => b.onclick = () => {
      FX.play('click');
      const [what, id] = b.dataset.look.split(':');
      Net.send({ t: 'look', pid: b.dataset.pid, what, id });
      // remember the choice on this computer for next time
      const lp = localPlayers.find(l => l.id === b.dataset.pid);
      if (lp) { const pr = pilotPref(lp.slot); pr[what] = id; savePrefs(); }
    });
    if (!el.dataset.shown) { el.dataset.shown = '1'; UIKit.stagger(el.querySelectorAll('.hg-head, .hg-next, .hg-pilot'), { each: .07 }); }
    const go = el.querySelector('[data-go]');
    if (go) go.onclick = () => { FX.play('whoosh'); $('hangar').hidden = true; hostStartStage(RUN.stageIdx); };
    const end = el.querySelector('[data-end]');
    if (end) end.onclick = () => { FX.play('click'); hostFinishRun(false); };
  }
  function teamShopHtml() {
    const item = D.shop.find(s => s.per === 'team');
    if (!item) return '';
    const c = item.cost[RUN.bombBuys];
    return `<button class="shop-btn team" data-buy="${item.id}" data-pid="" ${c == null || RUN.coins < c ? 'disabled' : ''}>
      <span>${item.icon} ${esc(item.name)} <small>${esc(item.desc)}</small></span>
      <span class="sb-lvl">${RUN.bombsNext ? '+' + RUN.bombsNext + ' ready' : ''}</span>
      <b>${c == null ? 'MAX' : '🪙 ' + c}</b></button>`;
  }
  function pilotShopHtml(p, mine, coins) {
    const dis = c => !mine || c == null || coins < c ? 'disabled' : '';
    const ups = D.shop.filter(s => s.per !== 'team').map(s => {
      const lvl = p.up[s.id] || 0, c = s.cost[lvl];
      let pips = ''; for (let i = 0; i < s.cost.length; i++) pips += `<i class="${i < lvl ? 'on' : ''}"></i>`;
      return `<button class="shop-btn" data-buy="${s.id}" data-pid="${p.id}" ${dis(c)} title="${esc(s.desc)}">
        <span>${s.icon} ${esc(s.name)}</span><span class="pips">${pips}</span><b>${c == null ? 'MAX' : '🪙 ' + c}</b></button>`;
    }).join('');
    const planes = D.planes.map(pl => {
      const owned = RUN.owned.planes.includes(pl.id), sel = p.plane === pl.id;
      const price = pl.unlock && pl.unlock.price;
      const label = owned ? esc(pl.name) : `🔒 🪙 ${price}`;
      return `<button class="look-btn ${sel ? 'sel' : ''} ${owned ? '' : 'locked'}" data-look="plane:${pl.id}" data-pid="${p.id}" data-plane-thumb="${pl.id}" title="${esc(pl.blurb)}" ${!mine || (!owned && (price == null || coins < price)) ? 'disabled' : ''}><small>${label}</small></button>`;
    }).join('');
    const looks = (what, list) => list.map(it => {
      const owned = RUN.owned[what + 's'].includes(it.id), sel = p[what] === it.id;
      return `<button class="look-chip ${sel ? 'sel' : ''} ${owned ? '' : 'locked'}" data-look="${what}:${it.id}" data-pid="${p.id}" ${!mine || (!owned && coins < it.price) ? 'disabled' : ''}>${what === 'trail' ? it.emoji + ' ' : skinDot(it.id, p.color)}${esc(it.name)}${owned ? '' : ` <b>🪙${it.price}</b>`}</button>`;
    }).join('');
    const pl = planeById(p.plane);
    return `<div class="hg-pilot" data-pid="${p.id}" style="--pc:${p.color}">
      <div class="hp-head"><span class="uk-badge" style="--c:${p.color}">${p.avatar}</span><b>${esc(p.name)}</b>
        ${mine ? '' : `<small class="other">${p.robot ? '🤖 robot' : '📡 on another computer'}</small>`}</div>
      <div class="hp-show"><div class="hp-preview"></div><div class="hp-plane"><b>${esc(pl.name)}</b><small>${esc(pl.blurb)}</small></div></div>
      <div class="hp-planes">${planes}</div>
      <div class="hp-ups">${ups}</div>
      <details class="hp-looks"><summary>🎨 Paint &amp; trail</summary>
        <div class="chips">${looks('skin', D.skins)}</div>
        <div class="chips">${looks('trail', D.trails)}</div>
      </details>
    </div>`;
  }
  function skinDot(id, color) {
    const bg = { plain: color, stripes: `repeating-linear-gradient(90deg, ${color} 0 4px, #fff 4px 6px)`, dots: `radial-gradient(#fff 30%, ${color} 32%) 0 0/6px 6px`,
      checker: `conic-gradient(#23304a55 25%, ${color} 0 50%, #23304a55 0 75%, ${color} 0) 0 0/8px 8px`, zigzag: `linear-gradient(135deg, ${color} 40%, #ffe066 40% 60%, ${color} 60%)`,
      gold: 'linear-gradient(135deg,#fff3a8,#ffcf3d,#e0a400)', rainbow: 'linear-gradient(90deg,#ff5d73,#ffd23f,#2ecc71,#3fa7ff,#a66bff)' }[id] || color;
    return `<i class="dot" style="background:${bg}"></i>`;
  }

  // ------------------------------------------------------------------ results
  function showResults(d) {
    if (G) G.paused = false;
    ['clear', 'hangar', 'pause', 'intro'].forEach(id => $(id).hidden = true);
    showScreen('game');
    if (G) G.phase = 'clear';
    const awardOf = id => id === 'robot' ? { icon: '🤖', title: 'Robot Buddy', desc: 'Beep boop, great teamwork!' } : D.awards.find(a => a.id === id);
    const el = $('results');
    // podium: who helped the team most (pops, boss damage, rescues, coins); everybody still gets awards
    const rank = d.list.map(r => ({ r, v: r.st.pops * 10 + r.st.bossDmg + r.st.revives * 60 + r.st.coins * 2 })).sort((a, b) => b.v - a.v);
    el.innerHTML = `
      <div class="results-card uk-panel">
        <span class="kicker">${d.won ? 'Adventure complete' : 'Adventure over'}</span>
        <h1 class="uk-title">${d.won ? 'The sky is <span class="rainbow">safe!</span>' : 'What an <span class="rainbow">adventure!</span>'}</h1>
        <p class="result-sub">${d.won ? 'You beat every boss together. Amazing teamwork!' : 'Great flying, team! Come back and go even further.'}</p>
        <div class="res-top">
          <div class="team-total"><small>Team score</small><b data-count="${d.score}">0</b><span>🪙 ${fmt(d.coins)} coins in the bank</span>
            <div class="stage-row">${d.stages.map(s => { const st = D.stages.find(x => x.id === s.id); return `<span class="stage-pill">${st.emoji} ${esc(st.name)} <b>${'★'.repeat(s.stars)}<i>${'★'.repeat(3 - s.stars)}</i></b></span>`; }).join('') || '<span class="stage-pill">Keep practising! 💪</span>'}</div>
          </div>
          <div id="resPodium" class="res-podium"></div>
        </div>
        <div class="result-list n${d.list.length}">${d.list.map((r, i) => `
          <div class="rcard" style="--pc:${r.color}">
            <span class="uk-badge r-av" style="--c:${r.color}">${r.avatar}</span>
            <div class="r-main">
              <div class="r-name">${esc(r.name)}</div>
              <div class="awards">${r.awards.map(id => { const a = awardOf(id); return a ? `<span class="award"><i>${a.icon}</i><span><b>${a.title}</b><small>${a.desc}</small></span></span>` : ''; }).join('')}</div>
            </div>
            <div class="r-stats"><span title="Pops">🎯 ${r.st.pops}</span><span title="Coins">🪙 ${r.st.coins}</span><span title="Rescues">🚑 ${r.st.revives}</span></div>
          </div>`).join('')}</div>
        <div class="ov-btns">
          ${isAuth() ? '<button class="uk-btn primary lg shine" data-again>🔁 New adventure</button><button class="uk-btn blue lg" data-setup>⚙️ Change setup</button>' : '<p class="wait">⏳ The host can start a new adventure…</p>'}
          <a class="uk-btn ghost lg" href="../../">🎮 All games</a>
        </div>
      </div>`;
    el.hidden = false;
    UIKit.openModal(el);
    UIKit.podium(el.querySelector('#resPodium'), rank.slice(0, 3).map((x, i) => ({ place: i + 1, name: x.r.name, avatar: x.r.avatar, color: x.r.color, sub: `🎯 ${x.r.st.pops} pops` })));
    el.querySelectorAll('[data-count]').forEach(b => UIKit.countUp(b, +b.dataset.count, { duration: 1.4, delay: .3, format: fmt }));
    UIKit.stagger(el.querySelectorAll('.rcard'), { delay: 1.2, each: .12 });
    FX.play('win'); FX.confetti(4500);
    const again = el.querySelector('[data-again]');
    if (again) again.onclick = () => { FX.play('click'); el.hidden = true; hostNewRun(); };
    const setup = el.querySelector('[data-setup]');
    if (setup) setup.onclick = leave;
  }

  // =================================================================== GRAPHICS: High or Medium
  // Switching only changes cheap settings in world3d.js (and every shader is compiled before play), but
  // the player still sees a clear "Applying graphics…" note that is painted before the work starts and
  // stays until a frame with the new settings has been drawn. The picker is on the setup screen and in
  // the pause menu (the game is paused there). It only changes how this computer draws: online friends
  // are not affected.
  const GFX_LEVELS = ['high', 'medium'], gfxLabel = v => v === 'high' ? 'High' : 'Medium';
  let gfxBusy = false, gfxNext = null;
  const twoFrames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  async function applyGraphics(v) {
    if (gfxBusy) { gfxNext = v; return; }
    if (!window.Sky3D || Sky3D.quality().level === v) return;
    gfxBusy = true; FX.play('click');
    const el = $('gfxBusy'); el.hidden = false; requestAnimationFrame(() => el.classList.add('on'));
    await twoFrames();
    const t0 = performance.now();
    const call = Sky3D.setQuality(v);
    await twoFrames();
    const took = performance.now() - t0;
    window.__sky.lastGfxSwitch = { call: Math.round(call), total: Math.round(took) };
    setTimeout(() => {
      el.classList.remove('on');
      setTimeout(() => {
        el.hidden = true; gfxBusy = false;
        if (gfxNext && gfxNext !== Sky3D.quality().level) applyGraphics(gfxNext);
        gfxNext = null;
      }, 220);
    }, Math.max(0, 380 - took));
    document.querySelectorAll('#qualityPicker, #pauseQuality').forEach(box => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent.trim() === gfxLabel(v)))));
  }

  // =================================================================== SETUP SCREEN
  let lobbyMode = 'local';
  // a plane picture: 3D when the 3D view is available, else the flat sprite
  function planeImg(shape, color, skin, px) {
    return window.Sky3D && Sky3D.ok ? Sky3D.planeImage({ shape, color, skin }, px) : SP.planeThumb(shape, color, skin, px);
  }
  function renderPilots() {
    const box = $('pilots');
    const players = Family.loadPlayers();
    const slots = activeSlots();
    box.innerHTML = '';
    slots.forEach((slot, i) => {
      const p = players[slot], pr = pilotPref(slot);
      const layouts = slots.length === 1 ? [0, 1] : [i % D.controls.length];
      const card = document.createElement('div');
      card.className = 'pilot-card'; card.style.setProperty('--pc', p.color);
      const keysHtml = layouts.map(li => {
        const L = D.controls[li];
        return `<div class="keypad"><span></span><span class="uk-kbd">${L.show.up}</span><span></span><span class="uk-kbd">${L.show.left}</span><span class="uk-kbd">${L.show.down}</span><span class="uk-kbd">${L.show.right}</span></div>`;
      }).join('<span class="or">or</span>');
      const L0 = D.controls[layouts[0]];
      card.innerHTML = `
        <div class="g-head"><span class="uk-badge" style="--c:${p.color}">${p.avatar}</span><b>${esc(p.name)}</b></div>
        <div class="g-show"><div class="g-hero"></div><div class="g-plane-info"></div></div>
        <div class="g-planes"></div>
        <div class="g-keys">${keysHtml}<div class="g-extra"><span><span class="uk-kbd">${esc(L0.show.fire)}</span> fire</span><span><span class="uk-kbd">${esc(L0.show.bomb)}</span> Star Burst</span></div></div>
        <div class="g-toggles">
          <button class="uk-toggle" aria-pressed="${!!pr.autoFire}" data-tog="autoFire"><span class="knob"></span>${pr.autoFire ? 'Auto-fire: just fly!' : 'Auto-fire off: hold ' + esc(L0.show.fire)}</button>
          <button class="uk-toggle" aria-pressed="${!!pr.mouse}" data-tog="mouse"><span class="knob"></span>Fly with the mouse</button>
        </div>`;
      const grid = card.querySelector('.g-planes');
      D.planes.forEach(pl => {
        const ok = planeUnlocked(pl);
        const b = document.createElement('button');
        b.className = 'plane-btn' + (pl.id === pr.plane ? ' sel' : '') + (ok ? '' : ' locked');
        b.title = ok ? `${pl.name}: ${pl.blurb}` : `Locked: clear ${D.stages.find(s => s.id === pl.unlock.clear).name} or buy it in the hangar`;
        b.appendChild(planeImg(pl.shape, ok ? p.color : '#8a93b0', ok ? pr.skin : 'plain', 56));
        const nm = document.createElement('small'); nm.textContent = ok ? pl.name : '🔒'; b.appendChild(nm);
        b.onclick = () => { if (!ok) { FX.toast(b.title); return; } pr.plane = pl.id; savePrefs(); FX.play('pop'); renderPilots(); };
        grid.appendChild(b);
      });
      const cur = planeById(pr.plane);
      card.querySelector('.g-plane-info').innerHTML = `<b>${esc(cur.name)}</b><span>${esc(cur.blurb)}</span>`;
      card.querySelector('.g-hero').appendChild(planeImg(cur.shape, p.color, pr.skin, 110));
      card.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => {
        const k = b.dataset.tog;
        pr[k] = !pr[k];
        if (k === 'mouse' && pr.mouse) slots.forEach(s => { if (s !== slot) pilotPref(s).mouse = false; });
        savePrefs(); FX.play('click'); renderPilots();
      });
      box.appendChild(card);
    });
    if (!slots.length) box.innerHTML = '<p class="hint">Pick who is playing above.</p>';
    renderDocSum();
  }

  function renderStagePicker() {
    const box = $('stagePicker');
    box.innerHTML = '';
    const open = unlockedStageCount();
    if (prefs.stage >= open) prefs.stage = open - 1;
    D.stages.forEach((s, i) => {
      const ok = i < open, best = progress.best[s.id];
      const b = document.createElement('button');
      b.className = 'uk-card stage-card' + (i === prefs.stage ? ' is-selected' : '') + (ok ? '' : ' locked');
      b.style.setProperty('--s0', s.theme.sky[0]); b.style.setProperty('--s1', s.theme.sky[1]);
      b.innerHTML = `<span class="sc-art"><span class="sc-num">${i + 1}</span><span class="sc-emoji">${ok ? s.emoji : '🔒'}</span></span>
        <span class="sc-txt"><b>${esc(s.name)}</b><small>${ok ? (best ? `<span class="sc-stars">${'★'.repeat(best.stars)}<i>${'★'.repeat(3 - best.stars)}</i></span> best ${fmt(best.score)}` : 'Not cleared yet') : 'Clear the stage before'}</small></span>`;
      b.onclick = () => { if (!ok) { FX.toast('🔒 Clear the stage before to unlock this one!'); return; } prefs.stage = i; savePrefs(); FX.play('click'); renderStagePicker(); renderDocSum(); };
      box.appendChild(b);
    });
  }

  function renderDifficulty() {
    const box = $('diffPicker');
    box.innerHTML = '';
    Object.entries(D.difficulties).forEach(([id, d]) => {
      const b = document.createElement('button');
      b.className = 'uk-card diff-card' + (prefs.difficulty === id ? ' is-selected' : '');
      b.innerHTML = `<span>${d.emoji}</span><b>${d.name}</b><small>${esc(d.blurb)}</small>`;
      b.onclick = () => { prefs.difficulty = id; savePrefs(); FX.play('click'); renderDifficulty(); };
      box.appendChild(b);
    });
    UIKit.seg($('buddyPicker'), [0, 1], prefs.buddy | 0, v => { prefs.buddy = v; savePrefs(); FX.play('click'); renderDocSum(); }, v => v ? '🤖 Bring Robo!' : 'No thanks');
    renderDocSum();
  }

  function renderProgressLine() {
    const stars = Object.values(progress.best).reduce((s, b) => s + (b.stars || 0), 0);
    const planes = D.planes.filter(p => planeUnlocked(p)).length;
    $('progressLine').innerHTML = `<span class="uk-chip" style="--c:#ffcf4a">🪙 <b>${fmt(progress.coins)}</b> team coins</span><span class="uk-chip" style="--c:#ffcc3d">★ <b>${stars}</b> / ${D.stages.length * 3} stars</span>
      <span class="uk-chip" style="--c:#7fd0ff">✈️ <b>${planes}</b> / ${D.planes.length} planes</span><span class="uk-chip" style="--c:#c0a2ff">🏆 best adventure <b>${fmt(progress.bestRun)}</b></span>${DEBUG ? '<span class="uk-chip dbg" style="--c:#ff8a3d">🐞 debug: 9 = invincible, 0 = skip to boss, - = hurt boss, = = clear stage</span>' : ''}`;
  }
  function renderDocSum() {
    const st = D.stages[prefs.stage] || D.stages[0], df = diffOf(prefs.difficulty), n = activeSlots().length;
    const el = $('dockSum'); if (!el) return;
    el.innerHTML = `<span class="ds-emoji">${st.emoji}</span><span><b>${esc(st.name)}</b><small>${df.emoji} ${esc(df.name)} · ${n} pilot${n === 1 ? '' : 's'}${prefs.buddy ? ' + 🤖 Robo' : ''}</small></span>`;
  }

  function syncStartButton() {
    if ($('setup').hidden) return;
    const btn = $('startBtn');
    const real = document.querySelector('#lobby [data-start]');
    let label = 'Take off!', dis = false;
    if (lobbyMode === 'join') { label = Net.role === 'client' ? '⏳ Waiting for the host to start…' : '🔗 Join a room first (above)'; dis = true; }
    else if (!real) { label = '🌐 Create a room first (above)'; dis = true; }
    else dis = real.disabled;
    if (btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = `<span>${label}</span>` + (dis ? '' : ' <b class="arrow">›</b>'); }
    btn.disabled = dis;
  }

  function initSetup() {
    renderStagePicker();
    renderDifficulty();
    renderProgressLine();
    // a little parade of enemies and bosses for the title screen
    const parade = $('parade');
    const fillParade = () => {
      parade.innerHTML = '';
      ['buzz', 'bee', 'puff', 'blob', 'bolt', 'rocket', 'gumdrop', 'turret', 'beep', 'blimp'].forEach(id => { const e = D.enemies[id]; parade.appendChild(window.Sky3D && Sky3D.ok && Sky3D.enemyImage ? Sky3D.enemyImage(e.look, e.color, 54, e.emoji) : SP.enemyThumb(e.look, e.color, 46, e.emoji)); });
    };
    fillParade();
    const qualityPicker = id => window.Sky3D && Sky3D.ok && UIKit.seg($(id), GFX_LEVELS, Sky3D.quality().level, applyGraphics, gfxLabel);
    // the 3D module loads after this script: redraw the pictures in 3D once it is there
    const on3D = () => {
      if (!window.Sky3D || !Sky3D.ok) { $('noGL').hidden = false; $('qualityPicker').closest('.opt').hidden = true; $('pauseQuality').closest('.ov-opt').hidden = true; return; }
      fillParade(); renderPilots(); qualityPicker('qualityPicker');
    };
    if (window.Sky3D) on3D(); else { window.addEventListener('sky3d', on3D, { once: true }); setTimeout(() => { if (!window.Sky3D) $('noGL').hidden = false; }, 5000); }
    $('pauseBtn').addEventListener('click', () => qualityPicker('pauseQuality'));
    window.addEventListener('keydown', e => { if (e.code === 'Escape') setTimeout(() => qualityPicker('pauseQuality'), 0); });
    Lobby.mount($('lobby'), {
      gameId: 'sky-shooter', min: 1, max: 4,
      getSettings: () => ({ difficulty: prefs.difficulty, stage: prefs.stage, buddy: prefs.buddy | 0 }),
      onModeChange: mode => { lobbyMode = mode; $('gameSettings').hidden = mode === 'join'; setTimeout(renderPilots, 0); },
      onStart: ({ players, settings, mode }) => {
        FX.play('whoosh');
        session = { players, settings: { ...settings }, mode };
        if (isAuth()) hostNewRun();
        else { showScreen('game'); $('banner').textContent = ''; }
      },
    });
    const lob = $('lobby');
    ['click', 'change'].forEach(ev => lob.addEventListener(ev, () => setTimeout(renderPilots, 30)));
    renderPilots();
    $('startBtn').onclick = () => {
      const real = document.querySelector('#lobby [data-start]');
      if (real && !real.disabled) real.click();
    };
    setInterval(syncStartButton, 250);
    syncStartButton();
  }

  // ------------------------------------------------------------------ buttons
  $('pauseBtn').onclick = () => togglePause();
  $('resumeBtn').onclick = () => requestPause(false);
  $('restartBtn').onclick = () => { if (isAuth() && RUN) { $('pause').hidden = true; hostStartStage(RUN.stageIdx); } };
  $('endBtn').onclick = () => { if (isAuth()) { $('pause').hidden = true; hostFinishRun(false); } };
  function leave() {
    if (RUN && isAuth()) { progress.coins = RUN.coins; saveProgress(); }
    if (window.Net && Net.role !== 'local') { Net.leave(); location.href = location.pathname + (DEBUG ? '?debug=1' : ''); return; }
    G = null; RUN = null; showScreen('setup'); renderPilots(); renderStagePicker(); renderProgressLine();
  }
  $('quitBtn').onclick = leave;

  if (window.Net) {
    Net.on('message', onNetMessage);
    Net.on('peer-leave', dev => {
      if (!isAuth()) return;
      const names = [];
      if (RUN) Object.values(RUN.pilots).forEach(p => { if (p.human && p.device === dev && !p.robot) { p.robot = true; names.push(p.name); } });
      if (G) G.players.forEach(p => { if (p.human && p.device === dev) p.robot = true; });
      names.forEach(name => G ? emit('left', { name }) : FX.toast(`📡 ${name} lost connection: a robot co-pilot 🤖 is flying for them`));
      if (!$('hangar').hidden) { if (window.Net) Net.broadcast({ t: 'hangar', run: RUN }); renderHangar(); }
    });
    Net.on('disconnected', () => { if (role() === 'client' && !$('game').hidden) $('lostConn').hidden = false; });
  }

  // =================================================================== DEBUG (only with ?debug=1)
  function debugKey(code) {
    if (code === 'Digit9') { G.god = !G.god; FX.toast(G.god ? '🐞 Invincible ON' : '🐞 Invincible OFF'); }
    else if (code === 'Digit0' && G.phase === 'play') { G.st = G.stage.bossAt; G.si = G.spawns.length; G.enemies.forEach(e => e.dead = true); FX.toast('🐞 Skipping to the boss'); }
    else if (code === 'Minus' && G.boss && bossHittable()) damageBoss(G.boss.maxHp * .25, G.players[0].id);
    else if (code === 'Equal' && G.phase !== 'clear') { G.enemies.forEach(e => e.dead = true); G.boss = null; G.bullets.length = 0; setPhase('clear'); }
  }
  // test hook for automated checks (harmless for players)
  window.__sky = {
    get G() { return G; }, get RUN() { return RUN; }, tick: now => runFrame(now), keys, inputs, progress, perf, CB, CS,
    debug: DEBUG ? { skip: () => debugKey('Digit0'), hurtBoss: f => G.boss && damageBoss(G.boss.maxHp * (f || .25), G.players[0].id), clear: () => debugKey('Equal'), god: on => { G.god = on; }, stage: i => hostStartStage(i), step,
      // jump to a stage time (seconds) and skip the waves before it
      at: sec => { if (G.phase === 'intro') setPhase('play'); G.st = sec; while (G.si < G.spawns.length && G.spawns[G.si].at < sec) G.si++; },
      spawn: (id, x) => spawnEnemy(id, (x != null ? x : .5) * FW, -30),
      // knock pilot i out of the sky (to test rescues)
      down: i => { const p = G.players[i || 0], god = G.god; G.god = false; while (p && !p.down) { p.inv = 0; p.shield = 0; hurtPlayer(p); } G.god = god; } } : null,
  };

  resize();
  FX.mountMuteButton();
  initSetup();
  requestAnimationFrame(frame);
})();
