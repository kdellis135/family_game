/*
 * MINI-GAME ART — nicer drawing helpers for the 960 × 540 mini-game canvas (adds to MG.D from registry.js)
 * ========================================================================================================
 * Load this after registry.js and before the mini-game files. Every helper only draws: safe to use in draw().
 *
 *   D.scene(g, name, t)        a painted, gently animated backdrop. Names:
 *                                'beach'  sunny sky, sea and sand        'sunset'  orange sky over a purple sea
 *                                'jungle' leafy layers and sun rays      'sea'     open ocean to the horizon
 *                                'night'  stars and a moon over the sea  'volcano' night sky with a glowing volcano
 *                                'cove'   a starry treasure cove with gold glints
 *   D.sea(g, top, t, o)        animated water from `top` down to the bottom ({ deep, light, foam: true })
 *   D.sand(g, top, o)          a sandy strip from `top` to the bottom
 *   D.palm(g, x, y, h, t, o)   a swaying palm tree standing at (x, y), h pixels tall ({ lean, dark })
 *   D.cloud(g, x, y, w, a, color)  a soft cloud (pass a dark colour for a storm cloud)
 *   D.sprite(g, name, x, y, size, rot, alpha)
 *                              a picture of a 3D island model (palm, barrel, chest, crate, coin, jewel, cannon,
 *                              ship-pirate, ship-small, boat-row, canoe, rock-b, tree, bush, mushrooms, heart, ...).
 *                              Falls back to an emoji when this computer has no 3D.
 *   D.shadow(g, x, y, w, a)    soft oval shadow on the ground       D.glow(g, x, y, r, color, a)   soft light
 *   D.sparkle(g, x, y, r, color, a)                                  a twinkling 4-point star
 *   D.panel(g, x, y, w, h, o)  dark glass panel (like the rest of the game's screens)
 *   D.pill(g, text, x, y, o)   a centred glass pill with text ({ size, color, bg })  → returns its width
 *   D.timer(g, secsLeft, x, y) the round clock pill
 *   D.key(g, label, x, y, color)  a keyboard key cap
 * Upgraded: D.text (game font, outline), D.avatar (glossy badge), D.bar (rounded meter), D.emoji (soft shadow).
 */
