/*
 * Family roster shared by every game.
 * Players are saved in localStorage so you only set names/avatars once.
 *
 *   Family.loadPlayers()      -> all 4 roster slots [{name, avatar, color, active}]
 *   Family.activePlayers()    -> only the ones marked "Playing"
 *   Family.mountRosterEditor(element, {min, max, onChange})
 */
(function () {
  const AVATARS = ['🦊','🐼','🐸','🦄','🐯','🐧','🐙','🐲','🐰','🦁','🐨','🐵','🦖','🐱','🐶','🦉','🐝','🐢','🦈','🐻'];
  const COLORS = ['#ff5d73','#3fa7ff','#2ecc71','#ffb020','#a66bff','#ff7ad9','#15c3c3','#ff8a3d'];
  const KEY = 'familyGame.players.v1';

  const DEFAULT = [
    { name: 'Player 1', avatar: '🦊', color: COLORS[0], active: true },
    { name: 'Player 2', avatar: '🐼', color: COLORS[1], active: true },
    { name: 'Player 3', avatar: '🐸', color: COLORS[2], active: true },
    { name: 'Player 4', avatar: '🦄', color: COLORS[4], active: true },
  ];

  function loadPlayers() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(p) && p.length === 4) return p;
    } catch (e) { /* ignore */ }
    return JSON.parse(JSON.stringify(DEFAULT));
  }
  function savePlayers(players) { localStorage.setItem(KEY, JSON.stringify(players)); }
  function activePlayers() { return loadPlayers().filter(p => p.active); }

  // Online lobbies switch everyone but one player to "sitting out" on this computer.
  // These remember and restore the shared-computer picks around that.
  const SAVED_KEY = 'familyGame.localActive.v1';
  function soloForOnline() {
    if (localStorage.getItem(SAVED_KEY)) return;
    const ps = loadPlayers();
    localStorage.setItem(SAVED_KEY, JSON.stringify(ps.map(p => p.active)));
    const first = Math.max(0, ps.findIndex(p => p.active));
    ps.forEach((p, i) => { p.active = i === first; });
    savePlayers(ps);
  }
  function restoreLocal() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SAVED_KEY)); } catch (e) { /* ignore */ }
    localStorage.removeItem(SAVED_KEY);
    const ps = loadPlayers();
    if (!Array.isArray(saved) || saved.length !== ps.length) return;
    ps.forEach((p, i) => { p.active = !!saved[i]; });
    savePlayers(ps);
  }

  function lighten(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * amt); g = Math.round(g + (255 - g) * amt); b = Math.round(b + (255 - b) * amt);
    return `rgb(${r},${g},${b})`;
  }

  function mountRosterEditor(el, opts = {}) {
    const min = opts.min || 1, max = opts.max || 4;
    let players = loadPlayers();

    function commit() {
      savePlayers(players);
      if (opts.onChange) opts.onChange(players.filter(p => p.active));
    }

    function render() {
      el.innerHTML = '';
      el.classList.add('roster');
      players.forEach((p, i) => {
        const card = document.createElement('div');
        card.className = 'roster-card' + (p.active ? '' : ' off');
        card.style.borderColor = p.active ? p.color : 'transparent';

        const toggle = document.createElement('button');
        toggle.className = 'toggle';
        toggle.textContent = p.active ? '✔ Playing' : 'Sitting out';
        toggle.onclick = () => {
          const activeCount = players.filter(x => x.active).length;
          if (p.active && activeCount <= min) { window.FX && FX.toast(`Need at least ${min} player${min > 1 ? 's' : ''}`); return; }
          if (!p.active && activeCount >= max) { window.FX && FX.toast(`This game allows up to ${max} players`); return; }
          p.active = !p.active; commit(); render();
        };

        const av = document.createElement('button');
        av.className = 'avatar-btn';
        av.textContent = p.avatar;
        av.title = 'Pick an avatar';
        av.style.background = lighten(p.color, .7);

        const grid = document.createElement('div');
        grid.className = 'avatar-grid';
        grid.hidden = true;
        AVATARS.forEach(a => {
          const b = document.createElement('button');
          b.textContent = a;
          b.onclick = (e) => { e.stopPropagation(); p.avatar = a; commit(); render(); };
          grid.appendChild(b);
        });
        av.onclick = (e) => { e.stopPropagation(); grid.hidden = !grid.hidden; };

        const name = document.createElement('input');
        name.type = 'text';
        name.maxLength = 12;
        name.value = p.name;
        name.placeholder = 'Name';
        name.oninput = () => { p.name = name.value.trim() || `Player ${i + 1}`; savePlayers(players); };
        name.onchange = commit;

        const sw = document.createElement('div');
        sw.className = 'swatches';
        COLORS.forEach(c => {
          const s = document.createElement('span');
          s.className = 'swatch' + (c === p.color ? ' sel' : '');
          s.style.background = c;
          s.onclick = () => { p.color = c; commit(); render(); };
          sw.appendChild(s);
        });

        card.append(toggle, av, grid, name, sw);
        el.appendChild(card);
      });
    }

    // Respect the game's max: if too many are active, switch off the extras.
    let count = 0;
    players.forEach(p => { if (p.active) { count++; if (count > max) p.active = false; } });
    if (players.filter(p => p.active).length < min) players.slice(0, min).forEach(p => p.active = true);
    savePlayers(players);

    document.addEventListener('click', () => el.querySelectorAll('.avatar-grid').forEach(g => g.hidden = true));
    render();
    return { refresh: () => { players = loadPlayers(); render(); } };
  }

  window.Family = { AVATARS, COLORS, loadPlayers, savePlayers, activePlayers, soloForOnline, restoreLocal, mountRosterEditor, lighten };
})();
