/*
 * Rainbow Rally: in-race HUD (plain DOM on top of the 3D canvas, styled by style.css + the shared UI kit).
 * One .hv box per player view: item slot + lap (top outer corner), position (bottom outer corner),
 * key hints, name tags over the other cars and little floating messages. Plus the minimap and,
 * with 3 players, a standings board in the empty 4th corner.
 */
const D = window.RACE_DATA, T = D.tuning;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
const suffix = n => ord(n).slice(String(n).length);
const ic = n => window.UIKit ? UIKit.icon(n) : '';
const ITEM_ICON = { turbo: 'turbo', bubble: 'bubble', banana: 'banana', star: 'star' };
const ITEM_COLOR = { turbo: '#ff8a3d', bubble: '#3fb6ff', banana: '#ffcc3d', star: '#ffd84d' };
const ITEM_TIME = { turbo: T.turboTime, bubble: T.bubbleTime, star: T.starTime, banana: 1.2 };

let root = null, hv = [], mapEl = null, mapCv = null, mapBg = null, mapXf = null, board = null, seams = null;
const floats = [];          // {id, text, color, t, life}
const itemState = {};       // carId -> {item, t (since got), roll}

export function mount(el) {
  root = el;
  root.innerHTML = `<div class="hud-seams"></div><div class="hud-map uk-panel"><canvas></canvas></div><div class="hud-board uk-panel" hidden></div>`;
  seams = root.querySelector('.hud-seams');
  mapEl = root.querySelector('.hud-map'); mapCv = mapEl.querySelector('canvas');
  board = root.querySelector('.hud-board');
}
export function reset() { floats.length = 0; for (const k in itemState) delete itemState[k]; for (const k in meterFx) delete meterFx[k]; hv.forEach(h => h.el.remove()); hv = []; layoutKey = ''; }

// ------------------------------------------------------------------ layout
let layoutKey = '';
export function layout(R, views, W, H, blank) {
  const key = views.map(v => `${v.car.id}:${v.x},${v.y},${v.w},${v.h}`).join('|') + R.def.id;
  if (key === layoutKey) return;
  layoutKey = key;
  hv.forEach(h => h.el.remove()); hv = [];
  const n = views.length;
  views.forEach((v, i) => {
    const el = document.createElement('div');
    const outerRight = n > 1 && v.x + v.w / 2 > W / 2;
    el.className = 'hv' + (outerRight ? ' right' : '') + (n > 1 ? ' split' : '') + (n > 2 ? ' quad' : '');
    Object.assign(el.style, { left: v.x + 'px', top: v.y + 'px', width: v.w + 'px', height: v.h + 'px' });
    const s = clamp(Math.min(v.h / 620, v.w / 900), .55, 1.25);
    el.style.setProperty('--s', s.toFixed(3));
    el.innerHTML = `
      <div class="hv-top">
        <div class="hv-item"><div class="slot"><span class="ic"></span><svg class="ring" viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/></svg></div><span class="lbl"></span></div>
        <div class="hv-lap"><span class="cap">Lap</span><b class="n">1</b><span class="of">/ ${R.laps}</span><div class="bar">${Array.from({ length: R.laps }, () => '<i></i>').join('')}</div></div>
      </div>
      <div class="hv-msg"></div>
      <div class="hv-bottom">
        <div class="hv-keys"></div>
        <div class="hv-boost" style="--e:0">
          <span class="bz-ic">${ic('turbo')}</span>
          <span class="bz-bar"><i class="bz-fill"></i><i class="bz-ticks"></i><i class="bz-glint"></i><b class="bz-txt">Boost</b></span>
          <span class="bz-key"></span>
        </div>
        <div class="hv-pos"><span class="uk-badge av" style="--c:${v.car.color}">${v.car.avatar}</span><b class="n">1</b><sup class="sx">st</sup><span class="of"></span></div>
      </div>
      <div class="hv-tags"></div>`;
    root.appendChild(el);
    hv.push({ el, car: v.car, view: v, q: sel => el.querySelector(sel), tags: [], fl: [], last: {} });
  });
  // seams between split views
  seams.innerHTML = '';
  if (n === 2 && views[1].x > 0) seams.innerHTML = `<i style="left:${W / 2 - 2}px;top:0;width:4px;height:${H}px"></i>`;
  else if (n === 2) seams.innerHTML = `<i style="left:0;top:${H / 2 - 2}px;width:${W}px;height:4px"></i>`;
  else if (n > 2) seams.innerHTML = `<i style="left:${W / 2 - 2}px;top:0;width:4px;height:${H}px"></i><i style="left:0;top:${H / 2 - 2}px;width:${W}px;height:4px"></i>`;
  // minimap: top-right (1 view), top-centre on the seam (2 side by side), right-middle (2 stacked), centre (3-4)
  const tr = R.track, bw = tr.maxX - tr.minX - 600, bh = tr.maxY - tr.minY - 600;
  let mw = clamp(Math.min(W, H * 1.6) * (n <= 1 ? .2 : .16), 130, 290), mh = mw * bh / bw;
  if (mh > mw * 1.05) { mh = mw * 1.05; mw = mh * bw / bh; }
  let mx, my;
  const top = $('hudTop'), topH = 58;
  if (n <= 1) { mx = W - mw - 18; my = 18; top.style.top = '14px'; }
  else if (n === 2 && W >= H) { mx = (W - mw) / 2; my = topH + 6; top.style.top = '10px'; }
  else if (n === 2) { mx = W - mw - 18; my = (H - mh) / 2; top.style.top = '10px'; }
  else { mx = (W - mw) / 2; my = (H - mh) / 2; top.style.top = '10px'; }
  Object.assign(mapEl.style, { left: mx - 8 + 'px', top: my - 8 + 'px', width: mw + 16 + 'px', height: mh + 16 + 'px' });
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  mapCv.width = Math.round(mw * dpr); mapCv.height = Math.round(mh * dpr);
  mapCv.style.width = mw + 'px'; mapCv.style.height = mh + 'px';
  drawMapBg(tr, mw, mh, dpr);
  board.hidden = !blank;
  if (blank) {
    const avail = blank.h - mh / 2 - 64;   // every racer gets a row: the text size follows the room there is
    Object.assign(board.style, { left: blank.x + 24 + 'px', top: blank.y + mh / 2 + 40 + 'px', width: blank.w - 48 + 'px', maxHeight: avail + 'px',
      fontSize: clamp(avail / (R.cars.length + 1.6) / 2.25, 10, 17).toFixed(1) + 'px' });
  }
}

