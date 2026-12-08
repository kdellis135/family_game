/*
 * Sky Squad: 3D models for everything that flies (planes, enemies, bosses, pickups).
 * Built from simple shapes in code (toy style: glossy, rounded, googly eyes) plus a few
 * Kenney models (tug boat, cargo ship, meteor) from assets/models/actors.glb.
 *
 * Model space (game units, 1 = one unit of the 600 × 800 field):
 *   +Y = "forward" for planes (up the screen), +Z = towards the camera, origin = hit centre.
 * Every part of a model is merged into ONE geometry with per-vertex colours, so a model is
 * one draw call. Each actor gets its own material copy (same shader) for hit flashes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
let KIT = null;          // { tug, barge, meteor } geometries from actors.glb
let ENV = null;          // small environment map for glossy highlights

// ------------------------------------------------------------------ colour helpers (sRGB hex in, linear out)
const C = (hex) => new THREE.Color(hex);
export function mixHex(a, b, t) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString(); }
export const lighter = (hex, t = .4) => mixHex(hex, '#ffffff', t);
export const darker = (hex, t = .35) => mixHex(hex, '#000000', t);

// ------------------------------------------------------------------ part builder
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _v = new THREE.Vector3();
/** one coloured part. o: { pos:[x,y,z], rot:[x,y,z], scale:n|[x,y,z], fn:(x,y,z,color)=>void (local colouring) } */
function P(geo, color, o = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, n = pos.count, arr = new Float32Array(n * 3);
  const base = C(color), tmp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    tmp.copy(base);
    if (o.fn) o.fn(pos.getX(i), pos.getY(i), pos.getZ(i), tmp);
    arr[i * 3] = tmp.r; arr[i * 3 + 1] = tmp.g; arr[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  const sc = o.scale == null ? [1, 1, 1] : typeof o.scale === 'number' ? [o.scale, o.scale, o.scale] : o.scale;
  _e.set(...(o.rot || [0, 0, 0])); _q.setFromEuler(_e);
  _m.compose(_p.set(...(o.pos || [0, 0, 0])), _q, _s.set(...sc));
  g.applyMatrix4(_m);
  return g;
}
const merge = (parts) => mergeGeometries(parts.filter(Boolean), false);

// shapes
const sph = (r, ws = 20, hs = 14) => new THREE.SphereGeometry(r, ws, hs);
const cyl = (rt, rb, h, s = 18) => new THREE.CylinderGeometry(rt, rb, h, s);
const cone = (r, h, s = 18) => new THREE.ConeGeometry(r, h, s);
const caps = (r, len, s = 16) => new THREE.CapsuleGeometry(r, len, 6, s);
const torus = (R, r, arc = TAU, rs = 10, ts = 28) => new THREE.TorusGeometry(R, r, rs, ts, arc);
function rbox(w, h, d, r = 3, seg = 3) {   // rounded box (box with vertices pushed onto rounded corners)
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2), p = g.attributes.position;
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const cx = Math.max(-hw, Math.min(hw, x)), cy = Math.max(-hh, Math.min(hh, y)), cz = Math.max(-hd, Math.min(hd, z));
    _v.set(x - cx, y - cy, z - cz); if (_v.lengthSq() > 0) _v.setLength(r);
    p.setXYZ(i, cx + _v.x, cy + _v.y, cz + _v.z);
  }
  g.computeVertexNormals();
  return g;
}
function lathe(pts, s = 24) { return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s); }
/** flat shape in the XY plane, extruded `d` thick, centred on z = 0 */
function slab(shape, d, bevel = 1.2) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -d / 2);
  return g;
}
function shapeFrom(pts) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s; }
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function starShape(R, r, n = 5) {
  const pts = []; for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
  return shapeFrom(pts);
}

// googly eyes facing +Z (towards the camera); look: [dx, dy] where the pupils point
function eyes(out, { x = 0, y = 0, z = 0, r = 5, gap = 1.1, mood = 'grumpy', look = [0, -.35], brow = '#2b1d3a', single = false }) {
  const xs = single ? [0] : [-r * gap, r * gap];
  xs.forEach((ex, i) => {
    out.push(P(sph(r, 16, 12), '#ffffff', { pos: [x + ex, y, z], scale: [1, 1.08, .8] }));
    out.push(P(sph(r * .55, 12, 10), '#1a1430', { pos: [x + ex + look[0] * r * .4, y + look[1] * r * .45, z + r * .55] , scale: [1, 1, .6] }));
    out.push(P(sph(r * .18, 8, 6), '#ffffff', { pos: [x + ex + look[0] * r * .4 - r * .16, y + look[1] * r * .45 + r * .2, z + r * .82] }));
    if (mood === 'grumpy' || mood === 'angry') {
      const s = single ? 0 : (i ? -1 : 1);
      const tilt = (mood === 'angry' ? .55 : .35) * s;
      out.push(P(caps(r * .2, r * 1.1, 8), brow, { pos: [x + ex + s * r * .05, y + r * 1.15, z + r * .45], rot: [0, 0, Math.PI / 2 - tilt] }));
    }
  });
}
function mouth(out, { x = 0, y = 0, z = 0, w = 6, mood = 'frown', color = '#2b1d3a', t = 1.3 }) {
  if (mood === 'o') { out.push(P(torus(w * .35, t * .8, TAU, 8, 16), color, { pos: [x, y, z] })); return; }
  const arc = Math.PI * .7;
  const g = torus(w * .6, t, arc, 8, 16);
  const rot = mood === 'smile' ? Math.PI + (Math.PI - arc) / 2 : (Math.PI - arc) / 2;
  out.push(P(g, color, { pos: [x, y + (mood === 'smile' ? w * .45 : -w * .45), z], rot: [0, 0, rot] }));
}

// ------------------------------------------------------------------ materials
let baseMat = null;
function makeEnv(renderer) {
  // a tiny studio: bright sky dome, warm floor, two soft panels: gives glossy toys nice highlights
  const sc = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(.95,.97,1.); vec3 mid = vec3(.55,.62,.8); vec3 bot = vec3(.32,.28,.34); vec3 c = h > 0. ? mix(mid, top, pow(h,.6)) : mix(mid, bot, pow(-h,.5)); gl_FragColor = vec4(c,1.); }',
  }));
  sc.add(dome);
  const panel = (x, y, z, w, h, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); };
  panel(4, 6, 5, 5, 3, 3.2); panel(-6, 3, -2, 3, 4, 1.6); panel(0, 8, -4, 6, 2, 2);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(sc, .02);
  pm.dispose();
  return rt.texture;
}
export function initActors(renderer, kit) {
  ENV = makeEnv(renderer);
  KIT = kit || {};
  baseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .05, envMap: ENV, envMapIntensity: .75 });
  return ENV;
}
export const envMap = () => ENV;
export function actorMaterial(o = {}) {
  const m = baseMat.clone();
  if (o.roughness != null) m.roughness = o.roughness;
  if (o.metalness != null) m.metalness = o.metalness;
  if (o.opacity != null) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = o.opacity > .8; }
  return m;
}

// ------------------------------------------------------------------ PLANES
// shape ids come from stage-data planes[].shape
const PLANE_GEO = new Map();
const WHITE = '#ffffff', GLASS = '#9fdcff', DARK = '#2a2f45', METAL = '#c9d2e3';

