/*
 * Sky Squad: the players' aircraft, built in code (no model files to download).
 *
 *   Sparrow        'classic'  WWII-style prop fighter (Mustang-like): bubble canopy, four-blade prop
 *   Bumble         'chubby'   aerobatic biplane (Pitts-like): radial cowling, open cockpit, sunburst wing
 *   Zippy          'dart'     modern jet fighter (F-16-like): gold canopy, wingtip missiles, afterburner
 *   Twinkle        'star'     futuristic jet: forward-swept wings, glowing accent lines, twin plasma engines
 *   Thunder Duck   'duck'     armoured twin-engine attack jet (A-10-like): straight wings, twin tails, bombs
 *   Rainbow Comet  'comet'    stealth air-superiority jet (F-22-like): diamond wings, canted fins, pearl paint
 *
 * Every aircraft is made of lofted surfaces (fuselage cross-sections, airfoil wings) plus small turned
 * parts. All opaque parts are merged into ONE geometry with per-vertex material numbers (pbr: roughness,
 * metalness, kind) and surface coordinates (uvp: along, across, part), so a plane is drawn with one paint
 * shader: the player's colour, the hangar paint job (stripes, dots, checkers, lightning, gold, rainbow),
 * panel lines, control-surface hinges, roundels and anti-glare panels are all drawn by that shader.
 * The canopy glass is a second mesh; propellers / flames are small extra meshes.
 *
 * Two levels of detail ('hi' / 'lo'), both built up front, so the Graphics setting only toggles which one
 * is visible (no rebuilding, no new shaders).
 *
 * Model space: +Y = forward (up the screen), +X = right wing, +Z = up (towards the game camera).
 * Units are game units; the origin is the hit spot.
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

// monotone cubic interpolation through keyframes (no overshoot)
function mono(xs, ys) {
  const n = xs.length, d = [], m = new Array(n).fill(0);
  if (n === 1) return () => ys[0];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return x => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const curve = (keys, col) => { const ks = keys.slice().sort((a, b) => a[0] - b[0]); return mono(ks.map(k => k[0]), ks.map(k => k[col] ?? 0)); };
const F = v => typeof v === 'function' ? v : Array.isArray(v) ? (t => lerp(v[0], v[1], t)) : (() => v);

// ------------------------------------------------------------------ materials (per vertex)
// kind (read by the paint shader):
//   0 plain · 1 paint (player colour + paint job + panel lines + markings) · 2 trim (darker shade of the
//   player colour) · 3 glow (vertex colour, emissive) · 4 player colour, plain (helmet) · 5 nav light
//   (bright emissive) · 6 accent glow (player colour, emissive) · 7 plain with a full clear coat
const MAT_DEF = {
  paint:   ['#ffffff', .34, .05, 1],
  trim:    ['#ffffff', .34, .1, 2],
  white:   ['#eef1f5', .32, 0, 7],
  black:   ['#121419', .35, .1, 7],
  matte:   ['#24272e', .82, 0, 0],
  metal:   ['#bcc3cd', .26, 1, 0],
  steel:   ['#727a85', .34, 1, 0],
  burnt:   ['#4a423d', .42, .9, 0],
  gunmetal:['#3a3f48', .3, .9, 0],
  rubber:  ['#141416', .9, 0, 0],
  hole:    ['#040506', 1, 0, 0],
  seat:    ['#2a2d33', .75, 0, 0],
  helmet:  ['#ffffff', .28, 0, 4],
  visor:   ['#10141f', .05, .85, 7],
  prop:    ['#1b1c20', .55, .2, 0],
  propTip: ['#f2c21a', .45, 0, 0],
  olive:   ['#5f6650', .7, 0, 0],
  bomb:    ['#6c7380', .5, .2, 0],
  missile: ['#e8ebef', .38, 0, 7],
  glowO:   ['#ff9a3c', .5, 0, 3],
  glowB:   ['#7fe6ff', .5, 0, 3],
  navR:    ['#ff2238', .3, 0, 5],
  navG:    ['#22ff66', .3, 0, 5],
  navW:    ['#ffffff', .3, 0, 5],
  accent:  ['#ffffff', .3, 0, 6],
};
const MAT = {};
for (const k in MAT_DEF) { const [c, r, m, kind] = MAT_DEF[k]; MAT[k] = { c: new THREE.Color(c), r, m, k: kind }; }
const mat = m => typeof m === 'string' ? MAT[m] : m;

// ------------------------------------------------------------------ geometry builder
const _v = new THREE.Vector3(), _n = new THREE.Vector3();
class Geo {
  constructor() { this.P = []; this.N = []; this.C = []; this.R = []; this.U = []; this.D = []; this.I = []; }
  get n() { return this.P.length / 3; }
  vtx(x, y, z, nx, ny, nz, m, u = 0, v = 0, part = 0, d0 = 0, d1 = 0) {
    this.P.push(x, y, z); this.N.push(nx, ny, nz); this.C.push(m.c.r, m.c.g, m.c.b); this.R.push(m.r, m.m, m.k);
    this.U.push(u, v, part); this.D.push(d0, d1);
    return this.n - 1;
  }
  /** parametric grid surface. f(i, j) → [x, y, z, u, v, part, d0, d1]; i = 0..ni, j = 0..nj (wrap: j = 0..nj-1).
   *  Normals are averaged face normals; the winding is made to face outwards (signed volume). */
  surf(ni, nj, f, m, wrap = false) {
    m = mat(m);
    const J = wrap ? nj : nj + 1, pts = [];
    for (let i = 0; i <= ni; i++) for (let j = 0; j < J; j++) pts.push(f(i, j));
    const id = (i, j) => i * J + (wrap ? j % nj : j);
    const tris = [];
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
      tris.push(a, b, c, a, c, d);
    }
    this._finish(pts, tris, m);
  }
  _finish(pts, tris, m) {
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= pts.length; cy /= pts.length; cz /= pts.length;
    let vol = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const A = pts[tris[t]], B = pts[tris[t + 1]], C = pts[tris[t + 2]];
      const ax = A[0] - cx, ay = A[1] - cy, az = A[2] - cz, bx = B[0] - cx, by = B[1] - cy, bz = B[2] - cz, qx = C[0] - cx, qy = C[1] - cy, qz = C[2] - cz;
      vol += ax * (by * qz - bz * qy) + ay * (bz * qx - bx * qz) + az * (bx * qy - by * qx);
    }
    if (vol < 0) for (let t = 0; t < tris.length; t += 3) { const s = tris[t + 1]; tris[t + 1] = tris[t + 2]; tris[t + 2] = s; }
    const nor = new Float64Array(pts.length * 3);
    for (let t = 0; t < tris.length; t += 3) {
      const A = pts[tris[t]], B = pts[tris[t + 1]], C = pts[tris[t + 2]];
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], fx = C[0] - A[0], fy = C[1] - A[1], fz = C[2] - A[2];
      const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      for (let k = 0; k < 3; k++) { const q = tris[t + k] * 3; nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
    }
    const base = this.n;
    pts.forEach((p, k) => {
      let nx = nor[k * 3], ny = nor[k * 3 + 1], nz = nor[k * 3 + 2];
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) { nx = p[0] - cx; ny = p[1] - cy; nz = p[2] - cz; }
      const L = Math.hypot(nx, ny, nz) || 1;
      this.vtx(p[0], p[1], p[2], nx / L, ny / L, nz / L, p[8] ? mat(p[8]) : m, p[3] || 0, p[4] || 0, p[5] || 0, p[6] || 0, p[7] || 0);
    });
    for (const t of tris) this.I.push(base + t);
  }
  /** a three.js geometry in one material (or m(x, y, z) → material per vertex), placed with matrix M;
   *  mirror: also add its mirror image (x → -x) */
  add(geo, m, M, mirror) {
    const g = geo.index ? geo : geo;   // indexed or not, handled below
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
    const cnt = idx ? idx.count : pos.count;
    for (const sx of mirror ? [1, -1] : [1]) {
      const pts = [], nrm = [];
      const NM = M ? new THREE.Matrix3().getNormalMatrix(M) : null;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i);
        const lx = _v.x, ly = _v.y, lz = _v.z;
        if (M) { _v.applyMatrix4(M); _n.applyMatrix3(NM).normalize(); }
        const mm = typeof m === 'function' ? mat(m(lx, ly, lz)) : mat(m);
        pts.push([_v.x * sx, _v.y, _v.z, 0, 0, 0, 0, 0, mm]); nrm.push(_n.x * sx, _n.y, _n.z);
      }
      const tris = [];
      for (let i = 0; i < cnt; i += 3) tris.push(idx ? idx.getX(i) : i, idx ? idx.getX(i + 1) : i + 1, idx ? idx.getX(i + 2) : i + 2);
      // outward winding (signed volume), then make the stored normals agree with the winding
      let cx = 0, cy = 0, cz = 0; for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; } cx /= pts.length; cy /= pts.length; cz /= pts.length;
      let vol = 0, agree = 0;
      for (let t = 0; t < tris.length; t += 3) {
        const A = pts[tris[t]], B = pts[tris[t + 1]], C = pts[tris[t + 2]];
        const ax = A[0] - cx, ay = A[1] - cy, az = A[2] - cz, bx = B[0] - cx, by = B[1] - cy, bz = B[2] - cz, qx = C[0] - cx, qy = C[1] - cy, qz = C[2] - cz;
        vol += ax * (by * qz - bz * qy) + ay * (bz * qx - bx * qz) + az * (bx * qy - by * qx);
      }
      if (vol < 0) for (let t = 0; t < tris.length; t += 3) { const s = tris[t + 1]; tris[t + 1] = tris[t + 2]; tris[t + 2] = s; }
      for (let t = 0; t < tris.length; t += 3) {
        const A = pts[tris[t]], B = pts[tris[t + 1]], C = pts[tris[t + 2]];
        const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], fx = C[0] - A[0], fy = C[1] - A[1], fz = C[2] - A[2];
        const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, q = tris[t] * 3;
        agree += nx * nrm[q] + ny * nrm[q + 1] + nz * nrm[q + 2];
      }
      const sg = agree < 0 ? -1 : 1, base = this.n;
      pts.forEach((p, k) => this.vtx(p[0], p[1], p[2], nrm[k * 3] * sg, nrm[k * 3 + 1] * sg, nrm[k * 3 + 2] * sg, p[8]));
      for (const t of tris) this.I.push(base + t);
    }
    geo.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.R, 3));
    g.setAttribute('uvp', new THREE.Float32BufferAttribute(this.U, 3));
    g.setAttribute('pdim', new THREE.Float32BufferAttribute(this.D, 2));
    g.setIndex(this.I);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')), new THREE.Vector3(sx, sy, sz));
