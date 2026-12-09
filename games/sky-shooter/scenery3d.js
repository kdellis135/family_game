/*
 * Sky Squad: the scenery that scrolls far below the planes (Three.js). Used by world3d.js; pure decoration,
 * it never touches the game.
 *
 *   Coordinates are those of world3d's tilted world group: x right, y up the screen (= forward), z towards
 *   the camera; the ground lies at z = -depth. "Y" (capital) is a ground position that does not scroll:
 *   Y = y + off, where off grows as the world scrolls by.
 *
 *   LAND    'fields' | 'city' | 'candy': painted into canvas textures in chunks of 4096 × 2048 units that
 *           stream in ahead of the planes, so the land never repeats. Everything is placed from global
 *           hashes, so neighbouring chunks agree at their seams. 3D props (trees, houses, towers, sweets)
 *           are instanced per chunk; their shadows are painted into the chunk texture (free at run time).
 *   SEA     a water shader: rolling waves, sky reflection, sun glints, turquoise shallows and lapping
 *           foam around the islands (which stream in like the land chunks), whitecaps.
 *   CLOUDS  cloud decks at several heights, drawn from a noise texture, lit from the sun side; they cast
 *           soft shadows on the land and sea below.
 *   SPACE   a nebula with dust lanes and the Milky Way, twinkling stars and lit planets with rings.
 *
 *   Quality: the canvas resolution, the number of props, the cloud decks and the water detail follow
 *   world3d's Auto/High/Medium/Low setting (env.Q()).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** where a shadow falls, per unit of height (the sun is at the upper left, like world3d's light) */
const SX = .46, SY = -.56;

// ------------------------------------------------------------------ global hashes (chunks must agree)
function hash3(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x632be5ab, 0x165667b1) ^ Math.imul((c | 0) + 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function mulberry(seed) {
  let s = seed | 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash3(ix, iy, s), hash3(ix + 1, iy, s), u), lerp(hash3(ix, iy + 1, s), hash3(ix + 1, iy + 1, s), u), v);
}
const fbm2 = (x, y, s) => vnoise(x, y, s) * .6 + vnoise(x * 2.13, y * 2.13, s + 7) * .28 + vnoise(x * 4.37, y * 4.37, s + 13) * .12;
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
function weighted(r, list) { let tot = 0; for (const it of list) tot += it.w; let x = r() * tot; for (const it of list) { x -= it.w; if (x <= 0) return it; } return list[list.length - 1]; }

// ------------------------------------------------------------------ noise texture (made once on the GPU)
//   r: soft fbm (clouds, big shapes)  g: finer fbm  b: ridged noise (water waves)  a: fine grain
//   all channels tile seamlessly
const NOISE_FS = `
precision highp float; precision highp int;
varying vec2 vUv;
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec2 grad(ivec2 p, int P, uint s) { p = p % P; uint h = pcg(uvec3(uvec2(p), s)).x; float a = float(h >> 8u) * (6.2831853 / 16777216.0); return vec2(cos(a), sin(a)); }
float pn(vec2 x, int P, uint s) {
  vec2 i = floor(x), f = x - i; ivec2 q = ivec2(i); vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = dot(grad(q, P, s), f), b = dot(grad(q + ivec2(1, 0), P, s), f - vec2(1., 0.));
  float c = dot(grad(q + ivec2(0, 1), P, s), f - vec2(0., 1.)), d = dot(grad(q + ivec2(1, 1), P, s), f - vec2(1., 1.));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, int F, int oct, uint s, float gain) {
  float v = 0., a = 1., n = 0.; int P = F;
  for (int o = 0; o < 8; o++) { if (o >= oct) break; v += a * pn(uv * float(P), P, s + uint(o) * 17u); n += a; a *= gain; P *= 2; }
  return v / n;
}
float ridged(vec2 uv, int F, int oct, uint s) {
  float v = 0., a = 1., n = 0.; int P = F;
  for (int o = 0; o < 6; o++) { if (o >= oct) break; float r = 1. - abs(pn(uv * float(P), P, s + uint(o) * 31u)) * 1.7; v += a * r * r; n += a; a *= .5; P *= 2; }
  return v / n;
}
void main() {
  float r = fbm(vUv, 4, 7, 11u, .56) * 1.7 + .5;
  float g = fbm(vUv, 8, 6, 101u, .52) * 1.7 + .5;
  float b = ridged(vUv, 6, 4, 307u);
  float a = fbm(vUv, 32, 4, 509u, .55) * 1.6 + .5;
  gl_FragColor = vec4(clamp(vec4(r, g, b, a), 0., 1.));
}`;
let NOISE = null;
export function noiseTexture(renderer) {
  if (NOISE) return NOISE;
  const S = 1024;
  const rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  rt.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: NOISE_FS, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(q);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.render(sc, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(prev);
  mat.dispose(); q.geometry.dispose();
  NOISE = rt.texture;
  return NOISE;
}

// the cloud field, shared by the cloud decks and the shadows they cast
const CLOUD_GLSL = `
float cloudField(vec2 p, float scale) {
  vec2 uv = p / scale;
  return texture2D(uNoise, uv).r * .76 + texture2D(uNoise, uv * .29 + vec2(.53, .19)).g * .24;
}
`;
const SHADOW_GLSL = `
float cloudShadow(vec2 p) {
  if (uShadow.w <= 0.) return 1.;
  float d = cloudField(p + uShadow.xy, uShadow.z);
  return 1. - uShadow.w * smoothstep(uCover.x - .04, uCover.x + uCover.y + .08, d);
}
`;

/** Lambert materials of the ground and the props on it: land texture variation, fine grain and cloud shadows */
function patchGround(mat, U, macro) {
  mat.onBeforeCompile = (sh) => {
    for (const k of ['uNoise', 'uToGround', 'uOff', 'uShadow', 'uCover', 'uMacro', 'uLift']) sh.uniforms[k] = U[k];
    sh.vertexShader = 'uniform mat4 uToGround;\nvarying vec3 vGP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_INSTANCING
  vGP = (uToGround * modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vGP = (uToGround * modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`);
    sh.fragmentShader = 'uniform sampler2D uNoise; uniform float uOff; uniform vec4 uShadow; uniform vec2 uCover; uniform vec4 uMacro; uniform vec3 uLift;\nvarying vec3 vGP;\n' + CLOUD_GLSL + SHADOW_GLSL +
      sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + (macro ? `{
  vec2 ap = vec2(vGP.x, vGP.y + uOff);
  float m = texture2D(uNoise, ap / 3300.).g, m2 = texture2D(uNoise, ap / 1150. + .5).r, f = texture2D(uNoise, ap / 150.).a;
  diffuseColor.rgb *= 1. + uMacro.x * (m * 2. - 1.) + uMacro.y * (f * 2. - 1.);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.02, .86), clamp((m2 - .45) * 2.2, 0., 1.) * uMacro.z);
}` : ''))
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ float csh = cloudShadow(vGP.xy); reflectedLight.directDiffuse *= csh; reflectedLight.indirectDiffuse *= mix(1., csh, .4); }`)
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * (uLift.x * clamp((diffuseColor.r - diffuseColor.b) * 4., 0., 1.) + uLift.y);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'skyGround' + (macro ? 'M' : 'P');
  return mat;
}

// ------------------------------------------------------------------ small canvas sprites used while painting
let SPR = null;
function sprites() {
  if (SPR) return SPR;
  const mk = (stops) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c; };
  SPR = {
    soft: mk([[0, 'rgba(0,0,0,1)'], [.45, 'rgba(0,0,0,.75)'], [1, 'rgba(0,0,0,0)']]),
    pool: mk([[0, 'rgba(255,214,150,.95)'], [.35, 'rgba(255,190,120,.45)'], [1, 'rgba(255,170,100,0)']]),
    cool: mk([[0, 'rgba(190,220,255,.9)'], [.4, 'rgba(150,190,255,.35)'], [1, 'rgba(150,190,255,0)']]),
  };
  return SPR;
}

// ------------------------------------------------------------------ procedural props (cheap, vertex-coloured)
function paint(geo, hex, k = 1) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex).multiplyScalar(k), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const key of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(key)) geo.deleteAttribute(key);
  return geo;
}
/** a little house: 1 long (x), d deep (y), walls h high, gable roof */
function houseGeo(wall, roof, d = .7, h = .5, ridge = .85) {
  const body = new THREE.BoxGeometry(1, d, h); body.translate(0, 0, h / 2);
  const o = .07, hw = .5 + o, hd = d / 2 + o, z0 = h - .04, z1 = ridge;
  const v = [
    -hw, 0, z1, hw, 0, z1, hw, hd, z0, -hw, 0, z1, hw, hd, z0, -hw, hd, z0,
    -hw, 0, z1, -hw, -hd, z0, hw, -hd, z0, -hw, 0, z1, hw, -hd, z0, hw, 0, z1,
    .5, -d / 2, h, .5, d / 2, h, .5, 0, z1 - .02, -.5, d / 2, h, -.5, -d / 2, h, -.5, 0, z1 - .02,
  ];
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); rg.computeVertexNormals();
  const roofG = paint(rg, roof);
  // gables in the wall colour
  const col = roofG.attributes.color, wc = new THREE.Color(wall);
  for (let i = 12; i < 18; i++) col.setXYZ(i, wc.r, wc.g, wc.b);
  const g = mergeGeometries([paint(body, wall), roofG]); g.computeVertexNormals();
  return g;
}
function siloGeo() {
  const c = new THREE.CylinderGeometry(.5, .5, 1, 12, 1, true); c.rotateX(Math.PI / 2); c.translate(0, 0, .5);
  const d = new THREE.SphereGeometry(.5, 12, 4, 0, TAU, 0, Math.PI / 2); d.rotateX(Math.PI / 2); d.translate(0, 0, 1);
  return mergeGeometries([paint(c, '#c9ccd2'), paint(d, '#dfe2e6')]);
}
/** a lumpy tree crown (or gumdrop) seen from above: radius 1, ~.8 high, grey shades for instance colours */
function canopyGeo(seed, lumps = .16, h = .8) {
  const g = new THREE.SphereGeometry(1, 9, 5, 0, TAU, 0, Math.PI * .62);
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position, r = mulberry(seed);
  const jit = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
    let k = jit.get(key); if (k == null) { k = 1 + (r() - .5) * 2 * lumps; jit.set(key, k); }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, (p.getZ(i) + .31) * k * h);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  const n = ng.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const z = ng.attributes.position.getZ(i); const k = .58 + .5 * clamp(z / (1.2 * h), 0, 1); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ng.deleteAttribute('uv');
  return ng;
}
let PROC = null;
function procGeos() {
  if (PROC) return PROC;
  PROC = {
    canopy: canopyGeo(7), canopy2: canopyGeo(19, .22, .7), gumdrop: canopyGeo(31, .04, 1.15),
    house: houseGeo('#efe6d6', '#b4543c'), house2: houseGeo('#e8e2d6', '#7a7f88'), house3: houseGeo('#f1e9d2', '#9a5a3c'),
    barn: houseGeo('#a8402f', '#5d6066', .55, .55, .95), silo: siloGeo(),
    ginger: houseGeo('#c98a52', '#fff6ee', .72, .5, .9), ginger2: houseGeo('#b8773f', '#ff9fcf', .72, .5, .9),
    hut: houseGeo('#c9a36a', '#d8c27a', .8, .38, .78),
  };
  return PROC;
}