function wingShape(span, chord, sweep = 0, tip = .6) {
  // half wing from the root (x = 0) to the tip; mirrored later
  const s = new THREE.Shape();
  s.moveTo(0, chord / 2); s.lineTo(span, chord / 2 * tip - sweep); s.quadraticCurveTo(span + chord * .18, -sweep, span, -chord / 2 * tip - sweep);
  s.lineTo(0, -chord / 2); s.closePath();
  return s;
}
function wings(out, span, chord, y, z, color, o = {}) {
  const d = o.d || 2.4;
  for (const side of [-1, 1]) {
    const g = slab(wingShape(span, chord, o.sweep || 0, o.tip || .6), d, .8);
    if (side < 0) { g.scale(-1, 1, 1); flipWinding(g); }
    out.push(P(g, color, { pos: [side * (o.root || 0), y, z], rot: [0, side * (o.dihedral || 0), 0], fn: o.fn }));
  }
}
function flipWinding(g) {   // after mirroring with a negative scale, flip the triangles back
  const p = g.attributes.position, n = g.attributes.normal;
  const swap = (a, i, j) => { for (let k = 0; k < a.itemSize; k++) { const t = a.array[i * a.itemSize + k]; a.array[i * a.itemSize + k] = a.array[j * a.itemSize + k]; a.array[j * a.itemSize + k] = t; } };
  if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
  else for (let i = 0; i < p.count; i += 3) { swap(p, i + 1, i + 2); if (n) swap(n, i + 1, i + 2); }
  g.computeVertexNormals();
}
// skin decorations, laid on top of the wings (z = top surface)
function skinParts(out, skin, span, chord, y, z, color) {
  const top = z + 1.9;
  if (skin === 'stripes') {
    for (const s of [-1, 1]) for (const k of [.45, .7]) out.push(P(rbox(3, chord * .9, .8, .35, 1), WHITE, { pos: [s * span * k, y, top] }));
    out.push(P(rbox(2.4, 30, .8, .35, 1), WHITE, { pos: [0, -4, z + 7.2] }));
  } else if (skin === 'dots') {
    for (const s of [-1, 1]) for (const [k, dy] of [[.35, 2], [.58, -2], [.8, 1.5]]) out.push(P(cyl(2.3, 2.3, .8, 14), WHITE, { pos: [s * span * k, y + dy, top], rot: [Math.PI / 2, 0, 0] }));
  } else if (skin === 'checker') {
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) out.push(P(new THREE.BoxGeometry(3.4, 3.4, .8), '#1e2338', { pos: [s * (span * .62 + i * 3.4), y - 1.7 + j * 3.4, top] }));
  } else if (skin === 'zigzag') {
    const bolt = shapeFrom([[0, 5], [3.5, 5], [1.5, 1], [5, 1], [-1.5, -6], [0, -1], [-3, -1]]);
    for (const s of [-1, 1]) out.push(P(slab(bolt, .8, 0), '#ffe066', { pos: [s * span * .55, y, top], scale: [1.2, 1.2, 1] }));
  }
}
function paintFn(skin, color, span) {
  if (skin === 'rainbow') return (x, y, z, c) => { c.setHSL(((x / (span * 2.2) + .5) % 1 + 1) % 1, .85, .58, THREE.SRGBColorSpace); };
  return null;
}

function buildPlane(shape, color, skin) {
  const out = [];
  const paint = skin === 'gold' ? '#ffcf3d' : color;
  const pfn = paintFn(skin, color, 30);
  const accent = lighter(paint, .55), deep = darker(paint, .25);
  let span = 30, chord = 13, wy = 2, wz = 0, prop = { y: 26, r: 15 }, exhaust = null, badge = { y: 9, z: 12 };
  switch (shape) {
    case 'chubby': {   // Bumble: round barrel body, stubby wings, big propeller
      out.push(P(sph(13, 24, 18), paint, { pos: [0, 2, 0], scale: [1, 1.45, .95], fn: pfn }));
      out.push(P(sph(6.5, 18, 12), GLASS, { pos: [0, 9, 9.5], scale: [1, 1.2, .7] }));
      span = 24; chord = 14; wy = 1;
      wings(out, span, chord, wy, -1, paint, { tip: .75, root: 6, fn: pfn });
      wings(out, 10, 8, -18, 2, paint, { tip: .7, root: 3 });
      out.push(P(cone(5, 9, 16), deep, { pos: [0, -19, 1], rot: [Math.PI, 0, 0] }));
      out.push(P(slab(shapeFrom([[0, 0], [7, 0], [3, 9]]), 2, .6), paint, { pos: [0, -24, 5], rot: [0, Math.PI / 2, 0] }));
      out.push(P(sph(6, 16, 12), WHITE, { pos: [0, 22, 0], scale: [1, .8, 1] }));
      for (const s of [-1, 1]) out.push(P(rbox(4, 2, 4, .9), DARK, { pos: [s * 4, 22, -2] }));
      prop = { y: 26.5, r: 17 }; badge = { y: 6, z: 15 };
      break;
    }
    case 'dart': {     // Zippy: slim jet with delta wings
      out.push(P(lathe([[0, 30], [3, 24], [5.6, 14], [6.2, 0], [5.4, -16], [4.2, -22], [0, -22]], 22), paint, { fn: pfn }));
      out.push(P(sph(4.6, 18, 12), GLASS, { pos: [0, 10, 4.2], scale: [1, 2, .8] }));
      span = 26; chord = 22; wy = -6;
      wings(out, span, chord, wy, 0, paint, { sweep: 12, tip: .35, root: 3, fn: pfn });
      wings(out, 10, 9, -18, 0, deep, { sweep: 4, tip: .4, root: 2 });
      for (const s of [-1, 1]) out.push(P(slab(shapeFrom([[0, 0], [9, 0], [8, 3], [2, 11]]), 1.6, .5), deep, { pos: [s * 4, -22, 3], rot: [0, -Math.PI / 2 + s * .25, 0] }));
      out.push(P(cyl(4.2, 3.6, 4, 18), DARK, { pos: [0, -23, 0] }));
      exhaust = [[0, -26, 0, 6]];
      prop = null; badge = { y: 4, z: 13 };
      break;
    }
    case 'star': {     // Twinkle: a flying star with a bubble cockpit
      out.push(P(slab(starShape(30, 13), 5, 2), paint, { pos: [0, -2, -1], fn: pfn }));
      out.push(P(lathe([[0, 22], [4, 18], [7, 8], [7.5, -4], [5, -16], [0, -18]], 22), lighter(paint, .25)));
      out.push(P(sph(6.5, 18, 12), GLASS, { pos: [0, 6, 6.5], scale: [1, 1.3, .8] }));
      for (const a of [0, 1, 2, 3, 4]) { const an = Math.PI / 2 + a * TAU / 5; out.push(P(sph(2.2, 10, 8), '#fff6b0', { pos: [Math.cos(an) * 26, -2 + Math.sin(an) * 26, 2.5] })); }
      span = 26; chord = 10; wy = -2;
      exhaust = [[0, -19, 0, 5]]; prop = null; badge = { y: 4, z: 15 };
      break;
    }
    case 'duck': {     // Thunder Duck: a rubber duck with wings
      out.push(P(sph(12, 24, 18), paint, { pos: [0, -2, 0], scale: [1, 1.5, .95], fn: pfn }));
      out.push(P(sph(9, 20, 16), paint, { pos: [0, 17, 6], fn: pfn }));
      out.push(P(sph(5, 16, 10), '#ff9a1f', { pos: [0, 26, 5], scale: [1.2, 1, .55] }));
      eyes(out, { x: 0, y: 20, z: 13, r: 2.8, gap: 1.3, mood: 'happy', look: [0, .2] });
      span = 30; chord = 13; wy = -1;
      wings(out, span, chord, wy, -1, paint, { tip: .65, root: 7, sweep: 3, fn: pfn });
      out.push(P(slab(shapeFrom([[-6, 0], [6, 0], [0, -9]]), 3, 1), deep, { pos: [0, -21, 2] }));
      for (const s of [-1, 1]) out.push(P(cyl(3.4, 3.4, 8, 14), DARK, { pos: [s * 15, 3, -2] }));
      exhaust = [[-15, -2, -2, 4], [15, -2, -2, 4]]; prop = null; badge = { y: -2, z: 15 };
      break;
    }
    case 'comet': {    // Rainbow Comet: swept-wing racer with a rainbow tail
      out.push(P(lathe([[0, 32], [2.6, 27], [5.4, 16], [6.4, 2], [6, -14], [4.6, -24], [0, -24]], 24), paint, { fn: pfn }));
      out.push(P(sph(4.8, 18, 12), GLASS, { pos: [0, 12, 4.5], scale: [1, 2.1, .8] }));
      span = 32; chord = 16; wy = -4;
      wings(out, span, chord, wy, 0, paint, { sweep: 14, tip: .4, root: 4, fn: pfn });
      const rb = ['#ff5a6e', '#ff8a3d', '#ffcc3d', '#3ee08b', '#3fb6ff', '#9a6bff'];
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) out.push(P(rbox(14, 2.2, 1.6, .7), rb[(s < 0 ? i : 5 - i)], { pos: [s * (8 + i * .5), -20 - i * 2.4, 1], rot: [0, 0, s * -.35] }));
      for (const s of [-1, 1]) out.push(P(cyl(3.2, 2.6, 10, 16), DARK, { pos: [s * 9, -16, -1.5] }));
      exhaust = [[-9, -22, -1.5, 5], [9, -22, -1.5, 5]]; prop = null; badge = { y: 6, z: 13 };
      break;
    }
    default: {         // Sparrow: the classic propeller plane
      out.push(P(lathe([[0, 22], [6.2, 20], [7.4, 12], [7, 0], [5, -14], [2.4, -24], [0, -25]], 22), paint, { fn: pfn }));
      out.push(P(sph(5.4, 18, 12), GLASS, { pos: [0, 6, 5.6], scale: [1, 1.6, .75] }));
      span = 30; chord = 13; wy = 4;
      wings(out, span, chord, wy, 0, paint, { tip: .62, root: 5, fn: pfn });
      for (const s of [-1, 1]) out.push(P(rbox(8, 7.5, 2.8, 1.2), accent, { pos: [s * 33, 3.5, 0] }));
      wings(out, 12, 8, -19, 0, paint, { tip: .6, root: 2, fn: pfn });
      out.push(P(slab(shapeFrom([[0, 0], [9, 0], [7, 3], [1, 10]]), 2, .6), deep, { pos: [0, -25, 2.5], rot: [0, -Math.PI / 2, 0] }));
      out.push(P(cone(4.6, 7, 16), WHITE, { pos: [0, 24.5, 0] }));
      prop = { y: 27, r: 15 }; badge = { y: 8, z: 13 };
    }
  }
  if (skin && skin !== 'plain' && skin !== 'gold' && skin !== 'rainbow') skinParts(out, skin, span, chord, wy, wz, paint);
  return { geo: merge(out), prop, exhaust, badge, span };
}

