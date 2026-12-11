/*
 * PUDDLEWICK FARM · the 3D world (Three.js, vendored in shared/vendor/three).
 * render.js still owns the 2D canvas on top (name tags, tile labels, minimap, fishing). This module draws the
 * world underneath: every split-screen view is drawn by ONE WebGL renderer into its own viewport (scissor).
 *
 *   PF.W3.view(vp, farmer, area, now, dt)   draw one player's view (called by render.js)
 *   PF.W3.project(vp, x, y, h)              tile coords (+ height in tiles) -> screen pixels, for the 2D labels
 *   PF.W3.pick(vp, sx, sy)                  screen pixels -> tile under the mouse
 *   PF.W3.fx(ev)                            particles (from engine events)
 *   PF.W3.quality() / setQuality('high'|'medium') -> Promise (resolves when the new look is on screen)
 * If WebGL is missing, PF.W3.failed is set and render.js keeps drawing the classic 2D farm.
 */
import { THREE, PF, E, U, C, clamp, lerp, smooth01, GEO, prepGeo, initPrims, MODEL_URL, swayMaterial, glowTex, spriteMat, iconTex, emojiTex } from './w3-common.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CH, margin, terrainGrid, buildChunk, chunkKey, waterMesh, buildBuilding, buildingKey, getWaterMat } from './w3-build.js';
import { Layer, Bobbers, Particles, Weather, Highlight, preload as preloadChars, groundY } from './w3-actors.js';
import { makeIcons } from './w3-icons.js';

const W3 = PF.W3 = Object.assign(PF.W3 || {}, { ready: false, failed: false });

// ------------------------------------------------------------------ quality
// Only two levels, and switching never rebuilds anything:
//   pixels / maxPR  -> render resolution (renderer.setPixelRatio, instant)
//   shadows         -> shadow map size (kept the same for both: re-making shadow maps was a big part of the old hitch)
//   shadowViews     -> with more split-screen views than this, shadows are off. Both shader versions
//                      (with and without shadows) are compiled in the background before they are needed.
//   detail          -> the extra grass / bush layer is built once and only shown or hidden
const QUALITY = {
  high:   { pixels: 2.4e6, maxPR: 2, shadows: 2048, shadowViews: 4, detail: true },
  medium: { pixels: 1.1e6, maxPR: 1, shadows: 2048, shadowViews: 2, detail: false },
};
const QKEY = 'puddlewickFarm.quality.v1';
// old saved choices: Auto / High -> High, Low / Medium -> Medium
const migrate = v => (v === 'low' || v === 'medium' ? 'medium' : 'high');
let qLevel = migrate(localStorage.getItem(QKEY));
try { localStorage.setItem(QKEY, qLevel); } catch (e) { /* ignore */ }
const perf = { frames: 0, time: 0, fps: 60, calls: 0, tris: 0, last: 0 };
const Q = () => QUALITY[qLevel];
W3.quality = () => ({ pref: qLevel, level: qLevel, fps: Math.round(perf.fps), calls: perf.calls, tris: perf.tris });
W3.lastSwitch = null;   // { ms, frames } of the last switch (for testing)
let switching = null;
W3.setQuality = function (pref) {
  const lvl = migrate(pref);
  try { localStorage.setItem(QKEY, lvl); } catch (e) { /* ignore */ }
  if (lvl === qLevel && !switching) return Promise.resolve(false);
  qLevel = lvl;
  if (!renderer) return Promise.resolve(false);
  const t0 = performance.now();
  // spread over frames: resolution now, detail layer next frame, shadows when their shaders are ready
  const run = (async () => {
    resize();
    await nextFrame();
    setDetail(Q().detail);
    await nextFrame();
    await shadowsReady();
    await nextFrame();
    W3.lastSwitch = { ms: Math.round(performance.now() - t0) };
    return true;
  })();
  const p = run.finally(() => { if (switching === p) switching = null; });
  switching = p;
  return p;
};
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

let renderer = null, canvas = null, W = 1, H = 1, shadowsOn = null;
const staticMat = swayMaterial();
const glassMat = new THREE.MeshLambertMaterial({ color: C('#cfefff'), transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide });

