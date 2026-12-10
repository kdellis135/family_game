/*
 * Rainbow Rally: the 3D world (Three.js). Draws what game.js simulates; it never changes the race.
 *
 *   world (x, y) in track-data / game.js   →   three.js (x, height, y)        a car is ~44 long
 *   A car heading `a` (radians) faces (cos a, sin a); its model faces +X, so model.rotation.y = -a.
 *
 * One WebGLRenderer draws every player's view (split screen = viewport + scissor per view).
 * The same renderer also makes the garage previews and track pictures on the setup screen
 * (render into a corner of the big canvas, then copy that corner into a small 2D canvas).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp, TAU, wrapAng, rng, hashStr, buildTrack, sampleAt, locate } from './track.js';
import * as K from './kart3d.js';

const D = window.RACE_DATA, T = D.tuning, V = T.view, BM = T.boostMeter;
const ASSET_DIR = 'assets/models/';
const col = hex => new THREE.Color(hex);

// ------------------------------------------------------------------ quality
// Two levels, picked by the player (never changed behind their back). Both use the same shaders and
// models, so switching only touches cheap knobs: render resolution, how many little details are drawn,
// the particle budget and how close a car must be to get its detailed model. The sun's shadows are drawn
// once per race (they never move), so both levels share the same shadow map: re-making it on a switch
// cost far more time than it saved.
const QUALITY = {
  high:   { pixels: 2.6e6, maxPR: 2, shadows: 2048, detail: 1,   particles: 1,  aniso: 8, lod: 640, glow: 1 },
  medium: { pixels: 1.2e6, maxPR: 1, shadows: 2048, detail: .4,  particles: .6, aniso: 4, lod: 230, glow: .8 },
};
const QKEY = 'rainbowRally.quality.v1';
// older saves: 'auto' / 'high' → High, 'low' / 'medium' → Medium
const qClean = v => v === 'low' || v === 'medium' ? 'medium' : 'high';
let qLevel = qClean(localStorage.getItem(QKEY));
const perf = { frames: 0, time: 0, fps: 60, calls: 0, tris: 0, switchMs: 0 };

let renderer = null, canvas = null, W = 1, H = 1;
let assets = null, assetsReady = null;
export const isReady = () => !!assets;

export function init(canvasEl) {
  canvas = canvasEl;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  } catch (e) { console.warn('Rainbow Rally: no WebGL', e); return false; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  renderer.setScissorTest(true);
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  resize();
  window.addEventListener('resize', resize);
  assetsReady = loadAssets();
  return true;
}
export const whenReady = () => assetsReady;

function Q() { return QUALITY[qLevel]; }
export function quality() { return { pref: qLevel, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris, switchMs: perf.switchMs }; }
// returns how long the switch took (ms); the next frame draws with the new settings
export function setQuality(pref) {
  const t0 = performance.now();
  qLevel = qClean(pref);
  try { localStorage.setItem(QKEY, qLevel); } catch (e) { /* ignore */ }
  applyQuality();
  perf.switchMs = Math.round(performance.now() - t0);
  return perf.switchMs;
}
function applyQuality() {
  if (!renderer) return;
  resize();
  const q = Q();
  // the shadow map is only resized (no shader changes): it is re-made on the next frame
  if (race && race.sun && race.sun.shadow.mapSize.x !== q.shadows) {
    race.sun.shadow.mapSize.set(q.shadows, q.shadows);
    if (race.sun.shadow.map) { race.sun.shadow.map.dispose(); race.sun.shadow.map = null; }
    renderer.shadowMap.needsUpdate = true;
  }
  if (race) race.detail.forEach(m => { m.count = Math.round(m.userData.full * q.detail); });
  K.setLodDistance(q.lod);
  if (race) { race.lodNow = -1; race.karts.forEach(k => k.setLod(q.lod)); }
}
function resize() {
  if (!renderer) return;
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);
  const q = Q(), dpr = window.devicePixelRatio || 1;
  const pr = Math.max(.5, Math.min(q.maxPR, dpr, Math.sqrt(q.pixels / (W * H))));
  renderer.setPixelRatio(pr);
  renderer.setSize(W, H, false);
}
// frame rate, for the stats only (the graphics level is never changed automatically)
function trackPerf(dtReal) {
  perf.frames++; perf.time += dtReal;
  if (perf.time < 2) return;
  perf.fps = perf.frames / perf.time; perf.frames = 0; perf.time = 0;
}

