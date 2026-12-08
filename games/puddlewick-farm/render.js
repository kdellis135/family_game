/*
 * PUDDLEWICK FARM: drawing the world on the canvas.
 * One canvas covers the screen; each local player gets a viewport (split screen) with its own camera.
 * Everything is drawn in "tile units": 1 = one tile.
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E, SP = PF.SP;
  const R = PF.R = {};
  const TAU = Math.PI * 2, P = SP.TPX;
  const rr = SP.rr;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const h2 = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  let cv, g, W = 0, H = 0, DPR = 1;
  let bootT = 0;
  R.init = function (canvas) {
    cv = canvas; g = cv.getContext('2d'); R.resize(); bootT = performance.now();
    const c3 = document.getElementById('cv3');
    if (c3 && PF.W3 && PF.W3.init && !PF.W3.failed) PF.W3.init(c3);
  };
  // the 3D world (world3d.js) draws the farm when WebGL works; the 2D drawing below is the fallback
  R.use3D = () => !!(PF.W3 && PF.W3.active && PF.W3.active());
  R.loading3D = () => !!(PF.W3 && PF.W3.init && !PF.W3.failed && !R.use3D() && performance.now() - bootT < 9000);
  // screen pixels -> world tile coordinates (floats) in a viewport
  R.pickWorld = function (vp, sx, sy) {
    if (R.use3D()) return PF.W3.pick(vp, sx, sy);
    if (!vp.cam || !vp.cam.init) return null;
    return { x: vp.cam.x + (sx - (vp.x + vp.w / 2)) / vp.k, y: vp.cam.y + (sy - (vp.y + vp.h / 2)) / vp.k };
  };
  R.clearAll = function () { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.restore(); };
  R.resize = function () {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
  };
  R.size = () => ({ W, H });
  R.ctx = () => g;
  R.hand = {};      // fid -> picture of what a LOCAL farmer holds right now (the tool the toolbelt will use)
  R.handTool = {};  // fid -> tool id the toolbelt will use (the 3D farmer holds that tool)

  // ================================================================== EFFECTS STATE
  const parts = [], floats = [], gains = [];
  R.anim = {};      // fid -> { tool, t }
  R.bobber = {};    // fid -> { area, x, y, t, bite }
  R.disp = {};      // fid -> smoothed display position for other players
  R.festFx = [];
  const PCOL = {
    dirt: ['#8a5a2b', '#a87442', '#6b4426'], splash: ['#7fd0ff', '#bfe9ff', '#ffffff'], leaves: ['#4caf50', '#7cc455', '#a5d66f'],
    wood: ['#b07a45', '#8a5a2b', '#d9a86c'], rock: ['#9e9890', '#c2bdb5', '#7d776f'], grass: ['#7cc455', '#5fa845', '#a5d66f'],
    sparkle: ['#fff59d', '#ffffff', '#ffe082'], poof: ['#ffffff', '#eef1f6'], plant: ['#8a5a2b', '#7cc455'],
    harvest: ['#fff59d', '#ffffff', '#ffcc80'], chop: ['#b07a45', '#d9a86c'],
  };
  R.fx = function (ev) {
    if (PF.W3 && PF.W3.fx) PF.W3.fx(ev);
    const n = ev.kind === 'harvest' ? 12 : ev.kind === 'slimepop' ? 16 : 8;
    if (ev.kind === 'heart' || ev.kind === 'hearts') {
      for (let i = 0; i < (ev.kind === 'hearts' ? 5 : 2); i++) parts.push({ area: ev.area, x: ev.x + (Math.random() - .5) * .6, y: ev.y, vx: (Math.random() - .5) * .6, vy: -1.2 - Math.random(), life: 1.4, max: 1.4, emoji: '💗', size: .38 });
      return;
    }
    const cols = ev.kind === 'slimepop' ? [ev.color || '#7ddc6f', '#ffffff'] : PCOL[ev.kind] || PCOL.poof;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = .8 + Math.random() * 2.2;
      parts.push({ area: ev.area, x: ev.x, y: ev.y - .2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, g: 5, life: .55, max: .55, size: .06 + Math.random() * .07, color: cols[i % cols.length], star: ev.kind === 'sparkle' || ev.kind === 'harvest' });
    }
  };
  R.float = function (ev) { floats.push({ fid: ev.fid, area: ev.area, x: ev.x, y: ev.y, text: ev.text, color: ev.color || '#23304a', t: 0, life: 2.2, n: floats.filter(f => f.fid && f.fid === ev.fid).length }); };
  R.gain = function (ev) { gains.push({ fid: ev.fid, id: ev.id, n: ev.n, area: ev.area, x: ev.x, y: ev.y, t: 0, life: 1.3, k: gains.filter(q => q.fid === ev.fid).length }); };
  R.swing = (fid, tool, dir) => { R.anim[fid] = { tool, t: 0, dir }; };

  // ================================================================== BASE TERRAIN (pre-drawn per area)
  const baseCache = new Map();
  R.clearBase = () => baseCache.clear();
  function baseKey(A) { return A.id + '|' + E.S.season + '|' + (E.S.unlocked.island ? 1 : 0) + '|' + E.S.dayCount * (A.mine ? 1 : 0); }
  function getBase(A) {
    const key = baseKey(A);
    let c = baseCache.get(key);
    if (!c) {
      for (const k of baseCache.keys()) if (k.startsWith(A.id + '|')) baseCache.delete(k);
      c = paintBase(A); baseCache.set(key, c);
    }
    return c;
  }
  const isWaterCh = ch => ch === '~' || ch === 'b' || ch === 'f' || ch === '%';
  function paintBase(A) {
    const c = SP.canvas(A.w * P, A.h * P), b = c.getContext('2d');
    b.scale(P, P);
    const se = PF.SEASONS[E.S.season], th = A.mine ? E.mineTheme(A.mine) : null;
    const T = (x, y) => E.terr(A, x, y);
    const sandy = A.id === 'beach' || A.id === 'island';
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      const ch = T(x, y), n = h2(x, y);
      let col;
      if (th) col = ch === 'R' ? th.wall : n < .5 ? th.floor : th.floor2;
      else if (ch === 's') col = n < .5 ? '#f3dca4' : '#efd59a';
      else if (isWaterCh(ch)) col = '#3d9be0';
      else if (ch === '=') col = '#d8cfbf';
      else if (ch === '#') col = '#8d7458';
      else col = n < .5 ? se.grass : se.grass2;
      b.fillStyle = col; b.fillRect(x, y, 1.02, 1.02);
    }
    if (!th) {
      // soft grass patches
      for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
        const ch = T(x, y); if (!('.,YtF*'.includes(ch))) continue;
        const n = h2(x, y, 3);
        if (n < .25) { b.fillStyle = se.grass2; b.beginPath(); b.ellipse(x + .5, y + .5, .7, .45, n * 9, 0, TAU); b.fill(); }
        b.strokeStyle = se.dark; b.lineWidth = .035; b.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          const bx = x + h2(x, y, k + 10), by = y + h2(x, y, k + 20);
          b.beginPath(); b.moveTo(bx, by); b.lineTo(bx - .04, by - .12); b.moveTo(bx + .06, by); b.lineTo(bx + .08, by - .1); b.stroke();
        }
        if (ch === ',' || (n > .93 && !se.snow)) {
          const fc = se.snow ? ['#ffffff', '#dfefff'] : ['#ffffff', '#ffe066', '#ff9ec7', '#b9a6ff'];
          for (let k = 0; k < 3; k++) { b.fillStyle = fc[(k + (n * 10 | 0)) % fc.length]; b.beginPath(); b.arc(x + .2 + h2(x, y, k + 30) * .6, y + .2 + h2(x, y, k + 40) * .6, .07, 0, TAU); b.fill(); b.fillStyle = '#ffd54f'; b.beginPath(); b.arc(x + .2 + h2(x, y, k + 30) * .6, y + .2 + h2(x, y, k + 40) * .6, .025, 0, TAU); b.fill(); }
        }
      }
      // sand specks & wet sand
      for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
        if (T(x, y) !== 's') continue;
        b.fillStyle = 'rgba(160,120,60,.25)';
        for (let k = 0; k < 3; k++) { b.beginPath(); b.arc(x + h2(x, y, k + 50), y + h2(x, y, k + 60), .03, 0, TAU); b.fill(); }
        if ([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => T(x + dx, y + dy) === '~')) { b.fillStyle = 'rgba(190,150,90,.35)'; b.fillRect(x, y, 1, 1); }
      }
      // paths (rounded, joined)
      ['=', ':'].forEach(pch => {
        const base = pch === ':' ? (se.snow ? '#d9cdbf' : '#c9a674') : '#d8cfbf', edge = pch === ':' ? (se.snow ? '#c4b7a8' : '#b08d5c') : '#bfb6a6';
        b.fillStyle = edge;
        for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) if (T(x, y) === pch) { rr(b, x - .06, y - .06, 1.12, 1.12, .32); b.fill(); }
        b.fillStyle = base;
        for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
          if (T(x, y) !== pch) continue;
          rr(b, x + .04, y + .04, .92, .92, .3); b.fill();
          if (T(x + 1, y) === pch) b.fillRect(x + .5, y + .04, 1, .92);
          if (T(x, y + 1) === pch) b.fillRect(x + .04, y + .5, .92, 1);
          if (T(x + 1, y) === pch && T(x, y + 1) === pch && T(x + 1, y + 1) === pch) b.fillRect(x + .5, y + .5, 1, 1);
        }
        for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
          if (T(x, y) !== pch) continue;
          if (pch === '=') {
            b.strokeStyle = 'rgba(120,110,95,.35)'; b.lineWidth = .03;
            for (let k = 0; k < 4; k++) { const ox = (k % 2) * .5 + (y % 2) * .25, oy = (k >> 1) * .5; rr(b, x + ox + .04, y + oy + .04, .42, .42, .12); b.stroke(); }
          } else { b.fillStyle = 'rgba(120,80,40,.25)'; for (let k = 0; k < 2; k++) { b.beginPath(); b.arc(x + h2(x, y, k + 70), y + h2(x, y, k + 80), .04, 0, TAU); b.fill(); } }
        }
      });
      // cliffs
      for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
        if (T(x, y) !== '#') continue;
        const gr = b.createLinearGradient(0, y, 0, y + 1); gr.addColorStop(0, '#a58a6a'); gr.addColorStop(1, '#7a6249');
        b.fillStyle = gr; b.fillRect(x, y, 1, 1);
        b.strokeStyle = 'rgba(60,40,20,.35)'; b.lineWidth = .04; b.beginPath(); b.moveTo(x + .2, y + .3); b.lineTo(x + .5, y + .5); b.lineTo(x + .45, y + .85); b.stroke();
        if (T(x, y - 1) !== '#') { b.fillStyle = se.snow ? '#ffffff' : se.grass2; b.fillRect(x, y, 1, .16); }
        if (T(x, y + 1) !== '#') { b.fillStyle = 'rgba(0,0,0,.18)'; b.fillRect(x, y + 1, 1, .14); }
      }
    }
    // water: shore foam and bridges
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      const ch = T(x, y); if (!isWaterCh(ch)) continue;
      const gr = b.createLinearGradient(0, y, 0, y + 1); gr.addColorStop(0, '#3b97dc'); gr.addColorStop(1, '#3489cc');
      b.fillStyle = gr; b.fillRect(x, y, 1, 1);
      const land = (dx, dy) => { const t = T(x + dx, y + dy); return !isWaterCh(t) && t !== '#' || false; };
      b.fillStyle = 'rgba(255,255,255,.55)';
      if (land(0, -1)) b.fillRect(x, y, 1, .1);
      if (land(0, 1)) b.fillRect(x, y + .9, 1, .1);
      if (land(-1, 0)) b.fillRect(x, y, .1, 1);
      if (land(1, 0)) b.fillRect(x + .9, y, .1, 1);
      if (land(0, -1)) { b.fillStyle = 'rgba(0,40,80,.18)'; b.fillRect(x, y + .1, 1, .14); }
      if (ch === 'b' || ch === 'f' || (ch === '%' && E.S.unlocked.island)) {
        b.fillStyle = '#a0703f'; b.fillRect(x, y + .02, 1, .96);
        b.strokeStyle = '#6b4a2b'; b.lineWidth = .05;
        const horiz = ch === 'b' ? (isWaterCh(T(x, y - 1)) && !isWaterCh(T(x - 1, y)) ? false : T(x - 1, y) === 'b' || T(x + 1, y) === 'b' || !isWaterCh(T(x - 1, y))) : ch === '%';
        for (let k = 0; k < 4; k++) { b.beginPath(); if (horiz) { b.moveTo(x + k * .25 + .25, y); b.lineTo(x + k * .25 + .25, y + 1); } else { b.moveTo(x, y + k * .25 + .25); b.lineTo(x + 1, y + k * .25 + .25); } b.stroke(); }
        b.fillStyle = '#6b4a2b'; [[.08, .08], [.85, .08], [.08, .85], [.85, .85]].forEach(([dx, dy]) => b.fillRect(x + dx, y + dy, .07, .07));
      } else if (ch === '%') {
        b.fillStyle = '#8a6a45';
        [[.05, .1, .35, .3], [.55, .55, .3, .25], [.2, .7, .2, .2]].forEach(([dx, dy, w2, hh]) => { b.save(); b.translate(x + dx, y + dy); b.rotate(h2(x, y) - .5); b.fillRect(0, 0, w2, hh); b.restore(); });
      }
    }
    if (th) {
      for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
        const ch = T(x, y);
        if (ch === 'R') {
          b.fillStyle = th.wall2; b.fillRect(x, y + .55, 1, .45);
          if (T(x, y + 1) !== 'R') { b.fillStyle = 'rgba(0,0,0,.28)'; b.fillRect(x, y + 1, 1, .2); b.fillStyle = th.wall2; b.fillRect(x, y + .7, 1, .3); }
          b.fillStyle = 'rgba(255,255,255,.08)'; b.beginPath(); b.arc(x + h2(x, y) * .8 + .1, y + .3, .12, 0, TAU); b.fill();
          if (h2(x, y, 9) < .06) { b.fillStyle = '#e0b3ff'; b.beginPath(); b.arc(x + .5, y + .4, .07, 0, TAU); b.fill(); }
        } else if (ch === 'C') {
          b.fillStyle = 'rgba(0,0,0,.1)'; for (let k = 0; k < 3; k++) { b.beginPath(); b.arc(x + h2(x, y, k), y + h2(x, y, k + 5), .04, 0, TAU); b.fill(); }
        }
      }
    }
    // static decorations: bushes, flower beds, fences
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      const ch = T(x, y);
      if (ch === 't') {
        b.fillStyle = 'rgba(0,0,0,.15)'; b.beginPath(); b.ellipse(x + .5, y + .85, .45, .14, 0, 0, TAU); b.fill();
        const bc = se.snow ? '#9db8ab' : SP.dark(se.leaf, .05);
        b.fillStyle = bc; [[.3, .55, .3], [.7, .55, .3], [.5, .38, .32]].forEach(([dx, dy, r]) => { b.beginPath(); b.arc(x + dx, y + dy, r, 0, TAU); b.fill(); });
        b.fillStyle = se.snow ? '#ffffff' : se.leaf2; b.beginPath(); b.arc(x + .42, y + .3, .14, 0, TAU); b.fill();
        if (se.blossom && !se.snow) { b.fillStyle = se.blossom; [[.3, .45], [.65, .4], [.55, .65]].forEach(([dx, dy]) => { b.beginPath(); b.arc(x + dx, y + dy, .06, 0, TAU); b.fill(); }); }
      } else if (ch === '*') {
        b.fillStyle = '#8a5a2b'; rr(b, x + .05, y + .1, .9, .85, .2); b.fill();
        b.fillStyle = '#6b4426'; rr(b, x + .1, y + .15, .8, .75, .18); b.fill();
        const fc = se.snow ? ['#ffffff'] : ['#ff5d73', '#ffd54f', '#ff9ec7', '#ffffff', '#b9a6ff'];
        for (let k = 0; k < 5; k++) { b.fillStyle = '#4caf50'; const fx = x + .22 + (k % 3) * .28, fy = y + .3 + (k > 2 ? .35 : 0) + (k % 2) * .05; b.beginPath(); b.arc(fx, fy + .05, .08, 0, TAU); b.fill(); b.fillStyle = fc[k % fc.length]; b.beginPath(); b.arc(fx, fy, .1, 0, TAU); b.fill(); }
      } else if (ch === 'F') {
        b.fillStyle = '#b07a45'; b.fillRect(x + .4, y + .2, .2, .7); b.fillRect(x, y + .35, 1, .12); b.fillRect(x, y + .6, 1, .12);
      }
    }
    return c;
  }

  // ================================================================== CROPS
  function drawCrop(c, x, y, t, A) {
    const cr = PF.CROPS[c.id]; if (!cr) return;
    const p = c.ready ? 1 : c.age / cr.days;
    const cx = x + .5, by = y + .82;
    const sway = Math.sin(t * 1.6 + x * .7 + y) * .03;
    const leaf = cr.leaf;
    if (!c.ready && p < .01) {
      g.fillStyle = '#5a3a1a'; [[-.15, 0], [.1, -.06], [.12, .08]].forEach(([dx, dy]) => { g.beginPath(); g.arc(cx + dx, by - .2 + dy, .045, 0, TAU); g.fill(); });
      return;
    }
    const stage = c.ready ? 4 : p < .34 ? 1 : p < .67 ? 2 : 3;
    if (cr.tall && stage >= 2) { g.fillStyle = '#a0703f'; g.fillRect(cx - .03, by - .95, .06, .95); }
    g.fillStyle = leaf; g.strokeStyle = SP.dark(leaf, .25); g.lineWidth = .03;
    const leafAt = (ang, len, w2) => {
      g.save(); g.translate(cx + sway, by - .05); g.rotate(ang + sway * 2);
      g.beginPath(); g.ellipse(0, -len / 2, w2, len / 2, 0, 0, TAU); g.fill(); g.stroke(); g.restore();
    };
    if (stage === 1) { leafAt(-.6, .3, .07); leafAt(.6, .3, .07); }
    else if (stage === 2) { leafAt(-.8, .42, .1); leafAt(.8, .42, .1); leafAt(0, .5, .1); }
    else { const s = cr.tall ? 1.35 : 1; leafAt(-.9, .5 * s, .12); leafAt(.9, .5 * s, .12); leafAt(-.3, .62 * s, .12); leafAt(.3, .62 * s, .12); }
    if (stage === 3 && !c.ready) { g.fillStyle = SP.light(leaf, .35); g.beginPath(); g.arc(cx + sway, by - .55, .07, 0, TAU); g.fill(); }
    if (c.ready) {
      const bob = Math.sin(t * 3 + x + y) * .035;
      const big = cr.id === 'pumpkin' || cr.id === 'watermelon' || cr.id === 'glowmelon';
      SP.drawEmoji(g, cr.icon, cx + sway, by - (big ? .32 : .5) + bob, big ? .72 : .52, 48);
      if (((t * 1.3 + x * .37 + y * .61) % 3) < .25) { g.fillStyle = '#fffde0'; star(cx + .25, by - .75, .07); }
    }
  }
  function star(x, y, r) { g.beginPath(); for (let i = 0; i < 8; i++) { const rad = i % 2 ? r * .35 : r, a = i * Math.PI / 4; g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } g.closePath(); g.fill(); }

  // ================================================================== SMALL OBJECTS (ground layer)
  function drawFlat(o, x, y, t, A) {
    const se = PF.SEASONS[E.S.season];
    switch (o.t) {
      case 'weeds': {
        const col = se.snow ? '#9db8ab' : se.id === 'fall' ? '#a9a04a' : '#4f9a3a';
        g.strokeStyle = col; g.lineWidth = .07; g.lineCap = 'round';
        for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x + .5 + k * .1, y + .85); g.quadraticCurveTo(x + .5 + k * .18, y + .55, x + .5 + k * .25 + Math.sin(t * 2 + x) * .03, y + .35 + Math.abs(k) * .08); g.stroke(); }
        break;
      }
      case 'stone': {
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(x + .5, y + .78, .3, .09, 0, 0, TAU); g.fill();
        g.fillStyle = '#a8a39b'; g.beginPath(); g.ellipse(x + .5, y + .62, .28, .2, 0, 0, TAU); g.fill();
        g.fillStyle = '#c7c2ba'; g.beginPath(); g.ellipse(x + .44, y + .56, .14, .08, 0, 0, TAU); g.fill();
        break;
      }
      case 'twig': {
        g.strokeStyle = '#7a5230'; g.lineWidth = .08; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x + .2, y + .7); g.lineTo(x + .8, y + .55); g.moveTo(x + .55, y + .6); g.lineTo(x + .65, y + .42); g.stroke();
        break;
      }
      case 'forage': case 'drop': {
        const bob = Math.sin(t * 2.5 + x * 1.3) * .04;
        g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.ellipse(x + .5, y + .82, .25, .07, 0, 0, TAU); g.fill();
        const img = SP.icon(o.id, 48); g.drawImage(img, x + .14, y + .1 + bob, .72, .72);
        if (((t * 1.1 + x * .3 + y * .7) % 2.5) < .3) { g.fillStyle = '#fffde0'; star(x + .78, y + .18, .08); }
        if (o.sleepy) SP.drawEmoji(g, '💤', x + .78, y + .2 + bob, .3, 32);
        break;
      }
      case 'ladder': {
        g.fillStyle = '#1d1a24'; rr(g, x + .1, y + .15, .8, .75, .2); g.fill();
        g.strokeStyle = '#b07a45'; g.lineWidth = .08; g.beginPath(); g.moveTo(x + .32, y + .1); g.lineTo(x + .32, y + .85); g.moveTo(x + .68, y + .1); g.lineTo(x + .68, y + .85);
        for (let k = 0; k < 4; k++) { g.moveTo(x + .32, y + .22 + k * .17); g.lineTo(x + .68, y + .22 + k * .17); } g.stroke();
        break;
      }
    }
  }

  // ================================================================== TALL THINGS (y-sorted)
  function drawObjTall(o, x, y, t, A) {
    const se = E.S.season;
    switch (o.t) {
      case 'tree': {
        const img = SP.tree(o.v || 'oak', o.g == null ? 2 : o.g, se, false), B = SP.treeBox;
        const shake = o.shake && t - o.shake < .3 ? Math.sin((t - o.shake) * 60) * .05 : 0;
        g.drawImage(img, x + .5 - B.w / 2 + shake, y + 1 + B.oy - B.h, B.w, B.h);
        break;
      }
      case 'stump': {
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(x + .5, y + .82, .38, .12, 0, 0, TAU); g.fill();
        g.fillStyle = '#7a5230'; rr(g, x + .18, y + .4, .64, .45, .1); g.fill();
        g.fillStyle = '#d9a86c'; g.beginPath(); g.ellipse(x + .5, y + .42, .32, .13, 0, 0, TAU); g.fill();
        g.strokeStyle = '#a0703f'; g.lineWidth = .03; g.beginPath(); g.ellipse(x + .5, y + .42, .17, .06, 0, 0, TAU); g.stroke();
        break;
      }
      case 'log': {
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x + .5, y + .85, .6, .14, 0, 0, TAU); g.fill();
        g.fillStyle = '#7a4a26'; rr(g, x - .15, y + .3, 1.2, .55, .27); g.fill();
        g.fillStyle = '#d9a86c'; g.beginPath(); g.ellipse(x + .9, y + .57, .14, .27, 0, 0, TAU); g.fill();
        g.strokeStyle = '#5e3a1c'; g.lineWidth = .04; g.beginPath(); g.moveTo(x, y + .45); g.lineTo(x + .7, y + .44); g.moveTo(x + .1, y + .7); g.lineTo(x + .65, y + .72); g.stroke();
        break;
      }
      case 'boulder': case 'rock': {
        const big = o.t === 'boulder';
        const th = A.mine ? E.mineTheme(A.mine) : null;
        const base = th ? SP.mix(th.wall, '#9e9890', .5) : '#9e9890';
        const s = big ? 1.15 : .8;
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x + .5, y + .85, .42 * s, .12, 0, 0, TAU); g.fill();
        const gr = g.createLinearGradient(0, y + .85 - .7 * s, 0, y + .85); gr.addColorStop(0, SP.light(base, .25)); gr.addColorStop(1, SP.dark(base, .2));
        g.fillStyle = gr; g.beginPath();
        g.moveTo(x + .5 - .42 * s, y + .82); g.lineTo(x + .5 - .38 * s, y + .82 - .45 * s); g.lineTo(x + .5 - .1 * s, y + .82 - .7 * s); g.lineTo(x + .5 + .3 * s, y + .82 - .62 * s); g.lineTo(x + .5 + .44 * s, y + .82 - .2 * s); g.lineTo(x + .5 + .4 * s, y + .82); g.closePath(); g.fill();
        g.strokeStyle = SP.dark(base, .35); g.lineWidth = .03; g.stroke();
        if (o.drop && o.drop !== 'stone') {
          const it = PF.ITEMS[o.drop];
          const col = it && it.draw ? it.draw[1] : '#5ec4f0';
          g.fillStyle = col;
          [[-.18, -.35], [.12, -.45], [.15, -.15], [-.05, -.2]].forEach(([dx, dy], i) => { g.beginPath(); g.arc(x + .5 + dx * s, y + .82 + dy * s, (.07 + (i % 2) * .03) * s, 0, TAU); g.fill(); });
          if (it && it.cat === 'gem' && (t * 2 + x) % 3 < .3) { g.fillStyle = '#fff'; star(x + .5 + .12 * s, y + .82 - .45 * s, .08); }
        }
        break;
      }
      case 'up': {
        g.fillStyle = '#b07a45'; g.fillRect(x + .25, y - .6, .08, 1.4); g.fillRect(x + .67, y - .6, .08, 1.4);
        for (let k = 0; k < 6; k++) g.fillRect(x + .25, y - .45 + k * .22, .5, .06);
        g.fillStyle = 'rgba(255,240,200,.35)'; g.beginPath(); g.arc(x + .5, y - .7, .45, 0, TAU); g.fill();
        SP.drawEmoji(g, '⬆️', x + .5, y - .85, .32, 32);
        break;
      }
      case 'treasure': {
        const img = SP.building({ type: 'treasure', w: 1, h: 1 }, 'closed');
        g.drawImage(img, x, y - img.extra, 1, 1 + img.extra);
        g.fillStyle = 'rgba(255,230,120,' + (.4 + Math.sin(t * 4) * .2) + ')'; star(x + .8, y + .1, .1);
        break;
      }
      case 'place': drawPlaced(o, x, y, t, A); break;
    }
  }
  function drawPlaced(o, x, y, t, A) {
    const it = PF.ITEMS[o.id] || {};
    if (it.place === 'fence') {
      const fence = (dx, dy) => { const c = E.cell(A, x + dx, y + dy); return c && c.o && c.o.t === 'place' && c.o.id === 'fence'; };
      g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.ellipse(x + .5, y + .85, .2, .07, 0, 0, TAU); g.fill();
      g.fillStyle = '#a0703f';
      if (fence(1, 0)) { g.fillRect(x + .5, y + .3, 1, .1); g.fillRect(x + .5, y + .55, 1, .1); }
      if (fence(0, -1)) { g.fillRect(x + .44, y - .5, .12, .9); }
      g.fillStyle = '#b07a45'; rr(g, x + .38, y + .1, .24, .75, .05); g.fill();
      g.fillStyle = '#d9a86c'; g.fillRect(x + .38, y + .1, .24, .07);
      return;
    }
    const tall = it.place === 'lamp' && o.id === 'lamp' || it.place === 'scarecrow';
    const s = tall ? 1.4 : .95;
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(x + .5, y + .86, .32, .09, 0, 0, TAU); g.fill();
    const img = SP.icon(o.id, 64);
    g.drawImage(img, x + .5 - s / 2, y + .92 - s, s, s);
    if (o.out) {
      const bob = Math.sin(t * 3 + x) * .05;
      g.fillStyle = '#fff'; g.strokeStyle = '#c9d3e3'; g.lineWidth = .03;
      g.beginPath(); g.arc(x + .5, y - .35 + bob, .28, 0, TAU); g.fill(); g.stroke();
      g.drawImage(SP.icon(o.out.id, 48), x + .3, y - .55 + bob, .4, .4);
    } else if (o.in) {
      SP.drawEmoji(g, '⏳', x + .82, y + .05, .28, 32);
    }
  }

  // ================================================================== PEOPLE & CREATURES
  const SKIN = '#f1c7a1';
  function drawPerson(x, y, o, t) {
    const dir = o.dir, mv = o.moving;
    const ph = mv ? t * 11 : 0;
    const bob = mv ? Math.abs(Math.sin(ph)) * .05 : Math.sin(t * 2) * .01;
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x, y, .28, .09, 0, 0, TAU); g.fill();
    // legs
    const l1 = mv ? Math.sin(ph) * .07 : 0;
    g.fillStyle = o.pants;
    rr(g, x - .15, y - .32 - l1 * .3, .12, .3 + l1 * .3, .05); g.fill();
    rr(g, x + .03, y - .32 + l1 * .3, .12, .3 - l1 * .3, .05); g.fill();
    g.fillStyle = '#5a3a1a'; rr(g, x - .17, y - .07 - (l1 > 0 ? l1 * .4 : 0), .15, .08, .03); g.fill(); rr(g, x + .02, y - .07 + (l1 < 0 ? l1 * .4 : 0), .15, .08, .03); g.fill();
    // body
    const by = y - .74 - bob;
    g.fillStyle = o.shirt; rr(g, x - .23, by, .46, .46, .14); g.fill();
    g.fillStyle = 'rgba(0,0,0,.12)'; rr(g, x - .23, by + .32, .46, .14, [0, 0, .14, .14]); g.fill();
    if (o.straps) { g.fillStyle = o.straps; g.fillRect(x - .16, by + .02, .06, .3); g.fillRect(x + .1, by + .02, .06, .3); }
    // arms
    const a1 = mv ? Math.sin(ph) * .08 : 0;
    g.fillStyle = o.shirt;
    g.beginPath(); g.ellipse(x - .27, by + .2 + a1, .07, .14, .2, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(x + .27, by + .2 - a1, .07, .14, -.2, 0, TAU); g.fill();
    g.fillStyle = SKIN; g.beginPath(); g.arc(x - .28, by + .33 + a1, .055, 0, TAU); g.arc(x + .28, by + .33 - a1, .055, 0, TAU); g.fill();
    // head
    const hy = by - .25;
    if (dir === 0) { g.fillStyle = 'rgba(0,0,0,.1)'; g.beginPath(); g.arc(x, hy + .02, .3, 0, TAU); g.fill(); }
    SP.drawEmoji(g, o.face, x + (dir === 1 ? .03 : dir === 3 ? -.03 : 0), hy, .62, 64);
    if (o.hat) SP.drawEmoji(g, o.hat, x, hy - .3, .46, 48);
    // held item
    if (o.hold && !o.swing) {
      const hx = x + (dir === 3 ? -.36 : .36), hy = by + .3;
      g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.arc(hx, hy, .25, 0, TAU); g.fill();
      if (o.holdCol) { g.strokeStyle = o.holdCol; g.lineWidth = .045; g.stroke(); }
      g.drawImage(o.hold, hx - .22, hy - .22, .44, .44);
    }
    if (o.swing) {
      const k = clamp(o.swing.t / .32, 0, 1);
      const d = o.swing.dir != null ? o.swing.dir : dir;
      const base = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][d];
      const ang = base + (-1.1 + k * 1.8) * (d === 3 ? -1 : 1);
      const img = o.swing.tool === 'grab' || o.swing.tool === 'seed' ? null : SP.tool(o.swing.tool, o.swing.lvl || 0, 48);
      if (img) {
        g.save(); g.translate(x, by + .2); g.rotate(ang + Math.PI / 4);
        g.drawImage(img, -.05, -.62, .62, .62); g.restore();
      }
    }
  }
  function drawSlime(e, t) {
    const s = e.big ? 1.35 : 1;
    const sq = e.air > 0 ? 1 - Math.sin(e.air / .45 * Math.PI) * .25 : 1 + Math.sin(t * 6 + e.x) * .05;
    const lift = e.air > 0 ? Math.sin(e.air / .45 * Math.PI) * .35 : 0;
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(e.x, e.y + .05, .3 * s, .09 * s, 0, 0, TAU); g.fill();
    const w2 = .32 * s / sq, h3 = .34 * s * sq, cy = e.y - lift - h3 * .5;
    const gr = g.createRadialGradient(e.x - .1, cy - .1, .02, e.x, cy, .45 * s);
    gr.addColorStop(0, SP.light(e.color, .55)); gr.addColorStop(1, e.color);
    g.fillStyle = gr; g.beginPath(); g.moveTo(e.x - w2, e.y - lift); g.quadraticCurveTo(e.x - w2, cy - h3, e.x, cy - h3); g.quadraticCurveTo(e.x + w2, cy - h3, e.x + w2, e.y - lift); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.ellipse(e.x - .12 * s, cy - h3 * .55, .07 * s, .04 * s, -.5, 0, TAU); g.fill();
    g.fillStyle = '#23304a'; g.beginPath(); g.arc(e.x - .09 * s, cy - .02, .04 * s, 0, TAU); g.arc(e.x + .09 * s, cy - .02, .04 * s, 0, TAU); g.fill();
    g.strokeStyle = '#23304a'; g.lineWidth = .025; g.beginPath(); g.arc(e.x, cy + .04, .05 * s, .2, Math.PI - .2); g.stroke();
    g.fillStyle = 'rgba(255,120,150,.5)'; g.beginPath(); g.arc(e.x - .16 * s, cy + .04, .035, 0, TAU); g.arc(e.x + .16 * s, cy + .04, .035, 0, TAU); g.fill();
  }

  // ================================================================== VIEWPORT
  R.camFor = function (vp, A, fx, fy, dt) {
    const k = vp.k;
    const vw = vp.w / k, vh = vp.h / k;
    let tx = fx, ty = fy - .4;
    if (A.w <= vw) tx = A.w / 2; else tx = clamp(tx, vw / 2, A.w - vw / 2);
    if (A.h <= vh) ty = A.h / 2; else ty = clamp(ty, vh / 2, A.h - vh / 2);
    const cam = vp.cam;
    if (!cam.init || cam.area !== A.id || Math.hypot(cam.x - tx, cam.y - ty) > 8) { cam.x = tx; cam.y = ty; cam.init = true; cam.area = A.id; }
    const s = 1 - Math.exp(-dt * 10);
    cam.x += (tx - cam.x) * s; cam.y += (ty - cam.y) * s;
  };

  function darkness(A) {
    if (A.mine) return .62;
    if (!A.def.outdoor) return 0;
    const t = E.S.time / 60;
    let d = 0;
    if (t < 6.8) d = .25 * (6.8 - t) / .8;
    if (t > 17.5) d = Math.min(.58, (t - 17.5) / 3 * .58);
    if (E.raining()) d = Math.max(d, .12);
    return d;
  }

  // vp: { x, y, w, h, k, cam, fid, target, tool, fishing }
  R.drawViewport = function (vp, now, dt) {
    if (R.use3D()) return drawViewport3D(vp, now, dt);
    if (R.loading3D()) return drawLoading(vp, now);
    const S = E.S, t = now / 1000;
    const f = E.farmerById(vp.fid); if (!f) return;
    const A = E.area(f.area); if (!A) return;
    const k = vp.k;
    const fp = R.posOf(f);
    R.camFor(vp, A, fp.x, fp.y, dt);
    const cam = vp.cam;
    g.save();
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.beginPath(); g.rect(vp.x, vp.y, vp.w, vp.h); g.clip();
    g.fillStyle = A.mine ? '#14101c' : '#2a5a8a'; g.fillRect(vp.x, vp.y, vp.w, vp.h);
    const ox = vp.x + vp.w / 2 - cam.x * k, oy = vp.y + vp.h / 2 - cam.y * k;
    g.setTransform(DPR * k, 0, 0, DPR * k, DPR * ox, DPR * oy);
    const x0 = Math.max(0, Math.floor(cam.x - vp.w / 2 / k) - 1), x1 = Math.min(A.w - 1, Math.ceil(cam.x + vp.w / 2 / k) + 1);
    const y0 = Math.max(0, Math.floor(cam.y - vp.h / 2 / k) - 1), y1 = Math.min(A.h - 1, Math.ceil(cam.y + vp.h / 2 / k) + 3);
    // base terrain
    const base = getBase(A);
    g.imageSmoothingEnabled = true;
    g.drawImage(base, x0 * P, y0 * P, (x1 - x0 + 1) * P, (y1 - y0 + 1) * P, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    // water shimmer
    for (let i = 0; i < A.water.length; i++) {
      const idx = A.water[i], wx = idx % A.w, wy = (idx / A.w) | 0;
      if (wx < x0 || wx > x1 || wy < y0 || wy > y1) continue;
      const ch = A.terr[wy][wx]; if (ch !== '~') continue;
      const ph = (t * .6 + h2(wx, wy) * 6) % 3;
      if (ph < 1.6) { g.strokeStyle = `rgba(255,255,255,${.35 * Math.sin(ph / 1.6 * Math.PI)})`; g.lineWidth = .04; g.beginPath(); g.arc(wx + h2(wx, wy, 1) * .6 + .2, wy + h2(wx, wy, 2) * .6 + .3, .14, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    }
    // ground layer: paths, soil, crops, flat objects
    const tall = [];
    const gh = A.buildings.find(b => b.type === 'greenhouse');
    if (gh && S.built.greenhouse) { g.fillStyle = '#b08d64'; g.fillRect(gh.x + 1, gh.y + 1, gh.w - 2, gh.h - 2); g.strokeStyle = 'rgba(90,60,30,.3)'; g.lineWidth = .03; for (let yy = gh.y + 1; yy < gh.y + gh.h - 1; yy++) for (let xx = gh.x + 1; xx < gh.x + gh.w - 1; xx++) g.strokeRect(xx, yy, 1, 1); }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = A.cells[y * A.w + x];
      const ch = A.terr[y][x];
      if (ch === 'Y') tall.push({ y: y + 1, k: 'Y', x, yy: y });
      if (!c) continue;
      if (c.p) { const img = SP.icon(c.p, 48); g.drawImage(img, x - .05, y - .05, 1.1, 1.1); }
      if (c.s) {
        g.fillStyle = c.w ? '#6b4426' : '#a0703f'; rr(g, x + .04, y + .04, .92, .92, .18); g.fill();
        g.fillStyle = c.w ? 'rgba(40,20,10,.35)' : 'rgba(80,50,20,.25)';
        for (let k2 = 0; k2 < 3; k2++) g.fillRect(x + .14, y + .25 + k2 * .22, .72, .05);
        if (c.w) { g.fillStyle = 'rgba(120,180,255,.18)'; rr(g, x + .04, y + .04, .92, .92, .18); g.fill(); }
        if (c.f) { g.fillStyle = '#c5e1a5'; [[.25, .3], [.7, .45], [.4, .75], [.75, .8]].forEach(([dx, dy]) => { g.beginPath(); g.arc(x + dx, y + dy, .035, 0, TAU); g.fill(); }); }
      }
      if (c.c) drawCrop(c.c, x, y, t, A);
      if (c.o) {
        const ot = c.o.t;
        if (ot === 'weeds' || ot === 'stone' || ot === 'twig' || ot === 'forage' || ot === 'drop' || ot === 'ladder') drawFlat(c.o, x, y, t, A);
        else tall.push({ y: y + (ot === 'up' ? 1.2 : 1), k: 'o', o: c.o, x, yy: y });
      }
    }
    // target highlight
    if (vp.hover && !vp.menu && !vp.bigMap) {
      const hv = vp.hover;
      g.setLineDash([.12, .1]); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = .05;
      rr(g, hv.x + .06, hv.y + .06, .88, .88, .14); g.stroke(); g.setLineDash([]);
    }
    if (vp.target && !vp.menu) {
      const tg = vp.target, pulse = .7 + Math.sin(t * 6) * .3;
      const T = vp.tile, u = T && T.use;
      const bad = T && ((u && u.tool === 'item' && !u.ok) || (u && !u.ok) || T.warn && !T.talk);
      const good = T && ((u && u.ok && u.verb) || T.talk);
      if (good || bad) { g.fillStyle = bad ? 'rgba(255,140,60,.22)' : 'rgba(120,255,160,.2)'; rr(g, tg.x + .04, tg.y + .04, .92, .92, .16); g.fill(); }
      g.strokeStyle = `rgba(255,255,255,${pulse})`; g.lineWidth = .09;
      rr(g, tg.x + .04, tg.y + .04, .92, .92, .16); g.stroke();
      g.strokeStyle = bad ? '#ff8a3d' : f.color; g.lineWidth = .05; g.globalAlpha = .95;
      rr(g, tg.x + .11, tg.y + .11, .78, .78, .12); g.stroke(); g.globalAlpha = 1;
    }
    // buildings
    A.buildings.forEach(b => {
      if (b.x + b.w < x0 - 1 || b.x > x1 + 1 || b.y > y1 + 1 || b.y + b.h < y0 - 3) return;
      if (b.type === 'brokenbridge') return;
      tall.push({ y: b.y + b.h - (b.type === 'greenhouse' && S.built.greenhouse ? b.h - 1.2 : 0), k: 'b', b });
      if (b.type === 'greenhouse' && S.built.greenhouse) tall.push({ y: b.y + b.h, k: 'gfront', b });
    });
    // entities
    E.entities(A.id).forEach(e => { if (e.x > x0 - 2 && e.x < x1 + 2 && e.y > y0 - 2 && e.y < y1 + 3) tall.push({ y: e.y, k: 'e', e }); });
    S.farmers.forEach(o => { if (o.online && !o.sleeping && o.area === A.id) { const p = R.posOf(o); tall.push({ y: p.y, k: 'f', f: o, p }); } });
    tall.sort((a, b) => a.y - b.y);
    tall.forEach(d => drawTall(d, A, t, f));
    // bobbers and fishing lines
    Object.keys(R.bobber).forEach(fid => {
      const bb = R.bobber[fid]; if (bb.area !== A.id) return;
      const o = E.farmerById(fid); if (!o) return;
      const p = R.posOf(o);
      const bob = bb.bite ? Math.sin(t * 25) * .06 : Math.sin(t * 3) * .03;
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = .025;
      g.beginPath(); g.moveTo(p.x + E.DX[o.dir] * .4, p.y - 1); g.quadraticCurveTo((p.x + bb.x) / 2, Math.max(p.y, bb.y) - .2, bb.x, bb.y + bob); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(bb.x, bb.y + bob, .1, 0, TAU); g.fill();
      g.fillStyle = '#ff5d73'; g.beginPath(); g.arc(bb.x, bb.y + bob, .1, Math.PI, TAU); g.fill();
      if (bb.bite) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = .03; g.beginPath(); g.ellipse(bb.x, bb.y + .05, .25 + Math.sin(t * 10) * .05, .1, 0, 0, TAU); g.stroke(); }
    });
    // particles
    for (const p of parts) {
      if (p.area !== A.id) continue;
      const a = p.life / p.max;
      g.globalAlpha = Math.min(1, a * 1.5);
      if (p.emoji) SP.drawEmoji(g, p.emoji, p.x, p.y, p.size, 32);
      else { g.fillStyle = p.color; if (p.star) star(p.x, p.y, p.size * 1.4); else { g.beginPath(); g.arc(p.x, p.y, p.size, 0, TAU); g.fill(); } }
    }
    g.globalAlpha = 1;
    // weather & light
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    weather(vp, A, t);
    lighting(vp, A, t, ox, oy, x0, x1, y0, y1);
    // screen-space labels
    labels(vp, A, t, (x, y, h = 0) => [ox + x * k, oy + (y - h * 1.1) * k], k);
    // minimap (corner) or the big map
    if (PF.MM && !vp.menu) {
      if (vp.bigMap) { PF.MM.drawBig(g, vp, f, A, now, vp.mmOpts || {}); vp.mmRect = null; }
      else vp.mmRect = vp.noMini ? null : PF.MM.drawMini(g, vp, f, A, now, vp.mmOpts || {});
    } else vp.mmRect = null;
    g.restore();
  };

  R.posOf = function (f) {
    if (f.local) return f;
    const d = R.disp[f.id];
    return d && d.area === f.area ? d : f;
  };
  R.smooth = function (dt) {
    (E.S ? E.S.farmers : []).forEach(f => {
      if (f.local) return;
      let d = R.disp[f.id];
      if (!d || d.area !== f.area || Math.hypot(d.x - f.x, d.y - f.y) > 4) { d = R.disp[f.id] = { x: f.x, y: f.y, area: f.area }; return; }
      const s = 1 - Math.exp(-dt * 14);
      d.x += (f.x - d.x) * s; d.y += (f.y - d.y) * s;
    });
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; if (p.g) p.vy += p.g * dt; else { p.vx *= .97; p.vy *= .97; }
    }
    for (const fid in R.anim) { R.anim[fid].t += dt; if (R.anim[fid].t > .35) delete R.anim[fid]; }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].t += dt; if (floats[i].t > floats[i].life) floats.splice(i, 1); }
    for (let i = gains.length - 1; i >= 0; i--) { gains[i].t += dt; if (gains[i].t > gains[i].life) gains.splice(i, 1); }
    if (parts.length > 600) parts.splice(0, parts.length - 600);
  };

  function drawTall(d, A, t, me) {
    const S = E.S;
    if (d.k === 'Y') {
      const v = A.id === 'beach' || A.id === 'island' ? 'palm' : A.id === 'forest' && h2(d.x, d.yy) < .5 ? 'pine' : 'oak';
      const img = SP.tree(v, 2, S.season, true), B = SP.treeBox;
      g.drawImage(img, d.x + .5 - B.w / 2, d.yy + 1 + B.oy - B.h, B.w, B.h);
    } else if (d.k === 'o') drawObjTall(d.o, d.x, d.yy, t, A);
    else if (d.k === 'b') {
      const b = d.b;
      const st = buildingState(b);
      if (b.type === 'greenhouse' && st === 'built') {
        const img = SP.building(b, 'built' + (S.season === 3 ? 'w' : ''));
        g.drawImage(img, 0, 0, img.width, (img.extra + 1) * P, b.x, b.y - img.extra, b.w, img.extra + 1);
        return;
      }
      const img = SP.building(b, st);
      g.drawImage(img, b.x, b.y - img.extra, b.w, b.h + img.extra);
    } else if (d.k === 'gfront') {
      const b = d.b, img = SP.building(b, 'built' + (S.season === 3 ? 'w' : ''));
      const sy = (img.extra + 1) * P;
      g.drawImage(img, 0, sy, img.width, img.height - sy, b.x, b.y + 1, b.w, b.h - 1);
    } else if (d.k === 'e') drawEntity(d.e, t);
    else if (d.k === 'f') {
      const o = d.f, p = d.p;
      const sel = o.inv && o.inv[o.sel];
      const hold = R.hand[o.id] || (sel ? SP.icon(sel.id, 48) : null);
      const sw = R.anim[o.id];
      drawPerson(p.x, p.y, { face: o.avatar, shirt: o.color, pants: '#4a5a8a', straps: SP.dark(o.color, .3), hat: o.hat ? (PF.ITEMS[o.hat] || {}).icon : null, dir: p.dir != null ? p.dir : o.dir, moving: p.moving != null ? p.moving : o.moving, hold, holdCol: o.color, swing: sw ? { tool: sw.tool, t: sw.t, dir: sw.dir, lvl: o.tools ? o.tools[sw.tool] || 0 : 0 } : null }, t);
      if (o.energy <= 0) SP.drawEmoji(g, '💤', p.x + .3, p.y - 1.6 + Math.sin(t * 2) * .05, .3, 32);
    }
  }
  function buildingState(b) {
    const S = E.S, w = S.season === 3 ? 'w' : '';
    switch (b.type) {
      case 'farmhouse': return S.built.house + w;
      case 'coop': case 'barn': return S.built[b.type] ? 'built' + w : 'site';
      case 'greenhouse': return S.built.greenhouse ? 'built' : 'ruin';
      case 'fountain': return PF.BUNDLES.every(x => S.bundles[x.id].done) ? 'on' : 'off';
      case 'board': return String(Math.min(3, S.requests.length));
      case 'lantern': { const B = PF.BUNDLES[b.n]; return B && S.bundles[B.id].done ? 'on' : 'off'; }
      case 'treasure': return S.unlocked.islandChest ? 'open' : 'closed';
      default: return w;
    }
  }
  function drawEntity(e, t) {
    if (e.kind === 'npc') {
      const V = PF.VILLAGERS.find(v => v.id === e.id); if (!V) return;
      drawPerson(e.x, e.y, { face: V.face, shirt: V.shirt, pants: V.pants, hat: V.hat, dir: e.dir, moving: e.moving }, t);
    } else if (e.kind === 'animal' || e.kind === 'pet') {
      let emoji, size;
      if (e.kind === 'pet') { emoji = PF.PETS[E.S.pet.kind].emoji; size = .75; }
      else { const D = PF.ANIMALS[e.ak]; if (!D) return; emoji = D.emoji; size = .8 * D.size; }
      const bob = e.moving ? Math.abs(Math.sin(t * 9 + e.x)) * .07 : Math.sin(t * 1.5 + e.x) * .015;
      g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(e.x, e.y, .3 * size, .09, 0, 0, TAU); g.fill();
      g.save(); g.translate(e.x, e.y - size * .45 - bob);
      if (e.dir === 1) g.scale(-1, 1);
      SP.drawEmoji(g, emoji, 0, 0, size, 64);
      g.restore();
      if (e.produce) {
        const it = PF.ITEMS[PF.ANIMALS[e.ak].produce];
        const yb = e.y - size - .45 + Math.sin(t * 3 + e.x) * .05;
        g.fillStyle = '#fff'; g.strokeStyle = '#c9d3e3'; g.lineWidth = .03; g.beginPath(); g.arc(e.x, yb, .24, 0, TAU); g.fill(); g.stroke();
        g.drawImage(SP.icon(it.id, 48), e.x - .17, yb - .17, .34, .34);
      }
    } else if (e.kind === 'slime') drawSlime(e, t);
    else if (e.kind === 'fest') {
      const bob = Math.sin(t * 3 + e.x * 2) * .08;
      g.fillStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.ellipse(e.x, e.y + .05, .2, .06, 0, 0, TAU); g.fill();
      if (e.gold) { g.fillStyle = `rgba(255,220,90,${.35 + Math.sin(t * 5) * .15})`; g.beginPath(); g.arc(e.x, e.y - .35 + bob, .38, 0, TAU); g.fill(); }
      SP.drawEmoji(g, e.gold ? e.g : e.e, e.x, e.y - .35 + bob, e.gold ? .55 : .48, 48);
    }
  }

  // ------------------------------------------------------------------ weather
  function weather(vp, A, t) {
    if (!A.def.outdoor) {
      if (A.mine) { g.fillStyle = 'rgba(255,240,200,.25)'; for (let i = 0; i < 18; i++) { const x = vp.x + ((i * 97.3 + t * 8 * (1 + i % 3)) % vp.w), y = vp.y + ((i * 61.7 + Math.sin(t * .5 + i) * 30) % vp.h + vp.h) % vp.h; g.beginPath(); g.arc(x, y, 1.5, 0, TAU); g.fill(); } }
      return;
    }
    const S = E.S, w = vp.w, h = vp.h;
    if (S.weather === 'rain') {
      g.fillStyle = 'rgba(60,80,120,.12)'; g.fillRect(vp.x, vp.y, w, h);
      g.strokeStyle = 'rgba(200,225,255,.55)'; g.lineWidth = 1.4;
      g.beginPath();
      const n = Math.round(w * h / 9000);
      for (let i = 0; i < n; i++) {
        const sp = 700 + (i % 5) * 60;
        const x = vp.x + ((i * 137.5 + t * 120) % (w + 60)) - 30, y = vp.y + ((i * 211.7 + t * sp) % (h + 40)) - 20;
        g.moveTo(x, y); g.lineTo(x - 5, y + 14);
      }
      g.stroke();
    } else if (S.weather === 'snow') {
      g.fillStyle = 'rgba(255,255,255,.85)';
      const n = Math.round(w * h / 7000);
      for (let i = 0; i < n; i++) {
        const x = vp.x + ((i * 137.5 + t * 25 + Math.sin(t + i) * 20) % (w + 20) + w + 20) % (w + 20) - 10, y = vp.y + ((i * 91.3 + t * (50 + i % 4 * 12)) % (h + 20)) - 10;
        g.beginPath(); g.arc(x, y, 1.5 + (i % 3), 0, TAU); g.fill();
      }
    } else {
      const se = S.season;
      if ((se === 0 || se === 2) && S.time < 19 * 60) {
        const col = se === 0 ? '#ffc1dc' : '#e3843a', n = Math.round(w * h / 60000);
        g.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const x = vp.x + ((i * 173.1 + t * 30 + Math.sin(t * 1.3 + i) * 25) % (w + 40) + w + 40) % (w + 40) - 20, y = vp.y + ((i * 97.7 + t * 35) % (h + 40)) - 20;
          g.save(); g.translate(x, y); g.rotate(t * 2 + i); g.beginPath(); g.ellipse(0, 0, 4, 2.2, 0, 0, TAU); g.fill(); g.restore();
        }
      }
    }
    if (S.time > 17 * 60 && S.time < 20 * 60) {
      const a = Math.sin((S.time - 17 * 60) / 180 * Math.PI) * .14;
      g.fillStyle = `rgba(255,140,60,${a})`; g.fillRect(vp.x, vp.y, w, h);
    }
  }

  // ------------------------------------------------------------------ lighting (darkness with glowing lights)
  let lightCv = null, lg = null;
  function lighting(vp, A, t, ox, oy, x0, x1, y0, y1) {
    const dark = darkness(A); if (dark <= 0.01) return;
    const S = E.S, k = vp.k, sc = .25;
    const lw = Math.ceil(vp.w * sc), lh = Math.ceil(vp.h * sc);
    if (!lightCv) { lightCv = SP.canvas(lw, lh); lg = lightCv.getContext('2d'); }
    if (lightCv.width < lw || lightCv.height < lh) { lightCv.width = Math.max(lw, lightCv.width); lightCv.height = Math.max(lh, lightCv.height); }
    lg.globalCompositeOperation = 'source-over';
    lg.clearRect(0, 0, lightCv.width, lightCv.height);
    lg.fillStyle = A.mine ? `rgba(8,6,16,${dark + .25})` : `rgba(14,20,58,${dark})`;
    lg.fillRect(0, 0, lw, lh);
    lg.globalCompositeOperation = 'destination-out';
    const light = (wx, wy, r, a = 1) => {
      const sx = (ox + wx * k - vp.x) * sc, sy = (oy + wy * k - vp.y) * sc, sr = r * k * sc;
      if (sx < -sr || sy < -sr || sx > lw + sr || sy > lh + sr) return;
      const gr = lg.createRadialGradient(sx, sy, 0, sx, sy, sr);
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(.6, `rgba(0,0,0,${a * .55})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = gr; lg.beginPath(); lg.arc(sx, sy, sr, 0, TAU); lg.fill();
    };
    S.farmers.forEach(o => { if (o.online && !o.sleeping && o.area === A.id) { const p = R.posOf(o); light(p.x, p.y - .5, A.mine ? 4.2 : 2.2, A.mine ? 1 : .55); } });
    const night = !A.mine && S.time > 18.5 * 60;
    const glows = [];
    A.buildings.forEach(b => {
      if (b.type === 'lantern' && buildingState(b) === 'on') { light(b.x + .5, b.y - 1.2, 3.6); glows.push([b.x + .5, b.y - 1.27, '#ffd86b', 1.2]); }
      else if (night && ['farmhouse', 'shop', 'cottage', 'hall', 'shack'].includes(b.type)) light(b.x + b.w / 2, b.y + b.h - .5, 2.6, .8);
      else if (b.type === 'coop' || b.type === 'barn') { if (night && S.built[b.type]) light(b.x + b.w / 2, b.y + b.h - .5, 1.8, .6); }
    });
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = A.cells[y * A.w + x]; if (!c) continue;
      if (c.o && c.o.t === 'place') { const it = PF.ITEMS[c.o.id]; if (it && it.place === 'lamp') { light(x + .5, y - .1, 3.8); glows.push([x + .5, y - .15, '#ffd86b', .8]); } }
      if (c.c && c.c.id === 'glowmelon') { light(x + .5, y + .5, 1.6, .8); glows.push([x + .5, y + .4, '#b8ffb0', .6]); }
      if (A.mine && c.o && c.o.t === 'rock' && c.o.drop && PF.ITEMS[c.o.drop] && PF.ITEMS[c.o.drop].cat === 'gem') light(x + .5, y + .5, 1.1, .5);
      if (A.mine && c.o && (c.o.t === 'ladder' || c.o.t === 'up')) light(x + .5, y + .3, 1.8, .8);
    }
    E.entities(A.id).forEach(e => { if (e.kind === 'fest') light(e.x, e.y - .3, 1.3, .7); if (e.kind === 'slime') light(e.x, e.y - .2, .9, .35); });
    // fireflies on summer nights
    if (!A.mine && S.season === 1 && night && S.weather !== 'rain') for (let i = 0; i < 14; i++) {
      const fx2 = x0 + ((i * 7.31 + Math.sin(t * .4 + i) * 2) % (x1 - x0 + 1) + (x1 - x0 + 1)) % (x1 - x0 + 1), fy2 = y0 + ((i * 3.77 + Math.cos(t * .35 + i * 2) * 2) % (y1 - y0 + 1) + (y1 - y0 + 1)) % (y1 - y0 + 1);
      if (Math.sin(t * 2 + i * 1.7) > -.2) { light(fx2, fy2, .9, .7); glows.push([fx2, fy2, '#e6ff8a', .25]); }
    }
    lg.globalCompositeOperation = 'source-over';
    g.drawImage(lightCv, 0, 0, lw, lh, vp.x, vp.y, vp.w, vp.h);
    // little coloured glows on top
    g.globalCompositeOperation = 'lighter';
    glows.forEach(([wx, wy, col, r]) => {
      const sx = ox + wx * k, sy = oy + wy * k, sr = r * k;
      const gr = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
      gr.addColorStop(0, col + 'aa'); gr.addColorStop(1, col + '00');
      g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, sr, 0, TAU); g.fill();
    });
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------------ name tags, floating text, item gains, tool hint
  // ------------------------------------------------------------------ the 3D view: world by world3d.js, labels on this canvas
  function drawLoading(vp, now) {
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = '#16233a'; g.fillRect(vp.x, vp.y, vp.w, vp.h);
    g.fillStyle = '#f5f6ff'; g.font = '600 20px Rubik, Rubik, Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🌻 Walking to the farm' + '.'.repeat(1 + Math.floor(now / 400) % 3), vp.x + vp.w / 2, vp.y + vp.h / 2);
    g.restore();
  }
  function drawViewport3D(vp, now, dt) {
    const t = now / 1000;
    const f = E.farmerById(vp.fid); if (!f) return;
    const A = E.area(f.area); if (!A) return;
    PF.W3.view(vp, f, A, now, dt);
    g.save();
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.beginPath(); g.rect(vp.x, vp.y, vp.w, vp.h); g.clip();
    g.clearRect(vp.x, vp.y, vp.w, vp.h);
    const toS = (x, y, h = 0) => PF.W3.project(vp, x, y, h) || [-9999, -9999];
    bubbles3D(vp, A, t, toS);
    labels(vp, A, t, toS, vp.kk || vp.k);
    if (PF.MM && !vp.menu) {
      if (vp.bigMap) { PF.MM.drawBig(g, vp, f, A, now, vp.mmOpts || {}); vp.mmRect = null; }
      else vp.mmRect = vp.noMini ? null : PF.MM.drawMini(g, vp, f, A, now, vp.mmOpts || {});
    } else vp.mmRect = null;
    g.restore();
  }
  // little picture bubbles: animal goodies ready, machines done, sleepy farmers
  function bubble(sx, sy, img, k) {
    const r = Math.max(13, k * .26);
    g.fillStyle = 'rgba(30,24,40,.25)'; g.beginPath(); g.arc(sx + 1, sy + 3, r, 0, TAU); g.fill();
    g.fillStyle = '#fffdf6'; g.strokeStyle = '#e9dcc0'; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, r, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(sx - r * .3, sy + r * .85); g.lineTo(sx, sy + r * 1.35); g.lineTo(sx + r * .3, sy + r * .85); g.fill();
    if (img) g.drawImage(img, sx - r * .72, sy - r * .72, r * 1.44, r * 1.44);
  }
  function bubbles3D(vp, A, t, toS) {
    const k = vp.kk || vp.k;
    E.entities(A.id).forEach(e => {
      if (e.kind !== 'animal' || !e.produce) return;
      const D = PF.ANIMALS[e.ak]; if (!D) return;
      const [sx, sy] = toS(e.x, e.y, D.size * .9 + .55 + Math.sin(t * 3 + e.x) * .05);
      bubble(sx, sy, SP.icon(D.produce, 48), k);
    });
    (vp.bubbles || []).forEach(b => {
      const [sx, sy] = toS(b.x, b.z, b.h + Math.sin(t * 3 + b.x) * .05);
      if (b.id) bubble(sx, sy, SP.icon(b.id, 48), k);
      else { g.globalAlpha = .9; SP.drawEmoji(g, '⏳', sx, sy, Math.max(16, k * .3), 32); g.globalAlpha = 1; }
    });
    E.S.farmers.forEach(o => {
      if (!o.online || o.sleeping || o.area !== A.id || o.energy > 0) return;
      const p = R.posOf(o), [sx, sy] = toS(p.x + .3, p.y, 1.35 + Math.sin(t * 2) * .05);
      SP.drawEmoji(g, '💤', sx, sy, Math.max(16, k * .3), 32);
    });
  }

  // a farmer's name chip in 3D: their emoji in a white badge + name on their colour
  function nameChip(o, sx, sy, fs) {
    g.font = `700 ${fs}px Rubik, Fredoka, sans-serif`;
    const tw = g.measureText(o.name).width, h = fs * 1.7, bw = h, w = tw + bw + fs * .9;
    const x = sx - w / 2, y = sy - h / 2;
    g.fillStyle = 'rgba(20,16,36,.28)'; rr(g, x + 1, y + 3, w, h, h / 2); g.fill();
    g.fillStyle = o.color; rr(g, x, y, w, h, h / 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + h / 2, sy, h / 2 - 3, 0, TAU); g.fill();
    SP.drawEmoji(g, o.avatar, x + h / 2, sy + 1, h * .56, 48);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.18)'; g.strokeText(o.name, x + bw + fs * .25, sy + 1);
    g.fillText(o.name, x + bw + fs * .25, sy + 1);
    g.textAlign = 'center';
    g.beginPath(); g.moveTo(sx - 6, y + h - 1); g.lineTo(sx, y + h + 7); g.lineTo(sx + 6, y + h - 1); g.fillStyle = o.color; g.fill();
  }
  function labels(vp, A, t, toS, k) {
    const S = E.S;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const fs = Math.max(11, Math.min(15, k * .22));
    S.farmers.forEach(o => {
      if (!o.online || o.sleeping || o.area !== A.id) return;
      const p = R.posOf(o), [sx, sy] = toS(p.x, p.y, o.hat ? 1.78 : 1.55);
      if (R.use3D()) { nameChip(o, sx, sy, fs); return; }
      g.font = `600 ${fs}px Rubik, Fredoka, sans-serif`;
      const w = g.measureText(o.name).width + 14;
      g.fillStyle = o.color; rr(g, sx - w / 2, sy - fs * .75, w, fs * 1.5, fs * .75); g.fill();
      g.fillStyle = '#fff'; g.fillText(o.name, sx, sy + 1);
    });
    // villager names when you're near them
    const me = E.farmerById(vp.fid), mp = me && R.posOf(me);
    E.entities(A.id).forEach(e => {
      if (e.kind !== 'npc' && e.kind !== 'pet') return;
      if (!mp || Math.hypot(e.x - mp.x, e.y - mp.y) > 3.2) return;
      const name = e.kind === 'pet' ? S.pet.name : (PF.VILLAGERS.find(v => v.id === e.id) || {}).name;
      const [sx, sy] = toS(e.x, e.y, e.kind === 'pet' ? 1 : 1.6);
      g.font = `600 ${fs - 1}px Rubik, Fredoka, sans-serif`;
      const w = g.measureText(name).width + 12;
      g.fillStyle = 'rgba(255,255,255,.92)'; rr(g, sx - w / 2, sy - fs * .7, w, fs * 1.4, fs * .7); g.fill();
      g.fillStyle = '#5a3f7a'; g.fillText(name, sx, sy + 1);
    });
    // what's on the target tile, and what USE / TALK would do there
    if (vp.tile && vp.target && !vp.menu && !vp.bigMap) tileLabel(vp, A, t, toS, me, fs, false, k);
    if (vp.hoverTile && vp.hover && !vp.menu && !vp.bigMap) tileLabel(vp, A, t, toS, me, fs, true, k);
    floats.forEach(fl => {
      let wx, wy;
      let wh = 0;
      if (fl.fid) { const o = E.farmerById(fl.fid); if (!o || o.area !== A.id) return; const p = R.posOf(o); wx = p.x; wy = p.y; wh = 1.95; }
      else { if (fl.area !== A.id) return; wx = fl.x; wy = fl.y; wh = .5; }
      const [sx, sy0] = toS(wx, wy, wh);
      const a = fl.t / fl.life, pop = Math.min(1, fl.t * 6);
      const sy = sy0 - a * 34 - fl.n * 22;
      g.globalAlpha = 1 - Math.max(0, a - .7) / .3;
      g.font = `700 ${Math.round(fs * 1.15 * (.6 + .4 * pop))}px Rubik, Fredoka, sans-serif`;
      g.lineWidth = 4; g.strokeStyle = '#fff'; g.fillStyle = fl.color; g.lineJoin = 'round';
      g.strokeText(fl.text, sx, sy); g.fillText(fl.text, sx, sy);
    });
    g.globalAlpha = 1;
    gains.forEach(q => {
      let wx, wy;
      let wh;
      if (q.x != null && q.area === A.id) { wx = q.x; wy = q.y; wh = .4; }
      else { const o = E.farmerById(q.fid); if (!o || o.area !== A.id) return; const p = R.posOf(o); wx = p.x; wy = p.y; wh = 1.25; }
      const a = q.t / q.life;
      const [sx, sy0] = toS(wx, wy, wh);
      const sy = sy0 - a * 40 - q.k * 6;
      g.globalAlpha = 1 - Math.max(0, a - .65) / .35;
      const s = Math.max(22, k * .42);
      g.drawImage(SP.icon(q.id, 48), sx - s / 2, sy - s / 2, s, s);
      g.font = `700 ${fs}px Rubik, Fredoka, sans-serif`; g.lineWidth = 3.5; g.strokeStyle = '#fff'; g.fillStyle = '#2e7d32';
      g.strokeText('+' + q.n, sx + s * .55, sy + s * .25); g.fillText('+' + q.n, sx + s * .55, sy + s * .25);
    });
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ the label next to the target tile
  // lines: { t: text, col, b: bold, key: 'E', img: canvas }
  // label colours for the dark walnut card (info.js picks colours for a light card: map them over)
  const LCOL = { '#2e7d32': '#a6ee7c', '#1f6fc2': '#8fd0ff', '#c0392b': '#ff9a86', '#8a5a2b': '#f0c890' };
  const lcol = c => LCOL[c] || c;
  function tileLines(vp, T, far) {
    const K = vp.keys || {}, L = [];
    L.push({ t: `${T.e ? T.e + ' ' : ''}${T.title}`, b: 1, col: '#fff7ea', img: T.img ? SP.icon(T.img, 48) : null });
    if (T.status) L.push({ t: T.status, col: T.statusCol ? lcol(T.statusCol) : '#e6d3b5' });
    if (far) { L.push({ t: '👣 Walk closer to use it', col: '#c2ad8e' }); return L; }
    const u = T.use;
    if (T.switchTo) L.push({ key: K.slot1, t: `Hold 🧰 Toolbelt to ${T.switchTo.verb.charAt(0).toLowerCase() + T.switchTo.verb.slice(1)}`, col: '#ffb35a', img: vp.betterImg });
    if (u && u.verb && u.ok) L.push({ key: K.use, t: u.verb, col: '#a6ee7c', img: vp.hint });
    else if (u && u.warn) L.push({ t: u.warn, col: '#ff9a86' });
    if (T.talk) L.push({ key: K.talk, t: T.talk, col: '#dcc2ff' });
    if (T.warn) L.push({ t: T.warn, col: '#ff9a86' });
    if (T.hint) L.push({ t: T.hint, col: '#a6ee7c' });
    return L;
  }
  function tileLabel(vp, A, t, toS, me, fs0, far, k) {
    const T = far ? vp.hoverTile : vp.tile, tg = far ? vp.hover : vp.target;
    if (T.plain && (far || vp.moving)) return;          // plain grass: only when standing still
    const L = tileLines(vp, T, far);
    const fs = Math.round(Math.max(14, Math.min(19, vp.k * .27)) * (far ? .9 : 1));
    const lh = fs * 1.5, padX = fs * .7, padY = fs * .45, ic = fs * 1.25;
    let w = 0;
    L.forEach(l => {
      g.font = `${l.b ? 700 : 600} ${l.b ? fs + 1 : fs}px Rubik, Fredoka, sans-serif`;
      l.w = g.measureText(l.t).width + (l.img ? ic + 6 : 0);
      if (l.key) { g.font = `700 ${fs - 2}px Rubik, Fredoka, sans-serif`; l.kw = g.measureText(l.key).width + fs * .7; l.w += l.kw + 6; }
      w = Math.max(w, l.w);
    });
    w += padX * 2; const h = L.length * lh + padY * 2;
    // place it on the far side of the tile (away from the farmer) so it never covers them
    const [cx, cy] = toS(tg.x + .5, tg.y + .5);
    const mp = me ? R.posOf(me) : null;
    const [px, py] = mp ? toS(mp.x, mp.y, .73) : [cx, cy + k];
    const dx = cx - px, dy = cy - py;
    const pb = { x0: px - k * .55, x1: px + k * .55, y0: py - k * 1.2, y1: py + k * .95 };   // the farmer + name tag
    let x, y;
    if (Math.abs(dy) >= Math.abs(dx)) { x = cx - w / 2; y = dy < 0 ? Math.min(cy - k * .6, pb.y0 - 6) - h : Math.max(cy + k * .6, pb.y1 + 6); }
    else { y = cy - h / 2 - k * .2; x = dx > 0 ? cx + k * .6 : cx - k * .6 - w; }
    const top = vp.y + (vp.splitTop || 50), bottom = vp.y + vp.h - (vp.bottomPad || 150);
    x = clamp(x, vp.x + 8, vp.x + vp.w - w - 8); y = clamp(y, top, Math.max(top, bottom - h));
    // still on top of the farmer? flip to the other side of them
    if (x < pb.x1 && x + w > pb.x0 && y < pb.y1 && y + h > pb.y0) {
      if (Math.abs(dy) >= Math.abs(dx)) y = dy < 0 ? pb.y1 + 6 : pb.y0 - h - 6; else x = dx > 0 ? pb.x0 - w - 6 : pb.x1 + 6;
      x = clamp(x, vp.x + 8, vp.x + vp.w - w - 8); y = clamp(y, top, Math.max(top, bottom - h));
    }
    g.globalAlpha = far ? .9 : 1;
    g.fillStyle = 'rgba(10,6,4,.3)'; rr(g, x + 1, y + 5, w, h, 14); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(66,48,34,.96)'); gr.addColorStop(1, 'rgba(40,28,20,.96)');
    g.fillStyle = gr; rr(g, x, y, w, h, 14); g.fill();
    g.strokeStyle = far ? 'rgba(255,228,185,.35)' : (me ? me.color : '#ffd36b'); g.lineWidth = far ? 1.5 : 2.5; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1; rr(g, x + 3, y + 2, w - 6, h - 4, 12); g.stroke();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    L.forEach((l, i) => {
      let lx = x + padX; const ly = y + padY + lh * i + lh / 2;
      if (l.key) {
        g.font = `700 ${fs - 2}px Rubik, Fredoka, sans-serif`;
        g.fillStyle = '#a88a5c'; rr(g, lx, ly - fs * .62 + 2, l.kw, fs * 1.24, 6); g.fill();
        g.fillStyle = '#fff6e4'; rr(g, lx, ly - fs * .62, l.kw, fs * 1.24, 6); g.fill();
        g.fillStyle = '#2a1a0e'; g.textAlign = 'center'; g.fillText(l.key, lx + l.kw / 2, ly + 1); g.textAlign = 'left';
        lx += l.kw + 6;
      }
      if (l.img) { g.drawImage(l.img, lx, ly - ic / 2, ic, ic); lx += ic + 6; }
      g.font = `${l.b ? 700 : 600} ${l.b ? fs + 1 : fs}px Rubik, Fredoka, sans-serif`;
      g.fillStyle = l.col || '#fff7ea'; g.fillText(l.t, lx, ly + 1);
    });
    g.globalAlpha = 1;
  }

  // ================================================================== FISHING MINI-GAME (drawn in the player's viewport)
  R.drawFishing = function (vp, F, now) {
    if (!F || F.phase === 'wait') return;
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const t = now / 1000;
    if (F.phase === 'bite') {
      const x = vp.x + vp.w / 2, y = vp.y + vp.h / 2 - vp.k * 2.2;
      const s = 1 + Math.sin(t * 20) * .1;
      g.font = `800 ${Math.round(56 * s)}px Rubik, Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = '#fff'; g.fillStyle = '#ff5d73'; g.strokeText('!', x, y); g.fillText('!', x, y);
      g.font = `700 18px Rubik, Fredoka, sans-serif`; g.lineWidth = 5; g.strokeText('Press USE!', x, y + 44); g.fillStyle = '#23304a'; g.fillText('Press USE!', x, y + 44);
    } else if (F.phase === 'reel') {
      const bh = Math.min(vp.h * .62, 320), bw = 58;
      const bx = Math.min(vp.x + vp.w - bw - 20, vp.x + vp.w / 2 + vp.k * 1.4), by = vp.y + (vp.h - bh) / 2;
      g.fillStyle = 'rgba(255,255,255,.95)'; rr(g, bx - 10, by - 40, bw + 20, bh + 80, 18); g.fill();
      g.strokeStyle = '#8a5a2b'; g.lineWidth = 4; g.stroke();
      g.fillStyle = '#2f6fa8'; rr(g, bx, by, bw, bh, 12); g.fill();
      const zh = bh * F.zone, zy = by + bh / 2 - zh / 2;
      g.fillStyle = F.flash > 0 ? (F.flashOk ? '#9dffb5' : '#ffb3b3') : '#5fe39a'; rr(g, bx + 4, zy, bw - 8, zh, 10); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      const fy = by + bh * (1 - F.pos);
      const img = SP.icon(F.fish, 64);
      g.drawImage(img, bx + bw / 2 - 22, fy - 22, 44, 44);
      // progress
      g.fillStyle = '#e8edf5'; rr(g, bx - 4, by + bh + 12, bw + 8, 14, 7); g.fill();
      g.fillStyle = '#ffb020'; rr(g, bx - 4, by + bh + 12, (bw + 8) * F.progress, 14, 7); g.fill();
      g.font = `700 14px Rubik, Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#23304a';
      g.fillText('Tap USE in 🟩', bx + bw / 2, by - 22);
      for (let i = 0; i < F.maxMiss; i++) { g.globalAlpha = i < F.maxMiss - F.misses ? 1 : .25; SP.drawEmoji(g, '🪝', bx + bw / 2 + (i - (F.maxMiss - 1) / 2) * 16, by + bh + 40, 14, 32); }
      g.globalAlpha = 1;
    }
    g.restore();
  };

  // info panel background for the empty 4th split-screen cell
  R.clearRect = function (x, y, w, h, col) { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = col; g.fillRect(x, y, w, h); g.restore(); };
})();
