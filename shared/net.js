/*
 * ONLINE PLAY: peer-to-peer (WebRTC via PeerJS), so it works on static hosting like GitHub Pages.
 * One device HOSTS and gets a room code; other devices JOIN with the code.
 * Every device can have one or more players sitting at it.
 *
 * ---------------------------------------------------------------- Net (low level)
 *   Net.role            'local' | 'host' | 'client'
 *   Net.myId            this device's id ('local' when not online)
 *   Net.code            room code (host and client)
 *   Net.isMine(player)  true if the player sits at this device
 *   Net.send(msg)       to the host. On the host (or local) it loops back to the host's own
 *                       'message' handlers, so game code can always just Net.send(action)
 *   Net.broadcast(msg)  host → every client
 *   Net.sendTo(deviceId, msg)
 *   Net.on('message', (msg, fromDeviceId) => {})
 *   Net.on('peer-join' | 'peer-leave', deviceId => {})
 *   Net.on('disconnected', () => {})          client lost the host
 *   Net.leave()
 *
 * ---------------------------------------------------------------- Lobby (UI)
 *   Lobby.mount(el, {
 *     gameId: 'island-of-wonders',     // keeps rooms of different games apart
 *     min: 2, max: 4,                  // total players
 *     getSettings: () => ({...}),      // read on the host when Start is pressed
 *     onModeChange: mode => {},        // 'local' | 'host' | 'join' (e.g. hide settings when joining)
 *     onStart: ({ mode, isHost, players, settings }) => {},  // called on EVERY device
 *   })
 *   players = [{ id, name, avatar, color, device }]
 *
 *   A link like  .../game/?join=ABCDE  opens the Join tab with the code filled in.
 */