// ------------------------------------------------------------------ textures
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = o.wrapS || THREE.ClampToEdgeWrapping; t.wrapT = o.wrapT || THREE.ClampToEdgeWrapping;
  if (o.nearest) t.magFilter = THREE.NearestFilter;
  t.anisotropy = o.aniso ? Math.min(o.aniso, renderer.capabilities.getMaxAnisotropy()) : 1;
  return t;
}
const radial = (stops) => canvasTex(128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
let TEX = null;
function sharedTextures() {
  if (TEX) return TEX;
  TEX = {
    blob: radial([[0, 'rgba(0,0,0,.55)'], [.55, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']]),
    glow: radial([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]),
    soft: radial([[0, 'rgba(255,255,255,1)'], [.5, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]),
    detail: canvasTex(128, 128, (g) => {
      const r = rng(7); g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 900; i++) { const v = 170 + r() * 85 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(r() * 128, r() * 128, 1 + r() * 5, 0, TAU); g.fill(); }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, data: true }),
    chevron: canvasTex(64, 128, (g) => {
      g.fillStyle = '#ff9d1c'; g.fillRect(0, 0, 64, 128);
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (let k = 0; k < 2; k++) {
        const y = 20 + k * 64;
        g.beginPath(); g.moveTo(10, y + 30); g.lineTo(32, y + 6); g.lineTo(54, y + 30);
        g.strokeStyle = '#7a3a00'; g.lineWidth = 14; g.stroke(); g.strokeStyle = '#fffbe8'; g.lineWidth = 8; g.stroke();
      }
    }, { wrapT: THREE.RepeatWrapping }),
    padFrame: canvasTex(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      g.fillStyle = '#2a1606'; rr(g, 2, 2, 124, 124, 22); g.fill();
      g.fillStyle = '#ffd34d'; rr(g, 10, 10, 108, 108, 16); g.fill();
      g.clearRect(18, 18, 92, 92);
    }),
    ring: canvasTex(128, 128, (g) => {
      g.lineWidth = 12; g.strokeStyle = '#1b1530'; g.beginPath(); g.arc(64, 64, 52, 0, TAU); g.stroke();
      g.lineWidth = 7; g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 52, 0, TAU); g.stroke();
    }),
    cloud: canvasTex(256, 128, (g) => {
      const blob = (x, y, r) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.6, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
      blob(70, 78, 44); blob(118, 58, 54); blob(168, 74, 46); blob(205, 86, 32); blob(40, 90, 28);
    }),
    checker: canvasTex(64, 64, (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#15161d' : '#ffffff'; g.fillRect(x * 8, y * 8, 8, 8); } }, { nearest: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
  };
  return TEX;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

// ------------------------------------------------------------------ assets (Kenney models for the world, see assets/CREDITS.txt; the cars are built in cars3d.js)
async function loadAssets() {
  const loader = new GLTFLoader();
  const load = name => loader.loadAsync(ASSET_DIR + name + '.glb').then(g => {
    const map = {};
    g.scene.children.forEach(n => { map[n.name] = n; });
    return map;
  });
  const [props, scenery] = await Promise.all([load('props'), load('scenery')]);
  const matVC = new THREE.MeshLambertMaterial({ vertexColors: true });
  sharedTextures();
  K.setup({ renderer, Q, textures: TEX });
  K.setLodDistance(Q().lod);
  assets = { props, scenery, matVC };
  return assets;
}
const geomOf = (lib, name) => { const n = assets[lib][name]; return n ? n.geometry : null; };

const vehicleOf = id => D.vehicles.find(x => x.id === id) || D.vehicles[0];


// ------------------------------------------------------------------ track world (static)
function stripGeometry(tr, from, to, y0, y1, vScale, filter) {
  // a ribbon along the centre line between lateral offsets `from` and `to` (+ = right side)
  const pos = [], uv = [], idx = [];
  let dist = 0, runStart = -1;
  const N = tr.N;
  for (let k = 0; k <= N; k++) {
    const i = k % N;
    if (k > 0) dist += tr.sp;
    const ok = !filter || filter(i);
    if (!ok) { runStart = -1; continue; }
    const nx = -tr.TY[i], ny = tr.TX[i];
    const vi = pos.length / 3;
    pos.push(tr.X[i] + nx * from, y0, tr.Y[i] + ny * from, tr.X[i] + nx * to, y1, tr.Y[i] + ny * to);
    uv.push(0, dist / vScale, 1, dist / vScale);
    if (runStart >= 0) idx.push(vi - 2, vi - 1, vi, vi - 1, vi + 1, vi);   // counter-clockwise seen from above
    runStart = vi;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// a rounded candy rail along one side; skips bits that would stand on another part of the road
function railGeometry(tr, side, valid) {
  const prof = [[0, 0], [0, 15], [3, 20], [8, 21], [12, 17], [12, 0]];   // [outward, up]
  const pos = [], uv = [], idx = [];
  let dist = 0, prev = false;
  const off0 = side * (tr.wall + 2);
  for (let k = 0; k <= tr.N; k++) {
    const i = k % tr.N; if (k > 0) dist += tr.sp;
    if (!valid[i]) { prev = false; continue; }
    const nx = -tr.TY[i] * side, ny = tr.TX[i] * side;
    const bx = tr.X[i] + (-tr.TY[i]) * off0, by = tr.Y[i] + tr.TX[i] * off0;
    const vi = pos.length / 3;
    prof.forEach(([o, h], j) => { pos.push(bx + nx * o, h, by + ny * o); uv.push(j / (prof.length - 1), dist / 90); });
    if (prev) for (let j = 0; j < prof.length - 1; j++) {
      const a = vi - prof.length + j, b = vi + j;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    prev = true;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function roadTexture(C) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = C.road; g.fillRect(0, 0, w, h);
    const r = rng(3);
    for (let i = 0; i < 1400; i++) { g.fillStyle = r() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
    g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(w * .26, 0, w * .1, h); g.fillRect(w * .64, 0, w * .1, h);
    g.fillStyle = C.edge || '#ffffff'; g.fillRect(4, 0, 6, h); g.fillRect(w - 10, 0, 6, h);
    g.globalAlpha = .85; g.fillStyle = C.centerLine; g.fillRect(w / 2 - 2.5, 0, 5, h * .45); g.globalAlpha = 1;
  }, { wrapT: THREE.RepeatWrapping, aniso: Q().aniso });
}
function stripeTexture(a, b, o = {}) {
  return canvasTex(8, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 8, 32); g.fillStyle = b; g.fillRect(0, 32, 8, 32); if (o.top) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(3, 0, 2, 64); } }, { wrapT: THREE.RepeatWrapping, nearest: true, aniso: 4 });
}
function groundTexture(tr, box) {
  const def = tr.def, C = def.colors, S = 1024;
  return canvasTex(S, S, (g) => {
    g.fillStyle = C.ground; g.fillRect(0, 0, S, S);
    g.save(); g.scale(S / box.w, S / box.h); g.translate(-box.x, -box.y);
    const r = rng(hashStr(def.id)), w = tr.maxX - tr.minX, h = tr.maxY - tr.minY;
    (def.blobs || []).forEach(b => {
      g.fillStyle = b.color;
      for (let k = 0; k < b.count; k++) {
        const cx = tr.minX + r() * w, cy = tr.minY + r() * h, rad = b.min + r() * (b.max - b.min);
        g.beginPath();
        for (let m = 0; m < 5; m++) g.ellipse(cx + (r() - .5) * rad, cy + (r() - .5) * rad * .6, rad * (.5 + r() * .4), rad * (.35 + r() * .3), r() * 3, 0, TAU);
        g.fill();
      }
    });
    // sprinkles: little specks of colour all over the ground
    const sp = def.sprinkles;
    if (sp && sp.colors && sp.colors.length) {
      g.globalAlpha = .7;
      for (let k = 0; k < (sp.count || 200) * 3; k++) {
        g.fillStyle = sp.colors[k % sp.colors.length];
        g.beginPath(); g.arc(box.x + r() * box.w, box.y + r() * box.h, (sp.size || 3) * (2 + r() * 2), 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    }
    // a soft darker band under the road edges, so the road sits in the ground
    g.lineJoin = 'round'; g.beginPath();
    for (let i = 0; i < tr.N; i += 2) i ? g.lineTo(tr.X[i], tr.Y[i]) : g.moveTo(tr.X[i], tr.Y[i]);
    g.closePath(); g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = (tr.wall + 40) * 2; g.stroke();
    g.restore();
  }, { aniso: 4 });
}

// shared materials for one track
function trackMaterials(def) {
  const C = def.colors, glow = !!C.glow;
  const tx = sharedTextures();
  const road = new THREE.MeshLambertMaterial({ map: roadTexture(C) });
  if (glow) { road.emissive = col('#ffffff'); road.emissiveMap = road.map; road.emissiveIntensity = .18; }
  const kerb = new THREE.MeshLambertMaterial({ map: stripeTexture(C.curbA, C.curbB) });
  const shoulder = new THREE.MeshLambertMaterial({ color: C.shoulder, map: tx.detail });
  const rail = new THREE.MeshPhongMaterial({ map: stripeTexture(C.wall, mixHex(C.wall, '#ffffff', .75)), shininess: 40, specular: 0x222222, side: THREE.DoubleSide });
  if (glow) { rail.emissive = col(C.wall); rail.emissiveIntensity = .55; }
  return { road, kerb, shoulder, rail };
}
function mixHex(a, b, t) { return '#' + col(a).lerp(col(b), t).getHexString(); }

// scatter decorations around the track (deterministic, so every computer sees the same world)
function scatter(tr, list, count, near, far, rand, minGap = 40) {
  const out = [];
  const w = tr.maxX - tr.minX, h = tr.maxY - tr.minY;
  for (let tries = 0; out.length < count && tries < count * 25; tries++) {
    const name = list[Math.floor(rand() * list.length)], geo = geomOf('scenery', name) || geomOf('props', name);
    if (!geo) continue;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const sc = .8 + rand() * .45;
    const rad = Math.min(geo.boundingSphere.radius * sc * .6, 90);
    let x, y;
    if (far) { const a = rand() * TAU, cx = (tr.minX + tr.maxX) / 2, cy = (tr.minY + tr.maxY) / 2, R = Math.hypot(w, h) * (.45 + rand() * .45); x = cx + Math.cos(a) * R; y = cy + Math.sin(a) * R; }
    else { x = tr.minX + rand() * w; y = tr.minY + rand() * h; }
    const d = locate(tr, x, y).d;
    if (d < tr.wall + near + rad) continue;
    if (!far && d > tr.wall + 900) continue;
    if (out.some(o => Math.hypot(o.x - x, o.y - y) < (o.rad + rad) * .8 + minGap * .2)) continue;
    out.push({ name, x, y, s: sc, rot: rand() * TAU, rad });
  }
  return out;
}
// vertex-coloured material that pulls every colour part of the way towards one tint (keeps light and shade)
function tintedMaterial(hex) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const t = col(hex);
  m.onBeforeCompile = sh => {
    sh.uniforms.tint = { value: new THREE.Vector3(t.r, t.g, t.b) };
    sh.fragmentShader = 'uniform vec3 tint;\n' + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n float lum = dot(diffuseColor.rgb, vec3(.3, .55, .15));\n diffuseColor.rgb = mix(diffuseColor.rgb, tint * lum * 2.2, .6);');
  };
  m.customProgramCacheKey = () => 'tint';
  return m;
}
function instanced(lib, name, items, mat, o = {}) {
  const geo = geomOf(lib, name); if (!geo || !items.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(0, it.rot, 0); q.setFromEuler(e); s.setScalar(it.s); p.set(it.x, it.y0 || 0, it.y);
    M.compose(p, q, s); m.setMatrixAt(i, M);
  });
  m.castShadow = !!o.cast; m.receiveShadow = !!o.receive;
  m.computeBoundingSphere();
  return m;
}

// everything that never moves: ground, road, kerbs, rails, start gate, scenery, sky
function buildStatic(def, o = {}) {
  const tr = o.tr || buildTrack(def), C = def.colors, glow = !!C.glow, q = Q();
  const g = new THREE.Group(), disposables = [];
  const keep = x => { disposables.push(x); return x; };
  const mats = trackMaterials(def); Object.values(mats).forEach(m => { keep(m); if (m.map) keep(m.map); });
  const cx = (tr.minX + tr.maxX) / 2, cy = (tr.minY + tr.maxY) / 2, span = Math.hypot(tr.maxX - tr.minX, tr.maxY - tr.minY);
  const horizonR = span * .5 + 2600;

  // ground: a big disc, painted near the track
  const box = { x: tr.minX - 600, y: tr.minY - 600, w: tr.maxX - tr.minX + 1200, h: tr.maxY - tr.minY + 1200 };
  const gtex = keep(groundTexture(tr, box));
  const groundMat = keep(new THREE.MeshLambertMaterial({ map: gtex }));
  const detailRepeat = 1 / 70;
  groundMat.onBeforeCompile = sh => {
    sh.uniforms.detailMap = { value: sharedTextures().detail };
    sh.fragmentShader = 'uniform sampler2D detailMap;\nvarying vec2 vWorldXZ;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(.8, 1.08, texture2D(detailMap, vWorldXZ).r);');
    sh.vertexShader = 'varying vec2 vWorldXZ;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n vWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz * ${detailRepeat.toFixed(5)};`);
  };
  const groundGeo = keep(new THREE.CircleGeometry(horizonR + 600, 72));
  groundGeo.rotateX(-Math.PI / 2); groundGeo.translate(cx, 0, cy);
  { // uv from world position over the painted box
    const p = groundGeo.attributes.position, uv = groundGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - box.x) / box.w, 1 - (p.getZ(i) - box.y) / box.h);
  }
  gtex.flipY = true;
  const ground = new THREE.Mesh(groundGeo, groundMat); ground.receiveShadow = true; g.add(ground);

  // road + shoulders + kerbs (corners only) + rails
  const roadM = new THREE.Mesh(keep(stripGeometry(tr, -tr.hw, tr.hw, 1.2, 1.2, 160)), mats.road); roadM.receiveShadow = true; g.add(roadM);
  const KW = 15;
  const curv = new Float32Array(tr.N);
  for (let i = 0; i < tr.N; i++) {
    const a = (i - 4 + tr.N) % tr.N, b = (i + 4) % tr.N;
    curv[i] = wrapAng(Math.atan2(tr.TY[b], tr.TX[b]) - Math.atan2(tr.TY[a], tr.TX[a])) / (8 * tr.sp);
  }
  const corner = new Uint8Array(tr.N);
  for (let i = 0; i < tr.N; i++) if (Math.abs(curv[i]) > 1 / 520) for (let k = -5; k <= 5; k++) corner[(i + k + tr.N) % tr.N] = 1;
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(keep(stripGeometry(tr, side < 0 ? -tr.wall - 6 : tr.hw, side < 0 ? -tr.hw : tr.wall + 6, .7, .7, 200)), mats.shoulder);
    sh.receiveShadow = true; g.add(sh);
    const kb = new THREE.Mesh(keep(stripGeometry(tr, side < 0 ? -tr.hw - KW : tr.hw, side < 0 ? -tr.hw : tr.hw + KW, side < 0 ? 2.2 : 1.4, side < 0 ? 1.4 : 2.2, 60, i => corner[i])), mats.kerb);
    kb.receiveShadow = true; g.add(kb);
    const valid = new Uint8Array(tr.N);
    for (let i = 0; i < tr.N; i++) {
      const off = side * (tr.wall + 8), x = tr.X[i] - tr.TY[i] * off, y = tr.Y[i] + tr.TX[i] * off;
      valid[i] = locate(tr, x, y).d >= tr.wall - 1 ? 1 : 0;
    }
    const rail = new THREE.Mesh(keep(railGeometry(tr, side, valid)), mats.rail); rail.castShadow = true; rail.receiveShadow = true; g.add(rail);
  }

  // start line: checkered band, finish arch, two flags
  const s0 = sampleAt(tr, 0), ang = Math.atan2(s0.ty, s0.tx);
  const chk = new THREE.Mesh(keep(new THREE.PlaneGeometry(36, tr.hw * 2)), keep(new THREE.MeshLambertMaterial({ map: sharedTextures().checker })));
  chk.material.map = sharedTextures().checker.clone(); chk.material.map.repeat.set(1.5, tr.hw * 2 / 24); chk.material.map.needsUpdate = true; keep(chk.material.map);
  chk.rotation.set(-Math.PI / 2, 0, -ang); chk.position.set(s0.x, 1.6, s0.y); g.add(chk);
  const archGeo = geomOf('props', 'finish-arch');
  if (archGeo) {
    archGeo.computeBoundingBox(); const bb = archGeo.boundingBox, aw = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    const arch = new THREE.Mesh(archGeo, assets.matVC);
    const wide = (bb.max.x - bb.min.x) >= (bb.max.z - bb.min.z);
    arch.scale.setScalar((tr.wall * 2 + 40) / aw);
    arch.rotation.y = wide ? Math.atan2(s0.tx, s0.ty) : -ang;
    arch.position.set(s0.x, 0, s0.y); arch.castShadow = true; g.add(arch);
  }
  const flagTex = sharedTextures().checker;
  [-1, 1].forEach(side => {
    const off = side * (tr.wall + 34), x = s0.x - s0.ty * off, y = s0.y + s0.tx * off;
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.6, 1.6, 120, 6)), keep(new THREE.MeshLambertMaterial({ color: '#e8ecf6' })));
    pole.position.set(x, 60, y); pole.castShadow = true; g.add(pole);
    const fg = keep(new THREE.PlaneGeometry(46, 30, 6, 1));
    const fp = fg.attributes.position; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin((fp.getX(i) + 23) / 46 * Math.PI * 1.5) * 4);
    fg.computeVertexNormals(); fg.translate(23, 0, 0);
    const flag = new THREE.Mesh(fg, keep(new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide })));
    flag.position.set(x, 104, y); flag.rotation.y = -ang + Math.PI; g.add(flag);
  });

  // scenery: near the road (decor) and far away towards the hills
  const decoMat = C.decorTint ? keep(tintedMaterial(C.decorTint)) : assets.matVC;
  const rand = rng(hashStr(def.id) + 7);
  const decor = scatter(tr, def.decor || [], def.decorCount || 100, 70, false, rand);
  const far = o.picture ? [] : scatter(tr, (def.decor || []).filter(n => { const ge = geomOf('scenery', n); if (!ge) return false; if (!ge.boundingBox) ge.computeBoundingBox(); return ge.boundingBox.max.y > 70; }), Math.round((def.decorCount || 100) * .7), 400, true, rand, 120);
  const detailList = def.detail || [];
  const details = detailList.length && !o.picture ? scatter(tr, detailList, Math.round(260), 8, false, rand, 0) : [];
  const groups = {};
  [...decor, ...far].forEach(it => (groups[it.name] || (groups[it.name] = [])).push(it));
  const scen = [];
  for (const name in groups) {
    const lib = assets.scenery[name] ? 'scenery' : 'props';
    const m = instanced(lib, name, groups[name], decoMat, { cast: true, receive: false });
    if (m) { m.scale.setScalar(def.decorScale || 1); g.add(m); scen.push(m); }
  }
  const detailMeshes = [];
  const dg = {}; details.forEach(it => (dg[it.name] || (dg[it.name] = [])).push(it));
  for (const name in dg) {
    const lib = assets.scenery[name] ? 'scenery' : 'props';
    const m = instanced(lib, name, dg[name], decoMat);
    if (m) { m.userData.full = m.count; m.count = Math.round(m.count * q.detail); g.add(m); detailMeshes.push(m); }
  }
  // cones on the outside of the sharpest corners
  const cones = [];
  for (let i = 0; i < tr.N; i += 3) {
    if (Math.abs(curv[i]) < 1 / 330 || i % 9) continue;
    const side = -Math.sign(curv[i]), off = side * (tr.wall + 26), x = tr.X[i] - tr.TY[i] * off, y = tr.Y[i] + tr.TX[i] * off;
    if (locate(tr, x, y).d < tr.wall + 10) continue;
    cones.push({ x, y, s: 1, rot: rand() * TAU });
  }
  const coneMesh = instanced('props', 'cone', cones, assets.matVC, { cast: true }); if (coneMesh) g.add(coneMesh);

  // sky dome, far hills, clouds or stars
  const sky = buildSky(def, cx, cy, horizonR, keep);
  g.add(sky.group);

  return { group: g, tr, disposables, detail: detailMeshes, sky, center: new THREE.Vector3(cx, 0, cy), span, horizonR };
}

