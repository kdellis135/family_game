/*
 * Sky Squad: the 3D view (Three.js). It only DRAWS what game.js simulates; it never changes the game.
 *
 *   game (x, y): the 600 × 800 field, y points down   →   three.js (x - 300, 400 - y, z), z points at the camera
 *   The camera looks straight down at the play plane (z = 0) from DC units above it, so the play plane lines
 *   up exactly with game.js's 2D overlay canvas (hazard lanes, name tags, text, and the enemy bullets, which
 *   are drawn there on top of everything so they always stay the most visible thing on screen).
 *   Everything below z = 0 is the scrolling world: sea, fields, city, candy land, clouds and space.
 *
 *   WORLDS (below) describes the scenery of each stage: easy to edit, matched by stage id.
 *   Quality: Auto / High / Medium / Low (pixel budget, scenery detail, particle budget), like Rainbow Rally.
 *
 * game.js is a classic script, so this module publishes itself as window.Sky3D.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as A from './actors3d.js';

const D = window.SKY_DATA, SP = window.SkySprites;
const FW = D.field.w, FH = D.field.h, TAU = Math.PI * 2;
const DC = 1000;                    // camera height above the play plane
const wx = x => x - FW / 2, wy = y => FH / 2 - y;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (seed) => { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// =====================================================================================================
//  WORLDS: the scenery under each stage (keyed by stage id in stage-data.js; unknown ids use 'sunny').
//    haze        colour of the air far below (fog + background).  fog: [near, far] distance from the camera
//    ground      { kind: 'fields' | 'sea' | 'city' | 'candy' | null, depth }  a scrolling textured floor
//    props       models from assets/models/world.glb standing on the ground:
//                { models: [...names], count, size: [min, max] height, depth, islands: n (sea stages: n islands
//                  with the props on them), spin: true (tumble in space) }
//    clouds      puffy 3D cloud layers { depth, count, color, size: [min, max] }
//    speed       how fast the world scrolls (1 = normal)
//    weather     'rain' | 'sprinkles' | 'sparkles' | 'snow' | null (from the stage theme if left out)
//    space       true: stars, nebulas and planets instead of a ground
// =====================================================================================================
export const WORLDS = {
  sunny: {
    haze: '#a9dcff', fog: [1700, 3600], hemi: ['#ffffff', '#7da882', 1.35], sun: ['#fff0d0', 2.3],
    ground: { kind: 'fields', depth: 760 },
    props: [
      { models: ['r-tree', 'r-tree-oak', 'r-pine', 'r-bush', 'r-tree'], count: 240, size: [26, 46], depth: 760, clumps: 24, tint: '#b8e89c' },
      { models: ['b-a', 'b-b', 'b-c', 'b-e'], count: 14, size: [40, 60], depth: 760, clumps: 5 },
    ],
    clouds: [
      { depth: 470, count: 12, color: '#ffffff', size: [90, 170] },
      { depth: 220, count: 6, color: '#ffffff', size: [70, 120] },
    ],
  },
  storm: {
    haze: '#3a3f66', fog: [1400, 3200], hemi: ['#b8c0ff', '#2a2c48', 1.35], sun: ['#c8ccff', 1.4],
    ground: { kind: 'city', depth: 900 },
    props: [
      { models: ['sky-a', 'sky-b', 'sky-c', 'sky-d', 'sky-e'], count: 52, size: [160, 300], depth: 900, grid: 150 },
      { models: ['b-a', 'b-b', 'b-c', 'b-d', 'b-f', 'b-g', 'b-h'], count: 68, size: [60, 110], depth: 900, grid: 150, parity: 1 },
    ],
    clouds: [
      { depth: 520, count: 14, color: '#4b5080', size: [120, 220] },
      { depth: 260, count: 9, color: '#6a6f9e', size: [90, 170] },
      { depth: 120, count: 4, color: '#8a8fbf', size: [70, 120] },
    ],
  },
  ocean: {
    haze: '#7fd0f0', fog: [1500, 3300], hemi: ['#ffffff', '#2a7fa8', 1.6], sun: ['#fff4dc', 2.3],
    ground: { kind: 'sea', depth: 760 },
    props: [
      { models: ['r-palm', 'r-palm-lush', 'r-palm', 'r-bush'], count: 40, size: [40, 64], depth: 760, islands: 7 },
      { models: ['boat-sail', 'boat-speed', 'boat-fish', 'buoy'], count: 16, size: [40, 70], depth: 760, sail: true },
      { models: ['ship-cargo', 'liner'], count: 4, size: [150, 190], depth: 760, sail: true },
    ],
    clouds: [
      { depth: 380, count: 7, color: '#ffffff', size: [90, 160] },
    ],
  },
  candy: {
    haze: '#f6c6e6', fog: [1700, 3600], hemi: ['#fff4fb', '#b98bd8', 1.35], sun: ['#fff0f6', 2.1],
    ground: { kind: 'candy', depth: 760 },
    props: [
      { models: ['r-lollipop', 'r-candy-cane', 'r-candy-cane-green', 'r-ice-cream', 'r-popsicle', 'r-cupcake', 'r-sundae', 'r-cake', 'r-strawberry', 'r-cherries', 'r-donut', 'r-donut-choc'],
        count: 70, size: [40, 78], depth: 760, clumps: 12, tint: '#e9dcef' },
    ],
    clouds: [
      { depth: 450, count: 10, color: '#ffd6ec', size: [90, 160] },
      { depth: 230, count: 6, color: '#d6ecff', size: [70, 130] },
    ],
  },
  space: {
    haze: '#0a0d2a', fog: [1400, 4200], hemi: ['#c9d6ff', '#2a1a5e', 1.2], sun: ['#ffffff', 2.4],
    space: true,
    props: [
      { models: ['r-meteor', 'r-moon-rocks', 'r-meteor'], count: 12, size: [36, 64], depth: 950, spin: true, tint: '#6a72a0' },
      { models: ['station', 'satellite', 'r-rocket-ship', 'r-ufo-ship'], count: 5, size: [100, 160], depth: 1100, spin: true, tint: '#a8b0d8' },
    ],
    clouds: [],
  },
};
const WORLD_SPEED = 46;             // base scroll speed (units per second) of the ground

// ------------------------------------------------------------------ quality
const QUALITY = {
  high:   { pixels: 2.6e6, maxPR: 2,    detail: 1,   particles: 1 },
  medium: { pixels: 1.5e6, maxPR: 1.25, detail: .65, particles: .7 },
  low:    { pixels: .8e6,  maxPR: 1,    detail: .35, particles: .45 },
};
const LEVELS = ['low', 'medium', 'high'];
const QKEY = 'skySquad.quality.v1';
let qPref = (() => { try { return localStorage.getItem(QKEY) || 'auto'; } catch (e) { return 'auto'; } })();
let qLevel = qPref === 'auto' ? 'high' : qPref;
const perf = { frames: 0, time: 0, fps: 60, lowFor: 0, drops: 0, calls: 0, tris: 0 };
const Q = () => QUALITY[qLevel];

let renderer = null, canvas = null, W = 1, H = 1, PR = 1;
let scene = null, camera = null, hemi = null, sun = null, flashQuad = null;
let assets = null, readyP = null, world = null;
let lastMainRender = 0;

// =====================================================================================================
//  SETUP
// =====================================================================================================
function init() {
  const game = document.getElementById('game'), overlay = document.getElementById('cv');
  canvas = document.createElement('canvas'); canvas.id = 'cv3d';
  game.insertBefore(canvas, overlay);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: qPref !== 'low', powerPreference: 'high-performance', stencil: false });
  } catch (e) { console.warn('Sky Squad: no WebGL, using the 2D look', e); canvas.remove(); return false; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.info.autoReset = false;
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 40, 6000);
  camera.position.set(0, 0, DC); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0);
  hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5);
  hemi.up.set(0, 0, 1); hemi.position.set(0, 0, 1);
  sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-420, 520, 900);
  scene.add(hemi, sun);
  // a soft full-screen light for lightning and Star Bursts (capped: no harsh white-outs)
  flashQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0xfffff0, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
  flashQuad.frustumCulled = false; flashQuad.renderOrder = 50;
  flashQuad.onBeforeRender = () => {}; camera.add(flashQuad); flashQuad.position.set(0, 0, -50); flashQuad.scale.set(200, 200, 1);
  scene.add(camera);
  A.initActors(renderer, null);
  resize();
  window.addEventListener('resize', resize);
  readyP = loadAssets().catch(e => { console.warn('Sky Squad: 3D models failed to load', e); assets = { world: {}, kit: {} }; });
  requestAnimationFrame(previewLoop);
  return true;
}

async function loadAssets() {
  const gl = new GLTFLoader();
  const load = async (f) => {
    const out = {};
    const g = await gl.loadAsync('assets/models/' + f);
    g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { if (o.isMesh) { const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); out[o.name] = geo; } });
    return out;
  };
  const [w, k] = await Promise.all([load('world.glb'), load('actors.glb')]);
  // world models: Y-up, base at y = 0, height 1  →  stand them on the ground (z up)
  for (const n in w) { w[n].rotateX(Math.PI / 2); w[n].computeBoundingBox(); }
  assets = { world: w, kit: k };
  A.initActors(renderer, { tug: k.tug, barge: k.barge, meteor: k.meteor || k['meteor-round'] });
}

function resize() {
  if (!renderer) return;
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);
  const q = Q(), dpr = window.devicePixelRatio || 1;
  PR = Math.max(.5, Math.min(q.maxPR, dpr, Math.sqrt(q.pixels / (W * H))));
  renderer.setPixelRatio(PR);
  renderer.setSize(W, H, false);
}
function setQuality(pref) {
  qPref = pref; try { localStorage.setItem(QKEY, pref); } catch (e) { /* ignore */ }
  qLevel = pref === 'auto' ? 'high' : pref;
  applyQuality();
}
function applyQuality() {
  resize();
  if (world) world.detail.forEach(m => { m.count = Math.max(0, Math.round(m.userData.full * Q().detail)); });
}
function trackPerf(dt) {
  perf.frames++; perf.time += dt;
  if (perf.time < 2) return;
  perf.fps = perf.frames / perf.time; perf.frames = 0; perf.time = 0;
  if (qPref !== 'auto' || document.hidden) return;
  if (perf.fps < 40) perf.lowFor++; else perf.lowFor = 0;
  const i = LEVELS.indexOf(qLevel);
  if (perf.lowFor >= 2 && i > 0) { qLevel = LEVELS[i - 1]; perf.lowFor = 0; perf.drops++; applyQuality(); }
}

