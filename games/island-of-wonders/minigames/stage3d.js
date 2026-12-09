/*
 * ISLAND OF WONDERS · THE 3D MINI-GAME STAGE (Three.js)
 * =====================================================
 * One 3D stage for every mini-game. It borrows the island's own WebGL renderer (board3d.js lends it while a
 * mini-game is on screen, so the whole game only ever has ONE renderer) and gives each mini-game a toolkit `V`
 * to build and animate its scene. The game logic never changes here: this file only draws.
 *
 * mg-runner.js uses it like this (window.MG3D):
 *   MG3D.ok()                       true when 3D is ready on this computer (else the 2D draw() is used)
 *   MG3D.start(def, stage, players, keys)  a new mini-game: fresh scene, then def.build3d(V, st, v)
 *   MG3D.frame(st, v)               every frame: def.draw3d(V, st, v), then animate + render
 *   MG3D.stop()                     the mini-game screen closed: clean up and give the renderer back
 *
 * THE TOOLKIT `V` (what build3d / draw3d get) ------------------------------------------------------------
 *   V.THREE                 the three.js library            V.scene / V.camera / V.root (your things go in V.root)
 *   V.my                    an empty object for this game on this computer: keep your meshes and memory here
 *   V.time / V.dt           real seconds since the stage opened / since the last frame (ambient motion)
 *   V.n, V.players, V.keys  as in v (players: [{name, avatar, color}], keys: key label per slot or null)
 *
 *   V.env(name, o)          sky, light, fog and (optional) sea + sand in one go. name: beach jungle sunset sea night
 *                           volcano cove. o: { sea: true, shoreZ, sand: true, groundColor, storm: 0..1, stars, moon }
 *                           → { sun, hemi, sea, sky }  (call V.env.storm(k) / V.env.set(o) later to change the mood)
 *   V.cam(pos, look, fov)   place the camera ([x,y,z] arrays or Vector3). V.camTo(pos, look, k) glides there.
 *   V.shake(amount)         a short camera shake (.2 small … 1 huge)
 *   V.char(slot, o)         the player's 3D character (Kenney mini character, shirt in the player's colour, avatar
 *                           badge above the head, colour ring on the ground) → actor A:
 *                             A.g (move/turn it) · A.play('idle'|'walk'|'sprint'|'jump'|'fall'|'sit'|'emote-yes'|
 *                             'emote-no'|'interact-right'|'pick-up'|'die'|'crouch'|'attack-melee-right'|..., {once, speed})
 *                             a { once: true } move returns to A.base afterwards (default 'idle'; { hold: true } keeps the last pose)
 *                             A.squash(k) squash & stretch · A.badge (sprite) · A.ring · A.head (bone, may be null)
 *                           o: { ring: true, badge: true, scale: 1, yaw }
 *   V.pet(name, o)          a Kenney Cube Pet ('parrot') → { g, root, play(name), bones: {wing-left, ...} }
 *   V.model(name, o)        an island model (palm, palm-bend, barrel, chest, crate, coin, jewel, boat-row, hut, rock,
 *                           jungle-tree, fern, bush, flower-red, mushrooms, statue-head, tent, heart, ...) o: { h, s, x, y, z, ry }
 *   V.scatter(names, list)  many models at once: list = [[x, z, scale, ry], ...] (one draw call per model name)
 *   V.mat(color, o)         a cached Lambert/Phong material (o: { phong, emissive, opacity, vc: vertex colours })
 *   V.merge(parts, key)     simple shapes in several colours → one geometry (see merge() below); with a key it is
 *                           built once per page and shared (then use the same parts every time)
 *   V.glow(color, size)     an additive glow sprite             V.glyph(text, color, size)   a text sprite (♪ z ! ?)
 *   V.star(color, size)     a chunky 3D star                    V.blob(size)                 a soft round shadow
 *   V.sparks(pos, o)        additive sparkles  o: { n, color (or [colors]), speed, up, life, size, gravity, spread }
 *   V.bits(pos, o)          solid bits: confetti, splashes, sand  o: { n, colors, speed, up, life, size, kind: 'confetti'|'drop' }
 *   V.wave(pos, color, o)   an expanding ring on the ground/water  o: { size, life }
 *   V.label(key, html, pos, o)   DOM text pinned to a 3D point (o: { cls, dy, sx: fixed left edge in stage px }).
 *                           Call it every frame you want it shown.
 *   V.pop(html, pos, o)     floating text that rises and fades (o: { cls: 'good'|'great'|'bad'|'gold', dy })
 *   V.keycap(slot, pos)     this computer's key for that player, pinned under them   V.kbd(slot) → its <kbd> html ('' if remote)
 *   V.hud.timer(secsLeft)   V.hud.tag(text, color)   V.hud.meter({ icon, frac, color, label, end })   V.hud.msg(text|null)
 *   V.hud.score(slot, html) a score chip pinned to the HUD corner for lane games ([] for none)
 *   V.toScreen(pos)         → { x, y } in 960 × 540 stage pixels
 *   V.lerp, V.clamp, V.damp(a, b, k), V.ease(t), V.pp(x), V.rand(seed) → () => 0..1
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const FONT = 'Unbounded, Rubik, "Segoe UI", sans-serif';
const col = c => new THREE.Color(c);
const v3 = (p, out = new THREE.Vector3()) => p == null ? out.set(0, 0, 0) : p.isVector3 ? out.copy(p) : Array.isArray(p) ? out.set(p[0] || 0, p[1] || 0, p[2] || 0) : out.set(p.x || 0, p.y || 0, p.z || 0);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const keep = o => { if (o) o.userData.keep = true; return o; };

// ================================================================== models that live for the whole page
const loader = new GLTFLoader();
const gltfs = {};
function loadGltf(path) {
  if (!gltfs[path]) {
    gltfs[path] = loader.loadAsync(path).then(g => {
      g.scene.traverse(o => { if (o.isMesh) { keep(o.geometry); [].concat(o.material).forEach(m => { keep(m); if (m.map) { keep(m.map); m.map.colorSpace = THREE.SRGBColorSpace; } }); } });
      gltfs[path].value = g; return g;
    }).catch(e => { console.warn('[stage3d] model', path, e); return null; });
  }
  return gltfs[path];
}
// Kenney Mini Characters (all share one rig and animation set)
const CHAR_MODELS = ['female-a', 'male-a', 'female-c', 'male-c', 'female-b', 'male-b', 'female-d', 'male-e', 'female-f', 'male-f'];
const charPath = m => `assets/models/chars/character-${m}.glb`;
const petPath = m => `assets/models/pets/animal-${m}.glb`;
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** which character model each player wears: the same one every game, and no twins in one game */
function pickModels(players) {
  const used = new Set();
  return players.map(p => {
    let i = hashStr((p.name || '') + '|' + (p.avatar || '')) % CHAR_MODELS.length;
    for (let k = 0; k < CHAR_MODELS.length && used.has(i); k++) i = (i + 1) % CHAR_MODELS.length;
    used.add(i); return CHAR_MODELS[i];
  });
}