function setDetail(on) { areas.forEach(AS => AS.chunks.forEach(ch => { if (ch.dmesh) ch.dmesh.visible = on; })); }
function resize() {
  if (!renderer) return;
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);
  const q = Q(), dpr = window.devicePixelRatio || 1;
  const pr = Math.max(.5, Math.min(q.maxPR, dpr, Math.sqrt(q.pixels / (W * H))));
  if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
  const sz = renderer.getSize(new THREE.Vector2());
  if (sz.x !== W || sz.y !== H || renderer.domElement.width !== Math.floor(W * pr)) renderer.setSize(W, H, false);
}
function trackPerf(now) {
  const dt = perf.last ? (now - perf.last) / 1000 : 0; perf.last = now;
  if (dt <= 0 || dt > .5) return;
  perf.frames++; perf.time += dt;
  if (perf.time < 2.5) return;
  perf.fps = perf.frames / perf.time; perf.frames = 0; perf.time = 0;
}

// ------------------------------------------------------------------ shaders with and without shadows
// Turning shadows on or off changes every lit shader. Instead of compiling them on the spot (a long freeze),
// the other version is compiled in the background (parallel shader compile where the browser has it), drawn
// once off-screen, and only then switched to. Each material keeps both versions, so later flips are instant.
// This only matters with 3-4 views, the one case where High (shadows) and Medium (no shadows) differ.
const viewed = AS => AS.cam && frameNo - AS.frame < 3;           // areas on screen right now
let warming = null;
function warmVariant(want) {
  const todo = [...areas.values()].filter(AS => viewed(AS) && !AS.warm[want]);
  if (!todo.length) return Promise.resolve();
  if (warming && warming.want === want) return warming.p;
  const progs = new Set(), was = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = want;
  try {
    todo.forEach(AS => {
      const mats = renderer.compile(AS.scene, AS.cam);
      mats.forEach(m => { const pr = renderer.properties.get(m).currentProgram; if (pr) progs.add(pr); m.needsUpdate = true; });
    });
  } catch (e) { console.warn('shader warm-up', e); }
  renderer.shadowMap.enabled = was;
  const t0 = performance.now();
  const p = new Promise(res => {
    const check = () => {
      let ok = true;
      for (const pr of progs) { if (!pr.isReady()) { ok = false; break; } }
      if (ok || performance.now() - t0 > 4000) warmDraws.push({ want, todo, done: () => { if (warming && warming.p === p) warming = null; res(); } });
      else setTimeout(check, 16);
    };
    setTimeout(check, 0);
  });
  warming = { want, p };
  return p;
}
// Compiled is not quite enough: many drivers finish a shader the first time it draws.
// So once the shaders are ready, each scene is drawn once with them, small, just before the frame is cleared.
const warmDraws = [];
function doWarmDraws() {
  while (warmDraws.length) {
    const w = warmDraws.shift(), was = renderer.shadowMap.enabled;
    try {
      renderer.shadowMap.enabled = w.want;
      renderer.setViewport(0, 0, 256, 160); renderer.setScissor(0, 0, 256, 160);     // cleared again right after
      w.todo.forEach(AS => { if (AS.cam) renderer.render(AS.scene, AS.cam); AS.warm[w.want] = true; });
    } catch (e) { console.warn('shader warm-up draw', e); }
    renderer.shadowMap.enabled = was;
    w.todo.forEach(AS => AS.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }));
    w.done();
  }
}
let shadowWant = null, shadowWait = null;
function wantShadows() { const q = Q(); return q.shadows > 0 && nViews <= q.shadowViews; }
function shadowsReady() {
  const want = wantShadows();
  if (want === shadowsOn) return Promise.resolve();
  return shadowWait || Promise.resolve();
}
function updateShadows() {
  const want = wantShadows();
  if (want === shadowsOn) { shadowWant = null; return; }
  if (shadowsOn === null) { flipShadows(want); return; }       // the very first frame
  if (shadowWant === want) return;                             // already warming up
  shadowWant = want;
  shadowWait = warmVariant(want).then(() => { if (shadowWant === want) { flipShadows(want); shadowWant = null; } shadowWait = null; });
}
function flipShadows(want) {
  shadowsOn = want; renderer.shadowMap.enabled = want;
  areas.forEach(AS => { AS.warm[want] = true; AS.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); });
}
// with 3-4 views, once the world has been on screen a little while, quietly prepare the other version too
let idleWarmT = 0;
function idleWarm(now) {
  if (!idleWarmT) idleWarmT = now + 2500;
  if (now < idleWarmT || shadowsOn === null || warming || shadowWant !== null) return;
  idleWarmT = now + 3000;
  if (nViews > Math.min(QUALITY.high.shadowViews, QUALITY.medium.shadowViews)) warmVariant(!shadowsOn);
}
W3.warmState = () => [...areas.values()].map(AS => AS.id + ':' + (AS.warm.true ? 'S' : '-') + (AS.warm.false ? 'N' : '-'));

