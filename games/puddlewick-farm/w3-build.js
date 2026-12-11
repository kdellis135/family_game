/*
 * PUDDLEWICK FARM · 3D world builder. Turns an area's tile map + cells into merged meshes.
 *   - The area is cut into 8×8 chunks. Each chunk is ONE mesh (terrain, soil, crops, trees, rocks...), rebuilt
 *     only when something inside it changes. Off-screen chunks are skipped by the camera (frustum culling).
 *   - Buildings are separate meshes, rebuilt when their state changes (built, upgraded, lit, snowy...).
 *   - Water is one animated mesh per area.
 */
import { THREE, PF, E, U, C, mixC, clamp, h2, GEO, Parts, mergeParts, spriteMat, iconTex, emojiTex, glowTex, cachedTex } from './w3-common.js';

export const CH = 8;                    // chunk size in tiles
const M = PF.MODELS || { crops: {}, placed: {}, forage: {} };

// ------------------------------------------------------------------ terrain kinds
const K = { GRASS: 0, DIRT: 1, ROAD: 2, SAND: 3, WATER: 4, CLIFF: 5, FLOOR: 6, WALL: 7, WOODS: 8 };
const BLEND = [1, 1, 0, 1, 0, 1, 1, 0, 1];
const isWaterCh = ch => ch === '~' || ch === 'b' || ch === 'f' || ch === '%';
export function margin(A) { return A.mine ? 4 : 9; }

// the tile letter at (x, y), also outside the map (paths run on, water stays water, the rest becomes woods)
function VT(A, x, y) {
  if (x >= 0 && y >= 0 && x < A.w && y < A.h) return E.terr(A, x, y);
  if (A.mine) return 'R';
  const cx = clamp(x, 0, A.w - 1), cy = clamp(y, 0, A.h - 1), ch = E.terr(A, cx, cy);
  const d = Math.max(cx - x, x - cx, cy - y, y - cy);
  if (ch === ':' || ch === '=') return ch;
  if (isWaterCh(ch)) return '~';
  if (ch === 's') return 's';
  if (ch === '#') return d < 2 ? '#' : 'X';
  return 'X';
}
function kindOf(ch) {
  switch (ch) {
    case ':': return K.DIRT; case '=': return K.ROAD; case 's': return K.SAND;
    case '~': case 'b': case 'f': case '%': return K.WATER;
    case '#': return K.CLIFF; case 'C': return K.FLOOR; case 'R': return K.WALL; case 'X': return K.WOODS;
    default: return K.GRASS;
  }
}
const HGT = [0, 0, 0, 0, -.42, .7, 0, .95, 0];

// per-area terrain grid (extended by the margin)
export function terrainGrid(A) {
  const m = margin(A), W = A.w + m * 2, H = A.h + m * 2;
  const se = PF.SEASONS[E.S.season], th = A.mine ? E.mineTheme(A.mine) : null;
  const kind = new Uint8Array(W * H), hgt = new Float32Array(W * H), col = new Float32Array(W * H * 3), chs = new Array(W * H);
  const tc = new THREE.Color();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const tx = x - m, ty = y - m, ch = VT(A, tx, ty), k = kindOf(ch), i = y * W + x, n = h2(tx, ty);
    kind[i] = k; hgt[i] = HGT[k]; chs[i] = ch;
    switch (k) {
      case K.GRASS: case K.WOODS: tc.copy(C(n < .5 ? se.grass : se.grass2)); if (k === K.WOODS) tc.multiplyScalar(se.snow ? .97 : .86); break;
      case K.DIRT: tc.copy(C(se.snow ? '#ddd3c8' : n < .5 ? '#cfa877' : '#c69e6c')); break;
      case K.ROAD: tc.copy(C(se.snow ? '#cfc9c0' : '#b9b0a0')); break;
      case K.SAND: tc.copy(C(n < .5 ? '#f2dca5' : '#ecd49a')); break;
      case K.WATER: tc.copy(C(A.mine ? '#3a3550' : '#c2a46c')); break;
      case K.CLIFF: tc.copy(C(se.snow ? '#f4f8fc' : se.grass2)); break;
      case K.FLOOR: tc.copy(C(n < .5 ? th.floor : th.floor2)); break;
      case K.WALL: tc.copy(C(th.wall2)).lerp(C('#1a1424'), .35); break;
    }
    const j = .94 + h2(tx, ty, 7) * .1; tc.multiplyScalar(j);
    col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b;
  }
  return { m, W, H, kind, hgt, col, chs, se, th };
}

// ------------------------------------------------------------------ terrain mesh for one chunk
function terrainGeo(T, x0, y0, x1, y1) {
  const P = [], N = [], Cc = [], I = [];
  const { W, H, kind, hgt, col, se, th } = T;
  const at = (x, y) => clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1);
  const quad = (a, b, c, d, n, ca, cb, cc, cd) => {
    const o = P.length / 3;
    P.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) N.push(...n);
    Cc.push(...ca, ...cb, ...cc, ...cd); I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const corner = (gx, gy, i) => {      // averaged colour at the corner (gx, gy) for tile i
    const h = hgt[i], k0 = kind[i];
    if (!BLEND[k0]) return [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]];
    let r = 0, g = 0, b = 0, n = 0;
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const j = at(gx + dx, gy + dy);
      if (hgt[j] !== h || !BLEND[kind[j]]) continue;
      r += col[j * 3]; g += col[j * 3 + 1]; b += col[j * 3 + 2]; n++;
    }
    return n ? [r / n, g / n, b / n] : [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]];
  };
  const side = (k, i) => {
    if (k === K.CLIFF) return [C('#9c7b58'), C('#6f553d')];
    if (k === K.WALL) return [C(th.wall), C(th.wall2)];
    const nk = kind[i];
    if (nk === K.SAND) return [C('#dcc089'), C('#b39463')];
    if (nk === K.FLOOR) return [C(th.floor2), C(th.wall2)];
    return [C(se.snow ? '#cdbfae' : '#8a6747'), C('#5e432c')];
  };
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = at(x, y), h = hgt[i], X = x - T.m, Z = y - T.m;
    quad([X, h, Z], [X, h, Z + 1], [X + 1, h, Z + 1], [X + 1, h, Z], [0, 1, 0], corner(x, y, i), corner(x, y + 1, i), corner(x + 1, y + 1, i), corner(x + 1, y, i));
    // walls down to lower neighbours
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const j = at(x + dx, y + dy), nh = hgt[j];
      if (nh >= h) continue;
      const hi = h > nh && kind[i] !== K.WATER ? kind[i] : kind[j];
      const [ct, cb] = side(hgt[i] > 0 ? kind[i] : K.GRASS, hgt[i] > 0 ? j : i);
      const t = [ct.r, ct.g, ct.b], b = [cb.r, cb.g, cb.b];
      void hi;
      if (dy === -1) quad([X + 1, h, Z], [X + 1, nh, Z], [X, nh, Z], [X, h, Z], [0, 0, -1], t, b, b, t);
      else if (dy === 1) quad([X, h, Z + 1], [X, nh, Z + 1], [X + 1, nh, Z + 1], [X + 1, h, Z + 1], [0, 0, 1], t, b, b, t);
      else if (dx === 1) quad([X + 1, h, Z + 1], [X + 1, nh, Z + 1], [X + 1, nh, Z], [X + 1, h, Z], [1, 0, 0], t, b, b, t);
      else quad([X, h, Z], [X, nh, Z], [X, nh, Z + 1], [X, h, Z + 1], [-1, 0, 0], t, b, b, t);
    }
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
  const cu = new Uint8Array(Cc.length); for (let k = 0; k < Cc.length; k++) cu[k] = Math.min(255, Cc[k] * 255 + .5);
  g.setAttribute('color', new THREE.BufferAttribute(cu, 3, true));
  g.setIndex(P.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(I), 1) : new THREE.BufferAttribute(new Uint16Array(I), 1));
  g.computeBoundingBox();
  return g;
}

