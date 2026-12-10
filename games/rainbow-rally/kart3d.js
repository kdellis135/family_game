/*
 * Rainbow Rally: the cars on screen and the in-car cockpit (used by world3d.js). The car shapes
 * themselves are built in cars3d.js.
 *
 *   - one physically based material per car for the body and the wheels: clear-coat paint in the
 *     player's colour (gloss / metallic / matte / pearl), racing stripes, a door number, the player's
 *     emoji on the roof, and lamps, grilles, number plates and panel gaps drawn by the shader
 *   - tinted glass that reflects the sky (one shared material)
 *   - two levels of detail: close cars get the detailed model, far ones a lighter one
 *   - one "lights" mesh per car: head light / brake light glows, neon underglow, headlight beams
 *   - the cockpit for the in-car camera: the car's own bonnet, a dashboard with real gauges (speed +
 *     boost), a steering wheel that turns, slim A-pillars, the roof edge and mirrors
 *
 * Cars face +X (front), Y is up; a car is ~44 long.
 */
import * as THREE from 'three';
import * as CARS from './cars3d.js';

const D = window.RACE_DATA;
const col = hex => new THREE.Color(hex);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

let ctx = null;   // { renderer, Q, textures }
export function setup(c) { ctx = c; }

// ------------------------------------------------------------------ garage looks
export const LOOK_DEFAULT = { finish: 'gloss', stripe: 'twin', spoiler: 'none', wheels: 'classic' };
export function cleanLook(l) {
  const o = {};
  for (const k in LOOK_DEFAULT) o[k] = l && (D.looks[k] || []).some(x => x.id === l[k]) ? l[k] : LOOK_DEFAULT[k];
  return o;
}
export const lookKey = l => { l = cleanLook(l); return [l.finish, l.stripe, l.spoiler, l.wheels].join('.'); };
// [roughness, metalness, pearl, clear coat]
const FINISH = {
  gloss:    [.3, .02, 0, 1],
  metallic: [.36, .6, 0, .85],
  matte:    [.66, 0, 0, 0],
  pearl:    [.26, .2, 1, 1],
};
const STRIPES = ['none', 'twin', 'wide', 'bolt', 'checker'];
export const carId = veh => CARS.CARS[veh.car || veh.model] ? (veh.car || veh.model) : CARS.CAR_IDS[0];
export const infoOf = veh => CARS.carInfo(carId(veh));

