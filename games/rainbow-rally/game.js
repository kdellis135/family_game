/*
 * Rainbow Rally: game logic.
 * Content and tuning numbers live in track-data.js. You rarely need to change this file.
 *
 * Architecture (works the same for one shared keyboard and for online play):
 *   - The HOST (or the only computer, in local mode) runs the whole simulation.
 *   - Every device reads keys only for its own players and sends {t:'input'} to the host.
 *   - The host broadcasts snapshots ~20×/sec; clients interpolate and draw them.
 *   - Sounds and effects are "events": the host plays them and sends them along with snapshots.
 */
(function () {
  'use strict';
  const D = window.RACE_DATA, T = D.tuning;
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  const wrapAng = a => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const role = () => (window.Net ? Net.role : 'local');
  const isAuth = () => role() !== 'client';
  const myId = () => (window.Net ? Net.myId : 'local');
  const isMine = p => p.device === myId();
  const fmtTime = t => t == null ? '' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function hashStr(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
  function mix(hex, target, amt) {
    const p = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const a = p(hex), b = p(target);
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * amt)).join(',')})`;
  }
  const darker = (hex, amt = .3) => mix(hex, '#000000', amt);
  const lighter = (hex, amt = .5) => mix(hex, '#ffffff', amt);

  // ------------------------------------------------------------------ sounds
  const lastSound = {};
  function canSound(name, gap) {
    const now = performance.now();
    if (lastSound[name] && now - lastSound[name] < gap * 1000) return false;
    lastSound[name] = now; return true;
  }
  function sfx(name, gap = .08) { if (canSound(name, gap)) FX.play(name); }
  function tone(...a) { if (FX.isMuted()) return; try { FX.tone(...a); } catch (e) { /* no audio */ } }

  // ------------------------------------------------------------------ saved preferences
  const PREF_KEY = 'rainbowRally.prefs.v1';
  const prefs = (() => {
    try { const p = JSON.parse(localStorage.getItem(PREF_KEY)); if (p && p.settings) return p; } catch (e) { /* ignore */ }
    return { settings: { track: D.tracks[0].id, laps: 3, bots: 0 }, riders: {} };
  })();
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
  function riderPref(slot) {
    const r = prefs.riders['s' + slot] || (prefs.riders['s' + slot] = {});
    if (!D.vehicles.some(v => v.id === r.vehicle)) r.vehicle = D.vehicles[slot % D.vehicles.length].id;
    if (typeof r.autoGas !== 'boolean') r.autoGas = true;
    return r;
  }
  // roster slot index (0..3) of the n-th active player on this computer
  function activeSlots() { return Family.loadPlayers().map((p, i) => p.active ? i : -1).filter(i => i >= 0); }

  // =================================================================== TRACK
  function buildTrack(def) {
    const P = def.points.map(p => [p[0] * def.scale, p[1] * def.scale]);
    const n = P.length, dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      for (let s = 0; s < 30; s++) {
        const u = s / 30, u2 = u * u, u3 = u2 * u;
        const f = k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
        dense.push([f(0), f(1)]);
      }
    }
    const cum = [0]; let total = 0;
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1], b = dense[i % dense.length];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(total);
    }
    const N = Math.round(total / 8), sp = total / N;
    const X = new Float32Array(N), Y = new Float32Array(N), TX = new Float32Array(N), TY = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * sp;
      while (cum[j + 1] < s) j++;
      const a = dense[j], b = dense[(j + 1) % dense.length], u = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
      X[i] = a[0] + (b[0] - a[0]) * u; Y[i] = a[1] + (b[1] - a[1]) * u;
    }
    for (let i = 0; i < N; i++) {
      const dx = X[(i + 1) % N] - X[(i - 1 + N) % N], dy = Y[(i + 1) % N] - Y[(i - 1 + N) % N], l = Math.hypot(dx, dy) || 1;
      TX[i] = dx / l; TY[i] = dy / l;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < N; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minY = Math.min(minY, Y[i]); maxY = Math.max(maxY, Y[i]); }
    const hw = def.roadWidth / 2, wall = hw + T.shoulder, pad = wall + 320;
    const tr = { def, N, sp, L: total, X, Y, TX, TY, hw, wall, minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    tr.pickups = buildPickups(tr);
    return tr;
  }

  function sampleAt(tr, s) {
    s = ((s % tr.L) + tr.L) % tr.L;
    const f = s / tr.sp, i = Math.floor(f) % tr.N, j = (i + 1) % tr.N, u = f - Math.floor(f);
    let tx = lerp(tr.TX[i], tr.TX[j], u), ty = lerp(tr.TY[i], tr.TY[j], u); const l = Math.hypot(tx, ty) || 1;
    return { x: lerp(tr.X[i], tr.X[j], u), y: lerp(tr.Y[i], tr.Y[j], u), tx: tx / l, ty: ty / l, i };
  }

  // nearest point on the centre line: progress s along the lap and sideways offset lat (+ = right)
  function locate(tr, x, y, hint, win = 30) {
    let best = 0, bd = Infinity;
    const scan = i => { const dx = x - tr.X[i], dy = y - tr.Y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } };
    if (hint == null) for (let i = 0; i < tr.N; i++) scan(i);
    else for (let k = -win; k <= win; k++) scan(((hint + k) % tr.N + tr.N) % tr.N);
    const dx = x - tr.X[best], dy = y - tr.Y[best];
    const along = clamp(dx * tr.TX[best] + dy * tr.TY[best], -tr.sp, tr.sp);
    const lat = -dx * tr.TY[best] + dy * tr.TX[best];
    return { i: best, s: ((best * tr.sp + along) % tr.L + tr.L) % tr.L, lat, d: Math.sqrt(bd) };
  }

  function buildPickups(tr) {
    const out = [];
    const at = (frac, lane, extra = 0) => {
      const p = sampleAt(tr, frac * tr.L + extra), off = lane * tr.hw;
      return { x: p.x - p.ty * off, y: p.y + p.tx * off, ang: Math.atan2(p.ty, p.tx) };
    };
    (tr.def.pickups || []).forEach(pk => {
      if (pk.type === 'boost') out.push({ type: 'boost', ...at(pk.at, pk.lane || 0) });
      else if (pk.type === 'slip') out.push({ type: 'slip', ...at(pk.at, pk.lane || 0) });
      else if (pk.type === 'coins') for (let k = 0; k < (pk.count || 5); k++) out.push({ type: 'coin', ...at(pk.at, pk.lane || 0, k * 46) });
      else if (pk.type === 'items') [-0.55, 0, 0.55].forEach(l => out.push({ type: 'item', ...at(pk.at, l) }));
    });
    out.forEach((p, i) => { p.i = i; p.on = true; p.timer = 0; });
    return out;
  }

  // ------------------------------------------------------------------ static track picture
  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  const emojiCache = new Map();
  function emojiImg(e, size) {
    const key = e + '|' + size;
    let c = emojiCache.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = Math.ceil(size * 1.35);
      const g = c.getContext('2d');
      g.font = `${size}px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e, c.width / 2, c.height / 2 + size * .06);
      emojiCache.set(key, c);
    }
    return c;
  }

  function trackPath(g, tr) {
    g.beginPath();
    for (let i = 0; i < tr.N; i += 2) i === 0 ? g.moveTo(tr.X[i], tr.Y[i]) : g.lineTo(tr.X[i], tr.Y[i]);
    g.closePath();
  }

  function renderTrackCanvas(tr) {
    const def = tr.def, C = def.colors;
    const w = tr.maxX - tr.minX, h = tr.maxY - tr.minY;
    const scale = Math.min(1, Math.sqrt(12e6 / (w * h)));
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * scale); cv.height = Math.ceil(h * scale);
    const g = cv.getContext('2d');
    g.scale(scale, scale); g.translate(-tr.minX, -tr.minY);
    const r = rng(hashStr(def.id));
    g.fillStyle = C.ground; g.fillRect(tr.minX, tr.minY, w, h);
    (def.blobs || []).forEach(b => {
      g.fillStyle = b.color;
      for (let k = 0; k < b.count; k++) {
        const cx = tr.minX + r() * w, cy = tr.minY + r() * h, rad = b.min + r() * (b.max - b.min);
        g.beginPath();
        for (let m = 0; m < 5; m++) g.ellipse(cx + (r() - .5) * rad, cy + (r() - .5) * rad * .6, rad * (.5 + r() * .4), rad * (.35 + r() * .3), r() * 3, 0, TAU);
        g.fill();
      }
    });
    const sp = def.sprinkles;
    if (sp) for (let k = 0; k < sp.count; k++) {
      g.fillStyle = sp.colors[k % sp.colors.length];
      const x = tr.minX + r() * w, y = tr.minY + r() * h;
      if (sp.stick) { g.save(); g.translate(x, y); g.rotate(r() * 3); g.fillRect(-sp.size * 1.5, -sp.size / 2, sp.size * 3, sp.size); g.restore(); }
      else { g.beginPath(); g.arc(x, y, sp.size * (.5 + r()), 0, TAU); g.fill(); }
    }
    g.lineJoin = g.lineCap = 'round';
    trackPath(g, tr);
    // candy-striped rail at the edge of the grass strip (the physics wall is tr.wall)
    const RAIL = 15;
    if (C.glow) { g.shadowColor = C.wall; g.shadowBlur = 40; }
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = (tr.wall + RAIL + 7) * 2; g.stroke();   // soft shadow
    g.shadowBlur = 0;
    g.strokeStyle = darker(C.wall, .2); g.lineWidth = (tr.wall + RAIL + 3) * 2; g.stroke();  // outline
    g.strokeStyle = C.curbB; g.lineWidth = (tr.wall + RAIL) * 2; g.stroke();
    g.lineCap = 'butt'; g.setLineDash([26, 26]); g.strokeStyle = C.curbA; g.stroke(); g.setLineDash([]); g.lineCap = 'round';
    g.strokeStyle = darker(C.wall, .2); g.lineWidth = tr.wall * 2 + 4; g.stroke();             // inner edge line
    g.strokeStyle = C.shoulder; g.lineWidth = tr.wall * 2; g.stroke();
    g.strokeStyle = C.curbB; g.lineWidth = tr.hw * 2 + 18; g.stroke();
    g.setLineDash([30, 30]); g.strokeStyle = C.curbA; g.stroke(); g.setLineDash([]);
    g.strokeStyle = C.road; g.lineWidth = tr.hw * 2; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = tr.hw * 1.4; g.stroke();
    g.setLineDash([44, 44]); g.strokeStyle = C.centerLine; g.globalAlpha = .55; g.lineWidth = 6; g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
    // checkered start line
    const s0 = sampleAt(tr, 0), nx = -s0.ty, ny = s0.tx, sq = 15;
    const cols = Math.ceil(tr.hw * 2 / sq);
    for (let row = 0; row < 3; row++) for (let c = 0; c < cols; c++) {
      g.fillStyle = (row + c) % 2 ? '#222' : '#fff';
      const off = -tr.hw + c * sq, back = (row - 1.5) * sq;
      g.save(); g.translate(s0.x + nx * off + s0.tx * back, s0.y + ny * off + s0.ty * back);
      g.rotate(Math.atan2(s0.ty, s0.tx)); g.fillRect(0, 0, sq + .5, sq + .5); g.restore();
    }
    // decorations
    const items = [];
    for (let k = 0, tries = 0; k < def.decorCount && tries < def.decorCount * 12; tries++) {
      const x = tr.minX + r() * w, y = tr.minY + r() * h, size = def.decorSize * (.75 + r() * .6);
      if (locate(tr, x, y).d < tr.wall + 20 + size * .7) continue;
      items.push({ x, y, size, e: def.decor[Math.floor(r() * def.decor.length)] }); k++;
    }
    items.sort((a, b) => a.y - b.y).forEach(it => {
      g.fillStyle = 'rgba(0,0,0,.13)';
      g.beginPath(); g.ellipse(it.x, it.y + it.size * .42, it.size * .4, it.size * .13, 0, 0, TAU); g.fill();
      const img = emojiImg(it.e, Math.round(it.size));
      g.drawImage(img, it.x - img.width / 2, it.y - img.height / 2);
    });
    return { cv, scale };
  }

  function renderMinimap(tr, W, H) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const bw = tr.maxX - tr.minX, bh = tr.maxY - tr.minY, s = Math.min((W - 16) / bw, (H - 16) / bh);
    const ox = (W - bw * s) / 2 - tr.minX * s, oy = (H - bh * s) / 2 - tr.minY * s;
    g.translate(ox, oy); g.scale(s, s);
    g.lineJoin = 'round'; trackPath(g, tr);
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = tr.hw * 2 + 70; g.stroke();
    g.strokeStyle = tr.def.colors.road; g.lineWidth = tr.hw * 2; g.stroke();
    const s0 = sampleAt(tr, 0);
    g.strokeStyle = '#fff'; g.lineWidth = 40; g.beginPath();
    g.moveTo(s0.x + s0.ty * tr.hw, s0.y - s0.tx * tr.hw); g.lineTo(s0.x - s0.ty * tr.hw, s0.y + s0.tx * tr.hw); g.stroke();
    return { cv, s, ox, oy };
  }

  // ------------------------------------------------------------------ vehicles
  function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function drawVehicle(g, shape, color, t = 0) {
    const dark = darker(color, .35), light = lighter(color, .45);
    const wheel = (x, y, w, h) => { g.fillStyle = '#1e2230'; rrect(g, x - w / 2, y - h / 2, w, h, 2.5); g.fill(); };
    g.lineWidth = 2; g.strokeStyle = dark;
    if (shape === 'kart') {
      [[13, 14], [13, -14], [-13, 14], [-13, -14]].forEach(([x, y]) => wheel(x, y, 13, 8));
      g.fillStyle = '#2b2f3d'; g.fillRect(-13, -12, 3, 24); g.fillRect(10, -12, 3, 24);
      g.fillStyle = color; rrect(g, -19, -9, 38, 18, 7); g.fill(); g.stroke();
      g.fillStyle = dark; rrect(g, 19, -12, 5, 24, 2); g.fill();
      g.fillStyle = light; rrect(g, -16, -6, 8, 12, 3); g.fill();
    } else if (shape === 'monster') {
      [[15, 15], [15, -15], [-15, 15], [-15, -15]].forEach(([x, y]) => {
        wheel(x, y, 17, 11); g.fillStyle = '#3a4054';
        for (let k = -6; k <= 6; k += 4) g.fillRect(x + k - .8, y - 5.5, 1.6, 11);
      });
      g.fillStyle = color; rrect(g, -23, -13, 46, 26, 8); g.fill(); g.stroke();
      g.fillStyle = light; rrect(g, -9, -10, 18, 20, 4); g.fill();
      g.fillStyle = '#bfe9ff'; rrect(g, 7, -9, 6, 18, 2); g.fill();
      g.fillStyle = '#ffe066'; g.fillRect(20, -10, 3, 5); g.fillRect(20, 5, 3, 5);
    } else if (shape === 'bubble') {
      [[11, 14], [11, -14], [-11, 14], [-11, -14]].forEach(([x, y]) => wheel(x, y, 9, 6));
      g.fillStyle = color; g.beginPath(); g.ellipse(0, 0, 22, 15.5, 0, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = 'rgba(205,239,253,.85)'; g.beginPath(); g.ellipse(3, 0, 11, 10, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(7, -4, 3.5, 2, -.5, 0, TAU); g.fill();
    } else { // racer
      [[14, 13], [14, -13], [-14, 13], [-14, -13]].forEach(([x, y]) => wheel(x, y, 12, 7));
      g.fillStyle = color;
      g.beginPath(); g.moveTo(-23, -11); g.lineTo(12, -11); g.quadraticCurveTo(25, -8, 26, 0); g.quadraticCurveTo(25, 8, 12, 11); g.lineTo(-23, 11); g.closePath();
      g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-21, -2.5, 44, 5);
      g.fillStyle = '#bfe9ff'; rrect(g, 3, -8, 9, 16, 3); g.fill();
      g.fillStyle = dark; rrect(g, -28, -13, 6, 26, 2); g.fill();
    }
  }
  const vehicleById = id => D.vehicles.find(v => v.id === id) || D.vehicles[0];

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
      cfg, def, track: tr, laps: cfg.laps, phase: 'countdown', cd: 3.6, t: 0, paused: false,
      cars: cfg.cars.map((m, k) => makeCar(m, k, tr)), bananas: [], finishCount: 0, firstFinishT: null, endT: null,
      evq: [], snaps: [], lastCdShown: null, results: null,
    };
    R.pic = renderTrackCanvas(tr);
    R.mini = renderMinimap(tr, 210, 150);
    particles.length = 0; floats.length = 0;
    cam.init = false;
    for (const id in inputs) delete inputs[id];
  }

  // ------------------------------------------------------------------ host: start a race
  function hostStartRace() {
    const s = session.settings;
    const humans = session.players.map(p => {
      const pr = hostPrefs[p.id] || {};
      return { id: p.id, name: p.name, avatar: p.avatar, color: p.color, device: p.device, human: true,
        vehicle: pr.vehicle || D.vehicles[0].id, autoGas: pr.autoGas !== false };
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
    buildHud();
    showScreen('game');
    $('pause').hidden = true; $('results').hidden = true;
    sendMyPrefs();
  }

  function sendMyPrefs() {
    if (!window.Net || !session) return;
    const p = {};
    localPlayers.forEach(lp => { p[lp.id] = { vehicle: lp.vehicle, autoGas: lp.autoGas }; });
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
        banner(String(d.n), 'cd'); tone(440, .2, 'triangle', .14); break;
      case 'go':
        banner('GO!', 'go'); tone(880, .5, 'triangle', .16); tone(1320, .5, 'sine', .07, .05); break;
      case 'coin':
        sfx('coin', .07); if (c) { addFloat(c, '+🪙', '#a86b00'); burst(d.x, d.y, ['#ffd84d', '#fff3a8'], 8); } break;
      case 'item': {
        const it = D.items.find(i => i.id === d.item);
        sfx('card', .1);
        if (c && it) addFloat(c, `${it.emoji} ${it.text}`, '#6a37c9');
        burst(d.x, d.y, ['#ff5d73', '#3fa7ff', '#2ecc71', '#ffb020', '#a66bff'], 14);
        if (d.item === 'banana') setTimeout(() => sfx('pop'), 150);
        break;
      }
      case 'boost':
        if (canSound('boost', .15)) tone(260, .4, 'triangle', .09, 0, 820);
        break;
      case 'drift':
        if (canSound('drift', .15)) tone(520, .25, 'square', .04, 0, 1040);
        if (c) addFloat(c, '✨ Drift boost!', '#1f6fc2');
        break;
      case 'spin':
        if (canSound('spin', .12)) { tone(760, .4, 'sine', .11, 0, 190); tone(1000, .15, 'triangle', .05, .25, 1500); }
        if (c) addFloat(c, `${d.e || ''} ${d.msg}`, '#e0433a');
        break;
      case 'shieldpop':
        sfx('pop'); if (c) addFloat(c, '🫧 Pop! Saved!', '#1f6fc2'); break;
      case 'catchup':
        sfx('whoosh', .3); if (c) { addFloat(c, '🚀 Catch up!', '#17904f'); if (c.human) FX.toast(`🚀 ${c.avatar} ${c.name}: catch up!`); }
        break;
      case 'reset':
        sfx('pop'); if (c) addFloat(c, '🛟 Back on the road!', '#17904f'); break;
      case 'lap':
        if (c) addFloat(c, d.final ? '🏁 Final lap!' : `Lap ${d.lap}!`, '#ff7a59');
        if (d.final && !R.saidFinal) { R.saidFinal = true; banner('🏁 FINAL LAP!', 'msg'); sfx('card'); } else sfx('buy', .3);
        break;
      case 'finish':
        if (c) {
          addFloat(c, `${ord(d.place)}! 🎉`, '#ff7a59');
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
    if (c.boost > 0) m *= T.boostFactor;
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
    c.boost = Math.max(0, c.boost - dt); c.shield = Math.max(0, c.shield - dt); c.ghost = Math.max(0, c.ghost - dt);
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
    if (gas) { if (vf < maxS) vf = Math.min(maxS, vf + T.accel * (c.boost > 0 ? 1.8 : 1) * dt); }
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
          p.on = false; p.timer = 8; c.st.coins++; emit('coin', { id: c.id, x: p.x | 0, y: p.y | 0 }); break;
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
      const auto = !c.human || c.robot || c.finished;
      physics(c, auto ? autopilot(c) : inputs[c.id], dt);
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
      (c.ghost > 0 ? 16 : 0) | (c.finished ? 32 : 0) | (c.wrongT > 1.2 ? 64 : 0) | (c.driftT > T.driftBoostAfter ? 128 : 0);
    Net.broadcast({
      t: 'snap', ph: R.phase, pz: R.paused, rt: Math.round(R.t * 10) / 10,
      c: R.cars.map(c => [Math.round(c.x), Math.round(c.y), Math.round(c.a * 100), Math.round(c.vf), flags(c), Math.round(c.dist), c.pos, c.lapsDone, Math.round(c.spinVis * 10), c.place]),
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
          if (c) { c.vehicle = msg.prefs[id].vehicle; c.autoGas = msg.prefs[id].autoGas !== false; changed = true; }
        }
        if (changed && role() === 'host') Net.broadcast({ t: 'meta', cars: R.cars.map(c => ({ vehicle: c.vehicle, autoGas: c.autoGas })) });
        if (changed) refreshHudKeys();
      } else if (msg.t === 'pause' && R && R.phase !== 'done') {
        setPaused(msg.on);
      } else if (msg.t === 'end' && R) finishRace();
    } else {
      if (msg.t === 'race') enterRace(msg.cfg);
      else if (msg.t === 'snap') applySnapshot(msg);
      else if (msg.t === 'meta' && R) { msg.cars.forEach((m, i) => { if (R.cars[i]) Object.assign(R.cars[i], m); }); refreshHudKeys(); }
    }
  }

  // =================================================================== LOCAL INPUT
  const keys = new Set();
  let mouseL = false, mouseR = false;
  let localPlayers = [];    // [{id, layouts:[idx], pad, vehicle, autoGas, lastSent}]

  function setupLocalControls() {
    const mine = R.cars.filter(c => c.human && isMine(c));
    const slots = activeSlots();
    localPlayers = mine.map((c, i) => {
      const pr = riderPref(slots[i] != null ? slots[i] : i);
      return {
        id: c.id, pad: i, vehicle: pr.vehicle, autoGas: pr.autoGas, last: '', lastT: 0,
        layouts: mine.length === 1 ? [0, 1] : [i % D.controls.length],
      };
    });
    if (isAuth()) localPlayers.forEach(lp => { const c = carById(lp.id); c.vehicle = lp.vehicle; c.autoGas = lp.autoGas; hostPrefs[lp.id] = { vehicle: lp.vehicle, autoGas: lp.autoGas }; });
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
    }
    return k;
  }

  function pollInputs() {
    const now = performance.now();
    localPlayers.forEach(lp => {
      const k = readInput(lp);
      if (isAuth()) { inputs[lp.id] = k; return; }
      const sig = JSON.stringify(k);
      if (sig !== lp.last || now - lp.lastT > 150) {
        if (now - lp.lastT > 25 || sig !== lp.last) { Net.send({ t: 'input', id: lp.id, k }); lp.last = sig; lp.lastT = now; }
      }
    });
  }

  const GAME_KEYS = new Set(D.controls.flatMap(c => [...c.up, ...c.down, ...c.left, ...c.right]));
  document.addEventListener('keydown', e => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (e.code === 'Escape' && !$('game').hidden) { togglePause(); e.preventDefault(); return; }
    if (!$('game').hidden && (GAME_KEYS.has(e.code) || e.code === 'Space')) e.preventDefault();
    keys.add(e.code);
  });
  document.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
  const gameEl = () => $('game');
  document.addEventListener('mousedown', e => {
    if ($('game').hidden || e.target.closest('button, a, .overlay')) return;
    if (e.button === 0) mouseL = true; if (e.button === 2) mouseR = true;
  });
  document.addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
  document.addEventListener('contextmenu', e => { if (!gameEl().hidden) e.preventDefault(); });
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
    $('pause').hidden = !show;
    $('pauseHostOnly').hidden = !isAuth();
  }

  // =================================================================== CAMERA & DRAWING
  const cv = $('cv'), g = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const cam = { x: 0, y: 0, z: 1, init: false };
  const particles = [], floats = [];

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  window.addEventListener('resize', resize);

  function focusCars() {
    let f = R.cars.filter(c => c.human && isMine(c) && !c.finished);
    if (!f.length) f = R.cars.filter(c => c.human && !c.finished);
    if (!f.length) f = R.cars.filter(c => c.human);
    return f.length ? f : R.cars;
  }

  function updateCamera(dt) {
    const f = focusCars();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    f.forEach(c => {
      const lx = c.x + Math.cos(c.a) * c.vf * .45, ly = c.y + Math.sin(c.a) * c.vf * .45;
      x0 = Math.min(x0, c.x, lx); x1 = Math.max(x1, c.x, lx); y0 = Math.min(y0, c.y, ly); y1 = Math.max(y1, c.y, ly);
    });
    const m = T.camera.margin, base = Math.min(W / 1280, H / 760) || 1;
    const zFit = Math.min(W / (x1 - x0 + m * 2), (H - 90) / (y1 - y0 + m * 2));
    const z = clamp(zFit, T.camera.minZoom * base, T.camera.maxZoom * base);
    const tx = (x0 + x1) / 2, ty = (y0 + y1) / 2 + 30 / z;
    if (!cam.init) { cam.x = tx; cam.y = ty; cam.z = z; cam.init = true; }
    const k = 1 - Math.exp(-dt * 6);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (z - cam.z) * (1 - Math.exp(-dt * 2));
  }
  const toScreen = (x, y) => [(x - cam.x) * cam.z + W / 2, (y - cam.y) * cam.z + H / 2];

  function addFloat(c, text, color) { floats.push({ id: c.id, text, color, t: 0, life: 1.8, n: floats.filter(f => f.id === c.id).length }); }
  function burst(x, y, colors, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = 60 + Math.random() * 160;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .6, max: .6, size: 4 + Math.random() * 4, color: colors[i % colors.length] });
    }
  }

  function spawnParticles(c, dt) {
    if (particles.length > 700) return;
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    const back = (side) => [c.x - fx * 20 - fy * side, c.y - fy * 20 + fx * side];
    if (c.offroad && Math.abs(c.vf) > 90 && Math.random() < dt * 30) {
      const [x, y] = back((Math.random() - .5) * 24);
      particles.push({ x, y, vx: -fx * 30 + (Math.random() - .5) * 40, vy: -fy * 30 + (Math.random() - .5) * 40, life: .7, max: .7, size: 7 + Math.random() * 7, color: darker(R.def.colors.ground.length === 7 ? R.def.colors.ground : '#999999', .18), puff: true });
    }
    if (c.drifting && Math.random() < dt * 40) {
      const side = Math.random() < .5 ? -12 : 12, [x, y] = back(side);
      particles.push({ x, y, vx: (Math.random() - .5) * 80, vy: (Math.random() - .5) * 80, life: .35, max: .35, size: 3 + Math.random() * 2, color: c.driftT > T.driftBoostAfter ? (Math.random() < .5 ? '#ffb020' : '#ff5d73') : '#7fd6ff' });
    }
    if (c.boost > 0 && Math.random() < dt * 50) {
      const [x, y] = back((Math.random() - .5) * 10);
      particles.push({ x: x - fx * 6, y: y - fy * 6, vx: -fx * 120 + (Math.random() - .5) * 40, vy: -fy * 120 + (Math.random() - .5) * 40, life: .3, max: .3, size: 6 + Math.random() * 5, color: Math.random() < .5 ? '#ffb020' : '#ff6a4d' });
    }
  }

  function draw(now, dt) {
    const tr = R.track, t = now / 1000;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = R.def.colors.ground; g.fillRect(0, 0, W, H);
    g.setTransform(DPR * cam.z, 0, 0, DPR * cam.z, DPR * (W / 2 - cam.x * cam.z), DPR * (H / 2 - cam.y * cam.z));
    g.drawImage(R.pic.cv, tr.minX, tr.minY, R.pic.cv.width / R.pic.scale, R.pic.cv.height / R.pic.scale);

    // pickups
    const vx0 = cam.x - W / 2 / cam.z - 80, vx1 = cam.x + W / 2 / cam.z + 80, vy0 = cam.y - H / 2 / cam.z - 80, vy1 = cam.y + H / 2 / cam.z + 80;
    for (const p of tr.pickups) {
      if (p.x < vx0 || p.x > vx1 || p.y < vy0 || p.y > vy1) continue;
      g.save(); g.translate(p.x, p.y);
      if (p.type === 'boost') {
        g.rotate(p.ang);
        g.fillStyle = 'rgba(255,176,32,.9)'; rrect(g, -38, -30, 76, 60, 12); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
        for (let k = 0; k < 3; k++) {
          const ph = ((t * 2 + k / 3) % 1);
          g.strokeStyle = `rgba(255,255,255,${.35 + ph * .65})`; g.lineWidth = 7; g.lineJoin = 'round';
          const x = -24 + k * 18;
          g.beginPath(); g.moveTo(x, -16); g.lineTo(x + 12, 0); g.lineTo(x, 16); g.stroke();
        }
      } else if (p.type === 'slip') {
        g.rotate(t * 1.5 + p.i);
        g.fillStyle = R.def.slip.color; g.beginPath(); g.ellipse(0, 0, 40, 30, 0, 0, TAU); g.fill();
        g.rotate(-(t * 1.5 + p.i));
        const img = emojiImg(R.def.slip.emoji, 36); g.drawImage(img, -img.width / 2, -img.height / 2);
      } else if (p.on && p.type === 'coin') {
        const sx = Math.abs(Math.cos(t * 4 + p.i));
        g.scale(Math.max(.15, sx), 1);
        g.fillStyle = '#e0a400'; g.beginPath(); g.arc(0, 2, 13, 0, TAU); g.fill();
        g.fillStyle = '#ffd84d'; g.beginPath(); g.arc(0, 0, 13, 0, TAU); g.fill();
        g.strokeStyle = '#fff3a8'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.stroke();
      } else if (p.on && p.type === 'item') {
        const bob = Math.sin(t * 3 + p.i) * 3;
        g.translate(0, bob); g.rotate(Math.sin(t * 2 + p.i) * .15);
        g.fillStyle = 'rgba(0,0,0,.18)'; rrect(g, -17, -13, 36, 36, 9); g.fill();
        g.fillStyle = `hsl(${(t * 90 + p.i * 40) % 360},85%,60%)`; rrect(g, -18, -18, 36, 36, 9); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
        g.fillStyle = '#fff'; g.font = `700 24px Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, 1);
      }
      g.restore();
    }
    for (const b of R.bananas) { const img = emojiImg('🍌', 30); g.drawImage(img, b.x - img.width / 2, b.y - img.height / 2); }

    // particles (under cars)
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt; if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .95; p.vy *= .95;
      const k = p.life / p.max;
      g.globalAlpha = p.puff ? k * .55 : k;
      g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.size * (p.puff ? 1.6 - k * .6 : k), 0, TAU); g.fill();
    }
    g.globalAlpha = 1;

    // cars
    const order = R.cars.slice().sort((a, b) => a.y - b.y);
    for (const c of order) {
      if (!R.paused) spawnParticles(c, dt);
      g.save(); g.translate(c.x, c.y);
      if (c.ghost > 0 && !c.finished) g.globalAlpha = .5 + .3 * Math.sin(t * 20);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(4, 7, 26, 17, 0, 0, TAU); g.fill();
      if (isMine(c) && c.human && !c.finished) {
        g.strokeStyle = c.color; g.globalAlpha *= .55; g.lineWidth = 4;
        g.beginPath(); g.arc(0, 0, 32 + Math.sin(t * 5) * 2, 0, TAU); g.stroke(); g.globalAlpha = c.ghost > 0 ? .6 : 1;
      }
      g.save(); g.rotate(c.a + c.spinVis);
      drawVehicle(g, vehicleById(c.vehicle).shape, c.color, t);
      g.restore();
      const av = emojiImg(c.avatar, 24); g.drawImage(av, -av.width / 2, -av.height / 2 - 2);
      if (c.shield > 0) {
        g.fillStyle = 'rgba(140,220,255,.22)'; g.strokeStyle = 'rgba(160,230,255,.9)'; g.lineWidth = 3;
        g.beginPath(); g.arc(0, 0, 34 + Math.sin(t * 6) * 2, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(-12, -16, 7, 4, -.6, 0, TAU); g.fill();
      }
      g.restore();
    }

    // screen-space: name tags, floating texts, off-screen arrows
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const c of R.cars) {
      const [sx, sy] = toScreen(c.x, c.y);
      if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
      const label = c.finished ? `🏁 ${c.name}` : c.name;
      g.font = '600 13px Fredoka, sans-serif';
      const w = g.measureText(label).width + 14, ty = sy - 34 * cam.z - 16;
      g.fillStyle = c.color; rrect(g, sx - w / 2, ty - 10, w, 20, 10); g.fill();
      g.fillStyle = '#fff'; g.fillText(label, sx, ty + 1);
      if (c.wrongT > 1.2 && c.human) {
        g.font = '700 16px Fredoka, sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#e0433a'; g.lineWidth = 4;
        g.strokeText('↩ Turn around!', sx, ty - 22); g.fillText('↩ Turn around!', sx, ty - 22);
      }
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i]; f.t += dt;
      if (f.t > f.life) { floats.splice(i, 1); continue; }
      const c = carById(f.id); if (!c) continue;
      const [sx, sy] = toScreen(c.x, c.y);
      const k = f.t / f.life, pop = Math.min(1, f.t * 6);
      g.globalAlpha = 1 - Math.max(0, k - .7) / .3;
      g.font = `700 ${Math.round(20 * (.6 + .4 * pop))}px Fredoka, sans-serif`;
      g.lineWidth = 5; g.strokeStyle = '#fff'; g.fillStyle = f.color;
      const y = sy - 70 - k * 40 - f.n * 24;
      g.strokeText(f.text, sx, y); g.fillText(f.text, sx, y);
    }
    g.globalAlpha = 1;
    // arrows for my players that are off the screen
    for (const c of R.cars) {
      if (!c.human || !isMine(c) || c.finished) continue;
      const [sx, sy] = toScreen(c.x, c.y);
      if (sx > 0 && sx < W && sy > 0 && sy < H) continue;
      const ex = clamp(sx, 34, W - 34), ey = clamp(sy, 34, H - 120);
      g.fillStyle = c.color; g.beginPath(); g.arc(ex, ey, 24, 0, TAU); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
      const img = emojiImg(c.avatar, 24); g.drawImage(img, ex - img.width / 2, ey - img.height / 2);
    }
    drawMinimap();
  }

  function drawMinimap() {
    const m = R.mini, x = W - m.cv.width - 14, y = 14;
    g.fillStyle = 'rgba(255,255,255,.35)'; rrect(g, x - 4, y - 4, m.cv.width + 8, m.cv.height + 8, 16); g.fill();
    g.drawImage(m.cv, x, y);
    for (const c of R.cars.slice().reverse()) {
      const px = x + m.ox + c.x * m.s, py = y + m.oy + c.y * m.s, mine = c.human && isMine(c);
      g.fillStyle = c.color; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(px, py, mine ? 7 : c.human ? 5.5 : 4, 0, TAU); g.fill(); g.stroke();
    }
  }

  // =================================================================== HUD
  let hudEls = [];
  function keyHint(lp, c) {
    const L = lp.layouts.map(i => D.controls[i]);
    const k = n => L.map(l => l.show[n]).join('/');
    const mouse = L.some(l => l.mouse) ? ' <span class="kh">🖱️ L/R</span>' : '';
    return `<kbd>${k('left')}</kbd><kbd>${k('right')}</kbd> steer · ` +
      (c.autoGas ? `<span class="kh">auto-gas</span> · <kbd>${k('down')}</kbd> brake` : `<kbd>${k('up')}</kbd> gas · <kbd>${k('down')}</kbd> brake`) + mouse;
  }
  function buildHud() {
    const box = $('hudPlayers');
    box.innerHTML = '';
    hudEls = R.cars.map(c => {
      const el = document.createElement('div');
      el.className = 'chip' + (c.human ? '' : ' bot') + (c.human && isMine(c) ? ' mine' : '');
      el.style.setProperty('--pc', c.color);
      el.innerHTML = `
        <div class="c-pos"></div>
        <div class="c-av" style="background:${lighter(c.color, .55)}">${c.avatar}</div>
        <div class="c-main"><div class="c-name">${esc(c.name)}${c.human && !isMine(c) ? ' <small>📡</small>' : ''}${!c.human ? ' <small>robot</small>' : ''}</div>
        <div class="c-lap"></div><div class="c-keys"></div></div>
        <div class="c-fx"></div>`;
      box.appendChild(el);
      return { c, el, pos: el.querySelector('.c-pos'), lap: el.querySelector('.c-lap'), keys: el.querySelector('.c-keys'), fx: el.querySelector('.c-fx'), cache: {} };
    });
    refreshHudKeys();
    $('trackName').textContent = `${R.def.emoji} ${R.def.name}`;
  }
  function refreshHudKeys() {
    hudEls.forEach(h => {
      const lp = localPlayers.find(l => l.id === h.c.id);
      h.keys.innerHTML = lp ? keyHint(lp, h.c) : '';
    });
  }
  function setText(h, key, el, v, html) { if (h.cache[key] !== v) { h.cache[key] = v; html ? el.innerHTML = v : el.textContent = v; } }
  function updateHud() {
    hudEls.forEach(h => {
      const c = h.c;
      setText(h, 'pos', h.pos, ord(c.finished ? c.place : c.pos));
      h.el.classList.toggle('first', (c.finished ? c.place : c.pos) === 1);
      const lap = c.finished ? '🏁 Finished!' : `Lap ${clamp(c.lapsDone + 1, 1, R.laps)} / ${R.laps}`;
      setText(h, 'lap', h.lap, lap);
      setText(h, 'fx', h.fx, (c.boost > 0 ? '🚀' : '') + (c.shield > 0 ? '🫧' : '') + (c.spin > 0 || c.spinVis > 0 ? '😵' : ''));
    });
    setText(hudEls[0] || { cache: {} }, 'time', $('raceTime'), R.phase === 'countdown' ? 'Get ready!' : `⏱️ ${fmtTime(R.t)}`);
  }

  let bannerTimer = null;
  function banner(text, kind) {
    const b = $('banner');
    b.textContent = text; b.className = 'banner show ' + kind;
    void b.offsetWidth;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.className = 'banner', kind === 'cd' ? 800 : 1300);
  }

  // =================================================================== MAIN LOOP
  let lastT = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
    if (!R || $('game').hidden && $('results').hidden) return;
    if (!$('game').hidden || !$('results').hidden) {
      pollInputs();
      if (isAuth()) simulate(dt, now);
      else interpolate();
      updateCamera(dt);
      draw(now, R.paused ? 0 : dt);
      updateHud();
    }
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
    const awardOf = id => id === 'robot' ? { icon: '🤖', title: 'Robot Buddy', desc: 'Beep boop, great race!' } : D.awards.find(a => a.id === id);
    $('resultSub').textContent = `What a race on ${R.def.emoji} ${R.def.name}! Everybody was awesome.`;
    $('resultList').innerHTML = list.map((r, i) => `
      <div class="rcard${r.human ? '' : ' bot'}" style="--pc:${r.color}; animation-delay:${i * .12}s">
        <div class="r-place">${r.place <= 3 ? ['🥇', '🥈', '🥉'][r.place - 1] : ord(r.place)}</div>
        <div class="r-av" style="background:${lighter(r.color, .55)}">${r.avatar}</div>
        <div>
          <div class="r-name">${esc(r.name)}</div>
          <div class="r-msg">${r.time != null ? (D.finishMessages[r.place - 1] || `${ord(r.place)} place, what a racer! 🎈`) : 'Still zooming when the race ended! 🏎️💨'}</div>
          <div class="awards">${r.awards.map(id => { const a = awardOf(id); return a ? `<span class="award">${a.icon} ${a.title}<small>${a.desc}</small></span>` : ''; }).join('')}</div>
        </div>
        <div class="r-time">${r.time != null ? fmtTime(r.time) : '—'}<small>${r.best != null ? 'best lap ' + fmtTime(r.best) : ''}${r.coins ? ` · 🪙 ${r.coins}` : ''}</small></div>
      </div>`).join('');
    $('resultsHost').hidden = !isAuth();
    $('resultsWait').hidden = isAuth();
    renderNextTrackPicker();
    $('results').hidden = false;
    FX.play('win'); FX.confetti(3500);
  }

  function renderNextTrackPicker() {
    const box = $('nextTracks');
    box.innerHTML = '';
    D.tracks.forEach(t => {
      const b = document.createElement('button');
      b.className = 'mini-track' + (t.id === session.settings.track ? ' sel' : '');
      b.innerHTML = `${t.emoji} ${esc(t.name)}`;
      b.onclick = () => { session.settings.track = t.id; prefs.settings.track = t.id; savePrefs(); FX.play('click'); renderNextTrackPicker(); };
      box.appendChild(b);
    });
  }

  // =================================================================== SCREENS & SETUP
  function showScreen(name) {
    ['setup', 'game'].forEach(s => $(s).hidden = s !== name);
    if (name === 'setup') { $('results').hidden = true; $('pause').hidden = true; }
  }

  function trackPreview(def, w, h) {
    const tr = buildTrack(def);
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
    const x = c.getContext('2d');
    const bw = tr.maxX - tr.minX - 500, bh = tr.maxY - tr.minY - 500, s = Math.min(c.width / bw, c.height / bh);
    x.fillStyle = def.colors.ground; x.fillRect(0, 0, c.width, c.height);
    const r = rng(hashStr(def.id) + 3);
    (def.blobs || []).forEach(b => { x.fillStyle = b.color; for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(r() * c.width, r() * c.height, (b.min + r() * (b.max - b.min)) * s, 0, TAU); x.fill(); } });
    x.translate((c.width - bw * s) / 2 - (tr.minX + 250) * s, (c.height - bh * s) / 2 - (tr.minY + 250) * s); x.scale(s, s);
    x.lineJoin = 'round'; trackPath(x, tr);
    if (def.colors.glow) { x.shadowColor = def.colors.wall; x.shadowBlur = 30; }
    x.strokeStyle = def.colors.wall; x.lineWidth = tr.wall * 2 + 30; x.stroke(); x.shadowBlur = 0;
    x.strokeStyle = def.colors.curbA; x.lineWidth = tr.hw * 2 + 30; x.stroke();
    x.strokeStyle = def.colors.road; x.lineWidth = tr.hw * 2; x.stroke();
    x.setTransform(1, 0, 0, 1, 0, 0);
    def.decor.slice(0, 5).forEach((e, i) => {
      const img = emojiImg(e, 34); x.drawImage(img, 8 + i * (c.width - 60) / 4, c.height - img.height - 4);
    });
    return c;
  }

  function renderTrackPicker() {
    const box = $('trackPicker');
    box.innerHTML = '';
    D.tracks.forEach(t => {
      const b = document.createElement('button');
      b.className = 'track-card' + (t.id === prefs.settings.track ? ' sel' : '');
      b.appendChild(trackPreview(t, 220, 140));
      const info = document.createElement('div');
      info.className = 'tc-info';
      info.innerHTML = `<b>${t.emoji} ${esc(t.name)}</b><small>${esc(t.blurb)}</small>`;
      b.appendChild(info);
      b.onclick = () => { prefs.settings.track = t.id; savePrefs(); FX.play('click'); box.querySelectorAll('.track-card').forEach(x => x.classList.toggle('sel', x === b)); };
      box.appendChild(b);
    });
  }

  function renderChoices(el, values, key, fmt) {
    el.innerHTML = '';
    values.forEach(v => {
      const b = document.createElement('button');
      b.className = 'choice' + (prefs.settings[key] === v ? ' sel' : '');
      b.innerHTML = fmt(v);
      b.onclick = () => { prefs.settings[key] = v; savePrefs(); FX.play('click'); renderChoices(el, values, key, fmt); };
      el.appendChild(b);
    });
  }

  function vehicleThumb(shape, color) {
    const c = document.createElement('canvas'); c.width = 120; c.height = 80;
    const x = c.getContext('2d'); x.translate(60, 40); x.scale(1.7, 1.7); x.rotate(-Math.PI / 2 + .35);
    drawVehicle(x, shape, color); return c;
  }

  function renderGarage() {
    const box = $('garage');
    const players = Family.loadPlayers();
    const slots = activeSlots();
    box.innerHTML = '';
    slots.forEach((slot, i) => {
      const p = players[slot], pr = riderPref(slot);
      const layouts = slots.length === 1 ? [0, 1] : [i % D.controls.length];
      const card = document.createElement('div');
      card.className = 'garage-card'; card.style.setProperty('--pc', p.color);
      const keysHtml = layouts.map(li => {
        const L = D.controls[li];
        return `<div class="keypad"><span></span><kbd class="${pr.autoGas ? 'dim' : ''}">${L.show.up}</kbd><span></span><kbd>${L.show.left}</kbd><kbd class="dim">${L.show.down}</kbd><kbd>${L.show.right}</kbd></div>`;
      }).join('<span class="or">or</span>') + (layouts.some(li => D.controls[li].mouse) ? '<span class="or">or 🖱️ left/right click</span>' : '');
      card.innerHTML = `
        <div class="g-head"><span class="g-av" style="background:${lighter(p.color, .55)}">${p.avatar}</span><b>${esc(p.name)}</b></div>
        <div class="g-rides"></div>
        <div class="g-keys">${keysHtml}</div>
        <button class="g-gas ${pr.autoGas ? 'on' : ''}">${pr.autoGas ? '🦶 Auto-gas ON: just steer!' : '🦶 Auto-gas OFF: hold ' + D.controls[layouts[0]].show.up + ' to go'}</button>`;
      const rides = card.querySelector('.g-rides');
      D.vehicles.forEach(v => {
        const b = document.createElement('button');
        b.className = 'ride' + (v.id === pr.vehicle ? ' sel' : '');
        b.title = v.name;
        b.appendChild(vehicleThumb(v.shape, p.color));
        const nm = document.createElement('small'); nm.textContent = v.name; b.appendChild(nm);
        b.onclick = () => { pr.vehicle = v.id; savePrefs(); FX.play('pop'); renderGarage(); };
        rides.appendChild(b);
      });
      card.querySelector('.g-gas').onclick = () => { pr.autoGas = !pr.autoGas; savePrefs(); FX.play('click'); renderGarage(); };
      box.appendChild(card);
    });
    if (!slots.length) box.innerHTML = '<p class="hint">Pick who is playing above.</p>';
  }

  let lobbyMode = 'local';
  function syncStartButton() {
    if ($('setup').hidden) return;
    const btn = $('startBtn');
    const real = document.querySelector('#lobby [data-start]');
    let label = '🏁 Start the race!', dis = false;
    if (lobbyMode === 'join') { label = Net.role === 'client' ? '⏳ Waiting for the host to start…' : '🔗 Join a room first (above)'; dis = true; }
    else if (!real) { label = '🌐 Create a room first (above)'; dis = true; }
    else dis = real.disabled;
    if (btn.textContent !== label) btn.textContent = label;
    btn.disabled = dis;
  }

  function initSetup() {
    renderTrackPicker();
    renderChoices($('lapPicker'), [1, 2, 3, 5], 'laps', v => `${v} lap${v > 1 ? 's' : ''}`);
    renderChoices($('botPicker'), [0, 1, 2, 3], 'bots', v => v ? '🤖'.repeat(v) : 'None');
    Lobby.mount($('lobby'), {
      gameId: 'rainbow-rally', min: 1, max: 4,
      getSettings: () => ({ track: prefs.settings.track, laps: prefs.settings.laps, bots: prefs.settings.bots }),
      onModeChange: mode => { lobbyMode = mode; $('raceSettings').hidden = mode === 'join'; setTimeout(renderGarage, 0); },
      onStart: ({ players, settings, mode }) => {
        FX.play('whoosh');
        session = { players, settings: { ...settings }, mode };
        if (isAuth()) hostStartRace();
        else { showScreen('game'); $('banner').textContent = ''; }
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
  }

  // ------------------------------------------------------------------ buttons
  $('pauseBtn').onclick = () => togglePause();
  $('resumeBtn').onclick = () => requestPause(false);
  $('restartBtn').onclick = () => { if (isAuth()) hostStartRace(); };
  $('endBtn').onclick = () => { if (isAuth()) { R.paused = false; finishRace(); } };
  $('againBtn').onclick = () => { FX.play('click'); hostStartRace(); };
  const leave = () => { if (window.Net && Net.role !== 'local') { Net.leave(); location.href = location.pathname; return; } R = null; showScreen('setup'); renderGarage(); };
  $('quitBtn').onclick = leave;
  $('setupBtn').onclick = leave;

  if (window.Net) {
    Net.on('message', onNetMessage);
    Net.on('peer-leave', dev => {
      if (!R || !isAuth()) return;
      R.cars.filter(c => c.human && c.device === dev && !c.robot).forEach(c => { c.robot = true; c.skill = .9; emit('left', { name: c.name }); });
    });
    Net.on('disconnected', () => { if (R && role() === 'client') { $('lostConn').hidden = false; } });
  }

  // test hook for automated checks (harmless for players)
  window.__rally = { get R() { return R; }, keys, inputs, finishRace: () => finishRace() };

  resize();
  FX.mountMuteButton();
  initSetup();
  requestAnimationFrame(frame);
})();