function drawMapBg(tr, w, h, dpr) {
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  const bx = tr.minX + 300, by = tr.minY + 300, bw = tr.maxX - tr.minX - 600, bh = tr.maxY - tr.minY - 600;
  const s = Math.min(w / bw, h / bh), ox = (w - bw * s) / 2 - bx * s, oy = (h - bh * s) / 2 - by * s;
  mapXf = { s, ox, oy };
  g.scale(dpr, dpr); g.translate(ox, oy); g.scale(s, s);
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); for (let i = 0; i < tr.N; i += 2) i ? g.lineTo(tr.X[i], tr.Y[i]) : g.moveTo(tr.X[i], tr.Y[i]); g.closePath();
  g.strokeStyle = 'rgba(0,0,10,.55)'; g.lineWidth = tr.hw * 2 + 150; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = tr.hw * 2 + 50; g.stroke();
  g.strokeStyle = '#3a4270'; g.lineWidth = tr.hw * 2 - 20; g.stroke();
  const p = { x: tr.X[0], y: tr.Y[0], tx: tr.TX[0], ty: tr.TY[0] };
  g.strokeStyle = '#ffcc3d'; g.lineWidth = 60; g.lineCap = 'butt'; g.beginPath();
  g.moveTo(p.x + p.ty * (tr.hw + 50), p.y - p.tx * (tr.hw + 50)); g.lineTo(p.x - p.ty * (tr.hw + 50), p.y + p.tx * (tr.hw + 50)); g.stroke();
  mapBg = c;
}

// ------------------------------------------------------------------ events from the race
// own: only shown in that player's own view (e.g. the name of a camera they switched to)
export function float(id, text, color, own) {
  // a row of coins becomes one counter ("+3 coins") instead of a tower of "+1 coin"
  const m = /^\+(\d+) coins?$/.exec(text);
  if (m) {
    const f = floats.find(f => f.id === id && f.coins && f.t < 1.1);
    if (f) { f.coins += +m[1]; f.text = `+${f.coins} coins`; f.t = Math.min(f.t, .15); return; }
    floats.push({ id, text, color, t: 0, life: 1.6, coins: +m[1] }); return;
  }
  if (own) for (let i = floats.length - 1; i >= 0; i--) if (floats[i].id === id && floats[i].own) floats.splice(i, 1);   // only the newest view name
  floats.push({ id, text, color, t: 0, life: own ? 1.3 : 1.8, own: !!own });
}
export function itemGot(id, item) { itemState[id] = { item, t: 0 }; }
// boost meter moments: the meter just filled up, a boost just fired, a press before the meter was full
const meterFx = {};         // carId -> {ready, boosted, nope} (performance.now() of the moment)
const mark = (id, k) => { (meterFx[id] || (meterFx[id] = {}))[k] = performance.now(); };
export function ready(id) { mark(id, 'ready'); }
export function boosted(id) { mark(id, 'boosted'); }
export function nope(id) { mark(id, 'nope'); }