// ------------------------------------------------------------------ the car shader
// lamp & panel regions per car, as uniform arrays (see cars3d.js CARS.*.regions)
const NREG = 12;
const REG_KIND = { head: 1, tail: 2, grille: 3, vent: 4, plate: 5, amber: 6, chrome: 7, louvre: 8, round: 9, drl: 10, seam: 11, fog: 12 };
const regCache = new Map();
function regionsOf(id) {
  if (regCache.has(id)) return regCache.get(id);
  const A = [], B = [], C = [];
  const list = CARS.CARS[id].regions || [];
  for (let i = 0; i < NREG; i++) {
    const r = list[i];
    if (!r) { A.push(new THREE.Vector4(0, 0, 0, 0)); B.push(new THREE.Vector4(1, 1, 1, 2)); C.push(new THREE.Vector4()); continue; }
    const [kind, c, rad, p = 2, slant = 0] = r;
    A.push(new THREE.Vector4(c[0], c[1], c[2], REG_KIND[kind] || 0)); B.push(new THREE.Vector4(rad[0], rad[1], rad[2], p || 2)); C.push(new THREE.Vector4(slant, 0, 0, 0));
  }
  const out = { A, B, C };
  regCache.set(id, out);
  return out;
}
const VERT_HEAD = 'attribute vec3 pbr;\nvarying vec3 vPbr;\nvarying vec3 vOP;\nvarying vec3 vON;\n';
const VERT_BODY = '#include <begin_vertex>\n vPbr = pbr; vOP = position; vON = normal;';
const FRAG_HEAD = `#define NREG ${NREG}
uniform vec3 uCol; uniform vec4 uPaint; uniform float uStripe; uniform vec3 uStripeCol; uniform sampler2D uDecal;
uniform vec4 uNum; uniform vec4 uRoof; uniform vec4 uLamp; uniform float uBolt;
uniform vec4 uRA[NREG]; uniform vec4 uRB[NREG]; uniform vec4 uRC[NREG];
varying vec3 vPbr; varying vec3 vOP; varying vec3 vON;
float gRough; float gMetal; float gCoat; vec3 gEmis;
`;
const FRAG_COLOR = `#include <color_fragment>
  gRough = vPbr.x; gMetal = vPbr.y; gCoat = 0.0; gEmis = vec3(0.0);
  float kind = vPbr.z;
  bool isPaint = kind > .5 && kind < 1.5, isTint = kind > 3.5 && kind < 4.5;
  if (isPaint || isTint) { diffuseColor.rgb *= uCol; gRough = uPaint.x; gMetal = uPaint.y; gCoat = uPaint.w; }
  if (isPaint) {
    vec3 oN = normalize(vON);
    float top = smoothstep(.35, .65, oN.y), az = abs(vOP.z), s = 0.0;
    if (uStripe > .5 && uStripe < 1.5) s = top * step(1.0, az) * step(az, 2.5);
    else if (uStripe > 1.5 && uStripe < 2.5) s = top * step(az, 2.9);
    else if (uStripe > 2.5 && uStripe < 3.5) {
      float zig = abs(fract(vOP.x / 8.0) - .5) * 4.0 - 1.0;
      s = smoothstep(.5, .8, abs(oN.z)) * (1.0 - step(.62, abs(vOP.y - uBolt - zig * 1.2)));
    } else if (uStripe > 3.5) {
      vec2 cc = floor(vOP.xz / 2.2);
      s = top * step(az, 5.5) * step(-8.0, vOP.x) * mod(cc.x + cc.y, 2.0);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, uStripeCol, s);
    // the number on the doors
    float side = smoothstep(.62, .85, abs(oN.z));
    vec2 duv = vec2((vOP.x - uNum.x) * sign(vOP.z), vOP.y - uNum.y) / (2.0 * uNum.z) + .5;
    if (side > 0.0 && uNum.w > 0.0 && duv.x > 0.0 && duv.x < 1.0 && duv.y > 0.0 && duv.y < 1.0) {
      vec4 dc = texture2D(uDecal, vec2(duv.x * .5, duv.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb, dc.a * side);
    }
    // the player's emoji on the roof
    vec2 ruv = vec2(vOP.z, vOP.x - uRoof.x) / (2.0 * uRoof.z) + .5;
    if (uRoof.w > 0.0 && oN.y > .7 && vOP.y > uRoof.y && ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
      vec4 dc = texture2D(uDecal, vec2(.5 + ruv.x * .5, ruv.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb, dc.a);
    }
    // lamps, grilles, plates, panel gaps
    vec3 q = vec3(vOP.x, vOP.y, abs(vOP.z));
    for (int i = 0; i < NREG; i++) {
      vec4 A = uRA[i]; if (A.w < .5) break;
      vec4 B = uRB[i];
      vec3 d = q - A.xyz; d.y -= uRC[i].x * d.x; d /= B.xyz;
      vec3 ad = abs(d);
      if (A.w > 10.5 && A.w < 11.5) {   // panel gap: a thin dark line round a box
        if (max(ad.x, max(ad.y, ad.z)) < 1.0) {
          vec2 e = (1.0 - ad.xy) * B.xy;
          float ln = 1.0 - smoothstep(.035, .09, min(e.x, e.y));
          diffuseColor.rgb *= 1.0 - .8 * ln; gCoat *= 1.0 - ln;
        }
        continue;
      }
      float f = pow(ad.x, B.w) + pow(ad.y, B.w) + pow(ad.z, B.w);
      float aa = fwidth(f) + 1e-4;
      float m = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, f);
      if (m <= 0.0) continue;
      float u = abs(oN.x) > abs(oN.z) ? d.z : d.x, v = d.y;
      vec3 c = vec3(.02); float r = .4, mt = 0.0, co = 1.0; vec3 em = vec3(0.0);
      float k = A.w;
      float uw = abs(oN.x) > abs(oN.z) ? B.z : B.x;   // world size across the lamp face
      if (k < 1.5) {          // head lamp: smoked housing, an LED strip along the top, two projectors
        c = mix(vec3(.02, .025, .035), vec3(.35, .38, .42), (1.0 - smoothstep(.1, .8, f)) * .5); r = .1; mt = .9;
        float drl = smoothstep(.3, .5, v) * (1.0 - smoothstep(.7, .9, f));
        vec2 pw = vec2((abs(u) - .45) * uw, (v + .15) * B.y);
        float proj = 1.0 - smoothstep(.2, .3, length(pw));
        float bez = 1.0 - smoothstep(.3, .42, length(pw));
        c = mix(c, vec3(.75, .78, .82), bez * (1.0 - proj)); mt = mix(mt, 1.0, bez);
        c = mix(c, vec3(.92, .95, 1.0), proj);
        em = vec3(.95, .97, 1.0) * (drl * uLamp.x * 2.2 + proj * (uLamp.w + .3));
      } else if (k < 2.5) {   // tail lamp: dark red glass, a bright outline and LED bars
        c = vec3(.22, .0, .015); r = .12;
        float ring = smoothstep(.45, .6, f) * (1.0 - smoothstep(.78, .92, f));
        float bars = step(.55, fract(v * 1.6 + .25)) * (1.0 - smoothstep(.4, .5, f));
        em = vec3(1.0, .05, .03) * uLamp.y * (.15 + 1.1 * ring + .5 * bars);
      } else if (k < 3.5) {   // grille: honeycomb mesh with a frame
        vec2 g = vec2(vOP.z * 1.5 + .5 * floor(vOP.y * 1.7), vOP.y * 1.7);
        float hole = step(.2, fract(g.x)) * step(.22, fract(g.y));
        c = mix(vec3(.12, .13, .15), vec3(.008), hole); r = .45; mt = .5 * (1.0 - hole);
        float fr = smoothstep(.72, .8, f); c = mix(c, vec3(.03), fr); r = mix(r, .25, fr);
      } else if (k < 4.5) {   // air intake / vent
        c = mix(vec3(.004), vec3(.04), smoothstep(.75, .85, f)); r = .55; co = .3;
      } else if (k < 5.5) {   // number plate
        c = vec3(.9, .9, .85); r = .5; co = .2;
        float txt = step(.45, fract(u * 3.2 + .25)) * step(abs(v), .32) * step(abs(u), .7);
        c = mix(c, vec3(.04, .05, .09), max(txt, smoothstep(.8, .85, f)));
      } else if (k < 6.5) {   // amber indicator
        c = vec3(.55, .25, .02); r = .15; em = vec3(1.0, .45, .05) * uLamp.z;
      } else if (k < 7.5) {   // chrome
        c = vec3(.95); r = .05; mt = 1.0;
      } else if (k < 8.5) {   // louvres
        c = mix(vec3(.006), vec3(.07), step(.55, fract(vOP.x * 1.1))); r = .4; mt = .4;
      } else if (k < 9.5) {   // round head lamp in a chrome ring
        float ring = smoothstep(.62, .7, f);
        c = mix(vec3(.75, .78, .8), vec3(.97), ring); r = mix(.05, .04, ring); mt = mix(.3, 1.0, ring);
        em = vec3(1.0, .95, .85) * (1.0 - ring) * (uLamp.x * .5 + uLamp.w * 1.2) * (1.0 - .5 * f);
      } else if (k < 10.5) {  // LED strip (white at the front, red at the back)
        bool back = A.x < 0.0;
        c = back ? vec3(.3, .0, .02) : vec3(.9, .92, .95); r = .1;
        em = back ? vec3(1.0, .06, .04) * uLamp.y * 1.2 : vec3(1.0, .97, .92) * uLamp.x * 1.6;
      } else {                // fog lamp
        c = vec3(.9, .88, .8); r = .08; em = vec3(1.0, .93, .75) * (uLamp.x * .6 + uLamp.w * .8);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, c, m); gRough = mix(gRough, r, m); gMetal = mix(gMetal, mt, m); gCoat = mix(gCoat, co, m); gEmis += em * m;
    }
  } else if (kind > 1.5 && kind < 2.5) gEmis = vec3(1.0, .97, .9) * (uLamp.x * .12 + uLamp.w);
  else if (kind > 2.5 && kind < 3.5) gEmis = vec3(1.0, .06, .04) * uLamp.y;
  else if (kind > 4.5) gEmis = vec3(1.0, .45, .05) * uLamp.z;`;
const FRAG_ROUGH = '#include <roughnessmap_fragment>\n roughnessFactor = gRough;';
const FRAG_METAL = '#include <metalnessmap_fragment>\n metalnessFactor = gMetal;';
const FRAG_PEARL = `#include <normal_fragment_maps>
  if (vPbr.z > .5 && vPbr.z < 1.5) { float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0) * uPaint.z;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.7, .9, 1.25) + vec3(.16, .08, .22), fr); }`;