// =====================================================================================================
//  TEXTURES
// =====================================================================================================
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return t;
}
// particle atlas: 4 × 2 tiles
const TILE = { dot: 0, star: 1, ring: 2, puff: 3, bubble: 4, twinkle: 5, glow: 6, spark: 7 };
let PART_TEX = null;
function partAtlas() {
  if (PART_TEX) return PART_TEX;
  PART_TEX = canvasTex(512, 256, (g) => {
    const cell = (i, fn) => { g.save(); g.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64); fn(); g.restore(); };
    const rad = (r, stops) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); };
    cell(0, () => rad(60, [[0, '#fff'], [.45, 'rgba(255,255,255,.95)'], [.7, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]));
    cell(1, () => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 24 : 58; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.6)'; g.stroke(); });
    cell(2, () => { g.lineWidth = 9; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 0, 54, 0, TAU); g.stroke(); g.lineWidth = 16; g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.stroke(); });
    cell(3, () => rad(62, [[0, 'rgba(255,255,255,.9)'], [.5, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]));
    cell(4, () => { g.lineWidth = 6; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 0, 52, 0, TAU); g.stroke(); g.fillStyle = 'rgba(255,255,255,.18)'; g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-20, -22, 14, 8, -.6, 0, TAU); g.fill(); });
    cell(5, () => { rad(20, [[0, '#fff'], [1, 'rgba(255,255,255,0)']]); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -60); g.lineTo(6, 0); g.lineTo(0, 60); g.lineTo(-6, 0); g.fill(); g.beginPath(); g.moveTo(-60, 0); g.lineTo(0, 6); g.lineTo(60, 0); g.lineTo(0, -6); g.fill(); });
    cell(6, () => rad(64, [[0, 'rgba(255,255,255,1)'], [.2, 'rgba(255,255,255,.6)'], [.5, 'rgba(255,255,255,.18)'], [1, 'rgba(255,255,255,0)']]));
    cell(7, () => { const gr = g.createLinearGradient(0, -60, 0, 60); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 9, 60, 0, 0, TAU); g.fill(); });
  });
  return PART_TEX;
}

// ground textures (tile = 1024 world units)
function groundTex(kind, seed) {
  const r = rnd(seed);
  const S = 512;
  return canvasTex(S, S, (g) => {
    const dots = (n, cols, rmin, rmax, a = 1) => { for (let i = 0; i < n; i++) { g.globalAlpha = a; g.fillStyle = cols[i % cols.length]; const x = r() * S, y = r() * S, rr = rmin + r() * (rmax - rmin); for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.beginPath(); g.arc(x + ox, y + oy, rr, 0, TAU); g.fill(); } } g.globalAlpha = 1; };
    if (kind === 'fields') {
      g.fillStyle = '#7dbf6e'; g.fillRect(0, 0, S, S);
      const cols = ['#9ad486', '#86c877', '#b9dc8c', '#d8d48c', '#74b866', '#a8d991', '#c9e39d', '#e2cf8e'];
      // irregular patchwork: split rows into fields of random width
      let y = 0;
      while (y < S) {
        const h = Math.min(S - y, 50 + r() * 70); let x = 0;
        while (x < S) {
          const w = Math.min(S - x, 50 + r() * 110);
          g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x + 2, y + 2, w - 4, h - 4);
          g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 1.5; g.beginPath();
          if (r() < .5) for (let k = 6; k < w - 4; k += 7) { g.moveTo(x + k, y + 4); g.lineTo(x + k, y + h - 4); }
          else for (let k = 6; k < h - 4; k += 7) { g.moveTo(x + 4, y + k); g.lineTo(x + w - 4, y + k); }
          g.stroke();
          // hedges: little dark green dots along the edge
          g.fillStyle = 'rgba(60,120,60,.55)'; for (let k = 0; k < w; k += 6) { g.beginPath(); g.arc(x + k, y + 1, 2.2, 0, TAU); g.fill(); }
          x += w;
        }
        y += h;
      }
      g.strokeStyle = '#efe2b6'; g.lineWidth = 5; g.beginPath(); g.moveTo(S * .62, 0); g.bezierCurveTo(S * .5, S * .3, S * .75, S * .7, S * .62, S); g.stroke();
      g.strokeStyle = '#5aa6d8'; g.lineWidth = 8; g.beginPath(); g.moveTo(0, S * .3); g.bezierCurveTo(S * .3, S * .1, S * .6, S * .6, S, S * .3); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.stroke();
      dots(30, ['#5ea85a', '#4f9a52'], 3, 7, .6);
    } else if (kind === 'sea') {
      const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#2aa0d8'); gr.addColorStop(.5, '#36b2e2'); gr.addColorStop(1, '#2aa0d8');
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      dots(30, ['#4fc3ea', '#2394cc'], 30, 80, .25);
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineCap = 'round';
      for (let i = 0; i < 90; i++) {
        const x = r() * S, y = r() * S, w = 8 + r() * 18; g.lineWidth = 1.5 + r() * 2;
        g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w / 2, y - 5, x, y); g.quadraticCurveTo(x + w / 2, y + 5, x + w, y); g.stroke();
      }
    } else if (kind === 'city') {
      g.fillStyle = '#272a44'; g.fillRect(0, 0, S, S);
      const n = 4, cw = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = (i + j) % 3 ? '#353a5c' : '#2f4a4a'; g.fillRect(i * cw + 14, j * cw + 14, cw - 28, cw - 28);
      }
      g.strokeStyle = 'rgba(255,214,120,.45)'; g.lineWidth = 2; g.setLineDash([10, 12]);
      for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * cw, 0); g.lineTo(i * cw, S); g.stroke(); g.beginPath(); g.moveTo(0, i * cw); g.lineTo(S, i * cw); g.stroke(); }
      g.setLineDash([]);
      dots(80, ['#ffd27a', '#9fd8ff'], 1.2, 2.4, .7);
    } else if (kind === 'candy') {
      g.fillStyle = '#f7c4e0'; g.fillRect(0, 0, S, S);
      dots(26, ['#fbd6ea', '#e9b8f0', '#cfe6ff', '#fff0f8'], 30, 70, .7);
      g.lineWidth = 10; g.lineCap = 'round';
      const sc = ['#ff8ec7', '#fff', '#8fd0ff', '#fff'];
      for (let i = 0; i < 8; i++) { g.strokeStyle = sc[i % 4]; g.globalAlpha = .35; g.beginPath(); const y = i * S / 8 + 20; g.moveTo(0, y); for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin(x / S * TAU * 2 + i) * 10); g.stroke(); }
      g.globalAlpha = 1;
      dots(60, ['#ff5d9e', '#3fa7ff', '#ffd23f', '#2ecc71', '#a66bff'], 2, 4, .5);
    }
  }, { repeat: true });
}