// ------------------------------------------------------------------ boot
W3.init = function (cv) {
  if (renderer) return true;
  canvas = cv;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    if (!renderer.getContext()) throw new Error('no context');
  } catch (e) { console.warn('Puddlewick Farm: no WebGL, using the 2D farm', e); W3.failed = true; renderer = null; return false; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  renderer.setScissorTest(true);
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  // KHR_parallel_shader_compile lets shaders compile without freezing the page
  renderer.getContext().getExtension('KHR_parallel_shader_compile');
  resize(); window.addEventListener('resize', resize);
  return true;
};
async function loadAssets() {
  initPrims();
  const loader = new GLTFLoader();
  const files = ['farm-nature', 'farm-food', 'farm-props'];
  const res = await Promise.all(files.map(n => loader.loadAsync(MODEL_URL + n + '.glb')));
  res.forEach(g => g.scene.traverse(o => { if (o.isMesh) GEO[o.name] = prepGeo(o.geometry); }));
  await preloadChars();
  try { makeIcons(); } catch (e) { console.warn('3D icons', e); }
  W3.ready = true;
  window.dispatchEvent(new Event('pf-w3-ready'));
}
W3.whenReady = loadAssets().catch(e => { console.warn('Puddlewick Farm: 3D models did not load, using the 2D farm', e); W3.failed = true; });

// ================================================================== AREA SCENES
const areas = new Map();       // area id -> scene state
let frameNo = 0;
function makeAS(A) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe8f6, 20, 60);
  const hemi = new THREE.HemisphereLight(0xe2f2ff, 0x8a7a58, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
  scene.add(sun, sun.target);
  const pls = [];
  for (let i = 0; i < 5; i++) { const l = new THREE.PointLight(0xffcf80, 0, 6, 1.25); scene.add(l); pls.push(l); }
  const AS = { A, id: A.id, scene, hemi, sun, pls, warm: {}, chunks: new Map(), blds: new Map(), T: null, gkey: null, ver: -1, frame: -1,
    glows: [], sprites: [], lightSrc: [], water: null, spray: [], bubbles: [] };
  AS.actors = new Layer(scene); AS.bob = new Bobbers(scene); AS.fx = new Particles(scene); AS.weather = new Weather(scene); AS.hl = new Highlight(scene);
  AS.glowGroup = new THREE.Group(); scene.add(AS.glowGroup);
  return AS;
}
function disposeAS(AS) {
  AS.scene.traverse(o => { if (o.geometry && o.geometry !== AS.fx.points.geometry) o.geometry.dispose(); });
  AS.actors.dispose();
}
function getAS(A) {
  let AS = areas.get(A.id);
  if (AS && AS.A !== A) { disposeAS(AS); areas.delete(A.id); AS = null; }      // a new mine floor
  if (!AS) { AS = makeAS(A); areas.set(A.id, AS); }
  return AS;
}
function globalKey(A) { const S = E.S; return [S.season, S.unlocked.island ? 1 : 0, S.built.greenhouse ? 1 : 0].join('|'); }

