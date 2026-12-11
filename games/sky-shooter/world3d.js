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
 *   Graphics: High / Medium. Switching only touches cheap knobs (render resolution, how many scenery props
 *   and cloud decks are shown, particle budget, which pre-built level of detail the planes show), and every
 *   shader both levels use is compiled up front (prewarm), so a switch never rebuilds anything.
 *
 * game.js is a classic script, so this module publishes itself as window.Sky3D.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as A from './actors3d.js';
import * as SC from './scenery3d.js';
import * as PL from './planes3d.js';

const D = window.SKY_DATA, SP = window.SkySprites;
const FW = D.field.w, FH = D.field.h, TAU = Math.PI * 2;
const DC = 1000;                    // camera height above the play plane
const wx = x => x - FW / 2, wy = y => FH / 2 - y;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (seed) => { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// =====================================================================================================
//  WORLDS: the scenery under each stage (keyed by stage id in stage-data.js; unknown ids use 'sunny').
//    The land, sea, clouds and space themselves are drawn by scenery3d.js; this table picks the look.
//    haze        colour of the air far below (fog + background).  fog: [near, far] distance from the camera
//    hemi, sun   sky light [sky colour, ground colour, strength] and sunlight [colour, strength]
//    ground      { kind: 'fields' | 'city' | 'candy' | 'sea' | null, depth }  streamed land (never repeats)
//    water       sea colours { deep, mid, shallow, sand, sky, sunDir }
//    decks       cloud decks { depth, scale (size of the cloud shapes), cover (0..1: higher = fewer clouds),
//                soft, opacity, lit, shade (sunny and shaded side), side (how see-through the deck is over
//                the middle of the field, 1 = not at all), shadow: true (this deck casts the shadows) }
//    shadows     how dark the cloud shadows are on the ground (0..1)
//    macro       [brightness variation, fine grain, warm patches] of the land texture
//    lift        [glow of the warm lights painted on the land (city lights at night), overall glow]
//    props       moving models from assets/models/world.glb (boats, things tumbling in space):
//                { models: [...names], count, size: [min, max] height, depth, sail: true (boats with wakes),
//                  spin: true (tumble in space), clumps: n, tint }
//    weather     'rain' | 'sprinkles' | 'sparkles' | 'snow' | null (from the stage theme if left out)
//    lightning   true: lightning glows inside the clouds now and then (decoration only)
//    space       true: nebula, Milky Way, stars and planets instead of a ground (spaceLook: colours)
// =====================================================================================================
export const WORLDS = {
  sunny: {
    haze: '#a9cbe6', fog: [1500, 3900], hemi: ['#f2f7ff', '#6c8a58', 1.25], sun: ['#fff0d2', 2.5],
    ground: { kind: 'fields', depth: 760 },
    decks: [
      { depth: 540, scale: 3600, cover: .6, soft: .14, opacity: .96, lit: '#ffffff', shade: '#a3b5ca', shadow: true },
      { depth: 300, scale: 2600, cover: .68, soft: .12, opacity: .9, side: .35, lit: '#ffffff', shade: '#b3c2d4' },
    ],
    shadows: .42, macro: [.1, .05, .5],
  },
  storm: {
    haze: '#2b3050', fog: [1800, 4300], hemi: ['#a4aee0', '#1c1f36', 1.2], sun: ['#aab4ee', 1.1],
    ground: { kind: 'city', depth: 900 },
    decks: [
      { depth: 640, scale: 3400, cover: .6, soft: .2, opacity: .9, lit: '#4d567c', shade: '#1a1e33', shadow: true },
      { depth: 300, scale: 2400, cover: .66, soft: .16, opacity: .8, side: .3, lit: '#5a6390', shade: '#22263f' },
    ],
    shadows: .35, lightning: true, macro: [.08, .05, 0], lift: [2.2, .05],
  },
  ocean: {
    haze: '#9fd5ef', fog: [1500, 3800], hemi: ['#ffffff', '#3d86a8', 1.4], sun: ['#fff4dc', 2.4],
    ground: { kind: 'sea', depth: 760 },
    water: { deep: '#0f5584', mid: '#1a7cad', shallow: '#3ccbc6', sand: '#e8d6a0', sky: '#cdeeff' },
    props: [
      { models: ['boat-sail', 'boat-speed', 'boat-fish', 'buoy'], count: 14, size: [40, 70], depth: 760, sail: true },
      { models: ['ship-cargo', 'liner'], count: 3, size: [150, 190], depth: 760, sail: true },
    ],
    decks: [
      { depth: 470, scale: 3600, cover: .65, soft: .13, opacity: .9, side: .6, lit: '#f6fbff', shade: '#a6bdd2', shadow: true },
      { depth: 250, scale: 2500, cover: .7, soft: .12, opacity: .85, side: .3, lit: '#ffffff', shade: '#b8cadb' },
    ],
    shadows: .32,
  },
  candy: {
    haze: '#f3cde6', fog: [1700, 3900], hemi: ['#fff6fb', '#c08fd8', 1.3], sun: ['#fff2f6', 2.2],
    ground: { kind: 'candy', depth: 760 },
    decks: [
      { depth: 500, scale: 3400, cover: .6, soft: .16, opacity: .92, lit: '#fff2f9', shade: '#e2a6cf', shadow: true },
      { depth: 270, scale: 2500, cover: .68, soft: .14, opacity: .85, side: .35, lit: '#f4f7ff', shade: '#b6c1ee' },
    ],
    shadows: .25, macro: [.05, .03, 0],
  },
  space: {
    haze: '#0a0d2a', fog: [1400, 4200], hemi: ['#c9d6ff', '#2a1a5e', 1.2], sun: ['#ffffff', 2.4],
    space: true,
    props: [
      { models: ['r-meteor', 'r-moon-rocks', 'r-meteor'], count: 14, size: [36, 64], depth: 950, spin: true, tint: '#6a72a0' },
      { models: ['station', 'satellite', 'r-rocket-ship', 'r-ufo-ship'], count: 5, size: [100, 160], depth: 1100, spin: true, tint: '#a8b0d8' },
    ],
  },
};
const WORLD_SPEED = 46;             // base scroll speed (units per second) of the ground

// ------------------------------------------------------------------ quality
// Medium keeps the look (same shaders, same world) but draws fewer pixels, fewer props and particles and
// lighter planes, which is what an ordinary laptop with built-in graphics needs to stay smooth.
const QUALITY = {
  high:   { pixels: 2.6e6, maxPR: 2, detail: 1,  particles: 1,   hiPlanes: true },
  medium: { pixels: 1.2e6, maxPR: 1, detail: .6, particles: .65, hiPlanes: false },
};
const QKEY = 'skySquad.quality.v1';
// old choices: Auto / High → High, Low / Medium → Medium
const migrateQ = v => v === 'low' || v === 'medium' ? 'medium' : 'high';
let qLevel = (() => { try { const v = migrateQ(localStorage.getItem(QKEY) || 'high'); localStorage.setItem(QKEY, v); return v; } catch (e) { return 'high'; } })();
let qPref = qLevel;
const perf = { frames: 0, time: 0, fps: 60, calls: 0, tris: 0, warm: 0 };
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
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', stencil: false });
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
  PL.planeEnv(renderer);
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
/** High / Medium. Only cheap knobs change; returns how long it took (ms). */
function setQuality(level) {
  const t0 = performance.now();
  qLevel = qPref = migrateQ(level);
  try { localStorage.setItem(QKEY, qLevel); } catch (e) { /* ignore */ }
  resize();
  if (world) world.detail.forEach(m => { m.count = Math.max(0, Math.round(m.userData.full * Q().detail)); });
  for (const a of actors.values()) if (a.kind === 'p') a.m.setLod(Q().hiPlanes);
  return performance.now() - t0;
}
// frame rate, for the stats only (the player's choice is never changed behind their back)
function trackPerf(dt) {
  perf.frames++; perf.time += dt;
  if (perf.time < 2) return;
  perf.fps = perf.frames / perf.time; perf.frames = 0; perf.time = 0;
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

// =====================================================================================================
//  WORLD (scenery for one stage)
// =====================================================================================================
let WAKE = null;
/** a boat's foamy V-shaped wake: points along +x (the boat's heading), 3 long, apex near the bow */
function wake() {
  if (WAKE) return WAKE;
  const tex = canvasTex(256, 112, (g, w, h) => {
    const ax = 236, ay = h / 2;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, gr = g.createLinearGradient(ax, 0, 0, 0);
      gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.5, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = gr; g.lineCap = 'round';
      for (let k = 0; k < 3; k++) { g.lineWidth = 5 - k * 1.4; g.globalAlpha = 1 - k * .25; g.beginPath(); g.moveTo(ax, ay + s * k * 2); g.quadraticCurveTo(ax * .55, ay + s * (h * .28 + k * 4), 4, ay + s * (h * .46 - k * 3)); g.stroke(); }
    }
    g.globalAlpha = 1;
    const gr = g.createLinearGradient(ax, 0, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax * .5, ay - 12, 0, ay - 7); g.lineTo(0, ay + 7); g.quadraticCurveTo(ax * .5, ay + 12, ax, ay); g.fill();
  });
  const geo = new THREE.PlaneGeometry(3, 1.3); geo.translate(-1.5 + .42, 0, 0);
  WAKE = { geo, mat: new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .75, depthWrite: false }) };
  return WAKE;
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
  // tilt the world away at the top of the screen (like looking ahead), hinged below the bottom edge so
  // nothing ever rises up to the planes. The play plane itself stays flat, lined up with the 2D overlay.
  const hinge = new THREE.Group(), inner = new THREE.Group();
  hinge.position.y = -1050; hinge.rotation.x = -(spec.tilt ?? .4); inner.position.y = 1050;
  inner.add(group); hinge.add(inner);
  scene.add(hinge);
  // land / sea / clouds / space (scenery3d.js)
  const scenery = SC.buildScenery(spec, { renderer, group, models: assets.world, Q, seed: seed || 1, speedAt: d => layerSpeed(spec, d) });
  scenery.placed();
  // moving props: boats (with wakes) and things tumbling in space
  const W_ = assets.world;
  const sharedLit = new THREE.MeshLambertMaterial({ vertexColors: true }); disposables.push(sharedLit);
  for (const P of spec.props || []) {
    const lit = P.tint ? new THREE.MeshLambertMaterial({ vertexColors: true, color: P.tint }) : sharedLit;
    if (P.tint) disposables.push(lit);
    const L = new Layer(P.depth, layerSpeed(spec, P.depth), 3400);
    const pick = () => P.models[Math.floor(r() * P.models.length)];
    const place = (x, y, s, extra = {}) => {
      const name = pick(), geo = W_[name]; if (!geo) return null;
      // models are 1 unit tall: shrink wide, flat ones so they don't look huge from above
      const bb = geo.boundingBox, wide = bb ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) : 1;
      if (!P.sail && wide > 1.3) s *= 1.3 / wide;
      const it = { x, y, s, rz: r() * TAU, ...extra };
      L.add(name, geo, lit, it);
      return { it, len: wide * s, name };
    };
    const sz = () => P.size[0] + r() * (P.size[1] - P.size[0]);
    if (P.clumps) {
      const cl = []; for (let i = 0; i < P.clumps; i++) cl.push([(r() - .5) * 3400, r() * 3400]);
      for (let i = 0; i < P.count; i++) { const c = cl[i % cl.length], a = r() * TAU, d = Math.sqrt(r()) * 170; place(c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d, sz()); }
    } else {
      for (let i = 0; i < P.count; i++) {
        const extra = {};
        if (P.spin) { extra.rx = r() * TAU; extra.ry = r() * TAU; extra.spin = (r() - .5) * .5; extra.z = (r() - .5) * 200; }
        if (P.sail) { extra.vx = (r() < .5 ? -1 : 1) * (8 + r() * 14); extra.rz = extra.vx > 0 ? -Math.PI / 2 : Math.PI / 2; }
        const x = (r() - .5) * 3400, y = r() * 3400, b = place(x, y, sz(), extra);
        if (b && P.sail && b.name !== 'buoy') {
          const W = wake();
          L.add('wake', W.geo, W.mat, { x, y, s: b.len * (b.len > 100 ? .9 : 1.15), rz: extra.vx > 0 ? 0 : Math.PI, vx: extra.vx, z: .5 });
        }
      }
    }
    L.build(group, detail);
    layers.push(L);
  }
  world = {
    spec, group, root: hinge, layers, detail, scenery, base, weather: makeWeather(stage, spec, r),
    dispose() { scenery.dispose(); disposables.forEach(d => d.dispose && d.dispose()); group.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); if (this.weather) this.weather.dispose(); },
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