// =====================================================================================================
//  WORLD (scenery for one stage)
// =====================================================================================================
const LIT = () => new THREE.MeshLambertMaterial({ vertexColors: true });
let CLOUD_GEOS = null;
function cloudGeos() {
  if (CLOUD_GEOS) return CLOUD_GEOS;
  CLOUD_GEOS = [0, 1, 2].map(v => {
    const r = rnd(11 + v * 7), parts = [];
    const n = 9 + v * 2;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * .6, rr = .3 + r() * .28;
      const g = new THREE.SphereGeometry(rr, 12, 9);
      g.translate(Math.cos(a) * d * 1.4, Math.sin(a) * d * .8, (r() - .2) * .25);
      parts.push(g);
    }
    const big = new THREE.SphereGeometry(.6, 16, 11); parts.push(big);
    let g = mergeGeometries(parts.map(p => p.toNonIndexed()));
    g.scale(1, 1, .55);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); const k = clamp(.9 + z * .35, .84, 1.02); col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = Math.min(1, k * 1.04); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
  return CLOUD_GEOS;
}
let ISLAND_GEO = null;
function islandGeo() {
  if (ISLAND_GEO) return ISLAND_GEO;
  const parts = [];
  const paint = (g, hex) => { g = g.toNonIndexed(); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const shoal = new THREE.CylinderGeometry(1.25, 1.3, .04, 28); shoal.rotateX(Math.PI / 2); parts.push(paint(shoal, '#7fe0e8'));
  const sand = new THREE.CylinderGeometry(1.02, 1.12, .1, 28); sand.rotateX(Math.PI / 2); sand.translate(0, 0, .05); parts.push(paint(sand, '#f3dc9a'));
  const grass = new THREE.SphereGeometry(.85, 24, 10, 0, TAU, 0, Math.PI / 2); grass.rotateX(Math.PI / 2); grass.scale(1, 1, .14); grass.translate(.04, .03, .08); parts.push(paint(grass, '#79c96b'));
  ISLAND_GEO = mergeGeometries(parts); ISLAND_GEO.computeVertexNormals();
  return ISLAND_GEO;
}

/** one scrolling layer of instanced things. items: {geoKey, x, y, z, s, rz, rx, spin} */
class Layer {
  constructor(depth, speed, len) { this.depth = depth; this.speed = speed; this.len = len; this.off = 0; this.meshes = new Map(); this.items = []; }
  add(key, geo, mat, item) {
    let m = this.meshes.get(key);
    if (!m) { m = { geo, mat, list: [] }; this.meshes.set(key, m); }
    m.list.push(item); this.items.push(item);
  }
  build(group, detail) {
    for (const [key, m] of this.meshes) {
      const im = new THREE.InstancedMesh(m.geo, m.mat, m.list.length);
      im.frustumCulled = false; im.userData.full = m.list.length;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.mesh = im; group.add(im);
      if (detail) detail.push(im);
    }
  }
  update(dt, t) {
    this.off += this.speed * dt;
    const L = this.len, M = _m4, q = _q, e = _e, s = _v3, p = _p3;
    for (const [, m] of this.meshes) {
      const n = Math.min(m.mesh.count, m.list.length);
      for (let i = 0; i < n; i++) {
        const it = m.list[i];
        let y = ((it.y - this.off) % L + L) % L - L / 2;
        let x = it.x;
        if (it.vx) { it.x += it.vx * dt; if (it.x > 1900) it.x = -1900; if (it.x < -1900) it.x = 1900; }
        e.set(it.rx || 0, it.ry || 0, it.rz + (it.spin ? t * it.spin : 0));
        q.setFromEuler(e);
        M.compose(p.set(x, y, -this.depth + (it.z || 0)), q, s.set(it.s, it.s, it.s * (it.sz || 1)));
        m.mesh.setMatrixAt(i, M);
      }
      m.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v3 = new THREE.Vector3(), _p3 = new THREE.Vector3();

function worldSpec(stage) {
  return WORLDS[stage.id] || (stage.theme && /^#[0-2]/.test(stage.theme.sky[0]) ? WORLDS.space : WORLDS.sunny);
}
// how fast a layer at `depth` scrolls (in its own units) so near things pass faster (parallax)
const layerSpeed = (spec, depth) => WORLD_SPEED * (spec.speed || 1) * (DC + depth) / DC * (1 + 1.2 * Math.max(0, 1 - depth / 900));

function buildWorld(stage, seed) {
  if (world) { scene.remove(world.root); world.dispose(); }
  const spec = worldSpec(stage);
  const group = new THREE.Group(), layers = [], detail = [], disposables = [];
  const r = rnd(seed || 1);
  const haze = new THREE.Color(spec.haze);
  scene.background = haze;
  scene.fog = new THREE.Fog(haze, spec.fog[0], spec.fog[1]);
  hemi.color.set(spec.hemi[0]); hemi.groundColor.set(spec.hemi[1]); hemi.intensity = spec.hemi[2];
  sun.color.set(spec.sun[0]); sun.intensity = spec.sun[1];
  const base = { hemi: spec.hemi[2], sun: spec.sun[1] };
  // ground
  let groundTexRef = null, groundSpeed = 0;
  if (spec.ground && spec.ground.kind) {
    const tex = groundTex(spec.ground.kind, seed || 1); disposables.push(tex);
    const size = 6000, tile = 1024;
    tex.repeat.set(size / tile, size / tile);
    const mat = new THREE.MeshLambertMaterial({ map: tex }); disposables.push(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    mesh.position.z = -spec.ground.depth; group.add(mesh);
    groundTexRef = { tex, tile }; groundSpeed = layerSpeed(spec, spec.ground.depth);
  }
  // props
  const W_ = assets.world;
  const sharedLit = LIT(); disposables.push(sharedLit);
  for (const P of spec.props || []) {
    const lit = P.tint ? new THREE.MeshLambertMaterial({ vertexColors: true, color: P.tint }) : sharedLit;
    if (P.tint) disposables.push(lit);
    const L = new Layer(P.depth, layerSpeed(spec, P.depth), 3400);
    const pick = () => P.models[Math.floor(r() * P.models.length)];
    const place = (x, y, s, extra = {}) => {
      const name = pick(), geo = W_[name]; if (!geo) return;
      // models are 1 unit tall: shrink wide, flat ones (cakes, donuts, ships) so they don't look huge from above
      const bb = geo.boundingBox, wide = bb ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) : 1;
      if (!P.sail && wide > 1.3) s *= 1.3 / wide;
      L.add(name, geo, lit, { x, y, s, rz: r() * TAU, ...extra });
    };
    const sz = () => P.size[0] + r() * (P.size[1] - P.size[0]);
    if (P.islands) {
      const isl = [];
      for (let i = 0; i < P.islands; i++) {
        const x = (r() - .5) * 3200, y = r() * 3400, R = 120 + r() * 120;
        isl.push([x, y, R]);
        L.add('island', islandGeo(), sharedLit, { x, y, s: R, sz: 1, rz: r() * TAU, z: 0 });
      }
      for (let i = 0; i < P.count; i++) { const [x, y, R] = isl[i % isl.length]; const a = r() * TAU, d = r() * R * .6; place(x + Math.cos(a) * d, y + Math.sin(a) * d, sz(), { z: R * .1 }); }
    } else if (P.grid) {
      // city blocks: a grid with streets, every block gets a building
      const gsz = P.grid, rows = Math.floor(3400 / gsz), keep = P.count / (rows * 23 / 2);
      for (let gy = 0; gy < rows; gy++) for (let gx = -11; gx <= 11; gx++) {
        if ((gx + gy + 40) % 2 !== (P.parity || 0) || r() > keep) continue;
        place(gx * gsz + (r() - .5) * 16, gy * gsz + (r() - .5) * 16, sz(), { rz: Math.floor(r() * 4) * Math.PI / 2 });
      }
    } else if (P.clumps) {
      const cl = []; for (let i = 0; i < P.clumps; i++) cl.push([(r() - .5) * 3400, r() * 3400]);
      for (let i = 0; i < P.count; i++) { const c = cl[i % cl.length], a = r() * TAU, d = Math.sqrt(r()) * 170; place(c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d, sz()); }
    } else {
      for (let i = 0; i < P.count; i++) {
        const extra = {};
        if (P.spin) { extra.rx = r() * TAU; extra.ry = r() * TAU; extra.spin = (r() - .5) * .5; extra.z = (r() - .5) * 200; }
        if (P.sail) { extra.vx = (r() < .5 ? -1 : 1) * (8 + r() * 14); extra.rz = extra.vx > 0 ? -Math.PI / 2 : Math.PI / 2; }
        place((r() - .5) * 3400, r() * 3400, sz(), extra);
        if (P.sail) { const it = L.items[L.items.length - 1]; if (it) it.rz = extra.rz; }
      }
    }
    L.build(group, detail);
    layers.push(L);
  }
  // clouds
  for (const C of spec.clouds || []) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, color: C.color, emissive: new THREE.Color(C.color).multiplyScalar(.42) }); disposables.push(mat);
    const L = new Layer(C.depth, layerSpeed(spec, C.depth), 3000);
    const geos = cloudGeos();
    for (let i = 0; i < C.count; i++) {
      // keep low clouds mostly to the sides so the middle of the field stays calm
      let x = (r() - .5) * 2600; if (C.depth < 400 && Math.abs(x) < 460) x = (x < 0 ? -1 : 1) * (460 + r() * 600);   // (the field is ±300 wide)
      L.add('c' + (i % 3), geos[i % 3], mat, { x, y: r() * 3000, s: C.size[0] + r() * (C.size[1] - C.size[0]), rz: (r() - .5) * .6 });
    }
    L.build(group, null);
    layers.push(L);
  }
  // space: stars, nebula glows and planets
  const extra = [];
  if (spec.space) {
    for (const [depth, n, size, col] of [[1600, 900, 2.2, '#ffffff'], [900, 500, 2.8, '#fff6c4'], [400, 260, 3.2, '#c9e6ff']]) {
      const Ls = 4200;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { pos[i * 3] = (r() - .5) * 4400; pos[i * 3 + 1] = (r() - .5) * Ls; pos[i * 3 + 2] = -depth + (r() - .5) * 80; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ color: col, size, sizeAttenuation: false, fog: false, transparent: true, opacity: .85, depthWrite: false });
      const g2 = new THREE.Group(); g2.add(new THREE.Points(geo, mat)); const b = new THREE.Points(geo, mat); b.position.y = Ls; g2.add(b);
      group.add(g2); disposables.push(geo, mat);
      extra.push({ group: g2, len: Ls, speed: layerSpeed(spec, depth), off: 0 });
    }
    // nebulas
    const nebMat = new THREE.SpriteMaterial({ map: partAtlas(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    setSpriteTile(nebMat, TILE.glow); disposables.push(nebMat.map);
    const nebCols = ['#a66bff', '#ff7ad9', '#3fa7ff', '#5d4bff'];
    const ng = new THREE.Group(), Ln = 4200;
    for (let k = 0; k < 2; k++) for (let i = 0; i < 6; i++) {
      const m = new THREE.Sprite(nebMat.clone()); m.material.color.set(nebCols[i % 4]); m.material.opacity = .22;
      m.position.set((r() - .5) * 3000, (r() - .5) * Ln + k * Ln, -2000); m.scale.setScalar(1400 + r() * 900); ng.add(m);
    }
    group.add(ng); extra.push({ group: ng, len: Ln, speed: layerSpeed(spec, 1800) * .6, off: 0 });
    // planets
    const pl = new THREE.Group(), Lp = 4800;
    const pcols = ['#ffb020', '#7ee0a8', '#ff7ad9', '#7fb2ff'];
    for (let i = 0; i < 3; i++) {
      const R = 90 + r() * 120;
      const m = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), new THREE.MeshStandardMaterial({ color: pcols[i % 4], roughness: .8, fog: false }));
      m.position.set((i % 2 ? 1 : -1) * (650 + r() * 500), i * Lp / 3 - Lp / 2, -1300);
      if (i !== 1) { const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 1.6, R * .09, 6, 64), new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: .6, fog: false })); ring.scale.set(1, 1, .15); ring.rotation.set(.4, .5, 0); m.add(ring); }
      pl.add(m);
    }
    group.add(pl); extra.push({ group: pl, len: Lp, speed: layerSpeed(spec, 1300) * .7, off: 0, wrapEach: true });
  }
  // tilt the world away at the top of the screen (like looking ahead), hinged below the bottom edge so
  // nothing ever rises up to the planes. The play plane itself stays flat, lined up with the 2D overlay.
  const hinge = new THREE.Group(), inner = new THREE.Group();
  hinge.position.y = -1050; hinge.rotation.x = -(spec.tilt ?? .4); inner.position.y = 1050;
  inner.add(group); hinge.add(inner);
  scene.add(hinge);
  world = {
    spec, group, root: hinge, layers, detail, extra, groundTexRef, groundSpeed, base, weather: makeWeather(stage, spec, r),
    dispose() { disposables.forEach(d => d.dispose && d.dispose()); group.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); if (this.weather) this.weather.dispose(); },
  };
  world.detail.forEach(m => { m.count = Math.max(0, Math.round(m.userData.full * Q().detail)); });
  world.layers.forEach(L => L.update(0, 0));
  return world;
}
function setSpriteTile(mat, tile) {
  const t = mat.map.clone(); t.needsUpdate = true;
  t.repeat.set(1 / 4, 1 / 2); t.offset.set((tile % 4) / 4, 1 - (Math.floor(tile / 4) + 1) / 2);
  mat.map = t;
}