// glows: additive sprites for lamps, lanterns, windows, gems
function addGlow(AS, gw, owner) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: C(gw.col), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  sp.position.set(gw.x, gw.y, gw.z); sp.scale.set(gw.r * 2, gw.r * 2, 1); sp.renderOrder = 3;
  AS.glowGroup.add(sp);
  const g = { sp, a: gw.a == null ? .85 : gw.a, night: gw.night, owner }; AS.glows.push(g);
}
function addSprite(AS, d, owner) {
  let sp;
  if (d.isSprite) sp = d;
  else {
    sp = new THREE.Sprite(d.emoji ? spriteMat('em:' + d.emoji, () => emojiTex(d.emoji)) : spriteMat('ic:' + d.id, () => iconTex(d.id)));
    sp.position.set(d.x, d.y, d.z); sp.scale.set(d.s, d.s, 1);
  }
  sp.renderOrder = 2;
  AS.scene.add(sp);
  const o = { sp, y: sp.position.y, bob: d.bob, owner, ph: (d.x || 0) * 1.3 }; AS.sprites.push(o);
  if (d.shadow) { const b = AS.actors.blob(d.s * .7); b.position.set(d.x, .03, d.z); AS.scene.add(b); AS.sprites.push({ sp: b, owner, isBlob: true }); }
}
function dropOwned(AS, owner) {
  AS.glows = AS.glows.filter(g => { if (g.owner === owner) { AS.glowGroup.remove(g.sp); g.sp.material.dispose(); return false; } return true; });
  AS.sprites = AS.sprites.filter(s => { if (s.owner === owner) { AS.scene.remove(s.sp); return false; } return true; });
  AS.lightSrc = AS.lightSrc.filter(l => l.owner !== owner);
  AS.spray = AS.spray.filter(l => l.owner !== owner);
}
function addEx(AS, ex, owner) {
  ex.glows.forEach(g => addGlow(AS, g, owner));
  ex.sprites.forEach(s => addSprite(AS, s, owner));
  ex.lights.forEach(l => AS.lightSrc.push(Object.assign({ owner }, l)));
  (ex.windows || []).forEach(w => { addGlow(AS, { x: w.x, y: w.y + .1, z: w.z, col: '#ffcf7a', r: .55, a: .9, night: 1 }, owner); });
  if (ex.spray) AS.spray.push(Object.assign({ owner }, ex.spray));
}

// rebuild whatever changed in an area (chunks, buildings, water)
function syncArea(AS) {
  const A = AS.A, gk = globalKey(A);
  let all = false;
  if (gk !== AS.gkey) {
    AS.gkey = gk; all = true;
    AS.T = terrainGrid(A);
    AS.nCX = Math.ceil(AS.T.W / CH); AS.nCY = Math.ceil(AS.T.H / CH);
    if (AS.water) { AS.scene.remove(AS.water); AS.water.geometry.dispose(); }
    AS.water = waterMesh(A, AS.T); if (AS.water) AS.scene.add(AS.water);
  }
  if (all || A.version !== AS.ver) {
    AS.ver = A.version; AS.bubbles = [];
    for (let cy = 0; cy < AS.nCY; cy++) for (let cx = 0; cx < AS.nCX; cx++) {
      const id = cx + ',' + cy, key = chunkKey(A, AS.T, cx, cy);
      let ch = AS.chunks.get(id);
      if (ch && ch.key === key && !all) { AS.bubbles.push(...ch.ex.bubbles); continue; }
      if (ch) { [ch.mesh, ch.dmesh].forEach(m => { if (m) { AS.scene.remove(m); m.geometry.dispose(); } }); dropOwned(AS, id); }
      const { g, gd, ex } = buildChunk(A, AS.T, cx, cy);
      ch = { key, ex, mesh: null, dmesh: null };
      if (g) { ch.mesh = new THREE.Mesh(g, staticMat); ch.mesh.castShadow = ch.mesh.receiveShadow = true; AS.scene.add(ch.mesh); }
      if (gd) { ch.dmesh = new THREE.Mesh(gd, staticMat); ch.dmesh.castShadow = ch.dmesh.receiveShadow = true; ch.dmesh.visible = Q().detail; AS.scene.add(ch.dmesh); }
      addEx(AS, ex, id); AS.bubbles.push(...ex.bubbles);
      AS.chunks.set(id, ch);
    }
  }
  // buildings
  A.buildings.forEach((b, i) => {
    const key = buildingKey(b) + '|' + gk;
    let bl = AS.blds.get(i);
    if (bl && bl.key === key) return;
    const owner = 'b' + i;
    if (bl) { [bl.mesh, bl.glass, bl.water].forEach(m => { if (m) { AS.scene.remove(m); m.geometry.dispose(); } }); dropOwned(AS, owner); }
    const r = buildBuilding(A, b);
    bl = { key, mesh: null, glass: null, water: null };
    if (r.g) { bl.mesh = new THREE.Mesh(r.g, staticMat); bl.mesh.castShadow = bl.mesh.receiveShadow = true; AS.scene.add(bl.mesh); }
    if (r.ex.glass) { bl.glass = new THREE.Mesh(r.ex.glass, glassMat); bl.glass.renderOrder = 7; AS.scene.add(bl.glass); }
    if (r.ex.water) { const w = r.ex.water, g = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2); g.setAttribute('aShore', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(.3), 1)); bl.water = new THREE.Mesh(g, getWaterMat()); bl.water.scale.set(w.rx, 1, w.rz); bl.water.position.set(w.x, w.y, w.z); AS.scene.add(bl.water); }
    addEx(AS, r.ex, owner);
    AS.blds.set(i, bl);
  });
}