// shirt tint: the torso bone's vertices take the player's colour (keeps the texture's shading)
const tintMats = new Map();
function tintMat(src, color, torso) {
  const key = (src.map ? src.map.uuid : src.uuid) + '|' + color + '|' + torso;
  if (tintMats.has(key)) return tintMats.get(key);
  const m = keep(new THREE.MeshLambertMaterial({ map: src.map || null, color: src.map ? 0xffffff : src.color }));
  const uT = { value: col(color) };
  m.onBeforeCompile = sh => {
    sh.uniforms.uTint = uT; sh.uniforms.uTorso = { value: torso };
    sh.vertexShader = 'varying float vTorso;\nuniform float uTorso;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vTorso = 0.0;
      #ifdef USE_SKINNING
        vTorso = dot(skinWeight, vec4(equal(skinIndex, vec4(uTorso))));
      #endif`);
    sh.fragmentShader = 'varying float vTorso;\nuniform vec3 uTint;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float lum = dot(diffuseColor.rgb, vec3(.299, .587, .114));
      diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (.5 + lum * 1.1), clamp(vTorso, 0., 1.) * .9);`);
  };
  m.customProgramCacheKey = () => 'iow-tint';
  tintMats.set(key, m);
  return m;
}

// ------------------------------------------------------------------ cached textures (canvas)
const texCache = new Map();
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}
const radial = (key, stops) => canvasTex(key, 128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
const TX = {
  blob: () => radial('blob', [[0, 'rgba(0,0,0,.55)'], [.55, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,0)']]),
  glow: () => radial('glow', [[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]),
  spark: () => canvasTex('spark', 64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(32, 2); g.lineTo(35, 29); g.lineTo(62, 32); g.lineTo(35, 35); g.lineTo(32, 62); g.lineTo(29, 35); g.lineTo(2, 32); g.lineTo(29, 29); g.fill();
  }),
  ring: () => canvasTex('ring', 128, 128, g => { g.lineWidth = 9; g.strokeStyle = '#fff'; g.beginPath(); g.arc(64, 64, 56, 0, TAU); g.stroke(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(64, 64, 45, 0, TAU); g.stroke(); }),
  cloud: () => canvasTex('cloud', 256, 128, g => {
    const blob = (x, y, r) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.6, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    blob(70, 78, 44); blob(118, 58, 54); blob(168, 74, 46); blob(205, 86, 32); blob(40, 90, 28);
  }),
  sand: () => canvasTex('sand', 512, 512, g => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
    const r = seeded(11);
    for (let i = 0; i < 5000; i++) { const v = 200 + r() * 55 | 0; g.fillStyle = `rgba(${v},${v - 12},${v - 40},.5)`; g.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3); }
    g.strokeStyle = 'rgba(160,120,60,.12)'; g.lineWidth = 3;
    for (let i = 0; i < 18; i++) { const y = r() * 512; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * .03 + i) * 6); g.stroke(); }
  }),
};
function repeatTex(t, rx, ry) { const c = t.clone(); keep(c); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rx, ry); c.needsUpdate = true; return c; }

function badgeTex(p) {
  return canvasTex('badge|' + p.avatar + '|' + p.color, 128, 128, g => {
    const cx = 64, cy = 64, R = 56;
    g.shadowColor = 'rgba(0,0,30,.4)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = p.color; g.beginPath(); g.arc(cx, cy, R - 6, 0, TAU); g.fill();
    const c = col(p.color), lite = '#' + c.clone().lerp(col('#ffffff'), .62).getHexString();
    const gr = g.createRadialGradient(cx - 16, cy - 20, 4, cx, cy, R - 12); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, lite);
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R - 13, 0, TAU); g.fill();
    g.font = `64px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText(p.avatar, cx, cy + 4);
  });
}
function glyphTex(text, color) {
  return canvasTex('glyph|' + text + '|' + color, 128, 128, g => {
    g.font = `900 ${text.length > 1 ? 64 : 92}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = 'rgba(20,16,50,.85)'; g.strokeText(text, 64, 68);
    g.fillStyle = color; g.fillText(text, 64, 68);
  });
}

// ------------------------------------------------------------------ cached geometry
const geoCache = {};
const GEO = (key, make) => geoCache[key] || (geoCache[key] = keep(make()));
function starGeo() {
  return GEO('star', () => {
    const s = new THREE.Shape(), R = .5, r = .23;
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; i ? s.lineTo(x, y) : s.moveTo(x, y); }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: .16, bevelEnabled: true, bevelThickness: .06, bevelSize: .05, bevelSegments: 2 });
    g.translate(0, 0, -.08); g.computeVertexNormals(); return g;
  });
}
const matCache = new Map();
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const p = { color: col(color) };
  if (o.emissive) { p.emissive = col(o.emissive === true ? color : o.emissive); p.emissiveIntensity = o.ei ?? .35; }
  if (o.opacity != null) { p.transparent = true; p.opacity = o.opacity; p.depthWrite = o.opacity > .9; }
  if (o.side) p.side = o.side;
  if (o.vc) p.vertexColors = true;
  const m = keep(o.phong ? new THREE.MeshPhongMaterial({ ...p, shininess: o.shine ?? 80, specular: col(o.spec || '#555555') }) : o.basic ? new THREE.MeshBasicMaterial(p) : new THREE.MeshLambertMaterial(p));
  matCache.set(key, m);
  return m;
}

// ================================================================== environment presets
const ENV = {
  beach:   { top: '#2e86d8', hor: '#c4ecff', sunSky: [.55, .42, -.72], sunC: '#fff2c8', hemi: ['#d8eeff', '#e0c690', 1.15], sun: ['#fff1d8', 2.5, [-7, 13, 9]], fog: ['#cdeeff', 45, 170], deep: '#1270c8', shallow: '#3fd8d8', clouds: 8, ground: '#dcbd86' },
  jungle:  { top: '#2a7d5a', hor: '#c9f0c8', sunSky: [-.3, .6, -.7], sunC: '#fff6c0', hemi: ['#e2ffe6', '#45602e', 1.05], sun: ['#fff2c4', 2.3, [-6, 14, 8]], fog: ['#a6dcb4', 16, 62], deep: '#1f6a5a', shallow: '#46b99a', clouds: 0, ground: '#9bb95c' },
  sunset:  { top: '#3d2a8c', hor: '#ffb27a', sunSky: [0, .07, -1], sunC: '#ffd890', hemi: ['#ffd6c0', '#4a2f6a', 1.0], sun: ['#ffc48a', 2.2, [-5, 9, 10]], fog: ['#d88f8a', 40, 170], deep: '#2c2370', shallow: '#b8629a', clouds: 5, ground: '#e6bf8c' },
  sea:     { top: '#2c86dc', hor: '#c8ecff', sunSky: [-.5, .45, -.74], sunC: '#fff2c8', hemi: ['#d8eeff', '#7aa0b8', 1.1], sun: ['#fff1d8', 2.4, [-7, 13, 9]], fog: ['#cdeeff', 50, 190], deep: '#0f62b8', shallow: '#2fb8d8', clouds: 9, ground: '#dcbd86' },
  night:   { top: '#070a2e', hor: '#2d3c8c', sunSky: [.35, .32, -.88], sunC: '#dfe6ff', hemi: ['#8ea6ff', '#1a1c48', .85], sun: ['#cfdcff', 1.5, [6, 12, 9]], fog: ['#18215c', 35, 140], deep: '#081446', shallow: '#2446a8', clouds: 0, stars: 260, moon: true, ground: '#8a86a8' },
  volcano: { top: '#120a30', hor: '#7a2c58', sunSky: [0, .22, -1], sunC: '#ff9a50', hemi: ['#b49aff', '#401a1a', .85], sun: ['#ffc8a0', 1.5, [-5, 12, 9]], fog: ['#2a1434', 30, 120], deep: '#2a0a2a', shallow: '#802a2a', clouds: 0, stars: 160, ground: '#4a3a40' },
  cove:    { top: '#06142e', hor: '#1d5a9a', sunSky: [0, .5, -1], sunC: '#cfe6ff', hemi: ['#9cc4ff', '#5a4020', .95], sun: ['#ffe6c0', 1.7, [-4, 12, 9]], fog: ['#0d2648', 22, 80], deep: '#06204a', shallow: '#1a7ab0', clouds: 0, stars: 180, ground: '#d8b98a' },
};

// ================================================================== the stage
let lent = null, renderer = null, canvas = null;
let stageEl = null, labelLayer = null, hudEl = null, prevCanvasDisplay = '';
let scene = null, camera = null, V = null, def = null, built = false;
let clock = 0, lastNow = 0, frameNo = 0;
const actors = [], pets = [];
const cam = { pos: new THREE.Vector3(0, 6, 14), look: new THREE.Vector3(0, 1, 0), wantPos: new THREE.Vector3(0, 6, 14), wantLook: new THREE.Vector3(0, 1, 0), k: 0, shake: 0, fov: 40 };
const labels = new Map();
let pops = [];
let parts = null, bitsSys = null, waves = [];
let sizeKey = '';

function Q() { return (window.Board3D && Board3D.qualityLevel && Board3D.qualityLevel()) || { maxPR: 1.25, pixels: 1.4e6, shadows: 1024, detail: .6, particles: .7 }; }

function resizeIfNeeded() {
  const w = Math.max(1, stageEl.clientWidth), h = Math.max(1, stageEl.clientHeight);
  const q = Q(), key = w + 'x' + h + '|' + q.maxPR;
  if (key === sizeKey) return;
  sizeKey = key;
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.max(.5, Math.min(q.maxPR, dpr, Math.sqrt(q.pixels / (w * h)))));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  stageEl.style.setProperty('--u', (w / 960).toFixed(4) + 'px');
}

// ------------------------------------------------------------------ particles: additive sparks + solid bits
function buildParticles() {
  const N = 500, pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), size = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(colr, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: TX.spark() }, scale: { value: 400 } },
    vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float scale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 30;
  scene.add(pts);
  parts = { pts, g, m, N, list: [] };
  // solid bits (confetti / drops): one instanced mesh each
  const mk = (geo, n) => { const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n); im.count = 0; im.frustumCulled = false; im.castShadow = false; scene.add(im); return { im, n, list: [] }; };
  bitsSys = {
    confetti: mk(new THREE.BoxGeometry(.16, .025, .1), 260),
    drop: mk(new THREE.IcosahedronGeometry(.07, 0), 260),
  };
}
function sparks(at, o = {}) {
  const P = parts, k = Math.max(1, Math.round((o.n || 12) * (Q().particles || 1))), p0 = v3(at);
  for (let i = 0; i < k; i++) {
    if (P.list.length >= P.N) P.list.shift();
    const a = Math.random() * TAU, sp = (o.speed ?? 3) * (.4 + Math.random() * .8), up = (o.up ?? 3) * (.5 + Math.random());
    const c = col(Array.isArray(o.color) ? o.color[i % o.color.length] : (o.color || '#ffe27a'));
    const s = o.spread ?? .3;
    P.list.push({ x: p0.x + (Math.random() - .5) * s, y: p0.y + (Math.random() - .5) * s, z: p0.z + (Math.random() - .5) * s, vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp * (o.flat ? .3 : 1), life: 0, max: (o.life || 1) * (.7 + Math.random() * .6), size: (o.size || .5) * (.6 + Math.random() * .7), c, g: o.gravity ?? 5, drag: o.drag ?? 1.5 });
  }
}
function bits(at, o = {}) {
  const S = bitsSys[o.kind || 'confetti'], k = Math.max(1, Math.round((o.n || 16) * (Q().particles || 1))), p0 = v3(at);
  const cols = o.colors || ['#ff5a6e', '#ffcc3d', '#3ee08b', '#3fb6ff', '#9a6bff', '#ff70cf'];
  for (let i = 0; i < k; i++) {
    if (S.list.length >= S.n) S.list.shift();
    const a = Math.random() * TAU, sp = (o.speed ?? 3) * (.3 + Math.random() * .9), up = (o.up ?? 5) * (.6 + Math.random() * .7);
    S.list.push({ p: p0.clone().add(new THREE.Vector3((Math.random() - .5) * .3, (Math.random() - .5) * .2, (Math.random() - .5) * .3)), v: new THREE.Vector3(Math.cos(a) * sp, up, Math.sin(a) * sp * (o.flat ? .35 : 1)), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: new THREE.Vector3((Math.random() - .5) * 14, (Math.random() - .5) * 14, (Math.random() - .5) * 14), c: col(cols[i % cols.length]), life: 0, max: (o.life || 1.6) * (.7 + Math.random() * .6), s: (o.size || 1) * (.7 + Math.random() * .6), g: o.gravity ?? 9, floor: o.floor ?? -50 });
  }
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
function stepParticles(dt) {
  const P = parts, pos = P.g.attributes.position, colr = P.g.attributes.color, size = P.g.attributes.size;
  P.list = P.list.filter(p => (p.life += dt) < p.max);
  for (let i = 0; i < P.N; i++) {
    const p = P.list[i];
    if (!p) { size.setX(i, 0); continue; }
    p.vy -= p.g * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy *= Math.exp(-p.drag * .3 * dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const f = 1 - p.life / p.max;
    pos.setXYZ(i, p.x, p.y, p.z); colr.setXYZ(i, p.c.r * f * 1.3, p.c.g * f * 1.3, p.c.b * f * 1.3); size.setX(i, p.size * (0.35 + f * .8));
  }
  pos.needsUpdate = colr.needsUpdate = size.needsUpdate = true;
  P.m.uniforms.scale.value = renderer.domElement.height * .5;
  for (const k in bitsSys) {
    const S = bitsSys[k];
    S.list = S.list.filter(b => (b.life += dt) < b.max);
    S.list.forEach((b, i) => {
      b.v.y -= b.g * dt; b.v.multiplyScalar(Math.exp(-(k === 'confetti' ? 2.2 : .6) * dt));
      if (k === 'confetti') b.v.y = Math.max(b.v.y, -1.6);
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < b.floor) { b.p.y = b.floor; b.v.set(0, 0, 0); b.w.set(0, 0, 0); }
      b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
      const f = b.life / b.max, sc = b.s * (f > .8 ? (1 - f) * 5 : 1);
      _q.setFromEuler(b.r); _s.setScalar(sc); _m4.compose(b.p, _q, _s);
      S.im.setMatrixAt(i, _m4); S.im.setColorAt(i, b.c);
    });
    S.im.count = S.list.length; S.im.instanceMatrix.needsUpdate = true; if (S.im.instanceColor) S.im.instanceColor.needsUpdate = true;
  }
  waves = waves.filter(w => {
    w.t += dt; const f = w.t / w.life;
    if (f >= 1) { V.root.remove(w.m); w.m.material.dispose(); return false; }
    w.m.scale.setScalar(w.size * (.25 + Math.sqrt(f) * .9)); w.m.material.opacity = (1 - f) * w.a;
    return true;
  });
}
function wave(at, color = '#ffffff', o = {}) {
  const m = new THREE.Mesh(GEO('plane-y', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ map: TX.ring(), color: col(color), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  v3(at, m.position); m.renderOrder = 6;
  if (o.vertical) m.rotation.x = Math.PI / 2;
  V.root.add(m);
  waves.push({ m, t: 0, life: o.life || .7, size: o.size || 3, a: o.alpha ?? 1 });
}

// ------------------------------------------------------------------ DOM labels + HUD
const _p = new THREE.Vector3();
function toScreen(pos) {
  v3(pos, _p).project(camera);
  return { x: (_p.x * .5 + .5) * 960, y: (-_p.y * .5 + .5) * 540, vis: _p.z < 1 && _p.z > -1 };
}
function label(key, html, pos, o = {}) {
  let e = labels.get(key);
  if (!e) { e = document.createElement('div'); e.className = 'm3-lbl ' + (o.cls || ''); labelLayer.appendChild(e); labels.set(key, e); e._h = null; }
  if (e._h !== html) { e.innerHTML = html; e._h = html; }
  const cls = 'm3-lbl ' + (o.cls || '');
  if (e.className !== cls) e.className = cls;
  const s = toScreen(pos);
  if (o.sx != null) s.x = o.sx;
  e.style.transform = `translate(calc(${(s.x / 9.6).toFixed(2)}cqw - ${o.sx != null ? 0 : 50}%), calc(${(s.y / 5.4).toFixed(2)}cqh - 50% + ${(o.dy || 0) / 5.4}cqh))`;
  e.style.visibility = s.vis ? '' : 'hidden';
  e._seen = frameNo;
  return e;
}
function sweepLabels() { labels.forEach((e, k) => { if (e._seen !== frameNo) { e.remove(); labels.delete(k); } }); }
function pop(html, pos, o = {}) {
  const s = toScreen(pos);
  const e = document.createElement('div');
  e.className = 'm3-pop ' + (o.cls || '');
  e.innerHTML = html;
  e.style.left = (s.x / 9.6) + 'cqw'; e.style.top = `calc(${s.y / 5.4}cqh + ${(o.dy || 0) / 5.4}cqh)`;
  labelLayer.appendChild(e);
  const ms = o.ms || 1100;
  e.style.animationDuration = ms + 'ms';
  setTimeout(() => e.remove(), ms + 50);
}
function keycap(slot, pos, o = {}) {
  const k = V.keys[slot]; if (!k) return;
  const p = V.players[slot];
  label('key' + slot, `<kbd style="--pc:${p.color}">${esc(k)}</kbd>`, pos, { cls: 'm3-key', dy: o.dy || 0 });
}
const kbd = slot => V.keys[slot] ? `<kbd class="m3-k" style="--pc:${V.players[slot].color}">${esc(V.keys[slot])}</kbd>` : '';
function makeHud() {
  hudEl = document.createElement('div'); hudEl.className = 'm3-hud';
  hudEl.innerHTML = '<div class="m3-tl"></div><div class="m3-tc"></div><div class="m3-tr"></div><div class="m3-msg" hidden></div>';
  stageEl.appendChild(hudEl);
  const part = s => hudEl.querySelector(s);
  const set = (el, html) => { if (el._h !== html) { el.innerHTML = html; el._h = html; } };
  return {
    timer(left) {
      const s = Math.max(0, Math.ceil(left)), hot = s <= 5 && left > 0;
      set(part('.m3-tr'), `<div class="m3-timer ${hot ? 'hot' : ''}"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 13V9M12 13l3 2M9 3h6"/></svg><b>${s}</b></div>`);
    },
    tag(text, color) { set(part('.m3-tl'), text ? `<div class="m3-tag" style="--c:${color || '#ffcc3d'}">${text}</div>` : ''); },
    meter(o) {
      const f = clamp(o.frac, 0, 1);
      const el = part('.m3-tc');
      const head = `<div class="m3-meter" style="--c:${o.color || '#3ee08b'}"><span class="ic">${o.icon || ''}</span><div class="bar"><i></i><em></em></div>${o.end ? `<span class="ic end">${o.end}</span>` : ''}${o.label ? `<b class="lbl"></b>` : ''}</div>`;
      set(el, head);
      const i = el.querySelector('.bar i'), em = el.querySelector('.bar em'), lb = el.querySelector('.lbl');
      i.style.width = (f * 100).toFixed(1) + '%';
      if (o.marker) { em.textContent = o.marker; em.style.left = (f * 100).toFixed(1) + '%'; em.hidden = false; } else em.hidden = true;
      if (lb && lb.textContent !== o.label) lb.textContent = o.label;
    },
    center(html) { set(part('.m3-tc'), html || ''); },
    msg(text) { const m = part('.m3-msg'); if (!text) { m.hidden = true; return; } m.hidden = false; set(m, text); },
  };
}