const FRAG_EMIS = '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmis;';
const FRAG_COAT = '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= gCoat;\n#endif';

function carMaterial(id, color, look, decal, env, number) {
  const F = FINISH[look.finish] || FINISH.gloss, info = CARS.carInfo(id), reg = regionsOf(id);
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: F[0], metalness: F[1], clearcoat: 1, clearcoatRoughness: .05, envMap: env, envMapIntensity: 1 });
  const lum = col(color).getHSL({}).l, num = info.num || [0, 0, 1], rb = info.roofBadge;
  const U = {
    uCol: { value: col(color) }, uPaint: { value: new THREE.Vector4(...F) },
    uStripe: { value: Math.max(0, STRIPES.indexOf(look.stripe)) }, uStripeCol: { value: col(lum > .62 ? '#20243e' : '#fff7ea') },
    uDecal: { value: decal }, uNum: { value: new THREE.Vector4(num[0], num[1], num[2], number ? 1 : 0) },
    uRoof: { value: rb && info.cab ? new THREE.Vector4(rb[0], info.cab.mid.yC - 1.2, rb[1], 1) : new THREE.Vector4(0, 0, 1, 0) },
    uLamp: { value: new THREE.Vector4(.9, .45, .35, 0) }, uBolt: { value: num[1] },
    uRA: { value: reg.A }, uRB: { value: reg.B }, uRC: { value: reg.C },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader.replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH).replace('#include <metalnessmap_fragment>', FRAG_METAL)
      .replace('#include <normal_fragment_maps>', FRAG_PEARL).replace('#include <emissivemap_fragment>', FRAG_EMIS)
      .replace('#include <lights_physical_fragment>', FRAG_COAT);
  };
  m.customProgramCacheKey = () => 'rr-car-v2';
  m.userData.U = U;
  return m;
}
// glass: dark tint, sharp sky reflections (shared by every car that uses the same reflection map)
const glassMats = new Map();
function glassMaterial(env) {
  const key = env ? env.uuid : '-';
  if (!glassMats.has(key)) glassMats.set(key, new THREE.MeshPhysicalMaterial({ color: col('#070b14'), roughness: .03, metalness: .2, envMap: env, envMapIntensity: 2.2, transparent: true, opacity: .8, depthWrite: false }));
  return glassMats.get(key);
}
// see-through look for ghost cars (after a catch-up jump) and cars that block your view
const ghostMats = new Map();
function ghostMaterial(color, mode) {
  const key = color + mode;
  if (!ghostMats.has(key)) ghostMats.set(key, new THREE.MeshStandardMaterial({ color: col(color).lerp(col('#ffffff'), .35), roughness: .4, transparent: true, opacity: mode === 'see' ? .2 : .45, depthWrite: false }));
  return ghostMats.get(key);
}
export function resetMaterials() { glassMats.forEach(m => m.dispose()); glassMats.clear(); }

// number roundel (left half) + emoji badge (right half), one small texture per car
function decalTexture(num, color, avatar) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const disc = (x, r) => { g.beginPath(); g.arc(x, 64, r, 0, TAU); };
  disc(64, 60); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 9; g.strokeStyle = '#1b1f38'; disc(64, 55); g.stroke();
  g.font = '900 70px "Unbounded", "Arial Black", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#1b1f38'; g.fillText(String(num), 64, 68);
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
// a soft car-shaped shadow under every car (shared texture)
let shadowTex = null;
function carShadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.filter = 'blur(7px)'; g.fillStyle = 'rgba(0,0,0,.72)';
  g.beginPath(); g.roundRect ? g.roundRect(18, 14, 92, 36, 14) : g.rect(18, 14, 92, 36); g.fill();
  g.filter = 'blur(3px)'; g.fillStyle = 'rgba(0,0,0,.35)';
  g.beginPath(); g.roundRect ? g.roundRect(26, 20, 76, 24, 9) : g.rect(26, 20, 76, 24); g.fill();
  shadowTex = new THREE.CanvasTexture(c); shadowTex.colorSpace = THREE.SRGBColorSpace;
  return shadowTex;
}

