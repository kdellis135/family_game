/*
 * PUDDLEWICK FARM · 3D helpers shared by world3d.js, w3-build.js and w3-actors.js.
 * Models: assets/models/*.glb were "baked" from Kenney kits (see assets/CREDITS.txt): every model is one mesh
 * with per-vertex colours, its base at y = 0, 1 unit = 1 tile. A "_m" vertex attribute marks foliage (leaves)
 * or metal (tool heads) so seasons and tool levels can recolour them.
 */
import * as THREE from 'three';
export { THREE };
THREE.Cache.enabled = true;     // the character / animal models share one colour texture: fetch it once

export const PF = window.PF, E = PF.E;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// stable per-tile random 0..1 (same as render.js)
export const h2 = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// shared uniforms (time drives sway, water and weather)
export const U = { time: { value: 0 }, wind: { value: 1 } };

// ------------------------------------------------------------------ colours (hex in sRGB -> linear THREE.Color)
const colCache = new Map();
export function C(hex) { let c = colCache.get(hex); if (!c) { c = new THREE.Color(hex); colCache.set(hex, c); } return c; }
export function mixC(a, b, t) { return new THREE.Color().copy(C(a)).lerp(C(b), t); }

// ------------------------------------------------------------------ the model library
export const GEO = {};             // name -> BufferGeometry (position, normal, color u8, optional _m)
export const MODEL_URL = new URL('./assets/models/', import.meta.url).href;

export function geo(name) { return GEO[name] || null; }
export function prepGeo(g) {
  // de-interleave (glTF pads small attributes) so the merge code can read plain arrays
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name];
    if (name === 'color' && (a.isInterleavedBufferAttribute || a.itemSize !== 3 || !(a.array instanceof Uint8Array))) {
      const n = a.count, u = new Uint8Array(n * 3);
      for (let i = 0; i < n; i++) { u[i * 3] = Math.round(clamp(a.getX(i), 0, 1) * 255); u[i * 3 + 1] = Math.round(clamp(a.getY(i), 0, 1) * 255); u[i * 3 + 2] = Math.round(clamp(a.getZ(i), 0, 1) * 255); }
      g.setAttribute('color', new THREE.BufferAttribute(u, 3, true));
    } else if (a.isInterleavedBufferAttribute) {
      const n = a.count, k = a.itemSize, f = new Float32Array(n * k);
      for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) f[i * k + j] = a.getComponent ? a.getComponent(i, j) : [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)][j];
      g.setAttribute(name, new THREE.BufferAttribute(f, k));
    }
  }
  if (!g.index) { const n = g.attributes.position.count, a = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.color) { const n = g.attributes.position.count, c = new Uint8Array(n * 3).fill(255); g.setAttribute('color', new THREE.BufferAttribute(c, 3, true)); }
  g.computeBoundingBox();
  return g;
}

// ------------------------------------------------------------------ procedural building blocks (white, recoloured per part)
function boxGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0);   // base at y = 0
  g.deleteAttribute('uv'); return prepGeo(g);
}
function cylGeo(seg) { const g = new THREE.CylinderGeometry(.5, .5, 1, seg, 1); g.translate(0, .5, 0); g.deleteAttribute('uv'); return prepGeo(g); }
function coneGeo(seg) { const g = new THREE.ConeGeometry(.5, 1, seg, 1); g.translate(0, .5, 0); g.deleteAttribute('uv'); return prepGeo(g); }
function sphGeo() { const g = new THREE.IcosahedronGeometry(.5, 1); g.translate(0, .5, 0); g.deleteAttribute('uv'); return prepGeo(g); }
function octGeo() { const g = new THREE.OctahedronGeometry(.5, 0); g.translate(0, .5, 0); g.deleteAttribute('uv'); return prepGeo(g); }
export function initPrims() {
  GEO._box = boxGeo(); GEO._cyl = cylGeo(10); GEO._cyl6 = cylGeo(6); GEO._cone = coneGeo(8); GEO._cone4 = coneGeo(4); GEO._sph = sphGeo(); GEO._oct = octGeo();
  const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); q.deleteAttribute('uv'); GEO._quad = prepGeo(q);
}