const PROP_GEO = (() => { let g = null; return () => g || (g = merge([
  P(rbox(2.4, 1, 30, .4, 1), '#3a3f55', { rot: [0, 0, 0], pos: [0, 0, 0] }),
  P(rbox(2.4, 1, 30, .4, 1), '#3a3f55', { rot: [0, Math.PI / 2, 0] }),
])); })();
let blurTex = null;
function propBlurTex() {
  if (blurTex) return blurTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,.0)'); gr.addColorStop(.25, 'rgba(255,255,255,.35)'); gr.addColorStop(.9, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 31, 0, TAU); g.fill();
  blurTex = new THREE.CanvasTexture(c); blurTex.colorSpace = THREE.SRGBColorSpace;
  return blurTex;
}

/** a player plane: { group, tilt (inner group for banking), mat, prop, exhaust: [[x,y,z,size]], badgeAnchor } */
export function makePlane(shape, color, skin = 'plain', o = {}) {
  const key = shape + '|' + color + '|' + skin;
  let info = PLANE_GEO.get(key);
  if (!info) { info = buildPlane(shape, color, skin); PLANE_GEO.set(key, info); }
  const mat = actorMaterial(skin === 'gold' ? { metalness: .75, roughness: .22 } : { roughness: .32, metalness: .12 });
  const group = new THREE.Group(), tilt = new THREE.Group();
  group.add(tilt);
  const body = new THREE.Mesh(info.geo, mat); tilt.add(body);
  let prop = null;
  if (info.prop) {
    prop = new THREE.Group(); prop.position.set(0, info.prop.y, 0);
    const blades = new THREE.Mesh(PROP_GEO(), mat); blades.rotation.x = Math.PI / 2; blades.scale.setScalar(info.prop.r / 15);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(info.prop.r, 24), new THREE.MeshBasicMaterial({ map: propBlurTex(), transparent: true, depthWrite: false, opacity: .7 }));
    disc.rotation.x = -Math.PI / 2;
    prop.add(blades, disc); tilt.add(prop);
  }
  return { group, tilt, body, mat, prop, exhaust: info.exhaust || [[0, -26, 0, 4]], badge: info.badge, span: info.span };
}

// little helper drone that flies next to a plane
let DRONE_GEO = null;
export function makeDrone() {
  if (!DRONE_GEO) {
    const out = [];
    out.push(P(sph(8, 20, 14), '#2ecc71', { scale: [1, 1, .8] }));
    out.push(P(torus(8.6, 1.4, TAU, 8, 24), '#17904f', { rot: [0, 0, 0] }));
    eyes(out, { x: 0, y: 1, z: 5, r: 3.2, single: true, mood: 'happy', look: [0, .3] });
    out.push(P(rbox(16, 1.4, 1.4, .5, 1), '#3a3f55', { pos: [0, 0, 7.5] }));
    DRONE_GEO = merge(out);
  }
  const mesh = new THREE.Mesh(DRONE_GEO, actorMaterial());
  return mesh;
}