// ------------------------------------------------------------------ per frame
const keyHint = (lp, c) => {
  const L = lp.layouts.map(i => D.controls[i]), k = n => L.map(l => l.show[n]);
  const kb = arr => arr.map(x => `<span class="uk-kbd">${esc(x)}</span>`).join('');
  return `<span class="grp">${kb(k('left'))}${kb(k('right'))}<em>steer</em></span>` +
    (c.autoGas ? `<span class="grp">${kb(k('down'))}<em>brake</em></span>` : `<span class="grp">${kb(k('up'))}<em>gas</em></span><span class="grp">${kb(k('down'))}<em>brake</em></span>`) +
    (L.some(l => l.mouse) ? '<span class="grp"><em>or 🖱️</em></span>' : '') +
    (L.some(l => l.show.cam) ? `<span class="grp">${kb(k('cam'))}<em>view</em></span><span class="grp">${kb(k('back'))}<em>look back</em></span>` : '');
};
const boostKeys = lp => {
  const L = lp.layouts.map(i => D.controls[i]);
  return L.map(l => `<span class="uk-kbd">${esc(l.show.boost || '')}</span>`).join('') + (L.some(l => l.mouse) ? '<span class="bz-or">🖱️</span>' : '');
};
const BOOST_TIME = (T.boostMeter && T.boostMeter.boostTime) || 2;
function drawMeter(h, c, lp, dt) {
  const el = h.q('.hv-boost'), fx = meterFx[c.id] || {}, now = performance.now();
  // the shown level glides towards the real one (online it arrives ~20 times a second)
  const real = clamp(c.energy || 0, 0, 1), full = real >= 1;
  h.e = h.e == null ? real : real < h.e - .3 ? real : h.e + (real - h.e) * (1 - Math.exp(-10 * dt));
  if (full) h.e = 1;
  // while boosting the bar drains with the boost time that is left
  const boosting = !!(c.nitro > 0);
  if (boosting && !h.wasBoost) h.bt = 0;
  h.wasBoost = boosting;
  if (boosting) h.bt = (h.bt || 0) + dt;
  const show = boosting ? clamp(1 - (h.bt || 0) / BOOST_TIME, 0, 1) : h.e;
  if (h.last.e !== show.toFixed(3)) { h.last.e = show.toFixed(3); el.style.setProperty('--e', h.last.e); }
  const state = boosting ? 'active' : full ? 'ready' : '';
  if (h.last.bs !== state) {
    h.last.bs = state;
    el.classList.toggle('ready', state === 'ready'); el.classList.toggle('active', state === 'active');
    setText(h, 'btxt', h.q('.bz-txt'), state === 'active' ? 'Zoom!' : state === 'ready' ? 'Ready!' : 'Boost');
  }
  // one-off animations: pop when it fills, burst when it fires, wiggle on an early press
  for (const k of ['ready', 'boosted', 'nope']) {
    if (fx[k] && fx[k] !== h.last['fx' + k]) {
      h.last['fx' + k] = fx[k];
      el.classList.remove('fx-' + k); void el.offsetWidth; el.classList.add('fx-' + k);
    }
    if (fx[k] && now - fx[k] > 900) el.classList.remove('fx-' + k);
  }
  setHtml(h, 'bkeys', h.q('.bz-key'), lp && !c.finished ? boostKeys(lp) : '');
  el.classList.toggle('done', !!c.finished);
}
const setText = (h, key, el, v) => { if (h.last[key] !== v) { h.last[key] = v; el.textContent = v; } };
const setHtml = (h, key, el, v) => { if (h.last[key] !== v) { h.last[key] = v; el.innerHTML = v; } };