// ------------------------------------------------------------------ Parts: collect model copies, then merge into ONE mesh
// p = { g, m: Matrix4, mul?: Color, leaf?: Color (foliage recolour), metal?: Color, sway?: number, plaster?: Color, roof?: Color }
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
export class Parts {
  constructor() { this.list = []; }
  // add a model at (x, y, z) with yaw (radians) and scale (number or [sx, sy, sz])
  add(name, x, y, z, yaw = 0, scale = 1, opt = {}) {
    const g = typeof name === 'string' ? GEO[name] : name; if (!g) return null;
    _e.set(opt.pitch || 0, yaw, opt.roll || 0); _q.setFromEuler(_e);
    if (Array.isArray(scale)) _s.set(scale[0], scale[1], scale[2]); else _s.set(scale, scale, scale);
    const m = new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s);
    const p = Object.assign({ g, m }, opt); this.list.push(p); return p;
  }
  // a coloured box from (x0,y0,z0) to (x1,y1,z1), optional yaw around its centre
  box(x0, y0, z0, x1, y1, z1, col, opt = {}) {
    const p = this.add('_box', (x0 + x1) / 2, y0, (z0 + z1) / 2, opt.yaw || 0, [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)], Object.assign({ mul: typeof col === 'string' ? C(col) : col }, opt));
    return p;
  }
  prim(kind, x, y, z, sx, sy, sz, col, opt = {}) { return this.add(kind, x, y, z, opt.yaw || 0, [sx, sy, sz], Object.assign({ mul: typeof col === 'string' ? C(col) : col }, opt)); }
  raw(g, opt = {}) { this.list.push(Object.assign({ g, m: null }, opt)); }
  get empty() { return !this.list.length; }
}

const _c = new THREE.Color(), _hsl = {};
// merge all parts into one indexed BufferGeometry with position, normal, color (u8) and aSway
export function mergeParts(parts) {
  const L = parts.list; if (!L.length) return null;
  let nv = 0, ni = 0;
  for (const p of L) { nv += p.g.attributes.position.count; ni += p.g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Uint8Array(nv * 3), sw = new Float32Array(nv);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const p of L) {
    const g = p.g, P = g.attributes.position.array, N = g.attributes.normal.array, CA = g.attributes.color, CC = CA.array, cn = CA.normalized ? 1 / 255 : 1;
    const M = g.attributes._m ? g.attributes._m.array : null, n = g.attributes.position.count;
    const e = p.m ? p.m.elements : null;
    // normal matrix (inverse transpose of upper 3x3); fine for our scaled/rotated parts
    let nm = null;
    if (e) { const m3 = new THREE.Matrix3().setFromMatrix4(p.m); m3.invert().transpose(); nm = m3.elements; }
    const hgt = p.sway ? Math.max(.05, g.boundingBox.max.y) : 1;
    const recol = p.leaf || p.metal || p.plaster || p.roof;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], o = (vo + i) * 3;
      if (e) {
        pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2];
        let nx = nm[0] * a + nm[3] * b + nm[6] * c, ny = nm[1] * a + nm[4] * b + nm[7] * c, nz = nm[2] * a + nm[5] * b + nm[8] * c;
        const l = Math.hypot(nx, ny, nz) || 1; nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l;
      } else { pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; nor[o] = N[i * 3]; nor[o + 1] = N[i * 3 + 1]; nor[o + 2] = N[i * 3 + 2]; }
      let r = CC[i * 3] * cn, gg = CC[i * 3 + 1] * cn, bb = CC[i * 3 + 2] * cn;
      if (recol) {
        // foliage is marked by the bake (_m); models without the mark use their teal "grass" colour instead
        const mk = M ? M[i] : (p.leaf && gg > r * 1.25 && bb > r * 1.1 && bb > gg * .7 ? 1 : 0);
        if (p.leaf && mk > .5) { const lum = (r * .3 + gg * .59 + bb * .11); const k = clamp(lum / .32, .45, 1.6); r = p.leaf.r * k; gg = p.leaf.g * k; bb = p.leaf.b * k; }
        else if (p.metal && mk > .5) { const lum = (r * .3 + gg * .59 + bb * .11); const k = clamp(lum / .35, .5, 1.5); r = p.metal.r * k; gg = p.metal.g * k; bb = p.metal.b * k; }
        else if (p.plaster || p.roof) {
          _c.setRGB(r, gg, bb); _c.getHSL(_hsl);
          if (p.plaster && _hsl.s < .3 && _hsl.l > .3) { const k = clamp(_hsl.l / .5, .7, 1.25); r = p.plaster.r * k; gg = p.plaster.g * k; bb = p.plaster.b * k; }
          else if (p.roof && _hsl.s > .25 && _hsl.h > .3 && _hsl.h < .6) { const k = clamp(_hsl.l / .4, .6, 1.4); r = p.roof.r * k; gg = p.roof.g * k; bb = p.roof.b * k; }
        }
      }
      if (p.mul) { r *= p.mul.r; gg *= p.mul.g; bb *= p.mul.b; }
      col[o] = Math.min(255, r * 255 + .5); col[o + 1] = Math.min(255, gg * 255 + .5); col[o + 2] = Math.min(255, bb * 255 + .5);
      sw[vo + i] = p.sway ? p.sway * clamp(y / hgt, 0, 1) : 0;
    }
    const I = g.index.array;
    for (let k = 0; k < I.length; k++) idx[io + k] = I[k] + vo;
    vo += n; io += I.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  out.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

