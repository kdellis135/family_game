/*
 * PUDDLEWICK FARM: minimap (corner of each player's view) and the big map (press the MAP key).
 *
 * - Terrain is pre-painted at 1 pixel per tile and cached per area (refreshed at most once a second).
 * - Fog of war: tiles count as "explored" once any farmer walked near them. Each computer remembers
 *   this itself (localStorage, per farm), so it works the same in local split screen and online.
 * - The big map lays the outdoor areas out next to each other, using the warps between them.
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E, SP = PF.SP, R = PF.R;
  const MM = PF.MM = {};
  const TAU = Math.PI * 2;
  const rr = SP.rr;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ------------------------------------------------------------------ fog of war (explored tiles)
  const seen = {};          // areaId -> Uint8Array(w*h)
  const fogCv = {};         // areaId -> { cv, dirty }
  const lastTile = {};      // farmer id -> 'area|x|y'
  let seenKey = null, seenDirty = false, seenSaveT = 0;
  const REVEAL = { outdoor: 6.5, mine: 4.5 };

  function storeKey() { const S = E.S; return 'puddlewickFarm.seen.' + (S.seed != null ? S.seed : S.farmName); }
  function loadSeen() {
    Object.keys(seen).forEach(k => delete seen[k]);
    Object.keys(fogCv).forEach(k => delete fogCv[k]);
    Object.keys(lastTile).forEach(k => delete lastTile[k]);
    seenKey = storeKey();
    let data = {};
    try { data = JSON.parse(localStorage.getItem(seenKey) || '{}') || {}; } catch (e) { data = {}; }
    Object.keys(PF.AREAS).forEach(id => {
      const A = E.area(id); if (!A) return;
      const arr = new Uint8Array(A.w * A.h);
      if (data[id]) { try { const bin = atob(data[id]); for (let i = 0; i < arr.length && (i >> 3) < bin.length; i++) arr[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1; } catch (e) { /* ignore a broken entry */ } }
      if (id === 'farm') arr.fill(1);   // home: you know your own farm
      seen[id] = arr;
    });
  }
  function saveSeen() {
    if (!seenKey) return;
    const out = {};
    Object.keys(seen).forEach(id => {
      if (!PF.AREAS[id] || id === 'farm') return;
      const a = seen[id]; let s = '';
      for (let i = 0; i < a.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) if (a[i + j]) b |= 1 << j; s += String.fromCharCode(b); }
      out[id] = btoa(s);
    });
    try { localStorage.setItem(seenKey, JSON.stringify(out)); } catch (e) { /* storage full: never mind */ }
  }
  // cave floors are new every day, so their explored tiles are remembered per day
  const sk = A => A.mine ? A.id + '@' + E.S.dayCount : A.id;
  function seenOf(A) {
    const k = sk(A);
    let a = seen[k];
    if (!a || a.length !== A.w * A.h) { a = seen[k] = new Uint8Array(A.w * A.h); }
    return a;
  }
  function reveal(A, fx, fy) {
    const a = seenOf(A), r = A.mine ? REVEAL.mine : REVEAL.outdoor, r2 = r * r;
    let changed = false;
    const x0 = Math.max(0, Math.floor(fx - r)), x1 = Math.min(A.w - 1, Math.ceil(fx + r));
    const y0 = Math.max(0, Math.floor(fy - r)), y1 = Math.min(A.h - 1, Math.ceil(fy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * A.w + x;
      if (!a[i] && (x + .5 - fx) ** 2 + (y + .5 - fy) ** 2 <= r2) { a[i] = 1; changed = true; }
    }
    if (changed) { if (fogCv[sk(A)]) fogCv[sk(A)].dirty = true; if (!A.mine) seenDirty = true; }
  }
  MM.isSeen = (A, x, y) => { const a = seen[sk(A)]; return !!(a && a[y * A.w + x]); };

  // call once per frame
  MM.tick = function (now) {
    const S = E.S; if (!S) return;
    if (seenKey !== storeKey()) loadSeen();
    S.farmers.forEach(f => {
      if (!f.online || f.sleeping) return;
      const p = R.posOf(f), key = f.area + '|' + Math.floor(p.x) + '|' + Math.floor(p.y);
      if (lastTile[f.id] === key) return;
      lastTile[f.id] = key;
      const A = E.area(f.area); if (A) reveal(A, p.x, p.y);
    });
    // mine floors change every day: forget old ones
    Object.keys(seen).forEach(id => { if (/^mine/.test(id) && !id.endsWith('@' + S.dayCount)) { delete seen[id]; delete fogCv[id]; } });
    if (seenDirty && now - seenSaveT > 4000) { seenSaveT = now; seenDirty = false; saveSeen(); }
  };
  MM.flush = () => { if (seenDirty) { seenDirty = false; saveSeen(); } };
  window.addEventListener('pagehide', () => MM.flush());

  // ------------------------------------------------------------------ terrain picture (1 px per tile)
  const terrCache = {};     // areaId -> { cv, ver, t, season }
  const BCOL = { farmhouse: '#e06c5a', bin: '#b07a45', mailbox: '#4a7bd0', greenhouse: '#9fd8d0', coop: '#e6b33c', barn: '#c94a3a', shop: '#c97b4a',
    hall: '#a58bd6', cottage: '#e0a070', fountain: '#9fd8ff', board: '#b07a45', lantern: '#ffd86b', cave: '#5a4a3a', shack: '#4fa3c7', treasure: '#ffcc33' };
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  const rgbCache = new Map();
  const RGB = h => { let v = rgbCache.get(h); if (!v) { v = hexRgb(h); rgbCache.set(h, v); } return v; };
  function tileColor(A, x, y, se, th) {
    const ch = A.terr[y][x];
    const c = A.cells[y * A.w + x];
    const b = A.bmap[y * A.w + x];
    if (b) { const B = A.buildings[b - 1]; if (B.type !== 'brokenbridge' || !E.S.unlocked.island) return B.type === 'brokenbridge' ? '#7a5a3a' : (B.roof || BCOL[B.type] || '#c97b4a'); }
    if (c) {
      if (c.o) {
        const t = c.o.t;
        if (t === 'tree') return c.o.g === 0 ? se.grass2 : '#2f7d3a';
        if (t === 'stump' || t === 'log' || t === 'twig') return '#8a5a2b';
        if (t === 'rock' || t === 'boulder' || t === 'stone') return th ? '#d6d0c4' : '#9e9890';
        if (t === 'weeds') return se.dark;
        if (t === 'forage' || t === 'drop') return '#ffd54f';
        if (t === 'ladder') return '#ffcc33';
        if (t === 'up') return '#fff2b0';
        if (t === 'treasure') return '#ffcc33';
        if (t === 'place') return '#c98d4a';
      }
      if (c.c) return c.c.ready ? '#ffcf3a' : '#5fae3a';
      if (c.s) return c.w ? '#5e3c1c' : '#8a5a2b';
      if (c.p) return '#cfc6b4';
    }
    const T = E.terr(A, x, y);
    if (th) return T === 'R' ? th.wall2 : T === '~' ? '#3d7bd0' : th.floor;
    switch (T) {
      case '~': return '#3d9be0';
      case 'b': case 'f': return '#a0703f';
      case '%': return E.S.unlocked.island ? '#a0703f' : '#3d9be0';
      case 's': return '#f0d89c';
      case '#': return '#8d7458';
      case ':': return se.snow ? '#d9cdbf' : '#c9a674';
      case '=': return '#d8cfbf';
      case 'Y': return se.snow ? '#9db8ab' : '#2f6e35';
      case 't': return se.snow ? '#b9cfc3' : '#4f9a3a';
      case '*': return '#ff9ec7';
      case 'F': return '#b07a45';
      default: return se.grass;
    }
  }
  function terrain(A, now) {
    const S = E.S, key = sk(A);
    let t = terrCache[key];
    if (t && t.season === S.season && (t.ver === A.version || now - t.t < 1000)) return t.cv;
    if (!t) { if (A.mine) Object.keys(terrCache).forEach(k => { if (/^mine/.test(k) && !k.endsWith('@' + S.dayCount)) delete terrCache[k]; }); t = terrCache[key] = { cv: SP.canvas(A.w, A.h) }; }
    if (t.cv.width !== A.w || t.cv.height !== A.h) { t.cv.width = A.w; t.cv.height = A.h; }
    const g = t.cv.getContext('2d'), img = g.createImageData(A.w, A.h), d = img.data;
    const se = PF.SEASONS[S.season], th = A.mine ? E.mineTheme(A.mine) : null;
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      const [r, gg, b] = RGB(tileColor(A, x, y, se, th)), i = (y * A.w + x) * 4;
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    t.ver = A.version; t.t = now; t.season = S.season;
    return t.cv;
  }
  function fog(A) {
    const k = sk(A);
    let f = fogCv[k];
    if (!f) f = fogCv[k] = { cv: SP.canvas(A.w, A.h), dirty: true };
    if (f.dirty) {
      f.dirty = false;
      const g = f.cv.getContext('2d'), img = g.createImageData(A.w, A.h), d = img.data, a = seenOf(A);
      for (let i = 0; i < a.length; i++) { if (a[i]) continue; d[i * 4] = 34; d[i * 4 + 1] = 40; d[i * 4 + 2] = 62; d[i * 4 + 3] = 235; }
      g.putImageData(img, 0, 0);
    }
    return f.cv;
  }

  // ------------------------------------------------------------------ places worth a label / icon
  function places(A) {
    const out = [];
    A.buildings.forEach(b => {
      let e = null, name = null;
      switch (b.type) {
        case 'farmhouse': e = '🏡'; name = 'Your house'; break;
        case 'bin': e = '📦'; name = 'Shipping bin'; break;
        case 'mailbox': e = '📬'; name = 'Mail'; break;
        case 'greenhouse': e = '🪴'; name = 'Greenhouse'; break;
        case 'coop': e = '🐔'; name = 'Coop'; break;
        case 'barn': e = '🐄'; name = 'Barn'; break;
        case 'shop': case 'shack': { const sh = PF.SHOPS[b.shop]; if (sh) { e = sh.icon; name = sh.name; } break; }
        case 'hall': e = '🏛️'; name = 'Town Hall'; break;
        case 'board': e = '📋'; name = 'Quest board'; break;
        case 'fountain': e = '⛲'; name = 'Fountain'; break;
        case 'cave': e = '⛏️'; name = 'Glitter Caves'; break;
        case 'treasure': e = '🎁'; name = 'Treasure'; break;
        case 'cottage': { const V = PF.VILLAGERS.find(v => v.id === b.owner); e = '🏠'; name = V ? `${V.name}'s house` : 'House'; break; }
        case 'brokenbridge': if (!E.S.unlocked.island) { e = '🌉'; name = 'Broken bridge'; } break;
      }
      if (e) out.push({ e, name, x: b.x + b.w / 2, y: b.y + b.h / 2, b, big: b.type !== 'cottage' && b.type !== 'bin' && b.type !== 'mailbox' && b.type !== 'board' });
    });
    return out;
  }
  function exits(A) {
    return (A.def.warps || []).map(w => {
      const B = PF.AREAS[w.to]; if (!B) return null;
      const known = !!E.S.visited[w.to];
      const locked = w.needs && !E.S.unlocked[w.needs];
      return { x: w.x + w.w / 2, y: w.y + w.h / 2, e: locked ? '🔒' : known ? B.icon : '❓', name: known ? B.name : '???', to: w.to, side: w.x === 0 ? 3 : w.y === 0 ? 0 : w.x >= A.w - 1 ? 1 : 2 };
    }).filter(Boolean);
  }

  // ------------------------------------------------------------------ small minimap in a viewport corner
  MM.miniRect = function (vp, A, split) {
    const bw = clamp(vp.w * .2, 120, 230), bh = clamp(vp.h * .27, 90, 175);
    const s = Math.min(bw / A.w, bh / A.h);
    const w = Math.round(A.w * s), h = Math.round(A.h * s);
    return { x: vp.x + 10, y: vp.y + (vp.mmTop != null ? vp.mmTop + 5 : (split ? 96 : 54)), w, h, s };   // just under the player's chip row
  };
  function drawPlayers(g, A, ox, oy, s, meId, big) {
    const S = E.S, t = performance.now() / 1000;
    S.farmers.forEach(o => {
      if (!o.online || o.sleeping || o.area !== A.id) return;
      const p = R.posOf(o), x = ox + p.x * s, y = oy + (p.y - .3) * s;
      const me = o.id === meId, r = Math.max(big ? 7 : 4.5, s * (big ? .55 : .7)) * (me ? 1.25 : 1);
      if (me) { g.strokeStyle = 'rgba(255,255,255,' + (.5 + Math.sin(t * 5) * .3) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 4 + Math.sin(t * 5) * 1.5, 0, TAU); g.stroke(); }
      // facing arrow
      const ang = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][p.dir != null ? p.dir : o.dir] || 0;
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(x + Math.cos(ang) * (r + 5), y + Math.sin(ang) * (r + 5)); g.lineTo(x + Math.cos(ang + 2.3) * r, y + Math.sin(ang + 2.3) * r); g.lineTo(x + Math.cos(ang - 2.3) * r, y + Math.sin(ang - 2.3) * r); g.closePath(); g.fill();
      g.fillStyle = o.color; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
      if (big) {
        g.font = `700 ${Math.round(r * 1.3)}px ${SP.EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(o.avatar, x, y + 1);
        label(g, o.name, x, y - r - 12, 14, o.color, '#fff');
      }
    });
  }
  function label(g, text, x, y, fs, bg, fg, alpha = 1) {
    g.font = `700 ${fs}px Rubik, Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + fs * .9, h = fs * 1.45;
    g.globalAlpha = alpha;
    g.fillStyle = bg; rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.fill();
    g.fillStyle = fg; g.fillText(text, x, y + 1);
    g.globalAlpha = 1;
    return w;
  }
  function emoji(g, e, x, y, size) { g.font = `${Math.round(size)}px ${SP.EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, x, y + size * .06); }

  // draws the corner minimap. Returns the rectangle (for mouse clicks).
  // the minimap folds into / grows out of its chip (vp.mmA: 0 folded .. 1 open)
  MM.drawMini = function (g, vp, f, A, now, opts) {
    const a = vp.mmA == null ? 1 : vp.mmA;
    if (a >= .999) return drawMini(g, vp, f, A, now, opts);
    const r = MM.miniRect(vp, A, opts.split), e = a * a * (3 - 2 * a), k = .82 + .18 * e, ox = r.x + 20, oy = r.y - 18;
    g.save(); g.globalAlpha *= e;
    g.translate(ox, oy); g.scale(k, k); g.translate(-ox, -oy);
    const out = drawMini(g, vp, f, A, now, opts);
    g.restore();
    return a > .5 ? out : null;
  };
  function drawMini(g, vp, f, A, now, opts) {
    const r = MM.miniRect(vp, A, opts.split);
    const pad = 5;
    // frame
    g.fillStyle = 'rgba(60,40,10,.16)'; rr(g, r.x - pad, r.y - pad + 4, r.w + pad * 2, r.h + pad * 2 + 24, 13); g.fill();
    g.fillStyle = 'rgba(255,251,242,.94)'; rr(g, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2 + 24, 13); g.fill();
    g.strokeStyle = f.color; g.lineWidth = 2.5; g.stroke();
    g.save(); rr(g, r.x, r.y, r.w, r.h, 6); g.clip();
    g.imageSmoothingEnabled = false;
    g.drawImage(terrain(A, now), r.x, r.y, r.w, r.h);
    g.drawImage(fog(A), r.x, r.y, r.w, r.h);
    g.imageSmoothingEnabled = true;
    // the part you can see right now
    if (vp.cam && vp.cam.init) {
      const vw = vp.w / vp.k, vh = vp.h / vp.k;
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5;
      g.strokeRect(r.x + (vp.cam.x - vw / 2) * r.s, r.y + (vp.cam.y - vh / 2) * r.s, vw * r.s, vh * r.s);
    }
    // icons
    if (r.s >= 3) {
      const isz = clamp(r.s * 2.6, 11, 16);
      places(A).forEach(p => { if (p.big && MM.isSeen(A, Math.floor(p.x), Math.floor(p.y))) emoji(g, p.e, r.x + p.x * r.s, r.y + p.y * r.s, isz); });
      exits(A).forEach(x => {
        const ex = clamp(r.x + x.x * r.s, r.x + 7, r.x + r.w - 7), ey = clamp(r.y + x.y * r.s, r.y + 7, r.y + r.h - 7);
        g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(ex, ey, 8, 0, TAU); g.fill();
        emoji(g, x.e, ex, ey, 11);
      });
    }
    drawPlayers(g, A, r.x, r.y, r.s, f.id, false);
    g.restore();
    // caption
    const name = A.def.name || '';
    const kt = opts.mapKey || 'M';
    g.font = `700 11px Rubik, Fredoka, sans-serif`;
    const kw = g.measureText(kt).width + 10;
    g.font = `700 13px Rubik, Fredoka, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#2e2416';
    const full = `${A.def.icon || ''} ${name}`, room = r.w - kw - 26;     // leave room for the map-key chip
    let cap = full;
    if (g.measureText(cap).width > room) { while (cap.length > 4 && g.measureText(cap + '…').width > room) cap = cap.slice(0, -1); cap = cap.trimEnd() + '…'; }
    g.fillText(cap, r.x, r.y + r.h + 12);
    // the map key
    g.font = `700 11px Rubik, Fredoka, sans-serif`;
    g.fillStyle = '#c9ab78'; rr(g, r.x + r.w - kw - 18, r.y + r.h + 5.5, kw, 17, 5); g.fill();
    g.fillStyle = '#ffffff'; rr(g, r.x + r.w - kw - 18, r.y + r.h + 4, kw, 17, 5); g.fill();
    g.fillStyle = '#2a1a0e'; g.textAlign = 'center'; g.fillText(kt, r.x + r.w - kw / 2 - 18, r.y + r.h + 13);
    emoji(g, '🗺️', r.x + r.w - 7, r.y + r.h + 12, 13);
    return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 + 24 };
  }

  // ------------------------------------------------------------------ world layout for the big map
  let world = null;
  function layoutWorld() {
    const pos = {}, GAP = 3;
    pos.farm = { x: 0, y: 0 };
    const q = ['farm'];
    while (q.length) {
      const id = q.shift(), D = PF.AREAS[id], A = E.area(id); if (!A) continue;
      (D.warps || []).forEach(w => {
        if (pos[w.to] || !PF.AREAS[w.to]) return;
        const B = E.area(w.to); if (!B) return;
        const ax = w.keepX ? w.x + w.w / 2 : w.tx, ay = w.keepY ? w.y + w.h / 2 : w.ty;
        const P = pos[id];
        let x, y;
        if (w.y === 0) { y = P.y - B.h - GAP; x = P.x + w.x + w.w / 2 - ax; }
        else if (w.y + w.h >= A.h) { y = P.y + A.h + GAP; x = P.x + w.x + w.w / 2 - ax; }
        else if (w.x === 0) { x = P.x - B.w - GAP; y = P.y + w.y + w.h / 2 - ay; }
        else { x = P.x + A.w + GAP; y = P.y + w.y + w.h / 2 - ay; }
        pos[w.to] = { x: Math.round(x), y: Math.round(y) };
        q.push(w.to);
      });
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    Object.keys(pos).forEach(id => { const A = E.area(id); x0 = Math.min(x0, pos[id].x); y0 = Math.min(y0, pos[id].y); x1 = Math.max(x1, pos[id].x + A.w); y1 = Math.max(y1, pos[id].y + A.h); });
    world = { pos, x0, y0, w: x1 - x0, h: y1 - y0 };
  }

  MM.drawBig = function (g, vp, f, A, now, opts) {
    if (!world) layoutWorld();
    const S = E.S;
    const m = Math.min(24, vp.w * .03);
    const topR = opts.split ? 92 : 48, botR = opts.bottom || 100;
    const px = vp.x + m, py = vp.y + topR, pw = vp.w - m * 2, ph = vp.h - topR - botR;
    g.fillStyle = 'rgba(60,40,15,.32)'; g.fillRect(vp.x, vp.y, vp.w, vp.h);
    g.fillStyle = 'rgba(60,40,10,.18)'; rr(g, px, py + 6, pw, ph, 22); g.fill();
    const bg = g.createLinearGradient(0, py, 0, py + ph); bg.addColorStop(0, '#fffcf5'); bg.addColorStop(1, '#f4e9d2');
    g.fillStyle = bg; rr(g, px, py, pw, ph, 22); g.fill();
    g.strokeStyle = f.color; g.lineWidth = 3; g.stroke();
    const fs = clamp(Math.min(pw, ph) * .045, 14, 24);
    // title
    const inMine = !!A.mine;
    g.fillStyle = '#2e2416'; g.font = `800 ${Math.round(fs * 1.1)}px Unbounded, Rubik, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(inMine ? `⛏️ ${A.def.name}` : '🗺️ Map of Puddlewick', px + 16, py + fs * 1.2);
    g.textAlign = 'right'; g.font = `600 ${Math.round(fs * .75)}px Rubik, Fredoka, sans-serif`; g.fillStyle = '#7a6648';
    g.fillText(`Press ${opts.mapKey || 'M'} to close`, px + pw - 16, py + fs * 1.2);
    const top = py + fs * 3.2, inner = { x: px + 14, y: top, w: pw - 28, h: ph - (top - py) - 14 - fs * 1.4 };
    // legend
    g.textAlign = 'left'; g.font = `600 ${Math.round(fs * .7)}px Rubik, Fredoka, sans-serif`; g.fillStyle = '#5a4931';
    g.fillText('⬛ = not explored yet · walk there to discover it!   ❓ = a place you have never been', px + 16, py + ph - fs * .9);
    if (inMine) { drawArea(g, A, inner, f, now, true); return; }
    const s = Math.min(inner.w / world.w, inner.h / world.h);
    const ox = inner.x + (inner.w - world.w * s) / 2 - world.x0 * s, oy = inner.y + (inner.h - world.h * s) / 2 - world.y0 * s;
    const labels = [];
    Object.keys(world.pos).forEach(id => {
      const B = E.area(id), P = world.pos[id];
      const bx = ox + P.x * s, by = oy + P.y * s, bw = B.w * s, bh = B.h * s;
      const known = !!S.visited[id] || id === 'farm';
      g.save(); rr(g, bx, by, bw, bh, 8); g.clip();
      if (known) {
        g.imageSmoothingEnabled = false;
        g.drawImage(terrain(B, now), bx, by, bw, bh);
        g.drawImage(fog(B), bx, by, bw, bh);
        g.imageSmoothingEnabled = true;
      } else {
        g.fillStyle = '#d9ccb2'; g.fillRect(bx, by, bw, bh);
        g.fillStyle = 'rgba(255,255,255,.22)';
        for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(bx + bw * ((k * .37) % 1), by + bh * ((k * .61 + .2) % 1), Math.min(bw, bh) * .25, 0, TAU); g.fill(); }
      }
      g.restore();
      g.strokeStyle = id === A.id ? f.color : 'rgba(110,80,40,.3)'; g.lineWidth = id === A.id ? 4 : 2; rr(g, bx, by, bw, bh, 8); g.stroke();
      if (known) {
        const isz = clamp(s * 2.6, 13, 24);
        places(B).forEach(p => {
          if (!MM.isSeen(B, Math.floor(p.x), Math.floor(p.y))) return;
          const x = bx + p.x * s, y = by + p.y * s;
          emoji(g, p.e, x, y, isz);
          if (p.big && s >= 3.2) labels.push({ text: p.name, x, y: y + isz * .9, fs: Math.round(fs * .62), bg: 'rgba(255,255,255,.9)', fg: '#3b3550' });
        });
      }
      labels.push({ text: known ? `${B.def.icon} ${B.def.name}` : (B.def.needs && !S.unlocked[B.def.needs] ? '🔒 ???' : '❓ ???'), x: bx + bw / 2, y: by + Math.min(bh * .14, fs * 1.3) + 4, fs: Math.round(fs * .85), bg: known ? 'rgba(46,36,22,.88)' : 'rgba(255,255,255,.92)', fg: known ? '#fffaf0' : '#5a4931', area: 1 });
      // farmers in this area (and in the caves: shown at the cave)
      if (known) drawPlayers(g, B, bx, by, s, f.id, true);
      if (id === 'forest') S.farmers.forEach(o => {
        if (!o.online || !/^mine/.test(o.area)) return;
        const cave = B.buildings.find(b => b.type === 'cave'); if (!cave) return;
        const x = bx + (cave.x + cave.w / 2) * s, y = by + (cave.y + cave.h + .5) * s;
        g.fillStyle = o.color; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 9, 0, TAU); g.fill(); g.stroke();
        labels.push({ text: `${o.name} ⛏️ ${o.area.slice(4)}`, x, y: y + 18, fs: 13, bg: o.color, fg: '#fff' });
      });
    });
    labels.forEach(l => label(g, l.text, l.x, l.y, l.fs, l.bg, l.fg));
  };
  // one area filling a box (used for cave floors)
  function drawArea(g, A, box, f, now) {
    const s = Math.min(box.w / A.w, box.h / A.h);
    const x = box.x + (box.w - A.w * s) / 2, y = box.y + (box.h - A.h * s) / 2;
    g.save(); rr(g, x, y, A.w * s, A.h * s, 8); g.clip();
    g.imageSmoothingEnabled = false;
    g.drawImage(terrain(A, now), x, y, A.w * s, A.h * s);
    g.drawImage(fog(A), x, y, A.w * s, A.h * s);
    g.imageSmoothingEnabled = true;
    g.restore();
    const isz = clamp(s * 1.1, 14, 26);
    for (let ty = 0; ty < A.h; ty++) for (let tx = 0; tx < A.w; tx++) {
      const c = A.cells[ty * A.w + tx]; if (!c || !c.o || !MM.isSeen(A, tx, ty)) continue;
      if (c.o.t === 'up') emoji(g, '⬆️', x + (tx + .5) * s, y + (ty + .5) * s, isz);
      if (c.o.t === 'ladder') emoji(g, '🪜', x + (tx + .5) * s, y + (ty + .5) * s, isz);
      if (c.o.t === 'treasure') emoji(g, '🎁', x + (tx + .5) * s, y + (ty + .5) * s, isz);
    }
    drawPlayers(g, A, x, y, s, f.id, true);
  }
})();
