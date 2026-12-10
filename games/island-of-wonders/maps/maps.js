/*
 * ISLAND OF WONDERS — THE MAPS
 * ============================
 * Every island lives in its own file in this folder and registers itself with  IslandMaps.add({...}).
 * The game picks one on the setup screen (the host picks in online games, everyone else follows).
 * To add a map: copy one of the map files (wonder-island.js is the classic one), give it a new `id`,
 * add a <script> line for it in index.html (after maps.js), and it shows up as a card on the setup screen.
 *
 *   IslandMaps.add({
 *     id: 'frost', order: 2, name: 'Frostfall Isles', icon: '❄️', blurb: 'One line for the setup card',
 *     start: 'f0',                       the space where everyone begins (type 'start')
 *     coast:   [[x, y], ...]             the island's outline on the 1600 × 1000 plan (a closed loop), or
 *     islands: [[[x, y], ...], ...]      several outlines for an archipelago. Paths that cross water become bridges,
 *                                        and spaces out in the water stand on little wooden piers.
 *     lagoon:  [[x, y], ...]             optional shallow water inside an island (Wonder Island's Mermaid Lagoon)
 *     areas: { id: { name, icon, color, ...look } }      see AREAS below
 *     nodes: { id: { x, y, type, area, next, name?, star?, warpTo? } }   see SPACES below
 *     decorations: [{ icon, x, y, size }]                see DECORATIONS below
 *     secret: { icon, name, color, text }  the map's own version of the "secret path" round event (see below)
 *     spaceTypes: { rocket: { icon, name, info } }       optional: re-skin a space type on this map only
 *     theme: { ... }                     sky, light, sea, ground and models (see THEME below; anything left out
 *                                        uses the classic sunny look)
 *   });
 *
 * SPACES (nodes) — coordinates are on a 1600 × 1000 plan (x → right, y → down/towards the camera)
 *   type    coin, oops, event, shop, challenge, duel, lucky, whirl, item, warp, rocket, well, wonder, start
 *           (see SPACE_TYPES in content-data.js)
 *   area    which area it belongs to (colours the ground and picks the plants around it)
 *   next    where you can walk from here. A plain id ('b10'), or an object for a fork in the road:
 *             { to: 'r1', label: '🐒 Vine Swing', hint: 'Short but risky' }
 *           When a space has 2+ open exits, the player chooses.
 *           Add  when: 'secret'  to make a secret path that only opens during the map's secret round event
 *           (Low Tide on Wonder Island, Big Freeze on Frostfall…; the old name 'lowtide' still works).
 *   star    true = the ⭐ Star can appear here
 *   warpTo  for type 'warp': the id of the space the tunnel / slide / zip line leads to
 *   ✏️ To add a space: give it a new id, put it between two others by pointing the earlier space's `next`
 *      at it and its own `next` at the later space. Keep spaces at least ~80 apart.
 *
 * AREAS
 *   name, icon, color          shown in the game (rocket choices, space info, the flat map)
 *   float: true                spaces float on clouds high above the ground (Sky Castle, Cotton Clouds)
 *   secret: true               spaces of the secret path (only reachable during the secret event)
 *   ground, trail, stone, pebble   colours: the ground around the spaces, the dirt trail, the space pedestals,
 *                              the stepping stones
 *   plants: [['model', weight], ...], density: 0..1, tint: 1   what grows around the spaces of this area
 *
 * DECORATIONS: an emoji, a place and a size. Mountains shape the ground: 🌋 volcano (with lava), 🏔️ snowy
 *   mountain, 🎂 cake mountain, ⛰️ a plain hill. 🏰 puts the sky castle on the clouds, 🚢 a big pirate ship,
 *   other emojis become models when the theme knows them (theme.decoModels, e.g. '🎄': 'xmas-tree'),
 *   animals and everything else become little animated pictures.
 *
 * THEME (all optional)
 *   sky:    { top, horizon, sun, sunDir: [x, y, z], glow, stars: 0..1, aurora: 0..1 }
 *   fog:    { color, near, far }          light: { sun, sunI, sky, ground, hemiI, sunPos: [x, y, z] }
 *   sea:    { deep, shallow, foam, floor, wet, glint }   clouds: { color, opacity, count }
 *   land:   { base, shore, shoreEdge, specks: [colours], vary: [colours], basePlants, baseDensity, baseArea: 'area id' }   (far from any space)
 *   coastPlants, coastDensity, seaProps: [['model', weight, 'float'?] or ['iceberg', weight]], wreck: true
 *   snow: 0..1 (falling snow)   night: true   secretStyle: 'tide' | 'ice' | 'rise'   (how the secret path appears)
 *   secretStone: { color or colors: [...], scale, height }   (the stepping stones / ice floes / gumdrops / whale backs)
 *   bridge: { plank, rope, post }   float: { cloud, glow, climb, climbLeaf }   (cloud platform + climbing stalk colours)
 *   warpStyle: 'tunnel' | 'slide' | 'zipline'     rocketStyle: 'rocket' | 'sleigh' | 'geyser' | 'cannon'
 *   landmarks: { shop: [['model', dx, dz, turn, scale], ...], wonder: [...], start: [...], item: 'model' }
 *   models: ['frost.glb']        extra model packs from assets/models (Kenney, CC0) this map needs
 *   decoModels: { '🎄': 'xmas-tree' }   look: { awning, wellRoof, path, pathSecret }   pirateShipNear: 'area id'
 */
