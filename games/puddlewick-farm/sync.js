/*
 * PUDDLEWICK FARM: online play (host-authoritative), built on shared/net.js.
 *
 *  HOST → clients
 *    init   the whole farm once, when the game starts
 *    snap   ~15×/sec: clock, farmer positions, nearby villagers/animals/slimes, cell changes (w) and events (ev)
 *    st     the farm state without the map (money, backpacks, quests...) whenever it changed (max 4×/sec)
 *    world  the whole map again after each night (crops grew), plus the day summary
 *  clients → HOST
 *    in     where my farmers are (each computer moves its own farmers, so walking feels instant)
 *    act    something a farmer did (dig, buy, gift...). The host applies it with E.act().
 */
(function () {
  'use strict';
  const PF = window.PF, E = PF.E;
  const Sync = PF.Sync = {};
  const role = () => (window.Net ? Net.role : 'local');
  let lastSnap = 0, lastSt = 0, lastIn = 0;
  const ents = {};     // client: entity id -> { area, kind, x, y, tx, ty, ... }

  // PeerJS 'json' channels refuse messages bigger than ~16 KB, so big messages (the whole farm)
  // are cut into pieces here and glued back together on the other side.
  const PIECE = 5000;   // characters (an emoji can be up to 4 bytes, so this stays well under the limit)
  let chunkId = 0;
  const chunks = {};
  function out(msg, to) {
    const send = m => (to ? Net.sendTo(to, m) : Net.broadcast(m));
    const s = JSON.stringify(msg);
    if (s.length <= PIECE) { send(msg); return; }
    const id = ++chunkId, parts = [];
    for (let i = 0; i < s.length;) {
      let j = Math.min(s.length, i + PIECE);
      const c = s.charCodeAt(j - 1);
      if (j < s.length && c >= 0xD800 && c <= 0xDBFF) j--;   // never cut an emoji in half
      parts.push(s.slice(i, j)); i = j;
    }
    parts.forEach((d, i) => send({ t: 'chunk', id, i, n: parts.length, d }));
  }
  Sync.out = out;

  // ------------------------------------------------------------------ host
  Sync.hostInit = function () {
    if (role() !== 'host') return;
    out({ t: 'init', s: E.publicState(), world: E.fullWorld(), summary: E.summary, paused: E.paused });
    E.diffs = []; E.events = [];
  };
  Sync.hostTick = function (now) {
    if (role() !== 'host' || !E.S) return;
    if (now - lastSnap > 66) { lastSnap = now; sendSnap(); }
    if (E.dirty && now - lastSt > 250) { lastSt = now; E.dirty = false; out({ t: 'st', s: E.publicState() }); }
  };
  Sync.hostDayEnd = function () {
    if (role() !== 'host') return;
    E.diffs = [];
    out({ t: 'world', world: E.fullWorld(), s: E.publicState(), summary: E.summary });
    E.dirty = false;
  };
  function sendSnap() {
    const S = E.S;
    const remoteAreas = new Set(S.farmers.filter(f => f.online && f.device !== Net.myId).map(f => f.area));
    const e = {};
    remoteAreas.forEach(a => {
      e[a] = E.hostEntities(a).map(x => {
        const r = [x.kind, x.id, Math.round(x.x * 100), Math.round(x.y * 100), x.dir || 0, x.moving ? 1 : 0];
        if (x.kind === 'animal') r.push(x.ak, x.produce ? 1 : 0);
        if (x.kind === 'slime') r.push(x.color, x.big ? 1 : 0, Math.round((x.air || 0) * 100));
        if (x.kind === 'fest') r.push(x.gold ? 1 : 0, x.e, x.g);
        return r;
      });
    });
    out({
      t: 'snap', tm: Math.round(S.time * 10) / 10, pz: E.paused,
      f: S.farmers.filter(f => f.online).map(f => [f.id, f.area, Math.round(f.x * 100), Math.round(f.y * 100), f.dir, f.moving ? 1 : 0, f.sel || 0, f.sleeping ? 1 : 0, f.busy ? 1 : 0]),
      e, w: E.diffs.splice(0), ev: E.events.splice(0),
      fest: E.fest ? { t: Math.ceil(E.fest.t), score: E.fest.score } : null,
    });
  }

  // ------------------------------------------------------------------ client
  Sync.clientTick = function (now, locals) {
    if (role() !== 'client' || !E.S) return;
    if (now - lastIn > 66) {
      lastIn = now;
      const f = locals.map(lp => { const o = E.farmerById(lp.fid); return o ? [o.pid, o.area, Math.round(o.x * 100), Math.round(o.y * 100), o.dir, o.moving ? 1 : 0, o.busy ? 1 : 0, o.sel || 0] : null; }).filter(Boolean);
      if (f.length) Net.send({ t: 'in', f });
    }
  };
  Sync.sendInNow = function () { lastIn = 0; };

  Sync.onMessage = function (msg, from, hooks) {
    if (!msg || typeof msg.t !== 'string' || msg.t.startsWith('lobby-')) return;
    if (msg.t === 'chunk') {
      const key = from + ':' + msg.id;
      const c = chunks[key] || (chunks[key] = { n: msg.n, parts: [], got: 0 });
      if (c.parts[msg.i] == null) { c.parts[msg.i] = msg.d; c.got++; }
      if (c.got >= c.n) { delete chunks[key]; Sync.onMessage(JSON.parse(c.parts.join('')), from, hooks); }
      return;
    }
    if (role() !== 'client') {
      // host side
      if (msg.t === 'in') {
        (msg.f || []).forEach(r => {
          const f = E.farmerByPid(r[0]); if (!f || (f.device !== from && from !== Net.myId)) return;
          if (f.area !== r[1] && E.area(r[1])) { f.area = r[1]; E.S.visited[r[1].startsWith('mine') ? 'mine' : r[1]] = 1; }
          f.x = r[2] / 100; f.y = r[3] / 100; f.dir = r[4]; f.moving = !!r[5]; f.busy = !!r[6]; f.sel = r[7] | 0;
        });
      } else if (msg.t === 'act') {
        const f = E.farmerByPid(msg.pid);
        if (f && (f.device === from || from === Net.myId)) {
          const p = msg.p;   // where the farmer stood when they did it (so reach checks match what they saw)
          if (p && p[2] === f.area) { f.x = p[0] / 100; f.y = p[1] / 100; }
          E.act(f, msg.a);
        }
      } else if (msg.t === 'areaReq') {
        const A = E.area(msg.id);
        if (A) out({ t: 'areaCells', id: msg.id, cells: A.cells }, from);
      } else if (msg.t === 'needInit') {
        out({ t: 'init', s: E.publicState(), world: E.fullWorld(), summary: E.summary, paused: E.paused }, from);
      }
      return;
    }
    // client side
    switch (msg.t) {
      case 'init':
        E.setMirror(Object.assign(msg.s, { world: msg.world }));
        E.summary = msg.summary || null; E.paused = !!msg.paused;
        hooks.onInit();
        break;
      case 'st': if (!E.S) break; applyState(msg.s); hooks.onState(); break;
      case 'snap': if (!E.S) break; applySnap(msg, hooks); break;
      case 'areaCells': {
        const A = E.area(msg.id); if (!A) break;
        for (let i = 0; i < A.cells.length; i++) A.cells[i] = msg.cells[i] || null;
        A.version++;
        break;
      }
      case 'world': {
        if (!E.S) break;
        applyState(msg.s, true);
        Object.keys(E.areas).forEach(id => { if (id.startsWith('mine')) { delete E.areas[id]; delete E.S.world[id]; } });
        Object.keys(msg.world).forEach(id => {
          if (!PF.AREAS[id]) return;
          const A = E.area(id); if (!A) return;
          const cells = msg.world[id].cells;
          for (let i = 0; i < A.cells.length; i++) A.cells[i] = cells[i] || null;
          A.version++;
        });
        Object.keys(ents).forEach(k => delete ents[k]);
        E.summary = msg.summary; if (msg.summary) hooks.onSummary(msg.summary);
        break;
      }
    }
  };

  const KEEP_LOCAL = ['x', 'y', 'area', 'dir', 'sel', 'moving', 'busy', 'local'];
  // fresh = a new morning: take the host's positions for everyone (they all woke up at home)
  function applyState(s, fresh) {
    const S = E.S; if (!S) return;
    for (const k in s) { if (k === 'farmers' || k === 'world') continue; S[k] = s[k]; }
    s.farmers.forEach(nf => {
      const of = S.farmers.find(f => f.id === nf.id);
      if (!of) { S.farmers.push(nf); return; }
      if (of.local && fresh) { nf.local = true; nf.sel = of.sel; }
      else if (of.local) KEEP_LOCAL.forEach(k => { nf[k] = of[k]; });
      else ['x', 'y', 'area', 'dir', 'moving'].forEach(k => { nf[k] = of[k]; });
      for (const k in of) if (!(k in nf)) delete of[k];
      Object.assign(of, nf);
    });
  }

  function applySnap(m, hooks) {
    const S = E.S;
    S.time = m.tm; E.paused = m.pz;
    m.f.forEach(r => {
      const f = E.farmerById(r[0]); if (!f) return;
      f.online = true;
      if (f.local) { f.sleeping = !!r[7]; return; }
      f.area = r[1]; f.x = r[2] / 100; f.y = r[3] / 100; f.dir = r[4]; f.moving = !!r[5]; f.sel = r[6]; f.sleeping = !!r[7]; f.busy = !!r[8];
    });
    const online = new Set(m.f.map(r => r[0]));
    S.farmers.forEach(f => { if (!online.has(f.id)) f.online = false; });
    // cell changes
    (m.w || []).forEach(([areaId, i, cell]) => {
      const A = E.area(areaId); if (!A) return;
      A.cells[i] = cell; A.version++;
    });
    // entities in the areas the host sent
    const now = performance.now();
    Object.keys(m.e || {}).forEach(area => {
      const seen = new Set();
      m.e[area].forEach(r => {
        const id = r[1]; seen.add(id);
        let e = ents[id];
        const x = r[2] / 100, y = r[3] / 100;
        if (!e || e.area !== area || Math.hypot(e.x - x, e.y - y) > 4) e = ents[id] = { id, area, x, y };
        e.kind = r[0]; e.tx = x; e.ty = y; e.dir = r[4]; e.moving = !!r[5]; e.seen = now;
        if (e.kind === 'animal') { e.ak = r[6]; e.produce = !!r[7]; }
        if (e.kind === 'slime') { e.color = r[6]; e.big = !!r[7]; e.air = r[8] / 100; }
        if (e.kind === 'fest') { e.gold = !!r[6]; e.e = r[7]; e.g = r[8]; }
      });
      Object.keys(ents).forEach(id => { if (ents[id].area === area && !seen.has(id)) delete ents[id]; });
    });
    Sync.fest = m.fest;
    (m.ev || []).forEach(ev => { try { E.onEvent(ev); } catch (err) { console.error(err); } });
  }

  Sync.smooth = function (dt) {
    const s = 1 - Math.exp(-dt * 12);
    for (const id in ents) { const e = ents[id]; e.x += (e.tx - e.x) * s; e.y += (e.ty - e.y) * s; }
  };
  Sync.entities = function (area) {
    const out = [];
    for (const id in ents) if (ents[id].area === area) out.push(ents[id]);
    return out;
  };
})();