function updateWorld(dt, t, speedMul) {
  const W_ = world; if (!W_) return;
  for (const L of W_.layers) { const s = L.speed; L.speed = s * speedMul; L.update(dt, t); L.speed = s; }
  if (W_.groundTexRef) W_.groundTexRef.tex.offset.y += W_.groundSpeed * speedMul * dt / W_.groundTexRef.tile;
  for (const X of W_.extra) {
    X.off += X.speed * speedMul * dt;
    if (X.wrapEach) X.group.children.forEach(c => { c.userData.y0 ??= c.position.y; c.position.y = ((c.userData.y0 - X.off) % X.len + X.len * 1.5) % X.len - X.len / 2; });
    else X.group.position.y = -(X.off % X.len);
  }
  if (W_.weather) W_.weather.update(dt, t, speedMul);
}

// =====================================================================================================
//  INSTANCED QUADS (particles, player shots, weather). Billboards in the camera's view plane.
// =====================================================================================================
const QUAD_VS = `
attribute vec3 iPos; attribute vec4 iSRTA; attribute vec3 iCol; attribute float iStretch;
uniform vec2 uTiles;
varying vec2 vUv; varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  vec2 p = position.xy * iSRTA.x; p.y *= iStretch;
  float c = cos(iSRTA.y), s = sin(iSRTA.y);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  mvPosition.xy += p;
  gl_Position = projectionMatrix * mvPosition;
  float tx = mod(iSRTA.z, uTiles.x), ty = floor(iSRTA.z / uTiles.x);
  vUv = vec2((tx + uv.x) / uTiles.x, 1.0 - (ty + 1.0 - uv.y) / uTiles.y);
  vCol = vec4(iCol, iSRTA.w);
  #include <fog_vertex>
}`;
const QUAD_FS = `
uniform sampler2D map; uniform float uAdd;
varying vec2 vUv; varying vec4 vCol;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(vCol.rgb * t.rgb, t.a * vCol.a);
  if (gl_FragColor.a < .004) discard;
  #include <fog_fragment>
  #include <colorspace_fragment>
}`;
class Quads {
  constructor(max, tex, tiles, o = {}) {
    this.max = max; this.n = 0;
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    this.pos = new Float32Array(max * 3); this.srta = new Float32Array(max * 4); this.col = new Float32Array(max * 3); this.str = new Float32Array(max).fill(1);
    const ia = (arr, n) => { const a = new THREE.InstancedBufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('iPos', this.aPos = ia(this.pos, 3)); g.setAttribute('iSRTA', this.aS = ia(this.srta, 4)); g.setAttribute('iCol', this.aC = ia(this.col, 3)); g.setAttribute('iStretch', this.aT = ia(this.str, 1));
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: tex }, uTiles: { value: new THREE.Vector2(tiles[0], tiles[1]) }, uAdd: { value: 0 } }]),
      vertexShader: QUAD_VS, fragmentShader: QUAD_FS, transparent: true, depthWrite: false, fog: !!o.fog,
      blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthTest: o.depthTest !== false,
    });
    this.mat.uniforms.map.value = tex;
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = o.order || 0;
    this.geo = g;
  }
  begin() { this.n = 0; }
  push(x, y, z, size, rot, tile, color, alpha, stretch = 1) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.srta[i * 4] = size; this.srta[i * 4 + 1] = rot; this.srta[i * 4 + 2] = tile; this.srta[i * 4 + 3] = alpha;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.str[i] = stretch;
  }
  end() {
    this.geo.instanceCount = this.n;
    for (const a of [this.aPos, this.aS, this.aC, this.aT]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
}

// ------------------------------------------------------------------ particles (simulated here, in world units)
const colorCache = new Map();
function colorOf(c) {
  let v = colorCache.get(c);
  if (!v) {
    v = new THREE.Color();
    if (typeof c === 'string' && c.startsWith('hsl')) { const m = /hsl\(([\d.]+),([\d.]+)%,([\d.]+)%\)/.exec(c); if (m) v.setHSL(+m[1] / 360, +m[2] / 100, +m[3] / 100, THREE.SRGBColorSpace); }
    else if (typeof c === 'string' && c.startsWith('rgba')) { const m = /rgba\(([^,]+),([^,]+),([^,]+)/.exec(c); v.setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace); }
    else { try { v.set(c || '#ffffff'); } catch (e) { v.set('#ffffff'); } }
    if (colorCache.size < 500) colorCache.set(c, v);
  }
  return v;
}
class Particles {
  constructor(max, additive) {
    this.max = max; this.list = [];
    this.quads = new Quads(max, partAtlas(), [4, 2], { additive, order: additive ? 6 : 5 });
  }
  add(p) {
    if (this.list.length >= this.max * Q().particles) return;
    this.list.push(p);
  }
  update(dt) {
    const L = this.list;
    this.quads.begin();
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += (p.vz || 0) * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      if (p.vr) p.rot += p.vr * dt;
      const k = p.life / p.max;
      let size, alpha;
      switch (p.kind) {
        case 'ring': size = p.size * 2 * (1 - k * .85); alpha = k; break;
        case 'wave': size = p.size * 2 * (1 - Math.pow(k, 2.5)); alpha = k * k; break;
        case 'star': size = p.size * 2 * (.5 + k * .7); alpha = Math.min(1, k * 1.5); break;
        case 'puff': size = p.size * 2 * (1.8 - k); alpha = k * (p.a ?? .6); break;
        case 'smoke': size = p.size * 2 * (1.6 - k * .8); alpha = Math.min(1, k * 2) * (p.a ?? .5); break;
        case 'flash': size = p.size * 2 * (1.3 - k * .3); alpha = k * k; break;
        case 'spark': size = p.size; alpha = k; break;
        default: size = p.size * 2 * (.4 + k * .6); alpha = k;
      }
      const rot = p.kind === 'spark' ? Math.atan2(p.vy, p.vx) - Math.PI / 2 : (p.rot || 0);
      this.quads.push(p.x, p.y, p.z, size, rot, p.tile, p.c, alpha * (p.alpha ?? 1), p.kind === 'spark' ? 3.2 : 1);
    }
    this.quads.end();
  }
  clear() { this.list.length = 0; }
}