// ------------------------------------------------------------------ lights: head lights, brake lights, underglow, beams (one mesh)
const fxGeoCache = new Map();
function fxGeometry(id, night) {
  const key = id + (night ? '|n' : '');
  if (fxGeoCache.has(key)) return fxGeoCache.get(key);
  const I = CARS.carInfo(id), bb = I.bb, pos = [], uv = [], kind = [], idx = [];
  const quad = (pts, k) => { const b = pos.length / 3; pts.forEach(p => pos.push(...p)); uv.push(0, 0, 1, 0, 1, 1, 0, 1); kind.push(k, k, k, k); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const flat = (cx, cz, w, d, y, k) => quad([[cx - w / 2, y, cz + d / 2], [cx + w / 2, y, cz + d / 2], [cx + w / 2, y, cz - d / 2], [cx - w / 2, y, cz - d / 2]], k);
  const upright = (x, y, z, s, k) => quad([[x, y - s / 2, z - s / 2], [x, y - s / 2, z + s / 2], [x, y + s / 2, z + s / 2], [x, y + s / 2, z - s / 2]], k);
  flat((bb.min.x + bb.max.x) / 2, 0, I.len + 16, I.halfW * 2 + 18, 1.6, 2);
  [-1, 1].forEach(s => { upright(bb.max.x + .6, I.lampY, s * I.lampZ, 6, 0); upright(bb.min.x - .6, I.tailY, s * I.tailZ, 6, 1); });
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
        gl_FragColor = vec4(c * k * a * (1.0 - smoothstep(uFog.x, uFog.y, vD)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    // pure light: adds colour, never changes the alpha (so garage pictures on a see-through background stay clean)
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
}

// ------------------------------------------------------------------ a whole car
// LOD switch distance (world3d sets it from the graphics level)
let lodDist = 420;
export function setLodDistance(d) { lodDist = d; }
// veh: a vehicles entry; o: { number, avatar, env, night, fog: [near, far], hiOnly }
export function makeKart(veh, color, look, o = {}) {
  look = cleanLook(look);
  color = /^#[0-9a-f]{6}$/i.test(color) ? color : '#8c97b0';
  const id = carId(veh), info = CARS.carInfo(id);
  const root = new THREE.Group(), pivot = new THREE.Group();
  root.add(pivot);
  const decal = decalTexture(o.number || 1, color, o.avatar);
  const mat = carMaterial(id, color, look, decal, o.env, o.number);
  const glassMat = glassMaterial(o.env);
  const meshes = { body: [], glass: [], wheels: [] };
  const levelGroup = (g) => {
    const grp = new THREE.Group(), b = new THREE.Mesh(g.body, mat);
    meshes.body.push(b); grp.add(b);
    if (g.glass) { const gl = new THREE.Mesh(g.glass, glassMat); gl.renderOrder = 2; meshes.glass.push(gl); grp.add(gl); }
    return grp;
  };
  const hi = CARS.buildCar(id, look, 'hi');
  let body;
  if (o.hiOnly) body = levelGroup(hi);
  else { body = new THREE.LOD(); body.addLevel(levelGroup(hi), 0); body.addLevel(levelGroup(CARS.buildCar(id, look, 'lo')), lodDist, .08); }
  pivot.add(body);
  // wheels sit on the road (outside the rolling body), spin about Z and steer about Y
  const wheels = info.wheels.map(w => {
    const mk = lod => { const m = new THREE.Mesh(CARS.wheelGeometry(w, look.wheels, lod, w.left), mat); meshes.wheels.push(m); return m; };
    let obj;
    if (o.hiOnly) { obj = new THREE.Group(); obj.add(mk('hi')); }
    else { obj = new THREE.LOD(); obj.addLevel(mk('hi'), 0); obj.addLevel(mk('lo'), lodDist * .8, .08); }
    obj.position.set(w.x, w.y, w.z); obj.rotation.order = 'YZX';
    obj.userData.front = w.front;
    root.add(obj);
    return obj;
  });
  // emoji badge on the back of the driver's helmet (open cars); closed cars wear it on the roof (shader)
  let badge = new THREE.Group(), badgeMat = null;
  if (info.driver) {
    badgeMat = new THREE.MeshBasicMaterial({ map: decal, transparent: true, alphaTest: .05 });
    const [dx, dy] = info.driver, f = info.formula ? .9 : 1;
    badge = new THREE.Mesh(badgeGeometry(2.9 * f), badgeMat);
    badge.position.set(dx - 2.1 * f, dy + 7.7 * f, 0); badge.rotation.y = -Math.PI / 2;
  }
  pivot.add(badge);
  // lights + underglow
  const fxMat = fxMaterial(color);
  if (o.fog) fxMat.uniforms.uFog.value.set(o.fog[0], o.fog[1]);
  const fx = new THREE.Mesh(fxGeometry(id, !!o.night), fxMat);
  fx.renderOrder = 3;
  pivot.add(fx);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: carShadowTexture(), transparent: true, depthWrite: false, opacity: .9 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set((info.bb.min.x + info.bb.max.x) / 2, .9, 0);
  shadow.scale.set(info.len * 1.32, info.halfW * 2 * 1.5, 1); shadow.renderOrder = 1;
  root.add(shadow);
  const k = { root, pivot, bodyObj: body, wheels, shadow, badge, fx, fxMat, info, id, veh, color, look, spin: 0, sq: 0, sqV: 0, brake: 0, night: !!o.night, mode: 'normal',
    lamp: mat.userData.U.uLamp.value, mat };
  // 'normal', 'ghost' (see-through after a catch-up jump) or 'see' (very faint: blocks your view)
  k.setMode = mode => {
    if (k.mode === mode) return; k.mode = mode;
    const m = mode === 'normal' ? mat : ghostMaterial(color, mode);
    meshes.body.forEach(b => b.material = m); meshes.wheels.forEach(w => w.material = m);
    meshes.glass.forEach(g => g.visible = mode === 'normal');
    badge.visible = mode === 'normal'; fx.visible = mode !== 'see';
  };
  k.setLod = d => { if (body.isLOD) body.levels[1].distance = d; wheels.forEach(w => { if (w.isLOD) w.levels[1].distance = d * .8; }); };
  k.dispose = () => { mat.dispose(); decal.dispose(); if (badgeMat) badgeMat.dispose(); fxMat.dispose(); shadow.geometry.dispose(); shadow.material.dispose(); };
  return k;
}

// ------------------------------------------------------------------ reflections: a small generated "sky + softbox" room
export function makeEnv(colors) {
  const C = colors || {};
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: col(C.sky || '#8ab4ff') }, hor: { value: col(C.haze || '#eef3ff') }, bot: { value: col(C.ground || '#4a5070') }, night: { value: C.stars ? 1 : 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform float night; varying vec3 vD;
      void main(){
        float y = vD.y;
        vec3 c = y > 0.0 ? mix(hor * 1.08, top, smoothstep(0.0, .55, y)) : mix(hor * .55, bot * .45, smoothstep(0.0, .18, -y));
        // long soft "studio" light strips and a bright horizon line make the paint and glass gleam
        float az = atan(vD.z, vD.x);
        c += vec3(1.0, .98, .94) * 2.4 * smoothstep(.06, .0, abs(y - .62)) * smoothstep(.5, .2, abs(az - .9));
        c += vec3(1.0, .98, .94) * 1.6 * smoothstep(.05, .0, abs(y - .45)) * smoothstep(.45, .15, abs(az + 2.1));
        c += vec3(1.0, .97, .9) * 3.0 * smoothstep(.95, .99, dot(vD, normalize(vec3(-.4, .8, .45))));
        c += hor * .7 * (1.0 - smoothstep(0.0, .05, abs(y - .015)));
        c *= mix(1.0, .5, night);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat));
  const pm = new THREE.PMREMGenerator(ctx.renderer);
  const rt = pm.fromScene(scene, 0, .1, 100, { size: 128 });
  pm.dispose(); mat.dispose(); scene.children[0].geometry.dispose();
  return rt.texture;
}

// ------------------------------------------------------------------ the cockpit (in-car view)
// Drawn on top of the world from the driver's eye. Two parts:
//  - "car space": the car's own bonnet, fenders and everything on it (scoop, rally lights, wings),
//    seen from the driver's seat, so it lines up with the road
//  - "view space": dashboard, gauges, steering wheel, A-pillars, roof edge and mirrors, laid out
//    against the edges of the view so the road in the middle always stays clear
// The rig keeps its own scene and camera; world3d.js calls poseCockpit() and renders it.
export function makeCockpit(veh, color, avatar, env, look) {
  look = cleanLook(look);
  const id = carId(veh), info = CARS.carInfo(id);
  const style = info.formula ? 'formula' : info.open ? 'classic' : id === 'rally' || id === 'suv' ? 'rally' : 'modern';
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x30344a, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.0); sun.position.set(.4, 1, .3); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(60, 1, .2, 600);
  const decal = decalTexture(1, color, avatar);
  // car space
  const carSpace = new THREE.Group(); carSpace.matrixAutoUpdate = false; scene.add(carSpace);
  const bodyMat = carMaterial(id, color, look, decal, env, 0);
  const ck = CARS.buildCar(id, look, 'ck');
  carSpace.add(new THREE.Mesh(ck.body, bodyMat));
  const fronts = [];
  if (info.formula) info.wheels.filter(w => w.front).forEach(w => {
    const m = new THREE.Mesh(CARS.wheelGeometry(w, look.wheels, 'hi', w.left), bodyMat);
    m.position.set(w.x, w.y, w.z); m.rotation.order = 'YZX'; carSpace.add(m); fronts.push(m);
  });
  // view space (units: the view is 2·hh tall at depth DEP)
  const view = new THREE.Group(); scene.add(view);
  const pc = col(color);
  const M = {
    dash: new THREE.MeshStandardMaterial({ color: style === 'classic' ? '#4a2a16' : style === 'rally' ? '#2a2d33' : '#16181e', roughness: style === 'classic' ? .35 : .75, metalness: style === 'rally' ? .5 : 0, envMap: env, envMapIntensity: .6 }),
    soft: new THREE.MeshStandardMaterial({ color: '#202329', roughness: .85, envMap: env, envMapIntensity: .3 }),
    trim: new THREE.MeshPhysicalMaterial({ color: pc, roughness: .3, metalness: .1, clearcoat: 1, envMap: env, envMapIntensity: 1 }),
    alu: new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: .25, metalness: 1, envMap: env, envMapIntensity: 1 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#f2f4f8', roughness: .06, metalness: 1, envMap: env, envMapIntensity: 1.2 }),
    rim: new THREE.MeshStandardMaterial({ color: style === 'classic' ? '#6b3d1e' : '#15171c', roughness: style === 'classic' ? .3 : .6, envMap: env, envMapIntensity: .5 }),
    glove: new THREE.MeshStandardMaterial({ color: '#2a2e38', roughness: .62, envMap: env, envMapIntensity: .4 }),
    sleeve: new THREE.MeshStandardMaterial({ color: pc.clone().lerp(col('#1f2440'), .45), roughness: .8 }),
    liner: new THREE.MeshStandardMaterial({ color: '#2b2e36', roughness: .9 }),
    mirror: new THREE.MeshBasicMaterial({ map: mirrorTexture() }),
    red: new THREE.MeshStandardMaterial({ color: '#d8262e', roughness: .4 }),
  };
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = view) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; };
  const rig = { scene, cam, carSpace, view, fronts, style, info, M, decal, bodyMat, steer: 0, key: '', lastDraw: -1, aspect: 0, fov: 0, arms: [],
    badgeMat: new THREE.MeshBasicMaterial({ map: decal, transparent: true, alphaTest: .05 }) };
  // pieces that get laid out against the view edges in layoutCockpit()
  rig.parts = {};
  if (style === 'modern' || style === 'rally') {
    rig.parts.pillars = [-1, 1].map(s => { const g = new THREE.Group(); view.add(g); return g; });
    rig.parts.header = new THREE.Group(); view.add(rig.parts.header);
    rig.parts.mirrors = [-1, 1].map(s => { const g = new THREE.Group(); view.add(g); return g; });
    rig.parts.rear = new THREE.Group(); view.add(rig.parts.rear);
  }
  rig.parts.dash = new THREE.Group(); view.add(rig.parts.dash);
  // steering wheel (only the top shows), gloves and arms
  const wheel = new THREE.Group(); view.add(wheel); rig.wheel = wheel;
  // gauges: a canvas redrawn a few times a second
  const gc = document.createElement('canvas'); gc.width = 512; gc.height = 192;
  const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace; gt.anisotropy = 4;
  rig.gc = gc; rig.gt = gt;
  rig.gaugeMat = new THREE.MeshBasicMaterial({ map: gt, transparent: true, toneMapped: false });
  // bubble shield: a soft blue tint around you
  rig.shield = add(new THREE.SphereGeometry(3, 16, 12), new THREE.MeshBasicMaterial({ color: '#6fd0ff', transparent: true, opacity: .13, side: THREE.BackSide, depthWrite: false }));
  rig.shield.visible = false;
  rig.dispose = () => { scene.traverse(o => { if (o.geometry && o.geometry !== ck.body && !CARS.isShared(o.geometry)) o.geometry.dispose(); }); Object.values(M).forEach(m => m.dispose()); bodyMat.dispose(); rig.gaugeMat.dispose(); rig.badgeMat.dispose(); gt.dispose(); decal.dispose(); };
  return rig;
}