// ------------------------------------------------------------------ glowing lights (street lamps, cars, beacons)
const GLOW_VS = `
attribute vec3 aCol; attribute float aSize; attribute vec4 aMove; attribute vec2 aPh;
uniform float uTime, uPx;
varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  vec3 p = position; float a = 1.;
  if (aMove.w > 0.) {
    float s = mod(aPh.x * aMove.w + uTime * aMove.z, aMove.w);
    p.xy += aMove.xy * s;
    a = smoothstep(0., 40., s) * smoothstep(aMove.w, aMove.w - 40., s);
  } else if (aPh.y > 0.) {
    float k = fract(uTime * aPh.y + aPh.x); a = .12 + .88 * smoothstep(.0, .05, k) * smoothstep(.22, .12, k);
  }
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
  gl_PointSize = aSize * uPx / -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  vCol = vec4(aCol, a);
  #include <fog_vertex>
}`;
const GLOW_FS = `
uniform float uGain;
varying vec4 vCol;
#include <fog_pars_fragment>
void main() {
  vec2 d = gl_PointCoord - .5; float r2 = dot(d, d) * 4.;
  float g = exp(-r2 * 5.) * .55 + exp(-r2 * 40.);
  if (g * vCol.a < .01) discard;
  vec3 c = vCol.rgb * g * vCol.a * uGain;
  #ifdef USE_FOG
    c *= 1. - .75 * smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;
function glowMaterial(U) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uGain: { value: 1 }, uTime: { value: 0 }, uPx: { value: 1 } }]),
    vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  });
}
function glowPoints(list, mat) {
  const n = list.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), mv = new Float32Array(n * 4), ph = new Float32Array(n * 2);
  const c = new THREE.Color();
  list.forEach((L, i) => {
    pos[i * 3] = L.x; pos[i * 3 + 1] = L.y; pos[i * 3 + 2] = L.z || 4;
    c.set(L.col); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    size[i] = L.size || 8;
    if (L.move) { mv[i * 4] = L.move[0]; mv[i * 4 + 1] = L.move[1]; mv[i * 4 + 2] = L.move[2]; mv[i * 4 + 3] = L.move[3]; }
    ph[i * 2] = L.ph || 0; ph[i * 2 + 1] = L.blink || 0;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aMove', new THREE.BufferAttribute(mv, 4)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 2));
  const p = new THREE.Points(g, mat); p.frustumCulled = false; p.renderOrder = 1;
  return p;
}

// =====================================================================================================
//  LAND: chunks of painted ground + instanced props, streamed in ahead of the planes
// =====================================================================================================
const CL = 2048, CW = 4096;   // chunk length (along the flight) and width, in world units

class Chunks {
  constructor(o) {
    Object.assign(this, o);   // { env, U, depth, gen, hasTex, P }
    this.off = 0; this.list = [];
    this.group = new THREE.Group(); this.group.position.z = -o.depth; o.parent.add(this.group);
    this.planeGeo = o.hasTex ? new THREE.PlaneGeometry(CW, CL) : null;
    for (let k = 0; k < 3; k++) { const c = this.makeChunk(); this.list.push(c); this.start(c, -1024 + k * CL); }
    this.finish(this.list[0]); this.finish(this.list[1]);
  }
  ppu() { return this.env.Q().detail < .5 ? .25 : .5; }
  makeChunk() {
    const c = { group: new THREE.Group(), props: [], islands: [], y0: 0, ready: false };
    if (this.hasTex) {
      c.canvas = document.createElement('canvas');
      c.mat = patchGround(new THREE.MeshLambertMaterial({ color: 0xffffff }), this.U, true);
      c.mesh = new THREE.Mesh(this.planeGeo, c.mat); c.mesh.position.y = CL / 2; c.group.add(c.mesh);
    }
    this.group.add(c.group);
    return c;
  }
  start(c, y0) {
    for (const m of c.props) { c.group.remove(m); if (m.isInstancedMesh) m.dispose(); if (m.ownGeo) m.geometry.dispose(); }
    c.props = []; c.islands = [];
    c.y0 = y0; c.ready = false; c.group.visible = false;
    let g = null;
    if (this.hasTex) {
      const ppu = this.ppu(), w = CW * ppu, h = CL * ppu;
      if (c.canvas.width !== w || c.canvas.height !== h || !c.tex) {
        c.canvas.width = w; c.canvas.height = h;
        if (c.tex) c.tex.dispose();
        c.tex = new THREE.CanvasTexture(c.canvas); c.tex.colorSpace = THREE.SRGBColorSpace;
        c.tex.anisotropy = Math.min(8, this.env.renderer.capabilities.getMaxAnisotropy());
        c.mat.map = c.tex; c.mat.needsUpdate = true;
      }
      g = c.canvas.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      c.ppu = ppu;
    }
    const ctx = { g, y0, ppu: c.ppu, P: this.P, detail: this.env.Q().detail, items: new Map(), all: [], lights: [], islands: c.islands, parts: [], env: this.env };
    if (g) g.setTransform(ctx.ppu, 0, 0, -ctx.ppu, CW / 2 * ctx.ppu, (y0 + CL) * ctx.ppu);
    c.ctx = ctx; c.gen = this.gen(ctx);
  }
  step(c, until) {
    while (!c.ready) {
      const r = c.gen.next();
      if (r.done) { this.complete(c); return true; }
      if (performance.now() > until) return false;
    }
    return true;
  }
  finish(c) { if (!c.ready) this.step(c, Infinity); }
  complete(c) {
    c.ready = true; c.gen = null;
    const ctx = c.ctx; c.ctx = null;
    if (c.tex) c.tex.needsUpdate = true;
    const E = this.env, M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    for (const [key, list] of ctx.items) {
      const geo = E.models[key]; if (!geo || !list.length) continue;
      const im = new THREE.InstancedMesh(geo, E.procKeys.has(key) ? E.procMat : E.propMat, list.length);
      list.forEach((it, i) => {
        e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e);
        M.compose(p.set(it.x, it.y - c.y0, it.z || 0), q, s.set(it.s * (it.sx || 1), it.s * (it.sy || 1), it.s * (it.sz || 1)));
        im.setMatrixAt(i, M);
        im.setColorAt(i, col.set(it.col || '#ffffff'));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      c.group.add(im); c.props.push(im);
    }
    if (ctx.lights.length) {
      const pts = glowPoints(ctx.lights.map(L => ({ ...L, y: L.y - c.y0 })), E.glowMat); pts.ownGeo = true;
      c.group.add(pts); c.props.push(pts);
    }
    if (ctx.parts.length) {
      const geo = mergeGeometries(ctx.parts); ctx.parts.forEach(g => g.dispose());
      const m = new THREE.Mesh(geo, E.islandMat); m.ownGeo = true; m.position.y = -c.y0;
      c.group.add(m); c.props.push(m);
    }
  }
  update(dt, speed) {
    this.off += speed * dt;
    let low = this.list[0], top = this.list[0];
    for (const c of this.list) { if (c.y0 < low.y0) low = c; if (c.y0 > top.y0) top = c; }
    if (low.y0 + CL - this.off < -1000) this.start(low, top.y0 + CL);
    const until = performance.now() + 3;
    for (const c of this.list) {
      if (c.ready) continue;
      if (c.y0 - this.off < 2500) this.finish(c); else this.step(c, until);
    }
    for (const c of this.list) {
      c.group.position.y = c.y0 - this.off;
      c.group.visible = c.ready && c.y0 - this.off < 2700 && c.y0 + CL - this.off > -1100;
    }
  }
  /** islands near the screen, in group coordinates (for the water shader) */
  nearIslands(out) {
    out.length = 0;
    for (const c of this.list) if (c.ready) for (const I of c.islands) { const y = I.y - this.off; if (y > -900 && y < 2900) out.push(I.x, y, I.reef ? -I.R : I.R, I.s); }
    return out;
  }
  dispose() {
    for (const c of this.list) { this.start(c, 0); c.gen = null; if (c.tex) c.tex.dispose(); if (c.mat) c.mat.dispose(); c.canvas = null; }
    if (this.planeGeo) this.planeGeo.dispose();
  }
}

// ---- helpers for painting
function path(g, poly) { g.beginPath(); g.moveTo(poly[0][0], poly[0][1]); for (let i = 1; i < poly.length; i++) g.lineTo(poly[i][0], poly[i][1]); g.closePath(); }
function inPoly(x, y, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function bbox(poly) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of poly) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; }
function centroid(poly) { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; }
function randIn(poly, r, bb, inset = 0) {
  const [cx, cy] = centroid(poly);
  for (let k = 0; k < 12; k++) {
    let x = lerp(bb[0], bb[2], r()), y = lerp(bb[1], bb[3], r());
    if (inset) { x = lerp(x, cx, inset); y = lerp(y, cy, inset); }
    if (inPoly(x, y, poly)) return [x, y];
  }
  return null;
}
/** lines filling a polygon, parallel to (dx, dy), `sp` apart (call inside a clip) */
function hatch(g, poly, dx, dy, sp, phase = 0) {
  const [cx, cy] = centroid(poly); let R = 0; for (const [x, y] of poly) R = Math.max(R, Math.hypot(x - cx, y - cy));
  const nx = -dy, ny = dx;
  g.beginPath();
  for (let t = -R + (phase % sp); t <= R; t += sp) { const px = cx + nx * t, py = cy + ny * t; g.moveTo(px - dx * R, py - dy * R); g.lineTo(px + dx * R, py + dy * R); }
  g.stroke();
}
function addItem(ctx, it) {
  ctx.all.push(it);
  if (it.y < ctx.y0 || it.y >= ctx.y0 + CL) return;
  let l = ctx.items.get(it.k); if (!l) ctx.items.set(it.k, l = []);
  l.push(it);
}
/** paint the shadows of all props near the chunk: soft blobs for trees, hard shapes for buildings */
function paintShadows(g, items, dark = '#0c1408', soft = .5, hard = .36) {
  const S = sprites().soft;
  for (const it of items) {
    if (it.sh !== 'soft') continue;
    const h = it.h * .55, r = it.r * 1.2;
    g.globalAlpha = soft * (it.sa || 1);
    g.drawImage(S, it.x + SX * h - r, it.y + SY * h - r, r * 2, r * 2);
  }
  g.globalAlpha = hard; g.fillStyle = dark; g.beginPath();
  for (const it of items) {
    if (it.sh !== 'box') continue;
    const c = Math.cos(it.rz || 0), s = Math.sin(it.rz || 0), hw = it.fw / 2, hd = it.fd / 2;
    const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [it.x + a * c - b * s, it.y + a * s + b * c]);
    const n = it.h > 60 ? 8 : 4;
    for (let k = 0; k <= n; k++) {
      const ox = SX * it.h * k / n, oy = SY * it.h * k / n;
      g.moveTo(pts[0][0] + ox, pts[0][1] + oy); for (let i = 1; i < 4; i++) g.lineTo(pts[i][0] + ox, pts[i][1] + oy); g.closePath();
    }
  }
  g.fill('nonzero');
  g.globalAlpha = 1;
}

// ---- the shape of the land: a gently rotated, jittered grid of fields, a river, roads and villages
function landParams(seed, cs) {
  const h = k => hash3(seed, k, 911);
  return {
    seed, cs, rot: (h(1) - .5) * .4,
    river: [lerp(-800, 800, h(2)), lerp(380, 700, h(3)), lerp(1500, 2300, h(4)), h(5) * TAU, lerp(110, 240, h(6)), lerp(480, 760, h(7)), h(8) * TAU],
    road: [lerp(-1000, 1000, h(9)), lerp(260, 520, h(10)), lerp(1700, 2600, h(11)), h(12) * TAU, 70, lerp(600, 900, h(13)), h(14) * TAU],
    cross: 1250,
  };
}
const wave = (Y, a) => a[0] + a[1] * Math.sin(Y / a[2] + a[3]) + a[4] * Math.sin(Y / a[5] + a[6]);
const riverW = (Y) => 34 + 12 * Math.sin(Y / 640);
function crossRoad(P, k) {
  const h = j => hash3(P.seed, k, 40 + j);
  return { k, Y: k * P.cross + (h(1) - .5) * 420, A: 40 + h(2) * 110, ph: h(3) * TAU, L: 560 + h(4) * 400, dirt: h(5) < .28 };
}
const crossY = (cr, x) => cr.Y + cr.A * Math.sin(x / cr.L + cr.ph);
function corner(P, i, j) {
  const jx = (hash3(i, j, P.seed + 1) - .5) * .5 * P.cs, jy = (hash3(i, j, P.seed + 2) - .5) * .5 * P.cs;
  const x = i * P.cs + jx, y = j * P.cs + jy, c = Math.cos(P.rot), s = Math.sin(P.rot);
  return [x * c - y * s, x * s + y * c];
}
function cellsIn(P, x0, y0, x1, y1) {
  const c = Math.cos(-P.rot), s = Math.sin(-P.rot);
  let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9;
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const a = x * c - y * s, b = x * s + y * c; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const out = [];
  for (let j = Math.floor(b0 / P.cs) - 1; j <= Math.ceil(b1 / P.cs); j++) for (let i = Math.floor(a0 / P.cs) - 1; i <= Math.ceil(a1 / P.cs); i++) {
    const poly = [corner(P, i, j), corner(P, i + 1, j), corner(P, i + 1, j + 1), corner(P, i, j + 1)];
    const bb = bbox(poly);
    if (bb[2] < x0 || bb[0] > x1 || bb[3] < y0 || bb[1] > y1) continue;
    const [cx, cy] = centroid(poly);
    out.push({ i, j, poly, bb, cx, cy });
  }
  return out;
}
function nearRoadOrRiver(P, x, Y, crosses, pad = 0) {
  if (Math.abs(x - wave(Y, P.river)) < riverW(Y) / 2 + 10 + pad) return true;
  if (Math.abs(x - wave(Y, P.road)) < 10 + pad) return true;
  for (const cr of crosses) if (Math.abs(Y - crossY(cr, x)) < 9 + pad) return true;
  return false;
}
function polyline(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); }

// ---- styles: farmland and candy land share the layout, not the paint
const FARM = {
  base: '#6f9a4c',
  crops: [
    { w: 3, c: '#78a24a', r: '#678f3e', sp: 5 }, { w: 2, c: '#8fb158', r: '#7fa24c', sp: 4 },
    { w: 3, c: '#c9b56c', r: '#b39d57', sp: 4, tram: true }, { w: 2, c: '#d6c584', r: '#c2ae6b', sp: 3.5, tram: true },
    { w: 2, c: '#9e7d58', r: '#866644', sp: 3 }, { w: 1, c: '#8a6c4c', r: '#77593c', sp: 3.5 },
    { w: 3, c: '#6a964a', pasture: true }, { w: 2, c: '#7ea553', pasture: true },
    { w: .6, c: '#d4c55c', r: '#c1af4c', sp: 4 }, { w: 1.2, c: '#b2aa6c', r: '#a0975c', sp: 3 },
  ],
  forest: { floor: '#283f24', crowns: ['#365f30', '#3f6935', '#30572b', '#467339', '#2a4f26', '#4d773c'], hi: '#5f8a48' },
  kenneyTint: ['#b8e09a', '#c3e39c', '#aed992', '#c9dc95'],
  tree3d: ['#52823e', '#5d8c45', '#46773a', '#699447', '#4a7d3f', '#7c9a45'],
  hedge: { base: '#3b6130', bump: ['#44703a', '#3d6834', '#4b783d'], hi: '#679550', shadow: 'rgba(12,24,8,.42)' },
  river: { bank: '#56783f', mud: '#9c936c', water: '#3c6d88', mid: '#4a819e', hi: 'rgba(220,240,255,.22)' },
  road: { edge: '#5b5952', top: '#8f8c84', line: 'rgba(245,240,225,.85)', dirt: '#c4b18a' },
  gardens: ['#86ab5c', '#93b766', '#7b9f55', '#a3a879', '#9aa06d'],
  houses: ['house', 'house', 'house3', 'house2'],
  shadow: '#0d1709',
};
const CANDY = {
  base: '#f7d3e6',
  crops: [
    { w: 2, c: '#a9e5cb', pat: 'dots', d: '#ffffff' }, { w: 2, c: '#f9c2da', pat: 'sprinkles' }, { w: 2, c: '#d8c8f3', pat: 'stripes', d: '#e9ddfb' },
    { w: 2, c: '#fbe7a6', pat: 'swirl', d: '#fff5cf' }, { w: 1.5, c: '#fdd3b6', pat: 'dots', d: '#ffb08a' }, { w: 1.5, c: '#c2e2fb', pat: 'sprinkles' },
    { w: 1.3, c: '#e4b06f', pat: 'waffle', d: '#c88d4f' }, { w: 1.2, c: '#7d4b33', pat: 'choc', d: '#94603f' }, { w: 1, c: '#ffd0e4', pat: 'checker', d: '#ffffff' },
    { w: 1.2, c: '#fbf0dc', pat: 'swirl', d: '#ffd6e8' },
  ],
  forest: { floor: '#b4e4c8', crowns: ['#ffadc8', '#ffd3a4', '#bfe0ff', '#d8c4ff', '#b3eec9', '#ffbcb2', '#fff0aa'], hi: '#ffffff' },
  tree3d: ['#f3a9c0', '#f5c894', '#a9d3f0', '#c9b6ee', '#a6dcb8', '#f2b2a8', '#f2dc9c'],   // soft pastels: the enemy bullets stay the loudest pink
  river: { bank: '#fff4e4', mud: '#f2d4b4', water: '#6e3f2a', mid: '#87533a', hi: 'rgba(255,230,210,.35)' },
  road: { edge: '#ecbfd3', top: '#fffaf4', stripe: '#f4a6c2' },
  gardens: ['#ffe3f0', '#e2f7ec', '#fff4cf', '#e8defb'],
  houses: ['ginger', 'ginger2'],
  shadow: '#5a2a48',
  sprinkles: ['#ff5d8f', '#3fa7ff', '#ffd23f', '#2ecc71', '#a66bff', '#ff8a3d', '#ffffff'],
};

function paintField(g, poly, crop, r, candy) {
  g.fillStyle = crop.c; path(g, poly); g.fill();
  const [a, b] = longestEdge(poly), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
  if (r() < .3) { const t = dx; dx = -dy; dy = t; }
  g.save(); path(g, poly); g.clip();
  if (!candy) {
    if (crop.r) {
      g.strokeStyle = crop.r; g.lineWidth = 1.5; g.globalAlpha = .6; hatch(g, poly, dx, dy, crop.sp, r() * 10);
      if (crop.tram) { g.strokeStyle = 'rgba(80,70,40,.35)'; g.globalAlpha = 1; g.lineWidth = 1.2; hatch(g, poly, dx, dy, 24, r() * 24); }
    } else if (crop.pasture) {
      const bb = bbox(poly);
      for (let i = 0; i < 26; i++) { g.globalAlpha = .12 + r() * .12; g.fillStyle = r() < .5 ? '#4f7d38' : '#9cbf6a'; g.beginPath(); g.arc(lerp(bb[0], bb[2], r()), lerp(bb[1], bb[3], r()), 6 + r() * 22, 0, TAU); g.fill(); }
      // a few grazing animals
      g.globalAlpha = .9; g.fillStyle = r() < .5 ? '#f4f1e8' : '#6b4a33';
      const n = r() < .5 ? 0 : 3 + Math.floor(r() * 8), herd = [lerp(bb[0], bb[2], .3 + r() * .4), lerp(bb[1], bb[3], .3 + r() * .4)];
      for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse(herd[0] + (r() - .5) * 60, herd[1] + (r() - .5) * 60, 2.2, 1.4, r() * 3, 0, TAU); g.fill(); }
    }
  } else {
    const bb = bbox(poly);
    g.globalAlpha = .3;
    if (crop.pat === 'dots') { g.fillStyle = crop.d; for (let y = bb[1]; y < bb[3]; y += 16) for (let x = bb[0] + ((y / 16) % 2) * 8; x < bb[2]; x += 16) { g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); } }
    else if (crop.pat === 'stripes') { g.strokeStyle = crop.d; g.lineWidth = 6; hatch(g, poly, .7, .7, 16); }
    else if (crop.pat === 'swirl') { g.strokeStyle = crop.d; g.lineWidth = 3; for (let i = 0; i < 7; i++) { const cx = lerp(bb[0], bb[2], r()), cy = lerp(bb[1], bb[3], r()); g.beginPath(); for (let t = 0; t < 14; t += .3) g.lineTo(cx + Math.cos(t) * t * 2.6, cy + Math.sin(t) * t * 2.6); g.stroke(); } }
    else if (crop.pat === 'waffle') { g.globalAlpha = .45; g.strokeStyle = crop.d; g.lineWidth = 2.5; hatch(g, poly, dx, dy, 12); hatch(g, poly, -dy, dx, 12); }
    else if (crop.pat === 'choc') { g.globalAlpha = .6; g.strokeStyle = '#5e3523'; g.lineWidth = 3; hatch(g, poly, dx, dy, 34); hatch(g, poly, -dy, dx, 34); g.strokeStyle = crop.d; g.lineWidth = 1.5; g.globalAlpha = .6; hatch(g, poly, dx, dy, 34, 3); hatch(g, poly, -dy, dx, 34, 3); }
    else if (crop.pat === 'checker') { g.fillStyle = crop.d; for (let y = bb[1]; y < bb[3]; y += 14) for (let x = bb[0] + (Math.floor(y / 14) % 2) * 14; x < bb[2]; x += 28) g.fillRect(x, y, 14, 14); }
    else if (crop.pat === 'sprinkles') { g.globalAlpha = .6; g.lineWidth = 2.2; g.lineCap = 'round'; const n = (bb[2] - bb[0]) * (bb[3] - bb[1]) / 300 / CANDY.sprinkles.length; for (const sc of CANDY.sprinkles) { g.strokeStyle = sc; g.beginPath(); for (let i = 0; i < n; i++) { const x = lerp(bb[0], bb[2], r()), y = lerp(bb[1], bb[3], r()), a2 = r() * TAU; g.moveTo(x, y); g.lineTo(x + Math.cos(a2) * 4, y + Math.sin(a2) * 4); } g.stroke(); } g.lineCap = 'butt'; }
  }
  g.restore(); g.globalAlpha = 1;
  g.strokeStyle = candy ? 'rgba(255,255,255,.7)' : 'rgba(40,55,25,.3)'; g.lineWidth = candy ? 2.5 : 1.4; path(g, poly); g.stroke();
}
function longestEdge(poly) {
  let best = 0, bi = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > best) { best = d; bi = i; } }
  return [poly[bi], poly[(bi + 1) % poly.length]];
}
function splitCell(cell, r) {
  const h = r();
  if (h < .42) return [cell.poly];
  const [a, b, c, d] = cell.poly, n = h < .8 ? 2 : 3;
  const along = Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(d[0] - a[0], d[1] - a[1]);
  const L = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  const out = []; let t0 = 0;
  for (let k = 1; k <= n; k++) {
    const t1 = k === n ? 1 : k / n + (r() - .5) * .18;
    out.push(along ? [L(a, b, t0), L(a, b, t1), L(d, c, t1), L(d, c, t0)] : [L(a, d, t0), L(b, c, t0), L(b, c, t1), L(a, d, t1)]);
    t0 = t1;
  }
  return out;
}

/** farmland or candy land */
function* genLand(ctx, S, candy) {
  const { g, y0, P } = ctx, D = ctx.detail;
  const X0 = -CW / 2 - 120, X1 = CW / 2 + 120, Y0 = y0 - 160, Y1 = y0 + CL + 160;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = S.base; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore();
  const cells = cellsIn(P, X0, Y0, X1, Y1);
  const crosses = []; for (let k = Math.floor((Y0 - 600) / P.cross); k <= Math.ceil((Y1 + 600) / P.cross); k++) crosses.push(crossRoad(P, k));
  for (const cell of cells) {
    cell.forest = fbm2(cell.cx / 1700, cell.cy / 1700, P.seed + 11) > (candy ? .64 : .585);
    cell.farm = !cell.forest && hash3(cell.i, cell.j, P.seed + 77) < (candy ? 0 : .05) && !nearRoadOrRiver(P, cell.cx, cell.cy, crosses, 50);
  }
  yield;
  // fields
  let n = 0;
  for (const cell of cells) {
    if (cell.forest) continue;
    const r = mulberry(hash3(cell.i, cell.j, P.seed + 3) * 1e9);
    for (const poly of splitCell(cell, r)) paintField(g, poly, weighted(r, S.crops), r, candy);
    if (++n % 8 === 0) yield;
  }
  // forests (gumdrop groves in candy land)
  const F = S.forest;
  for (const cell of cells) {
    if (!cell.forest) continue;
    const r = mulberry(hash3(cell.i, cell.j, P.seed + 5) * 1e9), poly = cell.poly, bb = cell.bb;
    g.globalAlpha = .3; g.fillStyle = S.shadow; g.save(); g.translate(SX * 14, SY * 14); path(g, poly); g.fill(); g.restore(); g.globalAlpha = 1;
    g.fillStyle = F.floor; path(g, poly); g.fill();
    const step = candy ? 15 : 9.5;
    for (let y = bb[1] - 6; y < bb[3] + 6; y += step) for (let x = bb[0] - 6; x < bb[2] + 6; x += step) {
      const px = x + (r() - .5) * step, py = y + (r() - .5) * step;
      if (!inPoly(px, py, poly) || (candy && r() < .55)) continue;
      const rr = (candy ? 4.5 : 4.2) + r() * 3.4;
      g.fillStyle = pick(r, F.crowns); g.beginPath(); g.arc(px, py, rr, 0, TAU); g.fill();
      g.globalAlpha = candy ? .45 : .35; g.fillStyle = F.hi; g.beginPath(); g.arc(px - rr * .3, py + rr * .3, rr * .4, 0, TAU); g.fill(); g.globalAlpha = 1;
    }
    const nTrees = Math.round((candy ? 7 : 34) * D);
    for (let k = 0; k < nTrees; k++) {
      const pt = randIn(poly, r, bb); if (!pt) continue;
      if (candy && r() < .3) { const s = 26 + r() * 18; addItem(ctx, { k: pick(r, ['r-lollipop', 'r-candy-cane', 'r-candy-cane-green', 'r-popsicle']), x: pt[0], y: pt[1], s, rz: r() * TAU, col: '#f4eef6', sh: 'soft', h: s, r: s * .28 }); continue; }
      const s = (candy ? 7 : 6.5) + r() * 4.5;
      addItem(ctx, { k: candy ? 'gumdrop' : (r() < .6 ? 'canopy' : 'canopy2'), x: pt[0], y: pt[1], s, rz: r() * TAU, col: pick(r, S.tree3d), sh: null });
    }
    if (++n % 3 === 0) yield;
  }
  // hedgerows / icing piping along some field edges, with trees
  const H = S.hedge;
  for (const cell of cells) {
    for (let e = 0; e < 2; e++) {
      const a = cell.poly[0], b = cell.poly[e === 0 ? 1 : 3];
      const hh = hash3(cell.i, cell.j, P.seed + 20 + e);
      const r = mulberry(hh * 1e9 + 5);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
      if (candy) {
        if (hh > .5) continue;
        g.strokeStyle = 'rgba(160,90,130,.25)'; g.lineWidth = 6; g.beginPath(); g.moveTo(a[0] + SX * 3, a[1] + SY * 3); g.lineTo(b[0] + SX * 3, b[1] + SY * 3); g.stroke();
        g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        g.fillStyle = '#fff'; for (let t = 0; t < L; t += 6) { g.beginPath(); g.arc(a[0] + dx * t, a[1] + dy * t, 3, 0, TAU); g.fill(); }
        continue;
      }
      if (hh < .42) {
        g.strokeStyle = H.shadow; g.lineWidth = 7; g.beginPath(); g.moveTo(a[0] + SX * 6, a[1] + SY * 6); g.lineTo(b[0] + SX * 6, b[1] + SY * 6); g.stroke();
        g.strokeStyle = H.base; g.lineWidth = 4.5; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        for (let t = 0; t < L; t += 4.5) { const rr = 2 + r() * 1.8, x = a[0] + dx * t + (r() - .5) * 2, y = a[1] + dy * t + (r() - .5) * 2; g.fillStyle = pick(r, H.bump); g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); g.globalAlpha = .55; g.fillStyle = H.hi; g.beginPath(); g.arc(x - rr * .35, y + rr * .35, rr * .45, 0, TAU); g.fill(); g.globalAlpha = 1; }
        for (let t = 10 + r() * 20; t < L - 6; t += 16 + r() * 26) {
          if (r() > .5 * (D > .5 ? 1 : .6)) continue;
          const x = a[0] + dx * t, y = a[1] + dy * t;
          if (nearRoadOrRiver(P, x, y, crosses)) continue;
          const kind = r(), s = kind < .45 ? 7 + r() * 4 : 18 + r() * 10;
          addItem(ctx, kind < .45 ? { k: 'canopy', x, y, s, rz: r() * TAU, col: pick(r, S.tree3d), sh: 'soft', h: s * 1.4, r: s } : { k: r() < .5 ? 'r-tree' : 'r-tree-oak', x, y, s, rz: r() * TAU, col: pick(r, S.kenneyTint || ['#ffffff']), sh: 'soft', h: s, r: s * .34 });
        }
      } else if (hh < .52) {
        g.strokeStyle = S.road.dirt; g.lineWidth = 3.2; g.globalAlpha = .85; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.globalAlpha = 1;
      }
    }
    if (++n % 10 === 0) yield;
  }
  // lakes / ponds
  const LG = 1500;
  for (let gj = Math.floor(Y0 / LG) - 1; gj <= Math.ceil(Y1 / LG); gj++) for (let gi = -3; gi <= 2; gi++) {
    if (hash3(gi, gj, P.seed + 61) > .42) continue;
    const r = mulberry(hash3(gi, gj, P.seed + 62) * 1e9);
    const cx = gi * LG + LG / 2 + (r() - .5) * LG * .6, cy = gj * LG + LG / 2 + (r() - .5) * LG * .6, R = 50 + r() * 110;
    if (cy + R * 1.6 < Y0 || cy - R * 1.6 > Y1) continue;
    if (Math.abs(cx - wave(cy, P.river)) < R + 140 || Math.abs(cx - wave(cy, P.road)) < R + 60) continue;
    const pts = []; const ph = [r() * TAU, r() * TAU];
    for (let k = 0; k < 28; k++) { const a = k / 28 * TAU, rr = R * (1 + .22 * Math.sin(2 * a + ph[0]) + .12 * Math.sin(3 * a + ph[1])); pts.push([cx + Math.cos(a) * rr * 1.25, cy + Math.sin(a) * rr]); }
    const ring = (k, col) => { g.fillStyle = col; g.beginPath(); pts.forEach(([x, y], i) => { const X = cx + (x - cx) * k, Y = cy + (y - cy) * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); g.fill(); };
    if (candy) { ring(1.12, '#fff4e4'); ring(1.0, '#ff9fc6'); ring(.75, '#ffb6d4'); ring(.4, '#ffc9e0'); }
    else { ring(1.16, S.river.bank); ring(1.06, S.river.mud); ring(1.0, S.river.water); ring(.7, S.river.mid); ring(.35, '#5590ad'); }
    for (let k = 0; k < 10 * D; k++) {
      const a = r() * TAU, x = cx + Math.cos(a) * R * 1.25 * (1.18 + r() * .2), y = cy + Math.sin(a) * R * (1.18 + r() * .2), s = (candy ? 8 : 6.5) + r() * 4;
      addItem(ctx, { k: candy ? 'gumdrop' : 'canopy', x, y, s, rz: r() * TAU, col: pick(r, S.tree3d), sh: 'soft', h: s * 1.3, r: s });
    }
  }
  yield;
  // the river
  const RV = S.river, rp = [];
  for (let Y = Y0 - 30; Y <= Y1 + 30; Y += 10) rp.push([wave(Y, P.river), Y]);
  const strokeRiver = (extra, col, k = 1) => { g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; for (let i = 1; i < rp.length; i++) { g.lineWidth = riverW(rp[i][1]) * k + extra; g.beginPath(); g.moveTo(rp[i - 1][0], rp[i - 1][1]); g.lineTo(rp[i][0], rp[i][1]); g.stroke(); } };
  strokeRiver(22, RV.bank); strokeRiver(8, RV.mud); strokeRiver(0, RV.water); strokeRiver(0, RV.mid, .5);
  g.globalAlpha = 1; g.strokeStyle = RV.hi; g.lineWidth = 1.6; polyline(g, rp.map(([x, y]) => [x - riverW(y) * .22, y + 2])); g.stroke();
  g.lineCap = 'butt';
  {
    const r = mulberry(hash3(Math.floor(y0 / CL), 3, P.seed + 70) * 1e9);
    for (let Y = Y0; Y < Y1; Y += 11) {
      if (r() > .42 * (D > .5 ? 1 : .6)) continue;
      const side = r() < .5 ? -1 : 1, x = wave(Y, P.river) + side * (riverW(Y) / 2 + 13 + r() * 12);
      if (Math.abs(x - wave(Y, P.road)) < 16) continue;
      const s = (candy ? 7 : 6) + r() * 4;
      addItem(ctx, { k: candy ? 'gumdrop' : 'canopy', x, y: Y, s, rz: r() * TAU, col: pick(r, S.tree3d), sh: 'soft', h: s * 1.4, r: s });
    }
  }
  yield;
  // villages (gingerbread towns in candy land) where the main road meets a cross road, farmsteads in some fields
  const garden = [];
  for (const cr of crosses) {
    const r = mulberry(hash3(cr.k, 9, P.seed + 80) * 1e9);
    if (r() > .72) continue;
    let vy = cr.Y; for (let it = 0; it < 3; it++) vy = crossY(cr, wave(vy, P.road));
    const vx = wave(vy, P.road), big = r() < .4, Lm = big ? 330 : 200;
    if (vy + Lm + 60 < Y0 || vy - Lm - 60 > Y1) continue;
    const place = (x, y, ang, s, prob) => {
      if (r() > prob) return;
      if (Math.abs(x - wave(y, P.river)) < riverW(y) / 2 + 18) return;
      const k = pick(r, S.houses), ln = s, dp = s * .72;
      garden.push({ x, y, ang, w: ln + 10 + r() * 8, d: dp + 12 + r() * 8, col: pick(r, S.gardens) });
      addItem(ctx, { k, x, y, s: ln, rz: ang, col: '#ffffff', sh: 'box', h: ln * .8, fw: ln, fd: dp });
      if (r() < .35) { const t = 9 + r() * 5, a = ang + Math.PI / 2 * (r() < .5 ? 1 : -1); const tx = x + Math.cos(a) * ln * .9, ty = y + Math.sin(a) * ln * .9; addItem(ctx, { k: candy ? 'gumdrop' : 'canopy', x: tx, y: ty, s: t * .7, rz: r() * TAU, col: pick(r, S.tree3d), sh: 'soft', h: t, r: t * .7 }); }
    };
    for (let t = -Lm; t <= Lm; t += 17 + r() * 9) {
      const Y = vy + t, x = wave(Y, P.road), d = (wave(Y + 1, P.road) - wave(Y - 1, P.road)) / 2, L = Math.hypot(d, 1), tx = d / L, ty = 1 / L, ang = Math.atan2(ty, tx);
      const prob = .95 * Math.pow(1 - Math.abs(t) / Lm, .6);
      for (const side of [-1, 1]) {
        if (Math.abs(Y - crossY(cr, x)) < 22) continue;
        place(x + ty * side * (17 + r() * 5), Y - tx * side * (17 + r() * 5), ang, 11 + r() * 5, prob);
        if (big) place(x + ty * side * (46 + r() * 6), Y - tx * side * (46 + r() * 6), ang, 10 + r() * 5, prob * .55);
      }
    }
    for (let t = -Lm; t <= Lm; t += 17 + r() * 9) {
      const x = vx + t, Y = crossY(cr, x), d = (crossY(cr, x + 1) - crossY(cr, x - 1)) / 2, L = Math.hypot(1, d), tx = 1 / L, ty = d / L, ang = Math.atan2(ty, tx);
      const prob = .9 * Math.pow(1 - Math.abs(t) / Lm, .6);
      if (Math.abs(x - wave(Y, P.road)) < 22) continue;
      for (const side of [-1, 1]) place(x - ty * side * (17 + r() * 5), Y + tx * side * (17 + r() * 5), ang, 11 + r() * 5, prob);
    }
    if (!candy && big) addItem(ctx, { k: 'house2', x: vx + 40, y: vy + 40, s: 26, rz: r() * TAU, col: '#ffffff', sh: 'box', h: 22, fw: 26, fd: 18 });
    if (candy) for (let k = 0; k < 6; k++) { const a = r() * TAU, d = 40 + r() * Lm * .6, s = 26 + r() * 18; const x = vx + Math.cos(a) * d, y = vy + Math.sin(a) * d; if (nearRoadOrRiver(P, x, y, crosses, 8)) continue; addItem(ctx, { k: pick(r, ['r-cupcake', 'r-cake', 'r-sundae', 'r-ice-cream', 'r-donut', 'r-donut-choc']), x, y, s, rz: r() * TAU, col: '#f6f0f6', sh: 'soft', h: s * .7, r: s * .4 }); }
  }
  for (const cell of cells) {
    if (!cell.farm) continue;
    const r = mulberry(hash3(cell.i, cell.j, P.seed + 78) * 1e9), a = P.rot + (r() < .5 ? 0 : Math.PI / 2), c = Math.cos(a), s = Math.sin(a);
    const at = (u, v) => [cell.cx + u * c - v * s, cell.cy + u * s + v * c];
    garden.push({ x: cell.cx, y: cell.cy, ang: a, w: 80, d: 56, col: '#b5a888' });
    let [x, y] = at(-18, 8); addItem(ctx, { k: 'house', x, y, s: 15, rz: a, col: '#ffffff', sh: 'box', h: 12, fw: 15, fd: 10.5 });
    [x, y] = at(14, -8); addItem(ctx, { k: 'barn', x, y, s: 30, rz: a + Math.PI / 2, col: '#ffffff', sh: 'box', h: 28, fw: 30, fd: 16 });
    [x, y] = at(34, 14); addItem(ctx, { k: 'silo', x, y, s: 8, sz: 2.4, rz: 0, col: '#ffffff', sh: 'box', h: 19, fw: 8, fd: 8 });
    if (r() < .6) { [x, y] = at(34, 26); addItem(ctx, { k: 'silo', x, y, s: 7, sz: 2.2, rz: 0, col: '#ffffff', sh: 'box', h: 15, fw: 7, fd: 7 }); }
    for (let k = 0; k < 5; k++) { [x, y] = at(-44 + r() * 20, -30 + r() * 70); const t = 6 + r() * 4; addItem(ctx, { k: 'canopy', x, y, s: t, rz: r() * TAU, col: pick(r, S.tree3d), sh: 'soft', h: t * 1.4, r: t }); }
  }
  for (const G of garden) {
    g.save(); g.translate(G.x, G.y); g.rotate(G.ang); g.fillStyle = G.col; g.globalAlpha = candy ? .9 : .8; g.fillRect(-G.w / 2, -G.d / 2, G.w, G.d); g.restore();
  }
  g.globalAlpha = 1;
  yield;
  // roads (candy-cane roads in candy land)
  const RD = S.road;
  const road = (pts, w, dirt) => {
    if (candy) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      polyline(g, pts); g.strokeStyle = RD.edge; g.lineWidth = w + 4; g.stroke();
      g.strokeStyle = RD.top; g.lineWidth = w; g.stroke();
      g.setLineDash([7, 7]); g.strokeStyle = RD.stripe; g.lineWidth = w - 1; g.stroke(); g.setLineDash([]);
      g.lineCap = 'butt'; return;
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (dirt) { polyline(g, pts); g.strokeStyle = RD.dirt; g.lineWidth = w - 3; g.stroke(); g.lineCap = 'butt'; return; }
    polyline(g, pts); g.strokeStyle = RD.edge; g.lineWidth = w + 3; g.stroke();
    g.strokeStyle = RD.top; g.lineWidth = w; g.stroke();
    g.setLineDash([7, 9]); g.strokeStyle = RD.line; g.lineWidth = .9; g.stroke(); g.setLineDash([]);
    g.lineCap = 'butt';
  };
  const mp = []; for (let Y = Y0 - 20; Y <= Y1 + 20; Y += 12) mp.push([wave(Y, P.road), Y]);
  for (const cr of crosses) {
    if (cr.Y + cr.A + 20 < Y0 || cr.Y - cr.A - 20 > Y1) continue;
    const pts = []; for (let x = X0; x <= X1; x += 16) pts.push([x, crossY(cr, x)]);
    road(pts, cr.dirt ? 9 : 9.5, cr.dirt);
  }
  road(mp, 12, false);
  yield;
  // shadows of all the props near this chunk
  paintShadows(g, ctx.all, S.shadow, candy ? .35 : .5, candy ? .22 : .36);
}

/** a stormy city at night: streets, lamps, traffic, flat roofs, parks, a canal and towers */
function* genCity(ctx) {
  const { g, y0, P } = ctx, D = ctx.detail, PIT = 150;
  const mod = (a, n) => ((a % n) + n) % n;
  const swx = i => mod(i, 4) === 0 ? 34 : 22, swy = j => mod(j, 5) === 0 ? 34 : 22;
  const Y0 = y0 - 200, Y1 = y0 + CL + 200;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1e2232'; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore();
  const canal = [P.river[0] * .5, 300 + P.river[1] * .3, 2100, P.river[3], 60, 700, P.river[6]], cw = 74;
  const own = (Y) => Y >= y0 && Y < y0 + CL;
  const j0 = Math.floor(Y0 / PIT), j1 = Math.ceil(Y1 / PIT), i0 = -15, i1 = 14;
  const roofs = ['#505870', '#475068', '#5b627a', '#55556a', '#434c60', '#625d76', '#4c5468'];
  const pools = [];
  let n = 0;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const bx0 = i * PIT + swx(i) / 2, bx1 = (i + 1) * PIT - swx(i + 1) / 2, by0 = j * PIT + swy(j) / 2, by1 = (j + 1) * PIT - swy(j + 1) / 2;
    const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
    g.fillStyle = '#363b4d'; g.fillRect(bx0, by0, bx1 - bx0, by1 - by0);   // pavement
    const ix0 = bx0 + 5, iy0 = by0 + 5, iw = bx1 - bx0 - 10, ih = by1 - by0 - 10;
    if (Math.abs(cx - wave(cy, canal)) < cw / 2 + 80) continue;
    const r = mulberry(hash3(i, j, P.seed + 9) * 1e9), h = r();
    const down = fbm2(cx / 1500, cy / 1500, P.seed + 4);
    if (down > .58 && h < .75) {
      // a tower on a plaza
      g.fillStyle = '#3b4052'; g.fillRect(ix0, iy0, iw, ih);
      g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1; g.beginPath(); for (let x = ix0; x < ix0 + iw; x += 8) { g.moveTo(x, iy0); g.lineTo(x, iy0 + ih); } g.stroke();
      const s = lerp(150, 300, clamp((down - .56) / .3, 0, 1)) * (.8 + r() * .3), k = pick(r, ['sky-a', 'sky-b', 'sky-c', 'sky-d', 'sky-e']);
      const bb = ctx.env.models[k]?.boundingBox, fw = bb ? (bb.max.x - bb.min.x) * s : 60, fd = bb ? (bb.max.y - bb.min.y) * s : 60;
      const sc = Math.min(1, (iw - 6) / Math.max(fw, fd));
      if (r() < D) {
        addItem(ctx, { k, x: cx, y: cy, s: s * sc, rz: Math.floor(r() * 4) * Math.PI / 2, col: '#ffffff', sh: 'ao', fw: fw * sc, fd: fd * sc, h: s });
        if (own(cy)) ctx.lights.push({ x: cx + (r() - .5) * fw * sc * .5, y: cy + (r() - .5) * fd * sc * .5, z: s * sc + 3, col: '#ff3b30', size: 14, blink: .55 + r() * .3, ph: r() });
      } else roof(g, r, ix0 + 6, iy0 + 6, iw - 12, ih - 12, roofs, true);
    } else if (h < .12) {
      // a park
      g.fillStyle = '#26402d'; g.fillRect(ix0, iy0, iw, ih);
      g.strokeStyle = '#47505e'; g.lineWidth = 3; g.beginPath(); g.moveTo(ix0, iy0 + ih * r()); g.quadraticCurveTo(cx, cy + (r() - .5) * 60, ix0 + iw, iy0 + ih * r()); g.stroke();
      g.beginPath(); g.moveTo(ix0 + iw * r(), iy0); g.quadraticCurveTo(cx + (r() - .5) * 60, cy, ix0 + iw * r(), iy0 + ih); g.stroke();
      if (r() < .4) { g.fillStyle = '#1b2b3f'; g.beginPath(); g.ellipse(cx + (r() - .5) * 30, cy + (r() - .5) * 30, 16 + r() * 10, 12 + r() * 6, r() * 3, 0, TAU); g.fill(); }
      for (let k = 0; k < 40; k++) { const x = ix0 + r() * iw, y = iy0 + r() * ih; g.fillStyle = pick(r, ['#2f5236', '#365c3c', '#2a4a31']); g.beginPath(); g.arc(x, y, 3 + r() * 4, 0, TAU); g.fill(); }
      for (let k = 0; k < 9 * D; k++) { const x = ix0 + 8 + r() * (iw - 16), y = iy0 + 8 + r() * (ih - 16), s = 6 + r() * 4; addItem(ctx, { k: 'canopy', x, y, s, rz: r() * TAU, col: pick(r, ['#3f6b46', '#4a7550', '#36603f']), sh: 'soft', h: s * 1.3, r: s, sa: .5 }); }
      for (let k = 0; k < 4; k++) { const x = ix0 + r() * iw, y = iy0 + r() * ih; pools.push([x, y, 16, 'pool']); if (own(y)) ctx.lights.push({ x, y, z: 6, col: '#ffe2b0', size: 8 }); }
    } else if (h < .2) {
      // a car park
      g.fillStyle = '#2d3143'; g.fillRect(ix0, iy0, iw, ih);
      g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = .8; g.beginPath();
      for (let y = iy0 + 8; y < iy0 + ih - 8; y += 26) for (let x = ix0 + 4; x < ix0 + iw - 4; x += 7) { g.moveTo(x, y); g.lineTo(x, y + 10); }
      g.stroke();
      for (let y = iy0 + 8; y < iy0 + ih - 8; y += 26) for (let x = ix0 + 4; x < ix0 + iw - 10; x += 7) if (r() < .55) { g.fillStyle = pick(r, ['#8a93a8', '#b54a4a', '#3f6fb0', '#d8d8d8', '#2b2f3a', '#c9a34a']); g.fillRect(x + 1.2, y + 1.5, 4.6, 7.5); g.fillStyle = 'rgba(20,25,40,.6)'; g.fillRect(x + 1.6, y + 5.2, 3.8, 1.8); }
    } else if (h < .34 && down > .38) {
      // a 3D office block
      g.fillStyle = '#383d4f'; g.fillRect(ix0, iy0, iw, ih);
      if (r() < D * 1.2) {
        const k = pick(r, ['b-a', 'b-b', 'b-c', 'b-d', 'b-f', 'b-g', 'b-h']), s = 60 + r() * 50;
        const bb = ctx.env.models[k]?.boundingBox, fw = bb ? (bb.max.x - bb.min.x) * s : 60, fd = bb ? (bb.max.y - bb.min.y) * s : 60;
        const sc = Math.min(1, (iw - 8) / Math.max(fw, fd));
        addItem(ctx, { k, x: cx, y: cy, s: s * sc, rz: Math.floor(r() * 4) * Math.PI / 2, col: '#ffffff', sh: 'ao', fw: fw * sc, fd: fd * sc, h: s });
      } else roof(g, r, ix0 + 4, iy0 + 4, iw - 8, ih - 8, roofs, false);
    } else {
      // flat roofs, one to six buildings
      const nx = r() < .5 ? 1 : 2, ny = 1 + Math.floor(r() * 3);
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) roof(g, r, ix0 + a * iw / nx + 2, iy0 + b * ih / ny + 2, iw / nx - 4, ih / ny - 4, roofs, down > .45);
    }
    if (++n % 12 === 0) yield;
  }
  // the canal, with its bridges
  const cp = []; for (let Y = Y0 - 30; Y <= Y1 + 30; Y += 12) cp.push([wave(Y, canal), Y]);
  g.lineCap = 'round'; g.lineJoin = 'round';
  polyline(g, cp); g.strokeStyle = '#4b5164'; g.lineWidth = cw + 16; g.stroke();
  g.strokeStyle = '#26354f'; g.lineWidth = cw; g.stroke();
  g.strokeStyle = 'rgba(110,140,190,.3)'; g.lineWidth = cw * .45; g.stroke();
  g.strokeStyle = 'rgba(255,190,110,.18)'; g.lineWidth = 3; g.setLineDash([2, 14]); polyline(g, cp.map(([x, y]) => [x - cw / 2 + 6, y])); g.stroke(); polyline(g, cp.map(([x, y]) => [x + cw / 2 - 6, y])); g.stroke(); g.setLineDash([]);
  g.lineCap = 'butt';
  yield;
  // streets: lane markings, crosswalks, lamps and traffic
  const r = mulberry(hash3(Math.floor(y0 / CL), 1, P.seed + 33) * 1e9);
  g.strokeStyle = 'rgba(230,200,120,.4)'; g.lineWidth = 1; g.setLineDash([9, 9]);
  g.beginPath();
  for (let i = i0; i <= i1; i++) { g.moveTo(i * PIT, Y0); g.lineTo(i * PIT, Y1); }
  for (let j = j0; j <= j1; j++) { g.moveTo(i0 * PIT, j * PIT); g.lineTo(i1 * PIT, j * PIT); }
  g.stroke(); g.setLineDash([]);
  g.strokeStyle = 'rgba(235,235,245,.35)'; g.lineWidth = 2; g.beginPath();
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i * PIT, y = j * PIT, wx = swx(i) / 2, wy = swy(j) / 2;
    for (let k = -wx + 2; k <= wx - 2; k += 3.5) { g.moveTo(x + k, y + wy + 1); g.lineTo(x + k, y + wy + 6); g.moveTo(x + k, y - wy - 1); g.lineTo(x + k, y - wy - 6); }
    for (let k = -wy + 2; k <= wy - 2; k += 3.5) { g.moveTo(x + wx + 1, y + k); g.lineTo(x + wx + 6, y + k); g.moveTo(x - wx - 1, y + k); g.lineTo(x - wx - 6, y + k); }
  }
  g.stroke();
  yield;
  const lampStep = 75;
  const inCanal = (x, Y) => Math.abs(x - wave(Y, canal)) < cw / 2 + 6;
  for (let i = i0; i <= i1; i++) for (const side of [-1, 1]) {
    const x = i * PIT + side * (swx(i) / 2 - 3);
    for (let Y = Math.ceil(Y0 / lampStep) * lampStep; Y < Y1; Y += lampStep) {
      const m = mod(Y, PIT); if (m < 20 || m > PIT - 20 || inCanal(x, Y)) continue;
      pools.push([x, Y, 20, 'pool']);
      if (own(Y) && swx(i) > 30) ctx.lights.push({ x, y: Y, z: 7, col: '#ffcf8a', size: 7 });
    }
  }
  for (let j = j0; j <= j1; j++) for (const side of [-1, 1]) {
    const Y = j * PIT + side * (swy(j) / 2 - 3);
    for (let x = i0 * PIT; x < i1 * PIT; x += lampStep) {
      const m = mod(x, PIT); if (m < 20 || m > PIT - 20) continue;
      pools.push([x, Y, 20, 'pool']);
      if (own(Y) && swy(j) > 30) ctx.lights.push({ x, y: Y, z: 7, col: '#ffcf8a', size: 7 });
    }
  }
  const SP = sprites();
  g.globalCompositeOperation = 'lighter';
  // warm sodium light along every street
  g.strokeStyle = 'rgba(255,165,80,.16)'; g.beginPath();
  for (let i = i0; i <= i1; i++) { g.lineWidth = swx(i) * .9; g.moveTo(i * PIT, Y0); g.lineTo(i * PIT, Y1); }
  g.stroke();
  for (let j = j0; j <= j1; j++) { g.lineWidth = swy(j) * .9; g.beginPath(); g.moveTo(i0 * PIT, j * PIT); g.lineTo(i1 * PIT, j * PIT); g.stroke(); }
  for (const [x, y, rr, kind] of pools) { g.globalAlpha = .24; g.drawImage(kind === 'pool' ? SP.pool : SP.cool, x - rr, y - rr, rr * 2, rr * 2); }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  yield;
  // traffic: head and tail lights that drive along the streets (animated in the shader)
  const carsPer = D > .5 ? 2 : 1;
  for (let i = i0; i <= i1; i++) for (let j = Math.ceil(y0 / PIT); j < Math.ceil((y0 + CL) / PIT); j += 4) {
    for (let k = 0; k < carsPer; k++) {
      if (r() < .45) continue;
      const dir = r() < .5 ? 1 : -1, lane = dir * (swx(i) > 30 ? 9 : 5), span = 4 * PIT, sp = 35 + r() * 45, ph = r();
      const x = i * PIT + lane, Ys = dir > 0 ? j * PIT : j * PIT + span;
      if (inCanal(x, Ys + dir * span / 2)) continue;
      ctx.lights.push({ x, y: Ys, z: 3, col: '#fff1c8', size: 4.5, move: [0, dir, sp, span], ph });
      ctx.lights.push({ x, y: Ys - dir * 5, z: 3, col: '#ff3030', size: 4, move: [0, dir, sp, span], ph });
    }
  }
  for (let j = Math.ceil(y0 / PIT); j < Math.ceil((y0 + CL) / PIT); j++) for (let i = i0; i < i1; i += 4) {
    for (let k = 0; k < carsPer; k++) {
      if (r() < .45) continue;
      const dir = r() < .5 ? 1 : -1, lane = -dir * (swy(j) > 30 ? 9 : 5), span = 4 * PIT, sp = 35 + r() * 45, ph = r();
      const Y = j * PIT + lane, xs = dir > 0 ? i * PIT : i * PIT + span;
      ctx.lights.push({ x: xs, y: Y, z: 3, col: '#fff1c8', size: 4.5, move: [dir, 0, sp, span], ph });
      ctx.lights.push({ x: xs - dir * 5, y: Y, z: 3, col: '#ff3030', size: 4, move: [dir, 0, sp, span], ph });
    }
  }
  yield;
  // soft dark halo around the 3D buildings (overcast night: no hard shadows)
  const S = SP.soft;
  for (const it of ctx.all) {
    if (it.sh === 'ao') { g.globalAlpha = .55; const w = it.fw * 1.5 + 14, d = it.fd * 1.5 + 14; g.drawImage(S, it.x - w / 2, it.y - d / 2, w, d); }
    else if (it.sh === 'soft') { g.globalAlpha = .4; const rr = it.r * 1.3; g.drawImage(S, it.x - rr, it.y - rr, rr * 2, rr * 2); }
  }
  g.globalAlpha = 1;
}
function roof(g, r, x, y, w, h, roofs, tall) {
  if (w < 6 || h < 6) return;
  const hh = (tall ? 26 : 10) + r() * (tall ? 40 : 22);
  // a shadow-ish dark rim (night: mostly ambient occlusion)
  g.fillStyle = 'rgba(8,10,20,.45)'; g.fillRect(x - 2 + SX * hh * .12, y - 2 + SY * hh * .12, w + 4, h + 4);
  g.fillStyle = pick(r, roofs); g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(190,200,230,.22)'; g.lineWidth = 1.4; g.strokeRect(x + .7, y + .7, w - 1.4, h - 1.4);
  const k = r();
  if (k < .12 && w > 30 && h > 30) { g.fillStyle = '#3d5a44'; g.fillRect(x + 4, y + 4, w - 8, h - 8); }                   // roof garden
  else if (k < .24 && w > 24) { g.fillStyle = '#1f2a4a'; for (let a = x + 4; a < x + w - 8; a += 7) for (let b = y + 4; b < y + h - 6; b += 5) g.fillRect(a, b, 6, 4); }   // solar panels
  else if (k < .3 && w > 34 && h > 34) { g.strokeStyle = 'rgba(255,220,120,.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x + w / 2, y + h / 2, Math.min(w, h) * .3, 0, TAU); g.stroke(); }   // helipad
  const nb = 1 + Math.floor(r() * 4);
  for (let i = 0; i < nb; i++) { const bw = 3 + r() * 7, bh = 3 + r() * 6, bx = x + 3 + r() * Math.max(1, w - bw - 6), by = y + 3 + r() * Math.max(1, h - bh - 6); g.fillStyle = 'rgba(5,8,18,.5)'; g.fillRect(bx + 1.5, by - 1.5, bw, bh); g.fillStyle = '#6b7189'; g.fillRect(bx, by, bw, bh); }
  for (let i = 0, n = Math.floor(r() * 4); i < n; i++) { g.fillStyle = r() < .7 ? 'rgba(255,205,130,.7)' : 'rgba(170,210,255,.6)'; g.fillRect(x + 2 + r() * (w - 6), y + 2 + r() * (h - 6), 2.5, 2.5); }
}

// =====================================================================================================
//  SEA: islands stream in with chunks, the water is one big shader plane
// =====================================================================================================
const islandR = (R, s, a) => R * (1 + .14 * Math.sin(2 * a + (s * 1.618 % 1) * TAU) + .09 * Math.sin(3 * a + (s * 2.414 % 1) * TAU) + .05 * Math.sin(5 * a + (s * 3.732 % 1) * TAU));
function islandGeometry(x, y, R, s, rocky) {
  const SEG = 44;
  const rings = [[1.07, -4, 'wet'], [1.0, -1.4, 'wet'], [.965, 1.2, 'sand'], [.91, 2.2, 'sand'], [.86, 3, 'edge'], [.76, 4.5 + R * .03, 'grass'], [.56, 7 + R * .07, 'grass'], [.34, 9 + R * .11, 'top'], [.13, 10 + R * .13, 'top']];
  const COL = { wet: new THREE.Color('#c9ae78'), sand: new THREE.Color('#f0dca4'), edge: new THREE.Color('#b9c474'), grass: new THREE.Color('#5fa046'), top: new THREE.Color('#4a8a3a') };
  const rock = new THREE.Color('#8d8a80');
  const pos = [], col = [], idx = [];
  const nz = (a, k) => vnoise(Math.cos(a) * 3 + k * 7.3 + s * 40, Math.sin(a) * 3 + k * 3.1, 77);
  for (let k = 0; k < rings.length; k++) {
    const [f, z, kind] = rings[k];
    for (let i = 0; i < SEG; i++) {
      const a = i / SEG * TAU, rr = islandR(R, s, a) * f;
      const zz = z + (kind === 'grass' || kind === 'top' ? (nz(a, k) - .5) * R * .06 : 0);
      pos.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr, zz);
      const c = COL[kind].clone(); const v = .88 + nz(a, k + 9) * .24; c.multiplyScalar(v);
      if ((rocky && kind !== 'wet' && kind !== 'sand') || (kind === 'top' && nz(a, k + 3) > .62)) c.lerp(rock, rocky ? .8 : .55);
      col.push(c.r, c.g, c.b);
    }
  }
  const top = pos.length / 3; pos.push(x, y, 10.5 + R * .135); const ct = (rocky ? rock : COL.top); col.push(ct.r, ct.g, ct.b);
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < SEG; i++) {
    const a = k * SEG + i, b = k * SEG + (i + 1) % SEG, c = (k + 1) * SEG + i, d = (k + 1) * SEG + (i + 1) % SEG;
    idx.push(a, b, d, a, d, c);
  }
  const last = (rings.length - 1) * SEG;
  for (let i = 0; i < SEG; i++) idx.push(last + i, last + (i + 1) % SEG, top);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
function* genSea(ctx) {
  const { y0, P } = ctx, D = ctx.detail, G = 950;
  for (let gj = Math.floor(y0 / G) - 1; gj <= Math.ceil((y0 + CL) / G); gj++) for (let gi = -3; gi <= 2; gi++) {
    const h = hash3(gi, gj, P.seed + 21), r = mulberry(hash3(gi, gj, P.seed + 22) * 1e9);
    const x = gi * G + G / 2 + (r() - .5) * G * .55, y = gj * G + G / 2 + (r() - .5) * G * .55;
    if (y < y0 || y >= y0 + CL) continue;
    const s = r();
    if (h < .4) {
      const R = 60 + Math.pow(r(), 1.4) * 170, rocky = R < 90 && r() < .35;
      ctx.parts.push(islandGeometry(x, y, R, s, rocky));
      ctx.islands.push({ x, y, R, s });
      const n = Math.round((rocky ? 3 : R * R / 650) * D);
      for (let k = 0; k < n; k++) {
        const a = r() * TAU, d = Math.sqrt(r()) * .74, rr = islandR(R, s, a) * d;
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr, zz = lerp(10 + R * .12, 4, d / .74);
        const kind = rocky ? 'r-rock' : d > .62 ? (r() < .5 ? 'r-rock' : 'r-palm') : pick(r, ['r-palm', 'r-palm-lush', 'r-palm', 'r-bush', 'canopy']);
        const sz = kind === 'canopy' ? 6 + r() * 4 : kind.startsWith('r-rock') ? 8 + r() * 10 : kind === 'r-bush' ? 10 + r() * 6 : 22 + r() * 14;
        addItem(ctx, { k: kind, x: px, y: py, z: zz - 1, s: sz, rz: r() * TAU, col: kind === 'canopy' ? pick(r, ['#4f9440', '#5aa046', '#3f8538']) : kind.startsWith('r-rock') ? '#ffffff' : pick(r, ['#9fd46a', '#a8da70', '#b4dc78']) });
      }
      if (!rocky && R > 120 && r() < .7) {   // a beach hut or two
        for (let k = 0; k < 1 + Math.floor(r() * 2); k++) { const a = r() * TAU, rr = islandR(R, s, a) * .7; addItem(ctx, { k: 'hut', x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr, z: 4, s: 13, rz: a + Math.PI / 2, col: '#ffffff' }); }
      }
    } else if (h < .58) {
      ctx.islands.push({ x, y, R: 70 + r() * 120, s, reef: true });
    } else if (h < .64) {
      const R = 26 + r() * 22;
      ctx.parts.push(islandGeometry(x, y, R, s, true));
      ctx.islands.push({ x, y, R, s });
      addItem(ctx, { k: 'r-rock-tall', x, y, z: 4, s: 16 + r() * 8, rz: r() * TAU, col: '#ffffff' });
    }
  }
  yield;
}

const WATER_VS = `
varying vec3 vW; varying vec2 vP;
#include <fog_pars_vertex>
void main() {
  vP = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WATER_FS = `
uniform sampler2D uNoise; uniform float uTime, uOff, uDetail, uFlash;
uniform vec3 uDeep, uMid, uShallow, uSand, uSky, uSunCol, uSunDir;
uniform mat3 uRot; uniform vec4 uIsl[16]; uniform int uNI;
uniform vec4 uShadow; uniform vec2 uCover;
varying vec3 vW; varying vec2 vP;
#include <fog_pars_fragment>
${CLOUD_GLSL}
${SHADOW_GLSL}
float hgt(vec2 p) {
  float a = texture2D(uNoise, p / 560. + vec2(uTime * .008, uTime * .013), .8).b;
  if (uDetail < .5) return a;
  float b = texture2D(uNoise, vec2(p.x, -p.y) / 330. + vec2(-uTime * .011, uTime * .007) + .5, .8).b;
  return a * .62 + b * .38;
}
void main() {
  vec2 p = vec2(vP.x, vP.y + uOff);
  float sd = 1e4, rd = 1e4;
  for (int i = 0; i < 16; i++) {
    if (i >= uNI) break;
    vec4 I = uIsl[i]; vec2 d = vP - I.xy; float R = abs(I.z), L = length(d);
    if (L > R * 1.5 + 220.) continue;
    float a = atan(d.y, d.x), s = I.w;
    float r = R * (1. + .14 * sin(2. * a + fract(s * 1.618) * 6.2832) + .09 * sin(3. * a + fract(s * 2.414) * 6.2832) + .05 * sin(5. * a + fract(s * 3.732) * 6.2832));
    if (I.z > 0.) sd = min(sd, L - r); else rd = min(rd, L - r);
  }
  float calm = .35 + .65 * smoothstep(0., 110., sd);
  float e = 4., h0 = hgt(p), hx = hgt(p + vec2(e, 0.)), hy = hgt(p + vec2(0., e));
  vec3 nl = normalize(vec3((h0 - hx) * 3.2 * calm, (h0 - hy) * 3.2 * calm, 1.));
  vec3 N = normalize(uRot * nl), V = normalize(cameraPosition - vW);
  float fres = .02 + .98 * pow(1. - clamp(dot(N, V), 0., 1.), 5.);
  float big = texture2D(uNoise, p / 2900.).g, big2 = texture2D(uNoise, p / 900. + .3).r;
  vec3 col = mix(uDeep, uMid, smoothstep(.25, .8, big) * .8 + (big2 - .5) * .3);
  float n2 = texture2D(uNoise, p / 300.).r;
  float shI = pow(1. - smoothstep(0., 130., sd), 1.6);
  float rr = rd + (n2 - .5) * 170.;
  float shR = (1. - smoothstep(-25., 18., rr)) * .85;
  col = mix(col, uShallow, max(shI, shR) * .92);
  col = mix(col, uSand, pow(1. - smoothstep(0., 55., sd + 6.), 2.) * .6 + smoothstep(.5, .68, n2) * shR * .55);
  col *= 1. + dot(nl.xy, vec2(-.63, .77)) * .55;
  vec3 R = reflect(-V, N);
  col = mix(col, uSky * (.85 + .3 * clamp(R.z, 0., 1.)), clamp(fres, 0., .6));
  float sp = max(dot(R, uSunDir), 0.);
  vec3 Rf = reflect(-V, normalize(uRot * vec3(0., 0., 1.)));
  float path = pow(max(dot(Rf, uSunDir), 0.), 7.);   // glitter only along the sun's path on the water
  float spec = pow(sp, 300.) * 5. * path + pow(sp, 22.) * .12;
  float fn = texture2D(uNoise, p / 70. + vec2(uTime * .03, -uTime * .02)).a;
  float rim = 1. - smoothstep(0., 5. + fn * 9., sd);
  float lap = smoothstep(.72, .97, sin(sd * .2 - uTime * 1.6 + fn * 5.)) * (1. - smoothstep(8., 60., sd)) * step(0., sd);
  lap += (1. - smoothstep(0., 10. + fn * 14., abs(rr + 6.))) * .35 * step(rd, 200.);   // waves breaking on the reef
  float caps = uDetail * smoothstep(.9, 1., h0 * .7 + fn * .45) * .4;
  float foam = clamp(rim * .95 + lap * .6 + caps, 0., 1.);
  col = mix(col, vec3(.95, .98, 1.), foam);
  float csh = cloudShadow(vP);
  col *= csh;
  col += uSunCol * spec * csh * csh * (1. - foam);
  col *= 1. + uFlash * .7;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// =====================================================================================================
//  CLOUD DECKS
// =====================================================================================================
const DECK_VS = `
varying vec2 vP;
#include <fog_pars_vertex>
void main() {
  vP = position.xy; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const DECK_FS = `
uniform sampler2D uNoise; uniform float uOff, uX, uScale, uOpacity, uSide, uFlash;
uniform vec2 uCover, uSun; uniform vec3 uLit, uShade, uBolt;
varying vec2 vP;
#include <fog_pars_fragment>
${CLOUD_GLSL}
void main() {
  vec2 p = vec2(vP.x + uX, vP.y + uOff);
  float d = cloudField(p, uScale);
  float a = smoothstep(uCover.x, uCover.x + uCover.y, d);
  if (a < .004) discard;
  float d2 = cloudField(p + uSun * uScale * .03, uScale);
  float lit = clamp(.55 + (d - d2) * 6. + (d - uCover.x) * .6, 0., 1.);
  vec3 col = mix(uShade, uLit, lit);
  col += uLit * (1. - a) * .12;
  float bolt = uBolt.z * exp(-dot(vP - uBolt.xy, vP - uBolt.xy) / 160000.);
  col += vec3(.75, .8, 1.) * (bolt * (.6 + d) + uFlash * .5);
  float side = mix(uSide, 1., smoothstep(230., 560., abs(vP.x)));
  gl_FragColor = vec4(col, a * uOpacity * side);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// =====================================================================================================
//  SPACE
// =====================================================================================================
const NEB_FS = `
uniform sampler2D uNoise; uniform float uOff; uniform vec3 uBg, uC1, uC2, uC3;
varying vec2 vP;
void main() {
  vec2 p = vec2(vP.x, vP.y + uOff);
  float n1 = texture2D(uNoise, p / 9000., 3.).r, n2 = texture2D(uNoise, p / 4600. + .31, 2.5).g, n3 = texture2D(uNoise, p / 2300. + .7, 2.).r;
  float fil = texture2D(uNoise, p / 3800. + .13, 1.5).b;
  vec3 col = uBg * (.8 + .4 * n2);
  float xb = 1100. * sin(p.y / 7000.) - 200. + 300. * sin(p.y / 2300.);
  float band = exp(-pow((vP.x - xb) / 1000., 2.));
  float c1 = pow(smoothstep(.3, 1., n1), 2.), c2 = pow(smoothstep(.42, 1., n2 * .7 + n3 * .3), 2.2);
  col += uC1 * c1 * .55 + uC2 * c2 * .42;
  col += mix(uC1, uC3, .5) * pow(fil, 5.) * (c1 + c2) * .9;
  col += uC3 * band * (.12 + .25 * n3);
  col *= 1. - .5 * smoothstep(.56, .78, n3) * smoothstep(.25, .7, n1 + band * .3);
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const STAR_VS = `
attribute vec3 aCol; attribute vec2 aSz;
uniform float uOff, uLen, uTime, uPR;
varying vec3 vCol; varying float vA;
void main() {
  vec3 p = position; p.y = mod(p.y - uOff + uLen * .5, uLen) - uLen * .5 + 500.;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  float tw = .65 + .35 * sin(uTime * (1. + aSz.y * 2.5) + aSz.y * 40.);
  gl_PointSize = aSz.x * uPR * (.8 + .3 * tw);
  vCol = aCol; vA = tw;
}`;
const STAR_FS = `
varying vec3 vCol; varying float vA;
void main() {
  vec2 d = gl_PointCoord - .5; float r2 = dot(d, d) * 4.;
  float g = exp(-r2 * 7.) + .35 * exp(-r2 * 1.6) * vA;
  if (g < .02) discard;
  gl_FragColor = vec4(vCol * g * vA, 1.);
  #include <colorspace_fragment>
}`;
const PLANET_VS = `
varying vec3 vN; varying vec3 vO; varying vec3 vV;
void main() {
  vO = normalize(position); vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.); vV = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const PLANET_FS = `
uniform sampler2D uNoise; uniform vec3 uA, uB, uC, uAtm, uL; uniform float uKind, uSeed;
varying vec3 vN; varying vec3 vO; varying vec3 vV;
void main() {
  vec2 suv = vec2(atan(vO.z, vO.x) / 6.2831853 + .5, acos(clamp(vO.y, -1., 1.)) / 3.14159265);
  vec3 col;
  if (uKind < .5) {
    float w = texture2D(uNoise, vec2(suv.x * 2., suv.y * .6 + uSeed)).g;
    float b = sin(suv.y * 24. + w * 6.) * .5 + .5, b2 = sin(suv.y * 70. + w * 11.) * .5 + .5;
    col = mix(uA, uB, b); col = mix(col, uC, b2 * .3);
    vec2 sp = (suv - vec2(.3 + uSeed * .4, .62)) * vec2(3., 6.);
    col = mix(col, uC * 1.1, smoothstep(.5, .3, length(sp)) * .8);
  } else {
    float n = texture2D(uNoise, suv * vec2(2., 1.) + uSeed, 1.).r, m = texture2D(uNoise, suv * vec2(4., 2.) + uSeed + .5, 1.).g;
    col = mix(uA, uB, smoothstep(.3, .75, n));
    col = mix(col, uC, smoothstep(.6, .85, m) * .35);
    col *= .88 + .24 * texture2D(uNoise, suv * vec2(8., 4.), 1.).r;
  }
  vec3 N = normalize(vN);
  float l = dot(N, normalize(uL));
  float lit = smoothstep(-.15, .6, l);
  vec3 c = col * (.03 + 1.05 * lit);
  float rim = pow(1. - clamp(dot(N, normalize(vV)), 0., 1.), 2.6);
  c += uAtm * rim * (.12 + 1.1 * smoothstep(-.35, .5, l));
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const RING_FS = `
uniform sampler2D uNoise; uniform vec3 uCol; uniform float uR;
varying vec2 vP;
void main() {
  float r = length(vP) / uR;
  float b = texture2D(uNoise, vec2(r * .9, .37)).g;
  float a = smoothstep(1.32, 1.42, r) * smoothstep(2.3, 2.15, r) * (.35 + .65 * smoothstep(.35, .7, b));
  a *= 1. - .7 * smoothstep(.62, .66, fract(r * 3.1)) * smoothstep(.72, .68, fract(r * 3.1));
  if (a < .01) discard;
  gl_FragColor = vec4(uCol * (.75 + .5 * b), a * .85);
  #include <colorspace_fragment>
}`;

// =====================================================================================================
//  BUILD one stage's scenery
// =====================================================================================================
/**
 * env: { renderer, group (the world group), models (world.glb geometries), Q (quality getter),
 *        seed, speedAt(depth) (scroll speed of a layer at that depth) }
 * spec: the stage's entry in world3d's WORLDS
 */
export function buildScenery(spec, env) {
  const noise = noiseTexture(env.renderer);
  const own = [];                // things to dispose
  const keep = (...a) => { own.push(...a); return a[0]; };
  const U = {
    uNoise: { value: noise }, uToGround: { value: new THREE.Matrix4() }, uOff: { value: 0 },
    uShadow: { value: new THREE.Vector4(0, 0, 1500, 0) }, uCover: { value: new THREE.Vector2(.6, .2) },
    uMacro: { value: new THREE.Vector4(...(spec.macro || [.1, .05, .5]), 0) }, uLift: { value: new THREE.Vector3(...(spec.lift || [0, 0, 0])) },
  };
  const P = landParams((env.seed * 7919 + 17) | 0, spec.ground && spec.ground.kind === 'candy' ? 230 : 250);
  const proc = procGeos();
  const models = { ...env.models, ...proc };
  const propMat = keep(patchGround(new THREE.MeshLambertMaterial({ vertexColors: true }), U, false));
  const procMat = keep(patchGround(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, false));
  const islandMat = keep(patchGround(new THREE.MeshLambertMaterial({ vertexColors: true }), U, false));
  const glowMat = keep(glowMaterial(U));
  const E = { renderer: env.renderer, Q: env.Q, models, procKeys: new Set(Object.keys(proc)), propMat, procMat, islandMat, glowMat };
  const root = new THREE.Group(); env.group.add(root);
  const S = { root, U, chunks: null, water: null, decks: [], space: null, bolt: { t: 3 + Math.random() * 4, v: 0, x: 0, y: 0 }, t: 0, flash: 0 };
  const kind = spec.ground && spec.ground.kind, depth = spec.ground ? spec.ground.depth : 900;
  S.groundSpeed = env.speedAt(depth);

  // ---- land or sea
  if (kind === 'fields' || kind === 'candy' || kind === 'city') {
    const gen = kind === 'city' ? genCity : kind === 'candy' ? (c) => genLand(c, CANDY, true) : (c) => genLand(c, FARM, false);
    S.chunks = new Chunks({ env: E, U, depth, gen, hasTex: true, P, parent: root });
  } else if (kind === 'sea') {
    S.chunks = new Chunks({ env: E, U, depth, gen: genSea, hasTex: false, P, parent: root });
    const W = spec.water || {};
    const geo = keep(new THREE.PlaneGeometry(7600, 5600, 1, 1)); geo.translate(0, 800, 0);
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uOff: { value: 0 }, uDetail: { value: 1 }, uFlash: { value: 0 },
        uDeep: { value: new THREE.Color(W.deep || '#14628f') }, uMid: { value: new THREE.Color(W.mid || '#1f85b4') }, uShallow: { value: new THREE.Color(W.shallow || '#3fd0cf') },
        uSand: { value: new THREE.Color(W.sand || '#e8d9a6') }, uSky: { value: new THREE.Color(W.sky || '#cdeeff') }, uSunCol: { value: new THREE.Color(W.sunCol || '#fff2d6') },
        uSunDir: { value: new THREE.Vector3(...(W.sunDir || [-.32, .72, .62])).normalize() }, uRot: { value: new THREE.Matrix3() },
        uIsl: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, uNI: { value: 0 },
        uShadow: { value: U.uShadow.value }, uCover: { value: U.uCover.value },
      }]),
      vertexShader: WATER_VS, fragmentShader: WATER_FS, fog: true,
    }));
    mat.uniforms.uNoise = U.uNoise; mat.uniforms.uShadow = U.uShadow; mat.uniforms.uCover = U.uCover;
    const m = new THREE.Mesh(geo, mat); m.position.z = -depth; root.add(m);
    S.water = { mat, mesh: m, isl: [] };
  }

  // ---- cloud decks
  for (const C of spec.decks || []) {
    const geo = keep(new THREE.PlaneGeometry(6400, 4800, 1, 1)); geo.translate(0, 700, 0);
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uOff: { value: 0 }, uX: { value: 0 }, uScale: { value: C.scale || 1500 }, uOpacity: { value: C.opacity ?? .95 }, uSide: { value: C.side ?? 1 }, uFlash: { value: 0 },
        uCover: { value: new THREE.Vector2(C.cover ?? .58, C.soft ?? .16) }, uSun: { value: new THREE.Vector2(-.46, .56).normalize() },
        uLit: { value: new THREE.Color(C.lit || '#ffffff') }, uShade: { value: new THREE.Color(C.shade || '#9fb1c6') }, uBolt: { value: new THREE.Vector3() },
      }]),
      vertexShader: DECK_VS, fragmentShader: DECK_FS, transparent: true, depthWrite: false, fog: true,
    }));
    mat.uniforms.uNoise = U.uNoise;
    const m = new THREE.Mesh(geo, mat); m.position.z = -C.depth; m.renderOrder = -1; root.add(m);
    S.decks.push({ C, mat, mesh: m, off: hash3(env.seed, S.decks.length, 5) * 9000, x: 0, speed: env.speedAt(C.depth), wind: C.wind ?? 4 });
  }
  // the deck that casts shadows (the densest), and how far its shadows fall
  const sd = S.decks.find(d => d.C.shadow) || S.decks[0];
  if (sd && spec.shadows) {
    S.shadowDeck = sd;
    U.uCover.value.copy(sd.mat.uniforms.uCover.value);
    U.uShadow.value.set(0, 0, sd.C.scale || 1500, spec.shadows);
    S.shadowLift = (depth - sd.C.depth);
  }

  // ---- space
  if (spec.space) S.space = buildSpace(spec, env, U, root, keep);

  // ---- per frame
  S.update = (dt, t, mul, ctx) => {
    S.t = t;
    const detail = env.Q().detail;
    if (S.chunks) { S.chunks.update(dt, S.groundSpeed * mul); U.uOff.value = S.chunks.off; }
    for (let i = 0; i < S.decks.length; i++) {
      const d = S.decks[i];
      d.off += d.speed * mul * dt; d.x += d.wind * dt;
      d.mat.uniforms.uOff.value = d.off; d.mat.uniforms.uX.value = d.x;
      d.mesh.visible = i < (detail > .8 ? 9 : detail > .5 ? 2 : 1) || d === S.shadowDeck;
    }
    if (S.shadowDeck) {
      // the cloud that shades a ground point lies towards the sun from it
      const d = S.shadowDeck, h = S.shadowLift;
      U.uShadow.value.x = d.x - SX * h; U.uShadow.value.y = d.off - SY * h;
    }
    // lightning glowing inside the storm clouds now and then (only decoration)
    if (spec.lightning) {
      const B = S.bolt; B.t -= dt;
      if (B.t <= 0) { B.t = 4 + Math.random() * 6; B.v = 1; B.x = (Math.random() - .5) * 2400; B.y = 300 + Math.random() * 1400; B.k = 0; }
      B.k = (B.k || 0) + dt;
      const v = B.v * (B.k < .08 ? 1 : B.k < .16 ? .25 : B.k < .26 ? .8 : Math.max(0, 1 - (B.k - .26) * 3));
      S.flash = v * .35;
      for (const d of S.decks) d.mat.uniforms.uBolt.value.set(B.x, B.y, v * 1.1);
    }
    const fl = Math.min(1, ctx.flash || 0) + S.flash;
    for (const d of S.decks) d.mat.uniforms.uFlash.value = fl * .5;
    if (S.water) {
      const u = S.water.mat.uniforms;
      u.uTime.value = t; u.uOff.value = S.chunks.off; u.uDetail.value = detail > .5 ? 1 : 0; u.uFlash.value = fl * .4;
      const a = S.chunks.nearIslands(S.water.isl);
      const n = Math.min(16, a.length / 4); u.uNI.value = n;
      for (let i = 0; i < n; i++) u.uIsl.value[i].set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
    }
    E.glowMat.uniforms.uTime.value = t;
    E.glowMat.uniforms.uPx.value = ctx.pxScale;
    E.glowMat.uniforms.uGain.value = 1 + fl * .3;
    if (S.space) S.space.update(dt, t, mul, ctx);
  };
  /** called once the world group sits in the scene (its matrices are final) */
  S.placed = () => {
    root.updateMatrixWorld(true);
    U.uToGround.value.copy(root.matrixWorld).invert();
    if (S.water) S.water.mat.uniforms.uRot.value.setFromMatrix4(S.water.mesh.matrixWorld);
  };
  S.dispose = () => {
    if (S.chunks) S.chunks.dispose();
    if (S.space) S.space.dispose();
    own.forEach(o => o.dispose && o.dispose());
    env.group.remove(root);
  };
  return S;
}

