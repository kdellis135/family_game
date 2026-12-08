/*
 * PUDDLEWICK FARM · 3D actors: farmers, villagers, animals, the pet, slimes, festival goodies, fishing bobbers,
 * particles (dust, splashes, harvest pops), weather (rain, snow, petals, fireflies) and the target highlight.
 * Farmers wear their player colour on their shirt and hold the tool the toolbelt is about to use.
 */
import { THREE, PF, E, U, C, clamp, lerp, h2, GEO, MODEL_URL, glowTex, blobTex, spriteMat, iconTex, emojiTex, cachedTex } from './w3-common.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

// ------------------------------------------------------------------ which model is who
const VILLAGER_MODEL = { hazel: 'female-b', bram: 'male-b', wren: 'female-f', juniper: 'male-f', pip: 'male-e', odette: 'female-d' };
const FARMER_MODELS = ['female-a', 'male-a', 'female-c', 'male-c', 'female-b', 'male-e'];
const ANIMAL_MODEL = {   // [model, height in tiles, tint]
  chicken: ['chick', .5], duck: ['parrot', .55, '#e8f4e8'], cow: ['cow', 1.0], goat: ['hog', .8, '#d8d0c4'], sheep: ['lion', .82, '#fff3e0'], pig: ['pig', .72],
  dog: ['dog', .62], cat: ['cat', .55], bunny: ['bunny', .55],
};
const CHAR_SCALE = 1.66;
const loader = new GLTFLoader();
const gl = {};      // 'chars/x' -> gltf
export const charsReady = { n: 0 };
export function preload() {
  const list = [...new Set([...Object.values(VILLAGER_MODEL), ...FARMER_MODELS])].map(n => 'chars/character-' + n)
    .concat([...new Set(Object.values(ANIMAL_MODEL).map(a => a[0]))].map(n => 'pets/animal-' + n));
  const load = p => loader.loadAsync(MODEL_URL + p + '.glb');
  return Promise.all(list.map(p => load(p).catch(() => load(p)).then(g => { gl[p] = g; charsReady.n++; }).catch(e => console.warn('model', p, e))));
}

