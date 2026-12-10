/*
 * Rainbow Rally: game logic and screens.
 * Content and tuning numbers live in track-data.js. You rarely need to change this file.
 *
 * Files:  game.js     race rules, online play, keyboard/gamepad, setup + results screens
 *         track.js    the track shape (shared by the rules and the 3D world)
 *         world3d.js  the 3D world (Three.js): karts, road, scenery, effects, cameras
 *         hud.js      the in-race HUD (position, lap, item slot, minimap, name tags)
 *
 * Architecture (works the same for one shared keyboard and for online play):
 *   - The HOST (or the only computer, in local mode) runs the whole simulation.
 *   - Every device reads keys only for its own players and sends {t:'input'} to the host.
 *   - The host broadcasts snapshots ~20×/sec; clients interpolate and draw them.
 *   - Sounds and effects are "events": the host plays them and sends them along with snapshots.
 */
import { clamp, lerp, TAU, wrapAng, buildTrack, sampleAt, locate } from './track.js';
import * as World from './world3d.js';
import * as Hud from './hud.js';

  const D = window.RACE_DATA, T = D.tuning, BM = T.boostMeter;
  const $ = id => document.getElementById(id);
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const role = () => (window.Net ? Net.role : 'local');
  const isAuth = () => role() !== 'client';
  const myId = () => (window.Net ? Net.myId : 'local');
  const isMine = p => p.device === myId();
  const fmtTime = t => t == null ? '' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const ic = (n, cls) => UIKit.icon(n, cls);

  // ------------------------------------------------------------------ sounds
  const lastSound = {};
  function canSound(name, gap) {
    const now = performance.now();
    if (lastSound[name] && now - lastSound[name] < gap * 1000) return false;
    lastSound[name] = now; return true;
  }
  function sfx(name, gap = .08) { if (canSound(name, gap)) FX.play(name); }
  function tone(...a) { if (FX.isMuted()) return; try { FX.tone(...a); } catch (e) { /* no audio */ } }

  // a soft engine hum that follows the speed of the cars on this computer (and sighs on boost)
  const Engine = (() => {
    let ctx = null, o1, o2, f, g, on = false;
    function start() {
      if (on) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        o1 = ctx.createOscillator(); o2 = ctx.createOscillator(); f = ctx.createBiquadFilter(); g = ctx.createGain();
        o1.type = 'sawtooth'; o2.type = 'triangle'; o1.frequency.value = 50; o2.frequency.value = 100;
        f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 2; g.gain.value = 0;
        o1.connect(f); o2.connect(f); f.connect(g).connect(ctx.destination); o1.start(); o2.start(); on = true;
      } catch (e) { on = false; }
    }
    function set(speed, boost, live) {
      if (!on) return;
      const t = ctx.currentTime, k = clamp(Math.abs(speed) / T.maxSpeed, 0, 1.5);
      o1.frequency.setTargetAtTime(46 + k * 62 + boost * 16, t, .08);
      o2.frequency.setTargetAtTime(92 + k * 124 + boost * 30, t, .08);
      f.frequency.setTargetAtTime(380 + k * 900 + boost * 500, t, .1);
      g.gain.setTargetAtTime(live && !FX.isMuted() ? .018 + k * .02 : 0, t, .12);
    }
    function stop() { if (!on) return; try { g.gain.setTargetAtTime(0, ctx.currentTime, .05); const a = o1, b = o2; setTimeout(() => { a.stop(); b.stop(); }, 300); } catch (e) { /* ignore */ } on = false; }
    return { start, set, stop };
  })();

  // ------------------------------------------------------------------ saved preferences
  const PREF_KEY = 'rainbowRally.prefs.v1';
  const prefs = (() => {
    try { const p = JSON.parse(localStorage.getItem(PREF_KEY)); if (p && p.settings) return p; } catch (e) { /* ignore */ }
    return { settings: { track: D.tracks[0].id, laps: 3, bots: 0 }, riders: {} };
  })();
  if (!prefs.looks) prefs.looks = {};
  if (!D.tracks.some(t => t.id === prefs.settings.track)) prefs.settings.track = D.tracks[0].id;
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
  // the old toy rides (before the cars were rebuilt) map to the closest new car
  const OLD_RIDES = { racer: 'gt', sports: 'gt', coupe: 'gt', kart: 'roadster', vintage: 'roadster', superkart: 'super', future: 'super',
    bubble: 'rally', buggy: 'suv', monster: 'suv', truck: 'suv' };
  const knownRide = id => D.vehicles.some(v => v.id === id);
  function riderPref(slot) {
    const r = prefs.riders['s' + slot] || (prefs.riders['s' + slot] = {});
    if (!knownRide(r.vehicle) && knownRide(OLD_RIDES[r.vehicle])) r.vehicle = OLD_RIDES[r.vehicle];
    if (!knownRide(r.vehicle)) r.vehicle = D.vehicles[slot % D.vehicles.length].id;
    if (typeof r.autoGas !== 'boolean') r.autoGas = true;
    return r;
  }
  // garage style + camera, saved per player name (so it follows the player, not the seat)
  function lookPref(name) {
    const key = String(name || 'player').trim().toLowerCase();
    const l = prefs.looks[key] || (prefs.looks[key] = {});
    Object.assign(l, World.cleanLook(l));
    if (!D.tuning.view.cameras[l.cam]) l.cam = 'chase';
    return l;
  }
  const lookOnly = l => World.cleanLook(l);
  // roster slot index (0..3) of the n-th active player on this computer
  function activeSlots() { return Family.loadPlayers().map((p, i) => p.active ? i : -1).filter(i => i >= 0); }
  const vehicleById = id => D.vehicles.find(v => v.id === id) || D.vehicles[0];

  // the 3D world for the current race is built as soon as the models are loaded
  let worldBuilt = false;
  function buildWorldWhenReady() {
    const want = R;
    World.whenReady().then(() => {
      if (R !== want || worldBuilt) return;
      worldBuilt = World.buildRace(R);
      $('loading').hidden = true;
    }).catch(e => { console.error(e); $('loading').querySelector('p').textContent = 'Could not load the 3D models. Please reload the page.'; });
    if (!World.isReady()) $('loading').hidden = false;
  }

  // =================================================================== RACE STATE
  let R = null;            // the current race (same structure on host and clients)
  const inputs = {};       // host: playerId -> {u,d,l,r,s}
  const hostPrefs = {};    // host: playerId -> {vehicle, autoGas}
  let session = null;      // { players, settings, mode }

  function makeCar(meta, k, tr) {
    const row = Math.floor(k / 2), back = 70 + row * 74, lane = k % 2 ? 0.45 : -0.45;
    const p = sampleAt(tr, -back), off = lane * tr.hw;
    return {
      ...meta, k,
      x: p.x - p.ty * off, y: p.y + p.tx * off, a: Math.atan2(p.ty, p.tx), vx: 0, vy: 0, vf: 0,
      s: ((tr.L - back) % tr.L), idx: p.i, dist: -back, lat: off, steer: 0,
      spin: 0, spinVis: 0, boost: 0, shield: 0, ghost: 0, padCd: 0, slipCd: 0, bumpCd: 0,
      energy: BM.startEnergy, nitro: 0, fillK: 1, lastBn: null, botWait: 0,   // boost meter (see boostMeter in track-data.js)
      offroad: false, drifting: false, driftT: 0, wrongT: 0, stuckT: 0, rubber: 1,
      lapsDone: -1, lapStart: 0, lapTimes: [], finished: false, place: 0, finishTime: null, pos: k + 1, worstPos: k + 1,
      lane: (k % 3 - 1) * .6, seed: k * 1.7, skill: T.botSkill[k % T.botSkill.length], dropped: false,
      st: { coins: 0, boosts: 0, drift: 0, spins: 0, bananas: 0, items: 0, offroadT: 0, bumps: 0, catchups: 0 },
    };
  }

  function buildRace(cfg) {
    const def = D.tracks.find(t => t.id === cfg.track) || D.tracks[0];
    const tr = buildTrack(def);
    R = {
      cfg, def, track: tr, laps: cfg.laps, phase: 'countdown', cd: 3.6, t: 0, paused: false, client: role() === 'client',
      cars: cfg.cars.map((m, k) => makeCar(m, k, tr)), bananas: [], finishCount: 0, firstFinishT: null, endT: null,
      evq: [], snaps: [], lastCdShown: null, results: null,
    };
    Hud.reset();
    for (const id in inputs) delete inputs[id];
    worldBuilt = false; buildWorldWhenReady();
  }

  // ------------------------------------------------------------------ host: start a race
  function hostStartRace() {
    const s = session.settings;
    const humans = session.players.map(p => {
      const pr = hostPrefs[p.id] || {};
      return { id: p.id, name: p.name, avatar: p.avatar, color: p.color, device: p.device, human: true,
        vehicle: pr.vehicle || D.vehicles[0].id, autoGas: pr.autoGas !== false, look: lookOnly(pr.look) };
    });
    const botCount = clamp(s.bots | 0, 0, Math.max(0, 6 - humans.length));
    const botLooks = [['🤖', '#8c97b0', 'Robo'], ['👾', '#15c3c3', 'Beep'], ['🦾', '#ff8a3d', 'Bolt']];
    const bots = Array.from({ length: botCount }, (_, i) => ({
      id: 'bot' + i, name: botLooks[i][2], avatar: botLooks[i][0], color: botLooks[i][1], device: 'host', human: false,
      vehicle: D.vehicles[(i + 1) % D.vehicles.length].id, autoGas: true,
    }));
    const cfg = { track: s.track, laps: clamp(s.laps | 0, 1, 9), cars: [...humans, ...bots] };
    if (window.Net) Net.broadcast({ t: 'race', cfg });
    enterRace(cfg);
  }

  function enterRace(cfg) {
    buildRace(cfg);
    setupLocalControls();
    $('trackName').textContent = R.def.name;
    showScreen('game');
    $('pause').hidden = true; $('results').hidden = true;
    Engine.start();
    sendMyPrefs();
  }

  function sendMyPrefs() {
    if (!window.Net || !session) return;
    const p = {};
    localPlayers.forEach(lp => { p[lp.id] = { vehicle: lp.vehicle, autoGas: lp.autoGas, look: lp.look }; });
    Net.send({ t: 'prefs', prefs: p });
  }

  // ------------------------------------------------------------------ events (sounds & effects)
  function emit(k, d = {}) {
    onEvent(k, d);
    if (role() === 'host') R.evq.push([k, d]);
  }
  const carById = id => R && R.cars.find(c => c.id === id);

  function onEvent(k, d) {
    const c = d.id != null ? carById(d.id) : null;
    switch (k) {
      case 'cd':
        UIKit.countdownStep(String(d.n), { color: { 3: '#ff5a6e', 2: '#9a6bff', 1: '#3fb6ff' }[d.n] }); tone(440, .2, 'triangle', .14); break;
      case 'go':
        UIKit.countdownStep('GO!', { go: true }); tone(880, .5, 'triangle', .16); tone(1320, .5, 'sine', .07, .05); break;
      case 'coin':
        sfx('coin', .07); if (c) { Hud.float(c.id, '+1 coin', '#ffcc3d'); World.burst(d.x, d.y, ['#ffd84d', '#fff3a8'], 10); } break;
      case 'item': {
        const it = D.items.find(i => i.id === d.item);
        sfx('card', .1);
        if (c) Hud.itemGot(c.id, d.item);
        if (c && it) Hud.float(c.id, `${it.emoji} ${it.text}`, '#c4a6ff');
        World.burst(d.x, d.y, ['#ffffff', '#ffd84d', '#a77bff', '#3fb6ff'], 16, { z: 22 });
        if (d.item === 'banana') setTimeout(() => sfx('pop'), 150);
        break;
      }
      case 'boost':
        if (canSound('boost', .15)) tone(260, .4, 'triangle', .09, 0, 820);
        if (c && isMine(c) && c.human && canSound('whoosh', .5)) FX.play('whoosh');
        break;
      case 'nitro': {
        // the big boost from the meter: a rising "vrooom" + whoosh for your own car, a softer one for others
        const own = c && c.human && isMine(c);
        if (own || canSound('nitro', .4)) {
          const v = own ? 1 : .45;
          tone(150, .75, 'sawtooth', .05 * v, 0, 620); tone(300, .6, 'triangle', .07 * v, .04, 1250); tone(1250, .35, 'sine', .04 * v, .3, 1900);
          if (own) FX.play('whoosh');
        }
        if (c) { Hud.boosted(c.id); World.boostBurst(c); }
        break;
      }
      case 'ready':
        if (c) Hud.ready(c.id);
        if (c && c.human && isMine(c)) { tone(880, .14, 'triangle', .07); tone(1320, .22, 'triangle', .07, .1); Hud.float(c.id, '⚡ Boost ready!', '#ffd84d', true); }
        break;
      case 'drift':
        if (canSound('drift', .15)) tone(520, .25, 'square', .04, 0, 1040);
        if (c) Hud.float(c.id, '✨ Drift boost!', '#6fd0ff');
        break;
      case 'spin':
        if (canSound('spin', .12)) { tone(760, .4, 'sine', .11, 0, 190); tone(1000, .15, 'triangle', .05, .25, 1500); }
        if (c) Hud.float(c.id, `${d.e || ''} ${d.msg}`, '#ff7a8a');
        break;
      case 'shieldpop':
        sfx('pop'); if (c) Hud.float(c.id, '🫧 Pop! Saved!', '#6fd0ff'); break;
      case 'catchup':
        sfx('whoosh', .3); if (c) { Hud.float(c.id, '🚀 Catch up!', '#3ee08b'); if (c.human) FX.toast(`🚀 ${c.avatar} ${c.name}: catch up!`); }
        break;
      case 'reset':
        sfx('pop'); if (c) Hud.float(c.id, '🛟 Back on the road!', '#3ee08b'); break;
      case 'lap':
        if (c) Hud.float(c.id, d.final ? '🏁 Final lap!' : `Lap ${d.lap}!`, '#ffb36b');
        if (d.final && !R.saidFinal) { R.saidFinal = true; UIKit.bigMessage('FINAL LAP!', { color: '#ff5a6e', top: '24%' }); sfx('card'); } else sfx('buy', .3);
        break;
      case 'finish':
        if (c) {
          Hud.float(c.id, `${ord(d.place)}! 🎉`, '#ffcc3d');
          if (c.human) { FX.toast(`🏁 ${c.avatar} ${c.name} finished ${ord(d.place)}!`); FX.play('win'); if (d.place === 1) FX.confetti(1500); }
        }
        break;
      case 'bump':
        if (canSound('bump', .2)) tone(180, .08, 'triangle', .08, 0, 120); break;
      case 'left':
        FX.toast(`📡 ${d.name} lost connection, a robot is driving for them`); break;
      case 'results':
        showResults(d.list); break;
    }
  }

  // =================================================================== SIMULATION (host only)
  function topSpeed(c) {
    let m = T.maxSpeed * c.rubber;
    if (!c.human || c.robot) m *= c.skill;
    if (c.offroad) m *= c.boost > 0 ? .85 : T.offroadFactor;
    if (c.nitro > 0) m *= Math.max(BM.boostFactor, T.boostFactor);
    else if (c.boost > 0) m *= T.boostFactor;
    if (c.spin > 0) m *= T.spinSlow;
    if (c.finished) m *= .5;
    return m;
  }

  function autopilot(c) {
    const tr = R.track;
    const look = 95 + Math.max(0, c.vf) * .35;
    const p = sampleAt(tr, c.s + look);
    const lane = Math.sin(R.t * .25 + c.seed) * .5 * tr.hw;
    const tx = p.x - p.ty * lane, ty = p.y + p.tx * lane;
    const diff = wrapAng(Math.atan2(ty - c.y, tx - c.x) - c.a);
    return { u: true, d: Math.abs(diff) > 1.4 && c.vf > 160, l: false, r: false, s: clamp(diff * 2.4, -1, 1) };
  }

  function physics(c, inp, dt) {
    const tr = R.track;
    const racing = R.phase === 'race';
    if (c.spin > 0) { c.spin = Math.max(0, c.spin - dt); c.spinVis = (1 - c.spin / T.spinTime) * TAU * 2; if (c.spin === 0) c.spinVis = 0; }
    c.boost = Math.max(0, c.boost - dt); c.nitro = Math.max(0, c.nitro - dt); c.shield = Math.max(0, c.shield - dt); c.ghost = Math.max(0, c.ghost - dt);
    c.padCd -= dt; c.slipCd -= dt; c.bumpCd -= dt;

    let up = false, down = false, steerIn = 0, analog = false;
    if (racing && c.spin <= 0 && inp) {
      up = !!inp.u; down = !!inp.d;
      analog = !!inp.s;
      steerIn = analog ? clamp(inp.s, -1, 1) : (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
    }
    // Steering builds up smoothly while a key is held and eases back to straight on release,
    // so a quick tap only nudges the car. (Gamepad sticks and robots follow a bit faster.)
    if (steerIn * c.steer < 0 || Math.abs(steerIn) < Math.abs(c.steer)) {
      const tgt = steerIn * c.steer < 0 ? 0 : steerIn, r = T.steerReturn * dt;
      c.steer = clamp(tgt, c.steer - r, c.steer + r);
    } else {
      const r = (analog ? T.steerAnalogRate : 1 / T.steerRampTime) * dt;
      c.steer = clamp(steerIn, c.steer - r, c.steer + r);
    }
    const steerEff = c.steer * (.4 + .6 * Math.abs(c.steer));   // extra gentle for small amounts

    let fx = Math.cos(c.a), fy = Math.sin(c.a);
    let vf = c.vx * fx + c.vy * fy;
    const turnScale = clamp(Math.abs(vf) / T.turnFullSpeed, 0, 1) * (vf >= 0 ? 1 : -1);
    const speedFrac = clamp(Math.abs(vf) / T.maxSpeed, 0, 1.3);
    const turnRate = T.turnRate * Math.max(.4, 1 - (1 - T.turnRateTop) * speedFrac);   // calmer steering when fast
    const drifting = racing && c.spin <= 0 && Math.abs(c.steer) > .75 && vf > T.driftMinSpeed * T.maxSpeed;
    c.a = wrapAng(c.a + steerEff * turnRate * turnScale * (drifting ? T.driftTurn : 1) * dt);
    // Track assist: with no steer key held, gently point the car along the road.
    if (racing && steerIn === 0 && c.spin <= 0 && T.trackAssist > 0 && c.human && !c.robot && !c.finished && vf > 60) {
      const p = sampleAt(tr, c.s + 110 + vf * .15), lane = clamp(c.lat, -tr.hw * .6, tr.hw * .6);
      const diff = wrapAng(Math.atan2(p.y + p.tx * lane - c.y, p.x - p.ty * lane - c.x) - c.a);
      if (Math.abs(diff) < .9) c.a = wrapAng(c.a + diff * (1 - Math.exp(-T.trackAssist * dt)));
    }
    fx = Math.cos(c.a); fy = Math.sin(c.a);
    vf = c.vx * fx + c.vy * fy;
    let vl = -c.vx * fy + c.vy * fx;

    // holding a hard turn eases off the speed a little, so tight corners work without braking
    const maxS = topSpeed(c) * (1 - T.steerSlow * Math.abs(c.steer) * Math.min(1, speedFrac));
    const gas = racing && c.spin <= 0 && !down && (c.autoGas || up);
    if (gas) { if (vf < maxS) vf = Math.min(maxS, vf + T.accel * (c.nitro > 0 ? BM.boostAccel : c.boost > 0 ? 1.8 : 1) * dt); }
    else if (down && racing) { if (vf > 0) vf -= T.brake * dt; else vf = Math.max(-T.reverseMax, vf - T.reverseAccel * dt); }
    else vf *= Math.exp(-(c.spin > 0 ? 2.5 : T.coast) * dt);
    if (vf > maxS) vf = maxS + (vf - maxS) * Math.exp(-3 * dt);
    vl *= Math.exp(-(drifting ? T.driftGrip : T.grip) * dt);
    c.vx = fx * vf - fy * vl; c.vy = fy * vf + fx * vl; c.vf = vf;

    if (drifting) { c.driftT += dt; c.st.drift += dt; }
    else {
      if (c.driftT > T.driftBoostAfter) { c.boost = Math.max(c.boost, T.driftBoostTime); c.st.boosts++; emit('drift', { id: c.id }); }
      c.driftT = 0;
    }
    c.drifting = drifting;

    c.x += c.vx * dt; c.y += c.vy * dt;
    const loc = locate(tr, c.x, c.y, c.idx);
    c.idx = loc.i;
    let ds = loc.s - c.s;
    if (ds > tr.L / 2) ds -= tr.L; else if (ds < -tr.L / 2) ds += tr.L;
    c.s = loc.s; c.dist += ds; c.lat = loc.lat;
    c.offroad = Math.abs(loc.lat) > tr.hw;
    if (c.offroad && racing) c.st.offroadT += dt;
    // Candy-cane rails along both edges: the car slides along them and loses a little speed.
    const lim = tr.wall - T.railPad;
    if (Math.abs(loc.lat) > lim) {
      const sg = Math.sign(loc.lat), nx = -tr.TY[loc.i] * sg, ny = tr.TX[loc.i] * sg, over = Math.abs(loc.lat) - lim;
      c.x -= nx * over; c.y -= ny * over;
      c.lat = sg * lim;
      const vn = c.vx * nx + c.vy * ny;   // speed into the rail
      if (vn > 0) {
        const sp = Math.hypot(c.vx, c.vy) || 1;
        c.vx -= nx * vn * (1 + T.wallBounce); c.vy -= ny * vn * (1 + T.wallBounce);
        const keep = 1 - T.wallScrub * (vn / sp);   // glancing touch: tiny loss, head-on: bigger loss
        c.vx *= keep; c.vy *= keep;
        if (vn > 150 && racing) emit('bump');
      }
      const rub = Math.exp(-T.wallDrag * dt);
      c.vx *= rub; c.vy *= rub;
      // turn the nose along the rail so nobody gets stuck pushing into it
      const into = fx * nx + fy * ny;
      if (into > 0) {
        let tx = -ny, ty = nx;
        // slide the way the race goes, unless the car is clearly driving the wrong way
        const wrongWay = fx * tr.TX[loc.i] + fy * tr.TY[loc.i] < -.5;
        if (wrongWay ? fx * tx + fy * ty < 0 : tx * tr.TX[loc.i] + ty * tr.TY[loc.i] < 0) { tx = -tx; ty = -ty; }
        const diff = wrapAng(Math.atan2(ty, tx) - c.a);
        c.a = wrapAng(c.a + diff * (1 - Math.exp(-T.wallSteer * (.3 + into) * dt)));
      }
    }
    // safety net: never leave the map
    c.x = clamp(c.x, tr.minX + 40, tr.maxX - 40); c.y = clamp(c.y, tr.minY + 40, tr.maxY - 40);
    // wrong way & stuck helpers
    const dot = fx * tr.TX[loc.i] + fy * tr.TY[loc.i];
    c.wrongT = racing && dot < -.3 && Math.abs(vf) > 40 && !c.finished ? c.wrongT + dt : 0;
    if (racing && !c.finished && c.spin <= 0 && Math.abs(vf) < 30 && (gas || down)) {
      c.stuckT += dt;
      if (c.stuckT > T.stuckTime) { placeOnTrack(c, c.dist); emit('reset', { id: c.id }); }
    } else c.stuckT = 0;
  }

  function placeOnTrack(c, dist, lane = 0) {
    const tr = R.track, p = sampleAt(tr, dist), v = T.maxSpeed * .55, off = lane * tr.hw;
    c.x = p.x - p.ty * off; c.y = p.y + p.tx * off; c.a = Math.atan2(p.ty, p.tx); c.vx = p.tx * v; c.vy = p.ty * v; c.vf = v;
    c.dist = dist; c.s = ((dist % tr.L) + tr.L) % tr.L; c.idx = p.i; c.lat = off;
    c.ghost = 1.6; c.stuckT = 0; c.spin = 0; c.spinVis = 0; c.wrongT = 0;
  }

  // ------------------------------------------------------------------ boost meter
  function addEnergy(c, amount) {
    if (c.energy >= 1 || amount <= 0) return;
    c.energy = Math.min(1, c.energy + amount);
    if (c.energy >= 1) { c.botWait = lerp(BM.botWait[0], BM.botWait[1], Math.random()); emit('ready', { id: c.id }); }
  }
  // is the road ahead fairly straight? (robots save their boost for straights)
  function straightAhead(c) {
    const tr = R.track, a = sampleAt(tr, c.s + 60), b = sampleAt(tr, c.s + 360), d = sampleAt(tr, c.s + 700);
    return a.tx * b.tx + a.ty * b.ty > .95 && a.tx * d.tx + a.ty * d.ty > .82;
  }
  function boostMeter(c, inp, dt, auto) {
    if (R.phase !== 'race' || c.finished) return;
    // fill: a little all the time, more while drifting (longer and tighter drifts give more),
    // and faster for racers who are far behind (fillK, see rubberBand)
    if (c.nitro <= 0 && c.energy < 1) {
      let rate = BM.fillPerSec;
      if (c.drifting) {
        const tight = clamp((Math.abs(c.steer) - .75) / .25, 0, 1) * .5 + clamp((c.vf / T.maxSpeed - T.driftMinSpeed) / (1 - T.driftMinSpeed), 0, 1) * .5;
        const long = clamp(c.driftT / BM.driftLongTime, 0, 1);
        rate += BM.driftPerSec * (1 + BM.driftTight * tight) * (1 + BM.driftLong * long);
      }
      addEnergy(c, rate * c.fillK * dt);
    }
    // fire: people press their boost key (a press counter, so a quick tap is never lost online);
    // robots wait a moment after filling up and then boost on a straight bit
    let want = false, pressed = false;
    const hin = c.human ? inputs[c.id] : null;
    if (hin && hin.bn != null) {
      if (c.lastBn == null) c.lastBn = hin.bn;
      else if (hin.bn !== c.lastBn) { c.lastBn = hin.bn; pressed = true; }
    }
    if (auto) {
      if (c.energy >= 1) {
        c.botWait -= dt;
        const humans = R.cars.filter(o => o.human && !o.robot && !o.finished);
        const farAhead = !c.human && humans.length && c.dist > Math.max(...humans.map(o => o.dist)) + 150;   // a kind robot doesn't zoom away from everyone
        want = c.botWait <= 0 && !farAhead && !c.offroad && c.vf > T.maxSpeed * .5 && (straightAhead(c) || c.botWait < -6);
      }
    } else want = pressed;
    if (want && c.energy >= 1 && c.spin <= 0) {
      c.energy = 0; c.nitro = BM.boostTime; c.boost = Math.max(c.boost, BM.boostTime); c.st.boosts++;
      emit('nitro', { id: c.id });
    }
  }

  function spinOut(c, e) {
    if (c.spin > 0 || c.ghost > 0) return;
    if (c.shield > 0) { c.shield = 0; emit('shieldpop', { id: c.id }); return; }
    c.spin = T.spinTime; c.st.spins++;
    emit('spin', { id: c.id, e, msg: D.cheers[Math.floor(Math.random() * D.cheers.length)] });
  }

  function giveItem(c) {
    const n = R.cars.length;
    const tier = n <= 1 ? 1 : c.pos === 1 ? 0 : c.pos === n ? 2 : 1;
    const total = D.items.reduce((s, it) => s + it.chances[tier], 0);
    let r = Math.random() * total, it = D.items[0];
    for (const x of D.items) { r -= x.chances[tier]; if (r <= 0) { it = x; break; } }
    c.st.items++;
    if (it.id === 'turbo') { c.boost = Math.max(c.boost, T.turboTime); c.st.boosts++; }
    else if (it.id === 'bubble') c.shield = T.bubbleTime;
    else if (it.id === 'star') { c.boost = Math.max(c.boost, T.starTime); c.shield = Math.max(c.shield, T.starTime); c.st.boosts++; }
    else if (it.id === 'banana') {
      R.bananas.push({ x: c.x - Math.cos(c.a) * 40, y: c.y - Math.sin(c.a) * 40, owner: c.id, imm: 1.2, life: 30 });
      c.st.bananas++;
    }
    emit('item', { id: c.id, item: it.id, x: c.x | 0, y: c.y | 0 });
  }

  function pickups(dt) {
    for (const p of R.track.pickups) {
      if (!p.on) { p.timer -= dt; if (p.timer <= 0) p.on = true; continue; }
      for (const c of R.cars) {
        if (c.finished) continue;
        const dx = c.x - p.x, dy = c.y - p.y, d2 = dx * dx + dy * dy;
        if (p.type === 'boost' && d2 < 40 * 40 && c.padCd <= 0) {
          c.boost = Math.max(c.boost, T.padBoostTime); c.padCd = .6; c.st.boosts++; emit('boost', { id: c.id });
        } else if (p.type === 'coin' && d2 < 28 * 28) {
          p.on = false; p.timer = 8; c.st.coins++; addEnergy(c, BM.coin); emit('coin', { id: c.id, x: p.x | 0, y: p.y | 0 }); break;
        } else if (p.type === 'item' && d2 < 32 * 32) {
          p.on = false; p.timer = 3; giveItem(c); break;
        } else if (p.type === 'slip' && d2 < 36 * 36 && c.slipCd <= 0) {
          c.slipCd = 1.5; spinOut(c, R.def.slip.emoji);
        }
      }
    }
    for (let i = R.bananas.length - 1; i >= 0; i--) {
      const b = R.bananas[i];
      b.imm -= dt; b.life -= dt;
      let hit = b.life <= 0;
      if (!hit) for (const c of R.cars) {
        if (c.finished || (c.id === b.owner && b.imm > 0)) continue;
        if ((c.x - b.x) ** 2 + (c.y - b.y) ** 2 < 26 * 26) { spinOut(c, '🍌'); hit = true; break; }
      }
      if (hit) R.bananas.splice(i, 1);
    }
  }

  function collisions() {
    const cars = R.cars, rr = T.carRadius * 2;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (a.finished || b.finished || a.ghost > 0 || b.ghost > 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= rr || d < .01) continue;
      const nx = dx / d, ny = dy / d, ov = (rr - d) / 2;
      a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const jimp = -(1.4) * rv / 2;
        a.vx -= jimp * nx; a.vy -= jimp * ny; b.vx += jimp * nx; b.vy += jimp * ny;
        if (-rv > 60) {
          if (a.bumpCd <= 0) { a.st.bumps++; a.bumpCd = 1; }
          if (b.bumpCd <= 0) { b.st.bumps++; b.bumpCd = 1; }
          emit('bump');
        }
      }
    }
  }

  function rubberBand() {
    const cars = R.cars, total = R.laps * R.track.L;
    const leader = Math.max(...cars.map(c => Math.min(c.dist, total)));
    const humans = cars.filter(c => c.human && !c.finished);
    const hLead = humans.length ? Math.max(...humans.map(c => c.dist)) : leader;
    const hLast = humans.length ? Math.min(...humans.map(c => c.dist)) : leader;
    for (const c of cars) {
      if (!c.human || c.robot) {
        c.rubber = c.dist > hLead + 150 ? .86 : c.dist < hLast - 500 ? 1.15 : 1;
      } else {
        const gap = leader - c.dist;
        c.rubber = cars.length > 1 && gap < 30 ? 1 - T.leaderSlowdown : 1 + T.catchUpMax * clamp(gap / T.catchUpGap, 0, 1);
      }
      // the boost meter fills faster for anyone far behind the leader (robots too, so they keep up with the family)
      c.fillK = 1 + BM.catchUp * clamp((leader - c.dist) / T.catchUpGap, 0, 1);
    }
  }

  // Friendly teleport: nobody gets left behind (and everyone stays on their screen).
  function catchUp() {
    if (R.t < 4) return;
    const humans = R.cars.filter(c => c.human && !c.finished);
    const groups = {};
    humans.forEach(c => (groups[c.device] || (groups[c.device] = [])).push(c));
    const tryGroup = (list, limit) => {
      list.sort((a, b) => b.dist - a.dist);
      const lead = list[0];
      for (let i = 1; i < list.length; i++) {
        const c = list[i];
        if (lead.dist - c.dist > limit) {
          const target = Math.max(list[i - 1].dist - T.teleportBehind, lead.dist - limit * .6);
          placeOnTrack(c, target, (c.k % 3 - 1) * .45); c.st.catchups++; emit('catchup', { id: c.id });
          return true;
        }
      }
      return false;
    };
    for (const dev in groups) if (groups[dev].length > 1 && tryGroup(groups[dev], T.teleportSameScreen)) return;
    if (humans.length > 1 && tryGroup(humans.slice(), T.teleportAnywhere)) return;
    // robot buddies stay near the humans too
    if (humans.length) {
      const last = Math.min(...humans.map(c => c.dist));
      R.cars.forEach(c => { if (!c.human && !c.finished && last - c.dist > T.teleportAnywhere) placeOnTrack(c, last - T.teleportBehind); });
    }
  }

  function laps() {
    const L = R.track.L;
    for (const c of R.cars) {
      const ld = Math.floor(c.dist / L);
      if (ld <= c.lapsDone) continue;
      c.lapsDone = ld;
      if (ld === 0) { c.lapStart = 0; continue; }
      c.lapTimes.push(R.t - c.lapStart); c.lapStart = R.t;
      if (ld >= R.laps && !c.finished) {
        c.finished = true; c.place = ++R.finishCount; c.finishTime = R.t;
        if (c.human && R.firstFinishT == null) R.firstFinishT = R.t;
        emit('finish', { id: c.id, place: c.place });
      } else if (ld === R.laps - 1) emit('lap', { id: c.id, final: true });
      else if (ld < R.laps) emit('lap', { id: c.id, lap: ld + 1 });
    }
  }

  function rank() {
    const sorted = R.cars.slice().sort((a, b) =>
      a.finished && b.finished ? a.place - b.place : a.finished ? -1 : b.finished ? 1 : b.dist - a.dist);
    sorted.forEach((c, i) => { c.pos = i + 1; if (R.t > 6 && !c.finished) c.worstPos = Math.max(c.worstPos, c.pos); });
  }

  function step(dt) {
    if (R.paused || R.phase === 'done') return;
    if (R.phase === 'countdown') {
      R.cd -= dt;
      const n = Math.ceil(R.cd);
      if (n !== R.lastCd && n <= 3 && n >= 1) { R.lastCd = n; emit('cd', { n }); }
      if (R.cd <= 0) { R.phase = 'race'; emit('go'); }
    } else R.t += dt;

    for (const c of R.cars) {
      const auto = !c.human || c.robot || c.finished, inp = auto ? autopilot(c) : inputs[c.id];
      physics(c, inp, dt);
      boostMeter(c, inp, dt, auto);
    }
    if (R.phase !== 'race') return;
    collisions();
    pickups(dt);
    laps();
    rank();
    rubberBand();
    catchUp();

    const humans = R.cars.filter(c => c.human);
    if (R.endT == null && humans.every(c => c.finished)) R.endT = R.t + 2.5;
    if (R.endT == null && R.firstFinishT != null && R.t - R.firstFinishT > T.maxWaitAfterFirst) R.endT = R.t;
    if (R.endT != null && R.t >= R.endT) finishRace();
  }

  function finishRace() {
    if (R.phase === 'done') return;
    R.phase = 'done';
    // anyone still racing gets a place by how far they got
    R.cars.filter(c => !c.finished).sort((a, b) => b.dist - a.dist).forEach(c => { c.place = ++R.finishCount; });
    emit('results', { list: computeResults() });
    sendSnapshot();
  }

  function computeResults() {
    const cars = R.cars.slice().sort((a, b) => a.place - b.place);
    const humans = cars.filter(c => c.human);
    const raceT = Math.max(1, R.t);
    const val = (c, id) => {
      const s = c.st;
      switch (id) {
        case 'drift': return s.drift > 1 ? s.drift : null;
        case 'boosts': return s.boosts || null;
        case 'coins': return s.coins || null;
        case 'comeback': return c.worstPos - c.place > 0 ? c.worstPos - c.place : null;
        case 'items': return s.items || null;
        case 'bananas': return s.bananas || null;
        case 'spins': return s.spins || null;
        case 'lap': return c.lapTimes.length ? -Math.min(...c.lapTimes) : null;
        case 'smooth': return 1 - s.offroadT / raceT;
        case 'bumps': return s.bumps || null;
        default: return null;
      }
    };
    const got = {}; humans.forEach(c => got[c.id] = []);
    const used = new Set();
    // 1) each award goes to whoever did best at it (max 2 each)
    D.awards.forEach(a => {
      let best = null, bv = -Infinity;
      humans.forEach(c => { const v = val(c, a.id); if (v != null && (v > bv || (v === bv && got[c.id].length < got[best.id].length))) { bv = v; best = c; } });
      if (best && got[best.id].length < 2 && humans.length > 1) { got[best.id].push(a.id); used.add(a.id); }
    });
    // 2) everyone without an award gets the one they're relatively best at
    humans.forEach(c => {
      if (got[c.id].length) return;
      let pick = null, pr = Infinity;
      D.awards.forEach(a => {
        if (used.has(a.id) || a.id === 'never') return;
        const v = val(c, a.id); if (v == null) return;
        const rnk = humans.filter(o => (val(o, a.id) ?? -Infinity) > v).length;
        if (rnk < pr) { pr = rnk; pick = a.id; }
      });
      got[c.id].push(pick || 'never'); if (pick) used.add(pick);
    });
    return cars.map(c => {
      const best = c.lapTimes.length ? Math.min(...c.lapTimes) : null;
      return {
        id: c.id, name: c.name, avatar: c.avatar, color: c.color, human: c.human, place: c.place,
        time: c.finishTime, best, coins: c.st.coins, awards: c.human ? got[c.id] : ['robot'],
      };
    });
  }

  // =================================================================== NETWORK
  let lastSnap = 0;
  function sendSnapshot() {
    if (role() !== 'host' || !R) return;
    const flags = c => (c.boost > 0 ? 1 : 0) | (c.shield > 0 ? 2 : 0) | (c.offroad ? 4 : 0) | (c.drifting ? 8 : 0) |
      (c.ghost > 0 ? 16 : 0) | (c.finished ? 32 : 0) | (c.wrongT > 1.2 ? 64 : 0) | (c.driftT > T.driftBoostAfter ? 128 : 0) | (c.nitro > 0 ? 256 : 0);
    Net.broadcast({
      t: 'snap', ph: R.phase, pz: R.paused, rt: Math.round(R.t * 10) / 10,
      c: R.cars.map(c => [Math.round(c.x), Math.round(c.y), Math.round(c.a * 100), Math.round(c.vf), flags(c), Math.round(c.dist), c.pos, c.lapsDone, Math.round(c.spinVis * 10), c.place,
        c.energy >= 1 ? 100 : Math.floor(c.energy * 100)]),
      off: R.track.pickups.filter(p => !p.on).map(p => p.i),
      b: R.bananas.map(b => [Math.round(b.x), Math.round(b.y)]),
      ev: R.evq.splice(0),
    });
  }

  function applySnapshot(m) {
    if (!R) return;
    R.phase = m.ph; R.paused = m.pz; R.t = m.rt;
    R.snaps.push({ at: performance.now(), c: m.c });
    if (R.snaps.length > 12) R.snaps.shift();
    R.track.pickups.forEach(p => p.on = true);
    m.off.forEach(i => { if (R.track.pickups[i]) R.track.pickups[i].on = false; });
    R.bananas = m.b.map(([x, y]) => ({ x, y }));
    m.c.forEach((a, i) => {
      const c = R.cars[i]; if (!c) return;
      c.vf = a[3]; c.boost = a[4] & 1 ? 1 : 0; c.shield = a[4] & 2 ? 1 : 0; c.offroad = !!(a[4] & 4); c.drifting = !!(a[4] & 8);
      c.ghost = a[4] & 16 ? 1 : 0; c.finished = !!(a[4] & 32); c.wrongT = a[4] & 64 ? 2 : 0; c.driftT = a[4] & 128 ? 9 : 0;
      c.nitro = a[4] & 256 ? 1 : 0; c.energy = (a[10] || 0) / 100;
      c.dist = a[5]; c.pos = a[6]; c.lapsDone = a[7]; c.place = a[9];
    });
    m.ev.forEach(([k, d]) => onEvent(k, d));
    syncPauseUi();
  }

  // clients draw cars ~100 ms in the past, smoothly between two snapshots
  function interpolate() {
    const S = R.snaps; if (!S.length) return;
    const rt = performance.now() - 100;
    let a = S[0], b = S[S.length - 1];
    for (let i = 0; i < S.length - 1; i++) if (S[i].at <= rt && S[i + 1].at >= rt) { a = S[i]; b = S[i + 1]; break; }
    const u = b.at === a.at ? 1 : clamp((rt - a.at) / (b.at - a.at), 0, 1);
    R.cars.forEach((c, i) => {
      const p = a.c[i], q = b.c[i]; if (!p || !q) return;
      const jump = Math.hypot(q[0] - p[0], q[1] - p[1]) > 300;
      const k = jump ? 1 : u;
      c.x = lerp(p[0], q[0], k); c.y = lerp(p[1], q[1], k);
      c.a = p[2] / 100 + wrapAng(q[2] / 100 - p[2] / 100) * k;
      c.spinVis = lerp(p[8], q[8], k) / 10;
    });
  }

  function onNetMessage(msg, from) {
    if (!msg || typeof msg.t !== 'string' || msg.t.startsWith('lobby-')) return;
    if (isAuth()) {
      if (msg.t === 'input' && R) {
        const c = carById(msg.id);
        if (c && (c.device === from || from === myId())) inputs[msg.id] = msg.k;
      } else if (msg.t === 'prefs') {
        let changed = false;
        for (const id in msg.prefs) {
          const p = session && session.players.find(x => x.id === id);
          if (!p || (p.device !== from && from !== myId())) continue;
          hostPrefs[id] = msg.prefs[id];
          const c = carById(id);
          if (c) { c.vehicle = msg.prefs[id].vehicle; c.autoGas = msg.prefs[id].autoGas !== false; c.look = lookOnly(msg.prefs[id].look); changed = true; }
        }
        if (changed && role() === 'host') Net.broadcast({ t: 'meta', cars: R.cars.map(c => ({ vehicle: c.vehicle, autoGas: c.autoGas, look: c.look })) });
      } else if (msg.t === 'pause' && R && R.phase !== 'done') {
        setPaused(msg.on);
      } else if (msg.t === 'end' && R) finishRace();
    } else {
      if (msg.t === 'race') enterRace(msg.cfg);
      else if (msg.t === 'snap') applySnapshot(msg);
      else if (msg.t === 'meta' && R) { msg.cars.forEach((m, i) => { if (R.cars[i]) Object.assign(R.cars[i], m); }); }
    }
  }

  // =================================================================== LOCAL INPUT
  const keys = new Set();
  let mouseL = false, mouseR = false;
  let localPlayers = [];    // [{id, layouts:[idx], pad, vehicle, autoGas, look, cam, back, lastSent}]

  function setupLocalControls() {
    const mine = R.cars.filter(c => c.human && isMine(c));
    const slots = activeSlots();
    tapped.clear();
    localPlayers = mine.map((c, i) => {
      const pr = riderPref(slots[i] != null ? slots[i] : i), lk = lookPref(c.name);
      return {
        id: c.id, name: c.name, pad: i, vehicle: pr.vehicle, autoGas: pr.autoGas, look: lookOnly(lk), cam: lk.cam, back: false, camHeld: true, last: '', lastT: 0,
        layouts: mine.length === 1 ? [0, 1] : [i % D.controls.length],
      };
    });
    if (isAuth()) localPlayers.forEach(lp => { const c = carById(lp.id); c.vehicle = lp.vehicle; c.autoGas = lp.autoGas; c.look = lp.look; hostPrefs[lp.id] = { vehicle: lp.vehicle, autoGas: lp.autoGas, look: lp.look }; });
    else localPlayers.forEach(lp => { const c = carById(lp.id); if (c) { c.vehicle = lp.vehicle; c.look = lp.look; } });   // shows right away, the host confirms
  }

  function readInput(lp) {
    const any = name => lp.layouts.some(li => D.controls[li][name].some(code => keys.has(code)));
    const k = { u: any('up'), d: any('down'), l: any('left'), r: any('right'), s: 0 };
    if (lp.layouts.some(li => D.controls[li].mouse)) { k.l = k.l || mouseL; k.r = k.r || mouseR; }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads[lp.pad];
    if (gp && gp.connected) {
      const b = i => gp.buttons[i] && gp.buttons[i].pressed;
      const ax = gp.axes[0] || 0;
      if (Math.abs(ax) > .25) k.s = Math.round(ax * 100) / 100;
      k.l = k.l || b(14); k.r = k.r || b(15);
      k.u = k.u || b(0) || b(7) || b(12); k.d = k.d || b(1) || b(6) || b(13);
      if (b(9) && !lp.startHeld) togglePause(); lp.startHeld = b(9);
      k.cam = b(3); k.back = b(2) || b(4); k.boostPad = b(5);
    }
    return k;
  }

  // boost key: every press bumps a counter that goes to the host with the other keys,
  // so a quick tap still counts online. Pressing before the meter is full just wiggles the meter.
  let wheelTaps = 0;
  function boostInput(lp, k) {
    const tap = lp.layouts.some(li => (D.controls[li].boost || []).some(code => tapped.has(code)));
    const pad = !!k.boostPad, wheel = wheelTaps > 0 && lp.layouts.some(li => D.controls[li].mouse);
    if ((tap || (pad && !lp.boostHeld) || wheel) && R && !R.paused && R.phase === 'race') {
      lp.bn = (lp.bn || 0) + 1;
      const c = carById(lp.id);
      if (c && !c.finished && c.energy < 1) { Hud.nope(lp.id); if (canSound('nope', .25)) tone(196, .09, 'triangle', .05, 0, 150); }
    }
    lp.boostHeld = pad;
    k.bn = lp.bn || 0;
    delete k.boostPad;
  }

  // camera keys are local only: each computer picks its own views
  const CAM_ORDER = D.tuning.view.cameraOrder.filter(m => D.tuning.view.cameras[m]);
  let mouseM = false;
  function cameraInput(lp, k) {
    const any = name => lp.layouts.some(li => (D.controls[li][name] || []).some(code => keys.has(code)));
    // keyboard: every key press since the last frame counts once (also quick taps); gamepad / mouse: on press
    const tap = lp.layouts.some(li => (D.controls[li].cam || []).some(code => tapped.has(code)));
    const camDown = !!k.cam || (mouseM && lp.layouts.some(li => D.controls[li].mouse));
    lp.back = any('back') || !!k.back;
    if ((tap || (camDown && !lp.camHeld)) && R && !R.paused) {
      lp.cam = CAM_ORDER[(CAM_ORDER.indexOf(lp.cam) + 1) % CAM_ORDER.length] || 'chase';
      lookPref(lp.name).cam = lp.cam; savePrefs();
      const cm = D.tuning.view.cameras[lp.cam];
      Hud.float(lp.id, `${cm.emoji || '🎥'} ${cm.name}`, '#9fe0ff', true); FX.play('click');
    }
    lp.camHeld = camDown;
    // the steering wheel in your cockpit follows your own keys straight away
    const c = carById(lp.id);
    if (c && c.robot) { c.inSteer = null; c.inBrake = false; }   // a robot drives for you: its wheel turns by itself
    else if (c) {
      const tgt = k.s || ((k.r ? 1 : 0) - (k.l ? 1 : 0));
      c.inSteer = lerp(c.inSteer || 0, tgt, .25);
      c.inBrake = !!k.d;
    }
    delete k.cam; delete k.back;
  }

  const tapped = new Set();
  function pollInputs() {
    const now = performance.now();
    localPlayers.forEach(lp => {
      const k = readInput(lp);
      cameraInput(lp, k);
      boostInput(lp, k);
      if (isAuth()) { inputs[lp.id] = k; return; }
      const sig = JSON.stringify(k);
      if (sig !== lp.last || now - lp.lastT > 150) {
        if (now - lp.lastT > 25 || sig !== lp.last) { Net.send({ t: 'input', id: lp.id, k }); lp.last = sig; lp.lastT = now; }
      }
    });
    tapped.clear(); wheelTaps = 0;
  }

  const GAME_KEYS = new Set(D.controls.flatMap(c => [...c.up, ...c.down, ...c.left, ...c.right, ...(c.cam || []), ...(c.back || []), ...(c.boost || [])]));
  document.addEventListener('keydown', e => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (e.code === 'Escape' && !$('game').hidden) { togglePause(); e.preventDefault(); return; }
    // (game keys never scroll or click; Enter / Space still work on the buttons of the pause and results screens)
    if (!$('game').hidden && (GAME_KEYS.has(e.code) || e.code === 'Space') && !e.target.closest('.uk-modal, .rr-results')) e.preventDefault();
    keys.add(e.code); if (!e.repeat) tapped.add(e.code);
  });
  document.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouseL = mouseR = mouseM = false; });
  const gameEl = () => $('game');
  document.addEventListener('mousedown', e => {
    if ($('game').hidden || e.target.closest('button, a, .uk-modal, .rr-results')) return;
    if (e.button === 0) mouseL = true; if (e.button === 2) mouseR = true; if (e.button === 1) { mouseM = true; e.preventDefault(); }
  });
  document.addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; if (e.button === 1) mouseM = false; });
  document.addEventListener('contextmenu', e => { if (!gameEl().hidden) e.preventDefault(); });
  // mouse player: one scroll of the wheel = one boost press (a scroll sends many little events)
  let lastWheel = 0;
  document.addEventListener('wheel', e => {
    if (gameEl().hidden || e.target.closest('.uk-modal, .rr-results')) return;
    const now = performance.now();
    if (now - lastWheel > 300) wheelTaps++;
    lastWheel = now;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && R && role() === 'local' && R.phase !== 'done' && !R.paused && !$('game').hidden) setPaused(true);
  });

  // =================================================================== PAUSE
  function togglePause() { if (R && R.phase !== 'done') requestPause(!R.paused); }
  function requestPause(on) {
    if (isAuth()) setPaused(on);
    else Net.send({ t: 'pause', on });
  }
  function setPaused(on) {
    R.paused = on; FX.play('click'); syncPauseUi();
    if (role() === 'host') sendSnapshot();
  }
  function syncPauseUi() {
    const show = !!(R && R.paused && R.phase !== 'done');
    const el = $('pause');
    if (show && el.hidden) { openPause(); UIKit.openModal(el); }
    else if (!show && !el.hidden) el.hidden = true;
    $('pauseHostOnly').hidden = !isAuth();
  }

  // =================================================================== VIEWS (split screen)
  // Every player on this computer gets their own camera, riding behind their car. One canvas, one renderer:
  // each view is a rectangle of the screen. Player 1 is left/top, like on the keyboard.
  let views = [], blankRect = null;
  function viewCars() {
    const mine = R.cars.filter(c => c.human && isMine(c));
    if (mine.length) return mine.slice(0, 4);
    return [R.cars.find(c => c.human) || R.cars[0]];
  }
  function computeViews() {
    const cars = viewCars(), n = cars.length, W = innerWidth, H = innerHeight, hw = Math.round(W / 2), hh = Math.round(H / 2);
    let rects;
    if (n <= 1) rects = [[0, 0, W, H]];
    else if (n === 2 && W >= H) rects = [[0, 0, hw, H], [hw, 0, W - hw, H]];
    else if (n === 2) rects = [[0, 0, W, hh], [0, hh, W, H - hh]];
    else rects = [[0, 0, hw, hh], [hw, 0, W - hw, hh], [0, hh, hw, H - hh], [hw, hh, W - hw, H - hh]];
    views = cars.map((c, i) => {
      const lp = localPlayers.find(l => l.id === c.id);
      return { car: c, x: rects[i][0], y: rects[i][1], w: rects[i][2], h: rects[i][3], cam: lp ? lp.cam : 'chase', back: !!(lp && lp.back) };
    });
    blankRect = n === 3 ? { x: hw, y: hh, w: W - hw, h: H - hh } : null;
  }

  let lastInfo = '';
  function updateRaceInfo() {
    const s = R.phase === 'countdown' ? 'Get ready' : fmtTime(R.t);
    if (s !== lastInfo) { lastInfo = s; $('raceTime').textContent = s; }
  }

  // =================================================================== MAIN LOOP
  let lastT = performance.now(), acc = 0, lastPreview = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
    if (!$('setup').hidden) {
      if (now - lastPreview > 33 && previews.length && World.isReady()) { lastPreview = now; World.renderPreviews(previews, now / 1000); }
      return;
    }
    if (!R || $('game').hidden) return;
    pollInputs();
    if (isAuth()) simulate(dt, now);
    else interpolate();
    computeViews();
    const vdt = R.paused ? 0 : dt;
    if (worldBuilt) {
      Hud.layout(R, views, innerWidth, innerHeight, blankRect);
      World.renderRace(R, views, vdt, now / 1000, blankRect);
      Hud.update(R, views, localPlayers, vdt, World.project);
    }
    updateRaceInfo();
    const mine = views.map(v => v.car);
    Engine.set(Math.max(0, ...mine.map(c => Math.abs(c.vf || 0))), mine.some(c => c.nitro > 0) ? 1.7 : mine.some(c => c.boost > 0) ? 1 : 0,
      R.phase !== 'done' && !R.paused && !document.hidden);
  }

  function simulate(dt, now, maxSteps = 8) {
    acc += dt; const STEP = 1 / 120; let n = 0;
    while (acc >= STEP && n < maxSteps) { step(STEP); acc -= STEP; n++; }
    if (n === maxSteps) acc = 0;
    if (role() === 'host' && now - lastSnap > 50) { lastSnap = now; sendSnapshot(); }
  }
  // Browsers stop animation frames in background tabs. An online host must keep the race going
  // for everyone else, so it keeps simulating on a timer while its tab is hidden.
  let lastHidden = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (document.hidden && R && role() === 'host' && !$('game').hidden) simulate(Math.min(1.5, (now - lastHidden) / 1000), now, 180);
    lastHidden = now;
  }, 50);

  // =================================================================== RESULTS
  function showResults(list) {
    R.results = list; R.phase = 'done';
    $('pause').hidden = true;
    Engine.set(0, 0, false);
    const awardOf = id => id === 'robot' ? { icon: '🤖', title: 'Robot Buddy', desc: 'Beep boop, great race!' } : D.awards.find(a => a.id === id);
    $('resultSub').textContent = `${R.def.name} · ${R.laps} lap${R.laps > 1 ? 's' : ''}. Everybody was awesome!`;
    const top = list.filter(r => r.place <= 3).map(r => ({ place: r.place, name: r.name, avatar: r.avatar, color: r.color, sub: r.time != null ? fmtTime(r.time) : 'still racing' }));
    $('resultList').innerHTML = list.map(r => `
      <div class="rcard${r.human ? '' : ' bot'}${r.place === 1 ? ' first' : ''}" style="--pc:${r.color}">
        <div class="r-place"><b>${r.place}</b><small>${ord(r.place).slice(String(r.place).length)}</small></div>
        <span class="uk-badge r-av" style="--c:${r.color}">${r.avatar}</span>
        <div class="r-main">
          <div class="r-name">${esc(r.name)}</div>
          <div class="r-msg">${r.time != null ? esc(D.finishMessages[r.place - 1] || `${ord(r.place)} place, what a racer! 🎈`) : 'Still zooming when the race ended! 🏎️💨'}</div>
          <div class="awards">${r.awards.map(id => { const a = awardOf(id); return a ? `<span class="award"><span class="aw-ic">${a.icon}</span><span><b>${esc(a.title)}</b><small>${esc(a.desc)}</small></span></span>` : ''; }).join('')}</div>
        </div>
        <div class="r-stats">
          <div class="r-time">${ic('clock')}<b data-time="${r.time != null ? r.time : ''}">${r.time != null ? fmtTime(r.time) : '—'}</b></div>
          ${r.best != null ? `<div class="r-sub">Best lap <b>${fmtTime(r.best)}</b></div>` : ''}
          <div class="r-sub">${ic('coin')} <b data-coins="${r.coins || 0}">${r.coins || 0}</b> coins</div>
        </div>
      </div>`).join('');
    $('resultsHost').hidden = !isAuth();
    $('resultsWait').hidden = isAuth();
    renderNextTrackPicker();
    const el = $('results');
    el.hidden = false; el.scrollTop = 0;
    UIKit.show(el.querySelector('.res-head'), { from: 'down' });
    const tl = UIKit.podium($('podium'), top);
    const cards = [...$('resultList').children];
    UIKit.stagger(cards, { delay: tl ? 1.3 : 0, each: .1, y: 26 });
    cards.forEach((card, i) => {
      const tEl = card.querySelector('[data-time]'), cEl = card.querySelector('[data-coins]');
      const d = (tl ? 1.4 : 0) + i * .1;
      if (tEl && tEl.dataset.time) UIKit.countUp(tEl, +tEl.dataset.time, { delay: d, duration: 1.2, format: fmtTime });
      if (cEl) UIKit.countUp(cEl, +cEl.dataset.coins, { delay: d + .2, duration: .9 });
    });
    UIKit.stagger([$('resultsHost'), $('resultsWait')].filter(x => !x.hidden), { delay: (tl ? 1.6 : .2) + cards.length * .1 });
    FX.play('win'); FX.confetti(3500);
  }

  function renderNextTrackPicker() {
    const box = $('nextTracks');
    box.innerHTML = '';
    D.tracks.forEach(t => {
      const b = document.createElement('button');
      b.className = 'next-track uk-card' + (t.id === session.settings.track ? ' is-selected' : '');
      b.innerHTML = `<span class="nt-pic" style="${pictures[t.id] ? `background-image:url(${pictures[t.id]})` : ''}"></span><span class="nt-name">${esc(t.name)}</span>`;
      b.onclick = () => { session.settings.track = t.id; prefs.settings.track = t.id; savePrefs(); FX.play('click'); renderNextTrackPicker(); };
      box.appendChild(b);
    });
  }

  // =================================================================== SCREENS & SETUP
  function showScreen(name) {
    ['setup', 'game'].forEach(s => $(s).hidden = s !== name);
    document.body.classList.toggle('racing', name === 'game');
    if (name === 'setup') { $('results').hidden = true; $('pause').hidden = true; }
  }

  // pictures of the tracks, rendered from the real 3D world once the models have loaded
  const pictures = {};
  function makeTrackPictures() {
    const todo = D.tracks.slice().sort((a, b) => (a.id === prefs.settings.track ? -1 : 0) - (b.id === prefs.settings.track ? -1 : 0));
    const next = () => {
      const t = todo.shift(); if (!t) return;
      try { pictures[t.id] = World.trackPicture(t, 520, 300); } catch (e) { console.warn('track picture', t.id, e); }
      const img = document.querySelector(`.track-card[data-id="${t.id}"] .tc-pic`);
      if (img && pictures[t.id]) { img.style.backgroundImage = `url(${pictures[t.id]})`; img.classList.add('ready'); }
      setTimeout(next, 30);
    };
    next();
  }

  function renderTrackPicker() {
    const box = $('trackPicker');
    box.innerHTML = '';
    D.tracks.forEach(t => {
      const b = document.createElement('button');
      b.className = 'track-card uk-card' + (t.id === prefs.settings.track ? ' is-selected' : '');
      b.dataset.id = t.id;
      b.style.setProperty('--tc', t.colors.sky);
      b.innerHTML = `<span class="tc-pic${pictures[t.id] ? ' ready' : ''}" style="--g1:${t.colors.ground};--g2:${t.colors.sky};${pictures[t.id] ? `background-image:url(${pictures[t.id]})` : ''}"></span>
        <span class="tc-info"><b>${t.emoji ? `<i class="tc-emoji">${t.emoji}</i>` : ''}${esc(t.name)}</b><small>${esc(t.blurb)}</small></span>`;
      b.onclick = () => {
        prefs.settings.track = t.id; savePrefs(); FX.play('click');
        box.querySelectorAll('.track-card').forEach(x => x.classList.toggle('is-selected', x === b));
        updateDock();
      };
      box.appendChild(b);
    });
  }

  function renderOptions() {
    UIKit.seg($('lapPicker'), [1, 2, 3, 5], prefs.settings.laps, v => { prefs.settings.laps = v; savePrefs(); FX.play('click'); updateDock(); }, v => String(v));
    UIKit.seg($('botPicker'), [0, 1, 2, 3], prefs.settings.bots, v => { prefs.settings.bots = v; savePrefs(); FX.play('click'); updateDock(); }, v => v ? String(v) : 'None');
    UIKit.seg($('qualityPicker'), GFX_LEVELS, World.quality().level, applyGraphics, gfxLabel);
  }
  // ------------------------------------------------------------------ graphics: High or Medium
  // Switching only changes cheap settings (see world3d.js), but the player still sees a clear
  // "Applying graphics…" note that is on screen before the work starts and until a frame with the
  // new settings has been drawn. It only changes how this computer draws: online friends are not affected.
  const GFX_LEVELS = ['high', 'medium'], gfxLabel = v => v === 'high' ? 'High' : 'Medium';
  let gfxBusy = false, gfxNext = null;
  const twoFrames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  async function applyGraphics(v) {
    if (gfxBusy) { gfxNext = v; return; }
    if (World.quality().level === v) return;
    gfxBusy = true; FX.play('click');
    const el = $('gfxBusy'); el.hidden = false; requestAnimationFrame(() => el.classList.add('on'));
    await twoFrames();
    const t0 = performance.now();
    World.setQuality(v);
    await twoFrames();
    const took = performance.now() - t0;
    if (window.__rally) window.__rally.lastGfxSwitch = Math.round(took);
    setTimeout(() => { el.classList.remove('on'); setTimeout(() => {
      el.hidden = true; gfxBusy = false;
      if (gfxNext && gfxNext !== World.quality().level) applyGraphics(gfxNext);
      gfxNext = null;
    }, 220); }, Math.max(0, 420 - took));
    document.querySelectorAll('#qualityPicker, #pauseQuality').forEach(box => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent.trim() === gfxLabel(v)))));
  }
  function updateDock() {
    const t = D.tracks.find(x => x.id === prefs.settings.track) || D.tracks[0];
    const n = activeSlots().length, b = prefs.settings.bots;
    $('dockSum').innerHTML = lobbyMode === 'join' ? `<span class="ds-main">Joining an online race</span><span class="ds-sub">The host picks the track</span>` :
      `<span class="ds-main">${esc(t.name)}</span><span class="ds-sub">${prefs.settings.laps} lap${prefs.settings.laps > 1 ? 's' : ''} · ${n} racer${n === 1 ? '' : 's'} here${b ? ` · ${b} robot${b > 1 ? 's' : ''}` : ''}</span>`;
  }

  // ------------------------------------------------------------------ garage
  const previews = [];        // live 3D kart previews on the setup screen
  const thumbs = {};          // vehicle|color -> picture
  function kartThumb(v, color) {
    const k = v + '|' + color;
    if (!thumbs[k] && World.isReady()) thumbs[k] = World.kartPicture(v, color, 132, 84);
    return thumbs[k] || '';
  }
  function styleRow(k, label, list, cur) {
    const sel = list.find(o => o.id === cur) || list[0];
    return `<div class="g-opt"><span class="g-lbl">${label}<b>${esc(sel.name)}</b></span><div class="g-chips">${list.map(o =>
      `<button type="button" class="g-chip" data-k="${k}" data-v="${o.id}" data-name="${esc(o.name)}" aria-pressed="${o.id === cur}" title="${esc(o.name)}" aria-label="${label}: ${esc(o.name)}">${o.emoji || esc(o.name[0])}</button>`).join('')}</div></div>`;
  }
  function keypadHtml(L, autoGas) {
    return `<div class="keypad"><span></span><span class="uk-kbd ${autoGas ? 'dim' : ''}">${esc(L.show.up)}</span><span></span><span class="uk-kbd">${esc(L.show.left)}</span><span class="uk-kbd dim">${esc(L.show.down)}</span><span class="uk-kbd">${esc(L.show.right)}</span></div>`;
  }
  function renderGarage() {
    const box = $('garage');
    const players = Family.loadPlayers();
    const slots = activeSlots();
    box.innerHTML = ''; previews.length = 0;
    slots.forEach((slot, i) => {
      const p = players[slot], pr = riderPref(slot), lk = lookPref(p.name);
      const layouts = slots.length === 1 ? [0, 1] : [i % D.controls.length];
      const veh = vehicleById(pr.vehicle);
      const card = document.createElement('div');
      card.className = 'garage-card'; card.style.setProperty('--pc', p.color);
      card.innerHTML = `
        <div class="g-head"><span class="uk-badge" style="--c:${p.color}">${p.avatar}</span><b>${esc(p.name)}</b><span class="uk-chip" style="--c:${p.color}">P${i + 1}</span></div>
        <div class="g-stage">
          <canvas class="g-preview"></canvas>
          <button class="g-arrow prev" aria-label="Previous ride">‹</button><button class="g-arrow next" aria-label="Next ride">›</button>
          <div class="g-ride"><b>${esc(veh.name)}</b><span class="g-dots">${D.vehicles.map(v => `<i class="${v.id === veh.id ? 'on' : ''}"></i>`).join('')}</span></div>
        </div>
        <div class="g-rides">${D.vehicles.map(v => `<button class="ride${v.id === veh.id ? ' sel' : ''}" data-v="${v.id}" title="${esc(v.name)}"><img alt="${esc(v.name)}" src="${kartThumb(v.id, p.color)}"></button>`).join('')}</div>
        <div class="g-controls">
          <div class="g-keys">${layouts.map(li => keypadHtml(D.controls[li], pr.autoGas)).join('<span class="or">or</span>')}${layouts.some(li => D.controls[li].mouse) ? '<span class="or">or 🖱️ clicks</span>' : ''}</div>
          <button class="uk-toggle g-gas" aria-pressed="${pr.autoGas}"><span class="knob"></span><span>Auto-gas<small>${pr.autoGas ? 'just steer!' : `hold ${esc(D.controls[layouts[0]].show.up)} to go`}</small></span></button>
        </div>
        <div class="g-boost"><span class="gb-ic">${ic('turbo')}</span><span class="gb-txt"><b>Boost</b><small>when your meter is full</small></span>
          <span class="gb-keys">${layouts.map(li => `<span class="uk-kbd">${esc(D.controls[li].show.boost)}</span>`).join('<span class="or">or</span>')}${layouts.some(li => D.controls[li].mouse) ? '<span class="or">or 🖱️ scroll</span>' : ''}<span class="or">· 🎮 RB</span></span></div>
        <div class="g-style">
          ${styleRow('finish', 'Paint', D.looks.finish, lk.finish)}
          ${styleRow('stripe', 'Stripes', D.looks.stripe, lk.stripe)}
          ${styleRow('spoiler', 'Spoiler', D.looks.spoiler, lk.spoiler)}
          ${styleRow('wheels', 'Wheels', D.looks.wheels, lk.wheels)}
          ${styleRow('cam', 'Camera', CAM_ORDER.map(id => ({ id, ...D.tuning.view.cameras[id] })), lk.cam)}
          <div class="g-camkeys">${layouts.map(li => `<span class="uk-kbd">${esc(D.controls[li].show.cam)}</span>`).join('')} switch view
            · hold ${layouts.map(li => `<span class="uk-kbd">${esc(D.controls[li].show.back)}</span>`).join('')} to look back${layouts.some(li => D.controls[li].mouse) ? ' · 🖱️ middle button' : ''} · 🎮 Y / X</div>
        </div>`;
      const pick = id => { pr.vehicle = id; savePrefs(); FX.play('pop'); renderGarage(); };
      const idx = D.vehicles.findIndex(v => v.id === veh.id);
      card.querySelector('.prev').onclick = () => pick(D.vehicles[(idx - 1 + D.vehicles.length) % D.vehicles.length].id);
      card.querySelector('.next').onclick = () => pick(D.vehicles[(idx + 1) % D.vehicles.length].id);
      card.querySelectorAll('.ride').forEach(b => b.onclick = () => pick(b.dataset.v));
      card.querySelector('.g-gas').onclick = () => { pr.autoGas = !pr.autoGas; savePrefs(); FX.play('click'); renderGarage(); };
      card.querySelectorAll('.g-chip').forEach(b => b.onclick = () => {
        lk[b.dataset.k] = b.dataset.v; savePrefs(); FX.play('pop');
        b.parentNode.querySelectorAll('.g-chip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        b.closest('.g-opt').querySelector('.g-lbl b').textContent = b.dataset.name;
        const pv = previews.find(x => x.canvas === card.querySelector('.g-preview')); if (pv) pv.look = lookOnly(lk);
      });
      box.appendChild(card);
      previews.push({ canvas: card.querySelector('.g-preview'), vehicle: veh.id, color: p.color, look: lookOnly(lk), avatar: p.avatar, number: i + 1, phase: i * 1.3 });
    });
    if (!slots.length) box.innerHTML = '<p class="hint">Pick who is playing above.</p>';
    updateDock();
  }

  let lobbyMode = 'local';
  function syncStartButton() {
    if ($('setup').hidden) return;
    const btn = $('startBtn');
    const real = document.querySelector('#lobby [data-start]');
    let label = 'Start the race', dis = false;
    if (!glOk) { label = '3D graphics not available'; dis = true; }
    else if (lobbyMode === 'join') { label = Net.role === 'client' ? 'Waiting for the host…' : 'Join a room first'; dis = true; }
    else if (!real) { label = 'Create a room first'; dis = true; }
    else dis = real.disabled;
    if (btn.dataset.label !== label) { btn.dataset.label = label; btn.querySelector('span').textContent = label; }
    btn.disabled = dis;
  }

  function initSetup() {
    renderTrackPicker();
    renderOptions();
    Lobby.mount($('lobby'), {
      gameId: 'rainbow-rally', min: 1, max: 4,
      getSettings: () => ({ track: prefs.settings.track, laps: prefs.settings.laps, bots: prefs.settings.bots }),
      onModeChange: mode => { lobbyMode = mode; $('raceSettings').hidden = mode === 'join'; setTimeout(renderGarage, 0); },
      onStart: ({ players, settings, mode }) => {
        FX.play('whoosh');
        session = { players, settings: { ...settings }, mode };
        if (isAuth()) hostStartRace();
        else { showScreen('game'); }
      },
    });
    const lob = $('lobby');
    ['click', 'change'].forEach(ev => lob.addEventListener(ev, () => setTimeout(renderGarage, 30)));
    renderGarage();
    $('startBtn').onclick = () => {
      const real = document.querySelector('#lobby [data-start]');
      if (real && !real.disabled) real.click();
    };
    setInterval(syncStartButton, 250);
    syncStartButton();
    UIKit.stagger(document.querySelectorAll('#setup .rr-head, #setup .rr-step, #setup .how, #setup .rr-dock'), { each: .08, y: 24 });
    World.whenReady().then(() => { renderGarage(); makeTrackPictures(); }).catch(() => {});
  }

  // ------------------------------------------------------------------ pause menu
  function openPause() { UIKit.seg($('pauseQuality'), GFX_LEVELS, World.quality().level, applyGraphics, gfxLabel); }

  // ------------------------------------------------------------------ buttons
  $('pauseBtn').innerHTML = ic('pause');
  $('pauseBtn').onclick = () => togglePause();
  $('resumeBtn').onclick = () => requestPause(false);
  $('restartBtn').onclick = () => { if (isAuth()) hostStartRace(); };
  $('endBtn').onclick = () => { if (isAuth()) { R.paused = false; finishRace(); } };
  $('againBtn').onclick = () => { FX.play('click'); hostStartRace(); };
  const leave = () => {
    Engine.stop();
    if (window.Net && Net.role !== 'local') { Net.leave(); location.href = location.pathname; return; }
    R = null; worldBuilt = false; World.clearRace(); Hud.reset(); showScreen('setup'); renderGarage();
  };
  $('quitBtn').onclick = leave;
  $('setupBtn').onclick = leave;

  if (window.Net) {
    Net.on('message', onNetMessage);
    Net.on('peer-leave', dev => {
      if (!R || !isAuth()) return;
      R.cars.filter(c => c.human && c.device === dev && !c.robot).forEach(c => { c.robot = true; c.skill = .9; emit('left', { name: c.name }); });
    });
    Net.on('disconnected', () => { if (R && role() === 'client') { UIKit.openModal($('lostConn')); } });
  }

  // test hook for automated checks (harmless for players)
  window.__rally = {
    get R() { return R; }, get views() { return views; }, get webgl() { return glOk; }, get worldBuilt() { return worldBuilt; },
    keys, inputs, finishRace: () => finishRace(), stats: () => World.stats(), setQuality: q => World.setQuality(q), applyGraphics,
  };

  const glOk = World.init($('gl'));
  if (!glOk) { const w = $('noGL'); if (w) w.hidden = false; }
  Hud.mount($('hud'));
  FX.mountMuteButton();
  initSetup();
  requestAnimationFrame(frame);
