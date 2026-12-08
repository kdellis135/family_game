/*
 * Rainbow Rally: the fancy karts and the in-car cockpit (used by world3d.js).
 *
 *   - shiny paint (gloss / metallic / matte / pearl) with a reflection map, racing stripes and a
 *     number roundel, all drawn by the body's shader, so a kart is still one draw call
 *   - a driver with a helmet in the player's colour (open rides) or a roof badge (closed rides),
 *     the player's emoji on the back of the helmet / on the roof
 *   - spoilers and wheel styles from the garage
 *   - one "lights" mesh per kart: head lights, brake lights, neon underglow, headlight beams
 *   - the cockpit for the in-car camera: hood, dashboard, steering wheel with gloves, speedometer
 *
 * Kart models face +X (front), Y is up; a kart is ~44 long.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const D = window.RACE_DATA;
const col = hex => new THREE.Color(hex);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TAU = Math.PI * 2;

let ctx = null;   // { renderer, assets, Q, textures }
export function setup(c) { ctx = c; }

// ------------------------------------------------------------------ garage looks
export const LOOK_DEFAULT = { finish: 'gloss', stripe: 'twin', spoiler: 'none', wheels: 'classic' };
export function cleanLook(l) {
  const o = {};
  for (const k in LOOK_DEFAULT) o[k] = l && (D.looks[k] || []).some(x => x.id === l[k]) ? l[k] : LOOK_DEFAULT[k];
  return o;
}
export const lookKey = l => { l = cleanLook(l); return [l.finish, l.stripe, l.spoiler, l.wheels].join('.'); };
const FINISH = {
  gloss:    { rough: .32, metal: .05, coat: 1,  pearl: 0, shin: 90,  spec: 0x4a4a4a },
  metallic: { rough: .3,  metal: .6,  coat: .7, pearl: 0, shin: 120, spec: 0x8a8a8a },
  matte:    { rough: .8,  metal: 0,   coat: 0,  pearl: 0, shin: 6,   spec: 0x101010 },
  pearl:    { rough: .26, metal: .15, coat: 1,  pearl: 1, shin: 100, spec: 0x6a5a7a },
};
const STRIPES = ['none', 'twin', 'wide', 'bolt', 'checker'];
const WHEEL = {
  classic: { rim: null,      rough: .45, metal: .25 },
  chrome:  { rim: '#dfe5ef', rough: .12, metal: 1 },
  gold:    { rim: '#ffc63d', rough: .22, metal: 1 },
  color:   { rim: 'player',  rough: .3,  metal: .45 },
};

// ------------------------------------------------------------------ model facts (computed once per model)
const infoCache = new Map();
export function modelInfo(model) {
  if (infoCache.has(model)) return infoCache.get(model);
  const g = ctx.assets.karts[model].geometry, P = g.attributes.position, pm = g.attributes._paint;
  g.computeBoundingBox();
  const bb = g.boundingBox.clone(), pb = new THREE.Box3(), v = new THREE.Vector3();
  let roofX = 0, roofN = 0, rearTop = bb.min.y + 4;
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    if (pm && pm.getX(i) > 0) pb.expandByPoint(v);
    if (v.y > bb.max.y - 1.2) { roofX += v.x; roofN++; }
    if (v.x < bb.min.x + 8 && Math.abs(v.z) < 8) rearTop = Math.max(rearTop, v.y);
  }
  if (pb.isEmpty()) pb.copy(bb);
  const halfW = Math.max(-bb.min.z, bb.max.z);
  const info = { bb, pb, halfW, roofX: roofX / Math.max(1, roofN), roofY: bb.max.y, rearTop: Math.min(rearTop, bb.max.y),
    lampY: clamp(bb.min.y + (pb.max.y - bb.min.y) * .55, 5, 12) };
  infoCache.set(model, info);
  return info;
}

// ------------------------------------------------------------------ geometry helpers
const plain = (a, n) => { const out = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k); return new THREE.BufferAttribute(out, n); };
// a primitive with flat colour + paint flag, placed with a matrix, ready to merge with a kart body
function part(geo, hex, paint, m) {
  const g = geo.index ? geo : geo.setIndex([...Array(geo.attributes.position.count).keys()]);
  g.deleteAttribute('uv'); if (g.attributes.uv1) g.deleteAttribute('uv1');
  if (m) g.applyMatrix4(m);
  const n = g.attributes.position.count, c = col(hex), arr = new Float32Array(n * 3), pa = new Float32Array(n);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; pa[i] = paint; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.setAttribute('paintMask', new THREE.BufferAttribute(pa, 1));
  return g;
}
const M = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function spoilerParts(info, kind, pc) {
  const x = info.bb.min.x + 3.5, y = info.rearTop, w = info.halfW * 2, dark = '#2a2e45', out = [];
  if (kind === 'lip') out.push(part(box(4, 1.1, w * .86), pc, 1, M(x + 1, y + .7, 0, 0, 0, .28)));
  else if (kind === 'wing') {
    [-1, 1].forEach(s => out.push(part(box(1.2, 6.5, 1.2), dark, 0, M(x + .5, y + 3, s * info.halfW * .45))));
    out.push(part(box(6.5, 1.1, w * 1.02), pc, 1, M(x, y + 6.6, 0, 0, 0, .12)));
    [-1, 1].forEach(s => out.push(part(box(7, 4, .7), pc, 1, M(x, y + 6.2, s * w * .51))));
  } else if (kind === 'fins') {
    [-1, 1].forEach(s => out.push(part(box(9, 7, .9), pc, 1, M(x + 2, y + 2.6, s * info.halfW * .62, 0, 0, .55))));
    [-1, 1].forEach(s => out.push(part(new THREE.CylinderGeometry(1.6, 2, 3, 10), dark, 0, M(x - 1.5, y + .2, s * info.halfW * .3, 0, 0, Math.PI / 2))));
  }
  return out;
}
// a little driver: body, arms, gloves, steering wheel and a shiny helmet in the player's colour
function driverParts(seat, pc) {
  const [sx, sy, sc = 1] = seat, S = new THREE.Matrix4().makeTranslation(sx, sy, 0).multiply(new THREE.Matrix4().makeScale(sc, sc, sc));
  const jersey = '#' + col(pc).lerp(col('#1f2440'), .45).getHexString(), out = [];
  const add = (geo, hex, paint, m) => out.push(part(geo, hex, paint, S.clone().multiply(m)));
  add(new THREE.CapsuleGeometry(3.1, 3.6, 3, 10), jersey, 0, M(-1.2, 4.6, 0, 0, 0, .28));
  add(new THREE.SphereGeometry(3.7, 14, 10), pc, 1, M(-2, 11.2, 0));
  add(box(2.2, 2.3, 5.6), '#1b2036', 0, M(1, 11.5, 0, 0, 0, -.1));
  add(new THREE.CylinderGeometry(1.6, 1.8, 1.4, 10), '#1b2036', 0, M(-1.6, 7.8, 0));
  [-1, 1].forEach(s => {
    add(new THREE.CapsuleGeometry(1.1, 5.2, 2, 8), jersey, 0, M(2.2, 6.6, s * 3.1, 0, 0, -Math.PI / 2 + .35));
    add(new THREE.SphereGeometry(1.45, 10, 8), '#ffffff', 0, M(5.6, 7.6, s * 2.6));
  });
  add(new THREE.TorusGeometry(2.8, .55, 6, 16), '#22263a', 0, M(6.4, 7.6, 0, 0, Math.PI / 2, .35));
  return out;
}

// the kart body (+ spoiler + driver), with the paint in the player's colour and a paint flag for the shader
const bodyCache = new Map();
function bodyGeometry(veh, color, look) {
  const key = veh.id + '|' + color + '|' + look.spoiler;
  if (bodyCache.has(key)) return bodyCache.get(key);
  const model = veh.model, src = ctx.assets.karts[model].geometry, info = modelInfo(model);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', plain(src.attributes.position, 3)); g.setAttribute('normal', plain(src.attributes.normal, 3)); g.setIndex(Array.from(src.index.array));
  const p = src.attributes._paint, c = src.attributes.color, n = c.count, arr = new Float32Array(n * 3), pa = new Float32Array(n);
  const pc = col(color);
  for (let i = 0; i < n; i++) {
    const s = p ? p.getX(i) : 0;
    if (s > 0) { arr[i * 3] = Math.min(1, pc.r * s); arr[i * 3 + 1] = Math.min(1, pc.g * s); arr[i * 3 + 2] = Math.min(1, pc.b * s); pa[i] = 1; }
    else {
      // dark trim (wings, bumpers, seats) gets a hint of the player's colour so karts read from behind too
      const r = c.getX(i), gg = c.getY(i), b = c.getZ(i), mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      const k = (mx < .4 && mx - mn < mx * .5) ? .5 : 0, tl = Math.max(.12, mx * 1.3);
      arr[i * 3] = r + (pc.r * tl - r) * k; arr[i * 3 + 1] = gg + (pc.g * tl - gg) * k; arr[i * 3 + 2] = b + (pc.b * tl - b) * k;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.setAttribute('paintMask', new THREE.BufferAttribute(pa, 1));
  const parts = [g, ...spoilerParts(info, look.spoiler, color), ...(veh.seat ? driverParts(veh.seat, color) : [])];
  const out = parts.length > 1 ? mergeGeometries(parts) : g;
  out.computeBoundingSphere();
  bodyCache.set(key, out);
  return out;
}

// wheels: the light parts (rims) are flagged so they can be chrome, gold or the player's colour
const wheelCache = new Map();
function wheelGeometry(src, style, color) {
  const key = src.uuid + '|' + style + '|' + (style === 'color' ? color : '');
  if (wheelCache.has(key)) return wheelCache.get(key);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', plain(src.attributes.position, 3)); g.setAttribute('normal', plain(src.attributes.normal, 3));
  if (src.index) g.setIndex(Array.from(src.index.array));
  const c = src.attributes.color, n = c.count, arr = new Float32Array(n * 3), pa = new Float32Array(n);
  const W = WHEEL[style] || WHEEL.classic, rimC = W.rim ? col(W.rim === 'player' ? color : W.rim) : null;
  for (let i = 0; i < n; i++) {
    const r = c.getX(i), gg = c.getY(i), b = c.getZ(i), mx = Math.max(r, gg, b);
    const rim = mx > .22;
    pa[i] = rim ? 1 : 0;
    const o = rim && rimC ? rimC : { r, g: gg, b };
    arr[i * 3] = o.r; arr[i * 3 + 1] = o.g; arr[i * 3 + 2] = o.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.setAttribute('paintMask', new THREE.BufferAttribute(pa, 1));
  g.computeBoundingSphere();
  wheelCache.set(key, g);
  return g;
}

// ------------------------------------------------------------------ materials
const VERT_HEAD = 'attribute float paintMask;\nvarying float vPaint;\nvarying vec3 vOP;\nvarying vec3 vON;\n';
const VERT_BODY = '#include <begin_vertex>\n vPaint = paintMask; vOP = position; vON = normal;';
// paint effects: stripes and number on the body, shininess only on the paint, pearl shimmer
const FRAG_HEAD = `uniform float uStripe; uniform vec3 uStripeCol; uniform sampler2D uDecal; uniform vec4 uNum; uniform vec4 uPaint; uniform float uBolt; uniform float uTrimRough;
varying float vPaint; varying vec3 vOP; varying vec3 vON;
`;
const FRAG_COLOR = `#include <color_fragment>
  float pk = step(0.5, vPaint);
  if (pk > 0.0) {
    vec3 oN = normalize(vON);
    float top = smoothstep(.3, .6, oN.y), az = abs(vOP.z), s = 0.0;
    if (uStripe > .5 && uStripe < 1.5) s = top * step(1.3, az) * step(az, 3.3);
    else if (uStripe > 1.5 && uStripe < 2.5) s = top * step(az, 3.4);
    else if (uStripe > 2.5 && uStripe < 3.5) {
      float zig = abs(fract(vOP.x / 9.0) - .5) * 4.0 - 1.0;
      s = smoothstep(.45, .75, abs(oN.z)) * (1.0 - step(.95, abs(vOP.y - uBolt - zig * 1.7)));
    } else if (uStripe > 3.5) {
      vec2 cc = floor(vOP.xz / 2.6);
      s = top * step(az, 6.5) * mod(cc.x + cc.y, 2.0);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, uStripeCol, s);
    float side = smoothstep(.6, .85, abs(oN.z));
    vec2 duv = vec2((vOP.x - uNum.x) * sign(vOP.z), vOP.y - uNum.y) / (2.0 * uNum.z) + .5;
    if (side > 0.0 && duv.x > 0.0 && duv.x < 1.0 && duv.y > 0.0 && duv.y < 1.0) {
      vec4 dc = texture2D(uDecal, vec2(duv.x * .5, duv.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb, dc.a * side * uNum.w);
    }
  }`;
const FRAG_ROUGH = '#include <roughnessmap_fragment>\n roughnessFactor = mix(uTrimRough, uPaint.x, pk);';
const FRAG_METAL = '#include <metalnessmap_fragment>\n metalnessFactor = mix(0.0, uPaint.y, pk);';
const FRAG_PEARL = `#include <normal_fragment_maps>
  { float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0) * uPaint.z * pk;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.7, .9, 1.25) + vec3(.16, .08, .22), fr); }`;
const FRAG_COAT = '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= pk * uPaint.w;\n#endif';
function patchPaint(m, U) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader.replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH).replace('#include <metalnessmap_fragment>', FRAG_METAL)
      .replace('#include <normal_fragment_maps>', FRAG_PEARL).replace('#include <lights_physical_fragment>', FRAG_COAT);
  };
  m.customProgramCacheKey = () => 'rr-paint';
  return m;
}
function litMaterial(q, o, env) {
  if (q.paint === 'physical') return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: o.rough, metalness: o.metal, clearcoat: o.coat || 0, clearcoatRoughness: .07, envMap: env, envMapIntensity: .65 });
  if (q.paint === 'standard') return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough, metalness: o.metal, envMap: env, envMapIntensity: .75 });
  return new THREE.MeshPhongMaterial({ vertexColors: true, shininess: o.shin || 40, specular: o.spec || 0x333333 });
}
function bodyMaterial(look, color, decal, info, env, numPos) {
  const q = ctx.Q(), F = FINISH[look.finish] || FINISH.gloss;
  const m = litMaterial(q, F, env);
  const lum = col(color).getHSL({}).l;
  const pb = info.pb;
  const nx = numPos ? numPos[0] : (pb.min.x + pb.max.x) / 2, ny = numPos ? numPos[1] : (pb.min.y + pb.max.y) / 2 + .5;
  const nr = numPos ? numPos[2] : clamp((pb.max.y - pb.min.y) * .36, 2.6, 4.6);
  const U = {
    uStripe: { value: Math.max(0, STRIPES.indexOf(look.stripe)) }, uStripeCol: { value: col(lum > .62 ? '#262a4a' : '#fff7ea') },
    uDecal: { value: decal }, uNum: { value: new THREE.Vector4(nx, ny, nr, 1) },
    uPaint: { value: new THREE.Vector4(F.rough, F.metal, F.pearl, F.coat) }, uBolt: { value: (pb.min.y + pb.max.y) / 2 }, uTrimRough: { value: .62 },
  };
  return patchPaint(m, U);
}
const wheelMats = new Map();
function wheelMaterial(style, env) {
  const q = ctx.Q(), key = q.paint + style + (env ? env.uuid : '');
  if (wheelMats.has(key)) return wheelMats.get(key);
  const W = WHEEL[style] || WHEEL.classic;
  const m = litMaterial(q, { rough: W.rough, metal: W.metal, shin: W.metal > .5 ? 140 : 30, spec: W.metal > .5 ? 0xaaaaaa : 0x222222 }, env);
  patchPaint(m, { uStripe: { value: 0 }, uStripeCol: { value: new THREE.Color() }, uDecal: { value: ctx.textures.glow }, uNum: { value: new THREE.Vector4(0, 0, 1, 0) },
    uPaint: { value: new THREE.Vector4(W.rough, W.metal, 0, 0) }, uBolt: { value: 0 }, uTrimRough: { value: .9 } });
  wheelMats.set(key, m);
  return m;
}
export function resetMaterials() { wheelMats.forEach(m => m.dispose()); wheelMats.clear(); }

// number roundel (left half) + emoji badge (right half), one small texture per kart
function decalTexture(num, color, avatar) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const disc = (x, r) => { g.beginPath(); g.arc(x, 64, r, 0, TAU); };
  disc(64, 60); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 9; g.strokeStyle = color; disc(64, 55); g.stroke();
  g.font = '900 70px "Unbounded", "Arial Black", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#1b1f38'; g.strokeText(String(num), 64, 68); g.fillStyle = color; g.fillText(String(num), 64, 68);
  disc(192, 62); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 10; g.strokeStyle = color; disc(192, 56); g.stroke();
  g.font = '74px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; g.fillStyle = '#000';
  g.fillText(avatar || '⭐', 192, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function badgeGeometry(size) {
  const g = new THREE.PlaneGeometry(size, size), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, .5 + uv.getX(i) * .5);
  return g;
}

// ------------------------------------------------------------------ lights: head lights, brake lights, underglow, beams (one mesh)
const fxGeoCache = new Map();
function fxGeometry(model, night) {
  const key = model + (night ? '|n' : '');
  if (fxGeoCache.has(key)) return fxGeoCache.get(key);
  const I = modelInfo(model), bb = I.bb, pos = [], uv = [], kind = [], idx = [];
  const quad = (pts, k) => { const b = pos.length / 3; pts.forEach(p => pos.push(...p)); uv.push(0, 0, 1, 0, 1, 1, 0, 1); kind.push(k, k, k, k); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const flat = (cx, cz, w, d, y, k) => quad([[cx - w / 2, y, cz + d / 2], [cx + w / 2, y, cz + d / 2], [cx + w / 2, y, cz - d / 2], [cx - w / 2, y, cz - d / 2]], k);
  const upright = (x, y, z, s, k) => quad([[x, y - s / 2, z - s / 2], [x, y - s / 2, z + s / 2], [x, y + s / 2, z + s / 2], [x, y + s / 2, z - s / 2]], k);
  flat((bb.min.x + bb.max.x) / 2, 0, bb.max.x - bb.min.x + 22, I.halfW * 2 + 26, 2.5, 2);
  [-1, 1].forEach(s => { upright(bb.max.x + .4, I.lampY, s * I.halfW * .55, 7, 0); upright(bb.min.x - .4, I.lampY, s * I.halfW * .55, 7, 1); });
  if (night) flat(bb.max.x + 80, 0, 150, 90, 2.7, 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1)); g.setIndex(idx); g.computeBoundingSphere();
  fxGeoCache.set(key, g);
  return g;
}
function fxMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: ctx.textures.glow }, uGlow: { value: col(color) }, uI: { value: new THREE.Vector4(.6, .35, .8, 0) }, uFog: { value: new THREE.Vector2(1e5, 2e5) } },
    vertexShader: `attribute float kind; varying vec2 vUv; varying float vK; varying float vD;
      void main(){
        vUv = uv; vK = kind;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        if (kind > 1.5) wp.y = position.y;   // underglow + headlight beam stay flat on the road while the body rolls and bounces
        vec4 mv = viewMatrix * wp; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 uGlow; uniform vec4 uI; uniform vec2 uFog; varying vec2 vUv; varying float vK; varying float vD;
      void main(){
        float a = texture2D(map, vUv).a; vec3 c; float k;
        if (vK < .5) { c = vec3(1.0, .92, .72); k = uI.x; }
        else if (vK < 1.5) { c = vec3(1.0, .1, .06); k = uI.y; }
        else if (vK < 2.5) { c = uGlow; k = uI.z; a *= a; }
        else { c = vec3(1.0, .93, .75); k = uI.w; a *= .7; }
        gl_FragColor = vec4(c * k * (1.0 - smoothstep(uFog.x, uFog.y, vD)), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

// ------------------------------------------------------------------ a whole kart
// veh: a vehicles entry; o: { number, avatar, env, night, fog: [near, far] }
export function makeKart(veh, color, look, o = {}) {
  look = cleanLook(look);
  color = /^#[0-9a-f]{6}$/i.test(color) ? color : '#8c97b0';
  const model = ctx.assets.karts[veh.model] ? veh.model : 'racer';
  if (model !== veh.model) veh = { ...veh, model, seat: null };
  const info = modelInfo(model);
  const root = new THREE.Group(), pivot = new THREE.Group();
  root.add(pivot);
  const decal = decalTexture(o.number || 1, color, o.avatar);
  const bodyMat = bodyMaterial(look, color, decal, info, o.env, veh.number);
  const body = new THREE.Mesh(bodyGeometry(veh, color, look), bodyMat);
  body.castShadow = !!o.castShadow;
  pivot.add(body);
  const wheels = [], wMat = wheelMaterial(look.wheels, o.env);
  ctx.assets.karts[model].children.forEach(w => {
    const m = new THREE.Mesh(wheelGeometry(w.geometry, look.wheels, color), wMat);
    m.position.copy(w.position); m.rotation.order = 'YZX';
    m.userData.front = w.position.x > 0; m.userData.mat = wMat;
    m.castShadow = !!o.castShadow;
    pivot.add(m); wheels.push(m);
  });
  // emoji badge: on the back of the helmet, or on the roof
  const badgeMat = new THREE.MeshBasicMaterial({ map: decal, transparent: true, alphaTest: .05 });
  let badge;
  if (veh.seat) {
    const [sx, sy, sc = 1] = veh.seat;
    badge = new THREE.Mesh(badgeGeometry(4.6 * sc), badgeMat);
    badge.position.set(sx - (2 + 3.75) * sc, sy + 11.4 * sc, 0); badge.rotation.y = -Math.PI / 2;
  } else {
    const gg = badgeGeometry(Math.min(11, info.halfW * 1.2)); gg.rotateX(-Math.PI / 2); gg.rotateY(-Math.PI / 2);
    badge = new THREE.Mesh(gg, badgeMat);
    badge.position.set(info.roofX, info.roofY + .35, 0);
  }
  pivot.add(badge);
  // lights + underglow
  const fxMat = fxMaterial(color);
  if (o.fog) fxMat.uniforms.uFog.value.set(o.fog[0], o.fog[1]);
  const fx = new THREE.Mesh(fxGeometry(model, !!o.night), fxMat);
  fx.renderOrder = 3;
  pivot.add(fx);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ctx.textures.blob, transparent: true, depthWrite: false, opacity: .9 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .9; shadow.scale.set(info.bb.max.x - info.bb.min.x + 20, info.halfW * 2 + 18, 1); shadow.renderOrder = 1;
  root.add(shadow);
  const k = { root, pivot, body, wheels, shadow, badge, fx, fxMat, info, model, veh, color, look, spin: 0, sq: 0, sqV: 0, brake: 0, night: !!o.night };
  body.userData.mat = bodyMat;
  k.dispose = () => { bodyMat.dispose(); decal.dispose(); badgeMat.dispose(); fxMat.dispose(); shadow.geometry.dispose(); shadow.material.dispose(); };
  return k;
}

// ------------------------------------------------------------------ reflections: a small generated "sky + softbox" room
export function makeEnv(colors) {
  const q = ctx.Q(); if (!q.env) return null;
  const C = colors || {};
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: col(C.sky || '#8ab4ff') }, hor: { value: col(C.haze || '#eef3ff') }, bot: { value: col(C.ground || '#4a5070') }, night: { value: C.stars ? 1 : 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform float night; varying vec3 vD;
      void main(){
        float y = vD.y;
        vec3 c = y > 0.0 ? mix(hor, top, smoothstep(0.0, .6, y)) : mix(hor * .8, bot * .7, smoothstep(0.0, .25, -y));
        // two soft "studio lights" and a bright horizon band make the paint sparkle
        c += vec3(1.0, .97, .9) * 2.6 * smoothstep(.93, .985, dot(vD, normalize(vec3(-.4, .75, .5))));
        c += vec3(.9, .95, 1.0) * 1.6 * smoothstep(.9, .975, dot(vD, normalize(vec3(.6, .5, -.6))));
        c += hor * .5 * (1.0 - smoothstep(0.0, .12, abs(y - .04)));
        c *= mix(1.0, .55, night);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  const pm = new THREE.PMREMGenerator(ctx.renderer);
  const rt = pm.fromScene(scene, 0, .1, 100, { size: q.env });
  pm.dispose(); mat.dispose(); scene.children[0].geometry.dispose();
  return rt.texture;
}

// ------------------------------------------------------------------ the cockpit (in-car view), drawn in camera space on top of the world
export function makeCockpit(color, avatar, env) {
  const q = ctx.Q(), g = new THREE.Group();
  const paint = litMaterial(q, { rough: .3, metal: .1, coat: 1, shin: 90, spec: 0x555555 }, env);
  paint.vertexColors = false; paint.color = col(color);
  const dark = new THREE.MeshLambertMaterial({ color: '#232842' }), darker = new THREE.MeshLambertMaterial({ color: '#171a2e' });
  const glove = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const jersey = new THREE.MeshLambertMaterial({ color: col(color).lerp(col('#1f2440'), .45) });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; };
  // hood: a long wedge in the player's paint, narrower and lower at the nose, with a stripe
  const hg = new THREE.BoxGeometry(30, 2.4, 56, 1, 1, 3), hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) { const z = hp.getZ(i), t = (z + 28) / 56; hp.setX(i, hp.getX(i) * (.55 + .45 * t)); hp.setY(i, hp.getY(i) - 3.2 * (1 - t)); }
  hg.computeVertexNormals();
  add(hg, paint, 0, -13, -54);
  const sg = new THREE.BoxGeometry(4, .4, 56, 1, 1, 3), sp = sg.attributes.position;
  for (let i = 0; i < sp.count; i++) { const t = (sp.getZ(i) + 28) / 56; sp.setY(i, sp.getY(i) - 3.2 * (1 - t)); }
  add(sg, new THREE.MeshLambertMaterial({ color: '#fff7ea' }), 0, -11.65, -54);
  // dashboard with a coloured trim
  add(new THREE.BoxGeometry(80, 8, 10), dark, 0, -14.6, -25, -.1);
  add(new THREE.BoxGeometry(80, 1.3, 1.2), paint, 0, -10.9, -30.2, -.1);
  // three little buttons, so the dashboard isn't just a plain slab
  ['#ff5a6e', '#ffd84d', '#3ee08b'].forEach((c, i) => add(new THREE.SphereGeometry(.42, 10, 8), new THREE.MeshBasicMaterial({ color: c }), -9 - i * 1.5, -13.2, -19.9));
  // speedometer + boost gauge (a canvas, redrawn a few times a second)
  const gc = document.createElement('canvas'); gc.width = 256; gc.height = 160;
  const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
  const gauge = add(new THREE.PlaneGeometry(10, 6.25), new THREE.MeshBasicMaterial({ map: gt, transparent: true }), 13.5, -6.4, -23.6, -.28, -.2);
  add(new THREE.BoxGeometry(11, 7.2, 1), darker, 13.5, -6.55, -24.2, -.28, -.2);
  // bobble-head buddy with the player's emoji
  const decal = decalTexture(1, color, avatar);
  const bob = add(badgeGeometry(4.6), new THREE.MeshBasicMaterial({ map: decal, transparent: true, alphaTest: .05 }), -14.5, -6.6, -24);
  add(new THREE.CylinderGeometry(.22, .22, 2.6, 5), darker, -14.5, -9.1, -24);
  // steering wheel with gloves
  const wheel = new THREE.Group(); wheel.position.set(0, -11.4, -18); wheel.rotation.x = -.45; g.add(wheel);
  add(new THREE.TorusGeometry(4.4, .7, 8, 28), darker, 0, 0, 0, 0, 0, 0, wheel);
  add(new THREE.BoxGeometry(8.2, .8, .6), dark, 0, 0, 0, 0, 0, 0, wheel);
  add(new THREE.BoxGeometry(.8, 4.2, .6), dark, 0, -2.1, 0, 0, 0, 0, wheel);
  add(new THREE.CylinderGeometry(1.6, 1.6, .9, 16), paint, 0, 0, .2, Math.PI / 2, 0, 0, wheel);
  add(badgeGeometry(2.5), new THREE.MeshBasicMaterial({ map: decal, transparent: true, alphaTest: .05 }), 0, 0, .7, 0, 0, 0, wheel);
  // gloves hold the wheel; the arms come up from below the screen and follow the gloves (see poseArms)
  const armGeo = new THREE.CapsuleGeometry(1.15, 1, 2, 8);
  const arms = [-1, 1].map(s => {
    const a = s < 0 ? Math.PI * .82 : Math.PI * .18, x = Math.cos(a) * 4.4, y = Math.sin(a) * 4.4;
    const gl = add(new THREE.SphereGeometry(1.35, 12, 10), glove, x, y, .5, 0, 0, 0, wheel); gl.scale.set(1.05, 1.2, 1);
    add(new THREE.CylinderGeometry(1.1, 1.2, 1.1, 10), paint, x + s * .3, y - 1.25, .9, .5, 0, s * .4, wheel);
    const arm = add(armGeo, jersey, 0, 0, 0);
    return { arm, cuff: new THREE.Vector3(x + s * .5, y - 1.9, 1.1), shoulder: new THREE.Vector3(s * 10, -21, 1) };
  });
  // bubble shield: a soft blue tint around you
  const shield = add(new THREE.SphereGeometry(60, 16, 12), new THREE.MeshBasicMaterial({ color: '#6fd0ff', transparent: true, opacity: .13, side: THREE.BackSide, depthWrite: false }), 0, 0, 0);
  shield.visible = false;
  const rig = { group: g, wheel, arms, gauge, gc, gt, bob, bobBase: bob.position.y, shield, decal, lastDraw: -1, key: '', bobY: 0, bobV: 0, mats: [paint, dark, darker, glove, jersey] };
  rig.dispose = () => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); gt.dispose(); decal.dispose(); };
  return rig;
}
// point each arm from its shoulder (below the screen) to its glove on the wheel
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function poseArms(rig) {
  rig.wheel.updateMatrix();
  rig.arms.forEach(A => {
    _a.copy(A.cuff).applyMatrix4(rig.wheel.matrix);
    _b.subVectors(_a, A.shoulder);
    const len = _b.length();
    A.arm.position.copy(A.shoulder).addScaledVector(_b, .5);
    A.arm.quaternion.setFromUnitVectors(_up, _b.divideScalar(len));
    A.arm.scale.set(1, (len - 1.2) / 3.3, 1);
  });
}
export function drawGauge(rig, speed, boost, driftHot, drifting, maxSpeed) {
  const g = rig.gc.getContext('2d'), W = 256, H = 160;
  const kmh = Math.round(Math.abs(speed) / 4), key = kmh + '|' + boost + '|' + driftHot + '|' + drifting;
  if (key === rig.key) return; rig.key = key;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#10142a'; g.beginPath(); g.roundRect ? g.roundRect(4, 4, W - 8, H - 8, 22) : g.rect(4, 4, W - 8, H - 8); g.fill();
  const cx = 86, cy = 84, R = 62, a0 = Math.PI * .8, a1 = Math.PI * 2.2, f = clamp(Math.abs(speed) / (maxSpeed * 1.5), 0, 1);
  g.lineCap = 'round'; g.lineWidth = 12; g.strokeStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
  const gr = g.createLinearGradient(cx - R, 0, cx + R, 0); gr.addColorStop(0, '#3ee08b'); gr.addColorStop(.6, '#ffd84d'); gr.addColorStop(1, '#ff5a3d');
  g.strokeStyle = gr; g.beginPath(); g.arc(cx, cy, R, a0, a0 + (a1 - a0) * f); g.stroke();
  const na = a0 + (a1 - a0) * f; g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(na) * (R - 14), cy + Math.sin(na) * (R - 14)); g.stroke();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, 7, 0, TAU); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 34px "Unbounded", "Arial Black", sans-serif'; g.fillText(String(kmh), cx, cy + 40);
  g.font = '700 14px "Rubik", Arial, sans-serif'; g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText('km/h', cx, cy + 64);
  const pill = (y, txt, on, c) => {
    g.fillStyle = on ? c : 'rgba(255,255,255,.1)'; g.beginPath(); g.roundRect ? g.roundRect(170, y, 74, 30, 15) : g.rect(170, y, 74, 30); g.fill();
    g.fillStyle = on ? '#10142a' : 'rgba(255,255,255,.4)'; g.font = '800 14px "Rubik", Arial, sans-serif'; g.fillText(txt, 207, y + 16);
  };
  pill(30, 'BOOST', boost, '#ff9a1f');
  pill(72, 'DRIFT', drifting || driftHot, driftHot ? '#ff9a1f' : '#4fc3ff');
  rig.gt.needsUpdate = true;
}
