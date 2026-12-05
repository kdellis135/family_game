/*
 * Rainbow Rally: track geometry shared by the race logic (game.js) and the 3D renderer (world3d.js).
 * A track is the smoothed loop through the `points` in track-data.js, sampled every ~8 world units.
 */
const D = window.RACE_DATA, T = D.tuning;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;
export const wrapAng = a => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

export function buildTrack(def) {
  const P = def.points.map(p => [p[0] * def.scale, p[1] * def.scale]);
  const n = P.length, dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let s = 0; s < 30; s++) {
      const u = s / 30, u2 = u * u, u3 = u2 * u;
      const f = k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
      dense.push([f(0), f(1)]);
    }
  }
  const cum = [0]; let total = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(total);
  }
  const N = Math.round(total / 8), sp = total / N;
  const X = new Float32Array(N), Y = new Float32Array(N), TX = new Float32Array(N), TY = new Float32Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = i * sp;
    while (cum[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length], u = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    X[i] = a[0] + (b[0] - a[0]) * u; Y[i] = a[1] + (b[1] - a[1]) * u;
  }
  for (let i = 0; i < N; i++) {
    const dx = X[(i + 1) % N] - X[(i - 1 + N) % N], dy = Y[(i + 1) % N] - Y[(i - 1 + N) % N], l = Math.hypot(dx, dy) || 1;
    TX[i] = dx / l; TY[i] = dy / l;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minY = Math.min(minY, Y[i]); maxY = Math.max(maxY, Y[i]); }
  const hw = def.roadWidth / 2, wall = hw + T.shoulder, pad = wall + 320;
  const tr = { def, N, sp, L: total, X, Y, TX, TY, hw, wall, minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  tr.pickups = buildPickups(tr);
  return tr;
}

export function sampleAt(tr, s) {
  s = ((s % tr.L) + tr.L) % tr.L;
  const f = s / tr.sp, i = Math.floor(f) % tr.N, j = (i + 1) % tr.N, u = f - Math.floor(f);
  let tx = lerp(tr.TX[i], tr.TX[j], u), ty = lerp(tr.TY[i], tr.TY[j], u); const l = Math.hypot(tx, ty) || 1;
  return { x: lerp(tr.X[i], tr.X[j], u), y: lerp(tr.Y[i], tr.Y[j], u), tx: tx / l, ty: ty / l, i };
}

// nearest point on the centre line: progress s along the lap and sideways offset lat (+ = right)
export function locate(tr, x, y, hint, win = 30) {
  let best = 0, bd = Infinity;
  const scan = i => { const dx = x - tr.X[i], dy = y - tr.Y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } };
  if (hint == null) for (let i = 0; i < tr.N; i++) scan(i);
  else for (let k = -win; k <= win; k++) scan(((hint + k) % tr.N + tr.N) % tr.N);
  const dx = x - tr.X[best], dy = y - tr.Y[best];
  const along = clamp(dx * tr.TX[best] + dy * tr.TY[best], -tr.sp, tr.sp);
  const lat = -dx * tr.TY[best] + dy * tr.TX[best];
  return { i: best, s: ((best * tr.sp + along) % tr.L + tr.L) % tr.L, lat, d: Math.sqrt(bd) };
}

function buildPickups(tr) {
  const out = [];
  const at = (frac, lane, extra = 0) => {
    const p = sampleAt(tr, frac * tr.L + extra), off = lane * tr.hw;
    return { x: p.x - p.ty * off, y: p.y + p.tx * off, ang: Math.atan2(p.ty, p.tx) };
  };
  (tr.def.pickups || []).forEach(pk => {
    if (pk.type === 'boost') out.push({ type: 'boost', ...at(pk.at, pk.lane || 0) });
    else if (pk.type === 'slip') out.push({ type: 'slip', ...at(pk.at, pk.lane || 0) });
    else if (pk.type === 'coins') for (let k = 0; k < (pk.count || 5); k++) out.push({ type: 'coin', ...at(pk.at, pk.lane || 0, k * 46) });
    else if (pk.type === 'items') [-0.55, 0, 0.55].forEach(l => out.push({ type: 'item', ...at(pk.at, l) }));
  });
  out.forEach((p, i) => { p.i = i; p.on = true; p.timer = 0; });
  return out;
}