// ------------------------------------------------------------------ characters
const CHAR_H = 1.55;            // a character is this tall in world units
function makeActor(slot, o = {}) {
  const p = V.players[slot] || { name: '?', avatar: '🙂', color: '#3fb6ff' };
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const sc = o.scale || 1;
  const A = { g, body, p, slot, model: null, base: o.base || 'idle', mixer: null, acts: {}, cur: null, want: o.anim || 'idle', wantOpt: {}, sq: 0, sqv: 0, head: null, ready: false, sc, yaw: o.yaw || 0 };
  // ground marks: soft shadow + colour ring
  const blob = new THREE.Mesh(GEO('plane-y', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ map: TX.blob(), transparent: true, depthWrite: false })));
  blob.scale.setScalar(1.05 * sc); blob.position.y = .02; blob.renderOrder = 3; g.add(blob); A.blob = blob;
  if (o.ring !== false) {
    const ring = new THREE.Mesh(GEO('plane-y', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ map: TX.ring(), color: col(p.color), transparent: true, opacity: .95, depthWrite: false }));
    ring.scale.setScalar(1.25 * sc); ring.position.y = .03; ring.renderOrder = 4; g.add(ring); A.ring = ring;
  }
  if (o.badge !== false) {
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex(p), transparent: true, depthWrite: false }));
    badge.scale.setScalar(.62 * sc); badge.position.y = (CHAR_H + .5) * sc; badge.renderOrder = 15; g.add(badge); A.badge = badge;
  }
  A.play = (name, opt = {}) => { A.want = name; A.wantOpt = opt; if (A.ready) applyAnim(A); };
  A.squash = k => { A.sqv += k * 9; };
  const model = V.models[slot] || CHAR_MODELS[slot % CHAR_MODELS.length];
  loadGltf(charPath(model)).then(gl => {
    if (!gl || !V || A.dead) return;
    const root = skClone(gl.scene);
    let torso = 3;
    root.traverse(m => { if (m.isSkinnedMesh) { const i = m.skeleton.bones.findIndex(b => b.name === 'torso'); if (i >= 0) torso = i; } });
    root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.material = tintMat(m.material, p.color, torso); } });
    const box = new THREE.Box3().setFromObject(root), h = Math.max(.1, box.max.y - box.min.y);
    root.scale.setScalar(CHAR_H * sc / h);
    body.add(root);
    A.model = root;
    A.mixer = new THREE.AnimationMixer(root);
    gl.animations.forEach(c => { A.acts[c.name] = A.mixer.clipAction(c); });
    // a one-off move ({ once: true }) goes back to the actor's base pose when it ends (A.base, normally 'idle')
    A.mixer.addEventListener('finished', e => { if (A.cur && A.acts[A.cur] === e.action && A.wantOpt.once && !A.wantOpt.hold) A.play(A.base); });
    A.head = root.getObjectByName('head') || null;
    A.armR = root.getObjectByName('arm-right') || null;
    A.armL = root.getObjectByName('arm-left') || null;
    A.ready = true;
    applyAnim(A);
  });
  actors.push(A);
  return A;
}
function applyAnim(A) {
  let name = A.want; const o = A.wantOpt || {};
  if (!A.acts[name]) name = 'idle';
  const next = A.acts[name]; if (!next) return;
  if (A.cur === name && !o.restart) { next.timeScale = o.speed || 1; return; }
  const prev = A.cur && A.acts[A.cur];
  next.reset(); next.enabled = true;
  if (o.once) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; } else next.setLoop(THREE.LoopRepeat, Infinity);
  next.timeScale = o.speed || 1;
  next.play();
  if (prev && prev !== next) prev.crossFadeTo(next, o.fade ?? .12, false);
  A.cur = name;
}
function stepActors(dt) {
  actors.forEach(A => {
    if (A.mixer) A.mixer.update(dt);
    // squash & stretch spring
    A.sqv += (-A.sq * 90 - A.sqv * 11) * dt; A.sq += A.sqv * dt;
    const s = clamp(1 + A.sq, .55, 1.6);
    A.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
  });
  pets.forEach(P => { if (P.mixer) P.mixer.update(dt); });
}
function makePet(name, o = {}) {
  const g = new THREE.Group();
  const P = { g, root: null, mixer: null, acts: {}, bones: {}, ready: false, play(n) { P.want = n; if (P.ready && P.acts[n]) { Object.values(P.acts).forEach(a => a.stop()); P.acts[n].play(); } } };
  loadGltf(petPath(name)).then(gl => {
    if (!gl || !V) return;
    const root = skClone(gl.scene);
    root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } if (m.name) P.bones[m.name] = m; });
    const box = new THREE.Box3().setFromObject(root), h = Math.max(.1, box.max.y - box.min.y);
    root.scale.setScalar((o.h || 1) / h);
    g.add(root); P.root = root;
    P.mixer = new THREE.AnimationMixer(root);
    gl.animations.forEach(c => { P.acts[c.name] = P.mixer.clipAction(c); });
    P.ready = true;
    if (P.want) P.play(P.want);
    if (o.onReady) o.onReady(P);
  });
  pets.push(P);
  return P;
}