// ------------------------------------------------------------------ debris (little 3D chunks that tumble down into the world)
class Debris {
  constructor(max) {
    const g = new THREE.IcosahedronGeometry(1, 0);
    this.mat = new THREE.MeshStandardMaterial({ roughness: .5, metalness: .1, flatShading: true });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max); this.mesh.count = 0; this.mesh.frustumCulled = false;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.max = max; this.list = [];
  }
  add(p) { if (this.list.length < this.max * Q().particles) this.list.push(p); }
  update(dt) {
    const L = this.list, M = _m4;
    for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; p.life -= dt; if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); } }
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.vz -= 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = Math.exp(-1.2 * dt); p.vx *= k; p.vy *= k;
      p.rx += p.sx * dt; p.ry += p.sy * dt;
      _e.set(p.rx, p.ry, 0); _q.setFromEuler(_e);
      const s = p.s * Math.min(1, p.life / .3);
      M.compose(_p3.set(p.x, p.y, p.z), _q, _v3.set(s, s * .8, s * .6));
      this.mesh.setMatrixAt(i, M);
      this.mesh.instanceColor.setXYZ(i, p.c.r, p.c.g, p.c.b);
    }
    this.mesh.count = L.length;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.list.length = 0; this.mesh.count = 0; }
}

// ------------------------------------------------------------------ weather (in 3D, always below the planes)
function makeWeather(stage, spec, r) {
  const kind = spec.weather !== undefined ? spec.weather : (stage.theme && stage.theme.weather);
  if (!kind) return null;
  const n = kind === 'rain' ? 260 : kind === 'sprinkles' ? 140 : 110;
  const q = new Quads(n, partAtlas(), [4, 2], { order: 2 });
  scene.add(q.mesh);
  const cols = kind === 'sprinkles' ? ['#ff5d73', '#3fa7ff', '#2ecc71', '#ffd23f', '#a66bff', '#ffffff'].map(c => new THREE.Color(c)) : [new THREE.Color(kind === 'rain' ? '#cfe0ff' : '#fff6c4')];
  const drops = [];
  for (let i = 0; i < n; i++) drops.push({ x: (r() - .5) * 2400, y: (r() - .5) * 2000, z: -60 - r() * 520, v: .7 + r() * .6, k: i, rot: r() * TAU });
  const speed = kind === 'rain' ? 1100 : kind === 'sprinkles' ? 150 : 60;
  return {
    update(dt, t, mul) {
      q.begin();
      for (const d of drops) {
        d.y -= speed * d.v * dt * Math.max(1, mul * .7);
        if (kind === 'rain') d.x -= 180 * dt;
        if (d.y < -1000) { d.y += 2000; d.x = (Math.random() - .5) * 2400; }
        if (d.x < -1200) d.x += 2400;
        if (kind === 'rain') q.push(d.x, d.y, d.z, 3, .16, TILE.spark, cols[0], .4, 9);
        else if (kind === 'sprinkles') q.push(d.x, d.y, d.z, 9, d.rot + t * d.v, TILE.spark, cols[d.k % cols.length], .5, 1.6);
        else q.push(d.x, d.y, d.z, 14, 0, TILE.twinkle, cols[0], .3 + .25 * Math.abs(Math.sin(t * 1.2 + d.k)));
      }
      q.end();
    },
    dispose() { scene.remove(q.mesh); q.geo.dispose(); q.mat.dispose(); },
  };
}