// ------------------------------------------------------------------ water (one animated mesh per area)
let waterMat = null;
export function getWaterMat() {
  if (waterMat) return waterMat;
  waterMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uDeep: { value: C('#2a7fc4').clone() }, uShallow: { value: C('#5cc6e8').clone() }, uLight: { value: new THREE.Color(1, 1, 1) } }]),
    vertexShader: `attribute float aShore; varying float vShore; varying vec2 vW; uniform float uTime;
      #include <fog_pars_vertex>
      void main(){ vShore = aShore; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xz;
        wp.y += sin(uTime * 1.3 + wp.x * 1.7 + wp.z * 1.3) * .018;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uLight; uniform float uTime; varying float vShore; varying vec2 vW;
      #include <fog_pars_fragment>
      void main(){
        float n = sin(vW.x * 2.1 + uTime * .9) * sin(vW.y * 1.7 - uTime * .7) + sin((vW.x + vW.y) * 4.3 + uTime * 1.4) * .5;
        vec3 c = mix(uDeep, uShallow, clamp(vShore * .85 + n * .07, 0., 1.));
        float sp = smoothstep(.86, 1., sin(vW.x * 5.3 + uTime * 1.6) * sin(vW.y * 4.1 - uTime * 1.2 + vW.x));
        c += sp * .22;
        float foam = smoothstep(.72, 1., vShore + n * .08 + sin(uTime * 2. + vW.x * 3. + vW.y * 2.) * .06);
        c = mix(c, vec3(.95, .98, 1.), foam * .55);
        gl_FragColor = vec4(c * uLight, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true,
  });
  waterMat.uniforms.uTime = U.time;
  return waterMat;
}
export function waterMesh(A, T) {
  const { W, H, kind } = T, P = [], S = [], I = [];
  const land = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return 0; return kind[y * W + x] !== K.WATER ? 1 : 0; };
  const shore = (gx, gy) => Math.max(land(gx - 1, gy - 1), land(gx, gy - 1), land(gx - 1, gy), land(gx, gy));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (kind[y * W + x] !== K.WATER) continue;
    const X = x - T.m, Z = y - T.m, o = P.length / 3, h = -.13;
    P.push(X, h, Z, X, h, Z + 1, X + 1, h, Z + 1, X + 1, h, Z);
    S.push(shore(x, y), shore(x, y + 1), shore(x + 1, y + 1), shore(x + 1, y));
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('aShore', new THREE.BufferAttribute(new Float32Array(S), 1));
  g.setIndex(I); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, getWaterMat()); mesh.receiveShadow = false; mesh.name = 'water';
  return mesh;
}

// ------------------------------------------------------------------ season colours for leaves
const LEAF = ['#86cf5c', '#4fae4a', null, '#e3ecf2'];
const LEAF_FALL = '#e58a3a';
export function leafCol(se, alt) { if (se === 2) return C(alt || LEAF_FALL); return C(LEAF[se]); }
// rocks: the Nature Kit stones have a mossy top (marked as foliage) and a sandy body; make them warm grey
function rockOpt(se, th) {
  if (th) return { leaf: mixC(th.wall2, '#ffffff', .25), mul: mixC(th.wall, '#ffffff', .5) };
  return { leaf: C(se === 3 ? '#eef3f8' : se === 2 ? '#b5a24a' : '#73b24c'), mul: C(se === 3 ? '#e4e6ea' : '#d8d2c8') };
}
function fitScale(name, size) { const g = GEO[name]; if (!g) return 1; const b = g.boundingBox; return size / Math.max(b.max.x - b.min.x, b.max.z - b.min.z); }
function hfit(name, h) { const g = GEO[name]; if (!g) return 1; return h / Math.max(.01, g.boundingBox.max.y); }
const pickV = (arr, x, y, s = 0) => arr[Math.floor(h2(x, y, s) * arr.length) % arr.length];

// ------------------------------------------------------------------ stages of a crop
export function cropStage(c) {
  const cr = PF.CROPS[c.id]; if (!cr) return 0;
  if (c.ready) return 4;
  const p = c.age / cr.days;
  return p < .01 ? 0 : p < .34 ? 1 : p < .67 ? 2 : 3;
}
function addCrop(P, c, X, Z, ex, se) {
  const cr = PF.CROPS[c.id]; if (!cr) return;
  const st = cropStage(c), lc = C(cr.leaf || '#4fae4a'), yaw = h2(X, Z, 3) * 6.28;
  const def = M.crops[c.id] || {};
  if (st === 0) { for (let k = 0; k < 3; k++) P.box(X + .3 + k * .2 - .03, .07, Z + .35 + h2(X, Z, k) * .3, X + .3 + k * .2 + .03, .1, Z + .41 + h2(X, Z, k) * .3, '#4a2e17'); return; }
  const tall = cr.tall, kind = def.plant || (tall ? 'corn' : 'leafs');
  if (kind === 'wheat') {
    const n = st >= 4 ? 'wheat-b' : 'wheat-a', s = [0, .45, .7, .9, 1][st];
    P.add(n, X + .5, .06, Z + .5, yaw, [s * 1.1, s, s * 1.1], { sway: 1, mul: st >= 4 ? C('#ffe7a0') : null });
    return;
  }
  if (kind === 'corn') {
    const n = ['corn-a', 'corn-a', 'corn-b', 'corn-c', 'corn-c'][st], s = [0, .6, .8, .9, 1][st];
    P.add(n, X + .5, .06, Z + .5, yaw, s, { sway: 1.2, leaf: lc });
  } else {
    const n = st === 1 ? 'leafs-a' : 'leafs-b', s = [0, 1.1, .85, 1.15, 1.1][st];
    P.add(n, X + .5, .06, Z + .5, yaw, s, { sway: .8, leaf: lc });
    if (st === 3) P.prim('_sph', X + .5, .32, Z + .5, .1, .1, .1, mixC(cr.leaf || '#4fae4a', '#ffffff', .45));
  }
  if (st === 4) {
    const r = def.ripe;
    if (r && GEO[r]) {
      const top = kind === 'corn' ? .55 : .2, sz = def.size || .5;
      const s = (def.whole ? hfit(r, sz) : fitScale(r, sz));
      P.add(r, X + .5, def.whole ? .06 : top, Z + .5, yaw * .2 - .4, s, { mul: def.tint ? C(def.tint) : null, leaf: lc, sway: def.whole ? .6 : .25 });
      if (def.glow) ex.glows.push({ x: X + .5, y: top + .3, z: Z + .5, col: def.glow, r: 1.2 });
    } else ex.sprites.push({ id: c.id, x: X + .5, y: (kind === 'corn' ? .9 : .55), z: Z + .5, s: .55, bob: 1 });
  }
}

// pink spring blossoms dotted over a tree's crown
function blossoms(P, name, x, z, sc, X, Z) {
  const bb = GEO[name] && GEO[name].boundingBox; if (!bb) return;
  const top = bb.max.y * sc, r = Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * .5 * sc;
  const cy = top - r * .95;
  for (let k = 0; k < 7; k++) {
    const a = h2(X, Z, k + 20) * 6.28, e = .15 + h2(X, Z, k + 30) * .9;
    P.prim('_sph', x + Math.cos(a) * Math.cos(e) * r * .92, cy + Math.sin(e) * r * .85 - .07, z + Math.sin(a) * Math.cos(e) * r * .92, .15, .13, .15, k % 3 ? '#ffc1dc' : '#ffe0ee', { sway: .3 });
  }
}

// ------------------------------------------------------------------ objects on a cell
function addObj(P, o, X, Z, A, ex, se, sn) {
  const y0 = 0, yaw = h2(X, Z, 5) * 6.28, v = h2(X, Z, 9);
  switch (o.t) {
    case 'tree': {
      const g = o.g == null ? 2 : o.g, kind = o.v || 'oak';
      let name, alt = null;
      if (g === 0) { P.add('sapling', X + .5, y0, Z + .5, yaw, 1.1, { leaf: leafCol(se), sway: .8 }); break; }
      if (kind === 'pine') name = se === 3 ? (g === 1 ? 'snow-pine3' : pickV(['snow-pine', 'snow-pine2', 'snow-pine3'], X, Z)) : (g === 1 ? 'pine-small' : pickV(['pine', 'pine2', 'pine3'], X, Z));
      else if (kind === 'palm') name = g === 1 ? 'palm-small' : pickV(['palm', 'palm2', 'palm3'], X, Z);
      else { name = g === 1 ? 'oak-small' : pickV(['oak', 'oak2', 'oak3'], X, Z); if (se === 2) { name += '-fall'; alt = v < .5 ? '#e58a3a' : '#e9b44c'; } }
      const sc = (g === 1 ? .8 : .84) * (.9 + v * .2);
      const leaf = kind === 'pine' ? (se === 3 ? null : C(se === 0 ? '#5fae6a' : '#3f8f55')) : kind === 'palm' ? C('#5dbb5a') : leafCol(se, alt);
      P.add(name, X + .5, y0, Z + .5, yaw, sc, { leaf, sway: .35 });
      if (se === 0 && kind === 'oak' && g === 2 && v < .45) blossoms(P, name, X + .5, Z + .5, sc, X, Z);
      break;
    }
    case 'stump': P.add(v < .5 ? 'stump' : 'stump2', X + .5, y0, Z + .5, yaw, .95); break;
    case 'log': P.add('log', X + .5, y0, Z + .5, .1, 1.05); break;
    case 'boulder': P.add(v < .5 ? 'rock-big' : 'rock-big2', X + .5, y0, Z + .5, yaw, fitScale(v < .5 ? 'rock-big' : 'rock-big2', 1.05), rockOpt(se, A.mine ? E.mineTheme(A.mine) : null)); break;
    case 'rock': {
      const th = A.mine ? E.mineTheme(A.mine) : null, n = v < .5 ? 'rock' : 'rock2';
      P.add(n, X + .5, y0, Z + .5, yaw, fitScale(n, .82), rockOpt(se, th));
      if (o.drop && o.drop !== 'stone') {
        const it = PF.ITEMS[o.drop] || {}, gc = it.draw ? it.draw[1] : '#5ec4f0', gem = it.cat === 'gem';
        for (let k = 0; k < (gem ? 3 : 4); k++) {
          const a = k * 2.1 + v * 6, r = .18 + (k % 2) * .06, s = gem ? .16 : .1;
          P.prim('_oct', X + .5 + Math.cos(a) * r, .3 + (k % 2) * .15, Z + .5 + Math.sin(a) * r, s, s * 1.5, s, gc, { yaw: a });
        }
        if (gem) ex.glows.push({ x: X + .5, y: .5, z: Z + .5, col: gc, r: .9, a: .5 });
      }
      break;
    }
    case 'stone': { const n = pickV(['rock-small', 'rock-small2', 'stone-small', 'stone-small2'], X, Z); P.add(n, X + .5, y0, Z + .5, yaw, fitScale(n, .55), rockOpt(se, A.mine ? E.mineTheme(A.mine) : null)); break; }
    case 'twig': P.add('twig', X + .5, y0, Z + .5, yaw, fitScale('twig', .7)); break;
    case 'weeds': { const n = v < .5 ? 'weeds' : 'weeds2'; P.add(n, X + .5, y0, Z + .5, yaw, fitScale(n, .85), { leaf: se === 3 ? C('#9db8ab') : se === 2 ? C('#a9a04a') : C('#5c9e3a'), sway: .9 }); break; }
    case 'forage': case 'drop': {
      const fm = M.forage && M.forage[o.id];
      if (fm && GEO[fm[0]]) P.add(fm[0], X + .5, y0, Z + .5, yaw, fitScale(fm[0], fm[1] || .5), { mul: fm[2] ? C(fm[2]) : null });
      else ex.sprites.push({ id: o.id, x: X + .5, y: .38, z: Z + .5, s: .62, bob: 1, shadow: 1 });
      break;
    }
    case 'ladder':
      P.box(X + .12, .0, Z + .12, X + .88, .03, Z + .88, '#15111d');
      P.box(X + .26, .0, Z + .2, X + .34, .22, Z + .8, '#a8743f'); P.box(X + .66, .0, Z + .2, X + .74, .22, Z + .8, '#a8743f');
      for (let k = 0; k < 3; k++) P.box(X + .3, .14, Z + .3 + k * .2, X + .7, .18, Z + .34 + k * .2, '#c58f55');
      ex.glows.push({ x: X + .5, y: .2, z: Z + .5, col: '#ffd27a', r: 1.1, a: .5 });
      ex.lights.push({ x: X + .5, y: .8, z: Z + .5, col: '#ffcf80', i: 1.2, d: 4 });
      break;
    case 'up':
      P.box(X + .25, 0, Z + .45, X + .33, 2.2, Z + .53, '#a8743f'); P.box(X + .67, 0, Z + .45, X + .75, 2.2, Z + .53, '#a8743f');
      for (let k = 0; k < 7; k++) P.box(X + .3, .2 + k * .28, Z + .46, X + .7, .25 + k * .28, Z + .52, '#c58f55');
      ex.glows.push({ x: X + .5, y: 1.8, z: Z + .5, col: '#fff1c4', r: 1.6, a: .7 });
      ex.lights.push({ x: X + .5, y: 1.6, z: Z + .5, col: '#fff0d0', i: 1.6, d: 5 });
      break;
    case 'treasure':
      P.add('chest', X + .5, y0, Z + .5, 0, .95);
      ex.glows.push({ x: X + .5, y: .6, z: Z + .5, col: '#ffd86b', r: 1.2, a: .6 });
      break;
    case 'place': addPlaced(P, o, X, Z, A, ex, se); break;
  }
}

function addPlaced(P, o, X, Z, A, ex, se) {
  const it = PF.ITEMS[o.id] || {}, cx = X + .5, cz = Z + .5;
  if (it.place === 'fence') {
    const isF = (dx, dy) => { const c = E.cell(A, X + dx, Z + dy); return c && c.o && c.o.t === 'place' && c.o.id === 'fence'; };
    P.box(cx - .07, 0, cz - .07, cx + .07, .62, cz + .07, '#a8743f'); P.box(cx - .09, .6, cz - .09, cx + .09, .66, cz + .09, '#c99a62');
    if (isF(1, 0)) { P.box(cx, .2, cz - .03, cx + 1, .28, cz + .03, '#b98450'); P.box(cx, .42, cz - .03, cx + 1, .5, cz + .03, '#b98450'); }
    if (isF(0, 1)) { P.box(cx - .03, .2, cz, cx + .03, .28, cz + 1, '#b98450'); P.box(cx - .03, .42, cz, cx + .03, .5, cz + 1, '#b98450'); }
    if (!isF(1, 0) && !isF(-1, 0) && !isF(0, 1) && !isF(0, -1)) P.add('fence', cx, 0, cz + .47, 0, 1);
    return;
  }
  const pm = M.placed && M.placed[o.id];
  if (pm && GEO[pm[0]]) {
    P.add(pm[0], cx, 0, cz, pm[3] || 0, pm[1] ? hfit(pm[0], pm[1]) : 1, { mul: pm[2] ? C(pm[2]) : null });
  } else if (o.id === 'scarecrow') {
    P.box(cx - .05, 0, cz - .05, cx + .05, 1.25, cz + .05, '#8a5a2b');
    P.box(cx - .45, .78, cz - .04, cx + .45, .86, cz + .04, '#8a5a2b');
    P.box(cx - .22, .52, cz - .14, cx + .22, .95, cz + .14, '#5d8fd6');
    P.box(cx - .3, .82, cz - .1, cx + .3, .92, cz + .1, '#5d8fd6');
    P.prim('_sph', cx, .95, cz, .34, .32, .32, '#e8c88a');
    P.prim('_cyl', cx, 1.2, cz, .62, .04, .62, '#c79a4a'); P.prim('_cone', cx, 1.22, cz, .32, .26, .32, '#c79a4a');
    P.box(cx - .09, 1.08, cz + .14, cx - .05, 1.12, cz + .17, '#2a2030'); P.box(cx + .05, 1.08, cz + .14, cx + .09, 1.12, cz + .17, '#2a2030');
  } else if (it.place === 'sprinkler') {
    const col = it.draw ? it.draw[1] : '#d9824b';
    P.prim('_cyl', cx, 0, cz, .34, .08, .34, '#6f7684'); P.prim('_cyl', cx, .08, cz, .12, .22, .12, '#9aa3b2');
    P.prim('_cyl', cx, .3, cz, .26, .07, .26, col); P.prim('_cone4', cx, .37, cz, .12, .1, .12, col, { yaw: .78 });
  } else if (o.id === 'beehouse') {
    P.box(cx - .07, 0, cz - .07, cx + .07, .35, cz + .07, '#8a5a2b');
    P.box(cx - .28, .35, cz - .25, cx + .28, .85, cz + .25, '#e0b46a'); P.box(cx - .34, .85, cz - .3, cx + .34, .93, cz + .3, '#a0663a');
    P.box(cx - .07, .5, cz + .25, cx + .07, .58, cz + .27, '#3a2414');
  } else {
    ex.sprites.push({ id: o.id, x: cx, y: .45, z: cz, s: .8, shadow: 1 });
  }
  if (it.place === 'lamp') { ex.glows.push({ x: cx, y: o.id === 'lamp' ? 1.55 : .45, z: cz, col: '#ffd27a', r: o.id === 'lamp' ? 1.6 : 1.1, night: 1 }); ex.lights.push({ x: cx, y: o.id === 'lamp' ? 1.5 : .6, z: cz, col: '#ffcf80', i: 2.2, d: 6, night: 1 }); }
  if (o.out || o.in) ex.bubbles.push({ x: cx, z: cz, h: 1.05, id: o.out ? o.out.id : null });
}

// ------------------------------------------------------------------ one chunk
// Everything is built once. Extra scenery that only High graphics shows (more grass tufts, bushes outside the map)
// goes into a separate "detail" geometry, so switching graphics just hides or shows it (no rebuild).
export function buildChunk(A, T, cx, cy) {
  const P = new Parts(), PD = new Parts(), ex = { glows: [], lights: [], sprites: [], bubbles: [] };
  const se = E.S.season, sn = PF.SEASONS[se].snow;
  const x0 = cx * CH, y0 = cy * CH, x1 = Math.min(T.W, x0 + CH), y1 = Math.min(T.H, y0 + CH);
  const tg = terrainGeo(T, x0, y0, x1, y1); if (tg) P.raw(tg);
  const flowersC = sn ? ['#ffffff'] : ['#ff6b81', '#ffd54f', '#ff9ec7', '#ffffff', '#b9a6ff'];
  for (let gy = y0; gy < y1; gy++) for (let gx = x0; gx < x1; gx++) {
    const X = gx - T.m, Z = gy - T.m, i = gy * T.W + gx, k = T.kind[i], ch = T.chs[i], v = h2(X, Z, 11);
    const inside = X >= 0 && Z >= 0 && X < A.w && Z < A.h;
    const c = inside ? A.cells[Z * A.w + X] : null;
    const bld = inside && A.bmap[Z * A.w + X];
    // ---- decorations from the map letters
    const dOut = inside ? 0 : Math.max(-X, X - A.w + 1, -Z, Z - A.h + 1);
    if (ch === 'Y' || (k === K.WOODS && v < (dOut <= 3 ? .55 : .32))) {
      const outside = !inside, beach = A.id === 'beach' || A.id === 'island';
      const vv = h2(X, Z, 2);
      let name, leaf = leafCol(se);
      if (beach && (inside || vv < .5)) name = pickV(['palm', 'palm2', 'palm3'], X, Z), leaf = C('#5dbb5a');
      else if ((A.id === 'forest' || outside) && vv < .55) { name = sn ? pickV(['snow-pine', 'snow-pine2', 'snow-pine3'], X, Z) : pickV(['pine', 'pine2', 'pine3'], X, Z); leaf = sn ? null : C(se === 0 ? '#5fae6a' : '#3f8f55'); }
      else { name = pickV(['oak', 'oak2', 'oak3'], X, Z); if (se === 2) { name += '-fall'; leaf = C(vv < .75 ? '#e58a3a' : '#e9b44c'); } }
      const s = ((outside ? 1 : .86) + h2(X, Z, 4) * .25) * .85;
      const ox = outside ? (h2(X, Z, 5) - .5) * .5 : 0, oz = outside ? (h2(X, Z, 6) - .5) * .5 : 0;
      P.add(name, X + .5 + ox, 0, Z + .5 + oz, h2(X, Z, 7) * 6.28, s, { leaf, sway: .3 });
      if (outside && v < .3) PD.add(pickV(['bush', 'bush2', 'bush3'], X, Z, 3), X + .2, 0, Z + .8, v * 9, .9, { leaf: leafCol(se), sway: .4 });
    } else if (ch === 't') {
      P.add(pickV(['bush', 'bush2', 'bush3'], X, Z), X + .5, 0, Z + .5, v * 6.28, 1.15, { leaf: sn ? C('#dfe9ef') : leafCol(se), sway: .4 });
      if (PF.SEASONS[se].blossom && !sn) for (let q = 0; q < 4; q++) P.prim('_sph', X + .25 + h2(X, Z, q) * .5, .45 + h2(X, Z, q + 5) * .25, Z + .25 + h2(X, Z, q + 9) * .5, .09, .09, .09, PF.SEASONS[se].blossom);
    } else if (ch === '*') {
      P.box(X + .06, 0, Z + .08, X + .94, .14, Z + .92, '#8a5a2b'); P.box(X + .12, .1, Z + .14, X + .88, .16, Z + .86, '#5a3a22');
      for (let q = 0; q < 6; q++) {
        const fx = X + .25 + (q % 3) * .25, fz = Z + .32 + (q > 2 ? .36 : 0);
        P.add(pickV(['flower-red2', 'flower-yellow2', 'flower-purple2'], X, Z, q), fx, .14, fz, q, .9, { mul: sn ? C('#ffffff') : null, sway: .8 });
      }
    } else if (ch === 'F') {
      P.add('fence', X + .5, 0, Z + .9, 0, 1);
    } else if (k === K.CLIFF && v < .18) {
      P.add(pickV(['rock-small', 'rock-small2'], X, Z), X + .5, HGT[K.CLIFF], Z + .5, v * 20, .5, rockOpt(se));
    } else if (k === K.WALL && v < .3 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => T.kind[(gy + dy) * T.W + gx + dx] === K.FLOOR)) {
      // rocky lumps along the cave walls
      const n = v < .15 ? 'rock-big' : 'rock-big2';
      P.add(n, X + .5, HGT[K.WALL] - .25, Z + .5, v * 40, fitScale(n, .9 + h2(X, Z, 3) * .4), rockOpt(se, T.th));
    } else if (k === K.WALL && v < .08) {
      const th = T.th;
      for (let q = 0; q < 3; q++) P.prim('_oct', X + .3 + q * .2, HGT[K.WALL], Z + .4 + h2(X, Z, q) * .3, .14, .3 + q * .05, .14, q % 2 ? th.slime : '#e0b3ff', { yaw: q });
    } else if (k === K.FLOOR && !c && v < .06) {
      P.add(pickV(['stone-small', 'stone-small2'], X, Z), X + .5, 0, Z + .5, v * 30, .45, { mul: mixC(T.th.wall, '#ffffff', .4) });
    }
    // grass tufts and flowers
    if ((k === K.GRASS || k === K.WOODS) && !bld && !(c && (c.s || c.o || c.p)) && ch !== 'Y' && ch !== 't' && ch !== '*') {
      const fl = ch === ',';
      if (!sn && (fl || v > .9)) {
        const n = pickV(['grass', 'grass3'], X, Z, 1);
        (fl || v > .935 ? P : PD).add(n, X + .25 + h2(X, Z, 12) * .5, 0, Z + .25 + h2(X, Z, 13) * .5, v * 30, .42 + (v - .9) * 2.5, { leaf: leafCol(se, '#c9b25a'), sway: 1 });
      }
      if (fl && !sn) for (let q = 0; q < 2; q++) P.add(pickV(['flower-red', 'flower-yellow', 'flower-purple', 'flower-red2', 'flower-yellow2'], X, Z, q + 3), X + .2 + h2(X, Z, q + 14) * .6, 0, Z + .2 + h2(X, Z, q + 16) * .6, q * 2 + v, .75, { sway: 1 });
      if (fl && sn) P.prim('_sph', X + .5, 0, Z + .5, .3, .1, .3, '#ffffff');
    }
    if (k === K.ROAD) {     // cobbles
      for (let q = 0; q < 4; q++) {
        const ox = (q % 2) * .5 + ((Z % 2) ? .25 : 0), oz = (q >> 1) * .5, w2 = .46;
        const x0c = X + ox + .02, z0c = Z + oz + .02, x1c = Math.min(X + 1, x0c + w2) - .02;
        if (x1c - x0c < .1) continue;
        P.box(x0c, 0, z0c, x1c, .035 + h2(X, Z, q + 70) * .025, z0c + w2 - .02, mixC(sn ? '#f2efea' : '#e2d9c8', sn ? '#dcd6cc' : '#cbc1ae', h2(X, Z, q + 80)));
      }
      if ((Z % 2)) P.box(X + .02, 0, Z + .02, X + .25, .04, Z + .48, mixC(sn ? '#f2efea' : '#e2d9c8', '#cbc1ae', v));
    }
    if (k === K.SAND && !c && v < .04) P.add('stone-small', X + .5, 0, Z + .5, v * 50, .3, { mul: C('#fff1e6') });
    if (k === K.WATER && !A.mine && A.id !== 'beach' && A.id !== 'island' && v < .05 && inside && ch === '~') P.add(v < .025 ? 'lily' : 'lily2', X + .5, -.13, Z + .5, v * 80, 1);
    // bridges and docks
    if (ch === 'b' || ch === 'f' || ch === '%') {
      const fixed = ch !== '%' || E.S.unlocked.island;
      const horiz = ch === '%' || (ch === 'b' && !(isWaterCh(VT(A, X, Z - 1)) && isWaterCh(VT(A, X, Z + 1)) && !isWaterCh(VT(A, X - 1, Z))) && (VT(A, X - 1, Z) === 'b' || VT(A, X + 1, Z) === 'b' || !isWaterCh(VT(A, X - 1, Z))));
      for (let q = 0; q < 4; q++) {
        if (!fixed && h2(X, Z, q + 60) < .55) continue;
        const col = q % 2 ? '#b07a45' : '#a06c3a';
        if (horiz) P.box(X + q * .25 + .01, -.02, Z, X + q * .25 + .24, .06, Z + 1, col, { yaw: fixed ? 0 : (h2(X, Z, q) - .5) * .3 });
        else P.box(X, -.02, Z + q * .25 + .01, X + 1, .06, Z + q * .25 + .24, col, { yaw: fixed ? 0 : (h2(X, Z, q) - .5) * .3 });
      }
      if (fixed) for (const [dx, dz] of [[.06, .06], [.94, .06], [.06, .94], [.94, .94]]) if (h2(X, Z, dx * 10 + dz) < .5 || ch === 'f') P.box(X + dx - .05, -.45, Z + dz - .05, X + dx + .05, .22, Z + dz + .05, '#7a4f2a');
    }
    if (!c) continue;
    // ---- cells: paths, soil, crops, objects
    if (c.p) {
      if (c.p === 'woodpath') for (let q = 0; q < 3; q++) P.box(X + .06, 0, Z + .07 + q * .3, X + .94, .05, Z + .33 + q * .3, q % 2 ? '#b98450' : '#a8743f');
      else for (let q = 0; q < 4; q++) { const ox = (q % 2) * .45, oz = (q >> 1) * .45; P.box(X + .06 + ox, 0, Z + .06 + oz, X + .49 + ox, .05, Z + .49 + oz, mixC('#c6c2b8', '#9e9a90', h2(X, Z, q))); }
    }
    if (c.s) {
      const wet = !!c.w;
      P.box(X + .04, 0, Z + .04, X + .96, .06, Z + .96, wet ? '#5b3a22' : '#9a6a40');
      for (let q = 0; q < 3; q++) P.box(X + .1, .06, Z + .14 + q * .27, X + .9, .09, Z + .26 + q * .27, wet ? '#4b2f1b' : '#8a5c35');
      if (c.f) for (let q = 0; q < 4; q++) P.box(X + .2 + h2(X, Z, q) * .6, .09, Z + .2 + h2(X, Z, q + 4) * .6, X + .25 + h2(X, Z, q) * .6, .11, Z + .25 + h2(X, Z, q + 4) * .6, '#c5e1a5');
    }
    if (c.c) addCrop(P, c.c, X, Z, ex, se);
    if (c.o) addObj(P, c.o, X, Z, A, ex, se, sn);
  }
  return { g: mergeParts(P), gd: mergeParts(PD), ex };
}

// a signature of everything drawn in a chunk, to know when to rebuild it
export function chunkKey(A, T, cx, cy) {
  const x0 = cx * CH - T.m, y0 = cy * CH - T.m;
  let s = '';
  for (let y = y0; y < y0 + CH; y++) {
    if (y < 0 || y >= A.h) continue;
    for (let x = x0; x < x0 + CH; x++) {
      if (x < 0 || x >= A.w) continue;
      const c = A.cells[y * A.w + x]; if (!c) { s += '.'; continue; }
      s += (c.s ? 's' : '') + (c.w ? 'w' : '') + (c.f ? 'f' : '') + (c.p ? c.p[0] : '');
      if (c.c) s += 'c' + c.c.id + cropStage(c.c);
      if (c.o) { const o = c.o; s += 'o' + o.t + (o.v || '') + (o.g != null ? o.g : '') + (o.id || '') + (o.drop || '') + (o.out ? 'O' : '') + (o.in ? 'I' : ''); }
      s += ';';
    }
  }
  return s;
}

// ================================================================== BUILDINGS
const WY = 1.6;      // wall height (kit walls are 1 unit, stretched)
function walls(P, b, o) {
  // o: { wood, plaster, door: col, windows: bool, back: bool }
  const x0 = b.x, z0 = b.y, w = b.w, d = o.depth || b.h, zb = z0 + (b.h - d);
  const W_ = o.wood ? 'wwall' : 'wall', DOOR = o.wood ? 'wwall-door' : 'wall-door', WIN = o.wood ? (o.glass ? 'wwall-glass' : 'wwall-win') : (o.glass ? 'wall-glass' : 'wall-win');
  const opt = { plaster: o.plaster ? C(o.plaster) : null };
  const doorX = b.T.door != null ? b.T.door : -1;
  const wins = [];
  for (let i = 0; i < w; i++) {     // front (+z) and back (-z)
    const front = i === doorX ? (o.doorPiece || DOOR) : (o.windows !== false && (i % 2 === (doorX % 2 === 0 ? 1 : 0)) && i > 0 && i < w - 1 ? WIN : W_);
    P.add(front, x0 + i + .5, 0, zb + d - .5, -Math.PI / 2, [1, WY, 1], opt);
    if (front === WIN) wins.push([x0 + i + .5, zb + d + .03, 0]);
    P.add(o.windows !== false && i % 3 === 1 ? WIN : W_, x0 + i + .5, 0, zb + .5, Math.PI / 2, [1, WY, 1], opt);
  }
  for (let j = 0; j < d; j++) {     // sides
    const win = o.windows !== false && d > 2 && j === Math.floor(d / 2);
    P.add(win ? WIN : W_, x0 + w - .5, 0, zb + j + .5, 0, [1, WY, 1], opt);
    P.add(win ? WIN : W_, x0 + .5, 0, zb + j + .5, Math.PI, [1, WY, 1], opt);
    if (win) { wins.push([x0 + w + .03, zb + j + .5, 1]); wins.push([x0 - .03, zb + j + .5, 1]); }
  }
  // floor inside (so the roof gap never shows the grass)
  P.box(x0 + .1, 0, zb + .1, x0 + w - .1, .02, zb + d - .1, '#7a5a3c');
  return wins;
}
function gableRoof(P, b, col, o = {}) {
  const x0 = b.x - .18, x1 = b.x + b.w + .18, d = o.depth || b.h, zb = b.y + (b.h - d), z0 = zb - .22, z1 = zb + d + .22, zc = (zb + zb + d) / 2;
  const rh = o.h || Math.min(1.45, d * .32 + .2), y0 = WY, half = (z1 - z0) / 2;
  const ang = Math.atan2(rh, d / 2), L = Math.hypot(half, half * Math.tan(ang)), th = .12;
  const c = C(col), dark = c.clone().multiplyScalar(.72);
  const eaveY = y0 - (half - d / 2) * Math.tan(ang);
  // two sloped slabs (boxes rotated around x)
  for (const s of [-1, 1]) {
    const mz = zc + s * half / 2, my = eaveY + (rh + (half - d / 2) * Math.tan(ang)) / 2;
    // shingle rows: alternating shades along the slope
    const rows = Math.max(3, Math.round(L / .42));
    for (let q = 0; q < rows; q++) {
      const f0 = (q + .5) / rows - .5, cy2 = my + Math.sin(ang) * f0 * L * -1, cz2 = mz + s * Math.cos(ang) * f0 * L;
      const sh = c.clone().multiplyScalar(q % 2 ? .9 : 1.04);
      P.add('_box', (x0 + x1) / 2, cy2 - th / 2 + (q % 2) * .015, cz2, 0, [x1 - x0, th, L / rows + .03], { mul: sh, pitch: s * ang });
    }
    // a darker strip along the eave
    P.add('_box', (x0 + x1) / 2, eaveY - .05, zc + s * (half - .05), 0, [x1 - x0, .1, .12], { mul: dark });
    if (o.snow) P.add('_box', (x0 + x1) / 2, my + .02, mz, 0, [x1 - x0 - .1, .07, L * .92], { mul: C('#ffffff'), pitch: s * ang });
  }
  P.add('_box', (x0 + x1) / 2, y0 + rh - .02, zc, 0, [x1 - x0 + .05, .12, .18], { mul: dark });
  // gable triangles in the wall colour
  const tri = (x, flip) => {
    const g = new THREE.BufferGeometry();
    const pts = [x, y0, zb + .02, x, y0, zb + d - .02, x, y0 + rh, zc];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(flip ? [pts[3], pts[4], pts[5], pts[0], pts[1], pts[2], pts[6], pts[7], pts[8]] : pts), 3));
    g.computeVertexNormals();
    const cc = C(o.gable || '#f1e4cc'), u = new Uint8Array(9); for (let k = 0; k < 3; k++) { u[k * 3] = cc.r * 255; u[k * 3 + 1] = cc.g * 255; u[k * 3 + 2] = cc.b * 255; }
    g.setAttribute('color', new THREE.BufferAttribute(u, 3, true)); g.setIndex([0, 1, 2]); g.computeBoundingBox();
    P.raw(g);
  };
  tri(b.x + .1, true); tri(b.x + b.w - .1, false);
  return y0 + rh;
}
function signSprite(emoji, x, y, z, s = .7) {
  const mat = spriteMat('sign:' + emoji, () => cachedTex('sign:' + emoji, 128, 128, (g) => {
    g.fillStyle = '#6b4426'; g.beginPath(); g.arc(64, 64, 58, 0, 6.29); g.fill();
    g.fillStyle = '#f6e3bd'; g.beginPath(); g.arc(64, 64, 50, 0, 6.29); g.fill();
    g.drawImage(PF.SP.emoji(emoji, 64), 64 - 40, 64 - 40, 80, 80);
  }));
  const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.set(s, s, 1); return sp;
}

// returns { key, mesh, glass, ex }
export function buildingKey(b) {
  const S = E.S, w = S.season === 3 ? 'w' : '';
  switch (b.type) {
    case 'farmhouse': return 'h' + S.built.house + w;
    case 'coop': case 'barn': return (S.built[b.type] ? 'b' : 's') + w;
    case 'greenhouse': return (S.built.greenhouse ? 'b' : 'r') + w;
    case 'fountain': return PF.BUNDLES.every(x => S.bundles[x.id].done) ? 'on' : 'off';
    case 'board': return 'n' + Math.min(3, S.requests.length);
    case 'lantern': { const B = PF.BUNDLES[b.n]; return B && S.bundles[B.id].done ? 'on' : 'off'; }
    case 'treasure': return S.unlocked.islandChest ? 'open' : 'closed';
    case 'brokenbridge': return S.unlocked.island ? 'fixed' : 'broken';
    default: return w;
  }
}
export function buildBuilding(A, b) {
  const P = new Parts(), ex = { glows: [], lights: [], sprites: [], windows: [], glass: null };
  const S = E.S, snow = S.season === 3, key = buildingKey(b);
  const cx = b.x + b.w / 2, front = b.y + b.h;
  const winLights = (wins, col = '#ffcf7a') => wins.forEach(([x, z, side]) => ex.windows.push({ x, y: WY * .55, z, side }));
  const doorLight = () => ex.lights.push({ x: b.x + (b.T.door != null ? b.T.door : b.w / 2) + .5, y: 1.4, z: front + .6, col: '#ffc070', i: 1.6, d: 5, night: 1 });
  switch (b.type) {
    case 'farmhouse': {
      const lvl = S.built.house || 1;
      winLights(walls(P, b, { plaster: lvl >= 2 ? '#f6ead2' : '#efe0c4' }));
      const top = gableRoof(P, b, lvl >= 3 ? '#4f7fbf' : lvl >= 2 ? '#c9583f' : '#b9643f', { snow });
      P.add('chimney', b.x + b.w - 1.4, top - 1.0, b.y + 1.3, 0, [1.2, 1.3, 1.2]);
      // porch with steps and flower boxes
      P.box(b.x + b.T.door - .3, 0, front, b.x + b.T.door + 1.3, .12, front + .45, '#a8743f');
      P.box(b.x + .7, .45, front + .02, b.x + 1.8, .62, front + .25, '#8a5a2b');
      for (let q = 0; q < 4; q++) P.prim('_sph', b.x + .85 + q * .27, .6, front + .14, .16, .16, .16, snow ? '#ffffff' : ['#ff6b81', '#ffd54f', '#ff9ec7', '#ffffff'][q]);
      if (lvl >= 2) P.add('bench', b.x + b.w - 1.4, 0, front + .35, Math.PI, .9);
      doorLight(); break;
    }
    case 'shop': {
      winLights(walls(P, b, { plaster: b.wall || '#f4e6cc' }));
      gableRoof(P, b, b.roof || '#c9773c', { snow, gable: b.wall });
      // striped awning over the front
      const dx = b.x + b.T.door + .5;
      for (let q = 0; q < 6; q++) P.add('_box', dx - 1.25 + q * .5 + .25, WY * .82, front + .35, 0, [.5, .06, .8], { mul: C(q % 2 ? '#ffffff' : (b.roof || '#c9773c')), pitch: .35 });
      ex.sprites.push(signSprite(b.sign || '🛒', dx, WY * 1.15, front + .25, .8));
      if (b.shop === 'seeds') { P.add('crate-open', b.x + 1, 0, front + .5, 0, 1); P.add('pot', b.x + b.w - 1, 0, front + .45, 0, 1); }
      if (b.shop === 'forge') { P.add('anvil', b.x + 1, 0, front + .5, 0, .9); P.add('barrel', b.x + b.w - 1, 0, front + .45, 0, .9); }
      if (b.shop === 'carpenter') { P.add('log-stack', b.x + 1, 0, front + .45, 0, .8); P.add('workbench', b.x + b.w - 1, 0, front + .45, 0, .9); }
      if (b.shop === 'ranch') { P.add('cart', b.x + 1, 0, front + .6, Math.PI / 2, .9); P.add('bucket', b.x + b.w - 1, 0, front + .45, 0, 1); }
      doorLight(); break;
    }
    case 'hall': {
      winLights(walls(P, b, { plaster: '#e6e1d8', glass: true }));
      gableRoof(P, b, '#4a6fa5', { snow, gable: '#e6e1d8', h: 2 });
      P.add('banner-red', b.x + 1.5, .3, front - .45, -Math.PI / 2, [1, 1.3, 1]); P.add('banner-green', b.x + b.w - 1.5, .3, front - .45, -Math.PI / 2, [1, 1.3, 1]);
      for (const px of [b.x + b.T.door - .6, b.x + b.T.door + 1.6]) P.prim('_cyl', px, 0, front + .35, .22, WY + .1, .22, '#f0ece4');
      P.box(b.x + b.T.door - .9, WY + .05, front - .1, b.x + b.T.door + 1.9, WY + .2, front + .6, '#d9d2c4');
      ex.sprites.push(signSprite('🏛️', b.x + b.T.door + .5, WY + .7, front + .3, .9));
      doorLight(); break;
    }
    case 'cottage': {
      winLights(walls(P, b, { plaster: '#f3e7d3' }));
      gableRoof(P, b, b.roof || '#ff8fab', { snow });
      P.add('chimney', b.x + 1.3, WY + .2, b.y + 1.2, 0, [1.1, 1.2, 1.1]);
      P.add(snow ? 'bush3' : 'bush', b.x + .6, 0, front + .4, 0, .8, { leaf: leafCol(S.season) });
      doorLight(); break;
    }
    case 'shack': {
      winLights(walls(P, b, { wood: true }));
      gableRoof(P, b, '#3fa7a0', { snow, gable: '#b98450' });
      P.add('barrel', b.x + .7, 0, front + .4, 0, .8); P.add('fish-big', b.x + b.w - 1, .6, front + .1, Math.PI / 2, .8);
      ex.sprites.push(signSprite('🎣', b.x + b.T.door + .5, WY * 1.15, front + .25, .75));
      doorLight(); break;
    }
    case 'coop': case 'barn': {
      if (S.built[b.type]) {
        winLights(walls(P, b, { wood: true, doorPiece: b.type === 'barn' ? 'wwall-cross' : null }));
        gableRoof(P, b, b.type === 'barn' ? '#c0392b' : '#d35f3f', { snow, gable: '#b25a3a', h: b.type === 'barn' ? 1.9 : 1.4 });
        if (b.type === 'barn') { P.box(b.x + b.T.door + .05, .02, front + .01, b.x + b.T.door + .95, WY * .85, front + .05, '#7a3b26'); P.box(b.x + b.T.door + .05, .3, front + .05, b.x + b.T.door + .95, .38, front + .07, '#f4ead8', { yaw: .78 }); }
        P.add('hedge', b.x + b.w + .1, 0, front - .5, 0, [1, 1, 1], { leaf: leafCol(S.season) });
        doorLight();
      } else {
        for (const [px, pz] of [[0, 0], [b.w, 0], [0, b.h], [b.w, b.h]]) P.box(b.x + px - .08, 0, b.y + pz - .08, b.x + px + .08, 1.1, b.y + pz + .08, '#b07a45');
        P.box(b.x, .9, b.y - .05, b.x + b.w, .98, b.y + .05, '#c99a62'); P.box(b.x, .9, front - .05, b.x + b.w, .98, front + .05, '#c99a62');
        P.add('wood-pile', b.x + 1.5, 0, b.y + 1.6, .4, 1.2); P.add('log-stack', b.x + b.w - 1.5, 0, b.y + 1.5, 0, .9);
        P.add('signpost', b.x + b.T.door + .5, 0, front - .3, 0, .9);
        ex.sprites.push(signSprite(b.type === 'coop' ? '🐔' : '🐄', b.x + b.T.door + .5, 1.4, front - .2, .55));
      }
      break;
    }
    case 'greenhouse': {
      const built = S.built.greenhouse, fr = '#f4f1ea';
      if (built) {
        const g = new Parts();
        for (let i = 0; i <= b.w; i++) { P.box(b.x + i - .05, 0, b.y - .05, b.x + i + .05, 1.5, b.y + .05, fr); P.box(b.x + i - .05, 0, front - .05, b.x + i + .05, 1.5, front + .05, fr); }
        for (let j = 0; j <= b.h; j++) { P.box(b.x - .05, 0, b.y + j - .05, b.x + .05, 1.5, b.y + j + .05, fr); P.box(b.x + b.w - .05, 0, b.y + j - .05, b.x + b.w + .05, 1.5, b.y + j + .05, fr); }
        P.box(b.x, 1.5, b.y - .05, b.x + b.w, 1.58, b.y + .05, fr); P.box(b.x, 1.5, front - .05, b.x + b.w, 1.58, front + .05, fr);
        P.box(b.x - .05, 1.5, b.y, b.x + .05, 1.58, front, fr); P.box(b.x + b.w - .05, 1.5, b.y, b.x + b.w + .05, 1.58, front, fr);
        P.box(b.x + 1, 0, b.y + 1, b.x + b.w - 1, .025, front - 1, '#8a6748');
        // glass: back + sides + low front panels (the door gap stays open)
        g.box(b.x, 0, b.y - .02, b.x + b.w, 1.5, b.y + .02, '#ffffff');
        g.box(b.x - .02, 0, b.y, b.x + .02, 1.5, front, '#ffffff'); g.box(b.x + b.w - .02, 0, b.y, b.x + b.w + .02, 1.5, front, '#ffffff');
        for (let i = 0; i < b.w; i++) if (i !== b.T.door) g.box(b.x + i, 0, front - .02, b.x + i + 1, 1.5, front + .02, '#ffffff');
        g.box(b.x, 1.56, b.y, b.x + b.w, 1.6, front, '#ffffff');
        ex.glass = mergeParts(g);
      } else {
        // an old, broken greenhouse: a low stone footing, weathered wooden posts and a few sagging rails
        const st = '#c9c0b0', wd = '#9a7350', wd2 = '#7d5b3d';
        P.box(b.x - .12, 0, b.y - .12, b.x + b.w + .12, .14, b.y + .12, st); P.box(b.x - .12, 0, b.y - .12, b.x + .12, .14, front + .12, st);
        P.box(b.x + b.w - .12, 0, b.y - .12, b.x + b.w + .12, .14, front + .12, st);
        P.box(b.x - .12, 0, front - .12, b.x + b.T.door - .2, .14, front + .12, st); P.box(b.x + b.T.door + 1.2, 0, front - .12, b.x + b.w + .12, .14, front + .12, st);
        const hs = [];
        for (let i = 0; i <= b.w; i += 3) { const hh = .55 + h2(i, b.y) * .75; hs.push(hh); P.box(b.x + i - .08, .1, b.y - .08, b.x + i + .08, .1 + hh, b.y + .08, i % 2 ? wd : wd2, { roll: (h2(i, 9) - .5) * .25 }); }
        for (let k = 0; k + 1 < hs.length; k++) if (h2(k, 4) < .7) { const y = Math.min(hs[k], hs[k + 1]) * .7 + .1; P.box(b.x + k * 3, y - .05, b.y - .05, b.x + k * 3 + 3, y + .05, b.y + .05, wd, { roll: (h2(k, 5) - .5) * .18 }); }
        for (let j = 3; j <= b.h; j += 3) { P.box(b.x - .08, .1, b.y + j - .08, b.x + .08, .5 + h2(b.x, j) * .6, b.y + j + .08, wd2); P.box(b.x + b.w - .08, .1, b.y + j - .08, b.x + b.w + .08, .5 + h2(j, b.x) * .6, b.y + j + .08, wd); }
        for (let q = 0; q < 7; q++) P.add(q % 2 ? 'weeds' : 'weeds2', b.x + 1 + h2(q, 3) * (b.w - 2), 0, b.y + 1 + h2(q, 7) * (b.h - 2), q, .8, { leaf: leafCol(S.season, '#a9a04a'), sway: .8 });
        P.add('crate', b.x + 2, 0, b.y + b.h - 1.5, .3, .8);
        ex.sprites.push(signSprite('🪴', b.x + b.w / 2, 1.1, front - .3, .55));
      }
      break;
    }
    case 'cave': {
      for (let q = 0; q < 7; q++) {
        const n = q % 2 ? 'rock-big' : 'rock-big2';
        P.add(n, b.x + .4 + (q / 6) * (b.w - .8), 0, b.y + .8 + h2(q, 1) * .7, q * 1.3, fitScale(n, 1.7 + h2(q, 2) * .7) * (q === 3 ? 1.3 : 1));
      }
      P.add('cliff', b.x + 2, 0, b.y + 1.2, 0, [3.6, 1.7, 1.6], { mul: C('#c8b49a') });
      P.box(b.x + b.T.door - .45, 0, front - 1.2, b.x + b.T.door + .45, 1.05, front - .55, '#0e0b14');
      P.box(b.x + b.T.door - .55, 1.0, front - .6, b.x + b.T.door + .55, 1.1, front - .5, '#7a5230');
      P.box(b.x + b.T.door - .55, 0, front - .6, b.x + b.T.door - .45, 1.05, front - .5, '#7a5230'); P.box(b.x + b.T.door + .45, 0, front - .6, b.x + b.T.door + .55, 1.05, front - .5, '#7a5230');
      ex.sprites.push(signSprite('⛏️', b.x + b.T.door + .5, 1.45, front - .4, .55));
      ex.glows.push({ x: b.x + b.T.door + .5, y: .5, z: front - .9, col: '#ffb45a', r: .9, a: .35 });
      break;
    }
    case 'fountain': {
      const on = key === 'on';
      P.add('fountain', cx, 0, b.y + b.h / 2, 0, [1.7, 1.2, 1.35]);
      P.add('fountain-mid', cx, 0, b.y + b.h / 2, 0, [1.4, 1.2, 1.4]);
      ex.water = { x: cx, z: b.y + b.h / 2, rx: 1.45, rz: 1.15, y: .42 };
      if (on) { ex.glows.push({ x: cx, y: 1.2, z: b.y + b.h / 2, col: '#9fe8ff', r: 2.2, a: .6 }); ex.spray = { x: cx, y: 1.0, z: b.y + b.h / 2 }; }
      break;
    }
    case 'board': {
      P.box(b.x + .15, 0, b.y + .45, b.x + .27, 1.35, b.y + .57, '#7a4f2a'); P.box(b.x + 1.73, 0, b.y + .45, b.x + 1.85, 1.35, b.y + .57, '#7a4f2a');
      P.box(b.x + .1, .55, b.y + .5, b.x + 1.9, 1.3, b.y + .6, '#b98450');
      P.add('_box', b.x + 1, 1.32, b.y + .55, 0, [2.1, .08, .45], { mul: C('#8a4f2a') });
      const n = +key.slice(1);
      for (let q = 0; q < n; q++) P.box(b.x + .3 + q * .5, .7 + (q % 2) * .1, b.y + .6, b.x + .7 + q * .5, 1.12 + (q % 2) * .1, b.y + .63, '#fffdf2');
      ex.sprites.push(signSprite('📋', b.x + 1, 1.75, b.y + .6, .5));
      break;
    }
    case 'lantern': {
      const on = key === 'on';
      P.add('lantern', b.x + .5, 0, b.y + .5, 0, .95, { mul: on ? null : C('#9a9aa4') });
      if (on) { ex.glows.push({ x: b.x + .5, y: 1.62, z: b.y + .5, col: '#ffd86b', r: 1.9, a: .95 }); ex.lights.push({ x: b.x + .5, y: 1.7, z: b.y + .5, col: '#ffd27a', i: 2.6, d: 7 }); }
      else ex.sprites.push({ emoji: '🏮', x: b.x + .5, y: 2.05, z: b.y + .5, s: .4, fade: 1 });
      break;
    }
    case 'bin': {
      P.box(b.x + .1, 0, b.y + .15, b.x + b.w - .1, .62, b.y + .9, '#a8743f');
      for (let q = 0; q < 3; q++) P.box(b.x + .08, .12 + q * .2, b.y + .9, b.x + b.w - .08, .2 + q * .2, b.y + .93, '#8a5a2b');
      P.add('_box', b.x + b.w / 2, .62, b.y + .4, 0, [b.w - .1, .08, .9], { mul: C('#7a4f2a'), pitch: -.5 });
      ex.sprites.push(signSprite('📦', b.x + b.w / 2, 1.25, b.y + .7, .45));
      break;
    }
    case 'mailbox': {
      P.box(b.x + .45, 0, b.y + .45, b.x + .55, .8, b.y + .55, '#7a4f2a');
      P.box(b.x + .28, .8, b.y + .3, b.x + .72, 1.08, b.y + .72, '#4f7fbf'); P.box(b.x + .7, .9, b.y + .45, b.x + .74, 1.2, b.y + .5, '#e8434f');
      break;
    }
    case 'treasure': {
      P.add('chest', b.x + .5, 0, b.y + .5, 0, 1);
      if (key === 'closed') ex.glows.push({ x: b.x + .5, y: .6, z: b.y + .5, col: '#ffd86b', r: 1.4, a: .8 });
      break;
    }
    case 'brokenbridge': {
      for (const [px, pz] of [[0, 0], [0, b.h], [b.w, 0], [b.w, b.h]]) P.box(b.x + px - .07, -.4, b.y + pz - .07, b.x + px + .07, .7, b.y + pz + .07, '#7a4f2a');
      if (key === 'fixed') { P.box(b.x, .5, b.y - .03, b.x + b.w, .56, b.y + .03, '#c99a62'); P.box(b.x, .5, b.y + b.h - .03, b.x + b.w, .56, b.y + b.h + .03, '#c99a62'); }
      break;
    }
  }
  const g = mergeParts(P);
  return { key, g, ex };
}