// ------------------------------------------------------------------ materials (shared per tint)
const matCache = new Map();
function charMat(src, tint, torso) {
  const key = (src.map ? src.map.uuid : 'x') + '|' + (tint || '') + '|' + torso;
  let m = matCache.get(key); if (m) return m;
  m = new THREE.MeshLambertMaterial({ map: src.map || null, color: src.map ? 0xffffff : src.color });
  if (src.map) { src.map.colorSpace = THREE.SRGBColorSpace; }
  if (tint) {
    const uT = { value: C(tint).clone() };
    m.onBeforeCompile = sh => {
      sh.uniforms.uTint = uT; sh.uniforms.uTorso = { value: torso };
      sh.vertexShader = 'varying float vTorso;\nuniform float uTorso;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vTorso = 0.0;
        #ifdef USE_SKINNING
          vTorso = dot(skinWeight, vec4(equal(skinIndex, vec4(uTorso))));
        #endif`);
      sh.fragmentShader = 'varying float vTorso;\nuniform vec3 uTint;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float lum = dot(diffuseColor.rgb, vec3(.299, .587, .114));
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (.45 + lum * 1.25), clamp(vTorso, 0., 1.) * .88);`);
    };
    m.customProgramCacheKey = () => 'tint';
  }
  matCache.set(key, m);
  return m;
}
const toolMat = new THREE.MeshLambertMaterial({ vertexColors: true });

// ------------------------------------------------------------------ one character / animal
function makeModel(path, opt = {}) {
  const g = gl[path]; if (!g) return null;
  const root = skClone(g.scene);
  let torso = 3;
  root.traverse(o => { if (o.isSkinnedMesh) { const i = o.skeleton.bones.findIndex(b => b.name === 'torso'); if (i >= 0) torso = i; } });
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    o.material = charMat(o.material, opt.tint, torso);
    if (opt.mul) { o.material = o.material.clone(); o.material.color.copy(C(opt.mul)); }
  });
  const mixer = new THREE.AnimationMixer(root), acts = {};
  g.animations.forEach(c => { acts[c.name] = mixer.clipAction(c); });
  return { root, mixer, acts, cur: null };
}
function play(a, name, o = {}) {
  if (!a.acts[name]) name = a.acts.idle ? 'idle' : a.acts.static ? 'static' : Object.keys(a.acts)[0];
  if (!name || a.cur === name) return;
  const next = a.acts[name], prev = a.cur && a.acts[a.cur];
  next.reset(); next.enabled = true;
  if (o.once) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; } else next.setLoop(THREE.LoopRepeat, Infinity);
  next.timeScale = o.speed || 1;
  next.play();
  if (prev) prev.crossFadeTo(next, o.fade || .15, false);
  a.cur = name;
}
const DIR_YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
function angLerp(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }

// what a tool looks like in the hand
function toolMesh(tool, lvl) {
  const L = PF.TOOL_LEVELS[lvl || 0] || PF.TOOL_LEVELS[0];
  const metal = C(L.color);
  const name = { hoe: 'hoe', axe: 'axe', pick: 'pick', scythe: 'hoe', can: null, rod: null, wand: null }[tool];
  const grp = new THREE.Group();
  if (name && GEO[name]) {
    const g = GEO[name].clone();
    const m = g.attributes._m, c = g.attributes.color;
    if (m) for (let i = 0; i < c.count; i++) if (m.array[i] > .5) { const k = c.getX(i) * 0 + 1; c.setXYZ(i, metal.r * k, metal.g * k, metal.b * k); }
    const mesh = new THREE.Mesh(g, toolMat); mesh.castShadow = true; grp.add(mesh);
  } else if (tool === 'can') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.14, .16, .24, 10), new THREE.MeshLambertMaterial({ color: C(lvl ? L.color : '#5fa8d9') }));
    body.position.y = .3; grp.add(body);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(.02, .035, .3, 6), body.material); sp.position.set(0, .34, .17); sp.rotation.x = 1; grp.add(sp);
  } else if (tool === 'rod') {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(.012, .025, 1.2, 5), new THREE.MeshLambertMaterial({ color: C('#a8743f') })); r.position.y = .55; grp.add(r);
  } else if (tool === 'wand') {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(.02, .025, .55, 5), new THREE.MeshLambertMaterial({ color: C('#a66bff') })); r.position.y = .28; grp.add(r);
    const s = new THREE.Sprite(spriteMat('em:✨', () => emojiTex('✨'))); s.position.y = .62; s.scale.set(.28, .28, 1); grp.add(s);
  }
  return grp;
}

// ================================================================== the actor layer of one area
export class Layer {
  constructor(scene) {
    this.scene = scene; this.map = new Map(); this.frame = 0;
    this.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobMat = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false });
    this.lights = [];       // light sources carried by actors (farmers at night, slimes)
  }
  dispose() { this.map.forEach(a => this.scene.remove(a.grp)); this.map.clear(); }
  blob(s) { const m = new THREE.Mesh(this.blobGeo, this.blobMat); m.scale.set(s, 1, s * .8); m.position.y = .03; m.renderOrder = 1; return m; }
  make(key, kind, info) {
    const grp = new THREE.Group(), a = { key, kind, grp, seen: this.frame, yaw: 0, model: null, info };
    if (kind === 'farmer' || kind === 'npc') {
      const path = 'chars/character-' + info.model;
      a.model = makeModel(path, { tint: info.tint });
      if (a.model) { a.model.root.scale.setScalar(CHAR_SCALE); grp.add(a.model.root); play(a.model, 'idle'); }
      grp.add(this.blob(.75));
      if (a.model) {
        a.hand = a.model.root.getObjectByName('arm-right'); a.head = a.model.root.getObjectByName('head');
        if (a.hand) { a.holder = new THREE.Group(); a.holder.position.set(0, -.2, .04); a.hand.add(a.holder); }
      }
    } else if (kind === 'animal' || kind === 'pet') {
      const d = ANIMAL_MODEL[info.ak] || ANIMAL_MODEL.dog;
      a.model = makeModel('pets/animal-' + d[0], { mul: d[2] });
      if (a.model) { const bb = new THREE.Box3().setFromObject(a.model.root); a.model.root.scale.setScalar(d[1] / Math.max(.1, bb.max.y - bb.min.y)); grp.add(a.model.root); play(a.model, 'static'); }
      grp.add(this.blob(d[1] * .9));
    } else if (kind === 'slime') {
      const mat = new THREE.MeshLambertMaterial({ color: C(info.color), emissive: C(info.color), emissiveIntensity: .25, transparent: true, opacity: .92 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(.34, 16, 12), mat); body.position.y = .3; body.castShadow = true; grp.add(body);
      const eyeM = new THREE.MeshBasicMaterial({ color: 0x23304a });
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 6), eyeM); e.position.set(s * .11, .06, .3); body.add(e); }
      const hi = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .7 })); hi.position.set(-.13, .17, .22); body.add(hi);
      a.body = body; grp.add(this.blob(.7));
    } else if (kind === 'fest') {
      const sp = new THREE.Sprite(spriteMat('em:' + info.e, () => emojiTex(info.e))); sp.scale.set(.55, .55, 1); sp.position.y = .45; grp.add(sp); a.sp = sp;
      if (info.gold) { const gl2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: C('#ffd86b'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); gl2.scale.set(1.1, 1.1, 1); gl2.position.y = .45; grp.add(gl2); }
      grp.add(this.blob(.4));
    }
    this.scene.add(grp);
    this.map.set(key, a);
    return a;
  }
  get(key, kind, info) { let a = this.map.get(key); if (a && a.info.model !== info.model) { this.scene.remove(a.grp); this.map.delete(key); a = null; } if (!a) a = this.make(key, kind, info); a.seen = this.frame; return a; }

  // move everything to where the game says it is
  update(A, t, dt, night) {
    this.frame++; this.lights.length = 0;
    const S = E.S, R = PF.R;
    // farmers
    S.farmers.forEach((o, i) => {
      if (!o.online || o.sleeping || o.area !== A.id) return;
      const idx = Math.abs(PF.SP.hashStr(o.name || o.id)) % FARMER_MODELS.length;
      const a = this.get('f:' + o.id, 'farmer', { model: FARMER_MODELS[idx], tint: o.color });
      const p = R.posOf(o);
      const moving = p.moving != null ? p.moving : o.moving;
      this.place(a, p.x, p.y, p.dir != null ? p.dir : o.dir, moving, dt);
      // swinging a tool?
      const sw = R.anim[o.id];
      if (a.model) {
        if (sw && sw.t < .05 && a.swingT !== sw) { a.swingT = sw; a.busy = .42; play(a.model, sw.tool === 'can' ? 'interact-right' : sw.tool === 'grab' || sw.tool === 'seed' || sw.tool === 'harvest' ? 'pick-up' : 'attack-melee-right', { once: true, speed: 1.4, fade: .06 }); }
        if (a.busy > 0) a.busy -= dt; else play(a.model, moving ? (o.energy <= 0 ? 'walk' : 'sprint') : 'idle', { speed: moving ? (o.energy <= 0 ? .9 : .85) : 1 });
        a.model.mixer.update(dt);
      }
      // what is in the hand
      const ht = R.handTool[o.id] || (sw ? sw.tool : null);
      const sel = o.inv && o.inv[o.sel != null ? o.sel : 0];
      const hk = ht ? 't:' + ht + (o.tools ? o.tools[ht] || 0 : 0) : sel && sel.id !== 'toolbelt' ? 'i:' + sel.id : '';
      if (a.holder && a.holdKey !== hk) {
        a.holdKey = hk; a.holder.clear();
        if (ht) { const m = toolMesh(ht, o.tools ? o.tools[ht] : 0); m.scale.setScalar(.42); m.rotation.set(1.35, 0, 0); m.position.set(0, -.04, .02); a.holder.add(m); }
        else if (sel && sel.id !== 'toolbelt') { const s = new THREE.Sprite(spriteMat('ic:' + sel.id, () => iconTex(sel.id))); s.scale.set(.24, .24, 1); s.position.set(0, -.08, .1); a.holder.add(s); }
      }
      // hat
      const hat = o.hat ? (PF.ITEMS[o.hat] || {}).icon : null;
      if (a.head && a.hatKey !== hat) {
        a.hatKey = hat; if (a.hatSp) { a.head.remove(a.hatSp); a.hatSp = null; }
        if (hat) { a.hatSp = new THREE.Sprite(spriteMat('em:' + hat, () => emojiTex(hat))); a.hatSp.scale.set(.42, .42, 1); a.hatSp.position.set(0, .5, 0); a.head.add(a.hatSp); }
      }
      if (night > .3 || A.mine) this.lights.push({ x: p.x, y: 2.5, z: p.y + .5, col: A.mine ? '#ffe2b0' : '#ffd9a0', i: A.mine ? 2.6 : 1.2 * night, d: A.mine ? 8.5 : 5.5, me: o.id });
    });
    // villagers, animals, the pet, slimes, festival goodies
    E.entities(A.id).forEach(e => {
      if (e.kind === 'npc') {
        const a = this.get('n:' + e.id, 'npc', { model: VILLAGER_MODEL[e.id] || 'male-a' });
        this.place(a, e.x, e.y, e.dir, e.moving, dt);
        if (a.model) { play(a.model, e.moving ? 'walk' : 'idle', { speed: .8 }); a.model.mixer.update(dt); }
      } else if (e.kind === 'animal' || e.kind === 'pet') {
        const ak = e.kind === 'pet' ? S.pet.kind : e.ak;
        const a = this.get('a:' + e.id, e.kind, { model: ak, ak });
        this.place(a, e.x, e.y, e.dir, e.moving, dt, true);
        if (a.model) { play(a.model, e.moving ? 'walk' : 'static'); a.model.mixer.update(dt); if (!e.moving) a.grp.children[0].position.y = Math.abs(Math.sin(t * 1.5 + h2(e.x | 0, 3) * 6)) * .02; }
      } else if (e.kind === 'slime') {
        const a = this.get('s:' + e.id, 'slime', { model: e.color + (e.big ? 'B' : ''), color: e.color });
        const s = e.big ? 1.35 : 1, air = e.air || 0;
        const sq = air > 0 ? 1 - Math.sin(air / .45 * Math.PI) * .25 : 1 + Math.sin(t * 6 + e.x) * .05;
        const lift = air > 0 ? Math.sin(air / .45 * Math.PI) * .45 : 0;
        a.grp.position.set(e.x, 0, e.y); a.grp.scale.setScalar(s);
        a.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); a.body.position.y = .3 * sq + lift;
        this.lights.push({ x: e.x, y: .6, z: e.y, col: e.color, i: .8, d: 2.5 });
      } else if (e.kind === 'fest') {
        const a = this.get('e:' + e.id, 'fest', { model: e.gold ? e.g : e.e, e: e.gold ? e.g : e.e, gold: e.gold });
        a.grp.position.set(e.x, 0, e.y); a.sp.position.y = .45 + Math.sin(t * 3 + e.x * 2) * .08;
      }
    });
    // forget whoever left
    this.map.forEach((a, k) => { if (a.seen !== this.frame) { this.scene.remove(a.grp); this.map.delete(k); } });
  }
  place(a, x, y, dir, moving, dt, side) {
    a.grp.position.set(x, 0, y);
    const lx = a.lx == null ? x : a.lx, ly = a.ly == null ? y : a.ly;
    const vx = x - lx, vy = y - ly; a.lx = x; a.ly = y;
    let want = DIR_YAW[dir] != null ? DIR_YAW[dir] : 0;
    if (moving && Math.hypot(vx, vy) > .002) want = Math.atan2(vx, vy);
    a.yaw = angLerp(a.yaw, want, 1 - Math.exp(-dt * 14));
    a.grp.rotation.y = a.yaw;
  }
  // world positions for name tags and bubbles
  headOf(key) { const a = this.map.get(key); return a ? a.grp.position : null; }
}

// ================================================================== bobbers
export class Bobbers {
  constructor(scene) {
    this.scene = scene; this.map = new Map();
    this.ballGeo = new THREE.SphereGeometry(.09, 10, 8);
    this.mats = [new THREE.MeshLambertMaterial({ color: 0xffffff }), new THREE.MeshLambertMaterial({ color: C('#ff5d73') })];
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 });
  }
  update(A, t) {
    const R = PF.R, seen = new Set();
    Object.keys(R.bobber).forEach(fid => {
      const bb = R.bobber[fid]; if (bb.area !== A.id) return;
      const o = E.farmerById(fid); if (!o) return;
      seen.add(fid);
      let b = this.map.get(fid);
      if (!b) {
        b = { grp: new THREE.Group() };
        const top = new THREE.Mesh(this.ballGeo, this.mats[1]), bot = new THREE.Mesh(this.ballGeo, this.mats[0]); bot.scale.y = .7; bot.position.y = -.05;
        b.grp.add(top, bot);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 3), 3));
        b.line = new THREE.Line(g, this.lineMat); b.line.frustumCulled = false;
        this.scene.add(b.grp, b.line); this.map.set(fid, b);
      }
      const bob = bb.bite ? Math.sin(t * 25) * .06 : Math.sin(t * 3) * .025;
      b.grp.position.set(bb.x, -.06 + bob, bb.y);
      const p = R.posOf(o), dx = E.DX[o.dir] * .45, dy = E.DY[o.dir] * .45;
      const a = new THREE.Vector3(p.x + dx, 1.35, p.y + dy), c = b.grp.position, pos = b.line.geometry.attributes.position;
      for (let i = 0; i < 10; i++) { const k = i / 9; pos.setXYZ(i, lerp(a.x, c.x, k), lerp(a.y, c.y, k) + Math.sin(k * Math.PI) * .25 - k * k * .1, lerp(a.z, c.z, k)); }
      pos.needsUpdate = true;
    });
    this.map.forEach((b, k) => { if (!seen.has(k)) { this.scene.remove(b.grp, b.line); this.map.delete(k); } });
  }
}

// ================================================================== particles (soft round points)
const PCOL = {
  dirt: ['#8a5a2b', '#a87442', '#6b4426'], splash: ['#7fd0ff', '#bfe9ff', '#ffffff'], leaves: ['#4caf50', '#7cc455', '#a5d66f'],
  wood: ['#b07a45', '#8a5a2b', '#d9a86c'], rock: ['#9e9890', '#c2bdb5', '#7d776f'], grass: ['#7cc455', '#5fa845', '#a5d66f'],
  sparkle: ['#fff59d', '#ffffff', '#ffe082'], poof: ['#ffffff', '#eef1f6'], plant: ['#8a5a2b', '#7cc455'],
  harvest: ['#fff59d', '#ffffff', '#ffcc80'], chop: ['#b07a45', '#d9a86c'], heart: ['#ff8fb8', '#ff5d8f'], hearts: ['#ff8fb8', '#ff5d8f', '#ffc1dc'],
};
const PMAX = 700;
export class Particles {
  constructor(scene) {
    this.list = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(PMAX * 3); this.col = new Float32Array(PMAX * 4); this.size = new Float32Array(PMAX);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } },
      vertexShader: `attribute vec4 aCol; attribute float aSize; varying vec4 vC; uniform float uScale;
        void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / -mv.z; }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d); if (r > .5) discard; float a = smoothstep(.5, .3, r); gl_FragColor = vec4(vC.rgb, vC.a * a); }`,
      transparent: true, depthWrite: false,
    });
    this.mat = m; this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points);
  }
  spawn(x, y, z, n, cols, o = {}) {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= PMAX) this.list.shift();
      const a = Math.random() * Math.PI * 2, v = (o.v || 1.6) * (.4 + Math.random() * .8);
      const c = C(cols[i % cols.length]);
      this.list.push({ x: x + (Math.random() - .5) * (o.spread || .2), y, z: z + (Math.random() - .5) * (o.spread || .2), vx: Math.cos(a) * v * (o.flat || 1), vy: (o.up || 2.6) * (.6 + Math.random() * .6), vz: Math.sin(a) * v * (o.flat || 1),
        g: o.g == null ? 7 : o.g, life: (o.life || .7) * (.7 + Math.random() * .6), max: 0, s: (o.s || .09) * (.6 + Math.random() * .8), r: c.r, gg: c.g, b: c.b, drag: o.drag || 0 });
      this.list[this.list.length - 1].max = this.list[this.list.length - 1].life;
    }
  }
  fx(ev) {
    const k = ev.kind, x = ev.x, z = ev.y;
    if (k === 'heart' || k === 'hearts') return this.spawn(x, 1, z, k === 'hearts' ? 14 : 6, PCOL.hearts, { up: 1.6, g: -.5, life: 1.3, s: .16, v: .5 });
    if (k === 'slimepop') return this.spawn(x, .3, z, 22, [ev.color || '#7ddc6f', '#ffffff'], { up: 3.2, s: .13, v: 2.2 });
    if (k === 'splash') return this.spawn(x, .1, z, 16, PCOL.splash, { up: 3, s: .09, v: 1.2 });
    if (k === 'harvest' || k === 'sparkle') return this.spawn(x, .5, z, 18, PCOL[k], { up: 3.2, s: .12, v: 1.6, g: 5 });
    this.spawn(x, .25, z, 12, PCOL[k] || PCOL.poof, { up: 2.4, s: .1, v: 1.4 });
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.life -= dt; if (p.life <= 0) { L.splice(i, 1); continue; }
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < .03) { p.y = .03; p.vy *= -.3; p.vx *= .6; p.vz *= .6; }
    }
    for (let i = 0; i < L.length; i++) {
      const p = L[i], a = Math.min(1, p.life / p.max * 2);
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.col[i * 4] = p.r; this.col[i * 4 + 1] = p.gg; this.col[i * 4 + 2] = p.b; this.col[i * 4 + 3] = a; this.size[i] = p.s;
    }
    const g = this.points.geometry; g.setDrawRange(0, L.length);
    g.attributes.position.needsUpdate = g.attributes.aCol.needsUpdate = g.attributes.aSize.needsUpdate = true;
  }
}

// ================================================================== weather (all animated on the GPU around the camera)
function fieldGeo(n, seedK) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = h2(i, 1, seedK); p[i * 3 + 1] = h2(i, 2, seedK); p[i * 3 + 2] = h2(i, 3, seedK); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return g;
}
const FIELD_V = `uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; uniform float uFall; uniform float uSize; uniform float uSway; varying float vA;
  void main(){ vec3 r = position; vec3 p;
    p.x = uCenter.x + (fract(r.x + sin(uTime * .3 + r.y * 6.) * uSway * .02) - .5) * uBox.x;
    p.z = uCenter.z + (fract(r.z + cos(uTime * .25 + r.x * 6.) * uSway * .02) - .5) * uBox.z;
    p.y = mod(r.y * uBox.y - uTime * uFall * (.7 + r.x * .6), uBox.y);
    vA = smoothstep(0., .15, p.y / uBox.y) * smoothstep(1., .8, p.y / uBox.y);
    vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * (.6 + r.z * .8) * 300. / -mv.z; }`;
export class Weather {
  constructor(scene) {
    this.scene = scene;
    const mk = (n, col, size, fall, sway, add) => {
      const m = new THREE.ShaderMaterial({ uniforms: { uTime: U.time, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(26, 9, 22) }, uFall: { value: fall }, uSize: { value: size }, uSway: { value: sway }, uCol: { value: C(col).clone() }, uAlpha: { value: 1 } },
        vertexShader: FIELD_V,
        fragmentShader: `uniform vec3 uCol; uniform float uAlpha; varying float vA; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d); if (r > .5) discard; gl_FragColor = vec4(uCol, uAlpha * vA * smoothstep(.5, .15, r)); }`,
        transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
      const p = new THREE.Points(fieldGeo(n, size * 100 + fall), m); p.frustumCulled = false; p.visible = false; p.renderOrder = 6; scene.add(p); return p;
    };
    this.snow = mk(1400, '#ffffff', .1, 1.1, 12);
    this.petal = mk(160, '#ffc1dc', .1, .7, 30);
    this.fly = mk(70, '#e6ff8a', .12, .05, 40, true);
    this.dust = mk(160, '#ffe9b8', .05, .15, 25, true);
    // rain: short line streaks
    const n = 900, g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const a = h2(i, 1, 9), b = h2(i, 2, 9), c = h2(i, 3, 9); p.set([a, b, c, a, b, c], i * 6); e[i * 2] = 0; e[i * 2 + 1] = 1; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    this.rainMat = new THREE.ShaderMaterial({ uniforms: { uTime: U.time, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(26, 10, 22) } },
      vertexShader: `attribute float aEnd; uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; varying float vE;
        void main(){ vec3 r = position; vec3 p; p.x = uCenter.x + (r.x - .5) * uBox.x; p.z = uCenter.z + (r.z - .5) * uBox.z;
          p.y = mod(r.y * uBox.y - uTime * 13. * (.8 + r.x * .4), uBox.y); p += vec3(-.08, .5, .04) * aEnd; vE = aEnd;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying float vE; void main(){ gl_FragColor = vec4(.78, .86, 1., .55 * (1. - vE * .6)); }`, transparent: true, depthWrite: false });
    this.rain = new THREE.LineSegments(g, this.rainMat); this.rain.frustumCulled = false; this.rain.visible = false; this.rain.renderOrder = 6; scene.add(this.rain);
  }
  set(A, center, night) {
    const S = E.S, out = A.def.outdoor;
    const w = out ? S.weather : null, se = S.season, hr = S.time / 60;
    this.rain.visible = w === 'rain';
    this.snow.visible = w === 'snow';
    this.petal.visible = out && w !== 'rain' && w !== 'snow' && (se === 0 || se === 2) && hr < 19;
    if (this.petal.visible) this.petal.material.uniforms.uCol.value.copy(C(se === 0 ? '#ffc1dc' : '#e3843a'));
    this.fly.visible = out && se === 1 && night > .5 && w !== 'rain';
    this.dust.visible = !!A.mine;
    for (const o of [this.snow, this.petal, this.fly, this.dust]) if (o.visible) o.material.uniforms.uCenter.value.copy(center);
    if (this.rain.visible) this.rainMat.uniforms.uCenter.value.copy(center);
  }
}

// ================================================================== target / hover highlight on the ground
function ringTex(dashed) {
  return cachedTex('ring' + (dashed ? 'd' : ''), 128, 128, (g, w) => {
    const r = 22, x = 10, y = 10, s = w - 20;
    g.beginPath(); g.roundRect(x, y, s, s, r);
    if (!dashed) { g.fillStyle = 'rgba(255,255,255,.22)'; g.fill(); }
    g.lineWidth = dashed ? 6 : 9; g.strokeStyle = '#fff'; if (dashed) g.setLineDash([14, 10]); g.stroke();
  });
}
export class Highlight {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.tMat = new THREE.MeshBasicMaterial({ map: ringTex(false), transparent: true, depthWrite: false, color: 0xffffff });
    this.hMat = new THREE.MeshBasicMaterial({ map: ringTex(true), transparent: true, depthWrite: false, opacity: .85 });
    this.target = new THREE.Mesh(geo, this.tMat); this.hover = new THREE.Mesh(geo, this.hMat);
    this.target.renderOrder = this.hover.renderOrder = 4; this.target.visible = this.hover.visible = false;
    scene.add(this.target, this.hover);
  }
  set(vp, f, A, t) {
    const T = vp.tile, tg = vp.target;
    this.target.visible = !!(tg && !vp.menu && !vp.bigMap);
    if (this.target.visible) {
      const u = T && T.use, bad = T && ((u && !u.ok) || (T.warn && !T.talk)), good = T && ((u && u.ok && u.verb) || T.talk);
      const y = groundY(A, tg.x, tg.y) + .1;
      this.target.position.set(tg.x + .5, y, tg.y + .5);
      const pulse = 1 + Math.sin(t * 6) * .04; this.target.scale.set(pulse, 1, pulse);
      this.tMat.color.copy(C(bad ? '#ff8a3d' : good ? '#8dffb0' : f.color || '#ffffff'));
      this.tMat.opacity = .75 + Math.sin(t * 6) * .2;
    }
    this.hover.visible = !!(vp.hover && !vp.menu && !vp.bigMap);
    if (this.hover.visible) this.hover.position.set(vp.hover.x + .5, groundY(A, vp.hover.x, vp.hover.y) + .09, vp.hover.y + .5);
  }
}
export function groundY(A, x, y) {
  const ch = E.terr(A, x, y);
  if (ch === '#') return .7; if (ch === 'R') return .95;
  if (ch === '~') return -.13;
  return 0;
}