const cyl = (rt, rb, h, s = 14, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open);
const sph = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
/** turned part along +Y: prof = [[radius, y], ...] */
const lathe = (prof, s = 20) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), s);

// ------------------------------------------------------------------ surfaces
/** fuselage: keys [[y, halfWidth, top, bottom, zCentre?], ...]; e = superellipse exponent (2 = round) */
function body(B, keys, o = {}) {
  const hw = curve(keys, 1), tp = curve(keys, 2), bt = curve(keys, 3), zc = curve(keys, 4);
  const ys = keys.map(k => k[0]), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const seg = o.seg || 20, n = o.n || 24, ef = F(o.e ?? 2.2);
  B.surf(n, seg, (i, j) => {
    const y = y0 + (y1 - y0) * (1 - Math.cos(Math.PI * i / n)) / 2;
    const th = -Math.PI / 2 + TAU * j / seg, c = Math.cos(th), s = Math.sin(th);
    const k = 2 / ef((y - y0) / (y1 - y0), y), w = Math.max(.03, hw(y));
    const x = w * Math.sign(c) * Math.pow(Math.abs(c), k);
    const z = zc(y) + Math.max(.03, s >= 0 ? tp(y) : bt(y)) * Math.sign(s) * Math.pow(Math.abs(s), k);
    return [x, y, z, y, Math.abs(th - Math.PI / 2) / Math.PI, o.part ?? 1, w, 0];
  }, o.m || 'paint', true);
  return { hw, tp, bt, zc };
}
/** glass canopy / bubble: the upper half of a loft. keys [[y, halfWidth, height]], sitting on base(y) */
function bubble(B, keys, base, o = {}) {
  const hw = curve(keys, 1), ht = curve(keys, 2);
  const ys = keys.map(k => k[0]), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const seg = o.seg || 14, n = o.n || 14, e = o.e || 2.1;
  B.surf(n, seg, (i, j) => {
    const y = y0 + (y1 - y0) * (1 - Math.cos(Math.PI * i / n)) / 2;
    const th = Math.PI * j / seg, c = Math.cos(th), s = Math.sin(th), k = 2 / e;
    const w = Math.max(.02, hw(y)), h = Math.max(.02, ht(y));
    return [w * Math.sign(c) * Math.pow(Math.abs(c), k), y, base(y) + h * Math.pow(s, k), 0, 0, 0];
  }, o.m || 'white', false);
}
/** a wing / tail / fin: airfoil sections from root (t = 0) to tip (t = 1).
 *  o: { x0, x1, le, ch, z, th: number | [root, tip] | fn(t), n, k, part, m, tipR, tipMin, camber, M, mirror } */
function wing(B, o) {
  const le = F(o.le), ch = F(o.ch), zf = F(o.z ?? 0), thf = F(o.th ?? .1);
  const n = o.n || 10, K = o.k || 10, span = o.x1 - o.x0;
  const tipR = o.tipR ?? .04, tipMin = o.tipMin ?? .92;
  const sides = o.mirror === false ? [1] : [1, -1];
  for (const side of sides) {
    B.surf(n, 2 * K, (i, j) => {
      const t = Math.sin(i / n * Math.PI / 2);   // more stations towards the tip
      let C = ch(t), LE = le(t), TH = thf(t);
      if (t > 1 - tipR) {
        const q = (t - (1 - tipR)) / tipR, f = Math.sqrt(Math.max(0, 1 - q * q));
        const C2 = C * lerp(tipMin, 1, f); LE -= (C - C2) * .4; C = C2; TH *= f;
      }
      const kk = j <= K ? K - j : j - K, c = (1 - Math.cos(Math.PI * kk / K)) / 2, upper = j <= K;
      const yt = 5 * TH * (.2969 * Math.sqrt(c) - .126 * c - .3516 * c * c + .2843 * c * c * c - .1036 * c * c * c * c);
      const cam = (o.camber ?? .02) * 4 * c * (1 - c);
      _v.set(o.x0 + span * t, LE - c * C, zf(t) + (cam + (upper ? yt : -yt * .85)) * C);
      if (o.M) _v.applyMatrix4(o.M);
      return [_v.x * side, _v.y, _v.z, t, c, o.part ?? 2, C, span];
    }, o.m || 'paint', false);
  }
}
/** a vertical fin (or a pair, canted by `cant` and mirrored): base at (x, y, z) */
function fin(B, o) {
  const M = new THREE.Matrix4().makeTranslation(o.x || 0, 0, o.zb || 0).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2 + (o.cant || 0)));
  wing(B, { ...o, x0: o.x0 ?? 0, x1: o.h, M, part: 4, mirror: !!o.pair, camber: 0 });
}
/** propeller blades in the XZ plane (spinning about Y) */
function blades(B, nb, r, o = {}) {
  for (let k = 0; k < nb; k++) {
    const a = k / nb * TAU;
    const g = sph(1, 10, 6);
    const M = new THREE.Matrix4().makeTranslation(0, o.y || 0, 0).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(M4(0, 0, r * .52, 0, 0, o.pitch ?? .45, o.chord || 1.3, .22, r * .5));
    B.add(g, (x, y, z) => z > .78 ? 'propTip' : 'prop', M);
  }
}

