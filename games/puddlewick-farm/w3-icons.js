/*
 * PUDDLEWICK FARM · item pictures made from the 3D models.
 * Once, at load time, every item listed in PF.MODELS.icons (plus every crop, seed packet, fish and the main tools)
 * is rendered to a small picture. PF.SP.icon / PF.SP.tool then hand out those pictures, so the hotbar, backpack,
 * shops, tooltips and labels all show the same art as the world. Anything else keeps its drawn picture.
 */
import { THREE, PF, C, GEO } from './w3-common.js';

const SZ = 128;
const pics = new Map();       // id -> canvas (SZ × SZ)
const toolPics = new Map();   // tool + level -> canvas

function shot(r, scene, cam, obj) {
  const bb = new THREE.Box3().setFromObject(obj), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const m = Math.max(size.x, size.y, size.z) || 1;
  obj.position.sub(c); const holder = new THREE.Group(); holder.add(obj); holder.scale.setScalar(1 / m);
  holder.rotation.set(.32, -.55, 0);
  scene.add(holder);
  r.render(scene, cam);
  scene.remove(holder);
  const out = document.createElement('canvas'); out.width = out.height = SZ;
  const g = out.getContext('2d');
  g.fillStyle = 'rgba(40,30,20,.22)'; g.beginPath(); g.ellipse(SZ / 2, SZ * .86, SZ * .3, SZ * .07, 0, 0, 6.29); g.fill();
  g.drawImage(r.domElement, 0, 0, SZ, SZ);
  return out;
}
function meshOf(name, tint, metal) {
  const src = GEO[name]; if (!src) return null;
  const g = src.clone();
  {
    const c = g.attributes.color, mk = g.attributes._m, t = tint ? C(tint) : null, mt = metal ? C(metal) : null, lf = C('#5cbf4f');
    for (let i = 0; i < c.count; i++) {
      let r = c.getX(i), gg = c.getY(i), b = c.getZ(i);
      if (mt && mk && mk.array[i] > .5) { r = mt.r; gg = mt.g; b = mt.b; }
      else if (!metal && (mk ? mk.array[i] > .5 : gg > r * 1.25 && b > r * 1.1 && b > gg * .7)) { const k = Math.min(1.5, Math.max(.5, (r * .3 + gg * .59 + b * .11) / .32)); r = lf.r * k; gg = lf.g * k; b = lf.b * k; }   // teal kit leaves -> green
      else if (t) { r *= t.r * 1.15; gg *= t.g * 1.15; b *= t.b * 1.15; }
      c.setXYZ(i, Math.min(1, r), Math.min(1, gg), Math.min(1, b));
    }
  }
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

export function makeIcons() {
  const SP = PF.SP, M = PF.MODELS || {};
  let r;
  try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (e) { return; }
  r.setSize(SZ * 1.5, SZ * 1.5, false); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  r.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x6a5a48, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 4, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfe0ff, 1.1); rim.position.set(-3, 2, -2); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(28, 1, .1, 20); cam.position.set(0, .15, 2.35); cam.lookAt(0, 0, 0);
  const one = (id, name, tint, metal) => { const m = meshOf(name, tint, metal); if (m) pics.set(id, shot(r, scene, cam, m)); };
  // crops (their ripe model), the listed items, fish
  Object.entries(M.crops || {}).forEach(([id, d]) => { if (d.ripe) one(id, d.ripe, d.tint); });
  Object.entries(M.icons || {}).forEach(([id, d]) => one(id, d[0], d[1]));
  (PF.FISH || []).forEach(fd => { const it = PF.ITEMS[fd.id]; if (it && it.draw && it.draw[0] === 'fish') one(fd.id, 'fish', it.draw[1]); });
  // tools by level (metal parts take the level colour)
  const TOOL_MODEL = { hoe: 'hoe', axe: 'axe', pick: 'pick' };
  Object.entries(TOOL_MODEL).forEach(([tool, name]) => PF.TOOL_LEVELS.forEach((L, lvl) => { const m = meshOf(name, null, L.color); if (m) toolPics.set(tool + lvl, shot(r, scene, cam, m)); }));
  r.dispose(); try { r.forceContextLoss(); } catch (e) { /* ignore */ }

  // hand the pictures out through the usual picture functions
  const scaled = new Map();
  const fit = (src, key, px) => { let c = scaled.get(key + '|' + px); if (!c) { c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, px, px); scaled.set(key + '|' + px, c); } return c; };
  const oIcon = SP.icon, oTool = SP.tool;
  SP.icon = function (id, px = 64) {
    const pic = pics.get(id);
    if (pic) return fit(pic, id, px);
    const it = PF.ITEMS[id];
    if (it && it.cat === 'seed' && pics.get(it.crop)) {     // seed packet with the crop picture on it
      const k = 'seed:' + id; let c = scaled.get(k + '|' + px);
      if (!c) {
        c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d');
        g.drawImage(oIcon(id, px), 0, 0);
        const cx = px / 2 - px * .015, cy = px / 2 + px * .025, rr = px * .25;
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, rr, 0, 6.29); g.fill();
        g.drawImage(pics.get(it.crop), cx - rr * 1.15, cy - rr * 1.2, rr * 2.3, rr * 2.3);
        scaled.set(k + '|' + px, c);
      }
      return c;
    }
    return oIcon(id, px);
  };
  SP.tool = function (kind, lvl, px = 64) {
    const k = (kind === 'scythe' ? null : kind) + (lvl || 0), pic = toolPics.get(k);
    return pic ? fit(pic, 'tool:' + k, px) : oTool(kind, lvl, px);
  };
  if (SP.resetURLs) SP.resetURLs();
}