// =====================================================================================================
//  ACTORS (players, enemies, boss, pickups), synced from G every frame by id
// =====================================================================================================
let FX3 = null;     // { add: Particles, soft: Particles, debris, shots: Quads }
const actors = new Map();
let frameNo = 0;
const PLANE_SCALE = .9;
let GLOW_MAT = null;
function glowSprite(color, size, opacity = 1) {
  if (!GLOW_MAT) { GLOW_MAT = new THREE.SpriteMaterial({ map: partAtlas(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); setSpriteTile(GLOW_MAT, TILE.glow); }
  const m = GLOW_MAT.clone(); m.color.set(color); m.opacity = opacity;
  const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
}
let SHIELD_MAT = null;
function shieldMesh(r) {
  if (!SHIELD_MAT) SHIELD_MAT = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#9fe4ff') }, uOpacity: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1. - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(uColor * (.6 + f), (.10 + f * .85) * uOpacity); }',
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), SHIELD_MAT.clone());
  return m;
}
function badgeSprite(avatar, color, size) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.emojiTexture(avatar || '🙂', 96, color), transparent: true, depthTest: false, fog: false }));
  sp.scale.setScalar(size); sp.renderOrder = 8; return sp;
}

function makePlayerActor(p) {
  const pl = D.planes.find(x => x.id === p.plane) || D.planes[0];
  const m = A.makePlane(pl.shape, p.color, p.skin);
  const root = new THREE.Group(); root.add(m.group); m.group.scale.setScalar(PLANE_SCALE);
  const badge = badgeSprite(p.avatar, p.color, 19); badge.position.set(0, (m.badge.y - 2) * PLANE_SCALE, 40); root.add(badge);
  const glows = (m.exhaust || []).map(([x, y, z, s]) => { const g = glowSprite('#ffb347', s * 5); g.position.set(x, y - 2, z); m.tilt.add(g); return g; });
  const form = glowSprite('#7fd6ff', 110, .0); form.position.z = -14; root.add(form);
  const shield = shieldMesh(38); shield.visible = false; root.add(shield);
  const drones = [A.makeDrone(), A.makeDrone()]; drones.forEach(d => { d.scale.setScalar(.95); d.visible = false; root.add(d); });
  scene.add(root);
  return { kind: 'p', root, m, badge, glows, form, shield, drones, key: pl.shape + p.color + p.skin, tilt: 0, roll: 0 };
}
function updatePlayer(a, p, t, dt) {
  a.root.position.set(wx(p.x), wy(p.y), 0);
  const target = clamp((p.vx || 0) / (p.speed || 300), -1, 1);
  a.tilt += (target - a.tilt) * Math.min(1, dt * 9);
  const down = !!p.down;
  a.m.tilt.rotation.y = a.tilt * .75 + (down ? Math.sin(t * 3) * .4 : 0);
  a.m.group.rotation.z = -a.tilt * .12 + (down ? Math.sin(t * 2) * .2 : 0);
  a.m.group.rotation.x = -.12;
  a.m.group.position.z = Math.sin(t * 2.2 + (p.slot || 0)) * 2;
  if (a.m.prop) a.m.prop.rotation.y += dt * 38;
  const blink = p.inv > 0 && Math.floor(t * 8) % 2 === 0;
  const op = down ? .42 + .1 * Math.sin(t * 6) : blink ? .45 : 1;
  if (a.op !== op) { a.op = op; a.m.mat.transparent = op < 1; a.m.mat.opacity = op; a.m.mat.depthWrite = op >= 1; }
  a.badge.material.opacity = down ? .6 : 1;
  a.glows.forEach((g, i) => { g.visible = !down; const k = .8 + .3 * Math.sin(t * 40 + i * 2); g.material.opacity = .9 * k; });
  a.form.material.opacity = p.formation && !down ? .32 + .1 * Math.sin(t * 8) : 0;
  const sh = p.shield > 0 && !down;
  a.shield.visible = sh;
  if (sh) { a.shield.material.uniforms.uOpacity.value = p.shield < 2 && Math.floor(t * 8) % 2 ? .4 : 1; a.shield.scale.setScalar(1 + Math.sin(t * 6) * .04); }
  a.drones.forEach((d, i) => {
    d.visible = !down && i < (p.drones || 0);
    if (!d.visible) return;
    const s = i ? 1 : -1; d.position.set(s * 36, -8 - Math.sin(t * 4 + i) * 3, 4); d.rotation.z = Math.sin(t * 3 + i) * .2;
  });
}

function makeEnemyActor(e) {
  const look = e.look || e.def.look, color = e.color || e.def.color;
  const m = A.makeEnemy(look, color, e.emoji || e.def.emoji);
  const size = e.size || (e.def && e.def.size) || 1;
  m.group.scale.setScalar(size * 1.05);
  scene.add(m.group);
  return { kind: 'e', m, look, flash: -1, seed: (e.id * 1.37) % TAU };
}
function updateEnemy(a, e, t, dt) {
  const g = a.m.group, inner = a.m.inner, an = a.m.anim || {}, s = a.seed;
  g.position.set(wx(e.x), wy(e.y), 0);
  g.rotation.z = -(e.rot || 0);
  inner.rotation.set(0, 0, 0); inner.position.set(0, 0, 0); inner.scale.set(1, 1, 1);
  if (an.wobble) inner.rotation.z = Math.sin(t * 3 * an.wobble + s) * .18;
  if (an.bob) inner.position.y = Math.sin(t * 2.2 + s) * 3;
  if (an.spin) inner.rotation.z = t * 1.6 + s;
  if (an.flap) inner.scale.x = 1 + Math.sin(t * 12 + s) * .14;
  if (an.squash) { const k = Math.sin(t * 5 * an.squash + s) * .07; inner.scale.set(1 + k, 1 - k, 1); }
  if (an.tumble) inner.rotation.set(t * .7 + s, t * .5 + s * 2, 0);
  if (a.m.prop) a.m.prop.rotation[an.prop && an.prop.side ? 'x' : (an.prop && an.prop.down ? 'y' : 'z')] += dt * 30;
  inner.rotation.x += -.18;   // a little tilt so faces read as 3D
  // hit flash, rate-limited so tough enemies under fire flicker instead of staying white
  if (e.flash > 0 && !(t - (a.lastF ?? -9) < .16)) a.lastF = t;
  const f = t - (a.lastF ?? -9) < .07 ? 1 : 0;
  if (a.flash !== f) {
    a.flash = f;
    if (a.m.sprite) a.m.mat.color.setRGB(f ? 2 : 1, f ? 2 : 1, f ? 2 : 1);
    else a.m.mat.emissive.setRGB(f ? .85 : 0, f ? .85 : 0, f ? .85 : 0);
  }
}

function makeBossActor(B) {
  const m = A.makeBoss(B.lookName || (B.def && B.def.look), B.color);
  const box = new THREE.Box3().setFromObject(m.group), sz = box.getSize(new THREE.Vector3());
  const rad = Math.max(sz.x, sz.y) / 2;
  m.group.scale.setScalar((B.r * 1.3) / rad);
  scene.add(m.group);
  return { kind: 'b', m, fade: 1 };
}
function updateBoss(a, B, t, dt) {
  a.m.group.position.set(wx(B.x), wy(B.y), 0);
  A.animateBoss(a.m, { state: B.state, phase: B.phase || 0, flash: B.flash, aim: B.aim, hp: B.hp / (B.maxHp || 1) }, t);
  a.m.inner.rotation.x = -.15;
  if (B.state === 'dying') { a.m.inner.rotation.z = Math.sin(t * 30) * .05; }
}