// ------------------------------------------------------------------ island models
function islandGeo(name) {
  const g = window.Board3D && Board3D.geo && Board3D.geo(name);
  if (!g) return null;
  if (!g.userData.keep) { keep(g); g.computeBoundingBox(); }
  return g;
}
function model(name, o = {}) {
  const geo = islandGeo(name);
  if (!geo) { const m = new THREE.Group(); m.userData.missing = name; return m; }
  const m = new THREE.Mesh(geo, Board3D.matVC); keep(m.material);
  const bb = geo.boundingBox, h = Math.max(.01, bb.max.y - bb.min.y);
  const s = o.h ? o.h / h : (o.s || 1);
  m.scale.setScalar(s);
  m.position.set(o.x || 0, (o.y || 0) - bb.min.y * s, o.z || 0);
  m.rotation.y = o.ry || 0;
  m.castShadow = o.shadow !== false; m.receiveShadow = !!o.receive;
  if (o.parent !== null) (o.parent || V.root).add(m);
  return m;
}
// many copies of a few models as instanced meshes: list = [[x, z, height, ry, y?], ...]
function scatter(name, list, o = {}) {
  const geo = islandGeo(name); if (!geo || !list.length) return null;
  const bb = geo.boundingBox, h = Math.max(.01, bb.max.y - bb.min.y);
  const im = new THREE.InstancedMesh(geo, Board3D.matVC, list.length);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), m4 = new THREE.Matrix4();
  list.forEach(([x, z, hh, ry, y], i) => { const k = (hh || 1) / h; e.set(0, ry || 0, 0); q.setFromEuler(e); s.setScalar(k); p.set(x, (y || 0) - bb.min.y * k, z); m4.compose(p, q, s); im.setMatrixAt(i, m4); });
  im.castShadow = o.shadow !== false; im.receiveShadow = false;
  (o.parent || V.root).add(im);
  return im;
}