// The driver's eye for the in-car view: the car's own seat position, raised just enough that the
// bonnet, wings and wheel arches stay in the bottom quarter of the view, so the road ahead is always
// clear (worked out once per car and view shape from its in-car body). fov: the view's vertical field of view.
const COCKPIT_HOOD = { centre: .25, side: .29, maxRaise: 8 };
const eyeCache = new Map();
export function cockpitEye(veh, fov, aspect = 16 / 9) {
  const id = carId(veh), P = D.tuning.view.cameras.cockpit;
  fov = fov || P.fov;
  const key = id + '|' + Math.round(fov) + '|' + Math.round(aspect * 10);
  if (eyeCache.has(key)) return eyeCache.get(key);
  const info = CARS.carInfo(id), [ex, ey] = info.eye;
  const th = Math.tan(THREE.MathUtils.degToRad(fov / 2)), tw = th * aspect;
  const pitch = Math.atan2(P.lookHeight - P.height, P.lookAhead);
  // the steepest a point may rise towards the eye and still sit at share f of the view height
  const slope = f => Math.tan(pitch + Math.atan((f - .5) * 2 * th));
  const sC = slope(COCKPIT_HOOD.centre), sS = slope(COCKPIT_HOOD.side);
  let need = ey;
  const test = (px, py, pz) => {
    const x = px - ex; if (x < 6) return;
    const sx = Math.abs(pz) / x / tw; if (sx > 1) return;
    need = Math.max(need, py - x * (sx < .45 ? sC : sS));
  };
  const pos = CARS.buildCar(id, LOOK_DEFAULT, 'ck').body.attributes.position;
  for (let i = 0; i < pos.count; i++) test(pos.getX(i), pos.getY(i), pos.getZ(i));
  if (info.formula) info.wheels.filter(w => w.front).forEach(w => [-1, 0, 1].forEach(a => test(w.x + a * w.r * .7, w.r * (1 + (a ? .7 : 1)), w.z - Math.sign(w.z) * w.w / 2)));
  const eye = [ex, Math.min(ey + COCKPIT_HOOD.maxRaise, Math.round(need * 10) / 10)];
  eyeCache.set(key, eye);
  return eye;
}