function buildSpace(spec, env, U, root, keep) {
  const SP = spec.spaceLook || {};
  const out = { layers: [] };
  // nebula backdrop
  const ngeo = keep(new THREE.PlaneGeometry(14000, 11000)); ngeo.translate(0, 1500, 0);
  const nmat = keep(new THREE.ShaderMaterial({
    uniforms: { uNoise: U.uNoise, uOff: { value: 0 }, uBg: { value: new THREE.Color(SP.bg || '#04051a') }, uC1: { value: new THREE.Color(SP.c1 || '#4a35a8') }, uC2: { value: new THREE.Color(SP.c2 || '#9a3584') }, uC3: { value: new THREE.Color(SP.c3 || '#4a78d0') } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: NEB_FS, depthWrite: false,
  }));
  const neb = new THREE.Mesh(ngeo, nmat); neb.position.z = -2900; neb.renderOrder = -5; root.add(neb);
  const nebSpeed = env.speedAt(2900) * .25;
  // stars at three depths
  const r = mulberry(env.seed * 131 + 7);
  const scol = ['#ffffff', '#ffffff', '#dfe8ff', '#cfe0ff', '#fff3d8', '#ffe0b8', '#ffd0d0', '#b8d4ff'].map(c => new THREE.Color(c));
  for (const [depth, n, smin, smax] of [[2400, 1700, 1, 2.2], [1500, 650, 1.4, 3], [800, 220, 2, 4.2]]) {
    const L = 5200, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (r() - .5) * (4000 + depth * 1.8); pos[i * 3 + 1] = (r() - .5) * L; pos[i * 3 + 2] = (r() - .5) * 60;
      const c = scol[Math.floor(r() * scol.length)], b = .55 + r() * .45; col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
      sz[i * 2] = lerp(smin, smax, Math.pow(r(), 2.2)); sz[i * 2 + 1] = r();
    }
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aSz', new THREE.BufferAttribute(sz, 2));
    const mat = keep(new THREE.ShaderMaterial({ uniforms: { uOff: { value: 0 }, uLen: { value: L }, uTime: { value: 0 }, uPR: { value: 1 } }, vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const pts = new THREE.Points(geo, mat); pts.position.z = -depth; pts.frustumCulled = false; pts.renderOrder = -4; root.add(pts);
    out.layers.push({ mat, speed: env.speedAt(depth) * .8, off: r() * L });
  }
  // planets
  const PL = SP.planets || [
    { kind: 0, R: 230, a: '#e2b47a', b: '#a8704a', c: '#f6e6c8', atm: '#ffcf8f', ring: '#d9c4a4', x: -1020, y: 400, depth: 1500 },
    { kind: 1, R: 90, a: '#8aa0c8', b: '#d8e4f6', c: '#5b6b94', atm: '#9fd0ff', x: 900, y: 2300, depth: 1250 },
    { kind: 1, R: 140, a: '#a8566a', b: '#5e2a4c', c: '#e0a088', atm: '#ff9fbf', x: 1080, y: -1500, depth: 1700 },
  ];
  const pg = new THREE.Group(); root.add(pg);
  out.planets = [];
  const L = new THREE.Vector3(-.75, .35, .55).normalize();
  PL.forEach((p, i) => {
    const geo = keep(new THREE.SphereGeometry(p.R, 64, 40));
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { uNoise: U.uNoise, uA: { value: new THREE.Color(p.a) }, uB: { value: new THREE.Color(p.b) }, uC: { value: new THREE.Color(p.c) }, uAtm: { value: new THREE.Color(p.atm) }, uL: { value: L }, uKind: { value: p.kind }, uSeed: { value: (i * .37) % 1 } },
      vertexShader: PLANET_VS, fragmentShader: PLANET_FS,
    }));
    const m = new THREE.Mesh(geo, mat); m.rotation.set(.5 + i, .3, .2 * i);
    const holder = new THREE.Group(); holder.add(m); holder.position.set(p.x, p.y, -p.depth); pg.add(holder);
    if (p.ring) {
      const rg = keep(new THREE.RingGeometry(p.R * 1.3, p.R * 2.35, 128, 1));
      const rm = keep(new THREE.ShaderMaterial({ uniforms: { uNoise: U.uNoise, uCol: { value: new THREE.Color(p.ring) }, uR: { value: p.R } }, vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: RING_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      const ring = new THREE.Mesh(rg, rm); ring.rotation.set(1.15, .35, 0); holder.add(ring);
    }
    out.planets.push({ holder, mesh: m, y0: p.y, speed: env.speedAt(p.depth) * .55 });
  });
  out.update = (dt, t, mul, ctx) => {
    nmat.uniforms.uOff.value += nebSpeed * mul * dt;
    for (const Ly of out.layers) { Ly.off += Ly.speed * mul * dt; Ly.mat.uniforms.uOff.value = Ly.off; Ly.mat.uniforms.uTime.value = t; Ly.mat.uniforms.uPR.value = ctx.pr; }
    const LEN = 6400;
    for (const p of out.planets) { p.y0 -= p.speed * mul * dt; p.holder.position.y = ((p.y0 + LEN / 2 + 900) % LEN + LEN) % LEN - LEN / 2 + 600; p.mesh.rotation.y += dt * .04; }
  };
  out.dispose = () => {};
  return out;
}