// ------------------------------------------------------------------ sky, light, sea, sand
function buildEnv(name, o = {}) {
  const E = { ...(ENV[name] || ENV.beach), ...o };
  const R = { E };
  // sky dome
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { top: { value: col(E.top) }, hor: { value: col(E.hor) }, sunDir: { value: new THREE.Vector3(...E.sunSky).normalize() }, sunCol: { value: col(E.sunC) }, sunSize: { value: E.moon ? 900 : 380 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunSize; varying vec3 vP;
      void main(){ float h = clamp(vP.y, -1., 1.); vec3 c = mix(hor, top, smoothstep(-0.02, 0.55, h));
        float s = max(dot(normalize(vP), sunDir), 0.0); c += sunCol * (step(0.9993, s) * 1.4 + pow(s, sunSize) * 1.0 + pow(s, 14.0) * .22);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(GEO('dome', () => new THREE.SphereGeometry(1, 32, 16)), skyMat);
  dome.scale.setScalar(400); dome.renderOrder = -10; dome.frustumCulled = false;
  V.root.add(dome); R.sky = skyMat;
  // lights
  const hemi = new THREE.HemisphereLight(col(E.hemi[0]), col(E.hemi[1]), E.hemi[2]);
  const sun = new THREE.DirectionalLight(col(E.sun[0]), E.sun[1]);
  sun.position.set(...E.sun[2]); sun.target.position.set(0, 0, 0);
  const q = Q(), sb = o.shadowBox || 12;
  sun.castShadow = q.shadows > 0;
  sun.shadow.mapSize.set(Math.min(2048, q.shadows || 512), Math.min(2048, q.shadows || 512));
  Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb, near: 1, far: 60 });
  sun.shadow.bias = -.0008; sun.shadow.normalBias = .03;
  V.root.add(hemi, sun, sun.target);
  R.hemi = hemi; R.sun = sun;
  scene.fog = new THREE.Fog(col(E.fog[0]), E.fog[1], E.fog[2]);
  // stars + moon
  if (E.stars) {
    const n = E.stars, pos = new Float32Array(n * 3), r = seeded(5);
    for (let i = 0; i < n; i++) { const a = r() * TAU, y = .08 + r() * .9; const k = Math.sqrt(1 - y * y); pos.set([Math.cos(a) * k * 300, y * 300, Math.sin(a) * k * 300 - 60], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const st = new THREE.Points(g, new THREE.PointsMaterial({ map: TX.spark(), color: 0xffffff, size: 4.5, sizeAttenuation: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    st.renderOrder = -9; V.root.add(st); R.stars = st;
  }
  if (E.moon) {
    const d = new THREE.Vector3(...E.sunSky).normalize().multiplyScalar(300);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: col('#fbf6e4'), fog: false }));
    moon.position.copy(d); V.root.add(moon);
    const halo = glow('#bcd0ff', 60, .55); halo.position.copy(d).multiplyScalar(.98); halo.material.fog = false; V.root.add(halo);
  }
  // clouds
  if (E.clouds) {
    const r = seeded(9); R.clouds = [];
    for (let i = 0; i < E.clouds; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.cloud(), color: col(o.cloudColor || '#ffffff'), transparent: true, opacity: .92, depthWrite: false, fog: false }));
      const w = 26 + r() * 26; s.scale.set(w, w * .45, 1);
      s.position.set(-90 + r() * 180, 16 + r() * 22, -90 - r() * 60);
      s.userData.v = .4 + r() * .6; V.root.add(s); R.clouds.push(s);
    }
  }
  // sea
  if (o.sea) R.sea = buildSea(E, o);
  // sand / ground
  if (o.sand) {
    const sz = o.sandSize || [80, 40];
    const tex = repeatTex(TX.sand(), sz[0] / 6, sz[1] / 6);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(sz[0], sz[1], 1, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: col(o.groundColor || E.ground), map: tex }));
    g.position.set(0, 0, (o.shoreZ ?? -4) + sz[1] / 2 - .2);
    g.receiveShadow = true; V.root.add(g); R.ground = g;
    if (o.sea) {
      // the sand slides gently under the water: a wet strip at the shoreline
      const wet = new THREE.Mesh(new THREE.PlaneGeometry(sz[0], 3).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: col(o.groundColor || E.ground).multiplyScalar(.78), transparent: true, opacity: .55, depthWrite: false }));
      wet.position.set(0, .012, (o.shoreZ ?? -4) + 1.1); wet.renderOrder = 1; V.root.add(wet);
    }
  }
  R.update = dt => {
    if (R.sea) R.sea.material.uniforms.time.value = V.time;
    if (R.clouds) R.clouds.forEach(c => { c.position.x += c.userData.v * dt; if (c.position.x > 100) c.position.x = -100; });
  };
  return R;
}
function buildSea(E, o) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    time: { value: 0 }, deep: { value: col(E.deep) }, shallow: { value: col(E.shallow) }, skyC: { value: col(E.hor) },
    sunDir: { value: new THREE.Vector3(...E.sunSky).normalize() }, sunC: { value: col(E.sunC) }, shoreZ: { value: o.shoreZ ?? -4 }, glint: { value: o.glint ?? 1 }, storm: { value: 0 }, flow: { value: 0 },
  }]);
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true,
    vertexShader: `uniform float time; uniform float flow; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 p = position;
        vec4 w0 = modelMatrix * vec4(p, 1.0); w0.x += flow;
        p.y += sin(w0.x * .33 + time * 1.1) * .07 + sin(w0.z * .45 - time * .9) * .06 + sin((w0.x + w0.z) * .9 + time * 2.0) * .025;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vW.x += flow; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float time; uniform float flow; uniform vec3 deep; uniform vec3 shallow; uniform vec3 skyC; uniform vec3 sunDir; uniform vec3 sunC; uniform float shoreZ; uniform float glint; uniform float storm; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        float n = sin(vW.x * .8 + time * 1.3) * sin(vW.z * .7 - time * 1.1) + .5 * sin(vW.x * 2.1 - time * 1.7 + vW.z * 1.3);
        float d = shoreZ - vW.z;
        vec3 c = mix(shallow, deep, smoothstep(0.0, 16.0, d + n * .4));
        vec3 v = normalize(cameraPosition - (vW - vec3(flow, 0.0, 0.0)));
        vec3 nrm = normalize(vec3(n * .09 + sin(vW.x * 3.1 + time * 2.3) * .03, 1.0, cos(vW.x * .6 + time) * .07 + sin(vW.z * 1.3 - time * 1.4) * .05));
        float fres = pow(1.0 - max(dot(nrm, v), 0.0), 4.0);
        c = mix(c, skyC, fres * .5);
        float spec = pow(max(dot(reflect(-sunDir, nrm), v), 0.0), 90.0) * glint;
        float foam = smoothstep(1.0, 0.0, d + sin(vW.x * 1.3 + time * 2.0) * .25 + sin(vW.x * .4 - time) * .2);
        float caps = smoothstep(.93, 1.0, sin(vW.x * 1.7 + n * 2.0 + time) * sin(vW.z * 2.3 - time * .7)) * .3;
        c = mix(c, vec3(1.0), clamp(foam * .85 + caps, 0.0, 1.0));
        c += sunC * spec * 1.2;
        c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * .7, storm);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(400, 260, 160, 80).rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(geo, mat);
  sea.position.set(0, o.seaY ?? -.24, (o.shoreZ ?? -4) - 126);
  if (o.seaFront) sea.position.z = 0;
  sea.receiveShadow = false;
  V.root.add(sea);
  return sea;
}

// several simple shapes in different colours → ONE geometry with vertex colours (one draw call). parts:
// [{ g: geometry, c: '#color', p: [x,y,z], r: [x,y,z], s: number|[x,y,z] }]. Use with V.mat('#ffffff', { vc: true }).
const _e = new THREE.Euler();
function merge(parts, key) {
  const make = () => {
    const list = parts.map(pt => {
      let g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
      ['uv', 'uv1', 'uv2'].forEach(a => g.deleteAttribute(a));
      const s = pt.s == null ? [1, 1, 1] : typeof pt.s === 'number' ? [pt.s, pt.s, pt.s] : pt.s;
      _m4.compose(new THREE.Vector3(...(pt.p || [0, 0, 0])), _q.setFromEuler(_e.set(...(pt.r || [0, 0, 0]))), new THREE.Vector3(...s));
      g.applyMatrix4(_m4);
      const c = col(pt.c || '#ffffff'), n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return g;
    });
    const m = mergeGeometries(list); list.forEach(g => g.dispose()); m.computeBoundingSphere();
    return m;
  };
  return key ? GEO('merge|' + key, make) : make();
}
function glow(color, size = 1, a = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glow(), color: col(color), transparent: true, opacity: a, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); s.renderOrder = 12;
  return s;
}
function glyph(text, color = '#ffffff', size = .6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyphTex(text, color), transparent: true, depthWrite: false }));
  s.scale.setScalar(size); s.renderOrder = 16;
  return s;
}
function star(color = '#ffcc3d', size = 1) {
  const m = new THREE.Mesh(starGeo(), mat(color, { phong: true, emissive: true, ei: .45 }));
  m.scale.setScalar(size); m.castShadow = true;
  return m;
}
function blob(size = 1) {
  const m = new THREE.Mesh(GEO('plane-y', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ map: TX.blob(), transparent: true, depthWrite: false })));
  m.scale.setScalar(size); m.position.y = .02; m.renderOrder = 3;
  return m;
}

// ------------------------------------------------------------------ the toolkit object
function makeKit(players, keys) {
  const K = {
    THREE, my: {}, time: 0, dt: 0, n: players.length, players, keys, models: pickModels(players),
    get scene() { return scene; }, get camera() { return camera; }, root: new THREE.Group(),
    lerp, clamp, ease: t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t), pp: x => { x = x % 2; if (x < 0) x += 2; return x < 1 ? x : 2 - x; },
    damp: (a, b, k) => lerp(a, b, 1 - Math.exp(-k * (K.dt || .016))),
    rand: seed => seeded(seed),
    env: null,
    cam(pos, look, fov) { v3(pos, cam.pos); v3(pos, cam.wantPos); v3(look, cam.look); v3(look, cam.wantLook); if (fov) { cam.fov = fov; camera.fov = fov; camera.updateProjectionMatrix(); } cam.k = 0; },
    camTo(pos, look, k = 2.5) { if (pos) v3(pos, cam.wantPos); if (look) v3(look, cam.wantLook); cam.k = k; },
    shake(a = .3) { cam.shake = Math.max(cam.shake, a); },
    char: (slot, o) => makeActor(slot, o),
    pet: (name, o) => makePet(name, o),
    model, scatter, mat, glow, glyph, star, blob, merge,
    box: (w, h, d, r = .06) => GEO(`rbox${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r)),
    sparks, bits, wave, label, pop, keycap, toScreen, kbd: s => kbd(s),
    hud: null,
    esc,
  };
  K.env = (name, o) => { const R = buildEnv(name, o); K.envR = R; return R; };
  return K;
}