// ------------------------------------------------------------------ the aircraft
// Each builder fills B (opaque parts), G (glass) and P (propeller, optional) and returns the plane's info.
// lod: true = detailed ('hi'), false = light ('lo').
const AIRCRAFT = {
  // ---------------------------------------------------------- Sparrow: WWII-style prop fighter
  classic(B, G, P, hi) {
    const S = hi ? 22 : 12, N = hi ? 30 : 14, WK = hi ? 12 : 6, WN = hi ? 12 : 6;
    const fu = body(B, [
      [26.6, 3.7, 3.7, 3.7], [23, 4.5, 4.6, 4.7], [15, 5.0, 5.1, 5.4], [7, 4.9, 5.0, 5.7], [0, 4.6, 4.5, 6.4],
      [-6, 4.1, 4.1, 6.4], [-13, 3.3, 3.7, 4.6], [-20, 2.3, 3.3, 2.9], [-26, 1.1, 2.9, 1.6], [-28.4, .25, 2.4, .7],
    ], { seg: S, n: N, e: (t) => lerp(2.1, 2.6, t) });
    const top = y => fu.tp(y);
    // canopy (bubble) and the pilot under it
    bubble(G, [[10.8, .3, .2], [8.5, 2.3, 2.6], [5, 2.85, 3.6], [1, 2.7, 3.3], [-2.5, 1.6, 1.8], [-4, .3, .2]], y => top(y) - .7, { seg: hi ? 16 : 10, n: hi ? 14 : 8 });
    if (hi) {
      B.add(sph(1.45, 14, 10), 'helmet', M4(0, 4.2, top(4.2) + 1.2));
      B.add(sph(1.0, 12, 8), 'visor', M4(0, 5.2, top(5.2) + 1.25, 0, 0, 0, 1.1, .7, .8));
      B.add(box(3.6, 1.2, 2.6), 'seat', M4(0, 2.4, top(2.4) + .6));
      B.add(box(.5, 1.6, 2.2), 'black', M4(0, -5.6, top(-5.6) + .9, -.5, 0, 0));          // radio mast
      for (let i = 0; i < 6; i++) B.add(box(1.0, .8, .9), 'burnt', M4(4.65, 15.4 + i * 1.35, 1.4, 0, .5, 0), true);   // exhaust stacks
      for (let i = 0; i < 3; i++) B.add(cyl(.32, .32, 2, 6), 'hole', M4(12.5 + i * 1.6, 8.4 - i * .25, -.4), true);    // gun ports
    }
    // spinner + propeller
    P.add(lathe([[0, 35], [1.3, 34.4], [2.6, 33], [3.5, 31], [3.75, 29], [3.75, 27.6]], hi ? 22 : 12), 'trim');
    blades(P, 4, 15.5, { pitch: .5, y: 31 });
    // wings, tail
    wing(B, { x0: 2, x1: 33.2, le: t => 10.2 - 4.6 * t, ch: [13.6, 6.2], z: t => -.8 + t * 2.6, th: [.15, .1], n: WN, k: WK, tipR: .07, tipMin: .55 });
    wing(B, { x0: 1, x1: 12.6, le: t => -17.2 - 2.2 * t, ch: [8.2, 4.4], z: 1.5, th: [.1, .08], n: hi ? 6 : 4, k: hi ? 8 : 5, part: 3, tipR: .2, tipMin: .5 });
    fin(B, { h: 10.5, zb: 2.6, le: t => -14.8 - 7.6 * t, ch: [11.5, 5], th: [.1, .07], n: hi ? 7 : 4, k: hi ? 8 : 5, tipR: .25, tipMin: .45 });
    B.add(sph(.55, 8, 6), 'navR', M4(-33.3, 3.4, 1.8)); B.add(sph(.55, 8, 6), 'navG', M4(33.3, 3.4, 1.8)); B.add(sph(.45, 8, 6), 'navW', M4(0, -28.6, 2.7));
    return {
      prop: { y: 31, r: 15.5 }, tips: [[-33.3, 2.6, 1.8], [33.3, 2.6, 1.8]], nav: [[-33.6, 3.4, 1.8, 'r'], [33.6, 3.4, 1.8, 'g'], [0, -29, 2.8, 'w']],
      exhaust: [], flames: [], span: 33.3,
      panel: [6.5, 1, -26, 24], nose: 24, deco: [24, 2.8, 3.1, 1],
      regions: [[0, 19.4, 4, 1, 1.3, 6, 4, 0], [0, 25.6, 0, 4, 8, 1.2, 8, 0]],   // anti-glare panel, nose band
      glass: 'clear',
    };
  },

  // ---------------------------------------------------------- Bumble: aerobatic biplane
  chubby(B, G, P, hi) {
    const S = hi ? 22 : 12, N = hi ? 26 : 12, WK = hi ? 10 : 6, WN = hi ? 10 : 5;
    const fu = body(B, [
      [21.5, 5.9, 5.9, 5.9], [18, 6.5, 6.5, 6.6], [12, 6.4, 6.3, 6.6], [5, 5.7, 5.2, 6.1], [-2, 4.9, 4.7, 5.5],
      [-10, 3.7, 4.1, 4.3], [-18, 2.3, 3.5, 2.8], [-24, .8, 2.9, 1.2], [-25.6, .22, 2.4, .5],
    ], { seg: S, n: N, e: t => lerp(2, 2.5, t) });
    const top = y => fu.tp(y);
    // radial engine: cowling lip, dark inside, cylinder heads, spinner
    B.add(lathe([[5.2, 21.2], [6.05, 21.4], [6.25, 22.3], [5.9, 23.2], [5.0, 23.3]], hi ? 28 : 14), 'trim');
    B.add(cyl(5.1, 5.1, .4, hi ? 24 : 12), 'hole', M4(0, 22.6, 0));
    if (hi) for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; B.add(cyl(.95, 1.05, 2.4, 8), 'steel', M4(Math.cos(a) * 3.5, 22.6, Math.sin(a) * 3.5, 0, 0, 0)); }
    P.add(lathe([[0, 27.4], [1.2, 27], [2.2, 25.8], [2.5, 24], [2.5, 23]], hi ? 18 : 10), 'trim');
    blades(P, 2, 14, { pitch: .55, chord: 1.6, y: 25 });
    // open cockpit: windscreen, coaming, pilot
    bubble(G, [[2.4, .3, .2], [1.2, 2.4, 1.8], [-.4, 2.6, 2.2], [-.8, 2.2, 2.0]], y => top(y) - .3, { seg: hi ? 12 : 8, n: hi ? 6 : 4, e: 3 });
    B.add(new THREE.TorusGeometry(2.7, .45, 6, hi ? 20 : 12), 'black', M4(0, -3.6, top(-3.6) - .1, 0, 0, 0, 1, 1.35, 1));
    B.add(cyl(2.4, 2.4, .3, 14), 'seat', M4(0, -3.6, top(-3.6) - .35, Math.PI / 2, 0, 0, 1, 1, 1.3));
    B.add(sph(1.5, 14, 10), 'helmet', M4(0, -3.4, top(-3.4) + .9));
    if (hi) B.add(sph(.95, 10, 8), 'visor', M4(0, -2.5, top(-2.5) + 1.05, 0, 0, 0, 1.15, .7, .8));
    // wings: the upper one sits above the fuselage, the lower one under it; struts between them
    const UZ = 9.6, LZ = -4.6;
    wing(B, { x0: 0, x1: 30, le: t => 16.4 - 2.6 * t, ch: [10.6, 9.8], z: t => UZ + t * .6, th: [.13, .11], n: WN, k: WK, tipR: .14, tipMin: .55 });
    wing(B, { x0: 3, x1: 27.5, le: t => 11.2 - 2.2 * t, ch: [9.8, 9.2], z: t => LZ + t * 1.8, th: [.13, .11], n: WN, k: WK, tipR: .14, tipMin: .55 });
    for (const sx of [1, -1]) {
      for (const [dy, dz] of [[-2, 0], [-7.6, 0]]) {   // interplane struts
        const y0 = 16.4 - 2.6 * .72 + dy, x = 21.5 * sx;
        B.add(cyl(.42, .42, UZ - LZ - 1.4, 8), 'trim', M4(x, y0 + 1.1, (UZ + LZ) / 2 + .8, Math.PI / 2 + .15, 0, 0));
      }
      B.add(cyl(.38, .38, 6, 8), 'black', M4(3.4 * sx, 12.2, 6.8, Math.PI / 2, -.35 * sx, 0));   // cabane struts
      B.add(cyl(.38, .38, 6, 8), 'black', M4(3.4 * sx, 7.6, 6.8, Math.PI / 2, -.35 * sx, 0));
      if (hi) {   // landing gear: legs + wheel spats
        B.add(cyl(.5, .5, 6.5, 8), 'black', M4(5.8 * sx, 10, -7.6, 0, 0, .55 * sx));
        B.add(sph(2.3, 14, 10), 'paint', M4(8.4 * sx, 10, -10.4, 0, 0, 0, .7, 1.7, .95));
      }
    }
    wing(B, { x0: 1, x1: 12, le: t => -16.6 - 1.4 * t, ch: [7.6, 5.4], z: 1.4, th: [.1, .08], n: hi ? 6 : 4, k: hi ? 8 : 5, part: 3, tipR: .35, tipMin: .45 });
    fin(B, { h: 9.6, zb: 2.9, le: t => -14.4 - 5.2 * t, ch: [10.4, 6], th: [.1, .08], n: hi ? 7 : 4, k: hi ? 8 : 5, tipR: .4, tipMin: .4 });
    B.add(sph(.55, 8, 6), 'navR', M4(-30.1, 14.4, UZ + .6)); B.add(sph(.55, 8, 6), 'navG', M4(30.1, 14.4, UZ + .6)); B.add(sph(.45, 8, 6), 'navW', M4(0, -25.8, 2.6));
    return {
      prop: { y: 25, r: 14 }, tips: [[-30, 10.4, UZ + .6], [30, 10.4, UZ + .6]], nav: [[-30.3, 14.4, UZ + .6, 'r'], [30.3, 14.4, UZ + .6, 'g'], [0, -26.2, 2.8, 'w']],
      exhaust: [], flames: [], span: 30,
      panel: [7, 2, -24, 20], nose: 19, deco: [0, 3, UZ - 1, 2],      // sunburst rays on the upper wing
      regions: [[0, 19.6, 0, 4, 8, .7, 8, 0]],
      glass: 'clear',
    };
  },

  // ---------------------------------------------------------- Zippy: modern jet fighter
  dart(B, G, P, hi) {
    const S = hi ? 22 : 12, N = hi ? 32 : 14, WK = hi ? 10 : 5, WN = hi ? 8 : 4;
    const fu = body(B, [
      [35, .12, .12, .12, 0], [32, 1.5, 1.4, 1.5, .1], [27, 2.7, 2.6, 2.8, .2], [21, 3.4, 3.2, 3.5, .3], [15, 3.8, 3.4, 3.9, .2],
      [8, 4.5, 3.2, 4.8, 0], [0, 5.0, 3.0, 4.9, 0], [-8, 5.0, 2.9, 4.4, 0], [-16, 4.6, 2.8, 4.0, 0], [-22, 4.0, 2.9, 3.6, 0], [-26.5, 3.5, 3.2, 3.3, 0],
    ], { seg: S, n: N, e: 2.2 });
    const top = y => fu.zc(y) + fu.tp(y);
    bubble(G, [[25, .2, .1], [22.5, 1.9, 2.4], [18, 2.45, 3.7], [13, 2.35, 3.3], [9.5, 1.6, 2.0], [8, .3, .2]], y => top(y) - .6, { seg: hi ? 16 : 10, n: hi ? 14 : 8 });
    if (hi) {
      B.add(sph(1.35, 14, 10), 'helmet', M4(0, 15.6, top(15.6) + 1.35));
      B.add(sph(.95, 12, 8), 'visor', M4(0, 16.6, top(16.6) + 1.4, 0, 0, 0, 1.1, .7, .8));
      B.add(box(3.2, 1.4, 2.6), 'seat', M4(0, 13.8, top(13.8) + .6));
      B.add(cyl(.12, .2, 4, 6), 'metal', M4(0, 37, 0));                                  // pitot
      B.add(lathe([[2.0, 9.6], [2.3, 10.4], [2.0, 10.6]], 16), 'black', M4(0, 0, -4.4, 0, 0, 0, 1.2, 1, .65));   // chin intake lip
    }
    // LERX strakes blend into the wings
    wing(B, { x0: 2.4, x1: 7, le: t => 16 - 15.2 * Math.pow(t, .6), ch: t => 16 - 15.2 * Math.pow(t, .6) + 4 + 2 * t, z: .4, th: .035, n: hi ? 5 : 3, k: hi ? 6 : 4, tipR: 0.01 });
    wing(B, { x0: 3, x1: 25.2, le: t => 4 - 17.6 * t, ch: [20, 4.6], z: t => .3 - .2 * t, th: [.055, .04], n: WN, k: WK, tipR: .02, tipMin: .95 });
    wing(B, { x0: 3, x1: 15.4, le: t => -17 - 7.2 * t, ch: [10, 3.6], z: t => .2 - 1.2 * t, th: .04, n: hi ? 5 : 3, k: hi ? 6 : 4, part: 3, tipR: .04, tipMin: .9 });
    fin(B, { h: 12, zb: 2.6, le: t => -9.5 - 12.5 * t, ch: [12.5, 4.4], th: [.06, .04], n: hi ? 6 : 3, k: hi ? 7 : 4, tipR: .05, tipMin: .8 });
    // engine nozzle + glowing afterburner ring
    B.add(lathe([[3.45, -26.4], [3.4, -28], [3.05, -30.6], [2.6, -30.7]], hi ? 24 : 12), 'burnt');
    B.add(cyl(2.55, 2.55, .3, hi ? 20 : 10), 'glowO', M4(0, -30.4, 0));
    // wingtip missiles (rails + AIM-9 style missiles)
    for (const sx of [1, -1]) {
      B.add(box(.7, 9, .6), 'black', M4(25.5 * sx, -10.6, 0));
      B.add(cyl(.62, .62, 12.4, hi ? 10 : 6), 'missile', M4(25.9 * sx, -7.6, -.3));
      B.add(lathe([[0, 3], [.45, 1.6], [.62, 0]], hi ? 10 : 6), 'gunmetal', M4(25.9 * sx, -1.4, -.3));
      if (hi) for (const [fy, sz] of [[-12.6, 1.9], [-2.9, 1.1]]) for (const r of [0, Math.PI / 2]) B.add(box(sz * 2, 1.4, .14), 'missile', M4(25.9 * sx, fy, -.3, 0, r, 0));
    }
    B.add(sph(.5, 8, 6), 'navR', M4(-24.6, -10, 1)); B.add(sph(.5, 8, 6), 'navG', M4(24.6, -10, 1)); B.add(sph(.4, 8, 6), 'navW', M4(0, -24.4, 14.5));
    return {
      prop: null, tips: [[-25.9, -14, -.3], [25.9, -14, -.3]], nav: [[-24.8, -10, 1.1, 'r'], [24.8, -10, 1.1, 'g'], [0, -24.6, 14.6, 'w']],
      exhaust: [[0, -31, 0, 6]], flames: [[0, -30.6, 0, 2.5, 15]], span: 26,
      panel: [6, 0, -24, 28], nose: 28, deco: [15.5, -11.2, 2.6, 1],
      regions: [[0, 33, 0, 2, 3, 3, 3, 0], [0, -14, 2.9, 3, .45, 8, .4, 0]],   // grey radome, dark spine walkway
      glass: 'gold',
    };
  },

  // ---------------------------------------------------------- Twinkle: futuristic forward-swept jet
  star(B, G, P, hi) {
    const S = hi ? 24 : 12, N = hi ? 30 : 14, WK = hi ? 10 : 5, WN = hi ? 8 : 4;
    const fu = body(B, [
      [34.5, .1, .1, .1], [31, 1.8, 1.2, 1.2], [25, 3.6, 2.4, 2.2], [17, 5.0, 3.2, 2.8], [9, 6.0, 3.3, 3.0],
      [0, 6.8, 3.0, 2.8], [-8, 7.0, 2.6, 2.6], [-16, 6.3, 2.4, 2.4], [-22, 5.6, 2.2, 2.2], [-24.5, 5.2, 2.0, 2.0],
    ], { seg: S, n: N, e: t => lerp(2.6, 3.6, t) });
    const top = y => fu.tp(y);
    bubble(G, [[25.5, .2, .1], [22, 2.0, 1.9], [16, 2.7, 2.7], [9, 2.5, 2.4], [4, 1.6, 1.4], [2, .3, .1]], y => top(y) - .5, { seg: hi ? 16 : 10, n: hi ? 14 : 8, e: 2.4 });
    if (hi) B.add(sph(1.3, 14, 10), 'helmet', M4(0, 13.6, top(13.6) + .9));
    // canards, forward-swept main wings
    wing(B, { x0: 4.4, x1: 11.5, le: t => 18.5 - 3.2 * t, ch: [6.4, 2.8], z: .9, th: .045, n: hi ? 4 : 3, k: hi ? 6 : 4, tipR: .05, tipMin: .8 });
    wing(B, { x0: 5, x1: 31, le: t => -6 + 9.6 * t, ch: [14.4, 5.4], z: t => -.2 + 1.2 * t, th: [.06, .045], n: WN, k: WK, tipR: .03, tipMin: .9 });
    // glowing accent lines along the leading edges and the body chines
    const acc = (pts, r) => B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), hi ? 24 : 10, r, hi ? 6 : 4, false), 'accent', null, true);
    acc([[5.2, -5.4, .6], [18, 0.4, 1.0], [30.6, 3.7, 1.25]], .34);
    acc([[3.2, 27, .5], [5.4, 16, .8], [6.85, 0, .7], [6.6, -14, .6], [5.6, -22.5, .5]], .3);
    // twin canted fins, twin plasma engines
    fin(B, { x: 5.4, pair: true, cant: .38, h: 10.5, zb: 1.6, le: t => -9 - 8.5 * t, ch: [10.5, 4.4], th: .055, n: hi ? 6 : 3, k: hi ? 7 : 4, tipR: .05, tipMin: .8 });
    for (const sx of [1, -1]) {
      B.add(lathe([[2.9, -23.8], [2.85, -25.6], [2.45, -27.6], [2.1, -27.7]], hi ? 20 : 10), 'gunmetal', M4(3.3 * sx, 0, 0));
      B.add(cyl(2.05, 2.05, .3, hi ? 18 : 10), 'glowB', M4(3.3 * sx, -27.4, 0));
    }
    B.add(sph(.55, 8, 6), 'navR', M4(-31.2, 3.6, 1.3)); B.add(sph(.55, 8, 6), 'navG', M4(31.2, 3.6, 1.3)); B.add(sph(.4, 8, 6), 'navW', M4(0, -24.8, 1.6));
    return {
      prop: null, tips: [[-31, 0, 1.2], [31, 0, 1.2]], nav: [[-31.4, 3.6, 1.3, 'r'], [31.4, 3.6, 1.3, 'g'], [0, -25, 1.8, 'w']],
      exhaust: [[-3.3, -28, 0, 5], [3.3, -28, 0, 5]], flames: [[-3.3, -27.7, 0, 2, 12, 'plasma'], [3.3, -27.7, 0, 2, 12, 'plasma']], span: 31,
      panel: [7, 3, -22, 26], nose: 26, deco: [19, -5.6, 2.8, 1],
      regions: [], glass: 'smoke', accent: true,
    };
  },

  // ---------------------------------------------------------- Thunder Duck: armoured attack jet
  duck(B, G, P, hi) {
    const S = hi ? 22 : 12, N = hi ? 30 : 14, WK = hi ? 10 : 6, WN = hi ? 10 : 5;
    const fu = body(B, [
      [34.5, 1.7, 1.9, 1.9], [31.5, 3.4, 3.4, 3.6], [26, 4.4, 4.4, 4.7], [18, 4.8, 4.5, 5.3], [10, 4.8, 4.2, 5.4],
      [0, 4.4, 3.8, 5.2], [-10, 3.6, 3.6, 4.2], [-20, 2.6, 3.0, 3.2], [-28, 1.8, 2.6, 2.2], [-31, 1.1, 2.2, 1.3],
    ], { seg: S, n: N, e: 2.4 });
    const top = y => fu.tp(y);
    B.add(cyl(.55, .6, 4.6, 8), 'steel', M4(0, 36.2, -.9));      // big nose gun
    bubble(G, [[28, .3, .2], [26, 2.6, 2.6], [22, 3.0, 3.4], [18.5, 2.8, 3.1], [16, 1.8, 1.8], [15, .3, .2]], y => top(y) - .7, { seg: hi ? 16 : 10, n: hi ? 12 : 7 });
    if (hi) {
      B.add(sph(1.45, 14, 10), 'helmet', M4(0, 21, top(21) + 1.4));
      B.add(sph(1.0, 12, 8), 'visor', M4(0, 22, top(22) + 1.45, 0, 0, 0, 1.1, .7, .8));
      B.add(box(3.4, 1.4, 2.6), 'seat', M4(0, 19.2, top(19.2) + .6));
    }
    // straight, thick wings with bombs under them
    wing(B, { x0: 3, x1: 33.5, le: t => 6.4 - 2.2 * t, ch: [12.6, 7.2], z: t => -1.2 + t * 1.2 - Math.max(0, t - .86) * 8, th: [.16, .12], n: WN, k: WK, tipR: .04, tipMin: .9 });
    if (hi) for (const sx of [1, -1]) for (const bx of [13.5, 20.5]) {
      B.add(box(.5, 6, 1.6), 'black', M4(bx * sx, 1.5, -2.5));
      B.add(lathe([[0, 4.8], [.8, 3.8], [1.05, 1.5], [1.05, -2.6], [.7, -3.8], [0, -4]], 12), 'bomb', M4(bx * sx, 1.5, -4.1));
      for (const r of [0, Math.PI / 2]) B.add(box(2.6, 1.2, .12), 'bomb', M4(bx * sx, -2.2, -4.1, 0, r, 0));
    }
    // two big engines on pylons over the back
    for (const sx of [1, -1]) {
      const ex = 7.6 * sx;
      B.add(lathe([[3.3, -5.6], [3.8, -6.6], [4.05, -9], [3.95, -14], [3.3, -18.6], [2.9, -19.6]], hi ? 22 : 12), 'paint', M4(ex, 0, 6.4));
      B.add(cyl(3.1, 3.1, .4, hi ? 18 : 10), 'hole', M4(ex, -5.8, 6.4));
      if (hi) B.add(lathe([[0, -5.2], [1.1, -5.7], [1.3, -6.2]], 12), 'steel', M4(ex, 0, 6.4));
      B.add(cyl(2.4, 2.4, .3, hi ? 16 : 8), 'glowO', M4(ex, -19.4, 6.4));
      B.add(box(1.2, 7.5, 3.8), 'paint', M4(5 * sx, -12.5, 4, 0, .5 * sx, 0));
    }
    // tail: straight stabiliser with a fin at each end (reaching up and down)
    wing(B, { x0: 1, x1: 15.6, le: t => -21 - .5 * t, ch: [8.2, 7], z: .9, th: [.1, .09], n: hi ? 6 : 4, k: hi ? 8 : 5, part: 3, tipR: .02, tipMin: .9 });
    fin(B, { x: 15.6, pair: true, x0: -4.6, h: 8, zb: .9, le: t => -18.6 - 1.6 * (t), ch: t => 8.4 - 1.6 * t, th: .09, n: hi ? 7 : 4, k: hi ? 8 : 5, tipR: .18, tipMin: .55 });
    B.add(sph(.55, 8, 6), 'navR', M4(-33.6, 3.4, -1.8)); B.add(sph(.55, 8, 6), 'navG', M4(33.6, 3.4, -1.8)); B.add(sph(.45, 8, 6), 'navW', M4(0, -31.2, 2));
    return {
      prop: null, tips: [[-33.4, 1, -1.8], [33.4, 1, -1.8]], nav: [[-33.9, 3.4, -1.6, 'r'], [33.9, 3.4, -1.6, 'g'], [0, -31.4, 2.2, 'w']],
      exhaust: [[-7.6, -20, 6.4, 4.5], [7.6, -20, 6.4, 4.5]], flames: [[-7.6, -19.6, 6.4, 2.2, 7, 'dim'], [7.6, -19.6, 6.4, 2.2, 7, 'dim']], span: 33.6,
      panel: [7.5, 2, -28, 30], nose: 29, deco: [24, .6, 3.2, 1],
      regions: [[0, 31, 2.6, 1, 2.2, 4, 2, 0]],   // anti-glare in front of the canopy
      glass: 'clear',
    };
  },

  // ---------------------------------------------------------- Rainbow Comet: stealth air-superiority jet
  comet(B, G, P, hi) {
    const S = hi ? 24 : 12, N = hi ? 32 : 14, WK = hi ? 10 : 5, WN = hi ? 8 : 4;
    const fu = body(B, [
      [36.5, .1, .1, .1], [33, 1.7, 1.1, 1.1], [28, 3.0, 2.0, 2.0], [22, 3.9, 2.8, 2.6], [16, 4.6, 3.0, 2.8],
      [10, 7.0, 2.7, 2.8], [2, 7.9, 2.5, 2.8], [-6, 7.6, 2.3, 2.6], [-14, 6.6, 2.2, 2.4], [-22, 5.6, 2.0, 2.0], [-26, 5.2, 1.8, 1.8],
    ], { seg: S, n: N, e: t => lerp(2.4, 4, clamp((t - .3) / .3, 0, 1)) });
    const top = y => fu.tp(y);
    bubble(G, [[28, .2, .1], [25, 2.0, 2.2], [20.5, 2.5, 3.1], [15.5, 2.3, 2.6], [12.5, 1.4, 1.3], [11, .2, .1]], y => top(y) - .5, { seg: hi ? 16 : 10, n: hi ? 14 : 8 });
    if (hi) {
      B.add(sph(1.3, 14, 10), 'helmet', M4(0, 18.6, top(18.6) + 1.1));
      B.add(sph(.92, 12, 8), 'visor', M4(0, 19.6, top(19.6) + 1.15, 0, 0, 0, 1.1, .7, .8));
    }
    // caret intakes (dark mouths on the sides)
    for (const sx of [1, -1]) B.add(box(1.4, .6, 3.6), 'hole', M4(6.7 * sx, 12.2, -.1, 0, 0, -.35 * sx));
    wing(B, { x0: 6, x1: 27.4, le: t => 6 - 19.4 * t, ch: [24, 3.6], z: t => -.2 - .3 * t, th: [.045, .035], n: WN, k: WK, tipR: .02, tipMin: .95 });
    wing(B, { x0: 4.5, x1: 15.8, le: t => -18.8 - 6.4 * t, ch: [8.6, 3.2], z: -.4, th: .04, n: hi ? 5 : 3, k: hi ? 6 : 4, part: 3, tipR: .03, tipMin: .9 });
    fin(B, { x: 5.6, pair: true, cant: .47, h: 10.4, zb: 1.4, le: t => -7.6 - 9.4 * t, ch: [11.4, 4.4], th: .045, n: hi ? 6 : 3, k: hi ? 7 : 4, tipR: .03, tipMin: .9 });
    // two flat (2D) thrust-vectoring nozzles
    for (const sx of [1, -1]) {
      B.add(box(4.4, 3.6, 2.6), 'burnt', M4(2.9 * sx, -27.6, 0));
      B.add(box(3.4, .3, 1.5), 'glowO', M4(2.9 * sx, -29.3, 0));
    }
    B.add(sph(.5, 8, 6), 'navR', M4(-27, -14.2, -.4)); B.add(sph(.5, 8, 6), 'navG', M4(27, -14.2, -.4)); B.add(sph(.4, 8, 6), 'navW', M4(0, -26.6, 1.9));
    return {
      prop: null, tips: [[-27.3, -15, -.4], [27.3, -15, -.4]], nav: [[-27.3, -14, -.3, 'r'], [27.3, -14, -.3, 'g'], [0, -26.8, 2, 'w']],
      exhaust: [[-2.9, -29.8, 0, 5.5], [2.9, -29.8, 0, 5.5]], flames: [[-2.9, -29.4, 0, 2.2, 14], [2.9, -29.4, 0, 2.2, 14]], span: 27.4,
      panel: [6.5, 0, -24, 30], nose: 30, deco: [16, -11, 2.2, 1],
      regions: [],
      glass: 'gold', pearl: .55,
    };
  },
};
export const SHAPES = Object.keys(AIRCRAFT);

