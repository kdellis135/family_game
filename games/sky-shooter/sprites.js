/*
 * Sky Squad: all the drawing (planes, enemies, bosses, bullets, pickups, backgrounds).
 * Everything is drawn with canvas paths, no image files needed.
 * Most things are drawn once into a small cached canvas and then stamped, which keeps it fast.
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

  // ------------------------------------------------------------------ colour helpers
  function parse(hex) {
    if (hex[0] !== '#') return [200, 200, 200];
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  function mix(hex, target, amt) {
    const a = parse(hex), b = parse(target);
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * amt)).join(',')})`;
  }
  const darker = (hex, amt = .3) => mix(hex, '#000000', amt);
  const lighter = (hex, amt = .5) => mix(hex, '#ffffff', amt);
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  const emojiCache = new Map();
  function emojiImg(e, size) {
    const key = e + '|' + size;
    let c = emojiCache.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = Math.ceil(size * 1.35);
      const g = c.getContext('2d');
      g.font = `${size}px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e, c.width / 2, c.height / 2 + size * .06);
      emojiCache.set(key, c);
    }
    return c;
  }
  function drawEmoji(g, e, x, y, size) {
    const img = emojiImg(e, Math.round(size));
    g.drawImage(img, x - img.width / 2, y - img.height / 2);
  }

  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }
  function rr(p, x, y, w, h, r) { p.roundRect ? p.roundRect(x, y, w, h, r) : p.rect(x, y, w, h); }
  function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); }
  function ell(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); }

  // =================================================================== PLANES
  // Each plane shape: parts = Path2D list (the body, gets colour + skin), detail = drawn on top.
  // Planes point UP and are about 54 units wide.
  function P(fn) { const p = new Path2D(); fn(p); return p; }
  const PLANES = {
    classic: {
      parts: [
        P(p => rr(p, -27, -7, 54, 14, 7)),
        P(p => rr(p, -12, 15, 24, 8, 4)),
        P(p => p.ellipse(0, 0, 8.5, 24, 0, 0, TAU)),
      ],
      detail(g, c) {
        g.fillStyle = '#bfe9ff'; ell(g, 0, -7, 4.5, 6.5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.8)'; ell(g, -1.5, -9, 1.5, 2.5); g.fill();
        g.fillStyle = darker(c, .35); circle(g, -24, 0, 3); g.fill(); circle(g, 24, 0, 3); g.fill();
      },
      prop: -25,
    },
    chubby: {
      parts: [
        P(p => rr(p, -25, -3, 50, 13, 6.5)),
        P(p => { p.moveTo(-7, 14); p.lineTo(0, 26); p.lineTo(7, 14); p.closePath(); }),
        P(p => p.arc(0, 0, 17, 0, TAU)),
      ],
      detail(g, c) {
        g.fillStyle = 'rgba(35,48,74,.28)'; g.fillRect(-15, 3, 30, 4); g.fillRect(-13, 10, 26, 3);
        g.fillStyle = '#bfe9ff'; circle(g, 0, -6, 6.5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.85)'; circle(g, -2, -8, 2); g.fill();
      },
      prop: -18,
    },
    dart: {
      parts: [
        P(p => { p.moveTo(0, -28); p.lineTo(25, 16); p.lineTo(9, 12); p.lineTo(0, 21); p.lineTo(-9, 12); p.lineTo(-25, 16); p.closePath(); }),
      ],
      detail(g, c) {
        g.fillStyle = '#bfe9ff'; ell(g, 0, -6, 4, 8); g.fill();
        g.fillStyle = 'rgba(255,255,255,.8)'; ell(g, -1, -9, 1.3, 3); g.fill();
        g.fillStyle = darker(c, .3); g.fillRect(-17, 9, 5, 4); g.fillRect(12, 9, 5, 4);
      },
      flame: 20,
    },
    star: {
      parts: [
        P(p => { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 12 : 27; i ? p.lineTo(Math.cos(a) * r, Math.sin(a) * r) : p.moveTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); }),
      ],
      detail(g, c) {
        g.fillStyle = '#bfe9ff'; circle(g, 0, -2, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.85)'; circle(g, -2.5, -4.5, 2.2); g.fill();
      },
      flame: 16,
    },
    duck: {
      parts: [
        P(p => { p.ellipse(-17, 4, 14, 7, -.2, 0, TAU); }),
        P(p => { p.ellipse(17, 4, 14, 7, .2, 0, TAU); }),
        P(p => p.ellipse(0, 4, 13, 19, 0, 0, TAU)),
        P(p => p.arc(0, -15, 10, 0, TAU)),
      ],
      detail(g, c) {
        g.fillStyle = '#ff9f1c'; g.beginPath(); g.moveTo(-6, -22); g.quadraticCurveTo(0, -33, 6, -22); g.closePath(); g.fill();
        g.fillStyle = '#fff'; circle(g, -4.5, -17, 3); g.fill(); circle(g, 4.5, -17, 3); g.fill();
        g.fillStyle = '#23304a'; circle(g, -4.5, -17.5, 1.5); g.fill(); circle(g, 4.5, -17.5, 1.5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.35)'; ell(g, 0, 8, 6, 10); g.fill();
      },
      flame: 22,
    },
    comet: {
      parts: [
        P(p => { p.moveTo(-9, 10); p.lineTo(-22, 22); p.lineTo(-18, 6); p.closePath(); p.moveTo(9, 10); p.lineTo(22, 22); p.lineTo(18, 6); p.closePath(); }),
        P(p => { p.moveTo(0, -30); p.bezierCurveTo(13, -18, 12, 6, 9, 18); p.lineTo(-9, 18); p.bezierCurveTo(-12, 6, -13, -18, 0, -30); p.closePath(); }),
      ],
      detail(g, c) {
        g.fillStyle = '#bfe9ff'; circle(g, 0, -10, 5.5); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; circle(g, 0, -10, 5.5); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.85)'; circle(g, -1.8, -12, 1.6); g.fill();
      },
      flame: 18,
    },
  };

  function skinOverlay(g, skin, c) {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    if (skin === 'stripes') {
      g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(-6, -40, 4, 80); g.fillRect(2, -40, 4, 80);
    } else if (skin === 'dots') {
      g.fillStyle = 'rgba(255,255,255,.6)';
      for (let y = -36; y < 36; y += 9) for (let x = -36 + ((y / 9) & 1) * 4.5; x < 36; x += 9) { circle(g, x, y, 2.3); g.fill(); }
    } else if (skin === 'checker') {
      g.fillStyle = 'rgba(35,48,74,.3)';
      for (let y = -36; y < 36; y += 6) for (let x = -36; x < 36; x += 6) if (((x + y) / 6 & 1) === 0) g.fillRect(x, y, 6, 6);
    } else if (skin === 'zigzag') {
      g.strokeStyle = '#ffe066'; g.lineWidth = 3.5; g.lineJoin = 'miter';
      [-8, 10].forEach(y0 => { g.beginPath(); for (let x = -36, k = 0; x <= 36; x += 6, k++) g.lineTo(x, y0 + (k % 2 ? -4 : 4)); g.stroke(); });
    } else if (skin === 'gold') {
      const gr = g.createLinearGradient(-30, -30, 30, 30);
      gr.addColorStop(0, '#fff3a8'); gr.addColorStop(.4, '#ffcf3d'); gr.addColorStop(.7, '#e0a400'); gr.addColorStop(1, '#fff3a8');
      g.globalAlpha = .88; g.fillStyle = gr; g.fillRect(-40, -40, 80, 80);
    } else if (skin === 'rainbow') {
      const cols = ['#ff5d73', '#ff8a3d', '#ffd23f', '#2ecc71', '#3fa7ff', '#a66bff'];
      g.globalAlpha = .72;
      cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(-40, -32 + i * 10.5, 80, 10.6); });
    }
    g.restore();
  }

  const planeCache = new Map();
  const PLANE_RES = 2.5;
  function planeSprite(shape, color, skin, white) {
    const key = shape + color + skin + (white ? 'w' : '');
    let c = planeCache.get(key);
    if (c) return c;
    const def = PLANES[shape] || PLANES.classic;
    c = makeCanvas(76 * PLANE_RES, 76 * PLANE_RES);
    const g = c.getContext('2d');
    g.scale(PLANE_RES, PLANE_RES); g.translate(38, 38);
    g.fillStyle = color;
    def.parts.forEach(p => g.fill(p));
    if (!white) skinOverlay(g, skin, color);
    g.save(); g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-38, -38, 30, 76);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(10, -38, 30, 76);
    g.restore();
    g.strokeStyle = darker(color, .45); g.lineWidth = 2.2; g.lineJoin = 'round';
    def.parts.forEach(p => g.stroke(p));
    def.detail(g, color);
    if (white) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-38, -38, 76, 76); }
    planeCache.set(key, c);
    return c;
  }

  // draws a plane at the origin (pointing up); t = time for animated bits
  function drawPlane(g, shape, color, skin, t, opts = {}) {
    const def = PLANES[shape] || PLANES.classic;
    const tilt = opts.tilt || 0;
    if (def.flame) {
      const f = 7 + Math.sin(t * 40) * 2.5 + (opts.boost ? 6 : 0);
      g.fillStyle = '#ffb020'; ell(g, 0, def.flame + f * .5, 4.5, f * .7); g.fill();
      g.fillStyle = '#fff3a8'; ell(g, 0, def.flame + f * .35, 2.4, f * .4); g.fill();
    }
    const img = planeSprite(shape, color, skin, opts.white);
    g.save();
    g.scale(1 - Math.abs(tilt) * .18, 1);
    g.drawImage(img, -38, -38, 76, 76);
    g.restore();
    if (def.prop != null) {
      const w = 13 + Math.abs(Math.sin(t * 30)) * 4;
      g.fillStyle = 'rgba(60,60,80,.45)'; ell(g, 0, def.prop, w, 2.6); g.fill();
      g.fillStyle = '#4a5068'; circle(g, 0, def.prop, 2.6); g.fill();
    }
  }

  // =================================================================== ENEMIES
  function face(g, x, y, s, mood = 'grumpy', look = 0) {
    const ex = 5.5 * s, er = 3.6 * s;
    g.fillStyle = '#fff';
    circle(g, x - ex, y, er); g.fill(); circle(g, x + ex, y, er); g.fill();
    g.fillStyle = '#23304a';
    circle(g, x - ex + look, y + .9 * s, er * .55); g.fill(); circle(g, x + ex + look, y + .9 * s, er * .55); g.fill();
    g.strokeStyle = '#23304a'; g.lineWidth = 1.6 * s; g.lineCap = 'round';
    if (mood === 'grumpy') {
      g.beginPath(); g.moveTo(x - ex - 3.5 * s, y - 5 * s); g.lineTo(x - ex + 3 * s, y - 3 * s); g.stroke();
      g.beginPath(); g.moveTo(x + ex + 3.5 * s, y - 5 * s); g.lineTo(x + ex - 3 * s, y - 3 * s); g.stroke();
      g.beginPath(); g.arc(x, y + 8 * s, 3 * s, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    } else if (mood === 'happy') {
      g.beginPath(); g.arc(x, y + 4 * s, 3.2 * s, .15 * Math.PI, .85 * Math.PI); g.stroke();
    } else if (mood === 'o') {
      g.fillStyle = '#23304a'; ell(g, x, y + 6.5 * s, 2 * s, 2.6 * s); g.fill();
    }
    g.lineCap = 'butt';
  }

  const LOOKS = {
    cloud(g, c, f) {
      g.fillStyle = darker(c, .12);
      [[-12, 6, 11], [12, 6, 11], [0, 8, 12]].forEach(([x, y, r]) => { circle(g, x, y, r); g.fill(); });
      g.fillStyle = c;
      [[-13, 2, 10], [13, 2, 10], [-5, -7, 11], [7, -6, 10], [0, 3, 13]].forEach(([x, y, r]) => { circle(g, x, y, r); g.fill(); });
      g.fillStyle = 'rgba(255,255,255,.5)'; circle(g, -6, -10, 4); g.fill();
      face(g, 0, 1, .9, 'grumpy');
      g.fillStyle = 'rgba(255,120,150,.35)'; circle(g, -11, 7, 3); g.fill(); circle(g, 11, 7, 3); g.fill();
    },
    bug(g, c, f) {
      g.fillStyle = 'rgba(220,240,255,.75)'; g.strokeStyle = 'rgba(80,110,160,.6)'; g.lineWidth = 1.2;
      const wy = f ? -6 : -2;
      ell(g, -12, wy, 10, 6, -.5); g.fill(); g.stroke(); ell(g, 12, wy, 10, 6, .5); g.fill(); g.stroke();
      g.strokeStyle = '#23304a'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-4, -10); g.lineTo(-8, -17); g.moveTo(4, -10); g.lineTo(8, -17); g.stroke();
      g.fillStyle = '#ff5d73'; circle(g, -8, -17, 2); g.fill(); circle(g, 8, -17, 2); g.fill();
      g.fillStyle = c; circle(g, 0, 0, 11); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 1.6; g.stroke();
      g.fillStyle = 'rgba(35,48,74,.35)'; g.fillRect(-9, 5, 18, 2.5);
      face(g, 0, -1, .75, 'grumpy');
    },
    robot(g, c, f) {
      g.fillStyle = '#5b6888'; g.fillRect(-1.5, -22, 3, 8);
      g.fillStyle = f ? '#ff5d73' : '#ffd23f'; circle(g, 0, -23, 3); g.fill();
      g.fillStyle = darker(c, .2); g.beginPath(); rr(g, -21, -4, 6, 14, 3); rr(g, 15, -4, 6, 14, 3); g.fill();
      g.fillStyle = c; g.beginPath(); rr(g, -16, -15, 32, 28, 8); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 2; g.stroke();
      g.fillStyle = '#23304a'; g.beginPath(); rr(g, -12, -9, 24, 11, 5); g.fill();
      g.fillStyle = f ? '#7dffb2' : '#5ff0a0'; circle(g, -6, -3.5, 2.6); g.fill(); circle(g, 6, -3.5, 2.6); g.fill();
      g.strokeStyle = '#7dffb2'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-9, -9); g.lineTo(-3, -7); g.moveTo(9, -9); g.lineTo(3, -7); g.stroke();
      g.fillStyle = 'rgba(35,48,74,.4)'; g.fillRect(-7, 6, 14, 2.5);
      g.fillStyle = '#ffb020'; ell(g, 0, 17 + (f ? 2 : 0), 4, 4 + (f ? 2 : 0)); g.fill();
    },
    plane(g, c, f) {
      g.rotate(Math.PI);
      g.fillStyle = c;
      g.beginPath(); rr(g, -22, -5, 44, 11, 5); g.fill();
      g.beginPath(); rr(g, -10, 12, 20, 6, 3); g.fill();
      ell(g, 0, 0, 7.5, 19); g.fill();
      g.strokeStyle = darker(c, .45); g.lineWidth = 1.8; g.stroke();
      g.rotate(-Math.PI);
      const w = 11 + (f ? 3 : 0);
      g.fillStyle = 'rgba(60,60,80,.45)'; ell(g, 0, 21, w, 2.2); g.fill();
      face(g, 0, 2, .6, 'grumpy');
    },
    saucer(g, c, f) {
      g.fillStyle = 'rgba(190,240,255,.85)'; ell(g, 0, -6, 11, 10); g.fill();
      g.strokeStyle = 'rgba(80,120,160,.6)'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#7ee07e'; circle(g, 0, -5, 6); g.fill();
      g.fillStyle = '#fff'; circle(g, -2.2, -6, 2); g.fill(); circle(g, 2.2, -6, 2); g.fill();
      g.fillStyle = '#23304a'; circle(g, -2.2, -5.6, 1); g.fill(); circle(g, 2.2, -5.6, 1); g.fill();
      g.fillStyle = c; ell(g, 0, 4, 23, 8); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 1.8; g.stroke();
      for (let i = 0; i < 5; i++) { g.fillStyle = (i + f) % 2 ? '#ffd23f' : '#ff7ad9'; circle(g, -16 + i * 8, 5, 2.2); g.fill(); }
    },
    ship(g, c, f) {
      g.fillStyle = 'rgba(255,255,255,.45)'; ell(g, 0, -22, 10 + f * 2, 4); g.fill();
      g.fillStyle = c;
      g.beginPath(); g.moveTo(-13, -20); g.lineTo(13, -20); g.lineTo(14, 8); g.quadraticCurveTo(12, 22, 0, 28); g.quadraticCurveTo(-12, 22, -14, 8); g.closePath(); g.fill();
      g.strokeStyle = darker(c, .45); g.lineWidth = 2; g.stroke();
      g.fillStyle = '#ff5d73'; g.fillRect(-13, -4, 26, 3);
      g.fillStyle = lighter(c, .5); g.beginPath(); rr(g, -8, -14, 16, 14, 4); g.fill();
      face(g, 0, -8, .6, 'grumpy');
      g.fillStyle = '#4a5068'; circle(g, 0, 11, 5); g.fill(); g.fillRect(-1.5, 11, 3, 10);
      g.fillStyle = '#ffd23f'; g.fillRect(-4, -19, 8, 5);
    },
    bird(g, c, f) {
      g.fillStyle = '#b8c4d4';
      const wy = f ? -8 : 2;
      g.beginPath(); g.moveTo(-3, -2); g.quadraticCurveTo(-14, wy - 6, -24, wy); g.quadraticCurveTo(-14, wy, -3, 5); g.fill();
      g.beginPath(); g.moveTo(3, -2); g.quadraticCurveTo(14, wy - 6, 24, wy); g.quadraticCurveTo(14, wy, 3, 5); g.fill();
      g.fillStyle = c; ell(g, 0, 0, 7, 12); g.fill();
      g.strokeStyle = '#8c97b0'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#ffb020'; g.beginPath(); g.moveTo(-3, 9); g.lineTo(0, 16); g.lineTo(3, 9); g.fill();
      g.fillStyle = '#23304a'; circle(g, -3, 4, 1.6); g.fill(); circle(g, 3, 4, 1.6); g.fill();
      g.fillStyle = '#5ff0a0'; g.fillRect(-4, 1, 8, 1.6);
    },
    sub(g, c, f) {
      g.fillStyle = 'rgba(255,255,255,.4)'; ell(g, 0, 0, 22, 12); g.fill();
      g.fillStyle = c; ell(g, 0, 0, 12, 20); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 2; g.stroke();
      g.fillStyle = darker(c, .15); g.beginPath(); rr(g, -5, -6, 10, 12, 3); g.fill();
      g.fillStyle = '#bfe9ff'; circle(g, -5, -10, 3.6); g.fill(); circle(g, 5, -10, 3.6); g.fill();
      g.fillStyle = '#23304a'; circle(g, -5, -9.5, 1.6); g.fill(); circle(g, 5, -9.5, 1.6); g.fill();
      g.strokeStyle = '#23304a'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-8, -15); g.lineTo(-2, -14); g.moveTo(8, -15); g.lineTo(2, -14); g.stroke();
      g.fillStyle = '#5b6888'; g.fillRect(-1.5, 12, 3, 6 + f * 2);
    },
    gumdrop(g, c, f) {
      g.fillStyle = darker(c, .15);
      g.beginPath(); g.moveTo(-16, 12); g.quadraticCurveTo(-17, -16, 0, -17); g.quadraticCurveTo(17, -16, 16, 12); g.quadraticCurveTo(0, 16, -16, 12); g.fill();
      g.fillStyle = c;
      g.beginPath(); g.moveTo(-14, 10); g.quadraticCurveTo(-15, -14, 0, -15); g.quadraticCurveTo(15, -14, 14, 10); g.quadraticCurveTo(0, 13, -14, 10); g.fill();
      g.fillStyle = 'rgba(255,255,255,.75)';
      [[-8, -8], [6, -10], [9, 2], [-10, 4], [0, -3], [3, 7]].forEach(([x, y]) => { g.fillRect(x, y, 2.2, 2.2); });
      face(g, 0, -1, .75, 'grumpy');
    },
    jelly(g, c, f) {
      g.save(); g.rotate(f ? .25 : -.25);
      g.fillStyle = c; ell(g, 0, 0, 16, 11); g.fill();
      g.strokeStyle = darker(c, .35); g.lineWidth = 1.6; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.55)'; ell(g, -5, -5, 6, 2.5, -.2); g.fill();
      g.restore();
      face(g, 0, 0, .65, 'grumpy');
    },
    lolli(g, c, f) {
      g.fillStyle = '#fff'; g.fillRect(-2, 10, 4, 18);
      g.fillStyle = c; circle(g, 0, 0, 18); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.beginPath();
      for (let a = 0; a < 5.5 * Math.PI; a += .2) { const r = a * 1.0; g.lineTo(Math.cos(a + f * 1.5) * r, Math.sin(a + f * 1.5) * r); }
      g.stroke();
      g.strokeStyle = darker(c, .35); g.lineWidth = 2; circle(g, 0, 0, 18); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); rr(g, -11, -6, 22, 11, 5); g.fill();
      face(g, 0, -1, .65, 'grumpy');
    },
    rock(g, c, f) {
      g.fillStyle = c;
      g.beginPath();
      const pts = [[0, -20], [13, -15], [20, -2], [16, 13], [3, 20], [-12, 17], [-20, 4], [-16, -12]];
      pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = darker(c, .2); circle(g, 10, -9, 4); g.fill(); circle(g, -11, 10, 3); g.fill(); circle(g, 9, 11, 2.5); g.fill();
      face(g, -2, -1, .7, f ? 'grumpy' : 'o');
    },
    alien(g, c, f) {
      g.strokeStyle = darker(c, .3); g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-5, -10); g.lineTo(-9 + f * 2, -19); g.moveTo(5, -10); g.lineTo(9 - f * 2, -19); g.stroke();
      g.fillStyle = '#ffd23f'; circle(g, -9 + f * 2, -19, 2.4); g.fill(); circle(g, 9 - f * 2, -19, 2.4); g.fill();
      g.fillStyle = c; g.beginPath(); g.moveTo(-14, 12); g.quadraticCurveTo(-16, -14, 0, -14); g.quadraticCurveTo(16, -14, 14, 12);
      for (let i = 0; i <= 4; i++) g.lineTo(14 - i * 7, i % 2 ? 8 : 13);
      g.fill(); g.strokeStyle = darker(c, .35); g.stroke();
      g.fillStyle = '#fff'; [-6, 0, 6].forEach(x => { circle(g, x, -4, 3.2); g.fill(); });
      g.fillStyle = '#23304a'; [-6, 0, 6].forEach(x => { circle(g, x, -3.4, 1.6); g.fill(); });
      g.strokeStyle = '#23304a'; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 4, 2.5, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    },
    balloon(g, c, f) {
      g.strokeStyle = '#8c97b0'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 8); g.quadraticCurveTo(f ? 4 : -4, 16, 0, 22); g.stroke();
      g.fillStyle = '#3fa7ff'; g.beginPath(); rr(g, -8, 20, 16, 12, 2); g.fill();
      g.fillStyle = '#ffd23f'; g.fillRect(-1.5, 20, 3, 12); g.fillRect(-8, 25, 16, 2.5);
      g.fillStyle = c; ell(g, 0, -6, 13, 15); g.fill();
      g.strokeStyle = darker(c, .35); g.lineWidth = 1.4; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.6)'; ell(g, -5, -12, 3.5, 5, -.4); g.fill();
      g.fillStyle = darker(c, .2); g.beginPath(); g.moveTo(-3, 9); g.lineTo(3, 9); g.lineTo(0, 6); g.fill();
      face(g, 0, -4, .6, 'happy');
    },
    // a wobbly jelly blob (splits into little ones)
    blob(g, c, f) {
      const sq = f ? 1.06 : .96;
      g.save(); g.scale(sq, 1 / sq);
      g.fillStyle = darker(c, .18);
      g.beginPath(); g.moveTo(-17, 10);
      g.quadraticCurveTo(-19, -16, 0, -17); g.quadraticCurveTo(19, -16, 17, 10);
      for (let i = 0; i < 4; i++) g.quadraticCurveTo(17 - (i + .5) * 8.5, 19, 17 - (i + 1) * 8.5, 10);
      g.closePath(); g.fill();
      g.fillStyle = c; ell(g, 0, -2, 15, 13); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)'; ell(g, -6, -9, 5, 3, -.4); g.fill(); circle(g, 7, -10, 1.8); g.fill();
      g.restore();
      face(g, 0, 0, .7, f ? 'o' : 'grumpy');
    },
    // a round bumble bee
    bee(g, c, f) {
      g.fillStyle = 'rgba(230,245,255,.8)'; g.strokeStyle = 'rgba(80,110,160,.6)'; g.lineWidth = 1.2;
      const wy = f ? -12 : -8;
      ell(g, -9, wy, 8, 5, -.7); g.fill(); g.stroke(); ell(g, 9, wy, 8, 5, .7); g.fill(); g.stroke();
      g.fillStyle = '#23304a'; g.beginPath(); g.moveTo(-3, 11); g.lineTo(3, 11); g.lineTo(0, 17); g.fill();
      g.fillStyle = c; ell(g, 0, 0, 12, 12.5); g.fill();
      g.save(); ell(g, 0, 0, 12, 12.5); g.clip();
      g.fillStyle = '#23304a'; g.fillRect(-13, 3, 26, 3.5); g.fillRect(-13, 9, 26, 3.5);
      g.restore();
      g.strokeStyle = darker(c, .45); g.lineWidth = 1.5; ell(g, 0, 0, 12, 12.5); g.stroke();
      g.strokeStyle = '#23304a'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(-3, -11); g.quadraticCurveTo(-6, -17, -9, -16); g.moveTo(3, -11); g.quadraticCurveTo(6, -17, 9, -16); g.stroke();
      face(g, 0, -4, .6, 'grumpy');
    },
    // a cartoon rocket pointing down (it zooms down its lane)
    rocket(g, c, f) {
      // flame at the back (top)
      g.fillStyle = f ? '#ffd23f' : '#ff8a3d';
      g.beginPath(); g.moveTo(-6, -16); g.quadraticCurveTo(0, -27 - f * 3, 6, -16); g.fill();
      g.fillStyle = '#fff6b0'; g.beginPath(); g.moveTo(-3, -16); g.quadraticCurveTo(0, -23, 3, -16); g.fill();
      // fins
      g.fillStyle = darker(c, .25);
      g.beginPath(); g.moveTo(-8, -14); g.lineTo(-15, -20); g.lineTo(-15, -6); g.lineTo(-8, -4); g.fill();
      g.beginPath(); g.moveTo(8, -14); g.lineTo(15, -20); g.lineTo(15, -6); g.lineTo(8, -4); g.fill();
      // body + nose
      g.fillStyle = '#f3f6ff'; g.beginPath(); rr(g, -8, -16, 16, 22, 5); g.fill();
      g.fillStyle = c; g.beginPath(); g.moveTo(-8, 4); g.quadraticCurveTo(-8, 18, 0, 24); g.quadraticCurveTo(8, 18, 8, 4); g.closePath(); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 1.5; g.stroke();
      g.fillStyle = c; g.fillRect(-8, -9, 16, 3);
      face(g, 0, -3, .45, 'grumpy');
    },
    // a little cannon on a round base; the game turns it to face you
    turret(g, c, f) {
      g.fillStyle = 'rgba(35,48,74,.25)'; circle(g, 0, 2, 19); g.fill();
      g.fillStyle = darker(c, .25); circle(g, 0, 0, 17); g.fill();
      g.fillStyle = '#ffd23f'; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + f * .5; circle(g, Math.cos(a) * 14, Math.sin(a) * 14, 1.8); g.fill(); }
      // barrel pointing down
      g.fillStyle = '#5b6888'; g.beginPath(); rr(g, -5, 4, 10, 20 + (f ? -2 : 0), 3); g.fill();
      g.fillStyle = '#23304a'; g.fillRect(-5, 20 + (f ? -2 : 0), 10, 4);
      g.fillStyle = c; circle(g, 0, 0, 12); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 1.6; g.stroke();
      face(g, 0, -2, .6, 'grumpy');
    },
    // a chubby airship with a propeller
    blimp(g, c, f) {
      g.fillStyle = darker(c, .3);
      g.beginPath(); g.moveTo(-6, -20); g.lineTo(-13, -28); g.lineTo(-13, -17); g.fill();
      g.beginPath(); g.moveTo(6, -20); g.lineTo(13, -28); g.lineTo(13, -17); g.fill();
      g.fillStyle = c; ell(g, 0, -2, 17, 25); g.fill();
      g.strokeStyle = darker(c, .4); g.lineWidth = 1.6; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, -2, 8, 25, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.45)'; ell(g, -7, -12, 4, 8, .2); g.fill();
      // gondola + propeller (at the top: it flies down)
      g.fillStyle = '#8c5a3c'; g.beginPath(); rr(g, -7, 18, 14, 7, 3); g.fill();
      g.fillStyle = '#5b6888'; g.fillRect(-1, -30, 2, 5);
      g.fillStyle = '#c9d3ea'; ell(g, 0, -30, f ? 10 : 3, 2.5); g.fill();
      face(g, 0, 2, .7, 'grumpy');
    },
  };

  const enemyCache = new Map();
  function enemySprite(look, color, size, frame, flash, emoji) {
    const key = look + color + size + frame + (flash ? 'f' : '') + (emoji || '');
    let c = enemyCache.get(key);
    if (c) return c;
    const res = 2 * Math.max(1, size);
    const span = 64;
    c = makeCanvas(span * res, span * res);
    const g = c.getContext('2d');
    g.scale(res, res); g.translate(span / 2, span / 2);
    if (look === 'emoji' && emoji) drawEmoji(g, emoji, 0, 0, 36);
    else (LOOKS[look] || LOOKS.robot)(g, color, frame);
    if (flash) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(-span, -span, span * 2, span * 2); }
    c.span = span;
    enemyCache.set(key, c);
    return c;
  }
  function drawEnemy(g, e, t) {
    const size = e.size || 1;
    const frame = Math.floor(t * 7 + e.id * .37) % 2;
    const img = enemySprite(e.look, e.color, size, frame, e.flash > 0, e.emoji);
    const s = img.span * size;
    g.drawImage(img, -s / 2, -s / 2, s, s);
  }

  // =================================================================== BOSSES
  // b = {x, y, color, phase, state ('enter','idle','tele','attack','dying'), flash, t, hp}
  function bossEyes(g, x, y, s, mood, t, look = [0, 0]) {
    const blink = (t % 4) < .12;
    [-1, 1].forEach(side => {
      const ex = x + side * 16 * s;
      g.fillStyle = '#fff'; ell(g, ex, y, 10 * s, (blink ? 1.5 : 11) * s); g.fill();
      g.strokeStyle = '#23304a'; g.lineWidth = 2 * s; g.stroke();
      if (!blink) {
        g.fillStyle = mood === 'dizzy' ? '#a66bff' : '#23304a';
        if (mood === 'dizzy') {
          g.lineWidth = 2.2 * s; g.strokeStyle = '#a66bff'; g.beginPath();
          for (let a = 0; a < 10; a += .3) g.lineTo(ex + Math.cos(a + t * 8) * a * .7 * s, y + Math.sin(a + t * 8) * a * .7 * s);
          g.stroke();
        } else { circle(g, ex + look[0] * 3 * s, y + 2 * s + look[1] * 3 * s, 5 * s); g.fill(); g.fillStyle = '#fff'; circle(g, ex + look[0] * 3 * s - 1.5 * s, y + s, 1.6 * s); g.fill(); }
      }
      g.strokeStyle = '#23304a'; g.lineWidth = 3.5 * s; g.lineCap = 'round';
      const ang = mood === 'angry' ? .45 : mood === 'grumpy' ? .25 : mood === 'worried' ? -.3 : 0;
      g.beginPath(); g.moveTo(ex - 10 * s * side, y - 15 * s - Math.tan(ang) * 10 * s * 0); g.lineTo(ex + 8 * s * side, y - 15 * s + ang * 12 * s); g.stroke();
      g.lineCap = 'butt';
    });
  }
  function bossMouth(g, x, y, s, mood, t) {
    g.strokeStyle = '#23304a'; g.lineWidth = 3 * s; g.lineCap = 'round';
    if (mood === 'shout') { g.fillStyle = '#8a2a3b'; ell(g, x, y + 2 * s, 9 * s, (7 + Math.sin(t * 20) * 2) * s); g.fill(); g.stroke(); }
    else if (mood === 'dizzy') { g.beginPath(); for (let i = 0; i <= 8; i++) g.lineTo(x - 12 * s + i * 3 * s, y + (i % 2 ? -3 : 3) * s); g.stroke(); }
    else if (mood === 'worried') { g.beginPath(); g.arc(x, y + 8 * s, 8 * s, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
    else { g.beginPath(); g.arc(x, y + 10 * s, 10 * s, Math.PI * 1.25, Math.PI * 1.75); g.stroke(); }
    g.lineCap = 'butt';
  }
  function bossMood(b) {
    if (b.state === 'dying') return ['dizzy', 'dizzy'];
    if (b.state === 'tele') return ['angry', 'shout'];
    if (b.hp < .3) return ['worried', 'worried'];
    return [b.phase > 0 ? 'angry' : 'grumpy', 'grumpy'];
  }
  function sweat(g, x, y, t) {
    const k = (t * 1.5) % 1;
    g.globalAlpha = 1 - k; g.fillStyle = '#7fd6ff';
    g.beginPath(); g.moveTo(x, y + k * 20 - 6); g.quadraticCurveTo(x + 5, y + k * 20 + 3, x, y + k * 20 + 5); g.quadraticCurveTo(x - 5, y + k * 20 + 3, x, y + k * 20 - 6); g.fill();
    g.globalAlpha = 1;
  }

  const BOSSES = {
    bossCloud(g, b, t) {
      const [eye, mouth] = bossMood(b);
      const puff = b.state === 'tele' ? 1.08 + Math.sin(t * 20) * .02 : 1 + Math.sin(t * 2) * .02;
      const base = b.state === 'tele' ? '#e3e7f5' : '#ffffff';
      g.save(); g.scale(puff, 1 / puff * 1.04);
      g.fillStyle = '#c9d3ea';
      [[-60, 30, 40], [60, 30, 40], [0, 40, 48], [-30, 42, 36], [30, 42, 36]].forEach(([x, y, r]) => { circle(g, x, y, r); g.fill(); });
      g.fillStyle = base;
      [[-75, 5, 38], [75, 5, 38], [-40, -25, 45], [40, -22, 45], [0, -35, 48], [0, 10, 60], [-50, 25, 36], [50, 25, 36]].forEach(([x, y, r]) => { circle(g, x, y, r); g.fill(); });
      g.fillStyle = 'rgba(255,255,255,.8)'; circle(g, -40, -40, 14); g.fill();
      g.restore();
      // captain hat
      g.fillStyle = '#2f3e6b'; g.beginPath(); rr(g, -45, -92, 90, 30, 14); g.fill();
      g.fillStyle = '#23304a'; ell(g, 0, -62, 58, 9); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); rr(g, -42, -76, 84, 6, 3); g.fill();
      g.fillStyle = '#ffd23f'; circle(g, 0, -82, 8); g.fill();
      g.strokeStyle = '#2f3e6b'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -87); g.lineTo(0, -77); g.moveTo(-4, -80); g.lineTo(4, -80); g.stroke();
      bossEyes(g, 0, -5, 1.5, eye, t, b.look || [0, 0]);
      g.fillStyle = 'rgba(255,120,150,.4)'; circle(g, -48, 20, 10); g.fill(); circle(g, 48, 20, 10); g.fill();
      bossMouth(g, 0, 28, 1.5, mouth, t);
      if (b.hp < .3 && b.state !== 'dying') sweat(g, 60, -30, t);
      // little rain under him
      if (b.phase > 0) { g.fillStyle = 'rgba(80,160,255,.6)'; for (let i = 0; i < 6; i++) { const k = (t * 1.6 + i / 6) % 1; ell(g, -60 + i * 24, 70 + k * 40, 2, 5); g.fill(); } }
    },
    bossZap(g, b, t) {
      const [eye, mouth] = bossMood(b);
      // tesla coils
      [-1, 1].forEach(s => {
        g.fillStyle = '#8c97b0'; g.beginPath(); rr(g, s * 72 - 8, -30, 16, 46, 4); g.fill();
        g.fillStyle = '#ffd23f'; circle(g, s * 72, -36, 11); g.fill();
        g.strokeStyle = '#fff6a8'; g.lineWidth = 2.5; g.beginPath();
        let x = s * 72, y = -36;
        for (let i = 0; i < 5; i++) { x += s * (6 + Math.random() * 8); y += (Math.random() - .5) * 22; g.lineTo(x, y); }
        if (b.state === 'tele' || Math.sin(t * 9) > .3) g.stroke();
      });
      // body
      g.fillStyle = darker(b.color, .05); g.beginPath(); rr(g, -62, 0, 124, 70, 20); g.fill();
      g.strokeStyle = '#7a6200'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#23304a'; g.beginPath(); rr(g, -30, 18, 60, 34, 10); g.fill();
      for (let i = 0; i < 4; i++) { g.fillStyle = (Math.floor(t * 6) + i) % 4 === 0 ? '#5ff0a0' : '#2f8a5a'; circle(g, -18 + i * 12, 35, 4); g.fill(); }
      // head
      g.fillStyle = '#dfe6f2'; ell(g, 0, -30, 58, 46); g.fill();
      g.strokeStyle = '#8c97b0'; g.lineWidth = 3; g.stroke();
      // frizzy lightning hair
      g.fillStyle = b.state === 'tele' ? '#fff6a8' : '#ffd23f';
      g.beginPath(); g.moveTo(-60, -40);
      for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI, r = i % 2 ? 62 : 82 + Math.sin(t * 6 + i) * 4; g.lineTo(Math.cos(a) * r, -40 + Math.sin(a) * r * .8); }
      g.closePath(); g.fill(); g.strokeStyle = '#c99a00'; g.lineWidth = 2; g.stroke();
      // goggles
      g.fillStyle = '#5b6888'; g.fillRect(-55, -38, 110, 8);
      bossEyes(g, 0, -28, 1.25, eye, t, b.look || [0, 0]);
      g.strokeStyle = '#5b6888'; g.lineWidth = 5; circle(g, -20, -28, 16); g.stroke(); circle(g, 20, -28, 16); g.stroke();
      // mustache
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-12, -4, 14, 6, .25, 0, TAU); g.ellipse(12, -4, 14, 6, -.25, 0, TAU); g.fill();
      bossMouth(g, 0, 4, 1, mouth, t);
      if (b.hp < .3 && b.state !== 'dying') sweat(g, 50, -60, t);
    },
    bossShip(g, b, t) {
      const [eye, mouth] = bossMood(b);
      // wake
      g.fillStyle = 'rgba(255,255,255,.4)'; ell(g, 0, -95, 70 + Math.sin(t * 3) * 6, 18); g.fill();
      // hull (bow points down)
      g.fillStyle = b.color;
      g.beginPath(); g.moveTo(-90, -90); g.lineTo(90, -90); g.lineTo(96, 30); g.quadraticCurveTo(80, 90, 0, 112); g.quadraticCurveTo(-80, 90, -96, 30); g.closePath(); g.fill();
      g.strokeStyle = darker(b.color, .45); g.lineWidth = 4; g.stroke();
      g.fillStyle = '#ff5d73'; g.fillRect(-94, -10, 188, 10);
      g.fillStyle = '#c4cfdf'; g.beginPath(); g.moveTo(-74, -80); g.lineTo(74, -80); g.lineTo(78, 24); g.quadraticCurveTo(60, 72, 0, 90); g.quadraticCurveTo(-60, 72, -78, 24); g.closePath(); g.fill();
      // turrets aim at the players
      const gunA = b.aim != null ? b.aim : Math.PI / 2;
      [[-60, 30], [60, 30]].forEach(([x, y]) => {
        g.save(); g.translate(x, y); g.rotate(gunA - Math.PI / 2);
        g.fillStyle = '#4a5068'; g.fillRect(-5, 0, 10, 34); g.restore();
        g.fillStyle = '#6d7891'; circle(g, x, y, 17); g.fill(); g.strokeStyle = '#23304a'; g.lineWidth = 2; g.stroke();
      });
      // smoke stack
      g.fillStyle = '#ffd23f'; g.beginPath(); rr(g, -18, -76, 36, 26, 6); g.fill();
      g.fillStyle = '#23304a'; g.fillRect(-18, -66, 36, 6);
      for (let i = 0; i < 3; i++) { const k = (t * .8 + i / 3) % 1; g.fillStyle = `rgba(255,255,255,${.7 * (1 - k)})`; circle(g, Math.sin(i * 2 + t) * 8, -80 - k * 50, 8 + k * 14); g.fill(); }
      // bridge with face
      g.fillStyle = '#f2f5fa'; g.beginPath(); rr(g, -46, -40, 92, 62, 16); g.fill();
      g.strokeStyle = '#8c97b0'; g.lineWidth = 3; g.stroke();
      bossEyes(g, 0, -16, 1.05, eye, t, b.look || [0, 0]);
      bossMouth(g, 0, 4, 1, mouth, t);
      // the rubber duck co-captain
      g.save(); g.translate(0, 62); g.scale(.9, .9);
      g.fillStyle = '#ffd23f'; ell(g, 0, 0, 12, 9); g.fill(); circle(g, -2, -9, 7); g.fill();
      g.fillStyle = '#ff9f1c'; g.beginPath(); g.moveTo(3, -10); g.lineTo(11, -8); g.lineTo(3, -6); g.fill();
      g.fillStyle = '#23304a'; circle(g, 0, -11, 1.4); g.fill();
      g.restore();
      if (b.hp < .3 && b.state !== 'dying') sweat(g, 40, -50, t);
    },
    bossQueen(g, b, t) {
      const [eye, mouth] = bossMood(b);
      const sq = 1 + Math.sin(t * 3) * .03;
      // scepter
      g.save(); g.translate(86, 10); g.rotate(-.3 + Math.sin(t * 2) * .15);
      g.fillStyle = '#fff'; g.fillRect(-3, -10, 6, 70);
      g.fillStyle = '#ffd23f'; circle(g, 0, -22, 18); g.fill();
      g.strokeStyle = '#ff5d73'; g.lineWidth = 4; g.beginPath(); for (let a = 0; a < 5 * Math.PI; a += .2) g.lineTo(Math.cos(a + t * 3) * a * 1.1, -22 + Math.sin(a + t * 3) * a * 1.1); g.stroke();
      g.restore();
      g.save(); g.scale(sq, 2 - sq);
      g.fillStyle = darker(b.color, .18);
      g.beginPath(); g.moveTo(-82, 64); g.quadraticCurveTo(-86, -80, 0, -84); g.quadraticCurveTo(86, -80, 82, 64); g.quadraticCurveTo(0, 82, -82, 64); g.fill();
      g.fillStyle = b.state === 'tele' ? lighter(b.color, .25) : b.color;
      g.beginPath(); g.moveTo(-74, 56); g.quadraticCurveTo(-78, -72, 0, -76); g.quadraticCurveTo(78, -72, 74, 56); g.quadraticCurveTo(0, 72, -74, 56); g.fill();
      const r = rng(7);
      for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(255,255,255,.7)'; const a = r() * TAU, d = r() * 60; g.fillRect(Math.cos(a) * d, Math.sin(a) * d * .9 - 5, 4, 4); }
      g.fillStyle = 'rgba(255,255,255,.4)'; ell(g, -35, -40, 14, 24, .4); g.fill();
      g.restore();
      // crown
      g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(-40, -70); g.lineTo(-44, -110); g.lineTo(-22, -88); g.lineTo(0, -118); g.lineTo(22, -88); g.lineTo(44, -110); g.lineTo(40, -70); g.closePath(); g.fill();
      g.strokeStyle = '#c99a00'; g.lineWidth = 3; g.stroke();
      ['#ff5d73', '#3fa7ff', '#2ecc71'].forEach((c, i) => { g.fillStyle = c; circle(g, -22 + i * 22, -80, 5); g.fill(); });
      bossEyes(g, 0, -10, 1.35, eye, t, b.look || [0, 0]);
      // lashes
      g.strokeStyle = '#23304a'; g.lineWidth = 2.5;
      [-1, 1].forEach(s => { for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(s * 22 + s * (k * 6 - 2), -24); g.lineTo(s * 24 + s * (k * 8), -32); g.stroke(); } });
      g.fillStyle = 'rgba(255,255,255,.5)'; circle(g, -46, 14, 9); g.fill(); circle(g, 46, 14, 9); g.fill();
      bossMouth(g, 0, 22, 1.4, mouth, t);
      if (b.hp < .3 && b.state !== 'dying') sweat(g, 55, -40, t);
    },
    bossMech(g, b, t) {
      const [eye, mouth] = bossMood(b);
      const ph = b.phase || 0;
      const bob = Math.sin(t * 2) * 4;
      // jets
      [-50, 50].forEach(x => {
        const f = 26 + Math.sin(t * 30 + x) * 6;
        g.fillStyle = '#ffb020'; ell(g, x, -80 - f * .4, 12, f * .6); g.fill();
        g.fillStyle = '#fff3a8'; ell(g, x, -80 - f * .3, 6, f * .35); g.fill();
      });
      // arms
      [-1, 1].forEach(s => {
        const sw = Math.sin(t * 1.6 + s) * .15 + (b.state === 'tele' ? -.25 * s : 0);
        g.save(); g.translate(s * 100, -20 + bob); g.rotate(sw * s);
        g.fillStyle = '#6d7891'; g.beginPath(); rr(g, -14, 0, 28, 70, 10); g.fill();
        g.fillStyle = ph >= 1 ? '#ff7ad9' : '#8c97b0'; g.beginPath(); rr(g, -26, 60, 52, 44, 14); g.fill();
        g.strokeStyle = '#23304a'; g.lineWidth = 3; g.stroke();
        g.fillStyle = '#23304a'; circle(g, 0, 98, 12); g.fill();
        g.fillStyle = b.state === 'tele' ? '#fff6a8' : '#ffd23f'; circle(g, 0, 98, 7 + Math.sin(t * 10) * 2); g.fill();
        g.restore();
      });
      // shoulders
      g.fillStyle = darker(b.color, .1);
      [-1, 1].forEach(s => { ell(g, s * 92, -30 + bob, 34, 28); g.fill(); g.strokeStyle = '#3c4660'; g.lineWidth = 3; g.stroke(); });
      // torso
      g.fillStyle = b.color; g.beginPath(); rr(g, -76, -70 + bob, 152, 140, 34); g.fill();
      g.strokeStyle = '#3c4660'; g.lineWidth = 4; g.stroke();
      // armor plates come off in the last phases, showing the glowing core
      if (ph < 3) {
        g.fillStyle = lighter(b.color, .25); g.beginPath(); rr(g, -52, 0 + bob, 104, 56, 18); g.fill();
        g.strokeStyle = '#3c4660'; g.lineWidth = 3; g.stroke();
        g.fillStyle = '#ffd23f'; circle(g, 0, 28 + bob, 16); g.fill();
        g.fillStyle = b.color; circle(g, 7, 22 + bob, 14); g.fill();
      } else {
        const glow = 30 + Math.sin(t * 8) * 6;
        const gr = g.createRadialGradient(0, 28 + bob, 4, 0, 28 + bob, glow + 20);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(.35, '#ff7ad9'); gr.addColorStop(1, 'rgba(166,107,255,0)');
        g.fillStyle = gr; circle(g, 0, 28 + bob, glow + 20); g.fill();
      }
      // head
      g.fillStyle = '#dfe6f2'; g.beginPath(); rr(g, -50, -128 + bob, 100, 70, 26); g.fill();
      g.strokeStyle = '#3c4660'; g.lineWidth = 4; g.stroke();
      g.fillStyle = '#23304a'; g.beginPath(); rr(g, -40, -112 + bob, 80, 36, 14); g.fill();
      if (ph >= 2) { g.strokeStyle = '#ff5d73'; g.lineWidth = 3; g.beginPath(); g.moveTo(-40, -135 + bob); g.lineTo(0, -150 + bob); g.lineTo(40, -135 + bob); g.stroke(); }
      g.save(); g.translate(0, -94 + bob); g.scale(.85, .7);
      bossEyes(g, 0, 0, 1, eye, t, b.look || [0, 0]);
      g.restore();
      g.fillStyle = '#ffd23f'; circle(g, 0, -134 + bob, 7); g.fill();
      g.fillStyle = '#5b6888'; g.fillRect(-2, -134 + bob, 4, 10);
      g.save(); g.translate(0, -60 + bob); bossMouth(g, 0, -6, .9, mouth, t); g.restore();
      if (b.hp < .3 && b.state !== 'dying') sweat(g, 60, -110 + bob, t);
    },
  };

  // Bosses are drawn into their own canvas first so a white "hit flash" can be laid over just the boss.
  let bossCv = null;
  function drawBoss(g, b, t, res = 1) {
    const fn = BOSSES[b.lookName] || BOSSES.bossCloud;
    const S = 340;
    const px = Math.ceil(S * Math.min(3, Math.max(1, res)));
    if (!bossCv) bossCv = makeCanvas(px, px);
    if (bossCv.width !== px) { bossCv.width = px; bossCv.height = px; }
    const x = bossCv.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, px, px);
    x.setTransform(px / S, 0, 0, px / S, px / 2, px / 2);
    if (b.state === 'tele') x.translate(Math.sin(t * 50) * 2, 0);
    fn(x, b, t);
    if (b.flash > 0) {
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = 'rgba(255,255,255,.6)'; x.fillRect(-S, -S, S * 2, S * 2);
      x.globalCompositeOperation = 'source-over';
    }
    g.drawImage(bossCv, -S / 2, -S / 2, S, S);
  }

  // =================================================================== BULLETS
  // r = hit radius (used by the game too).
  //
  // Readability rules (the family found the old bullets hard to see):
  //  * Enemy bullets are ALL round "danger" discs in the red / pink family: a soft light halo
  //    (pops on dark stages), a thick near-black outline (pops on light skies), a bright fill
  //    about the size of the hit circle, and a white mark in the middle. Only the little white
  //    mark changes per stage, so the shape always says "keep away!".
  //  * Player shots are thin, long and see-through, tinted with the shooter's colour around a
  //    white core, and have no dark outline. They are drawn under the enemy bullets.
  const BULLETS = {
    // enemy bullets
    orb:     { r: 7,  team: 1 },
    drop:    { r: 6,  team: 1 },
    bolt:    { r: 6,  team: 1 },
    candy:   { r: 7,  team: 1 },
    star:    { r: 7,  team: 1 },
    big:     { r: 10, team: 1 },
    bubble:  { r: 8,  team: 1 },
    gumball: { r: 16, team: 1 },
    // player bullets
    pea:     { r: 6,  team: 0 },
    spread:  { r: 6,  team: 0 },
    laser:   { r: 7,  team: 0 },
    homing:  { r: 8,  team: 0 },
    drone:   { r: 5,  team: 0 },
  };
  const BULLET_KINDS = Object.keys(BULLETS);
  const DANGER_LINE = '#2a0614';
  const DANGER_FILL = { orb: '#ff2f5f', drop: '#ff3f8e', bolt: '#ff4a2a', candy: '#ff2a6d', star: '#ff3aa0', big: '#ff4d2e', bubble: '#e8309a' };
  const GUM_COLORS = ['#ff2f5f', '#ff4d2e', '#e8309a', '#ff3aa0', '#ff2a6d'];
  const PLAYER_ALPHA = .82;
  const bulletCache = new Map();
  function rgba(hex, a) { const c = parse(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

  function dangerSprite(kind, fill) {
    const R = BULLETS[kind].r + 1;              // bright disc: a touch bigger than the hit circle
    const pad = 10, S = Math.ceil((R + pad) * 2), res = 2;
    const c = makeCanvas(S * res, S * res);
    const g = c.getContext('2d');
    g.scale(res, res); g.translate(S / 2, S / 2);
    // 1. soft light halo (for dark backgrounds)
    const halo = g.createRadialGradient(0, 0, R, 0, 0, R + pad - .5);
    halo.addColorStop(0, 'rgba(255,255,255,.8)'); halo.addColorStop(.45, 'rgba(255,240,245,.35)'); halo.addColorStop(1, 'rgba(255,240,245,0)');
    g.fillStyle = halo; circle(g, 0, 0, R + pad - .5); g.fill();
    // 2. thick dark outline (for light backgrounds)
    const lw = R >= 12 ? 3.4 : 2.8;
    g.fillStyle = DANGER_LINE; circle(g, 0, 0, R + lw); g.fill();
    // 3. bright fill with a little depth
    const fg = g.createRadialGradient(-R * .35, -R * .35, R * .1, 0, 0, R);
    fg.addColorStop(0, lighter(fill, .35)); fg.addColorStop(1, fill);
    g.fillStyle = fg; circle(g, 0, 0, R); g.fill();
    // 4. white mark in the middle (stage flavour)
    g.fillStyle = '#fff'; g.strokeStyle = '#fff';
    const m = R * .5;
    switch (kind) {
      case 'drop':
        g.beginPath(); g.moveTo(0, -m * 1.2); g.quadraticCurveTo(m * .9, m * .1, 0, m * .9); g.quadraticCurveTo(-m * .9, m * .1, 0, -m * 1.2); g.fill(); break;
      case 'bolt':
        g.beginPath(); g.moveTo(m * .2, -m * 1.2); g.lineTo(-m * .7, m * .15); g.lineTo(-m * .05, m * .15); g.lineTo(-m * .3, m * 1.2); g.lineTo(m * .75, -m * .2); g.lineTo(m * .05, -m * .2); g.closePath(); g.fill(); break;
      case 'candy':
        g.lineWidth = 1.6; g.lineCap = 'round';
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, R * .62, i * TAU / 3, i * TAU / 3 + 1.1); g.stroke(); }
        circle(g, 0, 0, R * .22); g.fill(); break;
      case 'star':
        g.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? m * .5 : m * 1.15; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.closePath(); g.fill(); break;
      case 'bubble':
        g.lineWidth = 1.8; circle(g, 0, 0, R * .55); g.stroke();
        g.globalAlpha = .9; ell(g, -R * .35, -R * .4, R * .25, R * .16, -.6); g.fill(); g.globalAlpha = 1; break;
      default: // orb, big, gumball: shiny ball
        g.globalAlpha = .9; ell(g, -R * .3, -R * .32, R * .36, R * .26, -.6); g.fill(); g.globalAlpha = 1;
        circle(g, 0, 0, R * .18); g.fill();
    }
    c.S = S;
    return c;
  }

  // player shots: elongated, pointing up (the game rotates them to the flight direction)
  function playerSprite(kind, col) {
    const S = 48, res = 2;
    const c = makeCanvas(S * res, S * res);
    const g = c.getContext('2d');
    g.scale(res, res); g.translate(S / 2, S / 2);
    const glow = rgba(col, .45), body = lighter(col, .3);
    const capsule = (w, h) => { g.beginPath(); rr(g, -w / 2, -h / 2, w, h, w / 2); g.fill(); };
    switch (kind) {
      case 'laser':
        g.fillStyle = glow; capsule(6, 38);
        g.fillStyle = body; capsule(3.6, 34);
        g.fillStyle = '#fff'; capsule(1.4, 30); break;
      case 'homing':
        g.fillStyle = glow; ell(g, 0, 0, 4.5, 10);  g.fill();
        g.fillStyle = body; g.beginPath(); g.moveTo(0, -9); g.lineTo(3.4, 2); g.lineTo(0, 7); g.lineTo(-3.4, 2); g.closePath(); g.fill();
        g.fillStyle = '#fff'; ell(g, 0, -1, 1.2, 4.5); g.fill(); break;
      case 'spread':
        g.fillStyle = glow; ell(g, 0, 0, 3.6, 9); g.fill();
        g.fillStyle = body; ell(g, 0, 0, 2.3, 6.5); g.fill();
        g.fillStyle = '#fff'; ell(g, 0, -.5, 1, 4); g.fill(); break;
      case 'drone':
        g.fillStyle = glow; ell(g, 0, 0, 3, 8); g.fill();
        g.fillStyle = body; ell(g, 0, 0, 1.9, 5.5); g.fill();
        g.fillStyle = '#fff'; ell(g, 0, -.5, .9, 3.4); g.fill(); break;
      default: // pea
        g.fillStyle = glow; ell(g, 0, 0, 4, 11); g.fill();
        g.fillStyle = body; ell(g, 0, 0, 2.6, 8.5); g.fill();
        g.fillStyle = '#fff'; ell(g, 0, -1, 1.2, 5.5); g.fill();
    }
    c.S = S;
    return c;
  }

  function bulletSprite(kind, col) {
    const key = kind + '|' + (col || '');
    let c = bulletCache.get(key);
    if (!c) {
      c = BULLETS[kind].team === 1 ? dangerSprite(kind, col || DANGER_FILL[kind] || DANGER_FILL.orb) : playerSprite(kind, col || '#ffe27a');
      bulletCache.set(key, c);
    }
    return c;
  }

  // col: for player shots, the shooter's colour ('#rrggbb'); ang: flight direction (+PI/2) for player shots
  function drawBullet(g, kind, x, y, id, t, ang, col) {
    const team = BULLETS[kind] ? BULLETS[kind].team : 1;
    if (team === 1) {
      const img = bulletSprite(kind, kind === 'gumball' ? GUM_COLORS[id % GUM_COLORS.length] : null), S = img.S;
      if (kind === 'star' || kind === 'candy') {
        g.save(); g.translate(x, y); g.rotate(t * 2.5 + id); g.drawImage(img, -S / 2, -S / 2, S, S); g.restore();
      } else g.drawImage(img, x - S / 2, y - S / 2, S, S);
      return;
    }
    const img = bulletSprite(kind, col && col[0] === '#' && col.length === 7 ? col : null), S = img.S;
    const a0 = g.globalAlpha;
    g.globalAlpha = a0 * PLAYER_ALPHA;
    if (ang != null && isFinite(ang)) { g.save(); g.translate(x, y); g.rotate(ang); g.drawImage(img, -S / 2, -S / 2, S, S); g.restore(); }
    else g.drawImage(img, x - S / 2, y - S / 2, S, S);
    g.globalAlpha = a0;
  }

  // =================================================================== PICKUPS
  function drawPickup(g, kind, x, y, t, id, info) {
    g.save(); g.translate(x, y);
    if (kind === 'coin' || kind === 'gem') {
      if (kind === 'gem') {
        g.rotate(Math.sin(t * 3 + id) * .2);
        g.fillStyle = 'rgba(255,255,255,.5)'; circle(g, 0, 0, 14); g.fill();
        g.fillStyle = '#3fd0ff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(10, -3); g.lineTo(0, 12); g.lineTo(-10, -3); g.closePath(); g.fill();
        g.strokeStyle = '#1f6fc2'; g.lineWidth = 1.8; g.stroke();
        g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.moveTo(-4, -6); g.lineTo(0, -9); g.lineTo(2, -4); g.fill();
      } else {
        const sx = Math.max(.2, Math.abs(Math.cos(t * 5 + id)));
        g.scale(sx, 1);
        g.fillStyle = '#c98a00'; circle(g, 0, 1.5, 9); g.fill();
        g.fillStyle = '#ffd84d'; circle(g, 0, 0, 9); g.fill();
        g.strokeStyle = '#8a5a00'; g.lineWidth = 1.6; g.stroke();   // thin brown rim: readable on pale skies
        g.strokeStyle = '#fff3a8'; g.lineWidth = 2; circle(g, 0, 0, 5.5); g.stroke();
      }
    } else {
      const bob = Math.sin(t * 4 + id) * 3;
      g.translate(0, bob);
      const col = info ? info.color : '#ffb020';
      const pulse = 1 + Math.sin(t * 6 + id) * .06;
      g.scale(pulse, pulse);
      g.fillStyle = 'rgba(255,255,255,.55)'; circle(g, 0, 0, 22); g.fill();
      g.fillStyle = col; circle(g, 0, 0, 17); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.35)'; ell(g, -5, -7, 7, 4, -.5); g.fill();
      if (info) drawEmoji(g, info.emoji, 0, 1, 20);
    }
    g.restore();
  }

  // =================================================================== BACKGROUNDS
  // A background is a set of layers that scroll down. Coordinates are field units;
  // the area is wider than the field so the side margins of a wide screen are filled too.
  const BG_X0 = -700, BG_X1 = 1300;
  const cloudCache = new Map();
  function cloudImg(size, color, seed) {
    const key = size + color + seed;
    let c = cloudCache.get(key);
    if (c) return c;
    const r = rng(seed * 7919 + size);
    c = makeCanvas(size * 3.2, size * 2.2);
    const g = c.getContext('2d');
    g.translate(c.width / 2, c.height / 2);
    // draw opaque, then use the colour's alpha when stamping (so overlapping puffs don't get darker)
    const m = /rgba\(([^,]+),([^,]+),([^,]+),([^)]+)\)/.exec(color);
    c.alpha = m ? parseFloat(m[4]) : 1;
    g.fillStyle = m ? `rgb(${m[1]},${m[2]},${m[3]})` : color;
    const n = 5 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - .5) * size * 1.9, y = (r() - .5) * size * .35, rad = size * (.35 + r() * .3) * (1 - Math.abs(i / (n - 1) - .5) * .7);
      circle(g, x, y, rad); g.fill();
    }
    for (let i = 0; i < 4; i++) { circle(g, (i / 3 - .5) * size * 1.3, size * .18, size * .28); g.fill(); }
    cloudCache.set(key, c);
    return c;
  }

  function makeBackground(theme, seed) {
    const r = rng(seed);
    const H = 800;
    const layers = (theme.layers || []).map((L, li) => {
      const items = [];
      const n = L.count || 6;
      const spread = (L.kind === 'stars' || L.kind === 'waves') ? 1 : 1.4;
      const total = L.kind === 'hills' ? 6 : Math.round(n * spread * 2.2);
      for (let i = 0; i < total; i++) {
        items.push({
          x: BG_X0 + r() * (BG_X1 - BG_X0), y: -200 + r() * (H + 400), s: .7 + r() * .6, k: Math.floor(r() * 1000),
          c: L.colors ? L.colors[i % L.colors.length] : '#fff', e: L.emojis ? L.emojis[i % L.emojis.length] : null,
        });
      }
      return { ...L, items, li };
    });
    const weather = [];
    if (theme.weather) {
      const n = theme.weather === 'rain' ? 140 : theme.weather === 'sprinkles' ? 70 : 60;
      for (let i = 0; i < n; i++) weather.push({ x: BG_X0 + r() * (BG_X1 - BG_X0), y: r() * H, v: .7 + r() * .6, k: Math.floor(r() * 100) });
    }
    return { theme, layers, weather, t: 0, flash: 0, warp: 0 };
  }

  function updateBackground(bg, dt, speedMul) {
    bg.t += dt;
    bg.flash = Math.max(0, bg.flash - dt * 2.5);
    const H = 800;
    bg.layers.forEach(L => {
      const v = (L.speed || 40) * speedMul;
      L.items.forEach(it => {
        it.y += v * dt * (L.kind === 'clouds' ? it.s : 1);
        const lim = L.kind === 'hills' ? 700 : L.kind === 'nebula' || L.kind === 'planets' ? 400 : (L.size || 60) * 2;
        if (it.y > H + lim) { it.y = -lim - Math.random() * 300; it.x = BG_X0 + Math.random() * (BG_X1 - BG_X0); }
      });
    });
    const wv = bg.theme.weather === 'rain' ? 900 : bg.theme.weather === 'sprinkles' ? 140 : 60;
    bg.weather.forEach(w => {
      w.y += wv * w.v * dt * Math.max(1, speedMul * .7);
      if (bg.theme.weather === 'rain') w.x -= 160 * dt;
      if (w.y > H + 20) { w.y = -20; w.x = BG_X0 + Math.random() * (BG_X1 - BG_X0); }
      if (w.x < BG_X0) w.x = BG_X1;
    });
  }

  function drawBackground(g, bg, x0, y0, x1, y1, t, speedMul) {
    const th = bg.theme;
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, th.sky[0]); gr.addColorStop(1, th.sky[1]);
    g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (th.sun) {
      const sx = 470, sy = 70;
      const sg = g.createRadialGradient(sx, sy, 10, sx, sy, 220);
      sg.addColorStop(0, 'rgba(255,250,200,.6)'); sg.addColorStop(.25, 'rgba(255,240,160,.28)'); sg.addColorStop(1, 'rgba(255,240,160,0)');
      g.fillStyle = sg; circle(g, sx, sy, 220); g.fill();
      g.save(); g.translate(sx, sy); g.rotate(t * .04);
      g.fillStyle = 'rgba(255,245,180,.1)';
      for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(-18, 260); g.lineTo(18, 260); g.fill(); }
      g.restore();
      g.fillStyle = '#f6eebc'; circle(g, sx, sy, 34); g.fill();
    }
    bg.layers.forEach(L => {
      for (const it of L.items) {
        if (it.x < x0 - 300 || it.x > x1 + 300) continue;
        switch (L.kind) {
          case 'hills': {
            g.fillStyle = it.c; g.globalAlpha = .3;
            ell(g, it.x, it.y, 170 * it.s, 110 * it.s, it.k); g.fill();
            g.globalAlpha = 1; break;
          }
          case 'islands': {
            const s = it.s;
            g.fillStyle = 'rgba(255,255,255,.35)'; ell(g, it.x, it.y, 92 * s, 62 * s); g.fill();
            g.fillStyle = L.colors[1]; ell(g, it.x, it.y, 82 * s, 54 * s); g.fill();
            g.fillStyle = L.colors[0]; ell(g, it.x + 4, it.y - 3, 66 * s, 42 * s); g.fill();
            drawEmoji(g, it.k % 2 ? '🌴' : '🌳', it.x - 18 * s, it.y - 6, 28 * s);
            drawEmoji(g, it.k % 3 ? '🌴' : '🏠', it.x + 20 * s, it.y + 4, 24 * s);
            break;
          }
          case 'clouds': {
            const img = cloudImg(Math.round((L.size || 60) * it.s), it.c, it.k % 5);
            g.globalAlpha = img.alpha; g.drawImage(img, it.x - img.width / 2, it.y - img.height / 2); g.globalAlpha = 1;
            break;
          }
          case 'emoji': g.globalAlpha = .38; drawEmoji(g, it.e, it.x, it.y, (L.size || 24) * it.s); g.globalAlpha = 1; break;
          case 'waves': {
            g.strokeStyle = it.c; g.lineWidth = 3; g.lineCap = 'round';
            const w = 18 * it.s, ph = Math.sin(t * 2 + it.k) * 3;
            g.beginPath(); g.moveTo(it.x - w, it.y + ph); g.quadraticCurveTo(it.x - w / 2, it.y - 6 + ph, it.x, it.y + ph); g.quadraticCurveTo(it.x + w / 2, it.y + 6 + ph, it.x + w, it.y + ph); g.stroke();
            g.lineCap = 'butt';
            break;
          }
          case 'stars': {
            const tw = .55 + .15 * Math.sin(t * 1.2 + it.k);   // gentle shimmer, no flicker
            g.globalAlpha = tw; g.fillStyle = it.c;
            const sz = (L.size || 1.5) * it.s;
            if (speedMul > 2.5) { g.fillRect(it.x - sz / 2, it.y - sz * speedMul * 3, sz, sz * speedMul * 3); }
            else { g.fillRect(it.x - sz, it.y - sz, sz * 2, sz * 2); }
            g.globalAlpha = 1; break;
          }
          case 'nebula': {
            const rad = 260 * it.s;
            const ng = g.createRadialGradient(it.x, it.y, 0, it.x, it.y, rad);
            ng.addColorStop(0, it.c); ng.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = ng; circle(g, it.x, it.y, rad); g.fill(); break;
          }
          case 'planets': {
            const rad = 40 + (it.k % 40);
            g.fillStyle = it.c; circle(g, it.x, it.y, rad); g.fill();
            g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.arc(it.x, it.y, rad, -Math.PI / 4, Math.PI * 3 / 4); g.fill();
            g.fillStyle = 'rgba(255,255,255,.25)'; circle(g, it.x - rad * .35, it.y - rad * .35, rad * .25); g.fill();
            if (it.k % 2) { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 5; ell(g, it.x, it.y, rad * 1.7, rad * .45, -.3); g.stroke(); }
            break;
          }
        }
      }
    });
    // weather
    const w = th.weather;
    if (w === 'rain') {
      g.strokeStyle = 'rgba(200,220,255,.26)'; g.lineWidth = 1.4; g.beginPath();
      bg.weather.forEach(d => { g.moveTo(d.x, d.y); g.lineTo(d.x + 5, d.y - 22); });
      g.stroke();
    } else if (w === 'sprinkles') {
      const cols = ['#ff5d73', '#3fa7ff', '#2ecc71', '#ffd23f', '#a66bff', '#fff'];
      g.globalAlpha = .32;   // faint: sprinkles must never look like bullets
      bg.weather.forEach((d, i) => { if (i % 2) return; g.save(); g.translate(d.x, d.y); g.rotate(d.k + t * d.v * .5); g.fillStyle = cols[d.k % cols.length]; g.fillRect(-4, -1.2, 8, 2.4); g.restore(); });
      g.globalAlpha = 1;
    } else if (w === 'sparkles' || w === 'snow') {
      bg.weather.forEach(d => {
        const a = .25 + .2 * Math.abs(Math.sin(t * 1.2 + d.k));
        g.globalAlpha = a; g.fillStyle = w === 'snow' ? '#fff' : '#fff6c4';
        g.fillRect(d.x - 1, d.y - 4, 2, 8); g.fillRect(d.x - 4, d.y - 1, 8, 2);
      });
      g.globalAlpha = 1;
    }
    // calm everything behind the action: take some colour out, then a soft dim veil.
    // Light skies get a little darker (less glare, dark-outlined bullets pop); dark stages a touch dimmer.
    g.save();
    g.globalCompositeOperation = 'saturation'; g.globalAlpha = .3;
    g.fillStyle = '#808080'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.restore();
    if (bg.veil == null) { const lum = h => { const c = parse(h); return (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255; }; bg.veil = (lum(th.sky[0]) + lum(th.sky[1])) / 2 > .45 ? 'rgba(22,28,58,.14)' : 'rgba(6,8,24,.16)'; }
    g.fillStyle = bg.veil; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    // flashes (lightning, star burst, win) are soft and capped: no harsh white-outs
    if (bg.flash > 0) { g.fillStyle = `rgba(255,255,240,${Math.min(.16, bg.flash * .25)})`; g.fillRect(x0, y0, x1 - x0, y1 - y0); }
  }

  // small icon of a plane for the setup screen and hangar
  function planeThumb(shape, color, skin, px = 80) {
    const c = makeCanvas(px, px);
    const g = c.getContext('2d');
    g.translate(px / 2, px / 2); g.scale(px / 70, px / 70);
    drawPlane(g, shape, color, skin, 0.3);
    return c;
  }
  function enemyThumb(look, color, px = 60, emoji) {
    const c = makeCanvas(px, px);
    const g = c.getContext('2d');
    const img = enemySprite(look, color, 1, 0, false, emoji);
    g.drawImage(img, 0, 0, px, px);
    return c;
  }
  function bossThumb(look, color, px = 120) {
    const c = makeCanvas(px, px);
    const g = c.getContext('2d');
    g.translate(px / 2, px / 2 + px * .05); g.scale(px / 300, px / 300);
    drawBoss(g, { lookName: look, color, phase: 0, state: 'idle', hp: 1, flash: 0 }, 1);
    return c;
  }

  window.SkySprites = {
    TAU, darker, lighter, mix, rng, emojiImg, drawEmoji,
    PLANES, drawPlane, planeSprite, planeThumb,
    LOOKS, drawEnemy, enemySprite, enemyThumb,
    drawBoss, bossThumb,
    BULLETS, BULLET_KINDS, drawBullet,
    drawPickup,
    makeBackground, updateBackground, drawBackground,
  };
})();