function buildSky(def, cx, cy, R, keep) {
  const C = def.colors, group = new THREE.Group();
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 32, 16)), keep(new THREE.ShaderMaterial({
    uniforms: { top: { value: col(C.sky) }, mid: { value: col(C.haze || C.sky) }, glow: { value: col(C.stars ? '#3b2d7a' : '#fff6e0') } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 glow; varying vec3 vP;
      void main(){ float h = clamp(vP.y, -1., 1.); vec3 c = mix(mid, top, smoothstep(0.0, 0.55, h));
        c = mix(c, glow, (1.0 - smoothstep(0.0, 0.12, abs(h))) * 0.22);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  })));
  dome.renderOrder = -10; dome.frustumCulled = false; dome.scale.setScalar(8000);
  dome.userData.follow = true;
  group.add(dome);
  const r = rng(hashStr(def.id) + 11);
  // far hills: one ring, coloured from the hills colour (bottom) to haze (top) and never fogged
  if (!C.stars) {
    const segs = 160, pos = [], cols = [], idx = [];
    const hill = col(C.hills || C.ground), haze = col(C.haze || C.sky);
    for (let ring = 0; ring < 2; ring++) {
      const RR = R + ring * 900, amp = ring ? 700 : 420, base = pos.length / 3;
      const cTop = hill.clone().lerp(haze, ring ? .55 : .28), cBot = hill.clone().lerp(haze, ring ? .7 : .45);
      const ph = r() * 10;
      for (let i = 0; i <= segs; i++) {
        const a = i / segs * TAU;
        const hgt = amp * (.35 + .3 * Math.sin(a * 3 + ph) + .2 * Math.sin(a * 7 + ph * 2) + .1 * Math.sin(a * 17 + ph));
        const x = cx + Math.cos(a) * RR, z = cy + Math.sin(a) * RR;
        pos.push(x, -30, z, x, Math.max(60, hgt), z);
        cols.push(cBot.r, cBot.g, cBot.b, cTop.r, cTop.g, cTop.b);
        if (i < segs) { const v = base + i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      }
    }
    const hg = keep(new THREE.BufferGeometry());
    hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); hg.setIndex(idx);
    const hills = new THREE.Mesh(hg, keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
    hills.renderOrder = -5; group.add(hills);
    // clouds: soft quads on a ring, all in one mesh
    const cpos = [], cuv = [], cidx = [];
    for (let k = 0; k < 16; k++) {
      const a = r() * TAU, RR = R + 500 + r() * 900, y = 700 + r() * 900, w = 700 + r() * 700, h = w * .42;
      const x = cx + Math.cos(a) * RR, z = cy + Math.sin(a) * RR, tx = -Math.sin(a), tz = Math.cos(a), b = cpos.length / 3;
      cpos.push(x - tx * w / 2, y - h / 2, z - tz * w / 2, x + tx * w / 2, y - h / 2, z + tz * w / 2, x + tx * w / 2, y + h / 2, z + tz * w / 2, x - tx * w / 2, y + h / 2, z - tz * w / 2);
      cuv.push(0, 0, 1, 0, 1, 1, 0, 1); cidx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const cg = keep(new THREE.BufferGeometry());
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2)); cg.setIndex(cidx);
    const clouds = new THREE.Mesh(cg, keep(new THREE.MeshBasicMaterial({ map: sharedTextures().cloud, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, opacity: .9 })));
    clouds.renderOrder = -4; group.add(clouds);
  } else {
    // stars + a few planets
    const sp = [], sc = [];
    for (let i = 0; i < 1400; i++) {
      const u = r() * 2 - 1, a = r() * TAU, el = Math.abs(u) * .95 + .02, rad = Math.sqrt(1 - el * el);
      sp.push(Math.cos(a) * rad * 7000, el * 7000, Math.sin(a) * rad * 7000);
      const c = col(['#ffffff', '#ffe9b0', '#b9d4ff', '#ffc9f2'][i % 4]).multiplyScalar(.6 + r() * .4); sc.push(c.r, c.g, c.b);
    }
    const sg = keep(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    const stars = new THREE.Points(sg, keep(new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })));
    stars.userData.follow = true; stars.renderOrder = -9; stars.frustumCulled = false; group.add(stars);
    const planet = (x, y, z, rad, c1, c2, ring) => {
      const pg = keep(new THREE.SphereGeometry(rad, 32, 20)), pc = [], p = pg.attributes.position;
      const a = col(c1), b = col(c2), L = new THREE.Vector3(-.6, .5, .6).normalize(), n = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { n.set(p.getX(i), p.getY(i), p.getZ(i)).normalize(); const k = clamp(n.dot(L) * .6 + .45, 0, 1); const band = .5 + .5 * Math.sin(n.y * 9); const cc = a.clone().lerp(b, band * .5).multiplyScalar(.25 + k * .9); pc.push(cc.r, cc.g, cc.b); }
      pg.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
      const m = new THREE.Mesh(pg, keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
      m.position.set(cx + x, y, cy + z); group.add(m);
      if (ring) {
        const rgeo = keep(new THREE.RingGeometry(rad * 1.35, rad * 2, 48));
        const rm = new THREE.Mesh(rgeo, keep(new THREE.MeshBasicMaterial({ color: ring, transparent: true, opacity: .55, side: THREE.DoubleSide, fog: false })));
        rm.rotation.x = -Math.PI / 2.6; m.add(rm);
      }
    };
    planet(R * .9, 1500, -R * .7, 520, '#ff9a6b', '#ffd08a', '#ffd6a8');
    planet(-R * 1.1, 900, R * .5, 300, '#6fb7ff', '#a1ffd6');
    planet(R * .2, 2300, R * 1.2, 220, '#c78bff', '#ff8ad8', '#e5c4ff');
  }
  return { group, dome };
}