export function update(R, views, localPlayers, dt, project) {
  if (!root) return;
  for (const f of floats) f.t += dt;
  for (let i = floats.length - 1; i >= 0; i--) if (floats[i].t > floats[i].life) floats.splice(i, 1);
  for (const id in itemState) itemState[id].t += dt;
  const n = R.cars.length;
  hv.forEach((h, vi) => {
    const c = h.car, v = views[vi]; if (!v) return;
    const place = c.finished ? c.place : c.pos;
    setText(h, 'pos', h.q('.hv-pos .n'), String(place));
    setText(h, 'sx', h.q('.hv-pos .sx'), suffix(place));
    setText(h, 'of', h.q('.hv-pos .of'), n > 1 ? `/${n}` : '');
    h.q('.hv-pos').classList.toggle('first', place === 1 && n > 1);
    const lap = c.finished ? R.laps : clamp(c.lapsDone + 1, 1, R.laps);
    setText(h, 'lap', h.q('.hv-lap .n'), String(lap));
    const bars = h.q('.hv-lap .bar').children;
    for (let i = 0; i < bars.length; i++) bars[i].className = i < c.lapsDone || c.finished ? 'done' : i === c.lapsDone ? 'now' : '';
    h.q('.hv-lap').classList.toggle('final', lap === R.laps && R.laps > 1 && !c.finished);
    // item slot
    const it = itemState[c.id];
    const slot = h.q('.hv-item');
    let icon = '', label = '', frac = 0, colr = '';
    if (it) {
      const dur = ITEM_TIME[it.item] || 1;
      if (it.t < .55) { const names = Object.keys(ITEM_ICON); const k = names[Math.floor(it.t * 18) % names.length]; icon = ic(ITEM_ICON[k]); colr = ITEM_COLOR[k]; frac = 1; label = ''; }
      else if (it.t < .55 + dur) { icon = ic(ITEM_ICON[it.item]); colr = ITEM_COLOR[it.item]; frac = 1 - (it.t - .55) / dur; const def = D.items.find(x => x.id === it.item); label = def ? def.text : ''; }
      else delete itemState[c.id];
    }
    setHtml(h, 'icon', slot.querySelector('.ic'), icon);
    setText(h, 'ilbl', slot.querySelector('.lbl'), label);
    slot.classList.toggle('has', !!icon);
    if (colr) slot.style.setProperty('--ic', colr);
    slot.querySelector('.ring circle').style.strokeDashoffset = String(119.4 * (1 - frac));
    // centre message
    let msg = '', cls = '';
    if (c.wrongT > 1.2 && !c.finished && R.phase === 'race') { msg = '↩ Turn around!'; cls = 'warn'; }
    else if (c.finished && R.phase !== 'done') { msg = `${ord(c.place)} place!`; cls = 'good'; }
    const m = h.q('.hv-msg'); setText(h, 'msg', m, msg); m.className = 'hv-msg ' + cls + (msg ? ' on' : '');
    // key hints: visible during the countdown and the first seconds, then soft
    const lp = localPlayers.find(l => l.id === c.id);
    const kh = h.q('.hv-keys');
    if (lp && !c.finished && R.phase !== 'done') setHtml(h, 'keys', kh, keyHint(lp, c)); else setHtml(h, 'keys', kh, '');
    kh.classList.toggle('soft', R.phase === 'race' && R.t > 8);
    drawMeter(h, c, lp, dt);
    // name tags for the other cars + floating messages
    drawTags(h, vi, v, R, project);
  });
  drawMap(R, views);
  if (!board.hidden) drawBoard(R);
}