(function () {
  const { D } = MG;
  const TAU = Math.PI * 2;
  const FONT = 'Rubik, "Segoe UI", system-ui, sans-serif';
  const DISPLAY = 'Unbounded, Rubik, "Segoe UI", sans-serif';
  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  const W = 960, H = 540;

  // pictures of the 3D models (board3d.js adds them once the island has loaded)
  const MGArt = window.MGArt = window.MGArt || { sprites: {} };
  MGArt.sprites = MGArt.sprites || {};
  MGArt.addSprites = map => Object.assign(MGArt.sprites, map);
  const FALLBACK = { palm: '🌴', 'palm-bend': '🌴', 'palm-pirate': '🌴', barrel: '🛢️', chest: '🧰', crate: '📦', coin: '🪙', jewel: '💎', cannon: '💣',
    'ship-pirate': '🏴‍☠️', 'ship-small': '⛵', 'boat-row': '🛶', canoe: '🛶', 'rock-b': '🪨', 'rocks-sand': '🪨', tree: '🌳', 'jungle-tree': '🌳', bush: '🌿',
    mushrooms: '🍄', 'flag-pirate': '🏴‍☠️', 'statue-head': '🗿', hut: '🛖', tent: '⛺', bamboo: '🎋', 'flower-red': '🌺', heart: '❤️', 'stone-tall': '🪨' };

  // ------------------------------------------------------------------ small utilities
  function hex(c) { c = c.replace('#', ''); if (c.length === 3) c = c.split('').map(x => x + x).join(''); const n = parseInt(c, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(a, b, k) { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`; }
  const light = (c, k = .5) => mix(c, '#ffffff', k), dark = (c, k = .3) => mix(c, '#000000', k);
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ------------------------------------------------------------------ upgraded basics
  const baseEmoji = D.emoji;
  D.emoji = function (g, e, x, y, size, rot = 0, alpha = 1, o = {}) {
    if (size >= 34 && o.shadow !== false) {
      g.save(); g.shadowColor = 'rgba(0,0,20,.28)'; g.shadowBlur = size * .12; g.shadowOffsetY = size * .06;
      baseEmoji(g, e, x, y, size, rot, alpha); g.restore();
    } else baseEmoji(g, e, x, y, size, rot, alpha);
  };
  D.text = function (g, s, x, y, size, color = '#23304a', align = 'center', stroke = null, weight = 800) {
    g.save();
    g.font = `${weight} ${size}px ${size >= 30 ? DISPLAY : FONT}`;
    g.textAlign = align; g.textBaseline = 'middle';
    if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(3, size / 4.5); g.strokeStyle = stroke; g.strokeText(s, x, y); }
    g.fillStyle = color; g.fillText(s, x, y);
    g.restore();
  };
  D.key = function (g, label, x, y, color = '#3fb6ff') {
    g.save();
    g.font = `800 15px ${FONT}`;
    const w = Math.max(32, g.measureText(label).width + 18), h = 26;
    g.fillStyle = 'rgba(0,0,20,.35)'; rr(g, x - w / 2, y - h / 2 + 3, w, h, 8); g.fill();
    g.fillStyle = '#8d97bf'; rr(g, x - w / 2, y - h / 2 + 2, w, h, 8); g.fill();
    const gr = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#dfe4f5');
    g.fillStyle = gr; rr(g, x - w / 2, y - h / 2, w, h, 8); g.fill();
    g.strokeStyle = color; g.lineWidth = 2.5; rr(g, x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2, 7); g.stroke();
    g.fillStyle = '#17112e'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x, y + 1);
    g.restore();
    return w;
  };
  D.avatar = function (g, p, x, y, r, key, opts = {}) {
    g.save();
    if (opts.shadow !== false) D.shadow(g, x, y + r * 1.12, r * 1.6, .28);
    g.shadowColor = 'rgba(0,0,30,.35)'; g.shadowBlur = r * .35; g.shadowOffsetY = r * .12;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
    g.shadowColor = 'transparent';
    const gr = g.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
    gr.addColorStop(0, light(p.color, .55)); gr.addColorStop(1, p.color);
    g.beginPath(); g.arc(x, y, r * .86, 0, TAU); g.fillStyle = gr; g.fill();
    g.beginPath(); g.ellipse(x - r * .25, y - r * .48, r * .42, r * .2, -.4, 0, TAU); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
    g.restore();
    baseEmoji(g, p.avatar, x, y + r * .04, r * 1.15, opts.rot || 0);
    if (key) D.key(g, key, x, y + r + 20, p.color);
  };
  D.bar = function (g, x, y, w, h, frac, color, back = 'rgba(10,14,40,.45)') {
    g.save();
    const r = Math.min(w, h) / 2;
    g.fillStyle = back; rr(g, x, y, w, h, r); g.fill();
    if (frac > 0 && w >= h) {
      const fw = Math.max(h, w * Math.min(1, frac));
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, color[0] === '#' ? light(color, .35) : color); gr.addColorStop(1, color);
      g.fillStyle = gr; rr(g, x, y, fw, h, r); g.fill();
      g.fillStyle = 'rgba(255,255,255,.35)'; rr(g, x + h * .3, y + h * .15, Math.max(0, fw - h * .6), h * .22, h * .11); g.fill();
    } else if (frac > 0) {
      const fh = Math.max(w, h * Math.min(1, frac));
      g.fillStyle = color; rr(g, x, y + h - fh, w, fh, r); g.fill();
    }
    g.restore();
  };
  // one lane of beach (sea at the top, sand below): for games with a lane per player
  D.laneBeach = function (g, L, t, i = 0) {
    const sea = L.top + L.h * .42, sand = L.top + L.h * .62;
    const sk = g.createLinearGradient(0, L.top, 0, sea); sk.addColorStop(0, '#8fd8ff'); sk.addColorStop(1, '#d9f4ff');
    g.fillStyle = sk; g.fillRect(0, L.top, W, sea - L.top);
    const wg = g.createLinearGradient(0, sea, 0, sand); wg.addColorStop(0, '#5fe0ef'); wg.addColorStop(1, '#2fa8e0');
    g.fillStyle = wg; g.fillRect(0, sea, W, sand - sea);
    g.save(); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2; g.lineCap = 'round';
    for (let k = 0; k < 8; k++) { const x = ((k * 131 + i * 47 + t * 25 * (k % 2 ? 1 : -1)) % 1080 + 1080) % 1080 - 60, y = sea + 6 + (k % 3) * (sand - sea) / 4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 15, y - 3, x + 30, y); g.stroke(); }
    g.restore();
    const sg = g.createLinearGradient(0, sand, 0, L.top + L.h); sg.addColorStop(0, '#ffe9b8'); sg.addColorStop(1, '#f5c97f');
    g.fillStyle = sg; g.fillRect(0, sand, W, L.top + L.h - sand);
    g.save(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.beginPath();
    for (let x = 0; x <= W; x += 24) { const y = sand + Math.sin(x * .035 + t * 2 + i) * 2; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore();
    g.fillStyle = 'rgba(0,0,30,.22)'; g.fillRect(0, L.top + L.h - 2, W, 2);
    return { sea, sand };
  };
  const baseBg = D.bg;
  D.bg = function (g, top, bottom, w = W, h = H) {
    baseBg(g, top, bottom, w, h);
    const v = g.createRadialGradient(w / 2, h * .45, h * .3, w / 2, h * .5, w * .75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,30,.28)');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
  };

  // ------------------------------------------------------------------ new helpers
  D.shadow = function (g, x, y, w, a = .25) {
    g.save(); const gr = g.createRadialGradient(x, y, 0, x, y, w / 2);
    gr.addColorStop(0, `rgba(0,0,30,${a})`); gr.addColorStop(1, 'rgba(0,0,30,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, w / 2, w / 7, 0, 0, TAU); g.fill(); g.restore();
  };
  D.glow = function (g, x, y, r, color = '#ffffff', a = .6) {
    g.save(); g.globalAlpha = a; const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.globalCompositeOperation = 'lighter';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.restore();
  };
  D.sparkle = function (g, x, y, r, color = '#ffffff', a = 1) {
    if (a <= 0) return;
    g.save(); g.globalAlpha = Math.min(1, a); g.fillStyle = color; g.translate(x, y);
    g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(0, 0, r, 0); g.quadraticCurveTo(0, 0, 0, r); g.quadraticCurveTo(0, 0, -r, 0); g.quadraticCurveTo(0, 0, 0, -r); g.fill();
    g.restore();
  };
  D.panel = function (g, x, y, w, h, o = {}) {
    g.save();
    g.shadowColor = 'rgba(0,0,20,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
    g.fillStyle = o.bg || 'rgba(14,18,48,.74)'; rr(g, x, y, w, h, o.r ?? Math.min(18, h / 2)); g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = o.border || 'rgba(255,255,255,.22)'; g.lineWidth = o.lw || 1.5; g.stroke();
    g.restore();
  };
  D.pill = function (g, text, x, y, o = {}) {
    const size = o.size || 20;
    g.save(); g.font = `800 ${size}px ${FONT}`; const w = g.measureText(text).width + size * 1.4; g.restore();
    D.panel(g, x - w / 2, y - size * .85, w, size * 1.7, { bg: o.bg, border: o.border });
    D.text(g, text, x, y + 1, size, o.color || '#ffffff', 'center', null, 800);
    return w;
  };
  D.timer = function (g, left, x = 480, y = 26) {
    const s = Math.max(0, Math.ceil(left)), hot = s <= 5 && left > 0;
    D.panel(g, x - 52, y - 18, 104, 36, { border: hot ? 'rgba(255,90,110,.9)' : undefined });
    g.save(); g.strokeStyle = hot ? '#ff8e9a' : '#ffffff'; g.lineWidth = 3; g.beginPath(); g.arc(x - 24, y, 9, 0, TAU); g.stroke();
    g.beginPath(); g.moveTo(x - 24, y); g.lineTo(x - 24, y - 5); g.moveTo(x - 24, y); g.lineTo(x - 20, y + 2); g.stroke(); g.restore();
    D.text(g, String(s), x + 12, y + 1, 22, hot ? '#ff8e9a' : '#ffffff', 'center', null, 800);
  };
  D.sprite = function (g, name, x, y, size, rot = 0, alpha = 1) {
    const c = MGArt.sprites[name];
    if (!c) { D.emoji(g, FALLBACK[name] || '❓', x, y, size * .8, rot, alpha); return; }
    g.save(); g.globalAlpha = alpha; g.translate(x, y); if (rot) g.rotate(rot);
    g.drawImage(c, -size / 2, -size / 2, size, size); g.restore();
  };
  D.cloud = function (g, x, y, w, a = .9, color = '#ffffff') {
    g.save(); g.globalAlpha = a; g.fillStyle = color;
    const h = w * .32;
    [[0, .1, .32], [.28, -.18, .38], [.6, .02, .3], [-.26, .12, .24], [.82, .2, .2]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(x + dx * w * .6, y + dy * h, r * w * .6, 0, TAU); g.fill(); });
    g.globalAlpha = a * .5; g.fillStyle = color === '#ffffff' ? '#dbe9ff' : color; g.fillRect(x - w * .35, y + h * .25, w * .95, h * .3);
    g.restore();
  };
  D.palm = function (g, x, y, h, t = 0, o = {}) {
    const lean = o.lean ?? .25, sway = Math.sin(t * 1.3 + x * .01) * .04;
    const tx = x + h * (lean + sway) * .6, ty = y - h;
    g.save();
    if (!o.dark) D.shadow(g, x + h * .15, y + 2, h * .6, .22);
    // trunk
    const segs = 9;
    for (let i = 0; i < segs; i++) {
      const k0 = i / segs, k1 = (i + 1) / segs;
      const x0 = x + (tx - x) * k0 * k0, y0 = y + (ty - y) * k0, x1 = x + (tx - x) * k1 * k1, y1 = y + (ty - y) * k1;
      const w = h * (.075 - .03 * k0);
      g.strokeStyle = o.dark ? o.dark : (i % 2 ? '#a0703c' : '#8b5a2b'); g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    // fronds
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / (n - 1) - .5) * 3.6 + sway * 3, L = h * (.48 + (i % 2) * .1);
      const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * .55 + L * .32;
      const mx = tx + Math.cos(a) * L * .5, my = ty + Math.sin(a) * L * .55 - L * .12;
      g.fillStyle = o.dark ? o.dark : (i % 2 ? '#2fb158' : '#3ccf6a');
      g.beginPath(); g.moveTo(tx, ty);
      g.quadraticCurveTo(mx - Math.sin(a) * L * .16, my - L * .1, ex, ey);
      g.quadraticCurveTo(mx + Math.sin(a) * L * .12, my + L * .08, tx, ty + h * .02);
      g.fill();
    }
    if (!o.dark) { g.fillStyle = '#7a4a1e'; [[-.04, .04], [.05, .05], [0, .09]].forEach(([dx, dy]) => { g.beginPath(); g.arc(tx + dx * h, ty + dy * h, h * .045, 0, TAU); g.fill(); }); }
    g.restore();
  };
  D.sea = function (g, top, t, o = {}) {
    const deep = o.deep || '#1f74d6', lite = o.light || '#4fd6e8';
    const gr = g.createLinearGradient(0, top, 0, H); gr.addColorStop(0, lite); gr.addColorStop(1, deep);
    g.fillStyle = gr; g.fillRect(0, top, W, H - top);
    g.save();
    for (let r = 0; r < 6; r++) {
      const y = top + 10 + r * r * 9 + r * 6, sp = 18 + r * 10, len = 26 + r * 10;
      g.strokeStyle = `rgba(255,255,255,${.18 + r * .04})`; g.lineWidth = 1.5 + r * .6; g.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const x = ((i * 137 + r * 61 + t * sp * (r % 2 ? 1 : -1)) % 1100 + 1100) % 1100 - 70;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y - 4 - r * .6, x + len, y); g.stroke();
      }
    }
    if (o.foam !== false) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, top, W, 2.5); }
    g.restore();
  };
  D.sand = function (g, top, o = {}) {
    const gr = g.createLinearGradient(0, top, 0, H); gr.addColorStop(0, o.top || '#ffe7b0'); gr.addColorStop(1, o.bottom || '#f3c77d');
    g.fillStyle = gr; g.fillRect(0, top, W, H - top);
    g.save(); const r = seeded(7); g.fillStyle = 'rgba(170,120,50,.18)';
    for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(r() * W, top + 6 + r() * (H - top), 1 + r() * 2, 0, TAU); g.fill(); }
    g.restore();
  };

  // ------------------------------------------------------------------ painted scenes (static part cached once, moving part every frame)
  const cache = {};
  function layer(name, paint) {
    if (!cache[name]) { const c = document.createElement('canvas'); c.width = W; c.height = H; paint(c.getContext('2d')); cache[name] = c; }
    return cache[name];
  }
  function sky(g, stops, h = H) { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, W, h); }
  function sun(g, x, y, r, core, halo) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 4); gr.addColorStop(0, halo); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 4, 0, TAU); g.fill();
    g.fillStyle = core; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  function hills(g, base, amp, color, seed, n = 6) {
    const r = seeded(seed); g.fillStyle = color; g.beginPath(); g.moveTo(0, H); g.lineTo(0, base);
    for (let i = 0; i <= n; i++) { const x = i / n * W; g.quadraticCurveTo(x - W / n / 2, base - amp * (.4 + r() * .8), x, base - amp * r() * .4); }
    g.lineTo(W, H); g.closePath(); g.fill();
  }
  function leafClump(g, x, y, s, c1, c2) {
    const gr = g.createRadialGradient(x - s * .3, y - s * .4, s * .1, x, y, s);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, s, 0, TAU); g.arc(x - s * .8, y + s * .2, s * .7, 0, TAU); g.arc(x + s * .8, y + s * .25, s * .75, 0, TAU); g.fill();
  }
  function vignette(g, a = .3) {
    const v = g.createRadialGradient(W / 2, H * .45, H * .35, W / 2, H * .5, W * .72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,30,${a})`); g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  function stars(g, n, maxY, seed) { const r = seeded(seed); for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${.3 + r() * .6})`; g.beginPath(); g.arc(r() * W, r() * maxY, .6 + r() * 1.4, 0, TAU); g.fill(); } }

  const SCENES = {
    beach: {
      paint(g) {
        sky(g, [[0, '#4cb8f5'], [.55, '#bfeaff'], [.62, '#e9f9ff']]);
        sun(g, 830, 80, 34, '#fff7c2', 'rgba(255,240,170,.75)');
        hills(g, 300, 40, '#7fcf9a', 3, 5);              // far headland
        g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 296, W, 4);
      },
      draw(g, t) {
        g.drawImage(layer('beach', SCENES.beach.paint), 0, 0);
        for (let i = 0; i < 4; i++) D.cloud(g, ((i * 290 + t * (8 + i * 3)) % 1250) - 160, 70 + (i % 2) * 60, 150 + (i % 3) * 40, .85);
        D.sea(g, 300, t, { light: '#5fe0ef', deep: '#1f8ad8' });
        D.sand(g, 420);
        g.save(); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 4; g.beginPath();
        for (let x = 0; x <= W; x += 20) { const y = 420 + Math.sin(x * .03 + t * 2) * 3; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore();
      },
    },
    sunset: {
      paint(g) {
        sky(g, [[0, '#5a3fb8'], [.35, '#d9629a'], [.55, '#ff9a6b'], [.66, '#ffd08a']]);
        sun(g, 480, 330, 70, '#fff0b0', 'rgba(255,190,120,.7)');
        stars(g, 40, 150, 9);
      },
      draw(g, t) {
        g.drawImage(layer('sunset', SCENES.sunset.paint), 0, 0);
        D.sea(g, 340, t, { light: '#c46aa8', deep: '#3a2a8a' });
        g.save(); g.globalAlpha = .5; for (let i = 0; i < 7; i++) { const w = 120 - i * 14; g.fillStyle = '#ffd8a0'; g.fillRect(480 - w / 2 + Math.sin(t * 2 + i) * 8, 352 + i * 16, w, 3); } g.restore();
        D.palm(g, 70, 545, 300, t, { lean: .3, dark: '#2a1846' }); D.palm(g, 900, 545, 260, t, { lean: -.35, dark: '#2a1846' });
      },
    },
    jungle: {
      paint(g) {
        sky(g, [[0, '#0f5a3c'], [.6, '#2c9a5a'], [1, '#1d6e44']]);
        g.save(); g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(255,255,200,.06)'; g.beginPath(); g.moveTo(200 + i * 150, 0); g.lineTo(260 + i * 150, 0); g.lineTo(140 + i * 170, H); g.lineTo(60 + i * 170, H); g.fill(); }
        g.restore();
        const r = seeded(4);
        for (let i = 0; i < 16; i++) leafClump(g, r() * W, 60 + r() * 140, 50 + r() * 40, '#2e9e5e', '#145a36');
        for (let i = 0; i < 12; i++) leafClump(g, r() * W, 470 + r() * 80, 60 + r() * 40, '#3fbf6a', '#1b7040');
        g.strokeStyle = '#1b5a30'; g.lineWidth = 6;
        for (let i = 0; i < 6; i++) { const x = 80 + i * 160 + r() * 40; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 30, 90, x - 10, 150 + r() * 60); g.stroke(); }
        vignette(g, .35);
      },
      draw(g, t) { g.drawImage(layer('jungle', SCENES.jungle.paint), 0, 0); for (let i = 0; i < 14; i++) D.sparkle(g, (i * 157 + t * 10) % W, 120 + (i * 83) % 300 + Math.sin(t + i) * 10, 3, '#fff6b0', .3 + .3 * Math.sin(t * 2 + i)); },
    },
    sea: {
      paint(g) { sky(g, [[0, '#3aa7f0'], [.5, '#bfe9ff'], [.6, '#e6f8ff']]); sun(g, 160, 90, 30, '#fff7c2', 'rgba(255,240,170,.6)'); },
      draw(g, t, o = {}) {
        g.drawImage(layer('sea', SCENES.sea.paint), 0, 0);
        if (o.storm) { g.fillStyle = `rgba(40,50,80,${.55 * o.storm})`; g.fillRect(0, 0, W, 330); }
        for (let i = 0; i < 4; i++) D.cloud(g, ((i * 300 + t * 12) % 1250) - 160, 60 + (i % 2) * 50, 160, .8);
        D.sea(g, 320, t, { light: '#47c6ee', deep: '#135fb8' });
      },
    },
    night: {
      paint(g) { sky(g, [[0, '#0b0d33'], [.55, '#2b2a7a'], [.62, '#3d3f9a']]); stars(g, 140, 300, 12); sun(g, 780, 90, 32, '#fffbe6', 'rgba(190,200,255,.45)'); },
      draw(g, t) {
        g.drawImage(layer('night', SCENES.night.paint), 0, 0);
        for (let i = 0; i < 12; i++) D.sparkle(g, (i * 211) % W, (i * 67) % 260, 3, '#ffffff', .3 + .5 * Math.sin(t * 2 + i * 1.7));
        D.sea(g, 330, t, { light: '#3b4fb0', deep: '#101646', foam: false });
        g.save(); g.globalAlpha = .45; for (let i = 0; i < 7; i++) { const w = 90 - i * 10; g.fillStyle = '#e8ecff'; g.fillRect(780 - w / 2 + Math.sin(t * 2 + i) * 6, 342 + i * 18, w, 2.5); } g.restore();
      },
    },
    volcano: {
      paint(g) {
        sky(g, [[0, '#120b3a'], [.6, '#4a2a7a'], [1, '#2a1846']]); stars(g, 90, 250, 21);
        const gr = g.createRadialGradient(480, 120, 10, 480, 120, 260); gr.addColorStop(0, 'rgba(255,120,40,.55)'); gr.addColorStop(1, 'rgba(255,80,40,0)');
        g.fillStyle = gr; g.fillRect(0, 0, W, 400);
        g.fillStyle = '#3a2430'; g.beginPath(); g.moveTo(120, 360); g.lineTo(400, 125); g.quadraticCurveTo(480, 110, 560, 125); g.lineTo(840, 360); g.closePath(); g.fill();
        const lg = g.createLinearGradient(0, 120, 0, 300); lg.addColorStop(0, '#ffcf50'); lg.addColorStop(1, 'rgba(255,90,0,0)');
        g.strokeStyle = lg; g.lineWidth = 7; g.lineCap = 'round';
        [[440, 130, 380, 260], [500, 130, 540, 280], [470, 128, 470, 220]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2 + 20, (b + d) / 2, c, d); g.stroke(); });
        g.fillStyle = '#ff7a3d'; g.beginPath(); g.ellipse(480, 124, 80, 12, 0, 0, TAU); g.fill();
        hills(g, 360, 30, '#24142e', 5, 4);
      },
      draw(g, t) {
        g.drawImage(layer('volcano', SCENES.volcano.paint), 0, 0);
        for (let i = 0; i < 10; i++) { const k = ((t * .4 + i * .1) % 1); g.fillStyle = `rgba(110,100,120,${.35 * (1 - k)})`; g.beginPath(); g.arc(480 + Math.sin(i * 2 + t) * 30 * k, 110 - k * 110, 18 + k * 40, 0, TAU); g.fill(); }
      },
    },
    cove: {
      paint(g) {
        sky(g, [[0, '#0d2a5c'], [.7, '#1f6fc2'], [1, '#0b3f7a']]); stars(g, 70, 200, 31);
        g.fillStyle = '#0a1e3e'; g.beginPath(); g.moveTo(0, 0); g.lineTo(170, 0); g.quadraticCurveTo(120, 200, 60, 540); g.lineTo(0, 540); g.fill();
        g.beginPath(); g.moveTo(W, 0); g.lineTo(W - 170, 0); g.quadraticCurveTo(W - 120, 200, W - 60, 540); g.lineTo(W, 540); g.fill();
        const gr = g.createRadialGradient(480, 540, 30, 480, 540, 420); gr.addColorStop(0, 'rgba(255,200,60,.35)'); gr.addColorStop(1, 'rgba(255,200,60,0)');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      },
      draw(g, t) { g.drawImage(layer('cove', SCENES.cove.paint), 0, 0); for (let i = 0; i < 18; i++) D.sparkle(g, 60 + (i * 149) % 840, 30 + (i * 97) % 200, 4, i % 3 ? '#ffffff' : '#ffd86a', .2 + .6 * Math.max(0, Math.sin(t * 1.8 + i * 1.3))); },
    },
  };
  D.scene = function (g, name, t = 0, o) { (SCENES[name] || SCENES.beach).draw(g, t, o); };
})();