// ================================================================== the public API (used by mg-runner.js)
const brokenIds = new Set();      // a mini-game whose 3D scene crashed falls back to its 2D drawing
function ok(d) { return !!(window.Board3D && Board3D.isReady && Board3D.isReady() && Board3D.lend && (!d || (d.draw3d && !brokenIds.has(d.id)))); }

function start(d, stage, players, keys) {
  stop();
  if (!ok(d)) return false;
  lent = Board3D.lend(); if (!lent) return false;
  renderer = lent.renderer; canvas = lent.canvas;
  def = d; stageEl = stage; built = false;
  // the island's canvas moves into the mini-game frame
  const old = stage.querySelector('#mgCanvas');
  if (old) { prevCanvasDisplay = old.style.display; old.style.display = 'none'; }
  canvas.classList.add('m3-canvas');
  stage.insertBefore(canvas, stage.firstChild);
  stage.classList.add('is-3d');
  labelLayer = document.createElement('div'); labelLayer.className = 'm3-labels'; stage.appendChild(labelLayer);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 16 / 9, .1, 900);
  V = makeKit(players, keys);
  V.hud = makeHud();
  scene.add(V.root);
  buildParticles();
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = Q().shadows > 0;
  sizeKey = ''; clock = 0; lastNow = 0; frameNo = 0;
  cam.shake = 0; cam.k = 0; cam.fov = 40;
  // the characters this game needs (usually already cached)
  V.models.forEach(m => loadGltf(charPath(m)));
  return true;
}