function pool(h, list, cls) {
  return i => {
    let el = list[i];
    if (!el) { el = document.createElement('div'); el.className = cls; h.q('.hv-tags').appendChild(el); list[i] = el; }
    return el;
  };
}
function drawTags(h, vi, v, R, project) {
  const getTag = pool(h, h.tags, 'tag'), getFl = pool(h, h.fl, 'fl');
  let nt = 0, nf = 0;
  // nearest cars first; a tag that would sit on top of a nearer one shrinks to just the avatar
  const kv = clamp(v.h / 620, .72, 1), placed = [], cand = [];
  const own = project(vi, v, h.car.x, h.car.y, 40), ownD = own ? own.dist : 0;
  for (const c of R.cars) {
    if (c === h.car) continue;
    const p = project(vi, v, c.x, c.y, 40);
    // no tags on cars beside or behind your own: they'd sit right on top of your kart
    if (!p || p.dist < ownD + 25 || p.dist > 1500 || p.x < v.x - 60 || p.x > v.x + v.w + 60 || p.y < v.y || p.y > v.y + v.h) continue;
    cand.push({ c, p });
  }
  cand.sort((a, b) => a.p.dist - b.p.dist);
  cand.forEach(({ c, p }, order) => {
    const el = getTag(nt++);
    const k = clamp(380 / p.dist, .55, 1) * kv;
    let w = (34 + c.name.length * 8.6 + (c.finished ? 18 : 0)) * k, hh = 30 * k;
    let x = p.x - v.x, y = p.y - v.y;
    const hit = r => placed.some(q => Math.abs(q.x - r.x) < (q.w + r.w) / 2 - 4 && Math.abs(q.y - r.y) < (q.h + r.h) / 2 - 2);
    let mini = hit({ x, y, w, h: hh });
    if (mini) w = 30 * k;
    x = clamp(x, w / 2 + 6, v.w - w / 2 - 6);
    placed.push({ x, y, w, h: hh });
    const html = `<span class="av">${c.avatar}</span><span class="nm">${esc(c.name)}${c.finished ? ' 🏁' : ''}</span>`;
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.classList.toggle('mini', mini);
    el.style.setProperty('--c', c.color);
    el.style.zIndex = String(100 - order);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`;
    el.style.opacity = String(clamp((1500 - p.dist) / 400, 0, 1));
    el.style.display = '';
  });
  for (let i = nt; i < h.tags.length; i++) h.tags[i].style.display = 'none';
  // newest messages sit lowest; a message that would cover another one (even of another car) moves up
  const placedF = placed.slice();   // floats also keep clear of the name tags
  for (let fi = floats.length - 1; fi >= 0; fi--) {
    const f = floats[fi];
    const c = R.cars.find(x => x.id === f.id); if (!c || (f.own && c !== h.car)) continue;
    const p = project(vi, v, c.x, c.y, 34);
    if (!p || p.dist > 1300) continue;
    const el = getFl(nf++);
    if (el._t !== f.text) { el._t = f.text; el.textContent = f.text; }
    const k = f.t / f.life, pop = Math.min(1, f.t * 7);
    const sc = clamp(320 / p.dist, .6, 1.15) * (.6 + .4 * pop) * (c === h.car ? 1.15 : 1) * kv;
    const w = f.text.length * 13 * sc, hh = 30 * sc;
    const x = clamp(p.x - v.x, w / 2 + 6, v.w - w / 2 - 6);
    let y = p.y - v.y - 28 - k * 46;
    for (let guard = 0; guard < 8; guard++) {
      const hit = placedF.find(q => Math.abs(q.x - x) < (q.w + w) / 2 && y > q.y - q.h && y - hh < q.y);
      if (!hit) break;
      y = hit.y - hit.h - 2;
    }
    placedF.push({ x, y, w, h: hh });
    el.style.setProperty('--c', f.color);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
    el.style.opacity = String(1 - Math.max(0, k - .7) / .3);
    el.style.display = '';
  }
  for (let i = nf; i < h.fl.length; i++) h.fl[i].style.display = 'none';
}

function drawMap(R, views) {
  if (!mapBg || !mapXf) return;
  const g = mapCv.getContext('2d'), w = mapCv.width, hh = mapCv.height, dpr = w / parseFloat(mapCv.style.width);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, hh); g.drawImage(mapBg, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const local = views.map(v => v.car), rankOf = c => local.includes(c) ? 2 : c.human ? 1 : 0;
  const u = clamp(parseFloat(mapCv.style.width) / 40, 3.5, 7);
  for (const c of R.cars.slice().sort((a, b) => rankOf(a) - rankOf(b))) {
    const x = mapXf.ox + c.x * mapXf.s, y = mapXf.oy + c.y * mapXf.s, rr = u * [1, 1.15, 1.45][rankOf(c)];
    if (rankOf(c) === 2) { g.beginPath(); g.arc(x, y, rr + 5 + Math.sin(performance.now() / 180) * 1.5, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.28)'; g.fill(); }
    g.beginPath(); g.arc(x, y, rr + 2, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fillStyle = c.color; g.fill();
  }
}

function drawBoard(R) {
  const cars = R.cars.slice().sort((a, b) => (a.finished ? a.place : a.pos) - (b.finished ? b.place : b.pos));
  const html = `<h4>${esc(R.def.name)}</h4>` + cars.map(c => `<div class="row" style="--c:${c.color}"><b>${ord(c.finished ? c.place : c.pos)}</b><span class="uk-badge" style="--c:${c.color}">${c.avatar}</span><span class="nm">${esc(c.name)}</span>${c.finished ? '<span class="fin">🏁</span>' : ''}</div>`).join('');
  if (board._h !== html) { board._h = html; board.innerHTML = html; }
}