let PICK = null;
function makePickupActor(k) {
  if (!PICK) {
    const g = A.pickupGeos();
    PICK = { g, coinMat: A.actorMaterial({ metalness: .65, roughness: .25 }), gemMat: A.actorMaterial({ roughness: .1, metalness: .2 }) };
    PICK.coinMat.emissive.set('#4a3000');
    PICK.gemMat.emissive.set('#0a3550');
  }
  const root = new THREE.Group();
  let spin = null;
  if (k.kind === 'coin') { spin = new THREE.Mesh(PICK.g.coin, PICK.coinMat); root.add(spin); const gl = glowSprite('#ffd84d', 46, .35); gl.position.z = -6; root.add(gl); }
  else if (k.kind === 'gem') { spin = new THREE.Mesh(PICK.g.gem, PICK.gemMat); root.add(spin); const gl = glowSprite('#7fe8ff', 54, .45); gl.position.z = -6; root.add(gl); }
  else {
    const info = D.powerups[k.kind] || { color: '#ffb020', emoji: '⭐' };
    const mat = new THREE.MeshStandardMaterial({ color: info.color, roughness: .08, metalness: .1, transparent: true, opacity: .55, envMap: A.envMap(), envMapIntensity: 1.2, depthWrite: false });
    spin = new THREE.Mesh(PICK.g.orb, mat); root.add(spin);
    const halo = glowSprite(info.color, 92, .7); halo.position.z = -10; root.add(halo);
    const em = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.emojiTexture(info.emoji, 96), transparent: true, fog: false })); em.scale.setScalar(25); em.position.z = 20; root.add(em);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(20.5, 1.6, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })); root.add(ring);
    root.userData.halo = halo; root.userData.own = [mat, ring.geometry, ring.material];
  }
  scene.add(root);
  return { kind: 'k', root, spin, type: k.kind };
}
function updatePickup(a, k, t) {
  const id = k.id || 0;
  a.root.position.set(wx(k.x), wy(k.y), 4);
  if (a.type === 'coin') a.spin.rotation.y = t * 5 + id;
  else if (a.type === 'gem') { a.spin.rotation.y = t * 2.5 + id; a.spin.rotation.z = Math.sin(t * 3 + id) * .2; }
  else {
    a.root.position.y += Math.sin(t * 4 + id) * 3;
    const p = 1 + Math.sin(t * 6 + id) * .06; a.root.scale.setScalar(p);
    a.spin.rotation.y = t * 1.5;
    a.root.userData.halo.material.opacity = .55 + .25 * Math.sin(t * 6 + id);
  }
}

function removeActor(key, a) {
  actors.delete(key);
  const root = a.root || a.m.group;
  scene.remove(root);
  root.traverse(o => { if (o.material && o.material !== PICK?.coinMat && o.material !== PICK?.gemMat) { if (o.material.map && o.isSprite && o.material.map !== partAtlas()) { /* shared emoji textures stay cached */ } o.material.dispose(); } });
  if (a.root && a.root.userData.own) a.root.userData.own.forEach(x => x.dispose());
}
function sync(key, obj, make, update, t, dt) {
  let a = actors.get(key);
  if (a && a.key && a.key !== obj._k3) { removeActor(key, a); a = null; }
  if (!a) { a = make(obj); if (obj._k3) a.key = obj._k3; actors.set(key, a); }
  a.seen = frameNo;
  update(a, obj, t, dt);
}

// ------------------------------------------------------------------ player shots (instanced, using the 2D shot sprites as an atlas)
let SHOT = null;
function shotAtlas() {
  if (SHOT) return SHOT;
  const cells = 8, px = 96;
  const c = document.createElement('canvas'); c.width = c.height = cells * px;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  SHOT = { c, g: c.getContext('2d'), tex, map: new Map(), cells, px };
  return SHOT;
}
function shotTile(kind, col) {
  const S = shotAtlas(), key = kind + '|' + (col || '');
  let i = S.map.get(key);
  if (i != null) return i;
  i = S.map.size; if (i >= S.cells * S.cells) return 0;
  S.map.set(key, i);
  const x = (i % S.cells) * S.px, y = Math.floor(i / S.cells) * S.px;
  S.g.save(); S.g.beginPath(); S.g.rect(x, y, S.px, S.px); S.g.clip();
  S.g.translate(x + S.px / 2, y + S.px / 2); S.g.scale(S.px / 48, S.px / 48);
  SP.drawBullet(S.g, kind, 0, 0, 0, 0, 0, col);
  S.g.restore();
  S.tex.needsUpdate = true;
  return i;
}
const WHITE = new THREE.Color(1, 1, 1);

// =====================================================================================================
//  PUBLIC: effects
// =====================================================================================================
function ensureFx() {
  if (FX3) return FX3;
  FX3 = { soft: new Particles(1400, false), add: new Particles(900, true), debris: new Debris(260), shots: new Quads(700, shotAtlas().tex, [8, 8], { order: 4 }) };
  scene.add(FX3.soft.quads.mesh, FX3.add.quads.mesh, FX3.debris.mesh, FX3.shots.mesh);
  return FX3;
}
/** a particle from game.js (game units: x, y, vx, vy, size, color, kind, life) */
function part(o) {
  const F = ensureFx();
  const kind = o.kind || 'dot';
  const tile = TILE[kind] ?? TILE.dot;
  const add = kind === 'twinkle';
  (add ? F.add : F.soft).add({ x: wx(o.x), y: wy(o.y), z: o.z ?? 26, vx: o.vx || 0, vy: -(o.vy || 0), life: o.life, max: o.max || o.life, size: o.size || 4, c: colorOf(o.color), kind, tile, rot: o.rot || 0, vr: o.vr || 0, drag: o.drag || 0 });
}
/** a juicy 3D explosion: flash, shockwave, sparks, smoke and tumbling debris */
function explode(x, y, o = {}) {
  const F = ensureFx();
  const X = wx(x), Y = wy(y), big = !!o.big, sz = o.size || (big ? 2.4 : 1);
  const c = colorOf(o.color || '#ffd23f'), warm = colorOf('#ffd27a'), white = colorOf('#ffffff');
  F.add.add({ x: X, y: Y, z: 30, vx: 0, vy: 0, life: .22, max: .22, size: 34 * sz, c: warm, kind: 'flash', tile: TILE.glow });
  F.add.add({ x: X, y: Y, z: 28, vx: 0, vy: 0, life: .4, max: .4, size: 40 * sz, c: white, kind: 'wave', tile: TILE.ring, alpha: .8 });
  if (big) F.add.add({ x: X, y: Y, z: 28, vx: 0, vy: 0, life: .7, max: .7, size: 110 * sz, c, kind: 'wave', tile: TILE.ring, alpha: .7 });
  const ns = Math.round((big ? 26 : 10) * Q().particles + 2);
  for (let i = 0; i < ns; i++) {
    const a = Math.random() * TAU, v = (big ? 360 : 230) * (.4 + Math.random() * .6);
    F.add.add({ x: X, y: Y, z: 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .35 + Math.random() * .2, max: .5, size: 5 + Math.random() * 4, c: i % 2 ? warm : white, kind: 'spark', tile: TILE.spark, drag: 3 });
  }
  const nsm = big ? 10 : 4;
  for (let i = 0; i < nsm; i++) {
    const a = Math.random() * TAU, v = 40 + Math.random() * 50;
    F.soft.add({ x: X + Math.cos(a) * 8, y: Y + Math.sin(a) * 8, z: 18, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .7 + Math.random() * .4, max: 1.1, size: (10 + Math.random() * 8) * sz, c: colorOf(o.smoke || '#ffffff'), kind: 'smoke', tile: TILE.puff, drag: 2, a: .55 });
  }
  const nd = Math.round((big ? 22 : 7) * Q().particles);
  for (let i = 0; i < nd; i++) {
    const a = Math.random() * TAU, v = (big ? 220 : 150) * (.4 + Math.random() * .6);
    F.debris.add({ x: X, y: Y, z: 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 60 + Math.random() * 160, life: 1 + Math.random() * .6, s: (2.5 + Math.random() * 3) * (big ? 1.6 : 1), c: i % 3 ? c : white, rx: Math.random() * 6, ry: Math.random() * 6, sx: (Math.random() - .5) * 14, sy: (Math.random() - .5) * 14 });
  }
}