// ------------------------------------------------------------------ particles (one additive + one soft system)
function makeParticles(max, additive) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), colr = new Float32Array(max * 4), size = new Float32Array(max);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('pcolor', new THREE.BufferAttribute(colr, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: additive ? sharedTextures().glow : sharedTextures().soft }, scale: { value: 400 } },
    vertexShader: `attribute float size; attribute vec4 pcolor; varying vec4 vC; uniform float scale;
      void main(){ vC = pcolor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; varying vec4 vC;
      void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = additive ? 5 : 4;
  pts.onBeforeRender = (r, s, cam) => { mat.uniforms.scale.value = cam.userData.pxScale || 400; };
  return { pts, max, n: 0, list: [] };
}
const tmpColor = new THREE.Color();
function addParticle(sys, p) {
  if (sys.list.length >= sys.max * Q().particles) return;
  tmpColor.set(p.color); p.r = tmpColor.r; p.g = tmpColor.g; p.b = tmpColor.b;
  sys.list.push(p);
}
function stepParticles(sys, dt) {
  const L = sys.list, damp = Math.exp(-3 * dt);
  for (let i = L.length - 1; i >= 0; i--) {
    const p = L[i]; p.life -= dt;
    if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z = Math.max(0, p.z + p.vz * dt);
    if (p.grav) p.vz -= 320 * dt; if (p.rise) p.vz = p.rise;
    p.vx *= damp; p.vy *= damp;
  }
  const g = sys.pts.geometry, P = g.attributes.position.array, Cc = g.attributes.pcolor.array, S = g.attributes.size.array;
  const n = Math.min(L.length, sys.max);
  for (let i = 0; i < n; i++) {
    const p = L[i], k = p.life / p.max;
    P[i * 3] = p.x; P[i * 3 + 1] = p.z; P[i * 3 + 2] = p.y;
    Cc[i * 4] = p.r; Cc[i * 4 + 1] = p.g; Cc[i * 4 + 2] = p.b; Cc[i * 4 + 3] = p.puff ? k * .55 : Math.min(1, k * 1.6);
    S[i] = p.size * (p.puff ? 2.2 - k * 1.2 : .5 + k * .7);
  }
  g.setDrawRange(0, n);
  g.attributes.position.needsUpdate = g.attributes.pcolor.needsUpdate = g.attributes.size.needsUpdate = true;
}

// ------------------------------------------------------------------ the race scene
let race = null;     // { scene, R, static, karts:Map, ... }
let staticCache = null;
const cams = [];
const camState = {};

export function buildRace(R) {
  if (!assets) return false;
  clearRace();
  const def = R.def, C = def.colors;
  const scene = new THREE.Scene();
  let st = staticCache && staticCache.def === def ? staticCache.st : null;
  if (!st) { if (staticCache) disposeStatic(staticCache.st); st = buildStatic(def, { tr: R.track }); staticCache = { def, st }; }
  scene.add(st.group);
  scene.fog = new THREE.Fog(col(C.haze || C.sky), V.fogNear, V.fogFar);
  // lights
  const hemi = new THREE.HemisphereLight(col(C.stars ? '#9fa8ff' : '#f2f7ff'), col(C.stars ? '#2a2058' : mixHex(C.ground, '#556070', .5)), C.stars ? 1.9 : 1.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(col(C.stars ? '#d9d2ff' : '#fff1d6'), C.stars ? 1.9 : 2.3);
  const tr = R.track, cx = (tr.minX + tr.maxX) / 2, cy = (tr.minY + tr.maxY) / 2, ext = Math.max(tr.maxX - tr.minX, tr.maxY - tr.minY) / 2 + 300;
  sun.position.set(cx - 900, 1800, cy - 1300); sun.target.position.set(cx, 0, cy);
  sun.castShadow = true;
  const q = Q();
  sun.shadow.mapSize.set(q.shadows, q.shadows);
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 200, far: 4200 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 2; sun.shadow.radius = 3;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.needsUpdate = true;

  // pickups
  const tx = sharedTextures();
  const pk = R.track.pickups;
  const items = pk.filter(p => p.type === 'item'), coins = pk.filter(p => p.type === 'coin');
  const boxMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x666666, emissive: col('#4b2aa8'), emissiveIntensity: .35 });
  const boxes = new THREE.InstancedMesh(geomOf('props', 'item-box'), boxMat, Math.max(1, items.length)); boxes.count = items.length; boxes.frustumCulled = false;
  const coinMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 120, specular: 0xffe7a0, emissive: col('#ffb000'), emissiveIntensity: .28 });
  const coinMesh = new THREE.InstancedMesh(geomOf('props', 'coin'), coinMat, Math.max(1, coins.length)); coinMesh.count = coins.length; coinMesh.frustumCulled = false;
  // glow discs under boxes & coins (additive), drawn as one instanced mesh
  const glowGeo = new THREE.PlaneGeometry(1, 1); glowGeo.rotateX(-Math.PI / 2);
  const glows = new THREE.InstancedMesh(glowGeo, new THREE.MeshBasicMaterial({ map: tx.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, vertexColors: false }), Math.max(1, items.length + coins.length));
  glows.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, items.length + coins.length) * 3), 3);
  glows.count = items.length + coins.length; glows.frustumCulled = false; glows.renderOrder = 2;
  // boost pads + slip patches: flat, merged per kind
  const pads = pk.filter(p => p.type === 'boost'), slips = pk.filter(p => p.type === 'slip');
  const padGroup = new THREE.Group();
  const chevron = tx.chevron.clone(); chevron.needsUpdate = true; chevron.repeat.set(1, 1.4);
  const padMat = new THREE.MeshBasicMaterial({ map: chevron, fog: true });
  const frameMat = new THREE.MeshBasicMaterial({ map: tx.padFrame, transparent: true });
  const padGlowMat = new THREE.MeshBasicMaterial({ map: tx.glow, color: col('#ff8a1c'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .55 });
  pads.forEach(p => {
    const mk = (w, h, m, y, ro) => { const geo = new THREE.PlaneGeometry(w, h); geo.rotateX(-Math.PI / 2); geo.rotateY(-p.ang - Math.PI / 2); const me = new THREE.Mesh(geo, m); me.position.set(p.x, y, p.y); me.renderOrder = ro; padGroup.add(me); };
    mk(150, 150, padGlowMat, 1.9, 2); mk(66, 86, padMat, 2.0, 1); mk(78, 98, frameMat, 2.1, 1);
  });
  const slipTex = slipTexture(def);
  const slipMat = new THREE.MeshBasicMaterial({ map: slipTex, transparent: true, depthWrite: false });
  slips.forEach(p => { const geo = new THREE.CircleGeometry(40, 40); geo.rotateX(-Math.PI / 2); const me = new THREE.Mesh(geo, slipMat); me.position.set(p.x, 2.2, p.y); me.renderOrder = 1; padGroup.add(me); });
  // bananas (pool) with a warning ring
  const banMax = 32;
  const bananas = new THREE.InstancedMesh(geomOf('props', 'banana'), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, emissive: col('#ffd000'), emissiveIntensity: .25 }), banMax);
  bananas.count = 0; bananas.frustumCulled = false;
  const ringGeo = new THREE.PlaneGeometry(1, 1); ringGeo.rotateX(-Math.PI / 2);
  const banRings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ map: tx.ring, transparent: true, depthWrite: false }), banMax);
  banRings.count = 0; banRings.frustumCulled = false; banRings.renderOrder = 2;
  scene.add(boxes, coinMesh, glows, padGroup, bananas, banRings);

  // shields, flames (shared geometry), particles
  const shieldGeo = new THREE.SphereGeometry(32, 24, 16);
  const shieldMat = new THREE.MeshPhongMaterial({ color: col('#8fd8ff'), emissive: col('#2a7dff'), emissiveIntensity: .35, shininess: 120, specular: 0xffffff, transparent: true, opacity: .32, depthWrite: false });
  const flameGeo = new THREE.ConeGeometry(5, 26, 10); flameGeo.rotateZ(Math.PI / 2); flameGeo.translate(-13, 0, 0);
  const flameMat = new THREE.MeshBasicMaterial({ color: col('#ff8a2a'), transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const flameCore = new THREE.MeshBasicMaterial({ color: col('#fff1b8'), transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const add = makeParticles(900, true), soft = makeParticles(600, false);
  scene.add(add.pts, soft.pts);

  race = { scene, R, st, sun, hemi, karts: new Map(), boxes, coinMesh, glows, items, coins, pads, chevron, slipTex, bananas, banRings,
    shieldGeo, shieldMat, flameGeo, flameMat, flameCore, add, soft, detail: st.detail, own: [padMat, frameMat, padGlowMat, slipMat, boxMat, coinMat, shieldMat, flameMat, flameCore, glowGeo, ringGeo, shieldGeo, flameGeo, chevron, slipTex, bananas.material, banRings.material, glows.material], t: 0,
    env: K.makeEnv(C), night: !!def.headlights, rigs: new Map() };
  R.cars.forEach(c => ensureKart(c));
  for (const k in camState) delete camState[k];
  prewarm();
  return true;
}
// compile every shader the race can need right away (hidden shields and flames, see-through cars…),
// so nothing stalls the first time it shows up in the middle of a race
function prewarm() {
  const cam = new THREE.PerspectiveCamera(60, 1, 1, 100);
  try {
    renderer.compile(race.scene, cam);
    const k = race.karts.values().next().value;
    if (k) { ['ghost', 'see'].forEach(m => { k.setMode(m); renderer.compile(k.root, cam, race.scene); }); k.setMode('normal'); }
    // the in-car view has its own little scene: build one for the first player and compile it too
    const c = race.R.cars.find(x => x.human);
    if (c) {
      const r = rigFor(c), P = CAMS.cockpit;
      K.poseCockpit(r, { aspect: 16 / 9, fov: P.fov, pitch: 0, eye: K.cockpitEye(vehicleOf(c.vehicle)), ck: 1, roll: 0, steer: 0, spin: 0, bump: 0 });
      renderer.compile(r.scene, r.cam);
    }
    const L = speedLines(); renderer.compile(L.scene, L.cam);
  } catch (e) { console.warn('Rainbow Rally: shader warm-up skipped', e); }
}
function slipTexture(def) {
  const c = def.slip.color || 'rgba(166,107,255,.7)';
  return canvasTex(128, 128, (g) => {
    g.fillStyle = '#1b1530'; g.beginPath(); g.arc(64, 64, 63, 0, TAU); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 57, 0, TAU); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(64, 64, 53, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 7; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { g.beginPath(); for (let t = 0; t < 1; t += .02) { const a = t * 4.2 + k * TAU / 3, r = 8 + t * 40; t ? g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r) : g.moveTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); }
  });
}
function disposeStatic(st) { st.disposables.forEach(d => d.dispose && d.dispose()); }
export function clearRace() {
  if (!race) return;
  race.karts.forEach(k => { race.scene.remove(k.root); k.dispose(); });
  race.rigs.forEach(r => r.dispose());
  if (race.env) race.env.dispose();
  race.own.forEach(o => o.dispose && o.dispose());
  race.add.pts.geometry.dispose(); race.soft.pts.geometry.dispose(); race.add.pts.material.dispose(); race.soft.pts.material.dispose();
  race.scene.remove(race.st.group);
  race = null;
}

function ensureKart(c) {
  let k = race.karts.get(c.id);
  const veh = vehicleOf(c.vehicle), key = [K.carId(veh), c.color, K.lookKey(c.look), c.avatar, c.k].join('|');
  if (k && k.key === key) return k;
  if (k) { race.scene.remove(k.root); k.dispose(); }
  k = K.makeKart(veh, c.color, c.look, { number: (c.k || 0) + 1, avatar: c.avatar, env: race.env, night: race.night, fog: [V.fogNear, V.fogFar] });
  k.key = key;
  const shield = new THREE.Mesh(race.shieldGeo, race.shieldMat); shield.position.y = 12; shield.visible = false; k.root.add(shield);
  // exhaust flames (only shown while boosting): an orange flame with a hot yellow-white core
  const flames = new THREE.Group(), I = k.info;
  [-1, 1].forEach(s => {
    const f = new THREE.Mesh(race.flameGeo, race.flameMat); f.position.set(I.bb.min.x + 3, Math.max(3.4, I.bb.min.y + 3.4), s * I.halfW * .32); flames.add(f);
    const core = new THREE.Mesh(race.flameGeo, race.flameCore); core.position.copy(f.position); core.scale.set(.55, .5, .5); flames.add(core);
  });
  flames.visible = false; k.pivot.add(flames);
  // tail position for particles = behind the rearmost wheel
  k.back = Math.min(I.bb.min.x + 2, ...I.wheels.map(w => w.x - w.r - 1));
  k.shieldMesh = shield; k.flames = flames;
  race.scene.add(k.root);
  race.karts.set(c.id, k); race.lodNow = -1;
  return k;
}

// ------------------------------------------------------------------ per-frame updates
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _S = new THREE.Vector3(), _P = new THREE.Vector3();
function updateKarts(R, dt, t) {
  const glowQ = Q().glow;
  for (const c of R.cars) {
    const k = ensureKart(c);
    k.root.position.set(c.x, 0, c.y);
    k.root.rotation.y = -(c.a + (c.spinVis || 0));
    const speed = c.vf || 0;
    k.lastA = k.lastA == null ? c.a : k.lastA;
    const yawRate = dt > 0 ? wrapAng(c.a - k.lastA) / dt : 0; k.lastA = c.a;
    // body roll in corners, nose up when speeding up and down when braking
    const roll = clamp(-yawRate * Math.abs(speed) / 2600, -.12, .12) * (c.drifting ? 1.6 : 1);
    k.pivot.rotation.x = lerp(k.pivot.rotation.x, roll, 1 - Math.exp(-8 * dt));
    const accel = dt > 0 ? (speed - (k.lastV == null ? speed : k.lastV)) / dt : 0; k.lastV = speed;
    k.pivot.rotation.z = lerp(k.pivot.rotation.z, clamp(accel / 9000, -.05, .05), 1 - Math.exp(-6 * dt));
    // springy suspension: bumps (rails, other cars, sudden stops) and boosts squash the kart, then it wobbles back
    if (dt > 0 && accel < -2400) k.sqV += clamp(-accel / 40000, 0, .5);
    if (c.boost > 0 && !k.wasBoost) k.sqV -= .25;
    k.wasBoost = c.boost > 0;
    if (dt > 0) { k.sqV += (-k.sq * 260 - k.sqV * 13) * dt; k.sq = clamp(k.sq + k.sqV * dt, -.12, .16); }
    const bob = c.offroad ? Math.abs(Math.sin(t * 22 + c.k)) * 1.6 * clamp(Math.abs(speed) / 300, 0, 1) : Math.sin(t * 9 + c.k) * .25 * clamp(Math.abs(speed) / 400, 0, 1);
    // the body bounces on its springs (the wheels stay on the road), with only a hint of cartoon squash
    k.pivot.position.y = bob - k.sq * 4;
    k.pivot.scale.set(1 + k.sq * .08, 1 - k.sq * .25, 1 + k.sq * .08);
    // wheels spin with the speed and the front ones turn with the steering
    k.spin += speed * dt / 7;
    const steer = c.inSteer != null ? c.inSteer : R.client ? clamp(yawRate * .55, -1, 1) : (c.steer || 0);
    k.steerVis = lerp(k.steerVis || 0, steer, 1 - Math.exp(-12 * dt));
    k.wheels.forEach(w => { w.rotation.z = -k.spin; w.rotation.y = w.userData.front ? -k.steerVis * .42 : 0; });
    // see-through while ghosted
    const ghost = c.ghost > 0 && !c.finished;
    if (k.ghosted !== ghost) { k.ghosted = ghost; k.setMode(ghost ? 'ghost' : 'normal'); }
    // lights: brake lights glow when slowing down hard or backing up, underglow pulses gently
    const braking = (accel < -500 && speed > 30) || speed < -5 || (c.inBrake && speed > 5);
    k.brake = lerp(k.brake, braking ? 1 : 0, 1 - Math.exp(-(braking ? 20 : 6) * dt));
    const u = k.fxMat.uniforms.uI.value;
    u.set(k.night ? 1.15 : 0, k.brake * .9 + (k.night ? .25 : 0), glowQ * (k.night ? 1.25 : .85) * (.85 + .15 * Math.sin(t * 4 + c.k)) * (ghost ? .3 : 1), k.night ? 1.05 : 0);
    // the lamps on the body: day-time running lights, brake lights, indicators, head lights at night
    k.lamp.set(k.night ? 1.3 : .9, .5 + k.brake * 2.4, .35, k.night ? 2.2 : 0);
    const star = c.shield > 0 && c.boost > 0;
    k.shieldMesh.visible = c.shield > 0 && !star;
    if (k.shieldMesh.visible) k.shieldMesh.scale.setScalar(1 + Math.sin(t * 6) * .03);
    k.flames.visible = c.boost > 0;
    // a meter boost (nitro) gets long, roaring flames
    const big = c.nitro > 0 ? 1 : 0;
    k.nitroVis = lerp(k.nitroVis || 0, big, 1 - Math.exp(-(big ? 10 : 4) * dt));
    if (k.flames.visible) k.flames.children.forEach((f, i) => { const s = ((i % 2 ? .5 : .8) + Math.random() * .6) * (1 + k.nitroVis * .5), w = 1 + k.nitroVis * .45; f.scale.set(s, (i % 2 ? .5 : 1) * w, (i % 2 ? .5 : 1) * w); });
    k.shadow.material.opacity = ghost ? .4 : .9;
  }
  // remove karts of cars that are gone
  race.karts.forEach((k, id) => { if (!R.cars.some(c => c.id === id)) { race.scene.remove(k.root); k.dispose(); race.karts.delete(id); } });
}
function spawnFromCars(R, dt) {
  if (dt <= 0) return;
  race.t += dt;
  const A = race.add, S = race.soft, ground = R.def.colors.ground;
  const dust = mixHex(ground, '#ffffff', .25);
  for (const c of R.cars) {
    const k = race.karts.get(c.id); if (!k) continue;
    const fx = Math.cos(c.a), fy = Math.sin(c.a), b = k.back || -20;
    const back = side => [c.x + fx * b - fy * side, c.y + fy * b + fx * side];
    if (c.offroad && Math.abs(c.vf) > 90 && Math.random() < dt * 18) {
      const [x, y] = back((Math.random() - .5) * 24);
      addParticle(S, { x, y, z: 4, vx: -fx * 30 + (Math.random() - .5) * 40, vy: -fy * 30 + (Math.random() - .5) * 40, vz: 10, life: .8, max: .8, size: 16 + Math.random() * 10, color: dust, puff: true });
    }
    if (c.drifting && Math.random() < dt * 36) {
      const side = Math.random() < .5 ? -12 : 12, [x, y] = back(side);
      const hot = c.driftT > T.driftBoostAfter;
      addParticle(A, { x, y, z: 3, vx: (Math.random() - .5) * 90 - fx * 40, vy: (Math.random() - .5) * 90 - fy * 40, vz: 40 + Math.random() * 40, grav: true, life: .35, max: .35, size: 7 + Math.random() * 4, color: hot ? '#ff9a1f' : '#4fc3ff' });
      if (Math.random() < .35) addParticle(S, { x, y, z: 3, vx: -fx * 20, vy: -fy * 20, vz: 8, life: .6, max: .6, size: 14, color: '#e9edf5', puff: true });
    }
    if (c.nitro > 0) {
      // meter boost: a sparkly rainbow trail that stays behind on the road
      const n = Math.random() < dt * 70 ? 2 : Math.random() < dt * 70 ? 1 : 0;
      for (let j = 0; j < n; j++) {
        const [x, y] = back((Math.random() - .5) * 16);
        addParticle(A, { x, y, z: 5 + Math.random() * 6, vx: -fx * 40 + (Math.random() - .5) * 30, vy: -fy * 40 + (Math.random() - .5) * 30, vz: 6, life: .8, max: .8, size: 13 + Math.random() * 7,
          color: `hsl(${((race.t * 220 + Math.random() * 40) % 360).toFixed(0)},100%,62%)` });
      }
    }
    if (c.boost > 0 && Math.random() < dt * 50) {
      const [x, y] = back((Math.random() - .5) * 10);
      addParticle(A, { x, y, z: 8, vx: -fx * 160 + (Math.random() - .5) * 40, vy: -fy * 160 + (Math.random() - .5) * 40, vz: 0, life: .28, max: .28, size: 15 + Math.random() * 8, color: Math.random() < .5 ? '#ffb020' : '#ff5a3d' });
    }
    if (c.shield > 0 && c.boost > 0 && Math.random() < dt * 30) {
      addParticle(A, { x: c.x + (Math.random() - .5) * 40, y: c.y + (Math.random() - .5) * 40, z: 10 + Math.random() * 20, vx: 0, vy: 0, vz: 30, life: .5, max: .5, size: 10, color: `hsl(${Math.random() * 360},100%,65%)` });
    }
  }
}
// the moment a meter boost fires: a ring of rainbow sparks and a little hop
const RAINBOW = ['#ff5a6e', '#ff9a1f', '#ffd84d', '#3ee08b', '#3fb6ff', '#9a6bff'];
export function boostBurst(c) {
  if (!race) return;
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * TAU, v = 150 + Math.random() * 60;
    addParticle(race.add, { x: c.x, y: c.y, z: 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 30 + Math.random() * 40, life: .55, max: .55, size: 12 + Math.random() * 5, color: RAINBOW[i % RAINBOW.length] });
  }
  const k = race.karts.get(c.id); if (k) k.sqV -= .35;
}
export function burst(x, y, colors, n, o = {}) {
  if (!race) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = 60 + Math.random() * 130;
    addParticle(race.add, { x, y, z: o.z || 16, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 90 + Math.random() * 90, grav: true, life: .7, max: .7, size: 9 + Math.random() * 6, color: colors[i % colors.length] });
  }
}
function updatePickups(R, dt, t) {
  const { boxes, coinMesh, glows, items, coins } = race;
  let gi = 0;
  items.forEach((p, i) => {
    p.vis = lerp(p.vis == null ? 1 : p.vis, p.on ? 1 : 0, 1 - Math.exp(-(p.on ? 6 : 20) * dt));
    const s = p.vis < .02 ? 0 : (p.on ? 1 + .25 * Math.sin(Math.min(1, p.vis) * Math.PI) * (1 - p.vis) : p.vis);
    _E.set(.25 * Math.sin(t * 1.3 + i), t * 1.6 + i, .2 * Math.cos(t * 1.1 + i)); _Q.setFromEuler(_E);
    _P.set(p.x, 20 + Math.sin(t * 2.4 + i) * 3, p.y); _S.setScalar(s);
    _M.compose(_P, _Q, _S); boxes.setMatrixAt(i, _M);
    _E.set(0, 0, 0); _Q.setFromEuler(_E); _P.set(p.x, 1.5, p.y); _S.set(70 * s, 1, 70 * s); _M.compose(_P, _Q, _S); glows.setMatrixAt(gi, _M);
    tmpColor.setHSL((t * .15 + i * .13) % 1, .9, .62); glows.setColorAt(gi++, tmpColor);
  });
  coins.forEach((p, i) => {
    p.vis = lerp(p.vis == null ? 1 : p.vis, p.on ? 1 : 0, 1 - Math.exp(-(p.on ? 5 : 25) * dt));
    const s = p.vis < .02 ? 0 : p.vis;
    _E.set(0, t * 3 + i * .5, 0); _Q.setFromEuler(_E); _P.set(p.x, 10 + Math.sin(t * 3 + i) * 2, p.y); _S.setScalar(s);
    _M.compose(_P, _Q, _S); coinMesh.setMatrixAt(i, _M);
    _E.set(0, 0, 0); _Q.setFromEuler(_E); _P.set(p.x, 1.4, p.y); _S.set(38 * s, 1, 38 * s); _M.compose(_P, _Q, _S); glows.setMatrixAt(gi, _M);
    tmpColor.set('#ffc93a'); glows.setColorAt(gi++, tmpColor);
  });
  boxes.instanceMatrix.needsUpdate = coinMesh.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
  if (glows.instanceColor) glows.instanceColor.needsUpdate = true;
  race.chevron.offset.y = -t * 1.6;
  race.slipTex.center.set(.5, .5); race.slipTex.rotation = t * 1.4;
  const B = R.bananas || [], n = Math.min(B.length, 32);
  for (let i = 0; i < n; i++) {
    const b = B[i];
    _E.set(0, i * 1.7 + t * .5, 0); _Q.setFromEuler(_E); _P.set(b.x, 0, b.y); _S.setScalar(1);
    _M.compose(_P, _Q, _S); race.bananas.setMatrixAt(i, _M);
    _E.set(0, 0, 0); _Q.setFromEuler(_E); _P.set(b.x, 1.8, b.y); const rs = 52 + Math.sin(t * 6 + i) * 5; _S.set(rs, 1, rs); _M.compose(_P, _Q, _S); race.banRings.setMatrixAt(i, _M);
  }
  race.bananas.count = race.banRings.count = n;
  race.bananas.instanceMatrix.needsUpdate = race.banRings.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ cameras
// Every view has its own camera mode (chase, far, cockpit; 'rear' while the look-back key is held).
// A pose is [eye forward, eye height, look forward, look height, fov] in the car's own frame,
// so switching views glides smoothly from one pose to the next even at full speed.
const CAMS = V.cameras;
// narrow views (aspect below 1.25) get a wider vertical field of view, so they show as much road
const viewFov = (fov, aspect) => aspect >= 1.25 ? fov : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov * 1.3) / 2) / aspect));
function poseOf(mode, veh, aspect = 16 / 9) {
  const P = mode === 'rear' ? V.rear : (CAMS[mode] || CAMS.chase);
  if (mode === 'cockpit') {
    // the driver's eye comes from the car (kart3d.js cockpitEye); `eye` in the vehicles list can override it
    const e = K.cockpitEye(veh, viewFov(P.fov, aspect), aspect), h = veh.eye || e[1];
    return [e[0], h, P.lookAhead, P.lookHeight + (h - P.height), P.fov];
  }
  return [-P.behind, P.height, P.lookAhead, P.lookHeight, P.fov];
}
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
function updateCamera(i, v, dt) {
  const c = v.car;
  const cam = cams[i] || (cams[i] = new THREE.PerspectiveCamera(60, 1, 4, 16000));
  const veh = vehicleOf(c.vehicle);
  const want = v.back ? 'rear' : CAMS[v.cam] ? v.cam : 'chase';
  const sk = c.id + ':' + i;
  let st = camState[sk];
  if (!st || Math.hypot(c.x - st.x, c.y - st.y) > 250 || st.veh !== veh.id) {
    st = camState[sk] = { yaw: c.a, fovK: 0, nk: 0, sl: 0, roll: 0, mode: want, prev: want, bt: 1, dur: 1, from: null, cur: poseOf(want, veh, v.w / v.h), veh: veh.id, ck: want === 'cockpit' ? 1 : 0 };
  }
  if (want !== st.mode) {
    st.from = st.cur.slice(); st.prev = st.mode; st.mode = want; st.bt = 0;
    st.dur = want === 'rear' || st.prev === 'rear' ? .2 : V.switchTime;
  }
  st.bt = Math.min(1, st.bt + dt / st.dur);
  const e = ease(st.bt), target = poseOf(want, veh, v.w / v.h);
  const pose = st.from && st.bt < 1 ? st.from.map((x, j) => lerp(x, target[j], e)) : target;
  st.cur = pose;
  // how much "inside the car" this view is right now (0 = outside, 1 = in the driver's seat)
  st.ck = want === 'cockpit' ? (st.prev === 'cockpit' ? 1 : e) : st.prev === 'cockpit' && st.bt < 1 ? 1 - e : 0;
  const follow = (CAMS[want] && CAMS[want].follow) || 12;
  st.yaw = wrapAng(st.yaw + wrapAng(c.a - st.yaw) * (1 - Math.exp(-follow * dt)));
  st.x = c.x; st.y = c.y;
  st.fovK += ((c.boost > 0 ? 1 : 0) - st.fovK) * (1 - Math.exp(-3 * dt));
  // meter boost: a quick punch of extra field of view that eases off slowly, plus speed lines
  const nitro = c.nitro > 0 ? 1 : 0;
  st.nk += (nitro - st.nk) * (1 - Math.exp(-(nitro ? 7 : 2.2) * dt));
  st.sl += ((nitro ? 1 : c.boost > 0 ? .35 : 0) - st.sl) * (1 - Math.exp(-(nitro ? 8 : 3) * dt));
  const fx = Math.cos(st.yaw), fy = Math.sin(st.yaw);
  const aspect = v.w / v.h, [ef0, eh, lf, lh, fov] = pose;
  const ef = ef0 - 14 * st.nk * (1 - st.ck);   // the chase camera drops back a little as you shoot off
  const baseV = viewFov(fov, aspect);
  cam.fov = Math.min(96, baseV + V.boostFov * st.fovK * (1 + st.ck * .4) + (BM ? BM.fovKick : 0) * st.nk);
  st.baseFov = baseV;
  cam.aspect = aspect;
  // in the cockpit the camera rides along with the body: a little bounce on bumps and a gentle lean in
  // corners (both kept small, see cockpitBob / cockpitTilt in track-data.js, so nobody gets dizzy)
  const k = race.karts.get(c.id), bob = k ? k.pivot.position.y * st.ck * (V.cockpitBob ?? .5) : 0;
  st.roll += ((k ? -k.pivot.rotation.x * (V.cockpitTilt ?? .12) : 0) - st.roll) * (1 - Math.exp(-5 * dt));
  cam.position.set(c.x + fx * ef, eh + bob, c.y + fy * ef);
  cam.lookAt(c.x + fx * lf, lh + bob, c.y + fy * lf);
  if (st.ck > 0) cam.rotateZ(st.roll * st.ck);
  cam.near = st.ck > .5 ? 1 : 4;
  cam.updateProjectionMatrix();
  cam.userData.pxScale = renderer.getPixelRatio() * v.h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
  cam.userData.st = st;
  return cam;
}

// the cockpit is drawn on top of the world with its own little scene (see kart3d.js), so the car body can never clip the camera
function rigFor(c) {
  let r = race.rigs.get(c.id);
  const veh = vehicleOf(c.vehicle), key = [K.carId(veh), c.color, c.avatar, K.lookKey(c.look)].join('|');
  if (r && r.k === key) return r;
  if (r) r.dispose();
  r = K.makeCockpit(veh, c.color, c.avatar, race.env, c.look); r.k = key;
  race.rigs.set(c.id, r);
  return r;
}
function renderCockpit(c, cam, ck, dt, t, st) {
  const r = rigFor(c), k = race.karts.get(c.id), p = st.cur;
  const steer = c.inSteer != null ? c.inSteer : (k ? k.steerVis : 0);
  r.steerS = lerp(r.steerS || 0, steer, 1 - Math.exp(-14 * dt));
  K.poseCockpit(r, { aspect: cam.aspect, fov: st.baseFov || p[4], pitch: Math.atan2(p[3] - p[1], p[2] - p[0]), eye: [p[0], p[1]], ck,
    roll: st.roll, steer: r.steerS, spin: k ? k.spin : 0, bump: k ? k.pivot.position.y * .25 : 0 });
  r.shield.visible = c.shield > 0;
  if (t - r.lastDraw > .08 || t < r.lastDraw) { r.lastDraw = t; K.drawGauge(r, c.vf || 0, c.energy || 0, c.nitro > 0, c.driftT > T.driftBoostAfter, T.maxSpeed, t); }
  // two passes: the car's bonnet first, then the dashboard, wheel and pillars always on top of it
  renderer.autoClear = false;
  r.view.visible = false; renderer.clearDepth(); renderer.render(r.scene, r.cam);
  r.view.visible = true; r.carSpace.visible = false; renderer.clearDepth(); renderer.render(r.scene, r.cam);
  r.carSpace.visible = true;
  renderer.autoClear = true;
}

// speed lines: a full-view quad drawn over the world while boosting (streaks rushing out from the
// middle towards the edges, plus a warm glow at the edges during a meter boost). One draw call per view.
let lines = null;
function speedLines() {
  if (lines) return lines;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uI: { value: 0 }, uN: { value: 0 }, uAsp: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform float uT, uI, uN, uAsp; varying vec2 vUv;
      float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      void main(){
        vec2 p = (vUv - vec2(.5, .56)) * vec2(uAsp, 1.0) * 2.0;
        float r = length(p), a = atan(p.y, p.x) / 6.2831853 + .5;
        float n = 110.0, b = floor(a * n), f = fract(a * n), sd = h(b), sd2 = h(b + 31.7);
        float line = 1.0 - smoothstep(.0, .18 + .25 * sd2, abs(f - .5) * 2.0);
        float s = fract(r * (.45 + sd * .5) - uT * (1.3 + sd2 * 1.6) + sd * 9.0);
        float dash = smoothstep(.0, .12, s) * (1.0 - smoothstep(.35, .62, s));
        float edge = smoothstep(.5 + .25 * (1.0 - uI), 1.35, r);
        float al = line * dash * edge * step(.45, sd) * uI * .52;
        float glow = uN * .3 * smoothstep(.75, 1.9, r);
        vec3 c = mix(vec3(1.0), vec3(1.0, .82, .6), uN * .5);
        gl_FragColor = vec4(mix(c, vec3(1.0, .55, .35), glow / max(.001, al + glow)), clamp(al + glow, 0.0, .8));
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false; scene.add(quad);
  lines = { scene, mat, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  return lines;
}
function renderSpeedLines(v, st, t) {
  const L = speedLines(), U = L.mat.uniforms;
  U.uT.value = t % 1000; U.uI.value = st.sl; U.uN.value = st.nk; U.uAsp.value = v.w / v.h;
  renderer.autoClear = false;
  renderer.render(L.scene, L.cam);
  renderer.autoClear = true;
}

// karts sitting between the camera and this view's own kart turn see-through for this view only
function fadeOccluders(R, own, cam) {
  const out = [], ax = cam.position.x, ay = cam.position.z, dx = own.x - ax, dy = own.y - ay, L2 = dx * dx + dy * dy || 1;
  for (const c of R.cars) {
    if (c === own) continue;
    const k = race.karts.get(c.id); if (!k) continue;
    const t = ((c.x - ax) * dx + (c.y - ay) * dy) / L2;
    const near = (c.x - ax) ** 2 + (c.y - ay) ** 2 < 80 * 80;   // right next to the camera
    if (!near) {
      if (t < -.05 || t > 1.05) continue;
      const px = ax + dx * t - c.x, py = ay + dy * t - c.y;
      if (px * px + py * py > 34 * 34) continue;
    }
    k.fadePrev = [k.mode, k.shieldMesh.visible];
    k.setMode('see'); k.shieldMesh.visible = false;
    out.push(k);
  }
  return out;
}
function unfade(k) {
  const [mode, sh] = k.fadePrev;
  k.setMode(mode); k.shieldMesh.visible = sh;
}
let lastReal = performance.now();
// views: [{car, x, y, w, h, cam, back}] in CSS pixels; blank: optional rect to clear (3-player layout)
export function renderRace(R, views, dt, t, blank) {
  if (!race || race.R !== R) return;
  const now = performance.now(); trackPerf((now - lastReal) / 1000); lastReal = now;
  updateKarts(R, dt, t);
  spawnFromCars(R, dt);
  stepParticles(race.add, dt); stepParticles(race.soft, dt);
  updatePickups(R, dt, t);
  renderer.info.reset();
  renderer.setScissorTest(true);
  if (blank) { renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.setClearColor(0x0b0f24, 1); renderer.clear(); }
  views.forEach((v, i) => {
    const cam = updateCamera(i, v, dt), st = cam.userData.st;
    race.st.sky.group.children.forEach(o => { if (o.userData.follow) o.position.copy(cam.position); });
    const y = H - (v.y + v.h);
    renderer.setViewport(v.x, y, v.w, v.h); renderer.setScissor(v.x, y, v.w, v.h);
    const own = race.karts.get(v.car.id), inside = own && st.ck > .55;
    // detailed cars only where they show big: a smaller split-screen view switches to the simple car sooner
    const lod = Q().lod * Math.min(1, Math.max(.45, v.h / H));
    if (race.lodNow !== lod) { race.lodNow = lod; race.karts.forEach(k => k.setLod(lod)); }
    if (inside) own.root.visible = false;
    const faded = st.ck > .3 ? [] : fadeOccluders(R, v.car, cam);
    renderer.render(race.scene, cam);
    faded.forEach(unfade);
    if (inside) own.root.visible = true;
    if (st.sl > .01) renderSpeedLines(v, st, t);
    if (st.ck > .3) renderCockpit(v.car, cam, st.ck, dt, t, st);
  });
  perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
}
export const viewMode = i => { const st = cams[i] && cams[i].userData.st; return st ? { mode: st.mode, inside: st.ck > .55 } : null; };

// screen position (CSS px) of a world point (x, y, height h) in view i, or null when behind / off-screen
const _v = new THREE.Vector3();
export function project(i, v, x, y, h) {
  const cam = cams[i]; if (!cam) return null;
  // in the cockpit your own car's messages float in front of you
  const st = cam.userData.st;
  if (st && st.ck > .55 && v.car && x === v.car.x && y === v.car.y) return { x: v.x + v.w / 2, y: v.y + v.h * (h > 36 ? .3 : .38), dist: 0 };
  _v.set(x, h, y).project(cam);
  if (_v.z > 1 || _v.z < -1) return null;
  const sx = v.x + (_v.x * .5 + .5) * v.w, sy = v.y + (-_v.y * .5 + .5) * v.h;
  const dist = cam.position.distanceTo(_P.set(x, h, y));
  return { x: sx, y: sy, dist };
}

// ------------------------------------------------------------------ setup screen: garage previews, vehicle thumbs, track pictures
let show = null;
function showroom() {
  if (show) return show;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe8eeff, 0x2a2f55, 1.3));
  const key = new THREE.DirectionalLight(0xfff6ec, 2.6); key.position.set(-60, 120, 80); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ad7ff, 1.8); rim.position.set(80, 60, -120); scene.add(rim);
  // a glossy turntable under a soft spot of light
  const floorGeo = new THREE.CircleGeometry(60, 64); floorGeo.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(170,195,255,.5)'], [.55, 'rgba(120,140,255,.16)'], [1, 'rgba(120,140,255,0)']]), transparent: true, depthWrite: false }));
  scene.add(floor);
  const ringGeo = new THREE.RingGeometry(36, 37.2, 96); ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xbcd0ff, transparent: true, opacity: .22, depthWrite: false })); ring.position.y = .2;
  scene.add(ring);
  const cam = new THREE.PerspectiveCamera(30, 1.6, 1, 2000);
  show = { scene, cam, karts: new Map(), env: K.makeEnv(SHOW_COLORS) };
  return show;
}
const SHOW_COLORS = { sky: '#8796ff', haze: '#eef0ff', ground: '#2c3260' };
function showKart(it) {
  const key = [it.vehicle, it.color, K.lookKey(it.look), it.avatar, it.number].join('|');
  let k = show.karts.get(key);
  if (!k) {
    k = K.makeKart(vehicleOf(it.vehicle), it.color, it.look, { number: it.number || 1, avatar: it.avatar, env: show.env, hiOnly: true }); k.shadow.position.y = .3;
    show.karts.set(key, k);
    if (show.karts.size > 40) { const [k0, old] = show.karts.entries().next().value; old.dispose(); show.karts.delete(k0); }
  }
  return k;
}
// list: [{canvas, model, color, spin}] → draws each preview kart into its 2D canvas
export function renderPreviews(list, t) {
  if (!assets || !renderer || !list.length) return;
  const S = showroom();
  renderer.setScissorTest(true);
  for (const it of list) {
    const cv = it.canvas, w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) continue;
    const pr = renderer.getPixelRatio(), bw = Math.round(w * pr), bh = Math.round(h * pr);
    if (bw > W * pr || bh > H * pr) continue;
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    const k = showKart(it);
    S.scene.add(k.root);
    k.root.rotation.y = it.angle != null ? it.angle : t * .45 + (it.phase || 0);
    k.wheels.forEach(wh => { wh.rotation.z = -t * 2; wh.rotation.y = wh.userData.front ? Math.sin(t * .9 + (it.phase || 0)) * .32 : 0; });
    k.pivot.position.y = 0;
    k.lamp.set(1, .7, .35, 0); k.fxMat.uniforms.uI.value.set(0, 0, .55, 0);
    // frame every car the same way, whatever its size
    const I = k.info, size = Math.max(I.len, I.halfW * 2.4), cx = (I.bb.min.x + I.bb.max.x) / 2;
    k.root.position.set(-cx * Math.cos(k.root.rotation.y), 0, cx * Math.sin(k.root.rotation.y));
    S.cam.aspect = w / h; S.cam.fov = 24;
    // fit the length into the width and the height into the height; a big stage keeps the bottom free for the car's name
    const tv = Math.tan(THREE.MathUtils.degToRad(S.cam.fov / 2)), big = h > 120;
    const dist = Math.max(size * 1.75 / Math.min(1, w / h / 1.6), (I.top + I.halfW * .9) / (2 * tv * (big ? .68 : .8)));
    S.cam.position.set(0, dist * .36, dist); S.cam.lookAt(0, I.top * .42 - (big ? 2 * tv * dist * .08 : 0), 0); S.cam.updateProjectionMatrix();
    renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h);
    renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(S.scene, S.cam);
    S.scene.remove(k.root);
    const g = cv.getContext('2d');
    g.clearRect(0, 0, bw, bh);
    g.drawImage(renderer.domElement, 0, renderer.domElement.height - bh, bw, bh, 0, 0, bw, bh);
  }
}
// a still picture of a kart (data URL)
export function kartPicture(vehicle, color, w = 160, h = 100, look, avatar) {
  if (!assets) return '';
  const cv = document.createElement('canvas'); cv.style.width = w + 'px'; cv.style.height = h + 'px';
  Object.defineProperty(cv, 'clientWidth', { value: w }); Object.defineProperty(cv, 'clientHeight', { value: h });
  renderPreviews([{ canvas: cv, vehicle, color, look, avatar, angle: -2.3 }], 0);
  return cv.toDataURL();
}
// an aerial picture of a track (data URL), built from the real 3D world
export function trackPicture(def, w = 480, h = 300) {
  if (!assets) return '';
  const st = buildStatic(def, { picture: true });
  const scene = new THREE.Scene(); scene.add(st.group);
  const C = def.colors;
  scene.fog = new THREE.Fog(col(C.haze || C.sky), 5000, 9000);
  scene.add(new THREE.HemisphereLight(col('#f2f7ff'), col(mixHex(C.ground, '#556070', .5)), C.stars ? 1.8 : 1.6));
  const sun = new THREE.DirectionalLight(col('#fff1d6'), 2.2); sun.position.set(-900, 1800, -1300); scene.add(sun);
  // frame the road itself (not the padded bounds), seen from high up and a little to the south
  const tr = st.tr;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < tr.N; i++) { x0 = Math.min(x0, tr.X[i]); x1 = Math.max(x1, tr.X[i]); y0 = Math.min(y0, tr.Y[i]); y1 = Math.max(y1, tr.Y[i]); }
  const pad = tr.wall + 40, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, tw = x1 - x0 + pad * 2, th = y1 - y0 + pad * 2;
  const fov = 30, cam = new THREE.PerspectiveCamera(fov, w / h, 10, 20000), tilt = .5;   // tilt: how far south the camera leans
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const D = Math.max(tw / (2 * tanV * w / h), th * Math.cos(Math.atan(tilt)) / (2 * tanV)) * 1.02;
  const nrm = Math.hypot(1, tilt);
  cam.position.set(cx, D / nrm, cy + D * tilt / nrm); cam.lookAt(cx, 0, cy);
  st.sky.group.children.forEach(o => { if (o.userData.follow) o.position.copy(cam.position); });
  const pr = Math.min(2, window.devicePixelRatio || 1);
  const bw = Math.round(w * pr), bh = Math.round(h * pr);
  const oldPR = renderer.getPixelRatio();
  renderer.setScissorTest(true);
  const vw = bw / oldPR, vh = bh / oldPR;
  renderer.setViewport(0, 0, vw, vh); renderer.setScissor(0, 0, vw, vh);
  renderer.setClearColor(0x000000, 1); renderer.clear();
  renderer.render(scene, cam);
  const out = document.createElement('canvas'); out.width = bw; out.height = bh;
  out.getContext('2d').drawImage(renderer.domElement, 0, renderer.domElement.height - Math.round(vh * oldPR), Math.round(vw * oldPR), Math.round(vh * oldPR), 0, 0, bw, bh);
  disposeStatic(st);
  return out.toDataURL('image/jpeg', .86);
}
export function stats() { return { ...quality(), particles: race ? race.add.list.length + race.soft.list.length : 0 }; }
export { buildTrack };
export { LOOK_DEFAULT, cleanLook } from './kart3d.js';