(function () {
  'use strict';
  const LIST = [];
  const BY = {};
  const LAST_KEY = 'familyGame.islandOfWonders.map';
  let current = null;

  const exitsOf = n => (n.next || []).map(e => typeof e === 'string' ? { to: e } : e);

  function normalise(def) {
    def.width = def.width || 1600; def.height = def.height || 1000;
    def.islands = def.islands || (def.coast ? [def.coast] : []);
    def.decorations = def.decorations || [];
    def.areas = def.areas || {};
    def.theme = def.theme || {};
    // the classic map used area ids for special behaviour: keep that working for maps written that way
    if (def.areas.sky && def.areas.sky.float == null) def.areas.sky.float = true;
    if (def.areas.lagoon && def.areas.lagoon.secret == null) def.areas.lagoon.secret = true;
    Object.values(def.nodes).forEach(n => { (n.next || []).forEach(e => { if (e && typeof e === 'object' && e.when === 'lowtide') e.when = 'secret'; }); });
    return def;
  }

  const IslandMaps = {
    /** register a map (see the top of this file) */
    add(def) {
      normalise(def);
      if (BY[def.id]) LIST.splice(LIST.indexOf(BY[def.id]), 1);
      BY[def.id] = def; LIST.push(def);
      LIST.sort((a, b) => (a.order || 99) - (b.order || 99));
      if (!current) IslandMaps.use(def.id);
      return def;
    },
    get list() { return LIST.slice(); },
    get: id => BY[id] || null,
    has: id => !!BY[id],
    get current() { return current; },
    get currentId() { return current ? current.id : null; },
    /** switch the active map (game.js, ui.js and board3d.js all read IslandMaps.current / window.MAP_DATA) */
    use(id) {
      const m = BY[id] || BY.wonder || LIST[0];
      if (!m || m === current) return m;
      current = m;
      window.MAP_DATA = m;
      window.dispatchEvent(new CustomEvent('island-map', { detail: m.id }));
      return m;
    },
    /** a map id picked at random (for "Surprise me") */
    random(not) { const pool = LIST.filter(m => m.id !== not); const l = pool.length ? pool : LIST; return l[Math.random() * l.length | 0].id; },
    /** the map picked last time on this computer ('random' = Surprise me) */
    lastPick() { const v = localStorage.getItem(LAST_KEY); return v === 'random' || BY[v] ? v : 'wonder'; },
    savePick(v) { try { localStorage.setItem(LAST_KEY, v); } catch (e) { /* ignore */ } },
    /** look + info of a space type on the current map (a map can re-skin types, e.g. 🚀 → 🦌 Reindeer Sleigh) */
    spaceType(type, map) {
      const C = window.CONTENT, base = C.spaceTypes[type] || C.spaceTypes.coin;
      const o = ((map || current || {}).spaceTypes || {})[type];
      return o ? Object.assign({}, base, o) : base;
    },
    /** the secret round event of a map: its own name/icon/text, or null when the map has no secret path */
    secretOf(map) {
      const m = map || current; if (!m) return null;
      const has = Object.values(m.nodes).some(n => exitsOf(n).some(e => e.when === 'secret'));
      return has ? (m.secret || {}) : null;
    },
    exitsOf,

    /*
     * The flat map (SVG). Used by the 2D fallback board in ui.js and, small, by the map cards on the setup screen.
     * o.mini = thumbnail: no icons or names, chunkier dots and paths.
     */
    svg(m, o = {}) {
      const T = m.theme || {}, sea = T.sea || {}, land = T.land || {}, W = m.width, H = m.height, mini = !!o.mini;
      const uid = 'm' + m.id + (mini ? 't' : 'f');
      const smooth = pts => {
        const n = pts.length; let d = `M${pts[0][0]},${pts[0][1]}`;
        for (let i = 0; i < n; i++) {
          const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
          const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
          d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
        }
        return d + 'Z';
      };
      const grow = (pts, k) => { const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length; return pts.map(([x, y]) => [Math.round(cx + (x - cx) * k), Math.round(cy + (y - cy) * k)]); };
      const A = id => m.areas[id] || {};
      const deep = sea.deep || '#1f74d6', shallow = sea.shallow || '#4fe0e0';
      const p = [];
      p.push(`<defs>
        <radialGradient id="${uid}sea" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="${shallow}"/><stop offset=".55" stop-color="${mix(shallow, deep, .55)}"/><stop offset="1" stop-color="${deep}"/></radialGradient>
        <pattern id="${uid}wave" width="120" height="60" patternUnits="userSpaceOnUse"><path d="M0 30 q15 -10 30 0 t30 0" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="3"/></pattern>
        <filter id="${uid}blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${mini ? 30 : 26}"/></filter>
        <filter id="${uid}sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#06203f" flood-opacity=".35"/></filter>
        <clipPath id="${uid}land">${m.islands.map(c => `<path d="${smooth(c)}"/>`).join('')}</clipPath>
      </defs>`);
      p.push(`<rect width="${W}" height="${H}" fill="url(#${uid}sea)"/>`);
      if (!mini) p.push(`<rect width="${W}" height="${H}" fill="url(#${uid}wave)" class="waves"/>`);
      m.islands.forEach(c => p.push(`<path d="${smooth(grow(c, 1.05))}" fill="rgba(255,255,255,.35)"/>`));
      m.islands.forEach(c => p.push(`<path d="${smooth(c)}" fill="${land.shore || '#ffe2a1'}" filter="url(#${uid}sh)"/>`));
      // ground: the base colour, then a soft blob of each space's area colour, clipped to the land
      const base = (A(land.baseArea).ground) || land.base || '#8fcf5e';
      p.push(`<g clip-path="url(#${uid}land)">${m.islands.map(c => `<path d="${smooth(grow(c, .9))}" fill="${base}"/>`).join('')}
        <g filter="url(#${uid}blur)" opacity=".9">${Object.values(m.nodes).filter(n => !A(n.area).float && !A(n.area).secret).map(n => `<circle cx="${n.x}" cy="${n.y}" r="${mini ? 120 : 110}" fill="${A(n.area).ground || base}"/>`).join('')}</g></g>`);
      if (m.lagoon) p.push(`<path d="${smooth(m.lagoon)}" fill="${shallow}" opacity=".85" stroke="#fff" stroke-width="5" stroke-opacity=".6"/>`);
      // clouds under floating spaces
      Object.values(m.nodes).filter(n => A(n.area).float).forEach(n => p.push(`<ellipse cx="${n.x}" cy="${n.y + 12}" rx="${mini ? 80 : 95}" ry="${mini ? 44 : 48}" fill="${(T.float && T.float.cloud) || '#fff'}" opacity=".92"/>`));
      // paths
      const edges = [];
      Object.entries(m.nodes).forEach(([id, n]) => exitsOf(n).forEach(e => {
        const b = m.nodes[e.to]; if (!b) return;
        const dx = b.x - n.x, dy = b.y - n.y, cx = (n.x + b.x) / 2 - dy * .12, cy = (n.y + b.y) / 2 + dx * .12;
        const d = `M${n.x},${n.y} Q${cx.toFixed(1)},${cy.toFixed(1)} ${b.x},${b.y}`;
        if (mini) { edges.push(`<path d="${d}" fill="none" stroke="${e.when ? 'rgba(255,255,255,.55)' : '#fff6dc'}" stroke-width="${e.when ? 12 : 18}" stroke-linecap="round" ${e.when ? 'stroke-dasharray="4 26"' : ''}/>`); return; }
        const cls = e.when ? `edge cond cond-${e.when}` : 'edge';
        edges.push(`<g class="${cls}"><path d="${d}" class="e-base"/><path d="${d}" class="e-dash"/></g>`);
        const ang = Math.atan2(dy, dx) * 180 / Math.PI, hx = .25 * n.x + .5 * cx + .25 * b.x, hy = .25 * n.y + .5 * cy + .25 * b.y;
        edges.push(`<path class="chev ${e.when ? 'cond cond-' + e.when : ''}" d="M-7,-8 L5,0 L-7,8" transform="translate(${hx.toFixed(1)},${hy.toFixed(1)}) rotate(${ang.toFixed(1)})"/>`);
      }));
      p.push(`<g class="edges">${edges.join('')}</g>`);
      const big = m.decorations.filter(d => mini ? d.size >= 60 : true);
      p.push(`<g class="decos">${big.map(d => `<text x="${d.x}" y="${d.y}" font-size="${mini ? d.size * 1.15 : d.size}" text-anchor="middle" dominant-baseline="central">${d.icon}</text>`).join('')}</g>`);
      if (mini) {
        p.push(`<g>${Object.values(m.nodes).map(n => { const t = IslandMaps.spaceType(n.type, m); return `<circle cx="${n.x}" cy="${n.y}" r="${n.type === 'start' ? 30 : 22}" fill="${t.color}" stroke="#fff" stroke-width="7" opacity="${A(n.area).secret ? .55 : 1}"/>`; }).join('')}</g>`);
      } else {
        p.push(`<g class="nodes">${Object.entries(m.nodes).map(([id, n]) => {
          const t = IslandMaps.spaceType(n.type, m);
          return `<g class="node area-${n.area}${A(n.area).secret ? ' secret' : ''}" data-id="${id}" transform="translate(${n.x},${n.y})">
            <circle r="34" class="n-ring"/><circle r="28" class="n-fill" fill="${t.color}"/>
            <text class="n-ic" font-size="30" text-anchor="middle" dominant-baseline="central" y="2">${t.icon}</text>
            ${n.name ? `<text class="n-name" y="54" text-anchor="middle">${esc(n.name)}</text>` : ''}</g>`;
        }).join('')}</g>`);
      }
      return p.join('');
    },
  };
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function mix(a, b, t) {
    const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
    const x = h(a), y = h(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }

  window.IslandMaps = IslandMaps;
})();
