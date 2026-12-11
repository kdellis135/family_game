/*
 * PUDDLEWICK FARM: menus, dialogs and the HUD (HTML on top of the canvas).
 * Every local player has their own viewport box with a hotbar, and their own menus that open inside it.
 * Menus work with the mouse, or with that player's keys: move = choose, USE = press, TALK = back, CYCLE = next tab.
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E, SP = PF.SP, C = PF.CONFIG;
  const UI = PF.UI = {};
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  UI.esc = esc;
  const money = n => '💰 ' + Math.floor(n).toLocaleString();
  const icon = (id, cls = '') => `<img class="ic ${cls}" src="${SP.iconURL(id)}" alt="">`;
  const toolIcon = (t, l) => `<img class="ic" src="${SP.toolURL(t, l)}" alt="">`;
  const hearts = (n, max = C.maxHearts) => `<span class="hearts">${'❤️'.repeat(Math.floor(n))}${n % 1 >= .5 ? '💗' : ''}${'🤍'.repeat(Math.max(0, max - Math.floor(n) - (n % 1 >= .5 ? 1 : 0)))}</span>`;
  UI.icon = icon;
  let act = () => {};      // set by main: act(lp, action)
  UI.setAct = fn => { act = fn; };

  // ================================================================== VIEWPORT BOXES
  UI.buildViewports = function (locals) {
    const box = $('vps'); box.innerHTML = '';
    locals.forEach(lp => {
      const el = document.createElement('div');
      el.className = 'vp';
      el.innerHTML = `
        <div class="vp-top"><span class="vp-chip"></span><span class="vp-area"></span>
          <button type="button" class="hud-chip mm-chip" data-hud="map"></button>
        </div>
        <div class="vp-tasks">
          <button type="button" class="tk-head" data-hud="tasks"><span class="tk-ic">📝</span><b>Tasks</b><span class="tk-n"></span><kbd>T</kbd><i class="chev"></i></button>
          <div class="tk-body"><div class="tk-in"></div></div>
          <div class="tk-peek" aria-live="polite"></div>
        </div>
        <div class="vp-banner"></div>
        <div class="vp-lane"><button type="button" class="hud-chip tip-chip" data-hud="tip" title="Show the tip (G)" hidden><span class="hc-ic">💡</span>Tip<kbd>G</kbd><i class="chev"></i></button><div class="vp-coach fold"><div class="coach-txt"></div><button type="button" class="coach-x" data-hud="tip" title="Fold the tip away (G)"><kbd>G</kbd><i class="chev up"></i></button></div></div>
        <div class="vp-bottom">
          <div class="vp-tip" aria-live="polite"></div>
          <div class="hb-strip">
            <div class="hotbar"></div>
            <div class="energy" title="Energy"><span>⚡</span><div class="en-bar"><div class="energy-fill"></div></div></div>
            <span class="hb-next" title="Next item"></span>
          </div>
        </div>
        <div class="vp-menu" hidden></div>`;
      box.appendChild(el);
      lp.el = el;
      lp.ui = { chip: el.querySelector('.vp-chip'), area: el.querySelector('.vp-area'), banner: el.querySelector('.vp-banner'), tip: el.querySelector('.vp-tip'), coach: el.querySelector('.vp-coach'), bottom: el.querySelector('.vp-bottom'),
        energy: el.querySelector('.energy-fill'), hot: el.querySelector('.hotbar'), next: el.querySelector('.hb-next'), menu: el.querySelector('.vp-menu'), cache: {},
        top: el.querySelector('.vp-top'), mm: el.querySelector('.mm-chip'), tipChip: el.querySelector('.tip-chip'), coachTxt: el.querySelector('.coach-txt'), lane: el.querySelector('.vp-lane'),
        tasks: el.querySelector('.vp-tasks'), tkN: el.querySelector('.tk-n'), tkIn: el.querySelector('.tk-in'), peek: el.querySelector('.tk-peek') };
      lp.tipOpen = true; lp.tipT = 0; lp.tipUses = 0;
      // the fold / unfold buttons of the HUD panels
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-hud]'); if (!b) return;
        e.preventDefault(); b.blur();
        UI.hudToggle(lp, b.dataset.hud); FX.play('click');
      });
      lp.ui.hot.addEventListener('mousedown', e => {
        const s = e.target.closest('[data-slot]'); if (!s) return;
        e.preventDefault(); e.stopPropagation();
        lp.sel = +s.dataset.slot; UI.flashName(lp);
      });
      // hovering a hotbar slot shows what it is (the selected slot is always shown)
      lp.ui.hot.addEventListener('mouseover', e => { const s = e.target.closest('[data-slot]'); const i = s ? +s.dataset.slot : null; if (i !== lp.hoverSlot) { lp.hoverSlot = i; lp.hoverT = performance.now(); } });
      lp.ui.hot.addEventListener('mouseleave', () => { lp.hoverSlot = null; });
      // menu tooltips for item slots / cards
      lp.ui.menu.addEventListener('mouseover', e => { lp.tipMouse = [e.clientX, e.clientY]; const t = e.target.closest('[data-tip]'); if (t) menuTip(lp, t); else if (!lp.menu || !focusedTip(lp)) hideTip(lp); });
      lp.ui.menu.addEventListener('mouseleave', () => { lp.tipMouse = null; if (lp.menu) { const t = focusedTip(lp); if (t) menuTip(lp, t); else hideTip(lp); } });
      lp.ui.menu.addEventListener('click', e => {
        const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
        e.stopPropagation();
        const list = [...lp.ui.menu.querySelectorAll('[data-nav]')];
        const i = list.indexOf(b); if (i >= 0) lp.menu.focus = i;
        press(lp, b);
      });
      lp.ui.menu.addEventListener('mousedown', e => e.stopPropagation());
    });
    const info = document.createElement('div'); info.className = 'vp info-cell'; info.hidden = true; info.id = 'infoCell';
    box.appendChild(info);
  };
  UI.placeViewports = function (locals, rects, infoRect) {
    locals.forEach((lp, i) => {
      const r = rects[i], s = lp.el.style; s.left = r.x + 'px'; s.top = r.y + 'px'; s.width = r.w + 'px'; s.height = r.h + 'px'; lp.el.classList.toggle('small', r.w < 700 || r.h < 450);
      // split screen: the shared clock bar sits across the top views, so their corner panels start below it
      lp.topPad = locals.length > 1 && r.y === 0 ? 52 : 8;
      s.setProperty('--top', lp.topPad + 'px');
      lp.el.classList.toggle('no-tasks', !!infoRect);      // 3 players: the free quarter shows the full task list
      lp.ui.cache.hud = null;
    });
    const info = $('infoCell');
    if (infoRect) { info.hidden = false; Object.assign(info.style, { left: infoRect.x + 'px', top: infoRect.y + 'px', width: infoRect.w + 'px', height: infoRect.h + 'px' }); }
    else info.hidden = true;
    document.body.classList.toggle('split', locals.length > 1);
  };

  function setHTML(lp, key, el, html) { if (lp.ui.cache[key] !== html) { lp.ui.cache[key] = html; el.innerHTML = html; } }
  UI.keyText = function (lp) {
    const L = lp.layouts.map(i => PF.CONTROLS[i].show);
    const j = k => L.map(l => l[k]).join(' / ');
    let s = `<span><kbd>${j('move')}</kbd> walk</span><span><kbd>${j('use')}</kbd> use</span><span><kbd>${j('talk')}</kbd> talk</span><span><kbd>${j('cycle')}</kbd> next item</span><span><kbd>${lp.mouse ? 'M' : j('map')}</kbd> map</span>`;
    if (lp.mouse) s += `<span>🖱️ click use · right-click talk · wheel / 1-0 items</span>`;
    return s;
  };
  UI.updateViewport = function (lp) {
    const f = E.farmerById(lp.fid); if (!f) return;
    const A = E.area(f.area);
    setHTML(lp, 'chip', lp.ui.chip, `<span class="av" style="background:${f.color}">${f.avatar}</span>${esc(f.name)}${f.hat ? ' ' + (PF.ITEMS[f.hat] || {}).icon : ''}`);
    lp.ui.chip.style.borderColor = f.color;
    setHTML(lp, 'area', lp.ui.area, A ? `${A.def.icon || ''} ${esc(A.def.name)}` : '');
    const max = E.maxEnergy();
    const pct = Math.round(f.energy / max * 100);
    if (lp.ui.cache.en !== pct) { lp.ui.cache.en = pct; lp.ui.energy.style.height = pct + '%'; const en = lp.ui.energy.closest('.energy'); en.classList.toggle('low', pct < 20); en.title = `Energy ${Math.round(f.energy)} / ${max}`; }
    // the hotbar: one slim strip (the tool the toolbelt will use shows in the farmer's hand and in the tile label)
    let hb = '';
    for (let i = 0; i < C.hotbar; i++) {
      const st = f.inv[i], sel = i === lp.sel;
      hb += `<div class="slot${sel ? ' sel' : ''}${i === lp.hoverSlot && !sel ? ' hov' : ''}" data-slot="${i}" style="${sel ? `--pc:${f.color}` : ''}">${st ? icon(st.id) + (st.n > 1 ? `<b>${st.n}</b>` : '') : ''}${lp.mouse && i < 10 ? `<i>${(i + 1) % 10}</i>` : ''}</div>`;
    }
    setHTML(lp, 'hot', lp.ui.hot, hb);
    setHTML(lp, 'next', lp.ui.next, lp.mouse ? '' : `<kbd>${esc(L0(lp, 'cycle'))}</kbd>`);
    lp.ui.next.hidden = !!lp.mouse;
    updateTip(lp, f);
    // first-time help (a slim pill near the top, so the bottom of the view stays clear)
    const left = PF.coachLeft ? PF.coachLeft() : 0;
    const coach = left > 0 && !lp.menu ? coachHTML(lp, f) : '';
    setHTML(lp, 'coach', lp.ui.coachTxt, coach);
    updatePanels(lp, A, !!coach);
    // how much room the bottom HUD takes (so labels on the map never hide under it)
    const now = performance.now();
    if (!lp.bpT || now - lp.bpT > 500) { lp.bpT = now; const r = lp.ui.bottom.getBoundingClientRect(); if (r.height) lp.bottomPad = r.height + 16; const hr = lp.ui.hot.getBoundingClientRect(); if (hr.height) lp.hotbarPad = r.bottom - hr.top + 30; }
    // while the item label floats above the hotbar, tile labels keep clear of it too (the camera does not move for it)
    const tipOn = lp.ui.tip.classList.contains('on');
    if (tipOn !== lp.tipWasOn || (tipOn && lp.ui.cache.tipPadKey !== lp.ui.cache.tip)) {
      lp.tipWasOn = tipOn; lp.ui.cache.tipPadKey = lp.ui.cache.tip;
      lp.labelPad = tipOn ? lp.ui.bottom.getBoundingClientRect().bottom - lp.ui.tip.getBoundingClientRect().top + 12 : null;
    }
  };
  const L0 = (lp, k) => PF.CONTROLS[lp.layouts[0]].show[k];
  // a small label that floats just above a hotbar slot: the item's name (and one line of what it does)
  // when you pick a slot, or a little more while the mouse rests on one. It fades out by itself.
  const TIP_SEL = 2.2, TIP_HOVER = 4500;
  function updateTip(lp, f) {
    const now = performance.now(), small = lp.el.classList.contains('small');
    let i = null, hover = false;
    if (lp.hoverSlot != null && now - (lp.hoverT || 0) < TIP_HOVER) { i = lp.hoverSlot; hover = true; }
    else if (lp.nameT > 0) i = lp.sel;
    const show = i != null && !lp.menu;
    lp.ui.tip.classList.toggle('on', show);
    if (!show) return;
    const st = f.inv[i];
    let html;
    if (!st) html = `<b>Empty slot</b><small>${i === 0 ? 'Your 🧰 toolbelt lives here' : 'Pick things up to fill it'}</small>`;
    else {
      const o = PF.Info.item(st);
      const lines = st.id === 'toolbelt' ? ['Picks the right tool by itself'] : o.uses.slice(0, 1);
      if (hover && lp.mouse && i !== lp.sel && !small) lines.push('🖱️ Click to hold it');
      html = `<b>${esc(o.name)}${o.n > 1 ? ` <span class="tip-n">×${o.n}</span>` : ''}</b>${lines.map(l => `<small>${esc(l)}</small>`).join('')}`;
    }
    const key = i + '|' + html;
    if (lp.ui.cache.tip === key) return;
    lp.ui.cache.tip = key;
    lp.ui.tip.innerHTML = html;
    lp.ui.tip.style.setProperty('--pc', f.color);
    // centre it over the slot, kept inside the player's own view
    const slot = lp.ui.hot.children[i]; if (!slot) return;
    const box = lp.ui.bottom.getBoundingClientRect(), vr = lp.el.getBoundingClientRect(), sr = slot.getBoundingClientRect(), tw = lp.ui.tip.offsetWidth;
    let x = sr.left + sr.width / 2 - tw / 2;
    x = Math.max(vr.left + 6, Math.min(vr.right - tw - 6, x));
    lp.ui.tip.style.left = (x - box.left) + 'px';
    lp.ui.tip.style.setProperty('--ax', (sr.left + sr.width / 2 - x) + 'px');
  }
  function coachHTML(lp, f) {
    const T = lp.tile, u = lp.use, K = k => esc(L0(lp, k));
    let main = null;
    if (u && u.ok && u.verb) main = `👉 Press <kbd>${K('use')}</kbd>${lp.mouse ? ' (or click)' : ''} to <b>${esc(u.verb.charAt(0).toLowerCase() + u.verb.slice(1))}</b>!`;
    else if (T && T.talk) main = `👉 Press <kbd>${K('talk')}</kbd>${lp.mouse ? ' (or right-click)' : ''}: <b>${esc(T.talk)}</b>`;
    else if (T && T.switchTo) main = `👉 Press <kbd>${lp.mouse ? '1' : K('cycle')}</kbd> to pick your 🧰 toolbelt`;
    const short = lp.el.classList.contains('small') || lp.coachTight;
    if (!main) main = short ? '👋 Walk up to grass 🌱, a tree 🌳 or a rock 🪨!' : '👋 Walk up to grass 🌱, a tree 🌳 or a rock 🪨 and read the box that pops up!';
    return short ? main : `${main}<small>Your 🧰 toolbelt (slot 1) picks the right tool by itself · <kbd>${lp.mouse ? 'M' : K('map')}</kbd> map</small>`;
  }
  // ================================================================== COLLAPSIBLE HUD PANELS
  // Each big HUD panel folds into a small chip: click its header, or press its key (for everyone at this computer).
  //   T  tasks    top-right. Folded by default; a small note pops out of it when a task is done or a new one arrives.
  //   N  minimap  top-left. Open in big views, folded in small split-screen views (3-4 players).
  //   G  tip      the "press E to ..." helper card. It folds itself away after a while or once you have done it.
  // Each player's choices are saved (by name, separately for big and small views) on this computer.
  const HUD_STORE = 'puddlewickFarm.hud.v1';
  UI.HUD_KEYS = { KeyT: 'tasks', KeyN: 'map', KeyG: 'tip' };
  const HUD_DEFAULT = { b: { tasks: 0, map: 1 }, s: { tasks: 0, map: 0 } };
  let hudStore = {};
  try { hudStore = JSON.parse(localStorage.getItem(HUD_STORE) || '{}') || {}; } catch (e) { hudStore = {}; }
  const hudSize = lp => (lp.el.classList.contains('small') ? 's' : 'b');
  const hudWho = lp => { const f = E.farmerById(lp.fid); return (f && f.name) || String(lp.pid || 'p'); };
  function hudOpen(lp, panel) {
    if (panel === 'tip') return lp.tipOpen;
    const sz = hudSize(lp), st = hudStore[hudWho(lp)], v = st && st[sz] ? st[sz][panel] : undefined;
    return v == null ? !!HUD_DEFAULT[sz][panel] : !!v;
  }
  function hudSet(lp, panel, on) {
    if (panel === 'tip') { lp.tipOpen = on; lp.tipT = 0; lp.tipUses = lp.didUse || 0; }
    else {
      const who = hudWho(lp), sz = hudSize(lp);
      const st = hudStore[who] || (hudStore[who] = {}); (st[sz] || (st[sz] = {}))[panel] = on ? 1 : 0;
      try { localStorage.setItem(HUD_STORE, JSON.stringify(hudStore)); } catch (e) { /* ignore */ }
      if (panel === 'tasks' && on) hidePeek(lp);
    }
    lp.ui.cache.hud = null;
    const f = E.farmerById(lp.fid); if (f) updatePanels(lp, E.area(f.area), !!lp.ui.cache.coach);
  }
  UI.hudOpen = hudOpen;
  UI.hudToggle = (lp, panel) => hudSet(lp, panel, !hudOpen(lp, panel));
  // a key press: if the panel is open in any view, fold it everywhere; otherwise open it everywhere
  UI.hudKey = function (locals, panel) {
    const shown = locals.filter(lp => panel !== 'tip' || lp.ui.cache.coach);
    if (!shown.length) return false;
    const anyOpen = shown.some(lp => hudOpen(lp, panel));
    shown.forEach(lp => hudSet(lp, panel, !anyOpen));
    return true;
  };
  const TIP_FOLD_S = 25, TIP_FOLD_USES = 2;
  function updatePanels(lp, A, hasCoach) {
    const now = performance.now(), dt = lp.hudLast ? Math.min(.1, (now - lp.hudLast) / 1000) : 0; lp.hudLast = now;
    // the tip folds itself away after a while, or once the player has used their tools a couple of times
    if (hasCoach && lp.tipOpen) { lp.tipT += dt; if (lp.tipT > TIP_FOLD_S || (lp.didUse || 0) - lp.tipUses >= TIP_FOLD_USES) hudSet(lp, 'tip', false); }
    const mapOn = hudOpen(lp, 'map'), tasksOn = hudOpen(lp, 'tasks'), tipOn = hasCoach && lp.tipOpen;
    // the minimap grows out of / folds into its chip (drawn on the canvas; vp.mmA animates it)
    const vp = lp.vp, tgt = mapOn ? 1 : 0;
    vp.mmA = vp.mmA == null ? tgt : vp.mmA + (tgt - vp.mmA) * Math.min(1, dt * 12);
    if (Math.abs(vp.mmA - tgt) < .01) vp.mmA = tgt;
    vp.noMini = vp.mmA < .02;
    const key = [mapOn, tasksOn, tipOn, hasCoach, A ? A.id : ''].join('|');
    if (lp.ui.cache.hud !== key) {
      lp.ui.cache.hud = key;
      const nm = A ? `${A.def.icon || ''} ${esc(A.def.name)}` : 'Map';
      const small = hudSize(lp) === 's';
      lp.ui.mm.innerHTML = mapOn || small ? `<span class="hc-ic">🗺️</span>${small ? '' : 'Map'}<kbd>N</kbd><i class="chev${mapOn ? ' up' : ''}"></i>` : `<span class="hc-lbl">${nm}</span><kbd>N</kbd><i class="chev"></i>`;
      lp.ui.mm.title = mapOn ? 'Fold the minimap away (N)' : 'Show the minimap (N)';
      lp.ui.mm.classList.toggle('open', mapOn);
      lp.ui.tasks.classList.toggle('open', tasksOn);
      lp.ui.tasks.querySelector('.tk-head').title = tasksOn ? 'Fold the task list (T)' : 'Show the task list (T)';
      lp.ui.coach.classList.toggle('fold', !tipOn);
      lp.ui.tipChip.hidden = !hasCoach || tipOn;
    }
    // keep the panels out of each other's way: the minimap hangs under the chip row, the tip sits in the free
    // lane between the left column and the task list
    if (!lp.laneT || now - lp.laneT > 250) {
      lp.laneT = now;
      const v = lp.el.getBoundingClientRect(), tr = lp.ui.top.getBoundingClientRect();
      vp.mmTop = Math.round(tr.bottom - v.top + 6);
      const mm = vp.mmRect && vp.mmA > .5 ? vp.mmRect : null, mmRight = mm ? mm.x + mm.w - v.left + 10 : 0;
      const noTk = lp.el.classList.contains('no-tasks');
      const tk = noTk ? null : lp.ui.tasks.getBoundingClientRect(), th = noTk ? null : lp.ui.tasks.firstElementChild.getBoundingClientRect();
      const tkOpen = lp.ui.tasks.classList.contains('open'), box = tkOpen ? tk : th;
      const tkLeft = box && box.width ? v.right - box.left + 10 : 10;
      const L = lp.ui.lane.style;
      // 1st choice: the top row, between the two corners (centred in the view when there is room)
      const leftEdge = Math.max(tr.right - v.left + 10, mmRight), rightEdge = th && th.width ? v.right - th.left + 10 : 10;
      const pad = Math.max(leftEdge, tkLeft);
      let tight = false;
      if (v.width - pad * 2 >= 420) { L.left = pad + 'px'; L.right = pad + 'px'; L.top = (locals1() ? 62 : (lp.topPad || 8)) + 'px'; }
      else if (v.width - leftEdge - Math.max(rightEdge, tkLeft) >= (tipOn ? 380 : 140)) {   // (the folded 💡 chip is small)
        L.left = leftEdge + 'px'; L.right = Math.max(rightEdge, tkLeft) + 'px'; L.top = (locals1() ? 62 : (lp.topPad || 8)) + 'px'; }
      // narrow view: its own row just under the corner chips, beside the minimap / task list if they are open
      // (never on top of the player in the middle; a tight spot just drops the tip's small second line)
      else {
        const left = Math.max(8, mmRight), right = tkOpen ? tkLeft : 8;
        L.left = left + 'px'; L.right = right + 'px'; L.top = Math.round(Math.max(tr.bottom, th ? th.bottom : 0) - v.top + 8) + 'px';
        tight = v.width - left - right < 400;
      }
      lp.ui.coach.classList.toggle('tight', tight); lp.coachTight = tight;
      // tile labels on the map stay below the tip card
      const cr = tipOn ? lp.ui.coach.getBoundingClientRect() : hasCoach ? lp.ui.tipChip.getBoundingClientRect() : null;
      lp.labelTop = cr && cr.height ? Math.round(cr.bottom - v.top + 8) : 0;
    }
  }
  const locals1 = () => document.body.classList.contains('split') === false;

  // ---- the task list: one list for the farm, shown in every player's own view
  let taskSig = null;
  function taskItems() {
    const st = E.storyNow(), out = [];
    if (st) out.push({ k: 'story:' + st.q.text, i: st.q.icon, t: st.q.text, cur: st.cur, need: st.need, hint: st.q.hint, main: true });
    UI.hints().forEach(h => out.push({ k: h[0], i: h[0], t: h[1] }));
    return out;
  }
  function tasksHTML(items, small) {
    const max = small ? 3 : 4;
    return items.slice(0, max).map(it => it.main
      ? `<div class="tq main" data-k="${esc(it.k)}"><span class="tq-i">${it.i}</span><div><b>${esc(it.t)}</b>${it.need > 1 ? `<div class="tq-prog"><div class="bar"><i style="width:${it.cur / it.need * 100}%"></i></div><small>${it.cur} / ${it.need}</small></div>` : ''}${small ? '' : `<small class="hint">${esc(it.hint)}</small>`}</div></div>`
      : `<div class="tq" data-k="${esc(it.k)}"><span class="tq-i">${it.i}</span><div>${esc(it.t)}</div></div>`).join('')
      + (items.length > max ? `<div class="tq more">+ ${items.length - max} more</div>` : '');
  }
  function hidePeek(lp) { lp.ui.peek.classList.remove('on'); clearTimeout(lp.peekTO); }
  function peek(locals, html, k) {
    locals.forEach(lp => {
      if (lp.el.classList.contains('no-tasks')) return;
      const head = lp.ui.tasks.querySelector('.tk-head');
      head.classList.remove('pulse'); void head.offsetWidth; head.classList.add('pulse');
      if (hudOpen(lp, 'tasks')) {         // open list: just light up the row that changed
        const row = k && [...lp.ui.tkIn.querySelectorAll('[data-k]')].find(r => r.dataset.k === k);
        if (row) { row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }
        return;
      }
      lp.ui.peek.innerHTML = html; lp.ui.peek.classList.add('on');
      clearTimeout(lp.peekTO); lp.peekTO = setTimeout(() => lp.ui.peek.classList.remove('on'), 4200);
    });
  }
  function updateTasks(locals) {
    const items = taskItems();
    const main = items.find(i => i.main);
    const sig = { main: main ? main.t : null, cur: main ? main.cur : 0, keys: new Set(items.filter(i => !i.main).map(i => i.k)) };
    locals.forEach(lp => {
      const small = lp.el.classList.contains('small');
      setHTML(lp, 'tasks', lp.ui.tkIn, tasksHTML(items, small));
      const n = String(items.length);
      if (lp.ui.tkN.textContent !== n) lp.ui.tkN.textContent = n;
    });
    if (taskSig) {
      if (main && taskSig.main && main.t !== taskSig.main) peek(locals, `<span class="tq-i">${main.i}</span><span><small>New task</small>${esc(main.t)}</span>`, main.k);
      else if (main && main.t === taskSig.main && main.cur > taskSig.cur) peek(locals, `<span class="tq-i">${main.i}</span><span><small>${main.cur >= main.need ? 'Done!' : `${main.cur} / ${main.need}`}</small>${esc(main.t)}</span>`, main.k);
      else {
        const fresh = items.find(i => !i.main && !taskSig.keys.has(i.k));
        if (fresh) peek(locals, `<span class="tq-i">${fresh.i}</span><span><small>New</small>${esc(fresh.t)}</span>`, fresh.k);
      }
    }
    taskSig = sig;
  }
  UI.resetTasks = () => { taskSig = null; };

  UI.flashName = lp => {
    lp.nameT = TIP_SEL; FX.play('click');
    if (lp.ui) lp.ui.cache.tip = null;
  };
  UI.banner = function (lp, text) {
    const b = lp.ui.banner; b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  };

  // ================================================================== GLOBAL HUD
  UI.updateHud = function (locals) {
    const S = E.S; if (!S) return;
    const se = PF.SEASONS[S.season], wt = PF.WEATHER.types[S.weather] || PF.WEATHER.types.sun;
    const fest = E.festivalOn();
    const html = `
      <div class="hud-date"><b>${se.icon} ${se.name} ${S.day}</b><small>${E.weekday()} · Year ${S.year}</small></div>
      <div class="hud-time"><span>${S.weather === 'sun' && (S.time >= 19.5 * 60 || S.time < 6 * 60) ? '🌙' : wt.icon}</span><b>${E.fmtTime(S.time)}</b></div>
      <div class="hud-money" title="Family wallet">${money(S.money)}</div>
      ${S.stars ? `<div class="hud-stars">⭐ ${S.stars}</div>` : ''}
      ${E.fest || (PF.Sync.fest && !E.isAuth()) ? `<div class="hud-fest">${(E.festivalToday() || {}).icon || '🎉'} ${E.fest ? Math.ceil(E.fest.t) : PF.Sync.fest.t}s · ${E.fest ? E.fest.score : PF.Sync.fest.score} pts</div>` : fest ? `<div class="hud-fest">${fest.icon} ${esc(fest.name)} today!</div>` : ''}
      ${E.paused ? '<div class="hud-fest">⏸ Paused</div>' : ''}`;
    if (UI._hud !== html) { UI._hud = html; $('hudTop').innerHTML = html; }
    const info = $('infoCell');
    if (info && !info.hidden) {
      const tracker = trackerHTML(true);
      if (UI._tr !== tracker) { UI._tr = tracker; info.innerHTML = `<div class="info-inner"><h3>🌻 ${esc(S.farmName)}</h3>${tracker}</div>`; }
    }
    updateTasks(locals);
  };
  function trackerHTML(full) {
    const S = E.S, out = [];
    const st = E.storyNow();
    if (st) out.push(`<div class="tq main"><span class="tq-i">${st.q.icon}</span><div><b>${esc(st.q.text)}</b>${st.need > 1 ? `<div class="bar"><i style="width:${st.cur / st.need * 100}%"></i></div><small>${st.cur} / ${st.need}</small>` : ''}<small class="hint">${esc(st.q.hint)}</small></div></div>`);
    UI.hints().slice(0, full ? 5 : 3).forEach(h => out.push(`<div class="tq"><span class="tq-i">${h[0]}</span><div>${esc(h[1])}</div></div>`));
    return `<div class="tq-head">📝 What to do next</div>` + out.join('');
  }
  let hintCache = null, hintT = 0;
  UI.hints = function () {
    const now = performance.now();
    if (hintCache && now - hintT < 1000) return hintCache;
    hintT = now;
    const S = E.S, h = [];
    const A = E.area('farm');
    let dry = 0, ripe = 0;
    E.areaIdsPersistent().forEach(id => { const B = E.area(id); B.cells.forEach(c => { if (c && c.c) { if (c.c.ready) ripe++; else if (!c.w) dry++; } }); });
    const t = S.time / 60;
    const fest = E.festivalOn();
    if (fest) h.push(['🎉', `${fest.name} in town! Talk to Mayor Odette.`]);
    if (t >= 22) h.push(['🌙', 'It\'s late! Go home and press TALK at your house to sleep.']);
    if (ripe) h.push(['🧺', `${ripe} crop${ripe > 1 ? 's are' : ' is'} ready to pick!`]);
    if (dry && !E.raining()) h.push(['💧', `${dry} crop${dry > 1 ? 's are' : ' is'} thirsty. Water them!`]);
    const goodies = S.animals.filter(a => a.produce).length;
    if (goodies) h.push(['🥚', `${goodies} animal${goodies > 1 ? 's have' : ' has'} goodies for you.`]);
    const unpet = S.animals.filter(a => !a.petted).length;
    if (unpet && t < 19) h.push(['💕', `Pet your animals (${unpet} waiting).`]);
    if (!S.pet.petted) h.push([PF.PETS[S.pet.kind].emoji, `Pet ${S.pet.name}!`]);
    PF.VILLAGERS.filter(v => E.isBirthday(v)).forEach(v => h.push(['🎂', `It's ${v.name}'s birthday! Gifts count double.`]));
    if (S.ship.length) h.push(['📦', `${S.ship.reduce((n, s) => n + s.n, 0)} things in the shipping bin sell tonight.`]);
    if (S.requests.length) h.push(['📋', `${S.requests.length} request${S.requests.length > 1 ? 's' : ''} on the town quest board.`]);
    if (S.season === 3 && !S.built.greenhouse) h.push(['❄️', 'Winter: try Snow Garlic, Frost Onion and Snowdrop seeds!']);
    hintCache = h;
    return h;
  };

  // ================================================================== MENUS
  // lp.menu = { kind, args, tab, focus, sel }
  UI.open = function (lp, kind, args = {}) {
    if (kind === 'talk' && lp.menu && lp.menu.kind === 'talk' && lp.menu.args.npc === args.npc && (args.react || args.gave)) { lp.menu.args = args; lp.menu.typed = 0; UI.render(lp); return; }
    const wasOpen = !!lp.menu;
    lp.menu = { kind, args, tab: args.tab || 0, focus: 0, typed: 0, qty: 1 };
    lp.ui.menu.hidden = false;
    UI.render(lp);
    FX.play('pop');
    const box = lp.ui.menu.querySelector('.menu');
    if (!wasOpen && box && window.gsap) gsap.fromTo(box, { scale: .9, y: 18, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: .38, ease: 'back.out(1.7)', clearProps: 'transform,opacity' });
  };
  UI.close = function (lp) {
    if (!lp.menu) return;
    const k = lp.menu.kind;
    lp.menu = null; lp.ui.menu.hidden = true; lp.ui.menu.innerHTML = '';
    FX.play('click');
    if (k === 'scene') FX.play('buy');
  };
  UI.refreshAll = function (locals) { locals.forEach(lp => { if (lp.menu) UI.render(lp); }); };

  UI.render = function (lp) {
    const m = lp.menu; if (!m) return;
    const f = E.farmerById(lp.fid); if (!f) return;
    const B = BUILD[m.kind]; if (!B) return UI.close(lp);
    const out = B(lp, f, m);
    if (!out) return;
    const tabs = out.tabs ? `<div class="m-tabs">${out.tabs.map((t, i) => `<button data-nav data-do="tab" data-i="${i}" class="${i === m.tab ? 'on' : ''}">${t}</button>`).join('')}</div>` : '';
    const scrollEl = lp.ui.menu.querySelector('.m-body');
    const scroll = scrollEl ? scrollEl.scrollTop : 0;
    lp.ui.menu.innerHTML = `
      <div class="menu ${out.cls || ''}" style="--pc:${f.color}">
        <div class="m-head">${out.title ? `<h2>${out.title}</h2>` : ''}<button class="m-x" data-nav data-do="close" title="Close">✕</button></div>
        ${tabs}
        <div class="m-body">${out.body}</div>
        ${out.foot ? `<div class="m-foot">${out.foot}</div>` : ''}
        <div class="m-keys">${keyHelp(lp)}</div>
      </div>`;
    const nb = lp.ui.menu.querySelector('.m-body'); if (nb) nb.scrollTop = scroll;
    const navs = lp.ui.menu.querySelectorAll('[data-nav]');
    if (m.focus >= navs.length) m.focus = navs.length - 1;
    if (m.focus < 0 || (m.focus === 0 && !m.touched)) {
      // start on the first useful button in the menu body (not the ✕ close button)
      const firstBody = [...navs].findIndex(b => b.closest('.m-body') && !b.disabled && b.dataset.do !== 'qty');
      m.focus = out.focus != null ? Math.min(out.focus, navs.length - 1) : Math.max(0, firstBody);
    }
    markFocus(lp);
  };
  function keyHelp(lp) {
    const L = lp.layouts.map(i => PF.CONTROLS[i].show);
    const j = k => L.map(l => l[k]).join('/');
    return `<kbd>${j('move')}</kbd> choose · <kbd>${j('use')}</kbd> OK · <kbd>${j('talk')}</kbd> back · <kbd>${j('cycle')}</kbd> next tab`;
  }
  function markFocus(lp) {
    const navs = [...lp.ui.menu.querySelectorAll('[data-nav]')];
    navs.forEach((b, i) => b.classList.toggle('focus', i === lp.menu.focus));
    const el = navs[lp.menu.focus];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    if (!lp.tipMouse) { if (el && el.dataset.tip) menuTip(lp, el); else hideTip(lp); }
    else UI.menuTipRefresh(lp);
  }
  function press(lp, b) {
    const m = lp.menu; if (!m) return;
    const d = b.dataset;
    if (d.do === 'close') return UI.close(lp);
    if (d.do === 'tab') { m.tab = +d.i; m.focus = 0; m.touched = false; FX.play('click'); return UI.render(lp); }
    if (d.do === 'qty') { m.qty = +d.n; FX.play('click'); return UI.render(lp); }
    const H = HANDLE[m.kind];
    if (H) H(lp, d, E.farmerById(lp.fid), m);
    if (lp.menu) setTimeout(() => lp.menu && UI.render(lp), 30);
  }
  // keyboard: move focus to the nearest button in that direction
  UI.menuKey = function (lp, k) {
    const m = lp.menu; if (!m) return;
    m.touched = true;
    if (m.kind === 'talk' || m.kind === 'scene' || m.kind === 'say') {
      if ((k === 'use' || k === 'talk') && m.typing) { m.typed = 999; return; }
    }
    const navs = [...lp.ui.menu.querySelectorAll('[data-nav]')].filter(b => !b.disabled || true);
    if (k === 'talk') {
      if (m.kind === 'chestPick' || m.sel != null) { m.sel = null; return UI.render(lp); }
      return UI.close(lp);
    }
    if (k === 'cycle') {
      const tabs = lp.ui.menu.querySelectorAll('.m-tabs button');
      if (tabs.length) { m.tab = (m.tab + 1) % tabs.length; m.focus = 0; FX.play('click'); UI.render(lp); }
      return;
    }
    if (k === 'use') { const b = navs[m.focus]; if (b && !b.disabled) { FX.play('click'); press(lp, b); } else FX.play('bad'); return; }
    const cur = navs[m.focus]; if (!cur) { m.focus = 0; return markFocus(lp); }
    const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    const dx = k === 'left' ? -1 : k === 'right' ? 1 : 0, dy = k === 'up' ? -1 : k === 'down' ? 1 : 0;
    let best = -1, bd = Infinity;
    navs.forEach((b, i) => {
      if (i === m.focus) return;
      const r = b.getBoundingClientRect(); if (!r.width) return;
      const x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy;
      const along = x * dx + y * dy; if (along <= 4) return;
      const side = Math.abs(x * dy) + Math.abs(y * dx);
      const score = along + side * 2.2;
      if (score < bd) { bd = score; best = i; }
    });
    if (best < 0 && (dy !== 0)) best = Math.max(0, Math.min(navs.length - 1, m.focus + dy));
    if (best >= 0) { m.focus = best; FX.play('step'); markFocus(lp); }
  };

  // ------------------------------------------------------------------ menu builders
  const BUILD = {}, HANDLE = {};
  const tipAttr = (st, foot) => st ? ` data-tip="${esc(JSON.stringify({ id: st.id, n: st.n || 1, v: st.v, of: st.of, foot: foot || '' }))}"` : '';
  UI.tipAttr = tipAttr;
  const slotBtn = (st, attrs, extra = '', foot) => `<button class="islot${st ? '' : ' empty'}" data-nav ${attrs}${tipAttr(st, foot)}>${st ? icon(st.id) + (st.n > 1 ? `<b>${st.n}</b>` : '') : ''}${extra}</button>`;
  // ---- big readable tooltip for item slots in menus (mouse hover, or the keyboard-focused slot)
  function focusedTip(lp) { const navs = lp.ui.menu.querySelectorAll('[data-nav]'); const el = lp.menu && navs[lp.menu.focus]; return el && el.dataset.tip ? el : null; }
  function hideTip(lp) { const t = lp.ui.menu.querySelector('.m-itemtip'); if (t) t.hidden = true; }
  function menuTip(lp, el) {
    let d; try { d = JSON.parse(el.dataset.tip); } catch (e) { return; }
    let tip = lp.ui.menu.querySelector('.m-itemtip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'm-itemtip'; lp.ui.menu.appendChild(tip); }
    tip.innerHTML = PF.Info.itemHTML(d, { foot: d.foot ? esc(d.foot) : '' });
    tip.hidden = false;
    const box = lp.ui.menu.getBoundingClientRect(), r = el.getBoundingClientRect(), tr = tip.getBoundingClientRect();
    let x = r.left + r.width / 2 - tr.width / 2 - box.left, y = r.top - tr.height - 8 - box.top;
    // keep the dialog's title and tabs readable: if "above" would cover them, show the tip below the item
    const body = el.closest('.m-body'), ceil = body ? body.getBoundingClientRect().top - box.top : 4;
    if (y < Math.max(4, ceil - 6) && r.bottom + 8 + tr.height < box.bottom - 4) y = r.bottom + 8 - box.top;
    else if (y < 4) y = r.bottom + 8 - box.top;
    if (y + tr.height > box.height - 4) y = Math.max(4, box.height - tr.height - 4);
    x = Math.max(4, Math.min(box.width - tr.width - 4, x));
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  UI.menuTipRefresh = function (lp) {
    if (!lp.menu) return;
    let el = null;
    if (lp.tipMouse) { const h = document.elementFromPoint(lp.tipMouse[0], lp.tipMouse[1]); el = h && h.closest && h.closest('[data-tip]'); if (el && !lp.ui.menu.contains(el)) el = null; }
    if (!el) el = focusedTip(lp);
    if (el) menuTip(lp, el); else hideTip(lp);
  };
  function itemInfo(st) {
    if (!st) return '<p class="m-desc">Pick a slot to see what it is.</p>';
    const it = E.item(st.id);
    const v = E.stackValue(st);
    return `<div class="m-desc">${icon(st.id, 'big')}<div><b>${esc(E.stackName(st))}</b>${it.desc ? `<br><small>${esc(it.desc)}</small>` : ''}<br><small>${v ? `Sells for ${money(v)}` : ''}${it.energy ? ` · ⚡ +${it.energy}` : ''}</small></div></div>`;
  }

  // ---- 🎒 BACKPACK
  BUILD.backpack = (lp, f, m) => {
    const tabs = ['🎒 Items', '🛠️ Craft', '📜 Quests', '💞 Friends', '📅 Calendar'];
    let body = '';
    if (m.tab === 0) {
      let grid = '';
      for (let i = 0; i < f.invSize; i++) grid += slotBtn(f.inv[i], `data-do="slot" data-i="${i}"`, (m.sel === i ? '<em>↔</em>' : '') + (i < C.hotbar ? `<i>${(i + 1) % 10}</i>` : ''));
      const focusSt = f.inv[m.sel != null ? m.sel : m.focusSlot || 0];
      const st = focusSt, it = st && E.item(st.id);
      body = `<div class="inv-grid">${grid}</div>
        <p class="m-tip">${m.sel != null ? '↔ Now pick where to move it.' : 'Pick an item, then pick another slot to swap them. The first row is your hotbar.'}</p>
        ${itemInfo(st)}
        <div class="m-row">
          ${it && it.cat === 'food' ? `<button class="btn small green" data-nav data-do="eat" data-i="${m.sel != null ? m.sel : m.focusSlot}">😋 Eat</button>` : ''}
          ${it && it.cat === 'hat' ? `<button class="btn small purple" data-nav data-do="wear" data-i="${m.sel != null ? m.sel : m.focusSlot}">🎩 Wear</button>` : ''}
          ${f.hat ? `<button class="btn small gray" data-nav data-do="hatoff">${(PF.ITEMS[f.hat] || {}).icon} Take off hat</button>` : ''}
        </div>
        <div class="tools-row">${Object.keys(PF.TOOLS).map(t => `<span title="${PF.TOOLS[t].name} (${PF.TOOL_LEVELS[f.tools[t]].name})">${toolIcon(t, f.tools[t])}<small>${PF.TOOL_LEVELS[f.tools[t]].name}</small></span>`).join('')}</div>`;
    } else if (m.tab === 1) {
      body = '<p class="m-tip">Materials can come from your backpack or the family box at home.</p><div class="list">' + PF.RECIPES.map((R, i) => {
        const ok = E.haveMats(f, R.needs);
        return `<div class="row"><span class="r-ic">${icon(R.makes)}</span><div class="r-main"><b>${esc(E.item(R.makes).name)}${R.n > 1 ? ' ×' + R.n : ''}</b><small>${esc(E.item(R.makes).desc || '')}</small>
          <div class="needs">${Object.keys(R.needs).map(id => { const have = E.invCount(f, id) + E.homeCount(id); return `<span class="${have >= R.needs[id] ? 'ok' : 'no'}">${icon(id)} ${Math.min(have, 999)}/${R.needs[id]}</span>`; }).join('')}</div></div>
          <button class="btn small ${ok ? 'green' : 'gray'}" data-nav data-do="craft" data-i="${i}" ${ok ? '' : 'disabled'}>🛠️ Make</button></div>`;
      }).join('') + '</div>';
    } else if (m.tab === 2) body = questsHTML(f);
    else if (m.tab === 3) body = friendsHTML();
    else body = calendarHTML();
    return { title: `🎒 ${esc(f.name)}'s backpack`, tabs, body, cls: 'wide' };
  };
  HANDLE.backpack = (lp, d, f, m) => {
    if (d.do === 'slot') {
      const i = +d.i;
      m.focusSlot = i;
      if (m.sel == null) { if (i > 0 && f.inv[i]) m.sel = i; else if (i < C.hotbar) { lp.sel = i; UI.flashName(lp); } }
      else { if (i > 0 && i !== m.sel) act(lp, { a: 'swap', from: m.sel, to: i }); m.sel = null; }
    }
    if (d.do === 'eat') act(lp, { a: 'eat', slot: +d.i });
    if (d.do === 'wear') act(lp, { a: 'hat', slot: +d.i });
    if (d.do === 'hatoff') act(lp, { a: 'hatOff' });
    if (d.do === 'craft') act(lp, { a: 'craft', i: +d.i });
  };

  function questsHTML(f) {
    const S = E.S;
    const st = E.storyNow();
    let h = '<h3>⭐ Story</h3>';
    h += st ? `<div class="row"><span class="r-ic big">${st.q.icon}</span><div class="r-main"><b>${esc(st.q.text)}</b><small>${esc(st.q.hint)}</small>${st.need > 1 ? `<div class="bar"><i style="width:${st.cur / st.need * 100}%"></i></div>` : ''}</div></div>` : '<p>You finished every story quest! 🎉</p>';
    h += `<p class="m-tip">Story quests done: ${S.story.i} of ${PF.STORY.length}</p>`;
    h += '<h3>📋 Quest board requests</h3>';
    h += S.requests.length ? S.requests.map(r => { const V = PF.VILLAGERS.find(v => v.id === r.npc); return `<div class="row"><span class="r-ic big">${V.face}</span><div class="r-main"><b>${icon(r.item)} ${r.n} × ${esc(E.item(r.item).name)}</b><small>${esc(V.name)}: "${esc(r.text)}" · reward ${money(r.reward)}</small></div></div>`; }).join('') : '<p class="m-tip">No requests right now. New ones appear in the morning.</p>';
    h += '<h3>🏮 Lantern bundles</h3><div class="bundle-mini">' + PF.BUNDLES.map(b => `<span class="${S.bundles[b.id].done ? 'done' : ''}">${b.icon} ${esc(b.name)} ${S.bundles[b.id].done ? '✅' : ''}</span>`).join('') + '</div>';
    return h;
  }
  function friendsHTML() {
    const S = E.S;
    let h = '<div class="list">';
    PF.VILLAGERS.forEach(V => {
      const hs = E.heartsOf(V.id), fr = S.friends[V.id];
      const met = S.met[V.id];
      const bd = V.birthday ? `${PF.SEASONS[V.birthday.season].icon} ${PF.SEASONS[V.birthday.season].name} ${V.birthday.day}` : '';
      const loves = hs >= 2 ? V.loves.slice(0, hs >= 4 ? 4 : 2).filter(id => PF.ITEMS[id]).map(id => icon(id)).join('') : '❓';
      h += `<div class="row"><span class="r-ic big">${met ? V.face : '❔'}</span><div class="r-main"><b>${esc(V.name)}</b> <small>${esc(V.title)}</small>
        <div>${hearts(hs)}</div><small>🎂 ${bd} · Loves: ${loves}${hs < 2 ? ' <i>(make friends to find out)</i>' : ''}${fr.gifted && Object.keys(fr.gifted).length ? ' · 🎁 got a gift today' : ''}</small></div></div>`;
    });
    h += `<div class="row"><span class="r-ic big">${PF.PETS[S.pet.kind].emoji}</span><div class="r-main"><b>${esc(S.pet.name)}</b> <small>your ${PF.PETS[S.pet.kind].name.toLowerCase()}</small><div>${hearts(S.pet.hearts, 5)}</div></div></div>`;
    S.animals.forEach(a => { h += `<div class="row"><span class="r-ic big">${PF.ANIMALS[a.kind].emoji}</span><div class="r-main"><b>${esc(a.name)}</b> <small>${PF.ANIMALS[a.kind].name}</small><div>${hearts(a.hearts, 5)}</div></div></div>`; });
    return h + '</div>';
  }
  function calendarHTML() {
    const S = E.S, se = PF.SEASONS[S.season];
    let h = `<h3>${se.icon} ${se.name}, year ${S.year}</h3><div class="cal">`;
    for (let d = 1; d <= C.daysPerSeason; d++) {
      const fest = PF.FESTIVALS.find(x => x.season === S.season && x.day === d);
      const bds = PF.VILLAGERS.filter(v => v.birthday && v.birthday.season === S.season && v.birthday.day === d);
      h += `<div class="cal-d${d === S.day ? ' today' : ''}${d < S.day ? ' past' : ''}"><b>${d}</b><small>${PF.WEEKDAYS[((S.dayCount - S.day + d) - 1 + 7000) % 7]}</small>${fest ? `<span title="${esc(fest.name)}">${fest.icon}</span>` : ''}${bds.map(v => `<span title="${esc(v.name)}'s birthday">🎂${v.face}</span>`).join('')}</div>`;
    }
    h += '</div>';
    const fest = PF.FESTIVALS.find(x => x.season === S.season);
    if (fest) h += `<p class="m-tip">${fest.icon} <b>${esc(fest.name)}</b> on day ${fest.day}: come to town between 9:00 and 17:00!</p>`;
    h += `<p class="m-tip">Tomorrow: ${PF.WEATHER.types[S.tomorrow].icon} ${PF.WEATHER.types[S.tomorrow].name}</p>`;
    return h;
  }

  // ---- 🏪 SHOPS
  BUILD.shop = (lp, f, m) => {
    const S = E.S, sh = PF.SHOPS[m.args.shop], V = PF.VILLAGERS.find(v => v.id === sh.owner);
    const sp = sh.special || [];
    const tabs = ['🛒 Buy'];
    if (sp.includes('tools')) tabs.push('⚒️ Upgrade tools');
    if (sp.includes('build')) tabs.push('🏗️ Build');
    if (sp.includes('animals')) tabs.push('🐣 Animals');
    if (sp.includes('rod')) tabs.push('🎣 Rod');
    const tab = tabs[m.tab] || tabs[0];
    let body = `<div class="shopkeeper"><span>${V ? V.face : sh.icon}</span><p>${esc(V ? V.name : sh.name)}: ${esc(shopLine(sh, tab))}</p></div>`;
    if (tab === '🛒 Buy') {
      body += `<div class="qty">How many? ${[1, 5, 10].map(n => `<button data-nav data-do="qty" data-n="${n}" class="${m.qty === n ? 'on' : ''}">×${n}</button>`).join('')}</div><div class="shop-grid">`;
      E.shopStock(m.args.shop).forEach(row => {
        const it = E.item(row.id), cost = row.price * m.qty, ok = S.money >= cost;
        body += `<button class="card" data-nav data-do="buy" data-id="${row.id}" ${ok ? '' : 'disabled'}${tipAttr({ id: row.id, n: 1 }, `Costs 💰 ${row.price} each`)}>${icon(row.id, 'big')}<b>${esc(it.name)}</b><small>${esc(it.desc || '')}</small><span class="price">${money(cost)}</span></button>`;
      });
      if (sp.includes('backpack') && f.invSize < C.bigInvSize) body += `<button class="card" data-nav data-do="backpack" ${S.money >= PF.BACKPACK_PRICE ? '' : 'disabled'}><span class="big-e">🎒</span><b>Bigger Backpack</b><small>${C.bigInvSize} slots for ${esc(f.name)}</small><span class="price">${money(PF.BACKPACK_PRICE)}</span></button>`;
      body += '</div>';
    } else if (tab === '⚒️ Upgrade tools' || tab === '🎣 Rod') {
      body += `<p class="m-tip">Upgrades are for <b>${esc(f.name)}</b>'s own tools. Better tools do more with one swing!</p><div class="list">`;
      (tab === '🎣 Rod' ? ['rod'] : ['hoe', 'can', 'axe', 'pick', 'scythe', 'wand']).forEach(t => {
        const lvl = f.tools[t], next = PF.TOOL_LEVELS[lvl + 1];
        if (!next) { body += `<div class="row"><span class="r-ic">${toolIcon(t, lvl)}</span><div class="r-main"><b>${PF.TOOL_LEVELS[lvl].name} ${PF.TOOLS[t].name}</b><small>The best there is! ✨</small></div></div>`; return; }
        const price = t === 'rod' ? PF.ROD_LEVELS[lvl + 1].price : next.price;
        const oreOk = t === 'rod' || E.invCount(f, next.ore) + E.homeCount(next.ore) >= next.n;
        const ok = S.money >= price && oreOk;
        body += `<div class="row"><span class="r-ic">${toolIcon(t, lvl)}</span><span class="arrow">➜</span><span class="r-ic">${toolIcon(t, lvl + 1)}</span><div class="r-main"><b>${next.name} ${PF.TOOLS[t].name}</b><small>${toolPerk(t, lvl + 1)}</small>
          <div class="needs"><span class="${S.money >= price ? 'ok' : 'no'}">${money(price)}</span>${t === 'rod' ? '' : `<span class="${oreOk ? 'ok' : 'no'}">${icon(next.ore)} ${E.invCount(f, next.ore) + E.homeCount(next.ore)}/${next.n}</span>`}</div></div>
          <button class="btn small ${ok ? 'green' : 'gray'}" data-nav data-do="upgrade" data-t="${t}" ${ok ? '' : 'disabled'}>⬆️ Upgrade</button></div>`;
      });
      body += '</div>';
    } else if (tab === '🏗️ Build') {
      body += '<p class="m-tip">Coins come from the family wallet. Wood and stone from your backpack or the family box.</p><div class="list">';
      Object.keys(PF.BUILD).forEach(k => {
        const B = PF.BUILD[k];
        const done = k === 'house2' ? S.built.house >= 2 : k === 'house3' ? S.built.house >= 3 : S.built[k];
        const locked = k === 'house3' && S.built.house < 2;
        const ok = !done && !locked && S.money >= B.price && E.haveMats(f, B.mats);
        body += `<div class="row"><span class="r-ic big">${B.icon}</span><div class="r-main"><b>${esc(B.name)}</b><small>${esc(B.desc)}</small>
          <div class="needs"><span class="${S.money >= B.price ? 'ok' : 'no'}">${money(B.price)}</span>${Object.keys(B.mats).map(id => { const have = E.invCount(f, id) + E.homeCount(id); return `<span class="${have >= B.mats[id] ? 'ok' : 'no'}">${icon(id)} ${have}/${B.mats[id]}</span>`; }).join('')}</div></div>
          ${done ? '<span class="done">✅ Built!</span>' : locked ? '<span class="done">🔒 Kitchen first</span>' : `<button class="btn small ${ok ? 'green' : 'gray'}" data-nav data-do="build" data-k="${k}" ${ok ? '' : 'disabled'}>🔨 Build</button>`}</div>`;
      });
      body += '</div>';
    } else if (tab === '🐣 Animals') {
      body += '<div class="shop-grid">';
      Object.keys(PF.ANIMALS).forEach(k => {
        const D = PF.ANIMALS[k], has = S.built[D.home], count = S.animals.filter(a => a.home === D.home).length;
        const ok = has && count < PF.ANIMAL_HOME_SIZE && S.money >= D.price;
        body += `<button class="card" data-nav data-do="animal" data-k="${k}" ${ok ? '' : 'disabled'}><span class="big-e">${D.emoji}</span><b>${D.name}</b><small>Gives ${icon(D.produce)} ${esc(E.item(D.produce).name)}${D.every > 1 ? ` every ${D.every} days` : ' every day'}<br>Lives in the ${D.home} ${has ? `(${count}/${PF.ANIMAL_HOME_SIZE})` : '(build it first!)'}</small><span class="price">${money(D.price)}</span></button>`;
      });
      body += '</div>';
    }
    return { title: `${sh.icon} ${esc(sh.name)}`, tabs: tabs.length > 1 ? tabs : null, body, cls: 'wide', foot: `<span class="wallet">${money(S.money)}</span>` };
  };
  function shopLine(sh, tab) {
    if (tab === '⚒️ Upgrade tools') return 'Bring me ore from the Glitter Caves and I\'ll make your tools stronger!';
    if (tab === '🏗️ Build') return 'What should we build today?';
    if (tab === '🐣 Animals') return 'Every animal needs a home and lots of pets!';
    if (tab === '🎣 Rod') return 'A better rod makes the green zone bigger!';
    return 'Welcome! What would you like?';
  }
  function toolPerk(t, l) {
    const T = PF.TOOLS[t];
    if (t === 'hoe' || t === 'can' || t === 'scythe') { const a = T.area[l]; return `Works on ${a[0] * a[1]} squares at once.`; }
    if (t === 'axe') return l >= 1 ? 'Chops big logs! Fewer swings for trees.' : '';
    if (t === 'pick') return l >= 1 ? 'Breaks boulders! Fewer swings for ore.' : '';
    if (t === 'rod') return 'Bigger green catch zone.';
    if (t === 'wand') return 'Boops slimes from further away.';
    return '';
  }
  HANDLE.shop = (lp, d, f, m) => {
    if (d.do === 'buy') act(lp, { a: 'buy', shop: m.args.shop, id: d.id, n: m.qty });
    if (d.do === 'backpack') act(lp, { a: 'backpack' });
    if (d.do === 'upgrade') act(lp, { a: 'upgrade', tool: d.t });
    if (d.do === 'build') act(lp, { a: 'build', what: d.k });
    if (d.do === 'animal') act(lp, { a: 'animal', kind: d.k });
  };

  // ---- 📦 SHIPPING BIN
  BUILD.ship = (lp, f) => {
    const S = E.S;
    let grid = '';
    for (let i = 1; i < f.invSize; i++) { const st = f.inv[i]; if (!st) continue; const v = E.stackValue(st); grid += `<button class="islot" data-nav data-do="ship" data-i="${i}" ${v ? '' : 'disabled'}${tipAttr(st, v ? `Pick it to ship all: 💰 ${v * st.n}` : 'This can\'t be sold')}>${icon(st.id)}${st.n > 1 ? `<b>${st.n}</b>` : ''}<span class="v">${v * st.n}</span></button>`; }
    const total = S.ship.reduce((n, s) => n + (s.v != null ? s.v : E.item(s.id).price) * s.n, 0);
    const mine = S.ship.map((s, i) => ({ s, i })).filter(x => x.s.by === f.id);
    const body = `<p class="m-tip">Pick something to ship it. Money arrives overnight in the family wallet!</p>
      <div class="inv-grid">${grid || '<p>Your backpack is empty.</p>'}</div>
      <div class="m-row"><button class="btn small green" data-nav data-do="shipAll">📦 Ship all crops, fish & goodies</button></div>
      <h3>In the bin tonight: ${money(total)}</h3>
      <div class="shipped">${S.ship.map(s => `<span>${icon(s.id)}×${s.n}</span>`).join('') || '<small>Nothing yet</small>'}</div>
      ${mine.length ? `<p class="m-tip">Oops? Take back your own things:</p><div class="shipped">${mine.map(x => `<button class="islot" data-nav data-do="unship" data-i="${x.i}">${icon(x.s.id)}<b>${x.s.n}</b></button>`).join('')}</div>` : ''}`;
    return { title: '📦 Shipping bin', body, cls: 'wide' };
  };
  HANDLE.ship = (lp, d, f) => {
    if (d.do === 'ship') act(lp, { a: 'ship', slot: +d.i });
    if (d.do === 'unship') act(lp, { a: 'unship', i: +d.i });
    if (d.do === 'shipAll') {
      for (let i = 1; i < f.invSize; i++) { const st = f.inv[i]; if (st && ['crop', 'fish', 'forage', 'animal', 'artisan', 'gem'].includes(E.item(st.id).cat) && E.stackValue(st) > 0) act(lp, { a: 'ship', slot: i }); }
    }
  };

  // ---- 🏡 HOUSE
  BUILD.house = (lp, f, m) => {
    const S = E.S;
    if (m.tab === 1) return BUILD.cook(lp, f, m);
    if (m.tab === 2) return BUILD.chest(lp, f, Object.assign(m, { args: Object.assign(m.args, { area: 'home' }) }));
    const others = E.activeFarmers().filter(o => o !== f);
    const asleep = others.filter(o => o.sleeping).length;
    const body = `<div class="house-menu">
      <button class="big-btn" data-nav data-do="sleep">😴<b>Go to bed</b><small>${others.length ? `${asleep} of ${others.length} others already asleep. The day ends when everyone is in bed.` : 'End the day and see what you earned.'}</small></button>
      ${S.built.house >= 2 ? `<button class="big-btn" data-nav data-do="tab" data-i="1">🍳<b>Cook</b><small>Make yummy food from your crops.</small></button>` : `<div class="big-btn off">🍳<b>Kitchen</b><small>Ask Wren to upgrade your house!</small></div>`}
      <button class="big-btn" data-nav data-do="tab" data-i="2">📦<b>Family box</b><small>Share things with everyone.</small></button>
    </div>`;
    return { title: `🏡 ${esc(S.farmName)} house`, body };
  };
  HANDLE.house = (lp, d, f, m) => {
    if (d.do === 'sleep') { act(lp, { a: 'sleep' }); UI.close(lp); lp.sleeping = true; return; }
    if (m.tab === 1) return HANDLE.cook(lp, d, f, m);
    if (m.tab === 2) return HANDLE.chest(lp, d, f, m);
  };
  BUILD.cook = (lp, f) => {
    const body = '<div class="list">' + PF.COOKING.map((R, i) => {
      const ok = R.needs.every(([mm, n]) => E.countMatch(f, mm) >= n);
      return `<div class="row"><span class="r-ic">${icon(R.makes)}</span><div class="r-main"><b>${esc(E.item(R.makes).name)}</b><small>⚡ +${E.item(R.makes).energy} · sells ${money(E.item(R.makes).price)}</small>
        <div class="needs">${R.needs.map(([mm, n]) => { const have = E.countMatch(f, mm); const lab = typeof mm === 'string' ? icon(mm) : mm.cat === 'fish' ? '🐟 any fish' : '🍓 any fruit'; return `<span class="${have >= n ? 'ok' : 'no'}">${lab} ${have}/${n}</span>`; }).join('')}</div></div>
        <button class="btn small ${ok ? 'green' : 'gray'}" data-nav data-do="cook" data-i="${i}" ${ok ? '' : 'disabled'}>🍳 Cook</button></div>`;
    }).join('') + '</div>';
    return { title: '🍳 Kitchen', body, tabs: ['🛏️ House', '🍳 Cook', '📦 Family box'] };
  };
  HANDLE.cook = (lp, d) => { if (d.do === 'cook') act(lp, { a: 'cook', i: +d.i }); };

  // ---- 📦 CHEST (placed chests and the family box)
  function chestInv(args) {
    if (args.area === 'home') return E.S.home;
    const A = E.area(args.area); const c = A && E.cell(A, args.x, args.y);
    return c && c.o && c.o.inv;
  }
  BUILD.chest = (lp, f, m) => {
    const box = chestInv(m.args); if (!box) { UI.close(lp); return null; }
    let top = '', bot = '';
    box.forEach((st, i) => { top += slotBtn(st, `data-do="take" data-i="${i}"`, '', 'Pick it to take it'); });
    for (let i = 1; i < f.invSize; i++) bot += slotBtn(f.inv[i], `data-do="put" data-i="${i}"`, '', 'Pick it to put it in');
    const body = `<h3>📦 ${m.args.area === 'home' ? 'Family box' : 'Chest'} <small>(pick to take)</small></h3><div class="inv-grid">${top}</div><h3>🎒 Your backpack <small>(pick to put in)</small></h3><div class="inv-grid">${bot}</div>`;
    return { title: m.args.area === 'home' ? '📦 Family box' : '📦 Chest', body, cls: 'wide', tabs: m.kind === 'house' ? ['🛏️ House', '🍳 Cook', '📦 Family box'] : null };
  };
  HANDLE.chest = (lp, d, f, m) => {
    const base = { a: 'chest', area: m.args.area, x: m.args.x, y: m.args.y };
    if (d.do === 'take') act(lp, Object.assign(base, { dir: 'take', slot: +d.i }));
    if (d.do === 'put') act(lp, Object.assign(base, { dir: 'put', slot: +d.i }));
  };

  // ---- 🐔 ANIMALS
  BUILD.animals = (lp, f, m) => {
    const S = E.S, list = S.animals.filter(a => a.home === m.args.home);
    const body = (list.length ? '<div class="list">' + list.map(a => {
      const D = PF.ANIMALS[a.kind];
      return `<div class="row"><span class="r-ic big">${D.emoji}</span><div class="r-main"><b>${esc(a.name)}</b> <small>${D.name}</small><div>${hearts(a.hearts, 5)}</div></div>
        ${a.produce ? `<button class="btn small green" data-nav data-do="pet" data-id="${a.id}">${icon(a.produce)} Collect</button>` : ''}
        <button class="btn small ${a.petted ? 'gray' : 'purple'}" data-nav data-do="pet" data-id="${a.id}">${a.petted ? '💕 Happy' : '🤚 Pet'}</button></div>`;
    }).join('') + '</div>' : `<p>No animals yet! Visit Juniper at Meadow Ranch in town.</p>`) +
      (list.length ? `<div class="m-row"><button class="btn green" data-nav data-do="all">💕 Pet everyone & collect everything</button></div>` : '') +
      `<p class="m-tip">${E.animalsInside() ? 'The animals are cozy inside right now.' : 'On nice days they play outside. You can pet them out there too!'}</p>`;
    return { title: m.args.home === 'coop' ? '🐔 Chicken coop' : '🐄 Barn', body, focus: list.length ? list.length * 2 : 0 };
  };
  HANDLE.animals = (lp, d, f, m) => {
    if (d.do === 'pet') act(lp, { a: 'petAnimal', id: d.id });
    if (d.do === 'all') act(lp, { a: 'collectAll', home: m.args.home });
  };

  // ---- 🏛️ TOWN HALL (bundles)
  BUILD.hall = (lp, f) => {
    const S = E.S;
    const lit = PF.BUNDLES.filter(b => S.bundles[b.id].done).length;
    let body = `<div class="shopkeeper"><span>👵🏽</span><p>Mayor Odette: ${lit >= PF.BUNDLES.length ? 'All the lanterns shine again! Thank you, dear! The bridge to Glimmer Island is fixed! 🏝️' : `Bring these gifts to light the town lanterns! ${lit} of ${PF.BUNDLES.length} lit so far. Pick a slot to give what you have.`}</p></div>`;
    PF.BUNDLES.forEach(b => {
      const st = S.bundles[b.id];
      const full = b.slots.filter((s, i) => (st.got[i] || 0) >= s[1]).length;
      body += `<div class="bundle${st.done ? ' done' : ''}"><div class="b-head"><b>${b.icon} ${esc(b.name)}</b><small>${st.done ? '🏮 Lantern lit!' : `${full} of ${b.need} needed`} · Reward: ${esc((b.reward || {}).text || '')}</small></div><div class="b-slots">` +
        b.slots.map((s, i) => {
          const got = st.got[i] || 0, done = got >= s[1], have = E.invCount(f, s[0]);
          return `<button class="islot ${done ? 'filled' : have ? 'can' : ''}" data-nav data-do="give" data-b="${b.id}" data-i="${i}" ${st.done || done ? 'disabled' : ''}${tipAttr({ id: s[0], n: s[1] }, `Needs ${s[1]} · you have ${have}`)}>${icon(s[0])}<b>${done ? '✔' : `${got}/${s[1]}`}</b></button>`;
        }).join('') + '</div></div>';
    });
    return { title: '🏛️ Town Hall: Lantern Bundles', body, cls: 'wide' };
  };
  HANDLE.hall = (lp, d) => { if (d.do === 'give') act(lp, { a: 'donate', b: d.b, si: +d.i }); };

  // ---- 📋 QUEST BOARD
  BUILD.board = (lp, f) => {
    const S = E.S;
    const body = S.requests.length ? '<div class="list">' + S.requests.map((r, i) => {
      const V = PF.VILLAGERS.find(v => v.id === r.npc), have = E.invCount(f, r.item);
      return `<div class="row note"><span class="r-ic big">${V.face}</span><div class="r-main"><b>${esc(V.name)}</b><small>"${esc(r.text)}"</small>
        <div class="needs"><span class="${have >= r.n ? 'ok' : 'no'}">${icon(r.item)} ${have}/${r.n}</span><span>Reward ${money(r.reward)} + 💗</span></div></div>
        <button class="btn small ${have >= r.n ? 'green' : 'gray'}" data-nav data-do="give" data-i="${i}" ${have >= r.n ? '' : 'disabled'}>🎁 Give</button></div>`;
    }).join('') + '</div>' : '<p>No requests today. Check again tomorrow morning! 🌅</p>';
    return { title: '📋 Puddlewick Quest Board', body, cls: 'wide' };
  };
  HANDLE.board = (lp, d) => { if (d.do === 'give') act(lp, { a: 'deliver', i: +d.i }); };

  // ---- ⛏️ MINE ELEVATOR
  BUILD.mine = () => {
    const S = E.S;
    const floors = [1]; for (let n = 5; n <= Math.min(S.mine.deepest, PF.MINE.floors); n += 5) floors.push(n);
    const body = `<p class="m-tip">Break rocks to find ores, gems and the ladder down. Slimes are friendly: they just bounce you back! Boop them with your toolbelt.</p>
      <div class="floors">${floors.map(n => `<button class="big-btn" data-nav data-do="go" data-n="${n}">⛏️<b>Floor ${n}</b><small>${E.mineTheme(n).name}</small></button>`).join('')}</div>
      <p class="m-tip">Deepest floor reached: ${S.mine.deepest || 0} / ${PF.MINE.floors}</p>`;
    return { title: '⛏️ Glitter Caves', body, focus: floors.length };
  };
  HANDLE.mine = (lp, d) => { if (d.do === 'go') { act(lp, { a: 'mine', floor: +d.n }); UI.close(lp); } };

  // ---- 📬 MAIL
  BUILD.mail = () => {
    const S = E.S, tips = [
      'Tip: the 🧰 toolbelt chooses the right tool by itself. Just face something and press USE!',
      'Tip: harvesting next to a family member can give a bonus crop. Teamwork! 🤝',
      'Tip: when 2 or more farmers ship things on the same day, the family gets bonus money.',
      'Tip: sprinklers water crops every morning. Craft them with copper ore and stone.',
      'Tip: rain waters every crop on the farm for you. 🌧️',
      'Tip: talk to villagers every day. Each farmer\'s hello counts!',
      'Tip: big logs and boulders need copper tools. Visit Bram at Anvil & Ember.',
      'Tip: the greenhouse grows crops in every season, even winter!',
      'Tip: pets love being petted every day. 🐾',
      'Tip: out-of-season seeds turn into 💤 sleepy seeds you can pick back up. Nothing is ever lost!',
    ];
    const tip = tips[S.dayCount % tips.length];
    const bds = PF.VILLAGERS.filter(v => E.isBirthday(v)).map(v => v.name);
    const fest = E.festivalToday();
    const body = `<div class="letter"><p>Dear ${esc(S.farmName)} family,</p>
      <p>Today is ${PF.SEASONS[S.season].icon} <b>${PF.SEASONS[S.season].name} ${S.day}</b>. The weather is ${PF.WEATHER.types[S.weather].icon} ${PF.WEATHER.types[S.weather].name.toLowerCase()}, and tomorrow looks ${PF.WEATHER.types[S.tomorrow].icon} ${PF.WEATHER.types[S.tomorrow].name.toLowerCase()}.</p>
      ${fest ? `<p>🎉 Today is the <b>${esc(fest.name)}</b>! Come to town between 9:00 and 17:00.</p>` : ''}
      ${bds.length ? `<p>🎂 Today is ${esc(bds.join(' and '))}'s birthday!</p>` : ''}
      <p>${esc(tip)}</p><p class="sig">With love, the Puddlewick Post 🕊️</p></div>`;
    return { title: '📬 Mailbox', body };
  };

  // ---- 🎉 FESTIVAL
  BUILD.festival = (lp, f, m) => {
    const S = E.S, F = E.festivalToday(); if (!F) { UI.close(lp); return null; }
    const best = S.festDone[F.id + S.year];
    let body;
    if (m.tab === 0) {
      body = `<div class="shopkeeper"><span>👵🏽</span><p>${F.intro.map(esc).join('<br>')}</p></div>
        <p class="m-tip">Team goals: 🥉 ${F.goals[0]} · 🥈 ${F.goals[1]} · 🥇 ${F.goals[2]} points in ${F.time} seconds. Prizes are ⭐ stars for the festival shop!</p>
        ${best != null ? `<p class="m-tip">Your best this year: ${['🥉', '🥈', '🥇'][best]}</p>` : ''}
        <div class="m-row"><button class="btn big green" data-nav data-do="start" ${E.fest ? 'disabled' : ''}>▶ Start the team game!</button></div>`;
    } else {
      body = `<p class="m-tip">You have ⭐ ${S.stars} festival stars.</p><div class="shop-grid">` + F.shop.map((row, i) => `<button class="card" data-nav data-do="buy" data-i="${i}" ${S.stars >= row.stars ? '' : 'disabled'}>${icon(row.id, 'big')}<b>${esc(E.item(row.id).name)}${row.n > 1 ? ' ×' + row.n : ''}</b><span class="price">⭐ ${row.stars}</span></button>`).join('') + '</div>';
    }
    return { title: `${F.icon} ${esc(F.name)}`, tabs: ['🎮 Game', '⭐ Festival shop'], body, cls: 'wide' };
  };
  HANDLE.festival = (lp, d) => {
    if (d.do === 'start') { act(lp, { a: 'festStart' }); UI.close(lp); }
    if (d.do === 'buy') act(lp, { a: 'festBuy', i: +d.i });
  };

  // ---- 💬 TALK (villager dialog)
  BUILD.talk = (lp, f, m) => {
    const V = PF.VILLAGERS.find(v => v.id === m.args.npc); if (!V) return null;
    const hs = E.heartsOf(V.id);
    const text = m.args.text || '';
    const shown = text.slice(0, Math.floor(m.typed));
    m.typing = shown.length < text.length;
    const st = m.args.slot >= 0 ? f.inv[m.args.slot] : null;
    const react = m.args.react ? { love: '😍', like: '😊', nice: '🙂', dislike: '😅' }[m.args.react] : '';
    const isFest = E.festivalOn() && V.id === 'odette';
    const body = `<div class="dialog"><div class="portrait"><span>${V.face}</span>${react ? `<i>${react}</i>` : ''}</div>
      <div class="d-main"><div class="d-name">${esc(V.name)} <small>${esc(V.title)}</small></div><div class="d-hearts">${hearts(hs)}${m.args.heartUp ? ' <b class="up">+💗</b>' : ''}</div>
      <p class="d-text">${esc(shown)}<span class="caret">${m.typing ? '▌' : ''}</span></p></div></div>
      <div class="m-row">
        ${isFest ? `<button class="btn green" data-nav data-do="fest">🎉 The festival!</button>` : ''}
        ${st ? `<button class="btn purple" data-nav data-do="gift">🎁 Give ${icon(st.id)} ${esc(E.stackName(st))}</button>` : ''}
        <button class="btn gray" data-nav data-do="close">👋 Bye!</button></div>
      ${m.args.gifted ? '<p class="m-tip">You already gave a gift today.</p>' : !st && m.args.slot === -1 && !m.args.react ? '<p class="m-tip">Tip: hold an item in your hotbar to give it as a gift.</p>' : ''}`;
    // start on "Bye!" so tapping USE through the chat never gives away something by accident
    return { title: '', body, cls: 'talk', focus: 1 + (isFest ? 1 : 0) + (st ? 1 : 0) };
  };
  HANDLE.talk = (lp, d, f, m) => {
    if (d.do === 'gift') { act(lp, { a: 'gift', npc: m.args.npc, slot: m.args.slot }); m.args.slot = -1; }
    if (d.do === 'fest') UI.open(lp, 'festival', {});
  };
  // ---- 🎬 SCENE (heart event)
  BUILD.scene = (lp, f, m) => {
    const V = PF.VILLAGERS.find(v => v.id === m.args.npc);
    const i = m.args.i || 0, line = m.args.lines[i] || '';
    const shown = line.slice(0, Math.floor(m.typed)); m.typing = shown.length < line.length;
    const last = i >= m.args.lines.length - 1;
    const body = `<div class="scene"><div class="scene-stage"><span class="s-face">${V.face}</span><span class="s-sparkle">✨</span><span class="s-you">${f.avatar}</span></div>
      <p class="d-text">${esc(shown)}<span class="caret">${m.typing ? '▌' : ''}</span></p>
      ${last && !m.typing && (m.args.gifts.length || m.args.money) ? `<div class="gifts">🎁 ${m.args.gifts.map(([id, n]) => `${icon(id)}×${n}`).join(' ')}${m.args.money ? ' ' + money(m.args.money) : ''}</div>` : ''}</div>
      <div class="m-row"><button class="btn ${last ? 'green' : 'blue'}" data-nav data-do="next">${last ? '💗 Thank you!' : '▶ Next'}</button></div>`;
    return { title: `💗 ${esc(V.name)}`, body, cls: 'talk' };
  };
  HANDLE.scene = (lp, d, f, m) => {
    if (d.do !== 'next') return;
    if (m.typing) { m.typed = 999; return; }
    if ((m.args.i || 0) >= m.args.lines.length - 1) { UI.close(lp); FX.confetti(1200); return; }
    m.args.i = (m.args.i || 0) + 1; m.typed = 0;
  };
  // ---- 💭 SAY (a simple message)
  BUILD.say = (lp, f, m) => ({ title: '', cls: 'talk', body: `<div class="dialog"><div class="portrait"><span>${m.args.icon || '💭'}</span></div><div class="d-main"><p class="d-text">${esc(m.args.text)}</p></div></div><div class="m-row"><button class="btn blue" data-nav data-do="close">👍 OK</button></div>` });

  UI.tick = function (lp, dt) {
    if (lp.nameT > 0) lp.nameT -= dt;
    const m = lp.menu;
    if (m && (m.kind === 'talk' || m.kind === 'scene') && m.typing) {
      m.typed += dt * 45;
      const el = lp.ui.menu.querySelector('.d-text');
      const text = m.kind === 'talk' ? m.args.text : m.args.lines[m.args.i || 0];
      if (el && text) {
        const shown = text.slice(0, Math.floor(m.typed));
        if (shown.length >= text.length) UI.render(lp);
        else el.innerHTML = esc(shown) + '<span class="caret">▌</span>';
      }
    }
  };

  // ================================================================== DAY SUMMARY (whole screen)
  UI.showSummary = function (sum, isAuth) {
    const S = E.S, el = $('summary');
    const se = PF.SEASONS[sum.season], ns = PF.SEASONS[sum.next.season], w = PF.WEATHER.types[sum.next.weather];
    const cols = sum.ship.map(r => `
      <div class="sum-col" style="--pc:${r.color}">
        <div class="sum-who"><span class="av" style="background:${r.color}">${r.avatar}</span><b>${esc(r.name)}</b></div>
        <div class="sum-items">${r.items.length ? r.items.map(it => `<span title="${esc(E.item(it.id).name)}">${icon(it.id)}<b>×${it.n}</b><small>${it.value}</small></span>`).join('') : '<small>Nothing shipped today</small>'}</div>
        <div class="sum-total">💰 <span data-count="${Math.floor(r.total)}">${Math.floor(r.total).toLocaleString()}</span></div>
        <div class="sum-today">${todayBadges(r.today)}</div>
      </div>`).join('');
    el.innerHTML = `<div class="sum-card uk-panel solid">
      <span class="kicker">End of the day</span>
      <h1 class="uk-title">${sum.passedOut ? '😴 Everyone dozed off!' : '🌙 Good night!'}</h1>
      <p class="sum-sub">${se.icon} ${se.name} ${sum.day}, year ${sum.year} is done.${sum.passedOut ? ' (It was 2am, so you were carried home. No worries!)' : ''}</p>
      <div class="sum-cols">${cols}</div>
      <div class="sum-family">
        <div>📦 Shipped: <b>💰 <span data-count="${Math.floor(sum.total)}">${Math.floor(sum.total).toLocaleString()}</span></b></div>
        ${sum.bonus ? `<div>🤝 Family teamwork bonus: <b>+${sum.bonus}</b></div>` : ''}
        <div>👛 Family wallet: <b>${money(sum.money)}</b></div>
      </div>
      ${sum.next.newSeason ? `<div class="sum-season">${ns.icon} <b>${ns.name} is here!</b> New seeds are in the shop.${sum.next.season === 0 ? ` Happy year ${sum.next.year}! 🎉` : ''}</div>` : ''}
      <p class="sum-next">☀️ Next: <b>${ns.icon} ${ns.name} ${sum.next.day}</b> · ${w.icon} ${w.name}${sum.festival ? ` · 🎉 ${esc(sum.festival.name)} today!` : ''}${sum.birthdays.length ? ` · 🎂 ${esc(sum.birthdays.join(', '))}'s birthday` : ''}</p>
      <p class="sum-saved" id="sumSaved">${isAuth ? (PF.Save.slot ? '💾 Farm saved!' : '') : '💾 The host saved the farm.'}</p>
      <button class="uk-btn primary xl shine" id="sumNext">☀️ Wake up! <span class="uk-kbd">USE</span></button>
    </div>`;
    if (window.UIKit) {
      UIKit.openModal(el);
      UIKit.stagger(el.querySelectorAll('.sum-col'), { y: 30, each: .09, delay: .2 });
      el.querySelectorAll('[data-count]').forEach(c => UIKit.countUp(c, +c.dataset.count, { duration: 1.2, format: n => Math.round(n).toLocaleString() }));
    } else el.hidden = false;
    $('sumNext').onclick = () => UI.onSummaryNext && UI.onSummaryNext();
    FX.play('win');
    if (sum.total >= 500) FX.confetti(1800);
  };
  function todayBadges(t) {
    const b = [];
    if (t.harvested) b.push(`🧺 ${t.harvested}`); if (t.watered) b.push(`💧 ${t.watered}`); if (t.fished) b.push(`🎣 ${t.fished}`);
    if (t.mined) b.push(`⛏️ ${t.mined}`); if (t.cleared) b.push(`🌿 ${t.cleared}`); if (t.gifts) b.push(`🎁 ${t.gifts}`); if (t.teamwork) b.push(`🤝 ${t.teamwork}`);
    return b.map(x => `<span>${x}</span>`).join('');
  }
  UI.hideSummary = () => { $('summary').hidden = true; };
})();