function frame(st, v) {
  if (!V || !renderer) return false;
  const now = performance.now() / 1000, dt = lastNow ? Math.min(.05, now - lastNow) : .016; lastNow = now;
  clock += dt; frameNo++;
  V.time = clock; V.dt = dt; V.keys = v.keys;
  resizeIfNeeded();
  try {
    if (!built) { built = true; def.build3d && def.build3d(V, st, v); }
    def.draw3d(V, st, v);
  } catch (e) {
    console.error('[minigame draw3d]', def && def.id, e);
    brokenIds.add(def.id); stop(); return false;
  }
  if (V.envR && V.envR.update) V.envR.update(dt);
  stepActors(dt);
  stepParticles(dt);
  // camera: glide + shake
  if (cam.k > 0) { const f = 1 - Math.exp(-cam.k * dt); cam.pos.lerp(cam.wantPos, f); cam.look.lerp(cam.wantLook, f); }
  camera.position.copy(cam.pos);
  if (cam.shake > .001) {
    const s = cam.shake * .35;
    camera.position.x += (Math.random() - .5) * s; camera.position.y += (Math.random() - .5) * s;
    cam.shake *= Math.exp(-6 * dt);
  }
  camera.lookAt(cam.look);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  sweepLabels();
  return true;
}

function disposeTree(o) {
  o.traverse(n => {
    if (n.geometry && !n.geometry.userData.keep) n.geometry.dispose();
    if (n.material) [].concat(n.material).forEach(m => {
      if (m.userData.keep) return;
      for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.userData.keep) t.dispose(); }
      m.dispose();
    });
  });
}