function updateWorld(dt, t, speedMul, ctx) {
  const W_ = world; if (!W_) return;
  for (const L of W_.layers) { const s = L.speed; L.speed = s * speedMul; L.update(dt, t); L.speed = s; }
  W_.scenery.update(dt, t, speedMul, ctx);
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
const PLANE_SCALE = 1;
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

// a player's aircraft (planes3d.js) with nav lights, engine glow, shield, helper drones and contrails
const NAV_COL = { r: '#ff3347', g: '#3dff7a', w: '#ffffff' };
let SHADOW_MAT = null;
function makePlayerActor(p) {
  const pl = D.planes.find(x => x.id === p.plane) || D.planes[0];
  const m = PL.makeAircraft(pl.shape, p.color, p.skin, { lod: Q().hiPlanes ? 'hi' : 'lo' });
  const root = new THREE.Group(); root.add(m.group); m.group.scale.setScalar(PLANE_SCALE);
  const own = [];
  const glow = (color, size, op, x, y, z, parent) => { const g = glowSprite(color, size, op); g.position.set(x, y, z); parent.add(g); own.push(g.material); return g; };
  const glows = (m.exhaust || []).map(([x, y, z, s]) => glow('#ffb347', s * 3.4, .8, x, y - 1, z, m.tilt));
  const nav = (m.nav || []).map(([x, y, z, c]) => { const g = glow(NAV_COL[c], c === 'w' ? 7 : 9, .9, x, y, z + .6, m.tilt); g.userData.c = c; return g; });
  const strobes = (m.tips || []).map(([x, y, z]) => glow('#ffffff', 22, 0, x, y + 2, z + 1, m.tilt));
  const form = glow('#7fd6ff', 110, 0, 0, 0, -14, root);
  // a soft drop shadow (the plane's silhouette, flattened) gives depth and lifts the plane off bright backgrounds
  if (!SHADOW_MAT) SHADOW_MAT = new THREE.MeshBasicMaterial({ color: '#06091a', transparent: true, opacity: .24, depthFunc: THREE.LessDepth, fog: false });
  const shadow = new THREE.Mesh(m.shadowGeo, SHADOW_MAT); shadow.renderOrder = 2.5; root.add(shadow);
  const shield = shieldMesh(38); shield.visible = false; root.add(shield); own.push(shield.material, shield.geometry);
  const drones = [PL.makeDrone(m.mat), PL.makeDrone(m.mat)]; drones.forEach(d => { d.visible = false; root.add(d); own.push(...d.children.slice(1).map(c => c.geometry)); });
  // wingtip markers (contrails start here)
  const tips = (m.tips || []).map(([x, y, z]) => { const o = new THREE.Object3D(); o.position.set(x, y - 1, z); m.tilt.add(o); return o; });
  root.userData.own = own;
  scene.add(root);
  return { kind: 'p', root, m, shadow, glows, nav, strobes, form, shield, drones, tips, trails: tips.map(() => []), key: pl.shape + p.color + p.skin, tilt: 0, pitch: 0, px: p.x, py: p.y, spd: 0, phase: Math.random() * 2 };
}
const AIR = 230;            // how fast the air (and so the contrails) streams past the planes
function updatePlayer(a, p, t, dt) {
  a.root.position.set(wx(p.x), wy(p.y), 0);
  // speed from the movement on screen (also works for players on other computers)
  const vx = dt > 0 ? (p.x - a.px) / dt : 0, vy = dt > 0 ? (p.y - a.py) / dt : 0;
  a.px = p.x; a.py = p.y;
  if (dt > 0) a.spd += (Math.min(900, Math.hypot(vx, vy)) - a.spd) * Math.min(1, dt * 6);
  const target = clamp((p.vx || 0) / (p.speed || 300), -1, 1);
  a.tilt += (target - a.tilt) * Math.min(1, dt * 7);
  a.pitch += (clamp(-vy / 320, -1, 1) - a.pitch) * Math.min(1, dt * 5);
  const down = !!p.down;
  // gentle banking into turns, a slight nose-up / nose-down when climbing or slowing
  a.m.tilt.rotation.y = a.tilt * .55 + (down ? Math.sin(t * 3) * .4 : 0);
  a.m.group.rotation.z = -a.tilt * .1 + (down ? Math.sin(t * 2) * .2 : 0);
  a.m.group.rotation.x = -.1 - a.pitch * .07;
  a.m.group.position.z = Math.sin(t * 2.2 + (p.slot || 0)) * 2;
  a.shadow.visible = !down;
  a.shadow.position.set(9, -12, -34);
  a.shadow.rotation.set(0, 0, a.m.group.rotation.z);
  a.shadow.scale.set(PLANE_SCALE * Math.cos(a.m.tilt.rotation.y), PLANE_SCALE, .002);
  a.m.update(t, dt, down ? 0 : 1 + .45 * Math.max(0, a.pitch) - .3 * Math.max(0, -a.pitch));
  // knocked out: a see-through ghost; just hit: blink
  const blink = p.inv > 0 && Math.floor(t * 8) % 2 === 0;
  a.m.setGhost(down || blink);
  if (a.m.ghost) a.m.ghost.opacity = down ? .38 + .1 * Math.sin(t * 6) : .5;
  a.glows.forEach((g, i) => { g.visible = !down; const k = .8 + .3 * Math.sin(t * 40 + i * 2); g.material.opacity = .75 * k; });
  // nav lights: steady red / green, white tail light; white wingtip strobes double-flash
  const ph = (t + a.phase) % 1.4, strobe = !down && (ph < .05 || (ph > .14 && ph < .19));
  a.nav.forEach(g => { g.visible = !down; g.material.opacity = g.userData.c === 'w' ? .7 : .9; });
  a.strobes.forEach(g => { g.visible = strobe; g.material.opacity = .95; });
  a.form.material.opacity = p.formation && !down ? .32 + .1 * Math.sin(t * 8) : 0;
  const sh = p.shield > 0 && !down;
  a.shield.visible = sh;
  if (sh) { a.shield.material.uniforms.uOpacity.value = p.shield < 2 && Math.floor(t * 8) % 2 ? .4 : 1; a.shield.scale.setScalar(1 + Math.sin(t * 6) * .04); }
  a.drones.forEach((d, i) => {
    d.visible = !down && i < (p.drones || 0);
    if (!d.visible) return;
    const s = i ? 1 : -1; d.position.set(s * 40, -10 - Math.sin(t * 4 + i) * 3, 4); d.rotation.set(-.12, s * .1 * Math.sin(t * 3 + i), Math.sin(t * 2.4 + i) * .12);
    d.children.forEach((c, k) => { if (k) c.rotation.z = t * 40 + k; });
  });
  // contrails: thin vapour lines from the wingtips, stronger at speed (and when the whole squad zooms)
  if (dt > 0) {
    a.root.updateMatrixWorld(true);
    const want = down ? 0 : clamp(.16 + (a.spd - 140) / 380, 0, .75) + (curSpeed > 1.5 ? .35 : 0);
    a.trailK = (a.trailK || 0) + (want - (a.trailK || 0)) * Math.min(1, dt * 4);
    a.tips.forEach((o, i) => {
      const L = a.trails[i];
      for (const q of L) { q.y -= AIR * curSpeed * dt; q.age += dt; }
      while (L.length && L[0].age > .55) L.shift();
      o.getWorldPosition(_p3);
      if (a.trailK > .02) L.push({ x: _p3.x, y: _p3.y, z: _p3.z, age: 0, k: a.trailK });
      if (L.length > 48) L.shift();
    });
  }
}
let curSpeed = 1;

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
  if (a.kind === 'p') { a.m.dispose(); root.userData.own.forEach(x => x.dispose()); return; }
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

// ------------------------------------------------------------------ player shots
// Every player shot must stand out on ANY background (bright farmland, pastel candy, white clouds, the
// dark storm and space). Each one has: a dark rim (reads on light backgrounds), a saturated body in the
// shooter's colour (so each kid can follow their own shots), a white-hot core, a soft additive glow
// (reads on dark backgrounds) and a short tinted streak behind it. Homing shots are little missiles with
// a flame, a tinted smoke ribbon and puffs of smoke. Nothing here is fogged or tone mapped.
// Enemy bullets stay round red/pink "danger" discs with a dark ring, drawn by game.js on top of everything.
const SHOT_CELLS = 10, SHOT_PX = 96;
let SHOT = null;
function shotAtlas() {
  if (SHOT) return SHOT;
  const c = document.createElement('canvas'); c.width = c.height = SHOT_CELLS * SHOT_PX;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  SHOT = { c, g: c.getContext('2d'), tex, map: new Map() };
  return SHOT;
}
// a bright, saturated version of a player colour (dark or greyish colours would sink into the scenery)
function vivid(hex) {
  const c = new THREE.Color(hex), h = {}; c.getHSL(h, THREE.SRGBColorSpace);
  c.setHSL(h.h, Math.max(h.s, .9), clamp(h.l, .56, .64), THREE.SRGBColorSpace);
  return '#' + c.getHexString();
}
const RIM = 'rgba(8,10,28,.86)';
function paintShot(g, kind, col) {
  const body = vivid(col), core = '#ffffff';
  const cap = (w, h, dy = 0) => { g.beginPath(); g.roundRect(-w / 2, -h / 2 + dy, w, h, w / 2); g.fill(); };
  const ell = (w, h, dy = 0) => { g.beginPath(); g.ellipse(0, dy, w / 2, h / 2, 0, 0, TAU); g.fill(); };
  const taper = (wt, wb, h) => { g.beginPath(); g.moveTo(-wt / 2, -24); g.quadraticCurveTo(0, -25.5, wt / 2, -24); g.lineTo(wb / 2, -24 + h); g.lineTo(-wb / 2, -24 + h); g.closePath(); g.fill(); };
  switch (kind) {
    case 'laser':
      g.fillStyle = RIM; cap(7.6, 46); g.fillStyle = body; cap(5, 43.6); g.fillStyle = core; cap(2.1, 39); break;
    case 'spread':
      g.fillStyle = RIM; ell(8, 19); g.fillStyle = body; ell(5.6, 16.4); g.fillStyle = core; ell(2.4, 10.5, -1.2); break;
    case 'drone':
      g.fillStyle = RIM; cap(7, 17); g.fillStyle = body; cap(4.7, 14.6); g.fillStyle = core; cap(2, 9, -1); break;
    case 'missile': {
      // rim (body + fins), white body, coloured nose and fins, a coloured band
      const fins = (s) => { g.beginPath(); g.moveTo(0, 2); g.lineTo(5.4 * s, 9.6 * s / Math.abs(s)); g.lineTo(5.4 * s, 11.2); g.lineTo(0, 9); g.closePath(); g.fill(); };
      g.fillStyle = RIM; cap(7.2, 23); g.save(); g.lineJoin = 'round'; g.lineWidth = 2.6; g.strokeStyle = RIM;
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, 2.5); g.lineTo(5.6 * s, 9.5); g.lineTo(5.6 * s, 11.4); g.lineTo(0, 9.5); g.closePath(); g.fill(); g.stroke(); }
      g.restore();
      g.fillStyle = body; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, 3.2); g.lineTo(4.6 * s, 9.6); g.lineTo(4.6 * s, 10.6); g.lineTo(0, 9.2); g.closePath(); g.fill(); }
      g.fillStyle = '#eef1f6'; cap(4.6, 20.4);
      g.fillStyle = body; g.beginPath(); g.moveTo(-2.3, -5.4); g.lineTo(2.3, -5.4); g.lineTo(2.3, -7.4); g.quadraticCurveTo(0, -12.6, -2.3, -7.4); g.closePath(); g.fill();
      g.fillRect(-2.3, 2, 4.6, 1.6);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(-1.6, -4.4, .9, 9);
      void fins; break;
    }
    case 'streak': {   // tapered trail behind a shot: dark edges, colour, white centre line, fading out
      g.fillStyle = 'rgba(8,10,28,.55)'; taper(7.8, 1.6, 48);
      g.fillStyle = body; taper(5, .6, 46);
      g.fillStyle = 'rgba(255,255,255,.9)'; taper(1.8, 0, 30);
      g.globalCompositeOperation = 'destination-in';
      const gr = g.createLinearGradient(0, -24, 0, 24); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.25, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(-24, -24, 48, 48);
      g.globalCompositeOperation = 'source-over';
      break;
    }
    case 'ribbon': {   // one segment of a missile's smoke ribbon (uniform along its length, soft ends)
      g.fillStyle = 'rgba(8,10,28,.62)'; g.fillRect(-3.8, -22, 7.6, 44);
      g.fillStyle = body; g.fillRect(-2.5, -22, 5, 44);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-.6, -22, 1.2, 44);
      g.globalCompositeOperation = 'destination-in';
      const gr = g.createLinearGradient(0, -24, 0, 24); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.12, 'rgba(0,0,0,1)'); gr.addColorStop(.88, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(-24, -24, 48, 48);
      g.globalCompositeOperation = 'source-over';
      break;
    }
    default:   // pea
      g.fillStyle = RIM; cap(8.4, 22); g.fillStyle = body; cap(5.8, 19.4); g.fillStyle = core; cap(2.6, 13, -1.4);
  }
}
function shotTile(kind, col) {
  const S = shotAtlas(), key = kind + '|' + col;
  let i = S.map.get(key);
  if (i != null) return i;
  i = S.map.size; if (i >= SHOT_CELLS * SHOT_CELLS) return 0;
  S.map.set(key, i);
  const x = (i % SHOT_CELLS) * SHOT_PX, y = Math.floor(i / SHOT_CELLS) * SHOT_PX;
  S.g.save(); S.g.beginPath(); S.g.rect(x, y, SHOT_PX, SHOT_PX); S.g.clip(); S.g.clearRect(x, y, SHOT_PX, SHOT_PX);
  S.g.translate(x + SHOT_PX / 2, y + SHOT_PX / 2); S.g.scale(SHOT_PX / 48, SHOT_PX / 48);
  paintShot(S.g, kind, col);
  S.g.restore();
  S.tex.needsUpdate = true;
  return i;
}
const WHITE = new THREE.Color(1, 1, 1);
const SHOT_KIND = { pea: 'pea', spread: 'spread', laser: 'laser', drone: 'drone', homing: 'missile' };
const missileTrails = new Map();   // bullet id → { pts: [{x, y}], col, seen, dead }
let smokeT = 0;
/** draw the player shots, missile trails and contrails for this frame */
function drawShots(G, dt) {
  const F = FX3, SQ = F.shots, GL = F.glow;
  SQ.begin(); GL.begin();
  // contrails (under everything else here)
  const tileSpark = TILE.spark, vapour = colorOf('#ffffff');
  for (const a of actors.values()) {
    if (a.kind !== 'p') continue;
    for (const L of a.trails) {
      for (let i = 1; i < L.length; i++) {
        const p0 = L[i - 1], p1 = L[i], dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy);
        if (len < .01) continue;
        const k = 1 - p1.age / .55, w = 2.4 + p1.age * 7;
        GL.push((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, p1.z - 2, w / .14, Math.atan2(dy, dx) - Math.PI / 2, tileSpark, vapour, .5 * k * k * p1.k, (len * 1.5) / (w / .14) * 1.06);
      }
    }
  }
  GL.end();   // contrails use the soft (normal) layer below; glows are drawn by F.glowAdd
  const GA = F.glowAdd; GA.begin();
  smokeT += dt;
  const puff = smokeT > .05; if (puff) smokeT = 0;
  const frame = frameNo;
  // 1) streaks and missile ribbons
  for (const b of G.bullets) {
    if (b.team !== 0 || b.dead) continue;
    const col = b.col && b.col[0] === '#' && b.col.length === 7 ? b.col : '#ffd23f';
    const X = wx(b.x), Y = wy(b.y), vx = b.vx, vy = -b.vy, sp = Math.hypot(vx, vy) || 1, ux = vx / sp, uy = vy / sp;
    const rot = Math.atan2(uy, ux) - Math.PI / 2;
    if (b.kind === 'homing') {
      let T = missileTrails.get(b.id);
      if (!T) { T = { pts: [], col }; missileTrails.set(b.id, T); }
      T.seen = frame; T.dead = 0;
      const tx = X - ux * 9, ty = Y - uy * 9, last = T.pts[T.pts.length - 1];
      if (!last || Math.hypot(tx - last.x, ty - last.y) > 3) { T.pts.push({ x: tx, y: ty }); if (T.pts.length > 20) T.pts.shift(); }
      if (puff && dt > 0) F.soft.add({ x: tx, y: ty, z: 6, vx: (Math.random() - .5) * 14, vy: -50 - Math.random() * 30, life: .55, max: .55, size: 2.6 + Math.random() * 1.6, c: colorOf('#c9ced9'), kind: 'smoke', tile: TILE.puff, drag: 1.5, a: .55 });
      GA.push(tx, ty, 9, 16, 0, TILE.glow, colorOf('#ffb35c'), .9);
      GA.push(X, Y, 8, 30, 0, TILE.glow, colorOf(col), .3);
    } else {
      const len = clamp(sp * .045, 14, b.kind === 'laser' ? 30 : 40);
      SQ.push(X - ux * (len / 2 + 5), Y - uy * (len / 2 + 5), 7, 48, rot, shotTile('streak', col), WHITE, .95, len / 48);
      GA.push(X, Y, 8, b.kind === 'laser' ? 34 : 26, 0, TILE.glow, colorOf(col), b.kind === 'laser' ? .22 : .3);
    }
  }
  // missile smoke ribbons (they linger and drift back for a moment after the missile is gone)
  for (const [id, T] of missileTrails) {
    if (T.seen !== frame) { T.dead += dt; if (T.dead > .35) { missileTrails.delete(id); continue; } }
    const pts = T.pts, n = pts.length;
    for (const q of pts) q.y -= 90 * curSpeed * dt;
    const fade = 1 - T.dead / .35, tile = shotTile('ribbon', T.col);
    for (let i = 1; i < n; i++) {
      const p0 = pts[i - 1], p1 = pts[i], dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy);
      if (len < .01) continue;
      const k = i / n, w = 34 + (1 - k) * 22;
      SQ.push((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, 6.5, w, Math.atan2(dy, dx) - Math.PI / 2, tile, WHITE, .9 * k * fade, (len + 2.5) / (w * .92));
    }
  }
  // 2) the shots themselves, on top
  for (const b of G.bullets) {
    if (b.team !== 0 || b.dead) continue;
    const col = b.col && b.col[0] === '#' && b.col.length === 7 ? b.col : '#ffd23f';
    const ang = Math.atan2(-b.vy, b.vx) - Math.PI / 2;
    const k = SHOT_KIND[b.kind] || 'pea';
    SQ.push(wx(b.x), wy(b.y), 8, k === 'laser' ? 52 : 48, isFinite(ang) ? ang : 0, shotTile(k, col), WHITE, 1, k === 'laser' ? 1.2 : 1);
  }
  SQ.end(); GA.end();
}