// lay the view-space parts out for this view's shape (called when the aspect or field of view changes)
const DEP = 4;
// a "mirror" picture (sky over road), so the mirrors read as mirrors without drawing the scene twice
let mirrorTex = null;
function mirrorTexture() {
  if (mirrorTex) return mirrorTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#9ec8ff'); gr.addColorStop(.5, '#e9f2ff'); gr.addColorStop(.54, '#8a90a0'); gr.addColorStop(1, '#4b505c');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(8, 0); g.lineTo(22, 0); g.lineTo(6, 64); g.lineTo(-8, 64); g.fill();
  mirrorTex = new THREE.CanvasTexture(c); mirrorTex.colorSpace = THREE.SRGBColorSpace;
  return mirrorTex;
}
// stretch a flat shape's texture coordinates over its own bounds (0..1), so a picture fills it
function fitUV(geo) {
  geo.computeBoundingBox(); const b = geo.boundingBox, uv = geo.attributes.uv, p = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x || 1), (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1));
  return geo;
}
function layoutCockpit(rig, aspect, fov) {
  const { M, style, parts } = rig;
  const hh = DEP * Math.tan(THREE.MathUtils.degToRad(fov / 2)), hw = hh * aspect, H = hh * 2, z0 = -DEP;
  rig.hh = hh; rig.hw = hw;
  // Y(f): height at share f of the view (0 = bottom edge, 1 = top); X(f): across (-1 = left edge, 1 = right edge)
  const Y = f => -hh + H * f, X = f => hw * f;
  // tall, narrow views (side-by-side split screen) size the dashboard, gauges and wheel as if the view were
  // 16:9 and only as wide as it really is, so they stay small and low: U is that size, Yu(f) a height in it
  const U = Math.min(H, hw * 2 * 9 / 16), Yu = f => -hh + U * f;
  const clear = g => { while (g.children.length) { const c = g.children.pop(); if (c.geometry && !c.geometry.userData.keep) c.geometry.dispose(); } };
  const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  const ext = (shape, depth, bevel = .05) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * .8, bevelSegments: 2, curveSegments: 12 });
  const formula = style === 'formula';
  // ---- dashboard: a low band across the view, rising a little in the middle where the gauges sit
  clear(parts.dash);
  const edgeF = formula ? -.05 : .07, midF = formula ? -.05 : .09, bw = hw * .34;
  const dashTop = x => Yu(edgeF + (midF - edgeF) * Math.pow(Math.max(0, 1 - (x / bw) ** 2), 1.2));
  const band = (y0, y1, w) => {
    const s = new THREE.Shape(); s.moveTo(-w, y0(-w));
    for (let i = 0; i <= 64; i++) { const x = -w + 2 * w * i / 64; s.lineTo(x, y1(x)); }
    for (let i = 64; i >= 0; i--) { const x = -w + 2 * w * i / 64; s.lineTo(x, y0(x)); }
    return s;
  };
  const W = hw * 1.15;
  if (!formula) {
    add(parts.dash, ext(band(() => Y(-.4), dashTop, W), .6, .08), M.dash, 0, 0, z0 - .7);
    // a stitched top edge in the player's colour (modern), chrome (classic) or bare metal (rally)
    add(parts.dash, ext(band(x => dashTop(x) - U * .007, x => dashTop(x) + U * .002, W), .1, 0), style === 'classic' ? M.chrome : style === 'rally' ? M.alu : M.trim, 0, 0, z0 + .02);
    // the gauges in a slim binnacle that sits above the small steering wheel, so the wheel never hides them
    const gw = U * .27, gh = gw * 192 / 512, gy = Yu(.098);
    add(parts.dash, new THREE.PlaneGeometry(gw, gh), rig.gaugeMat, 0, gy + gh / 2, z0 + .15);
    const hood = new THREE.Shape(); hood.moveTo(-gw * .56, gy - U * .02); hood.lineTo(-gw * .56, gy + gh * .9);
    hood.quadraticCurveTo(0, gy + gh * 1.25, gw * .56, gy + gh * .9); hood.lineTo(gw * .56, gy - U * .02); hood.closePath();
    const hi = new THREE.Path(); hi.moveTo(-gw * .5, gy - U * .006); hi.lineTo(gw * .5, gy - U * .006); hi.lineTo(gw * .5, gy + gh * .86); hi.quadraticCurveTo(0, gy + gh * 1.16, -gw * .5, gy + gh * .86); hi.closePath();
    hood.holes.push(hi);
    add(parts.dash, ext(hood, .25, .05), M.soft, 0, 0, z0 - .05);
  }
  // ---- steering wheel: a small sporty wheel low in the view (only its upper rim and the gloves at
  // ten-to-two show), with the gauges above it
  const wheel = rig.wheel; clear(wheel);
  const dW = DEP - .6, sW = dW / DEP;   // the wheel sits a little closer than the dashboard
  const R = U * sW * (formula ? .108 : .165);
  wheel.position.set(0, Yu(formula ? .07 : -.1) * sW, -dW);
  wheel.rotation.x = formula ? -.15 : -.28;
  if (formula) {
    const s = new THREE.Shape(); s.moveTo(-R * 1.3, -R * .55); s.lineTo(-R * 1.3, R * .35); s.quadraticCurveTo(-R * 1.3, R * .75, -R * .9, R * .75); s.lineTo(R * .9, R * .75); s.quadraticCurveTo(R * 1.3, R * .75, R * 1.3, R * .35); s.lineTo(R * 1.3, -R * .55); s.closePath();
    add(wheel, ext(s, .08, .03), M.rim, 0, 0, -.06);
    add(wheel, new THREE.PlaneGeometry(R * 1.6, R * 1.6 * 192 / 512 * 1.2), rig.gaugeMat, 0, R * .15, .06);
    [-1, 1].forEach(s => add(wheel, new THREE.BoxGeometry(R * .28, R * 1.0, .14), M.alu, s * R * 1.4, R * .05, 0));
  } else {
    add(wheel, new THREE.TorusGeometry(R, R * .095, 14, 64), M.rim);
    add(wheel, new THREE.TorusGeometry(R, R * .03, 6, 32, Math.PI * .16), style === 'classic' ? M.chrome : M.trim, 0, 0, R * .07, 0, 0, Math.PI / 2 - Math.PI * .08);
    [Math.PI, 0, -Math.PI / 2].forEach(a => add(wheel, new THREE.BoxGeometry(R * .72, R * .13, R * .06), style === 'classic' ? M.chrome : M.alu, Math.cos(a) * R * .58, Math.sin(a) * R * .58, 0, 0, 0, a));
    add(wheel, new THREE.CylinderGeometry(R * .3, R * .33, R * .12, 32), M.rim, 0, 0, R * .03, Math.PI / 2);
    add(wheel, badgeGeometry(R * .42), rig.badgeMat, 0, 0, R * .1).renderOrder = 1;
  }
  // gloves + arms coming up from below the view
  rig.arms.forEach(A => { if (A.arm) { rig.view.remove(A.arm); A.arm.geometry.dispose(); } });
  rig.arms = [-1, 1].map(s => {
    const a = formula ? (s < 0 ? Math.PI : 0) : (s < 0 ? Math.PI * .75 : Math.PI * .25);
    const x = Math.cos(a) * R * (formula ? 1.4 : 1), y = Math.sin(a) * R * (formula ? .05 : 1);
    // formula: gloves on the side grips; road cars: gloved hands wrapped round the rim
    if (formula) add(wheel, new THREE.SphereGeometry(R * .2, 16, 12), M.glove, x, y, R * .06).scale.set(1, 1.3, .9);
    else add(wheel, new THREE.TorusGeometry(R, R * .15, 10, 12, .5), M.glove, 0, 0, R * .02, 0, 0, a - .25).scale.set(1, 1, .9);
    const arm = add(rig.view, new THREE.CapsuleGeometry(R * (formula ? .17 : .12), R * .3, 2, 10), M.sleeve);
    return { arm, cuff: new THREE.Vector3(x + s * R * .03, y - R * .17, R * .1), shoulder: new THREE.Vector3(s * hw * .5, -hh * 1.7, z0 + 1.6) };
  });
  // ---- A-pillars, the roof edge, mirrors (closed cars); a roll cage in the rally cars
  if (parts.pillars) {
    parts.pillars.forEach((g, i) => {
      clear(g); const s = i ? 1 : -1;
      const bx = X(s * 1.04), by = Y(.15), tx = X(s * .66), ty = Y(.985);
      const len = Math.hypot(tx - bx, ty - by), w0 = hw * .05, w1 = hw * .034;
      const ps = new THREE.Shape(); ps.moveTo(-w0 / 2, 0); ps.lineTo(w0 / 2, 0); ps.lineTo(w1 / 2, len); ps.lineTo(-w1 / 2, len); ps.closePath();
      add(g, ext(ps, .3, .1), M.liner);
      if (style === 'rally') add(g, new THREE.CylinderGeometry(w1 * .28, w1 * .28, len, 10), M.alu, -s * w0 * .7, len / 2, .3);
      g.position.set(bx, by, z0 - .2); g.rotation.z = -Math.atan2(tx - bx, ty - by);
    });
    clear(parts.header);
    const hs = new THREE.Shape(); hs.moveTo(-hw * 1.2, hh * 1.2); hs.lineTo(hw * 1.2, hh * 1.2);
    for (let i = 0; i <= 32; i++) { const x = hw * 1.2 - 2.4 * hw * i / 32; hs.lineTo(x, hh - H * (.032 + .03 * (x / hw) ** 2)); }
    hs.closePath();
    add(parts.header, ext(hs, .3, .08), M.liner, 0, 0, z0 - .3);
    if (style === 'rally') add(parts.header, new THREE.CylinderGeometry(hw * .012, hw * .012, hw * 1.5, 10), M.alu, 0, hh - H * .07, z0 + .2, 0, 0, Math.PI / 2);
    // rear-view mirror hanging from the roof
    clear(parts.rear);
    const rw = Math.min(hw * .2, U * .36), rh = U * .055;
    add(parts.rear, new THREE.BoxGeometry(rw * .06, H * .04, .1), M.soft, 0, hh - H * .045, z0 + .1);
    const rs = new THREE.Shape(); rs.moveTo(-rw / 2, -rh / 2); rs.lineTo(rw / 2, -rh / 2); rs.quadraticCurveTo(rw / 2 + rh * .3, 0, rw / 2, rh / 2); rs.lineTo(-rw / 2, rh / 2); rs.quadraticCurveTo(-rw / 2 - rh * .3, 0, -rw / 2, -rh / 2);
    add(parts.rear, ext(rs, .15, .05), M.soft, 0, hh - H * .085, z0 + .12, .08);
    add(parts.rear, fitUV(new THREE.ShapeGeometry(rs)), M.mirror, 0, hh - H * .085, z0 + .33, .08).scale.set(.9, .8, 1);
    // side mirrors in the bottom corners, just outside the pillars
    parts.mirrors.forEach((g, i) => {
      clear(g); const s = i ? 1 : -1;
      // a rounded, slightly wedge-shaped housing in the body colour with the mirror glass set into it
      const mw = Math.min(hw * .13, U * .23), mh = U * .07;
      g.position.set(X(s * .975), Y(.235), z0 - .6);
      const shape = (w, h, r) => { const sh = new THREE.Shape(), t = h * .1;
        sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2 + t); sh.quadraticCurveTo(w / 2, -h / 2 + t, w / 2, -h / 2 + t + r);
        sh.lineTo(w / 2, h / 2 - r); sh.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); sh.lineTo(-w / 2 + r, h / 2);
        sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); sh.lineTo(-w / 2, -h / 2 + r); sh.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return sh; };
      const flip = m => { m.scale.x = s; return m; };
      flip(add(g, ext(shape(mw, mh, mh * .42), .25, .06), M.trim, 0, 0, -.25));
      flip(add(g, fitUV(new THREE.ShapeGeometry(shape(mw * .84, mh * .72, mh * .3))), M.mirror, 0, 0, .07));
      add(g, new THREE.BoxGeometry(mw * .5, mh * .16, .1), M.soft, -s * mw * .55, -mh * .3, -.2);
    });
  }
  rig.aspect = aspect; rig.fov = fov;
}