function stop() {
  if (!lent) return;
  actors.forEach(A => { A.dead = true; if (A.mixer) A.mixer.stopAllAction(); });
  actors.length = 0; pets.length = 0;
  if (scene) { disposeTree(scene); scene.clear(); }
  if (parts) { parts.g.dispose(); parts.m.dispose(); }
  if (bitsSys) for (const k in bitsSys) { bitsSys[k].im.geometry.dispose(); bitsSys[k].im.material.dispose(); bitsSys[k].im.dispose(); }
  parts = null; bitsSys = null; waves = [];
  labels.forEach(e => e.remove()); labels.clear();
  if (labelLayer) labelLayer.remove(); if (hudEl) hudEl.remove();
  labelLayer = null; hudEl = null;
  if (stageEl) {
    stageEl.classList.remove('is-3d');
    const old = stageEl.querySelector('#mgCanvas'); if (old) old.style.display = prevCanvasDisplay;
    stageEl.querySelectorAll('.m3-pop').forEach(e => e.remove());
  }
  canvas.classList.remove('m3-canvas');
  scene = null; V = null; def = null;
  Board3D.giveBack();
  lent = null; renderer = null; canvas = null;
}

/** load the family's characters early (called when the island is ready), so the first mini-game has them */
function preload() {
  try {
    const ps = (window.Family && Family.loadPlayers) ? Family.loadPlayers().filter(p => p.active) : [];
    pickModels(ps.length ? ps : [{ name: 'a' }]).forEach(m => loadGltf(charPath(m)));
    loadGltf(petPath('parrot'));
  } catch (e) { /* not important */ }
}

window.MG3D = { ok, start, frame, stop, preload, get active() { return !!lent; }, get kit() { return V; } };
// once the island has loaded, fetch the family's characters in the background
{ let tries = 0; const iv = setInterval(() => { if (ok()) { clearInterval(iv); preload(); } else if (++tries > 600) clearInterval(iv); }, 500); }