// ------------------------------------------------------------------ geometry cache (per shape and level of detail)
const GEO = new Map();
function geometry(shape, hi) {
  const key = shape + (hi ? '|hi' : '|lo');
  let g = GEO.get(key);
  if (!g) {
    const B = new Geo(), Gl = new Geo(), Pr = new Geo();
    const info = (AIRCRAFT[shape] || AIRCRAFT.classic)(B, Gl, Pr, hi);
    g = { body: B.build(), glass: Gl.n ? Gl.build() : null, prop: Pr.n ? Pr.build() : null, info };
    GEO.set(key, g);
  }
  return g;
}

// ------------------------------------------------------------------ environment (reflections)
// A sky dome with the sun at the upper left (like the game's light) and three soft studio strips that
// paint clean highlight streaks on canopies and fuselages. +Z is "up" (towards the game camera).
let ENV = null;
export function planeEnv(renderer) {
  if (ENV) return ENV;
  const sc = new THREE.Scene();
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        vec3 d = normalize(vP); float h = d.z;
        vec3 zen = vec3(.16, .26, .5), hor = vec3(.62, .7, .8), gnd = vec3(.07, .075, .07);
        vec3 c = h > 0. ? mix(hor, zen, pow(h, .5)) : mix(hor * .45, gnd, pow(-h, .35));
        vec3 sd = normalize(vec3(-.42, .52, .9)); float s = max(dot(d, sd), 0.);
        c += vec3(1., .94, .82) * (pow(s, 900.) * 60. + pow(s, 14.) * .5);
        gl_FragColor = vec4(c, 1.);
      }`,
  })));
  const strip = (x, y, z, w, h, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m);
  };
  strip(-14, 6, 30, 44, 6, 5); strip(20, -12, 24, 30, 4, 3); strip(4, 30, 14, 34, 5, 2.4); strip(-26, -20, 10, 30, 8, 1.6);
  const pm = new THREE.PMREMGenerator(renderer);
  ENV = pm.fromScene(sc, .012).texture;
  pm.dispose();
  return ENV;
}

// ------------------------------------------------------------------ the paint shader
const VERT_HEAD = 'attribute vec3 pbr;\nattribute vec3 uvp;\nattribute vec2 pdim;\nvarying vec3 vPbr;\nvarying vec3 vUvp;\nvarying vec2 vDim;\nvarying vec3 vOP;\nvarying vec3 vON;\n';
const VERT_BODY = '#include <begin_vertex>\n vPbr = pbr; vUvp = uvp; vDim = pdim; vOP = position; vON = normal;';
const FRAG_HEAD = `
uniform vec3 uCol; uniform vec3 uTrim; uniform vec3 uStripe; uniform vec3 uAccent;
uniform vec4 uFinish; uniform float uSkin; uniform float uGlow; uniform vec4 uPanel; uniform vec4 uDeco; uniform float uNose;
uniform vec4 uRegA[3]; uniform vec4 uRegB[3]; uniform float uEnvDiff;
varying vec3 vPbr; varying vec3 vUvp; varying vec2 vDim; varying vec3 vOP; varying vec3 vON;
float gRough; float gMetal; float gCoat; vec3 gEmis;
// a line d = 0 of half width w (world units) that stays about one pixel wide and fades when it gets too small
float pline(float d, float w) { float f = fwidth(d) + 1e-5; float we = max(w, f * .7); return (w / we) * (1.0 - smoothstep(we, we + f, abs(d))); }
float band(float x, float a, float b) { float f = fwidth(x) * .75 + 1e-5; return smoothstep(a - f, a + f, x) - smoothstep(b - f, b + f, x); }
float inside(float d) { float f = fwidth(d) + 1e-5; return 1.0 - smoothstep(-f, f, d); }
vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(1., 2. / 3., 1. / 3.)) * 6. - 3.); return c.z * mix(vec3(1.), clamp(p - 1., 0., 1.), c.y); }
float sdStar5(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292); const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
`;
const FRAG_COLOR = `#include <color_fragment>
  gRough = vPbr.x; gMetal = vPbr.y; gCoat = 0.2; gEmis = vec3(0.0);
  float kind = vPbr.z;
  vec3 oN = normalize(vON);
  if (kind > .5 && kind < 2.5) {
    bool paint = kind < 1.5;
    vec3 c = paint ? uCol : uTrim;
    gRough = uFinish.x; gMetal = uFinish.y; gCoat = uFinish.z;
    float part = vUvp.z, u = vUvp.x, v = vUvp.y;
    vec2 q = vec2(abs(vOP.x), vOP.y);
    float up = smoothstep(.0, .35, oN.z);
    bool fus = part > .5 && part < 1.5, wng = part > 1.5 && part < 3.5, fn = part > 3.5;
    if (paint) {
      if (uSkin > 5.5) c = pow(hsv2rgb(vec3(fract(q.x / 80. + vOP.y / 150. + .02), .68, .97)), vec3(2.2));
      else if (uSkin > .5 && uSkin < 1.5) {          // racing stripes
        float s = 0.;
        if (fus) s = up * band(q.x, .6, 1.5);
        if (wng) s = band(u, .58, .66) + band(u, .71, .79);
        if (fn) s = band(u, .55, .65);
        c = mix(c, uStripe, clamp(s, 0., 1.));
      } else if (uSkin > 1.5 && uSkin < 2.5) {       // polka dots
        vec2 g = q / 5.6; g.x += .5 * mod(floor(g.y), 2.);
        float d = length(fract(g) - .5) * 5.6;
        c = mix(c, uStripe, inside(d - 1.3) * step(-.3, oN.z));
      } else if (uSkin > 2.5 && uSkin < 3.5) {       // checkers on the nose, wingtips and fin tip
        vec2 cc = fus ? vec2(v * vDim.x * 3.1416, vOP.y) : vec2(q.x, vOP.y);
        float on = fus ? step(uNose, vOP.y) : wng ? step(.8, u) : fn ? step(.7, u) : 0.;
        vec2 cl = floor(cc / 2.4);
        c = mix(c, mix(vec3(.012), vec3(.86), mod(cl.x + cl.y, 2.)), on);
      } else if (uSkin > 3.5 && uSkin < 4.5) {       // lightning bolts
        float d = 99.;
        if (fus) d = abs(vOP.x - (abs(fract(vOP.y / 9.) - .5) * 4. - 1.) * 1.5) / max(.2, up);
        if (wng) d = abs(v * vDim.x - (.45 * vDim.x + (abs(fract(q.x / 7.) - .5) * 4. - 1.) * 1.2));
        c = mix(c, vec3(.06, .04, .0), inside(d - 1.15));
        c = mix(c, vec3(1., .64, .03), inside(d - .8));
      }
      // markings: a star roundel on each wing, or sunburst rays on the biplane's upper wing
      if (uDeco.w > .5 && uDeco.w < 1.5 && wng && part < 2.5 && oN.z > .25) {
        vec2 p = (q - uDeco.xy) / uDeco.z; float r = length(p);
        c = mix(c, vec3(.92), inside(r - 1.));
        c = mix(c, vec3(.012, .02, .07), inside(r - .84));
        c = mix(c, vec3(.92), inside(sdStar5(p, .66, .45)));
      } else if (uDeco.w > 1.5 && wng && vOP.z > uDeco.z && oN.z > .25) {
        float a = atan(q.x, vOP.y - uDeco.y), rr = length(vec2(q.x, vOP.y - uDeco.y));
        float ray = step(.5, fract(a * 9. / 3.1416 + .25)) * step(7., rr) * step(.25, a);
        c = mix(c, uTrim, ray);
      }
    }
    // painted regions: anti-glare panel, radome, bands (box in object space, mirrored in x)
    for (int i = 0; i < 3; i++) {
      vec4 A = uRegA[i]; if (A.w < .5 || part > 4.5) break;
      vec4 Bx = uRegB[i];
      vec3 d3 = abs(vec3(q.x, vOP.y, vOP.z) - A.xyz) - Bx.xyz;
      float m = inside(max(d3.x, max(d3.y, d3.z)));
      if (m <= 0.) continue;
      vec3 rc = c; float rr = gRough, rm = gMetal, rco = gCoat;
      if (A.w < 1.5) { rc = vec3(.022, .026, .02); rr = .62; rm = 0.; rco = .15; }       // anti-glare panel
      else if (A.w < 2.5) { rc = vec3(.13, .14, .16); rr = .5; rm = 0.; rco = .4; }   // radome grey
      else if (A.w < 3.5) { rc = vec3(.02, .022, .028); rr = .6; rm = .2; rco = .2; } // dark walkway
      else { rc = uTrim; }                                                           // trim band
      c = mix(c, rc, m); gRough = mix(gRough, rr, m); gMetal = mix(gMetal, rm, m); gCoat = mix(gCoat, rco, m);
    }
    // panel lines, control-surface hinges
    float ln = 0.;
    if (fus && vOP.y > uPanel.z && vOP.y < uPanel.w) {
      float dy = (fract((vOP.y - uPanel.y) / uPanel.x + .5) - .5) * uPanel.x;
      ln = max(ln, pline(dy, .1) * .9);
      ln = max(ln, pline(v * vDim.x * 3.1416 - 2.4, .08) * .6);
    }
    if (wng) {
      float spanL = vDim.y, ch = vDim.x;
      float zone = band(u, .1, .94);
      ln = max(ln, pline((v - .74) * ch, .1) * zone);
      float aft = step(.74, v);
      ln = max(ln, (pline((u - .1) * spanL, .1) + pline((u - .52) * spanL, .1) + pline((u - .94) * spanL, .1)) * aft);
      ln = max(ln, pline((v - .18) * ch, .07) * zone * .45);
      c *= mix(.72, 1., smoothstep(0., .16, u));            // a little shade where the wing meets the body
    }
    if (fn) {
      ln = max(ln, pline((v - .68) * vDim.x, .1) * band(u, .06, .9));
      ln = max(ln, pline((u - .9) * vDim.y, .1) * step(.68, v));
    }
    c *= 1. - .62 * clamp(ln, 0., 1.); gCoat *= 1. - .5 * clamp(ln, 0., 1.);
    diffuseColor.rgb = c;
  } else if (kind > 2.5 && kind < 3.5) { gEmis = diffuseColor.rgb * uGlow; diffuseColor.rgb *= .25; }
  else if (kind > 3.5 && kind < 4.5) { diffuseColor.rgb = uCol; gCoat = 1.; }
  else if (kind > 4.5 && kind < 5.5) { gEmis = diffuseColor.rgb * 2.6; }
  else if (kind > 5.5 && kind < 6.5) { gEmis = uAccent * uGlow * 1.6; diffuseColor.rgb = uAccent * .4; }
  else if (kind > 6.5) { gCoat = 1.; }`;
const FRAG_ROUGH = '#include <roughnessmap_fragment>\n roughnessFactor = gRough;';
const FRAG_METAL = '#include <metalnessmap_fragment>\n metalnessFactor = gMetal;';
const FRAG_PEARL = `#include <normal_fragment_maps>
  if (vPbr.z > .5 && vPbr.z < 1.5 && uFinish.w > 0.) { float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0) * uFinish.w;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.75, .9, 1.25) + vec3(.12, .05, .2), fr); }`;
const FRAG_EMIS = '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmis;';
const FRAG_COAT = '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= gCoat;\n#endif';
// the reflection map gives crisp highlights but only a little of its light: the scene's own lights shape the plane
const FRAG_IBL = '#include <lights_fragment_maps>\n iblIrradiance *= uEnvDiff;';

const SKIN_CODE = { plain: 0, stripes: 1, dots: 2, checker: 3, zigzag: 4, gold: 5, rainbow: 6 };
const col = h => new THREE.Color(h);
function shade(hex, k, toward = '#000000') { return '#' + new THREE.Color(hex).lerp(new THREE.Color(toward), k).getHexString(); }

function paintMaterial(info, color, skin) {
  const gold = skin === 'gold';
  const paint = gold ? '#e9b949' : color;
  const lum = new THREE.Color(paint).getHSL({}, THREE.SRGBColorSpace).l;
  const F = gold ? [.2, .9, .8, 0] : skin === 'rainbow' ? [.3, .05, 1, .35] : [.32, .06, 1, info.pearl || 0];
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: F[0], metalness: F[1], clearcoat: 1, clearcoatRoughness: .06, envMap: ENV, envMapIntensity: gold ? 1.7 : 1 });
  const reg = (info.regions || []).filter(r => !(skin === 'checker' && r[3] === 1)), RA = [], RB = [];
  for (let i = 0; i < 3; i++) {
    const r = reg[i];
    if (r) { RA.push(new THREE.Vector4(r[0], r[1], r[2], r[3])); RB.push(new THREE.Vector4(r[4], r[5], r[6], 0)); }
    else { RA.push(new THREE.Vector4(0, 0, 0, 0)); RB.push(new THREE.Vector4(1, 1, 1, 0)); }
  }
  const U = {
    uCol: { value: col(paint) }, uTrim: { value: col(shade(paint, gold ? .35 : .42)) },
    uStripe: { value: col(lum > .7 ? '#1d2340' : '#f4f6fa') }, uAccent: { value: col(shade(color, .45, '#ffffff')) },
    uFinish: { value: new THREE.Vector4(...F) }, uSkin: { value: SKIN_CODE[skin] || 0 }, uGlow: { value: 1.6 },
    uPanel: { value: new THREE.Vector4(...info.panel) }, uDeco: { value: new THREE.Vector4(...info.deco) }, uNose: { value: info.nose - 7 },
    uRegA: { value: RA }, uRegB: { value: RB }, uEnvDiff: { value: .3 },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader.replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH).replace('#include <metalnessmap_fragment>', FRAG_METAL)
      .replace('#include <normal_fragment_maps>', FRAG_PEARL).replace('#include <emissivemap_fragment>', FRAG_EMIS)
      .replace('#include <lights_physical_fragment>', FRAG_COAT).replace('#include <lights_fragment_maps>', FRAG_IBL);
  };
  m.customProgramCacheKey = () => 'sky-plane-v1';
  m.userData.U = U;
  return m;
}
// canopy glass: shared per tint
const GLASS = {};
function glassMaterial(kind) {
  if (!GLASS[kind]) {
    const o = kind === 'gold' ? { color: col('#b8862e'), metalness: .75, roughness: .06, opacity: .82 }
      : kind === 'smoke' ? { color: col('#1b2440'), metalness: .55, roughness: .05, opacity: .86 }
      : { color: col('#132236'), metalness: .3, roughness: .03, opacity: .66 };
    GLASS[kind] = new THREE.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: .02, envMap: ENV, envMapIntensity: 3, transparent: true, depthWrite: false });
  }
  return GLASS[kind];
}
/** the see-through look while a pilot is knocked out or blinking after a hit (shared shader with every ghost) */
export function ghostMaterial(color) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .35), roughness: .4, metalness: 0, transparent: true, opacity: .45, depthWrite: false, envMap: ENV, envMapIntensity: .6 });
}

// afterburner / exhaust flame texture: hot core, shock diamonds, soft plume (points down = -Y)
let FLAME_TEX = null;
function flameTexture() {
  if (FLAME_TEX) return FLAME_TEX;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const plume = g.createLinearGradient(0, 0, 0, 256);
  plume.addColorStop(0, 'rgba(255,255,255,1)'); plume.addColorStop(.1, 'rgba(255,214,140,.95)'); plume.addColorStop(.45, 'rgba(255,120,40,.55)'); plume.addColorStop(1, 'rgba(255,60,20,0)');
  g.fillStyle = plume; g.beginPath(); g.moveTo(32 - 26, 0); g.quadraticCurveTo(32 - 22, 120, 32, 256); g.quadraticCurveTo(32 + 22, 120, 32 + 26, 0); g.closePath();
  g.filter = 'blur(5px)'; g.fill(); g.filter = 'none';
  const core = g.createLinearGradient(0, 0, 0, 120);
  core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(1, 'rgba(200,230,255,0)');
  g.fillStyle = core; g.beginPath(); g.moveTo(32 - 12, 0); g.quadraticCurveTo(32 - 8, 70, 32, 120); g.quadraticCurveTo(32 + 8, 70, 32 + 12, 0); g.closePath(); g.fill();
  for (let i = 0; i < 4; i++) {   // shock diamonds
    const y = 30 + i * 34, s = 9 - i * 1.6;
    g.fillStyle = `rgba(255,255,255,${.9 - i * .18})`; g.beginPath(); g.moveTo(32, y - s * 1.4); g.lineTo(32 + s * .6, y); g.lineTo(32, y + s * 1.4); g.lineTo(32 - s * .6, y); g.closePath(); g.fill();
  }
  FLAME_TEX = new THREE.CanvasTexture(c); FLAME_TEX.colorSpace = THREE.SRGBColorSpace;
  return FLAME_TEX;
}
const FLAME_GEO = (() => { let g = null; return () => { if (!g) { g = new THREE.PlaneGeometry(1, 1); g.translate(0, -.5, 0); } return g; }; })();
const flameMats = new Map();
function flameMaterial(tint) {
  if (!flameMats.has(tint)) flameMats.set(tint, new THREE.MeshBasicMaterial({ map: flameTexture(), color: col(tint), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }));
  return flameMats.get(tint);
}
let blurTex = null;
function propBlurTex() {
  if (blurTex) return blurTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.3, 'rgba(40,40,46,.12)'); gr.addColorStop(.86, 'rgba(40,40,46,.1)'); gr.addColorStop(.93, 'rgba(242,194,26,.28)'); gr.addColorStop(1, 'rgba(242,194,26,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 31, 0, TAU); g.fill();
  blurTex = new THREE.CanvasTexture(c); blurTex.colorSpace = THREE.SRGBColorSpace;
  return blurTex;
}
let discMat = null;

/**
 * A player aircraft. Returns { group, tilt (inner group that banks), body, mat, prop, exhaust, flames, tips,
 * nav, span, badge, setLod(hi), setGhost(on), update(t, dt, power) }.
 */
export function makeAircraft(shape, color, skin = 'plain', o = {}) {
  if (!AIRCRAFT[shape]) shape = 'classic';
  const hiG = geometry(shape, true), loG = geometry(shape, false), info = hiG.info;
  const mat = paintMaterial(info, color, skin);
  const ghost = o.ghost !== false ? ghostMaterial(color) : null;
  const group = new THREE.Group(), tilt = new THREE.Group(); group.add(tilt);
  const lods = {};
  for (const [k, G] of [['hi', hiG], ['lo', loG]]) {
    const L = new THREE.Group();
    L.add(new THREE.Mesh(G.body, mat));
    if (G.glass) { const gm = new THREE.Mesh(G.glass, glassMaterial(info.glass)); gm.renderOrder = 1; L.add(gm); L.userData.glass = gm; }
    tilt.add(L); lods[k] = L;
  }
  let prop = null;
  if (info.prop) {
    prop = new THREE.Group(); prop.position.set(0, 0, 0);
    for (const k of ['hi', 'lo']) {
      const G = k === 'hi' ? hiG : loG;
      const pm = new THREE.Mesh(G.prop, mat); pm.userData.lod = k; prop.add(pm);
    }
    if (!discMat) discMat = new THREE.MeshBasicMaterial({ map: propBlurTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(info.prop.r * 1.02, 32), discMat);
    disc.rotation.x = -Math.PI / 2; disc.position.y = info.prop.y; prop.add(disc);
    tilt.add(prop);
  }
  // exhaust flames: a crossed pair of soft planes per nozzle
  const tint = shade(color, .62, '#ffffff');
  const flames = (info.flames || []).map(([x, y, z, r, len, kind]) => {
    const f = new THREE.Group(); f.position.set(x, y, z);
    const m = flameMaterial(kind === 'plasma' ? shade(color, .3, '#8ff3ff') : kind === 'dim' ? '#ffb070' : tint);
    for (const ry of [0, Math.PI / 2]) { const p = new THREE.Mesh(FLAME_GEO(), m); p.rotation.y = ry; p.scale.set(r * 2.3, len, 1); p.renderOrder = 3; f.add(p); }
    f.userData.len = len; f.userData.dim = kind === 'dim';
    tilt.add(f);
    return f;
  });
  const A = {
    group, tilt, mat, ghost, prop, flames, info, shape,
    body: lods.hi.children[0],
    exhaust: info.exhaust, tips: info.tips, nav: info.nav, span: info.span, shadowGeo: loG.body,
    badge: { y: 0 },
    lod: 'hi',
    setLod(hi) {
      const k = hi ? 'hi' : 'lo'; A.lod = k;
      lods.hi.visible = hi; lods.lo.visible = !hi;
      if (prop) prop.children.forEach(c => { if (c.userData.lod) c.visible = c.userData.lod === k; });
    },
    ghosted: false,
    setGhost(on) {
      if (!ghost || A.ghosted === on) return;
      A.ghosted = on;
      for (const L of [lods.hi, lods.lo]) { L.children[0].material = on ? ghost : mat; if (L.userData.glass) L.userData.glass.visible = !on; }
      if (prop) prop.children.forEach(c => { if (c.userData.lod) c.material = on ? ghost : mat; });
      flames.forEach(f => { f.visible = !on; });
    },
    /** power: 0..1.5 (engine glow / afterburner strength) */
    update(t, dt, power = 1) {
      if (prop) prop.rotation.y += dt * 42;
      flames.forEach((f, i) => {
        const k = f.userData.dim ? .55 : 1;
        const fl = 1 + .12 * Math.sin(t * 53 + i * 2.1) + .08 * Math.sin(t * 31 + i);
        f.scale.set(1, (.55 + .45 * power) * fl * k, 1);
      });
    },
    dispose() { mat.dispose(); if (ghost) ghost.dispose(); },
  };
  A.setLod(o.lod !== 'lo');
  return A;
}

// ------------------------------------------------------------------ helper drone: a little quadcopter in the pilot's colours
let DRONE = null;
function droneGeometry() {
  if (DRONE) return DRONE;
  const B = new Geo();
  body(B, [[5.2, .2, .2, .2], [3.6, 2.5, 1.7, 1.2], [0, 3.2, 2.1, 1.4], [-3.6, 2.5, 1.6, 1.2], [-5, .25, .3, .3]], { seg: 16, n: 12, e: 2.4, part: 5 });
  B.add(sph(1.25, 12, 8), 'visor', M4(0, 2.6, 1.3, 0, 0, 0, 1, 1.1, .8));
  B.add(sph(.55, 8, 6), 'glowB', M4(0, 3.5, 1.15));
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    B.add(box(.9, 7.4, .7), 'gunmetal', M4(sx * 3.3, sy * 3.3, .3, 0, 0, -sx * sy * Math.PI / 4));
    B.add(new THREE.TorusGeometry(3, .5, 8, 22), 'paint', M4(sx * 6.4, sy * 6.4, .5));
    B.add(cyl(.7, .7, 1.4, 10), 'steel', M4(sx * 6.4, sy * 6.4, .3, Math.PI / 2, 0, 0));
  }
  B.add(sph(.4, 8, 6), 'navR', M4(-9.7, 6.4, .6)); B.add(sph(.4, 8, 6), 'navG', M4(9.7, 6.4, .6));
  DRONE = B.build();
  return DRONE;
}
let rotorMat = null;
/** a helper drone painted with the pilot's plane material (same shader, same colours) */
export function makeDrone(paint) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(droneGeometry(), paint));
  if (!rotorMat) rotorMat = new THREE.MeshBasicMaterial({ map: propBlurTex(), transparent: true, depthWrite: false, opacity: .9 });
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(2.7, 20), rotorMat); d.position.set(sx * 6.4, sy * 6.4, 1.1); g.add(d);
  }
  return g;
}

/** every material variant a plane can use, for shader pre-warming (an object to compile, then throw away) */
export function warmObjects() {
  const g = new THREE.Group();
  const a = makeAircraft('dart', '#ff5d73', 'plain'); g.add(a.group);
  const b = makeAircraft('classic', '#3fa7ff', 'plain'); b.setGhost(true); g.add(b.group);
  const c = makeAircraft('star', '#2ecc71', 'plain'); g.add(c.group);
  g.userData.dispose = () => [a, b, c].forEach(x => x.dispose());
  return g;
}
