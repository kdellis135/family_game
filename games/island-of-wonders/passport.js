/*
 * ISLAND PASSPORT — long-term progress, saved in this computer's localStorage per family member's NAME.
 * Stamps, hats and lifetime stats. Stamps and hats are defined in content-data.js.
 * In online games every computer saves the passports of the players sitting at it.
 */
(function () {
  const KEY = 'familyGame.islandOfWonders.passport.v1';
  const C = window.CONTENT;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const keyOf = name => String(name || '').trim().toLowerCase();

  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.people) return d; } catch (e) { /* ignore */ }
    return { people: {} };
  }
  function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* ignore */ } }

  function blank(name) {
    return { name, games: 0, wins: 0, stars: 0, coins: 0, mgWins: 0, quizRight: 0, bestStars: 0,
      minigamesPlayed: {}, mapsPlayed: {}, stamps: {}, hat: '🧢', seen: [], last: null };
  }
  function get(d, name) {
    const k = keyOf(name);
    if (!d.people[k]) d.people[k] = blank(String(name).trim());
    const r = d.people[k];
    Object.keys(blank('')).forEach(f => { if (r[f] === undefined) r[f] = blank('')[f]; });
    return r;
  }

  function hatUnlocked(r, h) { return !h.stamp || !!r.stamps[h.stamp]; }

  const Passport = {
    hatFor(name) {
      const r = load().people[keyOf(name)];
      if (!r) return '🧢';
      const h = C.hats.find(x => x.icon === r.hat);
      return h && hatUnlocked(r, h) ? r.hat : '🧢';
    },

    /**
     * Save one player's finished game. g = game stats (see stamps in content-data.js).
     * Returns the stamps earned for the first time. Safe to call twice for the same game.
     */
    record(name, gameId, g) {
      const d = load();
      const r = get(d, name);
      if (r.seen.includes(gameId)) return [];
      r.seen.push(gameId); r.seen = r.seen.slice(-20);
      r.games++; r.stars += g.stars; r.coins += g.coins; r.mgWins += g.mgWins; r.quizRight += g.quizRight;
      if (g.champion) r.wins++;
      r.bestStars = Math.max(r.bestStars, g.stars);
      (g.minigames || []).forEach(id => { r.minigamesPlayed[id] = (r.minigamesPlayed[id] || 0) + 1; });
      if (g.map) r.mapsPlayed[g.map] = (r.mapsPlayed[g.map] || 0) + 1;
      r.last = new Date().toISOString().slice(0, 10);
      const fresh = [];
      C.stamps.forEach(s => {
        if (r.stamps[s.id]) return;
        let ok = false;
        try { ok = !!s.check(g, r); } catch (e) { console.warn('stamp check failed', s.id, e); }
        if (ok) { r.stamps[s.id] = r.last; fresh.push(s); }
      });
      save(d);
      return fresh;
    },

    /** Shows the passport book. `onClose` is called when it closes. */
    open(onClose) {
      const d = load();
      const roster = Family.loadPlayers();
      const names = [];
      roster.forEach(p => { if (!names.some(n => keyOf(n) === keyOf(p.name))) names.push(p.name); });
      Object.values(d.people).forEach(r => { if (!names.some(n => keyOf(n) === keyOf(r.name))) names.push(r.name); });
      let sel = names[0];

      const ov = document.createElement('div');
      ov.className = 'passport-ov';
      document.body.appendChild(ov);
      const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose(); };
      const onKey = e => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', onKey);
      ov.addEventListener('click', e => { if (e.target === ov) close(); });

      function render() {
        const dd = load();
        const r = get(dd, sel);
        const rp = roster.find(p => keyOf(p.name) === keyOf(sel));
        const av = rp ? rp.avatar : '🙂', col = rp ? rp.color : '#3fa7ff';
        const got = C.stamps.filter(s => r.stamps[s.id]).length;
        ov.innerHTML = `
          <div class="passport">
            <button class="pp-close" title="Close">✖</button>
            <div class="pp-head"><span class="pp-book">📔</span><div><h2>Island Passport</h2><p>Stamps, hats and records. Saved on this computer.</p></div></div>
            <div class="pp-tabs">${names.map(n => `<button class="${keyOf(n) === keyOf(sel) ? 'sel' : ''}" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>
            <div class="pp-body">
              <div class="pp-who" style="--pc:${col}">
                <div class="pp-av" style="background:${Family.lighten(col, .6)}"><span class="pp-hat">${r.hat || ''}</span>${av}</div>
                <div class="pp-name">${esc(r.name)}</div>
                <div class="pp-stats">
                  <div><b>${r.games}</b><small>games</small></div>
                  <div><b>${r.wins}</b><small>🏆 wins</small></div>
                  <div><b>${r.stars}</b><small>⭐ stars</small></div>
                  <div><b>${r.mgWins}</b><small>🎮 mini-game wins</small></div>
                  <div><b>${r.bestStars}</b><small>best ⭐ in a game</small></div>
                  <div><b>${got}/${C.stamps.length}</b><small>stamps</small></div>
                </div>
              </div>
              <h3>Stamps</h3>
              <div class="pp-stamps">${C.stamps.map(s => `
                <div class="pp-stamp ${r.stamps[s.id] ? 'got' : ''}" title="${esc(s.desc)}">
                  <span>${r.stamps[s.id] ? s.icon : '🔒'}</span><b>${esc(s.name)}</b><small>${esc(s.desc)}</small>
                </div>`).join('')}</div>
              <h3>Token hats <small>click one to wear it</small></h3>
              <div class="pp-hats">${C.hats.map(h => {
                const ok = hatUnlocked(r, h);
                const st = C.stamps.find(s => s.id === h.stamp);
                return `<button class="pp-hat-btn ${r.hat === h.icon ? 'sel' : ''}" ${ok ? '' : 'disabled'} data-hat="${h.icon}"
                  title="${ok ? esc(h.name) : 'Unlock with the stamp: ' + esc(st ? st.name : '')}">
                  <span>${ok ? (h.icon || '🚫') : '🔒'}</span><small>${ok ? esc(h.name) : esc(st ? st.icon + ' ' + st.name : '')}</small></button>`;
              }).join('')}</div>
            </div>
          </div>`;
        ov.querySelector('.pp-close').onclick = close;
        ov.querySelectorAll('.pp-tabs button').forEach(b => b.onclick = () => { sel = b.dataset.n; FX.play('click'); render(); });
        ov.querySelectorAll('.pp-hat-btn').forEach(b => b.onclick = () => {
          const d2 = load(); get(d2, sel).hat = b.dataset.hat; save(d2); FX.play('pop'); render();
        });
      }
      render();
      FX.play('card');
    },
  };

  window.Passport = Passport;
})();