// ================================================================== SKY & LIGHT (by the game clock)
// hour, sun colour, sun strength, sky, ground, hemi strength, fog/background, night (0..1), sun height (deg)
const SKY = [
  [3,    '#8a98e8', .42, '#4a5aa2', '#221f3a', .72, '#1e2650', 1, 25],
  [5.6,  '#ffb08a', .7,  '#b9a8e0', '#5a4a58', .72, '#c9a8c0', .55, 8],
  [7,    '#ffd9ae', 1.7, '#d4e8ff', '#7a6a50', .9,  '#d0e2ee', .05, 24],
  [12,   '#fff6e8', 2.5, '#e4f2ff', '#8a7a58', 1.0, '#d2e9f5', 0, 60],
  [16,   '#ffe8c4', 2.2, '#e0eeff', '#86744f', .95, '#d8e6ee', 0, 40],
  [18,   '#ffb36b', 1.9, '#ffe0c0', '#8a6450', .95, '#f4c9a2', .06, 17],
  [19.4, '#ff8a50', 1.35,'#f2b09a', '#6e4a48', .86, '#d69a8e', .3, 7],
  [20.6, '#8a8ae0', .5,  '#5a62b0', '#2a2440', .66, '#3a3a72', .8, 18],
  [22,   '#94a2ee', .45, '#4a5aa2', '#221f3a', .72, '#202852', 1, 28],
  [27,   '#94a2ee', .45, '#4a5aa2', '#221f3a', .72, '#202852', 1, 28],
];
const sky = { sun: new THREE.Color(), sunI: 1, sky: new THREE.Color(), gnd: new THREE.Color(), hemiI: 1, fog: new THREE.Color(), night: 0, elev: 40, az: 0 };
function computeSky() {
  const S = E.S, h = S.time / 60;
  let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
  const a = SKY[i], b = SKY[i + 1], t = smooth01((h - a[0]) / (b[0] - a[0]));
  sky.sun.copy(C(a[1])).lerp(C(b[1]), t); sky.sunI = lerp(a[2], b[2], t);
  sky.sky.copy(C(a[3])).lerp(C(b[3]), t); sky.gnd.copy(C(a[4])).lerp(C(b[4]), t); sky.hemiI = lerp(a[5], b[5], t);
  sky.fog.copy(C(a[6])).lerp(C(b[6]), t); sky.night = lerp(a[7], b[7], t); sky.elev = lerp(a[8], b[8], t);
  // the sun goes from east to west; at night the moon takes over from the other side
  sky.az = h < 20.5 ? lerp(.9, -.9, clamp((h - 6) / 14, 0, 1)) : .5;
  const w = S.weather;
  if (w === 'rain') { sky.sunI *= .4; sky.hemiI *= .85; sky.fog.lerp(C('#8c98a8'), .55); sky.sky.lerp(C('#a8b4c4'), .5); }
  else if (w === 'cloud') { sky.sunI *= .7; sky.fog.lerp(C('#c4ccd6'), .3); }
  else if (w === 'snow') { sky.sunI *= .65; sky.fog.lerp(C('#e6ecf4'), .5); sky.sky.lerp(C('#eef2f8'), .35); }
  if (PF.SEASONS[S.season].snow) sky.gnd.lerp(C('#dfe6ee'), .5);
}
function lightArea(AS, center, span) {
  const A = AS.A, scene = AS.scene;
  if (A.mine) {
    const th = E.mineTheme(A.mine);
    AS.hemi.color.copy(C(th.floor)).lerp(C('#b0b8e0'), .45); AS.hemi.groundColor.copy(C(th.wall2)); AS.hemi.intensity = .95;
    AS.sun.color.copy(C('#d8ccff')); AS.sun.intensity = .55;
    scene.fog.color.copy(C('#0d0a16')); scene.background = scene.fog.color;
    AS.night = 1;
  } else {
    AS.hemi.color.copy(sky.sky); AS.hemi.groundColor.copy(sky.gnd); AS.hemi.intensity = sky.hemiI;
    AS.sun.color.copy(sky.sun); AS.sun.intensity = sky.sunI;
    scene.fog.color.copy(sky.fog); scene.background = scene.fog.color;
    AS.night = sky.night;
  }
  // the sun follows the view so its shadows cover what this player sees
  const el = (A.mine ? 70 : sky.elev) * Math.PI / 180, az = A.mine ? .3 : sky.az;
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el) * .8 + .35).normalize();
  AS.sun.position.copy(center).addScaledVector(dir, 40); AS.sun.target.position.copy(center); AS.sun.target.updateMatrixWorld();
  const sc = AS.sun.shadow.camera, r = span;
  if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.updateProjectionMatrix(); }
  const mapSize = Q().shadows || 512;
  if (AS.sun.shadow.mapSize.x !== mapSize) { AS.sun.shadow.mapSize.set(mapSize, mapSize); if (AS.sun.shadow.map) { AS.sun.shadow.map.dispose(); AS.sun.shadow.map = null; } }
  // glows and window lights
  const n = AS.night;
  AS.glows.forEach(g => { g.sp.material.opacity = g.night ? g.a * smooth01((n - .15) / .5) : g.a * (.35 + .65 * n); g.sp.visible = g.sp.material.opacity > .02; });
  // point lights: the nearest light sources to the middle of this view
  const src = [];
  AS.lightSrc.forEach(l => { if (!l.night || n > .3) src.push(l); });
  AS.actors.lights.forEach(l => src.push(l));
  src.forEach(l => { l.dd = (l.x - center.x) ** 2 + (l.z - center.z) ** 2 - (l.me ? 1e4 : 0); });
  src.sort((a, b) => a.dd - b.dd);
  const k = Math.max(n, A.mine ? 1 : 0);
  AS.pls.forEach((pl, i) => {
    const l = src[i];
    if (!l || k < .05) { pl.intensity = 0; return; }
    pl.position.set(l.x, l.y, l.z); pl.color.copy(C(l.col)); pl.distance = (l.d || 6) * 1.2; pl.intensity = (l.i || 1.5) * (l.night ? smooth01((n - .2) / .4) : 1) * (A.mine ? 1 : k) * 1.9;
  });
  getWaterMat().uniforms.uLight.value.setRGB(1, 1, 1).lerp(A.mine ? C('#6a6090') : C('#4a5a9a'), A.mine ? .6 : n * .75);
}

