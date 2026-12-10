/*
 * UI — draws the game state on every computer, and turns clicks/keys into actions.
 * It never changes the game state itself: buttons call Sync.act(promptId, value) and the host decides.
 */
(function () {
  'use strict';
  const C = window.CONTENT;
  let M = IslandMaps.current;          // the map of the game on screen (follows S.map)
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (v, of) => (v / of * 100).toFixed(3) + '%';
  const SPEED = () => (window.IOW ? IOW.speed : 1);

  let S = null;
  let built = false;
  let promptId = null;      // prompt currently on screen
  let sentFor = null;       // prompt we already answered from here
  let readyAt = 0;          // buttons work after this time (prompt.delay)
  let lastCoins = [], lastStars = [];
  let lastScreen = '';
  let autoTimer = null;
  let diceTimer = null;
  let resultsDone = null;

  // ------------------------------------------------------------------ helpers
  const node = id => M.nodes[id];
  const spaceType = t => IslandMaps.spaceType(t, M);
  const exitsOf = n => (n.next || []).map(e => typeof e === 'string' ? { to: e } : e);
  function canAct(P) {
    if (!P || !S) return false;
    if (P.pi == null || P.pi < 0) return true;
    const p = S.players[P.pi];
    return Net.isMine(p) || (p.away && Sync.isHost);
  }
  const who = pi => { const p = S.players[pi]; return p ? `<b style="color:${p.color}">${p.avatar} ${esc(p.name)}</b>` : ''; };
  const mods = () => (S && S.event && S.event.mods) || {};
  // the 3D board (board3d.js) when this computer can show it, otherwise the flat SVG map below
  const B3 = () => (window.Board3D && Board3D.isReady && Board3D.isReady() && document.body.classList.contains('has3d')) ? Board3D : null;
  const BTN = { green: 'go', blue: 'blue', purple: 'violet', gray: 'ghost', red: 'danger', gold: 'primary' };
  const btnCls = c => String(c || '').split(/\s+/).map(x => BTN[x] || x).join(' ');

  // ------------------------------------------------------------------ the flat map (built once per map; maps/maps.js draws it)
  let builtFor = null;
  function buildMap() {
    const svg = $('#mapSvg');
    svg.setAttribute('viewBox', `0 0 ${M.width} ${M.height}`);
    svg.innerHTML = IslandMaps.svg(M);
    svg.querySelectorAll('.node').forEach(g => g.addEventListener('click', () => nodeInfo(g.dataset.id)));
    $('#mapLayer').querySelectorAll('.token, .pick, .star-marker').forEach(t => t.remove());
    $('#mapLayer').dataset.arrows = '';
    built = true; builtFor = M.id;
  }

  // a click on a space (flat map or 3D board): a path choice if one is offered there, otherwise info about it
  function pick(id, value) {
    if (!S) return;
    const P = S.prompt;
    if (value != null) { if (P && canAct(P)) answer(value); return; }
    nodeInfo(id);
  }
  function nodeInfo(id) {
    if (!S) return;
    // arrows (path choices) take priority
    const P = S.prompt;
    if (P && P.arrows && P.arrows.some(a => a.node === id) && canAct(P)) { answer(P.arrows.find(a => a.node === id).value); return; }
    const n = node(id);
    const fog = mods().fog;
    const t = fog ? { icon: '❔', name: 'Hidden by fog', info: 'Nobody knows what is here until someone lands on it!' } : spaceType(n.type);
    const area = M.areas[n.area];
    const here = S.players.filter(p => p.node === id).map(p => `${p.avatar} ${esc(p.name)}`).join(', ');
    infoModal(`<div class="info-ic">${t.icon}</div><h3>${esc(n.name || t.name)}</h3><p>${esc(t.info)}</p>
      <p class="hint">${area.icon} ${esc(area.name)}${S.star === id ? ' · ⭐ The Star is here!' : ''}${here ? ' · ' + here : ''}</p>`);
  }

  function infoModal(html) {
    const ov = $('#infoModal');
    ov.innerHTML = `<div class="info-card uk-panel">${html}<button class="uk-btn blue" id="infoOk">OK</button></div>`;
    ov.classList.add('uk-modal');
    UIKit.openModal(ov);
    const close = () => { ov.hidden = true; };
    ov.querySelector('#infoOk').onclick = close;
    ov.onclick = e => { if (e.target === ov) close(); };
    FX.play('click');
  }

  // ------------------------------------------------------------------ render
  let lastGameId = null;
  function render(state) {
    S = state;
    if (!S) return;
    // the game's island (joiners learn it from the host's state)
    if (S.map && S.map !== IslandMaps.currentId && IslandMaps.has(S.map)) IslandMaps.use(S.map);
    if (M !== IslandMaps.current) { M = IslandMaps.current; built = false; }
    const b3 = B3();
    if (!b3 && !built) buildMap();
    if (S.gameId !== lastGameId) {      // a new game: forget the old one
      lastGameId = S.gameId;
      $('#players').innerHTML = '';
      $('#mapLayer').querySelectorAll('.token').forEach(t => t.remove());
      lastCoins = []; lastStars = []; promptId = null; sentFor = null;
    }
    const screen = S.screen === 'results' ? 'results' : 'game';
    $('#setup').hidden = true;
    document.body.classList.add('playing');
    document.body.classList.toggle('on-results', screen === 'results');
    $('#game').hidden = screen !== 'game';
    $('#results').hidden = screen !== 'results';
    if (b3) {
      setInsets(b3);
      b3.setMode(screen === 'results' ? 'results' : S.screen === 'mg' ? 'hidden' : 'game');
      b3.update(S);
    }
    if (screen === 'results') { MGView.hide(); hidePrompt(); renderResults(); lastScreen = screen; return; }
    lastScreen = screen;
    renderTop();
    renderPlayers();
    if (!b3) { if (!built) buildMap(); renderMap(); }
    renderDock();
    renderLog();
    renderPrompt();
    if (S.screen === 'mg' && S.mg) MGView.show(S); else MGView.hide();
  }

  // tell the 3D camera which parts of the screen the HUD covers, so the action stays in the open part
  let insetKey = '';
  function setInsets(b3) {
    if ($('#game').hidden) return;
    const sb = $('#sidebar').getBoundingClientRect();
    const o = { left: Math.round(sb.right * .9), top: 56, bottom: 84, right: 0 };
    const k = JSON.stringify(o);
    if (k !== insetKey) { insetKey = k; b3.setInsets(o); }
  }
  window.addEventListener('resize', () => { insetKey = ''; const b3 = B3(); if (b3) setInsets(b3); });

  function renderTop() {
    const boss = S.round % S.bossEvery === 0;
    $('#roundChip').innerHTML = `<small>Round</small><b>${Math.min(S.round, S.maxRounds)}</b><small>/ ${S.maxRounds}</small>${boss ? ' <span class="boss-tag">👹 Boss</span>' : ''}`;
    $('#roundChip').classList.toggle('last', S.round >= S.maxRounds);
    const ev = S.event;
    $('#eventChip').hidden = !ev;
    if (ev) {
      $('#eventChip').innerHTML = `<span class="ev-ic">${ev.icon}</span><span><b>${esc(ev.name)}</b><small>${esc(ev.text)}</small></span>`;
      $('#eventChip').style.setProperty('--ec', ev.color || '#3fa7ff');
    }
    const w = C.wonders[S.wonder.idx % C.wonders.length];
    const goal = S.wonderGoal;
    $('#wonderChip').innerHTML = `<span class="w-ic">${w.icon}</span><span class="w-txt"><small>Family Wonder: ${esc(w.name)}</small>
      <span class="wbar"><i style="width:${Math.min(100, S.wonder.progress / goal * 100)}%"></i></span></span>
      ${S.wonder.built.length ? `<span class="w-built">${S.wonder.built.join('')}</span>` : ''}`;
    $('#wonderChip').title = `Build it together: ${S.wonder.progress} / ${goal}. Everyone gets a reward when it's done!`;
    $('#netChip').hidden = S.mode !== 'online';
    if (S.mode === 'online') $('#netChip').innerHTML = `🌐 ${esc(Net.code || '')}`;
    $('#quitBtn').hidden = !Sync.isHost;
  }

  function rankOrder() {
    return S.players.map((p, i) => i).sort((a, b) => (S.players[b].stars - S.players[a].stars) || (S.players[b].coins - S.players[a].coins));
  }

  function renderPlayers() {
    const box = $('#players');
    if (box.children.length !== S.players.length) {
      box.innerHTML = S.players.map((p, i) => `<div class="pcard" id="pcard${i}" style="--pc:${p.color}">
        <div class="av uk-badge" style="--c:${p.color}"><span class="hat"></span><span class="emo">${p.avatar}</span></div>
        <div class="nm">${esc(p.name)}</div>
        <div class="nums"><span class="stars"></span><span class="coins"></span></div>
        <div class="items"></div>
        <div class="rank"></div><div class="tag"></div></div>`).join('');
    }
    const order = rankOrder();
    S.players.forEach((p, i) => {
      const el = $('#pcard' + i);
      el.classList.toggle('active', i === S.focus && S.screen !== 'mg');
      el.querySelector('.hat').textContent = p.hat || '';
      el.querySelector('.stars').innerHTML = `<i class="ic-star"></i><b>${p.stars}</b>`;
      el.querySelector('.coins').innerHTML = `<i class="ic-coin"></i><b>${p.coins}</b>`;
      const items = p.items.map(id => C.items.find(it => it.id === id)).filter(Boolean);
      el.querySelector('.items').innerHTML = items.map(it => `<span title="${esc(it.name)}: ${esc(it.desc)}">${it.icon}</span>`).join('') +
        Array.from({ length: Math.max(0, C.settings.bagSize - items.length) }, () => '<span class="empty"></span>').join('');
      const r = order.indexOf(i);
      el.querySelector('.rank').textContent = ['1st', '2nd', '3rd', '4th'][r];
      el.querySelector('.rank').className = 'rank r' + r;
      el.querySelector('.tag').innerHTML = p.bot ? '<span class="cpu">🤖 CPU</span>' : p.away ? '💤 away' : (S.mode === 'online' ? (Net.isMine(p) ? '🖥️ here' : '📡') : '');
      floatDiff(el, i, p.coins - (lastCoins[i] ?? p.coins), '🪙');
      floatDiff(el, i, p.stars - (lastStars[i] ?? p.stars), '⭐', true);
      lastCoins[i] = p.coins; lastStars[i] = p.stars;
    });
  }
  function floatDiff(el, i, diff, icon, big) {
    if (!diff) return;
    const f = document.createElement('div');
    f.className = 'float ' + (diff > 0 ? 'plus' : 'minus') + (big ? ' big' : '');
    f.textContent = (diff > 0 ? '+' : '') + diff + ' ' + icon;
    el.appendChild(f);
    setTimeout(() => f.remove(), 1500);
    const b3 = B3();
    if (b3 && S.screen !== 'mg') { b3.float(i, (diff > 0 ? '+' : '') + diff + ' ' + icon, diff > 0 ? 'plus' : 'minus'); return; }
    const tok = document.querySelector(`.token[data-pi="${i}"]`);
    if (tok && S.screen !== 'mg') {
      const g = document.createElement('div');
      g.className = 'tfloat ' + (diff > 0 ? 'plus' : 'minus');
      g.textContent = (diff > 0 ? '+' : '') + diff + icon;
      tok.appendChild(g);
      setTimeout(() => g.remove(), 1300);
    }
  }

  function renderMap() {
    const svg = $('#mapSvg');
    const m = mods();
    svg.classList.toggle('fog', !!m.fog);
    svg.classList.toggle('open-secret', !!(m.open && m.open.length));
    // node icons (fog hides them, except where someone stands)
    const occupied = new Set(S.players.map(p => p.node));
    svg.querySelectorAll('.node').forEach(g => {
      const id = g.dataset.id, n = node(id);
      const fogged = m.fog && !occupied.has(id) && n.type !== 'start';
      const t = spaceType(m.oopsToCoin && n.type === 'oops' ? 'coin' : n.type);
      const ic = fogged ? '❔' : t.icon;
      const txt = g.querySelector('.n-ic');
      if (txt.textContent !== ic) txt.textContent = ic;
      g.querySelector('.n-fill').setAttribute('fill', fogged ? '#9aa6c0' : t.color);
      g.classList.toggle('star-node', S.star === id);
      g.classList.toggle('here', S.players[S.focus] && S.players[S.focus].node === id);
    });
    const layer = $('#mapLayer');
    // star
    let star = layer.querySelector('.star-marker');
    if (!star) { star = document.createElement('div'); star.className = 'star-marker'; star.innerHTML = '<span>⭐</span>'; layer.appendChild(star); }
    const sn = node(S.star);
    if (sn) { star.style.left = pct(sn.x, M.width); star.style.top = pct(sn.y, M.height); star.hidden = false; } else star.hidden = true;
    // tokens
    const groups = {};
    S.players.forEach((p, i) => (groups[p.node] = groups[p.node] || []).push(i));
    S.players.forEach((p, i) => {
      let tok = layer.querySelector(`.token[data-pi="${i}"]`);
      if (!tok) {
        tok = document.createElement('div');
        tok.className = 'token'; tok.dataset.pi = i;
        tok.style.setProperty('--pc', p.color);
        tok.innerHTML = `<span class="t-hat"></span><span class="t-av">${p.avatar}</span><span class="t-steps"></span>`;
        tok.title = p.name;
        layer.appendChild(tok);
      }
      const n = node(p.node);
      const g = groups[p.node], k = g.indexOf(i), cnt = g.length;
      const off = cnt > 1 ? [[-1, -1], [1, -1], [-1, 1], [1, 1]][k] : [0, 0];
      tok.style.left = `calc(${pct(n.x, M.width)} + ${off[0] * 1.3}cqw)`;
      tok.style.top = `calc(${pct(n.y, M.height)} + ${off[1] * 1.3}cqw - 1.2cqw)`;
      tok.querySelector('.t-hat').textContent = p.hat || '';
      tok.classList.toggle('cur', i === S.focus);
      tok.classList.toggle('away', !!p.away);
      const steps = S.moving && S.moving.pi === i && S.moving.left > 0 ? S.moving.left : '';
      tok.querySelector('.t-steps').textContent = steps;
      tok.style.zIndex = i === S.focus ? 6 : 5;
    });
    // path / destination arrows
    const P = S.prompt;
    const want = P && P.arrows ? P.arrows : [];
    const key = want.map(a => a.node + a.value).join('|') + (P ? P.id : '');
    if (layer.dataset.arrows !== key) {
      layer.dataset.arrows = key;
      layer.querySelectorAll('.pick').forEach(e => e.remove());
      const mine = canAct(P);
      want.forEach((a, k) => {
        const n = node(a.node);
        const el = document.createElement('button');
        el.className = 'pick' + (mine ? '' : ' ro');
        el.style.left = pct(n.x, M.width); el.style.top = pct(n.y, M.height);
        el.innerHTML = `<span class="pk-k">${k + 1}</span><span class="pk-l">${String(a.label || '').split(' ')[0]}</span>`;
        el.title = a.label || '';
        el.onclick = e => { e.stopPropagation(); if (mine) answer(a.value); };
        layer.appendChild(el);
      });
    }
  }

  function renderLog() {
    const html = S.log.map(l => `<li>${l}</li>`).join('');
    const el = $('#log');
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }

  // ------------------------------------------------------------------ dock (turn info, dice, quick buttons)
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const dieHtml = v => v > 6 ? `<div class="die num"><b>${v}</b></div>` : `<div class="die">${Array.from({ length: 9 }, (_, k) => `<span class="${PIPS[v] && PIPS[v].includes(k + 1) ? 'pip' : ''}"></span>`).join('')}</div>`;

  function renderDock() {
    const p = S.players[S.focus];
    const html = !p ? `<span class="dw-av uk-badge" style="--c:#ffcc3d">🏝️</span><span class="dw-txt"><b>Everybody!</b><small>${S.status || ''}</small></span>`
      : `<span class="dw-av uk-badge" style="--c:${p.color}">${p.avatar}</span>
      <span class="dw-txt"><b style="color:${Family.lighten(p.color, .25)}">${esc(p.name)}</b><small>${S.status || ''}</small></span>`;
    if ($('#dockWho').dataset.h !== html) { $('#dockWho').innerHTML = html; $('#dockWho').dataset.h = html; }
    $('#dock').classList.toggle('idle', !S.prompt && !S.dice);
    // dice
    const d = S.dice;
    const box = $('#dockDice');
    clearInterval(diceTimer);
    if (!d) box.innerHTML = '';
    else if (d.rolling) {
      const spin = () => { box.innerHTML = Array.from({ length: d.n }, () => dieHtml(1 + (Math.random() * (d.max || 6) | 0))).join(''); box.classList.add('rolling'); };
      spin(); diceTimer = setInterval(spin, 70);
    } else {
      box.classList.remove('rolling');
      box.innerHTML = d.vals.map(dieHtml).join('') + (d.extra ? `<span class="dice-extra">+${d.extra}</span>` : '') + `<span class="dice-total">${d.total}</span>`;
    }
  }

  // ------------------------------------------------------------------ prompts (modal or dock buttons)
  function hidePrompt() {
    $('#modal').hidden = true;
    $('#dockBtns').innerHTML = '';
    promptId = null;
    clearTimeout(autoTimer);
  }

  function renderPrompt() {
    const P = S.prompt;
    if (!P) { if (promptId !== null) hidePrompt(); $('#dockBtns').innerHTML = ''; return; }
    const pkey = P.id + (canAct(P) ? ':m' : ':o');
    if (pkey === promptId) return;
    promptId = pkey;
    readyAt = performance.now() + (P.delay || 0) / SPEED();
    clearTimeout(autoTimer);
    const mine = canAct(P);
    const botP = P.pi >= 0 && S.players[P.pi] && S.players[P.pi].bot;
    const waitTxt = mine ? '' : botP ? `<p class="waiting">🤖 ${who(P.pi)} is thinking…</p>` : `<p class="waiting">⏳ Waiting for ${P.pi >= 0 ? who(P.pi) : 'the players'}…</p>`;
    const btns = P.buttons || [];
    const single = btns.length === 1;
    const btnHtml = btns.map((b, k) => {
      const hint = b.key ? (b.key === ' ' ? 'Space' : b.key.toUpperCase()) : (b.primary || single) ? 'Space' : '';
      const cls = btnCls(b.cls) || ((b.primary || single) ? 'primary' : '');
      return `<button class="uk-btn ${cls}" data-k="${k}" ${b.disabled || !mine ? 'disabled' : ''} title="${esc(b.tip || '')}">${b.label}${hint && mine ? `<span class="uk-kbd">${hint}</span>` : ''}</button>`;
    }).join('');

    if (P.style === 'dock') {
      $('#modal').hidden = true;
      $('#dockBtns').innerHTML = (P.title ? `<div class="dock-q">${P.title}${P.body ? `<small>${P.body}</small>` : ''}</div>` : '') +
        `<div class="dock-row">${btnHtml}</div>` + waitTxt;
      wire($('#dockBtns'), P, mine);
    } else {
      $('#dockBtns').innerHTML = '';
      const card = $('#modalCard');
      card.style.setProperty('--mc', P.color || '#3fa7ff');
      card.className = 'modal-card uk-panel' + (P.wide ? ' wide' : '');
      card.innerHTML = `<div class="m-glow"></div><div class="m-icon">${P.icon || '✨'}</div><h2>${P.title || ''}</h2>
        <div class="m-body">${P.body || ''}${P.wheel ? wheelHtml(P.wheel) : ''}${P.timer ? timerHtml(P.timer) : ''}</div>
        <div class="m-btns">${btnHtml}</div>${waitTxt}`;
      const wasHidden = $('#modal').hidden;
      $('#modal').hidden = false;
      if (wasHidden) UIKit.openModal($('#modal'));
      else { card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); }
      wire(card, P, mine);
      if (P.wheel) spinWheel(card, P.wheel);
      if (P.timer) wireTimer(card, P.timer);
    }
    if (P.delay && mine) {
      const els = document.querySelectorAll('#modalCard .m-btns .uk-btn, #dockBtns .uk-btn');
      els.forEach(b => b.classList.add('wait'));
      setTimeout(() => els.forEach(b => b.classList.remove('wait')), (P.delay || 0) / SPEED());
    }
    const ae = document.activeElement;
    if (ae && ae !== document.body && ae.blur) ae.blur();   // so Space doesn't re-click an old button
    if (mine && window.IOW && IOW.autoplay) autoTimer = setTimeout(() => autoAnswer(P), Math.max(60, (P.delay || 0) / SPEED() + 250 / SPEED()));
  }

  function wire(root, P, mine) {
    root.querySelectorAll('button[data-k]').forEach(b => b.onclick = () => {
      if (!mine) return;
      const btn = P.buttons[+b.dataset.k];
      if (!btn.disabled) answer(btn.value);
    });
  }

  function answer(v) {
    const P = S && S.prompt;
    if (!P || sentFor === P.id || !canAct(P)) return;
    if (performance.now() < readyAt) return;
    sentFor = P.id;
    FX.play('click');
    document.querySelectorAll('#modalCard .m-btns .uk-btn, #dockBtns .uk-btn').forEach(b => b.disabled = true);
    Sync.act(P.id, v);
  }

  function autoAnswer(P) {
    if (!S || !S.prompt || S.prompt.id !== P.id) return;
    const ok = (P.buttons || []).filter(b => !b.disabled);
    let v;
    if (P.arrows && P.arrows.length) v = P.arrows[Math.random() * P.arrows.length | 0].value;
    else if (ok.length) {
      const prim = ok.find(b => b.primary);
      v = (prim && Math.random() < (IOW.altBias ? 0.2 : 0.65) ? prim : ok[Math.random() * ok.length | 0]).value;
    }
    if (v !== undefined) answer(v);
  }

  function promptKey(e) {
    const P = S && S.prompt;
    if (!P || !canAct(P)) return false;
    const k = e.key.toLowerCase();
    const btns = P.buttons || [];
    let b = btns.find(x => x.key && x.key.toLowerCase() === k && !x.disabled);
    if (!b && (k === ' ' || k === 'enter')) b = btns.find(x => x.primary && !x.disabled) || (btns.length === 1 && !btns[0].disabled ? btns[0] : null);
    if (!b && P.arrows && (k === 'arrowleft' || k === 'arrowright')) {
      const a = P.arrows[k === 'arrowleft' ? 0 : P.arrows.length - 1];
      if (a) { e.preventDefault(); answer(a.value); return true; }
    }
    if (b) { e.preventDefault(); answer(b.value); return true; }
    return false;
  }

  // lucky / whirlpool wheel
  function wheelHtml(w) {
    const n = w.slices.length;
    const cols = ['#ffd166', '#7bd44f', '#6cc0ff', '#ff9fd8', '#b98bff', '#ffb36b', '#5fe3d0', '#ff8a8a'];
    const grad = w.slices.map((s, k) => `${cols[k % cols.length]} ${k * 360 / n}deg ${(k + 1) * 360 / n}deg`).join(',');
    const labels = w.slices.map((s, k) => {
      const a = (k + 0.5) * 360 / n;
      return `<span class="wl" style="transform:rotate(${a}deg) translateY(-78px) rotate(${-a}deg)">${s.icon}</span>`;
    }).join('');
    return `<div class="wheel-wrap"><div class="wheel-ptr">▼</div><div class="wheel" style="background:conic-gradient(${grad})">${labels}</div></div>
      <p class="wheel-res" hidden>${w.slices[w.result].icon} <b>${esc(w.slices[w.result].text)}</b></p>`;
  }
  function spinWheel(card, w) {
    const el = card.querySelector('.wheel');
    const n = w.slices.length;
    const target = 360 * 5 + (360 - (w.result + 0.5) * 360 / n) + (Math.random() - .5) * (300 / n);
    const dur = 2.2 / SPEED();
    requestAnimationFrame(() => { el.style.transition = `transform ${dur}s cubic-bezier(.15,.85,.25,1)`; el.style.transform = `rotate(${target}deg)`; });
    const tickIv = setInterval(() => FX.play('click'), 140 / SPEED());
    setTimeout(() => { clearInterval(tickIv); const r = card.querySelector('.wheel-res'); if (r) r.hidden = false; FX.play('card'); }, dur * 1000);
  }

  // countdown timer for real-life challenges (local to each computer)
  function timerHtml(secs) {
    return `<div class="timer"><button class="uk-btn violet sm" data-timer>⏱ Start ${secs}s timer</button><div class="tbar"><i></i></div><b class="tnum">${secs}</b></div>`;
  }
  function wireTimer(card, secs) {
    const btn = card.querySelector('[data-timer]');
    let iv = null;
    btn.onclick = () => {
      btn.disabled = true;
      let left = secs;
      FX.play('pop');
      iv = setInterval(() => {
        if (!card.isConnected || card.querySelector('[data-timer]') !== btn) { clearInterval(iv); return; }
        left--;
        card.querySelector('.tnum').textContent = left;
        card.querySelector('.tbar i').style.width = (left / secs * 100) + '%';
        if (left <= 3 && left > 0) FX.play('click');
        if (left <= 0) { clearInterval(iv); card.querySelector('.tnum').textContent = '⏰'; FX.play('bad'); }
      }, 1000);
    };
  }

  // ------------------------------------------------------------------ effects from the host
  function fx(e) {
    if (!e) return;
    const b3 = B3();
    if (b3 && (e.k === 'flash' || e.k === 'burst' || e.k === 'cine')) { b3.fx(e); return; }
    switch (e.k) {
      case 'snd': MG.play(e.n); break;
      case 'confetti': FX.confetti(e.ms || 2000); break;
      case 'toast': FX.toast(e.text); break;
      case 'banner': banner(e); break;
      case 'flash': {
        const g = document.querySelector(`.node[data-id="${e.node}"]`);
        if (g) { g.classList.remove('flash'); void g.getBBox(); g.classList.add('flash'); }
        break;
      }
      case 'burst': {
        const n = node(e.node);
        if (!n) break;
        const b = document.createElement('div');
        b.className = 'burst';
        b.textContent = e.icon || '✨';
        b.style.left = pct(n.x, M.width); b.style.top = pct(n.y, M.height);
        $('#mapLayer').appendChild(b);
        setTimeout(() => b.remove(), 1200);
        break;
      }
    }
  }
  let bannerTimer = null;
  function banner(e) {
    const b = $('#banner');
    b.style.setProperty('--bc', e.color || '#ffcc3d');
    b.innerHTML = `<span class="b-ic uk-badge" style="--c:${e.color || '#ffcc3d'}">${e.icon || '✨'}</span>
      <span class="b-txt"><span class="b-t">${e.text}</span>${e.sub ? `<small>${e.sub}</small>` : ''}</span>`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), (e.ms || 1300) / SPEED());
  }

  // ------------------------------------------------------------------ results
  function renderResults() {
    const F = S.final;
    if (!F) return;
    if (resultsDone === F.gameId) return;
    resultsDone = F.gameId;
    // save passports for the players sitting at THIS computer
    const fresh = {};
    F.rows.forEach(r => {
      const p = S.players[r.pi];
      if (Net.isMine(p) && !p.away && !(window.IOW && IOW.noPassport)) {
        try { fresh[r.pi] = Passport.record(p.name, F.gameId, r.g); } catch (e) { console.warn(e); }
      }
    });
    $('#teamSummary').innerHTML = F.team;
    // podium: places 1-3 (ties share a place)
    // tied players share one step of the podium ("Mum & Leo")
    const podList = [];
    F.rows.filter(r => r.place < 3).forEach(r => {
      const p = S.players[r.pi], e = podList.find(x => x.place === r.place + 1);
      if (e) { e.name += ' & ' + p.name; e.avatar += p.avatar; e.duo = true; return; }
      podList.push({ place: r.place + 1, name: p.name, avatar: p.avatar, color: p.color, sub: `⭐ ${r.stars} · 🪙 ${r.coins}` });
    });
    UIKit.podium($('#podium'), podList);
    podList.forEach(e => { if (e.duo) { const b = document.querySelector(`#podium .pd[data-place="${e.place}"] .uk-badge`); if (b) b.classList.add('duo'); } });
    $('#resultList').innerHTML = F.rows.map((r, k) => {
      const p = S.players[r.pi];
      const st = fresh[r.pi];
      return `<div class="rcard uk-panel" style="--pc:${p.color}">
        <div class="r-place">${['1st', '2nd', '3rd', '4th'][r.place] || ''}</div>
        <div class="r-av uk-badge" style="--c:${p.color}">${r.place === 0 ? '<span class="crown">👑</span>' : ''}<span class="r-hat">${p.hat || ''}</span>${p.avatar}</div>
        <div class="r-main">
          <div class="r-name">${esc(p.name)}${p.bot ? ' <span class="uk-chip cpu">🤖 CPU buddy</span>' : ''}</div>
          ${r.bonus.length ? `<div class="r-detail">Bonus: ${r.bonus.map(b => `${b.icon} ${esc(b.name)}`).join(', ')}</div>` : ''}
          <div class="awards">${r.awards.map(a => `<div class="award"><span class="a-ic">${a.icon}</span><span><b>${esc(a.title)}</b><small>${esc(a.desc)}</small></span></div>`).join('')}</div>
          ${st && st.length ? `<div class="new-stamps">📔 New passport stamp${st.length > 1 ? 's' : ''}: ${st.map(s => `<span title="${esc(s.desc)}">${s.icon} ${esc(s.name)}</span>`).join('')}</div>` : ''}
        </div>
        <div class="r-total"><span class="r-stars"><i class="ic-star"></i><b data-n="${r.stars}">0</b></span><small><i class="ic-coin"></i>${r.coins}</small></div>
      </div>`;
    }).join('');
    document.querySelectorAll('#resultList .r-stars b').forEach((b, k) => UIKit.countUp(b, +b.dataset.n, { delay: 1.2 + k * .15 }));
    UIKit.stagger(document.querySelectorAll('#results .res-head, #resultList .rcard, #results .res-actions'), { each: .12, delay: .9, y: 30 });
    $('#againBtn').hidden = !Sync.isHost;
    $('#againWait').hidden = Sync.isHost;
    FX.play('win');
    FX.confetti(5000);
    window.scrollTo(0, 0);
  }

  function lostHost() {
    const ov = $('#infoModal');
    ov.innerHTML = `<div class="info-card"><div class="info-ic">📡</div><h3>Lost connection to the host</h3>
      <p>The computer that hosted the game went away. Ask them to host a new room!</p>
      <a class="uk-btn go" href="${location.pathname}">Back to the start</a></div>`;
    ov.classList.add('uk-modal');
    ov.hidden = false;
    ov.onclick = null;
  }

  // ------------------------------------------------------------------ input
  document.addEventListener('keydown', e => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (!$('#infoModal').hidden) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const b = $('#infoOk') || $('#infoModal a'); if (b) b.click(); } return; }
    if (document.querySelector('.passport-ov:not([hidden])')) return;
    if (MGView.key(e, true)) return;
    if (e.repeat) { if (e.key === ' ') e.preventDefault(); return; }
    if (!S || $('#game').hidden) return;
    if (promptKey(e)) return;
    if (e.key === ' ') e.preventDefault();
  });
  document.addEventListener('keyup', e => { MGView.key(e, false); });

  window.UI = { render, fx, lostHost, infoModal, get state() { return S; }, answer, pick, canAct };
})();