// place the car space under the eye and the parts against the view edges, turn the wheel
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();
export function poseCockpit(rig, o) {
  // o: { aspect, fov, pitch, eye: [x, y], ck (0..1, slides the rig in), roll, steer, spin, bump }
  if (Math.abs(rig.aspect - o.aspect) > .01 || Math.abs(rig.fov - o.fov) > .5) layoutCockpit(rig, o.aspect, o.fov);
  rig.cam.fov = o.fov; rig.cam.aspect = o.aspect; rig.cam.updateProjectionMatrix();
  // car space: camera at the eye, looking forward with the same pitch as the world camera
  _m.makeRotationZ(o.roll || 0);
  _m.multiply(_r.makeRotationX(-o.pitch));
  _m.multiply(_r.makeRotationY(Math.PI / 2));
  _m.multiply(_r.makeTranslation(-o.eye[0], -o.eye[1] - (o.bump || 0), 0));
  rig.carSpace.matrix.copy(_m); rig.carSpace.matrixWorldNeedsUpdate = true;
  // view space slides up from below while the camera glides into the seat
  rig.view.position.y = -(1 - o.ck) * rig.hh * .8;
  rig.view.rotation.z = (o.roll || 0) * .6;
  rig.steer = o.steer;
  rig.wheel.rotation.z = -o.steer * (rig.style === 'formula' ? .5 : .9);
  rig.fronts.forEach(w => { w.rotation.z = -(o.spin || 0); w.rotation.y = -o.steer * .42; });
  poseArms(rig);
}
// point each arm from its shoulder (below the view) to its glove on the wheel
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function poseArms(rig) {
  rig.wheel.updateMatrix();
  rig.arms.forEach(A => {
    _a.copy(A.cuff).applyMatrix4(rig.wheel.matrix);
    _b.subVectors(_a, A.shoulder);
    const len = _b.length();
    A.arm.position.copy(A.shoulder).addScaledVector(_b, .5);
    A.arm.quaternion.setFromUnitVectors(_up, _b.divideScalar(len));
    const r = A.arm.geometry.parameters, full = r.length + r.radius * 2;
    A.arm.scale.set(1, len / full, 1);
  });
}
// the instruments: speed dial on the left, boost dial on the right
export function drawGauge(rig, speed, energy, boosting, driftHot, maxSpeed, t) {
  const g = rig.gc.getContext('2d'), W = 512, H = 192;
  const kmh = Math.round(Math.abs(speed) / 4), full = energy >= 1, e = Math.round(clamp(energy, 0, 1) * 40);
  const blink = full || boosting ? Math.floor(t * 4) % 2 : 0;
  const key = kmh + '|' + e + '|' + boosting + '|' + driftHot + '|' + blink;
  if (key === rig.key) return; rig.key = key;
  g.clearRect(0, 0, W, H);
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
  g.fillStyle = 'rgba(6,8,18,.94)'; rr(4, 4, W - 8, H - 8, 40); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 3; rr(5.5, 5.5, W - 11, H - 11, 38); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const dial = (cx, cy, r) => {
    g.fillStyle = '#0b0e1c'; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r - 1.5, 0, TAU); g.stroke();
  };
  const a0 = Math.PI * .75, a1 = Math.PI * 2.25;
  // speed dial
  const sx = 128, sy = 96, sr = 80, f = clamp(Math.abs(speed) / (maxSpeed * 1.4), 0, 1);
  dial(sx, sy, sr);
  for (let i = 0; i <= 14; i++) {
    const a = lerp(a0, a1, i / 14), big = i % 2 === 0, r0 = sr - (big ? 17 : 11);
    g.strokeStyle = i >= 11 ? '#ff5a3d' : 'rgba(255,255,255,.75)'; g.lineWidth = big ? 3.5 : 2;
    g.beginPath(); g.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0); g.lineTo(sx + Math.cos(a) * (sr - 6), sy + Math.sin(a) * (sr - 6)); g.stroke();
  }
  g.strokeStyle = boosting ? '#ffb020' : '#3fb6ff'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.arc(sx, sy, sr - 25, a0, lerp(a0, a1, f)); g.stroke();
  const na = lerp(a0, a1, f);
  g.strokeStyle = '#ff4d2e'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(sx - Math.cos(na) * 10, sy - Math.sin(na) * 10); g.lineTo(sx + Math.cos(na) * (sr - 14), sy + Math.sin(na) * (sr - 14)); g.stroke();
  g.fillStyle = '#e9ecf5'; g.beginPath(); g.arc(sx, sy, 7, 0, TAU); g.fill();
  g.fillStyle = boosting ? '#ffd29a' : '#ffffff'; g.font = '800 34px "Unbounded", "Arial Black", sans-serif'; g.fillText(String(kmh), sx, sy + 38);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '700 13px "Rubik", Arial, sans-serif'; g.fillText('km/h', sx, sy + 62);
  // boost dial: a rainbow ring that fills up, a bolt in the middle
  const bx = 384, by = 96, br = 80, lvl = boosting ? 1 : e / 40;
  dial(bx, by, br);
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 14; g.beginPath(); g.arc(bx, by, br - 20, a0, a1); g.stroke();
  if (lvl > 0) {
    const steps = 40, n = Math.max(1, Math.round(steps * lvl));
    for (let i = 0; i < n; i++) {
      const s0 = lerp(a0, a1, i / steps), s1 = lerp(a0, a1, Math.min(1, (i + 1.15) / steps));
      g.strokeStyle = boosting ? `hsl(${30 + i * .8},100%,${55 + i * .4}%)` : `hsl(${200 + i / steps * 200},95%,62%)`; g.lineWidth = 14; g.lineCap = 'butt';
      g.beginPath(); g.arc(bx, by, br - 20, s0, s1); g.stroke();
    }
  }
  if (full && !boosting) { g.strokeStyle = blink ? '#ffffff' : '#ffd84d'; g.lineWidth = 4; g.beginPath(); g.arc(bx, by, br - 4, 0, TAU); g.stroke(); }
  g.save(); g.translate(bx, by - 2); g.scale(2.1, 2.1); g.translate(-12, -12);
  g.fillStyle = full || boosting ? '#ffd84d' : 'rgba(255,255,255,.55)';
  g.beginPath(); g.moveTo(13, 2); g.lineTo(5, 13.5); g.lineTo(11, 13.5); g.lineTo(10, 22); g.lineTo(19, 10); g.lineTo(12.5, 10); g.closePath(); g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '700 13px "Rubik", Arial, sans-serif'; g.fillText(boosting ? 'BOOST!' : full ? 'READY' : 'BOOST', bx, by + 52);
  // drift light between the dials
  g.fillStyle = driftHot ? '#ff9a1f' : 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(256, 150, 8, 0, TAU); g.fill();
  if (driftHot) { g.fillStyle = 'rgba(255,154,31,.35)'; g.beginPath(); g.arc(256, 150, 15, 0, TAU); g.fill(); }
  rig.gt.needsUpdate = true;
}