// per-frame work for an area (once per frame, even if several players look at it)
function tickArea(AS, t, dt) {
  if (AS.frame === frameNo) return;
  AS.frame = frameNo;
  syncArea(AS);
  AS.actors.update(AS.A, t, dt, AS.night || 0);
  AS.bob.update(AS.A, t);
  AS.sprites.forEach(s => { if (s.bob) s.sp.position.y = s.y + Math.sin(t * 2.5 + s.ph) * .05; });
  if (AS.spray.length && Math.random() < dt * 30) AS.spray.forEach(s => AS.fx.spawn(s.x, s.y, s.z, 2, ['#bfe9ff', '#ffffff', '#7fd0ff'], { up: 3.4, v: .6, s: .08, life: .9 }));
  AS.fx.update(dt);
}

// ================================================================== CAMERA
const PITCH = .84, FOV = 34;
const _v3 = new THREE.Vector3(), _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _v2 = new THREE.Vector2();
function camFor(vp, A, fx, fy, dt) {
  if (!vp.cam3) vp.cam3 = new THREE.PerspectiveCamera(FOV, 1, .5, 120);
  const cam = vp.cam, k = vp.k, vw = vp.w / k, vh = vp.h / k;
  // aim a little below the farmer: the holding card and hotbar cover the bottom of the view
  const ppt = vp.kk || vp.k / (W3.zoom || 1.3), shift = clamp(((vp.bottomPad || 160) - 80) / 2 / ppt, 0, 2.5);
  let tx = fx, ty = fy + shift;
  const mx = Math.min(2.5, margin(A) - 1);
  if (A.w + mx * 2 <= vw) tx = A.w / 2; else tx = clamp(tx, vw / 2 - mx, A.w - vw / 2 + mx);
  if (A.h + mx * 2 <= vh) ty = A.h / 2; else ty = clamp(ty, vh / 2 - mx - 1, A.h - vh / 2 + mx * .6);
  if (!cam.init || cam.area !== A.id || Math.hypot(cam.x - tx, cam.y - ty) > 8) { cam.x = tx; cam.y = ty; cam.init = true; cam.area = A.id; }
  const s = 1 - Math.exp(-dt * 8);
  cam.x += (tx - cam.x) * s; cam.y += (ty - cam.y) * s;
  const c3 = vp.cam3;
  c3.aspect = vp.w / vp.h; c3.fov = FOV;
  const D = (vh * (W3.zoom || 1.3)) * Math.sin(PITCH) / (2 * Math.tan(FOV * Math.PI / 360));
  c3.position.set(cam.x, .6 + D * Math.sin(PITCH), cam.y + D * Math.cos(PITCH));
  c3.lookAt(cam.x, .6, cam.y);
  c3.near = Math.max(.5, D * .3); c3.far = D * 3.2;
  c3.updateProjectionMatrix(); c3.updateMatrixWorld();
  vp.camD = D;
  return D;
}