// ------------------------------------------------------------------ ENEMIES
// Models are built at "size 1" (about 44 units across) facing the camera (+Z) with the face
// looking down the screen (towards the players). stage-data `size` scales them.
const ENEMY_GEO = new Map();
function enemyGeo(look, color) {
  const key = look + '|' + color;
  let g = ENEMY_GEO.get(key);
  if (!g) { g = buildEnemy(look, color); ENEMY_GEO.set(key, g); }
  return g;
}
function cloudPuffs(out, color, n, R, seed, z = 0) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const shade = darker(color, .12);
  out.push(P(sph(R * .62, 22, 16), color, { pos: [0, 0, z], scale: [1.3, .95, .9], fn: (x, y, zz, c) => { if (y < -R * .25) c.lerp(C(shade), .6); } }));
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * .4, d = R * (.55 + r() * .2), rr = R * (.34 + r() * .16);
    out.push(P(sph(rr, 16, 12), color, { pos: [Math.cos(a) * d * 1.15, Math.sin(a) * d * .75, z + (r() - .3) * R * .3], fn: (x, y, zz, c) => { if (y < -rr * .3) c.lerp(C(shade), .5); } }));
  }
}
function buildEnemy(look, color) {
  const out = [];
  const dk = darker(color, .3), lt = lighter(color, .45);
  let anim = null;   // optional extra info for the runtime
  switch (look) {
    case 'cloud': {
      cloudPuffs(out, color, 7, 24, 7, 0);
      eyes(out, { y: 2, z: 13, r: 5, gap: 1.15, mood: 'grumpy' });
      mouth(out, { y: -7, z: 13.5, w: 6, mood: 'frown' });
      // rosy cheeks for the white ones, a thunder bolt badge for the dark ones
      if (new THREE.Color(color).getHSL({}).l > .75) for (const s of [-1, 1]) out.push(P(sph(2.6, 10, 8), '#ffb3c6', { pos: [s * 10.5, -5, 12], scale: [1, .6, .4] }));
      break;
    }
    case 'bug': {
      out.push(P(sph(13, 22, 16), color, { scale: [1, 1.1, .9], fn: (x, y, z, c) => { if (Math.abs(y) % 7 < 2.2 && y < 6) c.lerp(C(dk), .6); } }));
      for (const s of [-1, 1]) out.push(P(sph(11, 16, 10), '#e8f7ff', { pos: [s * 15, 6, 6], scale: [1.1, .55, .12], rot: [0, 0, s * .5] }));
      for (const s of [-1, 1]) { out.push(P(cyl(.9, .9, 10, 6), DARK, { pos: [s * 5, 16, 5], rot: [0, 0, -s * .5] })); out.push(P(sph(2.3, 10, 8), '#ff5d73', { pos: [s * 8, 20, 5] })); }
      eyes(out, { y: -1, z: 9.5, r: 4.5, gap: 1.1, mood: 'grumpy' });
      anim = { wobble: 1 };
      break;
    }
    case 'robot': {
      out.push(P(rbox(30, 26, 22, 7, 3), color, {}));
      out.push(P(rbox(23, 12, 4, 4, 2), '#1d2338', { pos: [0, -1, 10.5] }));
      for (const s of [-1, 1]) { out.push(P(sph(3.2, 12, 10), '#8ff3ff', { pos: [s * 5.5, -1, 12.5], scale: [1, 1, .5] })); out.push(P(cyl(3, 3, 4, 14), dk, { pos: [s * 16.5, 0, 0], rot: [0, 0, Math.PI / 2] })); }
      out.push(P(cyl(1, 1, 8, 6), METAL, { pos: [0, 15, 4], rot: [-.3, 0, 0] }));
      out.push(P(sph(2.8, 10, 8), '#ff5d73', { pos: [0, 19, 6] }));
      for (const s of [-1, 1]) out.push(P(rbox(6, 2, 2, .8, 1), '#1d2338', { pos: [s * 4.5, 6.5, 11.5], rot: [0, 0, s * .35] }));
      out.push(P(rbox(8, 2.2, 1.6, .8, 1), lt, { pos: [0, -10, 11] }));
      anim = { prop: { y: 0, z: -13, r: 18 } };
      break;
    }
    case 'plane': {   // a mini plane flying down at the players
      const p = buildPlane('classic', color, 'plain');
      const g = p.geo.clone(); g.rotateZ(Math.PI); g.scale(.85, .85, .85);
      out.push(g);
      eyes(out, { y: -8, z: 9, r: 3.2, gap: 1.2, mood: 'grumpy', look: [0, -.4] });
      anim = { prop: { y: -23, z: 0, r: 13, down: true } };
      break;
    }
    case 'saucer': {
      out.push(P(lathe([[0, -3], [10, -4], [22, -1], [24, 0], [22, 1.5], [10, 4], [0, 4]], 32), color, { rot: [Math.PI / 2, 0, 0], fn: (x, y, z, c) => { if (Math.abs(z) < 1.4 && Math.hypot(x, y) > 20) c.set(dk); } }));
      out.push(P(sph(11, 24, 14, 0), '#bff0ff', { pos: [0, 0, 4], scale: [1, 1, .9] }));
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; out.push(P(sph(1.8, 8, 6), i % 2 ? '#ffe066' : '#ff7ad9', { pos: [Math.cos(a) * 19, Math.sin(a) * 19, 2.2] })); }
      out.push(P(sph(6, 16, 12), '#7ee07e', { pos: [0, -1, 8] }));
      eyes(out, { y: -1, z: 12.5, r: 2.6, gap: 1.05, mood: 'happy', look: [0, -.4] });
      anim = { spin: 1 };
      break;
    }
    case 'ship': {
      const k = KIT && KIT.tug;
      if (k) { const g = k.clone(); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI); g.scale(46, 46, 46); out.push(tint(g, color)); }
      else out.push(P(rbox(22, 40, 14, 6), color));
      eyes(out, { y: -12, z: 14, r: 4, gap: 1.2, mood: 'grumpy' });
      for (const s of [-1, 1]) out.push(P(cyl(3, 3, 5, 12), DARK, { pos: [s * 15, 10, 0], rot: [0, 0, Math.PI / 2] }));
      anim = { bob: 1 };
      break;
    }
    case 'bird': {
      out.push(P(sph(9, 18, 14), '#f4f8fc', { scale: [1, 1.5, .9] }));
      for (const s of [-1, 1]) out.push(P(sph(16, 18, 10), '#f4f8fc', { pos: [s * 17, 2, 0], scale: [1, .38, .12], rot: [0, 0, s * .25], fn: (x, y, z, c) => { if (Math.abs(x) > 10) c.set('#7b869c'); } }));
      out.push(P(cone(3.4, 9, 12), '#ffb020', { pos: [0, -15, 2], rot: [Math.PI, 0, 0] }));
      eyes(out, { y: -6, z: 7.5, r: 3.4, gap: 1.0, mood: 'angry', look: [0, -.5] });
      out.push(P(slab(shapeFrom([[-5, 0], [5, 0], [0, 7]]), 1.6, .4), '#c9d2e3', { pos: [0, 12, 0] }));
      anim = { flap: 1 };
      break;
    }
    case 'sub': {
      out.push(P(caps(11, 18, 20), color, { rot: [0, 0, 0], scale: [1, 1, .9] }));
      for (const y of [-6, 4]) out.push(P(torus(3.2, 1, TAU, 8, 18), METAL, { pos: [0, y, 9.6] }), P(sph(2.6, 12, 8), '#4fc3e8', { pos: [0, y, 9.4], scale: [1, 1, .4] }));
      out.push(P(cyl(1.6, 1.6, 9, 10), dk, { pos: [5, 6, 11], rot: [Math.PI / 2, 0, 0] }));
      out.push(P(cyl(1.6, 1.6, 5, 10), dk, { pos: [5, 4, 15], rot: [0, 0, 0] }));
      out.push(P(slab(shapeFrom([[-9, 0], [9, 0], [0, 8]]), 2, .6), dk, { pos: [0, 20, 0] }));
      eyes(out, { y: -14, z: 7, r: 3.2, gap: 1.1, mood: 'grumpy' });
      anim = { bob: 1 };
      break;
    }
    case 'gumdrop': {
      out.push(P(lathe([[0, 18], [6, 17], [11, 12], [15, 3], [16, -6], [14, -10], [0, -10]], 28), color, { rot: [Math.PI / 2 - .25, 0, 0], fn: (x, y, z, c) => { const s = Math.sin(x * 2.3) * Math.sin(y * 2.1 + z); if (s > .85) c.lerp(C('#ffffff'), .6); } }));
      out.push(P(sph(3.4, 10, 8), '#ffffff', { pos: [-6, 5, 15], scale: [1.4, .8, .4] }));
      eyes(out, { y: -2, z: 14, r: 4, gap: 1.1, mood: 'grumpy' });
      mouth(out, { y: -9, z: 12.5, w: 5, mood: 'frown' });
      anim = { squash: 1 };
      break;
    }
    case 'jelly': {
      out.push(P(caps(10, 12, 20), color, { rot: [0, 0, Math.PI / 2 - .3], scale: [1, 1, .85] }));
      out.push(P(sph(3, 10, 8), '#ffffff', { pos: [-8, 6, 7], scale: [2, .7, .5], rot: [0, 0, -.3] }));
      eyes(out, { y: 0, z: 8, r: 3.6, gap: 1.15, mood: 'grumpy' });
      anim = { squash: 1 };
      break;
    }
    case 'lolli': {
      const cols = [color, '#ffffff', '#7fd6ff', '#ffffff'];
      out.push(P(cyl(20, 20, 6, 40), color, { rot: [Math.PI / 2, 0, 0], fn: (x, y, z, c) => { const a = Math.atan2(y, x), r = Math.hypot(x, y); c.set(cols[Math.floor(((a / TAU + r / 22) * 6 % 4 + 4) % 4)]); } }));
      out.push(P(torus(20, 2, TAU, 8, 40), lt, {}));
      out.push(P(cyl(1.8, 1.8, 26, 10), '#ffffff', { pos: [0, 30, -3] }));
      eyes(out, { y: 1, z: 5.5, r: 4.4, gap: 1.1, mood: 'grumpy' });
      anim = { spin: 1 };
      break;
    }
    case 'rock': {
      const k = KIT && KIT.meteor;
      if (k) { const g = k.clone(); g.scale(42, 42, 42); out.push(tint(g, color, .55)); }
      else out.push(P(new THREE.IcosahedronGeometry(20, 1), color));
      anim = { tumble: 1 };
      break;
    }
    case 'balloon': {
      out.push(P(sph(16, 26, 18), color, { pos: [0, 8, 0], scale: [1, 1.15, 1] }));
      out.push(P(sph(4, 10, 8), '#ffffff', { pos: [-6, 14, 12], scale: [1, 1.5, .5], rot: [0, 0, .4] }));
      out.push(P(cone(3, 4, 10), darker(color, .2), { pos: [0, -11, 0], rot: [Math.PI, 0, 0] }));
      out.push(P(cyl(.5, .5, 12, 5), '#ffffff', { pos: [0, -18, 0] }));
      out.push(P(rbox(13, 11, 11, 2.2, 2), '#ffd23f', { pos: [0, -28, 0] }));
      out.push(P(rbox(3, 11.4, 11.4, .6, 1), '#ff5d73', { pos: [0, -28, 0] }), P(rbox(13.4, 11.4, 3, .6, 1), '#ff5d73', { pos: [0, -28, 0] }));
      out.push(P(torus(2.4, 1, TAU, 6, 12), '#ff5d73', { pos: [-2.2, -21.5, 3] }), P(torus(2.4, 1, TAU, 6, 12), '#ff5d73', { pos: [2.2, -21.5, 3] }));
      anim = { bob: 1 };
      break;
    }
    case 'alien': {
      out.push(P(sph(11, 22, 16), color, { pos: [0, 2, 0], scale: [1.15, 1, .9] }));
      for (const s of [-1, 1]) { out.push(P(cyl(.8, .8, 9, 6), darker(color, .2), { pos: [s * 6, 14, 2], rot: [0, 0, -s * .45] })); out.push(P(sph(2.4, 10, 8), '#ffe066', { pos: [s * 8.5, 18, 2] })); }
      for (const s of [-1, 1]) out.push(P(sph(4.6, 14, 10), '#14102a', { pos: [s * 5, 1, 8], scale: [.85, 1.25, .5], rot: [0, 0, s * .4] }));
      for (const s of [-1, 1]) out.push(P(sph(1.3, 8, 6), '#ffffff', { pos: [s * 5 - 1, 3.5, 10.4] }));
      out.push(P(torus(14, 3, TAU, 10, 32), '#c9d2e3', { pos: [0, -4, -2], scale: [1, .45, 1], rot: [.2, 0, 0] }));
      anim = { wobble: 1 };
      break;
    }
    case 'blob': {
      out.push(P(sph(16, 26, 20), color, { scale: [1.1, .95, .9], fn: (x, y, z, c) => { c.lerp(C('#ffffff'), Math.max(0, z / 16) * .25); } }));
      out.push(P(sph(3.5, 10, 8), '#ffffff', { pos: [-7, 7, 12], scale: [1.4, .9, .4], rot: [0, 0, .5] }));
      eyes(out, { y: 1, z: 12, r: 4, gap: 1.1, mood: 'happy', look: [0, -.4] });
      mouth(out, { y: -6, z: 13, w: 4, mood: 'o' });
      anim = { squash: 1.6 };
      break;
    }
    case 'bee': {
      out.push(P(sph(11, 22, 16), color, { scale: [1, 1.25, .9], fn: (x, y, z, c) => { if (((y + 30) % 7.2) < 2.8 && y < 8) c.set('#2b2238'); } }));
      for (const s of [-1, 1]) out.push(P(sph(9, 14, 10), '#e8f7ff', { pos: [s * 10, 6, 8], scale: [1, .6, .15], rot: [0, 0, s * .6] }));
      out.push(P(cone(2, 5, 8), '#2b2238', { pos: [0, 15, 0] }));
      eyes(out, { y: -6, z: 7.5, r: 3.4, gap: 1.05, mood: 'happy', look: [0, -.4] });
      anim = { wobble: 1.5 };
      break;
    }
    case 'rocket': {
      out.push(P(lathe([[0, 22], [4, 18], [7, 10], [7.5, -6], [6, -12], [0, -12]], 22), color, { rot: [Math.PI, 0, 0], fn: (x, y, z, c) => { if (y < -12) c.set('#ffffff'); } }));
      out.push(P(cone(6.8, 9, 22), '#ffffff', { pos: [0, -17, 0], rot: [Math.PI, 0, 0] }));
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Math.PI / 2; out.push(P(slab(shapeFrom([[0, 0], [8, 0], [8, 3], [0, 10]]), 1.6, .4), darker(color, .25), { pos: [Math.cos(a) * 5, 8, Math.sin(a) * 5], rot: [0, -a, Math.PI] })); }
      out.push(P(torus(3, 1, TAU, 8, 16), METAL, { pos: [0, -2, 7.2] }), P(sph(2.4, 10, 8), '#4fc3e8', { pos: [0, -2, 7], scale: [1, 1, .5] }));
      out.push(P(cyl(4.6, 3.6, 4, 16), DARK, { pos: [0, 14, 0] }));
      anim = { rocket: 1 };
      break;
    }
    case 'turret': {
      out.push(P(cyl(15, 17, 8, 26), '#7c879b', { rot: [Math.PI / 2, 0, 0], pos: [0, 0, -4] }));
      out.push(P(sph(12, 22, 14), color, { pos: [0, 0, 1], scale: [1, 1, .8] }));
      out.push(P(cyl(3.6, 3.6, 18, 14), DARK, { pos: [0, -14, 4] }), P(cyl(4.6, 4.6, 3, 14), '#ff5d73', { pos: [0, -23, 4] }));
      eyes(out, { y: 3, z: 10, r: 3.6, gap: 1.1, mood: 'angry', look: [0, -.4] });
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; out.push(P(sph(1.4, 6, 5), '#ffe066', { pos: [Math.cos(a) * 15.5, Math.sin(a) * 15.5, 0.5] })); }
      break;
    }
    case 'blimp': {
      out.push(P(caps(13, 26, 22), color, { rot: [0, 0, Math.PI / 2], scale: [1, 1, .9], fn: (x, y, z, c) => { if (Math.abs(y) < 2.2) c.lerp(C('#ffffff'), .7); } }));
      for (const s of [-1, 1]) out.push(P(slab(shapeFrom([[0, 0], [9, 0], [9, 4], [0, 9]]), 2, .5), darker(color, .25), { pos: [24, s * 4, 0], rot: [0, 0, s > 0 ? 0 : 0], scale: [1, s, 1] }));
      out.push(P(rbox(12, 7, 6, 2, 2), '#ffe066', { pos: [0, -12, -2] }));
      eyes(out, { x: -12, y: 2, z: 11, r: 3.6, gap: 1.05, mood: 'grumpy', look: [-.2, -.4] });
      anim = { prop: { x: 33, y: 0, z: 0, r: 9, side: true } };
      break;
    }
    default: break;
  }
  const geo = out.length ? merge(out) : null;
  return { geo, anim };
}
// Kenney models come with their own colours. Repaint the "paint" vertices (if marked) towards `color`.
function tint(g, color, amt = 1) {
  const c = g.attributes.color, p = g.attributes._paint, out = new Float32Array(c.count * 3), col = C(color), tmp = new THREE.Color();
  for (let i = 0; i < c.count; i++) {
    tmp.setRGB(c.getX(i), c.getY(i), c.getZ(i));
    const k = p ? p.getX(i) : 0;
    if (k > 0) tmp.copy(col).multiplyScalar(Math.min(1.3, k));
    else if (!p && amt < 1) tmp.lerp(col, 1 - amt);
    out[i * 3] = tmp.r; out[i * 3 + 1] = tmp.g; out[i * 3 + 2] = tmp.b;
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', g.attributes.position.clone()); ng.setAttribute('normal', g.attributes.normal.clone());
  ng.setAttribute('color', new THREE.BufferAttribute(out, 3));
  if (g.index) ng.setIndex(g.index.clone());
  return ng.index ? ng.toNonIndexed() : ng;
}

// emoji sprites (enemy look 'emoji' and pickup icons)
const emojiTexCache = new Map();
export function emojiTexture(e, px = 128, ring = null) {
  const key = e + '|' + px + '|' + (ring || '');
  let t = emojiTexCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d');
  if (ring) {
    g.fillStyle = ring; g.beginPath(); g.arc(px / 2, px / 2, px * .47, 0, TAU); g.fill();
    g.lineWidth = px * .07; g.strokeStyle = '#ffffff'; g.stroke();
  }
  g.font = `${Math.round(px * (ring ? .56 : .8))}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(e, px / 2, px / 2 + px * .05);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  emojiTexCache.set(key, t);
  return t;
}

/** enemy actor: { group, inner, mat, anim, prop } */
export function makeEnemy(look, color, emoji) {
  const group = new THREE.Group(), inner = new THREE.Group(); group.add(inner);
  if (look === 'emoji') {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(emoji || '👾', 128), transparent: true }));
    sp.scale.set(44, 44, 1); inner.add(sp);
    return { group, inner, mat: sp.material, anim: { bob: 1 }, sprite: true };
  }
  const { geo, anim } = enemyGeo(look, color);
  const mat = actorMaterial(look === 'blob' ? { opacity: .9, roughness: .15 } : look === 'balloon' ? { roughness: .2 } : {});
  const body = new THREE.Mesh(geo, mat); inner.add(body);
  let prop = null;
  if (anim && anim.prop) {
    const pr = anim.prop;
    prop = new THREE.Group(); prop.position.set(pr.x || 0, pr.y, pr.z || 0);
    const blades = new THREE.Mesh(PROP_GEO(), mat); blades.scale.setScalar(pr.r / 15);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(pr.r, 20), new THREE.MeshBasicMaterial({ map: propBlurTex(), transparent: true, depthWrite: false, opacity: .6 }));
    if (pr.side) { prop.rotation.y = Math.PI / 2; } else if (pr.down != null) { blades.rotation.x = Math.PI / 2; disc.rotation.x = -Math.PI / 2; }
    prop.add(blades, disc); inner.add(prop);
  }
  return { group, inner, body, mat, anim: anim || {}, prop };
}

// ------------------------------------------------------------------ PICKUPS
// power-ups: a glossy coloured orb with the emoji floating inside a ring; coins: gold discs; gems: crystals
let COIN_GEO = null, GEM_GEO = null, ORB_GEO = null;
export function pickupGeos() {
  if (!COIN_GEO) {
    COIN_GEO = merge([
      P(cyl(9, 9, 3, 28), '#ffcf3d', { rot: [Math.PI / 2, 0, 0], fn: (x, y, z, c) => { if (Math.hypot(x, z) > 7.8) c.set('#e0a400'); } }),
      P(torus(5.6, .9, TAU, 6, 24), '#fff3a8', { pos: [0, 0, 1.6] }),
      P(rbox(1.8, 6, 1, .5, 1), '#fff3a8', { pos: [0, 0, 1.7] }),
    ]);
    GEM_GEO = merge([P(new THREE.OctahedronGeometry(10, 0), '#3fd0ff', { scale: [.9, 1.25, .9], fn: (x, y, z, c) => { if (y > 3) c.set('#9cecff'); } })]);
    ORB_GEO = merge([P(sph(17, 28, 18), '#ffffff')]);
  }
  return { coin: COIN_GEO, gem: GEM_GEO, orb: ORB_GEO };
}

// ------------------------------------------------------------------ BOSSES
// Each boss: a body plus a few moving parts. update(b, t) animates from the boss state.
export function makeBoss(look, color) {
  const group = new THREE.Group(), inner = new THREE.Group(); group.add(inner);
  const mat = actorMaterial();
  const parts = {};
  const add = (geo, o = {}) => { const m = new THREE.Mesh(geo, o.mat || mat); if (o.pos) m.position.set(...o.pos); if (o.rot) m.rotation.set(...o.rot); inner.add(m); return m; };
  const eyePair = (x, y, z, r, gap, parent = inner) => {
    // eyes as separate pupils so the boss can look at the players
    const pair = [];
    for (const s of [-1, 1]) {
      const white = new THREE.Mesh(merge([P(sph(r, 22, 16), '#ffffff', { scale: [1, 1.1, .75] })]), mat); white.position.set(x + s * r * gap, y, z); parent.add(white);
      const pupil = new THREE.Mesh(merge([P(sph(r * .52, 16, 12), '#1a1430', { scale: [1, 1, .5] }), P(sph(r * .16, 8, 6), '#ffffff', { pos: [-r * .18, r * .2, r * .26] })]), mat);
      pupil.position.set(x + s * r * gap, y, z + r * .62); parent.add(pupil);
      const brow = new THREE.Mesh(merge([P(caps(r * .2, r * 1.3, 8), '#2b1d3a', { rot: [0, 0, Math.PI / 2] })]), mat);
      brow.position.set(x + s * r * gap, y + r * 1.25, z + r * .5); brow.userData.side = s; parent.add(brow);
      pair.push({ white, pupil, brow, home: pupil.position.clone(), r, s });
    }
    return pair;
  };
  switch (look) {
    case 'bossCloud': {
      const out = [];
      cloudPuffs(out, color, 9, 70, 3, 0);
      cloudPuffs(out, lighter(color, .2), 6, 40, 11, 18);
      add(merge(out));
      // captain's hat
      const hat = merge([
        P(cyl(24, 26, 12, 30), '#1f2a55', { rot: [Math.PI / 2, 0, 0] }),
        P(cyl(30, 30, 2.4, 30), '#1f2a55', { rot: [Math.PI / 2, 0, 0], pos: [0, -4, -5], scale: [1, .7, 1] }),
        P(rbox(36, 8, 3, 1.5), '#11183a', { pos: [0, -16, -2] }),
        P(torus(22.5, 1.6, TAU, 8, 30), '#ffd23f', { pos: [0, 0, 4] }),
        P(slab(starShape(7, 3), 2, .5), '#ffd23f', { pos: [0, 0, 6.5] }),
      ]);
      parts.hat = add(hat, { pos: [0, 58, 30], rot: [-.25, 0, 0] });
      parts.eyes = eyePair(0, 8, 46, 12, 1.25);
      parts.mouth = add(merge([P(torus(12, 2.6, Math.PI * .7, 8, 18), '#2b1d3a', { rot: [0, 0, (Math.PI - Math.PI * .7) / 2] })]), { pos: [0, -26, 46] });
      for (const s of [-1, 1]) add(merge([P(sph(7, 12, 8), '#ffb3c6', { scale: [1, .55, .35] })]), { pos: [s * 34, -16, 44] });
      parts.wobble = 1;
      break;
    }
    case 'bossZap': {
      add(merge([
        P(sph(52, 32, 22), color, { scale: [1, .92, .8], fn: (x, y, z, c) => { if (y < -24) c.lerp(C(darker(color, .3)), .6); } }),
        P(rbox(84, 24, 30, 10, 3), '#3a4360', { pos: [0, -34, -6] }),
        P(torus(54, 4, TAU, 10, 40), '#8a93a8', { pos: [0, 0, -2], scale: [1, .92, 1] }),
      ]));
      // frizzy hair: white spikes all around the top
      const hair = []; for (let i = 0; i < 16; i++) { const a = Math.PI * (.08 + .84 * i / 15); hair.push(P(cone(9, 26, 8), '#f4f6ff', { pos: [Math.cos(a) * 52, Math.sin(a) * 46 + 4, 6 + (i % 3) * 4], rot: [0, 0, a - Math.PI / 2 + (i % 2 ? .25 : -.2)] })); }
      parts.hair = add(merge(hair));
      // glasses
      add(merge([P(torus(15, 2.6, TAU, 8, 28), '#2b2f45', { pos: [-19, 8, 38] }), P(torus(15, 2.6, TAU, 8, 28), '#2b2f45', { pos: [19, 8, 38] }), P(rbox(10, 3, 3, 1, 1), '#2b2f45', { pos: [0, 10, 38] })]));
      parts.eyes = eyePair(0, 8, 32, 10, 1.9);
      // moustache + tesla coils
      add(merge([P(caps(5, 18, 10), '#f4f6ff', { pos: [-11, -16, 40], rot: [0, 0, Math.PI / 2 + .3] }), P(caps(5, 18, 10), '#f4f6ff', { pos: [11, -16, 40], rot: [0, 0, Math.PI / 2 - .3] })]));
      parts.coils = [];
      for (const s of [-1, 1]) {
        add(merge([P(cyl(4, 6, 30, 12), '#8a93a8', { rot: [0, 0, s * .5] }), P(torus(6, 1.6, TAU, 6, 16), '#d08a3a', { pos: [s * -3, 4, 0], rot: [Math.PI / 2, 0, 0] }), P(torus(5, 1.6, TAU, 6, 16), '#d08a3a', { pos: [s * -5, 8, 0], rot: [Math.PI / 2, 0, 0] })]), { pos: [s * 64, -10, 0] });
        const tip = add(merge([P(sph(8, 16, 12), '#ffe066')]), { pos: [s * 72, 6, 0], mat: new THREE.MeshBasicMaterial({ color: '#fff3a0' }) });
        parts.coils.push(tip);
      }
      break;
    }
    case 'bossShip': {
      const k = KIT && KIT.barge;
      const hull = [];
      if (k) { const g = k.clone(); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI); g.scale(190, 190, 190); hull.push(tint(g, color)); }
      else hull.push(P(rbox(100, 170, 40, 18), color));
      add(merge(hull));
      // bridge with an admiral hat and big eyes
      add(merge([P(rbox(56, 34, 26, 7, 2), '#e8edf5', { pos: [0, 10, 28] }), P(rbox(48, 10, 4, 3, 1), '#2b3a5c', { pos: [0, 16, 41.5] })]));
      parts.eyes = eyePair(0, 4, 44, 9, 1.4);
      parts.hat = add(merge([
        P(sph(28, 24, 12, 0, TAU, 0, Math.PI / 2), '#1f2a55', { scale: [1.4, .55, .5], rot: [Math.PI / 2, 0, 0] }),
        P(slab(starShape(6, 2.6), 2, .4), '#ffd23f', { pos: [0, 0, 14] }),
        P(torus(4, 1, TAU, 6, 14), '#ffd23f', { pos: [-14, 0, 12] }), P(torus(4, 1, TAU, 6, 14), '#ffd23f', { pos: [14, 0, 12] }),
      ]), { pos: [0, 26, 44], rot: [-.5, 0, 0] });
      // two cannon turrets that aim
      parts.guns = [];
      for (const [gx, gy] of [[-34, -34], [34, -34]]) {
        const t = new THREE.Group(); t.position.set(gx, gy, 22); inner.add(t);
        t.add(new THREE.Mesh(merge([P(cyl(12, 13, 8, 22), '#5d6782', { rot: [Math.PI / 2, 0, 0] }), P(sph(10, 16, 10), '#7d88a3', { pos: [0, 0, 4], scale: [1, 1, .6] })]), mat));
        const barrel = new THREE.Mesh(merge([P(cyl(3.4, 3.8, 24, 12), '#2b2f45', { pos: [0, -14, 6] }), P(cyl(4.6, 4.6, 3, 12), '#ff5d73', { pos: [0, -26, 6] })]), mat);
        t.add(barrel); parts.guns.push(t);
      }
      parts.stack = add(merge([P(cyl(9, 11, 26, 18), '#ff5d73', { rot: [Math.PI / 2, 0, 0], fn: (x, y, z, c) => { if (z > 8) c.set('#2b2f45'); } })]), { pos: [0, 50, 28] });
      break;
    }
    case 'bossQueen': {
      add(merge([
        P(lathe([[0, 62], [20, 60], [40, 44], [54, 18], [58, -12], [52, -26], [0, -26]], 40), color, { rot: [Math.PI / 2 - .3, 0, 0], fn: (x, y, z, c) => { const s = Math.sin(x * .9) * Math.sin(y * .8 + z * .5); if (s > .9) c.lerp(C('#ffffff'), .7); } }),
        P(sph(10, 12, 10), '#ffffff', { pos: [-24, 22, 52], scale: [1.6, .8, .4] }),
      ]));
      parts.eyes = eyePair(0, 2, 50, 11, 1.4);
      // eyelashes instead of brows
      parts.eyes.forEach(e => { e.brow.geometry = merge([0, 1, 2].map(i => P(caps(1.4, 7, 6), '#2b1d3a', { pos: [(i - 1) * 5, 3, 0], rot: [0, 0, (i - 1) * -.45] }))); e.brow.position.y -= 2; });
      parts.mouth = add(merge([P(torus(11, 2.6, Math.PI * .75, 8, 18), '#b0205a', { rot: [0, 0, Math.PI + Math.PI * .125] })]), { pos: [0, -16, 52] });
      for (const s of [-1, 1]) add(merge([P(sph(7, 12, 8), '#ffffff', { scale: [1, .5, .3] })]), { pos: [s * 34, -12, 46], mat: new THREE.MeshBasicMaterial({ color: '#ffc2dc', transparent: true, opacity: .8 }) });
      const crown = [];
      crown.push(P(cyl(30, 26, 14, 36, 1), '#ffcf3d', { rot: [Math.PI / 2, 0, 0] }));
      for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; crown.push(P(cone(5.5, 16, 8), '#ffcf3d', { pos: [Math.cos(a) * 26, Math.sin(a) * 22, 12], rot: [Math.PI / 2, 0, 0] })); crown.push(P(sph(3, 10, 8), ['#ff5d73', '#3fb6ff', '#3ee08b'][i % 3], { pos: [Math.cos(a) * 28, Math.sin(a) * 24, 2] })); }
      parts.crown = add(merge(crown), { pos: [0, 50, 46], rot: [-.6, 0, 0] });
      parts.wand = add(merge([P(cyl(2, 2, 60, 10), '#ffffff', { fn: (x, y, z, c) => { if (((y + 60) % 12) < 6) c.set('#ff5d9e'); } }), P(slab(starShape(14, 6), 5, 1.5), '#ffe066', { pos: [0, 36, 0] })]), { pos: [70, 0, 30], rot: [0, 0, -.35] });
      break;
    }
    case 'bossMech': {
      add(merge([
        P(rbox(120, 96, 50, 20, 3), color, { fn: (x, y, z, c) => { if (y < -30) c.lerp(C(darker(color, .3)), .6); } }),
        P(rbox(84, 40, 10, 8, 2), '#3a4360', { pos: [0, 26, 24] }),
        P(rbox(150, 26, 30, 12, 2), darker(color, .15), { pos: [0, 30, -6] }),
        P(cyl(16, 20, 14, 20), '#5d6782', { pos: [-40, -56, 0] }), P(cyl(16, 20, 14, 20), '#5d6782', { pos: [40, -56, 0] }),
      ]));
      // visor eyes (glowing), antenna
      add(merge([P(rbox(70, 22, 6, 9, 2), '#141a30', { pos: [0, 26, 28] })]));
      parts.visor = [-18, 18].map(x => add(merge([P(sph(8, 16, 10), '#ffffff', { scale: [1.2, .8, .4] })]), { pos: [x, 26, 31], mat: new THREE.MeshBasicMaterial({ color: '#7fe8ff' }) }));
      parts.core = add(merge([P(sph(16, 24, 16), '#ffffff')]), { pos: [0, -14, 26], mat: new THREE.MeshBasicMaterial({ color: '#ffd23f' }) });
      add(merge([P(torus(19, 4, TAU, 10, 30), '#2b2f45')]), { pos: [0, -14, 27] });
      parts.arms = [];
      for (const s of [-1, 1]) {
        const arm = new THREE.Group(); arm.position.set(s * 86, 24, 0); inner.add(arm);
        arm.add(new THREE.Mesh(merge([P(sph(20, 20, 14), darker(color, .1)), P(rbox(26, 60, 26, 9, 2), color, { pos: [0, -36, 0] }), P(cyl(9, 11, 30, 16), '#2b2f45', { pos: [0, -74, 0] }), P(cyl(12, 12, 6, 16), '#ff5d73', { pos: [0, -90, 0] })]), mat));
        arm.userData.side = s; parts.arms.push(arm);
      }
      parts.antenna = add(merge([P(cyl(2, 2, 26, 8), METAL), P(sph(5, 12, 8), '#ff5d73', { pos: [0, 15, 0] })]), { pos: [0, 58, 6], rot: [-.3, 0, 0] });
      break;
    }
  }
  return { group, inner, mat, parts, look };
}

/** animate a boss model. b: {state, phase, flash, aim (radians, game space), hp (0-1)}, t seconds */
export function animateBoss(B, b, t) {
  const P = B.parts, st = b.state;
  const shake = st === 'tele' ? Math.sin(t * 60) * 2 : st === 'dying' ? Math.sin(t * 45) * 5 : 0;
  B.inner.position.x = shake;
  B.inner.position.y = Math.sin(t * 1.6) * 4;
  // eyes look towards the aim direction (game space: y down → model space: y up)
  if (P.eyes && b.aim != null) {
    const ax = Math.cos(b.aim), ay = -Math.sin(b.aim);
    P.eyes.forEach(e => { e.pupil.position.set(e.home.x + ax * e.r * .4, e.home.y + ay * e.r * .38, e.home.z); });
  }
  const anger = Math.min(1, b.phase * .5 + (st === 'tele' ? .3 : 0));
  if (P.eyes) P.eyes.forEach(e => { if (B.look !== 'bossQueen') e.brow.rotation.z = Math.PI / 2 * 0 + e.s * (-.15 - .45 * anger); });
  if (P.hat) P.hat.rotation.z = Math.sin(t * 2) * .06;
  if (P.coils) P.coils.forEach((c, i) => { const k = .7 + .3 * Math.abs(Math.sin(t * 14 + i * 2)); c.scale.setScalar(st === 'tele' ? k * 1.3 : k); });
  if (P.hair) P.hair.scale.setScalar(1 + .03 * Math.sin(t * 20) + (st === 'tele' ? .06 : 0));
  if (P.guns && b.aim != null) P.guns.forEach(g => { g.rotation.z = b.aim - Math.PI / 2 + Math.PI; g.rotation.z = -(b.aim) - Math.PI / 2 + Math.PI; });
  if (P.guns && b.aim != null) P.guns.forEach(g => { g.rotation.z = Math.PI / 2 - (Math.PI - (-b.aim)) ; g.rotation.z = -b.aim + Math.PI / 2 + Math.PI; });
  if (P.stack) P.stack.scale.set(1, 1, 1 + .05 * Math.sin(t * 8));
  if (P.crown) P.crown.rotation.z = Math.sin(t * 1.3) * .08;
  if (P.wand) P.wand.rotation.z = -.35 + Math.sin(t * 2.2) * .25;
  if (P.arms) P.arms.forEach(a => { const s = a.userData.side; a.rotation.z = s * (.15 + .1 * Math.sin(t * 1.5 + s)) + (st === 'tele' ? s * .25 : 0); });
  if (P.core) { const k = b.phase >= 3 ? 1.15 + .15 * Math.sin(t * 10) : .85 + .05 * Math.sin(t * 4); P.core.scale.setScalar(k); P.core.material.color.set(b.phase >= 3 ? '#ff7ad9' : '#ffd23f'); }
  if (P.visor) P.visor.forEach(v => v.material.color.set(st === 'tele' ? '#ff5d73' : '#7fe8ff'));
  if (P.mouth) P.mouth.scale.set(1, st === 'tele' ? 1.3 : 1, 1);
  // hurt flash and a touch of red when angry
  // (rate-limited: with 4 pilots hitting it nonstop the boss would otherwise stay white the whole fight)
  if (b.flash > 0 && !(t - (B.lastFlash ?? -9) < .24)) B.lastFlash = t;
  const f = t - (B.lastFlash ?? -9) < .05 ? .45 : 0;
  B.mat.emissive.setRGB(f || anger * .12, f, f || anger * .03);
}
