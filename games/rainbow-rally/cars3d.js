/*
 * Rainbow Rally: the cars, built in code (no model files to download).
 *
 * Every car is described by a few numbers in CARS below: a side/plan profile for the lower body
 * (`rows`), the glass house (`cab`), the wheels, and small "regions" that the paint shader draws
 * on the body (lamps, grilles, plates, panel gaps). buildCar() turns that into:
 *   - body: one geometry for everything that is not glass (paint, trim, chrome, lamps, interior,
 *           driver), with per-vertex material numbers, so a car is drawn with one material
 *   - glass: the windows (one more draw call)
 *   - wheel geometries per rim style (tyre + rim + brake disc in one mesh)
 * Two levels of detail: 'hi' (your own car, the garage, cars nearby) and 'lo' (far away cars,
 * split screen on Medium).
 *
 * Units: a car is ~44 long (≈ 10 cm per unit). +X is the front, Y is up, Z is to the side.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ per-vertex materials
// kind (read by the car shader in kart3d.js):
//   0 plain · 1 body paint (player colour + finish + stripes + number + lamps/grilles drawn on top)
//   2 head lamp glow · 3 tail lamp glow · 4 player colour, plain (mirror caps, painted rims, helmet) · 5 amber glow
const MAT_DEF = {
  paint:   ['#ffffff', .3, 0, 1],
  tint:    ['#ffffff', .3, .25, 4],
  black:   ['#0c0d10', .22, 0, 0],     // gloss black trim
  plastic: ['#1c1d21', .7, 0, 0],      // textured black plastic
  under:   ['#0b0b0c', .95, 0, 0],
  well:    ['#070708', 1, 0, 0],
  chrome:  ['#f3f5f9', .05, 1, 0],
  alu:     ['#c3c8d0', .28, 1, 0],
  gunmetal:['#4a4f57', .3, 1, 0],
  gold:    ['#e0a940', .2, 1, 0],
  disc:    ['#8a8d93', .38, .85, 0],
  carbon:  ['#24272c', .32, .35, 0],
  rubber:  ['#161618', .88, 0, 0],
  sidewall:['#26272a', .75, 0, 0],
  seat:    ['#202228', .75, 0, 0],
  leather: ['#8a5532', .55, 0, 0],
  wood:    ['#6b3d1e', .35, 0, 0],
  inside:  ['#17181c', .8, 0, 0],
  head:    ['#f4f8ff', .08, .2, 2],
  tail:    ['#9a0c16', .2, 0, 3],
  amber:   ['#e08a12', .2, 0, 5],
  caliper: ['#d8262e', .35, .1, 0],
  plate:   ['#f2f2ea', .5, 0, 0],
  glove:   ['#f4f6fb', .65, 0, 0],
  suit:    ['#23273a', .7, 0, 0],
  visor:   ['#0d1018', .05, .7, 0],
  mirror:  ['#dfe6ef', .02, 1, 0],
  glass:   ['#ffffff', 0, 0, 0],       // goes to the separate glass mesh
};
export const MAT = {};
for (const k in MAT_DEF) { const [c, r, m, kind] = MAT_DEF[k]; MAT[k] = { name: k, c: new THREE.Color(c), r, m, k: kind }; }

// ------------------------------------------------------------------ geometry builder
const FLIPZ = new THREE.Matrix4().makeScale(1, 1, -1);
const _v = new THREE.Vector3(), _n = new THREE.Vector3();
class Geo {
  constructor() { this.P = []; this.N = []; this.C = []; this.M = []; this.I = []; }
  get n() { return this.P.length / 3; }
  v(x, y, z, nx, ny, nz, m) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.C.push(m.c.r, m.c.g, m.c.b); this.M.push(m.r, m.m, m.k); return this.n - 1; }
  tri(a, b, c) { this.I.push(a, b, c); }
  // add a three.js geometry in one material, placed with a matrix; sym = also add its mirror image (z → -z)
  add(geo, mat, matrix, sym) {
    const m = typeof mat === 'string' ? MAT[mat] : mat;   // null: keep the geometry's own per-vertex materials
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index, gc = geo.attributes.color, gp = geo.attributes.pbr;
    const own = { c: new THREE.Color(), r: 0, m: 0, k: 0 };
    for (const flip of sym ? [false, true] : [false]) {
      const M = matrix ? matrix.clone() : new THREE.Matrix4();
      if (flip) M.premultiply(FLIPZ);
      const NM = new THREE.Matrix3().getNormalMatrix(M), base = this.n, rev = M.determinant() < 0;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(M); _n.fromBufferAttribute(nor, i).applyMatrix3(NM).normalize();
        if (!m) { own.c.setRGB(gc.getX(i), gc.getY(i), gc.getZ(i)); own.r = gp.getX(i); own.m = gp.getY(i); own.k = gp.getZ(i); }
        this.v(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, m || own);
      }
      const cnt = idx ? idx.count : pos.count;
      for (let i = 0; i < cnt; i += 3) {
        const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
        if (rev) this.tri(base + a, base + c, base + b); else this.tri(base + a, base + b, base + c);
      }
    }
    if (!geo.userData.keep) geo.dispose();
  }
  build(ao) {
    const g = new THREE.BufferGeometry();
    if (ao) for (let i = 0; i < this.n; i++) { if (this.M[i * 3 + 2] === 2 || this.M[i * 3 + 2] === 3 || this.M[i * 3 + 2] === 5) continue; const k = ao(this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]); this.C[i * 3] *= k; this.C[i * 3 + 1] *= k; this.C[i * 3 + 2] *= k; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.M, 3));
    g.setIndex(this.I);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// ------------------------------------------------------------------ small helpers
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')), new THREE.Vector3(sx, sy, sz));
const rbox = (w, h, d, r = .3, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001));
const cyl = (rt, rb, h, seg = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
const tube = (pts, r, seg = 24, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, rs, false);
const sph = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);

// monotone cubic interpolation through keyframes (no overshoot)
function mono(xs, ys) {
  const n = xs.length, d = [], m = new Array(n).fill(0);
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

// ------------------------------------------------------------------ lofting
// xs: stations along the car; sec(x) → right-half cross-section as segments [{m, p: [[z, y], ...]}]
// from the bottom centre round to the top centre. Each segment is its own smooth patch (creases
// between segments). m is a material name, or a function of x for bands (e.g. glass / pillar).
function loft(B, xs, sec, o = {}) {
  const rows = xs.map(x => sec(x)), n = xs.length, S = rows[0].length;
  for (let s = 0; s < S; s++) {
    const np = rows[0][s].p.length;
    const P = rows.map((r, i) => r[s].p.map(q => [xs[i], q[1], q[0]]));
    const N = P.map((row, i) => row.map((q, j) => {
      const a = P[Math.min(i + 1, n - 1)][j], b = P[Math.max(i - 1, 0)][j];
      const c = row[Math.min(j + 1, np - 1)], d = row[Math.max(j - 1, 0)];
      const vx = a[0] - b[0], vy = a[1] - b[1], vz = a[2] - b[2], ux = c[0] - d[0], uy = c[1] - d[1], uz = c[2] - d[2];
      const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux, l = Math.hypot(nx, ny, nz);
      return l > 1e-7 ? [nx / l, ny / l, nz / l] : null;
    }));
    for (let j = 0; j < np; j++) for (let i = 0; i < n; i++) if (!N[i][j]) {
      for (let k = 1; k < n && !N[i][j]; k++) N[i][j] = (N[i + k] && N[i + k][j]) || (N[i - k] && N[i - k][j]) || null;
      if (!N[i][j]) N[i][j] = (N[i][j - 1] || N[i][j + 1] || [0, 1, 0]);
    }
    const matAt = i => { const m = rows[i][s].m; return typeof m === 'function' ? m((xs[i] + xs[i + 1]) / 2) : m; };
    let i0 = 0, cur = matAt(0);
    for (let i = 1; i < n; i++) {
      const m = i < n - 1 ? matAt(i) : null;
      if (m !== cur) { strip(B, P, N, i0, i, cur, o.sym !== false); i0 = i; cur = m; }
    }
  }
  if (o.capF) cap(B, xs[n - 1], rows[n - 1], 1);
  if (o.capR) cap(B, xs[0], rows[0], -1);
}
function strip(B, P, N, i0, i1, mat, sym) {
  const g = B.geo(mat), M = MAT[mat], np = P[0].length;
  for (const f of sym ? [1, -1] : [1]) {
    const base = g.n;
    for (let i = i0; i <= i1; i++) for (let j = 0; j < np; j++) { const p = P[i][j], q = N[i][j]; g.v(p[0], p[1], p[2] * f, q[0], q[1], q[2] * f, M); }
    for (let i = 0; i < i1 - i0; i++) for (let j = 0; j < np - 1; j++) {
      const a = base + i * np + j, b = a + np, c = a + 1, d = b + 1;
      if (f > 0) { g.tri(a, b, c); g.tri(b, d, c); } else { g.tri(a, c, b); g.tri(b, c, d); }
    }
  }
}
// close the end of a loft with a flat fan (the bumper face)
function cap(B, x, segs, dir) {
  let yc = 0, cnt = 0;
  segs.forEach(s => s.p.forEach(q => { yc += q[1]; cnt++; })); yc /= cnt;
  segs.forEach(s => {
    let m = typeof s.m === 'function' ? s.m(x) : s.m;
    if (m === 'under' || m === 'well') m = 'paint';   // the lower bumper face
    const g = B.geo(m), M = MAT[m];
    for (const f of [1, -1]) for (let j = 0; j < s.p.length - 1; j++) {
      const p = s.p[j], q = s.p[j + 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6) continue;
      const c = g.v(x, yc, 0, dir, 0, 0, M), a = g.v(x, p[1], p[0] * f, dir, 0, 0, M), b = g.v(x, q[1], q[0] * f, dir, 0, 0, M);
      // pick the winding that faces `dir`
      const cr = (p[0] * f) * (q[1] - yc) - (q[0] * f) * (p[1] - yc);   // z-y cross: >0 means a→b is counter-clockwise seen from +x
      if ((cr > 0) === (dir > 0)) g.tri(c, b, a); else g.tri(c, a, b);
    }
  });
}

// ------------------------------------------------------------------ the body of one car
// stations: denser where the shape changes (wheel arches, rounded ends, glass house edges)
function stations(S, lod) {
  const [xR, xF] = [S.rows[0][0], S.rows[S.rows.length - 1][0]];
  const h = lod === 'hi' ? .8 : 2.2, ha = lod === 'hi' ? .32 : .9, ne = lod === 'hi' ? 9 : 4;
  const xs = [];
  for (let x = xR; x <= xF + 1e-6; x += h) xs.push(x);
  xs.push(xF);
  if (S.arches !== false) S.wheels.forEach(w => {
    const ra = w.r + S.arch;
    for (let x = w.x - ra; x <= w.x + ra + 1e-6; x += ha) xs.push(x);
    xs.push(w.x - ra - .03, w.x - ra + .03, w.x + ra - .03, w.x + ra + .03);
  });
  const [rR, rF] = S.round;
  for (let i = 0; i <= ne; i++) { const u = Math.sin(i / ne * Math.PI / 2); xs.push(xF - rF + u * rF, xR + rR - u * rR); }
  if (S.cab) S.cab.x.forEach(x => xs.push(x));
  if (S.cab && S.cab.glass) S.cab.glass.forEach(x => xs.push(x - .02, x + .02));
  if (S.cab && S.cab.bp != null) xs.push(S.cab.bp - .42, S.cab.bp - .38, S.cab.bp + .38, S.cab.bp + .42);
  if (S.open) { xs.push(S.open.x[0], S.open.x[1]); for (let x = S.open.x[1]; x < S.open.x[0]; x += h * .6) xs.push(x); }
  xs.sort((a, b) => a - b);
  const out = [];
  xs.forEach(x => { if (x >= xR - 1e-6 && x <= xF + 1e-6 && (!out.length || x - out[out.length - 1] > .02)) out.push(clamp(x, xR, xF)); });
  return out;
}

// the shape functions of the lower body (also used to put parts on the surface)
function shapeOf(S) {
  if (S._shape) return S._shape;
  const X = S.rows.map(r => r[0]), f = k => mono(X, S.rows.map(r => r[k]));
  const Y0 = f(1), Y1 = f(2), Wf = f(3), SH = f(4);
  const xR = X[0], xF = X[X.length - 1], [rR, rF] = S.round, [eR, eF] = S.endW, pe = S.endP || 2.6;
  const ends = x => {
    if (x > xF - rF) { const u = clamp((x - (xF - rF)) / rF, 0, 1); return eF + (1 - eF) * Math.pow(1 - Math.pow(u, pe), 1 / pe); }
    if (x < xR + rR) { const u = clamp(((xR + rR) - x) / rR, 0, 1); return eR + (1 - eR) * Math.pow(1 - Math.pow(u, pe), 1 / pe); }
    return 1;
  };
  const arches = S.arches === false ? [] : S.wheels.map(w => ({ x: w.x, y: w.r, ra: w.r + S.arch }));
  const flare = S.flare || 0, zi = S.wheels[0].z - S.wheels[0].w / 2 - .3;
  const at = x => {
    let w = Wf(x);
    S.wheels.forEach(wh => { const d = Math.abs(x - wh.x) / ((wh.r + S.arch) * 1.6); if (d < 1) w += flare * (.5 + .5 * Math.cos(d * Math.PI)); });
    w *= ends(x);
    const y0 = Y0(x), y1 = Y1(x);
    let yA = y0;
    arches.forEach(a => { const d = x - a.x; if (Math.abs(d) <= a.ra) yA = Math.max(yA, a.y + Math.sqrt(a.ra * a.ra - d * d)); });
    // where the wheel arch rises above the natural shoulder, the fender becomes a hump over the tyre
    const shN = SH(x), sh = Math.max(shN, yA + .5);
    return { x, w, y0, y1, sh, shN, yA, hump: sh - shN };
  };
  const e = 2 / S.crown;
  const humpAt = (k, z) => k.hump * (k.hump > 0 ? smooth(zi - 1.5, zi + .5, z) : 0);
  const sideZ = (k, y) => k.w * (1 - S.tuck * Math.pow(clamp((k.sh - y) / Math.max(.01, k.sh - k.y0), 0, 1), 2));
  const topPt = (k, t) => { const z = k.w * Math.pow(Math.cos(t), e); return [z, k.shN + (k.y1 - k.shN) * Math.pow(Math.sin(t), e) + humpAt(k, z)]; };
  const topY = (k, z) => { const t = Math.acos(Math.pow(clamp(z / k.w, 0, 1), 1 / e)); return k.shN + (k.y1 - k.shN) * Math.pow(Math.sin(t), e) + humpAt(k, z); };
  S._shape = { at, sideZ, topPt, topY, xR, xF, zi };
  return S._shape;
}

function lowerSection(S, lod) {
  const sh = shapeOf(S), ns = lod === 'hi' ? 6 : 3, nt = lod === 'hi' ? 16 : 7;
  const zIn = S.wheels[0].z - S.wheels[0].w / 2 - .3;
  const O = S.open, Wo = O ? mono(O.wx, O.wz) : null;
  return x => {
    const k = sh.at(x), segs = [];
    const zi = Math.min(zIn, sh.sideZ(k, k.y0) - .05);
    segs.push({ m: 'under', p: [[0, k.y0], [zi, k.y0]] });
    const yi = Math.max(k.y0, Math.min(k.yA, sh.topY(k, zi) - .15));
    segs.push({ m: 'well', p: [[zi, k.y0], [zi, yi], [sh.sideZ(k, k.yA), k.yA]] });
    const yc = S.clad ? clamp(S.clad, k.yA, k.sh - .2) : k.yA;
    segs.push({ m: S.clad ? 'plastic' : 'paint', p: range(3, i => { const y = lerp(k.yA, yc, i / 2); return [sh.sideZ(k, y), y]; }) });
    segs.push({ m: 'paint', p: range(ns, i => { const y = lerp(yc, k.sh, i / (ns - 1)); return [sh.sideZ(k, y), y]; }) });
    const wo = O && x <= O.x[0] && x >= O.x[1] ? Math.min(Wo(x), k.w - .6) : 0;
    const tmax = wo > 0 ? Math.acos(Math.pow(clamp(wo / k.w, 0, 1), S.crown / 2)) : Math.PI / 2;
    segs.push({ m: 'paint', p: range(nt, i => sh.topPt(k, i / (nt - 1) * tmax)) });
    if (O) {
      const [ze, ye] = sh.topPt(k, tmax), fl = O.floor;
      segs.push({ m: O.trim || 'black', p: [[ze, ye], [ze - .25 * (wo > 0), ye + .02], [ze - .4 * (wo > 0), ye - .25]] });
      segs.push({ m: 'inside', p: [[Math.max(0, ze - .4 * (wo > 0)), ye - .25], [ze * .96, lerp(ye, fl, .6)], [ze * .9, fl], [0, fl]] });
    }
    return segs;
  };
}

// the glass house: belt trim, side windows (or pillars), and the roof / windscreen / rear window
function cabinGeom(S) {
  if (S._cab) return S._cab;
  const sh = shapeOf(S), C = S.cab, [xf0, xf1, xr1, xr0] = C.x, mid = (xf1 + xr1) / 2, half = (xf1 - xr1) / 2;
  const at = x => {
    const k = sh.at(x);
    let h = 1;
    if (x > xf1) h = 1 - Math.pow(clamp((x - xf1) / (xf0 - xf1), 0, 1), C.ws || 1.35);
    else if (x < xr1) h = 1 - Math.pow(clamp((xr1 - x) / (xr1 - xr0), 0, 1), C.rs || 1.5);
    h = clamp(h, 0, 1);
    const roofY = C.y - (C.bow || .35) * Math.pow(clamp((x - mid) / half, -1.6, 1.6), 2);
    const wb = Math.min(k.w * (C.wb || .93), k.w - .25);
    const baseS = sh.topY(k, wb) - .05;
    const wt = lerp(wb, C.w, Math.pow(h, .8));
    return { k, h, wb, wt, baseS, yE: lerp(baseS, roofY - (C.rr || .7), h), yC: lerp(k.y1 - .05, roofY, h) };
  };
  S._cab = { at };
  return S._cab;
}
function cabinSection(S, lod) {
  const sh = shapeOf(S), C = S.cab, cg = cabinGeom(S), [, xf1, xr1] = C.x;
  const nsd = lod === 'hi' ? 3 : 1, nr = lod === 'hi' ? 8 : 4, e = 2 / (C.crown || 2.4);
  const inBp = x => C.bp != null && Math.abs(x - C.bp) < .4;
  const sideM = x => inBp(x) ? 'black' : (x <= C.glass[0] && x >= C.glass[1]) ? 'glass' : (C.pillar || 'paint');
  const roofM = x => (x > xf1 || (x < xr1 && C.rearGlass !== false)) ? 'glass' : (C.roof || 'paint');
  // the outer edge of the roof surface: a black frame round the windscreen, body colour round the rear window
  const edgeM = x => x > xf1 ? 'black' : x < xr1 ? (C.pillar || 'paint') : (C.roof || 'paint');
  const split = Math.round((nr - 1) * .3);
  return x => {
    const c = cg.at(x), belt = .3 * clamp(c.h * 5, 0, 1);
    const segs = [];
    segs.push({ m: C.trim || 'black', p: [[c.wb, c.baseS], [c.wb - .03, c.baseS + belt]] });
    segs.push({ m: sideM, p: range(nsd + 1, i => { const t = i / nsd; return [lerp(c.wb - .03, c.wt, t) + Math.sin(t * Math.PI) * .22 * c.h, lerp(c.baseS + belt, c.yE, t)]; }) });
    const roofPts = range(nr, i => {
      const t = i / (nr - 1) * Math.PI / 2, zr = c.wt * Math.pow(Math.cos(t), e), yr = c.yE + (c.yC - c.yE) * Math.pow(Math.sin(t), e);
      const zb = c.wb * (1 - i / (nr - 1)), yb = sh.topY(c.k, zb) - .05;   // at the windscreen base the glass hugs the hood
      return [lerp(zb, zr, Math.min(1, c.h * 3)), lerp(yb, yr, Math.min(1, c.h * 3))];
    });
    segs.push({ m: edgeM, p: roofPts.slice(0, split + 1) });
    segs.push({ m: roofM, p: roofPts.slice(split) });
    return segs;
  };
}

// ------------------------------------------------------------------ wheels
// rim designs: n spokes, spoke half-width (share of the rim radius), hub size, dish depth, default metal
export const RIMS = {
  classic: { n: 5, sw: .13, hub: .3, out: .86, dish: .55, mat: 'alu' },
  chrome:  { n: 10, sw: .055, hub: .26, out: .9, dish: .35, mat: 'chrome' },
  gold:    { n: 7, sw: .085, hub: .28, out: .88, dish: .7, mat: 'gold', twin: true },
  color:   { n: 6, sw: .11, hub: .3, out: .87, dish: .5, mat: 'tint' },
};
function rimFace(R, D, lod) {
  const s = new THREE.Shape(); s.absarc(0, 0, R, 0, TAU, false);
  const ro = R * D.out, ri = R * D.hub, sw = R * D.sw, ka = lod === 'hi' ? 6 : 2;
  const n = D.twin ? D.n * 2 : D.n;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
    // twin spokes: every other window is a thin slot
    if (D.twin && i % 2) {
      const am = (a0 + a1) / 2, w = .012 * TAU, p = new THREE.Path();
      const pts = [[ri * 1.25, am - w * .6], [ro * .98, am - w], [ro * .98, am + w], [ri * 1.25, am + w * .6]];
      p.setFromPoints(pts.map(([r, a]) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r))); s.holes.push(p); continue;
    }
    const dO = Math.asin(Math.min(.9, sw / ro)), dI = Math.asin(Math.min(.9, sw * 1.25 / ri));
    const b0 = D.twin ? a0 - .006 * TAU : a0, b1 = D.twin ? a1 + .006 * TAU : a1;
    const pts = [];
    for (let k = 0; k <= ka; k++) { const a = lerp(b0 + dO, b1 - dO, k / ka); pts.push(new THREE.Vector2(Math.cos(a) * ro, Math.sin(a) * ro)); }
    const am = (b0 + b1) / 2, rm = lerp(ri, ro, .35);
    pts.push(new THREE.Vector2(Math.cos(b1 - dO * 1.2) * rm, Math.sin(b1 - dO * 1.2) * rm));
    pts.push(new THREE.Vector2(Math.cos(am) * ri * 1.12, Math.sin(am) * ri * 1.12));
    pts.push(new THREE.Vector2(Math.cos(b0 + dO * 1.2) * rm, Math.sin(b0 + dO * 1.2) * rm));
    const p = new THREE.Path(); p.setFromPoints(pts); s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: .32, bevelEnabled: lod === 'hi', bevelThickness: .08, bevelSize: .07, bevelSegments: 1, curveSegments: lod === 'hi' ? 28 : 12 });
  // dish: the spokes curve in towards the hub
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)) / R; p.setZ(i, p.getZ(i) - D.dish * Math.pow(1 - clamp(r, 0, 1), 1.3)); }
  g.deleteAttribute('normal'); g.computeVertexNormals(); g.deleteAttribute('uv');
  return g;
}
function lathe(profile, seg) {
  const g = new THREE.LatheGeometry(profile.map(([r, a]) => new THREE.Vector2(r, a)), seg);
  g.rotateX(Math.PI / 2);   // lathe axis Y → wheel axle Z
  g.deleteAttribute('uv');
  return g;
}
// one wheel, axle along Z, outside face towards +Z
// w: { r, w, rim (share of r), off: true for chunky off-road tread }
const wheelCache = new Map(), shared = new WeakSet();
export const isShared = g => shared.has(g);
export function wheelGeometry(w, style, lod, left) {
  const key = [w.r, w.w, w.rim, w.off, w.slick, style, lod, left].join('|');
  if (wheelCache.has(key)) return wheelCache.get(key);
  const G = new Geo(), R = w.r, hw = w.w / 2, rr = R * (w.rim || .68), seg = lod === 'hi' ? 32 : 14;
  const D = RIMS[style] || RIMS.classic;
  // tyre: tread with two grooves, rounded shoulders, sidewalls down to the rim
  const tread = w.slick ? [[R, -hw * .72], [R, hw * .72]] :
    [[R, -hw * .72], [R, -hw * .34], [R - .1, -hw * .3], [R - .1, -hw * .2], [R, -hw * .16], [R, hw * .16], [R - .1, hw * .2], [R - .1, hw * .3], [R, hw * .34], [R, hw * .72]];
  const prof = [[rr * 1.02, -hw * .86], [R * .9, -hw], [R * .975, -hw * .93], ...(lod === 'hi' ? tread : [[R, -hw * .72], [R, hw * .72]]), [R * .975, hw * .93]];
  G.add(lathe(prof, seg), 'rubber');
  G.add(lathe([[R * .975, hw * .93], [R * .9, hw], [rr * 1.02, hw * .88]], seg), 'sidewall');
  if (w.off && lod === 'hi') {
    const n = 16;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const a = (i + (s > 0 ? .5 : 0)) / n * TAU;
      G.add(rbox(.95, .5, hw * .78, .12, 1), 'rubber', M4(Math.cos(a) * (R + .05), Math.sin(a) * (R + .05), s * hw * .42, 0, 0, a + Math.PI / 2));
    }
  }
  // rim: barrel (seen through the spokes), lip, spoke face, hub, nuts
  G.add(lathe([[rr * .99, hw * .62], [rr * .99, -hw * .8], [rr * .7, -hw * .82]], seg), 'gunmetal');
  G.add(lathe([[rr * .96, hw * .66], [rr * 1.04, hw * .7], [rr * 1.05, hw * .76], [rr * .99, hw * .74]], seg), D.mat);
  const face = rimFace(rr * .99, D, lod);
  G.add(face, D.mat, M4(0, 0, hw * .3));
  G.add(cyl(rr * .2, rr * .24, .5, lod === 'hi' ? 16 : 8), D.mat === 'tint' ? 'black' : D.mat, M4(0, 0, hw * .22, Math.PI / 2));
  if (lod === 'hi') {
    G.add(cyl(rr * .12, rr * .12, .14, 12), 'black', M4(0, 0, hw * .5, Math.PI / 2));
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .3; G.add(cyl(.11, .13, .3, 6), 'chrome', M4(Math.cos(a) * rr * .3, Math.sin(a) * rr * .3, hw * .38, Math.PI / 2)); }
    // brake disc behind the spokes
    G.add(cyl(rr * .8, rr * .8, .28, 28), 'disc', M4(0, 0, -hw * .15, Math.PI / 2));
  } else {
    G.add(cyl(rr * .8, rr * .8, .2, 10), 'gunmetal', M4(0, 0, -hw * .15, Math.PI / 2));
  }
  const g = G.build();
  if (left) { g.applyMatrix4(FLIPZ); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
  g.computeBoundingSphere();
  g.userData.keep = true; shared.add(g);
  wheelCache.set(key, g);
  return g;
}

// ------------------------------------------------------------------ the cars
// rows: [x, sill height, top height (hood / deck centre), half width, shoulder height]
// round: [rear, front] length of the rounded ends · endW: [rear, front] width share left at the very tips
// cab.x: [windscreen base, roof front, roof back, rear window base] · cab.y: roof height · cab.w: roof half width
// cab.glass: [front, back] of the side windows · cab.bp: B-pillar · wheels: r, w (tyre width), x [rear, front], z (track)
// regions (drawn by the shader on the paint): kind, centre [x, y, z (mirrored)], radii, shape exponent, slant (dy/dx)
//   kinds: head, tail, grille, vent, plate, amber, chrome, louvre, round (round head lamp), seam (panel gap), drl (lamp strip), fog
export const CARS = {
  gt: {
    name: 'Comet GT', blurb: 'Sleek sports coupe',
    rows: [[-22.5, 4.4, 8.6, 8.4, 7.4], [-21.2, 3.4, 9.2, 9.0, 7.9], [-17, 2.6, 9.45, 9.35, 8.0], [-13.6, 2.4, 9.3, 9.4, 7.9], [-8, 2.2, 9.1, 9.05, 7.6],
      [0, 2.2, 8.9, 8.95, 7.5], [6, 2.25, 8.55, 9.0, 7.3], [12, 2.4, 7.7, 9.15, 6.8], [17, 2.6, 6.9, 9.05, 6.0], [20.6, 2.9, 5.9, 8.6, 5.1], [22.6, 3.3, 4.9, 8.0, 4.4]],
    round: [3.2, 4.6], endW: [.62, .5], tuck: .14, crown: 2.3, flare: .25, arch: .5,
    wheels: { r: 3.7, w: 2.9, x: [-13.6, 13.4], z: 7.75, rim: .7, rw: 3.2 },
    cab: { x: [6.3, -1.2, -8.2, -18.6], y: 12.5, w: 6.5, glass: [5.9, -11.6], ws: 1.3, rs: 1.7, bow: .3, trim: 'black' },
    regions: [
      ['head', [20.4, 5.7, 6.2], [2.6, .58, 2.5], 2.6, -.16], ['drl', [20.7, 6.2, 6.1], [2.4, .12, 2.4], 4, -.16],
      ['grille', [22.4, 3.9, 0], [1.6, 1.15, 4.9], 4], ['vent', [21.4, 3.7, 7.1], [1.4, .9, 1.5], 3],
      ['tail', [-21.6, 7.7, 6.6], [1.7, .5, 2.2], 3, .05], ['drl', [-22.1, 7.95, 0], [1.4, .14, 8.0], 6], ['plate', [-22.4, 5.4, 0], [1.2, .72, 2.4], 6],
      ['vent', [-22.3, 3.6, 0], [1.4, .7, 6.2], 4], ['seam', [-1.2, 5.2, 9.6], [6.4, 2.8, 2.2]], ['seam', [15.5, 7.9, 0], [4.8, 1.5, 6.8]],
    ],
    num: [-1.4, 5.2, 2.5], roofBadge: [-4.5, 3.4], eye: [-3.2, 11.8], exhaust: [[-22.4, 3.3, 3.4], [-22.4, 3.3, 4.6]], splitter: true, diffuser: true,
  },
  rally: {
    name: 'Rally Hatch', blurb: 'Tough little rally champ',
    rows: [[-18.6, 4.6, 9.6, 8.6, 8.9], [-17.4, 3.4, 10.4, 9.1, 9.3], [-12, 2.9, 10.5, 9.35, 9.2], [-6, 2.8, 10.4, 9.25, 9.0], [2, 2.8, 10.2, 9.2, 8.9],
      [8, 2.9, 9.6, 9.25, 8.6], [12.5, 3.0, 9.0, 9.3, 8.1], [16.5, 3.3, 8.2, 9.0, 7.2], [18.8, 3.7, 7.2, 8.4, 6.2]],
    round: [2.2, 3.4], endW: [.7, .55], tuck: .1, crown: 2.6, flare: .55, arch: .55, clad: 4.4,
    wheels: { r: 3.6, w: 2.8, x: [-11.6, 11.6], z: 7.75, rim: .66 },
    cab: { x: [8.2, 1.4, -13.6, -17.6], y: 14.8, w: 7.1, glass: [7.8, -15.4], bp: -2.6, ws: 1.25, rs: 1.1, bow: .25, trim: 'black', pillar: 'black' },
    regions: [
      ['head', [17.8, 7.0, 6.4], [1.9, .75, 1.9], 2.4, -.05], ['drl', [18.1, 7.6, 6.4], [1.6, .12, 1.8], 4],
      ['grille', [18.7, 5.4, 0], [1.2, .9, 4.2], 4], ['fog', [18.4, 4.1, 6.2], [.9, .38, .9], 2], ['vent', [18.6, 4.0, 0], [1.2, .8, 3.6], 4],
      ['tail', [-18.0, 9.0, 7.3], [1.2, 1.0, 1.6], 3], ['plate', [-18.5, 6.6, 0], [1.0, .72, 2.4], 6],
      ['seam', [3.8, 6.4, 9.6], [6.2, 2.7, 2.3]], ['seam', [-8.6, 6.4, 9.6], [5.8, 2.7, 2.3]], ['seam', [13.6, 9.1, 0], [3.4, 1.3, 7.0]],
    ],
    num: [3.8, 6.6, 2.3], roofBadge: [-6, 3.6], eye: [-2.6, 13.4], exhaust: [[-18.6, 3.5, 5.2]], roofSpoiler: true, rallyLights: true, mudflaps: true, roofScoop: true,
  },
  muscle: {
    name: 'Thunder Muscle', blurb: 'Big engine, big stripes',
    rows: [[-23.2, 4.0, 8.9, 8.9, 8.4], [-22.2, 3.2, 9.5, 9.3, 8.8], [-17, 2.6, 9.6, 9.6, 8.7], [-13.8, 2.5, 9.4, 9.7, 8.4], [-6, 2.4, 9.2, 9.35, 8.0],
      [4, 2.4, 9.3, 9.3, 8.0], [12, 2.5, 9.25, 9.35, 8.1], [18, 2.7, 9.0, 9.3, 7.9], [21.8, 3.0, 8.6, 9.1, 7.6], [23.2, 3.4, 8.1, 8.8, 7.2]],
    round: [1.8, 2.2], endW: [.82, .8], tuck: .12, crown: 3.2, flare: .3, arch: .5, endP: 3.4,
    wheels: { r: 3.7, w: 2.9, x: [-14.2, 13.6], z: 7.8, rim: .66, rw: 3.5 },
    cab: { x: [3.0, -3.6, -9.6, -17.0], y: 13.0, w: 6.9, glass: [2.6, -11.2], ws: 1.2, rs: 1.35, bow: .2, trim: 'chrome' },
    regions: [
      ['grille', [23.1, 6.7, 0], [1.2, 1.5, 7.9], 6], ['round', [23.0, 6.7, 6.0], [1.0, 1.05, 1.05], 2], ['round', [23.0, 6.7, 3.6], [1.0, .85, .85], 2],
      ['chrome', [23.2, 4.4, 0], [1.0, .55, 8.9], 8], ['tail', [-23.0, 7.5, 5.0], [1.0, .75, 3.4], 6], ['chrome', [-23.2, 4.4, 0], [1.0, .55, 8.9], 8],
      ['plate', [-23.1, 5.9, 0], [.9, .7, 2.3], 6], ['seam', [-2.4, 5.6, 9.8], [6.3, 3.0, 2.2]], ['seam', [13.0, 9.2, 0], [9.6, 1.4, 6.8]],
      ['amber', [22.9, 3.6, 6.6], [.9, .3, 1.1], 4],
    ],
    num: [-2.4, 5.6, 2.6], roofBadge: [-6.6, 3.6], eye: [-6.0, 12.4], exhaust: [[-23.2, 2.6, 6.2], [-23.2, 2.6, 7.2]], hoodScoop: true,
  },
  super: {
    name: 'Lightning Supercar', blurb: 'Low, wide and very fast',
    rows: [[-22.4, 4.2, 7.6, 8.8, 7.2], [-21, 3.2, 8.4, 9.6, 7.8], [-16, 2.2, 8.5, 10.0, 7.6], [-13.4, 2.1, 8.2, 10.1, 7.2], [-6, 2.0, 7.9, 9.9, 6.6],
      [2, 2.0, 7.2, 9.5, 6.3], [9, 2.0, 6.1, 9.6, 5.7], [13.6, 2.1, 5.3, 9.8, 5.2], [18, 2.3, 4.4, 9.4, 4.3], [21.6, 2.4, 3.6, 8.6, 3.4], [23.0, 2.5, 3.1, 8.0, 3.0]],
    round: [2.6, 5.2], endW: [.72, .45], tuck: .16, crown: 2.2, flare: .55, arch: .45,
    wheels: { r: 3.7, w: 3.0, x: [-13.4, 13.6], z: 8.2, rim: .72, rw: 3.6 },
    cab: { x: [9.6, 1.4, -5.6, -13.2], y: 11.0, w: 6.1, glass: [9.2, -5.4], ws: 1.15, rs: 1.25, bow: .25, trim: 'black', rearGlass: false, roof: 'paint' },
    regions: [
      ['head', [19.6, 4.25, 6.8], [3.0, .4, 2.4], 3, -.12], ['drl', [19.8, 4.5, 6.8], [2.8, .1, 2.3], 4, -.12],
      ['grille', [22.6, 2.9, 0], [1.2, .55, 5.0], 4], ['vent', [21.4, 2.9, 7.2], [1.5, .75, 1.6], 3],
      ['vent', [-6.0, 5.3, 10.0], [3.4, 1.0, 1.8], 2.6, .2], ['louvre', [-16, 8.4, 0], [4.6, 1, 4.4], 6],
      ['drl', [-21.9, 7.0, 0], [1.4, .16, 8.6], 6], ['tail', [-21.8, 7.0, 7.6], [1.4, .45, 1.6], 3],
      ['vent', [-22.2, 4.2, 0], [1.6, 1.0, 7.0], 4], ['plate', [-22.3, 5.4, 0], [1.0, .62, 2.1], 6], ['seam', [4.2, 4.8, 9.8], [5.0, 2.4, 2.3], 0, .15],
    ],
    num: [4.0, 4.6, 2.2], roofBadge: [-2.2, 3.0], eye: [-1.4, 10.6], exhaust: [[-22.4, 4.6, 1.2], [-22.4, 4.6, -1.2]], splitter: true, diffuser: true, sideIntake: true,
  },
  suv: {
    name: 'Trail Boss 4x4', blurb: 'Climbs anything, rolls over bumps',
    rows: [[-21.4, 6.2, 11.4, 9.0, 10.8], [-20.6, 5.2, 11.9, 9.5, 11.0], [-14, 4.8, 12.0, 9.8, 11.0], [-6, 4.7, 11.9, 9.8, 10.9], [4, 4.7, 11.8, 9.8, 10.8],
      [12, 4.9, 11.6, 9.8, 10.7], [18, 5.4, 11.3, 9.6, 10.5], [20.6, 6.0, 10.8, 9.2, 10.0], [21.6, 6.6, 10.2, 8.8, 9.6]],
    round: [1.5, 2.0], endW: [.86, .82], tuck: .06, crown: 4, flare: .7, arch: .6, clad: 6.6, endP: 4,
    wheels: { r: 4.6, w: 3.4, x: [-13.6, 13.4], z: 8.2, rim: .6, off: true },
    cab: { x: [9.6, 4.6, -19.4, -20.6], y: 18.2, w: 8.6, glass: [9.2, -19.2], bp: -3.0, ws: 1.15, rs: 1.0, bow: .1, trim: 'black', pillar: 'black', crown: 4.5, wb: .95 },
    regions: [
      ['grille', [21.5, 9.2, 0], [1.0, 1.4, 5.4], 6], ['round', [21.3, 9.4, 7.0], [1.1, 1.15, 1.15], 2], ['amber', [21.1, 7.6, 7.2], [.9, .35, .7], 4],
      ['tail', [-21.3, 10.0, 8.2], [1.0, 1.8, .8], 4], ['plate', [-21.4, 7.9, 0], [.8, .72, 2.4], 6],
      ['seam', [3.0, 8.4, 9.9], [5.8, 3.1, 2.4]], ['seam', [-9.6, 8.4, 9.9], [5.8, 3.1, 2.4]], ['seam', [15.8, 11.7, 0], [5.2, 1.2, 8.0]],
    ],
    num: [3.0, 8.6, 2.6], roofBadge: [-7, 4.0], eye: [-1.8, 15.8], exhaust: [[-21.4, 5.0, 5.4]], roofRack: true, spare: true, bullbar: true, snorkel: true, steps: true,
  },
  roadster: {
    name: 'Classic Roadster', blurb: 'Open top, wind in your hair',
    rows: [[-20.6, 4.0, 8.0, 8.0, 7.4], [-19.4, 3.2, 8.6, 8.5, 7.9], [-14, 2.8, 8.8, 8.7, 7.9], [-11.8, 2.8, 8.7, 8.7, 7.8], [-4, 2.8, 8.6, 8.2, 7.5],
      [4, 2.8, 8.5, 8.0, 7.3], [11.8, 3.0, 8.0, 8.6, 7.2], [16, 3.2, 7.4, 8.4, 6.8], [19.4, 3.6, 6.6, 7.6, 6.0], [20.8, 4.0, 6.0, 7.0, 5.6]],
    round: [3.4, 4.4], endW: [.6, .5], tuck: .2, crown: 2.0, flare: .8, arch: .55,
    wheels: { r: 3.4, w: 2.4, x: [-11.8, 11.8], z: 7.3, rim: .62 },
    open: { x: [1.4, -9.6], wx: [-9.6, -8.6, -1, .6, 1.4], wz: [3.6, 6.4, 6.6, 6.0, 3.6], floor: 4.0, trim: 'leather' },
    regions: [
      ['round', [19.9, 6.4, 5.4], [1.2, 1.15, 1.15], 2], ['grille', [20.6, 5.2, 0], [1.0, 1.5, 2.2], 4], ['chrome', [20.8, 3.9, 0], [1.0, .45, 7.2], 6],
      ['tail', [-20.1, 7.0, 6.2], [.9, .55, .55], 2], ['chrome', [-20.8, 4.2, 0], [1.0, .45, 7.2], 6], ['plate', [-20.7, 5.6, 0], [.8, .62, 2.1], 6],
      ['seam', [-4.0, 5.9, 9.2], [4.8, 2.6, 2.2]], ['amber', [20.2, 4.9, 6.4], [.6, .3, .5], 2],
    ],
    num: [-4.0, 5.9, 2.4], eye: [-5.4, 11.8], exhaust: [[-20.6, 3.0, 4.6]], screen: [1.6, 8.6, 6.2, 3.4], driver: [-5.2, 4.0], hoops: true, chromeBumpers: true,
  },
  formula: {
    name: 'Formula Rainbow', blurb: 'Open wheels, huge wings',
    rows: [[-21.4, 2.4, 4.6, 1.8, 4.0], [-18, 2.1, 5.8, 2.4, 4.8], [-12, 1.8, 6.8, 3.0, 5.4], [-6.4, 1.7, 9.0, 2.8, 6.0], [-3.6, 1.6, 7.1, 3.6, 6.0],
      [2, 1.6, 6.6, 3.6, 5.9], [7, 1.7, 5.8, 3.0, 5.2], [13, 2.0, 4.6, 2.0, 4.2], [19, 2.4, 3.6, 1.4, 3.2], [23.4, 2.6, 3.0, 1.0, 2.7]],
    round: [1.4, 2.0], endW: [.7, .5], tuck: .2, crown: 2.2, arch: 0, arches: false,
    wheels: { r: 3.4, w: 3.0, x: [-14.6, 14.8], z: 8.6, rim: .62, rw: 4.0, rr: 3.6, slick: true },
    open: { x: [4.6, -3.4], wx: [-3.4, -2.6, 2, 4.0, 4.6], wz: [1.8, 2.7, 2.7, 2.2, 1.4], floor: 3.0, trim: 'black' },
    regions: [['drl', [-21.3, 3.6, 0], [.6, .3, .6], 2]],
    num: [9.6, 4.6, 1.5], eye: [-1.2, 9.6], formula: true, driver: [-1.4, 3.0],
  },
};
export const CAR_IDS = Object.keys(CARS);

// wheel list of a car: [{x, y, z, r, w, front, left}]
function wheelsOf(S) {
  const W = S.wheels, out = [];
  [0, 1].forEach(i => [1, -1].forEach(s => {
    const front = i === 1, r = !front && W.rr ? W.rr : W.r, w = !front && W.rw ? W.rw : W.w;
    out.push({ x: W.x[i], y: r, z: s * W.z, r, w, front, left: s < 0, rim: W.rim, off: W.off, slick: W.slick });
  }));
  return out;
}
function prep(id) {
  const S = CARS[id] || CARS.gt;
  if (!S.wheelList) { S.wheelList = wheelsOf(S); S.wheels = S.wheelList.filter(w => !w.left).map(w => ({ x: w.x, r: w.r, z: w.z, w: w.w })); S.wheels.sort((a, b) => a.x - b.x); }
  return S;
}

// ------------------------------------------------------------------ parts
function addParts(B, S, look, lod, ck) {
  const g = B.body, sh = shapeOf(S), hi = lod === 'hi', at = sh.at;
  const xF = sh.xF, xR = sh.xR;
  const surfZ = (x, y) => sh.sideZ(at(x), y);
  // side mirrors at the bottom of the A-pillars
  if (S.cab && !ck) {
    const cg = cabinGeom(S), x = S.cab.x[0] - 1.6, c = cg.at(x), y = c.baseS + 1.2, z = c.wb + .4;
    g.add(rbox(1.5, 1.05, 1.9, .42, hi ? 2 : 1), 'tint', M4(x, y, z + 1.0, 0, .12, 0), true);
    g.add(rbox(.5, .32, 1.2, .1, 1), 'black', M4(x + .2, y - .55, z + .4), true);
    if (hi) g.add(rbox(.12, .8, 1.6, .05, 1), 'mirror', M4(x - .72, y, z + 1.0, 0, .12, 0), true);
    // A-pillars and the roof rails: slim tubes along the glass edges
    const pts = [], C = S.cab;
    for (let i = 0; i <= 8; i++) { const xx = lerp(C.x[0] - .05, C.x[1], i / 8), cc = cg.at(xx); pts.push([xx, cc.yE + .02, cc.wt + .08]); }
    g.add(tube(pts, .26, hi ? 16 : 6, hi ? 6 : 4), C.pillar === 'black' ? 'black' : 'tint', null, true);
    // wipers
    if (hi) { const xx = C.x[0] - .7, cc = cg.at(xx); [-.35, .3].forEach(f => g.add(rbox(.18, .1, cc.wb * .9, .04, 1), 'black', M4(xx - .1, cc.baseS + .35, f * cc.wb * 1.2, 0, f > 0 ? .22 : .12, 0))); }
    // door handles
    if (hi && S.num) { const xx = S.num[0] - 3.4, y2 = at(xx).sh - .9; g.add(rbox(1.2, .26, .3, .1, 1), S.cab.trim === 'chrome' ? 'chrome' : 'black', M4(xx, y2, surfZ(xx, y2) + .02), true); }
    // shark fin antenna
    if (hi && !S.roofRack && !S.roofSpoiler) { const xx = S.cab.x[2] - .5, cc = cg.at(xx); g.add(rbox(1.8, .7, .5, .22, 1), 'black', M4(xx, cc.yC + .2, 0, 0, 0, .2)); }
  }
  // exhausts
  (S.exhaust || []).forEach(([x, y, z]) => {
    g.add(cyl(.55, .55, 1.6, hi ? 16 : 8), 'chrome', M4(x + .3, y, z, 0, 0, Math.PI / 2), z > 0);
    if (hi) g.add(cyl(.38, .38, .2, 12), 'well', M4(x - .52, y, z, 0, 0, Math.PI / 2), z > 0);
  });
  // splitter and diffuser
  if (S.splitter) { const k = at(xF - 1.2); g.add(rbox(3.2, .35, k.w * 1.7, .12, 1), 'carbon', M4(xF - 1.0, k.y0 - .1, 0)); }
  if (S.diffuser) { const k = at(xR + 1.6); g.add(rbox(3.4, .9, k.w * 1.5, .2, 1), 'carbon', M4(xR + 1.4, k.y0 + .2, 0));
    if (hi) for (let i = -2; i <= 2; i++) g.add(rbox(2.6, 1.3, .16, .05, 1), 'carbon', M4(xR + 1.1, k.y0 + .4, i * 2.2)); }
  // brake calipers (seen through the spokes)
  if (hi) S.wheelList.forEach(w => { const rr = w.r * (w.rim || .68); g.add(rbox(1.3, 1.6, .7, .25, 1), 'caliper', M4(w.x - rr * .5, w.y + rr * .42, w.z - Math.sign(w.z) * w.w * .1, 0, 0, .7)); });
  // muscle: hood scoop
  if (S.hoodScoop) { const x = 12, k = at(x); g.add(rbox(6.2, 1.5, 5.2, .6, hi ? 3 : 1), 'tint', M4(x, k.y1 + .25, 0, 0, 0, -.05)); g.add(rbox(.6, .9, 4.2, .2, 1), 'black', M4(x + 3.0, k.y1 + .45, 0)); }
  // rally: light pod, roof spoiler, roof scoop, mud flaps
  if (S.rallyLights) {
    const k = at(xF - .6), y = k.y1 - 1.4;
    g.add(rbox(.8, .5, 8.4, .2, 1), 'black', M4(xF + .3, y - 1.1, 0));
    [-3, -1, 1, 3].forEach(z => { g.add(cyl(.95, .95, 1.0, hi ? 18 : 8), 'black', M4(xF + .5, y, z * 1.05, 0, 0, Math.PI / 2)); g.add(cyl(.8, .8, .1, hi ? 18 : 8), 'head', M4(xF + 1.02, y, z * 1.05, 0, 0, Math.PI / 2)); });
  }
  if (S.roofSpoiler && !ck) { const C = S.cab, cg = cabinGeom(S), x = C.x[2] - .9, c = cg.at(C.x[2]); g.add(rbox(3.4, .45, c.wt * 2 + .4, .2, 2), 'tint', M4(x, c.yC + .1, 0, 0, 0, -.1)); [-1, 1].forEach(s => g.add(rbox(3.2, 1.1, .3, .1, 1), 'tint', M4(x, c.yC - .25, s * c.wt))); }
  if (S.roofScoop && !ck) { const C = S.cab, cg = cabinGeom(S), x = C.x[1] - 2.6, c = cg.at(x); g.add(rbox(3.2, .8, 2.6, .35, 2), 'tint', M4(x, c.yC + .25, 0)); g.add(rbox(.3, .5, 2.0, .1, 1), 'black', M4(x + 1.5, c.yC + .3, 0)); }
  if (S.mudflaps) S.wheelList.forEach(w => { const z = w.z + Math.sign(w.z) * .2; g.add(rbox(.25, 2.4, w.w + .2, .08, 1), 'tint', M4(w.x - w.r - .8, 2.2, z)); });
  // supercar side intakes
  // SUV: roof rack, spare wheel, bull bar, snorkel, steps
  if (S.roofRack && !ck) {
    const C = S.cab, cg = cabinGeom(S), x0 = C.x[1] - .8, x1 = C.x[2] + 1.2, c = cg.at((x0 + x1) / 2), y = c.yC + .9;
    g.add(rbox(x0 - x1, .4, .4, .15, 1), 'black', M4((x0 + x1) / 2, y, c.wt - .6), true);
    for (let i = 0; i < 4; i++) g.add(rbox(.45, .35, c.wt * 2 - 1.2, .12, 1), 'alu', M4(lerp(x0 - 1, x1 + 1, i / 3), y + .2, 0));
    [x0, x1].forEach(xx => g.add(rbox(.5, 1.2, .5, .15, 1), 'black', M4(xx, y - .5, c.wt - .6), true));
  }
  if (S.spare) {
    const k = at(xR + .6), wl = S.wheelList[0], y = k.y0 + 4.6;
    g.add(wheelGeometry({ ...wl, off: false }, look.wheels || 'classic', lod, false), null, M4(xR - 1.2, y, 0, 0, -Math.PI / 2, 0, .82));
    g.add(rbox(1.6, 2.2, 1.2, .3, 1), 'black', M4(xR + .2, y, 0));
  }
  if (S.bullbar) {
    const k = at(xF), y0 = k.y0 + .6;
    [-1, 1].forEach(s => g.add(tube([[xF - .2, y0, s * 4.2], [xF + 1.6, y0 + .8, s * 4.0], [xF + 1.9, y0 + 3.4, s * 3.6], [xF + .6, y0 + 4.8, s * 3.2]], .34, hi ? 16 : 6, hi ? 8 : 4), 'black'));
    g.add(tube([[xF + 1.8, y0 + 3.0, -4.6], [xF + 2.0, y0 + 3.0, 0], [xF + 1.8, y0 + 3.0, 4.6]], .34, hi ? 12 : 4, hi ? 8 : 4), 'black');
    g.add(rbox(1.4, 1.1, 9.0, .3, 1), 'alu', M4(xF - .4, y0 - .6, 0));
  }
  if (S.snorkel) {
    const C = S.cab, cg = cabinGeom(S), xb = C.x[0] + 1.6, c = cg.at(C.x[0] - 1), k = at(xb), z = k.w + .3;
    g.add(tube([[xb, k.sh - .8, z], [xb - .2, k.sh + 1, z + .1], [C.x[0] - 1.2, c.yC - .4, c.wt + .9]], .45, hi ? 12 : 4, hi ? 8 : 4), 'black');
    g.add(rbox(1.6, 1.0, 1.0, .3, 1), 'black', M4(C.x[0] - 1.0, c.yC + .1, c.wt + .9));
  }
  if (S.steps) { const k = at(0); g.add(rbox(14, .45, 1.6, .2, 1), 'alu', M4(0, k.y0 + .6, k.w - .3), true); }
  // roadster: chrome bumpers, small windscreen, hoops behind the seats
  if (S.chromeBumpers) {
    const kf = at(xF - .3), kr = at(xR + .3);
    g.add(tube([[xF - 3, 4.0, -kf.w + .2], [xF + .25, 4.0, -kf.w * .55], [xF + .45, 4.0, 0], [xF + .25, 4.0, kf.w * .55], [xF - 3, 4.0, kf.w - .2]], .42, hi ? 24 : 8, hi ? 8 : 4), 'chrome');
    g.add(tube([[xR + 3, 4.3, -kr.w + .2], [xR - .25, 4.3, -kr.w * .55], [xR - .45, 4.3, 0], [xR - .25, 4.3, kr.w * .55], [xR + 3, 4.3, kr.w - .2]], .42, hi ? 24 : 8, hi ? 8 : 4), 'chrome');
  }
  if (S.screen) {
    const [x, y, w, h] = S.screen, lean = .5;
    const fr = [[x, y, -w], [x - h * Math.sin(lean), y + h * Math.cos(lean), -w * .92], [x - h * Math.sin(lean), y + h * Math.cos(lean), w * .92], [x, y, w]];
    g.add(tube(fr, .2, hi ? 24 : 8, hi ? 6 : 4), 'chrome');
    const pg = new THREE.PlaneGeometry(w * 1.9, h); pg.rotateY(Math.PI / 2); B.glass.add(pg, 'glass', M4(x - h / 2 * Math.sin(lean), y + h / 2 * Math.cos(lean), 0, 0, 0, lean));
  }
  if (S.hoops) { const x = S.open.x[1] - .2, k = at(x); g.add(rbox(7.0, 3.4, 4.0, 1.7, hi ? 4 : 2), 'tint', M4(x - 2.6, k.y1 + .1, 0, 0, 0, -.16)); }
  // formula: wings, side pods, floor, halo, suspension, air box
  if (S.formula) {
    const W = S.wheelList;
    g.add(rbox(4.2, .35, 19.6, .15, 1), 'carbon', M4(22.6, 1.7, 0));
    g.add(rbox(2.6, .3, 17.6, .12, 1), 'tint', M4(21.6, 2.5, 0, 0, 0, .35));
    [-1, 1].forEach(s => g.add(rbox(4.6, 2.6, .3, .1, 1), 'tint', M4(22.4, 2.6, s * 9.8)));
    g.add(rbox(3.4, .35, 13.6, .12, 1), 'carbon', M4(-21.6, 10.8, 0, 0, 0, .15));
    g.add(rbox(2.0, .3, 13.2, .1, 1), 'tint', M4(-20.2, 11.6, 0, 0, 0, .45));
    [-1, 1].forEach(s => { g.add(rbox(5.0, 5.4, .3, .12, 1), 'carbon', M4(-21.2, 9.4, s * 6.8)); g.add(rbox(5.0, 1.0, .34, .1, 1), 'tint', M4(-21.2, 11.6, s * 6.8)); });
    g.add(rbox(1.0, 6.0, .4, .1, 1), 'carbon', M4(-20.8, 7.6, 0));
    g.add(rbox(28, .4, 14.2, .15, 1), 'carbon', M4(-4, 1.3, 0));
    // side pods
    const pod = s => {
      g.add(rbox(13, 3.2, 3.8, 1.3, hi ? 3 : 1), 'paint', M4(-3.2, 3.2, s * 4.7));
      g.add(rbox(7, 2.2, 2.8, 1.0, hi ? 3 : 1), 'paint', M4(-11.4, 2.8, s * 4.0, 0, s * .12, 0));
      g.add(rbox(.8, 2.4, 3.0, .7, 1), 'well', M4(3.2, 3.3, s * 4.7));
    };
    pod(1); pod(-1);
    g.add(rbox(4.0, 2.6, 2.4, 1.0, hi ? 3 : 1), 'paint', M4(-5.2, 9.2, 0));
    g.add(rbox(1.0, 1.4, 1.4, .4, 1), 'well', M4(-3.3, 9.6, 0));
    // the halo sits right in front of the eye: leave it out of the in-car body
    if (!ck) {
      g.add(tube([[2.8, 6.6, 0], [1.6, 8.9, 0], [-.6, 9.3, 0]], .3, hi ? 10 : 4, hi ? 6 : 4), 'black');
      g.add(tube([[-.6, 9.3, 0], [-2.0, 9.2, 2.0], [-3.0, 8.4, 2.6], [-3.4, 6.8, 2.7]], .3, hi ? 12 : 4, hi ? 6 : 4), 'black', null, true);
    }
    W.forEach(w => {
      const zi = Math.sign(w.z) * 2.6, zo = w.z - Math.sign(w.z) * w.w * .4;
      [[w.y + 1.0, w.x + 2.2], [w.y - 1.0, w.x - 2.2]].forEach(([y, xb]) => g.add(tube([[xb, y + .8, zi], [w.x, y, zo]], .16, 2, 4), 'carbon'));
      if (hi) g.add(rbox(1.2, 1.4, .8, .2, 1), 'caliper', M4(w.x - .9, w.y + .9, w.z - Math.sign(w.z) * w.w * .1));
    });
  }
  // spoiler choice from the garage
  addSpoiler(B, S, look.spoiler, lod);
  // the driver (open cars)
  if (S.driver && !ck) addDriver(B, S, lod);
}

function addSpoiler(B, S, kind, lod) {
  if (!kind || kind === 'none' || S.formula) return;
  const g = B.body, sh = shapeOf(S), xR = sh.xR, hi = lod === 'hi';
  const x = xR + (S.round[0] + 1.2), k = sh.at(x), y = k.y1;
  if (kind === 'lip') g.add(rbox(3.2, .8, k.w * 1.75, .3, 2), 'tint', M4(xR + 1.8, sh.at(xR + 1.8).y1 + .2, 0, 0, 0, .3));
  else if (kind === 'wing') {
    [-1, 1].forEach(s => g.add(rbox(1.6, 3.6, .3, .1, 1), 'black', M4(x - .4, y + 1.6, s * k.w * .55, 0, 0, -.25)));
    g.add(rbox(4.0, .5, k.w * 2.1, .22, hi ? 2 : 1), 'tint', M4(x - 1.0, y + 3.5, 0, 0, 0, .1));
    [-1, 1].forEach(s => g.add(rbox(4.6, 2.4, .26, .1, 1), 'carbon', M4(x - 1.0, y + 3.4, s * k.w * 1.06)));
  } else if (kind === 'fins') {
    [-1, 1].forEach(s => g.add(rbox(5.6, 3.6, .4, .3, 1), 'tint', M4(x - .6, y + 1.2, s * k.w * .62, 0, 0, .45)));
    [-1, 1].forEach(s => { g.add(cyl(1.0, 1.2, 2.6, hi ? 16 : 8), 'gunmetal', M4(xR - .2, k.y0 + 3.2, s * 3.0, 0, 0, Math.PI / 2)); g.add(cyl(.75, .75, .1, hi ? 16 : 8), 'well', M4(xR - 1.52, k.y0 + 3.2, s * 3.0, 0, 0, Math.PI / 2)); });
  }
}

// a little driver in a helmet (player colour) for the open cars
function addDriver(B, S, lod) {
  const g = B.body, [x, y] = S.driver, hi = lod === 'hi', f = S.formula ? .9 : 1;
  g.add(new THREE.CapsuleGeometry(2.4 * f, 2.4, 3, hi ? 12 : 6), 'suit', M4(x - .6, y + 3.0, 0, 0, 0, .25));
  g.add(sph(2.05 * f, hi ? 20 : 10, hi ? 14 : 8), 'tint', M4(x, y + 7.6 * f, 0));
  g.add(rbox(1.6, 1.4, 3.2, .5, 2), 'visor', M4(x + 1.35 * f, y + 7.7 * f, 0));
  if (S.formula) return;
  // arms to a wooden steering wheel
  const wx = x + 4.6, wy = y + 5.2;
  g.add(new THREE.TorusGeometry(1.7, .2, 6, hi ? 22 : 10), 'wood', M4(wx, wy, 0, 0, Math.PI / 2, .5));
  [-1, 1].forEach(s => { g.add(tube([[x - .2, y + 4.4, s * 2.3], [x + 2.4, y + 4.4, s * 2.0], [wx - .2, wy + .4, s * 1.4]], .55, 6, 6), 'suit'); g.add(sph(.6, 8, 6), 'glove', M4(wx - .1, wy + .4, s * 1.4)); });
}

// seats, dashboard and a steering wheel seen through the glass (hi only)
function addInterior(B, S) {
  const g = B.body;
  if (S.cab) {
    const cg = cabinGeom(S), [ex, ey] = S.eye, c = cg.at(ex), base = c.baseS - 2.2;
    [-1, 1].forEach(s => { g.add(rbox(3.2, 4.6, 3.0, .9, 2), 'seat', M4(ex - 2.8, base + 3.4, s * 3.1, 0, 0, .18)); g.add(rbox(4.0, 1.2, 3.0, .5, 1), 'seat', M4(ex - .8, base + 1.0, s * 3.1)); });
    const xd = S.cab.x[0] - 2.2, cd = cg.at(xd);
    g.add(rbox(3.0, 1.6, cd.wb * 1.9, .5, 1), 'inside', M4(xd, cd.baseS - .5, 0));
    g.add(new THREE.TorusGeometry(1.5, .22, 6, 18), 'black', M4(xd - 2.2, cd.baseS + .3, 3.1, 0, Math.PI / 2, .45));
    // the driver in a helmet, so you can see who is in the car
    g.add(sph(1.6, 16, 12), 'tint', M4(ex - .6, ey + .2, 3.1));
    g.add(rbox(1.0, 1.0, 2.4, .4, 1), 'visor', M4(ex + .5, ey + .2, 3.1));
  }
}

// ------------------------------------------------------------------ build a whole car
const carCache = new Map();
export function buildCar(id, look, lod = 'hi') {
  const spoiler = look && look.spoiler || 'none';
  const key = id + '|' + spoiler + '|' + lod;
  if (carCache.has(key)) return carCache.get(key);
  const S = prep(id), body = new Geo(), glass = new Geo();
  const B = { body, glass, geo: m => m === 'glass' ? glass : body };
  const ck = lod === 'ck';   // the cockpit view: detailed, but no glass house, driver or interior
  if (ck) lod = 'hi';
  const xs = stations(S, lod);
  loft(B, xs, lowerSection(S, lod), { capF: true, capR: true });
  if (S.cab && !ck) {
    const [xf0, , , xr0] = S.cab.x;
    loft(B, xs.filter(x => x <= xf0 + 1e-6 && x >= xr0 - 1e-6), cabinSection(S, lod));
  }
  addParts(B, S, look || {}, lod, ck);
  if (lod === 'hi' && !ck) addInterior(B, S);
  const ao = (x, y) => .55 + .45 * clamp((y - 1.2) / 3.6, 0, 1);
  const out = { body: body.build(ao), glass: glass.n ? glass.build() : null, info: carInfo(S) };
  shared.add(out.body); if (out.glass) shared.add(out.glass);
  carCache.set(key, out);
  return out;
}

// the facts other code needs: size, lamps, where the number and badge go, the in-car eye
const infoCache = new Map();
export function carInfo(S) {
  if (typeof S === 'string') S = prep(S);
  if (infoCache.has(S)) return infoCache.get(S);
  const sh = shapeOf(S), xF = sh.xF, xR = sh.xR;
  let halfW = 0, top = 0;
  for (let x = xR; x <= xF; x += 1) { const k = sh.at(x); halfW = Math.max(halfW, k.w); top = Math.max(top, k.y1, k.sh); }
  S.wheelList.forEach(w => { halfW = Math.max(halfW, Math.abs(w.z) + w.w / 2); });
  if (S.cab) top = Math.max(top, S.cab.y);
  const head = S.regions.find(r => r[0] === 'head' || r[0] === 'round'), tail = S.regions.find(r => r[0] === 'tail');
  const bb = new THREE.Box3(new THREE.Vector3(xR, 0, -halfW), new THREE.Vector3(xF, top, halfW));
  const info = {
    bb, halfW, top, len: xF - xR,
    lampY: head ? head[1][1] : 5, lampZ: head ? head[1][2] : halfW * .55, tailY: tail ? tail[1][1] : 6, tailZ: tail ? tail[1][2] : halfW * .55,
    open: !S.cab, eye: S.eye, roofBadge: S.roofBadge || null, driver: S.driver || null, formula: !!S.formula,
    cab: S.cab ? (() => { const cg = cabinGeom(S), C = S.cab, pt = x => { const c = cg.at(x); return { x, yb: c.baseS, yE: c.yE, yC: c.yC, wb: c.wb, wt: c.wt }; };
      return { base: pt(C.x[0] - .05), roof: pt(C.x[1]), mid: pt((C.x[1] + C.x[2]) / 2), back: pt(C.x[2]) }; })() : null,
    hoodAt: x => { const k = sh.at(x); return { w: k.w, y1: k.y1, sh: k.sh }; },
    wheels: S.wheelList,
    num: S.num, regions: S.regions, name: S.name,
  };
  infoCache.set(S, info);
  return info;
}
export const carSpec = id => prep(id);