// =====================================================================================================
//  PUBLIC: render one frame of the game
// =====================================================================================================
let curStage = null;
/** ctx: { t, dt, FS, shakeX, shakeY, speed, flash, paused } (shake in game units) */
function render(G, ctx) {
  if (!renderer || !assets) return false;
  if (W !== innerWidth || H !== innerHeight) resize();
  const stageKey = G.stage.id + '|' + G.idx;
  if (curStage !== stageKey || !world) { curStage = stageKey; clearActors(); buildWorld(G.stage, (G.cfg && G.cfg.seed) || G.idx + 1); if (FX3) { FX3.soft.clear(); FX3.add.clear(); FX3.debris.clear(); } }
  frameNo++;
  const t = ctx.t, dt = ctx.paused ? 0 : ctx.dt;
  renderer.info.reset();
  previews(t);
  // camera: straight down at the field; the visible height (in game units) matches the 2D overlay
  const viewH = H / ctx.FS;
  camera.fov = 2 * Math.atan(viewH / 2 / DC) * 180 / Math.PI; camera.aspect = W / H;
  camera.position.set(ctx.shakeX || 0, -(ctx.shakeY || 0), DC);
  camera.updateProjectionMatrix();
  updateWorld(dt, t, ctx.speed || 1);
  // lights: lightning / star burst flash
  const fl = Math.min(1, ctx.flash || 0);
  hemi.intensity = world.base.hemi * (1 + fl * 1.2);
  flashQuad.material.opacity = Math.min(.16, fl * .25);
  // actors
  for (const p of G.players) { p._k3 = p.plane + p.color + p.skin; sync('p' + p.id, p, makePlayerActor, updatePlayer, t, dt); }
  for (const e of G.enemies) { if (!e.dead) sync('e' + e.id, e, makeEnemyActor, updateEnemy, t, dt); }
  if (G.boss && G.boss.state !== 'gone') sync('boss', G.boss, makeBossActor, updateBoss, t, dt);
  for (const k of G.pickups) sync('k' + k.id + k.kind, k, makePickupActor, updatePickup, t, dt);
  for (const [key, a] of actors) if (a.seen !== frameNo) removeActor(key, a);
  // effects
  const F = ensureFx();
  F.soft.update(dt); F.add.update(dt); F.debris.update(dt);
  F.shots.begin();
  for (const b of G.bullets) {
    if (b.team !== 0) continue;
    const col = b.col && b.col[0] === '#' && b.col.length === 7 ? b.col : null;
    const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;
    F.shots.push(wx(b.x), wy(b.y), 8, 48, isFinite(ang) ? -ang : 0, shotTile(b.kind, col), WHITE, 1);
  }
  F.shots.end();
  renderer.setViewport(0, 0, W, H); renderer.setScissorTest(false);
  renderer.render(scene, camera);
  perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
  trackPerf(ctx.dt || 0);
  lastMainRender = performance.now();
  return true;
}
function clearActors() { for (const [key, a] of actors) removeActor(key, a); }
/** called when leaving the game screen */
function reset() { clearActors(); if (FX3) { FX3.soft.clear(); FX3.add.clear(); FX3.debris.clear(); } }

// =====================================================================================================
//  PREVIEWS (setup cards and the hangar): a plane rendered in a corner of the big canvas, then copied
// =====================================================================================================
let PV = null;
const live = new Set();
function pvScene() {
  if (PV) return PV;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x6a7090, 1.7));
  const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(-1, 1.6, 2); sc.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 6000);
  PV = { sc, cam, cache: new Map() };
  return PV;
}
function pvPlane(spec) {
  const key = 'p|' + spec.shape + spec.color + spec.skin;
  return pvObj(key, () => { const m = A.makePlane(spec.shape, spec.color, spec.skin); return { root: m.group, m }; });
}
function pvObj(key, make) {
  const P = pvScene();
  let o = P.cache.get(key);
  if (!o) {
    o = make(); P.cache.set(key, o);
    if (P.cache.size > 40) { const k0 = P.cache.keys().next().value; const old = P.cache.get(k0); old.root.traverse(x => { if (x.material) x.material.dispose(); }); P.cache.delete(k0); }
  }
  return o;
}
// render `root` into the bottom-left corner of the big canvas and copy it into `target` (a 2D canvas)
function snap(target, root, camDist, camY = -20) {
  const P = pvScene(), w = target.width, h = target.height;
  if (w > W * PR || h > H * PR) return;
  P.sc.add(root);
  P.cam.aspect = w / h; P.cam.position.set(0, camY, camDist); P.cam.lookAt(0, camY * .1, 0); P.cam.updateProjectionMatrix();
  const cw = w / PR, ch = h / PR;
  renderer.setScissorTest(true);
  renderer.setViewport(0, 0, cw, ch); renderer.setScissor(0, 0, cw, ch);
  renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(P.sc, P.cam);
  renderer.setScissorTest(false);
  P.sc.remove(root);
  const g = target.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
}
function drawPreview(target, spec, t) {
  if (!renderer) return;
  const o = pvPlane(spec), m = o.m;
  const spin = spec.spin ? t * .8 : 0;
  m.group.rotation.set(-.62, 0, -.55 + spin);
  m.tilt.rotation.y = spec.spin ? Math.sin(t * 1.3) * .35 : .25;
  if (m.prop) m.prop.rotation.y = t * 30;
  snap(target, m.group, 175);
}
function canvasFor(px) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(px * Math.min(2, window.devicePixelRatio || 1)); c.style.width = c.style.height = px + 'px';
  c.className = 'img3d';
  return c;
}
/** a still picture of an enemy (title parade) */
function enemyImage(look, color, px = 54, emoji) {
  const c = canvasFor(px);
  const go = () => {
    const o = pvObj('e|' + look + color + emoji, () => { const m = A.makeEnemy(look, color, emoji); return { root: m.group, m }; });
    o.root.rotation.set(-.45, 0, 0);
    const box = new THREE.Box3().setFromObject(o.root), r = box.getSize(new THREE.Vector3()).length() / 2;
    snap(c, o.root, r * 4.2, -r * .4);
  };
  if (assets) go(); else readyP.then(go);
  return c;
}
/** a still picture of a boss (stage intro) */
function bossImage(look, color, px = 84) {
  const c = canvasFor(px);
  const go = () => {
    const o = pvObj('b|' + look + color, () => { const m = A.makeBoss(look, color); A.animateBoss(m, { state: 'idle', phase: 0, flash: 0, aim: Math.PI / 2, hp: 1 }, 0); return { root: m.group, m }; });
    o.root.rotation.set(-.4, 0, 0);
    const box = new THREE.Box3().setFromObject(o.root), r = box.getSize(new THREE.Vector3()).length() / 2;
    snap(c, o.root, r * 3.6, -r * .3);
  };
  if (assets) go(); else readyP.then(go);
  return c;
}
/** a still picture of a plane (setup cards) */
function planeImage(spec, px = 120) {
  const c = canvasFor(px);
  drawPreview(c, spec, 0);
  return c;
}
/** a turning plane that keeps animating while it is on screen (hangar) */
function livePlane(spec, px = 150) {
  const c = planeImage({ ...spec, spin: true }, px);
  c._spec = { ...spec, spin: true }; live.add(c);
  return c;
}
function previews(t) {
  for (const c of live) {
    if (!c.isConnected) { live.delete(c); continue; }
    if (!c.offsetParent) continue;
    drawPreview(c, c._spec, t);
  }
}
function previewLoop(now) {
  requestAnimationFrame(previewLoop);
  if (!assets || !live.size) return;
  if (now - lastMainRender < 120) return;   // the game frame already drew them
  previews(now / 1000);
}

// =====================================================================================================
window.Sky3D = {
  ok: false,
  init() { this.ok = init(); return this.ok; },
  ready: () => readyP,
  isReady: () => !!assets,
  render, reset, part, explode,
  planeImage, livePlane, enemyImage, bossImage,
  quality: () => ({ pref: qPref, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris, drops: perf.drops }),
  setQuality,
  stats: () => ({ pref: qPref, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris, actors: actors.size, particles: FX3 ? FX3.soft.list.length + FX3.add.list.length : 0, debris: FX3 ? FX3.debris.list.length : 0, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
  WORLDS,
};
window.Sky3D.init();
window.dispatchEvent(new Event('sky3d'));
