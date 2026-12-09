/*
 * ISLAND OF WONDERS · THE 3D BOARD (Three.js)
 * ============================================
 * Draws the island, the spaces, the pawns, the dice blocks and the Star from the game state.
 * It never changes the game: ui.js calls Board3D.update(state) after every change and Board3D.fx(effect)
 * for one-off effects. Every computer draws its own board from the same state.
 *
 *   map-data.js  (x, y) on the 1600 × 1000 plan   →   three.js (X, height, Z)  with  X = (x − 800) / 10,  Z = (y − 500) / 10
 *     · the island's shape is MAP_DATA.coast, the lagoon water is MAP_DATA.lagoon (both lists of [x, y])
 *     · the ground around each space takes the colour and plants of that space's `area`
 *     · 'sky' spaces float on clouds, 'lagoon' spaces sit on a sandbar that only comes out of the water at Low Tide
 *     · decorations: 🌋 places the volcano, 🏰 the sky castle, 🌴 🗿 ⛵ 🏴‍☠️ 💎 🍄 ☁️ 🌈 become models, animals become little sprites
 * Models: assets/models/island.glb (Kenney, CC0, see assets/CREDITS.txt). Everything else is made here in code.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const MAP = window.MAP_DATA, CON = window.CONTENT;
const K = 0.1;                                   // world units per map unit
const wx = x => (x - 800) * K, wz = y => (y - 500) * K;
const SKY_Y = 13;                                // height of the cloud spaces
const SANDBAR = -0.42;                           // lagoon path height (under water until Low Tide)
const TILE_R = 2.25;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const col = h => new THREE.Color(h);
const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const FONT = 'Unbounded, Rubik, "Segoe UI", sans-serif';
const SPEED = () => (window.IOW && IOW.speed) || 1;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v) * 2 - 1;
}
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1 + 5.2, y * 2.1 - 1.7) * .3 + vnoise(x * 4.3 - 3.1, y * 4.3 + 8.4) * .15;

// ------------------------------------------------------------------ quality (Auto / High / Medium / Low)
const QUALITY = {
  high:   { pixels: 2.4e6, maxPR: 1.75, shadows: 2048, detail: 1,   particles: 1 },
  medium: { pixels: 1.4e6, maxPR: 1.25, shadows: 1024, detail: .6,  particles: .7 },
  low:    { pixels: .8e6,  maxPR: 1,    shadows: 0,    detail: .3,  particles: .45 },
};
const LEVELS = ['low', 'medium', 'high'];
const QKEY = 'familyGame.islandOfWonders.quality.v1';
let qPref = localStorage.getItem(QKEY) || 'auto';
let qLevel = qPref === 'auto' ? 'high' : qPref;
const perf = { frames: 0, time: 0, fps: 60, lowFor: 0, calls: 0, tris: 0 };
const Q = () => QUALITY[qLevel];

let renderer, scene, camera, canvas, host, overlay, W = 1, H = 1;
let assets = null, world = null, ready = null;
let mode = 'hidden';                 // setup | game | results | hidden
let S = null;                        // latest game state
let clock = 0, lastT = 0;
let lent = false;                    // the renderer is lent to the 3D mini-games (minigames/stage3d.js)

// ================================================================== map analysis
const NODES = MAP.nodes, NODE_IDS = Object.keys(NODES);
const exitsOf = n => (n.next || []).map(e => typeof e === 'string' ? { to: e } : e);
const DEFAULT_COAST = [[110, 600], [140, 420], [230, 290], [380, 190], [560, 130], [760, 150], [950, 215], [1120, 200], [1260, 180],
  [1390, 250], [1490, 370], [1565, 520], [1575, 670], [1510, 780], [1390, 830], [1250, 885], [1100, 935], [950, 960],
  [800, 980], [650, 980], [480, 950], [330, 905], [210, 835], [130, 720]];
function catmull(pts, per = 8) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => .5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  return out;
}
function inPoly(poly, x, y) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > y) !== (yj > y)) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
function polyDist(poly, x, y, closed = true) {
  let d = Infinity;
  const n = poly.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = poly[i], b = poly[(i + 1) % n]; const v = segDist(x, y, a[0], a[1], b[0], b[1]); if (v < d) d = v; }
  return d;
}
const signedDist = (poly, x, y) => (inPoly(poly, x, y) ? 1 : -1) * polyDist(poly, x, y);

const COAST = catmull(MAP.coast || DEFAULT_COAST, 8);
const LAGOON = MAP.lagoon ? catmull(MAP.lagoon, 6) : null;
const DECOS = MAP.decorations || [];
const VOLC = (() => { const d = DECOS.find(d => d.icon === '🌋'); return d ? { x: d.x, y: d.y, r: Math.max(90, d.size * 1.15), h: Math.max(6, d.size / 10) } : null; })();
const isSky = id => NODES[id] && NODES[id].area === 'sky';
const isLagoon = id => NODES[id] && NODES[id].area === 'lagoon';

// edges as quadratic curves in map space (the same bend as the old flat map)
const EDGES = [];
NODE_IDS.forEach(id => exitsOf(NODES[id]).forEach(e => {
  const a = NODES[id], b = NODES[e.to]; if (!b) return;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y;
  const cx = mx - dy * .12, cy = my + dx * .12;
  const pts = [];
  for (let k = 0; k <= 24; k++) { const t = k / 24, u = 1 - t; pts.push([u * u * a.x + 2 * u * t * cx + t * t * b.x, u * u * a.y + 2 * u * t * cy + t * t * b.y]); }
  const kind = isSky(id) && isSky(e.to) ? 'sky' : isSky(e.to) ? 'up' : isSky(id) ? 'down' : (isLagoon(id) || isLagoon(e.to) || e.when) ? 'lagoon' : 'ground';
  EDGES.push({ from: id, to: e.to, when: e.when || null, cx, cy, pts, kind, len: pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0) });
}));
const GROUND_IDS = NODE_IDS.filter(id => !isSky(id) && !isLagoon(id));

// ================================================================== terrain (height field on a grid)
const TB = { x0: -260, y0: -220, x1: 1860, y1: 1200, step: 10 };
TB.nx = Math.round((TB.x1 - TB.x0) / TB.step) + 1; TB.ny = Math.round((TB.y1 - TB.y0) / TB.step) + 1;
let HGT = null, COASTD = null, AREA = null;
const AREA_LIST = ['beach', 'jungle', 'volcano', 'pirate', 'lagoon', 'sky', 'grass'];

function buildHeights() {
  const { nx, ny, x0, y0, step } = TB;
  HGT = new Float32Array(nx * ny); COASTD = new Float32Array(nx * ny); AREA = new Uint8Array(nx * ny);
  const groundEdges = EDGES.filter(e => e.kind === 'ground');
  const lagoonEdges = EDGES.filter(e => e.kind === 'lagoon');
  const near = (edges, x, y, max) => { let d = max; for (const e of edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i]; if (Math.abs(a[0] - x) > max + 60 && Math.abs(b[0] - x) > max + 60) continue; const v = segDist(x, y, a[0], a[1], b[0], b[1]); if (v < d) d = v; } return d; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, y = y0 + j * step, k = j * nx + i;
    let d = signedDist(COAST, x, y) + fbm(x / 140, y / 140) * 16;
    COASTD[k] = d;
    let h;
    if (d < 0) h = -.35 - 5.2 * sstep(0, 170, -d);
    else h = .18 + .7 * sstep(0, 40, d) + 1.1 * sstep(50, 240, d) + fbm(x / 90 + 7, y / 90) * 1.1 * sstep(40, 160, d);
    // nearest ground space decides the area (ground colour and plants)
    let best = 1e9, area = 'grass';
    for (const id of GROUND_IDS) { const n = NODES[id]; const v = (n.x - x) ** 2 + (n.y - y) ** 2; if (v < best) { best = v; area = n.area; } }
    if (best > 230 * 230) area = 'grass';
    if (VOLC) {
      const r = Math.hypot(x - VOLC.x, y - VOLC.y), t = 1 - r / VOLC.r;
      if (t > 0) {
        const cone = VOLC.h * Math.pow(sstep(0, 1, t), 1.15) * (1 + fbm(x / 40, y / 40) * .12);
        h = Math.max(h, h * (1 - t) + cone);
        const cr = VOLC.r * .17;
        if (r < cr) h -= (1 - r / cr) * VOLC.h * .28;
        if (t > .15) area = 'volcano';
      }
    }
    if (LAGOON) {
      const dl = signedDist(LAGOON, x, y);
      if (dl > -30) {
        const s = sstep(-30, 40, dl);
        h = lerp(h, -1.7 + fbm(x / 60, y / 60) * .3, s);
        const db = near(lagoonEdges, x, y, 40);
        if (db < 40) h = lerp(h, SANDBAR - .05, sstep(36, 14, db) * s);
        if (s > .5) area = 'lagoon';
      }
    }
    HGT[k] = h; AREA[k] = AREA_LIST.indexOf(area);
  }
  // keep the paths dry and the ground flat under every space
  const raw = HGT.slice();
  const at = (x, y) => sampleGrid(raw, x, y);
  const pads = GROUND_IDS.map(id => ({ x: NODES[id].x, y: NODES[id].y, h: Math.max(.38, at(NODES[id].x, NODES[id].y)) }));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, y = y0 + j * step, k = j * nx + i;
    let h = HGT[k];
    if (h < .4 && COASTD[k] > -80) { const dp = near(groundEdges, x, y, 40); if (dp < 40) h = lerp(h, .4, sstep(40, 16, dp)); }
    for (const p of pads) { const dn = Math.hypot(p.x - x, p.y - y); if (dn < 42) h = lerp(h, p.h, sstep(42, 26, dn)); }
    HGT[k] = h;
  }
}
function sampleGrid(arr, x, y) {
  const fx = clamp((x - TB.x0) / TB.step, 0, TB.nx - 1.001), fy = clamp((y - TB.y0) / TB.step, 0, TB.ny - 1.001);
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, n = TB.nx;
  return lerp(lerp(arr[j * n + i], arr[j * n + i + 1], u), lerp(arr[(j + 1) * n + i], arr[(j + 1) * n + i + 1], u), v);
}
const heightAt = (x, y) => sampleGrid(HGT, x, y);
const coastAt = (x, y) => sampleGrid(COASTD, x, y);
function areaAt(x, y) { const i = clamp(Math.round((x - TB.x0) / TB.step), 0, TB.nx - 1), j = clamp(Math.round((y - TB.y0) / TB.step), 0, TB.ny - 1); return AREA_LIST[AREA[j * TB.nx + i]]; }
function nodeY(id) { const n = NODES[id]; if (n.area === 'sky') return SKY_Y; if (n.area === 'lagoon') return SANDBAR + .02; return heightAt(n.x, n.y); }
const nodePos = (id, out = new THREE.Vector3()) => out.set(wx(NODES[id].x), nodeY(id) + .55, wz(NODES[id].y));
// height of a path point between two spaces (t = 0..1 along the edge)
function edgeY(e, t, x, y) {
  if (e.kind === 'sky') return SKY_Y + .2 - Math.sin(t * Math.PI) * .6;
  if (e.kind === 'up' || e.kind === 'down') { const a = nodeY(e.from), b = nodeY(e.to), s = e.kind === 'up' ? sstep(0, 1, t) : sstep(0, 1, t); return lerp(a, b, s) + .2; }
  if (e.kind === 'lagoon') return Math.max(SANDBAR, heightAt(x, y)) + .05;
  return heightAt(x, y) + .06;
}

// ================================================================== textures
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = Math.min(o.aniso || 4, renderer.capabilities.getMaxAnisotropy());
  return t;
}
const radialTex = stops => canvasTex(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
function emojiCanvas(e, size = 128, o = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.font = `${size * .78}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (o.shadow) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = size * .06; g.shadowOffsetY = size * .03; }
  g.fillText(e, size / 2, size * .54);
  return c;
}
const emojiTexCache = new Map();
function emojiTex(e) {
  if (!emojiTexCache.has(e)) { const t = new THREE.CanvasTexture(emojiCanvas(e, 128, { shadow: true })); t.colorSpace = THREE.SRGBColorSpace; emojiTexCache.set(e, t); }
  return emojiTexCache.get(e);
}
let TEX = null;
function sharedTex() {
  if (TEX) return TEX;
  TEX = {
    blob: radialTex([[0, 'rgba(0,0,0,.5)'], [.5, 'rgba(0,0,0,.28)'], [1, 'rgba(0,0,0,0)']]),
    glow: radialTex([[0, 'rgba(255,255,255,1)'], [.22, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]),
    spark: canvasTex(64, 64, g => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(32, 2); g.lineTo(35, 29); g.lineTo(62, 32); g.lineTo(35, 35); g.lineTo(32, 62); g.lineTo(29, 35); g.lineTo(2, 32); g.lineTo(29, 29); g.fill();
    }),
    ring: canvasTex(128, 128, g => {
      g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,1)'; g.beginPath(); g.arc(64, 64, 54, 0, TAU); g.stroke();
      g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(64, 64, 42, 0, TAU); g.stroke();
    }),
    cloud: canvasTex(256, 128, g => {
      const blob = (x, y, r) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.6, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
      blob(70, 78, 44); blob(118, 58, 54); blob(168, 74, 46); blob(205, 86, 32); blob(40, 90, 28);
    }),
    beam: canvasTex(16, 256, g => { const gr = g.createLinearGradient(0, 256, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.25, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 256); }),
    detail: canvasTex(128, 128, g => {
      const r = rng(7); g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 900; i++) { const v = 170 + r() * 85 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(r() * 128, r() * 128, 1 + r() * 4, 0, TAU); g.fill(); }
    }, { repeat: true, data: true }),
  };
  return TEX;
}

// ================================================================== assets
async function loadAssets() {
  const gltf = await new GLTFLoader().loadAsync('assets/models/island.glb');
  const geo = {};
  gltf.scene.children.forEach(n => { if (n.geometry) { geo[n.name] = n.geometry; grade(n.geometry, n.name); } });
  return { geo, matVC: new THREE.MeshLambertMaterial({ vertexColors: true }) };
}
// Kenney's leaves are pastel teal: push them towards a lusher green (jungle a bit darker)
function grade(g, name) {
  const c = g.attributes.color; if (!c) return;
  const hsl = {}, t = new THREE.Color(), dark = /^jungle/.test(name), arr = new Float32Array(c.count * 3);
  for (let i = 0; i < c.count; i++) {
    t.setRGB(c.getX(i), c.getY(i), c.getZ(i)); t.getHSL(hsl);
    if (hsl.h > .38 && hsl.h < .56 && hsl.s > .15) { hsl.h = dark ? .33 : .36 + (hsl.h - .47) * .5; hsl.s = Math.min(1, hsl.s * 1.25 + .08); hsl.l *= dark ? .72 : .9; t.setHSL(hsl.h, hsl.s, hsl.l); }
    arr[i * 3] = t.r; arr[i * 3 + 1] = t.g; arr[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}
const G = name => assets && assets.geo[name];

// ================================================================== the static world
function buildWorld() {
  buildHeights();
  scene = new THREE.Scene();
  const W0 = world = { anim: [], sprites: [], tiles: {}, tokens: [], fxList: [], look: null };
  W0.root = new THREE.Group(); scene.add(W0.root);
  buildLights();
  buildSky();
  buildTerrain();
  buildWater();
  buildTiles();
  buildPaths();
  buildSkyBits();
  buildScenery();
  buildLandmarks();
  buildDecorations();
  buildStar();
  buildDice();
  buildFxLayer();
  W0.look = lookFor(null);
  W0.curLook = Object.assign({}, W0.look, { sky: W0.look.sky.clone(), hor: W0.look.hor.clone(), fog: W0.look.fog.clone(), sunC: W0.look.sunC.clone() });
  applyQuality();
}

function buildLights() {
  const hemi = new THREE.HemisphereLight('#d6ecff', '#d9c08f', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d8', 2.5);
  sun.position.set(-48, 80, 58); sun.target.position.set(0, 0, 0);
  sun.shadow.camera.left = -95; sun.shadow.camera.right = 95; sun.shadow.camera.top = 72; sun.shadow.camera.bottom = -72;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 260; sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target);
  world.hemi = hemi; world.sun = sun;
  scene.fog = new THREE.Fog('#cdeeff', 160, 430);
}

function buildSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { top: { value: col('#3f9be8') }, hor: { value: col('#c4ecff') }, sunDir: { value: new THREE.Vector3(-.45, .55, .7).normalize() }, sunCol: { value: col('#fff3c8') } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vP;
      void main(){ float h = clamp(vP.y, -1., 1.); vec3 c = mix(hor, top, smoothstep(0.0, 0.6, h));
        float s = max(dot(normalize(vP), sunDir), 0.0); c += sunCol * (pow(s, 400.0) * 1.2 + pow(s, 12.0) * .18);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  dome.scale.setScalar(900); dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);
  world.sky = mat; world.dome = dome;
  // drifting clouds
  const r = rng(31), tx = sharedTex();
  world.clouds = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.cloud, transparent: true, opacity: .9, depthWrite: false, fog: true }));
    const a = r() * TAU, R = 70 + r() * 150;
    m.position.set(Math.cos(a) * R, 26 + r() * 22, Math.sin(a) * R * .8 - 20);
    const s = 26 + r() * 30; m.scale.set(s, s * .5, 1);
    m.userData.v = .4 + r() * .8;
    scene.add(m); world.clouds.push(m);
  }
}

// ---------------------------------------------------------------- ground (one big painted texture + an emissive lava texture)
const AREA_GROUND = { beach: '#9fd36a', jungle: '#3f9a43', volcano: '#8a6a55', pirate: '#cdb27c', grass: '#8fcf5e', lagoon: '#e9dcae', sky: '#8fcf5e' };
const AREA_TRAIL = { beach: '#f3dfb0', jungle: '#c7ad72', volcano: '#4a3b37', pirate: '#e2c38a', grass: '#ecd8a6', lagoon: '#f6e6b8' };
function buildTerrain() {
  const { x0, y0, x1, y1, nx, ny } = TB;
  const TW = 2048, TH = Math.round(2048 * (y1 - y0) / (x1 - x0));
  const sx = TW / (x1 - x0), sy = TH / (y1 - y0);
  const P = ([x, y]) => [(x - x0) * sx, (y - y0) * sy];
  const pathOf = (g, poly) => { g.beginPath(); poly.forEach((p, i) => { const [a, b] = P(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); };
  const curve = (g, pts) => { g.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
  const r = rng(11);
  const map = canvasTex(TW, TH, g => {
    g.fillStyle = '#d9c189'; g.fillRect(0, 0, TW, TH);
    // seabed ripples
    g.globalAlpha = .25;
    for (let i = 0; i < 400; i++) { g.fillStyle = r() < .5 ? '#ecd9a6' : '#c9ad74'; g.beginPath(); g.ellipse(r() * TW, r() * TH, 20 + r() * 60, 6 + r() * 14, r() * 3, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    // wet sand around the coast
    pathOf(g, COAST); g.lineJoin = 'round'; g.strokeStyle = '#e8d29c'; g.lineWidth = 70 * sx; g.stroke();
    g.save(); pathOf(g, COAST); g.clip();
    g.fillStyle = AREA_GROUND.grass; g.fillRect(0, 0, TW, TH);
    // biome colour from the spaces nearby (soft blobs)
    g.filter = 'blur(28px)';
    GROUND_IDS.forEach(id => { const n = NODES[id]; const [a, b] = P([n.x, n.y]); g.fillStyle = AREA_GROUND[n.area] || AREA_GROUND.grass; g.globalAlpha = .9; g.beginPath(); g.arc(a, b, 120 * sx, 0, TAU); g.fill(); });
    g.filter = 'none'; g.globalAlpha = 1;
    // grass variation
    for (let i = 0; i < 1600; i++) {
      const x = r() * TW, y = r() * TH;
      g.fillStyle = ['rgba(255,255,200,.10)', 'rgba(20,60,10,.10)', 'rgba(120,170,40,.12)', 'rgba(255,255,255,.06)'][i % 4];
      g.beginPath(); g.ellipse(x, y, 10 + r() * 40, 6 + r() * 20, r() * 3, 0, TAU); g.fill();
    }
    if (VOLC) {
      const [a, b] = P([VOLC.x, VOLC.y]);
      const gr = g.createRadialGradient(a, b, 0, a, b, VOLC.r * sx * 1.05);
      gr.addColorStop(0, '#2d2220'); gr.addColorStop(.25, '#4a3832'); gr.addColorStop(.6, '#6d5242'); gr.addColorStop(1, 'rgba(110,85,64,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(a, b, VOLC.r * sx * 1.05, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(30,20,18,.35)'; g.lineWidth = 3;
      for (let i = 0; i < 26; i++) { const an = r() * TAU; g.beginPath(); g.moveTo(a + Math.cos(an) * VOLC.r * sx * .2, b + Math.sin(an) * VOLC.r * sx * .2); g.lineTo(a + Math.cos(an + (r() - .5) * .3) * VOLC.r * sx * (.6 + r() * .4), b + Math.sin(an) * VOLC.r * sx * (.6 + r() * .4)); g.stroke(); }
    }
    // beach ring
    g.filter = 'blur(6px)';
    pathOf(g, COAST); g.strokeStyle = '#f3dca2'; g.lineWidth = 78 * sx; g.stroke();
    g.filter = 'none';
    pathOf(g, COAST); g.strokeStyle = '#f7e4b2'; g.lineWidth = 46 * sx; g.stroke();
    // flowers and specks
    for (let i = 0; i < 900; i++) { g.fillStyle = ['#ffffff', '#ffd84a', '#ff7aa8', '#c58cff'][i % 4]; g.globalAlpha = .55; g.beginPath(); g.arc(r() * TW, r() * TH, 1.2 + r() * 1.6, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    g.restore();
    // lagoon floor
    if (LAGOON) { g.filter = 'blur(10px)'; pathOf(g, LAGOON); g.fillStyle = '#ecdcab'; g.fill(); g.filter = 'none'; }
    // trails under the paths (sandy dirt), then a soft shadow under every space
    g.lineCap = 'round'; g.lineJoin = 'round';
    EDGES.forEach(e => {
      if (e.kind === 'sky' || e.kind === 'up' || e.kind === 'down') return;
      const area = e.kind === 'lagoon' ? 'lagoon' : NODES[e.from].area;
      curve(g, e.pts); g.strokeStyle = 'rgba(80,60,30,.16)'; g.lineWidth = 40 * sx; g.stroke();
      curve(g, e.pts); g.strokeStyle = AREA_TRAIL[area] || AREA_TRAIL.grass; g.lineWidth = 28 * sx; g.stroke();
    });
    GROUND_IDS.concat(NODE_IDS.filter(isLagoon)).forEach(id => { const [a, b] = P([NODES[id].x, NODES[id].y]); const gr = g.createRadialGradient(a, b, 18 * sx, a, b, 40 * sx); gr.addColorStop(0, 'rgba(60,40,20,.28)'); gr.addColorStop(1, 'rgba(60,40,20,0)'); g.fillStyle = gr; g.beginPath(); g.arc(a, b, 40 * sx, 0, TAU); g.fill(); });
  }, { aniso: 8 });
  map.flipY = false;
  // lava glow (emissive)
  const ES = .5;
  const lava = canvasTex(TW * ES, TH * ES, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, TW * ES, TH * ES);
    if (!VOLC) return;
    const [a, b] = P([VOLC.x, VOLC.y]).map(v => v * ES), R = VOLC.r * sx * ES;
    const gr = g.createRadialGradient(a, b, 0, a, b, R * .2); gr.addColorStop(0, '#ffd060'); gr.addColorStop(.6, '#ff6a00'); gr.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(a, b, R * .2, 0, TAU); g.fill();
    g.lineCap = 'round'; g.shadowColor = '#ff5a00'; g.shadowBlur = 8;
    const r2 = rng(5);
    for (let i = 0; i < 9; i++) {
      let an = r2() * TAU, rr = R * .14, x = a + Math.cos(an) * rr, y = b + Math.sin(an) * rr;
      g.beginPath(); g.moveTo(x, y);
      while (rr < R * (.55 + r2() * .35)) { rr += 4 + r2() * 5; an += (r2() - .5) * .35; x = a + Math.cos(an) * rr; y = b + Math.sin(an) * rr; g.lineTo(x, y); }
      g.strokeStyle = '#ff7a10'; g.lineWidth = 1.5 + r2() * 2; g.stroke();
    }
    // little lava pools beside the volcano paths
    EDGES.filter(e => e.kind === 'ground' && NODES[e.from].area === 'volcano').forEach((e, i) => {
      const p = e.pts[12], q = e.pts[14], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, side = i % 2 ? 1 : -1;
      const [px, py] = P([p[0] - dy / l * 30 * side, p[1] + dx / l * 30 * side]).map(v => v * ES);
      const gg = g.createRadialGradient(px, py, 0, px, py, 7); gg.addColorStop(0, '#ffcf50'); gg.addColorStop(.7, '#ff5a00'); gg.addColorStop(1, 'rgba(255,40,0,0)');
      g.fillStyle = gg; g.beginPath(); g.ellipse(px, py, 7, 4.5, i, 0, TAU); g.fill();
    });
  });
  lava.flipY = false;
  const geo = new THREE.PlaneGeometry(1, 1, nx - 1, ny - 1);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * TB.step, y = y0 + j * TB.step;
    pos.setXYZ(k, wx(x), HGT[k], wz(y));
    uv.setXY(k, i / (nx - 1), j / (ny - 1));
  }
  // (rows run towards +Z and columns towards +X, so PlaneGeometry's winding already faces up)
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: lava, emissiveIntensity: 1.1 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.detailMap = { value: sharedTex().detail };
    sh.vertexShader = 'varying vec2 vDet;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vDet = (modelMatrix * vec4(transformed, 1.0)).xz * .09;');
    sh.fragmentShader = 'uniform sampler2D detailMap;\nvarying vec2 vDet;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(.84, 1.07, texture2D(detailMap, vDet).r);');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
  world.root.add(mesh);
  world.terrain = mesh;
  // far seabed so the water never looks bottomless at the edges
  const far = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#c7ad78' }));
  far.position.y = -5.8; world.root.add(far);
}

// ---------------------------------------------------------------- water (stylised: shallow → deep colour, foam rings near the shore)
function buildWater() {
  const { nx, ny } = TB;
  const data = new Uint8Array(nx * ny * 4);
  for (let k = 0; k < nx * ny; k++) { const v = clamp(Math.round((HGT[k] + 8) / 32 * 255), 0, 255); data[k * 4] = v; data[k * 4 + 3] = 255; }
  const htex = new THREE.DataTexture(data, nx, ny); htex.magFilter = THREE.LinearFilter; htex.minFilter = THREE.LinearFilter; htex.needsUpdate = true;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    time: { value: 0 }, level: { value: 0 }, htex: { value: null },
    box: { value: new THREE.Vector4(wx(TB.x0), wz(TB.y0), (TB.x1 - TB.x0) * K, (TB.y1 - TB.y0) * K) },
    deep: { value: col('#1f74d6') }, shallow: { value: col('#4fe0e0') }, tint: { value: col('#ffffff') },
    sunDir: { value: new THREE.Vector3(-.45, .55, .7).normalize() },
  }]);
  uniforms.htex.value = htex;
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, fog: true, depthWrite: false,
    vertexShader: `uniform float time; uniform float level; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 p = position; p.y = level + sin(p.x * .21 + time * 1.1) * .07 + sin(p.z * .17 - time * .9) * .07;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float time; uniform float level; uniform sampler2D htex; uniform vec4 box; uniform vec3 deep; uniform vec3 shallow; uniform vec3 tint; uniform vec3 sunDir; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        vec2 uv = (vW.xz - box.xy) / box.zw;
        float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        float ground = mix(-6.0, texture2D(htex, uv).r * 32.0 - 8.0, inside);
        float depth = level - ground;
        float n = sin(vW.x * .9 + time * 1.3) * sin(vW.z * .8 - time * 1.1) + sin(vW.x * 2.3 - time * 1.7 + vW.z * 1.1) * .5;
        vec3 c = mix(shallow, deep, smoothstep(0.1, 4.5, depth + n * .08));
        c *= tint;
        float bands = smoothstep(.6, 1.0, sin(depth * 7.0 - time * 1.8 + n) * .5 + .5) * smoothstep(1.3, .2, depth);
        float shore = smoothstep(.45, 0.0, depth);
        float foam = clamp(max(shore, bands * .55), 0.0, 1.0);
        vec3 nrm = normalize(vec3(n * .12, 1.0, cos(vW.x * .7 + time) * .1));
        vec3 v = normalize(cameraPosition - vW);
        float spec = pow(max(dot(reflect(-sunDir, nrm), v), 0.0), 80.0);
        float fres = pow(1.0 - max(v.y, 0.0), 3.0);
        c = mix(c, vec3(.85, .95, 1.0), fres * .35) + spec * .8;
        c = mix(c, vec3(1.0), foam * .9);
        float a = mix(.42, .93, smoothstep(0.0, 2.2, depth));
        gl_FragColor = vec4(c, max(a, foam * .95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(900, 900, 120, 120).rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(geo, mat); water.renderOrder = 2;
  world.root.add(water);
  world.water = water; world.waterMat = mat;
}

// ---------------------------------------------------------------- spaces (tiles): one merged pedestal mesh + one merged icon-face mesh
const AREA_STONE = { beach: '#fff0d4', jungle: '#a8b39a', volcano: '#5c4b47', sky: '#ffffff', pirate: '#b98a58', lagoon: '#ffd4c8', grass: '#f1ead8' };
const ATLAS_KEYS = [...Object.keys(CON.spaceTypes), 'fog'];
function iconAtlas() {
  const cell = 256, cols = 4, rows = Math.ceil(ATLAS_KEYS.length / cols);
  const tex = canvasTex(cell * cols, cell * rows, g => {
    ATLAS_KEYS.forEach((k, i) => {
      const t = k === 'fog' ? { icon: '❔', color: '#9aa6c0' } : CON.spaceTypes[k];
      const x = (i % cols) * cell + cell / 2, y = Math.floor(i / cols) * cell + cell / 2, R = cell / 2;
      const c = col(t.color), light = '#' + c.clone().lerp(col('#ffffff'), .45).getHexString(), dark = '#' + c.clone().multiplyScalar(.62).getHexString();
      g.fillStyle = dark; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
      const gr = g.createRadialGradient(x - R * .25, y - R * .3, R * .1, x, y, R * .92);
      gr.addColorStop(0, light); gr.addColorStop(1, t.color);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, R * .9, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 9; g.beginPath(); g.arc(x, y, R * .76, 0, TAU); g.stroke();
      if (k === 'coin') {        // a big gold coin (not every computer has the 🪙 emoji)
        const cr = R * .42;
        g.fillStyle = '#a86b00'; g.beginPath(); g.arc(x, y + 5, cr, 0, TAU); g.fill();
        const cg = g.createRadialGradient(x - cr * .3, y - cr * .4, 2, x, y, cr); cg.addColorStop(0, '#fff3a0'); cg.addColorStop(1, '#ffb800');
        g.fillStyle = cg; g.beginPath(); g.arc(x, y, cr, 0, TAU); g.fill();
        g.strokeStyle = '#d58a00'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, cr * .72, 0, TAU); g.stroke();
        g.fillStyle = '#c47800'; g.font = `900 ${cr * 1.05}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+3', x, y + 3);
      } else {
        g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
        g.font = `${R * .95}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.icon, x, y + 6);
        g.shadowColor = 'transparent';
      }
    });
  }, { aniso: 8 });
  return { tex, cols, rows };
}
function buildTiles() {
  const atlas = iconAtlas(); world.atlas = atlas;
  const ped = [], faces = [];
  const prof = [[0, -1.6], [TILE_R * .9, -1.6], [TILE_R * .93, -.1], [TILE_R, .05], [TILE_R, .38], [TILE_R * .96, .5], [TILE_R * .86, .53], [0, .53]].map(([x, y]) => new THREE.Vector2(x, y));
  const base = new THREE.LatheGeometry(prof, 36);
  const faceBase = new THREE.CircleGeometry(TILE_R * .86, 40).rotateX(-Math.PI / 2);
  let vtx = 0;
  NODE_IDS.forEach(id => {
    const p = nodePos(id).setY(nodeY(id));
    const g = base.clone(); g.translate(p.x, p.y, p.z);
    const c = col(AREA_STONE[NODES[id].area] || AREA_STONE.grass), cc = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const y = g.attributes.position.getY(i) - p.y, k = y < 0 ? .72 + (y + 1.6) * .12 : 1;
      cc[i * 3] = c.r * k; cc[i * 3 + 1] = c.g * k; cc[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.deleteAttribute('uv');
    ped.push(g);
    const f = faceBase.clone(); f.translate(p.x, p.y + .545, p.z);
    world.tiles[id] = { start: vtx, count: f.attributes.position.count, key: null, pos: p.clone(), uv0: faceBase.attributes.uv.array.slice() };
    vtx += f.attributes.position.count;
    faces.push(f);
  });
  const pedMesh = new THREE.Mesh(mergeGeometries(ped), new THREE.MeshLambertMaterial({ vertexColors: true }));
  pedMesh.castShadow = true; pedMesh.receiveShadow = true;
  const faceGeo = mergeGeometries(faces);
  const faceMesh = new THREE.Mesh(faceGeo, new THREE.MeshLambertMaterial({ map: atlas.tex, emissive: '#ffffff', emissiveMap: atlas.tex, emissiveIntensity: .18 }));
  faceMesh.receiveShadow = true;
  world.root.add(pedMesh, faceMesh);
  world.faceGeo = faceGeo;
  NODE_IDS.forEach(id => setTileIcon(id, NODES[id].type));
  // a glow ring that flashes when someone lands
  world.flashes = [];
}
function setTileIcon(id, key) {
  const t = world.tiles[id]; if (!t || t.key === key) return;
  t.key = key;
  const i = Math.max(0, ATLAS_KEYS.indexOf(key)), A = world.atlas;
  const cu = (i % A.cols) / A.cols, cv = Math.floor(i / A.cols) / A.rows, su = 1 / A.cols, sv = 1 / A.rows;
  const uv = world.faceGeo.attributes.uv;
  for (let k = 0; k < t.count; k++) {
    const u = t.uv0[k * 2], v = t.uv0[k * 2 + 1];
    uv.setXY(t.start + k, cu + u * su, 1 - (cv + (1 - v) * sv));
  }
  uv.needsUpdate = true;
}

// ---------------------------------------------------------------- paths: stepping stones + direction arrows
const AREA_PEBBLE = { beach: '#fff6e4', jungle: '#d9d2bc', volcano: '#ffb36b', sky: '#ffffff', pirate: '#f0d7a8', lagoon: '#ffe3d6', grass: '#fff6e4' };
function buildPaths() {
  const stones = [], arrows = [], leaves = [];
  EDGES.forEach(e => {
    const a = nodePos(e.from), b = nodePos(e.to);
    const L = e.len * K, gap = TILE_R + .7, usable = L - gap * 2;
    const n = Math.max(1, Math.round(usable / 1.55));
    for (let k = 0; k <= n; k++) {
      const dist = gap + (usable * k) / Math.max(1, n), t = dist / L;
      const p = bez(e, t), y = edgeY(e, t, p[0], p[1]);
      const item = { x: wx(p[0]), y, z: wz(p[1]), e, t, cond: !!e.when, area: e.kind === 'lagoon' ? 'lagoon' : (e.kind === 'sky' || e.kind === 'down') ? 'sky' : NODES[e.from].area };
      if (e.kind === 'up') leaves.push(item); else if (e.kind !== 'down') stones.push(item);
    }
    if (e.kind !== 'down' && e.kind !== 'up') {
      const t = .5, p = bez(e, t), q = bez(e, t + .02);
      arrows.push({ x: wx(p[0]), y: edgeY(e, t, p[0], p[1]) + .16, z: wz(p[1]), ang: Math.atan2(wz(q[1]) - wz(p[1]), wx(q[0]) - wx(p[0])), cond: !!e.when });
    }
    void a; void b;
  });
  // stones: a squashed rounded pebble
  const sg = new THREE.SphereGeometry(.42, 10, 6); sg.scale(1, .32, .85);
  const stoneMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const mk = (list, geo, mat, cb) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    list.forEach((it, i) => { cb(it, e, s); q.setFromEuler(e); p.set(it.x, it.y, it.z); M4.compose(p, q, s); m.setMatrixAt(i, M4); });
    m.count = list.length; m.computeBoundingSphere(); return m;
  };
  const r = rng(3);
  const solid = stones.filter(s => !s.cond), cond = stones.filter(s => s.cond);
  [solid, cond].forEach((list, ci) => {
    const m = mk(list, sg, stoneMat, (it, e, s) => { e.set(0, r() * TAU, 0); const k = .85 + r() * .3; s.set(k, 1, k); });
    list.forEach((it, i) => m.setColorAt(i, col(AREA_PEBBLE[it.area] || AREA_PEBBLE.grass).multiplyScalar(.9 + r() * .15)));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.receiveShadow = true; m.castShadow = qLevel === 'high';
    world.root.add(m);
    if (ci === 1) world.condStones = m;
  });
  // arrows: a flat chevron lying on the path
  const shp = new THREE.Shape(); shp.moveTo(.55, 0); shp.lineTo(-.35, .5); shp.lineTo(-.12, 0); shp.lineTo(-.35, -.5); shp.closePath();
  const ag = new THREE.ExtrudeGeometry(shp, { depth: .12, bevelEnabled: false }).rotateX(Math.PI / 2);
  const arrowMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: .25 });
  const am = mk(arrows, ag, arrowMat, (it, e) => { e.set(0, -it.ang, 0); });
  arrows.forEach((it, i) => am.setColorAt(i, col(it.cond ? '#7fe8ff' : '#ffb347')));
  if (am.instanceColor) am.instanceColor.needsUpdate = true;
  world.root.add(am);
  // beanstalk leaves (edges that climb into the sky)
  if (leaves.length) {
    const lg = new THREE.SphereGeometry(.7, 8, 5); lg.scale(1.2, .22, .75);
    const lm = mk(leaves, lg, new THREE.MeshLambertMaterial({ color: '#4fc35a' }), (it, e) => e.set(0, it.t * 9, 0));
    lm.castShadow = true; world.root.add(lm);
  }
}
function bez(e, t) { const a = NODES[e.from], b = NODES[e.to], u = 1 - t; return [u * u * a.x + 2 * u * t * e.cx + t * t * b.x, u * u * a.y + 2 * u * t * e.cy + t * t * b.y]; }
function edgePoint(e, t, out = new THREE.Vector3()) { const p = bez(e, t); return out.set(wx(p[0]), edgeY(e, t, p[0], p[1]), wz(p[1])); }

// ---------------------------------------------------------------- the sky: cloud platforms, beanstalk, rainbow slide, castle
function cloudBlobs(list, cx, cy, cz, R, n, r) {
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * R * .7, s = R * (.35 + r() * .35);
    const g = new THREE.IcosahedronGeometry(1, 1); g.scale(s * 1.2, s * .55, s);
    g.translate(cx + Math.cos(a) * d, cy - s * .2 - r() * .6, cz + Math.sin(a) * d * .8);
    list.push(g);
  }
}
function buildSkyBits() {
  const r = rng(77), blobs = [];
  NODE_IDS.filter(isSky).forEach(id => { const p = nodePos(id); cloudBlobs(blobs, p.x, SKY_Y - .9, p.z, 3.6, 7, r); });
  EDGES.filter(e => e.kind === 'sky').forEach(e => { for (let t = .25; t < .8; t += .25) { const p = edgePoint(e, t); cloudBlobs(blobs, p.x, SKY_Y - 1.2, p.z, 2.4, 3, r); } });
  const castle = DECOS.find(d => d.icon === '🏰');
  if (castle) cloudBlobs(blobs, wx(castle.x), SKY_Y + 1, wz(castle.y), 9, 16, r);
  if (blobs.length) {
    const g = mergeGeometries(blobs.map(b => { b.deleteAttribute('uv'); return b; }));
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#dfefff', emissiveIntensity: .35, flatShading: true }));
    m.castShadow = true; world.root.add(m);
  }
  // beanstalk: a twisting stem up every edge that climbs into the sky
  EDGES.filter(e => e.kind === 'up').forEach(e => {
    const pts = []; for (let t = 0; t <= 1.0001; t += .05) { const p = edgePoint(e, t); p.x += Math.sin(t * 14) * .5; p.z += Math.cos(t * 14) * .5; p.y -= .6; pts.push(p); }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, .38, 8), new THREE.MeshLambertMaterial({ color: '#3faa48' }));
    tube.castShadow = true; world.root.add(tube);
  });
  // rainbow slide: every edge that comes down from the sky
  EDGES.filter(e => e.kind === 'down').forEach(e => {
    const n = 60, w = 2.2, bands = ['#ff5a6e', '#ff8a3d', '#ffcc3d', '#3ee08b', '#3fb6ff', '#9a6bff'];
    const pos = [], colr = [], idx = [];
    const P = new THREE.Vector3(), Q2 = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k <= n; k++) {
      const t = k / n; edgePoint(e, t, P); edgePoint(e, Math.min(1, t + .01), Q2); if (k === n) { edgePoint(e, t - .01, Q2); Q2.sub(P).negate().add(P); }
      side.subVectors(Q2, P).cross(up).normalize();
      for (let b = 0; b <= bands.length; b++) {
        const o = (b / bands.length - .5) * w * 2; pos.push(P.x + side.x * o, P.y - .25 + Math.abs(b / bands.length - .5) * .5, P.z + side.z * o);
        const c = col(bands[Math.min(bands.length - 1, b)]); colr.push(c.r, c.g, c.b);
      }
      if (k) { const s = bands.length + 1; for (let b = 0; b < bands.length; b++) { const a0 = (k - 1) * s + b, a1 = k * s + b; idx.push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: .12 }));
    m.castShadow = true; world.root.add(m);
  });
  if (castle && assets) buildCastle(wx(castle.x), SKY_Y + 1.2, wz(castle.y));
}
function buildCastle(x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const put = (name, px, py, pz, ry = 0, s = 1) => { const geo = G(name); if (!geo) return; const m = new THREE.Mesh(geo, assets.matVC); m.position.set(px, py, pz); m.rotation.y = ry; m.scale.setScalar(s); m.castShadow = true; g.add(m); };
  // keep
  put('c-keep-base', 0, 0, 0); put('c-keep-mid', 0, 3, 0); put('c-keep-mid', 0, 6, 0); put('c-keep-roof', 0, 9, 0);
  // four towers
  [[-4.4, -2.6], [4.4, -2.6], [-4.4, 2.6], [4.4, 2.6]].forEach(([tx, tz], i) => {
    put('c-tower-base', tx, 0, tz); put('c-tower-mid', tx, 3.9, tz); put('c-tower-roof', tx, 5.3, tz);
    put('c-pennant', tx, 7.6, tz, i);
  });
  put('c-wall', -2.2, 0, 2.6, 0, 1); put('c-wall', 2.2, 0, 2.6, 0, 1); put('c-gate', 0, 0, 3.0, Math.PI / 2, 1.2);
  put('c-flag', 0, 13, 0);
  world.root.add(g);
}

// ---------------------------------------------------------------- scenery (instanced, chosen by area)
const SET = {
  coast: [['palm', 5], ['palm-bend', 4], ['palm-short', 3], ['palm-lush-short', 2], ['rocks-sand', 1], ['pebble', 2], ['grass', 2]],
  beach: [['palm-lush', 3], ['palm', 2], ['tree', 1], ['bush', 3], ['flower-red', 2], ['flower-yellow', 2], ['grass', 4], ['rock', 1]],
  grass: [['tree', 3], ['palm-lush', 2], ['bush', 3], ['bush-detailed', 2], ['flower-purple', 2], ['flower-red', 2], ['grass', 4], ['rock-b', 1]],
  jungle: [['jungle-tree', 4], ['jungle-fat', 3], ['jungle-oak', 3], ['palm-lush', 2], ['bamboo', 3], ['fern', 4], ['bush-detailed', 3], ['mushrooms', 2], ['mushroom-tall', 1], ['grass-leafs', 3], ['rock-tall', 1]],
  volcano: [['pebble', 4], ['rock', 2], ['rock-b', 2], ['stump', 2], ['rocks-sand', 1]],
  pirate: [['palm-pirate', 3], ['palm-bend', 2], ['barrel', 2], ['crate', 2], ['rocks-sand-b', 1], ['grass', 3], ['bush', 2], ['flower-yellow', 1]],
};
const DENSITY = { coast: .55, beach: .45, grass: .5, jungle: .9, volcano: .22, pirate: .45 };
const TINT = { volcano: .55 };
// spaces where the Star can appear: no big trees on them or between them and the camera (it looks from +y / south)
const STAR_SPOTS = NODE_IDS.filter(id => NODES[id].star).map(id => NODES[id]);
const nearStarSpot = (x, y) => STAR_SPOTS.some(n => { const dx = x - n.x, dy = y - n.y; return Math.hypot(dx, dy) < 70 || (dy > 0 && dy < 120 && Math.abs(dx) < 60); });
function buildScenery() {
  const r = rng(2024), items = [];
  const blockers = [];          // path points that must stay clear
  EDGES.forEach(e => e.pts.forEach(p => blockers.push(p)));
  NODE_IDS.forEach(id => blockers.push([NODES[id].x, NODES[id].y, 1]));
  const cell = 60, grid = new Map(), key = (x, y) => (Math.floor(x / cell)) + ',' + (Math.floor(y / cell));
  blockers.forEach(p => { const k = key(p[0], p[1]); (grid.get(k) || grid.set(k, []).get(k)).push(p); });
  const clear = (x, y, rad) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get((Math.floor(x / cell) + i) + ',' + (Math.floor(y / cell) + j)); if (l) for (const p of l) if (Math.hypot(p[0] - x, p[1] - y) < rad + (p[2] ? 18 : 0)) return false; } return true; };
  const placed = [], pk = new Map();
  const free = (x, y, rad) => { const k0 = Math.floor(x / 40), k1 = Math.floor(y / 40); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = pk.get((k0 + i) + ',' + (k1 + j)); if (l) for (const p of l) if (Math.hypot(p.mx - x, p.my - y) < (p.rad + rad) * .75) return false; } return true; };
  const pickFrom = list => { const tot = list.reduce((s, x) => s + x[1], 0); let v = r() * tot; for (const [n, w] of list) { v -= w; if (v < 0) return n; } return list[0][0]; };
  const tries = 14000;
  for (let t = 0; t < tries; t++) {
    const x = 60 + r() * 1540, y = 120 + r() * 880;
    const d = coastAt(x, y); if (d < 8) continue;
    if (LAGOON && signedDist(LAGOON, x, y) > -14) continue;
    let set = d < 48 ? 'coast' : areaAt(x, y);
    if (set === 'lagoon' || set === 'sky') continue;
    if (!SET[set]) set = 'grass';
    if (r() > DENSITY[set]) continue;
    const name = pickFrom(SET[set]); const geo = G(name); if (!geo) continue;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const s = .8 + r() * .45, rad = Math.max(8, geo.boundingSphere.radius * s / K * .55);
    const big = geo.boundingSphere.radius > 2;
    if (!clear(x, y, big ? 44 : 30)) continue;
    if (big && !clear(x, y - 42, 34)) continue;
    if (big && nearStarSpot(x, y)) continue;
    if (VOLC && Math.hypot(x - VOLC.x, y - VOLC.y) < VOLC.r * .45) continue;
    if (!free(x, y, rad)) continue;
    const it = { name, mx: x, my: y, rad, x: wx(x), z: wz(y), y: heightAt(x, y) - .05, s, rot: r() * TAU, tint: (TINT[set] || 1) * (.88 + r() * .2), detail: !big };
    placed.push(it); const k = Math.floor(x / 40) + ',' + Math.floor(y / 40); (pk.get(k) || pk.set(k, []).get(k)).push(it);
  }
  items.push(...placed);
  world.detailMeshes = [];
  const groups = {}; items.forEach(it => (groups[it.name] || (groups[it.name] = [])).push(it));
  for (const name in groups) {
    const list = groups[name];
    // shuffle so lowering the detail removes plants evenly all over the island
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const m = instanced(name, list, { cast: true });
    if (!m) continue;
    m.userData.full = list.length; m.userData.min = list[0].detail ? 0 : list.length;
    world.root.add(m); world.detailMeshes.push(m);
  }
}
function instanced(name, list, o = {}) {
  const geo = G(name); if (!geo || !list.length) return null;
  const m = new THREE.InstancedMesh(geo, assets.matVC, list.length);
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  list.forEach((it, i) => { e.set(0, it.rot || 0, 0); q.setFromEuler(e); s.setScalar(it.s || 1); p.set(it.x, it.y, it.z); M4.compose(p, q, s); m.setMatrixAt(i, M4); m.setColorAt(i, c.setScalar(it.tint || 1)); });
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.castShadow = !!o.cast; m.receiveShadow = true;
  m.computeBoundingSphere();
  return m;
}
function model(name, x, y, z, ry = 0, s = 1) {
  const geo = G(name); if (!geo) return null;
  const m = new THREE.Mesh(geo, assets.matVC); m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(s); m.castShadow = true; m.receiveShadow = true;
  world.root.add(m); return m;
}

// ---------------------------------------------------------------- landmarks beside special spaces (by space type, so new spaces get them too)
function besideSpot(id, dist = 4.6) {
  const n = NODES[id], ex = exitsOf(n)[0], nx = ex ? NODES[ex.to] : null;
  const dx = nx ? nx.x - n.x : 1, dy = nx ? nx.y - n.y : 0, l = Math.hypot(dx, dy) || 1;
  let best = null, bs = -1;
  for (const side of [1, -1]) {
    const x = n.x - dy / l * dist / K * side, y = n.y + dx / l * dist / K * side;
    let sc = 1e9; NODE_IDS.forEach(o => { if (o !== id) sc = Math.min(sc, Math.hypot(NODES[o].x - x, NODES[o].y - y)); });
    EDGES.forEach(e => e.pts.forEach(p => { sc = Math.min(sc, Math.hypot(p[0] - x, p[1] - y) + 15); }));
    if (n.area !== 'sky' && coastAt(x, y) < 10) sc -= 60;
    sc += (n.y - y) * .6;          // the camera looks north: things north of a space never hide it
    if (sc > bs) { bs = sc; best = { x, y, ang: Math.atan2(n.y - y, n.x - x) }; }
  }
  const yy = n.area === 'sky' ? SKY_Y - .2 : heightAt(best.x, best.y);
  return { x: wx(best.x), y: yy, z: wz(best.y), face: -best.ang + Math.PI / 2 };
}
function buildLandmarks() {
  world.rockets = [];
  NODE_IDS.forEach(id => {
    const n = NODES[id], t = n.type;
    if (t === 'shop') { const p = besideSpot(id, 4.4); model('hut', p.x, p.y, p.z, p.face); model('barrel', p.x + 1.8, p.y, p.z + .8, 1); model('crate', p.x - 1.7, p.y, p.z + .9, .4); awning(p); }
    if (t === 'start') {
      const p = besideSpot(id, 5); model('tower-pirate', p.x, p.y, p.z, 0, .95);
      const sea = seaward(n.x, n.y); model('dock', wx(sea.x), -.35, wz(sea.y), sea.ang, 1); model('boat-row', wx(sea.x2), -.35, wz(sea.y2), sea.ang + .6);
    }
    if (t === 'warp' || NODE_IDS.some(o => NODES[o].warpTo === id)) tunnel(besideSpot(id, 3.6));
    if (t === 'rocket') world.rockets.push(rocket(besideSpot(id, 4.4)));
    if (t === 'well') well(besideSpot(id, 4.2));
    if (t === 'wonder') { const p = besideSpot(id, 4.4); model('tent', p.x, p.y, p.z, p.face); model('crate', p.x + 2.2, p.y, p.z - .8, .3); model('flag', p.x - 2, p.y, p.z, 0); }
    if (t === 'item') { const p = besideSpot(id, 3.4); model('chest', p.x, p.y, p.z, p.face + Math.PI); }
    const exits = exitsOf(n);
    if (exits.length > 1) { const p = besideSpot(id, 3.3); model('sign', p.x, p.y, p.z, p.face + .4, 1.05); }
  });
  // pirate ship anchored off the pirate cove
  const pir = NODE_IDS.filter(id => NODES[id].area === 'pirate');
  if (pir.length) {
    const cx = pir.reduce((s, id) => s + NODES[id].x, 0) / pir.length, cy = pir.reduce((s, id) => s + NODES[id].y, 0) / pir.length;
    const sea = seaward(cx, cy, 190);
    world.pirateShip = model('ship-pirate', wx(sea.x), -.5, wz(sea.y), sea.ang + Math.PI / 2);
  }
  // a wreck and a few sea stacks
  const r = rng(9);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, rr = 90 + r() * 18, x = wx(820 + Math.cos(a) * 900), z = wz(560 + Math.sin(a) * 560); void rr;
    if (coastAt((x / K) + 800, (z / K) + 500) > -40) continue;
    model(i % 3 ? 'rock-tall' : 'rock-tall-b', x, -2.4, z, r() * TAU, 1 + r() * .6);
  }
  const wr = seaward(250, 300, 160); model('ship-wreck', wx(wr.x), -1.2, wz(wr.y), wr.ang);
}
function seaward(x, y, far = 120) {
  let best = null;
  for (let a = 0; a < TAU; a += TAU / 48) {
    for (let d = 20; d < 500; d += 10) { const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (coastAt(px, py) < -14) { if (!best || d < best.d) best = { d, a }; break; } }
  }
  const a = best ? best.a : Math.PI / 2, d = best ? best.d : 100;
  return { x: x + Math.cos(a) * (d + far * .3), y: y + Math.sin(a) * (d + far * .3), x2: x + Math.cos(a + .25) * (d + 50), y2: y + Math.sin(a + .25) * (d + 50), ang: -a };
}
function awning(p) {
  const g = new THREE.CylinderGeometry(0, 2.4, 1.1, 8, 1); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#ff6b6b' }));
  m.position.set(p.x, p.y + 4.6, p.z); m.castShadow = true; world.root.add(m);
}
function tunnel(p) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, .45, 8, 18).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#8a6142' }));
  ring.position.set(p.x, p.y + .2, p.z); ring.castShadow = true;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1.15, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1b120c' }));
  hole.position.set(p.x, p.y + .25, p.z);
  world.root.add(ring, hole);
}
function rocket(p) {
  const g = new THREE.Group(); g.position.set(p.x, p.y, p.z);
  const white = new THREE.MeshPhongMaterial({ color: '#f4f6ff', shininess: 60 }), red = new THREE.MeshPhongMaterial({ color: '#ff4d6d', shininess: 60 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, .4, 16), new THREE.MeshLambertMaterial({ color: '#7d8496' })); pad.position.y = .2;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.75, .85, 3.4, 16), white); body.position.y = 2.3;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(.75, 1.4, 16), red); nose.position.y = 4.7;
  const win = new THREE.Mesh(new THREE.CircleGeometry(.32, 16), new THREE.MeshPhongMaterial({ color: '#5fd0ff', emissive: '#1a6080' })); win.position.set(0, 3, .8);
  g.add(pad, body, nose, win);
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.1, .9), red); const a = i * TAU / 3; f.position.set(Math.cos(a) * .85, 1.1, Math.sin(a) * .85); f.rotation.y = -a; g.add(f); }
  g.traverse(o => { o.castShadow = true; });
  world.root.add(g); return g;
}
function well(p) {
  const g = new THREE.Group(); g.position.set(p.x, p.y, p.z);
  const stone = new THREE.MeshLambertMaterial({ color: '#b8c0d4' }), wood = new THREE.MeshLambertMaterial({ color: '#9a6a3f' });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, 1.2, 16, 1, true), stone); wall.position.y = .6; wall.material.side = THREE.DoubleSide;
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#7d6bff', emissive: '#4a3ad0', emissiveIntensity: .7 })); water.position.y = .9;
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(.18, 2.6, .18), wood); p1.position.set(-1.1, 1.3, 0);
  const p2 = p1.clone(); p2.position.x = 1.1;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1, 4), new THREE.MeshLambertMaterial({ color: '#7b5cff' })); roof.position.y = 3; roof.rotation.y = Math.PI / 4;
  g.add(wall, water, p1, p2, roof); g.traverse(o => { o.castShadow = true; });
  world.root.add(g);
}

// ---------------------------------------------------------------- decorations from map-data.js: models, or little animated sprites
const DECO_MODEL = { '🌴': 'palms', '🗿': 'statue-head', '⛵': 'ship-small', '🏴‍☠️': 'flag-pirate', '💎': 'jewel', '🍄': 'mushrooms', '☁️': 'cloud', '🌈': 'rainbow' };
const DECO_ANIM = { '🐬': 'jump', '🐠': 'jump', '🐳': 'bob', '🦜': 'fly', '🐒': 'bob', '🧜‍♀️': 'bob', '🦀': 'walk', '🐢': 'walk', '🦕': 'bob', '🔥': 'flicker' };
function buildDecorations() {
  const r = rng(55);
  DECOS.forEach(d => {
    if (d.icon === '🌋' || d.icon === '🏰') return;
    const x = wx(d.x), z = wz(d.y), gy = Math.max(-.3, heightAt(d.x, d.y)), kind = DECO_MODEL[d.icon];
    if (kind === 'palms') { for (let i = 0; i < 3; i++) model(['palm-lush', 'palm', 'palm-bend'][i], x + (r() - .5) * 4, heightAt(d.x, d.y) - .05, z + (r() - .5) * 4, r() * TAU, .8 + r() * .5); return; }
    if (kind === 'ship-small') { const m = model('ship-small', x, -.45, z, r() * TAU, 1); if (m) world.anim.push({ k: 'sail', o: m, x, z, ph: r() * 6 }); return; }
    if (kind === 'jewel') { const m = model('jewel', x, gy + 1.5, z, 0, 1.6); if (m) world.anim.push({ k: 'spin', o: m, y: gy + 1.5 }); return; }
    if (kind === 'cloud') { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sharedTex().cloud, transparent: true, depthWrite: false })); s.position.set(x, SKY_Y + 4, z); s.scale.set(16, 8, 1); world.root.add(s); return; }
    if (kind === 'rainbow') { rainbowArc(x, SKY_Y - 2, z, 7, .1); return; }
    if (kind) { model(kind, x, gy - .05, z, r() * TAU, d.icon === '🗿' ? 1.2 : 1); return; }
    // anything else: a little animal or thing as a sprite
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(d.icon), transparent: true, depthWrite: false }));
    const s = clamp(d.size * K * .75, 2, 5);
    const inSea = coastAt(d.x, d.y) < 0;
    const y = (inSea ? 0 : gy) + s * .45;
    sp.position.set(x, y, z); sp.scale.set(s, s, 1);
    world.root.add(sp);
    world.anim.push({ k: DECO_ANIM[d.icon] || 'idle', o: sp, x, y, z, s, ph: r() * 6 });
  });
}
function rainbowArc(x, y, z, R, w) {
  const bands = ['#ff5a6e', '#ff8a3d', '#ffcc3d', '#3ee08b', '#3fb6ff', '#9a6bff'];
  const g = new THREE.Group(); g.position.set(x, y, z);
  bands.forEach((c, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(R - i * R * w * .9, R * w * .45, 6, 40, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .75, fog: true })); g.add(m); });
  world.root.add(g); return g;
}

// ---------------------------------------------------------------- the Star
function buildStar() {
  const shp = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? .78 : 1.75; const x = Math.cos(a) * rr, y = -Math.sin(a) * rr; i ? shp.lineTo(x, y) : shp.moveTo(x, y); }
  shp.closePath();
  const geo = new THREE.ExtrudeGeometry(shp, { depth: .45, bevelEnabled: true, bevelThickness: .28, bevelSize: .22, bevelSegments: 3 }); geo.center();
  const mat = new THREE.MeshPhongMaterial({ color: '#ffcf2e', emissive: '#ff9d00', emissiveIntensity: .55, specular: '#fff6c8', shininess: 90 });
  const star = new THREE.Mesh(geo, mat); star.castShadow = true;
  const g = new THREE.Group(); g.add(star);
  const tx = sharedTex();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.glow, color: '#ffd24a', transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(9, 9, 1); g.add(glow);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.1, 46, 24, 1, true), new THREE.MeshBasicMaterial({ map: tx.beam, color: '#ffd76a', transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.y = 20;
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx.ring, color: '#ffd24a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.scale.setScalar(TILE_R * 2.9);
  const base = new THREE.Group(); base.add(beam, ring);
  // sparkles rising around it
  const N = 40, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { seed[i] = Math.random(); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: tx.spark, color: '#ffe9a0', size: .7, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.frustumCulled = false;
  base.add(pts);
  scene.add(g, base);
  world.star = { g, star, glow, base, ring, beam, pts, node: null, from: null, to: null, t: 1, pos: new THREE.Vector3(0, -50, 0) };
}

// ---------------------------------------------------------------- pawns (one per player): glossy pawn in the player's colour + avatar badge
const pawnGeo = (() => {
  let g = null;
  return () => {
    if (g) return g;
    const prof = [[0, 0], [.95, 0], [.98, .14], [.9, .26], [.62, .42], [.46, .8], [.38, 1.25], [.36, 1.42], [.62, 1.52], [.64, 1.62], [.4, 1.7], [0, 1.72]].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.LatheGeometry(prof, 28);
    const head = new THREE.SphereGeometry(.56, 24, 16); head.translate(0, 2.18, 0);
    body.deleteAttribute('uv'); head.deleteAttribute('uv');
    g = mergeGeometries([body, head]); g.computeVertexNormals();
    return g;
  };
})();
function badgeCanvas(p) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const g = c.getContext('2d'), cx = 128, cy = 192, R = 104;
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 6;
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill(); g.shadowColor = 'transparent';
  g.fillStyle = p.color; g.beginPath(); g.arc(cx, cy, R - 9, 0, TAU); g.fill();
  const gr = g.createRadialGradient(cx - 30, cy - 40, 10, cx, cy, R - 18);
  const pc = col(p.color); gr.addColorStop(0, '#' + pc.clone().lerp(col('#ffffff'), .75).getHexString()); gr.addColorStop(1, '#' + pc.clone().lerp(col('#ffffff'), .35).getHexString());
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R - 20, 0, TAU); g.fill();
  g.font = `118px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.avatar, cx, cy + 8);
  if (p.hat) { g.save(); g.translate(cx + 6, 62); g.rotate(-.18); g.font = `92px ${EMOJI}`; g.fillText(p.hat, 0, 0); g.restore(); }
  return c;
}
function makeToken(p, i) {
  const mat = new THREE.MeshPhongMaterial({ color: p.color, shininess: 95, specular: '#666666' });
  const pawn = new THREE.Mesh(pawnGeo(), mat); pawn.castShadow = true;
  const rimMat = new THREE.MeshPhongMaterial({ color: '#ffffff', shininess: 80 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.92, .1, 8, 28).rotateX(Math.PI / 2), rimMat); rim.position.y = .2;
  const body = new THREE.Group(); body.add(pawn, rim);
  const tex = new THREE.CanvasTexture(badgeCanvas(p)); tex.colorSpace = THREE.SRGBColorSpace;
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  badge.scale.set(2.5, 3.125, 1); badge.position.y = 4.35; badge.renderOrder = 20;
  const tx = sharedTex();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx.blob, transparent: true, depthWrite: false }));
  shadow.scale.setScalar(2.6);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx.ring, color: p.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.scale.setScalar(4); ring.visible = false;
  const g = new THREE.Group(); g.add(body, badge);
  scene.add(g, shadow, ring);
  const T = { g, body, badge, shadow, ring, mat, tex, p: { name: p.name, avatar: p.avatar, color: p.color, hat: p.hat }, node: p.node, queue: [], cur: null, pos: new THREE.Vector3(), off: new THREE.Vector3(), offT: new THREE.Vector3(), i, idle: Math.random() * 6, squash: 0 };
  nodePos(p.node, T.pos); T.g.position.copy(T.pos);
  return T;
}
function disposeTokens() { world.tokens.forEach(T => { scene.remove(T.g, T.shadow, T.ring); T.tex.dispose(); T.mat.dispose(); }); world.tokens = []; }

// ---------------------------------------------------------------- dice blocks (Mario-Party style number blocks above the pawn)
function diceFace(v, rolling) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#fff7d6'); gr.addColorStop(1, '#ffd25a');
  g.fillStyle = '#e08a00'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = gr; g.beginPath(); g.roundRect(7, 7, 114, 114, 18); g.fill();
  g.fillStyle = rolling ? '#c46a00' : '#7a2e00';
  g.font = `900 ${String(v).length > 1 ? 66 : 80}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(v), 64, 70);
  return c;
}
function buildDice() {
  world.dice = [];
  for (let i = 0; i < 3; i++) {
    const c = diceFace('?', true), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new RoundedBoxGeometry(1.8, 1.8, 1.8, 3, .3), new THREE.MeshPhongMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: .25, shininess: 60 }));
    m.visible = false; m.castShadow = false; scene.add(m);
    world.dice.push({ m, c, tex, v: null, shown: 0, scale: 0 });
  }
  world.diceState = { key: '', resultAt: 0, rolling: false, vals: [], hideAt: 0 };
}
function setDieFace(d, v, rolling) {
  if (d.v === v + (rolling ? 'r' : '')) return;
  d.v = v + (rolling ? 'r' : '');
  const g = d.c.getContext('2d'), src = diceFace(v, rolling); g.clearRect(0, 0, 128, 128); g.drawImage(src, 0, 0);
  d.tex.needsUpdate = true;
}

// ---------------------------------------------------------------- particles & effects
function buildFxLayer() {
  const N = 600, pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), size = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(colr, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: sharedTex().spark }, scale: { value: 400 } },
    vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float scale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 30;
  scene.add(pts);
  world.parts = { pts, g, N, list: [], mat };
  // coins that pop out of a space
  const cg = G('coin');
  if (cg) { const cm = new THREE.InstancedMesh(cg, new THREE.MeshPhongMaterial({ vertexColors: true, emissive: '#7a5000', emissiveIntensity: .4, shininess: 90 }), 24); cm.count = 0; cm.frustumCulled = false; scene.add(cm); world.coins = { m: cm, list: [] }; }
  world.pops = [];
}
function emit(n, at, o = {}) {
  const P = world.parts, k = Math.max(1, Math.round(n * Q().particles));
  for (let i = 0; i < k; i++) {
    if (P.list.length >= P.N) P.list.shift();
    const a = Math.random() * TAU, sp = (o.speed || 6) * (.4 + Math.random() * .8), up = (o.up || 6) * (.5 + Math.random());
    const c = col(Array.isArray(o.color) ? o.color[i % o.color.length] : (o.color || '#ffe27a'));
    P.list.push({ x: at.x + (Math.random() - .5) * (o.spread || .6), y: at.y + (Math.random() - .5) * (o.spread || .6), z: at.z + (Math.random() - .5) * (o.spread || .6), vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp, life: 0, max: (o.life || 1.1) * (.7 + Math.random() * .6), size: (o.size || 1) * (.6 + Math.random() * .7), c, g: o.gravity == null ? 9 : o.gravity, drag: o.drag || 1.2 });
  }
}
function stepParticles(dt) {
  const P = world.parts, pos = P.g.attributes.position, colr = P.g.attributes.color, size = P.g.attributes.size;
  P.list = P.list.filter(p => (p.life += dt) < p.max);
  for (let i = 0; i < P.N; i++) {
    const p = P.list[i];
    if (!p) { size.setX(i, 0); continue; }
    p.vy -= p.g * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const f = 1 - p.life / p.max;
    pos.setXYZ(i, p.x, p.y, p.z); colr.setXYZ(i, p.c.r * f * 1.4, p.c.g * f * 1.4, p.c.b * f * 1.4); size.setX(i, p.size * (0.4 + f * .8));
  }
  pos.needsUpdate = colr.needsUpdate = size.needsUpdate = true;
  P.mat.uniforms.scale.value = H * renderer.getPixelRatio() * .5;
  // coins
  if (world.coins) {
    const C2 = world.coins, M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    C2.list = C2.list.filter(c => (c.life += dt) < c.max);
    C2.list.forEach((c, i) => {
      c.vy -= 16 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      const f = c.life / c.max; e.set(0, c.life * 9 + c.ph, 0); q.setFromEuler(e); s.setScalar(1.3 * (f > .75 ? (1 - f) * 4 : 1)); p.set(c.x, c.y, c.z);
      M4.compose(p, q, s); C2.m.setMatrixAt(i, M4);
    });
    C2.m.count = C2.list.length; C2.m.instanceMatrix.needsUpdate = true;
  }
  // emoji pops
  world.pops = world.pops.filter(o => {
    o.life += dt; const f = o.life / o.max;
    if (f >= 1) { scene.remove(o.s); o.s.material.dispose(); return false; }
    o.s.position.y = o.y + Math.min(1, f * 3) * 3; const sc = o.size * (f < .2 ? f / .2 * 1.2 : f > .8 ? (1 - f) / .2 : 1); o.s.scale.set(sc, sc, 1); o.s.material.opacity = f > .8 ? (1 - f) / .2 : 1;
    return true;
  });
}
function coinBurst(at, n = 6) {
  if (!world.coins) return;
  for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.random() * .4; world.coins.list.push({ x: at.x, y: at.y + .6, z: at.z, vx: Math.cos(a) * 2.6, vy: 9 + Math.random() * 3, vz: Math.sin(a) * 2.6, life: 0, max: 1.05, ph: Math.random() * 6 }); }
  world.coins.list = world.coins.list.slice(-24);
}
function emojiPop(icon, at, size = 3) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(icon), transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 25;
  s.position.copy(at); scene.add(s);
  world.pops.push({ s, y: at.y, life: 0, max: 1.3, size });
}

// ================================================================== looks: round events and bosses change the sky, fog, light and sea
function lookFor(ev, boss) {
  const L = { sky: col('#3f9be8'), hor: col('#c4ecff'), fog: col('#cfeeff'), near: 170, far: 470, sunC: col('#fff1d8'), sun: 2.5, hemi: 1.15, level: 0, rainbow: 0, meteors: 0, fireworks: 0, cloudSpeed: 1, waterTint: col('#ffffff'), storm: 0 };
  const id = ev && ev.id;
  if (id === 'fog') Object.assign(L, { sky: col('#9fb0c4'), hor: col('#d9e0e8'), fog: col('#d3dae2'), near: 18, far: 135, sun: 1.3, hemi: 1.3 });
  if (id === 'lowtide') L.level = -.85;
  if (id === 'rainbow') L.rainbow = 1;
  if (id === 'shooting' || id === 'finale') Object.assign(L, { sky: col('#252a66'), hor: col('#ff9d7a'), fog: col('#b48aa6'), near: 150, far: 430, sunC: col('#ffb27a'), sun: 1.7, hemi: .75, meteors: id === 'shooting' ? 1 : 0, fireworks: id === 'finale' ? 1 : 0, waterTint: col('#c9b6ff') });
  if (id === 'wind') L.cloudSpeed = 5;
  if (boss) Object.assign(L, { sky: col(boss.id === 'dragon' ? '#5a1f1a' : '#2c2350'), hor: col(boss.id === 'dragon' ? '#ff7a3d' : '#7c5a8f'), fog: col(boss.id === 'dragon' ? '#7a3a2c' : '#4f4566'), near: 60, far: 300, sun: 1.1, hemi: .7, sunC: col(boss.id === 'dragon' ? '#ff9a5a' : '#c6b6ff'), waterTint: col('#9a8ac0'), storm: 1 });
  return L;
}
function stepLook(dt) {
  const T = world.look, C2 = world.curLook, k = 1 - Math.exp(-dt * 1.6);
  ['sky', 'hor', 'fog', 'sunC', 'waterTint'].forEach(n => C2[n].lerp(T[n], k));
  ['near', 'far', 'sun', 'hemi', 'rainbow', 'meteors', 'fireworks', 'cloudSpeed', 'storm'].forEach(n => { C2[n] = lerp(C2[n], T[n], k); });
  C2.level = lerp(C2.level, T.level, 1 - Math.exp(-dt * .9));
  world.sky.uniforms.top.value.copy(C2.sky); world.sky.uniforms.hor.value.copy(C2.hor);
  scene.fog.color.copy(C2.fog); scene.fog.near = C2.near; scene.fog.far = C2.far;
  world.sun.color.copy(C2.sunC); world.sun.intensity = C2.sun; world.hemi.intensity = C2.hemi;
  world.waterMat.uniforms.level.value = C2.level; world.waterMat.uniforms.tint.value.copy(C2.waterTint);
  if (C2.rainbow > .02 && !world.bigRainbow) world.bigRainbow = rainbowArc(0, -6, -10, 70, .035);
  if (world.bigRainbow) { world.bigRainbow.visible = C2.rainbow > .02; world.bigRainbow.children.forEach(m => { m.material.opacity = .55 * C2.rainbow; }); }
  if (C2.meteors > .5 && Math.random() < dt * 1.2) { const a = new THREE.Vector3((Math.random() - .5) * 160, 50 + Math.random() * 20, -40 - Math.random() * 60); for (let i = 0; i < 12; i++) emit(1, a.clone().add(new THREE.Vector3(i * 1.2, -i * .5, 0)), { color: '#fff2c0', up: 0, speed: .5, gravity: 0, life: .8, size: 2.2 - i * .12 }); }
  if (C2.fireworks > .5 && Math.random() < dt * 1.5) { const a = new THREE.Vector3((Math.random() - .5) * 120, 30 + Math.random() * 18, -20 - Math.random() * 50); emit(46, a, { color: ['#ff5a6e', '#ffcc3d', '#3fb6ff', '#3ee08b', '#ff70cf'][Math.random() * 5 | 0], speed: 16, up: 4, gravity: 4, life: 1.5, size: 2.4, drag: 1.4 }); }
  if (C2.storm > .5 && Math.random() < dt * .25) world.flashT = .25;
  if (world.flashT > 0) { world.flashT -= dt; world.hemi.intensity += 2.5 * Math.max(0, world.flashT) / .25; }
}

// ================================================================== camera
const cam = { target: new THREE.Vector3(2, 0, 6), dist: 120, pitch: .9, yaw: 0, want: { target: new THREE.Vector3(2, 0, 6), dist: 120, pitch: .9, yaw: 0 }, zoom: 1, userYaw: 0, userPitch: 0, shake: 0, mapView: false, shot: '' };
// the whole island (fits the free part of the screen: wide screens need less distance than narrow ones)
const OVERVIEW = () => ({ target: new THREE.Vector3(wx(840), 0, wz(540)), dist: 142 * Math.max(1, 1.75 / effAspect()), pitch: 1.0 });
function fitPoints(pts, minDist = 30) {
  const box = new THREE.Box3(); pts.forEach(p => box.expandByPoint(p));
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const rad = Math.max(s.x / Math.max(1, effAspect()) * 1.1, s.z * 1.2, 8);
  return { target: c, dist: Math.max(minDist, rad * 1.55 + 14) };
}
function chooseShot(dt) {
  const w = cam.want;
  if (mode === 'setup' || mode === 'results') { const o = OVERVIEW(); w.target.copy(o.target); w.dist = mode === 'results' ? 120 : 112; w.pitch = .62; w.yaw = Math.sin(clock * .05) * .6; return; }
  const ov = OVERVIEW();
  if (!S || cam.mapView || cam.cine) { if (cam.cine) return; w.target.copy(ov.target); w.dist = ov.dist; w.pitch = ov.pitch; w.yaw = 0; return; }
  const P = S.prompt;
  const focusTok = S.focus >= 0 ? world.tokens[S.focus] : null;
  if (P && P.arrows && P.arrows.length && focusTok) {
    const pts = [focusTok.g.position.clone(), ...P.arrows.map(a => nodePos(a.node))];
    const f = fitPoints(pts, 34); w.target.copy(f.target); w.dist = f.dist; w.pitch = .9; w.yaw = 0; return;
  }
  if (focusTok) {
    w.target.copy(focusTok.g.position); w.target.y += 1.2; w.target.z -= 1.5;
    w.dist = 36; w.pitch = .82; w.yaw = 0;
    if (S.dice || (S.moving && S.moving.left > 0)) w.dist = 33;
    return;
  }
  w.target.copy(ov.target); w.dist = ov.dist; w.pitch = ov.pitch; w.yaw = Math.sin(clock * .08) * .12;
}
function stepCamera(dt) {
  chooseShot(dt);
  const w = cam.want, k = 1 - Math.exp(-dt * (cam.cine ? 1.4 : 2.4)), kd = 1 - Math.exp(-dt * 1.7);
  cam.target.lerp(w.target, k);
  cam.dist = lerp(cam.dist, w.dist * cam.zoom, kd);
  cam.pitch = lerp(cam.pitch, clamp(w.pitch + cam.userPitch, .35, 1.45), kd);
  cam.yaw = lerp(cam.yaw, w.yaw + cam.userYaw, kd);
  const cp = Math.cos(cam.pitch);
  camera.position.set(cam.target.x + Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + Math.sin(cam.pitch) * cam.dist, cam.target.z + Math.cos(cam.yaw) * cp * cam.dist);
  if (cam.shake > 0) { cam.shake = Math.max(0, cam.shake - dt); const s = cam.shake * .9; camera.position.x += (Math.random() - .5) * s; camera.position.y += (Math.random() - .5) * s; }
  camera.lookAt(cam.target);
  // the sky dome follows the camera
  world.dome.position.copy(camera.position);
}

// ================================================================== overlay: crisp HTML labels that follow 3D points
const ov = { els: new Map() };
function screenOf(v3, out = { x: 0, y: 0, vis: false }) {
  const v = v3.clone().project(camera);
  out.x = (v.x * .5 + .5) * W; out.y = (-v.y * .5 + .5) * H; out.vis = v.z < 1 && v.z > -1;
  return out;
}
function overlayEl(key, cls, html) {
  let e = ov.els.get(key);
  if (!e) { e = document.createElement('div'); e.className = 'b3-lbl ' + cls; overlay.appendChild(e); ov.els.set(key, e); e._html = null; }
  if (html != null && e._html !== html) { e.innerHTML = html; e._html = html; }
  e._seen = true;
  return e;
}
function placeEl(e, p3, dy = 0) { const s = screenOf(p3); e.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + dy).toFixed(1)}px)`; e.style.visibility = s.vis ? '' : 'hidden'; }
function sweepOverlay() { ov.els.forEach((e, k) => { if (!e._seen && !e._keep) { e.remove(); ov.els.delete(k); } e._seen = false; }); }
const floats = [];
function floatText(pi, text, cls) {
  const T = world && world.tokens[pi]; if (!T) return;
  const e = document.createElement('div'); e.className = 'b3-float ' + (cls || ''); e.textContent = text;
  overlay.appendChild(e);
  floats.push({ e, T, t: 0 });
}
function stepFloats(dt) {
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.t += dt;
    if (f.t > 1.4) { f.e.remove(); floats.splice(i, 1); continue; }
    const p = f.T.g.position.clone(); p.y += 5.6; placeEl(f.e, p, -f.t * 46);
    f.e.style.opacity = f.t > 1 ? (1.4 - f.t) / .4 : 1;
  }
}

// ================================================================== state → scene
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
let pickHandler = null;
function syncTokens() {
  const ps = S.players;
  const same = world.tokens.length === ps.length && world.tokens.every((T, i) => T.p.name === ps[i].name && T.p.color === ps[i].color && T.p.avatar === ps[i].avatar);
  if (!same || world.gameId !== S.gameId) { disposeTokens(); world.tokens = ps.map(makeToken); world.gameId = S.gameId; }
  ps.forEach((p, i) => {
    const T = world.tokens[i];
    if (T.p.hat !== p.hat) { T.p.hat = p.hat; const c = badgeCanvas(p); T.tex.image = c; T.tex.needsUpdate = true; }
    if (T.node !== p.node) {
      const last = T.queue.length ? T.queue[T.queue.length - 1].to : T.node;
      const adj = exitsOf(NODES[last]).some(e => e.to === p.node) || exitsOf(NODES[p.node]).some(e => e.to === last);
      T.queue.push({ from: last, to: p.node, kind: adj ? 'hop' : 'fly' });
      T.node = p.node;
    }
    T.away = !!p.away;
  });
  // where on each space the pawns stand (side by side when they share one)
  const groups = {};
  ps.forEach((p, i) => (groups[p.node] = groups[p.node] || []).push(i));
  ps.forEach((p, i) => {
    const g = groups[p.node], k = g.indexOf(i), n = g.length, T = world.tokens[i];
    if (n > 1) { const a = k / n * TAU + .6; T.offT.set(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15); } else T.offT.set(0, 0, 0);
  });
}
function stepTokens(dt) {
  const sp = SPEED();
  world.tokens.forEach((T, i) => {
    T.off.lerp(T.offT, 1 - Math.exp(-dt * 8));
    if (!T.cur && T.queue.length) { T.cur = T.queue.shift(); T.cur.t = 0; T.cur.dur = T.cur.kind === 'hop' ? .3 / sp : 1.0 / sp; if (T.queue.length > 2) T.cur.dur *= .5; }
    const active = S && S.focus === i && S.screen !== 'mg';
    let y0 = 0, lift = 0;
    if (T.cur) {
      const c = T.cur; c.t += dt / c.dur;
      const t = Math.min(1, c.t);
      if (c.kind === 'hop') {
        const e = EDGES.find(e => e.from === c.from && e.to === c.to) || EDGES.find(e => e.from === c.to && e.to === c.from);
        if (e) { const tt = e.from === c.from ? t : 1 - t; edgePoint(e, tt, tmpV); tmpV.y = lerp(nodeY(c.from), nodeY(c.to), t) + .55; if (e.kind === 'up' || e.kind === 'down') tmpV.y = edgeY(e, tt, ...bez(e, tt)) + .55; }
        else { nodePos(c.from, tmpV); nodePos(c.to, tmpV2); tmpV.lerp(tmpV2, t); }
        lift = Math.sin(t * Math.PI) * 1.7;
      } else {
        nodePos(c.from, tmpV); nodePos(c.to, tmpV2);
        const d = tmpV.distanceTo(tmpV2); tmpV.lerp(tmpV2, sstep(0, 1, t));
        lift = Math.sin(t * Math.PI) * Math.max(6, d * .35);
      }
      T.pos.copy(tmpV);
      if (c.t >= 1) {
        T.cur = null; T.squash = 1;
        if (c.kind === 'fly') emit(16, T.pos, { color: ['#ffffff', T.p.color], speed: 5, up: 3, life: .7 });
        else emit(4, T.pos, { color: '#fff3d6', speed: 3, up: 1.5, life: .4, size: .7 });
      }
    } else nodePos(T.node, T.pos);
    T.idle += dt;
    y0 = active && !T.cur ? Math.abs(Math.sin(T.idle * 3.2)) * .35 : 0;
    T.g.position.set(T.pos.x + T.off.x, T.pos.y + lift + y0, T.pos.z + T.off.z);
    T.squash = Math.max(0, T.squash - dt * 4);
    const sq = Math.sin(T.squash * Math.PI) * .25;
    T.body.scale.set(1 + sq, 1 - sq, 1 + sq);
    T.body.rotation.y = T.cur && T.cur.kind === 'fly' ? T.cur.t * TAU * 2 : Math.sin(T.idle * .7 + i) * .3;
    const s = active ? 1.18 : 1; T.badge.scale.set(2.5 * s, 3.125 * s, 1); T.badge.material.opacity = T.away ? .5 : 1;
    const gy = T.cur ? lerp(nodeY(T.cur.from), nodeY(T.cur.to), T.cur.t) + .56 : T.pos.y + .01;
    T.shadow.position.set(T.g.position.x, gy, T.g.position.z); T.shadow.scale.setScalar(2.6 / (1 + lift * .15));
    T.ring.visible = active; T.ring.position.set(T.g.position.x, gy + .02, T.g.position.z); T.ring.scale.setScalar(3.6 + Math.sin(clock * 4) * .35);
    T.ring.material.opacity = .75 + Math.sin(clock * 4) * .25;
  });
}
function stepStar(dt) {
  const st = world.star;
  const want = S && S.star && NODES[S.star] ? S.star : null;
  if (want !== st.node) {
    if (st.node && want) { st.from = nodePos(st.node).add(new THREE.Vector3(0, 4.2, 0)); st.t = 0; }
    else st.t = 1;
    st.node = want;
  }
  if (!want) { st.g.visible = st.base.visible = false; return; }
  st.g.visible = st.base.visible = true;
  const to = nodePos(want, tmpV2).add(new THREE.Vector3(0, 4.2, 0));
  if (st.t < 1 && st.from) {
    st.t = Math.min(1, st.t + dt / (1.6 / Math.sqrt(SPEED())));
    const t = sstep(0, 1, st.t);
    st.pos.copy(st.from).lerp(to, t); st.pos.y += Math.sin(t * Math.PI) * 14;
    if (Math.random() < .8) emit(2, st.pos, { color: '#ffe27a', speed: 1, up: 0, gravity: 1, life: .8, size: 1.4 });
    st.base.visible = st.t > .9;
  } else st.pos.copy(to);
  st.g.position.copy(st.pos); st.g.position.y += Math.sin(clock * 2) * .35;
  // seen from far away (the island overview) the Star grows so it still stands out
  const big = clamp(cam.dist / 45, 1, 2.3); st.g.scale.setScalar(big); st.g.position.y += (big - 1) * 2.2;
  st.star.rotation.y = clock * 1.6;
  st.glow.material.opacity = .65 + Math.sin(clock * 3) * .15;
  nodePos(want, st.base.position); st.base.position.y -= .5;
  st.ring.position.y = .58; st.ring.rotation.y = clock * .5; st.ring.scale.setScalar(TILE_R * 2.9 + Math.sin(clock * 3) * .25);
  // sparkles rising around the star's space
  const pos = st.pts.geometry.attributes.position, seed = st.pts.geometry.attributes.seed;
  for (let i = 0; i < pos.count; i++) {
    const s0 = seed.getX(i), t = (clock * .35 + s0) % 1, a = s0 * 40 + clock * .6;
    pos.setXYZ(i, Math.cos(a) * (1.6 + s0 * 1.2), .6 + t * 9, Math.sin(a) * (1.6 + s0 * 1.2));
  }
  pos.needsUpdate = true;
  st.pts.material.opacity = .9;
}
function stepDice(dt) {
  const ds = world.diceState, d = S && S.dice, T = S && S.focus >= 0 ? world.tokens[S.focus] : null;
  const sp = SPEED();
  if (d && T && S.screen !== 'mg' && mode === 'game') {
    const key = (d.rolling ? 'r' : 'v') + d.n + (d.vals ? d.vals.join(',') : '');
    if (key !== ds.key) {
      ds.key = key;
      if (!d.rolling) { ds.resultAt = clock; world.dice.forEach((b, i) => { if (i < d.n) { setDieFace(b, d.vals[i], false); b.pop = 1; emit(18, b.m.position, { color: ['#ffd24a', '#ffffff'], speed: 6, up: 4, life: .6 }); } }); }
      else ds.resultAt = 0;
    }
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const hideAfter = .9 / Math.sqrt(sp);
    const showing = d.rolling || clock - ds.resultAt < hideAfter;
    world.dice.forEach((b, i) => {
      const on = i < d.n && showing;
      b.scale = lerp(b.scale, on ? 1 : 0, 1 - Math.exp(-dt * 14));
      b.m.visible = b.scale > .02;
      if (!b.m.visible) return;
      const off = (i - (d.n - 1) / 2) * 2.3;
      b.m.position.copy(T.g.position).addScaledVector(right, off); b.m.position.y += 6.6 + Math.sin(clock * 5 + i) * .12;
      if (d.rolling) {
        if (Math.random() < dt * 14) setDieFace(b, 1 + (Math.random() * (d.max || 10) | 0), true);
        b.m.rotation.x += dt * 9; b.m.rotation.y += dt * 11;
      } else {
        // face the camera
        const target = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position, b.m.position, camera.up));
        b.m.quaternion.slerp(target, 1 - Math.exp(-dt * 12));
      }
      b.pop = Math.max(0, (b.pop || 0) - dt * 3);
      b.m.scale.setScalar(b.scale * (1 + Math.sin((b.pop || 0) * Math.PI) * .35));
    });
  } else { ds.key = ''; world.dice.forEach(b => { b.scale = lerp(b.scale, 0, 1 - Math.exp(-dt * 14)); b.m.visible = b.scale > .02; if (b.m.visible) b.m.scale.setScalar(b.scale); }); }
  // the steps-left bubble above the walking pawn
  if (S && T && S.screen !== 'mg') {
    let txt = '';
    if (S.moving && S.moving.left > 0 && S.moving.pi === S.focus) txt = S.moving.left;
    else if (d && !d.rolling && clock - ds.resultAt >= .9 / Math.sqrt(sp)) txt = d.total;
    if (txt !== '') { const e = overlayEl('steps', 'b3-steps', `<b>${txt}</b>`); const p = T.g.position.clone(); p.y += 6.2; placeEl(e, p); }
  }
}
function stepAnim(dt) {
  world.anim.forEach(a => {
    const t = clock + (a.ph || 0);
    if (a.k === 'jump') { const c = (t * .45) % 1; const up = c < .35 ? Math.sin(c / .35 * Math.PI) : 0; a.o.position.set(a.x + c * 6 - 3, a.y - a.s * .5 + up * 4, a.z); a.o.material.rotation = up ? (c / .35 - .5) * -1.6 : 0; a.o.visible = c < .4; if (c > .34 && c < .36 && Math.random() < .5) emit(6, a.o.position, { color: '#ffffff', speed: 2, up: 3, life: .5 }); }
    else if (a.k === 'bob') { a.o.position.y = a.y + Math.sin(t * 1.6) * .25; }
    else if (a.k === 'fly') { a.o.position.set(a.x + Math.cos(t * .5) * 6, a.y + 4 + Math.sin(t * 1.3), a.z + Math.sin(t * .5) * 4); }
    else if (a.k === 'walk') { a.o.position.x = a.x + Math.sin(t * .4) * 2.2; a.o.position.y = a.y + Math.abs(Math.sin(t * 5)) * .15; }
    else if (a.k === 'flicker') { const s = a.s * (1 + Math.sin(t * 13) * .08); a.o.scale.set(s, s, 1); }
    else if (a.k === 'sail') { a.o.position.x = a.x + Math.sin(t * .05) * 8; a.o.position.z = a.z + Math.cos(t * .05) * 3; a.o.rotation.y = Math.cos(t * .05) * .5 + Math.PI / 2; a.o.rotation.z = Math.sin(t * .8) * .04; }
    else if (a.k === 'spin') { a.o.rotation.y = t; a.o.position.y = a.y + Math.sin(t * 2) * .2; }
  });
  if (world.pirateShip) world.pirateShip.rotation.z = Math.sin(clock * .7) * .03;
  // drifting clouds fade out while they pass over the island, so they never hide spaces or the Star
  world.clouds.forEach(c => {
    c.position.x += c.userData.v * world.curLook.cloudSpeed * dt; if (c.position.x > 220) c.position.x = -220;
    const d = Math.hypot(c.position.x / 100, (c.position.z - 5) / 66);
    c.material.opacity = .9 * sstep(.95, 1.3, d);
    c.visible = c.material.opacity > .01;
  });
  // volcano smoke
  if (VOLC && Math.random() < dt * 6 * Q().particles) emit(1, new THREE.Vector3(wx(VOLC.x), VOLC.h * .8, wz(VOLC.y)), { color: '#6a6262', speed: .6, up: 2.5, gravity: -.6, life: 3.5, size: 5, drag: .3 });
  if (VOLC && Math.random() < dt * 3) emit(1, new THREE.Vector3(wx(VOLC.x), VOLC.h * .75, wz(VOLC.y)), { color: '#ff8a2a', speed: 1.4, up: 5, life: 1, size: 1 });
}
function stepTiles() {
  const m = (S && S.event && S.event.mods) || {};
  const occupied = new Set(S ? S.players.map(p => p.node) : []);
  NODE_IDS.forEach(id => {
    const n = NODES[id];
    const fogged = m.fog && !occupied.has(id) && n.type !== 'start';
    setTileIcon(id, fogged ? 'fog' : (m.oopsToCoin && n.type === 'oops') ? 'coin' : n.type);
  });
}
function stepFlashes(dt) {
  world.flashes = world.flashes.filter(f => {
    f.t += dt; const k = f.t / .9;
    if (k >= 1) { scene.remove(f.m); return false; }
    f.m.scale.setScalar(TILE_R * 2.4 * (1 + k * .8)); f.m.material.opacity = 1 - k;
    return true;
  });
}
function stepArrows() {
  const P = S && S.prompt;
  const list = P && P.arrows ? P.arrows : [];
  const mine = !!(list.length && window.UI && UI.canAct && UI.canAct(P));
  // where each signpost would sit on screen, then nudge overlapping ones apart (forks often point at nearby spaces)
  const at = list.map((a, k) => { const p = nodePos(a.node); p.y += 3.6 + Math.sin(clock * 4 + k) * .3; return { p, s: screenOf(p), dy: 0 }; });
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const A = at[i], B = at[j], ox = Math.abs(A.s.x - B.s.x) < 230, gap = (B.s.y + B.dy) - (A.s.y + A.dy);
    if (ox && Math.abs(gap) < 50) { const push = (50 - Math.abs(gap)) / 2, sg = gap >= 0 ? 1 : -1; A.dy -= push * sg; B.dy += push * sg; }
  }
  list.forEach((a, k) => {
    const p = at[k].p;
    const lbl = String(a.label || '').trim();
    const e = overlayEl('arrow:' + a.node + ':' + (P.id || 0), 'b3-pick' + (mine ? '' : ' ro'), `<span class="pk-k">${k + 1}</span><span class="pk-l">${lbl.replace(/[<>&]/g, '')}</span>`);
    if (!e._wired) { e._wired = true; e.onclick = ev => { ev.stopPropagation(); if (pickHandler) pickHandler(a.node, a.value); }; }
    placeEl(e, p, at[k].dy);
    if (Math.random() < .3) emit(1, nodePos(a.node).add(new THREE.Vector3((Math.random() - .5) * 3, .4, (Math.random() - .5) * 3)), { color: '#8fe8ff', speed: .3, up: 3, gravity: 0, life: .8, size: 1.2 });
  });
}
function stepLabels() {
  if (!cam.mapView || !S) return;
  NODE_IDS.forEach(id => {
    const n = NODES[id]; if (!n.name) return;
    const t = CON.spaceTypes[n.type] || {};
    const e = overlayEl('name:' + id, 'b3-name', `${t.icon || ''} ${n.name.replace(/[<>&]/g, '')}`);
    const p = nodePos(id); p.y += 1; placeEl(e, p, 26);
  });
}

// ================================================================== the frame
function frame(now) {
  requestAnimationFrame(frame);
  if (!world || mode === 'hidden' || lent || document.hidden) { lastT = 0; return; }
  // behind the setup and results panels the island only drifts slowly: 30 frames a second is plenty
  if ((mode === 'setup' || mode === 'results') && lastT && now / 1000 - lastT < 1 / 31) return;
  const t = now / 1000, dt = Math.min(.05, t - (lastT || t)); lastT = t;
  clock += dt;
  trackPerf(dt);
  stepLook(dt);
  if (S) { stepTokens(dt); stepTiles(); }
  stepStar(dt);
  stepCamera(dt);
  stepDice(dt);
  stepAnim(dt);
  stepFlashes(dt);
  stepParticles(dt);
  stepArrows();
  stepLabels();
  stepFloats(dt);
  world.rockets.forEach((r, i) => { r.rotation.y = Math.sin(clock * .5 + i) * .1; });
  world.waterMat.uniforms.time.value = clock;
  sweepOverlay();
  renderer.info.reset();
  renderer.render(scene, camera);
  perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
}
function trackPerf(dt) {
  perf.frames++; perf.time += dt;
  if (perf.time < 2) return;
  perf.fps = perf.frames / perf.time; perf.frames = 0; perf.time = 0;
  if (qPref !== 'auto' || mode !== 'game') return;      // (setup/results run at 30 fps on purpose)
  if (perf.fps < 38) perf.lowFor++; else perf.lowFor = 0;
  const i = LEVELS.indexOf(qLevel);
  if (perf.lowFor >= 2 && i > 0) { qLevel = LEVELS[i - 1]; perf.lowFor = 0; applyQuality(); }
}
function applyQuality() {
  if (!renderer) return;
  resize();
  const q = Q();
  const want = q.shadows > 0;
  if (renderer.shadowMap.enabled !== want) { renderer.shadowMap.enabled = want; scene && scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); }
  if (world && world.sun) {
    world.sun.castShadow = want;
    world.sun.shadow.mapSize.set(q.shadows || 512, q.shadows || 512);
    if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; }
  }
  if (world && world.detailMeshes) world.detailMeshes.forEach(m => { m.count = Math.max(m.userData.min ? m.userData.full : 0, Math.round(m.userData.full * q.detail)); });
  renderer.shadowMap.needsUpdate = true;
}
const insets = { left: 0, right: 0, top: 0, bottom: 0 };
function applyInsets() {
  if (!camera) return;
  const I = mode === 'game' ? insets : { left: 0, right: 0, top: 0, bottom: 0 };
  const dx = (I.left - I.right) / 2, dy = (I.top - I.bottom) / 2;
  if (dx || dy) camera.setViewOffset(W, H, -dx, -dy, W, H); else camera.clearViewOffset();
}
const effAspect = () => { const I = mode === 'game' ? insets : { left: 0, right: 0, top: 0, bottom: 0 }; return Math.max(.5, (W - I.left - I.right) / Math.max(1, H - I.top - I.bottom)); };
function resize() {
  if (!renderer || lent) return;
  W = Math.max(1, host.clientWidth || innerWidth); H = Math.max(1, host.clientHeight || innerHeight);
  const q = Q(), dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.max(.5, Math.min(q.maxPR, dpr, Math.sqrt(q.pixels / (W * H)))));
  renderer.setSize(W, H, false);
  if (camera) { camera.aspect = W / H; applyInsets(); camera.updateProjectionMatrix(); }
}

// ================================================================== mini-game art: model snapshots for the 2D mini-games
function snapshots(list) {
  // each model is rendered into an off-screen target with a see-through background, then copied to a 2D canvas
  const out = {}, size = 192;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight('#ffffff', '#8a7a60', 1.7));
  const dl = new THREE.DirectionalLight('#fff4e0', 2.6); dl.position.set(-3, 5, 4); sc.add(dl);
  const cm = new THREE.PerspectiveCamera(30, 1, .1, 200);
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const buf = new Uint8Array(size * size * 4);
  const prevShadow = renderer.shadowMap.enabled, prevTM = renderer.toneMapping;
  renderer.shadowMap.enabled = false;
  list.forEach(([name, yaw = .6, pitch = .25]) => {
    const geo = G(name); if (!geo) return;
    const m = new THREE.Mesh(geo, assets.matVC); m.rotation.y = yaw;
    sc.add(m);
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
    cm.position.set(c.x, c.y + Math.sin(pitch) * s * 1.85, c.z + Math.cos(pitch) * s * 1.85); cm.lookAt(c); cm.near = s * .1; cm.far = s * 10; cm.updateProjectionMatrix();
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cm);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);   // flip: GL rows go up
    ctx.putImageData(img, 0, 0);
    out[name] = cv;
    sc.remove(m);
  });
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
  renderer.shadowMap.enabled = prevShadow; renderer.toneMapping = prevTM;
  rt.dispose();
  return out;
}

// ================================================================== input: click a space, drag to turn, wheel to zoom
function wireInput() {
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: cam.userYaw, pitch: cam.userPitch, moved: false }; });
  window.addEventListener('pointermove', e => {
    if (!down || mode !== 'game') return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) down.moved = true;
    if (down.moved) { cam.userYaw = clamp(down.yaw - dx * .005, -1.2, 1.2); cam.userPitch = clamp(down.pitch + dy * .003, -.4, .4); }
  });
  window.addEventListener('pointerup', e => {
    if (!down) return;
    const wasClick = !down.moved; down = null;
    if (!wasClick || mode !== 'game' || !S) return;
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 40;
    NODE_IDS.forEach(id => { const s = screenOf(nodePos(id)); if (!s.vis) return; const d = Math.hypot(s.x - mx, s.y - my); if (d < bd) { bd = d; best = id; } });
    if (best && pickHandler) pickHandler(best, null);
  });
  canvas.addEventListener('wheel', e => { if (mode !== 'game') return; e.preventDefault(); cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.1 : .9), .55, 1.9); }, { passive: false });
  canvas.addEventListener('dblclick', () => { cam.zoom = 1; cam.userYaw = 0; cam.userPitch = 0; });
}

// ================================================================== public API (window.Board3D)
function init(container) {
  host = container;
  canvas = document.createElement('canvas'); canvas.className = 'b3-canvas';
  overlay = document.createElement('div'); overlay.className = 'b3-overlay';
  host.append(canvas, overlay);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: qPref !== 'low', powerPreference: 'high-performance', stencil: false });
  } catch (e) { console.warn('Island of Wonders: no WebGL', e); canvas.remove(); overlay.remove(); return false; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  camera = new THREE.PerspectiveCamera(40, 1, .5, 1200);
  resize();
  window.addEventListener('resize', () => { resize(); });
  ready = loadAssets().then(a => {
    assets = a;
    buildWorld();
    wireInput();
    window.MGArt && MGArt.addSprites && MGArt.addSprites(snapshots([['palm', .3, .15], ['palm-bend', .5, .15], ['palm-pirate', .4, .15], ['barrel', .5], ['chest', .9], ['crate', .6], ['coin', 1.2, .05], ['jewel', .5], ['cannon', 2.2, .3], ['ship-pirate', 2.4, .25], ['ship-small', 2.3, .2], ['boat-row', 2.5, .4], ['rock-b', .6], ['rocks-sand', .4], ['tree', .4, .15], ['jungle-tree', .4, .15], ['bush', .5], ['mushrooms', .5], ['flag-pirate', 1, .1], ['statue-head', .3, .1], ['hut', .6], ['tent', .7], ['canoe', 1.6, .4], ['bamboo', .3, .1], ['flower-red', .3, .2], ['heart', 1.3, .1], ['stone-tall', .4, .1]]));
    shadowsDirty();
    if (S) update(S);
    requestAnimationFrame(frame);
    return true;
  });
  return true;
}
function shadowsDirty() { if (renderer) renderer.shadowMap.needsUpdate = true; }
function update(state) {
  S = state;
  if (!world) return;
  syncTokens();
  // pawns move every frame: refresh the shadow map while anything moves (cheap: the sun map only)
  shadowsDirty();
  const ev = S.event;
  const lookKey = (ev ? ev.id : '') + '|' + (world.bossLook ? world.bossLook.id : '');
  if (world.lookKey !== lookKey) { world.lookKey = lookKey; world.look = lookFor(ev, world.bossLook); }
  // the boss sky lasts until its fight is over (the mini-game screen closes)
  if (world.lastScreen === 'mg' && S.screen !== 'mg' && world.bossLook) world.bossLook = null;
  world.lastScreen = S.screen;
}
function fx(e) {
  if (!world || !e) return;
  switch (e.k) {
    case 'flash': {
      const p = NODES[e.node] && nodePos(e.node); if (!p) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: sharedTex().ring, color: (CON.spaceTypes[NODES[e.node].type] || {}).color || '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.copy(p).setY(p.y + .05); scene.add(m); world.flashes.push({ m, t: 0 });
      emit(14, p, { color: (CON.spaceTypes[NODES[e.node].type] || {}).color || '#ffffff', speed: 4, up: 4, life: .7 });
      break;
    }
    case 'burst': {
      const p = NODES[e.node] && nodePos(e.node); if (!p) return;
      p.y += 1;
      if (e.icon === '🪙') { coinBurst(p, 6); emit(12, p, { color: '#ffd24a', speed: 4, up: 6, life: .8 }); }
      else if (e.icon === '⭐') { emit(40, p.clone().setY(p.y + 3), { color: ['#ffd24a', '#fff6c0', '#ffb000'], speed: 9, up: 7, life: 1.2, size: 1.6 }); }
      else { emojiPop(e.icon || '✨', p.clone().setY(p.y + 2), 3.2); emit(18, p, { color: ['#ffffff', '#ffe27a', '#8fe8ff'], speed: 5, up: 5, life: .8 }); }
      break;
    }
    case 'cine': cine(e); break;
  }
}
function cine(e) {
  if (e.kind === 'boss') {
    world.bossLook = { id: e.id }; world.look = lookFor(S && S.event, world.bossLook); world.lookKey = '';
    cam.shake = 1.2;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(e.icon || '👹'), transparent: true, depthWrite: false }));
    s.position.set(0, -14, -48); s.scale.set(30, 30, 1); scene.add(s);
    const start = clock;
    world.anim.push({ k: 'custom', o: s });
    const rise = () => { const t = clock - start; s.position.y = -14 + Math.min(1, t / 1.6) * 30 + Math.sin(t * 2) * .8; if (t < 1.6) emit(6, new THREE.Vector3((Math.random() - .5) * 26, 0, -48), { color: '#ffffff', speed: 6, up: 8, life: 1 }); if (t < 9) requestAnimationFrame(rise); else { scene.remove(s); } };
    rise();
    if (e.id === 'dragon' && VOLC) { const top = new THREE.Vector3(wx(VOLC.x), VOLC.h * .8, wz(VOLC.y)); for (let i = 0; i < 6; i++) setTimeout(() => emit(40, top, { color: ['#ff5a00', '#ffcf50', '#ff8a2a'], speed: 7, up: 16, gravity: 12, life: 1.6, size: 1.8 }), i * 280); }
    cam.cine = true; cam.want.target.set(0, 6, -30); cam.want.dist = 95; cam.want.pitch = .35; cam.want.yaw = 0;
    setTimeout(() => { cam.cine = false; }, 3000 / Math.sqrt(SPEED()));
  } else if (e.kind === 'round') {
    cam.cine = true; const o = OVERVIEW(); cam.want.target.copy(o.target); cam.want.dist = o.dist * 1.05; cam.want.pitch = .75; cam.want.yaw = -.5;
    const t0 = clock; const sweep = () => { const t = clock - t0; cam.want.yaw = -.5 + t * .35; if (t < 2.2 / Math.sqrt(SPEED()) && cam.cine) requestAnimationFrame(sweep); else cam.cine = false; };
    sweep();
  } else if (e.kind === 'star') {
    const p = S && S.star && NODES[S.star] ? nodePos(S.star) : null;
    if (p) for (let i = 0; i < 3; i++) setTimeout(() => emit(50, p.clone().setY(p.y + 6 + i * 2), { color: ['#ffd24a', '#ff70cf', '#3fb6ff', '#3ee08b'], speed: 12, up: 6, gravity: 5, life: 1.4, size: 1.8 }), i * 250);
  }
}

window.Board3D = {
  init, update, fx,
  get ready() { return ready; },
  isReady: () => !!world,
  setMode(m) { if (m === mode) return; mode = m; if (m !== 'game') { ov.els.forEach(e => e.remove()); ov.els.clear(); floats.splice(0).forEach(f => f.e.remove()); } resize(); },
  setInsets(o) { Object.assign(insets, o); resize(); },
  onPick(fn) { pickHandler = fn; },
  float: floatText,
  toggleMap(v) { cam.mapView = v == null ? !cam.mapView : !!v; if (!cam.mapView) ov.els.forEach((e, k) => { if (k.startsWith('name:')) { e.remove(); ov.els.delete(k); } }); return cam.mapView; },
  get mapView() { return cam.mapView; },
  quality() { return { pref: qPref, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris }; },
  setQuality(p) { qPref = p; localStorage.setItem(QKEY, p); qLevel = p === 'auto' ? 'high' : p; applyQuality(); },
  stats() { return { ...this.quality(), geometries: renderer && renderer.info.memory.geometries, textures: renderer && renderer.info.memory.textures }; },
  // ---- for the 3D mini-games (minigames/stage3d.js): ONE WebGL renderer for the whole game
  /** Hand the renderer (and its canvas) to the mini-game stage. The board stops drawing until giveBack(). */
  lend() { if (!world) return null; lent = true; return { renderer, canvas, quality: Q(), level: qLevel }; },
  /** Put the canvas back behind the board screens and draw the island again. */
  giveBack() {
    if (!lent) return; lent = false;
    if (canvas.parentNode !== host) host.insertBefore(canvas, host.firstChild);
    renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 1); renderer.setScissorTest(false);
    renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
    applyQuality(); lastT = 0;
  },
  /** island.glb model geometry by name (shared: never dispose it) and the vertex-colour material */
  geo: name => G(name),
  get matVC() { return assets && assets.matVC; },
  qualityLevel: () => QUALITY[qLevel],
};
window.dispatchEvent(new Event('board3d-loaded'));