// =====================================================================================================
//  PUBLIC: effects
// =====================================================================================================
function ensureFx() {
  if (FX3) return FX3;
  FX3 = {
    soft: new Particles(1400, false), add: new Particles(900, true), debris: new Debris(260),
    glow: new Quads(600, partAtlas(), [4, 2], { order: 3 }),                       // contrails
    glowAdd: new Quads(1200, partAtlas(), [4, 2], { additive: true, order: 4 }),   // shot glows, missile flames
    shots: new Quads(2600, shotAtlas().tex, [SHOT_CELLS, SHOT_CELLS], { order: 5 }),
  };
  scene.add(FX3.soft.quads.mesh, FX3.add.quads.mesh, FX3.debris.mesh, FX3.glow.mesh, FX3.glowAdd.mesh, FX3.shots.mesh);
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
  if (curStage !== stageKey || !world) {
    curStage = stageKey; clearActors(); buildWorld(G.stage, (G.cfg && G.cfg.seed) || G.idx + 1);
    if (FX3) { FX3.soft.clear(); FX3.add.clear(); FX3.debris.clear(); }
    missileTrails.clear();
    prewarm();
  }
  frameNo++;
  const t = ctx.t, dt = ctx.paused ? 0 : ctx.dt;
  curSpeed = ctx.speed || 1;
  renderer.info.reset();
  previews(t);
  // camera: straight down at the field; the visible height (in game units) matches the 2D overlay
  const viewH = H / ctx.FS;
  camera.fov = 2 * Math.atan(viewH / 2 / DC) * 180 / Math.PI; camera.aspect = W / H;
  camera.position.set(ctx.shakeX || 0, -(ctx.shakeY || 0), DC);
  camera.updateProjectionMatrix();
  const pxScale = H * PR / (2 * Math.tan(camera.fov * Math.PI / 360));
  updateWorld(dt, t, ctx.speed || 1, { flash: ctx.flash || 0, pxScale, pr: PR });
  // lights: lightning / star burst flash (+ the distant lightning inside the storm clouds)
  const fl = Math.min(1, ctx.flash || 0);
  hemi.intensity = world.base.hemi * (1 + fl * 1.2 + world.scenery.flash * .8);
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
  drawShots(G, dt);
  renderer.setViewport(0, 0, W, H); renderer.setScissorTest(false);
  renderer.render(scene, camera);
  perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
  trackPerf(ctx.dt || 0);
  lastMainRender = performance.now();
  return true;
}
function clearActors() { for (const [key, a] of actors) removeActor(key, a); }