// ================================================================== DRAW ONE VIEW
let lastFrameT = -1, nViews = 0;
W3.active = () => !!(renderer && W3.ready && !W3.failed);
W3.beginFrame = function (now, views) {
  if (!W3.active()) return;
  frameNo++; nViews = views;
  U.time.value = now / 1000;
  U.wind.value = E.S && E.S.weather === 'rain' ? 1.8 : 1;
  computeSky();
  if (warmDraws.length) doWarmDraws();
  updateShadows();
  idleWarm(now);
  renderer.info.reset();
  renderer.setScissor(0, 0, W, H); renderer.setViewport(0, 0, W, H);
  renderer.setClearColor(0xf1e6cf, 1); renderer.clear();   // the thin gaps between split-screen views: warm cream
  trackPerf(now);
};
W3.view = function (vp, f, A, now, dt) {
  const t = now / 1000;
  const AS = getAS(A);
  const p = PF.R.posOf(f);
  const D = camFor(vp, A, p.x, p.y, dt);
  AS.cam = vp.cam3;
  tickArea(AS, t, dt);
  const center = _v3.set(vp.cam.x, 0, vp.cam.y - 1);
  lightArea(AS, center, vp.w / vp.k * .62 + 3);
  AS.scene.fog.near = D * 1.05; AS.scene.fog.far = D * 2.6;
  AS.weather.set(A, center, AS.night || 0);
  AS.hl.set(vp, f, A, t);
  AS.fx.mat.uniforms.uScale.value = vp.h * .9;
  const y = H - vp.y - vp.h;
  renderer.setViewport(vp.x, y, vp.w, vp.h); renderer.setScissor(vp.x, y, vp.w, vp.h);
  renderer.render(AS.scene, vp.cam3);
  // pixels per tile at the focus (the 2D labels use it for spacing)
  const a = W3.project(vp, vp.cam.x, vp.cam.y, 0), b = W3.project(vp, vp.cam.x + 1, vp.cam.y, 0);
  vp.kk = a && b ? Math.abs(b[0] - a[0]) : vp.k;
  vp.bubbles = AS.bubbles;
  perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
};
W3.project = function (vp, x, y, h = 0) {
  if (!vp.cam3) return null;
  _v3.set(x, h, y).project(vp.cam3);
  if (_v3.z > 1) return null;
  return [vp.x + (_v3.x + 1) / 2 * vp.w, vp.y + (1 - _v3.y) / 2 * vp.h];
};
W3.pick = function (vp, sx, sy) {
  if (!vp.cam3) return null;
  _v2.set((sx - vp.x) / vp.w * 2 - 1, -((sy - vp.y) / vp.h * 2 - 1));
  _ray.setFromCamera(_v2, vp.cam3);
  const hit = _ray.ray.intersectPlane(_plane, new THREE.Vector3());
  return hit ? { x: hit.x, y: hit.z } : null;
};
W3.fx = function (ev) {
  const AS = areas.get(ev.area); if (!AS) return;
  AS.fx.fx(ev);
};
W3.stats = () => ({ ...W3.quality(), shadows: shadowsOn, warm: W3.warmState().join(' '), areas: areas.size, programs: renderer ? renderer.info.programs.length : 0, geometries: renderer ? renderer.info.memory.geometries : 0 });
W3.resize = resize;
W3.groundY = (A, x, y) => groundY(A, x, y);