(function () {
  const PREFIX = 'familygamenight-v1-';
  const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  const listeners = {};
  function emit(ev, ...args) { (listeners[ev] || []).slice().forEach(fn => { try { fn(...args); } catch (e) { console.error(e); } }); }

  const Net = {
    role: 'local', myId: 'local', code: null, peer: null, hostConn: null, conns: new Map(),

    on(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); return () => Net.off(ev, fn); },
    off(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
    isMine(p) { return p && p.device === Net.myId; },
    isHostOrLocal() { return Net.role !== 'client'; },

    send(msg) {
      if (Net.role === 'client') { if (Net.hostConn && Net.hostConn.open) Net.hostConn.send(msg); }
      else emit('message', msg, Net.myId);
    },
    broadcast(msg) {
      if (Net.role !== 'host') return;
      Net.conns.forEach(c => { if (c.open) c.send(msg); });
    },
    sendTo(id, msg) {
      if (id === Net.myId) { emit('message', msg, Net.myId); return; }
      const c = Net.conns.get(id);
      if (c && c.open) c.send(msg);
    },

    async host(gameId) {
      await loadPeerJS();
      let lastErr;
      for (let k = 0; k < 6; k++) {
        const code = Array.from({ length: 5 }, () => CODE_CHARS[Math.random() * CODE_CHARS.length | 0]).join('');
        try {
          const peer = await openPeer(PREFIX + gameId + '-' + code);
          Net.peer = peer; Net.code = code; Net.role = 'host'; Net.myId = peer.id;
          peer.on('connection', conn => {
            conn.on('open', () => { Net.conns.set(conn.peer, conn); emit('peer-join', conn.peer); });
            conn.on('data', d => emit('message', d, conn.peer));
            conn.on('close', () => { if (Net.conns.delete(conn.peer)) emit('peer-leave', conn.peer); });
            conn.on('error', () => { if (Net.conns.delete(conn.peer)) emit('peer-leave', conn.peer); });
          });
          return code;
        } catch (e) { lastErr = e; if (e.type !== 'unavailable-id') break; }
      }
      throw lastErr || new Error('Could not create a room');
    },

    async join(gameId, code) {
      await loadPeerJS();
      code = String(code).trim().toUpperCase();
      const peer = await openPeer();
      const conn = peer.connect(PREFIX + gameId + '-' + code, { reliable: true, serialization: 'json' });
      await new Promise((resolve, reject) => {
        const fail = () => { clearTimeout(to); reject(new Error(`No game found with code ${code}`)); };
        const to = setTimeout(fail, 12000);
        conn.on('open', () => { clearTimeout(to); resolve(); });
        peer.on('error', e => { if (e.type === 'peer-unavailable') fail(); });
      });
      Net.peer = peer; Net.hostConn = conn; Net.code = code; Net.role = 'client'; Net.myId = peer.id;
      conn.on('data', d => emit('message', d, conn.peer));
      conn.on('close', () => emit('disconnected'));
    },

    leave() {
      try { Net.conns.forEach(c => c.close()); if (Net.hostConn) Net.hostConn.close(); if (Net.peer) Net.peer.destroy(); } catch (e) { /* ignore */ }
      Net.conns.clear(); Net.hostConn = null; Net.peer = null; Net.code = null;
      Net.role = 'local'; Net.myId = 'local';
    },
  };

  function loadPeerJS() {
    if (window.Peer) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PEERJS_URL;
      s.onload = res;
      s.onerror = () => rej(new Error('Could not load online play. Are you connected to the internet?'));
      document.head.appendChild(s);
    });
  }

  function openPeer(id) {
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      let opened = false;
      peer.on('open', () => { opened = true; resolve(peer); });
      peer.on('error', e => { if (!opened) { peer.destroy(); reject(e); } else console.warn('[net]', e.type, e.message); });
      peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 1000); });
    });
  }

  window.addEventListener('beforeunload', () => { if (Net.peer) Net.peer.destroy(); });

  // =================================================================== Lobby UI
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function mount(el, opts) {
    const min = opts.min || 1, max = opts.max || 4;
    const params = new URLSearchParams(location.search);
    let mode = params.get('join') ? 'join' : 'local';
    let started = false;
    let remote = new Map();      // host: deviceId -> players[]
    let lastList = [];           // client: list shown from host
    const unsubs = [];

    // Online play usually means one person per computer, so Host/Join start with
    // only the first player "Playing" here (the others sit out, but can still be
    // switched on for a shared computer). The local "who's playing" picks are
    // remembered and put back when you return to "This computer".
    function applyModeRoster(m) {
      if (m === 'local') Family.restoreLocal(); else Family.soloForOnline();
    }

    el.innerHTML = `
      <div class="lobby-tabs">
        <button data-mode="local">🖥️ This computer</button>
        <button data-mode="host">🌐 Host online</button>
        <button data-mode="join">🔗 Join online</button>
      </div>
      <div class="lobby-panel"></div>`;
    const panel = el.querySelector('.lobby-panel');
    el.querySelectorAll('.lobby-tabs button').forEach(b => b.onclick = () => {
      if (started || b.dataset.mode === mode) return;
      Net.leave(); remote.clear(); lastList = [];
      mode = b.dataset.mode; FX && FX.play('click'); render();
    });

    function myPlayers() {
      return Family.activePlayers().map(p => ({ name: p.name, avatar: p.avatar, color: p.color }));
    }

    function hostList() {
      const list = myPlayers().map(p => ({ ...p, device: Net.myId }));
      remote.forEach((ps, dev) => ps.forEach(p => list.push({ ...p, device: dev })));
      return list;
    }

    function finalize(list) {
      const used = new Set();
      return list.map((p, i) => {
        let color = p.color;
        if (used.has(color)) color = Family.COLORS.find(c => !used.has(c)) || color;
        used.add(color);
        return { id: 'p' + i, name: p.name, avatar: p.avatar, color, device: p.device };
      });
    }

    function listHtml(list) {
      if (!list.length) return '<p class="lobby-hint">No players yet…</p>';
      return `<div class="lobby-list">${list.map(p => `
        <div class="lobby-chip" style="border-color:${p.color}">
          <span class="lc-av" style="background:${Family.lighten(p.color, .6)}">${p.avatar}</span>
          <span>${esc(p.name)}</span>
          ${p.device === Net.myId ? '<small>this device</small>' : '<small>📡 online</small>'}
        </div>`).join('')}</div>`;
    }

    function rosterBlock(title) {
      return `<h4>${title}</h4><div class="lobby-roster"></div>`;
    }

    function mountRoster(minHere, maxHere, onChange) {
      Family.mountRosterEditor(panel.querySelector('.lobby-roster'), { min: minHere, max: maxHere, onChange });
    }

    function startError(n) {
      if (n < min) return `Need at least ${min} players (have ${n})`;
      if (n > max) return `Too many players: this game allows up to ${max}`;
      return '';
    }

    function doStart(players, settings, isHost) {
      started = true;
      unsubs.forEach(u => u());
      opts.onStart({ mode: Net.role === 'local' ? 'local' : 'online', isHost, players, settings });
    }

    function render() {
      el.querySelectorAll('.lobby-tabs button').forEach(b => b.classList.toggle('sel', b.dataset.mode === mode));
      applyModeRoster(mode);
      if (opts.onModeChange) opts.onModeChange(mode);

      if (mode === 'local') {
        panel.innerHTML = rosterBlock(`Who's playing? <small>(${min}–${max} players on this computer)</small>`) +
          `<div class="lobby-actions"><button class="btn big green" data-start>▶ Start!</button></div>`;
        mountRoster(min, max);
        panel.querySelector('[data-start]').onclick = () => {
          const ps = myPlayers();
          const err = startError(ps.length);
          if (err) { FX.toast(err); return; }
          Net.leave();
          doStart(finalize(ps.map(p => ({ ...p, device: 'local' }))), opts.getSettings ? opts.getSettings() : {}, true);
        };
      }

      else if (mode === 'host') {
        panel.innerHTML = rosterBlock('Who is playing on <u>this</u> computer?') + `
          <p class="lobby-hint">Others sit out here. They play from their own computers. Sharing this computer? Switch them back on.</p>
          <div class="lobby-room"><button class="btn big blue" data-create>🌐 Create a room</button></div>`;
        const refresh = () => {
          if (Net.role !== 'host') return;
          const list = hostList();
          Net.broadcast({ t: 'lobby-list', list });
          const box = panel.querySelector('.lobby-players');
          if (box) box.innerHTML = listHtml(list);
          const btn = panel.querySelector('[data-start]');
          const err = startError(list.length);
          if (btn) { btn.disabled = !!err; panel.querySelector('.lobby-err').textContent = err; }
        };
        mountRoster(1, max, refresh);
        panel.querySelector('[data-create]').onclick = async (e) => {
          const b = e.currentTarget;
          b.disabled = true; b.textContent = 'Creating room…';
          try {
            const code = await Net.host(opts.gameId);
            const link = location.href.split('?')[0].split('#')[0] + '?join=' + code;
            panel.querySelector('.lobby-room').innerHTML = `
              <div class="room-code">Room code <b>${code}</b></div>
              <p class="lobby-hint">On the other computers, open this game, click <b>🔗 Join online</b> and type the code, or share this link:<br>
                <input class="lobby-link" readonly value="${link}"> <button class="btn small gray" data-copy>Copy</button></p>
              <h4>Players in the room</h4><div class="lobby-players"></div>
              <div class="lobby-actions"><button class="btn big green" data-start>▶ Start game!</button></div>
              <p class="lobby-err"></p>`;
            panel.querySelector('[data-copy]').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link); FX.toast('Link copied!'); };
            panel.querySelector('[data-start]').onclick = () => {
              const list = hostList();
              if (startError(list.length)) return;
              const players = finalize(list);
              const settings = opts.getSettings ? opts.getSettings() : {};
              Net.broadcast({ t: 'lobby-start', players, settings });
              doStart(players, settings, true);
            };
            unsubs.push(Net.on('message', (msg, from) => {
              if (msg.t === 'lobby-hello') {
                if (started) { Net.sendTo(from, { t: 'lobby-closed' }); return; }
                remote.set(from, (msg.players || []).slice(0, 4)); FX.play('pop'); refresh();
              }
            }));
            unsubs.push(Net.on('peer-leave', id => { remote.delete(id); refresh(); }));
            FX.play('buy');
            refresh();
          } catch (err) {
            FX.toast(err.message || 'Could not create a room');
            b.disabled = false; b.textContent = '🌐 Create a room';
          }
        };
      }

      else if (mode === 'join') {
        const pre = (params.get('join') || '').toUpperCase();
        panel.innerHTML = rosterBlock('Who is playing on <u>this</u> computer?') + `
          <p class="lobby-hint">Others sit out here. They play from their own computers. Sharing this computer? Switch them back on.</p>
          <div class="lobby-room">
            <div class="join-row">
              <input class="code-input" maxlength="5" placeholder="CODE" value="${esc(pre)}">
              <button class="btn big blue" data-join>🔗 Join</button>
            </div>
          </div>`;
        const hello = () => { if (Net.role === 'client') Net.send({ t: 'lobby-hello', players: myPlayers() }); };
        mountRoster(1, max, hello);
        const input = panel.querySelector('.code-input');
        input.oninput = () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
        input.onkeydown = e => { if (e.key === 'Enter') panel.querySelector('[data-join]').click(); };
        panel.querySelector('[data-join]').onclick = async (e) => {
          const b = e.currentTarget;
          if (input.value.length < 5) { FX.toast('Type the 5-letter room code'); return; }
          b.disabled = true; b.textContent = 'Joining…';
          try {
            await Net.join(opts.gameId, input.value);
            panel.querySelector('.lobby-room').innerHTML = `
              <div class="room-code">Joined room <b>${Net.code}</b> ✅</div>
              <h4>Players in the room</h4><div class="lobby-players">${listHtml([])}</div>
              <p class="lobby-hint">⏳ Waiting for the host to start the game…</p>`;
            unsubs.push(Net.on('message', msg => {
              if (msg.t === 'lobby-list') {
                lastList = msg.list;
                const box = panel.querySelector('.lobby-players');
                if (box) box.innerHTML = listHtml(lastList);
              } else if (msg.t === 'lobby-start') {
                doStart(msg.players, msg.settings, false);
              } else if (msg.t === 'lobby-closed') {
                FX.toast('That game already started. Ask the host to start a new room.');
              }
            }));
            unsubs.push(Net.on('disconnected', () => { if (!started) { FX.toast('Lost connection to the host'); Net.leave(); render(); } }));
            FX.play('buy');
            hello();
          } catch (err) {
            Net.leave();
            FX.toast(err.message || 'Could not join');
            b.disabled = false; b.textContent = '🔗 Join';
          }
        };
      }
    }

    render();
    return { getMode: () => mode };
  }

  window.Net = Net;
  window.Lobby = { mount };
})();