// Compile every shader the game can need before play starts (both graphics levels, hidden cloud decks,
// knocked-out ghosts, shields, drones, pickups, bosses, every effect layer), so nothing compiles mid-round.
function prewarm() {
  const t0 = performance.now();
  ensureFx();
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  const warm = new THREE.Group(); scene.add(warm);
  const tmp = [];
  const fakeP = { plane: 'sparrow', color: '#ff5d73', skin: 'plain', x: 300, y: 600 };
  const pa = makePlayerActor(fakeP); tmp.push(['p', pa]);
  pa.m.setGhost(true); pa.m.setGhost(false);
  const ghostTwin = makePlayerActor({ ...fakeP, plane: 'zippy' }); ghostTwin.m.setGhost(true); tmp.push(['p', ghostTwin]);
  pa.root.traverse(o => { o.visible = true; });
  warm.add(PL.warmObjects());
  for (const kind of ['coin', 'gem', 'power']) tmp.push(['k', makePickupActor({ kind, x: 300, y: 300 })]);
  tmp.push(['e', makeEnemyActor({ id: 1, look: 'cloud', color: '#ffffff', def: { look: 'cloud', color: '#ffffff' } })]);
  tmp.push(['e', makeEnemyActor({ id: 2, look: 'emoji', emoji: '👾', def: { look: 'emoji' } })]);
  const bm = A.makeBoss('bossZap', '#ffd23f'); warm.add(bm.group);
  const bm2 = A.makeBoss('bossMech', '#7c879b'); warm.add(bm2.group);
  try { renderer.compile(scene, camera); } catch (e) { console.warn('Sky Squad: prewarm', e); }
  hidden.forEach(o => { o.visible = false; });
  tmp.forEach(([k, a], i) => removeActor('warm' + i, a));
  scene.remove(warm);
  warm.traverse(o => { if (o.userData.dispose) o.userData.dispose(); });
  [bm, bm2].forEach(b => b.group.traverse(o => { if (o.material && o.material !== b.mat) o.material.dispose(); }));
  bm.mat.dispose(); bm2.mat.dispose();
  perf.warm = Math.round(performance.now() - t0);
}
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
  sc.add(new THREE.HemisphereLight(0xdfe9ff, 0x4a5068, 1.3));
  const d = new THREE.DirectionalLight(0xfff4e6, 3.2); d.position.set(-1, 1.6, 2); sc.add(d);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 1.4); rim.position.set(1.5, -1, .6); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 6000);
  PV = { sc, cam, cache: new Map() };
  return PV;
}
function pvPlane(spec) {
  const key = 'p|' + spec.shape + spec.color + spec.skin;
  return pvObj(key, () => { const m = PL.makeAircraft(spec.shape, spec.color, spec.skin, { ghost: false }); return { root: m.group, m }; });
}
function pvObj(key, make) {
  const P = pvScene();
  let o = P.cache.get(key);
  if (!o) {
    o = make(); P.cache.set(key, o);
    if (P.cache.size > 40) {
      const k0 = P.cache.keys().next().value, old = P.cache.get(k0);
      if (old.m && old.m.dispose && old.m.setGhost) old.m.dispose(); else old.root.traverse(x => { if (x.material) x.material.dispose(); });
      P.cache.delete(k0);
    }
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
  m.tilt.rotation.y = spec.spin ? Math.sin(t * 1.3) * .3 : .22;
  m.update(t, 0, .8);
  if (m.prop) m.prop.rotation.y = t * 30;
  snap(target, m.group, 172);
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
  quality: () => ({ pref: qPref, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris, warm: perf.warm }),
  setQuality,
  stats: () => ({ pref: qPref, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris, warm: perf.warm, actors: actors.size, particles: FX3 ? FX3.soft.list.length + FX3.add.list.length : 0, debris: FX3 ? FX3.debris.list.length : 0, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
  WORLDS,
  _dbg: { THREE, PL, pv: () => pvScene(), get renderer() { return renderer; }, get scene() { return scene; } },
};
window.Sky3D.init();
window.dispatchEvent(new Event('sky3d'));