// ------------------------------------------------------------------ materials
// the one material for the whole static world: vertex colours + a gentle wind sway (aSway attribute)
export function swayMaterial(extra = {}) {
  const m = new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, extra));
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uWind = U.wind;
    sh.vertexShader = 'attribute float aSway;\nuniform float uTime;\nuniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (aSway > 0.0) {
        vec4 wp0 = modelMatrix * vec4(position, 1.0);
        float ph = uTime * 1.7 + wp0.x * .55 + wp0.z * .37;
        transformed.x += sin(ph) * aSway * .07 * uWind;
        transformed.z += cos(ph * .8) * aSway * .045 * uWind;
      }`);
  };
  m.customProgramCacheKey = () => 'sway';
  return m;
}

// ------------------------------------------------------------------ canvas textures (sprites, glows)
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}
const texCache = new Map();
export function cachedTex(key, w, h, draw) { let t = texCache.get(key); if (!t) { t = canvasTex(w, h, draw); texCache.set(key, t); } return t; }
export function glowTex() {
  return cachedTex('glow', 64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
export function blobTex() {
  return cachedTex('blob', 64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(20,18,30,.55)'); gr.addColorStop(.55, 'rgba(20,18,30,.3)'); gr.addColorStop(1, 'rgba(20,18,30,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
// an item / emoji picture as a sprite texture (uses the 2D game pictures)
export function iconTex(id) { return cachedTex('ic:' + id, 128, 128, (g) => { g.drawImage(PF.SP.icon(id, 128), 0, 0, 128, 128); }); }
export function emojiTex(e) { return cachedTex('em:' + e, 128, 128, (g) => { g.drawImage(PF.SP.emoji(e, 100), 0, 0, 128, 128); }); }
const spriteMats = new Map();
export function spriteMat(key, texFn, opt = {}) {
  let m = spriteMats.get(key);
  if (!m) { m = new THREE.SpriteMaterial(Object.assign({ map: texFn(), transparent: true, depthWrite: false }, opt)); spriteMats.set(key, m); }
  return m;
}
